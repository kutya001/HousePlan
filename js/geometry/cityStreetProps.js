/**
 * Мелочи улиц: фонари, знаки, киоски, щиты, урны, клумбы, изгороди, столбы линий, контейнеры. Каждый — вокруг нуля,
 * лицом к +y; светящееся ночью — отдельно (PROP_GLOW). Без DOM и без three.
 */
import { cityHash } from '../model/city.js';
import { Tris, block, rgb } from './cityTris.js';
import { beam, blob, drum, facet, lathe, quad, rod, sweep } from './landmark/shapes.js';

const WHITE = [1, 1, 1];
const STEEL = rgb('#7b8288');
const DARK = rgb('#2a2e33');
const IRON = rgb('#30383a');
const WOOD = rgb('#a9794c');
const STONE = rgb('#b4aea2');
const GLASS = rgb('#4b6270');
const POST = rgb('#c9c7bf');
const LEAF = ['#4f6f35', '#55763a', '#4b6a33', '#5a7b3b'].map((c) => rgb(c));
const FLOWERS = ['#d8452f', '#f0a81e', '#f2d33c', '#c2417f', '#f3efe6', '#7a4fb0'].map((c) => rgb(c));

/** Случайное число предмета: у модели нет места, но листья и цветы не должны стоять по линейке. */
const roll = (s) => cityHash(`пр${s}`);
/** Плоский круг лицом к +y (или к −y): знак, линза. */
function disc(t, x, h, y, r, color, n = 12, face = 1, a0 = 0) {
  for (let k = 0; k < n; k++) {
    const p = (i) => [x + Math.cos(a0 + (i / n) * 2 * Math.PI) * r, h + Math.sin(a0 + (i / n) * 2 * Math.PI) * r, y];
    facet(t, [x, h, y], p(k), p(k + 1), [0, 0, face], color);
  }
}
/** Прямоугольник лицом к +y. */
const plate = (t, x0, x1, h0, h1, y, color, face = 1) => quad(t, [x0, h0, y], [x1, h0, y], [x1, h1, y], [x0, h1, y], [0, 0, face], color);

/** Консоль дорожного фонаря: дуга от столба к дороге, dir — в сторону +y или −y. */
function arm(t, h, reach, dir) {
  const pts = [
    [0, h - 0.9, 0],
    [0, h - 0.25, dir * 0.12],
    [0, h + 0.12, dir * reach * 0.45],
    [0, h + 0.18, dir * reach],
  ];
  sweep(t, pts, () => [0.07, 0.07], STEEL);
  block(t, 0, dir * (reach + 0.22), 0.26, 0.62, 0, h + 0.13, h + 0.24, STEEL, true);
}
const armGlow = (t, h, reach, dir) => block(t, 0, dir * (reach + 0.24), 0.2, 0.48, 0, h + 0.09, h + 0.13, WHITE, true);

const signPost = (t) =>
  lathe(
    t,
    0,
    0,
    [
      [0.035, 0],
      [0.035, 2.85],
    ],
    STEEL,
    6,
  );
/** Знак на столбе: слои от большего к меньшему, все на передней стороне; сзади — серый. */
function sign(t, layers, n, a0 = 0) {
  signPost(t);
  disc(t, 0, 2.5, 0.035, layers[0][0], rgb('#8d9296'), n, -1, a0);
  layers.forEach(([r, color], i) => disc(t, 0, 2.5, 0.045 + i * 0.012, r, rgb(color), n, 1, a0));
}

/** Листва подстриженной изгороди: коробка с неровными гранями и пятнами оттенков. */
function shrub(t, w, d, h, key) {
  const [nu, nv, nh] = [6, 2, 2];
  const jit = (i, j, k, q) => (roll(`${key}${i}:${j}:${k}${q}`) - 0.5) * 0.13;
  const p = (i, j, k) => {
    // верх чуть уже низа, углы скруглены
    const edge = 1 - 0.1 * (k / nh);
    return [
      (i / nu - 0.5) * w * (j === 0 || j === nv ? 0.985 : 1) + (i === 0 || i === nu ? jit(i, j, k, 'x') * 0.4 : 0),
      (k / nh) * h + (k === nh ? jit(i, j, k, 'h') : 0),
      (j / nv - 0.5) * d * edge + (k ? jit(i, j, k, 'y') * 0.7 : 0),
    ];
  };
  const face = (a, b, c, e, out, id, dark) => {
    const color = LEAF[Math.floor(roll(id) * LEAF.length)].map((v) => v * dark);
    quad(t, a, b, c, e, out, color);
  };
  for (let i = 0; i < nu; i++) {
    for (const [j, s] of [
      [0, -1],
      [nv, 1],
    ])
      for (let k = 0; k < nh; k++) face(p(i, j, k), p(i + 1, j, k), p(i + 1, j, k + 1), p(i, j, k + 1), [0, 0.35, s], `${key}s${i}${j}${k}`, k ? 0.95 : 0.7);
    for (let j = 0; j < nv; j++) face(p(i, j, nh), p(i + 1, j, nh), p(i + 1, j + 1, nh), p(i, j + 1, nh), [0, 1, 0], `${key}t${i}${j}`, 1.25);
  }
  for (const [i, s] of [
    [0, -1],
    [nu, 1],
  ])
    for (let j = 0; j < nv; j++)
      for (let k = 0; k < nh; k++) face(p(i, j, k), p(i, j + 1, k), p(i, j + 1, k + 1), p(i, j, k + 1), [s, 0.2, 0], `${key}e${i}${j}${k}`, k ? 0.95 : 0.7);
}

/** Куртина цветов: кустики-пирамидки с яркой макушкой. inner(x, y) — где растут. */
function blooms(t, w, d, step, base, inner, key) {
  for (let x = -w / 2; x <= w / 2; x += step) {
    for (let y = -d / 2; y <= d / 2; y += step) {
      const id = `${key}${x.toFixed(2)}:${y.toFixed(2)}`;
      const [cx, cy] = [x + (roll(`${id}x`) - 0.5) * step * 0.7, y + (roll(`${id}y`) - 0.5) * step * 0.7];
      if (!inner(cx, cy)) continue;
      const r = step * (0.42 + roll(`${id}r`) * 0.2);
      const h = base + 0.16 + roll(`${id}h`) * 0.14;
      const green = LEAF[Math.floor(roll(`${id}g`) * LEAF.length)];
      // полосами одного цвета, как на городских клумбах
      const bloom = FLOWERS[Math.floor((Math.hypot(cx / w, cy / d) * 7 + (roll(`${id}c`) < 0.12 ? 2 : 0)) % FLOWERS.length)];
      const q = (k, rr, hh) => [cx + Math.cos((k * 2 * Math.PI) / 3 + x * 9) * rr, hh, cy + Math.sin((k * 2 * Math.PI) / 3 + x * 9) * rr];
      for (let k = 0; k < 3; k++) {
        const out = [q(k + 0.5, 1, 0)[0] - cx, 0.6, q(k + 0.5, 1, 0)[2] - cy];
        facet(t, q(k, r, base), q(k + 1, r, base), [cx, h, cy], out, green);
      }
      const top = (k) => q(k + 0.5, r * 0.85, h - 0.035);
      for (let k = 0; k < 3; k++)
        facet(
          t,
          top(k),
          top(k + 1),
          [cx, h + 0.035, cy],
          [0, 1, 0],
          bloom.map((c) => c * (0.8 + k * 0.12)),
        );
    }
  }
}

/** Рекламный рисунок: крупные пятна, буквы — полосками. */
function poster(t, w, h0, h1, y, face, key) {
  const c = [
    ['#e8edf0', '#c8342c', '#25476f'],
    ['#f2c230', '#1f3a5f', '#ffffff'],
    ['#1d7a5a', '#f4f1e6', '#f2c230'],
  ][key].map((v) => rgb(v));
  const H = h1 - h0;
  plate(t, -w / 2, w / 2, h0, h1, y, c[0], face);
  const z = y + face * 0.012;
  plate(t, -w * 0.46, -w * 0.12, h0 + H * 0.12, h0 + H * 0.88, z, c[1], face);
  for (const [k, l] of [
    [0.74, 0.5],
    [0.58, 0.42],
    [0.42, 0.3],
    [0.2, 0.46],
  ])
    plate(t, -w * 0.04, w * (l - 0.04), h0 + H * k, h0 + H * (k + 0.09), z, k === 0.2 ? c[1] : c[2], face);
}

/** Мусорный бак на колёсах. */
function container(t, x, y, color, open) {
  block(t, x, y, 1.12, 0.86, 0, 0.14, 1.1, color, true);
  block(
    t,
    x,
    y,
    1.2,
    0.94,
    0,
    1.0,
    1.08,
    color.map((c) => c * 0.8),
    true,
  );
  if (open) quad(t, [x - 0.56, 1.1, y - 0.4], [x + 0.56, 1.1, y - 0.4], [x + 0.56, 1.46, y - 0.6], [x - 0.56, 1.46, y - 0.6], [0, 0.6, 1], DARK);
  else block(t, x, y, 1.16, 0.9, 0, 1.09, 1.16, DARK, true);
  for (const s of [-0.45, 0.45]) block(t, x + s, y + 0.3, 0.08, 0.16, 0, 0, 0.16, DARK);
}

export const PROPS = {
  /** Дорожный фонарь с консолью. */
  lamp(t) {
    lathe(
      t,
      0,
      0,
      [
        [0.14, 0],
        [0.13, 0.8],
        [0.08, 0.85],
        [0.05, 6.9],
      ],
      STEEL,
      6,
    );
    arm(t, 6.85, 1.15, 1);
  },
  /** Двойной фонарь разделительной полосы. */
  lampTwin(t) {
    lathe(
      t,
      0,
      0,
      [
        [0.16, 0],
        [0.15, 0.9],
        [0.09, 0.95],
        [0.055, 8],
      ],
      STEEL,
      6,
    );
    for (const s of [-1, 1]) arm(t, 7.9, 1.3, s);
  },
  /** Парковый шар. */
  lampBall(t) {
    lathe(
      t,
      0,
      0,
      [
        [0.13, 0],
        [0.13, 0.25],
        [0.05, 0.4],
        [0.04, 2.9],
        [0.12, 2.94],
        [0.12, 3],
      ],
      IRON,
      7,
    );
  },
  /** Чугунный фонарь с двумя плафонами. */
  lampRetro(t) {
    lathe(
      t,
      0,
      0,
      [
        [0.17, 0],
        [0.17, 0.12],
        [0.1, 0.25],
        [0.12, 0.7],
        [0.05, 0.85],
        [0.04, 3.3],
        [0.07, 3.35],
        [0.02, 3.65],
      ],
      IRON,
      7,
    );
    for (const s of [-1, 1]) {
      sweep(
        t,
        [
          [0, 2.95, 0],
          [s * 0.22, 2.85, 0],
          [s * 0.42, 2.95, 0],
          [s * 0.45, 3.1, 0],
        ],
        () => [0.035, 0.035],
        IRON,
      );
      lathe(
        t,
        s * 0.45,
        0,
        [
          [0.05, 3.08],
          [0.1, 3.13],
          [0.1, 3.15],
        ],
        IRON,
        6,
      );
      lathe(
        t,
        s * 0.45,
        0,
        [
          [0.18, 3.46],
          [0.11, 3.58],
          [0.01, 3.68],
        ],
        IRON,
        6,
      );
    }
  },
  /** Светофор на своей стойке; у пешеходов — нижний. */
  light(t) {
    lathe(
      t,
      0,
      0,
      [
        [0.09, 0],
        [0.09, 0.5],
        [0.055, 0.55],
        [0.055, 3.4],
      ],
      STEEL,
      6,
    );
    block(t, 0, 0.14, 0.3, 0.2, 0, 2.45, 3.35, DARK, true);
    for (const h of [3.18, 2.9, 2.62]) quad(t, [-0.13, h + 0.12, 0.24], [0.13, h + 0.12, 0.24], [0.1, h + 0.13, 0.4], [-0.1, h + 0.13, 0.4], [0, 1, 0], DARK);
    for (const h of [3.18, 2.9, 2.62])
      quad(t, [-0.13, h + 0.115, 0.24], [0.13, h + 0.115, 0.24], [0.1, h + 0.125, 0.4], [-0.1, h + 0.125, 0.4], [0, -1, 0], DARK);
  },
  /** Светофор на вылете над проезжей частью (дорога — в сторону −x). */
  lightArm(t) {
    lathe(
      t,
      0,
      0,
      [
        [0.16, 0],
        [0.15, 1],
        [0.09, 1.05],
        [0.08, 5.9],
      ],
      STEEL,
      7,
    );
    sweep(
      t,
      [
        [0, 5.5, 0],
        [-1.2, 5.8, 0],
        [-4.2, 5.95, 0],
      ],
      () => [0.1, 0.1],
      STEEL,
    );
    for (const [x, h] of [
      [-4, 4.95],
      [0, 2.45],
    ]) {
      block(t, x, 0.17, 0.32, 0.2, 0, h, h + 0.92, DARK, true);
      for (const k of [0.17, 0.45, 0.73])
        quad(t, [x - 0.13, h + k + 0.12, 0.27], [x + 0.13, h + k + 0.12, 0.27], [x + 0.1, h + k + 0.13, 0.44], [x - 0.1, h + k + 0.13, 0.44], [0, 1, 0], DARK);
    }
    // белый экран вокруг верхнего светофора
    plate(t, -4.32, -3.68, 4.82, 6, 0.06, rgb('#e6e8e8'));
    plate(t, -4.32, -3.68, 4.82, 6, 0.055, rgb('#6d7276'), -1);
  },
  /** «Главная дорога». */
  signMain: (t) =>
    sign(
      t,
      [
        [0.42, '#f2f2ee'],
        [0.34, '#f0b429'],
      ],
      4,
    ),
  /** «Уступите дорогу»: треугольник вершиной вниз. */
  signYield: (t) =>
    sign(
      t,
      [
        [0.46, '#c3262b'],
        [0.29, '#f5f5f2'],
      ],
      3,
      -Math.PI / 2,
    ),
  /** Ограничение скорости. */
  signSpeed(t) {
    sign(
      t,
      [
        [0.35, '#c3262b'],
        [0.27, '#f5f5f2'],
      ],
      14,
    );
    for (const x of [-0.09, 0.09])
      for (const [h0, h1] of [
        [2.6, 2.63],
        [2.37, 2.4],
      ])
        plate(t, x - 0.06, x + 0.06, h0, h1, 0.075, DARK);
    for (const x of [-0.14, -0.04, 0.04, 0.14]) plate(t, x - 0.015, x + 0.015, 2.38, 2.62, 0.075, DARK);
  },
  /** «Пешеходный переход»: синий квадрат, белый треугольник, человечек. */
  signCross(t) {
    signPost(t);
    plate(t, -0.36, 0.36, 2.14, 2.86, 0.035, rgb('#8d9296'), -1);
    plate(t, -0.36, 0.36, 2.14, 2.86, 0.045, rgb('#1f5fae'));
    facet(t, [-0.29, 2.22, 0.057], [0.29, 2.22, 0.057], [0, 2.78, 0.057], [0, 0, 1], rgb('#f4f5f3'));
    facet(t, [-0.1, 2.27, 0.069], [0.12, 2.27, 0.069], [0.01, 2.52, 0.069], [0, 0, 1], DARK);
    disc(t, 0.01, 2.56, 0.069, 0.035, DARK, 6);
  },
  bin(t) {
    drum(t, 0, 0, 0.2, 0.23, 0.08, 0.7, rgb('#4b5a52'), 9);
    lathe(
      t,
      0,
      0,
      [
        [0.235, 0.62],
        [0.24, 0.72],
        [0.17, 0.72],
      ],
      IRON,
      9,
    );
    for (const s of [-1, 1]) block(t, s * 0.24, 0, 0.035, 0.05, 0, 0, 0.8, IRON);
  },
  /** Лавка: гнутые чугунные бока и рейки. */
  bench(t) {
    for (const x of [-0.72, 0.72]) {
      block(t, x, 0.18, 0.05, 0.06, 0, 0, 0.42, IRON);
      block(t, x, -0.16, 0.05, 0.06, 0, 0, 0.42, IRON);
      beam(t, [x, 0.42, 0.24], [x, 0.42, -0.2], 0.05, 0.05, IRON);
      beam(t, [x, 0.42, -0.19], [x, 0.86, -0.27], 0.05, 0.05, IRON);
      beam(t, [x, 0.42, 0.22], [x, 0.62, 0.22], 0.04, 0.04, IRON);
      beam(t, [x, 0.62, 0.24], [x, 0.62, -0.22], 0.05, 0.04, IRON);
    }
    for (let k = 0; k < 4; k++) block(t, 0, 0.18 - k * 0.11, 1.68, 0.09, 0, 0.445, 0.48, WOOD, k === 0 || k === 3);
    for (let k = 0; k < 3; k++) beam(t, [-0.84, 0.57 + k * 0.12, -0.19 - k * 0.022], [0.84, 0.57 + k * 0.12, -0.19 - k * 0.022], 0.03, 0.09, WOOD);
  },
  /** Киоск: прилавок под навесом, витрина, вывеска. */
  kiosk(t) {
    block(t, 0, -0.1, 2.9, 1.8, 0, 0, 0.12, STONE);
    block(t, 0, -0.1, 2.8, 1.7, 0, 0.12, 1, WHITE);
    block(t, 0, -0.1, 2.72, 1.62, 0, 1, 2.2, GLASS);
    for (const x of [-1.36, -0.45, 0.45, 1.36]) block(t, x, 0.72, 0.07, 0.07, 0, 1, 2.2, WHITE);
    for (const x of [-1.36, 1.36]) block(t, x, -0.9, 0.07, 0.07, 0, 1, 2.2, WHITE);
    block(t, 0, -0.935, 2.8, 0.03, 0, 0.12, 2.2, WHITE);
    block(t, 0, -0.05, 3, 2, 0, 2.2, 2.62, WHITE, true);
    plate(t, -1.3, 1.3, 2.27, 2.55, 0.962, rgb('#c8342c'));
    for (let k = 0; k < 6; k++) plate(t, -0.9 + k * 0.3, -0.72 + k * 0.3, 2.33, 2.49, 0.975, rgb('#f7f4ea'));
    quad(t, [-1.4, 2.2, 0.9], [1.4, 2.2, 0.9], [1.4, 1.95, 1.18], [-1.4, 1.95, 1.18], [0, 1, 0.8], rgb('#c8342c'));
    quad(t, [-1.4, 2.19, 0.9], [1.4, 2.19, 0.9], [1.4, 1.94, 1.18], [-1.4, 1.94, 1.18], [0, -1, -0.8], rgb('#8a2a26'));
    block(t, -0.9, 0.86, 0.9, 0.24, 0, 0.98, 1.03, WOOD, true);
    // товар на полках за стеклом
    for (let k = 0; k < 9; k++)
      block(
        t,
        -1.15 + k * 0.285,
        0.722,
        0.2,
        0.01,
        0,
        1.08 + (k % 3) * 0.05,
        1.42 + (k % 2) * 0.12,
        FLOWERS[k % 6].map((c) => c * 0.7),
      );
  },
  /** Ларёк: рифлёный контейнер с окошком и ставней. */
  booth(t) {
    block(t, 0, -0.1, 2.4, 1.6, 0, 0.08, 2.35, WHITE);
    for (let k = 0; k < 8; k++) block(t, -1.05 + k * 0.3, -0.915, 0.08, 0.04, 0, 0.1, 2.3, WHITE);
    plate(t, -0.95, 0.35, 1.05, 1.85, 0.715, GLASS);
    plate(t, 0.55, 1.1, 0.12, 2.05, 0.715, rgb('#8b9196'));
    quad(t, [-1.0, 1.9, 0.72], [0.4, 1.9, 0.72], [0.4, 2.2, 1.2], [-1.0, 2.2, 1.2], [0, 1, -0.6], WHITE);
    quad(t, [-1.0, 1.89, 0.72], [0.4, 1.89, 0.72], [0.4, 2.19, 1.2], [-1.0, 2.19, 1.2], [0, -1, 0.6], STEEL);
    block(t, -0.3, 0.8, 1.4, 0.24, 0, 0.98, 1.03, WOOD, true);
    block(t, 0, -0.1, 2.5, 1.7, 0, 2.35, 2.43, STEEL, true);
  },
  /** Рекламный щит 6 × 3 м на ноге, рисунок с двух сторон. */
  billboard(t) {
    block(t, 0, 0, 1.2, 0.7, 0, 0, 0.35, STONE);
    drum(t, 0, 0, 0.17, 0.15, 0.35, 4.6, STEEL, 8);
    block(t, 0, 0, 6.2, 0.34, 0, 4.5, 7.7, rgb('#d9dcdc'), true);
    poster(t, 6, 4.6, 7.6, 0.178, 1, 0);
    poster(t, 6, 4.6, 7.6, -0.178, -1, 1);
    for (const y of [0.4, -0.4]) beam(t, [-2.8, 4.45, y], [2.8, 4.45, y], 0.06, 0.05, STEEL);
  },
  /** Ситилайт: светящийся плакат в раме. */
  citylight(t) {
    block(t, 0, 0, 1.36, 0.24, 0, 0, 0.5, DARK);
    block(t, 0, 0, 1.36, 0.2, 0, 0.5, 2.6, STEEL, true);
  },
  hydrant(t) {
    const red = rgb('#b8322a');
    lathe(
      t,
      0,
      0,
      [
        [0.15, 0],
        [0.15, 0.06],
        [0.1, 0.08],
        [0.1, 0.56],
        [0.13, 0.58],
        [0.12, 0.66],
        [0.04, 0.76],
        [0.01, 0.78],
      ],
      red,
      8,
    );
    for (const s of [-1, 1]) rod(t, [0, 0.42, 0], [s * 0.18, 0.42, 0], 0.045, red, 6);
    rod(t, [0, 0.4, 0], [0, 0.4, 0.19], 0.06, rgb('#d8b23a'), 6);
  },
  /** Столб линии 0,4 кВ: бетонная стойка с подкосом, траверса, изоляторы. Провода — wireTris. */
  pole(t) {
    beam(t, [0, 0, 0], [0, 8.4, 0], 0.2, 0.2, POST, 0.14, 0.14);
    beam(t, [-0.75, 7.95, 0], [0.75, 7.95, 0], 0.07, 0.07, STEEL);
    for (const x of WIRES) drum(t, x, 0, 0.035, 0.05, 7.98, 8.12, rgb('#e6e3da'), 5);
  },
  /** Тот же столб с фонарём. */
  poleLamp(t) {
    PROPS.pole(t);
    sweep(
      t,
      [
        [0, 6.3, 0.08],
        [0, 6.75, 0.5],
        [0, 6.85, 1.2],
      ],
      () => [0.05, 0.05],
      STEEL,
    );
    block(t, 0, 1.35, 0.2, 0.42, 0, 6.83, 6.93, STEEL, true);
  },
  /** Площадка с баками за оградой. */
  dumpster(t) {
    block(t, 0, 0, 4.3, 1.6, 0, 0, 0.06, STONE);
    const [green, blue] = [rgb('#3f6f4d'), rgb('#3b6187')];
    container(t, -1.35, 0.1, green, true);
    container(t, 0, 0.1, green, false);
    container(t, 1.35, 0.1, blue, false);
    block(t, 0, -0.76, 4.3, 0.05, 0, 0.06, 1.45, rgb('#8d9a8c'));
    for (const s of [-1, 1]) block(t, s * 2.13, -0.1, 0.05, 1.3, 0, 0.06, 1.45, rgb('#8d9a8c'));
  },
  /** Велопарковка: пять дуг и два велосипеда. */
  rack(t) {
    for (let k = 0; k < 5; k++) {
      const x = -1 + k * 0.5;
      for (const [a, b] of [
        [
          [x, 0, -0.3],
          [x, 0.7, -0.22],
        ],
        [
          [x, 0.7, -0.22],
          [x, 0.7, 0.22],
        ],
        [
          [x, 0.7, 0.22],
          [x, 0, 0.3],
        ],
      ])
        rod(t, a, b, 0.024, STEEL, 5);
    }
    for (const [x, c] of [
      [-0.88, '#b8322a'],
      [0.62, '#2f6fae'],
    ]) {
      const paint = rgb(c);
      for (const y of [-0.5, 0.52])
        for (let k = 0; k < 8; k++) {
          const p = (i) => [x, 0.33 + Math.sin((i * Math.PI) / 4) * 0.31, y + Math.cos((i * Math.PI) / 4) * 0.31];
          beam(t, p(k), p(k + 1), 0.03, 0.03, DARK);
        }
      for (const [a, b] of [
        [
          [0.33, -0.5],
          [0.72, -0.12],
        ],
        [
          [0.33, -0.5],
          [0.34, 0],
        ],
        [
          [0.34, 0],
          [0.76, -0.14],
        ],
        [
          [0.34, 0],
          [0.8, 0.4],
        ],
        [
          [0.72, -0.12],
          [0.76, 0.4],
        ],
        [
          [0.33, 0.52],
          [0.95, 0.38],
        ],
      ])
        rod(t, [x, a[0], a[1]], [x, b[0], b[1]], 0.018, paint, 4);
      block(t, x, -0.16, 0.12, 0.24, 0, 0.84, 0.9, DARK, true);
      rod(t, [x - 0.24, 0.98, 0.38], [x + 0.24, 0.98, 0.38], 0.014, DARK, 4);
    }
  },
  /** Клумба в камне: овал с цветами кольцами. */
  flowerbed(t) {
    const n = 14;
    const p = (i, k, h) => [Math.cos((i / n) * 2 * Math.PI) * 1.75 * k, h, Math.sin((i / n) * 2 * Math.PI) * 1.05 * k];
    for (let i = 0; i < n; i++) {
      const a = ((i + 0.5) / n) * 2 * Math.PI;
      const out = [Math.cos(a), 0, Math.sin(a)];
      quad(t, p(i, 1, 0), p(i + 1, 1, 0), p(i + 1, 1, 0.22), p(i, 1, 0.22), out, STONE);
      quad(t, p(i, 1, 0.22), p(i + 1, 1, 0.22), p(i + 1, 0.92, 0.22), p(i, 0.92, 0.22), [0, 1, 0], STONE);
      facet(t, [0, 0.24, 0], p(i, 0.92, 0.17), p(i + 1, 0.92, 0.17), [0, 1, 0], rgb('#54452f'));
    }
    blooms(t, 3.1, 1.9, 0.3, 0.18, (x, y) => (x / 1.55) ** 2 + (y / 0.92) ** 2 < 1, 'кл');
  },
  /** Цветочница у входа. */
  planter(t) {
    block(t, 0, 0, 1.05, 0.46, 0, 0, 0.42, STONE);
    block(
      t,
      0,
      0,
      1.12,
      0.53,
      0,
      0.42,
      0.48,
      STONE.map((c) => c * 1.15),
      true,
    );
    blooms(t, 0.9, 0.3, 0.19, 0.46, () => true, 'цв');
  },
  hedge: (t) => shrub(t, 2.5, 0.72, 0.95, 'из'),
  bollard(t) {
    lathe(
      t,
      0,
      0,
      [
        [0.09, 0],
        [0.09, 0.62],
        [0.075, 0.66],
        [0.09, 0.7],
        [0.08, 0.8],
        [0.01, 0.85],
      ],
      IRON,
      7,
    );
    lathe(
      t,
      0,
      0,
      [
        [0.093, 0.5],
        [0.093, 0.58],
      ],
      rgb('#e9e7dd'),
      7,
    );
  },
  fountain(t) {
    const stone = rgb('#c4bdaf');
    const water = rgb('#7fb0c9');
    lathe(
      t,
      0,
      0,
      [
        [2.95, 0],
        [2.95, 0.12],
        [2.8, 0.16],
        [2.8, 0.5],
        [2.92, 0.55],
        [2.9, 0.62],
        [2.5, 0.62],
        [2.5, 0.38],
      ],
      stone,
      20,
    );
    lathe(
      t,
      0,
      0,
      [
        [2.5, 0.46],
        [0.01, 0.46],
      ],
      water,
      20,
    );
    lathe(
      t,
      0,
      0,
      [
        [0.5, 0.4],
        [0.42, 0.6],
        [0.16, 0.75],
        [0.14, 1.05],
        [0.35, 1.18],
        [1.05, 1.36],
        [1.08, 1.42],
        [0.9, 1.4],
      ],
      stone,
      14,
    );
    lathe(
      t,
      0,
      0,
      [
        [0.92, 1.385],
        [0.01, 1.385],
      ],
      water,
      14,
    );
    // струи: чаша льётся через край, вверх — столбик воды
    const spray = rgb('#dcebf2');
    lathe(
      t,
      0,
      0,
      [
        [0.06, 1.38],
        [0.045, 1.9],
        [0.12, 2.05],
        [0.01, 2.1],
      ],
      spray,
      6,
    );
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * 2 * Math.PI;
      const at = (r, h) => [Math.cos(a) * r, h, Math.sin(a) * r];
      sweep(t, [at(2.3, 0.45), at(2, 1.05), at(1.6, 1.25), at(1.25, 1.05), at(1.15, 0.6)], (i) => [0.03 + i * 0.012, 0.03 + i * 0.012], spray);
    }
  },
};

/** Где на траверсе висят провода, м от столба. */
export const WIRES = [-0.65, -0.25, 0.25, 0.65];

/** Круглая линза светофора: x, высота, насколько вперёд. */
const lens = (t, x, h, y, color) => disc(t, x, h, y, 0.1, rgb(color), 8);
const signal = (t, x, h, y, go) => {
  lens(t, x, h + 0.73, y, go ? '#5a1f1b' : '#ff4a36');
  lens(t, x, h + 0.45, y, '#5e4a16');
  lens(t, x, h + 0.17, y, go ? '#3ff08a' : '#1c4a30');
};

/** Светящиеся части. Плафоны — белые: их цвет даёт материал; светофор, витрина и плакат — своими цветами. */
export const PROP_GLOW = {
  lamp: (t) => armGlow(t, 6.85, 1.15, 1),
  lampTwin: (t) => [-1, 1].forEach((s) => armGlow(t, 7.9, 1.3, s)),
  lampBall: (t) =>
    blob(
      t,
      [0, 3.2, 0],
      [
        [0.21, 0, 0],
        [0, 0.21, 0],
        [0, 0, 0.21],
      ],
      WHITE,
      10,
    ),
  lampRetro: (t) =>
    [-1, 1].forEach((s) =>
      lathe(
        t,
        s * 0.45,
        0,
        [
          [0.1, 3.15],
          [0.17, 3.46],
        ],
        WHITE,
        6,
      ),
    ),
  poleLamp: (t) => block(t, 0, 1.37, 0.16, 0.34, 0, 6.79, 6.83, WHITE, true),
  light: (t) => signal(t, 0, 2.45, 0.25, false),
  lightArm: (t) => {
    signal(t, -4, 4.95, 0.28, true);
    signal(t, 0, 2.45, 0.28, true);
  },
  citylight(t) {
    poster(t, 1.2, 0.6, 2.5, 0.108, 1, 2);
    poster(t, 1.2, 0.6, 2.5, -0.108, -1, 0);
  },
};
/** Какие части светят лампой (только ночью), а какие видны и днём. */
export const LAMPS = {
  lamp: [[0, 1.4, 8]],
  lampTwin: [
    [0, 1.6, 9],
    [0, -1.6, 9],
  ],
  lampBall: [[0, 0, 5]],
  lampRetro: [[0, 0, 5.5]],
  poleLamp: [[0, 1.4, 7]],
};

const WIRE = 0.028; // м: толще настоящего, иначе вдали провод мерцал бы
const SAG = 0.55; // м: провисание посередине пролёта

/** Провода между столбами: { a, b } — места столбов, h(x, y) — высота под ними. */
export function wireTris(spans, h) {
  const t = new Tris();
  const color = rgb('#23262a');
  for (const { a, b } of spans) {
    const L = Math.hypot(b.x - a.x, b.y - a.y);
    const [ux, uy] = [(b.x - a.x) / L, (b.y - a.y) / L];
    const [ha, hb] = [h(a.x, a.y) + 8.12, h(b.x, b.y) + 8.12];
    for (const o of WIRES) {
      const p = (k) => [a.x - uy * o + (b.x - a.x) * k, ha + (hb - ha) * k - 4 * SAG * k * (1 - k), a.y + ux * o + (b.y - a.y) * k];
      for (let i = 0; i < 6; i++) {
        const [q, r] = [p(i / 6), p((i + 1) / 6)];
        const up = ([x, y, z], d) => [x, y + d, z];
        const out = ([x, y, z], d) => [x - uy * d, y, z + ux * d];
        for (const s of [1, -1]) quad(t, up(q, -WIRE / 2), up(r, -WIRE / 2), up(r, WIRE / 2), up(q, WIRE / 2), [-uy * s, 0, ux * s], color);
        quad(t, out(q, -WIRE / 2), out(r, -WIRE / 2), out(r, WIRE / 2), out(q, WIRE / 2), [0, -1, 0], color);
      }
    }
  }
  return t;
}

export const ARYK = 0.42; // м: ширина лотка
const RIM = 0.07;

/** Арык — бетонный лоток вдоль улицы: два борта, на дне — вода. */
export function arykTris(list, h) {
  const t = new Tris();
  const [concrete, side, water] = [rgb('#b3aea2'), rgb('#8d887c'), rgb('#54635c')];
  for (const { a, b } of list) {
    const L = Math.hypot(b.x - a.x, b.y - a.y);
    const [nx, ny] = [-(b.y - a.y) / L, (b.x - a.x) / L];
    const [ha, hb] = [h(a.x, a.y), h(b.x, b.y)];
    const P = (o, up) => [
      [a.x + nx * o, ha + up, a.y + ny * o],
      [b.x + nx * o, hb + up, b.y + ny * o],
    ];
    const strip = ([p0, q0], [p1, q1], out, color) => quad(t, p0, q0, q1, p1, out, color);
    for (const s of [1, -1]) {
      const [o0, o1] = [(ARYK / 2) * s, (ARYK / 2 - RIM) * s];
      strip(P(o0, 0.1), P(o1, 0.1), [0, 1, 0], concrete);
      strip(P(o0, -0.1), P(o0, 0.1), [nx * s, 0, ny * s], concrete);
      strip(P(o1, 0.03), P(o1, 0.1), [-nx * s, 0, -ny * s], side);
    }
    strip(P(-ARYK / 2 + RIM, 0.035), P(ARYK / 2 - RIM, 0.035), [0, 1, 0], water);
    // торцы: лоток прерывается у проездов
    for (const [k, dir] of [
      [0, -1],
      [1, 1],
    ])
      quad(
        t,
        P(-ARYK / 2, -0.1)[k],
        P(ARYK / 2, -0.1)[k],
        P(ARYK / 2, 0.1)[k],
        P(-ARYK / 2, 0.1)[k],
        [(dir * (b.x - a.x)) / L, 0, (dir * (b.y - a.y)) / L],
        concrete,
      );
  }
  return t;
}
