/**
 * Товар на полках магазинов: продукты, одежда, обувь, косметика, техника, игрушки, для дома, книги, аптека.
 * goodsRow кладёт один ряд полки. Всё красится по вершинам (opts.paint): сколько бы ни было цветов,
 * стеллаж тратит на товар одно-два обращения к видеокарте. Сторон, которых не видно, не строим.
 */
import * as THREE from 'three';
import { toGeometry } from '../meshUtils.js';
import { rng } from '../random.js';
import { fine, card, place, lighten, darken } from './itemParts.js';
import { bookRow } from './itemsDecor.js';

export const MATTE = { paint: 'matte' };
export const GLOSS = { paint: 'gloss' };
export const CLOTH = { paint: 'fabric' };
/** Светится своим цветом: экраны, полоски света. */
export const LIT = { paint: 'signal' };

const TAU = Math.PI * 2;

// ── заготовки на десяток треугольников ──

const quads = (list) => toGeometry(list.flatMap((q) => [0, 1, 2, 0, 2, 3].flatMap((i) => q[i])));

/** Коробка на полке: лицо в плоскости z, дальше — вглубь на d. Низа и задней стороны нет. x — центр, y — низ. */
export function pack(w, h, d, x = 0, y = 0, z = 0) {
  const [a, b, t, k] = [x - w / 2, x + w / 2, y + h, z - d];
  return quads([
    [[a, y, z], [b, y, z], [b, t, z], [a, t, z]],
    [[a, t, z], [b, t, z], [b, t, k], [a, t, k]],
    [[b, y, z], [b, y, k], [b, t, k], [b, t, z]],
    [[a, y, k], [a, y, z], [a, t, z], [a, t, k]],
  ]);
}

/** Горизонтальная плоскость лицом вверх, центр — в точке. */
export function flat(w, d, x, y, z) {
  const [a, b, c, e] = [x - w / 2, x + w / 2, z + d / 2, z - d / 2];
  return quads([[[a, y, c], [b, y, c], [b, y, e], [a, y, e]]]);
}

/** Точки и готовые нормали → геометрия. */
function smooth(pos, nor) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return g;
}

/** Товар стоит на полке спиной к стенке: задние грани круглых вещей не строим (выставляет goodsRow). */
let onShelf = false;
const hidden = (a) => onShelf && Math.sin(a) < -0.4;

/** Банка, стакан, крышка: стенка и верх, r2 — радиус верха; lid = false — верх закрыт другой вещью. */
export function can(r, h, x = 0, y = 0, z = 0, seg = 7, r2 = r, lid = true) {
  const pos = [];
  const nor = [];
  for (let i = 0; i < seg; i++) {
    const [a, b] = [(i / seg) * TAU, ((i + 1) / seg) * TAU];
    const [ca, sa, cb, sb] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b)];
    const [p, q] = [[x + ca * r, y, z + sa * r], [x + cb * r, y, z + sb * r]];
    const [s, t] = [[x + cb * r2, y + h, z + sb * r2], [x + ca * r2, y + h, z + sa * r2]];
    if (lid) {
      pos.push(x, y + h, z, ...s, ...t);
      nor.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
    }
    if (hidden((a + b) / 2)) continue;
    pos.push(...p, ...s, ...q, ...p, ...t, ...s);
    nor.push(ca, 0, sa, cb, 0, sb, cb, 0, sb, ca, 0, sa, ca, 0, sa, cb, 0, sb);
  }
  return smooth(pos, nor);
}

/** Бутылка или флакон: плечики и горлышко гладкие. */
export function bottle(r, h, x, y, z, seg = 6, neck = 0.38) {
  const prof = [[r, 0], [r, h * 0.62], [r * neck, h * 0.82], [r * neck, h]];
  const slope = [0, 0.35, 0.6, 0];
  const pos = [];
  const nor = [];
  const put = (k, a) => {
    pos.push(x + Math.cos(a) * prof[k][0], y + prof[k][1], z + Math.sin(a) * prof[k][0]);
    const q = Math.hypot(1, slope[k]);
    nor.push(Math.cos(a) / q, slope[k] / q, Math.sin(a) / q);
  };
  for (let i = 0; i < seg; i++) {
    const [a, b] = [(i / seg) * TAU, ((i + 1) / seg) * TAU];
    if (hidden((a + b) / 2)) continue;
    for (let k = 0; k < 3; k++) for (const [m, q] of [[k, a], [k + 1, b], [k, b], [k, a], [k + 1, a], [k + 1, b]]) put(m, q);
  }
  return smooth(pos, nor);
}

/** Шарик: мяч, яблоко, шар бассейна. Низ не строится — на нём шарик лежит. sy — приплюснутость. */
export function ball(r, x, y, z, seg = 6, sy = 1) {
  const pos = [];
  const nor = [];
  const at = (lat, i, half) => {
    const a = ((i + half) / seg) * TAU;
    const c = Math.sqrt(1 - lat * lat);
    return [Math.cos(a) * c, lat, Math.sin(a) * c];
  };
  const tri = (...pts) => {
    for (const p of pts) {
      pos.push(x + p[0] * r, y + p[1] * r * sy, z + p[2] * r);
      nor.push(...p);
    }
  };
  for (let i = 0; i < seg; i++) {
    tri([0, 1, 0], at(0.5, i + 1, 0), at(0.5, i, 0));
    if (hidden(((i + 0.5) / seg) * TAU)) continue;
    tri(at(0.5, i, 0), at(0.5, i + 1, 0), at(-0.4, i, 0.5));
    tri(at(0.5, i + 1, 0), at(-0.4, i + 1, 0.5), at(-0.4, i, 0.5));
  }
  return smooth(pos, nor);
}

/** Тело по кольцам точек (одинаковое число в каждом): гладкое, верхний конец по желанию закрыт. */
export function loft(rings, { cap = true } = {}) {
  const n = rings[0].length;
  const pos = rings.flat(2);
  const idx = [];
  for (let k = 0; k + 1 < rings.length; k++) {
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      idx.push(k * n + i, (k + 1) * n + j, k * n + j, k * n + i, (k + 1) * n + i, (k + 1) * n + j);
    }
  }
  if (cap) {
    const top = pos.length / 3;
    pos.push(...rings.at(-1).flat());
    for (let i = 1; i + 1 < n; i++) idx.push(top, top + i + 1, top + i);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Кольцо-овал в горизонтальной плоскости для loft. */
export const oval = (x, y, z, rx, rz, n = 9) => Array.from({ length: n }, (_, i) => [x + Math.cos((i / n) * TAU) * rx, y, z + Math.sin((i / n) * TAU) * rz]);

// ── одежда ──

/** Правая половина силуэта от ворота до середины низа: [x, y], y — вниз от плечиков, м. */
const CUTS = {
  shirt: [[0.07, 0], [0.2, -0.05], [0.29, -0.27], [0.21, -0.31], [0.175, -0.19], [0.18, -0.66]],
  coat: [[0.07, 0], [0.21, -0.05], [0.29, -0.56], [0.215, -0.58], [0.185, -0.22], [0.215, -0.94]],
  dress: [[0.06, 0], [0.16, -0.03], [0.17, -0.17], [0.125, -0.4], [0.24, -0.98]],
  trousers: [[0.17, 0], [0.19, -0.16], [0.17, -0.92], [0.055, -0.92], [0.015, -0.3]],
};

/** Вещь на плечиках лицом на +Z: висит от начала координат вниз, толщиной t. */
export function garment(cut, k = 1, t = 0.045) {
  const half = CUTS[cut];
  const pts = [...half, ...half.map(([x, y]) => [-x, y]).reverse()].map(([x, y]) => new THREE.Vector2(x * k, y * k));
  const pos = [];
  for (const f of THREE.ShapeUtils.triangulateShape(pts, [])) {
    const [a, b, c] = f.map((i) => pts[i]);
    const turn = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x) > 0;
    const [p, q] = turn ? [b, c] : [c, b];
    for (const v of [a, p, q]) pos.push(v.x, v.y, t / 2);
    for (const v of [a, q, p]) pos.push(v.x, v.y, -t / 2);
  }
  pts.forEach((a, i) => {
    const b = pts[(i + 1) % pts.length];
    // контур идёт по часовой стрелке — наружу смотрит эта сторона
    for (const [v, z] of [[a, 1], [b, -1], [a, -1], [a, 1], [b, 1], [b, -1]]) pos.push(v.x, v.y, (z * t) / 2);
  });
  return toGeometry(pos);
}

export const WEAR = ['#30405a', '#c9b79c', '#8c3b45', '#e8e4dc', '#5f7a68', '#2b2d31', '#b9704a', '#7f93ad', '#d9a7ab', '#6b5a7d', '#d8b24c', '#9aa3a0'];

/** Вещи на штанге от x0 до x1 на высоте y: ряд вешалок ребром к покупателю. z — середина глубины, drop — сколько места до пола. */
export function hangRow(add, x0, x1, y, z, { step = 0.075, seed = 1, depth = 0.6, drop = 1.2 } = {}) {
  const r = rng(seed * 131 + 9);
  const n = Math.max(2, Math.floor((x1 - x0) / (fine() ? step : step * 1.7)));
  const kk = Math.min(1, (depth - 0.02) / 0.58);
  const fits = ['shirt', 'coat', 'shirt', 'dress', 'trousers'].filter((c) => -kk * Math.min(...CUTS[c].map((p) => p[1])) < drop - 0.1);
  let left = 0;
  let cut = 'shirt';
  let c = WEAR[0];
  for (let i = 0; i < n; i++) {
    if (left-- <= 0) {
      left = 1 + Math.floor(r() * 4);
      cut = fits[Math.floor(r() * fits.length)] || 'shirt';
      c = WEAR[Math.floor(r() * WEAR.length)];
    }
    const x = x0 + ((x1 - x0) * (i + 0.5)) / n;
    add(place(garment(cut, kk * (0.94 + r() * 0.06), step * 0.62), x, y - 0.075, z, { ry: Math.PI / 2 + (r() - 0.5) * 0.16 }), i % 3 === 2 ? lighten(c, 0.14) : c, CLOTH);
    if (fine()) add(pack(0.005, 0.085, 0.005, x, y - 0.078, z + 0.0025), '#b9bec4', GLOSS);
  }
}

/** Стопка сложенных вещей: лицо в плоскости z. */
function foldStack(add, x, y, z, w, d, n, c) {
  for (let i = 0; i < n; i++) add(pack(w * (1 - (i % 2) * 0.03), 0.03, d, x, y + i * 0.034, z - (i % 2) * 0.006), i % 3 === 1 ? lighten(c, 0.22) : i % 3 === 2 ? darken(c) : c, CLOTH);
}

// ── отдельные товары ──

/** Ботинок или кроссовок вдоль X, носок на +X. */
function shoe(add, x, y, z, c, k, heel) {
  const len = 0.27 * k;
  const slice = (q, w, y0, y1) => {
    const [px, hw] = [x + (q - 0.5) * len, (w * k) / 2];
    return [[px, y + y0 * k, z - hw], [px, y + (y0 + (y1 - y0) * 0.55) * k, z - hw * 0.98], [px, y + y1 * k, z - hw * 0.45], [px, y + y1 * k, z + hw * 0.45], [px, y + (y0 + (y1 - y0) * 0.55) * k, z + hw * 0.98], [px, y + y0 * k, z + hw]];
  };
  const up = heel ? 0.055 : 0.022;
  add(loft([slice(0, 0.05, up, up + 0.085), slice(0.1, 0.07, up, up + 0.1), slice(0.34, 0.075, up * 0.7, 0.115), slice(0.58, 0.085, 0.016, 0.075), slice(0.85, 0.088, 0.014, 0.052), slice(1, 0.05, 0.014, 0.032)]), c, GLOSS);
  if (heel) add(pack(0.03 * k, up * k, 0.05 * k, x - len * 0.4, y, z + 0.025 * k), darken(c), GLOSS);
  else add(pack(len * 1.02, 0.022 * k, 0.086 * k, x, y, z + 0.043 * k), '#f1efe9', GLOSS);
}

/** Плюшевый мишка сидит лицом на +Z. */
export function bear(add, x, y, z, s, c) {
  const b = (r, px, py, pz, sy = 1, col = c) => add(ball(r * s, x + px * s, y + py * s, z + pz * s, 6, sy), col, MATTE);
  b(0.33, 0, 0.32, 0, 1.05);
  b(0.27, 0, 0.8, 0.02);
  for (const q of [-1, 1]) {
    b(0.1, q * 0.21, 1.02, 0);
    b(0.12, q * 0.22, 0.12, 0.28);
    b(0.1, q * 0.33, 0.45, 0.12);
  }
  b(0.12, 0, 0.74, 0.22, 0.8, lighten(c, 0.5));
}

/** Экран: чёрная рамка и светящаяся картинка. */
export function screen(add, w, h, x, y, z, t, tone, tilt = 0) {
  const put = (g, c, o) => add(place(g, x, y, z, { rx: tilt }), c, o);
  put(pack(w, h, t), '#15171a', GLOSS);
  const b = Math.min(0.012, w * 0.05);
  put(card(w - 2 * b, h - 2 * b, 0, b, 0.002), tone, LIT);
  if (!fine()) return;
  put(card((w - 2 * b) * 0.5, (h - 2 * b) * 0.34, -w * 0.12, h * 0.42, 0.004), lighten(tone, 0.45), LIT);
  put(card((w - 2 * b) * 0.8, (h - 2 * b) * 0.12, 0, h * 0.16, 0.004), lighten(tone, 0.2), LIT);
}
const SCREENS = ['#2f6f9f', '#3f8f7a', '#8f4f7f', '#b0703a', '#4a5fa8'];

const FOOD = ['#c43a31', '#e0a526', '#2f7d4a', '#2f62a3', '#d9772b', '#7a3b6b', '#f0e6cf', '#5fa3b5'];
const BEAUTY = ['#e9c7c9', '#f4efe9', '#c9a25c', '#2a2527', '#d98a9a', '#b9a6cf', '#8fb7ad'];
export const BRIGHT = ['#e0483e', '#f2b632', '#3f9e5a', '#3a7fc4', '#f08a3c', '#a65fb0', '#58b8c4'];
const CALM = ['#d8cfc0', '#8fa096', '#b5714f', '#5c7382', '#e6e1d8', '#c6a15b', '#494d52'];

/**
 * Группы одинаковых упаковок подряд, как в магазине. kinds — [ширина места, рисовальщик(x, r, цвет)].
 */
function blocks(L, r, colors, kinds, [lo, hi] = [3, 5]) {
  let x = L.x0;
  let last = -1;
  while (x < L.x1 - 0.05) {
    let i = Math.floor(r() * kinds.length);
    if (i === last) i = (i + 1) % kinds.length;
    last = i;
    const [step, draw] = kinds[i];
    const c = colors[Math.floor(r() * colors.length)];
    const n = Math.min(lo + Math.floor(r() * (hi - lo + 1)), Math.floor((L.x1 - x) / step));
    if (n < 1) {
      // остаток полки короче упаковки — пробуем самую узкую
      const thin = kinds.reduce((a, b) => (b[0] < a[0] ? b : a));
      if (L.x1 - x < thin[0]) break;
      thin[1](x + thin[0] / 2, r, c, 0);
      x += thin[0];
      continue;
    }
    for (let k = 0; k < n; k++) draw(x + step * (k + 0.5), r, c, k);
    x += step * n + 0.015;
  }
}

/**
 * Что лежит на полке. L — { x0, x1 — края, y — верх полки, z — передний край, d — глубина, h — свободная высота,
 * i — номер полки снизу, last — верхняя, k — крупнее обычного (двусторонний стеллаж) }.
 */
const ROWS = {
  grocery(add, L, r) {
    const k = L.k;
    const H = (v) => Math.min(v * k, L.h - 0.02);
    const z = L.z - 0.015;
    blocks(L, r, FOOD, [
      // крупы и хлопья
      [0.125 * k, (x, q, c) => {
        const h = H(0.25);
        add(pack(0.118 * k, h, L.d * 0.8, x, L.y, z), c, GLOSS);
        add(card(0.08 * k, h * 0.34, x, L.y + h * 0.42, z + 0.002), c === '#f0e6cf' ? '#c43a31' : '#f7f1e1', GLOSS);
      }],
      // консервы в два ряда
      [0.085 * k, (x, q, c) => {
        for (const j of [0, 1]) {
          const h = Math.min(0.105 * k, (L.h - 0.02) / 2);
          add(can(0.038 * k, h * 0.98, x, L.y + j * h, z - 0.045 * k, 6, 0.038 * k, j > 0), j ? lighten(c, 0.12) : c, GLOSS);
        }
      }],
      // соки, масло, вода
      [0.088 * k, (x, q, c) => {
        const h = H(0.27) * 0.93;
        add(bottle(0.038 * k, h, x, L.y, z - 0.045 * k), lighten(c, 0.1), GLOSS);
        add(can(0.018 * k, h * 0.07, x, L.y + h, z - 0.045 * k, 5), c === '#f0e6cf' ? '#2f62a3' : '#f7f1e1', GLOSS);
      }],
      // чипсы и конфеты: пухлые пакеты
      [0.17 * k, (x, q, c) => {
        const h = H(0.24);
        const w = 0.16 * k;
        const [a, b, t, m] = [x - w / 2, x + w / 2, L.y + h, [x, L.y + h * 0.48, z]];
        const e = z - 0.06;
        const ring = [[a, L.y, e], [b, L.y, e], [b, t, e], [a, t, e]];
        add(toGeometry(ring.flatMap((p, i) => [...p, ...ring[(i + 1) % 4], ...m])), c, GLOSS);
        add(card(w * 0.42, h * 0.2, x, L.y + h * 0.4, z + 0.001), '#f7f1e1', GLOSS);
      }],
    ]);
  },
  clothes(add, L, r) {
    const w = 0.27;
    const n = Math.max(1, Math.floor((L.x1 - L.x0) / (w + 0.05)));
    const s = (L.x1 - L.x0) / n;
    for (let i = 0; i < n; i++) foldStack(add, L.x0 + s * (i + 0.5), L.y, L.z - 0.02, w, L.d * 0.82, Math.min(4 + Math.floor(r() * 4), Math.floor((L.h - 0.04) / 0.034), L.k > 1 ? 5 : 7), WEAR[Math.floor(r() * WEAR.length)]);
  },
  shoes(add, L, r) {
    const s0 = 0.34;
    const n = Math.max(1, Math.floor((L.x1 - L.x0) / s0));
    const s = (L.x1 - L.x0) / n;
    const COLORS = ['#e6e3dc', '#2a2c30', '#8a5a3a', '#b8443c', '#3d5a80', '#c9a27a', '#6d7f6a', '#d98a9a'];
    for (let i = 0; i < n; i++) {
      const x = L.x0 + s * (i + 0.5);
      let y = L.y;
      // внизу — коробки, на них пара для примерки
      if (L.i === 0 || r() < 0.18) {
        const m = L.h > 0.36 ? 2 : 1;
        for (let j = 0; j < m; j++) {
          add(pack(0.3, 0.105, L.d * 0.62, x, y, L.z - 0.02), ['#c9b79c', '#e8e6e1', '#5c7382'][Math.floor(r() * 3)], MATTE);
          add(card(0.09, 0.05, x + 0.08, y + 0.03, L.z - 0.018), '#ffffff', MATTE);
          y += 0.108;
        }
      }
      const c = COLORS[Math.floor(r() * COLORS.length)];
      const heel = r() < 0.3;
      const kk = Math.min(1, (L.h - (y - L.y) - 0.01) / 0.15);
      shoe(add, x - 0.01, y, L.z - 0.08, c, kk, heel);
      if (fine() && L.k <= 1) shoe(add, x + 0.012, y, L.z - 0.2, c, kk, heel);
    }
  },
  cosmetics(add, L, r) {
    const z = L.z - 0.015;
    const H = (v) => Math.min(v, L.h - 0.055);
    blocks(L, r, BEAUTY, [
      // флакон с крышкой
      [0.082, (x, q, c) => {
        add(can(0.026, H(0.13), x, L.y, z - 0.03, 6), c, GLOSS);
        add(can(0.013, 0.035, x, L.y + H(0.13), z - 0.03, 5), c === '#c9a25c' ? '#2a2527' : '#c9a25c', GLOSS);
      }],
      // баночка крема
      [0.1, (x, q, c) => {
        add(can(0.038, 0.035, x, L.y, z - 0.042, 7, 0.038, false), '#f7f3ee', GLOSS);
        add(can(0.04, 0.022, x, L.y + 0.035, z - 0.042, 7), c, GLOSS);
      }],
      // коробочка духов
      [0.105, (x, q, c) => {
        add(pack(0.08, H(0.13), 0.05, x, L.y, z), c, GLOSS);
        add(card(0.045, 0.03, x, L.y + 0.055, z + 0.0015), c === '#2a2527' ? '#c9a25c' : '#fbf8f4', GLOSS);
      }],
      // тюбик на крышке
      [0.075, (x, q, c) => {
        add(can(0.018, 0.028, x, L.y, z - 0.022, 6, 0.018, false), '#f7f3ee', GLOSS);
        const [h, w] = [H(0.15), 0.024];
        add(toGeometry([x - 0.018, L.y + 0.028, z - 0.004, x + 0.018, L.y + 0.028, z - 0.004, x + w, L.y + h, z - 0.022, x - 0.018, L.y + 0.028, z - 0.004, x + w, L.y + h, z - 0.022, x - w, L.y + h, z - 0.022]), c, GLOSS);
      }],
    ].map(([s, f]) => [s * L.k, f]));
  },
  tech(add, L, r) {
    const z = L.z - 0.03;
    const tone = () => SCREENS[Math.floor(r() * SCREENS.length)];
    if (L.last && L.h > 0.32) {
      // телевизоры
      const w = Math.min(0.62, ((L.h - 0.07) * 16) / 9, L.x1 - L.x0 - 0.02);
      const n = Math.max(1, Math.floor((L.x1 - L.x0) / (w + 0.05)));
      const s = (L.x1 - L.x0) / n;
      for (let i = 0; i < n; i++) {
        const x = L.x0 + s * (i + 0.5);
        add(pack(w * 0.4, 0.012, 0.14, x, L.y, z), '#26292d', GLOSS);
        add(pack(0.05, 0.05, 0.02, x, L.y, z - 0.07), '#26292d', GLOSS);
        screen(add, w, (w * 9) / 16, x, L.y + 0.04, z - 0.05, 0.025, tone());
      }
      return;
    }
    if (L.i === 0) {
      // внизу — коробки с техникой
      blocks(L, r, ['#f2f2f0', '#2d3136', '#d8c3a0'], [
        [0.36, (x, q, c) => {
          const h = Math.min(0.26, L.h - 0.03);
          add(pack(0.34, h, L.d * 0.8, x, L.y, z), c, MATTE);
          add(card(0.2, h * 0.5, x, L.y + h * 0.32, z + 0.002), tone(), GLOSS);
        }],
        [0.25, (x, q, c) => {
          for (const j of [0, 1]) add(pack(0.23, 0.115, L.d * 0.7, x, L.y + j * 0.12, z), c, MATTE);
          add(card(0.1, 0.05, x - 0.03, L.y + 0.03, z + 0.002), '#e0483e', GLOSS);
        }],
      ], [1, 2]);
      return;
    }
    blocks(L, r, ['#c4c8cc', '#2a2d31', '#e8e8e6'], [
      // ноутбук
      [0.37, (x, q, c) => {
        add(pack(0.31, 0.014, 0.2, x, L.y, z), c, GLOSS);
        add(flat(0.27, 0.09, x, L.y + 0.0155, z - 0.13), '#1c1e21', GLOSS);
        screen(add, 0.31, Math.min(0.2, L.h - 0.04), x, L.y + 0.014, z - 0.2, 0.008, tone(), -0.22);
      }],
      // телефоны на подставках
      [0.12, (x) => {
        add(pack(0.05, 0.05, 0.05, x, L.y, z - 0.02), '#f2f2f0', GLOSS);
        screen(add, 0.075, Math.min(0.155, L.h - 0.04), x, L.y + 0.02, z - 0.012, 0.008, tone(), -0.35);
      }],
      // колонка
      [0.15, (x, q, c) => {
        const h = Math.min(0.17, L.h - 0.03);
        add(can(0.055, h, x, L.y, z - 0.06, 8), c === '#e8e8e6' ? '#3a7fc4' : c, MATTE);
        add(can(0.056, 0.012, x, L.y + h * 0.8, z - 0.06, 8), '#0f1113', GLOSS);
      }],
    ], [1, 3]);
  },
  toys(add, L, r) {
    const z = L.z - 0.02;
    const s = Math.min(1, L.h / 0.3);
    blocks(L, r, BRIGHT, [
      [0.25 * s, (x, q) => bear(add, x, L.y, z - 0.12 * s, 0.235 * s, ['#a9713f', '#d9b98a', '#7a5136', '#e3a3ad'][Math.floor(q() * 4)])],
      // мяч
      [0.21 * s, (x, q, c) => {
        add(ball(0.095 * s, x, L.y + 0.092 * s, z - 0.1 * s, 8), c, GLOSS);
        add(can(0.084 * s, 0.025 * s, x, L.y + 0.12 * s, z - 0.1 * s, 8, 0.07 * s), '#fbfaf5', GLOSS);
      }],
      // машинка
      [0.25 * s, (x, q, c) => {
        const y = L.y + 0.03 * s;
        add(pack(0.22 * s, 0.055 * s, 0.1 * s, x, y, z), c, GLOSS);
        add(pack(0.11 * s, 0.05 * s, 0.085 * s, x - 0.01, y + 0.055 * s, z - 0.007), c, GLOSS);
        add(card(0.09 * s, 0.034 * s, x - 0.01, y + 0.062 * s, z - 0.005), '#cfe6ee', GLOSS);
        for (const q2 of [-1, 1]) add(place(can(0.03 * s, 0.012, 0, 0, 0, 7), x + q2 * 0.065 * s, L.y + 0.03 * s, z - 0.004, { rx: Math.PI / 2 }), '#202226', MATTE);
      }],
      // кубики башенкой
      [0.13 * s, (x) => {
        for (let j = 0; j < 3; j++) add(place(pack(0.075 * s, 0.075 * s, 0.075 * s, 0, 0, 0.0375 * s), x, L.y + j * 0.076 * s, z - 0.06, { ry: (j % 2) * 0.35 }), BRIGHT[Math.floor(r() * 7)], GLOSS);
      }],
      // игрушка в коробке с окошком
      [0.2 * s, (x, q, c) => {
        const h = Math.min(0.26, L.h - 0.02);
        add(pack(0.185 * s, h, L.d * 0.6, x, L.y, z), c, GLOSS);
        add(card(0.13 * s, h * 0.5, x, L.y + h * 0.14, z + 0.002), '#eaf4f7', GLOSS);
        add(card(0.05 * s, h * 0.32, x, L.y + h * 0.16, z + 0.004), BRIGHT[Math.floor(q() * 7)], GLOSS);
      }],
    ], [1, 2]);
  },
  home(add, L, r) {
    const z = L.z - 0.02;
    const H = (v) => Math.min(v, L.h - 0.02);
    blocks(L, r, CALM, [
      // кастрюля
      [0.27, (x, q, c) => {
        const h = H(0.17) - 0.04;
        add(can(0.095, h, x, L.y, z - 0.11, 10), c, GLOSS);
        add(can(0.098, 0.018, x, L.y + h, z - 0.11, 10, 0.07), '#c9cdd1', GLOSS);
        add(can(0.016, 0.02, x, L.y + h + 0.018, z - 0.11, 5), '#26292d', GLOSS);
        for (const s of [-1, 1]) add(pack(0.035, 0.012, 0.03, x + s * 0.108, L.y + h * 0.75, z - 0.095), '#26292d', GLOSS);
      }],
      // стопка тарелок
      [0.24, (x, q, c) => {
        for (let j = 0; j < 4; j++) add(can(0.06, 0.016, x, L.y + j * 0.019, z - 0.11, 9, 0.105, j === 3), j % 2 ? '#f6f3ed' : c, GLOSS);
      }],
      // ваза
      [0.17, (x, q, c) => add(bottle(0.065, H(0.25), x, L.y, z - 0.08, 9, 0.45), c, GLOSS)],
      // полотенца
      [0.26, (x, q, c) => foldStack(add, x, L.y, z, 0.23, L.d * 0.7, 5, c)],
      // настольная лампа
      [0.2, (x, q, c) => {
        const h = H(0.3);
        add(can(0.05, 0.012, x, L.y, z - 0.09, 8), '#8a6a4a', GLOSS);
        add(can(0.009, h * 0.6, x, L.y, z - 0.09, 5), '#8a6a4a', GLOSS);
        add(can(0.085, h * 0.45, x, L.y + h * 0.55, z - 0.09, 9, 0.05), lighten(c, 0.5), MATTE);
      }],
      // подушка
      [0.32, (x, q, c) => {
        const s = H(0.28);
        add(place(loft([-0.5, -0.4, 0, 0.4, 0.5].map((v) => oval(0, v * s, 0, s * (Math.abs(v) > 0.45 ? 0.44 : 0.5), Math.abs(v) > 0.45 ? 0.012 : 0.05 - v * v * 0.1, 8))), x, L.y + s * 0.5, z - 0.1, { rx: -0.12 }), c, CLOTH);
      }],
    ], [1, 2]);
  },
  books(add, L, r) {
    // ряды корешков вперемежку с книгами лицом
    let x = L.x0;
    const z = L.z - 0.02;
    let k = Math.floor(r() * 2);
    while (x < L.x1 - 0.1) {
      if (k++ % 2) {
        const n = Math.min(2 + Math.floor(r() * 2), Math.floor((L.x1 - x) / 0.18));
        for (let i = 0; i < n; i++) {
          const h = Math.min(0.23, L.h - 0.03);
          const c = [...CALM, ...FOOD][Math.floor(r() * 15)];
          add(place(pack(0.155, h, 0.06), x + 0.09, L.y, z, { rx: -0.08 }), c, MATTE);
          add(place(card(0.115, h * 0.16, 0, h * 0.68, 0.002), x + 0.09, L.y, z, { rx: -0.08 }), lighten(c, 0.65), MATTE);
          add(place(card(0.08, h * 0.34, 0, h * 0.2, 0.002), x + 0.09, L.y, z, { rx: -0.08 }), CALM[Math.floor(r() * 7)], MATTE);
          x += 0.18;
        }
        x += 0.01;
        continue;
      }
      const to = Math.min(L.x1, x + 0.42 + r() * 0.3);
      bookRow(add, x, to, L.y, z, L.d * 0.7, Math.min(0.27, L.h - 0.02), Math.floor(r() * 9999), 1.7 * L.k);
      x = to + 0.02;
    }
  },
  drugs(add, L, r) {
    const z = L.z - 0.015;
    const STRIPES = ['#2f9e6b', '#3a7fc4', '#d9534a', '#e9a23b', '#7a5fb0', '#2fa3a8'];
    blocks(L, r, STRIPES, [
      [0.098, (x, q, c, k) => {
        const h = Math.min(0.13, L.h - 0.02);
        add(pack(0.09, h, 0.06, x, L.y, z), '#fbfbf9', GLOSS);
        add(card(0.09, h * 0.3, x, L.y + h * 0.12, z + 0.0015), c, GLOSS);
        if (k % 2 === 0) add(card(0.05, h * 0.09, x - 0.012, L.y + h * 0.68, z + 0.0015), darken(c), GLOSS);
      }],
      [0.12, (x, q, c) => {
        for (const j of [0, 1]) {
          add(pack(0.112, 0.052, 0.07, x, L.y + j * 0.054, z), '#f4f6f6', GLOSS);
          add(card(0.035, 0.052, x - 0.038, L.y + j * 0.054, z + 0.0015), c, GLOSS);
        }
      }],
      // баночка витаминов
      [0.08, (x, q, c) => {
        add(can(0.03, 0.08, x, L.y, z - 0.034, 7, 0.03, false), c === '#e9a23b' ? '#a85d22' : '#f4f6f6', GLOSS);
        add(can(0.028, 0.024, x, L.y + 0.08, z - 0.034, 7), c, GLOSS);
      }],
    ].map(([s, f]) => [s * L.k, f]), [4, 6]);
  },
  /** Холодильник: молоко, йогурты, сыр, соки. */
  dairy(add, L, r) {
    const z = L.z - 0.02;
    const H = (v) => Math.min(v, L.h - 0.02);
    blocks(L, r, ['#3a7fc4', '#e0483e', '#3f9e5a', '#f2b632', '#e58fa3'], [
      // пакет молока с гребешком
      [0.1, (x, q, c) => {
        const h = H(0.21);
        add(pack(0.088, h * 0.82, 0.09, x, L.y, z), '#f6f7f7', GLOSS);
        add(card(0.088, h * 0.4, x, L.y + h * 0.1, z + 0.0015), c, GLOSS);
        const [a, b, t, e] = [x - 0.044, x + 0.044, L.y + h * 0.82, L.y + h];
        add(toGeometry([a, t, z, b, t, z, b, e, z - 0.045, a, t, z, b, e, z - 0.045, a, e, z - 0.045]), '#f6f7f7', GLOSS);
      }],
      // бутылка кефира или сока
      [0.095, (x, q, c) => {
        const h = H(0.24) - 0.02;
        add(bottle(0.04, h, x, L.y, z - 0.045, 6), c === '#f2b632' ? '#f08a3c' : '#f4f5f3', GLOSS);
        add(can(0.018, 0.02, x, L.y + h, z - 0.045, 5), c, GLOSS);
      }],
      // йогурты в два этажа
      [0.09, (x, q, c) => {
        for (const j of [0, 1]) add(can(0.03, 0.068, x, L.y + j * 0.072, z - 0.042, 6, 0.039, j > 0), j ? lighten(c, 0.35) : c, GLOSS);
      }],
      // сыр
      [0.17, (x, q, c) => {
        add(pack(0.155, 0.06, 0.12, x, L.y, z), '#efc75a', GLOSS);
        add(card(0.08, 0.036, x, L.y + 0.012, z + 0.0015), c === '#f2b632' ? '#e0483e' : c, GLOSS);
      }],
    ], [3, 5]);
  },
};

/** Один ряд полки: kind — ключ GOODS (или 'dairy'), L — место (см. ROWS), seed — чтобы ряды не повторялись. */
export function goodsRow(add, kind, L, seed = 1) {
  if (L.x1 - L.x0 < 0.12 || L.h < 0.08) return;
  onShelf = true;
  try {
    (ROWS[kind] || ROWS.grocery)(add, { k: 1, i: 1, last: false, ...L }, rng(seed * 977 + 31));
  } finally {
    onShelf = false;
  }
}

/** Тонкий пруток без торцов: сетка, крючки. Три грани — дальше метра не отличить от круглого. */
export function wire(a, b, r = 0.004) {
  const A = new THREE.Vector3(...a);
  const B = new THREE.Vector3(...b);
  const dir = B.clone().sub(A).normalize();
  const u = new THREE.Vector3(0, 1, 0).cross(dir);
  if (u.lengthSq() < 0.01) u.set(1, 0, 0);
  u.normalize();
  const v = dir.clone().cross(u);
  const pos = [];
  const nor = [];
  const at = (P, k) => {
    const n = u.clone().multiplyScalar(Math.cos((k * TAU) / 3)).addScaledVector(v, Math.sin((k * TAU) / 3));
    pos.push(P.x + n.x * r, P.y + n.y * r, P.z + n.z * r);
    nor.push(n.x, n.y, n.z);
  };
  for (let k = 0; k < 3; k++) for (const [P, q] of [[A, k], [A, k + 1], [B, k + 1], [A, k], [B, k + 1], [B, k]]) at(P, q);
  return smooth(pos, nor);
}
