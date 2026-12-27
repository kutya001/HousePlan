/**
 * Формы для узнаваемых зданий и памятников: тела вращения, купола, балки, фасадная сетка координат, фигуры людей и коней.
 * Всё складывается в один набор треугольников с цветом в вершинах. Без DOM и без three.
 */
import { bboxOf, polygonSignedArea } from '../../core/geometry.js';
import { block, flat, rgb, wall } from '../cityTris.js';

const TAU = Math.PI * 2;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
const dot = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
const unit = (v) => {
  const l = Math.hypot(...v) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};

/** Цвет: строка '#rrggbb' или готовая тройка линейных чисел. */
const tint = (c) => (typeof c === 'string' ? rgb(c) : c);

/** Треугольник с нормалью у каждой вершины; вырожденный пропускается. */
function smooth(t, a, b, c, na, nb, nc, color) {
  const n = cross(sub(b, a), sub(c, a));
  if (Math.hypot(...n) < 1e-7) return;
  const flip = dot(n, na) + dot(n, nb) + dot(n, nc) < 0;
  const order = flip ? [[a, na], [c, nc], [b, nb]] : [[a, na], [b, nb], [c, nc]];
  for (const [p, m] of order) {
    t.pos.push(...p);
    t.nor.push(...m);
    t.col.push(...color);
    t.uv.push(0, 0);
  }
}

/** Плоский треугольник; out — куда примерно смотрит наружу. */
export function facet(t, a, b, c, out, color) {
  const n = unit(cross(sub(b, a), sub(c, a)));
  const m = dot(n, out) < 0 ? n.map((k) => -k) : n;
  smooth(t, a, b, c, m, m, m, tint(color));
}

/** Плоский четырёхугольник a-b-c-d. */
export function quad(t, a, b, c, d, out, color) {
  facet(t, a, b, c, out, color);
  facet(t, a, c, d, out, color);
}

/**
 * Тело вращения вокруг вертикали в точке (x, y). profile — [[радиус, высота], …] снизу вверх; seg — граней по кругу.
 * color — один на всё или функция (номер пояса, номер грани).
 */
export function lathe(t, x, y, profile, color, seg = 16) {
  const paint = typeof color === 'function' ? color : () => color;
  for (let k = 0; k + 1 < profile.length; k++) {
    const [r0, y0] = profile[k];
    const [r1, y1] = profile[k + 1];
    const l = Math.hypot(r1 - r0, y1 - y0);
    if (l < 1e-6) continue;
    const nr = (y1 - y0) / l;
    const ny = (r0 - r1) / l;
    for (let i = 0; i < seg; i++) {
      const [a, b] = [(i / seg) * TAU, ((i + 1) / seg) * TAU];
      const p = (r, an, h) => [x + r * Math.cos(an), h, y + r * Math.sin(an)];
      const n = (an) => [nr * Math.cos(an), ny, nr * Math.sin(an)];
      const c = tint(paint(k, i));
      smooth(t, p(r0, a, y0), p(r1, a, y1), p(r1, b, y1), n(a), n(a), n(b), c);
      smooth(t, p(r0, a, y0), p(r1, b, y1), p(r0, b, y0), n(a), n(b), n(b), c);
    }
  }
}

/** Цилиндр или усечённый конус с крышкой. */
export function drum(t, x, y, r0, r1, y0, y1, color, seg = 16) {
  lathe(t, x, y, [[r0, y0], [r1, y1], [0, y1]], color, seg);
}

/** Точки купола для lathe: r — радиус, h — высота, tip — насколько вытянута макушка (0 — полушарие, 1 — луковица). */
export function domeProfile(r, y0, h, tip = 0, n = 10) {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const a = ((i / n) * Math.PI) / 2;
    const bulge = tip ? 1 + 0.18 * tip * Math.sin(Math.min(1, (i / n) * 1.6) * Math.PI) : 1;
    const thin = tip && i / n > 0.6 ? 1 - 0.55 * tip * ((i / n - 0.6) / 0.4) : 1;
    out.push([i === n ? 0 : r * Math.cos(a) * bulge * thin, y0 + h * (tip ? 0.8 * Math.sin(a) + 0.2 * (i / n) ** 4 : Math.sin(a))]);
  }
  return out;
}

/** Брус между точками a и b (x, высота, y): w — ширина по горизонтали, h — толщина в плоскости бруса; w1, h1 — у конца b. */
export function beam(t, a, b, w, h, color, w1 = w, h1 = h) {
  const f = unit(sub(b, a));
  const side = Math.abs(f[1]) > 0.999 ? [1, 0, 0] : unit(cross(f, [0, 1, 0]));
  const up = unit(cross(side, f));
  const ring = (p, ww, hh) =>
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => p.map((v, k) => v + (side[k] * i * ww) / 2 + (up[k] * j * hh) / 2));
  const [A, B] = [ring(a, w, h), ring(b, w1, h1)];
  const outs = [up.map((k) => -k), side, up, side.map((k) => -k)];
  for (let i = 0; i < 4; i++) quad(t, A[i], A[(i + 1) % 4], B[(i + 1) % 4], B[i], outs[i], color);
  quad(t, ...A, f.map((k) => -k), color);
  quad(t, ...B, f, color);
}

/** Изогнутый брус по точкам pts без щелей на стыках: size(i) — [ширина по горизонтали, толщина] у точки i. */
export function sweep(t, pts, size, color) {
  const n = pts.length;
  const rings = pts.map((p, i) => {
    const f = unit(sub(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)]));
    const side = Math.abs(f[1]) > 0.999 ? null : unit(cross(f, [0, 1, 0]));
    return { p, f, side };
  });
  const any = rings.find((r) => r.side)?.side || [1, 0, 0];
  for (const [i, r] of rings.entries()) {
    const s = r.side || any;
    const up = unit(cross(s, r.f));
    const [w, h] = size(i);
    r.c = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => r.p.map((v, k) => v + (s[k] * a * w) / 2 + (up[k] * b * h) / 2));
    r.outs = [up.map((k) => -k), s, up, s.map((k) => -k)];
  }
  for (let i = 0; i + 1 < n; i++) for (let k = 0; k < 4; k++) quad(t, rings[i].c[k], rings[i].c[(k + 1) % 4], rings[i + 1].c[(k + 1) % 4], rings[i + 1].c[k], rings[i].outs[k], color);
  quad(t, ...rings[0].c, rings[0].f.map((k) => -k), color);
  quad(t, ...rings[n - 1].c, rings[n - 1].f, color);
}

/** Круглый стержень между точками. */
export function rod(t, a, b, r, color, seg = 6, r1 = r) {
  const f = unit(sub(b, a));
  const u = unit(cross(f, Math.abs(f[1]) > 0.99 ? [0, 0, 1] : [0, 1, 0]));
  const v = cross(f, u);
  const c = tint(color);
  for (let i = 0; i < seg; i++) {
    const n = [i, i + 1].map((k) => u.map((q, j) => q * Math.cos((k / seg) * TAU) + v[j] * Math.sin((k / seg) * TAU)));
    const p = (q, m, rr) => q.map((s, j) => s + m[j] * rr);
    smooth(t, p(a, n[0], r), p(b, n[0], r1), p(b, n[1], r1), n[0], n[0], n[1], c);
    smooth(t, p(a, n[0], r), p(b, n[1], r1), p(a, n[1], r), n[0], n[1], n[1], c);
    facet(t, b, p(b, n[0], r1), p(b, n[1], r1), f, c);
    facet(t, a, p(a, n[0], r), p(a, n[1], r), f.map((k) => -k), c);
  }
}

/** Вытянутый шар: axes — три полуоси-вектора. */
export function blob(t, c, axes, color, seg = 8) {
  const col = tint(color);
  const at = (i, j) => {
    const [a, b] = [(i / seg) * TAU, (j / (seg / 2) - 0.5) * Math.PI];
    const k = [Math.cos(b) * Math.cos(a), Math.sin(b), Math.cos(b) * Math.sin(a)];
    const p = [0, 1, 2].map((q) => c[q] + axes[0][q] * k[0] + axes[1][q] * k[1] + axes[2][q] * k[2]);
    // нормаль эллипсоида: делим на квадрат полуоси
    const n = unit([0, 1, 2].map((q) => axes.reduce((s, ax, m) => s + (ax[q] * k[m]) / (dot(ax, ax) || 1), 0)));
    return [p, n];
  };
  for (let j = 0; j < seg / 2; j++) {
    for (let i = 0; i < seg; i++) {
      const [a, b, d, e] = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)];
      smooth(t, a[0], b[0], d[0], a[1], b[1], d[1], col);
      smooth(t, a[0], d[0], e[0], a[1], d[1], e[1], col);
    }
  }
}

/** Кольцо, лежащее под наклоном: center, оси u и v (единичные), R — радиус, r — толщина. */
export function ring(t, c, u, v, R, r, color, seg = 20) {
  const p = (i) => c.map((k, j) => k + R * (u[j] * Math.cos((i / seg) * TAU) + v[j] * Math.sin((i / seg) * TAU)));
  for (let i = 0; i < seg; i++) rod(t, p(i), p(i + 1), r, color, 6);
}

/** Призма: контур от y0 до y1 с крышкой. */
export function prism(t, points, y0, y1, color, bottom = false) {
  const pts = polygonSignedArea(points) < 0 ? [...points].reverse() : points;
  const c = tint(color);
  pts.forEach((p, i) => wall(t, p, pts[(i + 1) % pts.length], y0, y1, c));
  flat(t, pts, y1, c);
  if (bottom) flat(t, pts, y0, c, false);
}

/** Правильный многоугольник. */
export const circle = (x, y, r, n = 24, a0 = 0) => Array.from({ length: n }, (_, i) => ({ x: x + r * Math.cos(a0 + (i / n) * TAU), y: y + r * Math.sin(a0 + (i / n) * TAU) }));

const DIR = { N: -90, E: 0, S: 90, W: 180 };

/**
 * Сетка координат по углу: s — вправо, если смотреть на фасад снаружи, o — наружу от фасада, y — вверх.
 * @param deg куда смотрит фасад: градусы карты (0 — восток, 90 — юг)
 */
export function frame(x, y, deg, L = 0, D = 0) {
  const a = (deg * Math.PI) / 180;
  const n = [Math.cos(a), Math.sin(a)];
  const u = [n[1], -n[0]];
  const F = { x, y, n, u, L, D, deg, an: deg + 90 };
  F.at = (s, o) => ({ x: x + u[0] * s + n[0] * o, y: y + u[1] * s + n[1] * o });
  F.p = (s, o, h) => [x + u[0] * s + n[0] * o, h, y + u[1] * s + n[1] * o];
  F.v = (s, o, h) => [u[0] * s + n[0] * o, h, u[1] * s + n[1] * o];
  /** Прямоугольник сетки как контур. */
  F.rect = (s0, s1, o0, o1) => [F.at(s0, o0), F.at(s1, o0), F.at(s1, o1), F.at(s0, o1)];
  /** Та же сетка, сдвинутая и, если нужно, повёрнутая. */
  F.move = (s, o, turn = 0, l = L, d = D) => {
    const p = F.at(s, o);
    return frame(p.x, p.y, deg + turn, l, d);
  };
  return F;
}

/** Сетка без размеров — для деталей на барабанах. */
export const slab = (x, y, deg) => frame(x, y, deg);

/**
 * Фасад здания: сторона прямоугольника вокруг контура, которая смотрит на N, E, S или W (или под углом deg).
 * Начало сетки — в середине этой стороны, L — её длина, D — глубина здания.
 */
export function facade(b, dir) {
  const want = typeof dir === 'number' ? dir : DIR[dir];
  const { x, y, w, d, angle } = b.rect;
  let best = null;
  for (let i = 0; i < 4; i++) {
    const deg = angle + i * 90;
    const off = Math.abs(((((deg - want) % 360) + 540) % 360) - 180);
    if (!best || off < best.off) best = { off, deg, i };
  }
  const along = best.i % 2 === 0; // нормаль вдоль длинной стороны — фасад торцевой
  const [L, D] = along ? [d, w] : [w, d];
  const a = (best.deg * Math.PI) / 180;
  return frame(x + (Math.cos(a) * D) / 2, y + (Math.sin(a) * D) / 2, best.deg, L, D);
}

/** Коробка в сетке фасада: s, o — середина, w — вдоль фасада, d — поперёк. */
export function box(t, F, s, o, w, d, y0, y1, color, bottom = true) {
  const p = F.at(s, o);
  block(t, p.x, p.y, w, d, F.an, y0, y1, tint(color), bottom);
}

/** Круглая колонна с базой и капителью. */
export function column(t, F, s, o, r, y0, y1, color, seg = 12) {
  const p = F.at(s, o);
  const h = y1 - y0;
  const cap = Math.min(0.6, h * 0.07);
  lathe(t, p.x, p.y, [[r * 1.3, y0], [r * 1.3, y0 + cap * 0.6], [r, y0 + cap], [r * 0.86, y1 - cap], [r * 1.3, y1 - cap * 0.3], [r * 1.3, y1]], color, seg);
}

/** Фронтон: треугольник над портиком, s — середина, выступ от o0 до o1. */
export function pediment(t, F, s, o0, o1, w, y0, h, color, field = color) {
  const [a, b, c] = [-w / 2, w / 2, 0];
  const f = (u, o, y) => F.p(s + u, o, y);
  facet(t, f(a, o1, y0), f(b, o1, y0), f(c, o1, y0 + h), F.v(0, 1, 0), field);
  facet(t, f(a, o0, y0), f(b, o0, y0), f(c, o0, y0 + h), F.v(0, -1, 0), field);
  quad(t, f(a, o0, y0), f(a, o1, y0), f(c, o1, y0 + h), f(c, o0, y0 + h), F.v(-h, 0, w / 2), color);
  quad(t, f(b, o0, y0), f(b, o1, y0), f(c, o1, y0 + h), f(c, o0, y0 + h), F.v(h, 0, w / 2), color);
}

/**
 * Простенок с аркой: ширина w, проём rise — от y0 до пят арки; pointed — стрельчатая.
 * Глубина d, наружная грань — на o.
 */
export function arch(t, F, s, o, w, d, y0, spring, y1, open, color, { pointed = false, seg = 10 } = {}) {
  const r = open / 2;
  const curve = [];
  for (let i = 0; i <= seg; i++) {
    const a = Math.PI - (i / seg) * Math.PI;
    const x = Math.cos(a) * r;
    const y = pointed ? r * 1.25 * Math.sqrt(Math.max(0, 1 - Math.abs(x / r) ** 1.6)) : Math.sin(a) * r;
    curve.push([x, spring + y]);
  }
  const side = (w - open) / 2;
  if (side > 0.02) for (const k of [-1, 1]) box(t, F, s + (k * (open + side)) / 2, o - d / 2, side, d, y0, spring, color, false);
  for (const [oo, dir] of [[o, 1], [o - d, -1]]) {
    const out = F.v(0, dir, 0);
    const P = (x, y) => F.p(s + x, oo, y);
    if (side > 0.02) for (const k of [-1, 1]) quad(t, P((k * w) / 2, spring), P(k * r, spring), P(k * r, y1), P((k * w) / 2, y1), out, color);
    for (let i = 0; i < seg; i++) {
      const [a, b] = [curve[i], curve[i + 1]];
      quad(t, P(a[0], a[1]), P(b[0], b[1]), P(b[0], y1), P(a[0], y1), out, color);
    }
  }
  // изнанка свода и верх
  for (let i = 0; i < seg; i++) {
    const [a, b] = [curve[i], curve[i + 1]];
    quad(t, F.p(s + a[0], o, a[1]), F.p(s + b[0], o, b[1]), F.p(s + b[0], o - d, b[1]), F.p(s + a[0], o - d, a[1]), F.v(-(a[0] + b[0]) / 2, 0, spring - a[1] - 0.1), color);
  }
  quad(t, F.p(s - w / 2, o, y1), F.p(s + w / 2, o, y1), F.p(s + w / 2, o - d, y1), F.p(s - w / 2, o - d, y1), [0, 1, 0], color);
  for (const k of [-1, 1]) quad(t, F.p(s + (k * w) / 2, o, spring), F.p(s + (k * w) / 2, o - d, spring), F.p(s + (k * w) / 2, o - d, y1), F.p(s + (k * w) / 2, o, y1), F.v(k, 0, 0), color);
}

/** Ступени широкой лестницы: n ступеней от y1 вниз к y0, верхняя площадка до o0, каждая шириной run. */
export function stairs(t, F, s, o0, w, y0, y1, run, color, from = 0) {
  const n = Math.max(1, Math.round((y1 - y0) / 0.16));
  for (let i = 0; i < n; i++) {
    const depth = o0 + run * (n - i) - from;
    box(t, F, s, from + depth / 2, w - i * 0.004, depth, i ? y0 + ((y1 - y0) * i) / n : y0 - 0.8, y0 + ((y1 - y0) * (i + 1)) / n, color, false);
  }
}

/** Полумесяц на шпиле. */
export function crescent(t, x, y, h, size, color = '#d8b04a') {
  rod(t, [x, h, y], [x, h + size * 1.4, y], size * 0.07, color, 5);
  const c = h + size * 2;
  let prev = null;
  for (let i = 0; i <= 10; i++) {
    const a = ((-230 + i * 28) * Math.PI) / 180;
    const p = [x + Math.cos(a) * size * 0.6, c - Math.sin(a) * size * 0.6, y];
    if (prev) rod(t, prev, p, size * 0.09 * Math.sin(((i - 0.5) / 10) * Math.PI) + 0.01, color, 4);
    prev = p;
  }
}

/** Православный крест: F задаёт, куда он смотрит. */
export function cross3(t, F, h, size, color = '#d8b04a') {
  const w = size * 0.08;
  box(t, F, 0, 0, w, w, h, h + size, color);
  box(t, F, 0, 0, size * 0.62, w * 0.9, h + size * 0.62, h + size * 0.7, color);
  box(t, F, 0, 0, size * 0.32, w * 0.9, h + size * 0.82, h + size * 0.89, color);
  beam(t, F.p(-size * 0.2, 0, h + size * 0.36), F.p(size * 0.2, 0, h + size * 0.24), w * 0.9, w, color);
}

/** Стоящая фигура высотой h лицом по сетке F: плащ до земли, плечи, голова; arm — поднятая рука. */
export function person(t, F, y0, h, color, { arm = 0, hat = false, robe = true } = {}) {
  const k = h / 1.8;
  const p = F.at(0, 0);
  lathe(t, p.x, p.y, robe ? [
    [0.34 * k, y0], [0.26 * k, y0 + 0.9 * k], [0.29 * k, y0 + 1.35 * k], [0.1 * k, y0 + 1.52 * k],
  ] : [[0.2 * k, y0], [0.24 * k, y0 + 0.9 * k], [0.29 * k, y0 + 1.35 * k], [0.1 * k, y0 + 1.52 * k]], color, 8);
  blob(t, F.p(0, 0, y0 + 1.64 * k), [F.v(0.12 * k, 0, 0), [0, 0.16 * k, 0], F.v(0, 0.13 * k, 0)], color, 8);
  if (hat) lathe(t, p.x, p.y, [[0.17 * k, y0 + 1.7 * k], [0.13 * k, y0 + 1.8 * k], [0, y0 + 2 * k]], color, 8);
  for (const side of [-1, 1]) {
    const up = side === 1 ? arm : 0;
    const elbow = F.p(side * 0.42 * k, 0.12 * k, y0 + (1.05 + up * 0.5) * k);
    rod(t, F.p(side * 0.26 * k, 0, y0 + 1.36 * k), elbow, 0.075 * k, color, 6);
    rod(t, elbow, F.p(side * (0.34 + up * 0.1) * k, (0.32 - up * 0.1) * k, y0 + (0.95 + up * 1.05) * k), 0.06 * k, color, 6);
  }
}

/**
 * Всадник: конь идёт по направлению F.n. k — масштаб (1 — в натуру: холка 1,6 м), rear — на сколько градусов конь на дыбах.
 */
export function rider(t, F, y0, k, color, { rear = 0, banner = false, sword = false } = {}) {
  const a = (rear * Math.PI) / 180;
  const [c, s] = [Math.cos(a), Math.sin(a)];
  // ось поворота — задние копыта
  const P = (side, fwd, h) => F.p(side * k, (-0.7 + (fwd + 0.7) * c - h * s) * k, y0 + ((fwd + 0.7) * s + h * c) * k);
  const V = (side, fwd, h) => F.v(side * k, (fwd * c - h * s) * k, (fwd * s + h * c) * k);
  blob(t, P(0, 0, 1.25), [V(0, 0.92, 0), V(0, 0, 0.42), V(0.36, 0, 0)], color, 10);
  blob(t, P(0, -0.6, 1.3), [V(0, 0.42, 0), V(0, 0, 0.42), V(0.38, 0, 0)], color, 8);
  rod(t, P(0, 0.6, 1.4), P(0, 1.15, 2.05), 0.27 * k, color, 8, 0.17 * k); // шея
  rod(t, P(0, 1.08, 2.1), P(0, 1.55, 1.8), 0.17 * k, color, 7, 0.09 * k); // голова
  for (const x of [-0.07, 0.07]) rod(t, P(x, 1.08, 2.18), P(x, 1.06, 2.36), 0.04 * k, color, 4, 0.01);
  for (let i = 0; i < 5; i++) rod(t, P(0, 0.48 + i * 0.12, 1.62 + i * 0.12), P(0, 0.36 + i * 0.12, 1.72 + i * 0.13), 0.08 * k, color, 4, 0.03 * k); // грива
  // задние ноги стоят на земле, передние при подъёме согнуты
  for (const x of [-0.2, 0.2]) {
    const hoof = F.p(x * k, (-0.7 - (rear ? 0.05 : x)) * k, y0);
    const hock = F.p(x * k, (-0.86 - (rear ? 0 : x)) * k, y0 + 0.55 * k);
    rod(t, P(x, -0.62, 1.15), hock, 0.17 * k, color, 6, 0.09 * k);
    rod(t, hock, hoof, 0.08 * k, color, 6, 0.09 * k);
    const knee = rear ? P(x, 0.95, 0.95 + x) : P(x, 0.62 + x, 0.65);
    rod(t, P(x, 0.62, 1.1), knee, 0.13 * k, color, 6, 0.08 * k);
    rod(t, knee, rear ? P(x, 0.8, 0.5 + x) : P(x, 0.66 - x, 0.02), 0.07 * k, color, 6, 0.09 * k);
  }
  const tail = P(0, -1.35, 1.15);
  rod(t, P(0, -0.95, 1.5), tail, 0.1 * k, color, 6, 0.14 * k);
  rod(t, tail, F.p(0, (-1.5 + (rear ? 0.1 : 0)) * k, y0 + 0.5 * k), 0.14 * k, color, 6, 0.04 * k);
  // седок держится прямо, даже когда конь на дыбах
  const seat = P(0, -0.05, 1.62);
  const S = (side, fwd, h) => {
    const v = F.v(side * k, fwd * k, h * k);
    return [seat[0] + v[0], seat[1] + v[1], seat[2] + v[2]];
  };
  rod(t, S(0, 0, -0.05), S(0, 0.04, 0.62), 0.24 * k, color, 8, 0.28 * k);
  rod(t, S(0, 0.04, 0.6), S(0, 0.05, 0.78), 0.24 * k, color, 8, 0.08 * k);
  blob(t, S(0, 0.08, 0.92), [F.v(0.13 * k, 0, 0), [0, 0.17 * k, 0], F.v(0, 0.14 * k, 0)], color, 8);
  rod(t, S(0, 0.07, 0.98), S(0, 0.06, 1.28), 0.17 * k, color, 8, 0.015 * k); // шлем
  quad(t, S(-0.26, -0.12, 0.6), S(0.26, -0.12, 0.6), S(0.42, -0.95, -0.15), S(-0.42, -0.95, -0.15), F.v(0, -1, 1), color); // плащ с двух сторон
  quad(t, S(-0.26, -0.14, 0.58), S(0.26, -0.14, 0.58), S(0.42, -0.97, -0.18), S(-0.42, -0.97, -0.18), F.v(0, 1, -1), color);
  for (const x of [-1, 1]) {
    rod(t, S(x * 0.16, 0.02, 0), S(x * 0.42, 0.3, -0.35), 0.14 * k, color, 6, 0.1 * k);
    rod(t, S(x * 0.42, 0.3, -0.35), S(x * 0.42, 0.18, -0.8), 0.1 * k, color, 6, 0.07 * k);
  }
  rod(t, S(-0.28, 0.04, 0.55), S(-0.32, 0.36, 0.3), 0.08 * k, color, 6);
  const hand = banner || sword ? S(0.5, 0.3, 0.75) : S(0.34, 0.4, 0.3);
  rod(t, S(0.28, 0.04, 0.55), hand, 0.08 * k, color, 6);
  if (banner) {
    rod(t, S(0.52, 0.15, -0.5), S(0.52, 0.55, 2.3), 0.035 * k, color, 5);
    const [q, w, e, r] = [S(0.52, 0.5, 2.1), S(0.52, 0.4, 1.45), S(0.56, -0.75, 1.3), S(0.56, -0.55, 1.95)];
    quad(t, q, w, e, r, F.v(1, 0, 0), color);
    const back = [q, w, e, r].map((p) => p.map((v, j) => v - F.v(0.03, 0, 0)[j]));
    quad(t, ...back, F.v(-1, 0, 0), color);
  }
  if (sword) rod(t, hand, S(0.62, 0.85, 1.55), 0.04 * k, color, 5, 0.01);
}

/** Флаг Кыргызстана на древке: полотнище w×h от точки F (наружу — куда тянет ветер), верх на y1. */
export function kyrgyzFlag(t, F, y1, w, h) {
  const red = tint('#d6202c');
  const gold = tint('#ffd200');
  const n = 8;
  const wave = (k) => Math.sin(k * Math.PI * 2.2) * w * 0.035 * k * 2;
  const P = (k, v, lift = 0) => F.p(wave(k) + lift, k * w, y1 - v * h - k * k * h * 0.12);
  for (const side of [-1, 1]) {
    for (let i = 0; i < n; i++) quad(t, P(i / n, 0, side * 0.02), P((i + 1) / n, 0, side * 0.02), P((i + 1) / n, 1, side * 0.02), P(i / n, 1, side * 0.02), F.v(side, 0, 0), red);
    // солнце: круг и сорок лучей, в круге — тундук
    const c = [0.5, 0.5];
    const R = h * 0.3;
    const S = (a, r, lift) => P(c[0] + (Math.cos(a) * r) / w, c[1] + (Math.sin(a) * r) / h, side * (0.02 + lift));
    const m = 20;
    const o = F.v(side, 0, 0);
    for (let i = 0; i < m; i++) facet(t, P(c[0], c[1], side * 0.08), S((i / m) * TAU, R * 0.6, 0.06), S(((i + 1) / m) * TAU, R * 0.6, 0.06), o, gold);
    for (let i = 0; i < 40; i++) facet(t, S(((i - 0.32) / 40) * TAU, R * 0.66, 0.06), S(((i + 0.32) / 40) * TAU, R * 0.66, 0.06), S((i / 40) * TAU, R, 0.06), o, gold);
    for (let i = 0; i < m; i++) {
      const [a, b] = [(i / m) * TAU, ((i + 1) / m) * TAU];
      quad(t, S(a, R * 0.36, 0.12), S(b, R * 0.36, 0.12), S(b, R * 0.42, 0.12), S(a, R * 0.42, 0.12), o, red);
    }
    for (const [a0, d] of [[0, -1], [0, 0], [0, 1], [Math.PI / 2, -1], [Math.PI / 2, 0], [Math.PI / 2, 1]]) {
      const [cs, sn] = [Math.cos(a0 + 0.78), Math.sin(a0 + 0.78)];
      const q = (u, v) => {
        const [x, z] = [u * cs - v * sn, u * sn + v * cs];
        return P(c[0] + x / w, c[1] + z / h, side * 0.14);
      };
      const len = R * 0.34;
      const off = d * R * 0.12;
      quad(t, q(-len, off - R * 0.02), q(len, off - R * 0.02), q(len, off + R * 0.02), q(-len, off + R * 0.02), o, red);
    }
  }
}

/** Струя фонтана: столб, который расширяется кверху и падает каплями вокруг. */
export function jet(t, x, y, y0, h, r = 0.12) {
  const water = '#e8f2f6';
  lathe(t, x, y, [[r * 0.6, y0], [r, y0 + h * 0.7], [r * 2.2, y0 + h * 0.92], [0, y0 + h]], water, 7);
  lathe(t, x, y, [[r * 5, y0], [r * 3.6, y0 + h * 0.42], [r * 1.5, y0 + h * 0.72], [0, y0 + h * 0.8]], '#d5e6ec', 7);
}

/** Габарит треугольников — для тестов и тел. */
export const boundsOf = (t) => bboxOf(Array.from({ length: t.pos.length / 3 }, (_, i) => ({ x: t.pos[i * 3], y: t.pos[i * 3 + 2] })));
