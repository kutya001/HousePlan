/**
 * Модели раздела «Торговля и офис»: магазины, фуд-корт, детская зона, кинозал, вестибюль.
 * Каталог, цены и значки — в model/catalogTrade.js, товар на полках — tradeGoods.js, надписи — ../signText.js.
 * Локальная система — как у остальной мебели: X — ширина, Y — вверх, Z — глубина, «спинка» на −Z.
 * Почти всё красится по вершинам (opts.paint): таких предметов на этаже сотни. Длинный предмет
 * не растягивается, а повторяет секции.
 */
import * as THREE from 'three';
import { box as plainBox, cylinder, extrudePolygon } from '../meshUtils.js';
import { rng } from '../random.js';
import { itemProp } from '../../model/itemProps.js';
import { PIT_RIM, TRAMPOLINE_TOP, TURNSTILE_POST } from '../../model/catalogTrade.js';
import { fine, card, place, puff, rod, ring, lathe, sheet, marks, xcyl, lighten, darken } from './itemParts.js';
import { BRIGHT, CLOTH, GLOSS, LIT, MATTE, WEAR, ball, bottle, can, flat, garment, goodsRow, hangRow, loft, oval, pack, screen, wire } from './tradeGoods.js';
import { signFaces, signMaterial } from '../signText.js';

const METAL = { paint: 'metal' };
const WOOD = { paint: 'wood' };
const MIRROR = { paint: 'mirror' };
const GLASS = { glass: true };
const STEEL = '#b9bec4';
const INK = '#26292d';
const PALE = '#f3f3f1';
const WARM = '#ffe9c4';
const COOL = '#eef6fb';

/** Деталь, развёрнутая спиной к покупателю с другой стороны: вторая сторона стеллажа, прилавки по кругу. */
const turned = (add, ry, x = 0, z = 0) => (g, c, o) => add(place(g, x, 0, z, { ry }), c, o);

/** Щит с профилем [[z, y], …] от x0 до x1: боковины автоматов и витрин. */
function slab(profile, x0, x1) {
  const g = extrudePolygon(profile.map(([z, y]) => ({ x: z, y })), x0, x1);
  const p = g.attributes.position;
  const n = g.attributes.normal;
  // (z, x, y) → (x, y, z): перестановка по кругу, грани не выворачиваются
  for (const a of [p, n]) for (let i = 0; i < a.count; i++) a.setXYZ(i, a.getY(i), a.getZ(i), a.getX(i));
  return g;
}

/** Вывеска: коробка-плашка и надпись на лице. z — задняя сторона, faces — свои лица вместо одного переднего. */
function sign(add, text, c, w, h, t, x, y, z) {
  add(plainBox(w, h, t - 0.004, x, y, z + (t - 0.004) / 2), darken(c), GLOSS);
  add(signFaces([{ x, y: y + 0.012, z: z + t, w: w - 0.024, h: h - 0.024 }]), null, { material: signMaterial(text, c, (w - 0.024) / (h - 0.024)) });
}

/** Стул фуд-корта: гнутая скорлупа на четырёх ножках; спинка — на −Z от точки. */
function cafeChair(add, x, z, ry, c) {
  const put = turned(add, ry, x, z);
  const us = marks(-0.5, 0.5, 2);
  // сиденье переходит в спинку одним листом
  const line = [[0.2, 0.43], [0.16, 0.45], [-0.1, 0.44], [-0.17, 0.48], [-0.205, 0.62], [-0.22, 0.77]];
  put(sheet(us, marks(0, line.length - 1, line.length - 1), (u, v) => {
    const [zz, y] = line[v];
    return [u * (v > 4 ? 0.34 : 0.4), y + Math.abs(u) * (v < 4 ? 0.03 : 0), zz + (v >= 4 ? Math.abs(u) * 0.05 : 0)];
  }), c, GLOSS);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) put(rod([sx * 0.13, 0.44, sz * 0.11], [sx * 0.185, 0, sz * 0.17], 0.013, 4, 0.009), '#c9a273', MATTE);
}

/** Касса: корпус, экран продавцу (на −Z) и покупателю, ящик. y — столешница. */
function till(add, x, y, z, ry = Math.PI) {
  const put = turned(add, ry, x, z);
  put(plainBox(0.3, 0.07, 0.3, 0, y, 0), INK, GLOSS);
  put(plainBox(0.04, 0.16, 0.04, 0, y + 0.07, -0.05), INK, GLOSS);
  screen(put, 0.32, 0.21, 0, y + 0.16, 0.01, 0.025, '#3f7fa8', -0.3);
  // терминал для карты — с другой стороны
  if (!fine()) return;
  put(place(plainBox(0.075, 0.025, 0.15, 0, 0, 0), 0.26, y + 0.03, -0.08, { rx: 0.35 }), '#3a3f45', GLOSS);
  put(place(flat(0.055, 0.05, 0, 0.026, 0.035), 0.26, y + 0.03, -0.08, { rx: 0.35 }), '#8fd0e0', LIT);
}

/** Полоса света под полкой или козырьком, лицом вниз и вперёд. */
const lightBar = (add, w, x, y, z, c = WARM) => add(pack(w, 0.018, 0.03, x, y, z), c, LIT);

const LEAF = ['#4f7d46', '#6a9654', '#3f6b43', '#7fa65d'];

/** Лист на дуге: от основания наружу по углу a и вниз кончиком. */
function frond(add, x, y, z, a, len, rise, wid, c) {
  const [ca, sa] = [Math.cos(a), Math.sin(a)];
  add(sheet([-1, 0, 1], [0, 0.4, 0.75, 1], (u, v) => {
    const out = len * v;
    const half = wid * [0.35, 1, 0.8, 0.05][v === 0 ? 0 : v < 0.5 ? 1 : v < 1 ? 2 : 3];
    return [x + ca * out - sa * u * half, y + rise * (v * 1.75 - v * v * 0.95) + (u ? half * 0.3 : 0), z + sa * out + ca * u * half];
  }), c, MATTE);
}

const FRUIT = [
  ['#d2382f', 0.045, 1], // яблоки
  ['#f08a24', 0.047, 1], // апельсины
  ['#e8c63a', 0.04, 1.25], // лимоны, груши
  ['#c8352b', 0.042, 0.88], // помидоры
  ['#5b8f3a', 0.062, 0.95], // капуста, арбузы
  ['#6b3f7c', 0.04, 1.35], // баклажаны, слива
  ['#b98a55', 0.043, 0.85], // картофель
  ['#8fbf3f', 0.045, 1], // зелёные яблоки
];

/** Что лежит на островке: по его надписи. */
const islandGoods = (text = '') =>
  /коф|чай|слад|морож|выпеч|пончик|орех|сок/i.test(text)
    ? ['grocery', 'grocery']
    : /парф|космет|маникюр/i.test(text)
      ? ['cosmetics', 'cosmetics']
      : /сувенир|подар|игруш/i.test(text)
        ? ['toys', 'home']
        : ['tech', 'cosmetics'];

export const TRADE = {
  // ── Магазин ──
  clothes_rail(add, w, d, h, c) {
    const y = h - 0.02;
    const x = w / 2 - 0.02;
    add(xcyl(0.016, w - 0.04, 0, y, 0, 8), c, METAL);
    for (const s of [-1, 1]) {
      add(rod([s * x, 0.06, 0], [s * x, y, 0], 0.016, 8), c, METAL);
      add(plainBox(0.03, 0.03, d, s * x, 0.045, 0), c, METAL);
      if (fine()) for (const q of [-1, 1]) add(place(cylinder(0.022, 0.02, 0, 0, 0, 7), s * x + 0.01, 0.022, q * (d / 2 - 0.03), { rz: Math.PI / 2 }), INK, GLOSS);
    }
    add(plainBox(w - 0.04, 0.022, 0.022, 0, 0.1, 0), c, METAL);
    hangRow(add, -w / 2 + 0.05, w / 2 - 0.05, y, 0, { step: 0.07, depth: d, drop: h - 0.12, seed: Math.round(w * 10 + h * 7) });
  },

  mannequin(add, w, d, h, c) {
    const k = h / 1.85;
    const s = Math.min(w, d) / 0.5;
    const skin = '#ece6dc';
    const at = (x, y, z, rx, rz, n = 10) => oval(x * s, y * k, z * s, rx * s, rz * s, n);
    const trousers = '#3a3f4a';
    add(cylinder(0.19 * s, 0.018, 0, 0, 0, fine() ? 24 : 12), STEEL, METAL);
    add(rod([0.085 * s, 0.01, -0.03 * s], [0.085 * s, 0.5 * k, -0.05 * s], 0.008, 5), STEEL, METAL);
    for (const q of [-1, 1]) {
      // туфля и нога в брюках
      add(loft([[-0.055, 0.018], [-0.04, 0.05], [0.0, 0.06]].map(([, y], i) => at(q * 0.085, y, 0.035 - i * 0.02, 0.036, [0.095, 0.088, 0.05][i], 8))), '#6b4a34', GLOSS);
      add(loft([at(q * 0.085, 0.055, 0, 0.055, 0.062, 8), at(q * 0.085, 0.45, 0, 0.062, 0.068, 8), at(q * 0.08, 0.72, 0, 0.082, 0.09, 8), at(q * 0.07, 0.88, 0, 0.078, 0.088, 8)]), trousers, CLOTH);
      // рукав и кисть: рука чуть отведена
      add(loft([at(q * 0.232, 0.86, 0.05, 0.036, 0.04, 8), at(q * 0.235, 1.08, 0.0, 0.044, 0.05, 8), at(q * 0.21, 1.34, -0.01, 0.052, 0.06, 8), at(q * 0.165, 1.45, -0.01, 0.05, 0.055, 8)], { cap: false }), c, CLOTH);
      add(loft([at(q * 0.23, 0.74, 0.075, 0.014, 0.024, 6), at(q * 0.231, 0.8, 0.065, 0.022, 0.034, 6), at(q * 0.232, 0.87, 0.05, 0.024, 0.026, 6)]), skin, GLOSS);
    }
    // рубашка или жакет, распахнутый ворот
    add(loft([at(0, 0.8, 0, 0.178, 0.122), at(0, 0.95, 0, 0.165, 0.115), at(0, 1.1, 0, 0.148, 0.103), at(0, 1.28, 0.005, 0.178, 0.118), at(0, 1.42, 0, 0.18, 0.095), at(0, 1.475, -0.005, 0.105, 0.07), at(0, 1.5, -0.005, 0.062, 0.058)]), c, CLOTH);
    add(loft([at(0, 1.48, 0, 0.05, 0.05, 8), at(0, 1.6, 0.005, 0.044, 0.046, 8)], { cap: false }), skin, GLOSS);
    add(loft([at(0, 1.57, 0.02, 0.03, 0.035, 9), at(0, 1.62, 0.022, 0.058, 0.07, 9), at(0, 1.7, 0.012, 0.074, 0.09, 9), at(0, 1.78, 0.002, 0.07, 0.088, 9), at(0, 1.835, -0.004, 0.04, 0.05, 9), at(0, 1.85, -0.005, 0.004, 0.005, 9)]), skin, GLOSS);
    if (!fine()) return;
    // шарф, полы жакета и пуговицы
    const accent = WEAR[(c.charCodeAt(1) + c.charCodeAt(4)) % WEAR.length];
    add(ring(0.068 * s, 0.022 * s, 0, 1.49 * k, 0.004, 'y', 12, 6), accent, CLOTH);
    add(place(plainBox(0.055 * s, 0.3 * k, 0.014, 0, 0, 0), 0.035 * s, 1.18 * k, 0.12 * s, { rx: -0.03 }), accent, CLOTH);
    add(plainBox(0.006, 0.34 * k, 0.004, -0.012 * s, 0.83 * k, 0.121 * s), darken(darken(c)), MATTE);
  },

  shop_shelf(add, w, d, h, c, it) {
    const goods = itemProp(it, 'goods');
    const n = Math.max(1, Math.round(w / 1.0));
    const s = w / n;
    const base = 0.13;
    const rail = lighten(c, 0.1);
    add(plainBox(w - 0.02, base - 0.02, d - 0.06, 0, 0, 0), '#5b636a', MATTE);
    add(plainBox(w - 0.02, h - base, 0.03, 0, base, 0), c, MATTE);
    for (let i = 0; i <= n; i++) add(plainBox(0.035, h, 0.07, Math.min(w / 2 - 0.0175, Math.max(-w / 2 + 0.0175, -w / 2 + s * i)), 0, 0), '#8b9299', METAL);
    add(plainBox(w, 0.03, 0.09, 0, h - 0.03, 0), c, GLOSS);
    // полки: внизу глубокая, выше уже; последняя — под самым верхом стеллажа
    const rows = Math.max(2, Math.round((h - base) / 0.36));
    const step = (h - base - 0.02) / rows;
    const tag = { grocery: '#d9443a', clothes: '#4a5560', shoes: '#4a5560', cosmetics: '#c98a9a', tech: '#2f6f9f', toys: '#f2b632', home: '#8fa096', books: '#7a5236', drugs: '#2f9e6b' }[goods];
    for (const side of [0, 1]) {
      const put = turned(add, side * Math.PI);
      for (let j = 0; j < rows; j++) {
        const y = base + step * j;
        const dep = d / 2 - (j ? 0.07 : 0.01);
        put(plainBox(w - 0.02, 0.022, dep - 0.02, 0, y - 0.022, 0.015 + (dep - 0.02) / 2), rail, MATTE);
        put(card(w - 0.02, 0.034, 0, y - 0.034, dep), tag, GLOSS);
        if (fine()) for (let i = 0; i < n * 3; i++) put(card(0.055, 0.026, -w / 2 + (s / 3) * (i + 0.5) + 0.03 * ((i * 7 + j) % 3), y - 0.03, dep + 0.002), '#fbfbf8', MATTE);
        for (let i = 0; i < n; i++) goodsRow(put, goods, { x0: -w / 2 + s * i + 0.03, x1: -w / 2 + s * (i + 1) - 0.02, y, z: dep, d: dep - 0.04, h: step - 0.03, i: j, last: j === rows - 1, k: 1.25 }, i * 17 + j * 5 + side * 71 + 3);
      }
    }
  },

  shop_wall(add, w, d, h, c, it) {
    const goods = itemProp(it, 'goods');
    const n = Math.max(1, Math.round(w / 1.0));
    const s = w / n;
    const zb = -d / 2;
    const zf = d / 2;
    const head = 0.2;
    add(plainBox(w, h, 0.03, 0, 0, zb + 0.015), lighten(c, 0.3), MATTE);
    add(plainBox(w, 0.1, d - 0.05, 0, 0, -0.025), darken(c), MATTE);
    for (let i = 0; i <= n; i++) add(plainBox(0.03, h, d, Math.min(w / 2 - 0.015, Math.max(-w / 2 + 0.015, -w / 2 + s * i)), 0, 0), c, GLOSS);
    // козырёк с подсветкой
    add(plainBox(w, head, d * 0.8, 0, h - head, zb + d * 0.4 + 0.02), c, GLOSS);
    lightBar(add, w - 0.08, 0, h - head - 0.02, zb + d * 0.74);
    add(card(w - 0.1, 0.012, 0, h - head * 0.55, zb + d * 0.8 + 0.022), WARM, LIT);
    const top = h - head - 0.03;
    const shelf = (y, i, dep = d - 0.06) => {
      const x = -w / 2 + s * (i + 0.5);
      add(plainBox(s - 0.03, 0.024, dep, x, y - 0.024, zb + 0.03 + dep / 2), lighten(c, 0.15), MATTE);
      add(card(s - 0.03, 0.026, x, y - 0.025, zb + 0.032 + dep), darken(c), GLOSS);
    };
    for (let i = 0; i < n; i++) {
      const [x0, x1] = [-w / 2 + s * i + 0.03, -w / 2 + s * (i + 1) - 0.03];
      const row = (y, hh, j, last = false, dep = d - 0.06) => {
        if (j) shelf(y, i, dep);
        goodsRow(add, goods, { x0, x1, y, z: zb + 0.03 + dep, d: dep - 0.02, h: hh, i: j, last }, i * 23 + j * 7 + 11);
      };
      if (goods === 'clothes') {
        // вверху стопки, ниже штанга: то ряд вешалок, то образы лицом
        row(0.1, 0.26, 0);
        const y1 = Math.min(top - 0.24, 1.72);
        row(y1, top - y1, 2, true, d - 0.12);
        const bar = y1 - 0.1;
        add(xcyl(0.012, x1 - x0 + 0.02, (x0 + x1) / 2, bar, 0.02, 6), STEEL, METAL);
        if (i % 2 === 0) hangRow(add, x0 + 0.02, x1 - 0.02, bar, 0.01, { step: 0.066, seed: 5 + i * 3, depth: d - 0.04, drop: bar - 0.4 });
        else {
          const m = Math.max(1, Math.floor((x1 - x0) / 0.46));
          for (let q = 0; q < m; q++) {
            const x = x0 + ((x1 - x0) * (q + 0.5)) / m;
            const cut = ['coat', 'dress', 'shirt'][(q + i) % 3];
            const col = WEAR[(q * 5 + i * 3) % WEAR.length];
            const k = Math.min(0.8, (bar - 0.5) / 1.05);
            if (cut === 'shirt') add(place(garment('trousers', k * 0.8, 0.05), x, bar - 0.08 - 0.5 * k, 0.03), WEAR[(q * 3 + i + 9) % WEAR.length], CLOTH);
            add(place(garment(cut, k, 0.07), x, bar - 0.08, 0.05), col, CLOTH);
            add(pack(0.006, 0.09, 0.006, x, bar - 0.085, 0.03), STEEL, METAL);
          }
        }
        continue;
      }
      const rows = Math.max(2, Math.round((top - 0.1) / ({ cosmetics: 0.3, drugs: 0.3, tech: 0.44, toys: 0.4 }[goods] || 0.36)));
      const step = (top - 0.1) / rows;
      for (let j = 0; j < rows; j++) row(0.1 + step * j, step - 0.035, j, j === rows - 1, j ? d - 0.08 : d - 0.05);
    }
  },

  display_counter(add, w, d, h, c) {
    const y0 = h * 0.42;
    const n = Math.max(1, Math.round(w / 0.8));
    const s = w / n;
    const [zf, zb] = [d / 2, -d / 2];
    add(plainBox(w - 0.06, 0.07, d - 0.08, 0, 0, 0), INK, MATTE);
    add(plainBox(w, y0 - 0.07, d, 0, 0.07, 0), c, WOOD);
    add(plainBox(w - 0.03, 0.012, d - 0.03, 0, y0, 0), '#efe9df', MATTE);
    // стекло: перед, бока, верх; сзади — дверцы для продавца
    const gy = y0 + 0.012;
    const gh = h - gy - 0.012;
    add(card(w - 0.02, gh, 0, gy, zf - 0.01), null, GLASS);
    for (const q of [-1, 1]) add(place(card(d - 0.02, gh, 0, 0, 0), q * (w / 2 - 0.01), gy, 0, { ry: Math.PI / 2 }), null, GLASS);
    add(plainBox(w, 0.012, d, 0, h - 0.012, 0), null, GLASS);
    add(card(w - 0.04, gh, 0, gy, zb + 0.012), lighten(c, 0.12), WOOD);
    for (const x of [-1, 1]) for (const z of [-1, 1]) add(plainBox(0.016, gh, 0.016, x * (w / 2 - 0.008), gy, z * (d / 2 - 0.008)), STEEL, METAL);
    for (const z of [-1, 1]) add(plainBox(w, 0.014, 0.014, 0, h - 0.026, z * (d / 2 - 0.007)), STEEL, METAL);
    lightBar(add, w - 0.06, 0, h - 0.044, zf - 0.02);
    const ym = gy + gh * 0.52;
    add(plainBox(w - 0.04, 0.008, d * 0.6, 0, ym, -d * 0.12), null, GLASS);
    // украшения и часы на подставках, сумочки внизу
    const r = rng(Math.round(w * 100));
    for (let i = 0; i < n; i++) {
      const x0 = -w / 2 + s * i;
      for (let q = 0; q < 4; q++) {
        const x = x0 + (s * (q + 0.5)) / 4;
        const gold = r() < 0.6 ? '#d2a63f' : '#d5d9dc';
        // бархатный планшет с кольцами
        add(place(pack(s * 0.2, 0.014, 0.16, 0, 0, 0.08), x, gy + 0.015, zf - 0.13, { rx: 0.25 }), ['#3a2f4a', '#6e2f3a', '#2e4a44'][(q + i) % 3], MATTE);
        if (fine()) for (let k = 0; k < 6; k++) add(can(0.009, 0.012, x + ((k % 3) - 1) * s * 0.06, gy + 0.028 + (k > 2 ? 0.012 : 0), zf - 0.1 - (k > 2 ? 0.06 : 0), 5), gold, METAL);
        // бюст с ожерельем или часы на столбике
        if ((q + i) % 2) {
          add(loft([oval(x, ym + 0.009, -d * 0.12, 0.035, 0.03, 7), oval(x, ym + 0.05, -d * 0.12, 0.05, 0.03, 7), oval(x, ym + 0.1, -d * 0.13, 0.018, 0.018, 7), oval(x, ym + 0.14, -d * 0.13, 0.016, 0.016, 7)]), '#2f2b33', MATTE);
          add(place(ring(0.036, 0.0035, 0, 0, 0, 'z', 9, 3), x, ym + 0.078, -d * 0.12 + 0.03, { rx: -0.45 }), gold, METAL);
        } else {
          add(place(can(0.026, 0.06, 0, 0, 0, 8), x - 0.03, ym + 0.036, -d * 0.12, { rz: -Math.PI / 2 }), '#efe9df', MATTE);
          add(place(can(0.021, 0.01, 0, 0, 0, 9), x, ym + 0.036, -d * 0.12 + 0.026, { rx: Math.PI / 2 }), gold, METAL);
          add(place(can(0.016, 0.0015, 0, 0, 0, 9), x, ym + 0.036, -d * 0.12 + 0.036, { rx: Math.PI / 2 }), '#22303c', GLOSS);
        }
      }
    }
  },

  checkout(add, w, d, h, c) {
    const top = Math.min(0.86, h * 0.7);
    const zf = d / 2;
    const dep = d * 0.5;
    const z = zf - dep / 2;
    // лента занимает всё, что левее кассы
    const rx = w / 2 - 0.62;
    const x0 = -w / 2;
    const beltW = rx - 0.16 - x0;
    add(plainBox(w - 0.06, 0.09, dep - 0.06, 0, 0, z), INK, MATTE);
    add(plainBox(w, top - 0.13, dep, 0, 0.09, z), '#eceeef', GLOSS);
    add(card(w, 0.09, 0, top - 0.3, zf + 0.0025), c, GLOSS);
    for (const q of [-1, 1]) add(place(card(dep, 0.09, 0, 0, 0), q * (w / 2 + 0.0025), top - 0.3, z, { ry: Math.PI / 2 }), c, GLOSS);
    add(plainBox(w, 0.04, dep, 0, top - 0.04, z), STEEL, METAL);
    add(flat(beltW - 0.08, dep - 0.12, x0 + beltW / 2 + 0.02, top + 0.0045, z), '#2b2e32', MATTE);
    for (const q of [-1, 1]) add(plainBox(beltW - 0.04, 0.02, 0.025, x0 + beltW / 2 + 0.02, top, z + q * (dep / 2 - 0.025)), STEEL, METAL);
    // покупки на ленте и разделитель
    const r = rng(7);
    const span = Math.min(beltW - 0.2, 1.1);
    goodsRow(add, 'grocery', { x0: x0 + 0.1, x1: x0 + 0.1 + span * 0.55, y: top + 0.006, z: z + 0.1, d: 0.12, h: 0.24 }, 4);
    add(place(plainBox(0.035, 0.035, dep - 0.16, 0, 0, 0), x0 + 0.14 + span * 0.6, top + 0.005, z, { rz: 0 }), '#e9c33a', GLOSS);
    for (let i = 0; i < 4; i++) add(ball(0.04, x0 + 0.24 + span * 0.62 + (i % 2) * 0.085, top + 0.022, z - 0.03 + (i > 1 ? 0.085 : 0), 7), r() < 0.5 ? '#d2382f' : '#8fbf3f', GLOSS);
    // сканер, касса на стойке, лоток с пакетами
    add(plainBox(0.24, 0.012, dep * 0.6, rx, top, z), INK, GLOSS);
    add(flat(0.12, 0.12, rx, top + 0.0135, z), '#7fd0d8', LIT);
    const ry = z - dep / 2 + 0.06;
    add(plainBox(0.05, h - top - 0.24, 0.05, rx + 0.02, top, ry), INK, GLOSS);
    const seller = turned(add, Math.PI, rx + 0.02, ry);
    screen(seller, 0.34, 0.24, 0, h - 0.245, 0.05, 0.03, '#3f7fa8');
    screen(add, 0.2, 0.09, rx + 0.02, h - 0.17, ry + 0.045, 0.015, '#3f8f7a');
    add(plainBox(0.09, 0.05, 0.14, rx + 0.2, top, z + 0.12), '#3a3f45', GLOSS);
    add(flat(0.06, 0.05, rx + 0.2, top + 0.0515, z + 0.09), '#8fd0e0', LIT);
    add(plainBox(0.34, 0.02, dep - 0.1, w / 2 - 0.2, top + 0.001, z), '#d8dcdf', METAL);
    // бумажный пакет с ручками, из него торчит багет
    const px = w / 2 - 0.2;
    add(plainBox(0.24, 0.24, 0.13, px, top + 0.021, z + 0.02), '#c9a77a', MATTE);
    for (const q of [-1, 1]) for (const [a, b] of [[-0.05, -0.035], [0.05, 0.035]]) add(wire([px + a, top + 0.26, z + 0.02 + q * 0.05], [px + b, top + 0.32, z + 0.02 + q * 0.05], 0.004), '#a5835a', MATTE);
    for (const q of [-1, 1]) add(wire([px - 0.035, top + 0.32, z + 0.02 + q * 0.05], [px + 0.035, top + 0.32, z + 0.02 + q * 0.05], 0.004), '#a5835a', MATTE);
    add(rod([px + 0.05, top + 0.25, z + 0.01], [px + 0.09, top + 0.36, z - 0.01], 0.028, 7, 0.02), '#d39a52', MATTE);
    // место кассира: перегородка и стул
    add(plainBox(0.04, top, d - dep, x0 + w * 0.38, 0, -d / 2 + (d - dep) / 2), '#eceeef', GLOSS);
    const sx = rx + 0.02;
    const sz = -d / 2 + 0.26;
    add(puff(0.4, 0.07, 0.38, sx, 0.5, sz, { seg: 1, mid: 0, crown: 0 }), '#33383e', CLOTH);
    add(puff(0.36, 0.3, 0.05, sx, 0.62, -d / 2 + 0.03, { seg: 1, mid: 0, crown: 0, axis: 2 }), '#33383e', CLOTH);
    add(cylinder(0.025, 0.44, sx, 0.06, sz, 8), STEEL, METAL);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + 0.3;
      add(rod([sx, 0.07, sz], [sx + Math.cos(a) * 0.22, 0.03, sz + Math.sin(a) * 0.22], 0.016, 4), INK, GLOSS);
    }
  },

  fridge_wall(add, w, d, h, c) {
    const [zb, zf] = [-d / 2, d / 2];
    const n = Math.max(1, Math.round(w / 1.25));
    const s = w / n;
    const low = Math.min(0.38, h * 0.2);
    const side = [[zb, 0], [zf - 0.03, 0], [zf, 0.1], [zf, low + 0.12], [zf - d * 0.3, h * 0.55], [zf - d * 0.38, h], [zb, h]];
    for (const q of [-1, 1]) add(slab(side, q > 0 ? w / 2 - 0.035 : -w / 2, q > 0 ? w / 2 : -w / 2 + 0.035), c, GLOSS);
    add(plainBox(w - 0.07, h, 0.05, 0, 0, zb + 0.025), '#dfe7ea', GLOSS);
    add(plainBox(w - 0.07, low, d - 0.12, 0, 0, -0.01), c, GLOSS);
    add(plainBox(w - 0.07, 0.09, 0.05, 0, 0.02, zf - 0.065), INK, MATTE);
    add(plainBox(w - 0.07, 0.05, 0.05, 0, low * 0.55, zf - 0.04), '#8b9299', METAL); // отбойник
    add(card(w - 0.07, 0.16, 0, low, zf - 0.05), null, GLASS);
    // козырёк: светлая панель и цветная полоса
    const cz = zf - d * 0.38;
    add(plainBox(w - 0.07, 0.2, cz - zb, 0, h - 0.2, (cz + zb) / 2), c, GLOSS);
    add(card(w - 0.1, 0.13, 0, h - 0.165, cz + 0.002), COOL, LIT);
    add(card(w - 0.1, 0.03, 0, h - 0.195, cz + 0.003), '#3a7fc4', GLOSS);
    lightBar(add, w - 0.1, 0, h - 0.222, cz - 0.02, COOL);
    // дно и полки: чем выше, тем мельче; под каждой — свет
    const rows = Math.max(2, Math.round((h - 0.22 - low) / 0.31));
    const step = (h - 0.22 - low) / rows;
    for (let j = 0; j < rows; j++) {
      const y = low + 0.02 + step * j;
      const dep = j ? d * (0.62 - 0.12 * (j / rows)) : d - 0.16;
      const z = zb + 0.05 + dep;
      if (j) {
        add(plainBox(w - 0.07, 0.02, dep, 0, y - 0.02, zb + 0.05 + dep / 2), '#f7f9fa', GLOSS);
        add(card(w - 0.07, 0.036, 0, y - 0.036, z + 0.001), '#e4eef4', GLOSS);
        lightBar(add, w - 0.09, 0, y - 0.04, z - 0.03, COOL);
        if (fine()) for (let i = 0; i < n * 4; i++) add(card(0.05, 0.026, -w / 2 + (w / (n * 4)) * (i + 0.5), y - 0.031, z + 0.003), i % 5 === 2 ? '#f2c23a' : '#ffffff', MATTE);
      }
      for (let i = 0; i < n; i++) goodsRow(add, 'dairy', { x0: -w / 2 + s * i + 0.045, x1: -w / 2 + s * (i + 1) - 0.03, y: j ? y : y + 0.03, z, d: Math.min(dep, 0.3), h: step - 0.05, i: j }, i * 13 + j * 5 + 2);
    }
    for (let i = 1; i < n; i++) add(plainBox(0.02, h - low - 0.2, 0.03, -w / 2 + s * i, low, zb + 0.06), STEEL, METAL);
  },

  produce_stand(add, w, d, h, c) {
    const n = Math.max(1, Math.round(w / 0.45));
    const s = w / n;
    // два яруса наклонных ящиков на деревянной раме
    const tiers = [{ z: d / 4, y: h * 0.52, t: 0.3 }, { z: -d / 4, y: h * 0.8, t: 0.3 }];
    for (const x of [-1, 1]) {
      add(plainBox(0.05, h * 0.84, 0.05, x * (w / 2 - 0.03), 0, -d / 2 + 0.03), c, WOOD);
      add(plainBox(0.05, h * 0.5, 0.05, x * (w / 2 - 0.03), 0, d / 2 - 0.05), c, WOOD);
      add(plainBox(0.04, 0.05, d - 0.08, x * (w / 2 - 0.03), h * 0.2, 0), c, WOOD);
    }
    add(plainBox(w - 0.06, 0.02, d * 0.8, 0, h * 0.2 + 0.05, 0), lighten(c, 0.15), WOOD);
    // под прилавком — запас в ящиках
    for (let i = 0; i < Math.max(1, Math.round(w / 0.6)); i++) {
      const m = Math.max(1, Math.round(w / 0.6));
      add(plainBox((w / m) * 0.82, 0.17, d * 0.55, -w / 2 + (w / m) * (i + 0.5), h * 0.2 + 0.07, 0), i % 2 ? '#4f7f9a' : '#6f8f5a', MATTE);
    }
    const dep = d / 2 - 0.02;
    tiers.forEach((t, q) => {
      for (let i = 0; i < n; i++) {
        const x = -w / 2 + s * (i + 0.5);
        const at = (g, col, o) => add(place(g, x, t.y, t.z, { rx: t.t }), col, o);
        const bw = s - 0.015;
        at(plainBox(bw, 0.015, dep, 0, 0, 0), lighten(c, 0.12), WOOD);
        for (const e of [-1, 1]) {
          at(plainBox(0.014, 0.1, dep, e * (bw / 2 - 0.007), 0, 0), lighten(c, 0.2), WOOD);
          at(plainBox(bw, 0.1, 0.014, 0, 0, e * (dep / 2 - 0.007)), lighten(c, 0.2), WOOD);
        }
        const kind = (i * 3 + q * 5) % (FRUIT.length + 2);
        if (kind >= FRUIT.length) {
          // зелень и морковь — пучками
          const carrot = kind === FRUIT.length;
          const m = 6;
          for (let k = 0; k < m; k++) {
            const xx = (-0.5 + (k + 0.5) / m) * (bw - 0.05);
            if (carrot) {
              at(rod([xx, 0.07, -0.02], [xx, 0.055, dep * 0.4], 0.024, 6, 0.006), '#ee7f2d', GLOSS);
              at(rod([xx, 0.1, -dep * 0.42], [xx, 0.075, -0.02], 0.03, 5, 0.008), LEAF[k % 4], MATTE);
            } else at(loft([oval(xx, 0.04, 0, 0.02, dep * 0.42, 6), oval(xx, 0.1, 0, 0.045, dep * 0.4, 6), oval(xx + 0.01, 0.13, 0, 0.02, dep * 0.3, 6)]), LEAF[k % 4], MATTE);
          }
        } else {
          const [col, r0, sy] = FRUIT[kind];
          const r = r0 * 1.12;
          const nx = Math.max(1, Math.floor((bw - 0.03) / (r * 2)));
          const nz = Math.max(1, Math.floor((dep - 0.03) / (r * 2)));
          const rr = rng(i * 7 + q * 31 + 1);
          for (let a = 0; a < nx; a++) for (let b = 0; b < nz; b++) at(ball(r, (a - (nx - 1) / 2) * r * 2.02, 0.075 + rr() * 0.03, (b - (nz - 1) / 2) * r * 2.02, 6, sy), rr() < 0.3 ? lighten(col, 0.07) : col, GLOSS);
        }
        if (fine()) {
          at(place(card(0.13, 0.08, 0, 0, 0), -bw * 0.18, 0.05, dep / 2 + 0.002, { rx: -0.12 }), '#fbf7e8', MATTE);
          at(place(card(0.07, 0.025, 0, 0.03, 0.002), -bw * 0.18, 0.05, dep / 2 + 0.002, { rx: -0.12 }), '#c8352b', MATTE);
        }
      }
    });
  },

  cart_row(add, w, d, h, c) {
    // тележка 0,9 м; следующие вложены с шагом около 21 см — короче ряд, меньше тележек
    const len = Math.min(0.9, w);
    const n = Math.max(1, Math.round((w - len) / 0.21) + 1);
    const step = n > 1 ? (w - len) / (n - 1) : 0;
    const top = h * 0.94;
    const low = h * 0.5;
    const q4 = 0.0055;
    for (let i = 0; i < n; i++) {
      const x0 = -w / 2 + step * i;
      // корзина сужается к носу (+X), задняя стенка откинута следующей тележкой
      const [a, b] = [x0 + 0.08, x0 + len - 0.01];
      const [ha, hb] = [d / 2 - 0.02, d / 2 - 0.085];
      const p = (u, v, s) => [a + (b - a) * u - (1 - v) * 0.1 * u, low + (top - 0.04 - low) * v + (1 - v) * 0.04 * u, s * (ha + (hb - ha) * u - (1 - v) * 0.03)];
      for (const s of [-1, 1]) {
        add(wire(p(0, 1, s), p(1, 1, s), 0.009), STEEL, METAL);
        for (const v of [0, 0.5]) add(wire(p(0, v, s), p(1, v, s), q4), STEEL, METAL);
        if (fine()) for (const u of [0.15, 0.35, 0.55, 0.75, 1]) add(wire(p(u, 0, s), p(u, 1, s), q4), STEEL, METAL);
      }
      for (const v of i === n - 1 ? [0, 0.33, 0.66, 1] : [0, 1]) add(wire(p(1, v, -1), p(1, v, 1), v === 1 ? 0.009 : q4), STEEL, METAL);
      if (fine() && i === n - 1) for (const k of [-0.5, 0, 0.5]) add(wire(p(1, 0, k), p(1, 1, k), q4), STEEL, METAL);
      if (i === 0) for (const k of [-0.6, -0.2, 0.2, 0.6]) add(wire(p(0, 0, k), p(1, 0, k), q4), STEEL, METAL);
      // ручка, рама и колёса
      for (const s of [-1, 1]) {
        add(wire([x0 + 0.025, h - 0.03, s * (ha - 0.02)], p(0, 1, s), 0.01), STEEL, METAL);
        add(wire(p(0, 0, s), [x0 + 0.1, 0.13, s * (ha - 0.03)], 0.012), STEEL, METAL);
        add(wire([x0 + 0.1, 0.13, s * (ha - 0.03)], [b - 0.06, 0.13, s * (hb - 0.02)], 0.012), STEEL, METAL);
        for (const [wx, wz] of [[x0 + 0.12, ha - 0.03], [b - 0.08, hb - 0.02]]) add(place(can(0.055, 0.025, 0, 0, 0, 7), wx, 0.055, s * wz + 0.0125, { rx: -Math.PI / 2 }), INK, MATTE);
      }
      add(place(cylinder(0.015, d - 0.06, 0, -(d - 0.06) / 2, 0, 6), x0 + 0.02, h - 0.02, 0, { rx: Math.PI / 2 }), c, GLOSS);
    }
  },

  kiosk_island(add, w, d, h, c, it) {
    const text = itemProp(it, 'text');
    const [front, back] = islandGoods(text);
    const t = Math.min(0.48, w * 0.22, d * 0.28);
    const y0 = 0.74;
    const y1 = Math.min(1.02, h * 0.45);
    const gap = Math.min(0.6, w * 0.3); // вход продавца — сзади
    const runs = [
      { len: w, ry: 0, x: 0, z: d / 2 - t / 2 },
      { len: d - 2 * t, ry: Math.PI / 2, x: w / 2 - t / 2, z: 0 },
      { len: d - 2 * t, ry: -Math.PI / 2, x: -w / 2 + t / 2, z: 0 },
      { len: (w - gap) / 2, ry: Math.PI, x: -(w + gap) / 4, z: -d / 2 + t / 2 },
      { len: (w - gap) / 2, ry: Math.PI, x: (w + gap) / 4, z: -d / 2 + t / 2 },
    ];
    runs.forEach((run, k) => {
      const put = turned(add, run.ry, run.x, run.z);
      const L = run.len;
      if (L < 0.1) return;
      put(plainBox(L - 0.02, 0.08, t - 0.08, 0, 0, 0), INK, MATTE);
      put(plainBox(L, y0 - 0.08, t, 0, 0.08, 0), c, GLOSS);
      // деревянные рейки по лицу и полоса света у пола
      const m = Math.max(1, Math.round(L / 0.3));
      for (let i = 0; i < m; i++) put(plainBox(L / m - 0.02, 0.46, 0.012, -L / 2 + (L / m) * (i + 0.5), 0.18, t / 2 + 0.004), '#b98a5a', WOOD);
      put(card(L - 0.04, 0.014, 0, 0.1, t / 2 + 0.002), WARM, LIT);
      put(plainBox(L - 0.01, 0.012, t - 0.02, 0, y0, 0), '#f2eee6', MATTE);
      // витрина
      const gh = y1 - y0 - 0.012;
      put(card(L - 0.01, gh, 0, y0 + 0.012, t / 2 - 0.006), null, GLASS);
      put(plainBox(L, 0.012, t, 0, y1 - 0.012, 0), null, GLASS);
      put(plainBox(L, 0.012, 0.012, 0, y1 - 0.024, t / 2 - 0.006), STEEL, METAL);
      const e = Math.max(1, Math.round(L / 0.8));
      for (let i = 0; i <= e; i++) put(plainBox(0.012, gh, 0.012, Math.min(L / 2 - 0.006, Math.max(-L / 2 + 0.006, -L / 2 + (L / e) * i)), y0 + 0.012, t / 2 - 0.006), STEEL, METAL);
      lightBar(put, L - 0.04, 0, y1 - 0.042, t / 2 - 0.016);
      // товар — по надписи; второй ряд — на ступеньке
      const row = { x0: -L / 2 + 0.05, x1: L / 2 - 0.05, d: 0.12 };
      put(pack(L - 0.06, 0.05, 0.14, 0, y0 + 0.012, -0.02), '#e3ddd1', MATTE);
      goodsRow(put, k % 2 ? back : front, { ...row, y: y0 + 0.012, z: t / 2 - 0.05, h: 0.19 }, k * 3 + 5);
      goodsRow(put, k % 2 ? front : back, { ...row, y: y0 + 0.062, z: -0.03, h: 0.18 }, k * 5 + 8);
    });
    // столбы и рамка с надписью на четыре стороны
    const fh = Math.min(0.36, h * 0.16);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) add(plainBox(0.055, h - fh - y1, 0.055, sx * (w / 2 - 0.03), y1, sz * (d / 2 - 0.03)), INK, METAL);
    for (const s of [-1, 1]) {
      add(plainBox(w, fh, 0.08, 0, h - fh, s * (d / 2 - 0.044)), darken(c), GLOSS);
      add(plainBox(0.08, fh, d - 0.16, s * (w / 2 - 0.044), h - fh, 0), darken(c), GLOSS);
    }
    const f = { y: h - fh + 0.012, h: fh - 0.024 };
    add(signFaces([{ ...f, w: w - 0.03, z: d / 2 - 0.001 }, { ...f, w: w - 0.03, z: -d / 2 + 0.001, ry: Math.PI }]), null, { material: signMaterial(text, c, (w - 0.03) / f.h) });
    add(signFaces([{ ...f, w: d - 0.03, x: w / 2 - 0.001, z: 0, ry: Math.PI / 2 }, { ...f, w: d - 0.03, x: -w / 2 + 0.001, z: 0, ry: -Math.PI / 2 }]), null, { material: signMaterial(text, c, (d - 0.03) / f.h) });
    for (const s of [-1, 1]) lightBar(add, w - 0.2, 0, h - fh - 0.02, s * (d / 2 - 0.05) + 0.015);
    const beams = Math.max(2, Math.round(w / 0.5));
    for (let i = 1; i < beams; i++) add(plainBox(0.03, 0.05, d - 0.16, -w / 2 + (w / beams) * i, h - fh * 0.6, 0), '#b98a5a', WOOD);
    // посередине — стойка с чехлами на крючках, на прилавке — касса
    const [cw, cd] = [Math.min(0.7, w - 2 * t - 0.5), 0.14];
    if (cw > 0.25) {
      const ch = Math.min(1.85, h - fh - 0.15);
      const cz = d * 0.06;
      add(plainBox(cw, ch, cd, 0, 0, cz), '#ece6da', MATTE);
      add(plainBox(cw + 0.02, 0.03, cd + 0.02, 0, ch, cz), INK, GLOSS);
      const cols = Math.max(2, Math.floor(cw / 0.115));
      const r = rng(17);
      for (const s of [-1, 1]) {
        const put = turned(add, s > 0 ? 0 : Math.PI, 0, cz);
        const rows = Math.floor((ch - 0.95) / 0.19);
        for (let i = 0; i < cols; i++) {
          for (let j = 0; j < rows; j++) {
            const x = -cw / 2 + (cw / cols) * (i + 0.5);
            const y = 0.93 + j * 0.19;
            const col = r() < 0.75 ? BRIGHT[Math.floor(r() * BRIGHT.length)] : INK;
            put(pack(0.075, 0.145, 0.03, x, y, cd / 2 + 0.034), col, GLOSS);
            if (fine()) put(card(0.022, 0.022, x - 0.02, y + 0.112, cd / 2 + 0.0355), '#15171a', GLOSS);
          }
        }
      }
    }
    till(add, -w * 0.3, y1, d / 2 - t * 0.5);
    // табурет продавца
    const sx = w * 0.5 - t - 0.2;
    add(cylinder(0.15, 0.05, sx, 0.6, -d * 0.12, 12), INK, MATTE);
    add(cylinder(0.02, 0.6, sx, 0.01, -d * 0.12, 6), STEEL, METAL);
    add(cylinder(0.16, 0.012, sx, 0, -d * 0.12, 12), STEEL, METAL);
  },

  shop_sign(add, w, d, h, c, it) {
    sign(add, itemProp(it, 'text'), c, w, h, d * 0.85, 0, 0, -d / 2 + d * 0.15);
    // крепления к стене и свет за плашкой
    const m = Math.max(2, Math.round(w / 1.2) + 1);
    for (let i = 0; i < m; i++) add(plainBox(0.05, h * 0.5, d * 0.15, -w / 2 + 0.15 + ((w - 0.3) * i) / (m - 1), h * 0.25, -d / 2 + d * 0.075), '#8b9299', METAL);
    for (const y of [0.01, h - 0.025]) add(plainBox(w - 0.06, 0.015, d * 0.1, 0, y, -d / 2 + d * 0.1), WARM, LIT);
  },

  fitting_room(add, w, d, h, c) {
    const wall = lighten(c, 0.72);
    const t = 0.035;
    add(plainBox(w, h - 0.08, t, 0, 0.0, -d / 2 + t / 2), wall, MATTE);
    for (const s of [-1, 1]) add(plainBox(t, h - 0.08, d - t, s * (w / 2 - t / 2), 0, t / 2), wall, MATTE);
    // верхняя обвязка и карниз
    for (const s of [-1, 1]) add(plainBox(t + 0.01, 0.08, d, s * (w / 2 - t / 2 - 0.005), h - 0.08, 0), c, GLOSS);
    add(plainBox(w - 2 * t - 0.02, 0.08, t + 0.01, 0, h - 0.08, d / 2 - t / 2 - 0.005), c, GLOSS);
    add(plainBox(w - 2 * t - 0.02, 0.08, t + 0.01, 0, h - 0.08, -d / 2 + t / 2 + 0.005), c, GLOSS);
    add(xcyl(0.012, w - 2 * t, 0, h - 0.12, d / 2 - 0.05, 8), STEEL, METAL);
    // шторка сдвинута влево: складки
    const x0 = -w / 2 + t + 0.01;
    const cw = (w - 2 * t) * 0.42;
    const folds = fine() ? 28 : 12;
    add(sheet(marks(0, 1, folds), [0.1, (h - 0.13) * 0.5, h - 0.13], (u, y) => [x0 + cw * u, y, d / 2 - 0.055 + Math.sin(u * Math.PI * 9) * (0.022 + 0.012 * (1 - y / h))]), c, CLOTH);
    if (fine()) for (let i = 0; i < 9; i++) add(ring(0.018, 0.003, x0 + (cw * (i + 0.5)) / 9, h - 0.125, d / 2 - 0.05, 'x', 8, 3), STEEL, METAL);
    // зеркало в раме, лампа над ним, крючки и пуф
    const mw = Math.min(0.5, w * 0.45);
    const mx = -w * 0.12;
    const zb = -d / 2 + t;
    add(plainBox(mw + 0.05, h * 0.8, 0.018, mx, 0.12, zb + 0.009), lighten(c, 0.15), GLOSS);
    add(card(mw, h * 0.8 - 0.05, mx, 0.145, zb + 0.0205), '#dfe7ea', MIRROR);
    add(plainBox(mw, 0.035, 0.04, mx, h * 0.8 + 0.13, zb + 0.02), WARM, LIT);
    for (const k of [0, 1]) {
      const x = w / 2 - t;
      add(rod([x, h * 0.78, -d * 0.18 + k * 0.2], [x - 0.07, h * 0.8, -d * 0.18 + k * 0.2], 0.008, 6), STEEL, METAL);
    }
    add(place(garment('shirt', 0.78, 0.05), w / 2 - t - 0.045, h * 0.785, -d * 0.18, { ry: Math.PI / 2 }), WEAR[(c.charCodeAt(2) + 3) % WEAR.length], CLOTH);
    add(cylinder(0.16, 0.36, w / 2 - 0.25, 0.02, -d / 2 + 0.25, 16), c, CLOTH);
    add(can(0.165, 0.06, w / 2 - 0.25, 0.38, -d / 2 + 0.25, 16, 0.15), lighten(c, 0.2), CLOTH);
  },

  // ── Фуд-корт ──
  food_counter(add, w, d, h, c, it) {
    const [zb, zf] = [-d / 2, d / 2];
    const n = Math.max(2, Math.round(w / 0.75)); // секции панелей и меню
    const s = w / n;
    const dep = d * 0.46;
    const top = 0.98;
    const z = zf - dep / 2;
    // прилавок: цоколь, цветные панели с деревянными вставками, каменная столешница
    add(plainBox(w - 0.06, 0.1, dep - 0.08, 0, 0, z - 0.01), INK, MATTE);
    add(plainBox(w, top - 0.14, dep - 0.03, 0, 0.1, z - 0.015), darken(c), GLOSS);
    for (let i = 0; i < n; i++) add(plainBox(s - 0.02, top - 0.24, 0.02, -w / 2 + s * (i + 0.5), 0.15, zf - 0.022), i % 2 ? '#b98a5a' : c, i % 2 ? WOOD : GLOSS);
    add(card(w - 0.06, 0.014, 0, top - 0.068, zf - 0.011), WARM, LIT);
    add(plainBox(w, 0.04, dep, 0, top - 0.04, z), '#e9e6df', GLOSS);
    // витрина с выпечкой слева
    const vw = Math.min(1.35, w * 0.42);
    const vx = -w / 2 + vw / 2 + 0.04;
    const vh = 0.34;
    add(card(vw, vh, vx, top, zf - 0.06), null, GLASS);
    for (const q of [-1, 1]) add(place(card(dep - 0.1, vh, 0, 0, 0), vx + (q * vw) / 2, top, z - 0.01, { ry: Math.PI / 2 }), null, GLASS);
    add(plainBox(vw, 0.012, dep - 0.1, vx, top + vh, z - 0.01), null, GLASS);
    for (const q of [-1, 1]) for (const e of [-1, 1]) add(plainBox(0.014, vh, 0.014, vx + q * (vw / 2 - 0.007), top, z - 0.01 + e * (dep / 2 - 0.057)), STEEL, METAL);
    lightBar(add, vw - 0.04, vx, top + vh - 0.02, zf - 0.07);
    add(plainBox(vw - 0.03, 0.01, dep * 0.4, vx, top + vh * 0.5, z - dep * 0.16), null, GLASS);
    const cakes = Math.max(2, Math.floor(vw / 0.2));
    const PASTRY = ['#c98a45', '#7a4a2a', '#e8c9a0', '#d98a9a', '#e9b64a'];
    for (let i = 0; i < cakes; i++) {
      const x = vx - vw / 2 + (vw / cakes) * (i + 0.5);
      add(plainBox((vw / cakes) * 0.86, 0.008, 0.2, x, top + 0.002, zf - 0.19), '#f6f4ef', GLOSS);
      for (let k = 0; k < 4; k++) {
        const [px, pz] = [x + ((k % 2) - 0.5) * 0.08, zf - 0.15 - (k > 1 ? 0.08 : 0)];
        if (i % 3 === 2) add(can(0.034, 0.045, px, top + 0.01, pz, 7, 0.04), PASTRY[(i + (k > 1 ? 1 : 0)) % 5], MATTE);
        else add(ball(0.04, px, top + 0.028, pz, 6, 0.7), PASTRY[i % 5], GLOSS);
      }
      // на стеклянной полке — торты
      const ty = top + vh * 0.5 + 0.011;
      if (i % 2 === 0) {
        add(can(0.075, 0.055, x, ty, z - dep * 0.16, 11), PASTRY[(i + 3) % 5], MATTE);
        add(can(0.077, 0.012, x, ty + 0.055, z - dep * 0.16, 11, 0.07), '#f6efe6', GLOSS);
        for (let k = 0; k < 4; k++) add(ball(0.012, x + Math.cos(k * 1.57) * 0.045, ty + 0.072, z - dep * 0.16 + Math.sin(k * 1.57) * 0.045, 5), '#c8352b', GLOSS);
      } else for (const q of [-1, 1]) add(can(0.028, 0.08, x + q * 0.04, ty, z - dep * 0.16, 7, 0.036), q > 0 ? '#e9b64a' : '#d98a9a', GLOSS);
    }
    till(add, w * 0.05, top, z - 0.03);
    // справа — подносы, стаканы, соусы
    const tx = w * 0.05 + 0.48;
    if (tx + 0.25 < w / 2) {
      for (let k = 0; k < 3; k++) add(plainBox(0.38, 0.014, 0.28, tx, top + k * 0.016, z + 0.02), k % 2 ? '#c5503a' : '#d3603f', GLOSS);
      add(can(0.045, 0.02, tx - 0.09, top + 0.05, z + 0.02, 9), '#c98a45', MATTE); // бургер
      add(can(0.05, 0.016, tx - 0.09, top + 0.07, z + 0.02, 9), '#6f9a45', MATTE);
      add(ball(0.047, tx - 0.09, top + 0.092, z + 0.02, 9, 0.7), '#d39a52', GLOSS);
      add(can(0.034, 0.12, tx + 0.08, top + 0.05, z + 0.03, 9, 0.042), c, GLOSS);
      add(can(0.044, 0.01, tx + 0.08, top + 0.17, z + 0.03, 9), PALE, GLOSS);
    }
    for (let x = tx + 0.32; x < w / 2 - 0.08; x += 0.13) for (const q of [0, 1]) add(can(0.036, 0.16, x, top, z - 0.05 + q * 0.1, 8, 0.042), q ? '#f6f4ef' : lighten(c, 0.4), GLOSS);
    // задний стол с техникой, фартук
    const bd = Math.min(0.3, d * 0.27);
    const bz = zb + bd / 2;
    add(plainBox(w, h, 0.03, 0, 0, zb + 0.015), '#3b3f43', MATTE);
    add(card(w - 0.02, 0.72, 0, 0.92, zb + 0.032), '#eef0ee', { paint: 'tile' });
    add(plainBox(w, 0.86, bd - 0.03, 0, 0, bz + 0.015), '#5a5f64', METAL);
    add(plainBox(w, 0.035, bd, 0, 0.86, bz), STEEL, METAL);
    const by = 0.895;
    const gear = [
      (x) => {
        // кофемашина
        add(plainBox(0.44, 0.36, 0.24, x, by + 0.02, bz), '#c9cdd1', METAL);
        add(plainBox(0.38, 0.13, 0.03, x, by + 0.08, bz + 0.122), INK, GLOSS);
        for (const q of [-1, 1]) {
          add(can(0.025, 0.04, x + q * 0.1, by + 0.2, bz + 0.14, 7), INK, GLOSS);
          add(can(0.022, 0.045, x + q * 0.1, by + 0.04, bz + 0.145, 7, 0.028), PALE, GLOSS);
        }
        add(card(0.12, 0.05, x, by + 0.29, bz + 0.122), '#8fd0e0', LIT);
        for (let k = 0; k < 4; k++) add(can(0.026, 0.05, x - 0.12 + k * 0.08, by + 0.38, bz, 7, 0.032), PALE, GLOSS);
      },
      (x) => {
        // фритюрница с корзинами
        add(plainBox(0.42, 0.16, 0.24, x, by, bz), STEEL, METAL);
        for (const q of [-1, 1]) {
          add(plainBox(0.15, 0.03, 0.17, x + q * 0.1, by + 0.15, bz), '#d9a23a', GLOSS);
          add(rod([x + q * 0.1, by + 0.18, bz + 0.05], [x + q * 0.1, by + 0.24, bz + 0.13], 0.009, 5), INK, GLOSS);
        }
        add(card(0.16, 0.035, x, by + 0.05, bz + 0.121), INK, GLOSS);
      },
      (x) => {
        // напитки: три колбы
        add(plainBox(0.44, 0.1, 0.22, x, by, bz), INK, GLOSS);
        for (const [q, col] of [[-1, '#f08a3c'], [0, '#d2382f'], [1, '#8fbf3f']]) {
          add(plainBox(0.12, 0.27, 0.17, x + q * 0.14, by + 0.1, bz), col, GLOSS);
          add(plainBox(0.13, 0.03, 0.18, x + q * 0.14, by + 0.37, bz), PALE, GLOSS);
        }
      },
      (x) => {
        // полка с посудой
        for (let k = 0; k < 3; k++) for (let j = 0; j < 5; j++) add(can(0.05, 0.014, x - 0.14 + k * 0.14, by + j * 0.016, bz, 8, 0.062), j % 2 ? '#e4e1da' : PALE, GLOSS);
      },
    ];
    const places = Math.max(2, Math.floor(w / 0.75));
    for (let i = 0; i < places; i++) gear[i % gear.length](-w / 2 + (w / places) * (i + 0.5));
    // меню: светящиеся щиты с картинками блюд и строками цен
    const fh = Math.min(0.42, h * 0.17);
    const my = Math.max(1.66, h - fh - 0.6);
    const mh = h - fh - 0.04 - my;
    const zm = zb + 0.16;
    for (let i = 0; i < n; i++) {
      const x = -w / 2 + s * (i + 0.5);
      const mw = s - 0.03;
      add(plainBox(mw, mh, 0.04, x, my, zm - 0.022), INK, GLOSS);
      const tone = ['#5a2f22', '#24443c', '#4a3a1e', '#2f3350'][i % 4];
      add(card(mw - 0.03, mh - 0.03, x, my + 0.015, zm), tone, LIT);
      if (!fine()) continue;
      add(card(mw * 0.62, 0.035, x, my + mh - 0.075, zm + 0.002), '#ffd98a', LIT);
      for (let k = 0; k < 2; k++) dish(add, x - mw * 0.22 + k * mw * 0.44, my + mh * 0.56, zm + 0.002, Math.min(mw * 0.17, mh * 0.18), i * 2 + k);
      for (let k = 0; k < 4; k++) {
        const y = my + mh * 0.29 - k * mh * 0.066;
        add(card(mw * (0.42 + 0.1 * ((k * 7 + i) % 3)), 0.012, x - mw * 0.14, y, zm + 0.002), '#efe9dc', LIT);
        add(card(mw * 0.13, 0.014, x + mw * 0.34, y, zm + 0.002), '#ffd98a', LIT);
      }
    }
    // козырёк с названием
    sign(add, itemProp(it, 'text'), c, w, fh, Math.min(0.3, d * 0.28), 0, h - fh, zb + 0.03);
    lightBar(add, w - 0.1, 0, h - fh - 0.018, zb + 0.29);
  },

  food_table(add, w, d, h, c) {
    const td = d * 0.44;
    const t = 0.03;
    add(puff(w, t, td, 0, h - t, 0, { r: 0.012, crown: 0, seg: 1, mid: 0 }), '#ece6da', GLOSS);
    add(plainBox(w - 0.05, 0.02, td - 0.05, 0, h - t - 0.02, 0), '#b98a5a', WOOD);
    for (const s of [-1, 1]) {
      const x = s * w * 0.27;
      add(cylinder(0.032, h - 0.06, x, 0.015, 0, 8), '#3d4146', METAL);
      add(plainBox(0.07, 0.018, td * 0.8, x, 0, 0), '#3d4146', METAL);
    }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) cafeChair(add, sx * w * 0.25, sz * (d / 2 - 0.235), sz > 0 ? Math.PI : 0, (sx > 0) === (sz > 0) ? c : lighten(c, 0.55));
    if (!fine()) return;
    // поднос с обедом и салфетница
    add(place(plainBox(0.38, 0.012, 0.27, 0, 0, 0), -w * 0.22, h, 0.03, { ry: 0.08 }), '#c5503a', GLOSS);
    add(ball(0.05, -w * 0.22 - 0.08, h + 0.04, 0.04, 8, 0.8), '#d39a52', GLOSS);
    add(can(0.055, 0.018, -w * 0.22 - 0.08, h + 0.014, 0.04, 8), '#6f9a45', MATTE);
    add(can(0.032, 0.12, -w * 0.22 + 0.1, h + 0.012, -0.03, 8, 0.04), PALE, GLOSS);
    add(rod([-w * 0.22 + 0.1, h + 0.1, -0.03], [-w * 0.22 + 0.12, h + 0.2, -0.03], 0.004, 4), '#c8352b', GLOSS);
    add(plainBox(0.1, 0.09, 0.05, w * 0.12, h, -0.08), INK, GLOSS);
    add(plainBox(0.09, 0.02, 0.03, w * 0.12, h + 0.085, -0.08), PALE, MATTE);
  },

  // ── Развлечения ──
  play_maze(add, w, d, h, c) {
    const nx = Math.max(2, Math.round(w / 1.0));
    const nz = Math.max(2, Math.round(d / 1.5));
    const r = 0.055;
    const [sx, sz] = [(w - 2 * r) / nx, (d - 2 * r) / nz];
    const X = (i) => -w / 2 + r + sx * i;
    const Z = (j) => -d / 2 + r + sz * j;
    const y1 = h * 0.42; // верхний ярус
    const y2 = h - 0.06;
    const FOAM = [c, '#e0483e', '#f2b632', '#3f9e5a'];
    const seg = fine() ? 7 : 5;
    const foam = (a, b, col, q = r) => add(rod(a, b, q, seg), col, GLOSS);
    // спереди справа — горка: там ниже яруса ни сетки, ни пола
    const slideFrom = nx - 2;
    const open = (i, j) => nz > 1 && j === nz - 1 && i >= slideFrom;
    for (let i = 0; i <= nx; i++) {
      for (let j = 0; j <= nz; j++) {
        if (j === nz && i === nx - 1) continue; // середина горки — без столба
        foam([X(i), 0, Z(j)], [X(i), y2, Z(j)], FOAM[(i + j * 2) % 4]);
        add(ball(r * 1.35, X(i), y2, Z(j), 7), FOAM[(i + j * 2 + 1) % 4], GLOSS);
      }
    }
    const beam = (a, b, k) => foam(a, b, FOAM[k % 4], r * 0.72);
    for (let j = 0; j <= nz; j++) {
      for (let i = 0; i < nx; i++) {
        beam([X(i), y2 - 0.03, Z(j)], [X(i + 1), y2 - 0.03, Z(j)], i + j);
        if (!(j === nz && i >= slideFrom)) beam([X(i), y1, Z(j)], [X(i + 1), y1, Z(j)], i + j + 1);
      }
    }
    for (let i = 0; i <= nx; i++) {
      for (let j = 0; j < nz; j++) {
        beam([X(i), y2 - 0.03, Z(j)], [X(i), y2 - 0.03, Z(j + 1)], i + j + 2);
        if (!(j === nz - 1 && i > slideFrom)) beam([X(i), y1, Z(j)], [X(i), y1, Z(j + 1)], i + j + 3);
      }
    }
    // полы: внизу мягкие маты, вверху площадки
    for (let i = 0; i < nx; i++) {
      for (let j = 0; j < nz; j++) {
        const [x, z] = [X(i) + sx / 2, Z(j) + sz / 2];
        add(plainBox(sx - 0.015, 0.05, sz - 0.015, x, 0, z), (i + j) % 2 ? lighten(c, 0.25) : '#f2c55a', MATTE);
        if (!open(i, j)) add(plainBox(sx - 0.06, 0.06, sz - 0.06, x, y1 - 0.02, z), (i + j) % 2 ? '#58b8c4' : lighten(c, 0.1), GLOSS);
      }
    }
    // сетка по кругу и цветные щиты
    const net = (a, b, lo, hi) => {
      const m = fine() ? 7 : 3;
      const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
      const L = Math.hypot(dx, dz);
      const ry = -Math.atan2(dz, dx);
      const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      for (let k = 1; k < m; k++) {
        const u = -L / 2 + (L * k) / m;
        add(place(card(0.007, hi - lo, u, 0, 0), mid[0], lo, mid[1], { ry }), '#e8ecee', MATTE);
        add(place(card(L, 0.007, 0, ((hi - lo) * k) / m, 0), mid[0], lo, mid[1], { ry }), '#e8ecee', MATTE);
      }
    };
    const panel = (a, b, lo, hi, k) => {
      const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
      const L = Math.hypot(dx, dz) - 0.14;
      const put = (g, col) => add(place(g, (a[0] + b[0]) / 2, lo + 0.06, (a[1] + b[1]) / 2, { ry: -Math.atan2(dz, dx) }), col, GLOSS);
      const hh = hi - lo - 0.14;
      const col = FOAM[k % 4];
      // щит с круглым лазом: рамка вокруг кольца
      const R = Math.min(L, hh) * 0.36;
      for (const s of [-1, 1]) {
        put(plainBox(L / 2 - R, hh, 0.04, s * (L / 4 + R / 2), 0, 0), col);
        put(plainBox(2 * R, hh / 2 - R, 0.04, 0, s > 0 ? hh / 2 + R : 0, 0), col);
      }
      put(place(ring(R, 0.05, 0, 0, 0, 'z', 14, 5), 0, hh / 2, 0), FOAM[(k + 2) % 4]);
    };
    const [L0, H0] = [0.05, y1 - 0.03];
    const [L1, H1] = [y1 + 0.05, y2 - 0.05];
    for (let i = 0; i < nx; i++) {
      net([X(i), Z(0)], [X(i + 1), Z(0)], L0, H0);
      net([X(i), Z(0)], [X(i + 1), Z(0)], L1, H1);
      const [a, b] = [[X(i), Z(nz)], [X(i + 1), Z(nz)]];
      if (i < slideFrom) {
        if (i === 0) panel(a, b, L0, H0, 1);
        else net(a, b, L0, H0);
        if (i === 1) panel(a, b, L1, H1, 2);
        else net(a, b, L1, H1);
      } else net([X(i), Z(nz - 1)], [X(i + 1), Z(nz - 1)], L1, H1);
    }
    for (const i of [0, nx]) {
      for (let j = 0; j < nz; j++) {
        if (i === nx && j === nz - 1) continue;
        net([X(i), Z(j)], [X(i), Z(j + 1)], L0, H0);
        if (i === nx && j === 0) panel([X(i), Z(j)], [X(i), Z(j + 1)], L1, H1, 3);
        else net([X(i), Z(j)], [X(i), Z(j + 1)], L1, H1);
      }
    }
    // горка-волна вдоль фасада: с верхнего яруса вниз
    const [xa, xb] = [X(slideFrom) + 0.02, w / 2 - 0.12];
    const zs = Z(nz) - sz * 0.42;
    const sw = Math.min(0.5, sz * 0.4);
    const ys = (q) => 0.12 + (y1 - 0.1) * (1 - q) ** 1.25 + Math.sin(q * Math.PI * 2) * 0.05;
    const us = [-1, -0.92, -0.55, 0.55, 0.92, 1];
    add(sheet(us, marks(0, 1, 10), (u, q) => [xa + (xb - xa) * q, ys(q) + (Math.abs(u) > 0.9 ? 0.2 : 0), zs + u * (sw / 2 + 0.05)]), '#f2b632', GLOSS);
    for (const s of [-1, 1]) for (let k = 0; k < 5; k++) foam([xa + ((xb - xa) * k) / 5, ys(k / 5) + 0.2, zs + s * (sw / 2 + 0.05)], [xa + ((xb - xa) * (k + 1)) / 5, ys((k + 1) / 5) + 0.2, zs + s * (sw / 2 + 0.05)], '#e0483e', 0.03);
    foam([(xa + xb) / 2, 0.05, zs], [(xa + xb) / 2, ys(0.5), zs], c, 0.05);
    add(plainBox(0.16, 0.08, sw + 0.3, w / 2 - 0.14, 0.05, zs), '#3f9e5a', GLOSS);
    // внутри: мягкие ступени наверх, груши и мячики
    const steps = 3;
    for (let k = 0; k < steps; k++) add(plainBox(sx * 0.75, ((y1 - 0.05) * (k + 1)) / (steps + 1), 0.24, X(1) + sx / 2, 0.05, Z(0) + 0.62 - k * 0.24), FOAM[(k + 1) % 4], GLOSS);
    for (let k = 0; k < 3; k++) {
      const [x, z] = [X(0) + sx * (0.3 + 0.35 * k), Z(1) + sz * 0.4];
      foam([x, y1 + 0.2, z], [x, y2 - 0.25, z], FOAM[(k + 1) % 4], 0.085);
      add(ball(0.1, x, y2 - 0.26, z, 7), FOAM[(k + 1) % 4], GLOSS);
    }
    const q = rng(3);
    const balls = fine() ? 46 : 16;
    for (let k = 0; k < balls; k++) add(ball(0.055, X(0) + 0.12 + q() * (sx - 0.24), 0.08 + q() * 0.08, Z(nz - 1) + 0.12 + q() * (sz - 0.24), 6), BRIGHT[k % BRIGHT.length], GLOSS);
  },

  ball_pit(add, w, d, h, c) {
    const t = PIT_RIM;
    const H = h * 0.8;
    // мягкий борт из цветных валиков
    const TONES = [c, lighten(c, 0.55), '#f2b632'];
    const sideOf = (len, put, k0) => {
      const n = Math.max(1, Math.round(len / 0.65));
      for (let i = 0; i < n; i++) put(puff(len / n - 0.008, H, t, -len / 2 + (len / n) * (i + 0.5), 0, 0, { r: 0.05, crown: 0, seg: 1, mid: 0 }), TONES[(i + k0) % 3], GLOSS);
    };
    for (const s of [-1, 1]) {
      sideOf(w, turned(add, 0, 0, s * (d / 2 - t / 2)), s + 1);
      sideOf(d - 2 * t, turned(add, Math.PI / 2, s * (w / 2 - t / 2), 0), s + 2);
    }
    const [iw, id] = [w - 2 * t, d - 2 * t];
    const y = H * 0.62;
    add(plainBox(iw, 0.03, id, 0, 0, 0), darken(c), MATTE);
    add(flat(iw, id, 0, y, 0), darken(darken(c)), MATTE); // между шарами темно
    const r = 0.088;
    const nx = Math.max(1, Math.floor(iw / (r * 2.05)));
    const nz = Math.max(1, Math.floor(id / (r * 1.8)));
    const q = rng(11);
    const skip = fine() ? 1 : 2;
    for (let j = 0; j < nz; j += skip) {
      for (let i = 0; i < nx - (j % 2); i += skip) {
        const x = (i - (nx - 1 - (j % 2)) / 2) * (iw / nx);
        const z = (j - (nz - 1) / 2) * (id / nz);
        const lift = q() < 0.12 ? 0.05 : 0;
        add(ball(r, x + (q() - 0.5) * 0.012, y + 0.012 + q() * 0.025 + lift, z, 5), BRIGHT[Math.floor(q() * BRIGHT.length)], GLOSS);
      }
    }
    // мягкие кубы-ступени внутри
    add(puff(0.34, H * 0.82, 0.34, -iw / 2 + 0.19, 0, -id / 2 + 0.19, { r: 0.03, crown: 0, seg: 1, mid: 0 }), '#e0483e', GLOSS);
  },

  trampoline_park(add, w, d, h, c) {
    const top = Math.min(h, TRAMPOLINE_TOP);
    const pad = 0.055;
    const back = 0.24; // наклонная стенка сзади
    add(plainBox(w, top - pad, d, 0, 0, 0), darken(darken(c)), MATTE);
    for (const s of [-1, 1]) add(plainBox(w - 0.1, 0.05, 0.004, 0, top * 0.4, s * (d / 2 + 0.001)), lighten(c, 0.3), GLOSS);
    const nx = Math.max(1, Math.round(w / 1.5));
    const nz = Math.max(1, Math.round((d - back) / 1.4));
    const m = 0.22; // ширина матов
    const z0 = -d / 2 + back;
    const [cw, cd] = [(w - m) / nx, (d - back - m) / nz];
    const soft = { r: 0.022, crown: 0, seg: 1, mid: 0 };
    for (let i = 0; i <= nx; i++) add(puff(m, pad, d - back, -w / 2 + m / 2 + cw * i, top - pad, back / 2, soft), i % 2 ? '#f2b632' : c, GLOSS);
    for (let j = 0; j <= nz; j++) for (let i = 0; i < nx; i++) add(puff(cw - m - 0.006, pad, m, -w / 2 + m / 2 + cw * (i + 0.5), top - pad, z0 + m / 2 + cd * j, soft), j % 2 ? '#f2b632' : c, GLOSS);
    for (let i = 0; i < nx; i++) {
      for (let j = 0; j < nz; j++) {
        const [x, z] = [-w / 2 + m / 2 + cw * (i + 0.5), z0 + m / 2 + cd * (j + 0.5)];
        const [bw, bd] = [cw - m, cd - m];
        add(flat(bw, bd, x, top - pad + 0.02, z), '#23262a', CLOTH);
        // прыжковое полотно: белый крест и рамка
        add(flat(0.36, 0.045, x, top - pad + 0.024, z), PALE, MATTE);
        for (const s of [-1, 1]) add(flat(0.045, 0.155, x, top - pad + 0.024, z + s * 0.1), PALE, MATTE);
        for (const s of [-1, 1]) {
          add(flat(bw - 0.12, 0.018, x, top - pad + 0.024, z + s * (bd / 2 - 0.06)), '#8b9299', MATTE);
          add(flat(0.018, bd - 0.14, x + s * (bw / 2 - 0.06), top - pad + 0.024, z), '#8b9299', MATTE);
        }
      }
    }
    // стенка: наклонные полотна между валиками
    const wall = slab([[-d / 2, 0], [z0, top - pad], [-d / 2 + 0.05, h - 0.03], [-d / 2, h - 0.03]], -w / 2, w / 2);
    add(wall, darken(c), GLOSS);
    const tilt = Math.atan2(back - 0.05, h - 0.03 - top + pad);
    const L = Math.hypot(back - 0.05, h - 0.03 - top + pad);
    for (let i = 0; i < nx; i++) add(place(card(cw - m, L - 0.16, 0, 0.1, 0.006), -w / 2 + m / 2 + cw * (i + 0.5), top - pad, z0, { rx: -tilt }), '#23262a', CLOTH);
    add(xcyl(0.035, w - 0.01, 0, h - 0.037, -d / 2 + 0.036, 8), '#f2b632', GLOSS);
  },

  arcade_machine(add, w, d, h, c) {
    const zb = -d / 2;
    const Y = (k) => h * k;
    // боковины-силуэт
    const prof = [[zb, 0], [d * 0.34, 0], [d * 0.36, Y(0.42)], [d / 2, Y(0.5)], [d / 2, Y(0.545)], [d * 0.16, Y(0.6)], [-d * 0.02, Y(0.85)], [d * 0.26, Y(0.9)], [d * 0.26, h], [zb, h]];
    for (const s of [-1, 1]) add(slab(prof, s > 0 ? w / 2 - 0.03 : -w / 2, s > 0 ? w / 2 : -w / 2 + 0.03), c, GLOSS);
    const iw = w - 0.06;
    add(plainBox(iw, h - 0.02, 0.04, 0, 0.01, zb + 0.02), INK, MATTE);
    add(plainBox(iw, Y(0.43), d * 0.8, 0, 0.0, -d * 0.09), '#23202b', GLOSS);
    add(plainBox(iw, Y(0.12), d * 0.68, 0, Y(0.86), -d * 0.12), INK, GLOSS);
    // светящаяся шапка без надписи: полосы и звезда-ромб
    const sy = Y(0.905);
    const sz = d * 0.24;
    add(card(iw - 0.02, h - sy - 0.012, 0, sy, sz), '#ff5fa2', LIT);
    add(card(iw - 0.02, (h - sy) * 0.24, 0, sy + (h - sy) * 0.1, sz + 0.002), '#ffd23f', LIT);
    for (const k of [-0.28, 0, 0.28]) add(place(card(0.07, 0.07, 0, -0.035, 0), w * k, sy + (h - sy) * 0.6, sz + 0.003, { rz: Math.PI / 4 }), '#5ff0ff', LIT);
    // экран наклонён, на нём — игра
    const a = [d * 0.14, Y(0.61)];
    const b = [-d * 0.04, Y(0.85)];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const rx = Math.atan2(b[0] - a[0], b[1] - a[1]);
    const on = (g, col, o) => add(place(g, 0, a[1], a[0], { rx }), col, o);
    on(plainBox(iw, L, 0.02, 0, 0, -0.012), '#0f1113', GLOSS);
    const [gw, gh] = [iw - 0.1, L - 0.07];
    on(card(gw, gh, 0, 0.035, 0.001), '#141a4a', LIT);
    on(card(gw, gh * 0.2, 0, 0.035, 0.003), '#2f8f4a', LIT);
    const px = gw / 12;
    for (const [x, y, ww, hh, col] of [[-3, 3.6, 2.4, 0.6, '#e0883c'], [2.6, 5, 2.8, 0.6, '#e0883c'], [-2.6, 4.6, 0.8, 1.2, '#ff5f5f'], [2.2, 6, 0.9, 0.9, '#ffd23f'], [3.4, 6, 0.9, 0.9, '#ffd23f'], [0, 2.2, 1, 1.4, '#5ff0ff'], [-4, 8.2, 2, 0.5, '#ffffff'], [4, 8.2, 1.4, 0.5, '#ff5fa2']]) on(card(px * ww, px * hh, px * x, 0.035 + px * y, 0.005), col, LIT);
    // пульт: джойстик и кнопки
    const [p0, p1] = [[d / 2 - 0.01, Y(0.53)], [d * 0.16, Y(0.585)]];
    const pr = Math.atan2(p1[1] - p0[1], p0[0] - p1[0]);
    const desk = (g, col, o = GLOSS) => add(place(g, 0, (p0[1] + p1[1]) / 2, (p0[0] + p1[0]) / 2, { rx: pr }), col, o);
    desk(plainBox(iw, 0.03, Math.hypot(p0[0] - p1[0], p0[1] - p1[1]), 0, -0.03, 0), '#2f2b3a');
    desk(can(0.03, 0.008, -w * 0.24, 0, 0, 9), INK);
    desk(cylinder(0.007, 0.06, -w * 0.24, 0, 0, 5), STEEL, METAL);
    desk(ball(0.022, -w * 0.24, 0.07, 0, 7), '#e0483e');
    for (let k = 0; k < 6; k++) desk(can(0.018, 0.012, w * (0.04 + 0.11 * (k % 3)), 0, k > 2 ? 0.045 : -0.025, 8), BRIGHT[k], LIT);
    // дверца монетоприёмника
    const zf = d * 0.31;
    add(plainBox(w * 0.42, Y(0.2), 0.012, 0, Y(0.1), zf + 0.004), '#3a3f45', METAL);
    for (const s of [-1, 1]) {
      add(card(0.05, 0.07, s * w * 0.1, Y(0.22), zf + 0.011), '#15171a', GLOSS);
      add(card(0.012, 0.035, s * w * 0.1, Y(0.232), zf + 0.013), '#ff8a3c', LIT);
    }
    // цветная полоса на боковинах
    for (const s of [-1, 1]) add(place(card(0.09, h * 0.62, 0, 0, 0), s * (w / 2 + 0.0015), h * 0.08, -d * 0.24, { rx: 0, ry: (s * Math.PI) / 2 }), '#ff5fa2', GLOSS);
  },

  cinema_seats(add, w, d, h, c) {
    const n = Math.max(1, Math.round(w / 0.6));
    const s = w / n;
    const arm = 0.07;
    const [zb, zf] = [-d / 2, d / 2];
    const soft = { r: 0.05, crown: 0, seg: 1, mid: 0 };
    for (let i = 0; i < n; i++) {
      const x = -w / 2 + s * (i + 0.5);
      const sw = s - arm - 0.01;
      add(puff(sw, 0.16, d * 0.56, x, 0.3, zf - d * 0.3, soft), c, CLOTH);
      add(plainBox(sw - 0.04, 0.05, d * 0.46, x, 0.255, zf - d * 0.32), INK, MATTE);
      // спинка: поясница, верх и подголовник, чуть откинута
      const at = (g, col) => add(place(g, x, 0.4, zb + 0.27, { rx: -0.13 }), col, CLOTH);
      at(puff(sw, 0.42, 0.13, 0, 0, 0, { ...soft, axis: 2 }), c);
      at(puff(sw * 0.94, h - 0.4 - 0.43, 0.12, 0, 0.425, 0, { ...soft, axis: 2 }), lighten(c, 0.07));
      at(plainBox(sw * 0.96, h - 0.43, 0.02, 0, 0, -0.075), darken(c));
      if (fine()) add(can(0.022, 0.002, x, 0.62, zb + 0.02, 8), PALE, GLOSS);
    }
    for (let i = 0; i <= n; i++) {
      const x = Math.min(w / 2 - arm / 2, Math.max(-w / 2 + arm / 2, -w / 2 + s * i));
      add(plainBox(arm - 0.02, 0.58, d * 0.4, x, 0, -0.02), '#33363b', GLOSS);
      add(puff(arm, 0.045, d * 0.56, x, 0.58, 0.03, { r: 0.018, crown: 0, seg: 1, mid: 0 }), INK, GLOSS);
      add(ring(0.036, 0.007, x, 0.628, 0.03 + d * 0.2, 'y', 10, 4), '#8b9299', METAL);
      add(plainBox(arm + 0.02, 0.012, d * 0.5, x, 0, -0.02), '#33363b', GLOSS);
    }
    // стаканчик и попкорн на подлокотнике
    if (!fine() || n < 2) return;
    add(can(0.03, 0.11, -w / 2 + s, 0.625, 0.03 + d * 0.2, 8, 0.037), '#e0483e', GLOSS);
    add(can(0.038, 0.01, -w / 2 + s, 0.735, 0.03 + d * 0.2, 8), PALE, GLOSS);
  },

  // ── Вестибюль и офис ──
  reception_desk(add, w, d, h, c) {
    const zf = d / 2;
    const n = Math.max(2, Math.round(w / 0.14)); // рейки
    const fd = 0.22; // толщина передней стенки
    const white = '#f0eee9';
    add(plainBox(w - 0.1, 0.08, fd - 0.06, 0, 0, zf - fd / 2 - 0.02), INK, MATTE);
    add(plainBox(w - 0.02, h - 0.14, fd - 0.05, 0, 0.08, zf - fd / 2 - 0.01), darken(c), WOOD);
    const slat = (w - 0.04) / n;
    // светлая середина из камня, по бокам — рейки
    const plain = Math.min(1.1, w * 0.34);
    for (let i = 0; i < n; i++) {
      const x = -w / 2 + 0.02 + slat * (i + 0.5);
      if (Math.abs(x) < plain / 2 + slat * 0.3) continue;
      add(plainBox(slat * 0.62, h - 0.17, 0.03, x, 0.09, zf - 0.03), c, WOOD);
    }
    add(plainBox(plain, h - 0.17, 0.035, 0, 0.09, zf - 0.03), white, GLOSS);
    add(card(plain + 0.03, 0.012, 0, 0.1, zf - 0.01), WARM, LIT);
    add(card(w - 0.06, 0.016, 0, h - 0.075, zf - 0.012), WARM, LIT);
    add(plainBox(w, 0.05, fd + 0.08, 0, h - 0.05, zf - (fd + 0.08) / 2), white, GLOSS);
    // рабочий стол за стойкой и боковины
    const zb = -d / 2;
    const dd = d - fd;
    add(plainBox(w - 0.06, 0.03, dd * 0.9, 0, 0.73, zf - fd - dd * 0.45), lighten(c, 0.3), WOOD);
    for (const s of [-1, 1]) add(plainBox(0.04, h - 0.05, d - 0.04, s * (w / 2 - 0.02), 0, -0.02), c, WOOD);
    const units = Math.max(1, Math.round(w / 1.5));
    for (let i = 0; i < units; i++) {
      const x = -w / 2 + (w / units) * (i + 0.5);
      const zz = zf - fd - 0.12;
      // монитор, клавиатура, бумаги, тумба
      const put = turned(add, Math.PI, x, zz);
      put(plainBox(0.2, 0.012, 0.14, 0, 0.76, 0), INK, GLOSS);
      put(plainBox(0.04, 0.12, 0.03, 0, 0.77, -0.02), INK, GLOSS);
      screen(put, 0.52, 0.31, 0, 0.86, 0.02, 0.025, '#4a7fa8', -0.05);
      add(plainBox(0.4, 0.014, 0.13, x, 0.761, zz - 0.2), '#3a3f45', GLOSS);
      add(flat(0.21, 0.29, x + 0.38, 0.763, zz - 0.14), PALE, MATTE);
      add(plainBox(0.42, 0.62, dd * 0.7, x - 0.42 > -w / 2 + 0.25 ? x - 0.42 : x + 0.42, 0.06, zf - fd - dd * 0.4), white, GLOSS);
    }
    if (!fine()) return;
    // цветы, звонок и визитки на верхней полке
    const [vx, vz] = [w * 0.36, zf - 0.15];
    add(bottle(0.05, 0.2, vx, h, vz, 10, 0.5), '#5c7382', GLOSS);
    for (let k = 0; k < 7; k++) {
      const a = k * 2.4;
      const e = [vx + Math.cos(a) * 0.07, h + 0.3 + (k % 3) * 0.035, vz + Math.sin(a) * 0.07];
      add(wire([vx, h + 0.18, vz], e, 0.003), LEAF[k % 4], MATTE);
      add(ball(0.026, ...e, 6, 0.8), k % 2 ? '#f4efe9' : '#d98a9a', MATTE);
    }
    const bx = -w * 0.2;
    add(can(0.045, 0.01, bx, h, vz, 10), INK, GLOSS);
    add(ball(0.036, bx, h + 0.02, vz, 9, 0.9), '#d2a63f', METAL);
    add(place(plainBox(0.1, 0.05, 0.012, 0, 0, 0), bx + 0.2, h, vz, { rx: -0.25 }), PALE, MATTE);
  },

  turnstile(add, w, d, h, c) {
    const t = TURNSTILE_POST;
    for (const s of [-1, 1]) {
      const x = s * (w / 2 - t / 2);
      // тумба со скруглёнными концами, тёмный верх, стеклянная вставка
      const cap = (r, L, y) => {
        const pts = [];
        for (const e of [1, -1]) for (let k = 0; k <= 5; k++) {
          const a = (k / 5) * Math.PI + (e > 0 ? 0 : Math.PI);
          pts.push([x + Math.cos(a) * r, y, e * (L / 2 - r) + Math.sin(a) * r]);
        }
        return pts;
      };
      add(loft([cap(t / 2 - 0.012, d - 0.03, 0), cap(t / 2 - 0.012, d - 0.03, 0.06)], { cap: false }), INK, MATTE);
      add(loft([cap(t / 2, d, 0.06), cap(t / 2, d, h - 0.035)]), c, METAL);
      add(loft([cap(t / 2 - 0.004, d - 0.01, h - 0.035), cap(t / 2 - 0.004, d - 0.01, h - 0.004), cap(t / 2 - 0.02, d - 0.05, h)]), INK, GLOSS);
      // створка сложена вдоль прохода: он открыт
      add(plainBox(0.01, h * 0.5, d * 0.28, x - s * (t / 2 + 0.012), h * 0.34, 0), null, GLASS);
      for (const q of [-1, 1]) add(plainBox(0.02, 0.05, 0.05, x - s * (t / 2 + 0.004), h * 0.36 + (q > 0 ? h * 0.4 : 0), 0), STEEL, METAL);
      // считыватель карт и огонёк с каждой стороны
      for (const q of [-1, 1]) {
        add(place(plainBox(t * 0.72, 0.014, 0.13, 0, 0, 0), x, h - 0.001, q * (d / 2 - 0.16), { rx: 0 }), '#15171a', GLOSS);
        add(flat(t * 0.4, 0.05, x, h + 0.0145, q * (d / 2 - 0.16)), '#5fd0ff', LIT);
      }
      const go = '#4fe08a';
      add(place(card(0.05, 0.05, 0, -0.025, 0), x, h * 0.72, d / 2 + 0.0015, { rz: Math.PI / 4 }), s > 0 ? go : '#e0483e', LIT);
      add(place(card(0.05, 0.05, 0, -0.025, 0), x, h * 0.72, -d / 2 - 0.0015, { rz: Math.PI / 4 }), s < 0 ? go : '#e0483e', LIT);
      add(card(0.012, h * 0.4, x - s * (t / 2 - 0.02), 0.12, d / 2 - 0.008), STEEL, METAL);
    }
  },

  atm(add, w, d, h, c) {
    const zb = -d / 2;
    const zf = d / 2 - 0.02;
    const zs = zf - d * 0.22; // плоскость экрана
    const [y1, y2, y3] = [h * 0.5, h * 0.56, h * 0.82];
    const prof = [[zb, 0], [zf - 0.02, 0], [zf, 0.03], [zf, y1], [zs + 0.05, y2], [zs, y3], [zf - 0.06, y3 + 0.03], [zf - 0.06, h], [zb, h]];
    add(slab(prof, -w / 2 + 0.03, w / 2 - 0.03), '#e6e8ea', GLOSS);
    for (const s of [-1, 1]) add(slab([[zb, 0], [zf + 0.02, 0], [zf + 0.02, y1 + 0.03], [zs + 0.12, y3], [zf - 0.03, y3 + 0.03], [zf - 0.03, h], [zb, h]], s > 0 ? w / 2 - 0.03 : -w / 2, s > 0 ? w / 2 : -w / 2 + 0.03), c, GLOSS);
    // светящаяся шапка
    const th = h - y3 - 0.05;
    add(signFaces([{ y: y3 + 0.04, z: zf - 0.056, w: w - 0.07, h: th }]), null, { material: signMaterial('БАНКОМАТ', c, (w - 0.07) / th) });
    // экран с кнопками по бокам
    const L = Math.hypot(y3 - y2, 0.05);
    const rx = -Math.atan2(0.05, y3 - y2);
    const on = (g, col, o = GLOSS) => add(place(g, 0, y2, zs + 0.05, { rx }), col, o);
    on(card(w * 0.72, L - 0.05, 0, 0.025, 0.002), '#15171a');
    on(card(w * 0.5, L - 0.09, 0, 0.045, 0.004), '#2a6f9a', LIT);
    on(card(w * 0.34, 0.03, -w * 0.04, L - 0.11, 0.006), '#e4f3fb', LIT);
    for (let k = 0; k < 3; k++) {
      on(card(w * 0.19, 0.036, -w * 0.12, 0.08 + k * 0.055, 0.006), '#7fc0de', LIT);
      on(card(w * 0.19, 0.036, w * 0.12, 0.08 + k * 0.055, 0.006), k ? '#7fc0de' : '#7fd8a0', LIT);
      for (const s of [-1, 1]) on(plainBox(0.034, 0.02, 0.01, s * w * 0.305, 0.088 + k * 0.055, 0.006), '#c9cdd1', METAL);
    }
    // наклонный пульт: цифры, карта, чек
    const pr = Math.atan2(y2 - y1, zf - zs - 0.05);
    const pad = (g, col, o = GLOSS) => add(place(g, 0, y1, zf, { rx: pr }), col, o);
    const PL = Math.hypot(y2 - y1, zf - zs - 0.05);
    pad(plainBox(w * 0.34, 0.006, PL * 0.8, -w * 0.12, 0, -PL / 2), '#3a3f45', METAL);
    for (let k = 0; k < 12; k++) pad(pack(0.034, 0.01, 0.02, -w * 0.12 + ((k % 3) - 1) * 0.046, 0.005, -PL * 0.18 - Math.floor(k / 3) * 0.025), k === 9 ? '#e0483e' : k === 11 ? '#3f9e5a' : '#eceeef');
    pad(plainBox(0.12, 0.012, 0.035, w * 0.22, 0, -PL * 0.62), '#15171a');
    pad(flat(0.085, 0.008, w * 0.22, 0.0135, -PL * 0.62), '#5ff0a0', LIT);
    // выдача денег и дверца сейфа
    add(plainBox(w * 0.56, 0.075, 0.016, 0, y1 - 0.15, zf + 0.004), '#3a3f45', METAL);
    add(card(w * 0.46, 0.02, 0, y1 - 0.122, zf + 0.0135), '#0f1113', GLOSS);
    add(card(w * 0.3, 0.008, 0, y1 - 0.09, zf + 0.0135), '#5ff0a0', LIT);
    add(plainBox(w - 0.14, y1 - 0.27, 0.008, 0, 0.07, zf + 0.003), '#d4d8db', GLOSS);
    add(place(can(0.016, 0.012, 0, 0, 0, 8), w * 0.32, y1 * 0.45, zf + 0.006, { rx: Math.PI / 2 }), INK, METAL);
  },

  mall_planter(add, w, d, h, c) {
    const seg = fine() ? 28 : 16;
    // всё круглое строится радиусом 1 и растягивается под размер
    const put = (g, col, o) => {
      g.scale(w / 2, 1, d / 2);
      g.computeVertexNormals();
      add(g, col, o);
    };
    const seat = 0.45;
    put(lathe([[0.86, 0], [0.86, 0.36], [0.66, 0.36]], 0, 0, 0, seg), '#dcd7cd', GLOSS);
    add(lathe([[0.866, 0.02], [0.866, 0.032]], 0, 0, 0, seg).scale(w / 2, 1, d / 2), WARM, LIT);
    // сиденье из реек
    const slats = fine() ? 30 : 16;
    for (let i = 0; i < slats; i++) {
      const [a, b] = [(i / slats) * Math.PI * 2, ((i + 0.86) / slats) * Math.PI * 2];
      const pts = [[1, a], [1, b], [0.66, b], [0.66, a]].map(([r, q]) => ({ x: (Math.cos(q) * r * w) / 2, y: (Math.sin(q) * r * d) / 2 }));
      add(extrudePolygon(pts, seat - 0.05, seat), i % 3 === 1 ? lighten(c, 0.08) : c, WOOD);
    }
    // чаша с землёй
    const by = Math.min(0.64, h * 0.45);
    put(lathe([[0.62, 0.3], [0.65, by - 0.03], [0.65, by], [0.57, by], [0.57, by - 0.06]], 0, 0, 0, seg), '#efece5', GLOSS);
    put(lathe([[0.575, by - 0.05], [0, by - 0.03]], 0, 0, 0, seg), '#4d3b2c', MATTE);
    // зелень: высокая пальма-драцена в середине, по краю кустики и цветы
    const r = rng(Math.round(w * 50 + h * 20));
    const R = Math.min(w, d) / 2;
    const y = by - 0.04;
    add(rod([0, y, 0], [0.02, h * 0.68, 0.01], 0.028, 6, 0.018), '#7a5f43', MATTE);
    const crown = fine() ? 15 : 8;
    for (let i = 0; i < crown; i++) {
      const lvl = i / crown;
      frond(add, 0.02, h * 0.66, 0.01, i * 2.4, R * (0.62 - lvl * 0.2), (h * 0.32) * (0.35 + lvl * 0.62), 0.04, LEAF[i % 4]);
    }
    const bushes = fine() ? 9 : 5;
    for (let i = 0; i < bushes; i++) {
      const a = (i / bushes) * Math.PI * 2;
      const [x, z] = [(Math.cos(a) * w * 0.41) / 2, (Math.sin(a) * d * 0.41) / 2];
      if (i % 3 === 2) {
        add(ball(R * 0.13, x, y + 0.06, z, 7, 0.9), LEAF[2], MATTE);
        for (let k = 0; k < 6; k++) add(ball(0.022, x + (r() - 0.5) * R * 0.2, y + 0.06 + R * 0.1 + r() * 0.02, z + (r() - 0.5) * R * 0.2, 5), k % 2 ? '#f4efe9' : '#e0708a', MATTE);
      } else for (let k = 0; k < 7; k++) frond(add, x, y, z, k * 0.9 + i, R * (0.2 + r() * 0.08), h * (0.14 + r() * 0.08), 0.03, LEAF[(i + k) % 4]);
    }
  },
};

/** Картинка блюда на меню: бургер, напиток, пицца, лапша — плоские фигурки. */
function dish(add, x, y, z, r, k) {
  const round = (rad, dx, dy, dz, col, from = 0, len = Math.PI * 2, n = 12) => {
    const g = new THREE.CircleGeometry(rad, n, from, len);
    g.translate(x + dx, y + dy, z + dz);
    add(g, col, LIT);
  };
  const bar = (w, h, dx, dy, dz, col) => add(card(w, h, x + dx, y + dy, z + dz), col, LIT);
  round(r, 0, 0, 0, '#f3ead8');
  if (k % 4 === 0) {
    round(r * 0.62, 0, 0.06 * r, 0.002, '#e09a45', 0, Math.PI);
    bar(r * 1.3, r * 0.16, 0, -0.1 * r, 0.002, '#6fae3f');
    bar(r * 1.2, r * 0.2, 0, -0.3 * r, 0.002, '#7a3f24');
    bar(r * 1.2, r * 0.22, 0, -0.52 * r, 0.002, '#e09a45');
  } else if (k % 4 === 1) {
    bar(r * 0.62, r * 0.95, 0, -0.62 * r, 0.002, '#d84a3c');
    bar(r * 0.74, r * 0.14, 0, 0.3 * r, 0.002, '#ffffff');
    bar(r * 0.08, r * 0.42, 0.1 * r, 0.42 * r, 0.002, '#3a9ec4');
  } else if (k % 4 === 2) {
    round(r * 0.8, 0, 0, 0.002, '#e0a545');
    round(r * 0.66, 0, 0, 0.004, '#d8583c');
    for (let i = 0; i < 5; i++) round(r * 0.12, Math.cos(i * 1.26) * r * 0.4, Math.sin(i * 1.26) * r * 0.4, 0.006, i % 2 ? '#f6e27a' : '#5f9a3f', 0, Math.PI * 2, 7);
  } else {
    round(r * 0.72, 0, 0, 0.002, '#c8472f', Math.PI, Math.PI);
    round(r * 0.6, 0, 0.02 * r, 0.004, '#f0cf6a', 0, Math.PI);
    round(r * 0.14, 0.2 * r, 0.24 * r, 0.006, '#5f9a3f', 0, Math.PI * 2, 7);
  }
}
