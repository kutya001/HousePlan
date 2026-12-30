/**
 * Сеть улиц куска города: дороги с осью и шириной, перекрёстки и скругления на углах, пешеходные переходы
 * и места, где полосы идут без помех. По ней cityRoads.js строит асфальт и тротуары, а cityRoadPaint.js —
 * разметку. Координаты — метры города; «справа» — по ходу линии дороги. Без DOM и без three.
 */
import { bboxOf, convexParts, polygonSignedArea, subtractConvex } from '../core/geometry.js';
import { StreetPath } from './streetSpace.js';

export const BIG = new Set(['motorway', 'trunk', 'primary', 'secondary', 'tertiary']);
export const LOCAL = new Set(['residential', 'unclassified', 'living_street']);
export const WALKS = new Set(['footway', 'path', 'cycleway', 'steps', 'pedestrian', 'track']);
export const KERB = 0.15; // м: ширина бордюрного камня
/** Тротуар вместе с бордюром: у больших улиц шире; забор частного дома стоит в 2,3 м от дороги. */
export const walkWidth = (cls) => (BIG.has(cls) ? 2.6 : 1.9);
const MEDIAN_FROM = 16; // м: проспект такой ширины делит полоса с газоном
const MEDIAN = 2;
const EDGE = 20; // м: дороги карты обрезаны на столько дальше края своего квадрата (tools/city)
const NODE = 1; // м: концы дорог ближе — один перекрёсток

/** Выпуклые куски с быстрым поиском соседей. */
export class Pieces {
  constructor(cell = 16) {
    this.cell = cell;
    this.map = new Map();
    this.list = [];
    this._ask = 0;
  }

  _keys(b) {
    const out = [];
    const c = this.cell;
    for (let i = Math.floor(b.minX / c); i <= Math.floor(b.maxX / c); i++)
      for (let j = Math.floor(b.minY / c); j <= Math.floor(b.maxY / c); j++) out.push(i * 65537 + j);
    return out;
  }

  /** @param o — запись с полем poly; порядок добавления запоминается в n */
  add(o) {
    if (o.poly.length < 3) return o;
    o.bb = bboxOf(o.poly);
    o.n = this.list.push(o);
    o.seen = 0;
    for (const k of this._keys(o.bb)) {
      if (!this.map.has(k)) this.map.set(k, []);
      this.map.get(k).push(o);
    }
    return o;
  }

  /** Все, чья рамка задевает рамку b, — в порядке добавления. */
  near(b, pad = 0) {
    const ask = ++this._ask;
    const box = pad ? { minX: b.minX - pad, maxX: b.maxX + pad, minY: b.minY - pad, maxY: b.maxY + pad } : b;
    const out = [];
    for (const k of this._keys(box)) {
      for (const o of this.map.get(k) || []) {
        if (o.seen === ask) continue;
        o.seen = ask;
        if (o.bb.minX < box.maxX && o.bb.maxX > box.minX && o.bb.minY < box.maxY && o.bb.maxY > box.minY) out.push(o);
      }
    }
    return out.sort((p, q) => p.n - q.n);
  }

  /** Кусок под точкой или null. */
  at(x, y) {
    const list = this.map.get(Math.floor(x / this.cell) * 65537 + Math.floor(y / this.cell));
    return list?.find((o) => x >= o.bb.minX && x <= o.bb.maxX && y >= o.bb.minY && y <= o.bb.maxY && inConvex(o.poly, x, y)) || null;
  }
}

/** Точка в выпуклом контуре (обход — как у positive). */
export function inConvex(poly, x, y, eps = 1e-6) {
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    if ((b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x) < -eps) return false;
  }
  return true;
}

/** Точки ближе миллиметра — одна: у такого ребра нет направления, и вырез по нему ошибается. */
const tidy = (poly) =>
  poly.filter((p, i) => {
    const q = poly[(i + poly.length - 1) % poly.length];
    return Math.abs(p.x - q.x) > 1e-3 || Math.abs(p.y - q.y) > 1e-3;
  });

/** Контур с положительным обходом и без слипшихся точек. */
export const positive = (poly) => tidy(polygonSignedArea(poly) < 0 ? [...poly].reverse() : poly);

/** Куски minus дыры: holes — записи с poly и bb. */
export function carve(poly, holes) {
  let parts = [poly];
  for (const h of holes) {
    if (!parts.length) break;
    parts = parts.flatMap((p) => {
      const b = bboxOf(p);
      return h.bb.minX >= b.maxX || h.bb.maxX <= b.minX || h.bb.minY >= b.maxY || h.bb.maxY <= b.minY ? [p] : subtractConvex(p, h.poly);
    });
  }
  return parts;
}

const crossAt = (a, b, c, d) => {
  const [rx, ry, qx, qy] = [b.x - a.x, b.y - a.y, d.x - c.x, d.y - c.y];
  const k = rx * qy - ry * qx;
  if (Math.abs(k) < 1e-9) return null;
  const t = ((c.x - a.x) * qy - (c.y - a.y) * qx) / k;
  const u = ((c.x - a.x) * ry - (c.y - a.y) * rx) / k;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? { x: a.x + rx * t, y: a.y + ry * t } : null;
};

/** Клин между двумя направлениями от точки: наружная сторона поворота. a и b — радиусы по краям. */
export function wedge(c, n1, r1, n2, r2) {
  const from = Math.atan2(n1.y, n1.x);
  let turn = Math.atan2(n2.y, n2.x) - from;
  while (turn > Math.PI) turn -= Math.PI * 2;
  while (turn < -Math.PI) turn += Math.PI * 2;
  const k = Math.max(1, Math.ceil(Math.abs(turn) / 0.45));
  const out = [{ x: c.x, y: c.y }];
  for (let i = 0; i <= k; i++) {
    const r = r1 + ((r2 - r1) * i) / k;
    out.push({ x: c.x + Math.cos(from + (turn * i) / k) * r, y: c.y + Math.sin(from + (turn * i) / k) * r });
  }
  return positive(out);
}

/** Полукруг тупика: u — куда смотрит конец дороги. */
export function cap(c, ux, uy, r) {
  const side = { x: -uy, y: ux };
  const ahead = { x: ux, y: uy };
  return [wedge(c, side, r, ahead, r), wedge(c, ahead, r, { x: uy, y: -ux }, r)];
}

/**
 * Дороги и перекрёстки вокруг куска, по порциям (yield).
 * @param part { x, y, size }; margin — на сколько дальше куска смотреть; objects — отмеченные переходы, и соседних квадратов
 * @returns {{ roads: [{ road, path, half, type, median, oneWay, open: [bool, bool], drops, crosses }], nodes: [{ x, y, arms }] }}
 *   type — street (с бордюром), drive (проезд), walk (дорожка); open — конец обрезан краем карты, а не тупик
 */
export function* roadNet(tile, part, { margin = 60, objects = tile.objects || [] } = {}) {
  const box = { minX: part.x - margin, minY: part.y - margin, maxX: part.x + part.size + margin, maxY: part.y + part.size + margin };
  const roads = [];
  for (const [i, road] of tile.roads.entries()) {
    if (road.cls === 'rail') continue;
    const path = new StreetPath(road.points);
    const { b } = path;
    if (path.pts.length < 2 || b.x1 < box.minX || b.x0 > box.maxX || b.y1 < box.minY || b.y0 > box.maxY) continue;
    const type = WALKS.has(road.cls) ? 'walk' : BIG.has(road.cls) || LOCAL.has(road.cls) ? 'street' : 'drive';
    const cutEdge = (p) => !road.own && [p.x - tile.x, p.y - tile.y].some((v) => Math.abs(v + EDGE) < 0.2 || Math.abs(v - tile.size - EDGE) < 0.2);
    roads.push({
      i,
      road,
      path,
      type,
      half: road.width / 2,
      big: BIG.has(road.cls),
      median: type === 'street' && road.width >= MEDIAN_FROM ? MEDIAN : 0,
      // срезанное там, где дорога поднялась на мост, — тоже не тупик
      open: [cutEdge(path.pts[0]) || !!road.open?.[0], cutEdge(path.pts.at(-1)) || !!road.open?.[1]],
      ends: [null, null],
      drops: [],
      crosses: [],
      stops: [],
    });
  }
  // широкие улицы — первыми: им достаются перекрёстки
  const rank = { street: 0, drive: 1, walk: 2 };
  roads.sort((p, q) => rank[p.type] - rank[q.type] || q.half - p.half || p.i - q.i);
  for (const r of roads) r.oneWay = r.big && !r.median && roads.some((q) => twin(r, q));
  yield;
  const nodes = yield* findNodes(
    roads.filter((r) => r.type !== 'walk'),
    box,
  );
  yield;
  crossings(objects, roads, box);
  return { roads, nodes };
}

/** Встречная половина улицы: та же улица, идёт обратно слева — значит, эта сторона односторонняя. */
function twin(r, q) {
  if (q === r || !q.big || !r.road.name || q.road.name !== r.road.name) return false;
  const m = r.path.at(r.path.L / 2);
  if (q.path.beyond(m, 45)) return false;
  const n = q.path.near(m);
  return (
    n.d > r.half + q.half + 1 &&
    n.d < 45 &&
    n.s > 0.5 &&
    n.s < q.path.L - 0.5 &&
    n.ux * m.ux + n.uy * m.uy < -0.9 &&
    (n.x - m.x) * -m.uy + (n.y - m.y) * m.ux < 0
  );
}

function* findNodes(roads, box) {
  const found = [];
  const push = (p) => {
    if (p.x < box.minX || p.x > box.maxX || p.y < box.minY || p.y > box.maxY) return;
    if (!found.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < NODE)) found.push({ x: p.x, y: p.y });
  };
  for (const [i, a] of roads.entries()) {
    if (i % 25 === 24) yield;
    for (const b of roads.slice(i + 1)) {
      if (a.path.b.x0 > b.path.b.x1 + NODE || a.path.b.x1 < b.path.b.x0 - NODE || a.path.b.y0 > b.path.b.y1 + NODE || a.path.b.y1 < b.path.b.y0 - NODE)
        continue;
      for (const [p, q] of [
        [a, b],
        [b, a],
      ])
        for (const e of [p.path.pts[0], p.path.pts.at(-1)]) if (!q.path.beyond(e, NODE) && q.path.near(e).d < NODE) push(e);
      for (let j = 1; j < a.path.pts.length; j++) {
        for (let k = 1; k < b.path.pts.length; k++) {
          const p = crossAt(a.path.pts[j - 1], a.path.pts[j], b.path.pts[k - 1], b.path.pts[k]);
          if (p) push(p);
        }
      }
    }
  }
  yield;
  return found.map((c) => {
    const arms = [];
    for (const r of roads) {
      if (r.path.beyond(c, NODE)) continue;
      const n = r.path.near(c);
      if (n.d > NODE) continue;
      for (const sign of [-1, 1]) {
        const len = sign > 0 ? r.path.L - n.s : n.s;
        if (len < 1) {
          r.ends[sign > 0 ? 1 : 0] = c;
          continue;
        }
        // дорога обрезана краем карты: на самом деле она идёт дальше
        const far = r.open[sign > 0 ? 1 : 0] ? len + 100 : len;
        const p = r.path.at(n.s + sign * Math.min(len, 8));
        const l = Math.hypot(p.x - c.x, p.y - c.y) || 1;
        arms.push({ r, s: n.s, sign, len: far, ux: (p.x - c.x) / l, uy: (p.y - c.y) / l, a: Math.atan2(p.y - c.y, p.x - c.x) });
      }
    }
    const node = Object.assign(c, { arms: arms.sort((p, q) => p.a - q.a) });
    for (const arm of arms) if (!arm.r.stops.includes(node)) arm.r.stops.push(node);
    return node;
  });
}

/**
 * Переходы через улицы: отмеченные на карте и там, где улицу пересекает дорожка. У перехода бордюр понижен (drops);
 * crosses — только отмеченные: их рисует обстановка улиц, разметка обходит.
 */
function crossings(objects, roads, box) {
  const streets = roads.filter((r) => r.type === 'street');
  for (const o of objects) {
    if (o.kind !== 'cross' || o.x < box.minX || o.x > box.maxX || o.y < box.minY || o.y > box.maxY) continue;
    let best = null;
    for (const r of streets) {
      if (r.path.beyond(o, 7)) continue;
      const n = r.path.near(o);
      if (n.d <= 7 && (!best || n.d < best.n.d - 0.5)) best = { n, r };
    }
    if (!best) continue;
    best.r.crosses.push(best.n.s);
    best.r.drops.push(best.n.s);
  }
  for (const w of roads) {
    if (w.type !== 'walk') continue;
    for (const r of streets) {
      if (
        r.path.beyond(w.path.pts[0], w.path.L) ||
        r.path.b.x0 > w.path.b.x1 ||
        r.path.b.x1 < w.path.b.x0 ||
        r.path.b.y0 > w.path.b.y1 ||
        r.path.b.y1 < w.path.b.y0
      )
        continue;
      for (let j = 1; j < w.path.pts.length; j++) {
        for (let k = 1; k < r.path.pts.length; k++) {
          const p = crossAt(w.path.pts[j - 1], w.path.pts[j], r.path.pts[k - 1], r.path.pts[k]);
          if (p) r.drops.push(r.path.near(p).s);
        }
      }
    }
  }
}

/** Радиус скругления угла, м: у больших улиц шире, у въезда во двор — небольшой. */
const turnRadius = (p, q) => (p.road.tight ? 1.2 : p.type === 'street' && q.type === 'street' ? (p.big && q.big ? 9 : 6) : p.type === 'street' || q.type === 'street' ? 4 : 3);

/**
 * Углы перекрёстка: скруглённый кусок асфальта между двумя соседними дорогами или, если дороги расходятся
 * больше чем на полкруга, — клин на наружной стороне поворота.
 * @returns [{ arms: [p, q], corner, arc: [точки от p к q], c, R }] или { arms, wedge: true }
 */
export function corners(node) {
  const out = [];
  const { arms } = node;
  for (let i = 0; i < arms.length && arms.length > 1; i++) {
    const p = arms[i];
    const q = arms[(i + 1) % arms.length];
    let gap = q.a - p.a;
    if (gap <= 0) gap += Math.PI * 2;
    if (gap > Math.PI + 0.02) {
      out.push({ arms: [p, q], wedge: true });
      continue;
    }
    if (gap < 0.35 || gap > 2.85) continue;
    // край p со стороны q и край q со стороны p сходятся в углу
    const [a, b] = [
      { x: node.x - p.uy * p.r.half, y: node.y + p.ux * p.r.half },
      { x: node.x + q.uy * q.r.half, y: node.y - q.ux * q.r.half },
    ];
    const k = p.ux * q.uy - p.uy * q.ux;
    const t = ((b.x - a.x) * q.uy - (b.y - a.y) * q.ux) / k;
    const u = ((b.x - a.x) * p.uy - (b.y - a.y) * p.ux) / k;
    const corner = { x: a.x + p.ux * t, y: a.y + p.uy * t };
    const tan = Math.tan(gap / 2);
    // скругление не длиннее самих дорог
    const room = Math.min(p.len * 0.9 - t, q.len * 0.9 - u, 14);
    const R = Math.min(turnRadius(p.r, q.r), room * tan);
    if (!(R > 0.6)) continue;
    const m = { x: p.ux + q.ux, y: p.uy + q.uy };
    const l = Math.hypot(m.x, m.y);
    const c = { x: corner.x + ((m.x / l) * R) / Math.sin(gap / 2), y: corner.y + ((m.y / l) * R) / Math.sin(gap / 2) };
    const T = [p, q].map((e) => ({ x: corner.x + (e.ux * R) / tan - c.x, y: corner.y + (e.uy * R) / tan - c.y }));
    const from = Math.atan2(T[0].y, T[0].x);
    let turn = Math.atan2(T[1].y, T[1].x) - from;
    while (turn > Math.PI) turn -= Math.PI * 2;
    while (turn < -Math.PI) turn += Math.PI * 2;
    const n = Math.max(2, Math.ceil(Math.abs(turn) / 0.3));
    const arc = (r) =>
      Array.from({ length: n + 1 }, (_, j) => ({ x: c.x + Math.cos(from + (turn * j) / n) * r, y: c.y + Math.sin(from + (turn * j) / n) * r }));
    out.push({ arms: [p, q], corner, R, arc });
  }
  return out;
}

/** Контуры без перекрытий: выпуклые части, обход положительный. */
export const parts = (poly) => convexParts(poly).map(positive);
