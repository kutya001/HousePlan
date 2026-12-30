/**
 * Деление плана прямыми: контур любой формы режется на комнаты, разрезы становятся перегородками.
 * Прямые идут вдоль осей x и y — контур заранее повёрнут так, чтобы стена со входом была вдоль x. Без DOM и без three.
 */
import { bboxOf, polygonArea, pointInPolygon } from '../core/geometry.js';

const NUDGE = 1e-4; // м: прямая через вершину контура сдвигается на волос — касаний разбирать не надо
const MERGE = 2e-3;

/**
 * Разрезать многоугольник прямой axis = c.
 * @param axis — 'x' (прямая x = c) или 'y'
 * @returns {{ lo: Array<poly>, hi: Array<poly> }} куски по обе стороны; у контура с выступами их может быть несколько
 */
export function splitPolygon(poly, axis, c) {
  const other = axis === 'x' ? 'y' : 'x';
  let best = null;
  for (const k of [0, 1, -1, 2, -2]) {
    const at = c + k * NUDGE;
    if (poly.some((p) => Math.abs(p[axis] - at) < NUDGE / 2)) continue;
    const cut = cutAt(poly, axis, other, at);
    // прямая вдоль стены: с одной стороны от неё остался бы лоскут в волос толщиной — берём ту, где его нет
    const size = [...cut.lo, ...cut.hi].reduce((n, q) => n + around(q), 0);
    if (!best || size < best.size - MERGE) best = { size, cut };
    if (k === 0) break;
  }
  const clean = (list) => list.map((q) => tidy(q.map((p) => (Math.abs(p[axis] - c) < MERGE ? { ...p, [axis]: c } : p)))).filter((q) => q.length > 2 && polygonArea(q) > 1e-3);
  if (!best) return { lo: [poly], hi: [] };
  return { lo: clean(best.cut.lo), hi: clean(best.cut.hi) };
}

const around = (q) => q.reduce((n, p, i) => n + Math.hypot(q[(i + 1) % q.length].x - p.x, q[(i + 1) % q.length].y - p.y), 0);
const tidy = (q) => q.filter((p, i) => Math.hypot(q[(i + 1) % q.length].x - p.x, q[(i + 1) % q.length].y - p.y) > MERGE);

function cutAt(poly, axis, other, c) {
  const ring = [];
  poly.forEach((p, i) => {
    const q = poly[(i + 1) % poly.length];
    ring.push({ x: p.x, y: p.y, hi: p[axis] > c });
    if (p[axis] > c === q[axis] > c) return;
    const t = (c - p[axis]) / (q[axis] - p[axis]);
    ring.push({ [axis]: c, [other]: p[other] + (q[other] - p[other]) * t, cross: true, toHi: q[axis] > c });
  });
  const crossings = ring.map((p, i) => ({ p, i })).filter(({ p }) => p.cross).sort((a, b) => a.p[other] - b.p[other]);
  if (!crossings.length) return ring[0].hi ? { lo: [], hi: [poly] } : { lo: [poly], hi: [] };
  // пересечения вдоль прямой идут парами: между первым и вторым — внутри контура
  crossings.forEach(({ p }, k) => (p.pair = crossings[k ^ 1].i));
  const out = { lo: [], hi: [] };
  for (const hi of [false, true]) {
    const used = new Set();
    for (const { p, i } of crossings) {
      if (p.toHi !== hi || used.has(i)) continue; // отсюда обход входит на свою сторону
      const piece = [];
      let k = i;
      for (let guard = 0; guard < ring.length * 2; guard++) {
        used.add(k);
        piece.push({ x: ring[k].x, y: ring[k].y });
        let n = (k + 1) % ring.length;
        while (!ring[n].cross) {
          piece.push({ x: ring[n].x, y: ring[n].y });
          n = (n + 1) % ring.length;
        }
        piece.push({ x: ring[n].x, y: ring[n].y });
        k = ring[n].pair;
        if (k === i || used.has(k)) break;
      }
      out[hi ? 'hi' : 'lo'].push(piece);
    }
  }
  return out;
}

/** Самый большой прямоугольник вдоль осей внутри многоугольника: где ставить мебель. */
export function largestRect(poly) {
  const bb = bboxOf(poly);
  if (polygonArea(poly) > (bb.maxX - bb.minX) * (bb.maxY - bb.minY) * 0.9985) return bb; // чуть скошенная стена — уже не прямоугольник: мебель вошла бы в неё
  const lines = (axis, lo, hi) => {
    const v = [...new Set(poly.map((p) => Math.round(p[axis] * 100) / 100))].sort((a, b) => a - b);
    // у скошенной стены углов мало — добавляем промежуточные
    for (let i = 1; i < 6; i++) v.push(lo + ((hi - lo) * i) / 6);
    v.sort((a, b) => a - b);
    const keep = Math.max(1, Math.ceil(v.length / 14));
    return v.filter((_, i) => i % keep === 0 || i === v.length - 1);
  };
  const xs = lines('x', bb.minX, bb.maxX);
  const ys = lines('y', bb.minY, bb.maxY);
  // клетка годится, если её середина внутри, а стены её не пересекают
  const ok = xs.slice(1).map((x1, i) => ys.slice(1).map((y1, j) => inside(poly, xs[i], ys[j], x1, y1)));
  let best = null;
  for (let i = 0; i < ok.length; i++) {
    const depth = ok[i].map(() => true);
    for (let k = i; k < ok.length; k++) {
      let from = -1;
      for (let j = 0; j <= depth.length; j++) {
        if (j < depth.length) depth[j] &&= ok[k][j];
        if (j < depth.length && depth[j]) {
          if (from < 0) from = j;
          continue;
        }
        if (from >= 0) {
          const [w, h] = [xs[k + 1] - xs[i], ys[j] - ys[from]];
          const area = w * h * (Math.min(w, h) < 1 ? 0.2 : 1);
          if (!best || area > best.area) best = { area, minX: xs[i], maxX: xs[k + 1], minY: ys[from], maxY: ys[j] };
        }
        from = -1;
      }
    }
  }
  return best;
}

/** Прямоугольник целиком внутри многоугольника (стена может идти по его краю). */
export function inside(poly, x0, y0, x1, y1) {
  const e = 0.012;
  const [a, b, c, d] = [x0 + e, y0 + e, x1 - e, y1 - e];
  if (c <= a || d <= b) return true;
  if (![[a, b], [c, b], [c, d], [a, d], [(a + c) / 2, (b + d) / 2]].every(([x, y]) => pointInPolygon({ x, y }, poly))) return false;
  return !poly.some((p, i) => crosses(p, poly[(i + 1) % poly.length], a, b, c, d));
}

/** Отрезок заходит внутрь прямоугольника. */
function crosses(p, q, x0, y0, x1, y1) {
  let [t0, t1] = [0, 1];
  for (const [o, d, lo, hi] of [[p.x, q.x - p.x, x0, x1], [p.y, q.y - p.y, y0, y1]]) {
    if (Math.abs(d) < 1e-12) {
      if (o <= lo || o >= hi) return false;
      continue;
    }
    const [a, b] = d > 0 ? [(lo - o) / d, (hi - o) / d] : [(hi - o) / d, (lo - o) / d];
    t0 = Math.max(t0, a);
    t1 = Math.min(t1, b);
  }
  return t1 - t0 > 1e-9;
}
