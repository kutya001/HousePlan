/**
 * Подробные модели интерьера: кухня и техника, санузел, кабинет, прихожая,
 * свет, зеркала и предметы на стенах. Подключаются к общему набору в buildItems.js.
 * Локальная система: X — ширина, Y — вверх, Z — глубина; «спинка» (стена) на −Z.
 */
import * as THREE from 'three';
import { box as plainBox, cylinder } from '../meshUtils.js';
import { beam } from './railing.js';
import { WOOD, DARK, WHITE, METAL, LINEN, STONE, box, cushion, sphere, legs, zcyl, xcyl, lathe, tube, disc, lighten, darken } from './itemParts.js';

const STEEL = '#c3c8cd';
const BLACK = '#1e1f22';
const SCREEN = '#0b0d10';
const MIRROR = '#dfe7ea';
const WATER = '#bfe0ee';
const BOOKS = ['#7a4e3a', '#3f5d7a', '#b49a5a', '#5b7a54', '#8a3e3e'];

/** Материал предметов по их основному цвету (дополняет ITEM_KIND). */
export const INTERIOR_KIND = {
  floor_lamp: 'metal',
  pouf: 'fabric',
  picture: 'wood',
  mirror: 'wood',
  wall_shelf: 'wood',
  tv_wall: 'plastic',
  console_table: 'wood',
  wall_clock: 'lacquer',
  aquarium: 'wood',
  dressing_table: 'wood',
  bunk_bed: 'wood',
  blanket_box: 'wood',
  coat_rack: 'wood',
  shoe_cabinet: 'wood',
  hall_bench: 'wood',
  dishwasher: 'lacquer',
  oven_column: 'lacquer',
  range_hood: 'metal',
  microwave: 'metal',
  bar_stool: 'fabric',
  bidet: 'ceramic',
  bath_cabinet: 'lacquer',
  laundry_basket: 'linen',
  chandelier: 'metal',
  pendant_light: 'metal',
};

/** Четыре точки у углов прямоугольника. */
function corners(w, d, inset, fn) {
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) fn(sx * (w / 2 - inset), sz * (d / 2 - inset), sx, sz);
}

/** Фасад ящика или дверцы с тонкой ручкой сверху. */
function front(add, w, h, x, y, z, color, { handle = true, vertical = 0 } = {}) {
  add(box(w - 0.006, h - 0.006, 0.018, x, y + 0.003, z - 0.009), color);
  if (vertical) add(box(0.012, Math.min(0.3, h * 0.4), 0.016, x + vertical * (w / 2 - 0.045), y + h * 0.5, z + 0.006), METAL);
  else if (handle) add(box(Math.min(0.24, w * 0.4), 0.012, 0.016, x, y + h - 0.05, z + 0.006), METAL);
}

/** Смеситель: основание, изогнутый излив и рычаг. z0 — у стены, излив смотрит на +Z. */
function faucet(add, x, y, z0, rise = 0.24, reach = 0.17) {
  add(cylinder(0.022, 0.03, x, y, z0, 14), METAL, { kind: 'chrome' });
  add(tube([[x, y + 0.02, z0], [x, y + rise * 0.75, z0], [x, y + rise, z0 + reach * 0.4], [x, y + rise * 0.86, z0 + reach]], 0.011, 12, 8), METAL, { kind: 'chrome' });
  add(box(0.012, 0.012, 0.07, x + 0.03, y + 0.05, z0 + 0.02), METAL, { kind: 'chrome' });
}

/** Прямоугольная рамка лицом на +Z. */
function frame(add, w, h, t, depth, y, z, color, opts) {
  add(box(w, t, depth, 0, y, z), color, opts);
  add(box(w, t, depth, 0, y + h - t, z), color, opts);
  for (const sx of [-1, 1]) add(box(t, h - 2 * t, depth, sx * (w / 2 - t / 2), y + t, z), color, opts);
}

/** Настоящая ниша чаши: четыре борта и дно, а не пятно на столешнице. */
function basin(add, w, d, depth, x, yTop, z, color, opts = { kind: 'chrome' }) {
  const t = 0.012;
  add(box(w, 0.006, d, x, yTop - depth, z), color, opts);
  for (const s of [-1, 1]) {
    add(box(w, depth, t, x, yTop - depth, z + s * (d / 2 - t / 2)), color, opts);
    add(box(t, depth, d - 2 * t, x + s * (w / 2 - t / 2), yTop - depth, z), color, opts);
  }
  add(cylinder(0.025, 0.004, x, yTop - depth + 0.006, z, 14), DARK);
}

/** Столешница с вырезом под чашу cw × cd: четыре куска вокруг. */
function topWithHole(add, w, d, t, y, cw, cd, cz, color, opts) {
  const fd = d / 2 - (cz + cd / 2);
  const back = cz - cd / 2 + d / 2;
  add(plainBox(w, t, back, 0, y, -d / 2 + back / 2), color, opts);
  add(plainBox(w, t, fd, 0, y, d / 2 - fd / 2), color, opts);
  for (const s of [-1, 1]) add(plainBox((w - cw) / 2, t, cd, s * (cw / 2 + (w - cw) / 4), y, cz), color, opts);
}

/** Кухонная база: корпус, цоколь, фасады модулей с ручками и (не для мойки) каменная столешница. */
export function counter(add, w, d, h, c, { top = true, bodyH = h - 0.14 } = {}) {
  add(box(w, bodyH, d - 0.06, 0, 0.1, -0.03), c);
  add(box(w, 0.1, d - 0.12, 0, 0, -0.06), DARK);
  if (top) add(box(w, 0.04, d, 0, h - 0.04, 0, 0.006), STONE);
  const n = Math.max(1, Math.round(w / 0.6));
  const fw = w / n;
  for (let i = 0; i < n; i++) front(add, fw, h - 0.17, -w / 2 + fw * (i + 0.5), 0.11, d / 2 - 0.018, lighten(c, 0.05));
}

/** Круглый унитаз или биде: чаша — тело вращения, вытянутое по глубине. */
function bowl(add, w, d, h, z, color) {
  const g = lathe(
    [
      [0.3, 0],
      [0.28, 0.12 * h],
      [0.32, 0.45 * h],
      [0.47, 0.85 * h],
      [0.5, h],
      [0.4, h],
      [0.36, h * 0.75],
      [0.12, h * 0.45],
      [0, h * 0.44],
    ],
    0,
    0,
    0,
    24,
  );
  g.scale(w, 1, d);
  g.translate(0, 0, z);
  add(g, color, { kind: 'ceramic' });
}

/** Кольцо сиденья над чашей. */
function seatRing(add, w, d, y, z, color) {
  const g = lathe([[0.34, 0], [0.5, 0], [0.5, 0.02], [0.34, 0.02], [0.34, 0]], 0, 0, 0, 24);
  g.scale(w, 1, d);
  g.translate(0, y, z);
  add(g, color);
}

/** Ряд книг на полке: простые бруски, толщина и высота чередуются. */
function books(add, x0, x1, y, z, depth, start = 0, tall = 0.24) {
  let k = start;
  for (let x = x0; x < x1 - 0.05; k++) {
    const bw = 0.024 + ((k * 13) % 5) * 0.007;
    add(plainBox(bw, tall * (0.78 + ((k * 7) % 4) * 0.07), depth, x + bw / 2, y, z), BOOKS[k % BOOKS.length]);
    x += bw + 0.003;
  }
}

export const INTERIOR = {
  // ── Гостиная ──
  sofa_corner(add, w, d, h, c) {
    // длинная часть вдоль стены и оттоманка по −X: основание, спинки, подлокотник, отдельные подушки
    const dep = Math.min(0.95, d * 0.6, w * 0.45);
    const legH = 0.06;
    const back = 0.18;
    const arm = 0.16;
    const soft = lighten(c, 0.08);
    corners(w, dep, 0.07, (x, z) => add(cylinder(0.022, legH, x, 0, z - d / 2 + dep / 2, 10, 0.016), WOOD));
    for (const x of [-w / 2 + 0.07, -w / 2 + dep - 0.07]) add(cylinder(0.022, legH, x, 0, d / 2 - 0.07, 10, 0.016), WOOD);
    add(box(w, 0.18, dep, 0, legH, -d / 2 + dep / 2, 0.03), c);
    add(box(dep, 0.18, d - dep + 0.02, -w / 2 + dep / 2, legH, dep / 2 - 0.01, 0.03), c);
    add(cushion(w, h - legH, back, 0, legH, -d / 2 + back / 2), c);
    add(cushion(back, h - legH, d - back, -w / 2 + back / 2, legH, back / 2), c);
    add(cushion(arm, h * 0.66 - legH, dep, w / 2 - arm / 2, legH, -d / 2 + dep / 2), c);
    const x0 = -w / 2 + dep + 0.01;
    const inner = w / 2 - arm - x0;
    const n = Math.max(1, Math.round(inner / 0.75));
    const cw = (inner - 0.015 * (n - 1)) / n;
    const sy = legH + 0.18;
    for (let i = 0; i < n; i++) {
      const x = x0 + cw / 2 + i * (cw + 0.015);
      add(cushion(cw, 0.16, dep - back - 0.02, x, sy, -d / 2 + back + (dep - back) / 2), soft);
      add(cushion(cw, Math.max(0.2, h * 0.42), 0.14, x, sy + 0.16, -d / 2 + back + 0.07), soft);
    }
    add(cushion(dep - back - 0.01, 0.16, d - back - 0.03, -w / 2 + back + (dep - back) / 2, sy, back / 2), soft);
    for (const [z, len] of [[-d / 2 + back + (d - back) * 0.28, (d - back) * 0.5], [-d / 2 + back + (d - back) * 0.77, (d - back) * 0.42]])
      add(cushion(0.14, Math.max(0.2, h * 0.42), len, -w / 2 + back + 0.07, sy + 0.16, z), soft);
  },
  fireplace(add, w, d, h, c) {
    // портал с настоящей топкой: боковины, перемычка, под, поленья и полка
    const ow = w * 0.55;
    const oh = h * 0.5;
    const y0 = h * 0.12;
    const side = (w - ow) / 2;
    for (const s of [-1, 1]) add(box(side, h, d, s * (w / 2 - side / 2), 0, 0), c);
    add(box(ow, h - y0 - oh, d, 0, y0 + oh, 0), c);
    add(box(ow, y0, d, 0, 0, 0), c);
    add(plainBox(ow, oh, 0.04, 0, y0, -d / 2 + 0.05), '#2a2420');
    for (const s of [-1, 1]) add(plainBox(0.02, oh, d - 0.12, s * (ow / 2 - 0.01), y0, 0), '#2a2420');
    frame(add, ow + 0.08, oh + 0.04, 0.04, 0.02, y0 - 0.02, d / 2 + 0.005, darken(c));
    for (const [y, z, len] of [[0.02, 0.02, 0.7], [0.02, -0.09, 0.62], [0.1, -0.03, 0.55]]) add(xcyl(0.045, ow * len, 0, y0 + y + 0.045, z, 10), '#6b4a32');
    for (const x of [-0.2, 0.2]) add(box(0.02, 0.05, d * 0.5, x * ow, y0, -0.02), BLACK);
    add(box(w + 0.1, 0.05, d + 0.08, 0, h, 0.02), lighten(c));
    add(box(w + 0.04, 0.03, d + 0.04, 0, h - 0.03, 0.01), lighten(c, 0.12));
  },
  tv_wall(add, w, d, h, c) {
    add(box(w * 0.4, h * 0.4, d * 0.5, 0, h * 0.3, -d * 0.25), BLACK);
    add(box(w, h, d * 0.5, 0, 0, d * 0.2, 0.006), c);
    add(plainBox(w - 0.02, h - 0.025, 0.002, 0, 0.015, d * 0.45 + 0.001), SCREEN, { kind: 'screen' });
  },
  picture(add, w, d, h, c) {
    frame(add, w, h, 0.03, d, 0, 0, c);
    // паспарту и простой пейзаж из полос: небо, холмы, поле
    add(plainBox(w - 0.05, h - 0.05, 0.006, 0, 0.025, -d / 2 + 0.008), '#f4f1ea', { kind: 'linen' });
    const m = Math.min(w, h) * 0.12 + 0.02;
    const iw = w - 2 * m;
    const ih = h - 2 * m;
    const z = -d / 2 + 0.013;
    const bands = [['#8f9a6a', 0.3], ['#5f7f78', 0.18], ['#e2b98a', 0.17], ['#a9c3cf', 0.35]];
    let y = m;
    for (const [col, k] of bands) {
      add(plainBox(iw, ih * k, 0.004, 0, y, z), col);
      y += ih * k;
    }
    add(zcyl(Math.min(iw, ih) * 0.09, 0.005, iw * 0.22, m + ih * 0.72, z + 0.001, 18), '#f3dca2');
  },
  mirror(add, w, d, h, c) {
    frame(add, w, h, 0.035, d, 0, 0, c);
    add(plainBox(w - 0.06, h - 0.06, 0.006, 0, 0.03, -d / 2 + 0.015), MIRROR, { kind: 'mirror' });
  },
  wall_clock(add, w, d, h, c) {
    const r = Math.min(w, h) / 2;
    add(zcyl(r, d * 0.7, 0, h / 2, -d * 0.15, 32), c);
    add(zcyl(r * 0.9, 0.004, 0, h / 2, d * 0.2 + 0.002, 32), '#fbfaf6');
    const z = d * 0.2 + 0.006;
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI) / 6;
      const len = i % 3 ? 0.06 : 0.12;
      const p = (k) => ({ x: Math.sin(a) * r * k, y: h / 2 + Math.cos(a) * r * k, z });
      add(beam(p(0.82), p(0.82 - len), 0.004, r * 0.03), DARK);
    }
    // десять минут одиннадцатого
    for (const [a, len, t] of [[-0.95, 0.48, 0.05], [1.05, 0.7, 0.035]]) add(beam({ x: 0, y: h / 2, z: z + 0.004 }, { x: Math.sin(a) * r * len, y: h / 2 + Math.cos(a) * r * len, z: z + 0.004 }, 0.004, r * t), DARK);
    add(zcyl(r * 0.05, 0.012, 0, h / 2, z + 0.004, 12), DARK);
  },
  wall_shelf(add, w, d, h, c) {
    add(box(w, 0.03, d, 0, 0, 0), c);
    for (const s of [-1, 1]) add(box(0.02, 0.08, d * 0.7, s * (w / 2 - 0.12), -0.08, -d * 0.15), DARK);
    const tall = Math.max(0.08, h - 0.04);
    books(add, -w / 2 + 0.04, -w / 2 + w * 0.42, 0.03, 0, d * 0.7, 1, Math.min(0.24, tall));
    add(lathe([[0.03, 0], [0.05, 0.03], [0.045, 0.09], [0.02, 0.13], [0.03, 0.15]], w * 0.12, 0.03, 0, 16), '#c9785a', { kind: 'ceramic' });
    add(cylinder(0.05, 0.08, w / 2 - 0.12, 0.03, 0, 14, 0.06), WHITE, { kind: 'ceramic' });
    add(sphere(0.075, w / 2 - 0.12, 0.17, 0, 0.9, 1), '#5e8f4e', { kind: 'leaf' });
  },
  console_table(add, w, d, h, c) {
    add(box(w, 0.035, d, 0, h - 0.035, 0, 0.01), c);
    add(box(w - 0.08, 0.1, d - 0.05, 0, h - 0.135, -0.005), c);
    for (const s of [-1, 1]) front(add, (w - 0.1) / 2, 0.09, (s * (w - 0.1)) / 4, h - 0.13, d / 2 - 0.012, lighten(c, 0.06), { handle: false });
    for (const s of [-1, 1]) add(sphere(0.01, (s * (w - 0.1)) / 4, h - 0.085, d / 2 - 0.004, 1, 1), METAL);
    legs(add, w, d, h - 0.035, 0.016, 0.045, DARK);
    add(box(w - 0.1, 0.02, d - 0.06, 0, 0.14, 0), c);
    add(lathe([[0.04, 0], [0.07, 0.05], [0.06, 0.14], [0.025, 0.2], [0.035, 0.23]], -w * 0.3, h, 0, 18), '#5d7c86', { kind: 'ceramic' });
  },
  floor_lamp(add, w, d, h, c) {
    const r = Math.min(w, d) / 2;
    add(cylinder(r * 0.6, 0.025, 0, 0, 0, 24, r * 0.56), c);
    add(cylinder(0.011, h - 0.12, 0, 0.02, 0, 10), c);
    add(lathe([[r, 0], [r * 0.66, 0.28], [r * 0.64, 0.28], [r * 0.98, 0]], 0, h - 0.28, 0, 24), null, { glow: true });
    add(sphere(0.035, 0, h - 0.17, 0, 1.2, 1), null, { glow: true });
  },
  pouf(add, w, d, h, c) {
    const g = lathe([[0, 0], [0.42, 0], [0.49, 0.06], [0.5, 0.5], [0.49, 0.88], [0.42, 0.98], [0, 1]], 0, 0, 0, 28);
    g.scale(w, h, d);
    add(g, c);
    add(disc(0.03, 0.03, 0.008, 0, h - 0.002, 0, 12), darken(c), { kind: 'fabric' });
    const seam = lathe([[0.503, 0.86], [0.508, 0.875], [0.5, 0.89]], 0, 0, 0, 28);
    seam.scale(w, h, d);
    add(seam, darken(c), { kind: 'fabric' });
  },
  aquarium(add, w, d, h, c) {
    const sy = h * 0.55;
    add(box(w, sy, d, 0, 0, 0), c);
    for (const s of [-1, 1]) front(add, w / 2, sy - 0.04, (s * w) / 4, 0.02, d / 2 + 0.004, lighten(c, 0.05), { vertical: -s });
    const t = h - sy;
    add(plainBox(w - 0.04, 0.05, d - 0.04, 0, sy, 0), '#d9c69a');
    add(plainBox(w - 0.04, t * 0.72, d - 0.04, 0, sy + 0.05, 0), '#7fc3d8', { opacity: 0.35 });
    for (const [x, k] of [[-0.32, 0.5], [-0.24, 0.36], [0.28, 0.55], [0.36, 0.4]]) add(cylinder(0.02, t * k, w * x, sy + 0.05, -0.02, 6, 0.004), '#4f8f4a', { kind: 'leaf' });
    for (const [x, y, z] of [[-0.05, 0.45, 0.05], [0.1, 0.55, -0.04], [0.18, 0.32, 0.03]]) {
      const f = sphere(0.022, 0, 0, 0, 0.8, 1);
      f.scale(1.7, 1, 0.6);
      f.translate(w * x, sy + t * y, d * z);
      add(f, '#e8743b');
    }
    add(box(w, t, d, 0, sy, 0), null, { glass: true });
    add(box(w, 0.04, d, 0, h - 0.04, 0), DARK);
  },

  // ── Спальня и кабинет ──
  crib(add, w, d, h, c) {
    const y0 = 0.25;
    corners(w, d, 0.02, (x, z) => add(box(0.04, h, 0.04, x, 0, z), c));
    add(box(w - 0.04, 0.03, d - 0.04, 0, y0, 0), c);
    add(cushion(w - 0.09, 0.1, d - 0.09, 0, y0 + 0.03, 0), LINEN);
    add(cushion(w * 0.6, 0.05, 0.22, 0, y0 + 0.12, -d / 2 + 0.2), WHITE, { kind: 'linen' });
    add(cushion(w - 0.12, 0.05, d * 0.5, 0, y0 + 0.11, d * 0.18), '#a9c3cf', { kind: 'fabric' });
    for (const y of [y0, h - 0.04]) {
      for (const s of [-1, 1]) {
        add(box(w - 0.08, 0.04, 0.03, 0, y, s * (d / 2 - 0.015)), c);
        add(box(0.03, 0.04, d - 0.08, s * (w / 2 - 0.015), y, 0), c);
      }
    }
    // рейки ограждения: шаг ≈ 8 см
    const bar = (x, z) => add(cylinder(0.008, h - y0 - 0.07, x, y0 + 0.04, z, 6), c);
    const nx = Math.max(2, Math.round(w / 0.09));
    const nz = Math.max(2, Math.round(d / 0.09));
    for (let i = 1; i < nx; i++) for (const s of [-1, 1]) bar(-w / 2 + (w * i) / nx, s * (d / 2 - 0.015));
    for (let i = 1; i < nz; i++) for (const s of [-1, 1]) bar(s * (w / 2 - 0.015), -d / 2 + (d * i) / nz);
  },
  desk(add, w, d, h, c) {
    // столешница, тумба с ящиками справа, металлическая опора слева; монитор, клавиатура, лампа
    add(box(w, 0.03, d, 0, h - 0.03, 0, 0.008), c);
    const cw = Math.min(0.4, w * 0.32);
    const cx = w / 2 - cw / 2 - 0.02;
    add(box(cw, h - 0.07, d - 0.06, cx, 0.04, -0.01), c);
    const fh = (h - 0.09) / 3;
    for (let i = 0; i < 3; i++) front(add, cw, fh, cx, 0.05 + i * fh, d / 2 - 0.022, lighten(c, 0.06));
    for (const s of [-1, 1]) add(box(0.035, h - 0.03, 0.035, -w / 2 + 0.05, 0, s * (d / 2 - 0.06)), DARK);
    add(box(0.035, 0.03, d - 0.12, -w / 2 + 0.05, 0.02, 0), DARK);
    add(box(w - cw - 0.06, 0.25, 0.015, -cw / 2, h - 0.3, -d / 2 + 0.04), c);
    const mx = -Math.min(0.12, w * 0.08);
    const mw = Math.min(0.62, w * 0.5);
    add(box(0.22, 0.012, 0.16, mx, h, -d / 2 + 0.14), DARK);
    add(box(0.035, 0.14, 0.02, mx, h + 0.01, -d / 2 + 0.12), DARK);
    add(box(mw, mw * 0.58, 0.022, mx, h + 0.1, -d / 2 + 0.14, 0.006), '#16181b');
    add(plainBox(mw - 0.016, mw * 0.58 - 0.02, 0.002, mx, h + 0.112, -d / 2 + 0.152), '#27455e', { kind: 'screen' });
    add(box(0.42, 0.014, 0.13, mx, h, d * 0.16, 0.004), '#2f3236');
    for (let i = 0; i < 4; i++) add(plainBox(0.39, 0.004, 0.02, mx, h + 0.013, d * 0.16 - 0.045 + i * 0.03), '#d5d8db');
    add(box(0.06, 0.024, 0.1, mx + 0.3, h, d * 0.17, 0.01), '#2f3236');
  },
  office_chair(add, w, d, h, c) {
    // пятилучевая крестовина на роликах, газлифт, мягкое сиденье, спинка и подлокотники
    const r = Math.min(w, d) / 2;
    for (let i = 0; i < 5; i++) {
      const a = (i * Math.PI * 2) / 5 + 0.3;
      const ex = Math.sin(a) * (r - 0.03);
      const ez = Math.cos(a) * (r - 0.03);
      add(beam({ x: 0, y: 0.1, z: 0 }, { x: ex, y: 0.07, z: ez }, 0.035, 0.025), DARK);
      add(sphere(0.028, ex, 0.03, ez, 1, 1), BLACK);
    }
    add(cylinder(0.03, 0.2, 0, 0.09, 0, 12), DARK);
    add(cylinder(0.018, 0.16, 0, 0.28, 0, 10), METAL, { kind: 'chrome' });
    add(box(0.2, 0.03, 0.2, 0, 0.42, 0.02), DARK);
    add(cushion(w * 0.84, 0.08, d * 0.8, 0, 0.44, 0.03), c);
    add(beam({ x: 0, y: 0.44, z: -d * 0.25 }, { x: 0, y: 0.62, z: -d / 2 + 0.045 }, 0.06, 0.02), DARK);
    const bh = Math.max(0.2, h - 0.6);
    add(cushion(w * 0.76, bh * 0.76, 0.06, 0, 0.58, -d / 2 + 0.08), c);
    add(cushion(w * 0.44, bh * 0.2, 0.055, 0, 0.58 + bh * 0.8, -d / 2 + 0.07), c);
    for (const s of [-1, 1]) {
      add(box(0.025, 0.2, 0.035, s * (w / 2 - 0.03), 0.47, 0.02), DARK);
      add(box(0.05, 0.022, d * 0.42, s * (w / 2 - 0.03), 0.67, 0.02, 0.008), BLACK);
    }
  },
  dressing_table(add, w, d, h, c) {
    // h — высота столешницы; круглое зеркало поднимается над ней
    add(box(w, 0.03, d, 0, h - 0.03, 0, 0.01), c);
    add(box(w - 0.04, 0.12, d - 0.03, 0, h - 0.15, -0.005), c);
    for (const s of [-1, 1]) {
      front(add, (w - 0.05) / 2, 0.11, (s * (w - 0.05)) / 4, h - 0.145, d / 2 - 0.006, lighten(c, 0.06), { handle: false });
      add(sphere(0.011, (s * (w - 0.05)) / 4, h - 0.09, d / 2 + 0.004, 1, 1), METAL);
    }
    corners(w, d, 0.05, (x, z) => add(cylinder(0.012, h - 0.15, x, 0, z, 10, 0.02), WOOD));
    const r = Math.min(0.34, w * 0.34);
    add(zcyl(r + 0.02, 0.02, 0, h + r + 0.06, -d / 2 + 0.03, 36), c);
    add(zcyl(r, 0.006, 0, h + r + 0.06, -d / 2 + 0.043, 36), MIRROR, { kind: 'mirror' });
    add(cylinder(0.02, 0.09, w * 0.34, h, 0, 12), '#d9a6a0', { kind: 'ceramic' });
    add(cylinder(0.028, 0.05, w * 0.27, h, 0.05, 12), '#e9dcc8', { kind: 'ceramic' });
    add(box(0.12, 0.05, 0.09, -w * 0.32, h, 0), WHITE);
  },
  bunk_bed(add, w, d, h, c) {
    // два яруса, борт сверху и лестница у ног
    const post = 0.06;
    corners(w, d, post / 2, (x, z) => add(box(post, h, post, x, 0, z), c));
    const tiers = [0.28, h * 0.62];
    const covers = ['#7f9bb0', '#c98f6a'];
    tiers.forEach((y, i) => {
      for (const s of [-1, 1]) {
        add(box(0.03, 0.14, d - 2 * post, s * (w / 2 - 0.03), y - 0.02, 0), c);
        add(box(w - 2 * post, i ? 0.3 : 0.42, 0.03, 0, y - 0.02, s * (d / 2 - 0.03)), c);
      }
      add(box(w - 0.1, 0.02, d - 0.1, 0, y, 0), c);
      add(cushion(w - 0.12, 0.14, d - 0.12, 0, y + 0.02, 0), LINEN);
      add(cushion(w * 0.66, 0.09, 0.32, 0, y + 0.15, -d / 2 + 0.26), WHITE, { kind: 'linen' });
      add(cushion(w - 0.1, 0.05, d * 0.58, 0, y + 0.14, d * 0.15), covers[i], { kind: 'fabric' });
    });
    // борт верхнего яруса — с разрывом у лестницы
    const ry = tiers[1] + 0.3;
    add(box(0.025, 0.06, d - 2 * post, -w / 2 + 0.03, ry, 0), c);
    add(box(0.025, 0.06, d * 0.66 - post, w / 2 - 0.03, ry, -d * 0.17 + post / 2), c);
    add(box(0.025, 0.34, 0.05, w / 2 - 0.03, tiers[1], d * 0.16), c);
    const lx = w / 2 - 0.012;
    for (const z of [d * 0.21, d / 2 - 0.09]) add(box(0.024, ry + 0.06, 0.04, lx, 0, z), c);
    for (let y = 0.25; y < tiers[1] + 0.05; y += 0.27) add(box(0.024, 0.03, d * 0.29 - 0.05, lx, y, d * 0.355 - 0.045), c);
  },
  blanket_box(add, w, d, h, c) {
    add(box(w, h - 0.13, d - 0.02, 0, 0.05, 0), c);
    corners(w, d, 0.05, (x, z) => add(box(0.05, 0.05, 0.05, x, 0, z), DARK));
    add(cushion(w, 0.09, d, 0, h - 0.09, 0), lighten(c, 0.35), { kind: 'fabric' });
    for (const s of [-1, 1]) add(box(0.12, 0.02, 0.012, s * w * 0.25, h * 0.5, d / 2 - 0.006), METAL);
  },

  // ── Прихожая ──
  coat_rack(add, w, d, h, c) {
    // настенная вешалка: щит с рейками, полка для шапок, крючки, пальто и шарф
    const n = Math.max(3, Math.round(w / 0.14));
    for (let i = 0; i < n; i++) add(box((w / n) * 0.86, h - 0.04, 0.02, -w / 2 + (w / n) * (i + 0.5), 0, -d / 2 + 0.01), c);
    add(box(w, 0.025, d, 0, h - 0.04, 0), c);
    const y = h * 0.78;
    const hooks = Math.max(2, Math.round(w / 0.2));
    for (let i = 0; i < hooks; i++) {
      const x = -w / 2 + (w / hooks) * (i + 0.5);
      add(zcyl(0.008, 0.07, x, y, -d / 2 + 0.055, 8), BLACK);
      add(sphere(0.014, x, y + 0.004, -d / 2 + 0.09, 1, 1), BLACK);
    }
    const coat = (x, len, col) => {
      const g = lathe([[0.42, 0], [0.5, 0.05], [0.42, 0.7], [0.34, 0.92], [0.08, 1]], 0, 0, 0, 18);
      g.scale(0.32, len, Math.min(0.2, d - 0.06));
      g.translate(x, y - len + 0.02, -d / 2 + 0.03 + Math.min(0.2, d - 0.06) / 2);
      add(g, col, { kind: 'fabric' });
    };
    coat(-w / 2 + (w / hooks) * 0.5 + 0.05, Math.min(h * 0.72, 0.95), '#4a5a6a');
    if (hooks > 2) coat(-w / 2 + (w / hooks) * 2.5, Math.min(h * 0.6, 0.75), '#a5694f');
  },
  shoe_cabinet(add, w, d, h, c) {
    // узкая обувница с откидными фасадами
    add(box(w, h - 0.06, d - 0.02, 0, 0.06, -0.01), c);
    corners(w, d, 0.04, (x, z) => add(box(0.03, 0.06, 0.03, x, 0, z), DARK));
    const rows = Math.max(1, Math.round(h / 0.42));
    const fh = (h - 0.1) / rows;
    for (let i = 0; i < rows; i++) front(add, w - 0.02, fh, 0, 0.07 + i * fh, d / 2 - 0.004, lighten(c, 0.06));
    add(lathe([[0.05, 0], [0.09, 0.03], [0.1, 0.045], [0.085, 0.04], [0, 0.015]], w * 0.25, h, 0, 20), '#8d9a86', { kind: 'ceramic' });
  },
  hall_bench(add, w, d, h, c) {
    corners(w, d, 0.04, (x, z) => add(box(0.04, h - 0.1, 0.04, x, 0, z), c));
    add(box(w, 0.04, d, 0, h - 0.12, 0), c);
    add(cushion(w - 0.02, 0.08, d - 0.02, 0, h - 0.08, 0), '#8f8576', { kind: 'fabric' });
    for (let i = 0; i < 4; i++) add(box(w - 0.06, 0.014, 0.03, 0, 0.14, -d / 2 + 0.07 + ((d - 0.14) * i) / 3), c);
    // пара обуви на нижней полке
    for (const s of [-1, 1]) {
      add(box(0.085, 0.05, 0.24, -w * 0.22 + s * 0.055, 0.154, 0, 0.02), '#5a4334');
      add(box(0.08, 0.05, 0.1, -w * 0.22 + s * 0.055, 0.195, -0.06, 0.02), '#5a4334');
    }
  },

  // ── Кухня ──
  kitchen_sink(add, w, d, h, c) {
    const cw = Math.min(0.56, w * 0.7);
    const cd = d * 0.62;
    const cz = 0.03;
    counter(add, w, d, h, c, { top: false, bodyH: h - 0.34 });
    // верх корпуса — только боковины и планка: внутри глубокая чаша
    for (const s of [-1, 1]) add(plainBox(0.02, 0.2, d - 0.06, s * (w / 2 - 0.01), h - 0.24, -0.03), c);
    topWithHole(add, w, d, 0.04, h - 0.04, cw, cd, cz, STONE);
    basin(add, cw, cd, 0.18, 0, h - 0.002, cz, STEEL);
    sinkRim(add, cw + 0.03, cd + 0.03, 0.02, h, cz);
    faucet(add, 0, h, -d / 2 + 0.07, 0.3, 0.2);
  },
  stove(add, w, d, h, c) {
    // духовка со стеклом и ручкой, ряд ручек, варочная панель с решётками, чайник
    add(box(w, h - 0.12, d - 0.03, 0, 0.08, -0.015), c);
    add(box(w - 0.04, 0.08, d - 0.08, 0, 0, -0.02), DARK);
    add(box(w, 0.03, d, 0, h - 0.04, 0, 0.006), BLACK);
    add(box(w - 0.03, h * 0.5, 0.02, 0, 0.12, d / 2 - 0.02), BLACK, { kind: 'screen' });
    add(box(w - 0.14, h * 0.3, 0.006, 0, 0.18, d / 2 - 0.008), '#3a2f28', { kind: 'screen' });
    add(xcyl(0.01, w - 0.14, 0, 0.12 + h * 0.5 - 0.05, d / 2 + 0.012, 10), METAL, { kind: 'chrome' });
    for (const s of [-1, 1]) add(zcyl(0.007, 0.03, s * (w / 2 - 0.08), 0.12 + h * 0.5 - 0.05, d / 2, 8), METAL);
    for (let i = 0; i < 5; i++) add(zcyl(0.017, 0.022, -w / 2 + (w / 5) * (i + 0.5), h - 0.11, d / 2 - 0.006, 14), BLACK);
    corners(w, d, 0, (x, z, sx, sz) => {
      const bx = (sx * w) / 4;
      const bz = (sz * d) / 4;
      add(cylinder(0.045, 0.012, bx, h - 0.012, bz, 18), '#3a3c40');
      add(box(0.17, 0.008, 0.01, bx, h, bz), BLACK);
      add(box(0.01, 0.008, 0.17, bx, h, bz), BLACK);
    });
    // чайник на дальней конфорке
    const kx = -w / 4;
    const kz = -d / 4;
    add(lathe([[0, 0], [0.08, 0], [0.09, 0.03], [0.075, 0.1], [0.04, 0.13], [0, 0.14]], kx, h + 0.008, kz, 20), '#b5483c', { kind: 'ceramic' });
    add(tube([[kx - 0.06, h + 0.11, kz], [kx, h + 0.21, kz], [kx + 0.06, h + 0.11, kz]], 0.007, 10, 6), BLACK);
    add(tube([[kx + 0.075, h + 0.06, kz], [kx + 0.11, h + 0.1, kz], [kx + 0.125, h + 0.13, kz]], 0.01, 6, 8), '#b5483c', { kind: 'ceramic' });
  },
  oven_column(add, w, d, h, c) {
    // пенал: ящик, встроенная духовка, микроволновка, верхняя дверца
    add(box(w, h - 0.1, d - 0.02, 0, 0.1, -0.01), c);
    add(box(w, 0.1, d - 0.08, 0, 0, -0.04), DARK);
    const z = d / 2 + 0.004;
    front(add, w, 0.55, 0, 0.11, z, lighten(c, 0.05));
    const oven = (y, hh) => {
      add(box(w - 0.02, hh, 0.02, 0, y, z - 0.008), BLACK, { kind: 'screen' });
      add(xcyl(0.009, w - 0.16, 0, y + hh - 0.12, z + 0.012, 10), METAL, { kind: 'chrome' });
      add(plainBox(0.1, 0.03, 0.003, 0, y + hh - 0.06, z + 0.003), '#6fd0c0');
    };
    oven(0.68, 0.58);
    if (h > 1.75) oven(1.28, 0.38);
    const y = h > 1.75 ? 1.68 : 1.28;
    if (h - y > 0.12) front(add, w, h - y, 0, y, z, lighten(c, 0.05), { vertical: -1 });
  },
  dishwasher(add, w, d, h, c) {
    add(box(w, h - 0.14, d - 0.04, 0, 0.1, -0.02), c);
    add(box(w - 0.02, 0.1, d - 0.1, 0, 0, -0.05), DARK);
    add(box(w, 0.04, d, 0, h - 0.04, 0, 0.006), STONE);
    add(box(w - 0.006, h - 0.27, 0.02, 0, 0.11, d / 2 - 0.014), lighten(c, 0.05));
    add(box(w - 0.006, 0.1, 0.02, 0, h - 0.15, d / 2 - 0.014), STEEL);
    add(xcyl(0.009, w * 0.7, 0, h - 0.2, d / 2 + 0.012, 10), METAL, { kind: 'chrome' });
    add(plainBox(0.09, 0.03, 0.003, w * 0.25, h - 0.115, d / 2 - 0.002), '#1c3b44', { kind: 'screen' });
  },
  range_hood(add, w, d, h, c) {
    // купол с кромкой и коробом до потолка
    add(box(w, 0.06, d, 0, 0, 0), c);
    const g = new THREE.CylinderGeometry(0.16 * Math.SQRT2, 0.5 * Math.SQRT2, 1, 4, 1);
    g.rotateY(Math.PI / 4);
    const dome = Math.min(0.24, h * 0.4);
    g.scale(w - 0.02, dome, d - 0.02);
    g.translate(0, 0.06 + dome / 2, 0);
    add(g.toNonIndexed(), c);
    add(box(w * 0.34, Math.max(0.05, h - 0.06 - dome), d * 0.34, 0, 0.06 + dome, -d * 0.04), c);
    for (const s of [-1, 1]) add(cylinder(0.03, 0.004, s * w * 0.28, -0.004, d * 0.2, 14), null, { glow: true });
    for (let i = -1; i <= 1; i++) add(zcyl(0.008, 0.008, i * 0.04, 0.03, d / 2 + 0.002, 10), BLACK);
  },
  microwave(add, w, d, h, c) {
    add(box(w, h - 0.012, d - 0.02, 0, 0.012, -0.01), c);
    corners(w, d, 0.05, (x, z) => add(cylinder(0.014, 0.012, x, 0, z, 8), BLACK));
    add(box(w * 0.72, h - 0.04, 0.014, -w * 0.13, 0.024, d / 2 - 0.012), BLACK, { kind: 'screen' });
    add(cylinder(0.006, h * 0.6, w * 0.25, h * 0.2, d / 2 + 0.004, 8), METAL, { kind: 'chrome' });
    add(plainBox(w * 0.17, 0.03, 0.002, w * 0.385, h * 0.75, d / 2 - 0.018), '#6fd0c0');
    for (const y of [0.25, 0.48]) add(zcyl(0.018, 0.016, w * 0.385, h * y, d / 2 - 0.012, 14), DARK);
  },
  fridge(add, w, d, h, c) {
    // две двери с уплотнителем между ними, длинные ручки, табло
    const split = h * 0.36;
    const z = d / 2 - 0.03;
    add(box(w, h - 0.04, d - 0.07, 0, 0.04, -0.035), c);
    add(box(w - 0.04, 0.04, d - 0.12, 0, 0, -0.03), DARK);
    add(plainBox(w - 0.02, h - 0.08, 0.012, 0, 0.06, z - 0.04), '#8b9096');
    add(box(w, split - 0.056, 0.055, 0, 0.05, z, 0.012), lighten(c, 0.12));
    add(box(w, h - split - 0.004, 0.055, 0, split + 0.004, z, 0.012), lighten(c, 0.12));
    const hx = w / 2 - 0.05;
    for (const [y, len] of [[split - 0.38, 0.3], [split + 0.07, 0.5]]) {
      add(cylinder(0.009, len, hx, y, d / 2 + 0.018, 10), METAL, { kind: 'chrome' });
      for (const k of [0.04, len - 0.04]) add(zcyl(0.006, 0.03, hx, y + k, d / 2 + 0.006, 8), METAL);
    }
    add(plainBox(0.11, 0.05, 0.002, -w * 0.18, h * 0.76, d / 2 - 0.0015), '#1c3b44', { kind: 'screen' });
  },
  kitchen_island(add, w, d, h, c) {
    // каменная плита со свесом под барные стулья, фасады спереди, ваза с фруктами
    const bd = d - 0.24;
    const bz = d / 2 - 0.03 - bd / 2;
    add(box(w - 0.08, h - 0.14, bd, 0, 0.1, bz), c);
    add(box(w - 0.12, 0.1, bd - 0.06, 0, 0, bz), DARK);
    add(box(w, 0.04, d, 0, h - 0.04, 0, 0.006), STONE);
    const n = Math.max(2, Math.round((w - 0.08) / 0.6));
    const fw = (w - 0.08) / n;
    for (let i = 0; i < n; i++) front(add, fw, h - 0.17, -w / 2 + 0.04 + fw * (i + 0.5), 0.11, d / 2 - 0.018, lighten(c, 0.05));
    add(lathe([[0.05, 0], [0.06, 0.01], [0.14, 0.07], [0.135, 0.075], [0.05, 0.02], [0, 0.018]], w * 0.22, h, 0, 24), WHITE, { kind: 'ceramic' });
    for (const [x, z, col] of [[-0.05, 0.02, '#c8433a'], [0.045, 0.03, '#e2a13a'], [0, -0.045, '#8fae4a'], [0.01, 0.01, '#c8433a']]) add(sphere(0.042, w * 0.22 + x, h + (x === 0.01 ? 0.12 : 0.07), z, 0.92, 1), col);
  },
  bar_stool(add, w, d, h, c) {
    // h — верх спинки; сиденье на 0,75 м — под стойку 0,9–1,1 м
    const seat = Math.max(0.45, h - 0.23);
    const r = Math.min(w, d) / 2;
    add(cylinder(r * 0.95, 0.02, 0, 0, 0, 24, r * 0.85), DARK);
    add(cylinder(0.022, seat - 0.08, 0, 0.02, 0, 12), METAL, { kind: 'chrome' });
    const ring = new THREE.TorusGeometry(r * 0.68, 0.009, 6, 24);
    ring.rotateX(Math.PI / 2);
    ring.translate(0, seat * 0.4, 0);
    add(ring, METAL, { kind: 'chrome' });
    add(xcyl(0.008, r * 1.3, 0, seat * 0.4, 0, 6), METAL, { kind: 'chrome' });
    add(cushion(w * 0.94, 0.08, d * 0.9, 0, seat - 0.08, 0), c);
    add(cushion(w * 0.86, h - seat, 0.045, 0, seat - 0.005, -d / 2 + 0.045), c);
  },

  // ── Санузел ──
  toilet(add, w, d, h, c) {
    const tank = 0.17;
    const bd = d - tank;
    const z = -d / 2 + tank + bd / 2;
    add(box(w * 0.94, h - 0.42, tank, 0, 0.4, -d / 2 + tank / 2, 0.02), c);
    add(box(w * 0.98, 0.025, tank + 0.015, 0, h - 0.025, -d / 2 + tank / 2 + 0.005, 0.008), c);
    add(disc(0.022, 0.022, 0.006, 0, h, -d / 2 + tank / 2, 16), METAL, { kind: 'chrome' });
    add(box(w * 0.55, 0.38, tank + 0.12, 0, 0, -d / 2 + tank / 2 + 0.06, 0.02), c);
    bowl(add, w * 0.92, bd * 0.98, 0.4, z, c);
    seatRing(add, w * 0.96, bd, 0.405, z, WHITE);
    // крышка поднята к бачку
    add(box(w * 0.86, Math.min(0.36, h - 0.44), 0.02, 0, 0.43, -d / 2 + tank + 0.02, 0.008), WHITE);
  },
  bidet(add, w, d, h, c) {
    bowl(add, w * 0.95, d * 0.86, h, d * 0.06, c);
    add(box(w * 0.7, h * 0.95, d * 0.24, 0, 0, -d / 2 + d * 0.12, 0.02), c);
    faucet(add, 0, h * 0.94, -d / 2 + 0.08, 0.13, 0.11);
  },
  bathtub(add, w, d, h, c) {
    // борт, чаша со скосами, вода, смеситель с лейкой
    const t = 0.07;
    for (const s of [-1, 1]) {
      add(box(w, h, t, 0, 0, s * (d / 2 - t / 2), 0.02), c);
      add(box(t, h, d - 0.04, s * (w / 2 - t / 2), 0, 0, 0.02), c);
      add(beam({ x: s * (w / 2 - t), y: h - 0.02, z: 0 }, { x: s * (w / 2 - t - 0.16), y: 0.12, z: 0 }, d - 2 * t, 0.012), c);
    }
    add(box(w - 2 * t, 0.12, d - 2 * t, 0, 0, 0), c);
    add(plainBox(w - 2 * t - 0.16, 0.008, d - 2 * t, 0, h * 0.62, 0), WATER, { opacity: 0.6 });
    add(cylinder(0.022, 0.006, -w / 2 + 0.32, 0.12, 0, 14), METAL, { kind: 'chrome' });
    const fx = -w / 2 + 0.035;
    add(tube([[fx, h, 0], [fx, h + 0.1, 0], [fx + 0.06, h + 0.15, 0], [fx + 0.15, h + 0.11, 0]], 0.014, 12, 8), METAL, { kind: 'chrome' });
    for (const s of [-1, 1]) add(cylinder(0.018, 0.05, fx, h, s * 0.1, 12), METAL, { kind: 'chrome' });
    add(cushion(0.24, 0.05, d * 0.36, w / 2 - 0.13, h - 0.03, 0), LINEN);
  },
  shower(add, w, d, h) {
    // поддон с бортиком, стекло в тонкой раме, штанга с верхней лейкой, полка
    add(box(w, 0.05, d, 0, 0, 0), '#eef2f4', { kind: 'ceramic' });
    for (const s of [-1, 1]) {
      add(box(w, 0.09, 0.03, 0, 0, s * (d / 2 - 0.015)), '#eef2f4', { kind: 'ceramic' });
      add(box(0.03, 0.09, d, s * (w / 2 - 0.015), 0, 0), '#eef2f4', { kind: 'ceramic' });
    }
    add(disc(0.05, 0.05, 0.004, 0, 0.05, 0, 18), METAL, { kind: 'chrome' });
    const gh = h - 0.09;
    add(plainBox(w - 0.03, gh, 0.008, 0, 0.09, d / 2 - 0.015), null, { glass: true });
    add(plainBox(0.008, gh, d - 0.03, w / 2 - 0.015, 0.09, 0), null, { glass: true });
    const rail = (g) => add(g, METAL, { kind: 'chrome' });
    rail(box(w, 0.025, 0.025, 0, h - 0.025, d / 2 - 0.015));
    rail(box(0.025, 0.025, d, w / 2 - 0.015, h - 0.025, 0));
    for (const [x, z] of [[w / 2 - 0.015, d / 2 - 0.015], [-w / 2 + 0.015, d / 2 - 0.015], [w / 2 - 0.015, -d / 2 + 0.015]]) rail(box(0.022, gh, 0.022, x, 0.09, z));
    rail(cylinder(0.008, 0.3, w * 0.08, h * 0.48, d / 2 + 0.01, 8));
    const px = -w / 2 + 0.1;
    rail(tube([[px, 1.0, -d / 2 + 0.05], [px, h - 0.25, -d / 2 + 0.05], [px, h - 0.08, -d / 2 + 0.1], [px + 0.1, h - 0.08, -d / 2 + 0.3]], 0.01, 18, 8));
    rail(cylinder(0.11, 0.012, px + 0.1, h - 0.1, -d / 2 + 0.3, 24));
    rail(box(0.2, 0.04, 0.05, px + 0.04, 1.0, -d / 2 + 0.04));
    add(box(0.24, 0.015, 0.1, w * 0.12, 1.15, -d / 2 + 0.05), METAL);
    add(cylinder(0.025, 0.16, w * 0.08, 1.165, -d / 2 + 0.05, 12), '#7fb3a6');
    add(cylinder(0.022, 0.13, w * 0.17, 1.165, -d / 2 + 0.05, 12), '#e6c37a');
  },
  washbasin(add, w, d, h, c) {
    // тумба с ящиками, раковина с чашей, смеситель; над ней зеркало
    const bh = 0.13;
    const cab = '#d9cbb8';
    add(box(w * 0.94, h - bh - 0.24, d * 0.9, 0, 0.12, -d * 0.05), cab);
    add(plainBox(w * 0.94, 0.12, 0.02, 0, h - bh - 0.12, d * 0.4 - 0.01), cab);
    for (const s of [-1, 1]) add(plainBox(0.02, 0.12, d * 0.9, s * (w * 0.47 - 0.01), h - bh - 0.12, -d * 0.05), cab);
    const fh = (h - bh - 0.14) / 2;
    for (let i = 0; i < 2; i++) front(add, w * 0.94, fh, 0, 0.13 + i * fh, d * 0.4 + 0.012, lighten(cab, 0.1));
    corners(w * 0.9, d * 0.8, 0.03, (x, z) => add(cylinder(0.014, 0.12, x, 0, z - d * 0.05, 10), METAL));
    const cw = w * 0.74;
    const cd = d * 0.58;
    topWithHole(add, w, d, bh, h - bh, cw, cd, d * 0.07, c);
    basin(add, cw, cd, 0.11, 0, h - 0.004, d * 0.07, c, { kind: 'ceramic' });
    faucet(add, 0, h, -d / 2 + 0.055, 0.19, 0.13);
    const mw = Math.min(w, 0.7);
    add(box(mw, 0.72, 0.02, 0, h + 0.28, -d / 2 + 0.012), METAL);
    add(plainBox(mw - 0.03, 0.69, 0.004, 0, h + 0.295, -d / 2 + 0.024), MIRROR, { kind: 'mirror' });
    add(cylinder(0.028, 0.09, w / 2 - 0.05, h, -d / 2 + 0.06, 14), WHITE, { kind: 'ceramic' });
    for (const [x, col] of [[-0.008, '#4c8fc0'], [0.012, '#c8564a']]) add(cylinder(0.004, 0.16, w / 2 - 0.05 + x, h + 0.02, -d / 2 + 0.06, 6), col);
  },
  washing_machine(add, w, d, h, c) {
    // люк с хромированным кольцом и тёмным стеклом, лоток, табло, ручка программ
    add(box(w, h - 0.02, d - 0.03, 0, 0.02, -0.015), c);
    corners(w, d, 0.07, (x, z) => add(cylinder(0.02, 0.02, x, 0, z, 10), DARK));
    const z = d / 2 - 0.03;
    const r = Math.min(w, h) * 0.29;
    const ring = new THREE.TorusGeometry(r, 0.022, 10, 32);
    ring.translate(0, h * 0.44, z + 0.006);
    add(ring, METAL, { kind: 'chrome' });
    const lens = sphere(r * 0.94, 0, 0, 0, 1, 2);
    lens.scale(1, 1, 0.14);
    lens.translate(0, h * 0.44, z);
    add(lens, '#2b343d', { kind: 'screen' });
    add(plainBox(w - 0.01, 0.004, 0.004, 0, h - 0.135, z + 0.001), '#b9bec4');
    add(box(w * 0.3, 0.075, 0.008, -w * 0.3, h - 0.115, z + 0.002), lighten(c, 0.4));
    add(zcyl(0.026, 0.02, 0.03, h - 0.075, z + 0.008, 20), METAL, { kind: 'chrome' });
    add(plainBox(w * 0.22, 0.04, 0.003, w * 0.3, h - 0.095, z + 0.002), '#1c3b44', { kind: 'screen' });
  },
  bath_cabinet(add, w, d, h, c) {
    // высокий пенал: снизу дверца, посередине открытая ниша с полотенцами, сверху дверца
    const n0 = h * 0.42;
    const n1 = h * 0.62;
    for (const s of [-1, 1]) add(box(0.018, h - 0.08, d - 0.02, s * (w / 2 - 0.009), 0.08, -0.01), c);
    add(box(w - 0.036, h - 0.08, 0.012, 0, 0.08, -d / 2 + 0.006), c);
    add(box(w - 0.036, n0 - 0.08, d - 0.04, 0, 0.08, -0.01), c);
    add(box(w - 0.036, h - n1, d - 0.04, 0, n1, -0.01), c);
    corners(w, d, 0.04, (x, z) => add(cylinder(0.014, 0.08, x, 0, z, 10), METAL));
    front(add, w, n0 - 0.08, 0, 0.08, d / 2 - 0.002, lighten(c, 0.05), { vertical: 1 });
    front(add, w, h - n1, 0, n1, d / 2 - 0.002, lighten(c, 0.05), { vertical: 1 });
    ['#8fb0b8', '#e6ddcc', '#8fb0b8'].forEach((col, i) => add(cushion(w - 0.09, 0.06, d - 0.1, 0, n0 + 0.002 + i * 0.062, -0.01), col, { kind: 'linen' }));
  },
  laundry_basket(add, w, d, h, c) {
    // плетёная корзина: пояса чуть выступают, крышка с ручкой
    const n = 7;
    const g = lathe([[0.4, 0], [0.48, 0.02], [0.49, 0.9], [0.47, 0.92], [0, 0.92]], 0, 0, 0, 24);
    g.scale(w, h, d);
    add(g, c);
    for (let i = 1; i < n; i++) {
      const b = lathe([[0.485, 0], [0.497, 0.02], [0.485, 0.04]], 0, (0.9 * i) / n, 0, 24);
      b.scale(w, h, d);
      add(b, darken(c), { kind: 'linen' });
    }
    add(disc(w * 0.5, d * 0.5, h * 0.05, 0, h * 0.92, 0, 28), lighten(c, 0.15), { kind: 'linen' });
    add(sphere(0.018, 0, h * 0.98, 0, 0.8, 1), WOOD);
  },
  boiler(add, w, d, h, c) {
    // корпус, табло, ручка, патрубки снизу и дымоход сверху
    add(box(w, h, d - 0.02, 0, 0, -0.01, 0.02), c);
    add(plainBox(w - 0.02, 0.003, 0.004, 0, h * 0.28, d / 2 - 0.019), '#b9bec4');
    add(box(w * 0.36, 0.07, 0.006, 0, h * 0.12, d / 2 - 0.018), SCREEN, { kind: 'screen' });
    add(plainBox(0.06, 0.02, 0.002, 0, h * 0.12 + 0.03, d / 2 - 0.014), '#6fd0c0');
    for (const s of [-1, 1]) add(zcyl(0.02, 0.02, s * w * 0.32, h * 0.12 + 0.035, d / 2 - 0.012, 16), METAL, { kind: 'chrome' });
    ['#d6452f', '#c9a441', '#2f7fd1'].forEach((col, i) => add(cylinder(0.011, 0.14, (i - 1) * 0.1, -0.14, -d * 0.15, 8), col));
    add(cylinder(0.05, 0.12, 0, h, -d * 0.1, 16), WHITE);
  },

  // ── Разное ──
  piano(add, w, d, h, c) {
    // корпус, клавиатура из белых и чёрных клавиш, пюпитр с нотами, педали
    const ky = 0.68;
    const kz = d * 0.2;
    add(box(w, h - 0.03, d * 0.52, 0, 0, -d * 0.24), c);
    add(box(w, 0.03, d * 0.58, 0, h - 0.03, -d * 0.21, 0.008), c);
    add(box(w, 0.05, d * 0.46, 0, ky - 0.05, d * 0.27), c);
    for (const s of [-1, 1]) {
      add(box(0.06, 0.13, d * 0.46, s * (w / 2 - 0.03), ky, d * 0.27), c);
      add(box(0.06, ky - 0.05, 0.07, s * (w / 2 - 0.04), 0, d / 2 - 0.05), c);
      add(box(0.05, 0.05, d * 0.46, s * (w / 2 - 0.04), 0, d * 0.27), c);
    }
    const kw = w - 0.14;
    const n = 35;
    const step = kw / n;
    const kd = d * 0.24;
    add(plainBox(kw, 0.012, kd, 0, ky, kz + 0.06), '#8a8780');
    for (let i = 0; i < n; i++) {
      const x = -kw / 2 + step * (i + 0.5);
      add(plainBox(step * 0.9, 0.018, kd, x, ky + 0.004, kz + 0.06), '#f6f4ee');
      if (![2, 6].includes(i % 7) && i < n - 1) add(plainBox(step * 0.5, 0.014, kd * 0.6, x + step / 2, ky + 0.02, kz + 0.06 - kd * 0.2), SCREEN);
    }
    add(box(0.5, 0.24, 0.012, 0, ky + 0.2, d * 0.04), c);
    for (const s of [-1, 1]) add(plainBox(0.17, 0.21, 0.003, s * 0.09, ky + 0.22, d * 0.04 + 0.009), '#fbfaf6');
    for (const x of [-0.07, 0, 0.07]) add(box(0.025, 0.012, 0.08, x, 0.05, d * 0.06), '#c8a24a', { kind: 'chrome' });
  },
  treadmill(add, w, d, h, c) {
    add(box(w * 0.92, 0.12, d * 0.9, 0, 0.04, d * 0.04, 0.02), c);
    add(box(w * 0.6, 0.012, d * 0.82, 0, 0.16, d * 0.05), BLACK);
    for (const s of [-1, 1]) {
      add(box(w * 0.14, 0.02, d * 0.82, s * w * 0.38, 0.16, d * 0.05), DARK);
      const x = s * (w / 2 - 0.05);
      add(beam({ x, y: 0.05, z: -d / 2 + 0.24 }, { x, y: h - 0.12, z: -d / 2 + 0.1 }, 0.05, 0.05), c);
      add(beam({ x, y: h - 0.2, z: -d / 2 + 0.12 }, { x, y: h - 0.28, z: -d / 2 + 0.55 }, 0.04, 0.04), DARK);
    }
    add(box(w * 0.92, 0.18, 0.07, 0, h - 0.2, -d / 2 + 0.1), DARK);
    add(plainBox(w * 0.45, 0.12, 0.004, 0, h - 0.17, -d / 2 + 0.138), '#27455e', { kind: 'screen' });
  },

  // ── Свет ──
  chandelier(add, w, d, h, c) {
    // чаша у потолка, штанга и пять рожков с плафонами
    const r = Math.min(w, d) / 2 - 0.07;
    add(cylinder(0.06, 0.025, 0, h - 0.025, 0, 18), c);
    add(cylinder(0.01, h * 0.6, 0, h * 0.38, 0, 8), c);
    add(lathe([[0, 0], [0.03, 0.02], [0.045, 0.06], [0.02, 0.12], [0.012, 0.14]], 0, h * 0.26, 0, 16), c);
    for (let i = 0; i < 5; i++) {
      const a = (i * Math.PI * 2) / 5;
      const x = Math.sin(a);
      const z = Math.cos(a);
      add(tube([[x * 0.03, h * 0.38, z * 0.03], [x * r * 0.5, h * 0.26, z * r * 0.5], [x * r, h * 0.36, z * r]], 0.008, 10, 6), c);
      add(lathe([[0.02, 0], [0.05, 0.03], [0.066, 0.1], [0.062, 0.1], [0.045, 0.035]], x * r, h * 0.36, z * r, 16), null, { glow: true });
    }
  },
  pendant_light(add, w, d, h, c) {
    // подвес над столом: провод и металлический купол, лампа внутри
    const r = Math.min(w, d) / 2;
    const dome = Math.min(h * 0.4, r * 0.95);
    add(cylinder(0.045, 0.02, 0, h - 0.02, 0, 16), c);
    add(cylinder(0.004, h - dome - 0.02, 0, dome, 0, 6), BLACK);
    add(lathe([[r, 0], [r * 0.96, dome * 0.35], [r * 0.6, dome * 0.75], [r * 0.12, dome], [0.01, dome]], 0, 0, 0, 28), c);
    add(sphere(r * 0.3, 0, dome * 0.35, 0, 1, 2), null, { glow: true });
  },
};

/** Хромированный кант вокруг врезной мойки. */
function sinkRim(add, w, d, t, y, z) {
  for (const s of [-1, 1]) {
    add(plainBox(w, 0.004, t, 0, y, z + s * (d / 2 - t / 2)), STEEL, { kind: 'chrome' });
    add(plainBox(t, 0.004, d - 2 * t, s * (w / 2 - t / 2), y, z), STEEL, { kind: 'chrome' });
  }
}
