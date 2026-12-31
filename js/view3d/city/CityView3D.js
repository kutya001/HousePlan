/**
 * Город в 3D. Чем дальше дом, тем он проще: до горизонта — рельеф с общим видом сверху и крупные
 * здания коробками (CityTerrain); вокруг взгляда — квадраты карты, где есть каждый дом; ближе —
 * деревья, цоколи, парапеты; рядом с камерой — балконы, подъезды и надстройки. На месте здания может
 * стоять настоящий проект дома. Квадраты строятся понемногу за кадр, чтобы полёт не дёргался.
 */
import * as THREE from 'three';
import { CameraPad } from '../CameraPad.js';
import { MapControls } from '../MapControls.js';
import { buildingDetails, buildingLevels, buildingShell, cityTrees } from '../../geometry/cityBuilding.js';
import { landmarkBoxes, landmarkParts } from '../../geometry/landmarkParts.js';
import { partsReach, userParts } from '../../geometry/cityParts.js';
import { cityBounds, cityGround, housePlacement, minRect, tileDistance } from '../../model/city.js';
import { drawCityGround } from '../../editor/render/cityGround.js';
import { groundLevel, levelStep, repeatOf, SITE_LEVEL } from '../../model/project.js';
import { isStoreyPart } from '../storeyCopies.js';
import { buildScene, disposeTree } from '../SceneBuilder.js';
import { mergeGeometries as mergeAll } from 'three/addons/utils/BufferGeometryUtils.js';
import { extrudePolygon } from '../meshUtils.js';
import { mat, setQuality } from '../materials.js';
import { onPhotoLoaded } from '../photoMaterial.js';
import { bboxOf, convexHull, insetPolygon, toWorld } from '../../core/geometry.js';
import { CityMaterials } from './facades.js';
import { CityTerrain } from './CityTerrain.js';
import { CityInterior } from './CityInterior.js';
import { CityRoads } from './CityRoads.js';
import { CityBridges } from './CityBridges.js';
import { CityTunnels } from './CityTunnels.js';
import { inPits, splitByPits } from '../../geometry/cityTunnels.js';
import { CityStreets } from './CityStreets.js';
import { CityTraffic } from './CityTraffic.js';
import { CityTrees } from './CityTrees.js';
import { CityWalk } from './CityWalk.js';
import { CityEntries } from '../../model/cityEntries.js';
import { Pace } from '../pace.js';
import { Sky } from '../sky.js';

const GRID = 25; // м: шаг сетки земли
const ENTER_BUDGET = 40; // мс на кадр: здание, в которое вошли кнопкой
const BUDGET = 6; // мс на кадр: город вокруг строится понемногу; на медленной машине — до четверти кадра, в полёте — до восьмой
/**
 * Подробности домов: full — до скольких метров у здания видны рамы окон, трубы и буквы вывесок; tris — сколько треугольников
 * на все подробности: кончились — у остальных только балконы, пояса и крыша.
 */
const DETAIL = {
  low: { full: 60, tris: 120e3 },
  coarse: { full: 90, tris: 250e3 },
  medium: { full: 150, tris: 550e3 },
  high: { full: 220, tris: 1000e3 },
};
const EXPOSURE = 1.05;
const WARM = new THREE.Color('#ffdcae'); // свет ламп в доме ночью
const HIGH_EYE = 6000; // м: с такой высоты отдельных домов не видно — хватает общего вида
/**
 * Дальность, м: near — дома с цоколем и парапетом, mid — простые дома, trees — деревья;
 * ground — точек в рисунке земли на кусок 500 м: вблизи, поодаль, вдали. Дороги рядом — объёмные (CityRoads),
 * рисунок 2048² давал рывок 40–90 мс при загрузке в видеокарту и нужен только на «Красиво».
 */
const REACH = {
  low: { near: 250, mid: 1000, trees: 200, details: 130, ground: [512, 256, 128] },
  coarse: { near: 300, mid: 1300, trees: 300, details: 200, ground: [1024, 512, 256] },
  medium: { near: 600, mid: 2600, trees: 600, details: 380, ground: [1024, 512, 256] },
  high: { near: 900, mid: 3600, trees: 900, details: 450, ground: [2048, 1024, 512] },
};

/**
 * Фактура земли: у зелени — травинки, выгоревшие и сочные пятна, у асфальта и дворов — зерно. Рисунок общий
 * с дорогами, лежит по метрам города; вдали мельчает до ровного цвета сам (уменьшенные копии рисунка).
 */
const LAND_GRAIN = `#include <map_fragment>
vec3 land = diffuseColor.rgb;
float green = smoothstep(0.0, 0.05, land.g - max(land.r, land.b));
float pond = smoothstep(0.02, 0.1, land.b - land.r);
vec4 fine = texture2D(grain, vPit / 2.3);
vec4 wide = texture2D(grain, vPit / 61.0);
float tuft = fine.b * 0.6 + texture2D(grain, vPit / 9.7).b * 0.4;
vec3 lawn = land * (0.5 + tuft * 0.95) * mix(vec3(1.08, 1.0, 0.86), vec3(0.9, 1.02, 0.94), smoothstep(0.3, 0.7, wide.a));
vec3 stone = land * (0.8 + fine.r * 0.28 + (wide.a - 0.5) * 0.22);
diffuseColor.rgb = mix(mix(stone, lawn, green), land, pond);`;

/** Одна геометрия из списка треугольников нескольких зданий. */
function geometryOf(list) {
  const g = new THREE.BufferGeometry();
  for (const [name, key, size] of [['position', 'pos', 3], ['normal', 'nor', 3], ['uv', 'uv', 2], ['color', 'col', 3]]) {
    const all = new Float32Array(list.reduce((n, t) => n + t[key].length, 0));
    let at = 0;
    for (const t of list) {
      all.set(t[key], at);
      at += t[key].length;
    }
    g.setAttribute(name, new THREE.BufferAttribute(all, size));
  }
  return g;
}

/** Одна сетка, повторённая вверх n раз с шагом step. */
function stacked(geometry, material, n, step) {
  const m = new THREE.InstancedMesh(geometry, material, n);
  const at = new THREE.Matrix4();
  for (let k = 0; k < n; k++) m.setMatrixAt(k, at.makeTranslation(0, k * step, 0));
  m.computeBoundingSphere();
  return m;
}

export class CityView3D {
  /**
   * @param app — для прогулки: настройки, подсказки
   * @param on { select(id), moved({ x, y, radius }), pose({ x, y, yaw, dist, walking }), walk(on), houseFailed(id, error) }
   */
  constructor(host, doc, { app, quality = 'medium', coarse = false, loadHouse, on }) {
    this.host = host;
    this.doc = doc;
    this.on = on;
    this.loadHouse = loadHouse;
    this.quality = quality;
    this.coarse = coarse;
    this.low = quality === 'low';
    this.reach = REACH[this.low ? 'low' : coarse ? 'coarse' : quality] || REACH.medium;
    this.detail = DETAIL[this.low ? 'low' : coarse ? 'coarse' : quality] || DETAIL.medium;
    if (doc.meta.own) this.reach = { ...this.reach, mid: Math.max(this.reach.mid, 2900) }; // городок мал: виден целиком
    this._jobs = [];
    this.tiles = new Map();
    this.details = new Map(); // id → сетка подробностей
    this.houses = new Map(); // id → { ref, group }
    this.shared = new Set(); // материалы домов общие с редактором
    this._offPhoto = onPhotoLoaded(() => (this.dirty = true));
    this.selected = null;
    this.ground = (x, y) => cityGround(doc.meta, x, y);

    this.geometryOf = geometryOf;
    this.pit = { pitBox: { value: new THREE.Vector4() }, pitDir: { value: new THREE.Vector2(1, 0) } };
    this._indoor = 0; // 0 — на улице, 1 — в доме: глаз привыкает плавно
    this.entries = new CityEntries(doc, this.ground);
    this.interior = new CityInterior(this);

    const renderer = new THREE.WebGLRenderer({ antialias: !this.low, powerPreference: 'high-performance' });
    renderer.shadowMap.enabled = !this.low;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.shadowMap.autoUpdate = false;
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.toneMappingExposure = EXPOSURE;
    renderer.domElement.className = 'city-canvas';
    host.append(renderer.domElement);
    this.renderer = renderer;
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2('#dde7ee', 0.000018);
    this.camera = new THREE.PerspectiveCamera(50, 1, 1, 160000);
    this.sky = new Sky(renderer, this.scene);
    this.sky.envOn = !this.low;
    this.hemi = new THREE.HemisphereLight('#f4f8fc', '#8d8a7f', 1.25);
    this.sun = new THREE.DirectionalLight('#fff3e0', 2.6);
    this.sun.castShadow = !this.low;
    this.sun.shadow.mapSize.setScalar(quality === 'high' ? 4096 : 2048);
    this.sun.shadow.bias = -0.0005;
    this.scene.add(this.hemi, this.sun, this.sun.target);
    this.materials = new CityMaterials(this.low ? 2 : Math.min(8, renderer.capabilities.getMaxAnisotropy()), this.low ? 'low' : coarse ? 'coarse' : 'full');
    this.roads = new CityRoads(this); // асфальт, бордюры, тротуары, разметка
    this.root = new THREE.Group();
    this.terrain = new CityTerrain(doc.meta, this.ground, { low: this.low || coarse });
    this.scene.add(this.root, this.terrain.group);
    this.bridges = new CityBridges(this); // эстакады и путепроводы
    this.tunnels = new CityTunnels(this); // проезды и переходы под землёй
    const grade = this.low ? 'low' : coarse ? 'coarse' : quality;
    this.streets = new CityStreets(this, geometryOf); // машины, фонари, заборы, площадки
    this.trees = new CityTrees(this.root, (x, y) => this.streets.standAt(x, y), grade);
    this.traffic = new CityTraffic(this, grade); // едущие машины
    this.traffic.on = app.state.settings.cityTraffic !== false;

    this.controls = new MapControls(this.camera, renderer.domElement, { grabAt: (x, y) => this._groundHit(this._rayAt(x, y)) });
    Object.assign(this.controls, { maxPolarAngle: Math.PI * 0.49, minDistance: 12, maxDistance: 45000 });
    this.controls.addEventListener('change', () => (this.dirty = true));
    this.pad = new CameraPad(host, this.controls);
    this.pace = new Pace(() => this.resize());
    this.walk = new CityWalk(this, app);
    this.setNight(false);
    this.camera.position.set(-0.5, 0, -1); // первый взгляд — на юг, к горам
    this.frame();
    this._bind();
    this._observer = new ResizeObserver(() => this.resize());
    this._observer.observe(host);
    this._loop = this._loop.bind(this);
  }

  /** Общий вид карты и крупные здания подгрузились. */
  setFar({ overview, buildings }) {
    if (this.disposed) return;
    if (overview) this.terrain.setOverview(overview, this.materials.aniso);
    if (buildings) this.terrain.setBuildings(buildings);
    this.dirty = true;
  }

  get walking() {
    return this.walk.active;
  }

  /** Вокруг чего строить город и бросать тень: манекен или точка, на которую смотрят; dist — насколько далеко взгляд. */
  get focus() {
    if (!this.walking) {
      const t = this.controls.target;
      return { x: t.x, y: t.z, dist: this.camera.position.distanceTo(t) };
    }
    const p = this.walk.ctrl.pos;
    return { x: p.x, y: p.z, dist: 40 + (p.y - this.ground(p.x, p.z)) * 1.2 };
  }

  /** Показать весь город с высоты. */
  frame() {
    this.walk.stop();
    this.lookAt(0, 0, this.doc.meta.own ? 2600 : 9000);
  }

  /** Подлететь к точке; dist — откуда смотреть. Сторона света, куда смотрим, остаётся прежней. */
  lookAt(x, y, dist = 160) {
    if (this.walking) return this.walk.teleport({ x, y });
    this.controls.halt();
    const h = this.ground(x, y);
    const from = this.camera.position.clone().sub(this.controls.target).setY(0);
    if (from.lengthSq() < 1e-6) from.set(-0.5, 0, -1);
    from.normalize().multiplyScalar(dist * 0.93).setY(dist * 0.6);
    this.controls.target.set(x, h + 8, y);
    this.camera.position.copy(this.controls.target).add(from);
    this.controls.update();
    this.dirty = true;
  }

  /** Загруженные квадраты поменялись или сместился взгляд: что построить, что перестроить, что убрать. */
  sync() {
    const { x, y } = this.focus;
    const { meta } = this.doc;
    const R = this.reach;
    for (const key of this.tiles.keys()) if (!this.doc.tiles.has(key) || tileDistance(meta, key, x, y) > R.mid * 1.5 + meta.tile) this._dropTile(key);
    const jobs = [];
    const half = meta.tile / 2;
    for (const key of this.doc.tiles.keys()) {
      const d = tileDistance(meta, key, x, y);
      const t = this.tiles.get(key);
      if (d > R.mid && !t) continue;
      // запас: на границе дальности квадрат не перестраивается туда-сюда
      const near = d <= (t?.near ? R.near * 1.4 : R.near);
      if (!t?.ready || t.near !== near) jobs.push({ id: `${key} дома`, key, d, run: () => this._tileJob(key, near) });
      if (!t?.ready) continue;
      t.quarters.forEach((q, i) => {
        const dq = Math.hypot(Math.max(q.x - x, 0, x - q.x - half), Math.max(q.y - y, 0, y - q.y - half));
        const px = R.ground[dq < 250 ? 0 : dq < 900 ? 1 : 2];
        if (px > q.px || px < q.px / 2 || q.rev !== t.tile.rev) jobs.push({ id: `${key} земля ${i}`, key, d: dq + 50, run: () => this._quarterJob(q, px, t) });
        if (q.trees && dq > R.trees * 1.5) this._dropTrees(t, q);
        else if ((!q.trees || q.treesRev !== t.tile.rev) && dq <= R.trees) jobs.push({ id: `${key} деревья ${i}`, key, d: dq + 100, run: () => this._treesJob(t, q) });
        for (const { c, d: dc } of this.roads.around(q, x, y)) {
          if (this.roads.want(t, c, dc)) jobs.push({ id: `${key} дороги ${c.key}`, key, d: dc + 60, run: () => this.roads.job(t, q, c) });
          if (this.bridges.want(t, c, dc)) jobs.push({ id: `${key} мосты ${c.key}`, key, d: dc + 70, run: () => this.bridges.job(t, q, c) });
          if (this.tunnels.want(t, c, dc)) jobs.push({ id: `${key} тоннели ${c.key}`, key, d: dc + 65, run: () => this.tunnels.job(t, q, c) });
        }
        if (this.streets.want(t, q, dq)) jobs.push({ id: `${key} улицы ${i}`, key, d: dq + 120, run: () => this.streets.job(t, q) });
      });
    }
    this._jobs = jobs.filter((j) => j.id !== this._job?.id).sort((a, b) => a.d - b.d);
    this.dirty = true;
  }

  /** Догрузился квадрат карты: строить его и сделать его дома твёрдыми для манекена. */
  tileLoaded() {
    this._moveEntries();
    this.sync();
    this.walk.world?.reset();
  }

  /**
   * Соседи изменились — у здания дверь могла оказаться на другой стене. Там, где гуляют, она остаётся;
   * нарисованные подробности с прежней дверью убираем: построятся заново.
   */
  _moveEntries() {
    const { active, job } = this.interior;
    const was = new Map([...this.details.keys()].map((id) => [id, this.entries.known.get(id)?.front]));
    this.entries.reset([active?.b.id, job?.b.id]);
    for (const [id, front] of was) {
      const b = this.doc.view(id);
      if (b && this.entries.of(b).front !== front) this._remove(this.details, id);
    }
    this._detailsAt = null;
  }

  /** Построено всё, что нужно вокруг. */
  get settled() {
    return !this._job && !this._jobs.length;
  }

  /** Кусочек работы за кадр. */
  _work() {
    if (this.settled) return;
    // пока летим, кадр важнее: стоим — строим быстрее
    const [share, most] = this._rest < 4 ? [0.12, 16] : [0.25, 60];
    const end = performance.now() + Math.max(BUDGET, Math.min(most, (this._frame || 0) * share));
    do {
      this._job ||= this._next();
      if (!this._job) break;
      if (this._job.steps.next().done) {
        this._job = null;
        this.sync(); // следующий шаг для этого места: земля чётче, деревья
      }
    } while (performance.now() < end);
    this.dirty = true;
  }

  _next() {
    const j = this._jobs.shift();
    return j ? { ...j, steps: j.run() } : null;
  }

  /** Квадрат: земля и дома; появляется целиком, а до того на его месте — общий вид. */
  *_tileJob(key, near) {
    const tile = this.doc.tiles.get(key);
    let t = this.tiles.get(key);
    if (!t) {
      t = { tile, group: new THREE.Group(), quarters: [], shells: [], near, ready: false };
      this.tiles.set(key, t);
      const half = tile.size / 2;
      for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
        const q = { x: tile.x + i * half, y: tile.y + j * half, size: half, tile, px: 0, trees: null };
        q.mesh = this._groundMesh(q);
        t.quarters.push(q);
        t.group.add(q.mesh);
        yield* this._quarterJob(q, this.reach.ground[2]);
        yield;
      }
    }
    yield* this._shellsJob(key, near);
    if (t.ready) return;
    t.ready = true;
    this._detailsAt = null; // подробности ближних домов — и в этом квадрате
    this.root.add(t.group);
    if (t.again) for (const _ of this._shellsJob(key, near)); // eslint-disable-line no-unused-vars
    this.terrain.setBuilt([...this.tiles].filter(([, v]) => v.ready).map(([k]) => k));
  }

  _dropTile(key) {
    const t = this.tiles.get(key);
    if (this._job?.key === key) this._job = null;
    this._jobs = this._jobs.filter((j) => j.key !== key);
    this.root.remove(t.group);
    for (const q of t.quarters) {
      this._dropTrees(t, q);
      this.streets.drop(t, q);
      this.bridges.dropAll(t, q);
      this.tunnels.dropAll(t, q);
      this.roads.dropAll(t, q);
      q.fresh?.dispose();
      q.mesh.material.map?.dispose();
      q.mesh.material.dispose();
    }
    t.group.traverse((o) => o.geometry?.dispose());
    this.tiles.delete(key);
    this.terrain.setBuilt([...this.tiles].filter(([, v]) => v.ready).map(([k]) => k));
    for (const map of [this.details, this.houses]) for (const [id, v] of map) if (v.tile === key) this._remove(map, id);
    this._shadowDirty = this.dirty = true;
  }

  _remove(map, id) {
    const v = map.get(id);
    if (v?.mesh) {
      this.root.remove(v.mesh);
      disposeTree(v.mesh);
    }
    map.delete(id);
  }

  /** Нарисовать землю куска с нужной чёткостью. */
  *_quarterJob(q, px, t = null) {
    const { rev } = q.tile;
    const canvas = Object.assign(document.createElement('canvas'), { width: px, height: px });
    const k = px / q.size;
    const ctx = canvas.getContext('2d');
    ctx.setTransform(k, 0, 0, k, -q.x * k, -q.y * k);
    drawCityGround(ctx, q.tile, Math.min(1, 1 / k), q);
    yield;
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = this.materials.aniso;
    // рисунок уже в видеопамяти — холст в памяти браузера больше не нужен
    map.onUpdate = () => (canvas.width = canvas.height = 1);
    // в видеопамять — отдельным шагом: несколько рисунков в одном кадре — рывок
    q.fresh?.dispose(); // прежний заход бросили на полпути
    q.fresh = map;
    this.renderer.initTexture(map);
    yield;
    q.fresh = null;
    q.mesh.material.map?.dispose();
    q.mesh.material.map = map;
    q.px = px;
    q.rev = rev;
    // свой тоннель появился, сдвинулся или исчез — и вырез в земле тоже
    if (t && q.pits !== q.tile.pits) {
      const old = q.mesh;
      q.mesh = this._groundMesh(q, old.material);
      t.group.add(q.mesh);
      t.group.remove(old);
      old.traverse((m) => m.geometry.dispose());
      for (const c of q.cells || []) this.tunnels.cover(t, c.key);
    }
  }

  /** Земля четверти квадрата; над выемками тоннелей — вырез, закрытый крышками: их убирает CityTunnels. */
  _groundMesh(q, material = this._pitted(new THREE.MeshStandardMaterial({ roughness: 0.97 }))) {
    const n = Math.round(q.size / GRID);
    const pos = [];
    const nor = [];
    const uv = [];
    const idx = [];
    const pits = (q.pits = q.tile.pits || []).filter(({ bb }) => bb.minX < q.x + q.size && bb.maxX > q.x && bb.minY < q.y + q.size && bb.maxY > q.y);
    for (let j = 0; j <= n; j++) {
      for (let i = 0; i <= n; i++) {
        const x = q.x + (i / n) * q.size;
        const y = q.y + (j / n) * q.size;
        pos.push(x, this.ground(x, y), y);
        const v = [this.ground(x - GRID, y) - this.ground(x + GRID, y), 2 * GRID, this.ground(x, y - GRID) - this.ground(x, y + GRID)];
        const l = Math.hypot(...v);
        nor.push(v[0] / l, v[1] / l, v[2] / l);
        uv.push(i / n, 1 - j / n);
        if (i < n && j < n && !pits.some(({ bb }) => bb.minX < x + GRID && bb.maxX > x && bb.minY < y + GRID && bb.maxY > y)) {
          const a = j * (n + 1) + i;
          idx.push(a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2);
        }
      }
    }
    const lids = pits.length ? this._cutGround(q, pits, { pos, nor, uv, idx }) : new Map();
    const mesh = (index) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(index);
      const m = new THREE.Mesh(g, material);
      m.receiveShadow = true;
      return m;
    };
    const m = mesh(idx);
    for (const [cell, index] of lids) m.add(Object.assign(mesh(index), { userData: { cell } }));
    return m;
  }

  /** Клетки земли, которых касаются выемки: остаток — в общую сетку, вырезанное — крышками по кускам в 250 м. */
  _cutGround(q, pits, { pos, nor, uv, idx }) {
    const lids = new Map();
    const n = Math.round(q.size / GRID);
    const near = [...pits];
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const [x, y] = [q.x + i * GRID, q.y + j * GRID];
        const here = near.filter(({ bb }) => bb.minX < x + GRID && bb.maxX > x && bb.minY < y + GRID && bb.maxY > y);
        if (!here.length) continue;
        const a = j * (n + 1) + i;
        const at = (k) => ({ x: pos[k * 3], y: pos[k * 3 + 2], h: pos[k * 3 + 1] });
        for (const tri of [
          [a, a + 1, a + n + 1],
          [a + 1, a + n + 2, a + n + 1],
        ]) {
          const [A, B, C] = tri.map(at);
          const det = (B.x - A.x) * (C.y - A.y) - (C.x - A.x) * (B.y - A.y);
          const put = (poly, into) => {
            const from = pos.length / 3;
            for (const p of poly) {
              const u = ((p.x - A.x) * (C.y - A.y) - (C.x - A.x) * (p.y - A.y)) / det;
              const v = ((B.x - A.x) * (p.y - A.y) - (p.x - A.x) * (B.y - A.y)) / det;
              pos.push(p.x, A.h + (B.h - A.h) * u + (C.h - A.h) * v, p.y);
              for (let k = 0; k < 3; k++) nor.push(nor[tri[0] * 3 + k] * (1 - u - v) + nor[tri[1] * 3 + k] * u + nor[tri[2] * 3 + k] * v);
              uv.push((p.x - q.x) / q.size, 1 - (p.y - q.y) / q.size);
            }
            for (let k = 1; k < poly.length - 1; k++) into.push(from, from + k + 1, from + k);
          };
          const { out, holes } = splitByPits([A, B, C].map((p) => ({ x: p.x, y: p.y })), here);
          for (const p of out) put(p, idx);
          const cell = `${Math.floor(x / 250)}_${Math.floor(y / 250)}`;
          if (holes.length && !lids.has(cell)) lids.set(cell, []);
          for (const p of holes) put(p, lids.get(cell));
        }
      }
    }
    return lids;
  }

  /** Земля с вырезом под подвал открытого дома: иначе она перекрывала бы лестницу вниз. */
  _pitted(material) {
    material.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.pit, { grain: { value: this.roads.grain } });
      s.vertexShader = `varying vec2 vPit;\n${s.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\nvPit = (modelMatrix * vec4(position, 1.0)).xz;');
      s.fragmentShader = `uniform vec4 pitBox;\nuniform vec2 pitDir;\nuniform sampler2D grain;\nvarying vec2 vPit;\n${s.fragmentShader}`.replace(
        'void main() {',
        'void main() {\nvec2 pq = vPit - pitBox.xy;\nif (abs(dot(pq, pitDir)) < pitBox.z && abs(dot(pq, vec2(-pitDir.y, pitDir.x))) < pitBox.w) discard;',
      ).replace('#include <map_fragment>', LAND_GRAIN);
    };
    material.customProgramCacheKey = () => 'city-pit';
    return material;
  }

  /** Вырез в земле по контуру подвала; null — убрать. */
  setPit(poly) {
    const r = poly ? minRect(poly) : { x: 0, y: 0, w: 0, d: 0, angle: 0 };
    const a = (r.angle * Math.PI) / 180;
    this.pit.pitBox.value.set(r.x, r.y, r.w / 2, r.d / 2);
    this.pit.pitDir.value.set(Math.cos(a), Math.sin(a));
  }

  /** Габариты зданий с портиками, навесами и аркадами: деревьям там не расти. */
  _porches(tile) {
    return this.doc.views(tile.key).filter((b) => b.parts && !b.house).map((b) => {
      const [r, o] = [partsReach(b), bboxOf(b.points)];
      return { minX: o.minX - r, minY: o.minY - r, maxX: o.maxX + r, maxY: o.maxY + r };
    });
  }

  *_treesJob(t, q) {
    const { rev } = q.tile;
    // на месте памятника или пристройки узнаваемого здания деревьям не расти
    const mid = q.tile.size / 2;
    const marks = [...this.doc.marks().filter((m) => Math.max(Math.abs(m.x - q.tile.x - mid), Math.abs(m.y - q.tile.y - mid)) < mid + (m.r || 70)).map((m) => [m, null]), ...q.tile.buildings.filter((b) => b.mark).map((b) => [b.mark, this.doc.view(b.id)])];
    const busy = [...marks.flatMap(([m, b]) => landmarkBoxes(m, b, this.ground)), ...this._porches(q.tile)];
    const list = cityTrees(q.tile, this.trees.limit, q).filter((p) => !busy.some((b) => p.x > b.minX - 2 && p.x < b.maxX + 2 && p.y > b.minY - 2 && p.y < b.maxY + 2));
    yield;
    this._dropTrees(t, q);
    q.treesRev = rev;
    const meshes = yield* this.trees.plantSteps(q, list, q.tile.areas);
    q.trees = meshes;
    if (q.trees.length) t.group.add(...q.trees);
    this._shadowDirty = true;
  }

  _dropTrees(t, q) {
    if (q.trees?.length) t.group.remove(...q.trees);
    this.trees.drop(q);
    q.trees = null;
  }

  /** Перестроить дома квадрата сразу: правку должно быть видно без ожидания. */
  _shells(key) {
    const t = this.tiles.get(key);
    if (!t) return;
    if (!t.ready) {
      t.again = true; // достроится — перестроим
      return;
    }
    if (this._job?.key === key) {
      this._job = null; // начатое строилось по прежним данным
      this.sync();
    }
    for (const _ of this._shellsJob(key, t.near)); // eslint-disable-line no-unused-vars
  }

  /** Коробки квадрата: по сетке на облик, все здания вместе. */
  *_shellsJob(key, near) {
    const t = this.tiles.get(key);
    const bins = new Map();
    const { pits } = t.tile;
    const pit = pits?.length ? (x, y) => inPits(pits, { x, y }, 0.4) : null;
    let n = 0;
    const put = (name, parts, id, mark) => {
      const list = parts.filter((x) => x.pos.length);
      if (!list.length) return;
      if (!bins.has(name)) bins.set(name, { list: [], ranges: [], n: 0 });
      const bin = bins.get(name);
      bin.list.push(...list);
      bin.n += list.reduce((s, x) => s + x.pos.length / 9, 0);
      bin.ranges.push({ end: bin.n, id, mark });
    };
    for (const b of this.doc.views(key)) {
      if (b.house && !this.houses.get(b.id)?.failed) {
        this._placeHouse(b);
        // пока проект грузится, на его месте прежняя коробка
        if (this.houses.get(b.id)?.mesh) continue;
      } else if (!b.house && this.houses.has(b.id)) this._remove(this.houses, b.id);
      if (++n % 30 === 0) yield;
      const s = buildingShell(b, this.ground, { simple: !near, pit });
      put(b.glass ? 'curtain' : b.look, [s.wall], b.id);
      const plain = [s.plain];
      if (b.mark) plain.push(landmarkParts(b.mark, b, this.ground));
      if (b.parts) plain.push(userParts(b, this.ground, { simple: !near }).t);
      put('', plain, b.id);
    }
    for (const m of this.doc.marks(key)) put('', [landmarkParts(m, null, this.ground)], null, m);
    const shells = [];
    for (const [name, bin] of bins) {
      yield;
      const m = new THREE.Mesh(geometryOf(bin.list), name ? this.materials.wall(name) : this.materials.plain);
      m.castShadow = m.receiveShadow = true;
      m.userData.ranges = bin.ranges;
      shells.push(m);
    }
    for (const m of t.shells) {
      t.group.remove(m);
      m.geometry.dispose();
    }
    t.shells = shells;
    t.near = near;
    if (t.shells.length) t.group.add(...t.shells);
    const open = this.interior.active?.b;
    if (open?.tile === key) {
      this._hidden = null; // сетки новые: спрятать здание в них заново
      this.hideBuilding(open.id, true);
    }
    this._shadowDirty = this.dirty = true;
  }

  /**
   * Спрятать нарисованное здание, пока на его месте открыт настоящий дом, или вернуть.
   * В общей сетке квадрата треугольники здания схлопываются в точку: перестраивать квадрат не нужно.
   */
  hideBuilding(id, on) {
    const house = this.houses.get(id)?.mesh;
    if (house) for (const m of house.children) m.visible = !on || (!!m.userData.footing && !this.interior.active?.pits.length);
    if (on) this._remove(this.details, id);
    this._detailsAt = null;
    for (const { mesh, at, copy } of this._hidden || []) {
      mesh.geometry.attributes.position.array.set(copy, at);
      touch(mesh, at, copy.length);
    }
    this._hidden = null;
    if (on) {
      this._hidden = [];
      for (const mesh of this.tiles.get(this.doc.byId.get(id)?.tile)?.shells || []) {
        const { ranges } = mesh.userData;
        const i = ranges.findIndex((r) => r.id === id);
        if (i < 0) continue;
        const at = (ranges[i - 1]?.end || 0) * 9;
        const array = mesh.geometry.attributes.position.array;
        this._hidden.push({ mesh, at, copy: array.slice(at, ranges[i].end * 9) });
        array.fill(0, at, ranges[i].end * 9);
        touch(mesh, at, ranges[i].end * 9 - at);
      }
    }
    this.redraw();
  }

  /** Кадр и тень — заново. */
  redraw() {
    this._shadowDirty = this.dirty = true;
  }

  /** Подробности здания: балконы, входы, крыльцо. live — в нём гуляют. */
  detailsOf(b, live = false, full = true) {
    return buildingDetails(b, this.ground, { front: this.entries.of(b).front, live, full });
  }

  /** Здания поменялись: перестроить их квадраты. */
  update(ids, tiles = []) {
    this.interior.changed(ids);
    this._moveEntries();
    const keys = new Set(tiles);
    for (const id of ids) {
      this._remove(this.details, id);
      const b = this.doc.view(id);
      const h = this.houses.get(id);
      if (h && (!b || b.own || h.ref !== b.house || h.turn !== b.turn)) this._remove(this.houses, id);
      if (b) keys.add(b.tile);
    }
    // снесли или закрыли своим: дома-проекты и подробности уходят вместе со зданием
    for (const map of [this.details, this.houses]) for (const [id, v] of map) if (keys.has(v.tile) && !this.doc.byId.has(id)) this._remove(map, id);
    for (const k of keys) this._shells(k);
    this.streets.touch(keys);
    this.roads.touch(keys);
    this.sync();
    this.walk.world?.reset();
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
        entry.project = project;
        this._remove(this.details, b.id); // балконы прежнего здания
        this.root.add(entry.mesh);
        this._shells(b.tile);
        this.roads.touch([b.tile]);
        this.streets.touch([b.tile]); // дом бывает шире прежнего здания: заборы и машины — вокруг него
        this.sync();
        this.walk.world?.reset();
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
    const src = buildScene(p, { activeLevelId: top, cutaway: false, roofs: true, furniture: false, textures: !this.low, layers: {}, edges: false, scenery: false, copies: false });
    src.updateMatrixWorld(true);
    const bins = new Map(); // типовой этаж — отдельно: он собран один раз и повторён копиями
    src.traverse((o) => {
      if (!o.isMesh || Array.isArray(o.material)) return;
      let level = null;
      for (let a = o; a; a = a.parent) {
        if (a.name === 'site' || !a.visible) return;
        if (a.parent === src) level = p.levels.find((l, i) => repeatOf(p, l) > 1 && isStoreyPart(a, i)) || null;
      }
      let g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
      if (!g.attributes.normal) g.computeVertexNormals();
      if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      g = g.applyMatrix4(o.matrixWorld);
      const key = `${o.material.uuid}|${level?.id || ''}`;
      if (!bins.has(key)) bins.set(key, { material: o.material, level, list: [] });
      bins.get(key).list.push(g);
    });
    disposeTree(src);
    const out = new THREE.Group();
    for (const { material, level, list } of bins.values()) {
      this.shared.add(material);
      const m = level ? stacked(mergeAll(list), material, repeatOf(p, level), levelStep(level)) : new THREE.Mesh(mergeAll(list), material);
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
      m.userData.footing = true;
      out.add(m);
    }
    out.userData.outline = base.length > 2 ? offsetHull(base, 0.8).map((q) => toWorld(q, at.x, at.y, at.angle)) : b.points;
    out.position.set(at.x, high, at.y);
    out.rotation.y = (-at.angle * Math.PI) / 180;
    return out;
  }

  /** Подробности ближним домам: ближние первыми, понемногу за кадр. */
  _near() {
    const eye = this.camera.position;
    const reach = this.reach.details;
    const at = `${Math.round(eye.x / 15)},${Math.round(eye.y / 15)},${Math.round(eye.z / 15)},${this.tiles.size}`;
    if (at !== this._detailsAt) {
      this._detailsAt = at;
      const want = [];
      const fromEye = (b) => Math.hypot(b.x - eye.x, b.y - eye.z, eye.y - this.ground(b.x, b.y));
      for (const [key, t] of this.tiles) {
        if (!t.ready || tileDistance(this.doc.meta, key, eye.x, eye.z) > reach) continue;
        for (const b of t.tile.buildings) if (fromEye(b) < reach) want.push({ id: b.id, d: fromEye(b) });
      }
      want.sort((a, b) => a.d - b.d).splice(this.low ? 25 : 120);
      const keep = new Map(want.map((w) => [w.id, w.d]));
      this._tris = 0;
      for (const [id, v] of [...this.details]) {
        if (!keep.has(id)) this._remove(this.details, id);
        else this._tris += v.tris;
      }
      // рамы окон — только рядом; запас 20 %: на границе здание не перестраивается туда-сюда
      const { full } = this.detail;
      this._queue = want.filter(({ id, d }) => {
        const had = this.details.get(id);
        return !had || had.full !== d < (had.full ? full * 1.2 : full);
      });
    }
    const t0 = performance.now();
    while (this._queue?.length && performance.now() - t0 < BUDGET) {
      const { id, d } = this._queue.shift();
      const b = this.doc.view(id);
      if (!b || this.houses.get(id)?.mesh || this.interior.active?.b.id === id) continue;
      const had = this.details.get(id);
      const full = d < this.detail.full * (had?.full ? 1.2 : 1);
      this._tris -= had?.tris || 0;
      const rich = full && this._tris < this.detail.tris;
      if (had && had.rich === rich) {
        had.full = full; // места под рамы нет — оставляем, как было
        this._tris += had.tris;
        continue;
      }
      const tris = this.detailsOf(b, false, rich);
      this._remove(this.details, id);
      const entry = { tile: b.tile, mesh: null, full, rich, tris: tris.pos.length / 9 };
      this._tris += entry.tris;
      this.details.set(id, entry);
      if (!tris.pos.length) continue;
      entry.mesh = new THREE.Mesh(geometryOf([tris]), this.materials.plain);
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

  _rayAt(clientX, clientY) {
    const r = this.renderer.domElement.getBoundingClientRect();
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, 1 - ((clientY - r.top) / r.height) * 2), this.camera);
    return ray.ray;
  }

  pick(clientX, clientY) {
    const ray = new THREE.Raycaster();
    ray.ray.copy(this._rayAt(clientX, clientY));
    ray.camera = this.camera;
    const hit = ray.intersectObjects(this.root.children, true)[0];
    if (!hit) {
      const point = this._groundHit(ray.ray);
      return point && { id: null, point };
    }
    if (hit.object.userData.building) return { id: hit.object.userData.building, point: hit.point };
    const part = hit.object.userData.ranges?.find((x) => hit.faceIndex < x.end);
    return { id: part?.id || null, mark: part?.mark, point: hit.point };
  }

  /** Нажали: здание — выбрать, памятник — рассказать, что это. */
  _click(e) {
    const hit = this.pick(e.clientX, e.clientY);
    if (hit?.mark) this.on.mark?.(hit.mark);
    else this.on.select(hit?.id || null);
  }

  /** Где луч упирается в землю там, где квадраты ещё не построены. */
  _groundHit({ origin, direction }) {
    const p = origin.clone();
    for (let i = 0; i < 400; i++) {
      const gap = p.y - this.ground(p.x, p.z);
      if (gap < 1) return p;
      p.addScaledVector(direction, Math.max(1, gap * 0.4));
      if (p.distanceTo(origin) > 90000) return null;
    }
    return p;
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
    this._skyLight();
    this.scene.fog.color.copy(horizon);
    this.sky.set({ zenith: new THREE.Color(on ? '#0b1222' : '#4a86cc'), horizon, ground, sunDir: dir, day });
    this.terrain.setNight(on);
    this.streets.setNight(on);
    this.traffic.setNight(!!on);
    this.materials.setNight(on ? 1 : 0);
    this._shadowDirty = this.dirty = true;
  }

  /** Тень — вокруг того места, куда смотрят: на весь город карты не хватит. */
  _shadow() {
    if (this.low) return;
    const now = performance.now();
    // тень идёт за манекеном; на телефоне и с высоты — реже или никогда
    if (this.walking && this.walk.stirring && this.walk.height < 60 && now - (this._shadeAt || 0) > (this.coarse || this.walk.height > 12 ? 120 : 30)) {
      this._shadeAt = now;
      this.renderer.shadowMap.needsUpdate = true;
    }
    const f = this.focus;
    const t = new THREE.Vector3(f.x, this.ground(f.x, f.y), f.y);
    const r = Math.min(700, Math.max(90, f.dist * 0.9));
    const last = this._shadowAt;
    const near = last && Math.hypot(last.x - t.x, last.z - t.z) < r * 0.2 && Math.abs(last.r - r) < r * 0.25;
    // город вокруг ещё строится: тень новых домов — раз в четверть секунды, а не на каждый кусок
    if (near && (!this._shadowDirty || (!this.settled && now - last.at < 250))) return;
    this._shadowAt = { x: t.x, z: t.z, r, at: now };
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
      this._movedAt = this._tick = null; // пока 3D не было видно, квадраты вокруг могли выгрузить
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
    if (this.walking) {
      this.walk.update(Math.min(0.05, this._tick ? (now - this._tick) / 1000 : 0.016));
      this.dirty = true;
    } else this.controls.update();
    this._frame = this._tick ? now - this._tick : 0;
    this._tick = now;
    this._work();
    // нажали «Зайти внутрь» и ждут — собираем быстрее, чем мимоходом
    const wait = this.interior.job && this.interior.job.b.id === this._entered;
    if (this.interior.work(wait ? Math.max(ENTER_BUDGET, Math.min(160, this._frame * 0.4)) : Math.max(this.interior.urgent ? 2 * BUDGET : BUDGET, Math.min(80, this._frame * 0.3)))) this.dirty = true;
    this._near();
    const green = this.trees.update(this.camera.position, now);
    if (green.gathered) this._shadowDirty = this.dirty = true;
    const props = this.streets.update(this.camera.position);
    if (this.traffic.update(now) || green.sway || props) this.dirty = true;
    if (!this.dirty) {
      this.pace.tick(null);
      this._last = null;
      return;
    }
    this.dirty = false;
    if (!this.low) this.pace.tick(this._last && this.settled ? now - this._last : null);
    this._last = now;
    const eye = this.camera.position;
    if (!this.walking) {
      this._hold();
      this.pad.update();
    }
    this.interior.update(this._frame ? Math.min(0.05, this._frame / 1000) : 0.016);
    this._adaptEye();
    // сколько кадров подряд взгляд стоит на месте
    this._rest = this._eye?.equals(eye) ? (this._rest || 0) + 1 : 0;
    this._eye = eye.clone();
    const f = this.focus;
    const near = this.walking ? (this.walk.within ? 0.08 : this.walk.flying ? 0.4 : 0.15) : Math.min(20, Math.max(0.5, f.dist * 0.02));
    if (Math.abs(near - this.camera.near) / this.camera.near > 0.15) {
      this.camera.near = near;
      this.camera.updateProjectionMatrix();
    }
    this.sky.follow(this.camera);
    this._shadow();
    this.renderer.render(this.scene, this.camera);
    this.drawn = (this.drawn || 0) + 1;
    const radius = f.dist > HIGH_EYE ? 0 : this.reach.mid;
    const at = `${Math.round(f.x / 60)},${Math.round(f.y / 60)},${radius}`;
    if (at !== this._movedAt) {
      this._movedAt = at;
      this.sync();
      this.on.moved({ x: f.x, y: f.y, radius });
    }
    if (now - (this._posedAt || 0) < 60) return;
    this._posedAt = now;
    const p = this.walking ? { x: f.x, y: f.y } : { x: eye.x, y: eye.z };
    const dir = this.camera.getWorldDirection(new THREE.Vector3());
    this.on.pose({ ...p, yaw: this.walking ? this.walk.cam.yaw : Math.atan2(dir.x, dir.z), dist: f.dist, walking: this.walking });
  }

  /** Камера не уходит под землю, а взгляд — за край города. */
  _hold() {
    const t = this.controls.target;
    const b = cityBounds(this.doc.meta);
    const nx = Math.min(b.maxX - 1, Math.max(b.minX + 1, t.x));
    const nz = Math.min(b.maxY - 1, Math.max(b.minY + 1, t.z));
    const shift = new THREE.Vector3(nx - t.x, this.ground(nx, nz) + 8 - t.y, nz - t.z);
    const eye = this.camera.position;
    if (shift.lengthSq() > 1e-4) {
      t.add(shift);
      eye.add(shift);
    }
    eye.y = Math.max(eye.y, this.ground(eye.x, eye.z) + 1.7);
  }

  /** Пойти пешком от точки (или оттуда, куда смотрим). */
  startWalk(at = null) {
    const t = this.controls.target;
    this.walk.start({ at: at || { x: t.x, y: t.z } });
    this.controls.halt();
    this.controls.enabled = false;
    this._movedAt = null;
    this.on.walk(true);
  }

  /** Встать на крыльцо здания лицом к двери. @returns {boolean} есть ли у него вход */
  enter(id) {
    const b = this.doc.view(id);
    if (!b) return false;
    const e = b.house ? null : this.entries.of(b).list[0];
    if (!e && !b.house) return false;
    const at = e
      ? { x: e.x + e.out.x * 0.9, y: e.y + e.out.y * 0.9, up: e.floor, yaw: Math.atan2(-e.out.x, -e.out.y) }
      : this._houseDoor(b);
    this.startWalk(at);
    this._door = b.house ? { id, at } : null;
    this._entered = id;
    this.interior.open(id);
    if (this.interior.active?.door) this.toDoor(this.interior.active);
    return true;
  }

  /** «Зайти внутрь» дома-проекта: дверь известна, когда он собран. Кто уже ушёл гулять, того не переносим. */
  toDoor({ b, door, origin }) {
    const d = this._door;
    const p = this.walk.ctrl.pos;
    if (d?.id !== b.id) return;
    this._door = null;
    if (Math.hypot(p.x - d.at.x, p.z - d.at.y) < 1.5) this.walk.teleport({ x: door.x + origin.x, y: door.y + origin.y, yaw: door.yaw });
  }

  /** Перед домом-проектом: у середины самой длинной стены, лицом к дому. */
  _houseDoor(b) {
    const pts = this.houses.get(b.id)?.mesh?.userData.outline || b.points;
    let best = null;
    pts.forEach((p, i) => {
      const q = pts[(i + 1) % pts.length];
      const L = Math.hypot(q.x - p.x, q.y - p.y);
      if (!best || L > best.L) best = { L, x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
    });
    const d = Math.hypot(best.x - b.rect.x, best.y - b.rect.y) || 1;
    const [dx, dy] = [(best.x - b.rect.x) / d, (best.y - b.rect.y) / d];
    return { x: best.x + dx * 3, y: best.y + dy * 3, yaw: Math.atan2(-dx, -dy) };
  }

  /** Внутри глаз привыкает к полутьме — кадр светлее, ночью «включён» свет; на улице — как было. */
  _adaptEye() {
    const to = this.walk.within ? 1 : 0;
    if (this._indoor === to) return;
    const k = Math.abs(to - this._indoor) < 0.02 ? to : this._indoor + (to - this._indoor) * 0.1;
    this._indoor = k;
    this.renderer.toneMappingExposure = EXPOSURE * (1 + 0.25 * k);
    this._skyLight();
    this.dirty = true;
  }

  /** Рассеянный свет: днём и ночью — от неба, ночью в доме — тёплый, как от включённых ламп. */
  _skyLight() {
    const k = this.night ? this._indoor : 0;
    // на «Быстро» нет отражённого света неба — добавляем рассеянный, иначе теневые стены чёрные
    this.hemi.intensity = (this.night ? 0.7 + 1.9 * k : 1.25) * (this.low ? 1.7 : 1);
    this.hemi.color.set(this.night ? '#6f86ba' : '#f4f8fc').lerp(WARM, k);
  }

  /** Прогулка кончилась: смотрим на то же место сверху. */
  _walkEnded(p) {
    this.controls.enabled = true;
    const h = Math.max(0, p.y - this.ground(p.x, p.z));
    this.controls.target.set(p.x, this.ground(p.x, p.z) + 8, p.z);
    this.lookAt(p.x, p.z, Math.max(90, h * 1.6));
    this._movedAt = null;
    this.on.walk(false);
  }

  _bind() {
    const el = this.renderer.domElement;
    let down = null;
    el.addEventListener('pointerdown', (e) => (down = down || !e.isPrimary ? null : { x: e.clientX, y: e.clientY }));
    el.addEventListener('pointerup', (e) => {
      if (down && !this.walking && e.button === 0 && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 6) this._click(e);
      down = null;
    });
    el.addEventListener('pointercancel', () => (down = null));
    // видеопамять отобрали и вернули (телефон свернул браузер): рисунки земли готовим заново
    el.addEventListener('webglcontextrestored', () => {
      for (const t of this.tiles.values()) for (const q of t.quarters) q.px = 0;
      this._shadowDirty = true;
      this.sync();
    });
    el.addEventListener('dblclick', (e) => {
      if (this.walking) return;
      const p = this.pick(e.clientX, e.clientY)?.point;
      if (p) this.controls.glide({ target: new THREE.Vector3(p.x, this.ground(p.x, p.z) + 8, p.z), dist: Math.max(120, this.controls.getDistance() * 0.5) });
    });
  }

  dispose() {
    this.walk.stop(true);
    this.interior.close();
    this.disposed = true;
    this._observer.disconnect();
    this.controls.dispose();
    for (const key of [...this.tiles.keys()]) this._dropTile(key);
    this.select(null);
    this._offPhoto();
    this.materials.dispose();
    this.tunnels.dispose();
    this.streets.dispose();
    this.roads.dispose();
    this.trees.dispose();
    this.traffic.dispose();
    // отвязать общие материалы и рисунки от этого рендерера, иначе они держат его в памяти;
    // редактор при следующем кадре загрузит их себе заново
    for (const m of this.shared) {
      for (const v of Object.values(m)) if (v?.isTexture) v.dispose();
      m.dispose();
    }
    this.terrain.dispose();
    this.sky.setEnv(false);
    this.sky.pmrem?.dispose();
    this.sky.dome.geometry.dispose();
    this.sky.dome.material.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }
}

/** Часть сетки поменялась — в видеокарту уйдёт только она. */
function touch(mesh, at, count) {
  const attr = mesh.geometry.attributes.position;
  attr.addUpdateRange(at, count);
  attr.needsUpdate = true;
}

/** Выпуклый контур вокруг точек с запасом pad. */
function offsetHull(points, pad) {
  const hull = convexHull(points);
  return insetPolygon(hull, hull.map(() => -pad));
}
