/**
 * Формы деревьев города: вблизи — ствол с ветвями и крона из карточек листвы (leaves.js), вдали — неровная
 * гладкая крона с тенью по вершинам. Все породы рисуются одним материалом: рисунки листьев лежат на одном листе,
 * кора — на его белом поле. Высота и радиус формы — как у обычного дерева породы, экземпляр их растягивает.
 */
import * as THREE from 'three';
import { SPECIES } from '../../geometry/cityFlora.js';
import { Tris, block, rgb } from '../../geometry/cityTris.js';
import { lathe, rod } from '../../geometry/landmark/shapes.js';
import { coniferGeometry, crownGeometry, drawLeaves, drawNeedles } from '../leaves.js';
import { rng } from '../random.js';

/** Высота образца, м: на нём настоящий размер листьев и веток. */
export const SAMPLE_H = { elm: 13, oak: 14, poplar: 18, birch: 13, chestnut: 12, spruce: 13, thuja: 5, bush: 2.2 };
/** Клетка листа рисунков у породы; последняя — белая, для коры. */
const CELL = { elm: 0, oak: 1, poplar: 2, birch: 3, chestnut: 4, spruce: 5, thuja: 6, bush: 0 };
const [COLS, ROWS, BARK] = [4, 2, 7];
const EDGE = 0.012; // край клетки не берём: вдали соседние рисунки смешались бы

const BARKS = {
  elm: '#6f6353',
  oak: '#5f5548',
  poplar: '#7d786a',
  birch: '#dedbd2',
  chestnut: '#6a5a4b',
  spruce: '#5d4a3b',
  thuja: '#6b4f3c',
  bush: '#6a5a45',
};
const LIME = rgb('#d9d8d2'); // побелка — примета здешних улиц

const cellUv = (cell, u, v) => [((cell % COLS) + EDGE + u * (1 - 2 * EDGE)) / COLS, (Math.floor(cell / COLS) + EDGE + v * (1 - 2 * EDGE)) / ROWS];

/** Резной лист дуба или лапа каштана: из долек вокруг жилки. */
function drawLobed(g, S, r, n, len, lobes) {
  for (let i = 0; i < n; i++) {
    const a = r() * Math.PI * 2;
    const d = Math.sqrt(r()) * S * 0.39;
    const L = S * (len + r() * 0.03);
    const v = 0.48 + 0.42 * (i / n) + r() * 0.1;
    g.save();
    g.translate(S / 2 + Math.cos(a) * d, S / 2 + Math.sin(a) * d);
    g.rotate(a + (r() - 0.5) * 2);
    g.fillStyle = `rgb(${[v, v, v].map((c) => Math.round(Math.min(1, c) * 255)).join()})`;
    for (const [x, turn, l, w] of lobes) {
      g.save();
      g.translate(x * L, 0);
      g.rotate(turn);
      g.beginPath();
      g.ellipse(l * L * 0.5, 0, l * L * 0.5, w * L, 0, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }
    g.restore();
  }
}
const OAK = [
  [-0.9, 0, 1.9, 0.2],
  ...[-0.45, 0.05, 0.5].flatMap((x) => [
    [x, 0.9, 0.62, 0.17],
    [x, -0.9, 0.62, 0.17],
  ]),
];
const PALM = [-1.7, -1, -0.45, 0.1, 0.65, 1.2, 1.8].map((a, i) => [0, a, 1.25 - Math.abs(i - 3) * 0.13, 0.17]);

let sheet = null;
/** Лист с рисунками веточек. В node (тесты) его нет. */
export function leafSheet() {
  if (sheet || typeof document === 'undefined') return sheet;
  const S = 512;
  const [w, h] = [S * COLS, S * ROWS];
  const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h });
  const g = canvas.getContext('2d', { willReadFrequently: true });
  const draw = [
    (r) => drawLeaves(g, S, r, { n: 190, len: 0.034, fat: 0.95 }),
    (r) => drawLobed(g, S, r, 95, 0.05, OAK),
    (r) => drawLeaves(g, S, r, { n: 210, len: 0.028, fat: 1.3 }),
    (r) => drawLeaves(g, S, r, { n: 170, len: 0.024, fat: 1.1 }),
    (r) => drawLobed(g, S, r, 46, 0.075, PALM),
    (r) => drawNeedles(g, S, r),
    (r) => drawLeaves(g, S, r, { n: 260, len: 0.05, fat: 0.3 }),
  ];
  draw.forEach((paint, i) => {
    g.save();
    g.beginPath();
    g.rect((i % COLS) * S, Math.floor(i / COLS) * S, S, S);
    g.clip();
    g.translate((i % COLS) * S, Math.floor(i / COLS) * S);
    paint(rng(41 + i * 77));
    g.restore();
  });
  g.fillStyle = '#ffffff';
  g.fillRect((BARK % COLS) * S, Math.floor(BARK / COLS) * S, S, S);
  const { data } = g.getImageData(0, 0, w, h);
  // просветы — того же серого, что листья: иначе вдали по краям кайма
  for (let i = 0; i < data.length; i += 4) if (data[i + 3] < 8) data[i] = data[i + 1] = data[i + 2] = 172;
  canvas.width = canvas.height = 1;
  sheet = new THREE.DataTexture(new Uint8Array(data.buffer), w, h);
  sheet.colorSpace = THREE.SRGBColorSpace;
  sheet.generateMipmaps = true;
  sheet.minFilter = THREE.LinearMipmapLinearFilter;
  sheet.magFilter = THREE.LinearFilter;
  sheet.anisotropy = 4;
  sheet.needsUpdate = true;
  return sheet;
}

/**
 * Части дерева в одну геометрию. leaf — 0 у коры, 0,5…1 у листвы: она берёт оттенок дерева и качается на ветру,
 * а число — очередь карточки: вдали они исчезают по одной, и подмену дальней кроной не видно.
 */
class Parts {
  constructor() {
    for (const k of ['position', 'normal', 'uv', 'color', 'leaf']) this[k] = [];
  }

  wood(t) {
    const [u, v] = cellUv(BARK, 0.5, 0.5);
    this.position.push(...t.pos);
    this.normal.push(...t.nor);
    this.color.push(...t.col);
    for (let i = 0; i < t.pos.length / 3; i++) {
      this.uv.push(u, v);
      this.leaf.push(0);
    }
  }

  cards(g, cell) {
    const { position, normal, uv, color } = g.attributes;
    for (let i = 0; i < position.count; i++) {
      this.position.push(position.getX(i), position.getY(i), position.getZ(i));
      this.normal.push(normal.getX(i), normal.getY(i), normal.getZ(i));
      this.color.push(color.getX(i), color.getY(i), color.getZ(i));
      this.uv.push(...cellUv(cell, uv.getX(i), uv.getY(i)));
      this.leaf.push(0.5 + (((Math.floor(i / 6) * 0.618) % 1) + 0.001) * 0.499);
    }
    g.dispose();
  }

  geometry() {
    const g = new THREE.BufferGeometry();
    for (const [k, n] of [
      ['position', 3],
      ['normal', 3],
      ['uv', 2],
      ['color', 3],
      ['leaf', 1],
    ])
      g.setAttribute(k, new THREE.Float32BufferAttribute(this[k], n));
    return g;
  }
}

/** Ствол по точкам [x, высота, y, радиус]; снизу — побелка. */
function trunk(t, pts, color, lime) {
  for (let i = 0; i + 1 < pts.length; i++) {
    const [a, b] = [pts[i], pts[i + 1]];
    rod(t, a.slice(0, 3), b.slice(0, 3), a[3], b[1] <= lime ? LIME : color, i > 1 ? 5 : 7, b[3]);
  }
}

/** Лиственное дерево: ствол делится на ветви, на концах — комки листвы. */
function broadleaf(kind, form) {
  const s = SPECIES[kind];
  const H = SAMPLE_H[kind];
  const R = H * s.wide;
  const r = rng(kind.length * 131 + kind.charCodeAt(1) * 7 + form * 977);
  const out = new Parts();
  const wood = new Tris();
  const bark = rgb(BARKS[kind]);
  const low = H * s.low;
  const lean = [(r() - 0.5) * 0.5, (r() - 0.5) * 0.5];
  const fork = low + H * (kind === 'birch' ? 0.42 : 0.12);
  const thick = H * (kind === 'birch' ? 0.011 : 0.016);
  trunk(
    wood,
    [
      [0, -0.6, 0, thick * 1.5],
      [0, 1.1, 0, thick * 1.12],
      [lean[0] * 0.4, low, lean[1] * 0.4, thick],
      [lean[0], fork, lean[1], thick * 0.8],
    ],
    bark,
    kind === 'birch' ? 0 : 1.1,
  );
  if (kind === 'birch') {
    // чёрные отметины на белой коре
    for (let i = 0; i < 6; i++) {
      const y = 0.5 + i * 0.55 + r() * 0.3;
      const a = r() * 6.3;
      const q = thick * 1.12;
      rod(
        wood,
        [Math.cos(a) * q * 0.5, y, Math.sin(a) * q * 0.5],
        [Math.cos(a) * q * 0.55, y + 0.07 + r() * 0.08, Math.sin(a) * q * 0.55],
        q * 0.62,
        rgb('#35322e'),
        4,
      );
    }
  }
  const blobs = [];
  const n = { elm: 7, oak: 7, birch: 6, chestnut: 6 }[kind];
  for (let i = 0; i < n; i++) {
    const a = i * 2.4 + form * 1.3 + r() * 0.7;
    const up = (i + 0.3) / n; // нижние ветви — в стороны, верхние — вверх
    const reach = R * (0.6 - up * up * 0.42) * (0.85 + r() * 0.3);
    const size = R * (kind === 'birch' ? 0.42 : 0.5) * (0.85 + r() * 0.3) * (1 - up * 0.12);
    const y = low + size * 0.75 + (H - low - size * 1.6) * (up * 0.95 + r() * 0.05);
    const p = [lean[0] + Math.cos(a) * reach, y, lean[1] + Math.sin(a) * reach];
    blobs.push({ x: p[0], y: p[1], z: p[2], r: size, sy: kind === 'birch' ? 1.25 : 0.86 });
    const from = [lean[0] * (0.6 + up * 0.4), low + (fork - low) * Math.min(1, 0.35 + up), lean[1] * (0.6 + up * 0.4)];
    const mid = [0, 1, 2].map((k) => from[k] + (p[k] - from[k]) * 0.5 + (k === 1 ? -0.05 * H * (1 - up) : 0));
    rod(wood, from, mid, thick * 0.55, bark, 4, thick * 0.36);
    rod(wood, mid, p, thick * 0.36, bark, 4, thick * 0.1);
  }
  out.wood(wood);
  const [size, count] = { elm: [1.75, 40], oak: [1.9, 40], birch: [1.45, 38], chestnut: [1.9, 40] }[kind];
  out.cards(crownGeometry(blobs, { R: R * 1.04, y0: low * 0.92, y1: H }, { size, count, seed: form * 3.1 + kind.length }), CELL[kind]);
  return out.geometry();
}

/** Узкие кроны: тополь, туя; куст — почти шар у земли. */
function column(kind, form) {
  const s = SPECIES[kind];
  const H = SAMPLE_H[kind];
  const R = H * s.wide;
  const r = rng(kind.length * 57 + form * 313);
  const out = new Parts();
  const low = H * s.low;
  const wood = new Tris();
  const bark = rgb(BARKS[kind]);
  const blobs = [];
  if (kind === 'bush') {
    for (let i = 0; i < 5; i++) {
      const a = i * 1.26 + r() * 0.5;
      const q = i ? R * 0.42 : 0;
      blobs.push({ x: Math.cos(a) * q, y: H * (i ? 0.42 + r() * 0.12 : 0.6), z: Math.sin(a) * q, r: R * 0.52, sy: 0.7 });
      rod(wood, [0, -0.2, 0], [Math.cos(a) * q, H * 0.5, Math.sin(a) * q], 0.04, bark, 4, 0.015);
    }
  } else {
    trunk(
      wood,
      [
        [0, -0.6, 0, H * 0.017],
        [0, Math.min(1.1, low + 0.4), 0, H * 0.013],
        [0, H * 0.55, 0, H * 0.008],
      ],
      bark,
      kind === 'poplar' ? 1.1 : 0,
    );
    const n = 7;
    for (let i = 0; i < n; i++) {
      const k = i / (n - 1);
      // веретено: шире всего на трети высоты; туя — широкая снизу
      const w = kind === 'thuja' ? 1 - k * 0.72 : Math.sin(Math.PI * (0.2 + k * 0.68)) ** 0.8;
      const a = r() * 6.3;
      const step = (H - low) / n;
      blobs.push({
        x: Math.cos(a) * R * 0.1,
        y: low + step * (i + 0.5),
        z: Math.sin(a) * R * 0.1,
        r: R * 0.86 * w * (0.92 + r() * 0.16),
        sy: (step * 0.78) / (R * 0.86 * w),
      });
    }
  }
  out.wood(wood);
  const [size, count] = { poplar: [1.35, 34], thuja: [0.62, 26], bush: [0.75, 26] }[kind];
  out.cards(crownGeometry(blobs, { R: R * 1.03, y0: Math.max(0.02, low * 0.9), y1: H }, { size, count, seed: form * 2.3 + kind.length }), CELL[kind]);
  return out.geometry();
}

function spruce(form) {
  const H = SAMPLE_H.spruce;
  const wood = new Tris();
  trunk(
    wood,
    [
      [0, -0.6, 0, 0.24],
      [0, 1, 0, 0.19],
      [0, H * 0.8, 0, 0.05],
    ],
    rgb(BARKS.spruce),
    0,
  );
  const out = new Parts();
  out.wood(wood);
  out.cards(coniferGeometry(H * SPECIES.spruce.wide, H, { seed: form * 1.7 + 0.4, tiers: 23, boughs: 12, bottom: 0.08 }), CELL.spruce);
  return out.geometry();
}

/** Дерево вблизи: высотой SAMPLE_H, радиус кроны — SPECIES.wide от высоты. */
export const nearTree = (kind, form) =>
  kind === 'spruce' ? spruce(form) : kind === 'poplar' || kind === 'thuja' || kind === 'bush' ? column(kind, form) : broadleaf(kind, form);

/** Стриженая изгородь 2,5 × 0,7 м вблизи: тёмная середина и веточки по граням (вдали — коробка из cityStreetProps). */
export function hedgeGeometry() {
  const out = new Parts();
  const core = new Tris();
  block(core, 0, 0, 2.44, 0.56, 0, 0, 0.84, rgb('#2f4520'));
  out.wood(core);
  const r = rng(512);
  const [pos, nor, uv, col] = [[], [], [], []];
  /** Веточка на грани: o — точка, n — наружу, a и b — оси грани. */
  const card = (o, n, a, b) => {
    const s = 0.24 + r() * 0.07;
    const turn = r() * Math.PI * 2;
    const [c, q] = [Math.cos(turn) * s, Math.sin(turn) * s];
    const lift = (r() - 0.35) * 0.5; // веточка чуть отогнута от грани
    const u = [0, 1, 2].map((k) => a[k] * c + b[k] * q + n[k] * s * lift);
    const v = [0, 1, 2].map((k) => b[k] * c - a[k] * q);
    const shade = (0.3 + 0.32 * (o[1] / 0.95) + (n[1] > 0 ? 0.16 : 0)) * (0.8 + r() * 0.4);
    for (const [i, j] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, -1],
      [1, 1],
      [-1, 1],
    ]) {
      pos.push(...[0, 1, 2].map((k) => o[k] + u[k] * i + v[k] * j));
      nor.push(n[0] * 0.9, 0.43 + n[1] * 0.57, n[2] * 0.9);
      uv.push((i + 1) / 2, (j + 1) / 2);
      col.push(shade * 0.5, shade * 0.68, shade * 0.24);
    }
  };
  const jit = () => (r() - 0.5) * 0.1;
  for (let i = 0; i < 9; i++) {
    const x = -1.12 + i * 0.28;
    for (const y of [-0.17, 0.17]) card([x + jit(), 0.87 + jit() * 0.4, y + jit()], [0, 1, 0], [1, 0, 0], [0, 0, 1]);
    for (const s of [-1, 1]) for (const h of [0.2, 0.46, 0.72]) card([x + jit(), h + jit(), s * 0.29], [0, 0, s], [1, 0, 0], [0, 1, 0]);
  }
  for (const s of [-1, 1]) for (const y of [-0.15, 0.15]) for (const h of [0.25, 0.62]) card([s * 1.22, h + jit(), y], [s, 0, 0], [0, 0, 1], [0, 1, 0]);
  const g = new THREE.BufferGeometry();
  for (const [k, list, n] of [
    ['position', pos, 3],
    ['normal', nor, 3],
    ['uv', uv, 2],
    ['color', col, 3],
  ])
    g.setAttribute(k, new THREE.Float32BufferAttribute(list, n));
  out.cards(g, CELL.elm);
  return out.geometry();
}

/** Дальняя форма: высота и радиус — по 1; крона — помятый гладкий шар, веретено или конус, под ней ствол. */
export function farTree(shape) {
  const out = new Parts();
  const low = { round: 0.2, column: 0.06, cone: 0.06 }[shape];
  const wood = new Tris();
  lathe(
    wood,
    0,
    0,
    [
      [0.06, -0.05],
      [0.045, low + 0.12],
    ],
    rgb('#756a5b'),
    5,
  );
  const r = rng(shape.length * 991);
  const waves = Array.from({ length: 5 }, () => [r() * 6.3, r() * 6.3, 2 + r() * 2.5, 2 + r() * 3]);
  const point = (v) => {
    const bump = waves.reduce((n, [a, b, k, m]) => n + Math.sin(Math.atan2(v.z, v.x) * Math.round(k) + a) * Math.cos(v.y * m + b), 0);
    const k = (v.y + 1) / 2;
    const w =
      shape === 'cone'
        ? (1 - k) ** 0.85 + 0.03
        : shape === 'column'
          ? Math.sin(Math.PI * (0.12 + k * 0.86)) ** 0.75
          : Math.sqrt(Math.max(0, 1 - v.y * v.y)) * (1.06 - k * 0.12);
    const q = Math.hypot(v.x, v.z) || 1;
    const wide = w * (0.93 + bump * (shape === 'round' ? 0.065 : 0.035));
    return new THREE.Vector3(
      (v.x / q) * wide * (q > 1e-6 ? 1 : 0),
      low + (1 - low) * Math.min(1, k * (1 + bump * 0.008)),
      (v.z / q) * wide * (q > 1e-6 ? 1 : 0),
    );
  };
  const [seg, rings] = shape === 'round' ? [9, 6] : [7, 6];
  const at = (i, j) => {
    const b = (j / rings - 0.5) * Math.PI;
    const a = ((i % seg) / seg + (j % 2) * (0.5 / seg)) * Math.PI * 2;
    return new THREE.Vector3(Math.cos(b) * Math.cos(a), Math.sin(b), Math.cos(b) * Math.sin(a));
  };
  const n = new THREE.Vector3();
  const [u, v] = cellUv(BARK, 0.5, 0.5);
  const put = (p) => {
    const q = point(p);
    // нормаль — между «от середины» и «от ствола»: крона светится как одна масса
    n.set(q.x, (q.y - low - (1 - low) * 0.42) * (shape === 'round' ? 1.5 : 0.7) + (shape === 'cone' ? 0.25 : 0), q.z).normalize();
    out.position.push(q.x, q.y, q.z);
    out.normal.push(n.x, n.y, n.z);
    const up = (q.y - low) / (1 - low);
    const shade = 0.5 + 0.42 * up + 0.06 * Math.sin(Math.atan2(p.z, p.x) * 3 + p.y * 5);
    out.color.push(shade * (1 + up * 0.05), shade, shade * (1 - up * 0.08));
    out.uv.push(u, v);
    out.leaf.push(1);
  };
  for (let j = 0; j < rings; j++) {
    for (let i = 0; i < seg; i++) {
      const o = j % 2;
      const [a, b, c, d] = [at(i, j), at(i + 1, j), at(i + o, j + 1), at(i + 1 + o, j + 1)];
      // соседние кольца сдвинуты на полшага: грани — треугольники, а не полосы
      for (const [k, t] of [
        [a, c, b],
        [b, c, d],
      ].entries())
        if (!(j === 0 && k === 0) && !(j === rings - 1 && k === 1)) t.forEach(put);
    }
  }
  out.wood(wood);
  return out.geometry();
}
