/**
 * Обстановка улиц и дворов в 3D. Предметы одного вида — копии одной сетки на весь город (InstancedMesh): набор
 * собирается вокруг глаза, мелочь — только рядом, машины вдали — упрощённые. Заборы, арыки, провода, зебры и
 * площадки лежат на рельефе — у них общая сетка на кусок города. Что и где стоит — geometry/cityStreets.js; куски
 * строятся порциями в очереди CityView3D и уходят из видеопамяти, когда взгляд далеко.
 */
import * as THREE from 'three';
import { LIFT } from '../../geometry/cityRoads.js';
import { cityStreetsSteps, isCar, itemSolids, panelSolid } from '../../geometry/cityStreets.js';
import { CAR_COLORS, LAMPS, arykTris, fenceTris, itemGlow, itemTris, meshGround, paintTris, poolTris, wireTris } from '../../geometry/cityStreetModels.js';
import { bothSides } from '../leaves.js';
import { hedgeGeometry, leafSheet } from './treeModels.js';

/**
 * Дальность, м, предел машин на кусок 500 м, lite — только остановки, светофоры, зебры и заборы, shade — тени,
 * sight — во сколько раз дальше обычного видны предметы, fine — до скольких метров машина подробная.
 */
const LEVELS = {
  low: { reach: 120, cars: 0, lite: true, shade: false, sight: 0.7, fine: 0 },
  coarse: { reach: 220, cars: 160, lite: false, shade: false, sight: 0.7, fine: 25 },
  medium: { reach: 450, cars: 320, lite: false, shade: true, sight: 1, fine: 55 },
  high: { reach: 700, cars: 600, lite: false, shade: true, sight: 1.5, fine: 90 },
};
/** С какого расстояния до глаза предмет ещё различим, м; остальные видны везде, где построены. */
const SIGHT = {
  bollard: 90,
  hydrant: 90,
  bin: 110,
  planter: 130,
  rack: 130,
  bench: 170,
  flowerbed: 220,
  sandbox: 220,
  citylight: 260,
  dumpster: 300,
  signMain: 190,
  signYield: 190,
  signCross: 190,
  signSpeed: 190,
  sign: 190,
  light: 230,
  lightArm: 330,
  hedge: 280,
  swing: 260,
  slide: 260,
  lampBall: 260,
  lampRetro: 260,
  lamp: 420,
  lampTwin: 420,
  pole: 330,
  poleLamp: 330,
  hoop: 330,
  goal: 330,
};
const FAR_SIGHT = 750; // м: для остальных — машин, киосков, щитов, остановок
const SHADED = new Set([
  'car',
  'hatch',
  'suv',
  'van',
  'minibus',
  'stop',
  'kiosk',
  'booth',
  'billboard',
  'citylight',
  'dumpster',
  'hedge',
  'flowerbed',
  'planter',
  'bench',
  'lamp',
  'lampTwin',
  'lampRetro',
  'lampBall',
  'lightArm',
  'light',
  'pole',
  'poleLamp',
  'swing',
  'slide',
  'fountain',
  'rack',
]);
const STEP = 12; // м: глаз сдвинулся на столько — наборы собираем заново
/** Краска предметов одного вида: белое в модели берёт цвет отсюда. */
const TINTS = {
  van: ['#eceeec', '#e4e6e4', '#c9cdd0', '#d9c9a0', '#5f7387'],
  minibus: ['#f0f1ee', '#e9eae6', '#e8c548', '#d9dcdc'],
  kiosk: ['#e9e4d4', '#cfdde2', '#e4d2b4', '#d5e0cb'],
  booth: ['#5d8fae', '#7f9f86', '#c9c3b2', '#b0673f', '#8d9aa3'],
};
const HEDGE = 45; // м: ближе изгородь — из веточек, дальше — зелёная коробка
const GRID = 25; // м: шаг сетки земли в CityView3D — краска лежит ровно на ней

export class CityStreets {
  /** @param city — CityView3D; geometryOf(list) — сетка из треугольников */
  constructor(city, geometryOf) {
    this.city = city;
    this.geometryOf = geometryOf;
    this.level = LEVELS[city.low ? 'low' : city.coarse ? 'coarse' : city.quality] || LEVELS.medium;
    this.reach = this.level.reach;
    this.ground = meshGround(city.ground, GRID);
    this.edits = new Map(); // квадрат → сколько раз правили его здания
    this.quarters = new Map(); // построенный кусок → { stamp, meshes, items, things, panels, solids }
    this.models = new Map(); // вид предмета → общая сетка
    this.pools = new Map(); // вид предмета → копии вокруг глаза
    this.group = new THREE.Group();
    this.group.name = 'streets';
    city.root?.add(this.group);
    this._at = null;
    const paint = { vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 };
    this.mats = {
      plain: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }),
      car: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.1 }),
      paint: new THREE.MeshStandardMaterial({ ...paint, roughness: 0.95 }),
      lamp: new THREE.MeshStandardMaterial({ color: '#d8d8d2', emissive: '#ffd9a0', emissiveIntensity: 0, roughness: 0.6 }),
      light: new THREE.MeshBasicMaterial({ vertexColors: true }),
      screen: new THREE.MeshBasicMaterial({ vertexColors: true }),
      halo: new THREE.PointsMaterial({
        map: haloMap(),
        color: '#ffd59a',
        size: 5,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
      pool: new THREE.MeshBasicMaterial({ ...paint, transparent: true, opacity: 0.65, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
    };
    if (this.level.shade) {
      const map = leafSheet();
      this.mats.leaf = new THREE.MeshStandardMaterial({
        map,
        vertexColors: true,
        alphaTest: map ? 0.4 : 0,
        roughness: 0.9,
        side: THREE.DoubleSide,
        envMapIntensity: 0.6,
      });
      this.mats.leaf.shadowSide = THREE.DoubleSide;
      bothSides(this.mats.leaf);
    }
    this.halo = new THREE.Points(new THREE.BufferGeometry(), this.mats.halo);
    this.halo.frustumCulled = false;
    this.halo.raycast = () => {};
    this.group.add(this.halo);
    this.setNight(false);
  }

  /** Высота, на которой стоит предмет или дерево: тротуар, дорожка, асфальт или земля (CityRoads). */
  standAt(x, y) {
    return this.city.roads.surface(x, y);
  }

  /** Высота проезжей части: по ней едут машины (CityTraffic). */
  roadAt(x, y) {
    return this.ground(x, y) + LIFT.asphalt;
  }

  /** Фонари горят только ночью. */
  setNight(on) {
    this.night = !!on;
    this.mats.lamp.emissiveIntensity = on ? 2.2 : 0;
    this.mats.pool.visible = this.night;
    this.mats.halo.visible = this.night;
    this.mats.screen.color.setScalar(on ? 1.15 : 0.8);
  }

  /** Здания поправили (этажи, вид, проект): обстановку их квадрата пересчитать. */
  touch(keys) {
    for (const k of keys) this.edits.set(k, (this.edits.get(k) || 0) + 1);
  }

  /** По этой строке видно, что кусок устарел: поменялся его квадрат или соседний, который он задевает. */
  _stamp(q) {
    const s = q.tile.size;
    const [i, j] = [q.tile.x / s, q.tile.y / s];
    const [di, dj] = [q.x > q.tile.x ? 1 : -1, q.y > q.tile.y ? 1 : -1];
    return [
      [i, j],
      [i + di, j],
      [i, j + dj],
      [i + di, j + dj],
    ]
      .map(([a, b]) => `${this.city.doc.tiles.get(`${a}_${b}`)?.rev || 0}.${this.edits.get(`${a}_${b}`) || 0}`)
      .join();
  }

  /** Нужно ли строить кусок на таком расстоянии; дальний — убрать. */
  want(t, q, d) {
    const now = this.quarters.get(q);
    if (now && d > this.reach * 1.5) this.drop(t, q);
    return d <= this.reach && now?.stamp !== this._stamp(q);
  }

  *job(t, q) {
    const { city, level } = this;
    const stamp = this._stamp(q);
    const plan = yield* cityStreetsSteps(city.doc, q.tile, q, city.entries, city.ground, {
      lite: level.lite,
      houseAt: (id) => city.houses?.get(id)?.mesh?.userData.outline,
    });
    yield;
    const items = thinCars(plan.items, level.cars);
    const things = [];
    for (const [i, it] of items.entries()) {
      const colors = TINTS[it.kind] || (isCar(it.kind) ? CAR_COLORS : null);
      things.push({
        kind: it.kind,
        m: this._pose(it, new THREE.Matrix4()),
        x: it.x,
        y: it.y,
        h: this.standAt(it.x, it.y),
        angle: it.angle,
        color: colors && new THREE.Color(colors[Math.floor(it.tone * colors.length)]),
      });
      if (i % 200 === 199) yield;
    }
    const meshes = [];
    const own = [];
    // заборы, арыки, провода — по частям: большая сетка заняла бы кадр целиком
    for (const [list, tris, n, h] of [
      [plan.panels, fenceTris, 250, this.ground],
      [plan.aryks, arykTris, 400, this.ground],
      [plan.wires, wireTris, 60, (x, y) => this.ground(x, y) + LIFT.slab], // столбы — на тротуаре
    ]) {
      for (let i = 0; i < list.length; i += n) {
        const part = tris(list.slice(i, i + n), h);
        if (!own.length || own.at(-1)[0].reduce((s, t) => s + t.pos.length, 0) > 150000) own.push([[], this.mats.plain]);
        own.at(-1)[0].push(part);
        yield;
      }
    }
    if (plan.zebras.length || plan.pads.length) own.push([[paintTris(plan, this.ground)], this.mats.paint]);
    const lamps = items.filter((it) => LAMPS[it.kind]);
    if (lamps.length) own.push([[poolTris(lamps, this.ground)], this.mats.pool]);
    for (const [tris, material] of own) {
      const mesh = new THREE.Mesh(this.geometryOf(tris), material);
      mesh.receiveShadow = material !== this.mats.pool;
      meshes.push(mesh);
      yield;
    }
    this.drop(t, q);
    for (const mesh of meshes) {
      mesh.raycast = () => {}; // клик — по зданию за забором, а не по нему
      t.group.add(mesh);
    }
    this.quarters.set(q, { stamp, meshes, things, items, panels: plan.panels, solids: this._solids(items, plan.panels) });
    this._at = null;
    city.walk.world?.reset();
    city.redraw();
  }

  _solids(items, panels) {
    const { ground } = this.city;
    return [
      ...items.flatMap((it) => stand(itemSolids(it), this.standAt(it.x, it.y))),
      ...panels.flatMap((p) => stand([panelSolid(p)], (ground(p.a.x, p.a.y) + ground(p.b.x, p.b.y)) / 2)),
    ];
  }

  /** Под кусок c легли дороги: поднять предметы на тротуар. */
  settle(c) {
    for (const [q, now] of this.quarters) {
      if (c.x >= q.x + q.size || c.y >= q.y + q.size || c.x + c.size <= q.x || c.y + c.size <= q.y) continue;
      now.items.forEach((it, i) => {
        if (it.x < c.x || it.y < c.y || it.x >= c.x + c.size || it.y >= c.y + c.size) return;
        now.things[i].h = this.standAt(it.x, it.y);
        this._pose(it, now.things[i].m);
      });
      now.solids = this._solids(now.items, now.panels);
      this._at = null;
      this.city.walk.world?.reset();
      this.city.redraw();
    }
  }

  /**
   * Кадр: собрать наборы предметов вокруг глаза, если он сдвинулся или построен новый кусок.
   * @returns {boolean} наборы новые — нужен кадр
   */
  update(eye) {
    if (this._at && this._at.distanceTo(eye) < STEP) return false;
    this._at = eye.clone();
    const { sight, fine } = this.level;
    const sets = new Map();
    const put = (key, it) => {
      if (!sets.has(key)) sets.set(key, []);
      sets.get(key).push(it);
    };
    const glow = [];
    for (const { things } of this.quarters.values()) {
      for (const it of things) {
        const d = Math.hypot(it.x - eye.x, it.h - eye.y, it.y - eye.z);
        if (d > (SIGHT[it.kind] || FAR_SIGHT) * sight) continue;
        put((isCar(it.kind) && d > fine) || (it.kind === 'hedge' && (d > HEDGE || !this.mats.leaf)) ? `~${it.kind}` : it.kind, it);
        for (const [u, v] of LAMPS[it.kind] || []) glow.push([it, u, v]);
      }
    }
    for (const [key, pool] of this.pools) if (!sets.has(key)) for (const m of pool) m.visible = false;
    for (const [key, list] of sets) {
      for (const mesh of this._pool(key, list)) {
        list.forEach((it, i) => {
          mesh.setMatrixAt(i, it.m);
          if (mesh.instanceColor) mesh.setColorAt(i, it.color);
        });
        mesh.count = list.length;
        mesh.visible = true;
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      }
    }
    this._halos(glow);
    return true;
  }

  /** Наборы вида: сам предмет и его светящаяся часть; мало места — берём побольше. */
  _pool(key, list) {
    const old = this.pools.get(key);
    if (old && old[0].instanceMatrix.count >= list.length) return old;
    const far = key[0] === '~';
    const kind = far ? key.slice(1) : key;
    const pool = [];
    for (const lit of [false, true]) {
      const geometry = this._model(kind, lit, far);
      if (!geometry) continue;
      const material = lit ? this.mats[GLOWS[kind] || 'lamp'] : isCar(kind) ? this.mats.car : kind === 'hedge' && !far ? this.mats.leaf : this.mats.plain;
      const mesh = new THREE.InstancedMesh(geometry, material, Math.ceil(list.length * 1.4) + 4);
      if (!lit && list[0].color) mesh.setColorAt(0, list[0].color);
      mesh.castShadow = this.level.shade && !lit && SHADED.has(kind);
      mesh.receiveShadow = !lit;
      mesh.frustumCulled = false; // набор всегда вокруг глаза
      mesh.raycast = () => {};
      pool.push(mesh);
    }
    this._free(old);
    this.pools.set(key, pool);
    this.group.add(...pool);
    return pool;
  }

  _free(pool) {
    for (const m of pool || []) {
      this.group.remove(m);
      m.dispose();
    }
  }

  /** Ореолы вокруг горящих ламп. */
  _halos(list) {
    const pos = new Float32Array(list.length * 3);
    list.forEach(([it, u, v], i) => {
      const a = (it.angle * Math.PI) / 180;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      pos.set([it.x + u * c - v * s, it.h + HALO_H[it.kind], it.y + u * s + v * c], i * 3);
    });
    this.halo.geometry.dispose();
    this.halo.geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.halo.visible = list.length > 0;
  }

  /** Где стоит предмет; машина — вдоль склона. */
  _pose(it, m) {
    const a = (it.angle * Math.PI) / 180;
    const h = this.standAt(it.x, it.y);
    const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -a);
    if (isCar(it.kind)) {
      const g = this.ground;
      const n = new THREE.Vector3(g(it.x - 1.5, it.y) - g(it.x + 1.5, it.y), 3, g(it.x, it.y - 1.5) - g(it.x, it.y + 1.5)).normalize();
      turn.premultiply(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), n));
    }
    return m.compose(new THREE.Vector3(it.x, h, it.y), turn, new THREE.Vector3(1, 1, 1));
  }

  _model(kind, glow, far = false) {
    const key = `${glow ? '*' : far ? '~' : ''}${kind}`;
    if (key === 'hedge' && !this.models.has(key)) this.models.set(key, hedgeGeometry());
    if (!this.models.has(key)) {
      const tris = glow ? itemGlow(kind) : itemTris(kind, far);
      this.models.set(key, tris && this.geometryOf([tris]));
    }
    return this.models.get(key);
  }

  /** Убрать кусок: его сетки и предметы; общие модели остаются. */
  drop(t, q) {
    const now = this.quarters.get(q);
    if (!now) return;
    for (const mesh of now.meshes) {
      t.group.remove(mesh);
      mesh.geometry.dispose();
    }
    this.quarters.delete(q);
    this._at = null;
    this.city.redraw();
  }

  /** Тела для прогулки вокруг точки: { poly, y0, y1, kind }. */
  *solidsAround(x, z, r) {
    for (const [q, { solids }] of this.quarters) {
      if (x < q.x - r || z < q.y - r || x > q.x + q.size + r || z > q.y + q.size + r) continue;
      for (const s of solids) if (Math.abs(s.poly[0].x - x) < r && Math.abs(s.poly[0].y - z) < r) yield s;
    }
  }

  dispose() {
    for (const pool of this.pools.values()) this._free(pool);
    this.pools.clear();
    this.halo.geometry.dispose();
    this.mats.halo.map?.dispose();
    this.group.removeFromParent();
    for (const g of this.models.values()) g?.dispose();
    this.models.clear();
    for (const m of Object.values(this.mats)) m.dispose();
  }
}

/** Чем светится предмет; фонари — лампой. */
const GLOWS = { light: 'light', lightArm: 'light', citylight: 'screen' };
/** На какой высоте лампа — для ореола. */
const HALO_H = { lamp: 6.95, lampTwin: 8, lampBall: 3.2, lampRetro: 3.32, poleLamp: 6.8 };

/** Мягкое пятно света; в node рисовать негде. */
export function haloMap() {
  if (typeof document === 'undefined') return null;
  const c = Object.assign(document.createElement('canvas'), { width: 64, height: 64 });
  const g = c.getContext('2d');
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  for (const [k, a] of [
    [0, 1],
    [0.12, 0.6],
    [0.4, 0.14],
    [1, 0],
  ])
    r.addColorStop(k, `rgba(255,255,255,${a})`);
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

/** Тела на своей высоте; низ — в земле, чтобы на склоне под ними не было щели. */
const stand = (list, h) => list.map((s) => ({ poly: s.poly, y0: h + s.h0 - (s.h0 ? 0 : 0.4), y1: h + s.h1, kind: s.kind }));

/** Машин больше предела — убираем равномерно, а не с одного края. */
function thinCars(items, limit) {
  const n = items.filter((i) => isCar(i.kind)).length;
  if (n <= limit) return items;
  let k = 0;
  return items.filter((i) => !isCar(i.kind) || Math.floor((++k * limit) / n) !== Math.floor(((k - 1) * limit) / n));
}
