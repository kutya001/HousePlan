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

const hasMaps = (m) => !!(m.map || m.bumpMap || m.normalMap || m.roughnessMap || m.metalnessMap || m.alphaMap);

export class Batcher {
  constructor() {
    this.entries = [];
    this.byMesh = new Map();
    this.root = null;
  }

  /**
   * Объединить сцену. @param skip — узлы, которые двигаются сами (створки дверей)
   * @returns {{ before, after }} сколько сеток рисовалось и сколько теперь
   */
  build(root, skip = new Set()) {
    this.clear();
    this.root = root;
    root.updateMatrixWorld(true);
    const bins = new Map();
    let before = 0;
    const visit = (o, home) => {
      if (skip.has(o)) return;
      const line = o.isLineSegments && o.material === edgeMaterial;
      if (line || (o.isMesh && this._fits(o))) {
        before++;
        const m = o.material;
        const bake = !line && canBake(m);
        const key = line ? 'edges' : bake ? bakeKey(m) : m.uuid;
        const id = [home.key, key, o.castShadow, o.receiveShadow, o.renderOrder, !!o.userData.noAO].join('#');
        if (!bins.has(id)) bins.set(id, { home, list: [], line, bake, material: line ? m : bake ? bakedMaterial(key, m) : m, sample: o });
        bins.get(id).list.push(o);
      }
      for (const c of o.children) visit(c, home);
    };
    for (const ch of [...root.children]) {
      const level = ch.userData.levelIndex;
      visit(ch, { key: `${level ?? 'site'}|${!!ch.userData.isRoof}`, level, isRoof: !!ch.userData.isRoof, indoor: ch.userData.indoor });
    }
    const groups = new Map();
    for (const bin of bins.values()) {
      if (bin.list.length < 2 && !bin.bake) continue; // одиночку объединять не с чем
      if (!groups.has(bin.home.key)) {
        const g = new THREE.Group();
        g.name = 'batch';
        Object.assign(g.userData, { batch: true, levelIndex: bin.home.level, isRoof: bin.home.isRoof });
        groups.set(bin.home.key, g);
      }
      groups.get(bin.home.key).add(this._merge(bin));
    }
    let after = before - this.entries.length;
    for (const g of groups.values()) {
      after += g.children.length;
      root.add(g);
    }
    return { before, after };
  }

  _fits(o) {
    if (o.isInstancedMesh || o.isSkinnedMesh || o.isBatchedMesh || Array.isArray(o.material) || !o.visible) return false;
    const a = o.geometry.attributes;
    if (!a.position || !a.normal || o.geometry.morphAttributes.position) return false;
    for (const k of Object.keys(a)) if (!PLAIN.has(k) || a[k].isInterleavedBufferAttribute) return false;
    if (hasMaps(o.material) && !a.uv) return false;
    return !o.material.vertexColors || !!a.color;
  }

  _merge({ list, line, bake, material, sample }) {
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
    let v = 0;
    let k = 0;
    for (const o of list) {
      const g = o.geometry;
      const p = g.attributes.position;
      const n = g.attributes.normal;
      const e = o.matrixWorld.elements;
      const flip = !line && o.matrixWorld.determinant() < 0;
      const base = v;
      if (!line) nm.getNormalMatrix(o.matrixWorld);
      const ne = nm.elements;
      for (let i = 0; i < p.count; i++, v++) {
        const x = p.getX(i);
        const y = p.getY(i);
        const z = p.getZ(i);
        pos[v * 3] = e[0] * x + e[4] * y + e[8] * z + e[12];
        pos[v * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
        pos[v * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
        if (!nor) continue;
        const a = n.getX(i);
        const b = n.getY(i);
        const c = n.getZ(i);
        const nx = ne[0] * a + ne[3] * b + ne[6] * c;
        const ny = ne[1] * a + ne[4] * b + ne[7] * c;
        const nz = ne[2] * a + ne[5] * b + ne[8] * c;
        const l = Math.hypot(nx, ny, nz) || 1;
        nor[v * 3] = nx / l;
        nor[v * 3 + 1] = ny / l;
        nor[v * 3 + 2] = nz / l;
        if (uv) {
          uv[v * 2] = g.attributes.uv.getX(i);
          uv[v * 2 + 1] = g.attributes.uv.getY(i);
        }
        if (col) {
          const src = g.attributes.color;
          const tone = bake ? o.material.color : null;
          const own = o.material.vertexColors; // деталь уже раскрашена по вершинам
          col[v * 3] = (tone ? tone.r : 1) * (own ? src.getX(i) : 1);
          col[v * 3 + 1] = (tone ? tone.g : 1) * (own ? src.getY(i) : 1);
          col[v * 3 + 2] = (tone ? tone.b : 1) * (own ? src.getZ(i) : 1);
        }
      }
      const start = k;
      const n2 = g.index ? g.index.count : p.count;
      for (let i = 0; i < n2; i++) index[k++] = base + (g.index ? g.index.getX(i) : i);
      if (flip) for (let i = start; i + 2 < k; i += 3) [index[i + 1], index[i + 2]] = [index[i + 2], index[i + 1]];
      const entry = { mesh: o, line, material: o.material, batch: mesh, start, count: n2, off: false, moved: false };
      this.entries.push(entry);
      this.byMesh.set(o, entry);
      o.layers.set(HIDDEN);
    }
    const geo = mesh.geometry;
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    if (nor) geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    if (uv) geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    if (col) geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setIndex(new THREE.BufferAttribute(index, 1));
    mesh.userData.full = index.slice(); // полный список граней — чтобы вернуть вынутое
    mesh.userData.batch = true;
    if (sample.userData.noAO) mesh.userData.noAO = true;
    mesh.castShadow = sample.castShadow;
    mesh.receiveShadow = sample.receiveShadow;
    mesh.renderOrder = sample.renderOrder;
    mesh.matrixAutoUpdate = false;
    mesh.raycast = () => {};
    return mesh;
  }

  /** Перед кадром: что изменилось — вынуть из общей сетки, что вернулось — положить обратно. */
  sync() {
    let changed = false;
    for (const e of this.entries) {
      // линия контура живёт вместе со своей сеткой
      const host = e.line ? e.mesh.parent : e.mesh;
      const off = e.moved || !host.visible || (!e.line && e.mesh.material !== e.material);
      if (off === e.off) continue;
      e.off = off;
      e.mesh.layers.set(off ? 0 : HIDDEN);
      const attr = e.batch.geometry.index;
      if (off) attr.array.fill(0, e.start, e.start + e.count);
      else attr.array.set(e.batch.userData.full.subarray(e.start, e.start + e.count), e.start);
      attr.addUpdateRange(e.start, e.count);
      attr.needsUpdate = true;
      changed = true;
    }
    return changed;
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

  clear() {
    this.entries = [];
    this.byMesh.clear();
    this.root = null;
  }
}
