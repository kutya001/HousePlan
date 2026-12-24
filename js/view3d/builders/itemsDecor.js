/**
 * Общие мелочи для моделей мебели: книги, вазы, посуда, банки, подушки, лампы, бумаги.
 * Каждая функция сама кладёт детали через add и ничего не строит на «быстрой» графике
 * (кроме книг: без них стеллаж пустой).
 *
 * Мелочь красится по вершинам (opts.paint, см. buildItem): сколько бы цветов ни было у книг
 * и банок, предмет тратит на них одно обращение к видеокарте.
 */
import * as THREE from 'three';
import { box as plainBox, cylinder, toGeometry } from '../meshUtils.js';
import { rng } from '../random.js';
import { fine, lathe, tube, zcyl, xcyl, disc, rod, place, ring, card, relief, pillow, sheet, marks, lighten, darken } from './itemParts.js';

/** Матовая мелочь: бумага, переплёты, дерево, глина. */
export const MATTE = { paint: 'matte' };
/** Глянцевая: глазурь, фрукты, пластик, эмаль. */
export const GLOSS = { paint: 'gloss' };
/** Ткань: пледы, подушки, полотенца. */
export const CLOTH = { paint: 'fabric' };

const BOOKS = ['#7d5a48', '#55697d', '#b39a63', '#6b7f66', '#8a524a', '#d8cdb8', '#55514c', '#a97a58', '#8d9aa0', '#c9b9a0'];
const ACCENTS = ['#c19a5f', '#8a9a86', '#b06a4f', '#56697b', '#d8cbb4'];
const PAPER = '#f3efe6';
const LEAF = ['#5c7f4d', '#6f9159', '#4c6e43'];

/** Спокойный акцентный цвет под цвет предмета: у разной мебели разный, но всегда один и тот же. */
export function accent(color, k = 0) {
  let n = k;
  for (let i = 1; i < color.length; i++) n += color.charCodeAt(i) * (i + 3);
  return ACCENTS[n % ACCENTS.length];
}

/** Книга на полке: корешок, верх и бока — задней и нижней стороны не видно. Низ и корешок — в нуле. */
function volume(w, h, d) {
  const [a, b] = [-w / 2, w / 2];
  const quads = [
    [a, 0, 0, b, 0, 0, b, h, 0, a, h, 0],
    [a, h, 0, b, h, 0, b, h, -d, a, h, -d],
    [b, 0, 0, b, 0, -d, b, h, -d, b, h, 0],
    [a, 0, -d, a, 0, 0, a, h, 0, a, h, -d],
  ];
  return toGeometry(quads.flatMap((q) => [0, 1, 2, 0, 2, 3].flatMap((i) => q.slice(i * 3, i * 3 + 3))));
}

/**
 * Ряд книг на полке от x0 до x1: разная толщина и высота, тома одного издания подряд,
 * последняя книга прислонена. y — полка, zf — плоскость корешков, depth — глубина полки,
 * thick — во сколько раз толще обычного (на больших стеллажах книг меньше, но они толще).
 */
export function bookRow(add, x0, x1, y, zf, depth, maxH, seed = 1, thick = 1) {
  const r = rng(seed * 7919 + 13);
  const soft = fine();
  const wide = soft ? thick : 2;
  let x = x0;
  let left = 0;
  let b = null;
  while (true) {
    if (left <= 0) {
      left = r() < 0.3 ? 2 + Math.floor(r() * 3) : 1;
      b = { w: (0.017 + r() * 0.03) * wide, h: maxH * (0.66 + r() * 0.32), d: depth * (0.72 + r() * 0.26), c: BOOKS[Math.floor(r() * BOOKS.length)], label: r() < 0.4 };
    }
    left--;
    if (x + b.w > x1) break;
    add(volume(b.w - 0.0015, b.h, b.d).translate(x + b.w / 2, y, zf), b.c, MATTE);
    if (soft && b.label && b.w > 0.02) add(card(b.w * 0.62, b.h * 0.2, x + b.w / 2, y + b.h * 0.62, zf + 0.002), b.c === '#d8cdb8' ? '#7a4e3a' : '#e3d9c2', MATTE);
    x += b.w;
  }
  const rest = x1 - x;
  if (!soft || rest < 0.05) return;
  // наклон, при котором книга верхним углом касается соседней
  const [bw, bh, bd] = [0.022, maxH * 0.8, depth * 0.8];
  const a = Math.asin(Math.min(0.4, (rest - bw) / bh));
  const g = plainBox(bw, bh, bd, bw / 2, 0, 0);
  add(place(g, x + bh * Math.sin(a) + 0.001, y, zf - bd / 2, { rz: a }), BOOKS[(seed * 3) % BOOKS.length], MATTE);
}

/** Стопка из n книг или журналов плашмя; возвращает высоту верха. */
export function bookPile(add, x, y, z, n = 3, seed = 1, { w = 0.24, d = 0.17, t = 0.026, turn = 0 } = {}) {
  if (!fine()) return y;
  const r = rng(seed * 101 + 7);
  let top = y;
  for (let i = 0; i < n; i++) {
    const k = 1 - i * 0.07 - r() * 0.05;
    const h = t * (0.8 + r() * 0.5);
    const ry = turn + (r() - 0.5) * 0.5;
    const c = BOOKS[Math.floor(r() * BOOKS.length)];
    // переплёт и блок страниц чуть меньше него
    if (h > 0.014) {
      add(place(plainBox(w * k, 0.003, d * k), x, top, z, { ry }), c, MATTE);
      add(place(plainBox(w * k - 0.008, h - 0.006, d * k - 0.008), x, top + 0.003, z, { ry }), PAPER, MATTE);
      add(place(plainBox(w * k, 0.003, d * k), x, top + h - 0.003, z, { ry }), c, MATTE);
      add(place(plainBox(0.003, h, d * k, -(w * k) / 2 + 0.0015), x, top, z, { ry }), c, MATTE);
    } else add(place(plainBox(w * k, h, d * k), x, top, z, { ry }), i % 2 ? c : lighten(c, 0.45), MATTE);
    top += h + 0.0005;
  }
  return top;
}

/** Лист: узкая пластинка с перегибом, кончик отогнут вниз. Растёт от начала координат по +Y. */
function blade(len, wid, bend = 0.25) {
  const g = new THREE.BufferGeometry();
  const q = [[0, 0, 0], [wid / 2, len * 0.45, 0], [0, len * 0.5, wid * 0.18], [-wid / 2, len * 0.45, 0], [0, len, len * bend]];
  const pos = [0, 1, 2, 0, 2, 3, 1, 4, 2, 2, 4, 3].flatMap((i) => q[i]);
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/**
 * Ваза высотой h; stems: 'none' — пустая, 'twigs' — веточки с листьями, 'dry' — сухие травы.
 * Вместе с ветками высота около 1,9 h.
 */
export function vase(add, x, y, z, h, color, { stems = 'none', seed = 1, fat = 0.36 } = {}) {
  if (!fine()) return;
  const R = h * fat;
  add(lathe([[0, 0], [0.55, 0], [0.62, 0.03], [0.95, 0.3], [1, 0.48], [0.8, 0.72], [0.42, 0.88], [0.4, 0.94], [0.5, 1], [0.4, 0.985], [0.32, 0.9]].map(([r, q]) => [r * R, q * h]), x, y, z, 16), color, GLOSS);
  if (stems === 'none') return;
  const r = rng(seed * 31 + 5);
  const n = stems === 'dry' ? 6 : 5;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + r() * 0.8;
    const out = h * (0.2 + r() * 0.22);
    const top = h * (1.5 + r() * 0.42);
    const p0 = [x + Math.cos(a) * R * 0.15, y + h * 0.9, z + Math.sin(a) * R * 0.15];
    const p1 = [x + Math.cos(a) * out * 0.45, y + (h * 0.95 + top) / 2, z + Math.sin(a) * out * 0.45];
    const p2 = [x + Math.cos(a) * out, y + top, z + Math.sin(a) * out];
    add(tube([p0, p1, p2], 0.0018, 4, 3), stems === 'dry' ? '#a68f62' : '#6b6a45', MATTE);
    if (stems === 'dry') {
      const g = lathe([[0, 0], [0.5, 0.25], [0.42, 0.6], [0, 1]], 0, 0, 0, 5);
      g.scale(h * 0.07, h * 0.3, h * 0.07);
      add(place(g, p2[0], p2[1] - h * 0.08, p2[2], { rx: Math.sin(a) * 0.3, rz: -Math.cos(a) * 0.3 }), i % 2 ? '#d6c5a0' : '#c2ab80', MATTE);
      continue;
    }
    for (let k = 0; k < 7; k++) {
      const t = 0.25 + k * 0.12;
      const q = [0, 1, 2].map((m) => p0[m] * (1 - t) ** 2 + 2 * p1[m] * t * (1 - t) + p2[m] * t * t);
      add(place(blade(h * (0.24 - k * 0.012), h * 0.11), q[0], q[1], q[2], { rx: 0.9, ry: a + k * 2.4 }), LEAF[(i + k) % 3], MATTE);
    }
  }
}

/** Куртина листьев из земли: n листьев длиной size расходятся от точки (x, y, z). */
export function tuft(add, x, y, z, size, n = 8, seed = 1, tones = LEAF, wide = 0.26) {
  const r = rng(seed * 57 + 3);
  for (let i = 0; i < n; i++) {
    const a = i * 2.399 + seed;
    add(place(blade(size * (0.8 + r() * 0.35), size * wide, 0.2), x, y, z, { rx: 0.15 + (i / n) * 0.95, ry: a }), tones[i % tones.length], MATTE);
  }
}

/** Маленькое растение в горшке: r — радиус горшка, вместе с листьями высота около 3,4 r. */
export function potPlant(add, x, y, z, r, pot = '#d9d3c7', seed = 1) {
  if (!fine()) return;
  add(lathe([[0, 0], [0.74, 0], [0.78, 0.05], [0.96, 1.35], [1, 1.4], [0.9, 1.4], [0.86, 1.25], [0, 1.25]].map(([q, h]) => [q * r, h * r]), x, y, z, 14), pot, GLOSS);
  tuft(add, x, y + r * 1.2, z, r * 2.1, 13, seed);
}

/** Ваза с фруктами радиусом r; высота около 0,8 r. */
export function fruitBowl(add, x, y, z, r = 0.14, color = '#ece7dd') {
  if (!fine()) return;
  add(lathe([[0, 0.02], [0.36, 0.02], [0.4, 0], [0.44, 0.03], [0.8, 0.26], [1, 0.5], [0.96, 0.51], [0.72, 0.28], [0.3, 0.09], [0, 0.08]].map(([q, h]) => [q * r, h * r]), x, y, z, 22), color, GLOSS);
  const fruit = [[-0.42, 0.42, 0.16, '#b8493c'], [0.4, 0.42, 0.24, '#d99a3c'], [0.02, 0.42, -0.42, '#93a552'], [0.08, 0.44, 0.52, '#b8493c'], [-0.3, 0.44, -0.3, '#d99a3c'], [0.02, 0.76, 0.06, '#a9583f']];
  for (const [fx, fy, fz, c] of fruit) {
    const g = new THREE.SphereGeometry(r * 0.29, 9, 6);
    g.scale(1, 0.93, 1);
    g.translate(x + fx * r, y + fy * r, z + fz * r);
    add(g, c, GLOSS);
    add(cylinder(0.0014, r * 0.1, x + fx * r, y + (fy + 0.25) * r, z + fz * r, 4), '#5a4630', MATTE);
  }
}

/** Кружка или чашка с ручкой; r — радиус. */
export function mug(add, x, y, z, color = '#ece7dd', r = 0.038, turn = 0.6) {
  if (!fine()) return;
  const h = r * 2.2;
  add(lathe([[0, 0], [r * 0.8, 0], [r * 0.92, h * 0.08], [r, h], [r * 0.9, h], [r * 0.84, h * 0.78], [0, h * 0.78]], x, y, z, 14), color, GLOSS);
  const g = ring(h * 0.27, r * 0.13, r + h * 0.14, h * 0.52, 0, 'z', 10, 4);
  add(place(g, x, y, z, { ry: turn }), color, GLOSS);
}

/** Рамка с фотографией на ножке, повёрнута на ry; w × h — размер рамки. */
export function photoFrame(add, x, y, z, w = 0.15, h = 0.2, ry = 0, color = '#8b6f52') {
  if (!fine()) return;
  const turn = { rx: -0.16, ry };
  const put = (g, c) => add(place(g, x, y + 0.002, z, turn), c, MATTE);
  put(relief(w, h, [[0, 0], [0, 0.014], [0.012, 0.014], [0.014, 0.007]], 0, 0, -0.007, false), color);
  put(card(w - 0.026, h - 0.026, 0, 0.013, 0.0005), PAPER);
  // пейзаж в три полосы: небо, дальний берег, вода
  const m = w * 0.2;
  const [iw, ih] = [w - 2 * m, h - 2 * m];
  for (const [q, k, c] of [[0, 0.36, '#6f8c93'], [0.36, 0.14, '#6d7a5a'], [0.5, 0.5, '#c4d3da']]) put(card(iw, ih * k, 0, m + ih * q, 0.003), c);
  put(place(plainBox(0.03, h * 0.7, 0.003), 0, 0.004, -0.045, { rx: 0.22 }), color);
}

/** Настольная лампа с тканевым абажуром; h — полная высота, r — радиус абажура снизу. */
export function tableLamp(add, x, y, z, h = 0.4, r = 0.12, color = '#8f959b', shade = '#f2e7cf') {
  const sh = r * 1.35;
  const y1 = y + h - sh;
  if (fine()) {
    add(lathe([[0, 0], [0.5, 0], [0.52, 0.05], [0.44, 0.09], [0.12, 0.13], [0.1, 0.2], [0.3, 0.4], [0.34, 0.55], [0.2, 0.78], [0.07, 0.9], [0.06, 1.12], [0, 1.12]].map(([q, t]) => [q * r, t * (h - sh)]), x, y, z, 16), color, GLOSS);
    add(ring(r * 0.985, 0.0025, x, y1, z, 'y', 20, 3), darken(shade), { kind: 'linen' });
  } else add(cylinder(r * 0.3, h - sh, x, y, z, 8), color, { kind: 'metal' });
  add(lathe([[r, 0], [r * 0.7, sh], [r * 0.68, sh], [r * 0.97, 0.002]], x, y1, z, fine() ? 22 : 12), shade, { kind: 'linen' });
}

/** Будильник с двумя колокольчиками, высота около 11 см. */
export function alarmClock(add, x, y, z, ry = 0, color = '#5c6f73') {
  if (!fine()) return;
  const r = 0.036;
  const put = (g, c, o = GLOSS) => add(place(g, x, y, z, { ry }), c, o);
  put(zcyl(r, 0.034, 0, r + 0.012, 0, 18), color);
  put(zcyl(r * 0.86, 0.002, 0, r + 0.012, 0.0185, 18), PAPER, MATTE);
  for (const [a, len] of [[-0.95, 0.5], [1.05, 0.72]]) put(rod([0, r + 0.012, 0.021], [Math.sin(a) * r * len, r + 0.012 + Math.cos(a) * r * len, 0.021], 0.0014, 4), '#2f3236', MATTE);
  for (const s of [-1, 1]) {
    put(place(new THREE.SphereGeometry(0.014, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2), s * 0.022, 2 * r + 0.012, 0, { rz: -s * 0.5 }), '#b9a06a');
    put(rod([s * 0.024, 0, 0], [s * 0.016, 0.02, 0], 0.004, 5), color);
  }
}

/** Листы бумаги с ручкой. */
export function papers(add, x, y, z, ry = 0) {
  if (!fine()) return;
  add(place(plainBox(0.21, 0.004, 0.297), x, y, z, { ry }), PAPER, MATTE);
  add(place(plainBox(0.21, 0.002, 0.297), x + 0.012, y + 0.0045, z + 0.01, { ry: ry + 0.12 }), '#fbf9f4', MATTE);
  for (let i = 0; i < 6; i++) add(place(plainBox(0.15 - (i === 5 ? 0.07 : 0), 0.0004, 0.003, i === 5 ? -0.035 : 0, 0, -0.1 + i * 0.022), x + 0.012, y + 0.0068, z + 0.01, { ry: ry + 0.12 }), '#9b978e', MATTE);
  add(place(xcyl(0.004, 0.14, 0, 0.004, 0, 6), x + 0.03, y + 0.0068, z + 0.07, { ry: ry + 0.7 }), '#34495c', GLOSS);
}

/** Стакан с карандашами. */
export function penCup(add, x, y, z, color = '#5c6f73') {
  if (!fine()) return;
  add(lathe([[0, 0], [0.034, 0], [0.036, 0.1], [0.033, 0.1], [0.031, 0.02], [0, 0.02]], x, y, z, 14), color, GLOSS);
  ['#c19a5f', '#b06a4f', '#3f566e', '#5d7359'].forEach((c, i) => {
    const a = i * 1.7;
    add(rod([x - Math.cos(a) * 0.012, y + 0.02, z - Math.sin(a) * 0.012], [x + Math.cos(a) * 0.026, y + 0.15 + (i % 2) * 0.015, z + Math.sin(a) * 0.026], 0.0035, 5), c, MATTE);
  });
}

/** Банки для круп с деревянными крышками, ряд по X: sizes — высоты. */
export function jars(add, x, y, z, sizes, color = '#ece7dd', r = 0.048) {
  if (!fine()) return;
  sizes.forEach((h, i) => {
    const px = x + i * (r * 2 + 0.014);
    add(lathe([[0, 0], [r * 0.9, 0], [r, 0.008], [r, h - 0.02], [r * 0.9, h - 0.01], [0, h - 0.01]], px, y, z, 16), color, GLOSS);
    add(cylinder(r * 0.94, 0.016, px, y + h - 0.01, z, 16), '#a8815a', MATTE);
    add(cylinder(0.009, 0.012, px, y + h + 0.006, z, 8), '#a8815a', MATTE);
  });
}

/** Разделочные доски, прислонённые к стене: zw — плоскость стены. */
export function boards(add, x, y, zw) {
  if (!fine()) return;
  const lean = (w, h, t, px, off, c) => {
    const a = 0.16;
    add(place(relief(w, h, [[0, 0], [0, t - 0.004], [0.004, t]]), px, y + 0.002, zw + off + h * Math.sin(a), { rx: -a }), c, MATTE);
  };
  lean(0.3, 0.25, 0.018, x, 0.004, '#a57c54');
  lean(0.17, 0.2, 0.015, x + 0.1, 0.034, '#c9a578');
}

/** Чайник: корпус, крышка, ручка дугой, носик. steel — электрический на подставке. */
export function kettle(add, x, y, z, color = '#a9473b', turn = 0) {
  const put = (g, c, o = GLOSS) => add(place(g, x, y, z, { ry: turn }), c, o);
  put(lathe([[0, 0], [0.078, 0], [0.09, 0.012], [0.09, 0.035], [0.078, 0.09], [0.05, 0.122], [0.046, 0.122], [0.03, 0.134], [0, 0.138]], 0, 0, 0, fine() ? 20 : 10), color);
  put(tube([[0.07, 0.055, 0], [0.105, 0.085, 0], [0.12, 0.122, 0]], 0.011, 6, 7), color);
  put(tube([[-0.062, 0.1, 0], [-0.045, 0.175, 0], [0.02, 0.2, 0], [0.06, 0.16, 0], [0.058, 0.108, 0]], 0.0065, 14, 6), '#26282b', MATTE);
  if (fine()) put(place(new THREE.SphereGeometry(0.011, 8, 5), 0, 0.146, 0), '#26282b', MATTE);
}

/** Флакон с дозатором (мыло, лосьон), высота h. */
export function dispenser(add, x, y, z, color = '#7f9a90', h = 0.15, turn = 0.4) {
  if (!fine()) return;
  const r = h * 0.2;
  add(lathe([[0, 0], [r * 0.94, 0], [r, 0.006], [r, h * 0.62], [r * 0.4, h * 0.72], [r * 0.4, h * 0.76], [0, h * 0.76]], x, y, z, 14), color, GLOSS);
  add(cylinder(r * 0.16, h * 0.16, x, y + h * 0.76, z, 6), '#d9dcde', GLOSS);
  add(place(plainBox(r * 1.5, h * 0.055, r * 0.5, r * 0.5), x, y + h * 0.92, z, { ry: turn }), '#d9dcde', GLOSS);
}

/** Стакан с зубными щётками. */
export function brushCup(add, x, y, z, color = '#ece7dd') {
  if (!fine()) return;
  add(lathe([[0, 0], [0.029, 0], [0.033, 0.095], [0.03, 0.095], [0.026, 0.012], [0, 0.012]], x, y, z, 14), color, GLOSS);
  for (const [s, c] of [[-1, '#5f86a3'], [1, '#b06a4f']]) {
    add(rod([x - s * 0.012, y + 0.014, z], [x + s * 0.024, y + 0.17, z + 0.006 * s], 0.0035, 5), c, GLOSS);
    add(place(plainBox(0.01, 0.024, 0.009), x + s * 0.0245, y + 0.155, z + 0.006 * s + 0.004, { rz: -s * 0.22 }), '#f7f7f4', MATTE);
  }
}

/** Полотенце, перекинутое через перекладину вдоль X: y — её верх, z — ось, len — свес вперёд. */
export function towel(add, x, y, z, w, len, color, { back = 0.6, r = 0.012 } = {}) {
  if (!fine()) return;
  const fold = (u) => 0.0035 * Math.sin((u / w) * 19);
  const g = sheet(marks(-w / 2, w / 2, 8), [-back * len, -len * 0.2, -0.008, 0, 0.008, len * 0.25, len * 0.6, len], (u, v) => {
    const down = Math.max(0, Math.abs(v) - 0.008);
    return [x + u * (1 - 0.03 * (down / len)), y - down + 0.002, z + Math.sign(v) * (Math.abs(v) > 0.001 ? r : 0) + fold(u) * Math.min(1, down / 0.05)];
  });
  add(g, color, CLOTH);
  // кайма у нижнего края
  add(sheet(marks(-w / 2, w / 2, 8), [len * 0.84, len * 0.9], (u, v) => [x + u * 0.972, y - v + 0.01, z + r + 0.0025 + fold(u)]), darken(color), CLOTH);
}

/** Декоративная подушка у спинки: стоит нижним краем в точке (x, y, z), откинута назад на lean. */
export function throwPillow(add, x, y, z, size, color, { lean = 0.3, ry = 0, rz = 0, t = 0.15, h = size } = {}) {
  if (!fine()) return;
  const g = pillow(size, h, t, { nx: 8, ny: 6, dent: 0.07 });
  if (rz) g.rotateZ(rz);
  g.translate(0, h / 2 - 0.01, 0);
  add(place(g, x, y, z, { rx: -lean, ry }), color, CLOTH);
}

/** Плетёная корзина или короб на полке: w × h × d, x — центр, y — низ. */
export function basket(add, x, y, z, w, h, d, color = '#b99b72') {
  if (!fine()) return;
  const n = Math.max(3, Math.round(h / 0.028));
  for (let i = 0; i < n; i++) {
    const k = 0.94 + 0.06 * (i / n);
    add(plainBox(w * k, h / n - 0.003, d * k, x, y + (h * i) / n, z), i % 2 ? color : darken(color), MATTE);
  }
  add(relief(w * 0.3, h * 0.16, [[0, 0], [0.004, 0.003]], x, y + h * 0.66, z + d / 2 - 0.001), '#4a3d30', MATTE);
}

/** Поднос с двумя чашками. */
export function tray(add, x, y, z, w = 0.34, d = 0.22, color = '#7a5b41') {
  if (!fine()) return;
  add(plainBox(w, 0.008, d, x, y, z), color, MATTE);
  for (const s of [-1, 1]) {
    add(plainBox(w, 0.018, 0.008, x, y + 0.008, z + s * (d / 2 - 0.004)), color, MATTE);
    add(plainBox(0.008, 0.018, d - 0.016, x + s * (w / 2 - 0.004), y + 0.008, z), color, MATTE);
  }
  for (const [dx, dz, t] of [[-0.24, 0.12, 2.4], [0.02, -0.2, 0.5]]) {
    add(disc(0.055, 0.055, 0.005, x + dx * w, y + 0.0085, z + dz * d, 16), '#ece7dd', GLOSS);
    mug(add, x + dx * w, y + 0.014, z + dz * d, '#ece7dd', 0.032, t);
  }
}
