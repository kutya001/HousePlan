/**
 * Из чего сложены предметы улиц (cityStreets.js): треугольники с цветом в вершинах, вокруг нуля, лицом к +y.
 * Заборы, зебры и площадки ложатся на рельеф — их сетка общая на кусок города. Без DOM и без three.
 */
import { toWorld } from '../core/geometry.js';
import { CARS, carTris } from './cityCars.js';
import { FENCE_H } from './cityFences.js';
import { LAMPS, PROPS, PROP_GLOW, arykTris, wireTris } from './cityStreetProps.js';
import { Tris, block, rgb } from './cityTris.js';
import { beam as bar, lathe, quad } from './landmark/shapes.js';

const METAL = rgb('#6d757c');
const WOOD = rgb('#a9794c');
const WHITE = [1, 1, 1];

/** Столб от h0 до h1. */
const post = (t, x, y, size, h0, h1, color) => block(t, x, y, size, size, 0, h0, h1, color);

/** Квадратная балка между точками [x, высота, y]. */
const beam = (t, a, b, size, color) => bar(t, a, b, size, size, color);

const MODELS = {
  ...PROPS,
  ...Object.fromEntries(Object.keys(CARS).map((k) => [k, (t) => carTris(t, k)])),
  /** Навес: задняя и боковые стенки, крыша, лавка. */
  stop(t) {
    const pane = rgb('#8fb0bd');
    const frame = rgb('#38566b');
    block(t, 0, -0.68, 4.2, 0.05, 0, 0.25, 2.25, pane, true);
    for (const s of [-1, 1]) {
      block(t, s * 2.07, -0.12, 0.05, 1.05, 0, 0.25, 2.25, pane, true);
      for (const y of [-0.68, 0.45]) post(t, s * 2.07, y, 0.09, 0, 2.35, frame);
    }
    block(t, 0, -0.02, 4.5, 1.65, 0, 2.35, 2.48, frame, true);
    block(t, 0, -0.42, 2.8, 0.38, 0, 0.42, 0.47, WOOD, true);
    for (const x of [-1.1, 1.1]) block(t, x, -0.42, 0.08, 0.3, 0, 0, 0.42, METAL);
  },
  /** Остановка без навеса: столб с табличкой. */
  sign(t) {
    post(t, 0, 0, 0.08, 0, 2.6, METAL);
    block(t, 0, 0.06, 0.5, 0.04, 0, 1.95, 2.55, rgb('#2a62b8'), true);
    block(t, 0, 0.085, 0.3, 0.02, 0, 2.1, 2.4, WHITE, true);
  },
  swing(t) {
    const red = rgb('#b8433a');
    for (const x of [-1.5, 1.5]) for (const s of [-1, 1]) beam(t, [x, 0, s * 0.7], [x, 2.1, 0], 0.08, red);
    beam(t, [-1.55, 2.1, 0], [1.55, 2.1, 0], 0.09, rgb('#d9a52e'));
    for (const x of [-0.65, 0.65]) {
      for (const s of [-0.2, 0.2]) beam(t, [x + s, 2.08, 0], [x + s, 0.5, 0], 0.025, METAL);
      block(t, x, 0, 0.48, 0.22, 0, 0.46, 0.5, WOOD, true);
    }
  },
  /** Горка: лесенка и площадка слева, жёлоб — вправо. */
  slide(t) {
    const blue = rgb('#2f6fae');
    const yellow = rgb('#d9a52e');
    for (const x of [-1.6, -0.8]) for (const y of [-0.38, 0.38]) post(t, x, y, 0.07, 0, 2.2, blue);
    block(t, -1.2, 0, 0.9, 0.8, 0, 1.32, 1.4, WOOD, true);
    block(t, -1.2, 0, 1.05, 0.95, 0, 2.2, 2.28, rgb('#b8433a'), true);
    beam(t, [-0.75, 1.38, 0], [1.55, 0.3, 0], 0.09, yellow);
    for (const s of [-0.28, 0.28]) beam(t, [-0.75, 1.5, s], [1.7, 0.34, s], 0.07, yellow);
    quad(t, [-0.75, 1.42, -0.26], [1.75, 0.28, -0.26], [1.75, 0.28, 0.26], [-0.75, 1.42, 0.26], [0.4, 1, 0], yellow);
    quad(t, [-0.75, 1.4, -0.26], [1.75, 0.26, -0.26], [1.75, 0.26, 0.26], [-0.75, 1.4, 0.26], [-0.4, -1, 0], yellow);
    for (let k = 1; k < 5; k++) block(t, -1.72, 0, 0.1, 0.7, 0, k * 0.28 - 0.04, k * 0.28, METAL, true);
  },
  sandbox(t) {
    for (const [x, y, a] of [[0, -1.12, 0], [0, 1.12, 0], [-1.12, 0, 90], [1.12, 0, 90]]) block(t, x, y, 2.4, 0.16, a, 0, 0.3, a ? WOOD : rgb('#3f8a55'));
    quad(t, [-1.1, 0.16, -1.1], [1.1, 0.16, -1.1], [1.1, 0.16, 1.1], [-1.1, 0.16, 1.1], [0, 1, 0], rgb('#dcc48e'));
  },
  goal(t) {
    for (const x of [-2.5, 2.5]) {
      post(t, x, 0.6, 0.1, 0, 2.1, WHITE);
      beam(t, [x, 2.05, 0.6], [x, 0, -0.6], 0.06, METAL);
    }
    block(t, 0, 0.6, 5.1, 0.1, 0, 2.02, 2.12, WHITE, true);
    beam(t, [-2.5, 0.04, -0.6], [2.5, 0.04, -0.6], 0.06, METAL);
  },
  hoop(t) {
    post(t, 0, -0.5, 0.16, 0, 3.1, METAL);
    beam(t, [0, 3.05, -0.5], [0, 3.15, 0.1], 0.12, METAL);
    block(t, 0, 0.12, 1.8, 0.05, 0, 2.6, 3.65, WHITE, true);
    const ring = Array.from({ length: 7 }, (_, k) => [Math.cos((k * Math.PI) / 3) * 0.23, 3.05, 0.42 + Math.sin((k * Math.PI) / 3) * 0.23]);
    for (let k = 0; k < 6; k++) beam(t, ring[k], ring[k + 1], 0.03, rgb('#d1602b'));
  },
};

/** Дальний вид: у машин — только силуэт; у остальных он тот же. */
const FAR = Object.fromEntries(Object.keys(CARS).map((k) => [k, (t) => carTris(t, k, true)]));

const made = new Map();
const build = (from, kind, mark) => {
  const key = `${mark}${kind}`;
  if (!made.has(key)) {
    const t = new Tris();
    from[kind](t);
    made.set(key, t);
  }
  return made.get(key);
};

/** Предмет вокруг нуля; far — упрощённый для дальних. @returns {Tris} */
export const itemTris = (kind, far = false) => (far && FAR[kind] ? build(FAR, kind, '~') : build(MODELS, kind, ''));
/** Его светящаяся часть или null. */
export const itemGlow = (kind) => (PROP_GLOW[kind] ? build(PROP_GLOW, kind, '*') : null);
export { LAMPS, arykTris, wireTris };

/** Цвета машин: больше всего белых, серых и чёрных. */
export const CAR_COLORS = ['#e9eae8', '#f2f2ef', '#b9bdc0', '#8b9196', '#3a3e43', '#1f2226', '#5a6a78', '#2f4a6e', '#8a2a26', '#4d5b46', '#c9b48a', '#74301f'];

/** Земля так, как она нарисована: сетка шагом grid из треугольников, а не плавный рельеф. */
export function meshGround(ground, grid) {
  const known = new Map();
  const at = (i, j) => {
    const key = i * 100003 + j;
    let h = known.get(key);
    if (h === undefined) known.set(key, (h = ground(i * grid, j * grid)));
    return h;
  };
  return (x, y) => {
    const [i, j] = [Math.floor(x / grid), Math.floor(y / grid)];
    const [u, v] = [x / grid - i, y / grid - j];
    const [b, c] = [at(i + 1, j), at(i, j + 1)];
    if (u + v <= 1) {
      const a = at(i, j);
      return a + (b - a) * u + (c - a) * v;
    }
    const d = at(i + 1, j + 1);
    return d + (c - d) * (1 - u) + (b - d) * (1 - v);
  };
}

const FENCE_COLORS = ['#7d8a72', '#8a5a44', '#5d6e80', '#a39a8a', '#6f4b3c', '#c9c2b4', '#4f6b52', '#93867a'].map((c) => rgb(c));
const FENCE_DEEP = 0.35; // м: низ забора — в земле, на склоне щели нет

/** Куски забора: лист, столбы по концам, у ворот — полосы. */
export function fenceTris(panels, ground) {
  const t = new Tris();
  for (const { a, b, gate, tone } of panels) {
    const L = Math.hypot(b.x - a.x, b.y - a.y);
    const [ux, uy] = [(b.x - a.x) / L, (b.y - a.y) / L];
    const [nx, ny] = [-uy * 0.04, ux * 0.04];
    const base = FENCE_COLORS[Math.floor(tone * FENCE_COLORS.length)];
    const color = gate ? base.map((c) => c * 0.72) : base;
    const [ga, gb] = [ground(a.x, a.y), ground(b.x, b.y)];
    const lift = gate ? 0.1 : -FENCE_DEEP;
    const P = (p, g, s, h) => [p.x + nx * s, g + h, p.y + ny * s];
    for (const s of [1, -1]) quad(t, P(a, ga, s, lift), P(b, gb, s, lift), P(b, gb, s, FENCE_H), P(a, ga, s, FENCE_H), [nx * s, 0, ny * s], color);
    quad(t, P(a, ga, 1, FENCE_H), P(b, gb, 1, FENCE_H), P(b, gb, -1, FENCE_H), P(a, ga, -1, FENCE_H), [0, 1, 0], color);
    const angle = (Math.atan2(uy, ux) * 180) / Math.PI;
    for (const [p, g] of [[a, ga], [b, gb]]) block(t, p.x, p.y, 0.14, 0.14, angle, g - FENCE_DEEP, g + FENCE_H + 0.12, base.map((c) => c * 0.6));
  }
  return t;
}

const STRIPE = 0.45; // м: полоса зебры и промежуток
const LIFT = 0.045; // м: краска над землёй — выше асфальта (cityRoads.js)
const GLOW_LIFT = 0.2; // м: пятно света — и над тротуаром

/** Зебры и покрытие детских площадок — тонкий слой на земле. */
export function paintTris({ zebras, pads }, ground) {
  const t = new Tris();
  const lay = (pts, color, lift) => quad(t, ...pts.map((p) => [p.x, ground(p.x, p.y) + lift, p.y]), [0, 1, 0], color);
  for (const z of zebras) {
    const n = Math.max(2, Math.floor((z.width - 0.4) / (STRIPE * 2)));
    const at = (u, v) => ({ x: z.x + z.ux * u - z.uy * v, y: z.y + z.uy * u + z.ux * v });
    for (let k = 0; k < n; k++) {
      const v = (k - (n - 1) / 2) * STRIPE * 2;
      const [v0, v1] = [v - STRIPE / 2, v + STRIPE / 2];
      for (const [u0, u1] of [[-2, 0], [0, 2]]) lay([at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1)], rgb('#e8e8e2'), LIFT);
    }
  }
  const sand = rgb('#c3a878');
  for (const p of pads) {
    const [nu, nv] = [6, 5];
    const at = (i, j) => toWorld({ x: (i / nu - 0.5) * p.w, y: (j / nv - 0.5) * p.d }, p.x, p.y, p.angle);
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) lay([at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)], sand, LIFT);
  }
  return t;
}

/** Пятна света под фонарями: белое в середине, к краю гаснет. У двойного фонаря их два. */
export function poolTris(lamps, ground) {
  const t = new Tris();
  const warm = rgb('#ffcf8a');
  const N = 14; // граней по кругу
  const RINGS = [[0, 0.36], [0.25, 0.27], [0.5, 0.13], [0.75, 0.04], [1, 0]]; // доля радиуса и яркость: к краю гаснет плавно
  for (const [l, u, v, R] of lamps.flatMap((q) => (LAMPS[q.kind] || []).map((s) => [q, ...s]))) {
    const c = toWorld({ x: u, y: v }, l.x, l.y, l.angle);
    const p = (k, r) => {
      const [x, y] = [c.x + Math.cos((k * 2 * Math.PI) / N) * r, c.y + Math.sin((k * 2 * Math.PI) / N) * r];
      return [x, ground(x, y) + GLOW_LIFT, y];
    };
    const put = (...pts) => {
      t.tri(...pts.map(([k, [r]]) => p(k, r * R)), [0, 1, 0], [0, 0, 0]);
      pts.forEach(([, [, light]], n) => warm.forEach((c, i) => (t.col[t.col.length - 9 + n * 3 + i] = c * light)));
    };
    for (let k = 0; k < N; k++) {
      for (let j = 1; j < RINGS.length; j++) {
        const [a, b] = [RINGS[j - 1], RINGS[j]];
        put([k, a], [k + 1, b], [k, b]);
        if (j > 1) put([k, a], [k + 1, a], [k + 1, b]);
      }
    }
  }
  return t;
}
