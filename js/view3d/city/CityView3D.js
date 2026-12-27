/**
 * Город в 3D. Чем дальше дом, тем он проще: весь район — коробки с нарисованными окнами,
 * объединённые по квадратам; рядом с камерой добавляются балконы, подъезды и надстройки;
 * на месте здания может стоять настоящий проект дома.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { buildingDetails, buildingLevels, buildingShell, cityTrees } from '../../geometry/cityBuilding.js';
import { buildMountains, setMountainLight } from '../scenery.js';
import { cityBounds, cityGround, housePlacement } from '../../model/city.js';
import { drawCityGround, GROUND } from '../../editor/render/cityGround.js';
import { groundLevel, SITE_LEVEL } from '../../model/project.js';
import { buildScene, disposeTree } from '../SceneBuilder.js';
import { mergeGeometries as mergeAll } from 'three/addons/utils/BufferGeometryUtils.js';
import { extrudePolygon } from '../meshUtils.js';
import { mat, setQuality } from '../materials.js';
import { onPhotoLoaded } from '../photoMaterial.js';
import { convexHull, insetPolygon, toWorld } from '../../core/geometry.js';
import { CityMaterials } from './facades.js';
import { Pace } from '../pace.js';
import { Sky } from '../sky.js';

const GRID = 25; // м: шаг сетки земли
const SKIRT = 4000; // м: земля вокруг района до гор
const BUDGET = 5; // мс на кадр: подробности вблизи строятся понемногу
const TREE_TRIS = 1; // подробность кроны (икосаэдр)

function geometryOf(t) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(t.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(t.nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(t.uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(t.col, 3));
  return g;
}

export class CityView3D {
  /** @param on { select(id), moved({ x, y, radius }), houseFailed(id, error) } */
  constructor(host, doc, { quality = 'medium', coarse = false, loadHouse, on }) {
    this.host = host;
    this.doc = doc;
    this.on = on;
    this.loadHouse = loadHouse;
    this.quality = quality;
    this.coarse = coarse;
    this.low = quality === 'low';
    this.tiles = new Map();
    this.details = new Map(); // id → сетка подробностей
    this.houses = new Map(); // id → { ref, group }
    this.shared = new Set(); // материалы домов общие с редактором
    this._offPhoto = onPhotoLoaded(() => (this.dirty = true));
    this.selected = null;
    this.ground = (x, y) => cityGround(doc.meta, x, y);

    const renderer = new THREE.WebGLRenderer({ antialias: !this.low, powerPreference: 'high-performance' });
    renderer.shadowMap.enabled = !this.low;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.shadowMap.autoUpdate = false;
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.domElement.className = 'city-canvas';
    host.append(renderer.domElement);
    this.renderer = renderer;
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2('#dde7ee', 0.00028);
    this.camera = new THREE.PerspectiveCamera(50, 1, 1, 9000);
    this.sky = new Sky(renderer, this.scene);
    this.sky.envOn = !this.low;
    this.mountains = buildMountains();
    this.mountains.scale.setScalar(4);
    this.scene.add(this.mountains);
    this.hemi = new THREE.HemisphereLight('#f4f8fc', '#8d8a7f', 1.25);
    this.sun = new THREE.DirectionalLight('#fff3e0', 2.6);
    this.sun.castShadow = !this.low;
    this.sun.shadow.mapSize.setScalar(quality === 'high' ? 4096 : 2048);
    this.sun.shadow.bias = -0.0005;
    this.scene.add(this.hemi, this.sun, this.sun.target);
    this.materials = new CityMaterials(this.low ? 2 : Math.min(8, renderer.capabilities.getMaxAnisotropy()));
    this.root = new THREE.Group();
    this.scene.add(this.root, this._skirt());

    this.controls = new OrbitControls(this.camera, renderer.domElement);
    Object.assign(this.controls, { enableDamping: true, dampingFactor: 0.12, maxPolarAngle: Math.PI * 0.49, minDistance: 12, maxDistance: 2600, screenSpacePanning: false });
    this.controls.addEventListener('change', () => (this.dirty = true));
    this.pace = new Pace(() => this.resize());
    this.setNight(false);
    this.frame();
    this._bind();
    this._observer = new ResizeObserver(() => this.resize());
    this._observer.observe(host);
    this._loop = this._loop.bind(this);
  }

  /** Земля вокруг района: продолжает его край до самых гор. */
  _skirt() {
    const b = cityBounds(this.doc.meta);
    const xs = [b.minX - SKIRT, b.minX, ...steps(b.minX, b.maxX, GRID), b.maxX, b.maxX + SKIRT];
    const ys = [b.minY - SKIRT, b.minY, ...steps(b.minY, b.maxY, GRID), b.maxY, b.maxY + SKIRT];
    const pos = [];
    const idx = [];
    for (const y of ys) for (const x of xs) pos.push(x, this.ground(x, y), y);
    const n = xs.length;
    for (let j = 0; j + 1 < ys.length; j++) {
      for (let i = 0; i + 1 < n; i++) {
        if (i > 0 && j > 0 && i < n - 2 && j < ys.length - 2) continue; // сам район
        const k = j * n + i;
        idx.push(k, k + n, k + 1, k + 1, k + n, k + n + 1);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    this.skirt = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: GROUND, roughness: 1 }));
    this.skirt.receiveShadow = true;
    return this.skirt;
  }

  /** Показать весь район с высоты. */
  frame() {
    const b = cityBounds(this.doc.meta);
    const x = (b.minX + b.maxX) / 2;
    const y = (b.minY + b.maxY) / 2;
    this.lookAt(x, y, Math.min(700, (b.maxX - b.minX) * 0.7));
  }

  /** Подлететь к точке; dist — откуда смотреть. */
  lookAt(x, y, dist = 160) {
    const h = this.ground(x, y);
    this.controls.target.set(x, h + 8, y);
    this.camera.position.set(x - dist * 0.55, h + dist * 0.6, y + dist * 0.75);
    this.controls.update();
    this.dirty = true;
  }

  /** Построить или убрать квадраты по тому, что загружено в doc. */
  sync() {
    for (const key of this.tiles.keys()) if (!this.doc.tiles.has(key)) this._dropTile(key);
    for (const key of this.doc.tiles.keys()) if (!this.tiles.has(key)) this._addTile(key);
    this.dirty = true;
  }

  _addTile(key) {
    const tile = this.doc.tiles.get(key);
    const g = new THREE.Group();
    this.tiles.set(key, { group: g, ground: this._groundMesh(tile), trees: this._trees(tile), shells: [] });
    g.add(this.tiles.get(key).ground, ...this.tiles.get(key).trees);
    this.root.add(g);
    this._shells(key);
  }

  _dropTile(key) {
    const t = this.tiles.get(key);
    this.root.remove(t.group);
    t.ground.material.map.dispose();
    t.ground.material.dispose();
    for (const m of t.trees) {
      m.material.dispose();
      m.dispose();
    }
    t.group.traverse((o) => o.geometry?.dispose());
    this.tiles.delete(key);
    for (const map of [this.details, this.houses]) for (const [id, v] of map) if (v.tile === key) this._remove(map, id);
  }

  _remove(map, id) {
    const v = map.get(id);
    if (v?.mesh) {
      this.root.remove(v.mesh);
      disposeTree(v.mesh);
    }
    map.delete(id);
  }

  _groundMesh(tile) {
    const px = this.low ? 512 : this.coarse ? 1024 : 2048;
    const canvas = Object.assign(document.createElement('canvas'), { width: px, height: px });
    const k = px / tile.size;
    const ctx = canvas.getContext('2d');
    ctx.setTransform(k, 0, 0, k, -tile.x * k, -tile.y * k);
    drawCityGround(ctx, tile, Math.min(0.5, 1 / k));
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = this.materials.aniso;
    const n = Math.round(tile.size / GRID);
    const pos = [];
    const uv = [];
    const idx = [];
    for (let j = 0; j <= n; j++) {
      for (let i = 0; i <= n; i++) {
        const x = tile.x + (i / n) * tile.size;
        const y = tile.y + (j / n) * tile.size;
        pos.push(x, this.ground(x, y), y);
        uv.push(i / n, 1 - j / n);
        if (i < n && j < n) {
          const a = j * (n + 1) + i;
          idx.push(a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map, roughness: 0.97 }));
    m.receiveShadow = true;
    return m;
  }

  _trees(tile) {
    const list = cityTrees(tile, this.low ? 250 : this.coarse ? 450 : 800);
    if (!list.length) return [];
    const crown = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, this.low ? 0 : TREE_TRIS), new THREE.MeshStandardMaterial({ roughness: 1, flatShading: true }), list.length);
    const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.5, 0.7, 1, 5), new THREE.MeshStandardMaterial({ color: '#6e5b48', roughness: 1 }), list.length);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const c = new THREE.Color();
    list.forEach((t, i) => {
      const y = this.ground(t.x, t.y);
      const stem = 1.6 + t.r * 0.7;
      q.setFromAxisAngle(up, i * 2.4);
      crown.setMatrixAt(i, m.compose(new THREE.Vector3(t.x, y + stem + t.r * 0.9, t.y), q, new THREE.Vector3(t.r, t.r * 1.25, t.r)));
      crown.setColorAt(i, c.setHSL(0.25 + ((i * 7) % 10) * 0.006, 0.32, 0.26 + ((i * 13) % 10) * 0.009));
      trunk.setMatrixAt(i, m.compose(new THREE.Vector3(t.x, y + stem / 2, t.y), q, new THREE.Vector3(t.r * 0.12, stem + 0.6, t.r * 0.12)));
    });
    for (const o of [crown, trunk]) {
      o.castShadow = o === crown;
      o.computeBoundingSphere();
      o.raycast = () => {};
    }
    return [crown, trunk];
  }

  /** Коробки квадрата: по сетке на облик, все здания вместе. */
  _shells(key) {
    const t = this.tiles.get(key);
    if (!t) return;
    for (const m of t.shells) {
      t.group.remove(m);
      m.geometry.dispose();
    }
    const bins = new Map();
    for (const b of this.doc.views(key)) {
      if (b.house && !this.houses.get(b.id)?.failed) {
        this._placeHouse(b);
        // пока проект грузится, на его месте прежняя коробка
        if (this.houses.get(b.id)?.mesh) continue;
      } else if (!b.house && this.houses.has(b.id)) this._remove(this.houses, b.id);
      const s = buildingShell(b, this.ground);
      for (const [name, tris] of [[b.look, s.wall], ['', s.plain]]) {
        if (!tris.pos.length) continue;
        if (!bins.has(name)) bins.set(name, { list: [], ranges: [], n: 0 });
        const bin = bins.get(name);
        bin.list.push(tris);
        bin.n += tris.pos.length / 9;
        bin.ranges.push({ end: bin.n, id: b.id });
      }
    }
    t.shells = [...bins].map(([name, bin]) => {
      const all = {};
      for (const k of ['pos', 'nor', 'uv', 'col']) all[k] = bin.list.flatMap((x) => x[k]);
      const m = new THREE.Mesh(geometryOf(all), name ? this.materials.wall(name) : this.materials.plain);
      m.castShadow = m.receiveShadow = true;
      m.userData.ranges = bin.ranges;
      return m;
    });
    if (t.shells.length) t.group.add(...t.shells);
    this._shadowDirty = this.dirty = true;
  }

  /** Здания поменялись: перестроить их квадраты. */
  update(ids) {
    const keys = new Set();
    for (const id of ids) {
      this._remove(this.details, id);
      const b = this.doc.view(id);
      if (!b) continue;
      const h = this.houses.get(id);
      if (h && (h.ref !== b.house || h.turn !== b.turn)) this._remove(this.houses, id);
      keys.add(b.tile);
    }
    for (const k of keys) this._shells(k);
    this._detailsAt = null;
    this.select(this.selected);
  }

  /** Настоящий проект на месте здания: без мебели и участка, сетки объединены по материалам. */
  _placeHouse(b) {
    if (this.houses.has(b.id)) return;
    const entry = { ref: b.house, turn: b.turn, tile: b.tile, mesh: null };
    this.houses.set(b.id, entry);
    this.loadHouse(b.house)
      .then((project) => {
        if (this.disposed || this.houses.get(b.id) !== entry) return; // пока грузился, передумали
        entry.mesh = this._houseMesh(b, project);
        this._remove(this.details, b.id); // балконы прежнего здания
        this.root.add(entry.mesh);
        this._shells(b.tile);
        this.select(this.selected);
      })
      .catch((err) => {
        if (this.disposed || this.houses.get(b.id) !== entry) return;
        entry.failed = true;
        this.on.houseFailed(b.id, err);
      });
  }

  _houseMesh(b, project) {
    const p = { ...project, items: project.items.filter((i) => i.levelId !== SITE_LEVEL) };
    const top = p.levels.at(-1).id;
    setQuality(this.quality); // 3D редактора могли ещё не открывать
    const src = buildScene(p, { activeLevelId: top, cutaway: false, roofs: true, furniture: false, textures: !this.low, layers: {}, edges: false, scenery: false });
    src.updateMatrixWorld(true);
    const bins = new Map();
    src.traverse((o) => {
      if (!o.isMesh || Array.isArray(o.material)) return;
      for (let a = o; a; a = a.parent) if (a.name === 'site' || !a.visible) return;
      let g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
      if (!g.attributes.normal) g.computeVertexNormals();
      if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      g = g.applyMatrix4(o.matrixWorld);
      if (!bins.has(o.material)) bins.set(o.material, []);
      bins.get(o.material).push(g);
    });
    disposeTree(src);
    const out = new THREE.Group();
    for (const [material, list] of bins) {
      this.shared.add(material);
      const m = new THREE.Mesh(mergeAll(list), material);
      for (const g of list) g.dispose();
      m.castShadow = !material.transparent;
      m.receiveShadow = true;
      m.userData.building = b.id;
      out.add(m);
    }
    const at = housePlacement(b, p);
    // земля проекта — на самой высокой точке земли под домом; на склоне под ним — подпорный цоколь
    const ends = b.points.map((q) => this.ground(q.x, q.y));
    const high = Math.max(...ends);
    const base = p.walls.filter((w) => w.levelId === groundLevel(p)?.id).flatMap((w) => [{ x: w.x1, y: w.y1 }, { x: w.x2, y: w.y2 }]);
    if (high - Math.min(...ends) > 0.15 && base.length > 2) {
      const m = new THREE.Mesh(extrudePolygon(offsetHull(base, 0.6), Math.min(...ends) - high - 0.5, 0.05), mat('#a5a29b', { roughness: 0.95 }));
      m.castShadow = m.receiveShadow = true;
      m.userData.building = b.id;
      out.add(m);
    }
    out.userData.outline = base.length > 2 ? offsetHull(base, 0.8).map((q) => toWorld(q, at.x, at.y, at.angle)) : b.points;
    out.position.set(at.x, high, at.y);
    out.rotation.y = (-at.angle * Math.PI) / 180;
    return out;
  }

  /** Подробности ближним домам: ближние первыми, понемногу за кадр. */
  _near() {
    const { target } = this.controls;
    const dist = this.camera.position.distanceTo(target);
    const eye = this.camera.position;
    const reach = this.low ? 130 : this.coarse ? 200 : 380;
    const at = `${Math.round(eye.x / 15)},${Math.round(eye.y / 15)},${Math.round(eye.z / 15)},${Math.round(target.x / 15)},${Math.round(target.z / 15)},${this.doc.tiles.size}`;
    if (at !== this._detailsAt) {
      this._detailsAt = at;
      const want = [];
      const fromEye = (b) => Math.hypot(b.x - eye.x, b.y - eye.z, eye.y - this.ground(b.x, b.y));
      if (dist < 1500) for (const tile of this.doc.tiles.values()) for (const b of tile.buildings) if (fromEye(b) < reach) want.push({ id: b.id, d: fromEye(b) });
      want.sort((a, b) => a.d - b.d).splice(this.low ? 25 : 120);
      const keep = new Set(want.map((w) => w.id));
      for (const id of [...this.details.keys()]) if (!keep.has(id)) this._remove(this.details, id);
      this._queue = want.filter((w) => !this.details.has(w.id)).map((w) => w.id);
    }
    const t0 = performance.now();
    while (this._queue?.length && performance.now() - t0 < BUDGET) {
      const id = this._queue.shift();
      const b = this.doc.view(id);
      if (!b || this.houses.get(id)?.mesh) continue;
      const tris = buildingDetails(b, this.ground);
      const entry = { tile: b.tile, mesh: null };
      this.details.set(id, entry);
      if (!tris.pos.length) continue;
      entry.mesh = new THREE.Mesh(geometryOf(tris), this.materials.plain);
      entry.mesh.castShadow = entry.mesh.receiveShadow = true;
      entry.mesh.userData.building = id;
      this.root.add(entry.mesh);
      this._shadowDirty = this.dirty = true;
    }
  }

  /** Подсветить здание: синяя полупрозрачная оболочка чуть больше самого дома. */
  select(id) {
    this.selected = id;
    if (this.mark) {
      this.scene.remove(this.mark);
      disposeTree(this.mark);
      this.mark = null;
    }
    this.dirty = true;
    const b = id && this.doc.view(id);
    if (!b) return;
    let { low, top } = buildingLevels(b, this.ground);
    let outline = b.points;
    const house = this.houses.get(id)?.mesh;
    if (house) {
      // стоит проект дома — выделяем его, а не прежний контур
      const box = new THREE.Box3().setFromObject(house);
      low = box.min.y;
      top = box.max.y - 1;
      outline = house.userData.outline;
    }
    const k = (v, c, r) => c + (v - c) * (1 + 0.5 / Math.max(2, r));
    const r = Math.max(b.rect.w, b.rect.d) / 2;
    const pos = [];
    const line = [];
    outline.forEach((p, i) => {
      const q = outline[(i + 1) % outline.length];
      const [ax, ay, bx, by] = [k(p.x, b.x, r), k(p.y, b.y, r), k(q.x, b.x, r), k(q.y, b.y, r)];
      const y = top + 1.4;
      pos.push(ax, low, ay, bx, y, by, bx, low, by, ax, low, ay, ax, y, ay, bx, y, by);
      line.push(ax, y, ay, bx, y, by, ax, low, ay, ax, y, ay);
    });
    this._mats ||= [
      new THREE.MeshBasicMaterial({ color: '#2456d6', transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false }),
      new THREE.LineBasicMaterial({ color: '#2456d6' }),
    ];
    this.mark = new THREE.Group();
    this.mark.add(
      new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)), this._mats[0]),
      new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(line, 3)), this._mats[1]),
    );
    this.scene.add(this.mark);
  }

  pick(clientX, clientY) {
    const r = this.renderer.domElement.getBoundingClientRect();
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, 1 - ((clientY - r.top) / r.height) * 2), this.camera);
    const hit = ray.intersectObjects(this.root.children, true)[0];
    if (!hit) return null;
    if (hit.object.userData.building) return { id: hit.object.userData.building, point: hit.point };
    const id = hit.object.userData.ranges?.find((x) => hit.faceIndex < x.end)?.id || null;
    return { id, point: hit.point };
  }

  setNight(on) {
    this.night = !!on;
    const day = on ? 0 : 1;
    const dir = new THREE.Vector3(0.45, on ? 0.6 : 0.75, 0.5).normalize();
    this.sunDir = dir;
    const horizon = new THREE.Color(on ? '#27324a' : '#dde7ee');
    const ground = new THREE.Color(on ? '#2a2e36' : '#b9c2ae');
    this.sun.intensity = on ? 0.35 : 2.6;
    this.sun.color.set(on ? '#9db4e8' : '#fff3e0');
    // на «Быстро» нет отражённого света неба — добавляем рассеянный, иначе теневые стены чёрные
    this.hemi.intensity = (on ? 0.7 : 1.25) * (this.low ? 1.7 : 1);
    this.hemi.color.set(on ? '#6f86ba' : '#f4f8fc');
    this.scene.fog.color.copy(horizon);
    this.sky.set({ zenith: new THREE.Color(on ? '#0b1222' : '#4a86cc'), horizon, ground, sunDir: dir, day });
    setMountainLight(this.mountains, on ? 0.15 : 1, 0);
    this.materials.setNight(on ? 1 : 0);
    this._shadowDirty = this.dirty = true;
  }

  /** Тень — вокруг того места, куда смотрят: на весь город карты не хватит. */
  _shadow() {
    if (this.low) return;
    const t = this.controls.target;
    const r = Math.min(520, Math.max(90, this.camera.position.distanceTo(t) * 0.9));
    const last = this._shadowAt;
    if (!this._shadowDirty && last && Math.hypot(last.x - t.x, last.z - t.z) < r * 0.2 && Math.abs(last.r - r) < r * 0.25) return;
    this._shadowAt = { x: t.x, z: t.z, r };
    this._shadowDirty = false;
    const cam = this.sun.shadow.camera;
    Object.assign(cam, { left: -r, right: r, top: r, bottom: -r, near: 10, far: 2200 });
    cam.updateProjectionMatrix();
    this.sun.shadow.normalBias = ((2 * r) / this.sun.shadow.mapSize.x) * 1.4;
    this.sun.target.position.copy(t);
    this.sun.position.copy(t).addScaledVector(this.sunDir, 1100);
    this.renderer.shadowMap.needsUpdate = true;
  }

  setVisible(v) {
    if (v === this.visible) return;
    this.visible = v;
    this._last = null;
    if (v) {
      this.resize();
      requestAnimationFrame(this._loop);
    }
  }

  resize() {
    const { clientWidth: w, clientHeight: h } = this.host;
    if (!w || !h) return;
    const cap = this.low ? 1 : this.coarse ? 1.5 : 2;
    this.renderer.setPixelRatio(Math.min(cap, window.devicePixelRatio || 1, Math.sqrt(4e6 / (w * h))) * this.pace.scale);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.dirty = true;
  }

  _loop(now) {
    if (!this.visible || this.disposed) return;
    requestAnimationFrame(this._loop);
    const t = this.controls.target;
    this.controls.update();
    this._near();
    if (!this.dirty) {
      this.pace.tick(null);
      this._last = null;
      return;
    }
    this.dirty = false;
    if (!this.low) this.pace.tick(this._last ? now - this._last : null);
    this._last = now;
    // камера не уходит под землю и далеко за район
    const b = cityBounds(this.doc.meta);
    const nx = Math.min(b.maxX, Math.max(b.minX, t.x));
    const nz = Math.min(b.maxY, Math.max(b.minY, t.z));
    const shift = new THREE.Vector3(nx - t.x, this.ground(nx, nz) + 8 - t.y, nz - t.z);
    if (shift.lengthSq() > 1e-4) {
      t.add(shift);
      this.camera.position.add(shift);
    }
    const eye = this.camera.position;
    eye.y = Math.max(eye.y, this.ground(eye.x, eye.z) + 1.7);
    const dist = eye.distanceTo(t);
    const near = Math.min(20, Math.max(0.5, dist * 0.02));
    if (Math.abs(near - this.camera.near) / this.camera.near > 0.15) {
      this.camera.near = near;
      this.camera.updateProjectionMatrix();
    }
    this.sky.follow(this.camera);
    this.mountains.position.set(eye.x, 0, eye.z);
    this._shadow();
    this.renderer.render(this.scene, this.camera);
    this.drawn = (this.drawn || 0) + 1;
    const at = `${Math.round(t.x / 50)},${Math.round(t.z / 50)}`;
    if (at !== this._movedAt) {
      this._movedAt = at;
      this.on.moved({ x: t.x, y: t.z, radius: 1500 });
    }
  }

  _bind() {
    const el = this.renderer.domElement;
    let down = null;
    el.addEventListener('pointerdown', (e) => (down = down || !e.isPrimary ? null : { x: e.clientX, y: e.clientY }));
    el.addEventListener('pointerup', (e) => {
      if (down && e.button === 0 && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 6) this.on.select(this.pick(e.clientX, e.clientY)?.id || null);
      down = null;
    });
    el.addEventListener('pointercancel', () => (down = null));
    el.addEventListener('dblclick', (e) => {
      const p = this.pick(e.clientX, e.clientY)?.point;
      if (p) this.lookAt(p.x, p.z, Math.min(160, this.camera.position.distanceTo(this.controls.target) * 0.5));
    });
  }

  dispose() {
    this.disposed = true;
    this._observer.disconnect();
    this.controls.dispose();
    for (const key of [...this.tiles.keys()]) this._dropTile(key);
    this.select(null);
    this._offPhoto();
    this.materials.dispose();
    // отвязать общие материалы и рисунки от этого рендерера, иначе они держат его в памяти;
    // редактор при следующем кадре загрузит их себе заново
    for (const m of this.shared) {
      for (const v of Object.values(m)) if (v?.isTexture) v.dispose();
      m.dispose();
    }
    this.skirt.geometry.dispose();
    this.skirt.material.dispose();
    this.mountains.traverse((o) => (o.geometry?.dispose(), o.material?.dispose()));
    this.sky.setEnv(false);
    this.sky.pmrem?.dispose();
    this.sky.dome.geometry.dispose();
    this.sky.dome.material.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }
}

/** Выпуклый контур вокруг точек с запасом pad. */
function offsetHull(points, pad) {
  const hull = convexHull(points);
  return insetPolygon(hull, hull.map(() => -pad));
}

/** Внутренние точки отрезка с шагом step. */
function steps(a, b, step) {
  const out = [];
  for (let v = a + step; v < b - 1e-6; v += step) out.push(v);
  return out;
}
