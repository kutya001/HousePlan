/**
 * Обстановка улиц и дворов в 3D: предметы — копиями одной сетки (InstancedMesh), заборы, зебры и площадки —
 * общей сеткой на кусок города. Что и где стоит — geometry/cityStreets.js; куски строятся порциями в очереди
 * CityView3D и уходят из видеопамяти, когда взгляд далеко.
 */
import * as THREE from 'three';
import { cityStreetsSteps, itemSolids, panelSolid } from '../../geometry/cityStreets.js';
import { CAR_COLORS, fenceTris, itemGlow, itemTris, meshGround, paintTris, poolTris } from '../../geometry/cityStreetModels.js';

/** Дальность, м, предел машин на кусок 500 м, lite — только остановки, светофоры, зебры и заборы, shade — тени. */
const LEVELS = {
  low: { reach: 120, cars: 0, lite: true, shade: false },
  coarse: { reach: 220, cars: 160, lite: false, shade: false },
  medium: { reach: 450, cars: 320, lite: false, shade: true },
  high: { reach: 700, cars: 600, lite: false, shade: true },
};
const SHADED = new Set(['car', 'stop']);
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
    this.quarters = new Map(); // построенный кусок → { stamp, meshes, solids }
    this.models = new Map(); // вид предмета → общая сетка
    const paint = { vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 };
    this.mats = {
      plain: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }),
      car: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.1 }),
      paint: new THREE.MeshStandardMaterial({ ...paint, roughness: 0.95 }),
      lamp: new THREE.MeshStandardMaterial({ color: '#d8d8d2', emissive: '#ffd9a0', emissiveIntensity: 0, roughness: 0.6 }),
      light: new THREE.MeshBasicMaterial({ vertexColors: true }),
      pool: new THREE.MeshBasicMaterial({ ...paint, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
    };
    this.setNight(false);
  }

  /** Фонари горят только ночью. */
  setNight(on) {
    this.night = !!on;
    this.mats.lamp.emissiveIntensity = on ? 2.2 : 0;
    this.mats.pool.visible = this.night;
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
    return [[i, j], [i + di, j], [i, j + dj], [i + di, j + dj]].map(([a, b]) => `${this.city.doc.tiles.get(`${a}_${b}`)?.rev || 0}.${this.edits.get(`${a}_${b}`) || 0}`).join();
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
    const plan = yield* cityStreetsSteps(city.doc, q.tile, q, city.entries, city.ground, { lite: level.lite, houseAt: (id) => city.houses?.get(id)?.mesh?.userData.outline });
    yield;
    const items = thinCars(plan.items, level.cars);
    const byKind = new Map();
    for (const it of items) byKind.set(it.kind, [...(byKind.get(it.kind) || []), it]);
    const meshes = [];
    const m = new THREE.Matrix4();
    for (const [kind, list] of byKind) {
      const at = list.map((it) => this._pose(it, new THREE.Matrix4()));
      for (const glow of [false, true]) {
        const geometry = this._model(kind, glow);
        if (!geometry) continue;
        const mesh = new THREE.InstancedMesh(geometry, glow ? this.mats[kind] : kind === 'car' ? this.mats.car : this.mats.plain, list.length);
        at.forEach((a, i) => mesh.setMatrixAt(i, m.copy(a)));
        if (kind === 'car' && !glow) {
          const c = new THREE.Color();
          list.forEach((it, i) => mesh.setColorAt(i, c.set(CAR_COLORS[Math.floor(it.tone * CAR_COLORS.length)])));
        }
        mesh.computeBoundingSphere();
        mesh.castShadow = level.shade && !glow && SHADED.has(kind);
        mesh.receiveShadow = !glow;
        mesh.userData.items = list;
        meshes.push(mesh);
      }
      yield;
    }
    // заборы — по частям: большая сетка заняла бы кадр целиком
    const own = [];
    for (let i = 0; i < plan.panels.length; i += 250) {
      own.push([[fenceTris(plan.panels.slice(i, i + 250), this.ground)], this.mats.plain]);
      yield;
    }
    if (plan.zebras.length || plan.pads.length) own.push([[paintTris(plan, this.ground)], this.mats.paint]);
    const lamps = items.filter((it) => it.kind === 'lamp');
    if (lamps.length) own.push([[poolTris(lamps, this.ground)], this.mats.pool]);
    for (const [tris, material] of own) {
      const mesh = new THREE.Mesh(this.geometryOf(tris), material);
      mesh.receiveShadow = material !== this.mats.pool;
      mesh.userData.own = true;
      meshes.push(mesh);
      yield;
    }
    this.drop(t, q);
    for (const mesh of meshes) {
      mesh.raycast = () => {}; // клик — по зданию за машиной, а не по ней
      t.group.add(mesh);
    }
    this.quarters.set(q, { stamp, meshes, items, panels: plan.panels, solids: this._solids(items, plan.panels) });
    city.walk.world?.reset();
    city.redraw();
  }

  _solids(items, panels) {
    const { ground } = this.city;
    return [...items.flatMap((it) => stand(itemSolids(it), this.city.roads.surface(it.x, it.y))), ...panels.flatMap((p) => stand([panelSolid(p)], (ground(p.a.x, p.a.y) + ground(p.b.x, p.b.y)) / 2))];
  }

  /** Под кусок c легли дороги: поднять предметы на тротуар. */
  settle(c) {
    const inside = (p) => p.x >= c.x && p.y >= c.y && p.x < c.x + c.size && p.y < c.y + c.size;
    for (const [q, now] of this.quarters) {
      if (!inside({ x: Math.max(q.x, c.x), y: Math.max(q.y, c.y) }) || c.x >= q.x + q.size || c.y >= q.y + q.size) continue;
      const m = new THREE.Matrix4();
      for (const mesh of now.meshes) {
        mesh.userData.items?.forEach((it, i) => inside(it) && mesh.setMatrixAt(i, this._pose(it, m)));
        if (mesh.instanceMatrix) mesh.instanceMatrix.needsUpdate = true;
      }
      now.solids = this._solids(now.items, now.panels);
      this.city.walk.world?.reset();
      this.city.redraw();
    }
  }

  /** Где стоит предмет; машина — вдоль склона. */
  _pose(it, m) {
    const a = (it.angle * Math.PI) / 180;
    const h = this.city.roads.surface(it.x, it.y);
    const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -a);
    if (it.kind === 'car') {
      const g = this.ground;
      const n = new THREE.Vector3(g(it.x - 1.5, it.y) - g(it.x + 1.5, it.y), 3, g(it.x, it.y - 1.5) - g(it.x, it.y + 1.5)).normalize();
      turn.premultiply(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), n));
    }
    return m.compose(new THREE.Vector3(it.x, h, it.y), turn, new THREE.Vector3(1, 1, 1));
  }

  _model(kind, glow) {
    const key = glow ? `*${kind}` : kind;
    if (!this.models.has(key)) {
      const tris = glow ? itemGlow(kind) : itemTris(kind);
      this.models.set(key, tris && this.geometryOf([tris]));
    }
    return this.models.get(key);
  }

  /** Убрать кусок: свои сетки и списки копий; общие модели остаются. */
  drop(t, q) {
    const now = this.quarters.get(q);
    if (!now) return;
    for (const mesh of now.meshes) {
      t.group.remove(mesh);
      if (mesh.userData.own) mesh.geometry.dispose();
      else mesh.dispose();
    }
    this.quarters.delete(q);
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
    for (const g of this.models.values()) g?.dispose();
    this.models.clear();
    for (const m of Object.values(this.mats)) m.dispose();
  }
}

/** Тела на своей высоте; низ — в земле, чтобы на склоне под ними не было щели. */
const stand = (list, h) => list.map((s) => ({ poly: s.poly, y0: h + s.h0 - (s.h0 ? 0 : 0.4), y1: h + s.h1, kind: s.kind }));

/** Машин больше предела — убираем равномерно, а не с одного края. */
function thinCars(items, limit) {
  const n = items.filter((i) => i.kind === 'car').length;
  if (n <= limit) return items;
  let k = 0;
  return items.filter((i) => i.kind !== 'car' || Math.floor((++k * limit) / n) !== Math.floor(((k - 1) * limit) / n));
}
