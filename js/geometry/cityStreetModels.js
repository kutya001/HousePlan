/**
 * Из чего сложены предметы улиц (cityStreets.js): треугольники с цветом в вершинах, вокруг нуля, лицом к +y.
 * Заборы, зебры и площадки ложатся на рельеф — их сетка общая на кусок города. Без DOM и без three.
 */
import { toWorld } from '../core/geometry.js';
import { FENCE_H } from './cityFences.js';
import { Tris, block, rgb } from './cityTris.js';
import { beam as bar, lathe, quad } from './landmark/shapes.js';

const METAL = rgb('#6d757c');
const DARK = rgb('#23272c');
const GLASS = rgb('#2d3a45');
const WOOD = rgb('#a9794c');
const WHITE = [1, 1, 1];

/** Столб от h0 до h1. */
const post = (t, x, y, size, h0, h1, color) => block(t, x, y, size, size, 0, h0, h1, color);

/** Квадратная балка между точками [x, высота, y]. */
const beam = (t, a, b, size, color) => bar(t, a, b, size, size, color);

/** Легковая машина носом к +x: кузов белый — его красит цвет экземпляра; 100 с небольшим треугольников. */
function car(t) {
  const half = 0.88;
  // боковой силуэт: нижняя линия кузова, капот, стёкла, крыша, багажник
  const low = 0.28;
  const body = [[2.15, low], [2.2, 0.68], [0.98, 0.9], [-1.85, 0.92], [-2.18, 0.84], [-2.15, low]];
  const roof = [[0.98, 0.9], [0.3, 1.42], [-1.15, 1.43], [-1.85, 0.92]];
  const p = ([x, h], y) => [x, h, y];
  for (let i = 0; i + 1 < body.length; i++) {
    const [a, b] = [body[i], body[i + 1]];
    if (i === 2) continue; // под кабиной
    quad(t, p(a, -half), p(b, -half), p(b, half), p(a, half), [b[1] - a[1], a[0] - b[0], 0], WHITE);
  }
  const inn = half - 0.16; // кабина уже кузова
  const y = (h) => (h > 1 ? inn : half - 0.03);
  roof.slice(0, 3).forEach((a, i) => {
    const b = roof[i + 1];
    quad(t, p(a, -y(a[1])), p(b, -y(b[1])), p(b, y(b[1])), p(a, y(a[1])), [b[1] - a[1], a[0] - b[0], 0], i === 1 ? WHITE : GLASS);
  });
  for (const s of [-1, 1]) {
    quad(t, p(body[0], s * half), p(body[1], s * half), p(body[2], s * half), [0.98, low, s * half], [0, 0, s], WHITE);
    quad(t, [0.98, low, s * half], p(body[2], s * half), p(body[3], s * half), [-1.85, low, s * half], [0, 0, s], WHITE);
    quad(t, [-1.85, low, s * half], p(body[3], s * half), p(body[4], s * half), p(body[5], s * half), [0, 0, s], WHITE);
    quad(t, p(roof[0], s * y(0)), p(roof[1], s * inn), p(roof[2], s * inn), p(roof[3], s * y(0)), [0, 0.3, s], GLASS);
    // колёса: шестигранник, видно только наружную сторону и протектор
    for (const x of [1.35, -1.35]) {
      const ring = Array.from({ length: 7 }, (_, k) => [x + Math.cos((k * Math.PI) / 3) * 0.33, 0.33 + Math.sin((k * Math.PI) / 3) * 0.33]);
      for (let k = 0; k < 6; k++) quad(t, [ring[k][0], ring[k][1], s * 0.93], [ring[k + 1][0], ring[k + 1][1], s * 0.93], [ring[k + 1][0], ring[k + 1][1], s * 0.7], [ring[k][0], ring[k][1], s * 0.7], [ring[k][0] + ring[k + 1][0] - 2 * x, ring[k][1] + ring[k + 1][1] - 0.66, 0], DARK);
      quad(t, [...ring[0], s * 0.93], [...ring[1], s * 0.93], [...ring[2], s * 0.93], [...ring[3], s * 0.93], [0, 0, s], DARK);
      quad(t, [...ring[3], s * 0.93], [...ring[4], s * 0.93], [...ring[5], s * 0.93], [...ring[0], s * 0.93], [0, 0, s], DARK);
    }
    // фары и фонари
    quad(t, [2.21, 0.5, s * 0.82], [2.215, 0.64, s * 0.82], [2.215, 0.64, s * 0.5], [2.21, 0.5, s * 0.5], [1, 0, 0], rgb('#f4f1e2'));
    quad(t, [-2.185, 0.6, s * 0.84], [-2.195, 0.78, s * 0.84], [-2.195, 0.78, s * 0.6], [-2.185, 0.6, s * 0.6], [-1, 0, 0], rgb('#a3201d'));
  }
}

function bench(t) {
  for (const x of [-0.62, 0.62]) {
    block(t, x, 0, 0.08, 0.42, 0, 0, 0.42, METAL);
    beam(t, [x, 0.42, -0.2], [x, 0.85, -0.28], 0.06, METAL);
  }
  block(t, 0, 0.02, 1.7, 0.44, 0, 0.42, 0.47, WOOD, true);
  quad(t, [-0.85, 0.6, -0.22], [0.85, 0.6, -0.22], [0.85, 0.86, -0.26], [-0.85, 0.86, -0.26], [0, 0, 1], WOOD);
  quad(t, [-0.85, 0.6, -0.25], [0.85, 0.6, -0.25], [0.85, 0.86, -0.29], [-0.85, 0.86, -0.29], [0, 0, -1], WOOD);
}

const MODELS = {
  car,
  bench,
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
  light(t) {
    post(t, 0, 0, 0.13, 0, 3.4, METAL);
    block(t, 0, 0.14, 0.3, 0.2, 0, 2.45, 3.35, DARK, true);
  },
  lamp(t) {
    lathe(t, 0, 0, [[0.11, 0], [0.06, 6.9]], METAL, 5);
    beam(t, [0, 6.85, 0], [0, 7.05, 1.35], 0.08, METAL);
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
  fountain(t) {
    const stone = rgb('#b9b2a4');
    lathe(t, 0, 0, [[2.95, 0], [2.95, 0.55], [2.6, 0.55], [2.6, 0.38]], stone, 14);
    lathe(t, 0, 0, [[2.6, 0.4], [0.01, 0.4]], rgb('#6fa3bf'), 14);
    lathe(t, 0, 0, [[0.35, 0.3], [0.25, 1.1], [0.9, 1.35], [0.01, 1.3]], stone, 10);
  },
};

/** Светящиеся части: фонарь горит ночью, светофор — всегда. */
const GLOW = {
  lamp: (t) => block(t, 0, 1.5, 0.22, 0.6, 0, 6.98, 7.08, WHITE, true),
  light(t) {
    for (const [h, color] of [[3.18, '#e0392b'], [2.9, '#6b5316'], [2.62, '#1c5c33']]) lens(t, h, rgb(color));
  },
};

/** Круглая линза на передней стенке светофора. */
function lens(t, h, color) {
  const p = (k) => [Math.cos((k * Math.PI) / 4) * 0.1, h + Math.sin((k * Math.PI) / 4) * 0.1, 0.25];
  for (const k of [0, 3, 6]) quad(t, p(k), p(k + 1), p(k + 2), p(k + 3), [0, 0, 1], color);
  quad(t, p(0), p(3), p(6), p(6), [0, 0, 1], color);
}

const made = new Map();
const build = (from, kind) => {
  const key = `${from === GLOW ? '*' : ''}${kind}`;
  if (!made.has(key)) {
    const t = new Tris();
    from[kind](t);
    made.set(key, t);
  }
  return made.get(key);
};

/** Предмет вокруг нуля. @returns {Tris} */
export const itemTris = (kind) => build(MODELS, kind);
/** Его светящаяся часть или null. */
export const itemGlow = (kind) => (GLOW[kind] ? build(GLOW, kind) : null);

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

/** Пятна света под фонарями: белое в середине, к краю гаснет. */
export function poolTris(lamps, ground) {
  const t = new Tris();
  const warm = rgb('#ffcf8a');
  const RINGS = [[0, 0.34], [0.3, 0.24], [0.62, 0.08], [1, 0]]; // доля радиуса и яркость: к краю гаснет плавно
  const R = 8;
  for (const l of lamps) {
    const c = toWorld({ x: 0, y: 1.8 }, l.x, l.y, l.angle);
    const p = (k, r) => {
      const [x, y] = [c.x + Math.cos((k * Math.PI) / 5) * r, c.y + Math.sin((k * Math.PI) / 5) * r];
      return [x, ground(x, y) + GLOW_LIFT, y];
    };
    const put = (...pts) => {
      t.tri(...pts.map(([k, [r]]) => p(k, r * R)), [0, 1, 0], [0, 0, 0]);
      pts.forEach(([, [, light]], n) => warm.forEach((c, i) => (t.col[t.col.length - 9 + n * 3 + i] = c * light)));
    };
    for (let k = 0; k < 10; k++) {
      for (let j = 1; j < RINGS.length; j++) {
        const [a, b] = [RINGS[j - 1], RINGS[j]];
        put([k, a], [k + 1, b], [k, b]);
        if (j > 1) put([k, a], [k + 1, a], [k + 1, b]);
      }
    }
  }
  return t;
}
