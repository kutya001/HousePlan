/**
 * Обстановка улиц и дворов города: остановки, светофоры, переходы, фонари, машины, лавки, детские и спортивные
 * площадки, заборы частного сектора. Что есть на карте — стоит, где на карте; остальное расставлено по правилам
 * и всегда одинаково (случайность — только cityHash). Без DOM и без three.
 *
 * У предмета своя система координат: x — вдоль него (angle, градусы), +y — его «лицо»: открытая сторона
 * остановки, сиденье лавки, линзы светофора, рожок фонаря — к дороге.
 */
import { bboxOf, pointInPolygon, polygonArea, polygonCentroid, rectCorners, toWorld } from '../core/geometry.js';
import { cityHash, minRect } from '../model/city.js';
import { cityTrees } from './cityBuilding.js';
import { CARS } from './cityCars.js';
import { partsReach } from './cityParts.js';
import { atEdge, buildingEdges } from './cityFacade.js';
import { landmarkBoxes } from './landmarkParts.js';
import { panelPoly, planFences, FENCE_H } from './cityFences.js';
import { aryks, entrances, hedges, junctions, medians, parks, pavements, powerLines } from './cityStreetExtras.js';
import { StreetPath, StreetSpace } from './streetSpace.js';

const post = (r, h) => [[0, 0, r * 2, r * 2, 0, h]];
/** Машина: кузов до пояса и кабина. */
const auto = (kind) => {
  const { L, W, H, hull, cab } = CARS[kind];
  const belt = hull.at(-2)[1];
  return {
    w: L,
    d: W + 0.02,
    h: H,
    solid: [
      [0, 0, L - 0.1, W - 0.05, 0, belt - 0.05],
      [(cab[1][0] + cab[2][0]) / 2, 0, cab[1][0] - cab[2][0] + 0.4, W - 0.18, belt - 0.05, H - 0.03],
    ],
  };
};

/**
 * Предметы: габариты в плане, высота; solid — части, сквозь которые не пройти: [x, y, w, d, низ, верх];
 * over — на сколько метров верх выступает за габарит в плане (консоль фонаря, траверса столба).
 */
export const STREET_ITEMS = {
  stop: {
    w: 4.2,
    d: 1.5,
    h: 2.5,
    solid: [
      [0, -0.68, 4.2, 0.1, 0, 2.4],
      [-2.05, -0.1, 0.1, 1.2, 0, 2.4],
      [2.05, -0.1, 0.1, 1.2, 0, 2.4],
      [0, -0.4, 2.8, 0.4, 0, 0.45],
    ],
  },
  sign: { w: 0.5, d: 0.3, h: 2.6, solid: post(0.06, 2.6) },
  light: { w: 0.4, d: 0.5, h: 3.4, solid: post(0.09, 3.4) },
  lightArm: { w: 0.4, d: 0.4, h: 6.1, over: 4.3, solid: post(0.13, 5.9) },
  signMain: { w: 0.6, d: 0.2, h: 3, solid: post(0.05, 2.9) },
  signYield: { w: 0.6, d: 0.2, h: 3, solid: post(0.05, 2.9) },
  signCross: { w: 0.6, d: 0.2, h: 3, solid: post(0.05, 2.9) },
  signSpeed: { w: 0.6, d: 0.2, h: 3, solid: post(0.05, 2.9) },
  lamp: { w: 0.3, d: 0.3, h: 7.1, over: 1.6, solid: post(0.12, 7) },
  lampTwin: { w: 0.35, d: 0.35, h: 8.2, over: 1.8, solid: post(0.14, 8) },
  lampBall: { w: 0.4, d: 0.4, h: 3.4, solid: post(0.1, 3.3) },
  lampRetro: { w: 1.1, d: 0.4, h: 3.7, solid: post(0.12, 3.6) },
  ...Object.fromEntries(Object.keys(CARS).map((k) => [k, auto(k)])),
  bench: { w: 1.7, d: 0.55, h: 0.9, solid: [[0, 0, 1.7, 0.5, 0, 0.46]] },
  bin: { w: 0.5, d: 0.48, h: 0.8, solid: post(0.22, 0.75) },
  kiosk: { w: 3, d: 2.1, h: 2.65, solid: [[0, -0.1, 2.85, 1.75, 0, 2.6]] },
  booth: { w: 2.5, d: 2.1, h: 2.45, solid: [[0, -0.1, 2.45, 1.65, 0, 2.4]] },
  billboard: {
    w: 6.2,
    d: 0.8,
    h: 7.7,
    solid: [
      [0, 0, 1.2, 0.7, 0, 0.35],
      [0, 0, 0.34, 0.34, 0.35, 4.5],
      [0, 0, 6.2, 0.4, 4.5, 7.7],
    ],
  },
  citylight: { w: 1.4, d: 0.3, h: 2.6, solid: [[0, 0, 1.36, 0.24, 0, 2.6]] },
  hydrant: { w: 0.4, d: 0.4, h: 0.8, solid: post(0.14, 0.75) },
  pole: { w: 0.3, d: 0.3, h: 8.4, over: 0.6, solid: post(0.11, 8.3) },
  poleLamp: { w: 0.3, d: 0.3, h: 8.4, over: 1.6, solid: post(0.11, 8.3) },
  dumpster: { w: 4.35, d: 1.65, h: 1.5, solid: [[0, -0.05, 4.3, 1.5, 0, 1.2]] },
  rack: { w: 2.4, d: 1.7, h: 1, solid: [[0, 0, 2.1, 0.6, 0, 0.7]] },
  flowerbed: { w: 3.5, d: 2.1, h: 0.5, solid: [[0, 0, 3.1, 1.8, 0, 0.24]] },
  planter: { w: 1.15, d: 0.55, h: 0.8, solid: [[0, 0, 1.1, 0.52, 0, 0.48]] },
  hedge: { w: 2.52, d: 0.76, h: 1.05, solid: [[0, 0, 2.5, 0.7, 0, 0.95]] },
  bollard: { w: 0.2, d: 0.2, h: 0.85, solid: post(0.08, 0.85) },
  swing: {
    w: 3.2,
    d: 1.6,
    h: 2.2,
    solid: [
      [-1.5, 0, 0.12, 1.5, 0, 2.2],
      [1.5, 0, 0.12, 1.5, 0, 2.2],
    ],
  },
  slide: { w: 3.8, d: 0.9, h: 2.3, solid: [[-1.2, 0, 1.1, 0.9, 0, 1.4]] },
  sandbox: { w: 2.4, d: 2.4, h: 0.3, solid: [[0, 0, 2.4, 2.4, 0, 0.28]] },
  goal: {
    w: 5.2,
    d: 1.4,
    h: 2.1,
    solid: [
      [-2.5, 0.6, 0.12, 0.12, 0, 2.1],
      [2.5, 0.6, 0.12, 0.12, 0, 2.1],
    ],
  },
  hoop: { w: 1.8, d: 1.3, h: 3.6, solid: [[0, -0.5, 0.2, 0.2, 0, 3.5]] },
  fountain: { w: 6, d: 6, h: 2.1, solid: [[0, 0, 5.6, 5.6, 0, 0.6]] },
};
/** Предмет — машина? */
export const isCar = (kind) => kind in CARS;

const BIG = new Set(['primary', 'secondary', 'tertiary', 'trunk']);
const LOCAL = new Set(['residential', 'living_street', 'unclassified']);
const WALKS = new Set(['footway', 'path', 'cycleway', 'steps', 'pedestrian', 'track']);
const LAMP_STEP = 35;
const YARD_FLOORS = 4;
const PLAY = { w: 11, d: 9 }; // м: своя детская площадка
const PLAY_NEAR = 60; // м: ближе уже есть другая — вторую не ставим
const PORCH_CLEAR = 3; // м: перед крыльцом пусто
const AROUND = 45; // м: дома и дороги соседних кусков, которые влияют на этот
/** Участки, на которых стоять нельзя; parking и playground — только своим предметам. */
const BAN = new Set(['water', 'construction', 'pitch', 'parking', 'playground']);

/** Повернуть предмет лицом (+y) в сторону (fx, fy). */
const facing = (fx, fy) => (Math.atan2(-fx, fy) * 180) / Math.PI;
const degrees = (ux, uy) => (Math.atan2(uy, ux) * 180) / Math.PI;

/** Всё сразу — для тестов и там, где ждать некому. */
export function cityStreets(...args) {
  const job = cityStreetsSteps(...args);
  let step = job.next();
  while (!step.done) step = job.next();
  return step.value;
}

/**
 * Обстановка куска квадрата, по порциям: между yield можно отдать кадр.
 * @param doc — CityDoc; tile — квадрат; part { x, y, size } — его кусок; entries — CityEntries
 * @param ground(x, y) — высота земли; lite — только остановки, светофоры, переходы и заборы
 * @param houseAt(id) — контур дома-проекта, стоящего на месте здания, или null
 * @returns {{ items: [{ kind, x, y, angle, tone }], zebras: [{ x, y, ux, uy, width }], pads: [{ x, y, w, d, angle }],
 *   panels, gates, wires: [{ a, b }], aryks: [{ a, b }] }}
 */
export function* cityStreetsSteps(doc, tile, part, entries, ground, { lite = false, houseAt = () => null } = {}) {
  const out = { items: [], zebras: [], pads: [], panels: [], gates: [], wires: [], aryks: [] };
  const space = new StreetSpace(part);
  const box = { x0: part.x, y0: part.y, x1: part.x + part.size, y1: part.y + part.size };
  const inside = (p) => p.x >= box.x0 && p.x < box.x1 && p.y >= box.y0 && p.y < box.y1;
  const near = (p, r) => p.x > box.x0 - r && p.x < box.x1 + r && p.y > box.y0 - r && p.y < box.y1 + r;

  // ── Что уже занято ────────────────────────────────────────────────────
  const tiles = [...doc.tiles.values()].filter(
    (t) => t.x < box.x1 + AROUND && t.x + t.size > box.x0 - AROUND && t.y < box.y1 + AROUND && t.y + t.size > box.y0 - AROUND,
  );
  const buildings = [];
  for (const t of tiles) for (const b of doc.views(t.key)) if (near(b, AROUND + Math.max(b.rect.w, b.rect.d) / 2)) buildings.push(b);
  for (const b of buildings) {
    space.add('build', b.points);
    // проект на месте здания бывает намного шире прежнего контура; пока он грузится — с запасом
    const house = b.house && houseAt(b.id);
    if (house) {
      space.add('build', house);
      space.add('own', house, 1.5);
    }
    if (b.own || b.house) space.add('own', b.points, b.house ? 5 : 0.5);
    if (b.mark) space.add('own', b.points, 2);
    if (b.parts) space.add('own', b.points, partsReach(b) + 0.5);
  }
  const marks = [...tiles.flatMap((t) => doc.marks(t.key)).map((m) => [m, null]), ...buildings.filter((b) => b.mark).map((b) => [b.mark, b])];
  for (const [m, b] of marks) {
    for (const o of landmarkBoxes(m, b, ground))
      space.add('own', rectCorners((o.minX + o.maxX) / 2, (o.minY + o.maxY) / 2, o.maxX - o.minX + 2, o.maxY - o.minY + 2, 0));
  }
  const areas = tile.areas
    .map((a) => ({ ...a, bb: bboxOf(a.points) }))
    .filter((a) => a.bb.maxX > box.x0 && a.bb.minX < box.x1 && a.bb.maxY > box.y0 && a.bb.minY < box.y1);
  for (const a of areas) {
    if (a.own) space.add('own', a.points);
    else if (BAN.has(a.kind)) space.add('ban', a.points, 0, a);
  }
  const roads = [];
  const walks = [];
  for (const road of tile.roads) {
    const path = new StreetPath(road.points);
    if (path.pts.length < 2 || path.b.x1 < box.x0 - 30 || path.b.x0 > box.x1 + 30 || path.b.y1 < box.y0 - 30 || path.b.y0 > box.y1 + 30) continue;
    const walk = WALKS.has(road.cls);
    for (let i = 1; i < path.pts.length; i++) {
      space.add(walk ? 'walk' : 'drive', [path.pts[i - 1], path.pts[i]], road.width / 2, road);
      if (road.own) space.add('own', [path.pts[i - 1], path.pts[i]], road.width / 2);
    }
    (walk ? walks : roads).push({ road, path });
  }
  // под мостом, на насыпи и у перил ничего не ставим: столб проткнул бы плиту
  for (const b of tile.bridges || []) for (let i = 1; i < b.points.length; i++) space.add('own', [b.points[i - 1], b.points[i]], b.side + 0.8);
  // над выемкой тоннеля и у её края — тоже
  for (const o of tile.openings || []) for (let i = 1; i < o.points.length; i++) space.add('own', [o.points[i - 1], o.points[i]], o.side + 0.8);
  yield;
  // двери: крыльцо и 3 м перед ним — всегда свободны
  const doors = new Map();
  for (const [i, b] of buildings.entries()) {
    if (i % 60 === 59) yield;
    if (!near(b, Math.max(b.rect.w, b.rect.d) / 2 + 8)) continue;
    const { list } = entries.of(b);
    doors.set(b.id, list);
    for (const e of list) {
      const deep = porchDepth(e);
      space.add('door', [e, { x: e.x + e.out.x * (deep + PORCH_CLEAR), y: e.y + e.out.y * (deep + PORCH_CLEAR) }], e.wide / 2 + 0.45);
    }
  }
  yield;

  const objects = tiles.flatMap((t) => t.objects || []).filter((o) => near(o, 20) && Number.isFinite(o.x) && Number.isFinite(o.y));
  const inPart = (poly) => poly.every(inside);
  /** Поставить предмет, если ему ничто не мешает. @returns предмет или null */
  const place = (kind, x, y, angle, need, { tone, skip = null, pad = 0 } = {}) => {
    const s = STREET_ITEMS[kind];
    const poly = rectCorners(x, y, s.w + pad * 2, s.d + pad * 2, angle);
    if (!inPart(poly) || space.busy(poly, { own: 0, ...need }, skip)) return null;
    const it = { kind, x, y, angle, tone: tone ?? cityHash(`${kind}${Math.round(x * 10)}:${Math.round(y * 10)}`) };
    out.items.push(it);
    space.add('item', rectCorners(x, y, s.w, s.d, angle), 0, it);
    return it;
  };

  yield* fromMap({ objects, roads, space, out, inside, place, lite });
  yield;
  const houses = buildings.filter((b) => b.kind === 'house' && b.floors <= 2);
  if (houses.length) {
    Object.assign(out, planFences(space, roads, houses, inside));
    for (const p of out.panels) space.add('item', panelPoly(p));
  }
  if (lite) return out;
  yield;
  // деревья уже выросли по своим правилам: предметы обходят стволы
  for (const p of cityTrees(tile, Infinity, part)) space.add('tree', [p], 0.3);
  yield;
  const flats = buildings.filter((b) => b.kind === 'apartments' && b.floors >= YARD_FLOORS && !b.own && !b.house && !b.mark);
  const contains = (list, p) => list.find((a) => p.x > a.bb.minX && p.x < a.bb.maxX && p.y > a.bb.minY && p.y < a.bb.maxY && pointInPolygon(p, a.points));
  const ctx = { roads, walks, areas, buildings, flats, houses, doors, space, out, place, inside, contains, porch: porchDepth };
  yield* junctions(ctx);
  yield* medians(ctx);
  yield;
  lampsAlong(roads, inside, place, out);
  yield;
  yield* powerLines(ctx);
  yield* parkings(areas, place);
  yield* yards(ctx);
  yield* sports(areas, place);
  yield* entrances(ctx);
  yield;
  yield* parks(ctx);
  yield;
  yield* pavements(ctx);
  yield* roadside(ctx);
  yield* hedges(ctx);
  yield* aryks(ctx);
  return out;
}

const porchDepth = (e) => Math.max(0, ...e.steps.at(-1).poly.map((p) => (p.x - e.x) * e.out.x + (p.y - e.y) * e.out.y));

/** Ближайшая дорога к точке; test — какие подходят. */
function nearestRoad(roads, p, far, test) {
  let best = null;
  for (const r of roads) {
    if (!test(r.road) || r.path.beyond(p, far)) continue;
    const n = r.path.near(p);
    // у перекрёстка до двух улиц одинаково: важнее та, что шире
    if (n.d <= far && (!best || n.d < best.d - 0.5 || (n.d < best.d + 0.5 && r.road.width > best.road.width))) best = { ...n, ...r };
  }
  return best;
}

const street = (r) => BIG.has(r.cls) || LOCAL.has(r.cls);

/** Остановки, светофоры, переходы, фонари, лавки и фонтаны, отмеченные на карте. */
function* fromMap({ objects, roads, space, out, inside, place, lite }) {
  const of = (kind) => objects.filter((o) => o.kind === kind);
  for (const o of of('cross')) {
    const r = nearestRoad(roads, o, 7, street) || nearestRoad(roads, o, 7, () => true);
    if (!r || out.zebras.some((z) => Math.hypot(z.x - r.x, z.y - r.y) < 5)) continue;
    const z = { x: r.x, y: r.y, ux: r.ux, uy: r.uy, width: r.road.width };
    // улицу под своим участком вырезали или на ней стоит дом — переходить нечего
    const ends = [1, 0, -1].map((k) => ({ x: z.x - z.uy * k * (z.width / 2), y: z.y + z.ux * k * (z.width / 2) }));
    if (space.busy([ends[0], ends[2]], { build: 1.5 }) || r.road.cut?.some((a) => ends.some((p) => pointInPolygon(p, a.points)))) continue;
    const h = z.width / 2 + 1.5; // подход к переходу с тротуара тоже свободен
    space.add(
      'cross',
      [
        { x: z.x - z.uy * h, y: z.y + z.ux * h },
        { x: z.x + z.uy * h, y: z.y - z.ux * h },
      ],
      2,
    );
    out.zebras.push(z);
  }
  out.zebras = out.zebras.filter(inside);
  yield;
  const solid = { drive: 0.25, build: 0.5, item: 0.6, cross: 0, door: 0 };
  for (const o of of('stop')) {
    const r = nearestRoad(roads, o, 25, (q) => BIG.has(q.cls)) || nearestRoad(roads, o, 25, street);
    if (!r || out.items.some((q) => ['stop', 'sign'].includes(q.kind) && Math.hypot(q.x - o.x, q.y - o.y) < 14)) continue;
    // точка на оси дороги — стороны не знаем: ставим справа по ходу
    const sides = r.d < 1 ? [1, -1] : [r.side, -r.side];
    const put = (kind, outs, side) =>
      [0, 3, -3, 6, -6, 9, -9].some((ds) =>
        outs.some((away) => {
          if (r.s + ds < 0 || r.s + ds > r.path.L) return false;
          const q = r.path.at(r.s + ds);
          const [nx, ny] = [-q.uy * side, q.ux * side];
          const at = r.road.width / 2 + away;
          return place(kind, q.x + nx * at, q.y + ny * at, facing(-nx, -ny), solid);
        }),
      );
    // навес не помещается — хотя бы знак; с этой стороны никак — с другой
    sides.some((side) => put('stop', [2.4, 1.4, 3.4], side) || put('sign', [0.8, 0.5], side));
  }
  for (const o of of('light')) {
    const r = nearestRoad(roads, o, 15, street);
    if (!r) continue;
    for (const side of [1, -1]) {
      if (
        out.items.some(
          (q) => q.kind === 'light' && Math.hypot(q.x - (r.x - (r.uy * side * r.road.width) / 2), q.y - (r.y + (r.ux * side * r.road.width) / 2)) < 5,
        )
      )
        continue;
      [0, -2, 2, -4, 4, -6, 6, -9, 9, -12, 12].some((ds) => {
        if (r.s + ds < 0 || r.s + ds > r.path.L) return false;
        const q = r.path.at(r.s + ds);
        const at = r.road.width / 2 + 0.75;
        return place('light', q.x - q.uy * side * at, q.y + q.ux * side * at, facing(-q.ux * side, -q.uy * side), {
          drive: 0.2,
          build: 0.4,
          item: 0.3,
          door: 0,
        });
      });
    }
  }
  yield;
  if (lite) return;
  for (const o of of('lamp')) {
    const r = nearestRoad(roads, o, 12, () => true);
    // ширина дороги — по её виду: фонарь с обочины мог попасть на асфальт, сдвигаем к краю
    const off = r ? Math.max(r.d, r.road.width / 2 + 0.6) : 0;
    const at = r ? { x: r.x - r.uy * r.side * off, y: r.y + r.ux * r.side * off, angle: facing(r.uy * r.side, -r.ux * r.side) } : { x: o.x, y: o.y, angle: 0 };
    place('lamp', at.x, at.y, at.angle, { drive: 0.2, build: 0.3, item: 0.4, cross: 0, door: 0 });
  }
  for (const o of of('bench')) {
    const r = nearestRoad(roads, o, 12, () => true);
    place('bench', o.x, o.y, r ? facing(r.x - o.x || 1, r.y - o.y) : 0, { drive: 0.3, build: 0.2, item: 0.3, cross: 0, door: 0 });
  }
  for (const o of of('fountain')) place('fountain', o.x, o.y, 0, { drive: 0.3, build: 0.8, item: 0.5, door: 0 });
}

/** Фонари вдоль больших улиц: поочерёдно с двух сторон, за бордюром. */
function lampsAlong(roads, inside, place, out) {
  const lamps = out.items.filter((i) => i.kind === 'lamp' || i.kind === 'lampTwin');
  for (const { road, path } of roads) {
    if (!BIG.has(road.cls) || path.L < 12) continue;
    const n = Math.max(1, Math.round(path.L / LAMP_STEP));
    const first = cityHash(`${Math.round(path.pts[0].x)}:${Math.round(path.pts[0].y)}`) < 0.5 ? 1 : -1;
    for (let k = 0; k < n; k++) {
      const q = path.at(((k + 0.5) * path.L) / n);
      if (!inside(q)) continue;
      const side = k % 2 ? -first : first;
      for (const s of [side, -side]) {
        const at = road.width / 2 + 0.7;
        const [x, y] = [q.x - q.uy * s * at, q.y + q.ux * s * at];
        if (lamps.some((l) => Math.hypot(l.x - x, l.y - y) < LAMP_STEP * 0.6)) break;
        // до чужой дороги — дальше, чем до своей: на перекрёстке фонарь мешал бы
        const it = place(
          'lamp',
          x,
          y,
          facing(q.uy * s, -q.ux * s),
          { drive: 2, build: 0.8, item: 0.5, cross: 0.5, door: 0, gate: 0, tree: 0.4 },
          { skip: road },
        );
        if (it) {
          lamps.push(it);
          break;
        }
      }
    }
  }
}

/** Машины на стоянках: рядами вдоль длинной стороны, как разметка; между рядами — проезд. */
function* parkings(areas, place) {
  const need = { drive: 0.2, walk: 0.1, build: 0.6, item: 0.35, cross: 0.5, door: 0, gate: 0, tree: 0.2 };
  for (const a of areas) {
    if (a.kind !== 'parking' || a.own) continue;
    const r = minRect(a.points);
    if (r.d < 2.2 || r.w < 5) continue;
    const put = (u, v, turn) => {
      const p = toWorld({ x: u, y: v }, r.x, r.y, r.angle);
      const seed = `${Math.round(p.x * 5)}:${Math.round(p.y * 5)}`;
      if (cityHash(`${seed}k`) > 0.62) return;
      const pick = cityHash(`${seed}в`);
      const kind = pick < 0.46 ? 'car' : pick < 0.62 ? 'hatch' : pick < 0.94 ? 'suv' : 'van';
      const { w, d } = STREET_ITEMS[kind];
      const angle = r.angle + turn + (cityHash(`${seed}d`) < 0.5 ? 0 : 180) + (cityHash(`${seed}a`) - 0.5) * 3;
      if (rectCorners(p.x, p.y, w, d, angle).every((c) => pointInPolygon(c, a.points))) place(kind, p.x, p.y, angle, need);
    };
    // узкая полоса — машины одна за другой вдоль неё
    if (r.d < 4.8) for (let u = -r.w / 2 + 3; u < r.w / 2 - 2; u += 6) put(u, 0, 0);
    else
      for (let v = -r.d / 2, k = 0; v + 5 <= r.d / 2 + 0.5; v += k++ % 2 ? 5 : 11)
        for (let u = -r.w / 2 + 1.25; u < r.w / 2; u += 2.5) put(u, Math.min(v + 2.5, r.d / 2 - 2.3), 90);
    yield;
  }
}

/** Дворы многоэтажек: лавки у подъездов и детская площадка, если рядом нет своей. */
function* yards({ flats, doors, areas, place, out, space, inside }) {
  const plays = areas.filter((a) => a.kind === 'playground').map((a) => polygonCentroid(a.points));
  for (const b of flats) {
    const list = doors.get(b.id) || [];
    for (const [i, e] of list.entries()) {
      const deep = porchDepth(e);
      const roll = cityHash(`${b.id}b${i}`);
      for (const s of roll < 0.6 ? [1, -1] : [roll < 0.8 ? 1 : -1]) {
        const off = e.wide / 2 + 1.05;
        const at = deep + 0.6;
        // лавки напротив друг друга, лицом к дорожке
        const [tx, ty] = [-e.out.y * s, e.out.x * s];
        place('bench', e.x + e.out.x * at + tx * off, e.y + e.out.y * at + ty * off, facing(-tx, -ty), {
          drive: 0.3,
          walk: 0,
          build: 0.3,
          item: 0.4,
          door: 0,
          tree: 0.1,
          gate: 0,
          ban: 0,
        });
      }
    }
  }
  yield;
  for (const [n, b] of flats.entries()) {
    const e = doors.get(b.id)?.[0];
    if (!e || !inside(b) || plays.some((p) => Math.hypot(p.x - b.x, p.y - b.y) < PLAY_NEAR)) continue;
    const wall = buildingEdges(b)[entryEdge(b, e)];
    if (n % 6 === 5) yield;
    search: for (const o of [10, 14, 19, 25, 32]) {
      for (const k of [0.5, 0.3, 0.7, 0.12, 0.88]) {
        const p = atEdge(wall, wall.L * k, o);
        const angle = degrees(wall.ux, wall.uy);
        const poly = rectCorners(p.x, p.y, PLAY.w, PLAY.d, angle);
        if (!poly.every(inside) || plays.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < PLAY_NEAR)) continue;
        if (space.busy(poly, { drive: 3, walk: 0.5, build: 3, item: 1, door: 0, tree: 0, ban: 0.5, own: 1, cross: 1 })) continue;
        plays.push(p);
        out.pads.push({ x: p.x, y: p.y, ...PLAY, angle });
        for (const [kind, x, y, turn] of [
          ['swing', -2.6, -2.4, 0],
          ['slide', 2.6, -2.6, 0],
          ['sandbox', -3, 2.2, 0],
          ['bench', 2, 3.4, 180],
        ]) {
          const q = toWorld({ x, y }, p.x, p.y, angle);
          place(kind, q.x, q.y, angle + turn, {});
        }
        break search;
      }
    }
  }
  yield;
  // площадки с карты: снаряды от середины к краям, больше места — больше снарядов
  for (const a of areas) {
    if (a.kind !== 'playground' || a.own) continue;
    const r = minRect(a.points);
    const spots = [];
    for (let u = -Math.floor(r.w / 9) * 4.5; u <= r.w / 2; u += 4.5) for (let v = -Math.floor(r.d / 7) * 3.5; v <= r.d / 2; v += 3.5) spots.push({ u, v });
    spots.sort((p, q) => Math.hypot(p.u, p.v) - Math.hypot(q.u, q.v) || p.u - q.u || p.v - q.v);
    let left = Math.min(8, Math.max(1, Math.round(polygonArea(a.points) / 45)));
    const kinds = ['swing', 'slide', 'sandbox', 'bench'];
    let k = Math.floor(cityHash(`${Math.round(r.x)}:${Math.round(r.y)}`) * 3);
    for (const { u, v } of spots) {
      if (!left) break;
      const kind = kinds[k % 4];
      const p = toWorld({ x: u, y: v }, r.x, r.y, r.angle);
      const { w, d } = STREET_ITEMS[kind];
      if (!rectCorners(p.x, p.y, w, d, r.angle).every((c) => pointInPolygon(c, a.points))) continue;
      if (!place(kind, p.x, p.y, r.angle, { drive: 0.5, walk: 0.2, build: 0.8, item: 0.9, door: 0, tree: 0.2 })) continue;
      k++;
      left--;
    }
  }
}

/** На какой стене вход. */
function entryEdge(b, e) {
  let best = 0;
  let d = Infinity;
  buildingEdges(b).forEach((w, i) => {
    const off = Math.abs((e.x - w.p.x) * w.uy - (e.y - w.p.y) * w.ux);
    const s = (e.x - w.p.x) * w.ux + (e.y - w.p.y) * w.uy;
    if (s > -0.1 && s < w.L + 0.1 && off < d) [best, d] = [i, off];
  });
  return best;
}

/** Спортплощадки с карты: большая — ворота, поменьше — баскетбольные кольца. */
function* sports(areas, place) {
  for (const a of areas) {
    if (a.kind !== 'pitch' || a.own) continue;
    const r = minRect(a.points);
    if (r.w < 12 || r.d < 6) continue;
    const kind = r.w >= 32 && r.d >= 14 ? 'goal' : 'hoop';
    const { w, d } = STREET_ITEMS[kind];
    for (const s of [1, -1]) {
      for (let back = 1; back < r.w * 0.2; back++) {
        const p = toWorld({ x: s * (r.w / 2 - back), y: 0 }, r.x, r.y, r.angle);
        const [ux, uy] = [(r.x - p.x) / (r.w / 2 - back), (r.y - p.y) / (r.w / 2 - back)];
        const angle = facing(ux, uy);
        if (!rectCorners(p.x, p.y, w, d, angle).every((c) => pointInPolygon(c, a.points))) continue;
        if (place(kind, p.x, p.y, angle, { drive: 0.3, build: 0.3, item: 0.3, door: 0 })) break;
      }
    }
  }
  yield;
}

/** Машины у проездов во дворах многоэтажек и изредка — у обочины жилой улицы. */
function* roadside({ roads, flats, houses, place, inside }) {
  const need = { drive: 0.12, walk: 0.15, build: 1.2, item: 0.2, cross: 3, door: 0, gate: 0, tree: 0.3, ban: 0.3 };
  let n = 0;
  for (const { road, path } of roads) {
    if (road.own) continue;
    const yard = road.cls === 'service' && road.width >= 3;
    if (!yard && !LOCAL.has(road.cls)) continue;
    const [step, share, near] = yard ? [5.8, 0.4, flats] : [13, 0.09, [...flats, ...houses]];
    const rows = near.filter((b) => !path.beyond(b, 45 + b.rect.w / 2));
    if (!rows.length) continue;
    for (const side of [1, -1]) {
      for (let s = 4; s < path.L - 4; s += step) {
        const q = path.at(s);
        const id = `${Math.round(q.x * 2)}:${Math.round(q.y * 2)}:${side}`;
        if (!inside(q) || cityHash(id) > share) continue;
        if (!yard) {
          // на изгибе машина вылезла бы с края дороги
          const [f, e] = [path.at(Math.max(0, s - 2.5)), path.at(Math.min(path.L, s + 2.5))];
          if (f.ux * e.ux + f.uy * e.uy < 0.998) continue;
        }
        if (yard && !rows.some((b) => Math.hypot(b.x - q.x, b.y - q.y) < 45 + b.rect.w / 2)) continue;
        const pick = cityHash(`${id}в`);
        const kind = pick < 0.42 ? 'car' : pick < 0.58 ? 'hatch' : pick < 0.86 ? 'suv' : pick < 0.95 ? 'van' : 'minibus';
        // у жилой улицы сбоку бордюр и тротуар: машина стоит на асфальте вдоль него
        const { d } = STREET_ITEMS[kind];
        const at = yard ? road.width / 2 + 0.16 + d / 2 : road.width / 2 - 0.25 - d / 2;
        const room = yard ? need : { ...need, drive: 4, walk: 1 };
        place(kind, q.x - q.uy * side * at, q.y + q.ux * side * at, degrees(q.ux, q.uy) + (side > 0 ? 0 : 180), room, { skip: yard ? null : road });
      }
    }
    if (++n % 20 === 0) yield;
  }
}

/** Тела предмета для столкновений: { poly, h0, h1, kind }. */
export function itemSolids(it) {
  return STREET_ITEMS[it.kind].solid.map(([x, y, w, d, h0, h1]) => {
    const p = toWorld({ x, y }, it.x, it.y, it.angle);
    return { poly: rectCorners(p.x, p.y, w, d, it.angle), h0, h1, kind: 'item' };
  });
}

/** Тело куска забора. */
export const panelSolid = (p) => ({ poly: panelPoly(p), h0: 0, h1: FENCE_H, kind: 'fence' });
