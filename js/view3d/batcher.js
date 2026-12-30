/**
 * Меньше обращений к видеокарте: сотни мелких сеток дома рисуются десятками больших.
 *
 * Исходные сетки остаются в сцене — по ним работают клик, подсветка, прозрачные стены
 * прогулки и рентген, — но уходят на слой HIDDEN, который камера не видит. Рисуют вместо
 * них объединённые копии; у одинаковых по свойствам материалов цвет переносится в вершины,
 * поэтому «белый шкаф» и «серый стол» попадают в одну сетку.
 *
 * Если у исходной сетки сменили материал (подсветка, прозрачность), её спрятали или
 * двигают — sync() вынимает её из общей, и она рисуется сама, как раньше.
 */
import * as THREE from 'three';
import { edgeMaterial } from './materials.js';
import { keepDaylight } from './daylight.js';

/** Слой, который камера не рисует, а луч клика видит. */
export const HIDDEN = 1;
const PLAIN = new Set(['position', 'normal', 'uv', 'color']);
const round = (v) => Math.round(v * 20) / 20;
const merged = new Map(); // свойства → общий материал с цветом в вершинах

/** Материал меняется на лету или с особым шейдером — объединяем только с точно таким же. */
function canBake(m) {
  if (!m.isMeshStandardMaterial || m.userData.glass || m.userData.photo || m.userData.shared || m.userData.xray) return false;
  if (Object.hasOwn(m, 'onBeforeCompile') && !m.userData.daylight) return false;
  return m.emissive.getHex() === 0 && !m.emissiveMap && !m.aoMap && !m.envMap;
}

const texId = (t) => (t ? t.uuid : '');

function bakeKey(m) {
  return [
    m.type, round(m.roughness), round(m.metalness), texId(m.map), texId(m.bumpMap), m.bumpScale, texId(m.normalMap), m.normalScale?.x, texId(m.roughnessMap), texId(m.metalnessMap),
    m.envMapIntensity, m.side, m.transparent, m.opacity, m.depthWrite, m.alphaTest, m.flatShading, m.polygonOffset, m.polygonOffsetFactor, m.polygonOffsetUnits, !!m.userData.daylight,
  ].join('|');
}

function bakedMaterial(key, m) {
  if (!merged.has(key)) {
    const c = m.clone();
    c.color.set('#ffffff');
    c.vertexColors = true;
    c.roughness = round(m.roughness);
    c.metalness = round(m.metalness);
    keepDaylight(c, m);
    merged.set(key, c);
  }
  return merged.get(key);
}

/** Мебель, а не часть дома: лифт, балкон, колонна — дом (userData.fixed ставит SceneBuilder). */
const isRoomItem = (o) => o.userData.ref?.kind === 'item' && !o.userData.fixed && !o.parent?.userData.fixed;

const hasMaps = (m) => !!(m.map || m.bumpMap || m.normalMap || m.roughnessMap || m.metalnessMap || m.alphaMap);

export class Batcher {
  constructor() {
    this.entries = [];
    this.byMesh = new Map();
    this.bins = new Map(); // ключ → { mesh, list, entries } — из прошлой сборки
    this.groups = [];
    this.root = null;
  }

  /**
   * Перед пересборкой сцены: всё вынутое — на место, исходные сетки — снова видны камере,
   * общие сетки уходят из старой сцены, но остаются в памяти: неизменившиеся пригодятся.
   */
  release() {
    for (const e of this.entries) {
      if (e.off) this._put(e, false);
      e.moved = false;
      e.mesh.layers.set(0);
    }
    for (const g of this.groups) {
      g.removeFromParent();
      g.clear();
    }
    this.groups = [];
    this.root = null;
  }

  /**
   * Объединить сцену. @param skip — узлы, которые двигаются сами (створки дверей)
   * @returns {{ before, after, kept }} сколько сеток рисовалось, сколько теперь, сколько взято прежних
   */
  build(root, skip = new Set(), opts) {
    const steps = this.steps(root, skip, opts);
    for (;;) {
      const s = steps.next();
      if (s.done) return s.value;
    }
  }

  /**
   * То же по частям: большой торговый центр объединяется за несколько кадров.
   * @param opts.tileOf — (предмет) → { key, … } участок пола: мебель разных участков — в разных сетках,
   *   чтобы дальние не рисовать; null — предмет виден с любого расстояния
   */
  *steps(root, skip = new Set(), { tileOf = null } = {}) {
    this.release();
    this.root = root;
    root.updateMatrixWorld(true);
    const bins = new Map();
    let before = 0;
    const visit = (o, home, item, tile = null) => {
      if (skip.has(o) || o.userData.liftCar) return; // кабина панорамного лифта ездит сама
      // мебель и дом — в разных сетках: правка мебели не трогает стены, и наоборот
      if (!item && isRoomItem(o)) {
        item = true;
        tile = tileOf?.(o) || null;
      }
      const line = o.isLineSegments && o.material === edgeMaterial;
      if (line || (o.isMesh && this._fits(o))) {
        before++;
        this._bin(bins, o, home, item, line, tile);
      }
      for (const c of o.children) visit(c, home, item, tile);
    };
    for (const ch of [...root.children]) {
      const level = ch.userData.levelIndex;
      visit(ch, { key: `${level ?? 'site'}|${!!ch.userData.isRoof}|${!!ch.userData.once}`, level, isRoof: !!ch.userData.isRoof, once: !!ch.userData.once }, false);
    }
    const old = this.bins;
    this.bins = new Map();
    this.entries = [];
    this.byMesh.clear();
    const groups = new Map();
    let kept = 0;
    for (const [id, bin] of bins) {
      if (bin.list.length < 2 && !bin.bake) continue; // одиночку объединять не с чем
      if (!groups.has(bin.home.key)) {
        const g = new THREE.Group();
        g.name = 'batch';
        Object.assign(g.userData, { batch: true, levelIndex: bin.home.level, isRoof: bin.home.isRoof, once: bin.home.once });
        groups.set(bin.home.key, g);
      }
      const was = old.get(id);
      let done;
      if (was && was.material === bin.material && same(was.list, bin.list)) {
        done = was;
        old.delete(id);
        kept++;
      } else {
        done = { ...this._merge(bin), list: bin.list, material: bin.material };
        done.mesh.userData.tile = bin.tile;
        yield;
      }
      this.bins.set(id, done);
      for (const e of done.entries) {
        this.entries.push(e);
        this.byMesh.set(e.mesh, e);
        e.mesh.layers.set(HIDDEN);
      }
      groups.get(bin.home.key).add(done.mesh);
    }
    for (const b of old.values()) b.mesh.geometry.dispose();
    let after = before - this.entries.length;
    for (const g of groups.values()) {
      after += g.children.length;
      root.add(g);
      this.groups.push(g);
    }
    root.updateMatrixWorld(true);
    return { before, after, kept };
  }

  /** Положить сетку к таким же: материал, тени, слой дома. */
  _bin(bins, o, home, item, line, tile = null) {
    const m = o.material;
    const bake = !line && canBake(m);
    const key = line ? 'edges' : bake ? bakeKey(m) : m.uuid;
    const id = [home.key, item, tile?.key ?? '', key, o.castShadow, o.receiveShadow, o.renderOrder, !!o.userData.noAO].join('#');
    if (!bins.has(id)) bins.set(id, { home, item, tile, list: [], line, bake, material: line ? m : bake ? bakedMaterial(key, m) : m, sample: o });
    bins.get(id).list.push(o);
  }

  /**
   * Из чего складывается картинка частей сцены — для копий типового этажа (storeyCopies.js):
   * общие сетки как есть, а двери и одиночки — объединённые заново.
   * @returns {Array<{ mesh: { key, geometry, index, material, matrix, … }, item, tile }>}
   */
  sources(parts) {
    const out = [];
    const bins = new Map();
    const plain = (o, extra) => ({ geometry: o.geometry, material: o.material, line: !!o.isLineSegments, castShadow: o.castShadow, receiveShadow: o.receiveShadow, renderOrder: o.renderOrder, noAO: !!o.userData.noAO, ...extra });
    const visit = (o, item) => {
      item ||= isRoomItem(o);
      if ((o.isMesh || o.isLineSegments) && !this.byMesh.has(o) && !o.isInstancedMesh) {
        const line = o.isLineSegments && o.material === edgeMaterial;
        if (line || (o.isMesh && this._fits(o))) this._bin(bins, o, { key: 'copy' }, item, line);
        else out.push({ mesh: plain(o, { key: o, matrix: o.matrixWorld.clone() }), item });
      }
      for (const c of o.children) visit(c, item);
    };
    for (const p of parts) {
      if (p.userData.batch) for (const m of p.children) out.push({ mesh: plain(m, { key: m, index: m.userData.full }), item: m.userData.item, tile: m.userData.tile });
      else visit(p, false);
    }
    for (const bin of bins.values()) {
      const { mesh } = this._merge(bin);
      out.push({ mesh: plain(mesh, { key: mesh, owns: true }), item: bin.item });
    }
    return out;
  }

  _fits(o) {
    if (o.isInstancedMesh || o.isSkinnedMesh || o.isBatchedMesh || Array.isArray(o.material) || !o.visible) return false;
    const a = o.geometry.attributes;
    if (!a.position || !a.normal || o.geometry.morphAttributes.position) return false;
    for (const k of Object.keys(a)) if (!PLAIN.has(k) || a[k].isInterleavedBufferAttribute) return false;
    if (hasMaps(o.material) && !a.uv) return false;
    return !o.material.vertexColors || !!a.color;
  }

  /** @returns {{ mesh, entries }} */
  _merge({ list, line, bake, material, sample, item }) {
    let verts = 0;
    let count = 0;
    for (const o of list) {
      const n = o.geometry.attributes.position.count;
      verts += n;
      count += o.geometry.index ? o.geometry.index.count : n;
    }
    const pos = new Float32Array(verts * 3);
    const nor = line ? null : new Float32Array(verts * 3);
    const uv = !line && hasMaps(material) ? new Float32Array(verts * 2) : null;
    const col = !line && material.vertexColors ? new Float32Array(verts * 3) : null;
    const index = new Uint32Array(count);
    const mesh = new (line ? THREE.LineSegments : THREE.Mesh)(new THREE.BufferGeometry(), material);
    const nm = new THREE.Matrix3();
    const entries = [];
    let v = 0;
    let k = 0;
    for (const o of list) {
      const g = o.geometry;
      const n = g.attributes.position.count;
      const P = floats(g.attributes.position);
      const e = o.matrixWorld.elements;
      const base = v;
      // координаты — напрямую из массивов: общих сеток десятки, вершин в них сотни тысяч
      for (let i = 0, a = 0, b = base * 3; i < n; i++, a += 3, b += 3) {
        const x = P[a];
        const y = P[a + 1];
        const z = P[a + 2];
        pos[b] = e[0] * x + e[4] * y + e[8] * z + e[12];
        pos[b + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
        pos[b + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
      }
      if (nor) {
        const N = floats(g.attributes.normal);
        const q = nm.getNormalMatrix(o.matrixWorld).elements;
        for (let i = 0, a = 0, b = base * 3; i < n; i++, a += 3, b += 3) {
          const x = q[0] * N[a] + q[3] * N[a + 1] + q[6] * N[a + 2];
          const y = q[1] * N[a] + q[4] * N[a + 1] + q[7] * N[a + 2];
          const z = q[2] * N[a] + q[5] * N[a + 1] + q[8] * N[a + 2];
          const l = 1 / (Math.sqrt(x * x + y * y + z * z) || 1);
          nor[b] = x * l;
          nor[b + 1] = y * l;
          nor[b + 2] = z * l;
        }
      }
      if (uv) uv.set(floats(g.attributes.uv), base * 2);
      if (col) {
        const { r, g: gr, b: bl } = bake ? o.material.color : { r: 1, g: 1, b: 1 };
        const C = o.material.vertexColors ? floats(g.attributes.color) : null; // деталь уже раскрашена по вершинам
        for (let i = 0, a = 0, b = base * 3; i < n; i++, a += 3, b += 3) {
          col[b] = C ? r * C[a] : r;
          col[b + 1] = C ? gr * C[a + 1] : gr;
          col[b + 2] = C ? bl * C[a + 2] : bl;
        }
      }
      v += n;
      const start = k;
      const I = g.index?.array;
      const len = I ? g.index.count : n;
      for (let i = 0; i < len; i++) index[k++] = base + (I ? I[i] : i);
      if (!line && o.matrixWorld.determinant() < 0) for (let i = start; i + 2 < k; i += 3) [index[i + 1], index[i + 2]] = [index[i + 2], index[i + 1]];
      entries.push({ mesh: o, line, material: o.material, batch: mesh, start, count: len, off: false, moved: false });
    }
    const geo = mesh.geometry;
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    if (nor) geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    if (uv) geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    if (col) geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setIndex(new THREE.BufferAttribute(index, 1));
    mesh.userData.full = index.slice(); // полный список граней — чтобы вернуть вынутое
    mesh.userData.batch = true;
    mesh.userData.item = !!item;
    if (sample.userData.noAO) mesh.userData.noAO = true;
    mesh.castShadow = sample.castShadow;
    mesh.receiveShadow = sample.receiveShadow;
    mesh.renderOrder = sample.renderOrder;
    mesh.matrixAutoUpdate = false;
    mesh.raycast = () => {};
    return { mesh, entries };
  }

  /** Перед кадром: что изменилось — вынуть из общей сетки, что вернулось — положить обратно. */
  sync() {
    let changed = false;
    for (const e of this.entries) {
      // линия контура живёт вместе со своей сеткой
      const host = e.line ? e.mesh.parent : e.mesh;
      const off = e.moved || !host.visible || (!e.line && e.mesh.material !== e.material);
      if (off === e.off) continue;
      e.mesh.layers.set(off ? 0 : HIDDEN);
      this._put(e, off);
      changed = true;
    }
    return changed;
  }

  /** Вынуть деталь из общей сетки (off) или вернуть её туда. */
  _put(e, off) {
    e.off = off;
    const attr = e.batch.geometry.index;
    if (off) attr.array.fill(0, e.start, e.start + e.count);
    else attr.array.set(e.batch.userData.full.subarray(e.start, e.start + e.count), e.start);
    attr.addUpdateRange(e.start, e.count);
    attr.needsUpdate = true;
  }

  /** Узлы поехали за указателем (лестница, крыша) — или вернулись на место. */
  move(nodes, on) {
    for (const n of nodes) {
      n.traverse((o) => {
        const e = this.byMesh.get(o);
        if (e) e.moved = on;
      });
    }
  }

  /** Забыть всё: сцена строится с нуля. */
  clear() {
    this.release();
    for (const b of this.bins.values()) b.mesh.geometry.dispose();
    this.bins.clear();
    this.entries = [];
    this.byMesh.clear();
  }
}

const same = (a, b) => a.length === b.length && a.every((o, i) => o === b[i]);

/** Числа атрибута подряд; упакованные (normalized, со сдвигом) — распаковать. */
function floats(attr) {
  if (attr.array instanceof Float32Array && !attr.normalized && attr.array.length === attr.count * attr.itemSize) return attr.array;
  const out = new Float32Array(attr.count * attr.itemSize);
  for (let i = 0; i < attr.count; i++) for (let c = 0; c < attr.itemSize; c++) out[i * attr.itemSize + c] = attr.getComponent(i, c);
  return out;
}
