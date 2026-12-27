/** Кирпичики зданий города: треугольники с цветом в вершинах, стены, плоскости, коробки, скаты. Без DOM и без three. */
import { polygonSignedArea, rectCorners, triangulate } from '../core/geometry.js';

/** Набор треугольников одного материала. */
export class Tris {
  constructor() {
    this.pos = [];
    this.nor = [];
    this.uv = [];
    this.col = [];
  }

  tri(a, b, c, n, color, ua = [0, 0], ub = [0, 0], uc = [0, 0]) {
    this.pos.push(...a, ...b, ...c);
    for (let i = 0; i < 3; i++) {
      this.nor.push(...n);
      this.col.push(...color);
    }
    this.uv.push(...ua, ...ub, ...uc);
  }
}

export const rgb = (hex, k = 1) => [1, 3, 5].map((i) => Math.min(1, srgb(parseInt(hex.slice(i, i + 2), 16) / 255) * k));
/** Цвет вершин three ждёт в линейных числах. */
const srgb = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

/** Стена a→b (обход контура: снаружи — справа по ходу) от y0 до y1. */
export function wall(t, a, b, y0, y1, color, uv = null) {
  const L = Math.hypot(b.x - a.x, b.y - a.y);
  if (L < 1e-6 || y1 - y0 < 1e-6) return;
  const n = [(b.y - a.y) / L, 0, -(b.x - a.x) / L];
  const A0 = [a.x, y0, a.y];
  const B0 = [b.x, y0, b.y];
  const A1 = [a.x, y1, a.y];
  const B1 = [b.x, y1, b.y];
  // снаружи «вправо» — от b к a, поэтому u растёт к a: рисунок не зеркальный
  const [u0, v0, u, v] = uv || [0, 0, 0, 0];
  t.tri(A0, B1, B0, n, color, [u0 + u, v0], [u0, v0 + v], [u0, v0]);
  t.tri(A0, A1, B1, n, color, [u0 + u, v0], [u0 + u, v0 + v], [u0, v0 + v]);
}

/** Горизонтальная плоскость. */
export function flat(t, points, y, color, up = true) {
  for (const [a, b, c] of triangulate(points)) {
    const [p, q] = up ? [c, b] : [b, c];
    t.tri([a.x, y, a.y], [p.x, y, p.y], [q.x, y, q.y], [0, up ? 1 : -1, 0], color);
  }
}

/** Коробка: середина низа (x, y0, y), вдоль оси angle — w, поперёк — d. Низ не нужен. */
export function block(t, x, y, w, d, angle, y0, y1, color, bottom = false) {
  const c = rectCorners(x, y, w, d, angle);
  const pts = polygonSignedArea(c) < 0 ? [...c].reverse() : c;
  pts.forEach((p, i) => wall(t, p, pts[(i + 1) % 4], y0, y1, color));
  flat(t, pts, y1, color);
  if (bottom) flat(t, pts, y0, color, false);
}

/** Треугольник ската: нормаль считается по точкам и всегда смотрит вверх. */
export function slope(t, a, b, c, color) {
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const l = Math.hypot(...n) || 1;
  n = n.map((k) => k / l);
  if (n[1] < 0) t.tri(a, c, b, n.map((k) => -k), color);
  else t.tri(a, b, c, n, color);
}
