/**
 * Подробные модели интерьера: кухня и техника, санузел, кабинет, прихожая,
 * свет, зеркала и предметы на стенах. Подключаются к общему набору в buildItems.js.
 * Локальная система: X — ширина, Y — вверх, Z — глубина; «спинка» (стена) на −Z.
 */
import * as THREE from 'three';
import { box as plainBox, cylinder } from '../meshUtils.js';
import { beam } from './railing.js';
import {
  WOOD, DARK, WHITE, METAL, LINEN, STONE, fine, box, cushion, sphere, zcyl, xcyl, lathe, tube, disc, rod, place, ring, card, relief, slabFront, panelFront, pull, puff, rim, shell, sheet, marks, lighten, darken,
} from './itemParts.js';
import { MATTE, GLOSS, CLOTH, accent, bookRow, bookPile, vase, potPlant, fruitBowl, mug, papers, penCup, jars, boards, kettle, dispenser, brushCup, towel, basket } from './itemsDecor.js';

const STEEL = '#c3c8cd';
const BLACK = '#1e1f22';
const SCREEN = '#0b0d10';
const MIRROR = '#dfe7ea';
const WATER = '#bfe0ee';
const FRAME = 0.052; // обвязка кухонных фасадов
const chrome = { kind: 'chrome' };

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

/**
 * Фасад ящика или дверцы. z — лицевая плоскость; frame — ширина обвязки (0 — гладкий),
 * vertical: −1 / 1 — ручка вертикально у левого или правого края.
 */
function front(add, w, h, x, y, z, color, { handle = true, vertical = 0, frame = 0, opts } = {}) {
  const t = 0.018;
  add(frame ? panelFront(w - 0.005, h - 0.005, x, y + 0.0025, z - t, { t, f: frame }) : slabFront(w - 0.005, h - 0.005, x, y + 0.0025, z - t, t), color, opts);
  if (vertical) pull(add, x + vertical * (w / 2 - Math.max(0.03, frame / 2)), y + h * 0.5, z, Math.min(0.2, h * 0.4), true);
  else if (handle) pull(add, x, y + h - Math.max(0.03, frame / 2), z, Math.min(0.2, w * 0.4));
}

/** Смеситель: основание, изогнутый излив и рычаг. z0 — у стены, излив смотрит на +Z. */
function faucet(add, x, y, z0, rise = 0.24, reach = 0.17) {
  add(cylinder(0.022, 0.03, x, y, z0, 14), METAL, { kind: 'chrome' });
  add(tube([[x, y + 0.02, z0], [x, y + rise * 0.75, z0], [x, y + rise, z0 + reach * 0.4], [x, y + rise * 0.86, z0 + reach]], 0.011, 12, 8), METAL, { kind: 'chrome' });
  add(box(0.012, 0.012, 0.07, x + 0.03, y + 0.05, z0 + 0.02), METAL, { kind: 'chrome' });
}

/** Прямоугольная рамка лицом на +Z. */
function frame(add, w, h, t, depth, y, z, color, opts) {
  add(plainBox(w, t, depth, 0, y, z), color, opts);
  add(plainBox(w, t, depth, 0, y + h - t, z), color, opts);
  for (const sx of [-1, 1]) add(plainBox(t, h - 2 * t, depth, sx * (w / 2 - t / 2), y + t, z), color, opts);
}



/** Столешница с вырезом под чашу cw × cd: четыре куска вокруг. */
function topWithHole(add, w, d, t, y, cw, cd, cz, color, opts) {
  const fd = d / 2 - (cz + cd / 2);
  const back = cz - cd / 2 + d / 2;
  add(plainBox(w, t, back, 0, y, -d / 2 + back / 2), color, opts);
  add(plainBox(w, t, fd, 0, y, d / 2 - fd / 2), color, opts);
  for (const s of [-1, 1]) add(plainBox((w - cw) / 2, t, cd, s * (cw / 2 + (w - cw) / 4), y, cz), color, opts);
}

/**
 * Кухонная база: корпус, цоколь, рамочные фасады модулей и (не для мойки) каменная столешница.
 * drawers — у первого модуля вместо дверцы три ящика.
 */
export function counter(add, w, d, h, c, { top = true, bodyH = h - 0.14, drawers = false } = {}) {
  const zf = d / 2 - 0.018;
  add(plainBox(w, bodyH, d - 0.06, 0, 0.1, -0.03), c);
  add(plainBox(w - 0.004, 0.1, d - 0.12, 0, 0, -0.06), DARK);
  if (top) add(box(w, 0.04, d, 0, h - 0.04, 0, 0.007), STONE);
  const n = Math.max(1, Math.round(w / 0.6));
  const fw = w / n;
  const H = h - 0.165;
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + fw * (i + 0.5);
    if (drawers && i === 0) {
      let y = 0.11;
      for (const k of [0.38, 0.38, 0.24]) {
        front(add, fw, H * k, x, y, zf, c, { frame: 0.038 });
        y += H * k;
      }
    } else if (n > 1) front(add, fw, H, x, 0.11, zf, c, { frame: FRAME, vertical: (i + (drawers ? 1 : 0)) % 2 ? -1 : 1 });
    else front(add, fw, H, x, 0.11, zf, c, { frame: FRAME });
  }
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



export const INTERIOR = {
  // ── Гостиная ──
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
    add(plainBox(w * 0.4, h * 0.4, d * 0.5, 0, h * 0.3, -d * 0.25), BLACK);
    add(box(w * 0.7, h * 0.6, d * 0.2, 0, h * 0.1, -d * 0.04, 0.008), BLACK);
    add(box(w, h, d * 0.36, 0, 0, d * 0.24, 0.006), c);
    add(card(w - 0.016, h - 0.022, 0, 0.014, d * 0.42 + 0.002), SCREEN, { kind: 'screen' });
    if (fine()) add(card(0.04, 0.004, 0, 0.005, d * 0.42 + 0.002), '#9aa1a8');
  },
  picture(add, w, d, h, c) {
    // багет с профилем, паспарту и простой пейзаж: слои холмов с волнистым краем
    const zb = -d / 2;
    add(relief(w, h, [[0, 0], [0, d * 0.72], [0.005, d], [0.014, d], [0.02, d * 0.7], [0.03, d * 0.62], [0.03, 0.006]], 0, 0, zb, false), c);
    add(card(w - 0.058, h - 0.058, 0, 0.029, zb + 0.008), '#f4f1ea', MATTE);
    const m = Math.min(w, h) * 0.12 + 0.02;
    const iw = w - 2 * m;
    const ih = h - 2 * m;
    const z = zb + 0.0115;
    const seg = fine() ? 14 : 4;
    const line = (k, a, f, q) => (u) => m + ih * (k + a * Math.sin(u * f + q) + a * 0.5 * Math.sin(u * f * 2.3 + q * 2));
    const edges = [() => m, line(0.2, 0.03, 5, 1), line(0.36, 0.045, 4, 3), line(0.48, 0.04, 6, 0.5), line(0.58, 0.03, 3, 2), line(0.76, 0.004, 4, 0), () => m + ih];
    ['#6f7d58', '#8f9a6a', '#7e9488', '#9fb1ac', '#ecd3ae', '#c3d3d8'].forEach((col, i) => add(sheet(marks(0, 1, seg), [1, 0], (u, v) => [(u - 0.5) * iw, edges[i + v](u), z]), col, MATTE));
    add(zcyl(Math.min(iw, ih) * 0.07, 0.002, iw * 0.22, m + ih * 0.7, z + 0.004, 18), '#f6e2b4', MATTE);
  },
  mirror(add, w, d, h, c) {
    // рама с профилем и зеркало с фацетом
    const zb = -d / 2;
    add(relief(w, h, [[0, 0], [0, d * 0.7], [0.006, d], [0.02, d], [0.032, d * 0.6], [0.036, d * 0.36]], 0, 0, zb, false), c);
    add(relief(w - 0.07, h - 0.07, [[0, 0], [0.018, 0.004]], 0, 0.035, zb + d * 0.34), MIRROR, { kind: 'mirror' });
    add(plainBox(w - 0.01, h - 0.01, 0.004, 0, 0.005, zb + 0.003), darken(c));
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
    // полка на кронштейнах: книги, растение, рамка-ваза — сколько поместится по высоте
    add(box(w, 0.028, d, 0, 0, 0, 0.006), c);
    for (const s of [-1, 1]) {
      const x = s * (w / 2 - 0.12);
      add(plainBox(0.018, 0.09, 0.012, x, -0.09, -d / 2 + 0.007), DARK);
      add(rod([x, -0.075, -d / 2 + 0.012], [x, -0.004, d * 0.22], 0.006, 6), DARK);
    }
    const tall = Math.max(0.08, h - 0.05);
    bookRow(add, -w / 2 + 0.03, -w / 2 + w * 0.46, 0.0285, d * 0.38, d * 0.72, Math.min(0.25, tall), 4);
    vase(add, w * 0.12, 0.0285, 0, Math.min(0.17, tall * 0.7), '#b0694f', { seed: 2 });
    potPlant(add, w / 2 - 0.13, 0.0285, 0, Math.min(0.05, tall / 3.9), '#e4ded2', 4);
  },
  floor_lamp(add, w, d, h, c) {
    const r = Math.min(w, d) / 2;
    const sh = 0.27;
    const y1 = h - sh;
    add(lathe([[0, 0], [r * 0.62, 0], [r * 0.64, 0.008], [r * 0.6, 0.018], [r * 0.2, 0.026], [0.02, 0.05], [0.0105, 0.08], [0.0105, h * 0.5], [0.016, h * 0.505], [0.016, h * 0.525], [0.0095, h * 0.53], [0.0095, y1 + 0.05], [0.018, y1 + 0.06], [0.018, y1 + 0.1], [0, y1 + 0.1]], 0, 0, 0, fine() ? 20 : 10), c);
    // абажур: снаружи и изнутри, по краям — кант
    add(lathe([[r * 0.985, 0], [r * 0.66, sh], [r * 0.645, sh], [r * 0.97, 0]], 0, y1, 0, 28), null, { glow: true });
    add(sphere(0.036, 0, y1 + 0.13, 0, 1.15, 1), null, { glow: true });
    if (!fine()) return;
    add(ring(r * 0.985, 0.003, 0, y1 + 0.002, 0, 'y', 28, 4), c);
    add(ring(r * 0.655, 0.003, 0, h - 0.002, 0, 'y', 24, 4), c);
    for (let i = 0; i < 3; i++) {
      const a = (i * Math.PI * 2) / 3;
      add(rod([0, h - 0.03, 0], [Math.cos(a) * r * 0.65, h - 0.012, Math.sin(a) * r * 0.65], 0.002, 4), c);
    }
    add(rod([0.03, y1 - 0.06, 0], [0.016, y1 + 0.07, 0], 0.0012, 3), METAL);
    add(sphere(0.006, 0.03, y1 - 0.065, 0, 1, 0), METAL);
  },
  pouf(add, w, d, h, c) {
    // мягкий пуф: канты сверху и снизу, стяжка с пуговицей, низкие ножки
    const lh = Math.min(0.05, h * 0.14);
    const H = h - lh;
    const g = lathe([[0, 0], [0.44, 0], [0.48, 0.03], [0.485, 0.08], [0.5, 0.3], [0.5, 0.6], [0.485, 0.84], [0.47, 0.94], [0.4, 0.99], [0.24, 1.012], [0.08, 0.992], [0, 0.965]], 0, 0, 0, fine() ? 32 : 18);
    g.scale(w, H, d);
    add(g.translate(0, lh, 0), c);
    if (!fine()) return;
    for (const y of [0.08, 0.84]) {
      const s = ring(0.487, 0.0075, 0, 0, 0, 'y', 32, 5);
      s.scale(w, 0.5 / 0.5, d);
      add(s.translate(0, lh + H * y, 0), darken(c), { kind: 'fabric' });
    }
    add(disc(0.018, 0.018, 0.008, 0, lh + H * 0.966, 0, 10), darken(c), { kind: 'fabric' });
    // складки от пуговицы к краю
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4 + 0.2;
      const p = (k, q) => [Math.cos(a) * w * k, lh + H * q, Math.sin(a) * d * k];
      add(tube([p(0.03, 0.973), p(0.12, 1.0005), p(0.24, 1.009), p(0.38, 0.995)], 0.0022, 6, 3), darken(c), { kind: 'fabric' });
    }
    corners(w * 0.68, d * 0.68, 0, (x, z) => add(cylinder(0.014, lh + 0.01, x, 0, z, 8, 0.02), WOOD));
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
    // столешница, тумба с ящиками справа, металлическая опора слева; монитор, клавиатура, лампа, бумаги
    add(box(w, 0.028, d, 0, h - 0.028, 0, 0.007), c);
    const cw = Math.min(0.4, w * 0.32);
    const cx = w / 2 - cw / 2 - 0.02;
    const zf = d / 2 - 0.022;
    add(plainBox(cw, h - 0.068, d - 0.06, cx, 0.04, -0.012), c);
    add(plainBox(cw - 0.04, 0.04, d - 0.12, cx, 0, -0.012), DARK);
    const fh = (h - 0.078) / 3;
    for (let i = 0; i < 3; i++) front(add, cw - 0.004, fh, cx, 0.045 + i * fh, zf, c);
    for (const s of [-1, 1]) add(plainBox(0.035, h - 0.03, 0.035, -w / 2 + 0.05, 0, s * (d / 2 - 0.06)), DARK);
    for (const y of [0.02, h - 0.06]) add(plainBox(0.032, 0.03, d - 0.155, -w / 2 + 0.05, y, 0), DARK);
    add(plainBox(w - cw - 0.06, 0.25, 0.015, -cw / 2, h - 0.279, -d / 2 + 0.04), c);
    const mx = -Math.min(0.12, w * 0.08);
    const mw = Math.min(0.62, w * 0.5);
    const mh = mw * 0.58;
    const mz = -d / 2 + 0.14;
    add(box(0.22, 0.012, 0.16, mx, h, mz, 0.004), DARK);
    add(plainBox(0.035, 0.16, 0.018, mx, h + 0.01, mz - 0.032), DARK);
    add(box(mw, mh, 0.022, mx, h + 0.1, mz, 0.006), '#16181b');
    const zs = mz + 0.0135;
    add(card(mw - 0.014, mh - 0.02, mx, h + 0.114, zs), '#27455e', { kind: 'screen' });
    add(box(0.42, 0.014, 0.13, mx, h, d * 0.16, 0.004), '#2f3236');
    for (let i = 0; i < 4; i++) add(plainBox(0.39, 0.003, 0.021, mx, h + 0.0142, d * 0.16 - 0.043 + i * 0.029), '#c9cdd1', MATTE);
    add(box(0.06, 0.024, 0.1, mx + 0.3, h, d * 0.17, 0.01), '#2f3236');
    if (!fine()) return;
    // окна на экране, провод за стол
    for (const [x, y, a, b, col] of [[-0.16, 0.12, 0.5, 0.66, '#e9edf0'], [0.28, 0.4, 0.34, 0.38, '#cfd9e0'], [0.28, 0.12, 0.34, 0.22, '#8fb0a8']]) add(card(mw * a, mh * b, mx + x * mw, h + 0.114 + mh * y, zs + 0.003), col, MATTE);
    for (let i = 0; i < 7; i++) add(card(mw * (0.4 - (i % 3) * 0.08), 0.005, mx - 0.16 * mw - (i % 3) * 0.04 * mw, h + 0.114 + mh * (0.7 - i * 0.075), zs + 0.0045), '#8a939b', MATTE);
    add(tube([[mx, h + 0.14, mz - 0.02], [mx + 0.05, h + 0.02, -d / 2 + 0.05], [mx + 0.06, h - 0.1, -d / 2 + 0.016]], 0.004, 8, 4), DARK);
    // лампа на шарнирах
    const lx = -w / 2 + 0.12;
    const lz = -d / 2 + 0.12;
    add(cylinder(0.062, 0.016, lx, h, lz, 20, 0.056), DARK);
    add(rod([lx, h + 0.014, lz], [lx - 0.03, h + 0.18, lz - 0.02], 0.0055, 6), METAL, chrome);
    add(rod([lx - 0.03, h + 0.18, lz - 0.02], [lx + 0.09, h + 0.29, lz + 0.1], 0.0055, 6), METAL, chrome);
    for (const p of [[lx - 0.03, h + 0.18, lz - 0.02], [lx + 0.09, h + 0.29, lz + 0.1]]) add(sphere(0.011, ...p, 1, 1), DARK);
    add(place(lathe([[0.06, 0], [0.05, 0.035], [0.022, 0.07], [0.014, 0.085], [0, 0.085]], 0, 0, 0, 18), lx + 0.105, h + 0.215, lz + 0.115, { rx: -0.25, rz: 0.3 }), DARK);
    // бумаги, кружка, карандаши, книги
    if (w > 1) papers(add, cx + 0.03, h, d * 0.1, -0.18);
    mug(add, -w / 2 + 0.13, h, d * 0.18, '#b0694f', 0.037, 2.6);
    penCup(add, cx - cw * 0.32, h, -d / 2 + 0.1);
    bookPile(add, cx + cw * 0.18, h, -d / 2 + 0.13, 3, 12, { w: 0.22, d: 0.16 });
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
    // банкетка: мягкое стёганое сиденье на деревянном основании с точёными ножками
    const lh = h * 0.42;
    const soft = lighten(c, 0.35);
    corners(w, d, 0.055, (x, z, sx, sz) => add(rod([x + sx * 0.012, 0, z + sz * 0.012], [x, lh, z], 0.012, fine() ? 10 : 6, 0.022), c));
    add(box(w - 0.02, 0.05, d - 0.02, 0, lh - 0.004, 0, 0.008), c);
    const y = lh + 0.046;
    if (!fine()) {
      add(plainBox(w, h - y, d, 0, y, 0), soft, { kind: 'fabric' });
      return;
    }
    add(puff(w, h - y - 0.008, d, 0, y, 0, { r: 0.045, crown: 0.012, mid: 3 }), soft, { kind: 'fabric' });
    for (const q of [0.03, h - y - 0.04]) add(rim(w - 0.004, d - 0.004, 0.045, 0.004, 0, y + q, 0, { radial: 4 }), soft, { kind: 'fabric' });
    // сложенный плед на краю
    for (let i = 0; i < 3; i++) add(box(w * 0.24 - i * 0.012, 0.019, d * 0.8 - i * 0.014, w * 0.29, h - 0.004 + i * 0.0195, 0, 0.008), accent(c, 2 + (i % 2)), CLOTH);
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
    const cd = Math.min(0.2, d - 0.06);
    coat(add, Math.min(0, -w / 2 + 0.24), y, -d / 2 + 0.03 + cd / 2, Math.min(h * 0.72, 0.95), cd, '#4f5d6a');
    if (w > 0.9) coat(add, -w / 2 + 0.65, y, -d / 2 + 0.03 + cd / 2, Math.min(h * 0.6, 0.75), cd, '#9a6a52');
    if (w > 0.95 && fine()) {
      // шарф на последнем крючке и шапка на полке
      const x = w / 2 - w / hooks / 2;
      for (const [dx, len] of [[-0.022, 0.62], [0.022, 0.5]]) add(sheet(marks(-0.045, 0.045, 3), marks(0, len, 6), (u, v) => [x + dx + u * (0.6 + Math.min(0.4, v * 3)), y + 0.012 - v, -d / 2 + 0.075 + dx * 0.4 + 0.006 * Math.sin(u * 60 + v * 14)]), '#b39a63', CLOTH);
      add(lathe([[0.115, 0], [0.12, 0.012], [0.108, 0.02], [0.1, 0.07], [0.06, 0.105], [0, 0.112]], -w * 0.24, h - 0.0145, 0, 18), '#6d6458', CLOTH);
    }
  },
  shoe_cabinet(add, w, d, h, c) {
    // узкая обувница с откидными фасадами; сверху блюдо для ключей и ваза
    const zf = d / 2 - 0.022;
    corners(w, d, 0.045, (x, z, sx, sz) => add(rod([x + sx * 0.008, 0, z + sz * 0.008], [x, 0.09, z], 0.011, 8, 0.016), DARK));
    add(plainBox(w - 0.012, h - 0.108, zf + d / 2, 0, 0.086, (zf - d / 2) / 2), c);
    add(box(w, 0.022, d, 0, h - 0.022, 0, 0.006), c);
    const rows = Math.max(1, Math.round(h / 0.42));
    const fh = (h - 0.114) / rows;
    for (let i = 0; i < rows; i++) front(add, w - 0.014, fh, 0, 0.089 + i * fh, zf + 0.018, c, { frame: 0.045 });
    if (!fine()) return;
    add(lathe([[0.05, 0], [0.085, 0.025], [0.09, 0.036], [0.083, 0.034], [0.045, 0.012], [0, 0.01]], w * 0.2, h, 0, 20), '#8d9a86', GLOSS);
    for (const [x, z, a] of [[-0.01, 0.01, 0.4], [0.018, -0.012, 1.7]]) add(place(plainBox(0.05, 0.003, 0.014), w * 0.2 + x, h + 0.014, z, { ry: a }), METAL, chrome);
    vase(add, -w * 0.3, h, 0, 0.14, accent(c, 1), { stems: 'dry', seed: 4 });
  },
  hall_bench(add, w, d, h, c) {
    // скамья: рама, реечная полка для обуви, мягкое сиденье с кантом; пара ботинок и туфли
    corners(w, d, 0.035, (x, z) => add(plainBox(0.036, h - 0.1, 0.036, x, 0, z), c));
    add(box(w, 0.034, d, 0, h - 0.11, 0, 0.006), c);
    for (const s of [-1, 1]) add(plainBox(0.022, 0.03, d - 0.106, s * (w / 2 - 0.035), 0.108, 0), c);
    const n = 5;
    for (let i = 0; i < n; i++) add(plainBox(w - 0.05, 0.012, (d - 0.1) / n - 0.014, 0, 0.138, -d / 2 + 0.05 + ((d - 0.1) * (i + 0.5)) / n), c);
    add(puff(w - 0.012, 0.07, d - 0.012, 0, h - 0.076, 0, { r: 0.026, crown: 0.01, seg: 1 }), '#8f8576', { kind: 'fabric' });
    if (!fine()) return;
    for (const q of [0.02, 0.052]) add(rim(w - 0.012, d - 0.012, 0.026, 0.0035, 0, h - 0.076 + q, 0, { seg: 2, radial: 4 }), '#8f8576', { kind: 'fabric' });
    shoes(add, -w * 0.27, 0.151, 0.0, '#5a4334', true);
    shoes(add, w * 0.02, 0.151, 0.01, '#d6d0c4', false);
    shoes(add, w * 0.29, 0.151, 0.0, '#3c4248', false);
  },

  // ── Кухня ──
  kitchen_sink(add, w, d, h, c) {
    // шкафчик под мойку, стальная чаша со скруглёнными углами и сливом, смеситель, мыло и губка
    const cw = Math.min(0.54, w * 0.68);
    const cd = d * 0.62;
    const cz = 0.035;
    counter(add, w, d, h, c, { top: false, bodyH: h - 0.36 });
    // верх корпуса — только боковины: внутри глубокая чаша
    for (const s of [-1, 1]) add(plainBox(0.018, 0.22, d - 0.06, s * (w / 2 - 0.009), h - 0.26, -0.03), c);
    topWithHole(add, w, d, 0.04, h - 0.04, cw, cd, cz, STONE);
    add(shell(cw, cd, [[-0.022, h + 0.0005, 0.05], [-0.02, h + 0.003, 0.05], [0.002, h + 0.003, 0.05], [0.008, h - 0.006, 0.05], [0.014, h - 0.15, 0.055], [0.035, h - 0.18, 0.05], [cd * 0.46, h - 0.186, 0.02]], 0, 0, cz, { seg: 3 }), STEEL, chrome);
    add(cylinder(0.04, 0.003, 0, h - 0.184, cz, 18), METAL, chrome);
    add(cylinder(0.026, 0.004, 0, h - 0.183, cz, 14), DARK);
    faucet(add, 0, h, -d / 2 + 0.07, 0.3, 0.2);
    if (!fine()) return;
    add(plainBox(w, 0.045, 0.014, 0, h + 0.0005, -d / 2 + 0.008), STONE);
    for (let i = 0; i < 6; i++) add(cylinder(0.0035, 0.002, Math.cos(i * 1.047) * 0.017, h - 0.179, cz + Math.sin(i * 1.047) * 0.017, 6), METAL, chrome);
    dispenser(add, w * 0.3, h, -d / 2 + 0.065, '#7f9a90', 0.17, -0.9);
    add(box(0.095, 0.03, 0.06, -w * 0.33, h, -d / 2 + 0.07, 0.007), '#d9b95c', MATTE);
    add(box(0.095, 0.009, 0.06, -w * 0.33, h + 0.0305, -d / 2 + 0.07, 0.003), '#5d7f5c', MATTE);
  },
  kitchen_counter(add, w, d, h, c) {
    // нижние и навесные шкафы, плитка-фартук, рейлинг, банки, доски и чайник у стены
    counter(add, w, d, h, c, { drawers: w > 1 });
    const up = 1.45; // низ навесных шкафов
    const n = Math.max(1, Math.round(w / 0.6));
    const fw = w / n;
    const zc = -d / 2 + 0.16;
    add(plainBox(w - 0.002, 0.7, 0.32, 0, up, zc), c);
    add(box(w, 0.02, 0.352, 0, up + 0.698, zc + 0.016, 0.005), c);
    for (let i = 0; i < n; i++) front(add, fw, 0.694, -w / 2 + fw * (i + 0.5), up + 0.002, -d / 2 + 0.34, c, { frame: FRAME, handle: false });
    for (let i = 0; i < n; i++) pull(add, -w / 2 + fw * (i + 0.5) + (i % 2 ? -1 : 1) * (n > 1 ? fw / 2 - 0.028 : 0), up + (n > 1 ? 0.13 : 0.03), -d / 2 + 0.34, 0.16, n > 1);
    add(plainBox(w - 0.004, up - h - 0.002, 0.01, 0, h + 0.001, -d / 2 + 0.006), lighten(STONE, 0.8), { kind: 'tile' });
    if (!fine()) return;
    // подсветка столешницы под шкафами
    add(plainBox(w - 0.08, 0.009, 0.034, 0, up - 0.009, -d / 2 + 0.27), METAL);
    add(plainBox(w - 0.1, 0.003, 0.022, 0, up - 0.0125, -d / 2 + 0.27), null, { glow: true });
    // рейлинг с поварёшкой, лопаткой и венчиком
    const yr = h + 0.4;
    const zr = -d / 2 + 0.045;
    const L = Math.min(0.9, w * 0.5);
    const x0 = -w * 0.04;
    add(xcyl(0.006, L, x0, yr, zr, 8), METAL, chrome);
    for (const s of [-1, 1]) {
      add(zcyl(0.005, 0.034, x0 + s * (L / 2 - 0.05), yr, zr - 0.016, 8), METAL, chrome);
      add(sphere(0.009, x0 + s * (L / 2), yr, zr, 1, 1), METAL, chrome);
    }
    const hang = (x, fn) => {
      add(tube([[x, yr - 0.02, zr + 0.009], [x, yr + 0.008, zr + 0.007], [x, yr + 0.006, zr - 0.007]], 0.0018, 5, 4), METAL, chrome);
      add(plainBox(0.013, 0.17, 0.004, x, yr - 0.19, zr + 0.009), METAL, chrome);
      fn(x, yr - 0.19);
    };
    const step = Math.min(0.09, L * 0.18);
    const xu = x0 + L / 2 - 0.1;
    hang(xu, (x, y) => add(place(new THREE.SphereGeometry(0.034, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), x, y - 0.012, zr + 0.026, { rx: 0.5 }), METAL, chrome));
    hang(xu - step, (x, y) => add(place(relief(0.064, 0.08, [[0, 0], [0.002, 0.003]], 0, -0.08, 0), x, y + 0.002, zr + 0.008), METAL, chrome));
    hang(xu - 2 * step, (x, y) => {
      for (let i = 0; i < 4; i++) {
        const g = ring(1, 0.05, 0, 0, 0, 'z', 12, 3);
        g.scale(0.021, 0.045, 0.03);
        add(place(g, x, y - 0.042, zr + 0.009, { ry: (i * Math.PI) / 4 }), METAL, chrome);
      }
    });
    const y = h + 0.0005;
    const zw = -d / 2 + 0.012;
    jars(add, -w / 2 + 0.09, y, zw + 0.075, w > 1 ? [0.19, 0.15, 0.115] : [0.15]);
    if (w > 0.9) boards(add, -w / 2 + (w > 1.5 ? 0.62 : 0.52), y, zw);
    if (w > 1.5) {
      kettle(add, w * 0.06, y, zw + 0.13, '#8f979d', 0.7);
      potPlant(add, -w * 0.09, y, zw + 0.075, 0.045, '#e4ded2', 7);
      dispenser(add, w * 0.42, y, zw + 0.06, '#b39a4a', 0.2, 0.2);
    }
  },
  stove(add, w, d, h, c) {
    // духовка со стеклом и ручкой, ряд ручек, варочная панель с чугунными решётками, чайник
    const zf = d / 2 - 0.028;
    add(plainBox(w, h - 0.12, zf + d / 2, 0, 0.08, (zf - d / 2) / 2), c);
    add(plainBox(w - 0.04, 0.08, d - 0.08, 0, 0, -0.02), DARK);
    add(box(w, 0.03, d, 0, h - 0.04, 0, 0.006), BLACK);
    const oy = 0.255; // низ двери духовки, под ней ящик
    const oh = h * 0.5;
    add(slabFront(w - 0.012, oy - 0.095, 0, 0.09, zf), c);
    add(plainBox(0.16, 0.012, 0.004, 0, oy - 0.032, zf + 0.021), DARK);
    add(slabFront(w - 0.012, oh, 0, oy, zf, 0.022), BLACK, { kind: 'screen' });
    add(relief(w - 0.15, oh * 0.6, [[0, 0], [0.006, 0.003]], 0, oy + 0.05, zf + 0.0222), '#3a2f28', { kind: 'screen' });
    const hy = oy + oh - 0.045;
    add(xcyl(0.009, w - 0.12, 0, hy, d / 2 + 0.016, 10), METAL, chrome);
    for (const s of [-1, 1]) add(zcyl(0.006, 0.026, s * (w / 2 - 0.09), hy, d / 2 + 0.005, 8), METAL, chrome);
    const py = oy + oh + (h - 0.04 - oy - oh) / 2; // панель управления
    for (let i = 0; i < 5; i++) {
      const x = -w / 2 + (w / 5) * (i + 0.5);
      if (i === 2 && fine()) {
        add(plainBox(0.075, 0.032, 0.004, x, py - 0.016, zf + 0.003), BLACK, { kind: 'screen' });
        add(card(0.045, 0.014, x, py - 0.007, zf + 0.0085), '#7fd0b8', GLOSS);
        continue;
      }
      add(zcyl(0.02, 0.006, x, py, zf + 0.0035, 16), METAL, chrome);
      add(zcyl(0.0155, 0.02, x, py, zf + 0.0155, 14), BLACK);
      add(plainBox(0.003, 0.014, 0.003, x, py, zf + 0.0265), '#e9e6e1', MATTE);
    }
    corners(w, d, 0, (x, z, sx, sz) => {
      const bx = (sx * w) / 4;
      const bz = (sz * d) / 4.3 + 0.01;
      const r = sx * sz > 0 ? 0.048 : 0.036;
      add(cylinder(r + 0.012, 0.006, bx, h - 0.0098, bz, 18), METAL, chrome);
      add(cylinder(r, 0.012, bx, h - 0.0038, bz, 18, r * 0.94), '#3a3c40');
    });
    // две решётки: рамка и перекладины к центрам конфорок
    const gw = w / 2 - 0.035;
    const gd = d - 0.075;
    const bar = (a, b, x, z) => add(plainBox(a, 0.009, b, x, h + 0.013, z), BLACK);
    for (const s of [-1, 1]) {
      const x = (s * w) / 4;
      for (const e of [-1, 1]) {
        bar(gw, 0.008, x, e * (gd / 2) + 0.01);
        bar(0.008, gd - 0.008, x + e * (gw / 2 - 0.004), 0.01);
        for (const q of [-1, 1]) {
          bar(0.07, 0.007, x + q * (gw / 2 - 0.043), (e * d) / 4.3 + 0.01);
          bar(0.007, 0.06, x, (e * d) / 4.3 + 0.01 + q * 0.066);
          add(plainBox(0.008, 0.022, 0.008, x + q * (gw / 2 - 0.004), h - 0.0095, e * (gd / 2 - 0.02) + 0.01), BLACK);
        }
      }
      bar(gw - 0.012, 0.007, x, 0.01);
    }
    kettle(add, -w / 4, h + 0.0225, -d / 4.3 + 0.01, '#a9473b', 0.5);
  },
  oven_column(add, w, d, h, c) {
    // пенал: ящик, встроенная духовка, микроволновка, верхняя дверца
    const z = d / 2;
    add(plainBox(w, h - 0.1, d - 0.02, 0, 0.1, -0.01), c);
    add(plainBox(w - 0.004, 0.1, d - 0.08, 0, 0, -0.04), DARK);
    const step = fine() ? 0.0185 : 0.018;
    front(add, w, 0.55, 0, 0.11, z + step - 0.018 + 0.004, c, { frame: FRAME });
    const oven = (y, hh, knobs) => {
      add(slabFront(w - 0.016, hh - 0.004, 0, y + 0.002, z - 0.012, 0.016), BLACK, { kind: 'screen' });
      add(plainBox(w - 0.03, 0.003, 0.003, 0, y + hh - 0.092, z + 0.0055), METAL, chrome);
      add(relief(w - 0.13, hh - 0.2, [[0, 0], [0.006, 0.003]], 0, y + 0.045, z + 0.0042), '#3a2f28', { kind: 'screen' });
      add(xcyl(0.008, w - 0.14, 0, y + hh - 0.12, z + 0.02, 10), METAL, chrome);
      for (const s of [-1, 1]) add(zcyl(0.0055, 0.018, s * (w / 2 - 0.1), y + hh - 0.12, z + 0.011, 8), METAL, chrome);
      add(card(0.08, 0.02, 0, y + hh - 0.056, z + 0.0075), '#7fd0b8', GLOSS);
      if (knobs) for (const s of [-1, 1]) add(zcyl(0.017, 0.016, s * w * 0.3, y + hh - 0.046, z + 0.012, 14), METAL, chrome);
    };
    oven(0.68, 0.58, true);
    if (h > 1.75) oven(1.28, 0.38, false);
    const y = h > 1.75 ? 1.68 : 1.28;
    if (h - y > 0.12) front(add, w, h - y, 0, y, z + 0.004, c, { vertical: -1, frame: FRAME });
  },
  dishwasher(add, w, d, h, c) {
    // столешница, стальная панель с кнопками, дверь с ручкой; на двери — полотенце
    const zf = d / 2 - 0.024;
    add(plainBox(w, h - 0.14, zf + d / 2, 0, 0.1, (zf - d / 2) / 2), c);
    add(plainBox(w - 0.02, 0.1, d - 0.1, 0, 0, -0.05), DARK);
    add(box(w, 0.04, d, 0, h - 0.04, 0, 0.007), STONE);
    add(slabFront(w - 0.006, h - 0.265, 0, 0.11, zf), c);
    add(slabFront(w - 0.006, 0.098, 0, h - 0.149, zf), STEEL, { kind: 'metal' });
    const yb = h - 0.2;
    const zb = d / 2 + 0.012;
    add(xcyl(0.008, w * 0.72, 0, yb, zb, 10), METAL, chrome);
    for (const s of [-1, 1]) add(zcyl(0.006, 0.02, s * w * 0.32, yb, d / 2 + 0.004, 8), METAL, chrome);
    add(card(0.08, 0.026, w * 0.2, h - 0.113, zf + 0.0215), '#1c3b44', { kind: 'screen' });
    if (!fine()) return;
    for (let i = 0; i < 4; i++) add(zcyl(0.0065, 0.004, -w * 0.32 + i * 0.032, h - 0.1, zf + 0.022, 10), DARK);
    towel(add, w * 0.12, yb + 0.0075, zb - 0.003, 0.24, 0.32, accent(c, 1), { back: 0.3, r: 0.0095 });
  },
  range_hood(add, w, d, h, c) {
    // купол с кромкой и коробом до потолка, снизу — кассеты фильтров и лампы
    add(box(w, 0.055, d, 0, 0, 0, 0.006), c);
    const dome = Math.min(0.24, h * 0.4);
    const kx = w * 0.17;
    const kz = d * 0.17;
    const steps = marks(0, 1, fine() ? 5 : 1).map((q) => [0.008 + (w / 2 - 0.008 - kx) * q ** 0.8, 0.055 + dome * q ** 1.25, 0.012, -d * 0.04 * q, 0.008 + (d / 2 - 0.008 - kz) * q ** 0.8]);
    add(shell(w, d, steps, 0, 0, 0, { seg: 2, close: false }), c);
    const y1 = 0.055 + dome;
    add(box(2 * kx - 0.004, Math.max(0.05, h - y1), 2 * kz - 0.004, 0, y1 - 0.004, -d * 0.04, 0.006), c);
    for (const s of [-1, 1]) add(cylinder(0.026, 0.004, s * w * 0.3, -0.005, d * 0.32, 14), null, { glow: true });
    if (!fine()) return;
    add(plainBox(2 * kx + 0.004, 0.006, 2 * kz + 0.004, 0, y1 + (h - y1) * 0.55, -d * 0.04), c);
    for (const s of [-1, 1]) {
      add(plainBox(w * 0.43, 0.004, d * 0.62, s * w * 0.23, -0.005, -d * 0.1), METAL, chrome);
      for (let i = 0; i < 7; i++) add(plainBox(w * 0.4, 0.003, d * 0.03, s * w * 0.23, -0.0085, -d * 0.36 + i * d * 0.086), DARK);
    }
    for (let i = -2; i <= 2; i++) add(zcyl(0.0065, 0.005, i * 0.03, 0.0275, d / 2 + 0.002, 10), i ? BLACK : METAL);
  },
  microwave(add, w, d, h, c) {
    // корпус, дверца с окном в раме, ручка, табло с кнопками и ручка-регулятор
    const zf = d / 2 - 0.018;
    add(box(w, h - 0.012, zf + d / 2, 0, 0.012, (zf - d / 2) / 2, 0.006), c);
    corners(w, d, 0.05, (x, z) => add(cylinder(0.014, 0.013, x, 0, z, 8), BLACK));
    const dw = w * 0.72;
    const dx = -w * 0.13;
    add(slabFront(dw, h - 0.036, dx, 0.024, zf, 0.016), BLACK, { kind: 'screen' });
    add(relief(dw - 0.09, h - 0.11, [[0, 0], [0.006, 0.003]], dx - 0.015, 0.061, zf + 0.0162), '#2c3033', { kind: 'screen' });
    add(cylinder(0.006, h * 0.6, w * 0.205, h * 0.2, d / 2 + 0.016, 8), METAL, chrome);
    for (const y of [0.24, 0.76]) add(zcyl(0.0045, 0.018, w * 0.205, h * y, d / 2 + 0.007, 6), METAL, chrome);
    const px = w * 0.375;
    add(slabFront(w * 0.21, h - 0.036, px, 0.024, zf, 0.008), BLACK);
    add(card(w * 0.15, 0.028, px, h * 0.76, zf + 0.0105), '#7fd0b8', GLOSS);
    add(zcyl(0.021, 0.014, px, h * 0.27, zf + 0.0155, 18), METAL, chrome);
    if (!fine()) return;
    for (let i = 0; i < 6; i++) add(plainBox(0.018, 0.009, 0.003, px + ((i % 3) - 1) * 0.026, h * 0.62 - (i > 2 ? 0.02 : 0), zf + 0.0095), '#8d9298', MATTE);
    for (let i = 0; i < 6; i++) add(plainBox(0.003, h * 0.3, d * 0.028, w / 2 + 0.0005, h * 0.5, -d * 0.3 + i * d * 0.06), DARK);
  },
  fridge(add, w, d, h, c) {
    // две двери с уплотнителем между ними, длинные ручки, табло; на двери — записки под магнитами
    const split = h * 0.36;
    const z = d / 2 - 0.032;
    const face = d / 2 - 0.0045;
    add(plainBox(w - 0.006, h - 0.05, d - 0.07, 0, 0.04, -0.035), c);
    add(plainBox(w - 0.04, 0.04, d - 0.12, 0, 0, -0.03), DARK);
    add(plainBox(w - 0.022, h - 0.085, 0.012, 0, 0.062, z - 0.034), '#8b9096');
    add(box(w, split - 0.056, 0.055, 0, 0.052, z, 0.012), c);
    add(box(w, h - split - 0.004, 0.055, 0, split + 0.004, z, 0.012), c);
    const hx = w / 2 - 0.05;
    for (const [y, len] of [[split - 0.38, 0.3], [split + 0.07, 0.5]]) {
      add(cylinder(0.009, len, hx, y, d / 2 + 0.018, 10), METAL, chrome);
      for (const k of [0.04, len - 0.04]) add(zcyl(0.006, 0.026, hx, y + k, d / 2 + 0.006, 8), METAL, chrome);
    }
    add(card(0.11, 0.045, -w * 0.18, h * 0.8, face + 0.003), '#1c3b44', { kind: 'screen' });
    if (!fine()) return;
    add(card(0.06, 0.01, -w * 0.18, h * 0.8 + 0.02, face + 0.0055), '#7fd0b8', GLOSS);
    for (let i = 0; i < 5; i++) add(plainBox(w - 0.1, 0.004, 0.004, 0, 0.008 + i * 0.007, d / 2 - 0.088), METAL);
    for (const s of [0.06, 0.02]) add(plainBox(0.07, s, 0.05, w / 2 - 0.07, h - s / 2 - 0.004, z - 0.03), DARK);
    const notes = [[-0.2, 0.64, 0.1, 0.13, '#f3efe6', 0.05, '#b06a4f'], [0.02, 0.66, 0.085, 0.085, '#e6cf86', -0.07, '#55697d'], [-0.04, 0.565, 0.12, 0.085, '#c4d3da', 0.03, '#6b7f66']];
    for (const [x, y, a, b, col, rz, m] of notes) {
      add(place(card(a, b, 0, -b, 0), x * w, h * y, face + 0.003, { rz }), col, MATTE);
      add(zcyl(0.011, 0.006, x * w, h * y - 0.012, face + 0.0075, 12), m, GLOSS);
    }
    for (let i = 0; i < 5; i++) add(place(card(0.07, 0.003, 0, 0, 0), -0.2 * w + 0.002, h * 0.64 - 0.045 - i * 0.015, face + 0.0045, { rz: 0.05 }), '#9b978e', MATTE);
  },
  kitchen_island(add, w, d, h, c) {
    // каменная плита со свесом под барные стулья, фасады спереди, филёнки с торцов; ваза и доска
    const bd = d - 0.24;
    const bz = d / 2 - 0.03 - bd / 2;
    const zf = bz + bd / 2 + 0.012;
    const bw = w - 0.08;
    add(plainBox(bw, h - 0.14, bd - 0.006, 0, 0.1, bz - 0.003), c);
    add(plainBox(bw - 0.04, 0.1, bd - 0.06, 0, 0, bz), DARK);
    add(box(w, 0.045, d, 0, h - 0.045, 0, 0.008), STONE);
    const n = Math.max(2, Math.round(bw / 0.6));
    const fw = bw / n;
    for (let i = 0; i < n; i++) front(add, fw, h - 0.17, -bw / 2 + fw * (i + 0.5), 0.11, zf, c, { frame: FRAME, vertical: n === 2 ? (i ? -1 : 1) : i % 2 ? -1 : 1 });
    if (!fine()) return;
    for (const s of [-1, 1]) add(place(panelFront(bd - 0.016, h - 0.16, 0, 0.105, 0, { t: 0.012, f: 0.07 }), s * (bw / 2 - 0.001), 0, bz, { ry: (s * Math.PI) / 2 }), c);
    for (let i = 0; i < n; i++) add(place(panelFront(fw - 0.004, h - 0.16, 0, 0.105, 0, { t: 0.012, f: 0.07 }), -bw / 2 + fw * (i + 0.5), 0, bz - bd / 2 + 0.001, { ry: Math.PI }), c);
    fruitBowl(add, w * 0.2, h, 0, 0.15);
    add(relief(0.36, 0.23, [[0, 0], [0, 0.014], [0.004, 0.018]], 0, -0.115, 0).rotateX(-Math.PI / 2).translate(-w * 0.22, h, 0.02), '#b48a60', MATTE);
    vase(add, -w * 0.02, h, -d * 0.12, 0.15, '#7d918c', { stems: 'twigs', seed: 11 });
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
    // бачок со скруглённой крышкой, чаша с водой, сиденье на петлях, поднятая крышка, подводка
    const tank = 0.17;
    const bd = d - tank;
    const z = -d / 2 + tank + bd / 2;
    const zt = -d / 2 + tank / 2;
    add(shell(w * 0.94, tank, [[0.02, 0.4, 0.03], [0.004, 0.44, 0.035], [0, h - 0.026, 0.035]], 0, 0, zt, { seg: 3, close: false }), c);
    add(shell(w * 0.98, tank + 0.012, [[0.006, h - 0.027, 0.035], [0, h - 0.022, 0.035], [0, h - 0.008, 0.035], [0.012, h, 0.03]], 0, 0, zt + 0.006, { seg: 3 }), c);
    add(disc(0.03, 0.02, 0.006, 0, h, zt, 18), METAL, chrome);
    add(box(w * 0.55, 0.38, tank + 0.12, 0, 0, zt + 0.06, 0.02), c);
    add(plainBox(w * 0.6, 0.03, 0.12, 0, 0.375, zt + 0.07), c);
    bowl(add, w * 0.92, bd * 0.98, 0.4, z, c);
    seatRing(add, w * 0.96, bd, 0.405, z, WHITE);
    const g = lathe([[0, 0], [0.48, 0], [0.5, 0.004], [0.5, 0.014], [0.48, 0.018], [0, 0.018]], 0, 0, 0, 24);
    const lh = Math.min(0.37, h - 0.43);
    g.scale(w * 0.9, 1, lh);
    add(place(g, 0, 0.43 + lh / 2, zt + tank / 2 + 0.034, { rx: Math.PI / 2 - 0.05 }), WHITE);
    if (!fine()) return;
    add(disc(w * 0.12, bd * 0.13, 0.003, 0, 0.185, z, 18), WATER, { opacity: 0.75 });
    for (const s of [-1, 1]) {
      add(cylinder(0.011, 0.02, s * 0.075, 0.42, -d / 2 + tank + 0.022, 10), METAL, chrome);
      add(cylinder(0.009, 0.008, s * w * 0.27, 0.05, -d / 2 + tank + 0.06, 8), METAL, chrome);
    }
    add(tube([[-w * 0.36, 0.42, zt], [-w * 0.4, 0.3, zt], [-w * 0.42, 0.2, -d / 2 + 0.03]], 0.005, 8, 5), METAL, chrome);
    add(cylinder(0.012, 0.03, -w * 0.42, 0.185, -d / 2 + 0.025, 8), METAL, chrome);
  },
  bidet(add, w, d, h, c) {
    bowl(add, w * 0.95, d * 0.86, h, d * 0.06, c);
    add(box(w * 0.7, h * 0.95, d * 0.24, 0, 0, -d / 2 + d * 0.12, 0.02), c);
    add(disc(0.02, 0.02, 0.003, 0, h * 0.445, d * 0.06, 14), METAL, chrome);
    faucet(add, 0, h * 0.94, -d / 2 + 0.08, 0.13, 0.11);
  },
  bathtub(add, w, d, h, c) {
    // цельная чаша со скруглённым бортом, вода, слив-перелив, смеситель с душевой лейкой, мостик с мелочами
    add(shell(w, d, [
      [0.035, 0, 0.09], [0.03, 0.05, 0.09], [0.012, h - 0.06, 0.1], [0.012, h - 0.04, 0.1], [0, h - 0.034, 0.1], [0, h - 0.008, 0.1], [0.007, h, 0.1],
      [0.06, h, 0.14], [0.069, h - 0.01, 0.15], [0.088, h * 0.55, 0.17], [0.12, 0.19, 0.17], [0.17, 0.14, 0.13], [0.24, 0.13, 0.08],
    ]), c);
    const wy = h * 0.62;
    const wi = 0.084 + 0.004;
    add(shell(w - 2 * wi, d - 2 * wi, [[0, wy, 0.17], [0.02, wy, 0.15]], 0, 0, 0), WATER, { opacity: 0.6 });
    add(cylinder(0.026, 0.004, -w * 0.18, 0.131, 0, 16), METAL, chrome);
    const fx = -w / 2 + 0.034;
    add(tube([[fx, h, 0], [fx, h + 0.1, 0], [fx + 0.06, h + 0.15, 0], [fx + 0.15, h + 0.11, 0]], 0.013, 14, 8), METAL, chrome);
    for (const s of [-1, 1]) {
      add(cylinder(0.02, 0.012, fx, h, s * 0.1, 14), METAL, chrome);
      add(cylinder(0.013, 0.045, fx, h + 0.012, s * 0.1, 12, 0.017), METAL, chrome);
    }
    if (!fine()) return;
    add(cylinder(0.022, 0.01, fx, h, 0, 14), METAL, chrome);
    add(place(zcyl(0.034, 0.012, 0, 0, 0, 18), -w / 2 + 0.0785, h * 0.78, 0, { ry: Math.PI / 2 }), METAL, chrome);
    // лейка на стойке
    add(cylinder(0.008, 0.07, fx, h, d * 0.27, 8), METAL, chrome);
    add(rod([fx, h + 0.075, d * 0.27], [fx + 0.1, h + 0.115, d * 0.27], 0.009, 8), METAL, chrome);
    add(place(cylinder(0.028, 0.02, 0, 0, 0, 16, 0.018), fx + 0.115, h + 0.095, d * 0.27, { rz: 0.35 }), METAL, chrome);
    // деревянный мостик: мыло, флакон, полотенце на борту
    const bx = w * 0.12;
    for (const s of [-1, 0, 1]) add(plainBox(0.05, 0.016, d - 0.03, bx + s * 0.056, h + 0.004, 0), '#a8815a', MATTE);
    for (const s of [-1, 1]) add(plainBox(0.165, 0.012, 0.025, bx, h + 0.0203, s * d * 0.38), '#a8815a', MATTE);
    dispenser(add, bx, h + 0.0205, -d * 0.2, '#7f9a90', 0.15, 0.6);
    add(box(0.08, 0.024, 0.05, bx + 0.01, h + 0.0205, d * 0.02, 0.009), '#e3c9b5', GLOSS);
    add(cylinder(0.034, 0.07, bx, h + 0.0205, d * 0.2, 16), '#ece7dd', GLOSS);
    add(cylinder(0.0015, 0.014, bx, h + 0.0905, d * 0.2, 4), '#3a3630', MATTE);
    for (let i = 0; i < 3; i++) add(box(0.05, 0.022, d * 0.42 - i * 0.012, w / 2 - 0.034, h + 0.001 + i * 0.0225, 0, 0.008), i % 2 ? '#c9d3d2' : LINEN, { kind: 'linen' });
  },
  shower(add, w, d, h) {
    // поддон, стеклянная стенка и дверь на петлях, стойка с верхней и ручной лейкой, полочка
    const white = '#eef2f4';
    add(shell(w, d, [[0, 0, 0.03], [0, 0.082, 0.03], [0.006, 0.09, 0.03], [0.034, 0.09, 0.03], [0.042, 0.08, 0.04], [0.05, 0.05, 0.05], [Math.min(w, d) * 0.4, 0.043, 0.03]], 0, 0, 0, { seg: 3 }), white, { kind: 'ceramic' });
    add(disc(0.055, 0.055, 0.004, 0, 0.0455, 0, 20), METAL, chrome);
    const gh = h - 0.105;
    const y0 = 0.092;
    const zg = d / 2 - 0.016;
    const xg = w / 2 - 0.016;
    const rail = (g) => add(g, METAL, chrome);
    // передняя сторона: узкая глухая часть и дверь с зазором
    const fix = w * 0.3;
    const dw = w - 0.036 - fix - 0.006;
    const dx = -w / 2 + 0.018 + fix + 0.006 + dw / 2;
    add(plainBox(fix, gh, 0.008, -w / 2 + 0.018 + fix / 2, y0, zg), null, { glass: true });
    add(plainBox(dw, gh - 0.012, 0.008, dx, y0 + 0.006, zg), null, { glass: true });
    add(plainBox(0.008, gh, d - 0.036, xg, y0, 0), null, { glass: true });
    rail(plainBox(w, 0.022, 0.022, 0, h - 0.022, zg));
    rail(plainBox(0.022, 0.022, d - 0.014, xg, h - 0.022, -0.007));
    for (const [x, z] of [[xg, zg], [-w / 2 + 0.011, zg], [xg, -d / 2 + 0.011]]) rail(plainBox(0.018, gh, 0.018, x, y0, z));
    const px = -w / 2 + 0.16;
    const zw = -d / 2 + 0.05;
    rail(tube([[px, 1.0, zw], [px, h - 0.25, zw], [px, h - 0.08, -d / 2 + 0.1], [px + 0.06, h - 0.08, -d / 2 + 0.32]], 0.01, 18, 8));
    rail(lathe([[0, 0], [0.11, 0], [0.112, 0.006], [0.04, 0.014], [0.014, 0.03], [0, 0.03]], px + 0.06, h - 0.115, -d / 2 + 0.32, 24));
    rail(box(0.24, 0.045, 0.045, px, 0.98, -d / 2 + 0.045, 0.01));
    add(box(0.26, 0.014, 0.1, w * 0.16, 1.15, -d / 2 + 0.055, 0.004), METAL);
    if (!fine()) return;
    // петли и ручка-скоба двери
    for (const y of [0.32, h - 0.34]) rail(plainBox(0.06, 0.06, 0.02, xg - 0.036, y, zg));
    const hx = dx - dw / 2 + 0.05;
    rail(cylinder(0.008, 0.28, hx, h * 0.46, zg + 0.034, 8));
    for (const y of [0.03, 0.25]) rail(zcyl(0.006, 0.034, hx, h * 0.46 + y, zg + 0.018, 8));
    // решётка слива, вентили, ручная лейка со шлангом
    for (let i = -2; i <= 2; i++) add(plainBox(0.005, 0.002, 0.07, i * 0.016, 0.0497, 0), DARK);
    for (const s of [-1, 1]) rail(xcyl(0.02, 0.035, px + s * 0.135, 1.0025, -d / 2 + 0.045, 14));
    rail(rod([px + 0.035, 1.42, zw + 0.02], [px + 0.05, 1.6, zw + 0.05], 0.009, 8, 0.011));
    rail(place(cylinder(0.034, 0.02, 0, 0, 0, 18, 0.026), px + 0.051, 1.6, zw + 0.052, { rx: 1.2 }));
    rail(tube([[px + 0.035, 1.42, zw + 0.02], [px + 0.06, 1.1, zw + 0.05], [px + 0.05, 0.62, zw + 0.03], [px - 0.02, 0.66, zw + 0.02], [px, 0.98, zw]], 0.006, 22, 5));
    for (const s of [-1, 1]) rail(plainBox(0.26, 0.008, 0.004, w * 0.16, 1.185, -d / 2 + 0.055 + s * 0.048));
    dispenser(add, w * 0.08, 1.164, -d / 2 + 0.055, '#7f9a90', 0.17, 1.2);
    dispenser(add, w * 0.17, 1.164, -d / 2 + 0.055, '#c9ae74', 0.14, 1.6);
    add(box(0.06, 0.03, 0.045, w * 0.25, 1.164, -d / 2 + 0.055, 0.01), '#e3c9b5', GLOSS);
  },
  washbasin(add, w, d, h, c) {
    // подвесная тумба с ящиками, литая раковина с чашей и полкой под смеситель, зеркало с подсветкой
    const bh = 0.1;
    const cab = '#d9cbb8';
    const cw = w * 0.96;
    const zf = d * 0.43;
    add(plainBox(cw, h - bh - 0.22, zf + d / 2 - 0.018, 0, 0.12, (zf - 0.018 - d / 2) / 2), cab, { kind: 'wood' });
    for (const s of [-1, 1]) add(plainBox(0.018, 0.1, zf + d / 2 - 0.018, s * (cw / 2 - 0.009), h - bh - 0.1, (zf - 0.018 - d / 2) / 2), cab, { kind: 'wood' });
    const fh = (h - bh - 0.124) / 2;
    for (let i = 0; i < 2; i++) front(add, cw, fh, 0, 0.122 + i * fh, zf, cab, { opts: { kind: 'wood' } });
    corners(w * 0.9, d * 0.8, 0.03, (x, z) => add(cylinder(0.012, 0.12, x, 0, z - d * 0.05, 10, 0.016), METAL));
    // раковина: борт, полка сзади под смеситель, скруглённая чаша
    const in0 = 0.035;
    const inz = (d - (d - 0.13)) / 2;
    const dz = 0.13 / 2 - in0;
    add(shell(w, d, [
      [0.008, h - bh, 0.03], [0, h - bh + 0.01, 0.03], [0, h - 0.007, 0.03], [0.006, h, 0.03], [in0, h, 0.05, dz, inz], [in0 + 0.007, h - 0.008, 0.055, dz, inz + 0.007],
      [in0 + 0.02, h - 0.06, 0.07, dz, inz + 0.02], [in0 + 0.05, h - 0.088, 0.07, dz, inz + 0.05], [w * 0.4, h - 0.094, 0.02, dz, d * 0.42],
    ], 0, 0, 0, { seg: 4 }), c);
    add(cylinder(0.022, 0.003, 0, h - 0.0925, dz, 16), METAL, chrome);
    faucet(add, 0, h, -d / 2 + 0.055, 0.19, 0.13);
    const mw = Math.min(w, 0.7);
    add(relief(mw, 0.72, [[0, 0], [0, 0.022], [0.006, 0.026], [0.012, 0.018]], 0, h + 0.28, -d / 2, false), METAL);
    add(card(mw - 0.022, 0.698, 0, h + 0.291, -d / 2 + 0.02), MIRROR, { kind: 'mirror' });
    if (!fine()) return;
    brushCup(add, w / 2 - 0.06, h, -d / 2 + 0.055);
    dispenser(add, -w / 2 + 0.06, h, -d / 2 + 0.055, '#7f9a90', 0.15, -0.5);
    // светильник над зеркалом
    add(plainBox(mw * 0.5, 0.012, 0.05, 0, h + 1.012, -d / 2 + 0.026), METAL);
    add(xcyl(0.013, mw * 0.56, 0, h + 1.012, -d / 2 + 0.06, 10), null, { glow: true });
  },
  washing_machine(add, w, d, h, c) {
    // люк с хромированным кольцом и выпуклым стеклом, лоток, табло, ручка программ, дверца фильтра
    const z = d / 2 - 0.032;
    add(box(w, h - 0.03, z + d / 2, 0, 0.02, (z - d / 2) / 2, 0.012), c);
    add(box(w + 0.004, 0.022, d - 0.02, 0, h - 0.022, -0.008, 0.006), c);
    corners(w, d, 0.07, (x, z1) => add(cylinder(0.02, 0.02, x, 0, z1, 10), DARK));
    const r = Math.min(w, h) * 0.29;
    const y = h * 0.44;
    // обод, уплотнитель и стекло-купол
    add(place(lathe([[r * 1.13, 0], [r * 1.12, 0.014], [r * 1.02, 0.024], [r * 0.9, 0.016], [r * 0.84, 0.002]], 0, 0, 0, fine() ? 36 : 20), 0, y, z, { rx: Math.PI / 2 }), METAL, chrome);
    add(place(lathe([[r * 0.86, 0.004], [r * 0.7, 0.018], [r * 0.4, 0.026], [0, 0.028]], 0, 0, 0, fine() ? 28 : 16), 0, y, z, { rx: Math.PI / 2 }), '#2b343d', { kind: 'screen' });
    add(plainBox(w - 0.014, 0.004, 0.004, 0, h - 0.137, z + 0.001), '#a9afb5');
    add(slabFront(w * 0.28, 0.076, -w * 0.32, h - 0.12, z, 0.007), c);
    add(zcyl(0.03, 0.004, 0.0, h - 0.082, z + 0.0015, 24), '#a9afb5');
    add(zcyl(0.024, 0.02, 0.0, h - 0.082, z + 0.0135, 20), METAL, chrome);
    add(slabFront(w * 0.26, 0.05, w * 0.3, h - 0.107, z, 0.004), '#1c3b44', { kind: 'screen' });
    if (!fine()) return;
    add(card(0.05, 0.016, w * 0.26, h - 0.09, z + 0.0065), '#7fd0b8', GLOSS);
    for (let i = 0; i < 3; i++) add(zcyl(0.0055, 0.004, w * 0.36 + i * 0.018, h - 0.082, z + 0.006, 8), '#8d9298', MATTE);
    for (let i = 0; i < 9; i++) {
      const a = -2.2 + i * 0.55;
      add(plainBox(0.003, 0.006, 0.002, Math.sin(a) * 0.036, h - 0.085 + Math.cos(a) * 0.036, z + 0.0015), '#55514c', MATTE);
    }
    add(box(w * 0.13, 0.009, 0.01, -w * 0.32, h - 0.115, z + 0.011, 0.003), DARK);
    // ручка люка и дверца фильтра
    add(box(0.022, 0.09, 0.014, r * 1.0, y - 0.045, z + 0.022, 0.005), METAL, chrome);
    add(slabFront(0.13, 0.065, w * 0.3, 0.05, z, 0.005), c);
    add(plainBox(0.03, 0.006, 0.003, w * 0.3, 0.095, z + 0.0065), DARK);
  },
  bath_cabinet(add, w, d, h, c) {
    // высокий пенал: снизу дверца, посередине открытая ниша с полотенцами, сверху дверца
    const n0 = h * 0.42;
    const n1 = h * 0.62;
    const zf = d / 2 - 0.02;
    const bd = zf + d / 2;
    const zc = (zf - d / 2) / 2;
    for (const s of [-1, 1]) add(plainBox(0.018, h - 0.08, bd, s * (w / 2 - 0.009), 0.08, zc), c);
    add(plainBox(w - 0.036, h - 0.08, 0.012, 0, 0.08, -d / 2 + 0.006), c);
    add(plainBox(w - 0.036, n0 - 0.08, bd - 0.02, 0, 0.08, zc + 0.005), c);
    add(plainBox(w - 0.036, h - n1, bd - 0.02, 0, n1, zc + 0.005), c);
    corners(w, d, 0.04, (x, z) => add(cylinder(0.011, 0.08, x, 0, z, 10, 0.015), METAL));
    front(add, w, n0 - 0.08, 0, 0.08, zf + 0.0185, c, { vertical: 1, frame: 0.05 });
    front(add, w, h - n1, 0, n1, zf + 0.0185, c, { vertical: 1, frame: 0.05 });
    // сложенные полотенца: у каждого виден сгиб
    ['#8fa9ae', '#e6ddcc', '#8fa9ae'].forEach((col, i) => {
      add(box(w - 0.1, 0.05, d - 0.1, 0, n0 + 0.001 + i * 0.0515, -0.01, 0.018), col, { kind: 'linen' });
      if (fine()) add(plainBox(w - 0.11, 0.004, 0.004, 0, n0 + 0.024 + i * 0.0515, d / 2 - 0.0595), darken(col), { kind: 'linen' });
    });
    if (fine()) dispenser(add, w * 0.2, h, 0, '#c9ae74', 0.14);
    if (fine()) basket(add, -w * 0.14, h, 0, 0.2, 0.1, Math.min(0.2, d - 0.06));
  },
  laundry_basket(add, w, d, h, c) {
    // плетёная корзина: ряды плетения чуть выступают через один, крышка с ручкой
    const seg = fine() ? 26 : 16;
    const rows = fine() ? 11 : 3;
    const prof = [[0, 0], [0.4, 0]];
    for (let i = 0; i <= rows; i++) {
      const y = (0.9 * i) / rows;
      const r = 0.43 + 0.055 * Math.min(1, i / (rows * 0.4));
      prof.push([r, y + 0.004], [r + 0.012, y + 0.45 / rows], [r, y + 0.86 / rows]);
    }
    const g = lathe(prof.filter(([, y]) => y <= 0.9), 0, 0, 0, seg);
    g.scale(w, h, d);
    add(g, c);
    const lid = lathe([[0.49, 0.905], [0.5, 0.915], [0.5, 0.94], [0.47, 0.958], [0.25, 0.975], [0, 0.98]], 0, 0, 0, seg);
    lid.scale(w, h, d);
    add(lid, lighten(c, 0.15), { kind: 'linen' });
    if (!fine()) return;
    add(ring(0.024, 0.006, 0, h * 0.98 + 0.016, 0, 'x', 14, 6), WOOD);
    // ручки по бокам
    for (const s of [-1, 1]) add(tube([[s * w * 0.485, h * 0.72, -0.05], [s * (w * 0.5 + 0.012), h * 0.74, -0.03], [s * (w * 0.5 + 0.012), h * 0.74, 0.03], [s * w * 0.485, h * 0.72, 0.05]], 0.007, 10, 5), WOOD);
  },
  boiler(add, w, d, h, c) {
    // корпус, табло, ручки, патрубки снизу с кранами и дымоход сверху
    const zf = d / 2 - 0.02;
    add(box(w, h, zf + d / 2, 0, 0, (zf - d / 2) / 2, 0.02), c);
    add(slabFront(w - 0.03, h * 0.66, 0, h * 0.315, zf - 0.004, 0.01), c);
    add(plainBox(w - 0.02, 0.003, 0.004, 0, h * 0.29, zf + 0.001), '#a9afb5');
    add(slabFront(w * 0.36, 0.07, 0, h * 0.12, zf, 0.006), SCREEN, { kind: 'screen' });
    add(card(0.07, 0.024, 0, h * 0.12 + 0.024, zf + 0.0085), '#7fd0b8', GLOSS);
    for (const s of [-1, 1]) {
      add(zcyl(0.021, 0.004, s * w * 0.32, h * 0.12 + 0.035, zf + 0.0015, 18), '#a9afb5');
      add(zcyl(0.017, 0.018, s * w * 0.32, h * 0.12 + 0.035, zf + 0.0125, 16), METAL, chrome);
    }
    ['#b5483a', '#c9a441', '#4477a5', '#8d9298'].forEach((col, i) => {
      const x = (i - 1.5) * Math.min(0.09, w * 0.2);
      add(cylinder(0.0095, 0.14, x, -0.14, -d * 0.15, 8), METAL, chrome);
      if (!fine()) return;
      add(cylinder(0.014, 0.018, x, -0.03, -d * 0.15, 8), '#b9a06a', GLOSS);
      add(cylinder(0.013, 0.03, x, -0.1, -d * 0.15, 8), '#b9a06a', GLOSS);
      add(plainBox(0.009, 0.007, 0.045, x, -0.082, -d * 0.15 + 0.022), col, GLOSS);
    });
    add(cylinder(0.05, 0.12, 0, h, -d * 0.1, 18), WHITE);
    if (fine()) for (const y of [0, 0.05]) add(cylinder(0.055, 0.014, 0, h + y, -d * 0.1, 18), WHITE);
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
    // чаша у потолка, штанга с балясиной, шесть гнутых рожков с блюдцами и плафонами
    const n = fine() ? 6 : 5;
    const r = Math.min(w, d) / 2 - 0.07;
    const seg = fine() ? 16 : 10;
    add(lathe([[0.012, 0], [0.03, 0.008], [0.058, 0.02], [0.062, 0.034], [0, 0.034]], 0, h - 0.034, 0, seg), c);
    add(cylinder(0.008, h * 0.6, 0, h * 0.38, 0, 8), c);
    add(lathe([[0, 0], [0.008, 0.01], [0.012, 0.018], [0.007, 0.026], [0.03, 0.045], [0.046, 0.075], [0.044, 0.1], [0.02, 0.135], [0.014, 0.16], [0.024, 0.172], [0.014, 0.186], [0.009, 0.24]], 0, h * 0.22, 0, seg), c);
    for (let i = 0; i < n; i++) {
      const a = (i * Math.PI * 2) / n;
      const x = Math.sin(a);
      const z = Math.cos(a);
      const p = (k, y) => [x * r * k, h * y, z * r * k];
      add(tube([p(0.1, 0.36), p(0.36, 0.27), p(0.72, 0.24), p(0.97, 0.3), p(1, 0.37)], 0.0065, 10, 5), c);
      add(lathe([[0, 0], [0.034, 0.01], [0.012, 0.014], [0.012, 0.03]], x * r, h * 0.365, z * r, 10), c);
      // плафон-тюльпан, открыт вверх
      add(lathe([[0.012, 0], [0.036, 0.013], [0.051, 0.048], [0.054, 0.08], [0.066, 0.108], [0.051, 0.08], [0.034, 0.02]], x * r, h * 0.365 + 0.024, z * r, fine() ? 12 : 8), null, { glow: true });
    }
  },
  pendant_light(add, w, d, h, c) {
    // подвес над столом: чаша у потолка, провод, металлический купол с кантом, лампа внутри
    const r = Math.min(w, d) / 2;
    const dome = Math.min(h * 0.4, r * 0.95);
    const seg = fine() ? 32 : 20;
    add(lathe([[0.01, 0], [0.04, 0.006], [0.048, 0.022], [0, 0.022]], 0, h - 0.022, 0, 18), c);
    add(cylinder(0.0035, h - dome - 0.07, 0, dome + 0.05, 0, 6), BLACK);
    add(lathe([[r * 0.985, 0], [r, 0.006], [r * 0.985, dome * 0.2], [r * 0.9, dome * 0.48], [r * 0.7, dome * 0.74], [r * 0.4, dome * 0.93], [r * 0.16, dome], [r * 0.14, dome + 0.035], [r * 0.07, dome + 0.05], [0, dome + 0.052]], 0, 0, 0, seg), c);
    add(lathe([[r * 0.97, 0.004], [r * 0.965, dome * 0.2], [r * 0.88, dome * 0.47], [r * 0.68, dome * 0.72], [r * 0.38, dome * 0.91], [0, dome * 0.95]], 0, 0, 0, seg), '#efe6d2');
    add(sphere(Math.min(0.055, r * 0.3), 0, dome * 0.4, 0, 1.1, 2), null, { glow: true });
    if (fine()) add(cylinder(0.017, dome * 0.36, 0, dome * 0.6, 0, 10), BLACK);
  },
};

/** Пальто на крючке: y — где висит, len — длина; складки к подолу, рукава, воротник и борт. */
function coat(add, x, y, z, len, depth, color) {
  const W = 0.34;
  const g = lathe([[0.5, 0], [0.47, 0.25], [0.42, 0.55], [0.41, 0.76], [0.37, 0.87], [0.24, 0.945], [0.12, 0.98], [0.1, 1]], 0, 0, 0, fine() ? 26 : 10);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = p.getY(i);
    const a = Math.atan2(p.getZ(i), p.getX(i));
    const k = 1 + 0.07 * Math.sin(a * 7) * (1 - t) ** 1.2;
    p.setXYZ(i, p.getX(i) * k * W, (t - 1) * len + 0.02, p.getZ(i) * k * depth);
  }
  g.computeVertexNormals();
  add(g.translate(x, y, z), color, CLOTH);
  for (const s of [-1, 1]) add(tube([[x + s * W * 0.3, y - len * 0.1, z], [x + s * W * 0.45, y - len * 0.24, z], [x + s * W * 0.49, y - len * 0.45, z + 0.012], [x + s * W * 0.47, y - len * 0.64, z + 0.022]], depth * 0.2, 7, 7), color, CLOTH);
  if (!fine()) return;
  const dark = darken(color);
  add(place(ring(0.05, 0.014, 0, 0, 0, 'y', 14, 5), x, y - 0.004, z, { rx: 0.35 }), dark, CLOTH);
  // борт застёжки и пуговицы по передней стороне
  for (let i = 0; i < 4; i++) {
    const t = 0.72 - i * 0.16;
    add(zcyl(0.009, 0.006, x + 0.012, y + (t - 1) * len + 0.02, z + depth * (0.425 + (0.72 - t) * 0.14) + 0.003, 8), '#3a3630', MATTE);
  }
}

/** Пара обуви носками вперёд: x, y, z — середина пары; boots — с голенищем. */
function shoes(add, x, y, z, color, boots) {
  for (const s of [-1, 1]) {
    const px = x + s * 0.052;
    add(plainBox(0.078, 0.012, 0.25, px, y, z), '#2c2925', MATTE);
    const round = { r: 0.02, crown: 0, mid: 0, seg: 1 };
    add(puff(0.076, 0.042, 0.13, px, y + 0.012, z + 0.056, round), color, MATTE);
    add(puff(0.074, boots ? 0.12 : 0.062, 0.12, px, y + 0.012, z - 0.062, round), color, MATTE);
    for (let i = 0; i < 3; i++) add(plainBox(0.034, 0.003, 0.006, px, y + 0.0555, z + 0.03 + i * 0.016), '#e4ded2', MATTE);
  }
}
