/**
 * Архитектурные формы в осях предмета: X — ширина, Y — вверх, Z — глубина (фасад на +Z).
 * Колонны с ордерами, арки любой кривой, антаблемент, балюстрада, купола, фигуры сидящих людей.
 * Складываются в наборы треугольников с цветом в вершинах (cityTris.js, landmark/shapes.js). Без DOM и three.
 */
import { flat, rgb } from './cityTris.js';
import { beam, blob, box, facet, frame, lathe, prism, quad, rod } from './landmark/shapes.js';

const TAU = Math.PI * 2;
/** Сетка координат предмета: s — вдоль ширины, o — к фасаду. */
export const FRONT = frame(0, 0, 90);
/** Та же сетка в точке (x, z) с поворотом. */
export const at = (x, z, turn = 0) => frame(x, z, 90 + turn);
/** Оттенок цвета: k < 1 — темнее. */
export const tone = (c, k) => (Array.isArray(c) ? c.map((v) => v * k) : rgb(c, k));

const ringPts = (x, z, r, n, a0 = 0, rz = r) =>
  Array.from({ length: n }, (_, i) => ({ x: x + r * Math.cos(a0 + (i / n) * TAU), y: z + rz * Math.sin(a0 + (i / n) * TAU) }));

/** Ствол колонны: гладкий с лёгким утолщением (энтазис) или с каннелюрами. */
export function shaft(t, x, z, r0, r1, y0, y1, color, { flutes = false, seg = 18 } = {}) {
  if (!flutes) {
    const m = y0 + (y1 - y0) * 0.4;
    lathe(
      t,
      x,
      z,
      [
        [r0, y0],
        [r0 * 0.99, m],
        [r1, y1],
      ],
      color,
      seg,
    );
    return;
  }
  const n = 16;
  const c = [tone(color, 1), tone(color, 0.86)];
  for (let i = 0; i < n * 2; i++) {
    const [a, b] = [(i / (n * 2)) * TAU, ((i + 1) / (n * 2)) * TAU];
    // бороздка — впадина между двумя рёбрами
    const [ka, kb] = i % 2 ? [0.9, 1] : [1, 0.9];
    const p = (an, r, y) => [x + Math.cos(an) * r, y, z + Math.sin(an) * r];
    const out = [Math.cos((a + b) / 2), 0, Math.sin((a + b) / 2)];
    quad(t, p(a, r0 * ka, y0), p(b, r0 * kb, y0), p(b, r1 * kb, y1), p(a, r1 * ka, y1), out, c[i % 2]);
  }
}

/** Лист капители: загнутая наружу пластинка. */
function leaf(t, x, z, a, r, y0, h, w, color) {
  const [c, s] = [Math.cos(a), Math.sin(a)];
  const P = (out, side, y) => [x + c * out - s * side, y, z + s * out + c * side];
  const [m, e] = [y0 + h * 0.65, y0 + h];
  quad(t, P(r, -w / 2, y0), P(r, w / 2, y0), P(r * 1.12, w / 2, m), P(r * 1.12, -w / 2, m), [c, 0.1, s], color);
  quad(t, P(r * 1.12, -w / 2, m), P(r * 1.12, w / 2, m), P(r * 1.38, w * 0.2, e), P(r * 1.38, -w * 0.2, e), [c, -0.6, s], tone(color, 0.93));
  quad(
    t,
    P(r * 1.38, -w * 0.2, e),
    P(r * 1.38, w * 0.2, e),
    P(r * 1.3, w * 0.16, e - h * 0.16),
    P(r * 1.3, -w * 0.16, e - h * 0.16),
    [c, -1, s],
    tone(color, 0.85),
  );
}

/**
 * Колонна с базой и капителью от y0 до y1 в квадрате 2R × 2R вокруг (x, z).
 * order: plain, doric, ionic, corinth; turn — куда смотрят завитки ионической капители.
 */
export function orderColumn(t, x, z, R, y0, y1, color, { order = 'doric', flutes = false, turn = 0, seg = 18 } = {}) {
  const F = at(x, z, turn);
  const H = y1 - y0;
  const u = Math.min(R, H / 8); // модуль: у низкой колонны база и капитель ниже
  const r0 = R * (order === 'doric' ? 0.8 : 0.74);
  const r1 = r0 * 0.84;
  let b = y0;
  if (order === 'plain') {
    box(t, F, 0, 0, R * 1.9, R * 1.9, y0, y0 + u * 0.35, color, false);
    b = y0 + u * 0.35;
  } else if (order === 'doric') {
    // у дорической колонны базы нет — только низкая плита под стволом
    box(t, F, 0, 0, R * 1.98, R * 1.98, y0, y0 + u * 0.22, color, false);
    b = y0 + u * 0.22;
  } else {
    box(t, F, 0, 0, R * 1.98, R * 1.98, y0, y0 + u * 0.35, color, false);
    lathe(
      t,
      x,
      z,
      [
        [R * 0.9, y0 + u * 0.35],
        [R * 0.97, y0 + u * 0.48],
        [R * 0.9, y0 + u * 0.6],
        [R * 0.78, y0 + u * 0.66],
        [R * 0.78, y0 + u * 0.74],
        [R * 0.86, y0 + u * 0.82],
        [R * 0.8, y0 + u * 0.92],
        [r0, y0 + u * 0.96],
      ],
      color,
      seg,
    );
    b = y0 + u * 0.96;
  }
  const capH = u * { plain: 0.6, doric: 0.85, ionic: 0.95, corinth: 2 }[order];
  const c = y1 - capH;
  shaft(t, x, z, r0, r1, b, c, color, { flutes, seg });
  if (order === 'plain') {
    lathe(
      t,
      x,
      z,
      [
        [r1, c],
        [r1 * 1.1, c + capH * 0.2],
        [r1 * 1.1, c + capH * 0.45],
        [r1, c + capH * 0.5],
      ],
      color,
      seg,
    );
    box(t, F, 0, 0, R * 1.8, R * 1.8, c + capH * 0.5, y1, color);
  } else if (order === 'doric') {
    lathe(
      t,
      x,
      z,
      [
        [r1, c],
        [r1 * 1.08, c + capH * 0.08],
        [r1 * 1.02, c + capH * 0.16],
        [R * 0.96, c + capH * 0.6],
      ],
      color,
      seg,
    );
    box(t, F, 0, 0, R * 1.98, R * 1.98, c + capH * 0.6, y1, color);
  } else if (order === 'ionic') {
    lathe(
      t,
      x,
      z,
      [
        [r1, c],
        [R * 0.82, c + capH * 0.4],
      ],
      color,
      seg,
    );
    const v = R * 0.3;
    // завитки: четыре валика, вытянутые от фасада назад
    const y = c + capH * 0.8 - v * 0.95;
    box(t, F, 0, 0, R * 1.3, R * 1.62, c + capH * 0.36, c + capH * 0.8, color);
    for (const s of [-1, 1]) {
      rod(t, F.p(s * (R * 0.98 - v), -R * 0.88, y), F.p(s * (R * 0.98 - v), R * 0.88, y), v, color, 12);
      for (const o of [-1, 1]) rod(t, F.p(s * (R * 0.98 - v), o * R * 0.87, y), F.p(s * (R * 0.98 - v), o * R * 0.95, y), v * 0.45, tone(color, 0.82), 8);
    }
    box(t, F, 0, 0, R * 1.9, R * 1.9, c + capH * 0.8, y1, color);
  } else {
    lathe(
      t,
      x,
      z,
      [
        [r1, c],
        [r1 * 1.1, c + capH * 0.05],
        [r1 * 1.02, c + capH * 0.1],
        [r1 * 1.04, c + capH * 0.6],
        [R * 0.84, c + capH * 0.86],
      ],
      tone(color, 0.92),
      seg,
    );
    for (let i = 0; i < 8; i++) {
      leaf(t, x, z, (i / 8) * TAU, r1 * 1.03, c + capH * 0.08, capH * 0.42, r1 * 0.72, color);
      leaf(t, x, z, ((i + 0.5) / 8) * TAU, r1 * 1.04, c + capH * 0.34, capH * 0.42, r1 * 0.66, color);
    }
    for (let i = 0; i < 4; i++) {
      const a = ((i + 0.5) / 4) * TAU + (turn * Math.PI) / 180;
      rod(
        t,
        [x + Math.cos(a) * r1, c + capH * 0.6, z + Math.sin(a) * r1],
        [x + Math.cos(a) * R * 1.12, c + capH * 0.84, z + Math.sin(a) * R * 1.12],
        R * 0.12,
        color,
        6,
        R * 0.16,
      );
    }
    box(t, F, 0, 0, R * 1.94, R * 1.94, c + capH * 0.87, y1, color);
  }
}

/** Антаблемент вдоль X: архитрав, фриз, карниз с сухариками; o — середина глубины, d — вылет карниза. */
export function entablature(t, F, s, o, w, d, y0, y1, color, { dentils = true } = {}) {
  const h = y1 - y0;
  const cw = d * 0.14;
  box(t, F, s, o, w - cw * 2, d - cw * 2, y0, y0 + h * 0.34, color);
  box(t, F, s, o, w - cw * 2.4, d - cw * 2.4, y0 + h * 0.34, y0 + h * 0.68, tone(color, 0.96), false);
  box(t, F, s, o, w - cw * 0.9, d - cw * 0.9, y0 + h * 0.76, y0 + h * 0.9, color);
  box(t, F, s, o, w, d, y0 + h * 0.9, y1, color);
  box(t, F, s, o, w - cw * 1.9, d - cw * 1.9, y0 + h * 0.68, y0 + h * 0.76, color);
  if (!dentils) return;
  const step = Math.max(0.12, h * 0.22);
  const n = Math.min(60, Math.floor((w - cw * 2) / step));
  for (let i = 0; i < n; i++) {
    const x = s - (w - cw * 2) / 2 + ((w - cw * 2) * (i + 0.5)) / n;
    for (const k of [-1, 1]) box(t, F, x, o + k * (d / 2 - cw * 0.75), step * 0.5, cw * 0.44, y0 + h * 0.685, y0 + h * 0.765, color);
  }
}

/** Дуговой пояс (антаблемент полукруглой колоннады): сектор кольца от rx,rz−t до rx,rz. */
export function arcBand(t, cx, cz, rx, rz, th, y0, y1, color, n = 20, a0 = 0, a1 = Math.PI) {
  const p = (k, i) => {
    const a = a0 + ((a1 - a0) * i) / n;
    return { x: cx + Math.cos(a) * (rx - k), y: cz + Math.sin(a) * (rz - k) };
  };
  for (let i = 0; i < n; i++) prism(t, [p(0, i), p(0, i + 1), p(th, i + 1), p(th, i)], y0, y1, color, true);
}

/** Подъём арки над пятами: доля полупролёта в точке u = −1…1. */
const RISE = {
  round: (u) => Math.sqrt(Math.max(0, 1 - u * u)),
  pointed: (u) => Math.sqrt(Math.max(0, 2.25 - (Math.abs(u) + 0.5) ** 2)),
  eastern: (u) => 0.92 * Math.sqrt(Math.max(0, 1 - Math.abs(u) ** 2.3)) + 0.3 * (1 - Math.abs(u)) ** 1.6,
  segment: (u) => Math.sqrt(Math.max(0, 1.8225 - u * u)) - 0.907,
  flat: () => 0,
};
/** Высота арки над пятами в долях полупролёта. */
export const archRise = (form) => RISE[form]?.(0) ?? 1;

/** Кривая арки: [[x, подъём], …] слева направо; у пят точки гуще. */
export function archCurve(form, open, seg = 14) {
  const f = RISE[form] || RISE.round;
  if (form === 'flat')
    return [
      [-open / 2, 0],
      [open / 2, 0],
    ];
  return Array.from({ length: seg + 1 }, (_, i) => {
    const u = -Math.cos((i / seg) * Math.PI);
    return [(u * open) / 2, (f(u) * open) / 2];
  });
}

/**
 * Простенок с арочными проёмами: centers — середины проёмов вдоль s, open — их ширина, w — вся ширина.
 * Глубина от o0 до o1, пята на spring, верх на y1.
 */
export function archWall(t, F, { centers, open, w, o0, o1, y0, spring, y1, form, color, seg = 14, s = 0 }) {
  const curve = archCurve(form, open, seg);
  const edges = [-w / 2, ...centers.flatMap((c) => [c - open / 2, c + open / 2]), w / 2];
  const inner = tone(color, 0.9);
  for (const [o, dir] of [
    [o1, 1],
    [o0, -1],
  ]) {
    const out = F.v(0, dir, 0);
    const P = (x, y) => F.p(s + x, o, y);
    for (let i = 0; i < edges.length; i += 2) quad(t, P(edges[i], y0), P(edges[i + 1], y0), P(edges[i + 1], y1), P(edges[i], y1), out, color);
    for (const c of centers) {
      for (let i = 0; i + 1 < curve.length; i++) {
        const [a, b] = [curve[i], curve[i + 1]];
        quad(t, P(c + a[0], spring + a[1]), P(c + b[0], spring + b[1]), P(c + b[0], y1), P(c + a[0], y1), out, color);
      }
    }
  }
  for (const c of centers) {
    for (let i = 0; i + 1 < curve.length; i++) {
      const [a, b] = [curve[i], curve[i + 1]];
      quad(
        t,
        F.p(s + c + a[0], o1, spring + a[1]),
        F.p(s + c + b[0], o1, spring + b[1]),
        F.p(s + c + b[0], o0, spring + b[1]),
        F.p(s + c + a[0], o0, spring + a[1]),
        F.v(-(a[0] + b[0]) / 2, 0, -open * 0.2),
        inner,
      );
    }
    for (const k of [-1, 1])
      quad(
        t,
        F.p(s + c + (k * open) / 2, o0, y0),
        F.p(s + c + (k * open) / 2, o1, y0),
        F.p(s + c + (k * open) / 2, o1, spring),
        F.p(s + c + (k * open) / 2, o0, spring),
        F.v(-k, 0, 0),
        inner,
      );
  }
  quad(t, F.p(s - w / 2, o1, y1), F.p(s + w / 2, o1, y1), F.p(s + w / 2, o0, y1), F.p(s - w / 2, o0, y1), [0, 1, 0], color);
  for (const k of [-1, 1])
    quad(t, F.p(s + (k * w) / 2, o1, y0), F.p(s + (k * w) / 2, o0, y0), F.p(s + (k * w) / 2, o0, y1), F.p(s + (k * w) / 2, o1, y1), F.v(k, 0, 0), color);
}

/** Наличник по кривой арки (архивольт) шириной band, выступает на out; key — замковый камень. */
export function archivolt(t, F, { s, open, o, spring, form, color, band = 0.14, out = 0.04, key = true, seg = 14, dir = 1 }) {
  const curve = archCurve(form, open, seg);
  const outer = curve.map(([x, y], i) => {
    const [p, q] = [curve[Math.max(0, i - 1)], curve[Math.min(curve.length - 1, i + 1)]];
    const [dx, dy] = [q[0] - p[0], q[1] - p[1]];
    const l = Math.hypot(dx, dy) || 1;
    // у пят наличник идёт вертикально, а не в сторону
    return i === 0 || i === curve.length - 1 ? [x + Math.sign(x) * band, y] : [x - (dy / l) * band, y + (dx / l) * band];
  });
  if (form === 'flat') outer.forEach((p) => (p[1] = band));
  const P = (p, oo) => F.p(s + p[0], oo, spring + p[1]);
  const face = o + dir * out;
  for (let i = 0; i + 1 < curve.length; i++) {
    quad(t, P(curve[i], face), P(curve[i + 1], face), P(outer[i + 1], face), P(outer[i], face), F.v(0, dir, 0), color);
    quad(t, P(outer[i], o), P(outer[i + 1], o), P(outer[i + 1], face), P(outer[i], face), F.v(outer[i][0] + outer[i + 1][0], 0, 0.3), color);
    quad(t, P(curve[i], o), P(curve[i + 1], o), P(curve[i + 1], face), P(curve[i], face), F.v(-(curve[i][0] + curve[i + 1][0]), 0, -0.3), color);
  }
  if (!key) return;
  const top = archRise(form) * (open / 2);
  const kw = band * 0.9;
  const Q = (x, y, oo) => F.p(s + x, oo, spring + top + y);
  const f2 = o + dir * out * 1.8;
  const [a, b, c, d] = [
    [-kw * 0.38, -band * 0.12],
    [kw * 0.38, -band * 0.12],
    [kw * 0.62, band * 1.35],
    [-kw * 0.62, band * 1.35],
  ];
  quad(t, Q(...a, f2), Q(...b, f2), Q(...c, f2), Q(...d, f2), F.v(0, dir, 0), color);
  for (const [p, q, n] of [
    [a, b, [0, 0, -1]],
    [b, c, [1, 0, 0]],
    [c, d, [0, 0, 1]],
    [d, a, [-1, 0, 0]],
  ])
    quad(t, Q(...p, o), Q(...q, o), Q(...q, f2), Q(...p, f2), F.v(...n), color);
}

/** Точёная балясина. */
export function baluster(t, x, z, r, y0, y1, color, square = false, seg = 8) {
  const h = y1 - y0;
  if (square) {
    box(t, FRONT.move(x, z), 0, 0, r * 1.3, r * 1.3, y0, y1, color, false);
    return;
  }
  lathe(
    t,
    x,
    z,
    [
      [r * 0.8, y0],
      [r * 0.8, y0 + h * 0.08],
      [r * 0.45, y0 + h * 0.14],
      [r, y0 + h * 0.36],
      [r * 0.38, y0 + h * 0.74],
      [r * 0.7, y0 + h * 0.88],
      [r * 0.7, y1],
    ],
    color,
    seg,
  );
}

/** Балюстрада вдоль s: плита, балясины, поручень, тумбы по концам. */
export function balustrade(t, F, s, o, w, d, y0, y1, color, { square = false, posts = true } = {}) {
  const h = y1 - y0;
  const p = posts ? Math.min(0.34, w * 0.14, d * 1.3) : 0;
  box(t, F, s, o, w - p * 2, d * 0.78, y0, y0 + h * 0.12, color, false);
  box(t, F, s, o, w - p * 2, d * 0.9, y1 - h * 0.13, y1 - h * 0.02, color);
  if (posts) {
    for (const k of [-1, 1]) {
      box(t, F, s + k * (w / 2 - p / 2), o, p * 0.94, d * 0.94, y0, y1 - h * 0.08, color, false);
      box(t, F, s + k * (w / 2 - p / 2), o, p, d, y1 - h * 0.08, y1, color);
    }
  }
  const inner = w - p * 2;
  const n = Math.min(60, Math.max(1, Math.round(inner / 0.21)));
  for (let i = 0; i < n; i++) {
    const q = F.at(s - inner / 2 + (inner * (i + 0.5)) / n, o);
    baluster(t, q.x, q.y, Math.min(0.075, d * 0.3), y0 + h * 0.12, y1 - h * 0.13, color, square, 7);
  }
}

const ONION = [
  [0.72, 0],
  [0.88, 0.06],
  [0.97, 0.13],
  [1, 0.2],
  [0.98, 0.28],
  [0.91, 0.37],
  [0.79, 0.46],
  [0.63, 0.55],
  [0.46, 0.63],
  [0.3, 0.71],
  [0.18, 0.79],
  [0.09, 0.88],
  [0, 1],
];

/** Профиль купола [[радиус, высота], …] от пяты до макушки. */
export function domeCurve(form, r, y0, h, n = 12) {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const k = i / n;
    const a = (k * Math.PI) / 2;
    if (form === 'onion') {
      // луковица: раздаётся, сходится и вытягивается в острую макушку
      const pts = ONION[Math.round(k * (ONION.length - 1))];
      out.push([r * pts[0], y0 + h * pts[1]]);
    } else if (form === 'eastern') out.push([i === n ? 0 : r * Math.cos(a) ** 0.8, y0 + h * (0.86 * Math.sin(a) + 0.14 * k ** 5)]);
    else out.push([i === n ? 0 : r * Math.cos(a), y0 + h * Math.sin(a)]);
  }
  return out;
}

/** Рёбра купола по его профилю. */
export function domeRibs(t, curve, count, w, color, x = 0, z = 0) {
  for (let i = 0; i < count; i++) {
    const a = (i / count) * TAU;
    for (let k = 0; k + 1 < curve.length; k++) {
      const [p, q] = [curve[k], curve[k + 1]];
      beam(
        t,
        [x + Math.cos(a) * p[0], p[1], z + Math.sin(a) * p[0]],
        [x + Math.cos(a) * q[0], q[1], z + Math.sin(a) * q[0]],
        w * Math.max(0.35, p[0] / curve[0][0]),
        w,
        color,
        w * Math.max(0.3, q[0] / curve[0][0]),
        w,
      );
    }
  }
}

/** Навершие: шар и игла. */
export function finial(t, x, z, y0, h, color) {
  lathe(
    t,
    x,
    z,
    [
      [h * 0.09, y0 - h * 0.08],
      [h * 0.05, y0 + h * 0.12],
      [h * 0.16, y0 + h * 0.24],
      [h * 0.19, y0 + h * 0.36],
      [h * 0.14, y0 + h * 0.48],
      [h * 0.04, y0 + h * 0.56],
      [0, y0 + h],
    ],
    color,
    10,
  );
}

/** Плоская пластина-многоугольник [[s, y], …] на глубине o толщиной th. */
export function plate(t, F, s, o, pts, th, color) {
  const cx = pts.reduce((a, p) => a + p[0], 0) / pts.length;
  const cy = pts.reduce((a, p) => a + p[1], 0) / pts.length;
  const P = (p, oo) => F.p(s + p[0], oo, p[1]);
  for (let i = 0; i < pts.length; i++) {
    const [a, b] = [pts[i], pts[(i + 1) % pts.length]];
    if (i > 0 && i < pts.length - 1) {
      facet(t, P(pts[0], o + th), P(a, o + th), P(b, o + th), F.v(0, 1, 0), color);
      facet(t, P(pts[0], o), P(a, o), P(b, o), F.v(0, -1, 0), color);
    }
    let n = [b[1] - a[1], a[0] - b[0]];
    if (n[0] * ((a[0] + b[0]) / 2 - cx) + n[1] * ((a[1] + b[1]) / 2 - cy) < 0) n = n.map((v) => -v);
    quad(t, P(a, o), P(b, o), P(b, o + th), P(a, o + th), F.v(n[0], 0, n[1]), color);
  }
}

/** Треугольный или лучковый фронтон с карнизом по краю, полем и медальоном; глубина o0…o1. */
export function gable(t, F, s, o0, o1, w, y0, h, color, { form = 'triangle', medal = true } = {}) {
  const field = tone(color, 0.93);
  const base = Math.min(0.16, h * 0.14);
  const inset = (o1 - o0) * 0.22;
  const top =
    form === 'bow'
      ? Array.from({ length: 13 }, (_, i) => {
          const u = -1 + (i / 12) * 2;
          return [(u * w) / 2, y0 + base + (h - base) * (1 - u * u)];
        })
      : [
          [-w / 2, y0 + base],
          [0, y0 + h],
          [w / 2, y0 + base],
        ];
  box(t, F, s, (o0 + o1) / 2, w, o1 - o0, y0, y0 + base, color);
  const th = base * 0.95;
  // поле внутри рамки
  const inner = top.map(([x, y]) => [x * (1 - (th * 1.6) / w), Math.max(y0 + base, y - th * 0.7)]);
  const cut = form === 'broken' ? 0.34 : 0;
  for (let i = 0; i + 1 < inner.length; i++) {
    for (const [o, dir] of [
      [o1 - inset, 1],
      [o0, -1],
    ]) {
      quad(
        t,
        F.p(s + inner[i][0], o, y0 + base),
        F.p(s + inner[i + 1][0], o, y0 + base),
        F.p(s + inner[i + 1][0], o, inner[i + 1][1]),
        F.p(s + inner[i][0], o, inner[i][1]),
        F.v(0, dir, 0),
        field,
      );
    }
  }
  // наклонные карнизы
  for (let i = 0; i + 1 < top.length; i++) {
    let [a, b] = [top[i], top[i + 1]];
    if (cut) {
      // разорванный фронтон: у вершины карнизы не сходятся
      const m = (p, q) => [p[0] + (q[0] - p[0]) * (1 - cut), p[1] + (q[1] - p[1]) * (1 - cut)];
      if (i === 0) b = m(a, b);
      else a = m(b, a);
    }
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const l = Math.hypot(dx, dy) || 1;
    const n = [(-dy / l) * th, (dx / l) * th];
    const low = (p) => [Math.max(-w / 2, Math.min(w / 2, p[0] - n[0])), Math.max(y0 + base * 0.5, p[1] - Math.abs(th * (l / (Math.abs(dx) || 1))))];
    const [c, d] = [low(b), low(a)];
    const P = (p, o) => F.p(s + p[0], o, p[1]);
    quad(t, P(a, o1), P(b, o1), P([b[0], c[1]], o1), P([a[0], d[1]], o1), F.v(0, 1, 0), color);
    quad(t, P(a, o0), P(b, o0), P(b, o1), P(a, o1), F.v(n[0], 0, n[1]), color);
    quad(t, P([a[0], d[1]], o0), P([b[0], c[1]], o0), P([b[0], c[1]], o1), P([a[0], d[1]], o1), F.v(-n[0], 0, -n[1]), color);
    if (cut) {
      const e = i === 0 ? b : a;
      quad(t, P(e, o0), P(e, o1), P([e[0], (i === 0 ? c : d)[1]], o1), P([e[0], (i === 0 ? c : d)[1]], o0), F.v(i === 0 ? 1 : -1, 0, 0), color);
    }
  }
  if (medal && h > 0.5) {
    const r = Math.min(h * 0.2, w * 0.1);
    const y = y0 + base + (h - base) * 0.36;
    rod(t, F.p(s, o1 - inset - 0.01, y), F.p(s, o1 - inset + inset * 0.7, y), r, color, 18);
    rod(t, F.p(s, o1 - inset, y), F.p(s, o1 - inset + inset * 0.85, y), r * 0.62, tone(color, 0.9), 14);
  }
}

/** Сидящая фигура ростом h (если встанет) на кубе-сиденье. */
export function sitter(t, F, y0, h, color, stone) {
  const k = h / 1.8;
  const seat = y0 + 0.46 * k;
  box(t, F, 0, -0.16 * k, 0.66 * k, 0.56 * k, y0, seat, stone);
  box(t, F, 0, -0.4 * k, 0.66 * k, 0.12 * k, seat, seat + 0.62 * k, stone);
  rod(t, F.p(0, -0.18 * k, seat), F.p(0, -0.14 * k, seat + 0.58 * k), 0.2 * k, color, 9, 0.25 * k);
  rod(t, F.p(0, -0.14 * k, seat + 0.56 * k), F.p(0, -0.12 * k, seat + 0.72 * k), 0.24 * k, color, 9, 0.08 * k);
  blob(t, F.p(0, -0.1 * k, seat + 0.86 * k), [F.v(0.115 * k, 0, 0), [0, 0.155 * k, 0], F.v(0, 0.13 * k, 0)], color, 8);
  for (const s of [-1, 1]) {
    rod(t, F.p(s * 0.11 * k, -0.12 * k, seat + 0.07 * k), F.p(s * 0.14 * k, 0.36 * k, seat + 0.07 * k), 0.1 * k, color, 7, 0.085 * k);
    rod(t, F.p(s * 0.14 * k, 0.36 * k, seat + 0.09 * k), F.p(s * 0.14 * k, 0.34 * k, y0 + 0.02 * k), 0.085 * k, color, 7, 0.07 * k);
    rod(t, F.p(s * 0.25 * k, -0.13 * k, seat + 0.54 * k), F.p(s * 0.32 * k, 0.02 * k, seat + 0.24 * k), 0.075 * k, color, 6);
    rod(t, F.p(s * 0.32 * k, 0.02 * k, seat + 0.24 * k), F.p(s * 0.17 * k, 0.28 * k, seat + 0.18 * k), 0.06 * k, color, 6);
  }
}

/** Бюст: голова, шея, плечи. */
export function bust(t, F, y0, h, color) {
  const k = h / 0.62;
  lathe(
    t,
    F.x,
    F.y,
    [
      [0.16 * k, y0],
      [0.12 * k, y0 + 0.08 * k],
      [0.26 * k, y0 + 0.16 * k],
      [0.3 * k, y0 + 0.26 * k],
      [0.12 * k, y0 + 0.36 * k],
      [0.09 * k, y0 + 0.42 * k],
    ],
    color,
    12,
  );
  blob(t, F.p(0, 0.015 * k, y0 + 0.5 * k), [F.v(0.095 * k, 0, 0), [0, 0.13 * k, 0], F.v(0, 0.115 * k, 0)], color, 10);
  rod(t, F.p(0, 0.1 * k, y0 + 0.5 * k), F.p(0, 0.14 * k, y0 + 0.47 * k), 0.022 * k, color, 5);
}

/** Ступенчатый постамент: tiers — [[ширина, глубина, высота], …] снизу вверх; возвращает верх. */
export function pedestal(t, tiers, y0, color, tones = []) {
  let y = y0;
  tiers.forEach(([w, d, h], i) => {
    box(t, FRONT, 0, 0, w, d, y, y + h, tones[i] || color, false);
    y += h;
  });
  return y;
}

/** Правильный многоугольник или круг как контур. */
export const ngon = (r, n, a0 = 0, rz = r) => ringPts(0, 0, r, n, a0, rz);

/** Плоская крышка по контуру. */
export const cap = (t, pts, y, color, up = true) => flat(t, pts, y, typeof color === 'string' ? rgb(color) : color, up);

/** Прямоугольная рамка-труба из брусков между точками. */
export function members(t, list, w, h, color) {
  for (const [a, b] of list) beam(t, a, b, w, h, color);
}
