/**
 * Машины города: седан, хэтчбек, внедорожник, фургон, маршрутка и автобус. Стоят вокруг нуля носом к +x; кузов белый —
 * его красит цвет экземпляра. Вблизи — арки, колёса с дисками, стёкла в стойках, фары, зеркала; вдали — тот же силуэт
 * без мелочей. Без DOM и без three.
 */
import { triangulate } from '../core/geometry.js';
import { block, rgb } from './cityTris.js';
import { quad } from './landmark/shapes.js';

const WHITE = [1, 1, 1];
const TYRE = rgb('#1d2024');
const RIM = rgb('#a9afb4');
const GLASS = rgb('#1b252d');
const TRIM = rgb('#2b2f34');
const LAMP = rgb('#f6f3e6');
const TAIL = rgb('#a3201d');
const PLATE = rgb('#e8e8e4');

/**
 * Вид сбоку, метры от середины: hull — верх кузова от носа к корме [x, высота] (ниже стёкол), cab — низ и верх лобового
 * стекла, верх и низ заднего; W — ширина, inset — насколько крыша уже кузова, wheels — где оси, r — радиус колеса,
 * panes — боковые стёкла [x0, x1] по поясу, doors — двери салона (тёмные).
 */
export const CARS = {
  car: {
    L: 4.4,
    W: 1.78,
    H: 1.45,
    hull: [
      [2.16, 0.56],
      [2.06, 0.74],
      [0.95, 0.92],
      [-1.62, 0.98],
      [-2.14, 0.93],
      [-2.2, 0.62],
    ],
    cab: [
      [1.0, 0.9],
      [0.28, 1.4],
      [-1.02, 1.42],
      [-1.78, 0.97],
    ],
    inset: 0.17,
    wheels: [1.32, -1.36],
    r: 0.32,
    panes: [
      [0.62, -0.42],
      [-0.5, -1.42],
    ],
  },
  hatch: {
    L: 3.9,
    W: 1.72,
    H: 1.52,
    hull: [
      [1.92, 0.58],
      [1.8, 0.78],
      [0.98, 0.96],
      [-1.8, 1.0],
      [-1.94, 0.62],
    ],
    cab: [
      [1.02, 0.94],
      [0.4, 1.48],
      [-1.35, 1.5],
      [-1.84, 1.0],
    ],
    inset: 0.16,
    wheels: [1.2, -1.22],
    r: 0.31,
    panes: [
      [0.66, -0.32],
      [-0.4, -1.36],
    ],
  },
  suv: {
    L: 4.6,
    W: 1.86,
    H: 1.78,
    hull: [
      [2.26, 0.62],
      [2.18, 0.96],
      [1.05, 1.08],
      [-2.2, 1.12],
      [-2.28, 0.66],
    ],
    cab: [
      [1.08, 1.06],
      [0.5, 1.7],
      [-2.0, 1.72],
      [-2.22, 1.12],
    ],
    inset: 0.15,
    wheels: [1.42, -1.38],
    r: 0.38,
    panes: [
      [0.72, -0.24],
      [-0.34, -1.12],
      [-1.24, -1.96],
    ],
  },
  van: {
    L: 4.9,
    W: 1.92,
    H: 2.2,
    hull: [
      [2.4, 0.6],
      [2.32, 0.96],
      [1.75, 1.14],
      [-2.42, 1.16],
      [-2.44, 0.6],
    ],
    cab: [
      [1.8, 1.12],
      [1.05, 2.05],
      [-2.36, 2.16],
      [-2.42, 1.16],
    ],
    inset: 0.1,
    wheels: [1.5, -1.45],
    r: 0.34,
    panes: [[1.4, 0.5]],
  },
  minibus: {
    L: 5.9,
    W: 1.98,
    H: 2.68,
    hull: [
      [2.9, 0.62],
      [2.82, 1.0],
      [2.25, 1.22],
      [-2.92, 1.24],
      [-2.94, 0.6],
    ],
    cab: [
      [2.3, 1.2],
      [1.5, 2.45],
      [-2.86, 2.62],
      [-2.92, 1.24],
    ],
    inset: 0.1,
    wheels: [1.95, -1.75],
    r: 0.36,
    panes: [
      [1.86, 1.0],
      [0.86, -0.3],
      [-0.42, -1.56],
      [-1.68, -2.7],
    ],
  },
  bus: {
    L: 10.6,
    W: 2.5,
    H: 3.1,
    hull: [
      [5.26, 0.6],
      [5.22, 1.12],
      [-5.24, 1.12],
      [-5.26, 0.6],
    ],
    cab: [
      [5.2, 1.12],
      [5.06, 2.86],
      [-5.16, 2.92],
      [-5.22, 1.12],
    ],
    inset: 0.04,
    wheels: [3.1, -2.7],
    r: 0.48,
    panes: [
      [4.9, 4.0],
      [3.86, 2.5],
      [2.36, 1.0],
      [0.86, -0.5],
      [-0.64, -2.0],
      [-2.14, -3.5],
      [-3.64, -4.96],
    ],
    doors: [
      [4.75, 3.75],
      [0.55, -0.55],
      [-4.75, -3.8],
    ],
  },
};

const LOW = 0.26; // м: просвет под кузовом

/** Нижняя кромка кузова от кормы к носу: над колёсами — арки. */
function sill({ hull, wheels, r }) {
  const out = [[hull.at(-1)[0], LOW + 0.06]];
  for (const x of [...wheels].sort((a, b) => a - b))
    for (let k = 0; k <= 4; k++) out.push([x - Math.cos((k * Math.PI) / 4) * (r + 0.07), Math.max(LOW, r + Math.sin((k * Math.PI) / 4) * (r + 0.05))]);
  out.push([hull[0][0], LOW + 0.06]);
  return out;
}

/** Точка пояса или крыши по высоте: кузов кверху сужается. */
const width = (c, h) => {
  const belt = c.hull.at(-2)[1];
  const top = c.cab[2][1];
  return c.W / 2 - 0.02 - (h > belt ? ((h - belt) / (top - belt)) * c.inset : 0);
};

function wheel(t, x, s, half, r) {
  const n = 10;
  const p = (k, q, y) => [x + Math.cos((k / n) * 2 * Math.PI) * q, r + Math.sin((k / n) * 2 * Math.PI) * q, y * s];
  for (let k = 0; k < n; k++) {
    const a = ((k + 0.5) / n) * 2 * Math.PI;
    quad(t, p(k, r, half), p(k + 1, r, half), p(k + 1, r, half - 0.2), p(k, r, half - 0.2), [Math.cos(a), Math.sin(a), 0], TYRE);
    quad(t, p(k, r, half), p(k + 1, r, half), p(k + 1, r * 0.62, half - 0.015), p(k, r * 0.62, half - 0.015), [0, 0, s], TYRE);
  }
  for (let k = 0; k < n; k += 2)
    quad(t, [x, r, (half - 0.05) * s], p(k, r * 0.62, half - 0.015), p(k + 1, r * 0.62, half - 0.015), p(k + 2, r * 0.62, half - 0.015), [0, 0, s], RIM);
}

/** Машина вида kind. far — простой силуэт для дальних. */
export function carTris(t, kind, far = false) {
  const c = CARS[kind];
  const half = c.W / 2;
  const { hull, cab } = c;
  const base = far
    ? [
        [hull.at(-1)[0], LOW],
        [hull[0][0], LOW],
      ]
    : sill(c);
  const side = [...hull, ...base];
  const flat = side.map(([x, h]) => ({ x, y: h }));
  for (const s of [-1, 1]) {
    for (const [a, b, d] of triangulate(flat))
      quad(t, [a.x, a.y, s * half], [b.x, b.y, s * half], [d.x, d.y, s * half], [d.x, d.y, s * half], [0, 0, s], WHITE);
  }
  // капот, багажник, нос и корма — полосы поперёк; под кабиной верх не виден
  const across = (a, b, w0, w1, color) =>
    quad(t, [a[0], a[1], -w0], [b[0], b[1], -w1], [b[0], b[1], w1], [a[0], a[1], w0], [b[1] - a[1], a[0] - b[0], 0], color);
  for (let i = 0; i + 1 < hull.length; i++) if (hull[i][0] - hull[i + 1][0] < 2) across(hull[i], hull[i + 1], half, half, WHITE);
  across(base.at(-1), hull[0], half, half, far ? WHITE : TRIM);
  across(hull.at(-1), base[0], half, half, far ? WHITE : TRIM);
  // кабина: крыша и бока — кузов, стёкла — поверх
  const w = (p) => width(c, p[1]);
  across(cab[0], cab[1], w(cab[0]), w(cab[1]), GLASS);
  across(cab[1], cab[2], w(cab[1]), w(cab[2]), WHITE);
  across(cab[2], cab[3], w(cab[2]), w(cab[3]), kind === 'van' ? WHITE : GLASS);
  const edge = (x, k) => {
    // точка на боку кабины: k — доля высоты от пояса до крыши
    const lo = cab[3][1] + ((cab[0][1] - cab[3][1]) * (x - cab[3][0])) / (cab[0][0] - cab[3][0]);
    const hi = cab[2][1] + ((cab[1][1] - cab[2][1]) * (x - cab[2][0])) / (cab[1][0] - cab[2][0]);
    const h = lo + (hi - lo) * k;
    // у лобового и заднего стёкол бок срезан наклоном
    const f = cab[0][0] + (cab[1][0] - cab[0][0]) * k - 0.09;
    const b = cab[3][0] + (cab[2][0] - cab[3][0]) * k + 0.09;
    return [Math.min(f, Math.max(b, x)), h];
  };
  for (const s of [-1, 1]) {
    const at = ([x, h], out = 0) => [x, h, s * (width(c, h) + out)];
    quad(t, at(cab[0]), at(cab[1]), at(cab[2]), at(cab[3]), [0, 0.2, s], far && kind !== 'van' ? GLASS : WHITE);
    if (far) {
      for (const x of c.wheels)
        quad(
          t,
          [x - c.r, 0.02, s * (half + 0.01)],
          [x + c.r, 0.02, s * (half + 0.01)],
          [x + c.r * 0.8, c.r * 1.9, s * (half + 0.01)],
          [x - c.r * 0.8, c.r * 1.9, s * (half + 0.01)],
          [0, 0, s],
          TYRE,
        );
      continue;
    }
    for (const [x0, x1] of c.panes)
      quad(t, at(edge(x0, 0.1), 0.012), at(edge(x0, 0.88), 0.012), at(edge(x1, 0.88), 0.012), at(edge(x1, 0.1), 0.012), [0, 0.2, s], GLASS);
    if (s > 0)
      for (const [x0, x1] of c.doors || [])
        quad(t, [x0, 0.4, half + 0.012], [x0, 2.62, half + 0.012], [x1, 2.62, half + 0.012], [x1, 0.4, half + 0.012], [0, 0, 1], TRIM);
    for (const x of c.wheels) wheel(t, x, s, half + 0.01, c.r);
    // молдинг и порог, зеркало
    const y = LOW + 0.2;
    quad(
      t,
      [c.wheels[0] - c.r - 0.1, y, s * (half + 0.008)],
      [c.wheels[1] + c.r + 0.1, y, s * (half + 0.008)],
      [c.wheels[1] + c.r + 0.1, LOW, s * (half + 0.008)],
      [c.wheels[0] - c.r - 0.1, LOW, s * (half + 0.008)],
      [0, 0, s],
      TRIM,
    );
    const m = edge(cab[0][0] - 0.3, 0.12);
    block(t, m[0], s * (half + 0.06), 0.1, 0.16, 0, m[1], m[1] + 0.13, TRIM, true);
  }
  // фары, фонари, номера
  const [nose, tail] = [hull[0], hull.at(-1)];
  const [up, back] = [hull[1], hull.at(-2)];
  const lerp = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
  for (const s of [-1, 1]) {
    const [f0, f1] = [lerp(nose, up, 0.1), lerp(nose, up, 0.75)];
    quad(
      t,
      [f0[0] + 0.012, f0[1], s * half * 0.95],
      [f1[0] + 0.012, f1[1], s * half * 0.93],
      [f1[0] + 0.012, f1[1], s * half * 0.55],
      [f0[0] + 0.012, f0[1], s * half * 0.6],
      [1, 0.1, 0],
      LAMP,
    );
    const [r0, r1] = [lerp(tail, back, 0.2), lerp(tail, back, 0.9)];
    quad(
      t,
      [r0[0] - 0.012, r0[1], s * half * 0.95],
      [r1[0] - 0.012, r1[1], s * half * 0.93],
      [r1[0] - 0.012, r1[1], s * half * 0.68],
      [r0[0] - 0.012, r0[1], s * half * 0.68],
      [-1, 0.1, 0],
      TAIL,
    );
  }
  if (far) return;
  for (const [x, dir] of [
    [nose[0] + 0.014, 1],
    [tail[0] - 0.014, -1],
  ])
    quad(t, [x, 0.38, -0.26], [x, 0.49, -0.26], [x, 0.49, 0.26], [x, 0.38, 0.26], [dir, 0, 0], PLATE);
}
