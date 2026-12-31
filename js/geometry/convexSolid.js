/**
 * Выпуклые тела для наклонных стен: призма над контуром плана, срез плоскостью, сечение, объём.
 * Тело — список граней, грань — точки [x, y, z] (y — высота) по обходу. Без three: годится 3D, разрезу, прогулке и смете.
 * Плоскость — { x, y, z, c }: значение x·X + y·Y + z·Z + c, больше нуля — «снаружи».
 */

import { convexHull } from '../core/geometry.js';

const TINY = 1e-7;
export const planeValue = (p, [x, y, z]) => p.x * x + p.y * y + p.z * z + p.c;

/** Призма: контур плана {x, y} от высоты y0 до y1. */
export function prism(poly, y0, y1) {
  const n = poly.length;
  if (n < 3 || y1 - y0 < 1e-5) return [];
  const area = poly.reduce((s, a, i) => s + a.x * poly[(i + 1) % n].y - poly[(i + 1) % n].x * a.y, 0);
  const l = area > 0 ? poly : [...poly].reverse();
  const at = (p, y) => [p.x, y, p.y];
  return [
    [...l].reverse().map((p) => at(p, y1)),
    l.map((p) => at(p, y0)),
    ...l.map((p, i) => [at(p, y0), at(p, y1), at(l[(i + 1) % n], y1), at(l[(i + 1) % n], y0)]),
  ];
}

/** Переставить вершины тела: move(точка) → новая точка. */
export const mapSolid = (solid, move) => solid.map((f) => f.map(move));

/** Точки сечения грани: где её рёбра пересекают плоскость. */
function cutFace(face, plane) {
  const out = [];
  const hit = [];
  for (let i = 0; i < face.length; i++) {
    const [a, b] = [face[i], face[(i + 1) % face.length]];
    const [u, v] = [planeValue(plane, a), planeValue(plane, b)];
    if (u <= TINY) out.push(a);
    if (Math.abs(u) <= TINY) hit.push(a);
    if ((u > TINY && v < -TINY) || (u < -TINY && v > TINY)) {
      const k = u / (u - v);
      const p = [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
      out.push(p);
      hit.push(p);
    }
  }
  return { out, hit };
}

/** Точки одной плоскости — выпуклым многоугольником; совпадающие убраны. */
function around(points, plane) {
  const pts = points.filter((p, i) => !points.slice(0, i).some((q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < 1e-5));
  if (pts.length < 3) return null;
  const n = Math.hypot(plane.x, plane.y, plane.z);
  const N = [plane.x / n, plane.y / n, plane.z / n];
  const c = [0, 1, 2].map((k) => pts.reduce((s, p) => s + p[k], 0) / pts.length);
  const ref = Math.abs(N[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const u = cross(ref, N);
  const v = cross(N, u);
  const dot = (a, p) => a[0] * (p[0] - c[0]) + a[1] * (p[1] - c[1]) + a[2] * (p[2] - c[2]);
  return pts.map((p) => ({ p, a: Math.atan2(dot(v, p), dot(u, p)) })).sort((a, b) => a.a - b.a).map((q) => q.p);
}

/** Часть тела, где плоскость не больше нуля, — со срезом, закрытым гранью. Пусто — ничего не осталось. */
export function cutSolid(solid, plane) {
  const values = solid.flatMap((f) => f.map((p) => planeValue(plane, p)));
  if (!values.length || Math.min(...values) > -1e-6) return [];
  if (Math.max(...values) <= 1e-6) return solid;
  const faces = [];
  const rim = [];
  for (const f of solid) {
    const { out, hit } = cutFace(f, plane);
    if (out.length >= 3) faces.push(out);
    rim.push(...hit);
  }
  const cap = around(rim, plane);
  return cap ? [...faces, cap] : faces;
}

export const flip = (p) => ({ x: -p.x, y: -p.y, z: -p.z, c: -p.c });

/** Тело без выпуклой области region (список плоскостей: внутри неё все больше нуля) — кусками. */
export function carve(solid, region) {
  // область в стороне от тела — резать нечего
  if (region.some((pl) => solid.every((f) => f.every((p) => planeValue(pl, p) < 1e-4)))) return [solid];
  const out = [];
  let rest = solid;
  for (const pl of region) {
    const free = cutSolid(rest, pl);
    if (free.length) out.push(free);
    rest = cutSolid(rest, flip(pl));
    if (!rest.length) break;
  }
  return out;
}

/** Сечение тела плоскостью — выпуклый многоугольник точек [x, y, z] или null. */
export const sliceSolid = (solid, plane) => around(solid.flatMap((f) => cutFace(f, plane).hit), plane);

/** Объём выпуклого тела, м³: пирамиды от его середины к граням (обход граней не важен). */
export function solidVolume(solid) {
  const pts = solid.flat();
  if (pts.length < 4) return 0;
  const c = [0, 1, 2].map((k) => pts.reduce((s, p) => s + p[k], 0) / pts.length);
  let v = 0;
  for (const f of solid) {
    const o = f[0].map((x, k) => x - c[k]);
    let s = 0;
    for (let i = 1; i + 1 < f.length; i++) {
      const [a, b] = [f[i].map((x, k) => x - c[k]), f[i + 1].map((x, k) => x - c[k])];
      s += o[0] * (a[1] * b[2] - a[2] * b[1]) + o[1] * (a[2] * b[0] - a[0] * b[2]) + o[2] * (a[0] * b[1] - a[1] * b[0]);
    }
    v += Math.abs(s) / 6;
  }
  return v;
}

/** Тень на план части тела между высотами y0 и y1: выпуклый контур {x, y}, меньше трёх точек — тела там нет. */
export function solidShadow(solid, y0, y1) {
  const pts = [];
  for (const f of solid) {
    f.forEach((a, i) => {
      if (a[1] >= y0 && a[1] <= y1) pts.push({ x: a[0], y: a[2] });
      const b = f[(i + 1) % f.length];
      for (const y of [y0, y1]) {
        if ((a[1] < y) === (b[1] < y) || a[1] === y || b[1] === y) continue;
        const k = (y - a[1]) / (b[1] - a[1]);
        pts.push({ x: a[0] + (b[0] - a[0]) * k, y: a[2] + (b[2] - a[2]) * k });
      }
    });
  }
  return pts.length < 3 ? [] : convexHull(pts);
}

export const solidRange = (solid) => {
  const ys = solid.flatMap((f) => f.map((p) => p[1]));
  return [Math.min(...ys), Math.max(...ys)];
};
