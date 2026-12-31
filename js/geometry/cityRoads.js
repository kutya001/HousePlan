/**
 * Дороги города как настоящие предметы: полотно асфальта, бордюрный камень, приподнятый тротуар с гранью,
 * газон на разделительной полосе, дорожки дворов. Всё — выпуклые куски, которые не перекрываются: у каждой точки
 * одно покрытие, поэтому слои не мерцают. Куски лежат ровно на нарисованной сетке земли. Разметка —
 * cityRoadPaint.js, сетка улиц — cityRoadNet.js. Без DOM и без three.
 */
import { bboxOf, clipPolygonHalfPlane, polygonArea } from '../core/geometry.js';
import { Tris, rgb } from './cityTris.js';
import { meshGround } from './cityStreetModels.js';
import { KERB, Pieces, cap, carve, corners, inConvex, parts, positive, roadNet, walkWidth, wedge } from './cityRoadNet.js';
import { planMarks, roadPaint } from './cityRoadPaint.js';

export const GRID = 25; // м: шаг сетки земли в 3D
export const LIFT = { asphalt: 0.02, paint: 0.032, path: 0.03, slab: 0.15 }; // м над землёй
/** Вид покрытия для материала: по нему шейдер выбирает рисунок. */
export const KIND = { asphalt: 0, tile: 1, kerb: 2, grass: 3, soil: 4, paint: 5, iron: 6 };
const LOW = 0.03; // м: бордюр у перехода почти вровень с дорогой
const RAMP = [1.5, 2.6]; // м от середины перехода: до первого бордюр опущен, ко второму поднялся
const FLAT = 0.004; // м: ровнее — кусок не режем по сетке земли
const EDGE = 20; // м: за краем квадрата дороги есть ещё на столько
const TINY = 0.01; // м²: осколки мельче не нужны

const COLORS = {
  big: rgb('#6c6b69'),
  street: rgb('#777572'),
  drive: rgb('#82807b'),
  lot: rgb('#878580'),
  walk: rgb('#bdb7aa'),
  path: rgb('#bfb9ab'),
  soil: rgb('#a08c6c'),
  kerb: rgb('#cfccc4'),
  side: rgb('#b3afa6'),
  grass: rgb('#7f9f59'),
  bump: [rgb('#e0b23a'), rgb('#33322f')],
};

/** Треугольники дороги: road — вид покрытия, ширина полосы и половина ширины дороги (для следов колёс). */
export class RoadTris extends Tris {
  constructor() {
    super();
    this.road = [];
  }

  /** Выпуклый кусок: pts — [x, y, z] по кругу, uv — по точкам. */
  fan(pts, n, color, uv, road) {
    for (let i = 1; i < pts.length - 1; i++) {
      this.tri(pts[0], pts[i], pts[i + 1], n, color, uv[0], uv[i], uv[i + 1]);
      for (let k = 0; k < 3; k++) this.road.push(road[0], road[1], road[2]);
    }
  }
}

/** Земля куска: высота и раскладка выпуклого контура по треугольникам её сетки. */
export class Draper {
  constructor(ground, grid = GRID) {
    this.at = ground;
    this.grid = grid;
  }

  /** Ровная ли земля под рамкой: тогда куску хватит своих вершин. */
  _flat(b) {
    const { grid: GRID } = this;
    const [i0, i1] = [Math.floor(b.minX / GRID), Math.ceil(b.maxX / GRID)];
    const [j0, j1] = [Math.floor(b.minY / GRID), Math.ceil(b.maxY / GRID)];
    const h = (i, j) => this.at(i * GRID, j * GRID);
    const a = h(i0, j0);
    const [du, dv] = [(h(i1, j0) - a) / (i1 - i0 || 1), (h(i0, j1) - a) / (j1 - j0 || 1)];
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (Math.abs(a + du * (i - i0) + dv * (j - j0) - h(i, j)) > FLAT) return false;
    return true;
  }

  /** Куски контура, каждый — в одном треугольнике сетки земли. */
  split(poly) {
    const { grid: GRID } = this;
    const b = bboxOf(poly);
    if (this._flat(b)) return [poly];
    let list = [poly];
    for (const [nx, ny] of [
      [1, 0],
      [0, 1],
      [1, 1],
    ]) {
      const v = poly.map((p) => (p.x * nx + p.y * ny) / GRID);
      const [from, to] = [Math.floor(Math.min(...v) + 1e-6) + 1, Math.ceil(Math.max(...v) - 1e-6)];
      for (let k = from; k < to; k++) {
        const o = nx ? { x: k * GRID, y: 0 } : { x: 0, y: k * GRID };
        list = list.flatMap((p) =>
          [clipPolygonHalfPlane(p, o, { x: nx, y: ny }), clipPolygonHalfPlane(p, o, { x: -nx, y: -ny })].filter((q) => q.length > 2 && polygonArea(q) > 1e-4),
        );
      }
    }
    return list;
  }

  /** Нормаль земли под куском. */
  normal(poly) {
    const c = poly.reduce((s, p) => ({ x: s.x + p.x / poly.length, y: s.y + p.y / poly.length }), { x: 0, y: 0 });
    const e = 1;
    const v = [this.at(c.x - e, c.y) - this.at(c.x + e, c.y), 2 * e, this.at(c.x, c.y - e) - this.at(c.x, c.y + e)];
    const l = Math.hypot(...v);
    return v.map((k) => k / l);
  }
}

const clipBox = (poly, b) => {
  let p = poly;
  for (const [o, n] of [
    [
      { x: b.x, y: 0 },
      { x: 1, y: 0 },
    ],
    [
      { x: b.x + b.size, y: 0 },
      { x: -1, y: 0 },
    ],
    [
      { x: 0, y: b.y },
      { x: 0, y: 1 },
    ],
    [
      { x: 0, y: b.y + b.size },
      { x: 0, y: -1 },
    ],
  ]) {
    if (p.length < 3) return [];
    p = clipPolygonHalfPlane(p, o, n);
  }
  return p.length < 3 || polygonArea(p) < TINY ? [] : p;
};

/** Полоса вдоль дороги между боковыми отступами a и b: по куску на звено; breaks — где порезать (м от начала). */
function* strips(path, a, b, breaks = []) {
  for (let i = 1; i < path.pts.length; i++) {
    const [s0, s1] = [path.cum[i - 1], path.cum[i]];
    const at = [s0, ...breaks.filter((s) => s > s0 + 0.01 && s < s1 - 0.01), s1];
    const f = path._seg(i, s0);
    for (let k = 1; k < at.length; k++) {
      const p = (s, o) => ({ x: f.x + f.ux * (s - s0) - f.uy * o, y: f.y + f.uy * (s - s0) + f.ux * o });
      yield { poly: positive([p(at[k - 1], a), p(at[k], a), p(at[k], b), p(at[k - 1], b)]), frame: f, s0: at[k - 1], s1: at[k] };
    }
  }
}

/** Клинья на поворотах самой дороги: снаружи поворота между прямыми звеньями — щель. */
function* bends(path, half) {
  for (let i = 1; i < path.pts.length - 1; i++) {
    const [f, g] = [path._seg(i, path.cum[i]), path._seg(i + 1, path.cum[i])];
    const turn = f.ux * g.uy - f.uy * g.ux;
    if (Math.abs(turn) < 0.01) continue;
    const o = turn > 0 ? -1 : 1;
    yield { poly: wedge(g, { x: -f.uy * o, y: f.ux * o }, half, { x: -g.uy * o, y: g.ux * o }, half), frame: g };
  }
}

const run = (job) => {
  let step = job.next();
  while (!step.done) step = job.next();
  return step.value;
};

/** Расчёт сразу целиком — для тестов. */
export function cityRoads(doc, tile, part, ground, opts) {
  return run(cityRoadsSteps(doc, run(tileStreetsSteps(doc, tile, opts)), part, ground, opts));
}

/** Под своим участком дороги нет: его выпуклые части. */
const cutsOf = (r) => (r ? (r.cuts ||= (r.road.cut || []).flatMap((a) => parts(a.points).map((poly) => ({ poly, bb: bboxOf(poly) })))) : []);

/**
 * Улицы целого квадрата: перекрёстки, фигуры проезжей части, зебры и стоп-линии. Считается один раз,
 * из него берут все куски квадрата — поэтому на их стыках разметка и бордюры сходятся.
 * @param houseAt(id) — контур дома-проекта на месте здания или null
 * @param standsOf(t, meets) — по одному { poly }: ступени, портики, подножия памятников квадрата; покрытие обходит и их
 * @param walk — false: переходов и стоп-линий нет (тоннель)
 */
export function* tileStreetsSteps(doc, tile, { houseAt = () => null, standsOf = () => [], walk = true } = {}) {
  const box = { minX: tile.x - EDGE, minY: tile.y - EDGE, maxX: tile.x + tile.size + EDGE, maxY: tile.y + tile.size + EDGE };
  const meets = (b) => b.minX < box.maxX && b.maxX > box.minX && b.minY < box.maxY && b.maxY > box.minY;
  const net = yield* roadNet(tile, tile, { objects: [...doc.tiles.values()].flatMap((t) => t.objects || []) });
  yield;
  // здания: покрытие в них не заходит
  const builds = new Pieces();
  for (const t of doc.tiles.values()) {
    if (t.x > box.maxX + 60 || t.x + t.size < box.minX - 60 || t.y > box.maxY + 60 || t.y + t.size < box.minY - 60) continue;
    for (const b of doc.views(t.key)) {
      if (b.look === 'canopy' || !meets(bboxOf(b.points))) continue;
      for (const poly of [b.points, b.house && houseAt(b.id)]) if (poly) for (const p of parts(poly)) builds.add({ poly: p });
    }
    yield;
    let k = 0;
    for (const { poly } of standsOf(t, meets)) {
      if (poly && meets(bboxOf(poly))) for (const p of parts(poly)) builds.add({ poly: p });
      if (++k % 60 === 0) yield;
    }
    yield;
  }
  // над выемкой тоннеля нет ни асфальта, ни тротуара
  const pits = new Pieces();
  for (const { poly } of tile.pits || []) {
    pits.add({ poly });
    builds.add({ poly });
  }
  // асфальт: фигуры дорог по старшинству
  const drives = new Pieces();
  const add = (shape, r) => {
    const cut = pits.list.length ? [...cutsOf(r), ...pits.near(bboxOf(shape.poly))] : cutsOf(r);
    for (const poly of cut.length ? carve(shape.poly, cut) : [shape.poly]) drives.add({ ...shape, poly: positive(poly), r });
  };
  const angles = net.nodes.flatMap((n) => corners(n).map((c) => ({ ...c, node: n })));
  yield;
  for (const c of angles) {
    if (c.wedge) continue;
    c.poly = [c.corner, ...c.arc(c.R)];
    c.skip = builds.near(bboxOf(c.poly)).some((b) => c.poly.some((p) => inConvex(b.poly, p.x, p.y)) || carve(c.poly.slice(0, 3), [b]).length !== 1);
  }
  let n = 0;
  for (const type of ['street', 'drive']) {
    for (const r of net.roads) {
      if (r.type !== type) continue;
      const h = r.half;
      for (const [a, b] of r.median
        ? [
            [-h, -r.median / 2],
            [r.median / 2, h],
            [-r.median / 2, r.median / 2],
          ]
        : [[-h, h]])
        for (const s of strips(r.path, a, b)) add(s, r);
      for (const s of bends(r.path, h)) add(s, r);
      for (const [p, ux, uy] of deadEnds(r)) for (const poly of cap(p, ux, uy, h)) add({ poly, frame: p }, r);
      if (++n % 60 === 0) yield;
    }
    for (const c of angles) {
      const [p, q] = c.arms;
      if ((type === 'street') !== (p.r.type === 'street' && q.r.type === 'street')) continue;
      if (c.wedge) add({ poly: joint(c, 0), frame: frameOf(p) }, p.r);
      else if (!c.skip)
        for (let i = 1; i < c.poly.length - 1; i++) add({ poly: positive([c.corner, c.poly[i], c.poly[i + 1]]), frame: frameOf(p), turn: [p.r, q.r] }, p.r);
    }
    yield;
  }
  yield* planMarks(net, drives, walk);
  return { tile, net, builds, drives, angles, pits };
}

/** Клин на стыке двух дорог, которые расходятся больше чем на полкруга; extra — насколько шире дороги. */
const joint = ({ node, arms: [p, q] }, extra) => wedge(node, { x: -p.uy, y: p.ux }, p.r.half + extra, { x: q.uy, y: -q.ux }, q.r.half + extra);

/** Тупики дороги: точка и куда она там смотрит. */
const deadEnds = (r) =>
  [
    [0, 0, -1],
    [1, r.path.L, 1],
  ]
    .filter(([k]) => !r.open[k] && !r.ends[k])
    .map(([, s, sign]) => {
      const p = r.path.at(s);
      return [p, p.ux * sign, p.uy * sign];
    });

/**
 * Дороги куска города, по порциям: между yield можно отдать кадр.
 * @param doc — CityDoc; streets — из tileStreetsSteps; part { x, y, size } — кусок квадрата
 * @param ground(x, y) — высота земли; detail — люки, стрелки, места на стоянках; grid — шаг сетки, на которой лежит покрытие
 * @returns {{ base: RoadTris, paint: RoadTris, slabs: Pieces, drives: Pieces, paths: Pieces, liftAt(x, y) }}
 *   base — покрытия, paint — разметка и люки; liftAt — на сколько покрытие выше земли
 */
export function* cityRoadsSteps(doc, streets, part, ground, { detail = true, grid = GRID } = {}) {
  const { tile, net, builds, drives, angles, pits } = streets;
  const drape = new Draper(meshGround(ground, grid), grid);
  const out = { base: new RoadTris(), paint: new RoadTris() };
  const REACH = 4; // м: дальше края куска тротуары ни на что внутри не влияют
  const box = { minX: part.x - REACH, minY: part.y - REACH, maxX: part.x + part.size + REACH, maxY: part.y + part.size + REACH };
  const meets = (b, pad = 0) => b.minX - pad < box.maxX && b.maxX + pad > box.minX && b.minY - pad < box.maxY && b.maxY + pad > box.minY;
  const roads = net.roads.filter(({ path: { b } }) => meets({ minX: b.x0, maxX: b.x1, minY: b.y0, maxY: b.y1 }, 22));
  const of = (type) => roads.filter((r) => r.type === type);

  // ── Бордюры и тротуары: вдоль улиц, кроме проезжей части и зданий ──────
  const slabs = new Pieces();
  const medians = medianStrips(roads, drives);
  /** Куски фигуры, которых ещё никто не занял. */
  const claim = (shape, r, into, ...free) => {
    const bb = bboxOf(shape.poly);
    if (!meets(bb)) return;
    for (const p of carve(shape.poly, [...cutsOf(r), ...free.flatMap((s) => s.near(bb))]))
      if (polygonArea(p) > TINY) into.add({ ...shape, poly: positive(p), r });
  };
  for (const { r, s0, s1 } of medians) {
    // островок: по краю бордюр, внутри газон
    const m = r.median / 2;
    for (const [a, b, kind] of [
      [-m, -m + KERB, 'kerb'],
      [m - KERB, m, 'kerb'],
      [-m + KERB, m - KERB, 'grass'],
    ]) {
      for (const s of strips(r.path, a, b, [s0, s0 + KERB, s1 - KERB, s1])) {
        if (s.s0 < s0 - 0.02 || s.s1 > s1 + 0.02) continue;
        const end = s.s1 <= s0 + KERB + 0.02 || s.s0 >= s1 - KERB - 0.02;
        claim({ ...s, kind: end ? 'kerb' : kind }, r, slabs, slabs);
      }
    }
  }
  // асфальта под островком нет
  const islands = new Pieces();
  for (const s of slabs.list) islands.add({ poly: s.poly });
  let n = 0;
  for (const [kind, from, to] of [
    ['kerb', () => 0, () => KERB],
    ['walk', () => KERB, walkWidth],
  ]) {
    for (const r of of('street')) {
      const [a, b] = [r.half + from(r.road.cls), r.half + to(r.road.cls)];
      const ramps = r.drops.flatMap((s) => [s - RAMP[1], s - RAMP[0], s + RAMP[0], s + RAMP[1]]).sort((p, q) => p - q);
      for (const side of [1, -1]) {
        for (const s of strips(r.path, side * a, side * b, ramps)) {
          const rise = [s.s0, s.s1].map((at) =>
            Math.min(LIFT.slab, ...r.drops.map((d) => LOW + (LIFT.slab - LOW) * Math.min(1, Math.max(0, Math.abs(at - d) - RAMP[0]) / (RAMP[1] - RAMP[0])))),
          );
          claim({ ...s, kind, rise }, r, slabs, drives, builds, slabs);
          if (++n % 40 === 0) yield;
        }
      }
      for (const s of bends(r.path, b)) claim({ ...s, kind }, r, slabs, drives, builds, slabs);
      for (const [p, ux, uy] of deadEnds(r)) for (const poly of cap(p, ux, uy, b)) claim({ poly, frame: p, kind }, r, slabs, drives, builds, slabs);
    }
    for (const c of angles) {
      const [p, q] = c.arms;
      if (p.r.type !== 'street' || q.r.type !== 'street') continue;
      const wide = Math.min(to(p.r.road.cls), to(q.r.road.cls));
      if (c.wedge) claim({ poly: joint(c, wide), frame: frameOf(p), kind }, p.r, slabs, drives, builds, slabs);
      else if (!c.skip) {
        const [outer, inner] = [from(), wide].map((w) => c.arc(Math.max(0.05, c.R - w)));
        for (let i = 1; i < outer.length; i++)
          claim({ poly: positive([outer[i - 1], outer[i], inner[i], inner[i - 1]]), frame: frameOf(p), kind }, p.r, slabs, drives, builds, slabs);
      }
    }
    yield;
  }

  // ── Дорожки и стоянки: вровень с землёй ───────────────────────────────
  const paths = new Pieces();
  for (const r of of('walk')) {
    const kind = ['path', 'track'].includes(r.road.cls) ? 'soil' : 'path';
    for (const s of strips(r.path, -r.half, r.half)) claim({ ...s, kind }, r, paths, drives, slabs, builds, paths);
    for (const s of bends(r.path, r.half)) claim({ ...s, kind }, r, paths, drives, slabs, builds, paths);
    if (++n % 40 === 0) yield;
  }
  for (const a of tile.areas) {
    if (a.kind !== 'parking' || !meets(bboxOf(a.points))) continue;
    const [p, q] = a.points;
    const l = Math.hypot(q.x - p.x, q.y - p.y) || 1;
    for (const poly of parts(a.points))
      claim({ poly, frame: { ...p, ux: (q.x - p.x) / l, uy: (q.y - p.y) / l, s: 0 }, kind: 'lot' }, null, paths, drives, slabs, builds, paths);
    yield;
  }

  // ── Треугольники ──────────────────────────────────────────────────────
  const { base } = out;
  const lay = (piece, poly, lift, color, road) => {
    const { frame: f } = piece;
    const uvAt = (p) => [(p.x - f.x) * -f.uy + (p.y - f.y) * f.ux, f.s + (p.x - f.x) * f.ux + (p.y - f.y) * f.uy];
    for (const q of drape.split(poly))
      base.fan(q.map((p) => [p.x, drape.at(p.x, p.y) + lift(p), p.y]).reverse(), drape.normal(q), color, q.map(uvAt).reverse(), road);
  };
  const boxed = (list) => list.map((s) => ({ s, poly: clipBox(s.poly, part) })).filter((o) => o.poly.length);
  // каждому месту асфальта — одна дорога: старшая
  const lanes = (r) => (r.type === 'street' && r.big ? laneWidth(r) : 0);
  for (const { s, poly } of boxed(drives.near(box))) {
    const color = s.r.type === 'street' ? (s.r.big ? COLORS.big : COLORS.street) : COLORS.drive;
    const bb = bboxOf(poly);
    for (const q of carve(poly, [...drives.near(bb).filter((o) => o.n < s.n), ...islands.near(bb)])) {
      if (polygonArea(q) > TINY) lay(s, q, () => LIFT.asphalt, color, [KIND.asphalt, s.turn ? 0 : lanes(s.r), s.r.half]);
    }
    if (++n % 40 === 0) yield;
  }
  yield;
  for (const { s, poly } of boxed(paths.list)) {
    const lift = s.kind === 'lot' ? LIFT.asphalt : LIFT.path;
    lay(s, poly, () => lift, COLORS[s.kind], [s.kind === 'lot' ? KIND.asphalt : s.kind === 'soil' ? KIND.soil : KIND.tile, 0, 0]);
    if (++n % 60 === 0) yield;
  }
  yield;
  for (const { s, poly } of boxed(slabs.list)) {
    const lift = (p) => slabLift(s, p);
    lay(s, poly, lift, COLORS[s.kind], [s.kind === 'walk' ? KIND.tile : s.kind === 'grass' ? KIND.grass : KIND.kerb, 0, 0]);
    sides(base, s, poly, slabs, part, drape, lift);
    if (++n % 40 === 0) yield;
  }
  yield;
  yield* roadPaint({ out, roads, drives, slabs, paths, drape, tile, doc, detail, clipBox: (p) => clipBox(p, part), pits });

  const liftAt = (x, y) => {
    const s = slabs.at(x, y);
    if (s) return slabLift(s, { x, y });
    if (drives.at(x, y)) return LIFT.asphalt;
    return paths.at(x, y) ? LIFT.path : 0;
  };
  return Object.assign(out, { net, drives, slabs, paths, liftAt });
}

const frameOf = (arm) => arm.r.path.at(arm.s);

/** Высота тротуара над землёй в точке: у перехода он понижен. */
export function slabLift(s, p) {
  if (!s.rise || (s.rise[0] === LIFT.slab && s.rise[1] === LIFT.slab)) return LIFT.slab;
  const at = s.frame.s + (p.x - s.frame.x) * s.frame.ux + (p.y - s.frame.y) * s.frame.uy;
  const k = Math.min(1, Math.max(0, (at - s.s0) / (s.s1 - s.s0)));
  return s.rise[0] + (s.rise[1] - s.rise[0]) * k;
}

/** Полос в одну сторону. */
export const lanesOf = (r) => {
  const w = r.oneWay ? r.half * 2 : r.half - r.median / 2;
  return Math.max(1, Math.round(w / (r.oneWay ? 3.4 : 3.1)));
};
export const laneWidth = (r) => (r.oneWay ? r.half * 2 : r.half - r.median / 2) / lanesOf(r);

/** Разделительные полосы: там, где проспект не пересекают другие улицы и нет перехода. */
function medianStrips(roads, drives) {
  const out = [];
  for (const r of roads) {
    if (!r.median) continue;
    let from = null;
    const L = r.path.L;
    for (let s = 1.5; s <= L; s += 0.5) {
      const p = r.path.at(Math.min(s, L));
      const stop = s > L - 1.5 || [...r.crosses, ...r.zebras].some((c) => Math.abs(c - s) < 3) || crossed(r, p, drives, 2);
      if (!stop) from ??= s;
      else if (from !== null) {
        if (s - from > 6) out.push({ r, s0: from, s1: s - 0.5 });
        from = null;
      }
    }
  }
  return out;
}

/** Заходит ли на ось дороги r в точке p чужая проезжая часть (с запасом pad вдоль). */
export function crossed(r, p, drives, pad = 0) {
  for (const k of [0, -pad, pad]) {
    const [x, y] = [p.x + p.ux * k, p.y + p.uy * k];
    for (const o of [-0.98, -0.5, 0, 0.5, 0.98]) {
      const at = { x: x - p.uy * r.half * o, y: y + p.ux * r.half * o };
      if (
        drives
          .near({ minX: at.x, maxX: at.x + 1e-3, minY: at.y, maxY: at.y + 1e-3 })
          .some((s) => s.r !== r && !s.turn && !joined(r, s.r) && inConvex(s.poly, at.x, at.y))
      )
        return true;
    }
  }
  return false;
}

/** Та же улица, записанная на карте следующим куском: не перекрёсток. */
function joined(r, q) {
  if (q.type !== 'street' || Math.abs(q.half - r.half) > 0.3) return false;
  return r.ends.some((n) => n && n.arms.filter((a) => a.r.type === 'street').length === 2 && n.arms.some((a) => a.r === q));
}

/** Боковые грани тротуара: везде, где рядом нет другого куска тротуара. */
function sides(t, s, poly, slabs, part, drape, lift) {
  const edgeOf = (a, b) => ['x', 'y'].some((k) => [part[k], part[k] + part.size].some((v) => Math.abs(a[k] - v) < 1e-3 && Math.abs(b[k] - v) < 1e-3));
  const near = slabs.near(bboxOf(poly), 0.05);
  const flat = drape._flat(bboxOf(poly));
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const L = Math.hypot(b.x - a.x, b.y - a.y);
    if (L < 0.02 || edgeOf(a, b)) continue;
    const [ux, uy] = [(b.x - a.x) / L, (b.y - a.y) / L];
    const n = { x: uy, y: -ux }; // наружу: обход положительный
    const p = { x: a.x + n.x * 0.012, y: a.y + n.y * 0.012 };
    let open = [[0, L]];
    for (const o of near) {
      if (o === s || !open.length) continue;
      const span = inside(o.poly, p, ux, uy, L);
      if (span)
        open = open.flatMap(([f, e]) =>
          [
            [f, Math.min(e, span[0])],
            [Math.max(f, span[1]), e],
          ].filter(([q, w]) => w - q > 0.01),
        );
    }
    for (const [f, e] of open.flatMap(([q, w]) => (flat ? [[q, w]] : bent(a, ux, uy, q, w, drape.grid)))) {
      const at = [f, e].map((k) => ({ x: a.x + ux * k, y: a.y + uy * k }));
      const [g, h] = at.map((q) => drape.at(q.x, q.y));
      const [A, B] = at;
      const [ta, tb] = at.map((q) => lift(q));
      const uv = [
        [0, f],
        [0, e],
        [tb, e],
        [ta, f],
      ];
      t.fan(
        [
          [A.x, g + ta, A.y],
          [B.x, h + tb, B.y],
          [B.x, h - 0.04, B.y],
          [A.x, g - 0.04, A.y],
        ],
        [n.x, 0, n.y],
        COLORS.side,
        [uv[3], uv[2], uv[1], uv[0]],
        [KIND.kerb, 0, 0],
      );
    }
  }
}

/** Отрезок a + u·k, k от f до e, — кусками между изломами земли: иначе длинная грань висит над ложбиной или тонет в бугре. */
function bent(a, ux, uy, f, e, grid) {
  const cuts = [f, e];
  for (const [c, v] of [
    [a.x, ux],
    [a.y, uy],
    [a.x + a.y, ux + uy],
  ]) {
    if (Math.abs(v) < 1e-6) continue;
    const [p, q] = [(c + v * f) / grid, (c + v * e) / grid].sort((m, n) => m - n);
    for (let i = Math.ceil(p); i <= q; i++) cuts.push((i * grid - c) / v);
  }
  const list = cuts.sort((p, q) => p - q).filter((k, i, all) => !i || i === all.length - 1 || (k - all[i - 1] > 0.02 && e - k > 0.02));
  return list.slice(1).map((k, i) => [list[i], k]);
}

/** Отрезок прямой p + u·k внутри выпуклого контура: [k0, k1] или null. */
function inside(poly, p, ux, uy, L) {
  let [k0, k1] = [0, L];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const [ex, ey] = [b.x - a.x, b.y - a.y];
    const d = ex * (p.y - a.y) - ey * (p.x - a.x);
    const v = ex * uy - ey * ux;
    if (Math.abs(v) < 1e-9) {
      if (d < 0) return null;
    } else if (v > 0) k0 = Math.max(k0, -d / v);
    else k1 = Math.min(k1, -d / v);
    if (k1 - k0 < 0.005) return null;
  }
  return [k0, k1];
}

export { COLORS };
