/**
 * Дороги города в 3D: асфальт с зерном, заплатками и следами колёс, бордюры, плитка тротуаров, разметка.
 * Геометрия — geometry/cityRoads.js; здесь куски по 250 м вокруг взгляда и материал: один рисунок зерна
 * на всё, вид покрытия приходит из вершин. На кусок — две сетки: покрытия и разметка над ними.
 */
import * as THREE from 'three';
import { GRID, cityRoadsSteps, tileStreetsSteps } from '../../geometry/cityRoads.js';
import { userParts } from '../../geometry/cityParts.js';
import { landmarkSolids } from '../../geometry/landmarkParts.js';
import { meshGround } from '../../geometry/cityStreetModels.js';
import { rng } from '../random.js';

const CELL = 250; // м: сторона куска
/** Дальность, м; detail — люки, стрелки и места на стоянках, rich — рельеф зерна, трещины и заплатки. */
const LEVELS = {
  low: { reach: 180, detail: false, rich: false },
  coarse: { reach: 260, detail: true, rich: false },
  medium: { reach: 450, detail: true, rich: true },
  high: { reach: 700, detail: true, rich: true },
};

export class CityRoads {
  /** @param city — CityView3D */
  constructor(city) {
    this.city = city;
    this.level = LEVELS[city.low ? 'low' : city.coarse ? 'coarse' : city.quality] || LEVELS.medium;
    this.reach = this.level.reach;
    this.ground = meshGround(city.ground, GRID);
    this.edits = new Map(); // квадрат → сколько раз правили его здания
    this.cells = new Map(); // «i_j» → { stamp, meshes, liftAt }
    this.streets = new Map(); // квадрат → { stamp, plan }: сеть улиц, общая для его кусков
    this.grain = grainTexture(city.materials.aniso);
    this.mats = [roadMaterial(this.grain, this.level.rich), roadMaterial(this.grain, this.level.rich, true)];
  }

  /** Куски четверти квадрата и расстояние до них от точки. */
  *around(q, x, y) {
    q.cells ||= split(q);
    for (const c of q.cells) yield { c, d: Math.hypot(Math.max(c.x - x, 0, x - c.x - c.size), Math.max(c.y - y, 0, y - c.y - c.size)) };
  }

  touch(keys) {
    for (const k of keys) this.edits.set(k, (this.edits.get(k) || 0) + 1);
  }

  /** Кусок устарел, если поменялся его квадрат или соседний, чьи здания стоят у самой границы. */
  _stamp(c) {
    const { tile } = this.city.doc.meta;
    const near = (v, size) => [...new Set([Math.floor((v - 15) / tile), Math.floor((v + size + 15) / tile)])];
    return near(c.x, c.size)
      .flatMap((i) => near(c.y, c.size).map((j) => `${this.city.doc.tiles.get(`${i}_${j}`)?.rev || 0}.${this.edits.get(`${i}_${j}`) || 0}`))
      .join();
  }

  /** Нужно ли строить кусок на таком расстоянии; дальний — убрать. */
  want(t, c, d) {
    const now = this.cells.get(c.key);
    if (now && d > this.reach * 1.4) this.drop(t, c);
    return d <= this.reach && now?.stamp !== this._stamp(c);
  }

  *job(t, q, c) {
    const { city } = this;
    const stamp = this._stamp(c);
    const plan = yield* cityRoadsSteps(city.doc, yield* this._streets(q.tile), c, city.ground, { detail: this.level.detail });
    yield;
    const meshes = roadMeshes(plan, this.mats);
    yield;
    this.drop(t, c);
    if (meshes.length) t.group.add(...meshes);
    this.cells.set(c.key, { stamp, meshes, liftAt: plan.liftAt });
    city.streets.settle(c);
    city.trees?.settle(c);
    city.dirty = true;
  }

  *_streets(tile) {
    const stamp = this._stamp(tile);
    const known = this.streets.get(tile.key);
    if (known?.stamp === stamp) return known.plan;
    const plan = yield* tileStreetsSteps(this.city.doc, tile, {
      houseAt: (id) => this.city.houses?.get(id)?.mesh?.userData.outline,
      standsOf: (t, meets) => this._stands(t, meets),
    });
    this.streets.set(tile.key, { stamp, plan });
    return plan;
  }

  /** Низкие подножия у земли — ступени крылец, площадки портиков и памятников: плитка и бордюр подходят к ним, а не лезут внутрь. */
  *_stands(tile, meets) {
    const { doc, entries, ground } = this.city;
    const low = (list) =>
      list.filter(({ poly, y0, y1 }) => {
        const h = ground(poly[0].x, poly[0].y);
        return y0 < h + 0.25 && y1 > h + 0.02 && y1 < h + 1.5;
      });
    const pad = 12; // м: крыльцо и портик не дальше от стены
    for (const b of doc.views(tile.key)) {
      const { x, y, w, d } = b.rect;
      const r = Math.max(w, d) / 2 + pad;
      if (!meets({ minX: x - r, minY: y - r, maxX: x + r, maxY: y + r })) continue;
      if (b.mark && !b.house) yield* low(landmarkSolids(b.mark, b, ground));
      if (b.house || b.look === 'canopy') continue;
      if (b.parts) yield* low(userParts(b, ground).solids);
      if (b.kind !== 'house' && b.kind !== 'shed') yield* entries.of(b).list.flatMap((e) => e.steps);
      else yield {};
    }
    for (const m of doc.marks(tile.key)) yield* low(landmarkSolids(m, null, ground));
  }

  drop(t, c) {
    const now = this.cells.get(c.key);
    if (!now) return;
    for (const m of now.meshes) {
      t.group.remove(m);
      m.geometry.dispose();
    }
    this.cells.delete(c.key);
    this.city.dirty = true;
  }

  dropAll(t, q) {
    for (const c of q.cells || []) this.drop(t, c);
    this.streets.delete(q.tile.key);
  }

  /** На чём стоят: земля, какой она нарисована, и покрытие над ней. */
  surface(x, y) {
    return this.ground(x, y) + (this.cells.get(`${Math.floor(x / CELL)}_${Math.floor(y / CELL)}`)?.liftAt(x, y) || 0);
  }

  dispose() {
    for (const m of this.mats) m.dispose();
    this.grain.dispose();
  }
}

/** Сетки куска: покрытия и разметка над ними. glow(x, y) — 0…1, где светят лампы тоннеля. */
export function roadMeshes(plan, mats, glow = null) {
  return [plan.base, plan.paint].flatMap((tris, i) => {
    if (!tris.pos.length) return [];
    const mesh = new THREE.Mesh(roadGeometry(tris, glow), mats[i]);
    mesh.receiveShadow = true;
    mesh.renderOrder = i; // разметка — после асфальта
    mesh.raycast = () => {}; // клик — по земле и зданиям
    return [mesh];
  });
}

/** Четверть квадрата — на куски. */
function split(q) {
  const out = [];
  for (let y = q.y; y < q.y + q.size - 1; y += CELL)
    for (let x = q.x; x < q.x + q.size - 1; x += CELL) out.push({ x, y, size: CELL, key: `${Math.round(x / CELL)}_${Math.round(y / CELL)}` });
  return out;
}

/** Сетка в сжатом виде: цвет, нормаль и вид покрытия — по байту на число. */
function roadGeometry(t, glow) {
  const n = t.pos.length / 3;
  const [nor, col, road] = [new Int8Array(n * 4), new Uint8Array(n * 4), new Uint8Array(n * 4)];
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 3; k++) {
      nor[i * 4 + k] = Math.round(t.nor[i * 3 + k] * 127);
      col[i * 4 + k] = Math.round(t.col[i * 3 + k] * 255);
    }
    road[i * 4] = t.road[i * 3];
    road[i * 4 + 1] = Math.min(255, Math.round(t.road[i * 3 + 1] * 50));
    road[i * 4 + 2] = Math.min(255, Math.round(t.road[i * 3 + 2] * 10));
    if (glow) road[i * 4 + 3] = 255 * glow(t.pos[i * 3], t.pos[i * 3 + 2]);
    col[i * 4 + 3] = 255;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(t.pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(t.uv, 2));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 4, true));
  g.setAttribute('color', new THREE.BufferAttribute(col, 4, true));
  g.setAttribute('road', new THREE.BufferAttribute(road, 4));
  g.computeBoundingSphere();
  return g;
}

const SIZE = 256;

/** Рисунок зерна, один на все покрытия: R — крошка асфальта, G — плитка, B — трава, A — крупные пятна. */
export function grainTexture(anisotropy = 1) {
  const r = rng(4107);
  const data = new Uint8Array(SIZE * SIZE * 4);
  /** Плавный шум, который повторяется без шва: n ячеек на сторону. */
  const noise = (n) => {
    const v = Float32Array.from({ length: n * n }, () => r());
    const at = (i, j) => v[(j % n) * n + (i % n)];
    const ease = (k) => k * k * (3 - 2 * k);
    return (x, y) => {
      const [u, w] = [(x / SIZE) * n, (y / SIZE) * n];
      const [i, j] = [Math.floor(u), Math.floor(w)];
      const [a, b] = [ease(u - i), ease(w - j)];
      return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b;
    };
  };
  const [n4, n8, n16, n64, n128] = [4, 8, 16, 64, 128].map(noise);
  const tone = Array.from({ length: 64 }, () => r());
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const at = (y * SIZE + x) * 4;
      const grit = r() * 0.55 + n128(x, y) * 0.45;
      // плитка 8×8 вразбежку, шов темнее
      const row = Math.floor(y / 32);
      const px = (x + (row % 2) * 16) % SIZE;
      const seam = px % 32 < 1.5 || y % 32 < 1.5 ? 0 : 1;
      const brick = seam ? 0.52 + tone[(row * 8 + Math.floor(px / 32)) % 64] * 0.22 + grit * 0.12 : 0.22;
      data[at] = 255 * Math.min(1, 0.5 + (grit - 0.5) * 0.9);
      data[at + 1] = 255 * brick;
      data[at + 2] = 255 * Math.min(1, n64(x, y) * 0.42 + n16(x, y) * 0.3 + r() * 0.28);
      data[at + 3] = 255 * (n4(x, y) * 0.5 + n8(x, y) * 0.32 + n16(x, y) * 0.18);
    }
  }
  const t = new THREE.DataTexture(data, SIZE, SIZE);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = anisotropy;
  t.needsUpdate = true;
  return t;
}

/** Рельеф по разнице соседних точек экрана: дёшево и виден только рядом. */
const BUMP = `vec3 grainNormal(vec3 n, float h, float power) {
  vec3 sx = dFdx(-vViewPosition);
  vec3 sy = dFdy(-vViewPosition);
  vec3 r1 = cross(sy, n);
  vec3 r2 = cross(n, sx);
  float det = dot(sx, r1);
  vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2) * power;
  return normalize(abs(det) * n - g);
}`;

function roadMaterial(grain, rich, paint = false) {
  const m = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.95,
    ...(paint ? { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 } : {}),
  });
  m.onBeforeCompile = (s) => {
    s.uniforms.grain = { value: grain };
    s.vertexShader = `attribute vec4 road;\nvarying vec3 vRoad;\nvarying float vGlow;\nvarying vec2 vPlace;\nvarying vec2 vLand;\n${s.vertexShader}`.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\nvRoad = vec3(road.x, road.y / 50.0, road.z / 10.0);\nvGlow = road.w / 255.0;\nvPlace = uv;\nvLand = position.xz;',
    );
    s.fragmentShader =
      `uniform sampler2D grain;\nvarying vec3 vRoad;\nvarying float vGlow;\nvarying vec2 vPlace;\nvarying vec2 vLand;\nfloat roadH;\nfloat roadShine;\n${s.fragmentShader}`
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
float kind = floor(vRoad.x + 0.5);
// плитка и бордюр — вдоль улицы, остальное — по земле
vec4 near4 = texture2D(grain, kind == 1.0 ? vPlace / 2.4 : vLand / (kind == 3.0 ? 3.1 : 1.7));
float big = texture2D(grain, vLand / 43.0).a;
roadShine = 0.95;
roadH = near4.r;
float tone = 1.0;
if (kind == 0.0 || kind == 5.0) {
  tone = 0.72 + near4.r * 0.4 + (big - 0.5) * 0.3;
  float edge = vRoad.z - abs(vPlace.x);
  if (vRoad.y > 0.0) {
    // колеи светлее, середина полосы — тёмная от масла
    float f = abs(fract(edge / vRoad.y) - 0.5);
    tone *= 1.0 + 0.055 * smoothstep(0.14, 0.0, abs(f - 0.27)) - 0.06 * smoothstep(0.13, 0.0, f);
  }
  if (vRoad.z > 0.0 && kind == 0.0) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.3, 0.27, 0.22), 0.28 * smoothstep(0.7, 0.0, edge));
${
  rich
    ? `  if (kind == 0.0) {
    // заплатки: прямоугольники поновее
    vec2 cell = vPlace / vec2(2.7, 6.5);
    vec2 id = floor(cell);
    float luck = fract(sin(dot(id, vec2(12.9898, 78.233)) + floor(vRoad.z * 10.0 + 0.5)) * 43758.5453);
    vec2 side = abs(fract(cell) - 0.5);
    float in1 = step(side.x, 0.2 + fract(luck * 91.0) * 0.28) * step(side.y, 0.12 + fract(luck * 53.0) * 0.36);
    if (luck > 0.9) tone *= mix(1.0, 0.86, in1);
    // трещины, залитые битумом
    float vein = texture2D(grain, vLand / 17.0 + 0.37).a;
    float wide = fwidth(vein) + 0.0006;
    tone *= 1.0 - 0.24 * (1.0 - smoothstep(wide * 0.5, wide * 1.6, abs(vein - 0.44))) * smoothstep(0.52, 0.6, big) * smoothstep(0.03, 0.004, wide);
  }`
    : ''
}
  if (kind == 5.0) {
    // краска стёрта пятнами, под ней — асфальт
    float worn = smoothstep(0.5, 0.95, near4.r * 0.55 + big * 0.75);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2), worn * 0.6);
    tone = 0.94 + near4.r * 0.1;
    roadShine = 0.8;
  }
} else if (kind == 1.0) {
  tone = 0.62 + near4.g * 0.56 + (big - 0.5) * 0.24;
  roadH = near4.g * 1.6;
  roadShine = 0.88;
} else if (kind == 2.0) {
  float wide = fwidth(vPlace.y);
  float joint = 1.0 - smoothstep(0.012, 0.012 + wide, abs(fract(vPlace.y) - 0.5));
  tone = (0.84 + near4.r * 0.26 + (big - 0.5) * 0.16) * (1.0 - joint * 0.45 * smoothstep(0.2, 0.02, wide));
  roadShine = 0.85;
} else if (kind == 6.0) {
  vec2 rib = abs(fract(vPlace * 8.0) - 0.5);
  float seen = smoothstep(0.35, 0.05, fwidth(vPlace.x * 8.0));
  tone = 0.95 + 0.4 * seen * step(max(rib.x, rib.y), 0.3) * step(vPlace.x, 5.0);
  roadShine = 0.55;
} else {
  tone = 0.62 + near4.b * 0.72 + (big - 0.5) * 0.3;
  roadH = near4.b * 2.0;
}
diffuseColor.rgb *= tone;`,
        )
        // под перекрытием тоннеля солнца нет — светят лампы, одинаково днём и ночью
        .replace('#include <opaque_fragment>', 'outgoingLight = mix(outgoingLight, diffuseColor.rgb * 0.8, vGlow);\n#include <opaque_fragment>')
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = roadShine;');
    if (rich)
      s.fragmentShader = s.fragmentShader
        .replace('void main() {', `${BUMP}\nvoid main() {`)
        .replace(
          '#include <normal_fragment_maps>',
          '#include <normal_fragment_maps>\nfloat close1 = smoothstep(35.0, 6.0, vViewPosition.z);\nif (close1 > 0.0) normal = grainNormal(normal, roadH, 0.007 * close1);',
        );
  };
  m.customProgramCacheKey = () => `city-road-${rich}`;
  return m;
}
