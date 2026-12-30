/**
 * Вычитание многоугольников: из контура вырезаются другие контуры любой формы — невыпуклые,
 * касающиеся края, перекрывающие друг друга. Результат — части с отверстиями: их и выдавливает 3D.
 * Нужно перекрытиям: атриум может пройти через стену комнаты, отрезать от неё кусок или лечь внутрь.
 */
import { pointInPolygon, polygonSignedArea } from '../core/geometry.js';

/** Точки ближе этого — одна и та же, м. */
const EPS = 1e-4;
/** Мельче этого обрезок — погрешность, а не пол, м². */
const MIN_AREA = 1e-3;

const key = (p) => `${Math.round(p.x / EPS / 5)},${Math.round(p.y / EPS / 5)}`;
const ccw = (poly) => (polygonSignedArea(poly) < 0 ? [...poly].reverse() : poly);

/** Точка на отрезке ab (без концов): доля от a или null. */
function along(p, a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const L2 = dx * dx + dy * dy;
  if (L2 < EPS * EPS) return null;
  const t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / L2;
  if (t <= 0 || t >= 1) return null;
  return Math.hypot(a.x + dx * t - p.x, a.y + dy * t - p.y) < EPS ? t : null;
}

/** Рёбра контуров, разрезанные в местах, где их пересекают или касаются рёбра другого набора. */
function split(loops, others) {
  const cuts = others.flatMap((l) => l.map((a, i) => [a, l[(i + 1) % l.length]]));
  const out = [];
  for (const loop of loops) {
    loop.forEach((a, i) => {
      const b = loop[(i + 1) % loop.length];
      const pts = [{ t: 0, p: a }, { t: 1, p: b }];
      const rx = b.x - a.x;
      const ry = b.y - a.y;
      for (const [c, d] of cuts) {
        if (Math.max(a.x, b.x) < Math.min(c.x, d.x) - EPS || Math.min(a.x, b.x) > Math.max(c.x, d.x) + EPS) continue;
        if (Math.max(a.y, b.y) < Math.min(c.y, d.y) - EPS || Math.min(a.y, b.y) > Math.max(c.y, d.y) + EPS) continue;
        for (const q of [c, d]) {
          const t = along(q, a, b);
          if (t != null) pts.push({ t, p: q });
        }
        const sx = d.x - c.x;
        const sy = d.y - c.y;
        const den = rx * sy - ry * sx;
        if (Math.abs(den) < 1e-9) continue;
        const t = ((c.x - a.x) * sy - (c.y - a.y) * sx) / den;
        const u = ((c.x - a.x) * ry - (c.y - a.y) * rx) / den;
        if (t > 0 && t < 1 && u > 0 && u < 1) pts.push({ t, p: { x: a.x + rx * t, y: a.y + ry * t } });
      }
      pts.sort((p, q) => p.t - q.t);
      let prev = pts[0].p;
      for (const { p } of pts.slice(1)) {
        if (Math.hypot(p.x - prev.x, p.y - prev.y) < EPS) continue;
        out.push([prev, p]);
        prev = p;
      }
    });
  }
  return out;
}

const middle = ([a, b]) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/** Направление ребра контура, на котором лежит точка, или null — она не на краю. */
function edgeAt(p, loops) {
  for (const l of loops) {
    for (let i = 0; i < l.length; i++) {
      const a = l[i];
      const b = l[(i + 1) % l.length];
      if (along(p, a, b) != null) return { x: b.x - a.x, y: b.y - a.y };
    }
  }
  return null;
}

const inside = (p, loops) => loops.reduce((n, l) => n + (pointInPolygon(p, l) ? 1 : 0), 0) % 2 === 1;

/** Область (контуры: внешние против часовой, дыры по часовой) минус один многоугольник. */
function minus(region, hole) {
  const H = [ccw(hole)];
  const keep = [];
  for (const e of split(region, H)) {
    const m = middle(e);
    const on = edgeAt(m, H);
    // общий край: пол остаётся, только если вырез лежит по другую сторону
    if (on ? on.x * (e[1].x - e[0].x) + on.y * (e[1].y - e[0].y) < 0 : !pointInPolygon(m, H[0])) keep.push(e);
  }
  for (const e of split(H, region)) {
    const m = middle(e);
    if (!edgeAt(m, region) && inside(m, region)) keep.push([e[1], e[0]]);
  }
  return chain(keep);
}

/** Область, пересечённая с одним многоугольником. */
function common(region, clip) {
  const H = [ccw(clip)];
  const keep = [];
  for (const e of split(region, H)) {
    const m = middle(e);
    const on = edgeAt(m, H);
    // общий край остаётся, только если обе фигуры лежат по одну сторону от него
    if (on ? on.x * (e[1].x - e[0].x) + on.y * (e[1].y - e[0].y) > 0 : pointInPolygon(m, H[0])) keep.push(e);
  }
  for (const e of split(H, region)) {
    const m = middle(e);
    if (!edgeAt(m, region) && inside(m, region)) keep.push(e);
  }
  return chain(keep);
}

/** Собрать рёбра в замкнутые контуры; там, где контуры касаются углом, — разделить их. */
function chain(edges) {
  const from = new Map();
  for (const e of edges) {
    const k = key(e[0]);
    if (!from.has(k)) from.set(k, []);
    from.get(k).push(e);
  }
  const loops = [];
  const used = new Set();
  for (const first of edges) {
    if (used.has(first)) continue;
    const loop = [];
    let e = first;
    while (e && !used.has(e)) {
      used.add(e);
      loop.push(e[0]);
      const [, end] = e;
      let next = (from.get(key(end)) || []).filter((x) => !used.has(x));
      // точка пересечения посчитана с двух сторон и могла округлиться по-разному
      if (!next.length) next = edges.filter((x) => !used.has(x) && Math.hypot(x[0].x - end.x, x[0].y - end.y) < EPS * 3);
      const back = Math.atan2(e[0].y - e[1].y, e[0].x - e[1].x);
      // самый крутой поворот в сторону области: так получаются простые контуры
      const turn = (x) => (back - Math.atan2(x[1].y - x[0].y, x[1].x - x[0].x) + Math.PI * 4) % (Math.PI * 2) || Math.PI * 2;
      e = next.sort((p, q) => turn(p) - turn(q))[0];
    }
    const clean = straight(loop);
    if (clean.length >= 3 && Math.abs(polygonSignedArea(clean)) > MIN_AREA) loops.push(clean);
  }
  return loops;
}

/** Без лишних точек посреди прямых сторон. */
function straight(loop) {
  return loop.filter((p, i) => {
    const a = loop[(i - 1 + loop.length) % loop.length];
    const b = loop[(i + 1) % loop.length];
    const L = Math.hypot(b.x - a.x, b.y - a.y);
    return L < EPS || Math.abs((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)) / L > EPS;
  });
}

/**
 * Контур минус вырезы.
 * @returns {Array<{ outer: Array<{x,y}>, holes: Array<Array<{x,y}>> }>} части; пусто — вырезано всё
 */
export function cutPolygon(poly, holes) {
  let region = [ccw(poly)];
  for (const h of holes) if (h.length >= 3 && region.length) region = minus(region, h);
  return partsOf(region);
}

/** Общая часть двух многоугольников любой формы — такими же частями. */
export const clipPolygon = (poly, clip) => (poly.length < 3 || clip.length < 3 ? [] : partsOf(common([ccw(poly)], clip)));

/** Два многоугольника вместе — такими же частями (касаются стороной — одна). */
export function joinPolygons(a, b) {
  const xs = [...a, ...b].map((p) => p.x);
  const ys = [...a, ...b].map((p) => p.y);
  const [x0, x1, y0, y1] = [Math.min(...xs) - 1, Math.max(...xs) + 1, Math.min(...ys) - 1, Math.max(...ys) + 1];
  // всё, кроме этих фигур, — рамка с дырами: дыры и есть их объединение
  const rest = cutPolygon([{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }], [a, b]);
  const inner = rest.filter((p) => p.outer.every((q) => q.x > x0 + 0.5 && q.x < x1 - 0.5 && q.y > y0 + 0.5 && q.y < y1 - 0.5)).map((p) => p.outer);
  const frame = rest.find((p) => p.outer.some((q) => q.x < x0 + 0.5));
  return (frame?.holes || []).map((h) => ({ outer: ccw(h), holes: inner.filter((q) => pointInPolygon(middle([q[0], q[1]]), h)) }));
}

/** Часть с отверстиями — простыми контурами: разрезается поперёк каждого отверстия (комната дырки иметь не может). */
export function simpleLoops({ outer, holes }) {
  if (!holes.length) return [outer];
  const h = holes[0];
  const xs = outer.map((p) => p.x);
  const ys = outer.map((p) => p.y);
  const [x0, x1, y0, y1] = [Math.min(...xs) - 1, Math.max(...xs) + 1, Math.min(...ys) - 1, Math.max(...ys) + 1];
  const x = (Math.min(...h.map((p) => p.x)) + Math.max(...h.map((p) => p.x))) / 2;
  const half = (a, b) => [{ x: a, y: y0 }, { x: b, y: y0 }, { x: b, y: y1 }, { x: a, y: y1 }];
  return [half(x, x1), half(x0, x)].flatMap((q) => cutPolygon(outer, [...holes, q])).flatMap(simpleLoops);
}

/** Контуры области (внешние — против часовой, дыры — по часовой) → части с отверстиями. */
function partsOf(region) {
  const parts = region.filter((l) => polygonSignedArea(l) > 0).map((outer) => ({ outer, holes: [] }));
  for (const l of region) {
    if (polygonSignedArea(l) > 0) continue;
    const m = middle([l[0], l[1]]);
    (parts.filter((p) => pointInPolygon(m, p.outer)).sort((a, b) => polygonSignedArea(a.outer) - polygonSignedArea(b.outer))[0] || { holes: [] }).holes.push(l);
  }
  return parts;
}

/** Площадь частей, м². */
export const partsArea = (parts) => parts.reduce((s, p) => s + Math.abs(polygonSignedArea(p.outer)) - p.holes.reduce((q, h) => q + Math.abs(polygonSignedArea(h)), 0), 0);
