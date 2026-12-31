/**
 * Здание города изнутри. Подошли ко входу — на месте нарисованной коробки собирается настоящий дом:
 * стены, окна, двери, лестницы, лифт и мебель (model/cityInterior.js или проект, который здесь стоит).
 * Собирается понемногу за кадр; отошли — снова коробка. Одновременно открыто одно здание.
 *
 * Дом строится у начала координат и ставится на место переносом: в тысячах метров от середины
 * города у видеокарты не хватает точности на толщину двери.
 */
import * as THREE from 'three';
import { applyCutaway, disposeTree, sceneSteps } from '../SceneBuilder.js';
import { prepareMaterials } from '../warmup.js';
import { buildItem } from '../builders/buildItems.js';
import { Batcher } from '../batcher.js';
import { DoorAnimator } from '../doors.js';
import { StoreyCopies } from '../storeyCopies.js';
import { extrudePolygon } from '../meshUtils.js';
import { freeSigns } from '../signText.js';
import { mat, setQuality } from '../materials.js';
import { collectMeshes, doorStoreys, nearMeshes } from '../nearMeshes.js';
import { entranceSpawn } from '../character/spawn.js';
import { CollisionWorld } from '../character/CollisionWorld.js';
import { buildingDetails, buildingLevels, buildingShell } from '../../geometry/cityBuilding.js';
import { landmarkParts, openMark } from '../../geometry/landmarkParts.js';
import { userParts } from '../../geometry/cityParts.js';
import { innerView } from '../../geometry/cityFacade.js';
import { housePlacement } from '../../model/city.js';
import { interiorSteps, moveProject } from '../../model/cityInterior.js';
import { catalogItem } from '../../model/catalog.js';
import { itemElevation } from '../../model/layers.js';
import { levelElevation, repeatOf, SITE_LEVEL } from '../../model/project.js';
import { skylightHoles } from '../../geometry/floorHoles.js';
import { distToPolygonEdges, pointInPolygon } from '../../core/geometry.js';

const COME = 9; // м до двери: пора открывать здание
const LEAVE = 25; // м от стен: можно закрывать
const BESIDE = 3; // м до двери: ближе здание открывается, куда бы ни шли
const STAY = 2; // м: настолько ближе должна быть чужая дверь, чтобы открыть её вместо нынешней
const LOOK = 250; // мс: как часто смотрим, к чему подошли
const FAST = 9; // м/с: на такой скорости мимо домов пролетают, а не заходят

const TILE = 14; // м: мебель объединяется участками такого размера
const NEAR = 48; // м: дальше мебель своего этажа не рисуется
const ASIDE = 20; // м: то же для других этажей — их видно только через атриум
const FAR_SEEN = new Set(['shop_sign', 'kiosk_island', 'food_counter', 'ceiling_light', 'escalator']); // видно через весь проход

const WAIT = 'wait'; // сборка ждёт загрузку: в этом кадре делать нечего

/** Участок пола, где стоит предмет: { key, x, y — середина }. */
function tileOf(it) {
  if (!it || FAR_SEEN.has(it.type)) return null;
  const [i, j] = [Math.floor(it.x / TILE), Math.floor(it.y / TILE)];
  return { key: `${i},${j}`, x: (i + 0.5) * TILE, y: (j + 0.5) * TILE };
}

const UNIQUE = new Set(['custom', 'moving_walk', 'lift']); // собираются по-своему, у каждого — своё движение

/** Модель предмета: одинаковые (сотни полок и вешалок) строятся один раз, остальные — копии с теми же сетками. */
function itemNode(made, it, baseY, elevation) {
  if (UNIQUE.has(it.type) || catalogItem(it.type)?.fenceGate) return buildItem(it, baseY, elevation);
  const { id, levelId, x, y, rotation, elevation: _, ...look } = it; // eslint-disable-line no-unused-vars
  const key = JSON.stringify(look);
  if (!made.has(key)) made.set(key, buildItem(it, 0, 0));
  const node = made.get(key).clone(true);
  node.position.set(x, baseY + elevation, y);
  node.rotation.set(0, (-(rotation || 0) * Math.PI) / 180, 0);
  node.traverse((o) => {
    if (o.userData.ref) o.userData.ref = { kind: 'item', id };
  });
  return node;
}

export class CityInterior {
  /** @param city — CityView3D */
  constructor(city) {
    this.city = city;
    this.active = null; // { b, project, origin, base, world, group, root, … }
    this.job = null;
    this.failed = new Set(); // не собрались: не пробуем снова и снова
    this._lookAt = 0;
  }

  get project() {
    return this.active?.project || null;
  }

  get doors() {
    return this.active?.doors || null;
  }

  /** Точка в плане здания, а по высоте — от цоколя до крыши. */
  contains(x, z, y = null) {
    const a = this.active;
    return !!a && (y == null || (y > a.low && y < a.top)) && pointInPolygon({ x, y: z }, a.outline);
  }

  /** Раз в четверть секунды: к какому зданию подошли, от какого ушли. */
  watch(pos, { flying = false, speed = 0, vel = null } = {}) {
    const now = performance.now();
    if (now - this._lookAt < LOOK) return;
    this._lookAt = now;
    const b = this._wanted(pos, flying, speed, vel);
    const cur = this.active?.b || this.job?.b;
    // вернулись в открытое здание — соседнее, к которому шагнули, больше не нужно
    if (b && b.id === this.active?.b.id) this._cancel();
    else if (b) this.open(b.id);
    else if (cur) {
      const p = { x: pos.x, y: pos.z };
      const outline = this.active?.outline || cur.points;
      if (!pointInPolygon(p, outline) && distToPolygonEdges(p, outline) > LEAVE) this.close();
    }
  }

  _wanted(pos, flying, speed, vel) {
    const { doc, entries } = this.city;
    let best = null;
    for (const s of this.city.walk.world?.around || []) {
      const b = s.view;
      if ((b.look === 'canopy' && !b.house) || this.failed.has(b.id)) continue;
      const p = { x: pos.x, y: pos.z };
      const within = pointInPolygon(p, s.poly) && pos.y < s.top;
      if (within && speed < FAST * 2) return doc.view(b.id);
      if (flying && (speed > FAST || pos.y > s.top)) continue;
      // у проекта дома вход известен только ему — считаем от стен
      const door = b.house ? null : entries.of(b).list.map((e) => ({ x: e.x - pos.x, y: e.y - pos.z, d: Math.hypot(e.x - pos.x, e.y - pos.z) })).sort((u, v) => u.d - v.d)[0];
      let d = b.house ? distToPolygonEdges(p, s.poly) : door?.d ?? Infinity;
      if (d >= COME) continue;
      // идёт мимо, а не к двери: собирать здание незачем
      if (door && vel && speed > 1 && d > BESIDE && b.id !== this.active?.b.id && b.id !== this.job?.b.id && (door.x * vel.x + door.y * vel.z) / (d * speed) < 0.6) continue;
      if (b.id === this.active?.b.id) d -= STAY; // между двумя дверями здания не сменяют друг друга
      if (!best || d < best.d) best = { d, b };
    }
    this._near = best?.d ?? Infinity;
    return best?.b || null;
  }

  /** Начать собирать здание; прежнее закроется, когда новое будет готово. */
  open(id) {
    if (this.active?.b.id === id || this.job?.b.id === id) return;
    const b = this.city.doc.view(id);
    if (!b || this.failed.has(id)) return;
    this._cancel();
    const job = { b, out: { doors: new DoorAnimator(), batcher: new Batcher() } };
    job.steps = this._build(b, job.out);
    this.job = job;
  }

  _cancel() {
    if (this.job) this._free(this.job.out);
    this.job = null;
  }

  /** Дверь уже рядом: собирать быстрее. */
  get urgent() {
    return this._near < 4;
  }

  /** Кусочек сборки. @returns {boolean} здание только что открылось */
  work(budget) {
    if (!this.job) return false;
    const end = performance.now() + budget;
    const { b, out, steps } = this.job;
    try {
      do {
        const step = steps.next();
        if (step.value === WAIT) return false;
        if (!step.done) continue;
        this.job = null;
        this._show(out);
        return true;
      } while (performance.now() < end);
    } catch (err) {
      // внутрь не попасть, но город цел: здание остаётся сплошным
      console.error('Здание не открылось', b.id, err);
      this.failed.add(b.id);
      this._cancel();
      if (this.active === out) this.close();
    }
    return false;
  }

  *_build(b, out) {
    const { city } = this;
    // проект на месте здания ещё загружается: обычную планировку вместо него не показываем
    while (b.house && !city.houses.get(b.id)?.project && !city.houses.get(b.id)?.failed) yield WAIT;
    setQuality(city.quality); // 3D редактора могли ещё не открывать
    Object.assign(out, b.house && city.houses.get(b.id).project ? this._house(b) : yield* this._plain(b));
    const { project, doors, batcher } = out;
    yield;
    out.world = new CollisionWorld(null, { doorPassable: (id) => doors.passable(id) });
    yield* out.world.buildSteps(project);
    if (b.house) out.door = entranceSpawn(project, out.world);
    // землёй под домом занимается город
    out.world.groundAt = () => -60;
    // подвал дома-проекта: здесь под полом нет ни земли города, ни насыпи
    out.pits = out.world.pits.map((poly) => poly.map((p) => ({ x: p.x + out.origin.x, y: p.y + out.origin.y })));
    out.world.pits = [];
    yield;
    // мебель — отдельно, понемногу: иначе большой дом собирался бы одним долгим кадром
    const fixed = (it) => catalogItem(it.type)?.category === 'structure';
    const root = yield* sceneSteps({ ...project, items: project.items.filter(fixed) }, {
      activeLevelId: project.levels.at(-1).id, cutaway: false, roofs: true, furniture: true, textures: !city.low, layers: {}, edges: false, site: false, scenery: false, copies: false, bare: !out.house,
    });
    out.root = root;
    yield;
    const groups = new Map(root.children.filter((c) => c.name).map((c) => [c.name, c]));
    const copies = new Map();
    let t0 = performance.now();
    for (const it of project.items) {
      if (fixed(it)) continue;
      groups.get(it.levelId)?.add(itemNode(copies, it, levelElevation(project, it.levelId), itemElevation(project, it)));
      if (performance.now() - t0 < 4) continue;
      yield;
      t0 = performance.now();
    }
    if (!out.house) root.add(ceiling(project));
    root.traverse((o) => {
      if (o.isMesh) for (const m of [o.material].flat()) city.shared.add(m);
    });
    doors.attach(root);
    yield;
    out.eye = { position: new THREE.Vector3() };
    const settings = { cutaway: false };
    out.view = {
      app: { project, state: { activeLevelId: project.levels[0].id, settings } },
      character: {
        get active() {
          return city.walk.active;
        },
        get cutaway() {
          return city.walk.cutaway;
        },
      },
      camera: out.eye, hidden: { groups: new Set() }, root, batcher,
    };
    out.storeys = new StoreyCopies(out.view);
    doors.onStir = (nodes, on) => batcher.move(nodes, on);
    const items = new Map(project.items.map((it) => [it.id, it]));
    yield* batcher.steps(root, doors.loose(), { tileOf: (o) => tileOf(items.get(o.userData.ref.id)) });
    yield;
    out.storeys.build(root);
    root.traverse((o) => {
      if (o.isMesh) city.shared.add(o.material);
    });
    root.position.set(out.origin.x, out.base, out.origin.y);
    out.group = new THREE.Group();
    out.group.add(root);
    out.group.userData.building = b.id;
    if (!out.house) out.outside = this._outside(b, out);
    root.updateMatrixWorld(true);
    // программы видеокарты — до показа: иначе картинка замирала бы на первом кадре внутри
    yield* prepareMaterials(city.renderer, out.group, city.camera, city.scene, WAIT);
  }

  /** Обычное здание: планировка по контуру; у необычной формы — только нижние этажи с одинаковым контуром. */
  *_plain(b) {
    const inner = innerView(b, this.city.ground);
    const { low, top } = buildingLevels(inner, this.city.ground);
    return { b, house: false, outline: b.points, low, top, ...(yield* interiorSteps(inner, this.city.ground, this.city.entries.of(b).front)) };
  }

  /** Проект дома, который стоит на месте здания: повёрнут и сдвинут туда же, где его рисует город. */
  _house(b) {
    const { mesh, project: src } = this.city.houses.get(b.id);
    const project = structuredClone(src);
    Object.assign(project, { items: project.items.filter((i) => i.levelId !== SITE_LEVEL), zones: [] });
    project.site = { ...project.site, fence: { ...project.site.fence, enabled: false }, relief: null };
    const at = housePlacement(b, src);
    const origin = { x: b.rect.x, y: b.rect.y };
    moveProject(project, at.angle, { x: at.x - origin.x, y: at.y - origin.y });
    const box = new THREE.Box3().setFromObject(mesh);
    return { b, house: true, project, origin, base: mesh.position.y, outline: mesh.userData.outline, low: box.min.y, top: box.max.y };
  }

  /** Снаружи: цоколь, крыша, крыльцо и балконы — как у коробки, но без нарисованных стен. */
  _outside(b, { group, project, origin }) {
    const { city } = this;
    const holes = skylightHoles(project, project.levels.at(-1).id).map((q) => q.map((p) => ({ x: p.x + origin.x, y: p.y + origin.y })));
    const add = (tris, material = city.materials.plain) => {
      if (!tris.pos.length) return null;
      const m = new THREE.Mesh(city.geometryOf([tris]), material);
      m.castShadow = m.receiveShadow = true;
      m.userData.building = b.id;
      group.add(m);
      return m;
    };
    const shell = buildingShell(b, city.ground, { open: true, holes });
    const parts = [
      add(shell.plain),
      shell.wall.pos.length && add(shell.wall, city.materials.wall(b.glass ? 'curtain' : b.look)), // верхние ярусы необычной формы: внутрь них не попасть
      add(city.detailsOf(b, true)),
      b.mark && add(landmarkParts(holes.length ? openMark(b.mark) : b.mark, b, city.ground)),
      b.parts && add(userParts(b, city.ground).t),
    ].filter(Boolean);
    // клик по стене выбирает здание: луч попадает в невидимую коробку
    const box = new THREE.Mesh(city.geometryOf([buildingShell(b, city.ground, { simple: true }).wall]), city.materials.plain);
    box.visible = false;
    box.userData.building = b.id;
    group.add(box);
    return parts;
  }

  _show(out) {
    const was = this.active;
    this.active = out;
    if (was) this._put(was);
    this.city.setPit(out.pits[0] || null);
    const { city } = this;
    city.root.add(out.group);
    city.hideBuilding(out.b.id, true);
    this._meshes = null;
    city.walk.interiorChanged();
    if (out.door) city.toDoor(out);
    this.applyCutaway();
  }

  /** Убрать дом из сцены и вернуть коробку. */
  _put(a) {
    this.city.root.remove(a.group);
    this.city.setPit(null);
    this.city.hideBuilding(a.b.id, false);
    this._free(a);
  }

  _free({ storeys, batcher, group, root }) {
    storeys?.release();
    for (const m of storeys?.made.values() || []) {
      m.geometry.dispose();
      m.dispose();
    }
    batcher.clear();
    if (!group && !root) return;
    freeSigns(group || root, this.city.shared);
    disposeTree(group || root);
  }

  close() {
    this._cancel();
    const a = this.active;
    if (!a) return;
    this.active = null;
    this._meshes = null;
    this.city.walk.cam?.resetFade();
    this._put(a);
    this.city.walk.interiorChanged();
    this.city.redraw();
  }

  /** Здание поменяли или убрали с карты: открытое по-старому закрыть. */
  changed(ids) {
    const old = (b) => b && (ids.includes(b.id) || !this.city.doc.byId.has(b.id));
    for (const id of ids) this.failed.delete(id);
    if (old(this.job?.b)) this._cancel();
    if (old(this.active?.b)) this.close();
  }

  // ── Пока гуляем ────────────────────────────────────────────────────────

  update(dt) {
    const a = this.active;
    if (!a) return;
    a.eye.position.copy(this.city.camera.position).sub(a.root.position);
    a.doors.motion.live = true;
    if (a.doors.update(dt)) this.city.redraw();
    a.batcher.sync();
    a.storeys.sync();
    this._hideFar(a);
  }

  /** Товар в дальних магазинах и на чужих этажах не рисуем: в торговом центре его миллионы треугольников. */
  _hideFar(a) {
    const { x, y, z } = a.eye.position;
    const near = ({ tile }, reach) => Math.hypot(Math.max(0, Math.abs(tile.x - x) - TILE / 2), Math.max(0, Math.abs(tile.y - z) - TILE / 2)) < reach;
    for (const g of a.batcher.groups) {
      const level = a.project.levels[g.userData.levelIndex];
      if (!level) continue;
      const floor = this.floorOf(level.id);
      const reach = y > floor - 0.5 && y < floor + level.height + 0.5 ? NEAR : ASIDE;
      for (const m of g.children) if (m.userData.tile) m.visible = near(m.userData, reach);
    }
    // повторы типового этажа — всегда чужие этажи
    for (const e of a.storeys.levels) for (const m of e.list) if (m.userData.tile) m.visible = m.count > 0 && near(m.userData, ASIDE);
  }

  floorOf(levelId) {
    const a = this.active;
    return a ? levelElevation(a.project, levelId) + a.storeys.lift(levelId) : 0;
  }

  setStorey(levelId, k) {
    const a = this.active;
    if (!a) return;
    const was = a.storeys.of(levelId);
    a.storeys.current.set(levelId, Math.max(0, k));
    if (a.storeys.of(levelId) === was) return;
    a.storeys.sync();
    a.doors.at(doorStoreys(a.project, a.storeys));
    this._meshes = null;
    this.city.walk.cam?.resetFade();
    this.city.redraw();
  }

  /** Вид со спины внутри: этажи выше, крыша и балконы не загораживают. */
  applyCutaway() {
    const a = this.active;
    if (!a) return;
    const cut = this.city.walk.cutaway;
    const level = this.city.walk.levelId || a.project.levels[0].id;
    a.view.app.state.activeLevelId = level;
    applyCutaway(a.root, a.project, level, cut);
    for (const m of a.outside || []) m.visible = !cut;
    a.storeys.sync();
    this._meshes = null;
    this.city.walk.cam?.resetFade();
    this.city.redraw();
  }

  near(p) {
    const a = this.active;
    if (!a) return [];
    this._meshes ||= collectMeshes(a.root, a.storeys);
    return nearMeshes(this._meshes, p);
  }
}

/** Потолок последнего этажа: в проекте здания крыши нет, её рисует город. */
function ceiling(project) {
  const level = project.levels.at(-1);
  const y = levelElevation(project, level.id, repeatOf(project, level) - 1) + level.height;
  const g = new THREE.Group();
  const lights = skylightHoles(project, level.id);
  for (const r of project.rooms) {
    if (r.levelId !== level.id) continue;
    const geo = extrudePolygon(r.points, y, y + (level.slab ?? 0.25) - 0.02, lights.filter((q) => q.every((p) => pointInPolygon(p, r.points))));
    if (!geo) continue;
    const m = new THREE.Mesh(geo, mat('#f4f2ec', { roughness: 0.92 }));
    m.castShadow = m.receiveShadow = true;
    g.add(m);
  }
  Object.assign(g.userData, { levelIndex: project.levels.length - 1, isRoof: true });
  return g;
}
