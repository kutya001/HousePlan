/**
 * Модели участка: автомобиль, скамейка, мангал, беседка, теплица, детская площадка, колодец,
 * клумба и грядка, а также навесы, козырьки, пергола и ограждения — виды одного предмета
 * (family в каталоге). Подключаются к общему набору в buildItems.js.
 * Локальная система: X — ширина, Y — вверх, Z — глубина; у козырька стена — на −Z.
 */
import * as THREE from 'three';
import { box, cylinder } from '../meshUtils.js';
import { WOOD, DARK, METAL as STEEL, fine, box as softBox, zcyl, xcyl, lathe, tube, rod, place, ring, card, relief, puff, shell, sheet, marks, sphere, lighten, darken } from './itemParts.js';
import { MATTE, GLOSS, tuft } from './itemsDecor.js';
import { railingGeos, beam } from './railing.js';
import { RAIL_STYLES } from '../../model/railings.js';
import { CATALOG } from '../../model/catalog.js';

const shade = (hex, k) => `#${new THREE.Color(hex).multiplyScalar(k).getHexString()}`;
const POLY = '#cfe3ea'; // поликарбонат
const METAL = '#4b4f55';

/** Четыре точки у углов прямоугольника. */
function corners4(w, d, inset, fn) {
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) fn(sx * (w / 2 - inset), sz * (d / 2 - inset), sx, sz);
}

/** Брус в плоскости x = const: a и b — [y, z]. Собирается вдоль X и поворачивается, чтобы не закрутиться. */
function beamZ(a, b, x, w, h) {
  const g = beam({ x: a[1], y: a[0], z: 0 }, { x: b[1], y: b[0], z: 0 }, w, h);
  g.rotateY(-Math.PI / 2);
  g.translate(x, 0, 0);
  return g;
}

/** Дуга над пролётом w со стрелой rise, вытянутая по глубине d: n плоских сегментов. */
function arcRoof(add, w, d, y0, rise, color, opts, n = 10) {
  const R = (w * w) / (8 * rise) + rise / 2;
  const yc = y0 + rise - R;
  const pt = (k) => {
    const x = -w / 2 + (w * k) / n;
    return { x, y: yc + Math.sqrt(Math.max(0, R * R - x * x)), z: 0 };
  };
  for (let k = 0; k < n; k++) {
    const g = beam(pt(k), pt(k + 1), d, 0.02);
    if (g) add(g, color, opts);
  }
  return pt;
}

/** Стойки навеса: по углам и посередине длинной стороны. */
function posts(add, w, d, h, c, size = 0.1) {
  const n = d > 4.5 ? 3 : 2;
  for (let i = 0; i < n; i++) {
    const z = -d / 2 + 0.1 + ((d - 0.2) * i) / (n - 1);
    for (const sx of [-1, 1]) add(box(size, h, size, sx * (w / 2 - 0.1), 0, z), c);
  }
}

/** Кронштейны козырька к стене. */
function brackets(add, w, d, yTop) {
  for (const sx of [-1, 1]) {
    const x = sx * (w / 2 - 0.18);
    const br = beam({ x, y: -0.6, z: -d / 2 + 0.03 }, { x, y: yTop, z: d / 2 - 0.15 }, 0.05, 0.05);
    if (br) add(br, METAL);
    add(box(0.05, 0.7, 0.05, x, -0.6, -d / 2 + 0.03), METAL);
  }
}

/** Ломаная по таблице [[x, y], …]: значение в точке x. */
function along(table, x) {
  if (x <= table[0][0]) return table[0][1];
  for (let i = 1; i < table.length; i++) {
    const [x1, y1] = table[i];
    if (x > x1) continue;
    const [x0, y0] = table[i - 1];
    return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
  }
  return table.at(-1)[1];
}

/**
 * Кузов автомобиля в долях длины, высоты и ширины. Капот — к +X (как на плане).
 * TOP — верх капота, подоконной линии и багажника; WIDE — полуширина; ROOF — крыша над стёклами.
 */
const CAR = {
  top: [[-0.492, 0.44], [-0.485, 0.55], [-0.465, 0.635], [-0.43, 0.665], [-0.37, 0.685], [-0.1, 0.675], [0.2, 0.655], [0.3, 0.632], [0.4, 0.585], [0.445, 0.545], [0.472, 0.49], [0.488, 0.42], [0.492, 0.36]],
  wide: [[-0.492, 0.8], [-0.485, 0.86], [-0.465, 0.91], [-0.42, 0.945], [-0.3, 0.955], [0.3, 0.955], [0.4, 0.94], [0.445, 0.905], [0.472, 0.85], [0.488, 0.78], [0.492, 0.72]],
  roof: [[-0.41, 0.672], [-0.35, 0.79], [-0.28, 0.93], [-0.2, 0.985], [-0.09, 1], [0.0, 0.99], [0.055, 0.955], [0.125, 0.81], [0.205, 0.645]],
  axles: [-0.3, 0.305],
};

/** Колесо: шина, утопленный диск, пять двойных спиц и колпачок. s — сторона (±1 по Z). */
function wheel(add, x, z, r, s) {
  const side = { rx: (s * Math.PI) / 2 };
  const put = (g, color, opts) => add(place(g, x, r, z, side), color, opts);
  if (!fine()) {
    add(zcyl(r, 0.2, x, r, z, 14), '#1d1e20');
    add(zcyl(r * 0.62, 0.012, x, r, z + s * 0.1, 10), STEEL, { kind: 'metal' });
    return;
  }
  put(lathe([[r * 0.6, -0.1], [r * 0.93, -0.1], [r, -0.078], [r, 0.078], [r * 0.93, 0.1], [r * 0.7, 0.1], [r * 0.67, 0.086]], 0, 0, 0, 24), '#1d1e20');
  put(lathe([[r * 0.675, 0.084], [r * 0.655, 0.09], [r * 0.63, 0.078], [r * 0.61, 0.045]], 0, 0, 0, 24), STEEL, { kind: 'metal' });
  put(cylinder(r * 0.62, 0.004, 0, 0.036, 0, 18), '#1d1e20');
  for (let i = 0; i < 10; i++) {
    const a = (Math.floor(i / 2) * Math.PI * 2) / 5 + (i % 2 ? 0.13 : -0.13);
    put(place(box(r * 0.5, 0.016, r * 0.075, r * 0.38, 0.058, 0), 0, 0, 0, { ry: a }), STEEL, { kind: 'metal' });
  }
  put(cylinder(r * 0.16, 0.022, 0, 0.058, 0, 12, r * 0.13), STEEL, { kind: 'metal' });
}

function car(add, w, d, h, c) {
  const L = w;
  const W = d / 2;
  const r = Math.min(0.345, h * 0.224);
  const arch = r + 0.045;
  const sill = h * 0.15;
  // нижний край боковины: порог, над колёсами — дуга арки
  const low = (x) => {
    const lift = along([[-0.492, h * 0.09], [-0.44, h * 0.03], [-0.4, 0], [0.42, 0], [0.46, h * 0.02], [0.492, h * 0.05]], x);
    let y = sill + lift;
    for (const a of CAR.axles) {
      const q = (x - a) * L;
      if (Math.abs(q) < arch) y = Math.max(y, r + Math.sqrt(arch * arch - q * q));
    }
    return y;
  };
  /** Точка кузова: x — доля длины, s — вдоль сечения от порога (0) до середины капота (4). */
  const body = (x, s) => {
    const top = along(CAR.top, x) * h;
    const hw = along(CAR.wide, x) * W;
    const y0 = low(x);
    const ys = Math.max(y0 + 0.02, top - h * 0.055);
    const pts = [[hw * 0.945, y0], [hw, y0 + (ys - y0) * 0.42], [hw * 0.975, ys], [hw * 0.87, top - h * 0.01], [0, top]];
    const i = Math.min(3, Math.floor(s));
    const k = s - i;
    return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * k, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * k];
  };
  const xs = new Set([...CAR.top, ...CAR.wide].map(([x]) => x));
  for (const a of CAR.axles) {
    for (const q of fine() ? [-1, -0.94, -0.8, -0.55, -0.28, 0, 0.28, 0.55, 0.8, 0.94, 1] : [-1, -0.75, 0, 0.75, 1]) xs.add(a + (q * arch) / L);
  }
  const stations = [...xs].sort((a, b) => a - b).filter((x, i, all) => !i || x - all[i - 1] > 0.0015);
  const [xa, xb] = [stations[0], stations.at(-1)];
  // за крайними сечениями боковина сходится к оси — получаются торцы
  add(sheet([xa - 1, ...stations, xb + 1], marks(-4, 4, 8), (x, s) => {
    const q = Math.max(xa, Math.min(xb, x));
    const [z, y] = body(q, 4 - Math.abs(s));
    return [q * L, y, q === x ? Math.sign(s) * z : 0];
  }), c);
  // днище и ниши колёс — тёмные
  add(box(L * 0.86, h * 0.33, W * 1.42, 0, h * 0.13, 0), '#1d1e20');
  add(box(L * 0.4, h * 0.05, W * 1.84, 0.0, h * 0.125, 0), '#1d1e20');

  // стёкла одним тёмным объёмом, поверх — крыша и стойки цвета кузова
  const belt = h * 0.655;
  const cabin = (x, s, out = 0) => {
    const top = along(CAR.roof, x) * h;
    const at = (y) => W * (0.835 - 0.235 * Math.max(0, (y - belt) / (h - belt)));
    const y1 = Math.max(belt - 0.015, top - h * 0.032);
    const pts = [[at(belt) + out, belt - 0.03], [at(y1) + out, y1], [at(y1) * 0.9, top + out], [0, top + h * 0.008 + out]];
    const i = Math.min(2, Math.floor(s));
    const k = s - i;
    return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * k, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * k];
  };
  const both = (out) => (x, s) => {
    const [z, y] = cabin(x, 3 - Math.abs(s), out);
    return [x * L, y, Math.sign(s) * z];
  };
  add(sheet(CAR.roof.map(([x]) => x), marks(-3, 3, 6), both(0)), '#171c21', { kind: 'screen' });
  const roofX = CAR.roof.map(([x]) => x).slice(2, 7);
  add(sheet(roofX, [-2.12, -2, -1, 0, 1, 2, 2.12], both(0.006)), c);
  for (const s of [-1, 1]) {
    // стойки: спереди и сзади по скату стекла, средняя — чёрная
    const line = (list, q, rad, col) => add(tube(list.map((x) => {
      const [z, y] = cabin(x, q, 0.002);
      return [x * L, y, s * z];
    }), rad, 8, 5), col);
    line([0.05, 0.09, 0.125, 0.165, 0.2], 1.35, 0.02, c);
    line([-0.27, -0.31, -0.35, -0.385, -0.408], 1.3, 0.03, c);
    if (!fine()) continue;
    add(sheet(s > 0 ? [-0.083, -0.065] : [-0.065, -0.083], [1, 0.3], (x, q) => {
      const [z, y] = cabin(x, q, 0.004);
      return [x * L, y, s * z];
    }), '#1d1e20');
  }
  for (const a of CAR.axles) for (const s of [-1, 1]) wheel(add, a * L, s * (W * 0.955 - 0.112), r, s);

  /** Накладка точно по кузову: участок x × s, чуть приподнятый над ним. */
  const patch = (x0, x1, s0, s1, side, col, opts, up = 0) => {
    const list = [x0, ...stations.filter((x) => x > x0 + 0.001 && x < x1 - 0.001), x1];
    const lift = Math.sign(x0 + x1) * 0.007;
    add(sheet(side > 0 ? list : list.reverse(), marks(s1, s0, 3), (x, s) => {
      const [z, y] = body(x, s);
      return [x * L + (Math.abs(x) > 0.44 ? lift + Math.sign(lift) * up : 0), y + 0.005 + up, side * (z + 0.005 + up)];
    }), col, opts);
  };
  for (const s of [-1, 1]) {
    patch(0.428, 0.486, 1.62, 2.75, s, '#e6ecef', GLOSS); // фары
    patch(-0.4885, -0.448, 1.5, 2.5, s, '#a5322c', GLOSS); // задние фонари
    if (!fine()) continue;
    patch(0.45, 0.479, 1.8, 2.45, s, '#7d8a91', GLOSS, 0.003);
    patch(-0.4865, -0.462, 1.86, 2.12, s, '#e6e0d6', GLOSS, 0.003);
  }
  // решётка, нижний воздухозаборник, номера без надписи
  const xf = xb * L;
  const xr = xa * L;
  add(box(0.012, h * 0.075, W * 1.02, xf + 0.003, h * 0.268, 0), '#1d1e20');
  add(box(0.012, h * 0.04, W * 1.16, xf + 0.002, h * 0.212, 0), '#1d1e20');
  add(box(0.008, 0.112, 0.52, xf + 0.012, h * 0.247, 0), '#f1f1ee', MATTE);
  add(box(0.008, 0.112, 0.52, xr - 0.005, h * 0.33, 0), '#f1f1ee', MATTE);
  if (!fine()) return;
  for (let i = 0; i < 4; i++) add(box(0.004, 0.004, W * 0.98, xf + 0.0112, h * 0.279 + i * h * 0.017, 0), STEEL, { kind: 'chrome' });
  add(box(0.014, h * 0.05, W * 1.2, xr - 0.003, h * 0.245, 0), '#1d1e20');
  for (const s of [-1, 1]) {
    for (const x of [0.128, -0.062, -0.205]) {
      // швы дверей повторяют изгиб боковины
      const x0 = x - 0.0009;
      add(sheet(s > 0 ? [x0, x0 + 0.0018] : [x0 + 0.0018, x0], [2.55, 2, 1.5, 1, 0.5, 0.12], (q, k) => {
        const [z, y] = body(Math.max(-0.218, q), k);
        return [q * L, y, s * (z + 0.0025)];
      }), '#1d1e20');
    }
    for (const x of [-0.035, -0.18]) {
      const [z, y] = body(x, 1.72);
      add(softBox(0.17, 0.024, 0.02, x * L, y, s * (z + 0.008), 0.006), STEEL, { kind: 'chrome' });
    }
    // зеркала на ножке
    const zm = W * 0.93;
    add(rod([0.128 * L, belt + 0.02, s * (W * 0.82)], [0.122 * L, belt + 0.06, s * zm], 0.012, 5), '#1d1e20');
    add(puff(0.1, 0.12, 0.17, 0.122 * L, belt + 0.03, s * (zm - 0.005), { r: 0.04, crown: 0, mid: 0 }), c);
    add(place(card(0.13, 0.085, 0, 0, 0), 0.122 * L - 0.052, belt + 0.048, s * (zm - 0.005), { ry: -Math.PI / 2 }), '#dfe7ea', GLOSS);
    // дворники
    const [, y1] = cabin(0.19, 3);
    const [, y2] = cabin(0.14, 3);
    add(rod([0.19 * L, y1 + 0.016, s * 0.1 + 0.18], [0.14 * L, y2 + 0.014, s * 0.1 - 0.28], 0.006, 4), '#1d1e20');
  }
  add(xcyl(0.018, 0.09, xr + 0.02, sill + 0.02, W * 0.55, 10), STEEL, { kind: 'chrome' });
}

export const OUTDOOR = {
  // ── участок ──
  car,
  bench(add, w, d, h, c) {
    // рейки сиденья и наклонной спинки на литых боковинах с подлокотниками; сиденье на 0,45 м
    const seat = 0.45;
    const zf = d / 2 - 0.05;
    const zb = -d / 2 + 0.13;
    const n = fine() ? 5 : 3;
    const sw = (zf - zb + 0.06) / n;
    for (let i = 0; i < n; i++) add(softBox(w, 0.032, sw - 0.014, 0, seat - 0.032, zb - 0.03 + sw * (i + 0.5), 0.007), c);
    const rows = fine() ? 4 : 2;
    const [y0, y1] = [seat + 0.07, h];
    const at = (y) => zb - 0.025 - ((y - seat) / (h - seat)) * 0.085;
    const sh = (y1 - y0) / rows;
    for (let i = 0; i < rows; i++) {
      const y = y0 + sh * (i + 0.5);
      add(place(softBox(w, sh - 0.016, 0.028, 0, -(sh - 0.016) / 2, 0, 0.007), 0, y, at(y) + 0.018, { rx: -0.2 }), c);
    }
    const xs = w > 2 ? [-1, 0, 1] : [-1, 1];
    const T = 0.045;
    const bar = (a, b, x) => add(beamZ(a, b, x, T, 0.03), DARK);
    for (const s of xs) {
      const x = s * (w / 2 - 0.12);
      bar([0, zf + 0.02], [seat - 0.03, zf - 0.02], x);
      bar([0, zb - 0.07], [seat - 0.03, zb], x);
      bar([seat - 0.047, zf], [seat - 0.047, zb - 0.02], x);
      bar([seat - 0.05, zb - 0.01], [h - 0.03, at(h) - 0.012], x);
      if (!fine()) continue;
      add(tube([[x, 0.02, zf + 0.018], [x, 0.24, zf * 0.4], [x, 0.24, zb * 0.4], [x, 0.02, zb - 0.068]], 0.011, 12, 5), DARK);
      for (const z of [zf + 0.02, zb - 0.07]) add(box(0.07, 0.012, 0.07, x, 0, z), DARK);
      if (!s) continue;
      add(tube([[x, seat - 0.04, zf - 0.02], [x, seat + 0.14, zf], [x, seat + 0.2, zf - 0.05], [x, seat + 0.2, at(seat + 0.2) - 0.01]], 0.014, 14, 6), DARK);
    }
  },
  bbq(add, w, d, h, c) {
    // мангал: ящик с бортами и продухами, угли, шампуры с мясом, ножки, полка с дровами
    const bh = 0.17;
    const y0 = h - bh;
    const t = 0.012;
    corners4(w, d, 0.03, (x, z, sx, sz) => add(rod([x + sx * 0.012, 0, z + sz * 0.012], [x, y0 + 0.02, z], 0.013, 6), c));
    add(box(w - 0.02, 0.01, d - 0.02, 0, y0, 0), c);
    for (const s of [-1, 1]) {
      add(box(w, bh, t, 0, y0, s * (d / 2 - t / 2)), c);
      add(box(t, bh, d - 2 * t, s * (w / 2 - t / 2), y0, 0), c);
    }
    if (!fine()) {
      add(box(w - 0.05, 0.03, d - 0.05, 0, h - 0.09, 0), '#7a3a22', MATTE);
      return;
    }
    // отогнутая кромка, продухи, ручки
    for (const s of [-1, 1]) {
      add(box(w + 0.02, 0.008, 0.022, 0, h - 0.001, s * (d / 2 - 0.006)), c);
      const n = Math.max(3, Math.round(w / 0.13));
      for (let i = 0; i < n; i++) add(zcyl(0.011, 0.003, -w / 2 + (w / n) * (i + 0.5), y0 + 0.045, s * (d / 2 + 0.001), 10), '#0e0f10');
      add(tube([[s * (w / 2), h - 0.05, -0.07], [s * (w / 2 + 0.028), h - 0.05, -0.055], [s * (w / 2 + 0.028), h - 0.05, 0.055], [s * (w / 2), h - 0.05, 0.07]], 0.006, 12, 5), STEEL, { kind: 'metal' });
    }
    const st = Math.max(0.066, Math.sqrt((w * d) / 130));
    const nx = Math.round((w - 0.06) / st);
    const nz = Math.round((d - 0.06) / st);
    for (let i = 0; i < nx; i++) {
      for (let j = 0; j < nz; j++) {
        const k = (i * 7 + j * 5) % 6;
        const g = new THREE.OctahedronGeometry(st * 0.7, 0);
        g.scale(1, 0.72, 0.9);
        add(place(g, -w / 2 + 0.065 + i * st, h - 0.098 + (k % 3) * 0.006, -d / 2 + 0.065 + j * st, { rx: 0.3, ry: k * 1.1 }), ['#3a3533', '#2a2726', '#8d8681', '#c4552a', '#3a3533', '#7d3420'][k], MATTE);
      }
    }
    const m = Math.min(8, Math.max(2, Math.round(w / 0.17)));
    for (let i = 0; i < m; i++) {
      const x = -w / 2 + (w / m) * (i + 0.5);
      const y = h + 0.0095;
      add(box(0.006, 0.002, d + 0.05, x, y, 0), STEEL, { kind: 'metal' });
      add(ring(0.014, 0.0025, x, y + 0.001, d / 2 + 0.01, 'y', 10, 3), STEEL, { kind: 'metal' });
      for (let q = 0; q < 6; q++) {
        const col = q % 3 === 2 ? '#c9b48f' : ['#8a4a2c', '#74391f'][(i + q) % 2];
        add(place(zcyl(q % 3 === 2 ? 0.024 : 0.02, q % 3 === 2 ? 0.01 : 0.044, 0, 0, 0, 6), x, y, (-0.36 + q * 0.144) * (d - 0.06), { rz: (i + q) * 0.7 }), col, MATTE);
      }
    }
    // полка с поленьями
    for (let i = 0; i < 4; i++) add(box(w - 0.06, 0.008, 0.03, 0, 0.2, -d / 2 + 0.07 + ((d - 0.14) * i) / 3), c);
    for (const [y, z] of [[0, -0.1], [0, 0.005], [0, 0.11], [0.082, -0.048], [0.082, 0.056]]) {
      add(xcyl(0.047, w * 0.46, -w * 0.12, 0.2555 + y, z * (d / 0.5), 9), '#6d5642', MATTE);
      for (const s of [-1, 1]) add(xcyl(0.04, 0.004, -w * 0.12 + s * w * 0.231, 0.2555 + y, z * (d / 0.5), 9), '#c9a878', MATTE);
    }
  },
  gazebo(add, w, d, h, c) {
    // дощатый пол, столбы с подкосами, перила с трёх сторон, вальмовая крыша рядами, стол и лавки
    const fl = 0.16;
    const eave = h * 0.75 + 0.1;
    add(box(w, fl - 0.03, d, 0, 0, 0), darken('#b49170'));
    const boards = fine() ? Math.round(d / 0.145) : 1;
    for (let i = 0; i < boards; i++) add(box(w + 0.03, 0.028, d / boards - (fine() ? 0.008 : 0), 0, fl - 0.0295, -d / 2 + (d / boards) * (i + 0.5)), '#b49170');
    add(box(1.1, 0.075, 0.32, 0, 0, d / 2 + 0.15), '#b49170');
    const px = w / 2 - 0.12;
    const pz = d / 2 - 0.12;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      add(softBox(0.12, eave - fl, 0.12, sx * px, fl, sz * pz, 0.01), c);
      if (!fine()) continue;
      add(beam({ x: sx * px, y: eave - 0.5, z: sz * pz }, { x: sx * (px - 0.44), y: eave - 0.07, z: sz * pz }, 0.06, 0.07), c);
      add(beamZ([eave - 0.5, sz * pz], [eave - 0.07, sz * (pz - 0.44)], sx * px, 0.06, 0.07), c);
    }
    for (const s of [-1, 1]) {
      add(box(w - 0.06, 0.14, 0.09, 0, eave - 0.1, s * pz), c);
      add(box(0.09, 0.14, d - 0.06, s * px, eave - 0.099, 0), c);
    }
    // перила: сзади и по бокам, спереди вход
    const rail = (len, x, z, turn) => {
      const put = (g) => add(place(g, x, fl, z, { ry: turn ? Math.PI / 2 : 0 }), c);
      put(softBox(len, 0.045, 0.085, 0, 0.86, 0, 0.01));
      put(box(len, 0.05, 0.05, 0, 0.1, 0));
      const n = Math.round(len / (fine() ? 0.15 : 0.6));
      for (let i = 1; i < n; i++) put(box(0.034, 0.71, 0.034, -len / 2 + (len * i) / n, 0.15, 0));
    };
    rail(2 * px - 0.12, 0, -pz, false);
    for (const s of [-1, 1]) rail(2 * pz - 0.12, s * px, 0, true);
    // крыша: ряды гонта ступеньками до конька
    const over = 0.28;
    const RW = w + 2 * over;
    const RD = d + 2 * over;
    const reach = Math.min(RW, RD) / 2 - 0.03;
    const rise = h * 0.28;
    const rows = fine() ? 8 : 1;
    const steps = [[0, eave - 0.03, 0.001], [0, eave + 0.015, 0.001]];
    for (let i = 1; i <= rows; i++) {
      const k = i / rows;
      steps.push([reach * k, eave + 0.015 + rise * k + (i < rows ? -0.012 : 0), 0.001]);
      if (i < rows) steps.push([reach * k, eave + 0.015 + rise * k + 0.012, 0.001]);
    }
    add(shell(RW, RD, steps, 0, 0, 0, { seg: 1 }), '#7a3e30');
    add(shell(RW - 0.04, RD - 0.04, [[0, eave - 0.026, 0.001], [reach * 0.98, eave + rise * 0.97, 0.001]], 0, 0, 0, { seg: 1 }), darken(c));
    if (fine()) {
      const ex = RW / 2 - reach;
      const ez = RD / 2 - reach;
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) add(beam({ x: sx * (RW / 2 - 0.02), y: eave + 0.02, z: sz * (RD / 2 - 0.02) }, { x: sx * ex, y: eave + rise + 0.03, z: sz * ez }, 0.09, 0.035), '#64322a');
      add(lathe([[0.07, 0], [0.05, 0.05], [0.02, 0.08], [0.045, 0.13], [0.03, 0.17], [0, 0.22]], 0, eave + rise + 0.015, 0, 12), c);
    }
    // стол и лавки
    const tw = Math.min(1.5, w * 0.48);
    const td = Math.min(0.8, d * 0.25);
    add(softBox(tw, 0.04, td, 0, fl + 0.7, 0, 0.01), c);
    for (const s of [-1, 1]) {
      add(box(0.07, 0.7, td * 0.6, s * tw * 0.36, fl, 0), c);
      add(softBox(tw, 0.04, 0.28, 0, fl + 0.41, s * (td / 2 + 0.3), 0.01), c);
      for (const q of [-1, 1]) add(box(0.06, 0.41, 0.24, q * tw * 0.38, fl, s * (td / 2 + 0.3)), c);
    }
  },
  greenhouse(add, w, d, h) {
    // дуги и прогоны каркаса, поликарбонат, дверь в торце; внутри дорожка, грядки и кусты на опорах
    const wall = h * 0.55;
    const arc = (k) => {
      const a = Math.PI * (1 - k);
      return { x: (Math.cos(a) * w) / 2, y: wall + Math.sin(a) * (h - wall) };
    };
    const seg = fine() ? 14 : 8;
    const pts = [{ x: -w / 2, y: 0 }, ...marks(0, 1, seg).map(arc), { x: w / 2, y: 0 }];
    add(sheet([-d / 2, d / 2], pts.map((_, i) => i), (z, i) => [pts[i].x, pts[i].y, z]), null, { glass: true });
    for (const s of [-1, 1]) add(sheet(pts.map((_, i) => i).slice(1, -1), [1, 0], (i, v) => [pts[i].x, v * pts[i].y, s * d / 2]), null, { glass: true });
    const n = Math.max(2, Math.round(d));
    const f = 0.035;
    for (let i = 0; i <= n; i++) {
      const z = -d / 2 + (d * i) / n;
      for (let k = 0; k + 1 < pts.length; k++) add(beam({ ...pts[k], z }, { ...pts[k + 1], z }, f, f), STEEL);
    }
    for (const k of [0, 0.25, 0.5, 0.75, 1]) {
      const p = arc(k);
      add(box(0.028, 0.028, d, p.x, p.y - 0.014, 0), STEEL);
    }
    for (const s of [-1, 1]) add(box(0.05, 0.12, d + 0.02, s * (w / 2), 0, 0), '#8d8a84');
    add(box(w, 0.12, 0.05, 0, 0, -d / 2), '#8d8a84');
    if (!fine()) return;
    // дверь: рама, перекладина, ручка; форточка сзади
    const dw = Math.min(0.85, w * 0.6);
    const dh = Math.min(1.95, h * 0.86);
    for (const s of [-1, 1]) {
      add(box(0.04, dh, 0.045, s * (dw / 2), 0, d / 2 + 0.004), STEEL);
      add(box(0.035, h * 0.92, 0.04, s * (dw / 2), 0, -d / 2 - 0.003), STEEL);
    }
    for (const y of [0.02, dh * 0.5, dh - 0.04]) add(box(dw - 0.04, 0.04, 0.045, 0, y, d / 2 + 0.004), STEEL);
    add(box(0.02, 0.14, 0.03, dw / 2 - 0.07, dh * 0.5 + 0.06, d / 2 + 0.036), '#2f3236');
    for (const y of [h * 0.5, h * 0.78]) add(box(dw - 0.04, 0.035, 0.04, 0, y, -d / 2 - 0.003), STEEL);
    // грядки вдоль стен
    add(box(0.55, 0.02, d - 0.1, 0, 0, 0), '#a39a8c', MATTE);
    const bw = w / 2 - 0.4;
    for (const s of [-1, 1]) {
      const x = s * (0.32 + bw / 2);
      add(box(bw, 0.2, d - 0.16, x, 0, 0), '#6d4f3a', MATTE);
      for (const e of [-1, 1]) add(box(0.03, 0.24, d - 0.14, x + e * (bw / 2 + 0.014), 0, 0), WOOD, { kind: 'wood' });
      const m = Math.max(2, Math.round(d / 0.75));
      for (let i = 0; i < m; i++) {
        const z = -d / 2 + 0.4 + ((d - 0.8) * i) / (m - 1);
        const top = Math.min(h * 0.6, 1.35);
        add(box(0.018, top, 0.018, x, 0.2, z), '#b49a72', MATTE);
        for (let q = 0; q < 4; q++) tuft(add, x, 0.24 + q * (top - 0.3) * 0.32, z, 0.34 - q * 0.04, 6, i * 5 + q + (s > 0 ? 3 : 0), ['#5c7f4d', '#6f9159', '#4c6e43'], 0.42);
        for (let q = 0; q < 4; q++) add(sphere(0.034, x + Math.cos(i + q * 1.7) * 0.11, 0.5 + q * 0.2, z + Math.sin(i + q * 1.7) * 0.11, 0.92, 0), q % 3 ? '#b8432f' : '#c98a3a', GLOSS);
      }
    }
  },
  playground(add, w, d, h, c) {
    // песочница с бортом, башня с крышей, лесенкой и горкой, качели на двух опорах
    add(box(w - 0.12, 0.05, d - 0.12, 0, 0, 0), '#e0c890');
    for (const s of [-1, 1]) {
      add(softBox(w, 0.14, 0.07, 0, 0, s * (d / 2 - 0.035), 0.01), WOOD);
      add(softBox(0.07, 0.139, d - 0.14, s * (w / 2 - 0.035), 0, 0, 0.01), WOOD);
    }
    const S = 0.95;
    const tx = -w / 2 + 0.1 + S / 2;
    const tz = -d / 2 + 0.1 + S / 2;
    const deck = Math.min(1.1, h * 0.46);
    const top = h * 0.8;
    corners4(S, S, 0.04, (x, z) => add(softBox(0.08, top, 0.08, tx + x, 0, tz + z, 0.008), WOOD));
    add(softBox(S + 0.03, 0.05, S + 0.03, tx, deck, tz, 0.008), c);
    // борта башни: сзади и слева, справа — выход на горку, спереди — лесенка
    for (let i = 0; i < 6; i++) {
      const q = (-0.5 + (i + 0.5) / 6) * (S - 0.16);
      add(box((S - 0.16) / 6 - 0.012, 0.5, 0.022, tx + q, deck + 0.09, tz - S / 2 + 0.04), c);
      add(box(0.022, 0.5, (S - 0.16) / 6 - 0.012, tx - S / 2 + 0.04, deck + 0.09, tz + q), c);
    }
    // двускатная крыша
    for (const s of [-1, 1]) add(beam({ x: tx + s * (S / 2 + 0.07), y: top - 0.03, z: tz }, { x: tx, y: h - 0.02, z: tz }, S + 0.14, 0.03), '#c96a3c');
    for (const s of [-1, 1]) add(box(S - 0.1, 0.05, 0.04, tx, top - 0.05, tz + s * (S / 2 - 0.04)), WOOD);
    // горка: жёлоб с бортами, внизу пологий выкат
    const x0 = tx + S / 2 - 0.02;
    const x1 = w / 2 - 0.12;
    const slope = (k) => [x0 + (x1 - x0) * k, 0.1 + (deck - 0.06) * (0.5 + 0.5 * Math.cos(Math.PI * Math.min(1, k * 1.08))) ** 1.05];
    const run = marks(0, 1, fine() ? 12 : 4);
    const cols = [[-0.27, 0.13], [-0.25, 0.13], [-0.23, 0.012], [0, 0], [0.23, 0.012], [0.25, 0.13], [0.27, 0.13]];
    add(sheet(run, cols.map((_, i) => i), (k, i) => {
      const [x, y] = slope(k);
      return [x, y + cols[i][1], tz + cols[i][0]];
    }), '#3d7fb4', { kind: 'plastic' });
    // лесенка
    const zl = tz + S / 2;
    for (const s of [-1, 1]) add(beamZ([0.02, zl + 0.32], [deck + 0.04, zl - 0.01], tx + s * 0.2, 0.05, 0.05), WOOD);
    for (let i = 1; i <= 4; i++) add(xcyl(0.016, 0.4, tx, (deck * i) / 5 + 0.03, zl + 0.32 - (0.33 * i) / 5, 8), STEEL, { kind: 'metal' });
    // качели
    const sz = d / 2 - 0.45;
    const [ax, bx] = [-w * 0.02, w / 2 - 0.16];
    const beamY = h - 0.12;
    for (const x of [ax, bx]) for (const s of [-1, 1]) add(rod([x, 0, sz + s * 0.36], [x, beamY, sz], 0.032, fine() ? 8 : 5), WOOD);
    add(xcyl(0.036, bx - ax + 0.16, (ax + bx) / 2, beamY, sz, fine() ? 10 : 6), WOOD);
    for (const k of bx - ax > 1.1 ? [0.28, 0.72] : [0.5]) {
      const x = ax + (bx - ax) * k;
      add(softBox(0.38, 0.03, 0.16, x, 0.46, sz, 0.01), '#c96a3c');
      for (const s of [-1, 1]) add(rod([x + s * 0.17, 0.48, sz], [x + s * 0.17, beamY - 0.03, sz], 0.005, 4), STEEL, { kind: 'metal' });
    }
  },
  well(add, w, d, h, c) {
    // каменное кольцо вперевязку, вода, ворот с ручкой, цепь и ведро, двускатная крышка-крыша
    const R = Math.min(w, d) / 2;
    const H = 0.8;
    const rows = 4;
    const n = Math.max(8, Math.round((R * 6.28) / 0.34));
    const t = 0.17;
    add(lathe([[R - 0.02, 0], [R - 0.02, H - 0.05], [R - t, H - 0.05], [R - t, 0.05]], 0, 0, 0, 24), darken(c));
    if (fine()) {
      const bl = (6.283 * R) / n;
      for (let j = 0; j < rows; j++) {
        for (let i = 0; i < n; i++) {
          const a = ((i + (j % 2) / 2) / n) * Math.PI * 2;
          const bh = (H - 0.06) / rows;
          const g = relief(bl - 0.018, bh - 0.014, [[0, -0.05], [0, 0.012], [0.012, 0.026 + ((i * 5 + j * 3) % 3) * 0.004]], 0, bh * j + 0.004, 0);
          add(place(g, Math.sin(a) * (R - 0.03), 0, Math.cos(a) * (R - 0.03), { ry: a }), (i * 3 + j * 5) % 4 === 1 ? lighten(c, 0.14) : c);
        }
      }
    }
    add(lathe([[R - t - 0.02, H - 0.06], [R + 0.015, H - 0.06], [R + 0.02, H - 0.05], [R + 0.02, H - 0.008], [R + 0.012, H], [R - t - 0.02, H], [R - t - 0.02, H - 0.06]], 0, 0, 0, 24), lighten(c, 0.14));
    add(cylinder(R - t - 0.002, 0.01, 0, 0.2, 0, 20), '#33505a', { kind: 'water' });
    const px = R - 0.08;
    for (const s of [-1, 1]) add(softBox(0.09, h - H + 0.02, 0.1, s * px, H - 0.02, 0, 0.01), WOOD);
    // ворот
    const ya = H + (h - H) * 0.42;
    add(xcyl(0.062, 2 * px - 0.12, 0, ya, 0, fine() ? 14 : 8), WOOD);
    add(xcyl(0.013, 0.2, px + 0.1, ya, 0, 8), DARK);
    add(rod([px + 0.18, ya, 0], [px + 0.18, ya - 0.2, 0.06], 0.012, 6), DARK);
    add(xcyl(0.018, 0.12, px + 0.23, ya - 0.2, 0.06, 8), WOOD);
    if (fine()) {
      for (let i = 0; i < 5; i++) add(ring(0.066, 0.006, -0.05 + i * 0.022, ya, 0, 'x', 14, 4), STEEL, { kind: 'metal' });
      const yb = H + 0.02;
      add(rod([0.02, ya, 0.066], [0.02, yb + 0.26, 0.066], 0.005, 4), STEEL, { kind: 'metal' });
      add(lathe([[0, 0], [0.085, 0], [0.115, 0.19], [0.108, 0.19], [0.08, 0.012], [0, 0.012]], 0.02, yb - 0.14, 0.066, 16), STEEL, { kind: 'metal' });
      add(tube([[-0.09, yb + 0.045, 0.066], [-0.05, yb + 0.21, 0.066], [0.02, yb + 0.26, 0.066], [0.09, yb + 0.21, 0.066], [0.13, yb + 0.045, 0.066]], 0.005, 12, 4), STEEL, { kind: 'metal' });
    }
    // крыша с напуском досок
    const roofW = w + 0.16;
    const dz = R + 0.07;
    const k = fine() ? 4 : 1;
    for (const s of [-1, 1]) {
      for (let i = 0; i < k; i++) {
        const p = (q, up) => [h - 0.04 + 0.42 * (1 - q) + up, s * dz * q];
        add(beamZ(p(i / k, 0.012), p(Math.min(1.03, (i + 1.12) / k), 0.024), 0, roofW, 0.02), '#7a3e30');
      }
      for (const e of [-1, 1]) add(beamZ([h - 0.06, s * dz * 0.86], [h + 0.33, 0], e * px, 0.06, 0.05), WOOD);
    }
    add(box(roofW + 0.02, 0.03, 0.09, 0, h + 0.4, 0), '#64322a');
  },
  flowerbed(add, w, d, h, c) {
    // каменный бордюр, земля и цветы с листьями; h — вместе с цветами
    const bh = h * 0.45;
    add(box(w - 0.1, bh - 0.02, d - 0.1, 0, 0, 0), '#5f4a38', MATTE);
    const edge = (len, x, z, turn) => {
      const n = fine() ? Math.max(3, Math.round(len / 0.2)) : 1;
      for (let i = 0; i < n; i++) {
        const at = -len / 2 + (len / n) * (i + 0.5);
        const g = box(len / n - (n > 1 ? 0.008 : 0), bh + ((i * 5) % 3) * 0.007, 0.082 + ((i * 7) % 3) * 0.004);
        add(place(g, x + (turn ? 0 : at), 0, z + (turn ? at : 0), { ry: turn ? Math.PI / 2 : 0 }), ['#98918a', '#a8a197', '#8d877f'][(i * 5) % 3], MATTE);
      }
    };
    for (const s of [-1, 1]) {
      edge(w, 0, s * (d / 2 - 0.045), false);
      edge(d - 0.19, s * (w / 2 - 0.045), 0, true);
    }
    const cols = [c, '#e3bd55', '#e9e3ef', darken(c)];
    // на большой клумбе растения реже и крупнее: их всегда не больше полусотни
    const st = Math.max(fine() ? 0.23 : 0.34, Math.sqrt(((w - 0.24) * (d - 0.24)) / 45));
    const big = Math.min(1.5, st / 0.23);
    const nx = Math.max(1, Math.round((w - 0.24) / st));
    const nz = Math.max(1, Math.round((d - 0.24) / st));
    for (let i = 0; i < nx; i++) {
      for (let j = 0; j < nz; j++) {
        const k = i * 5 + j * 3;
        const x = -w / 2 + 0.12 + ((w - 0.24) * (i + 0.5)) / nx + Math.sin(k * 2.3) * 0.03;
        const z = -d / 2 + 0.12 + ((d - 0.24) * (j + 0.5)) / nz + Math.cos(k * 1.7) * 0.03;
        const y = bh - 0.022;
        if (!fine()) {
          add(sphere(0.09, x, y + 0.08, z, 0.9, 0), cols[(i + j) % 4], MATTE);
          continue;
        }
        tuft(add, x, y, z, Math.min(0.15 * big, h * 0.7), 6, k + 1);
        // цветок: пять лепестков и серединка на стебле
        for (let q = 0; q < 2; q++) {
          const a = k + q * 2.6;
          const top = h - 0.03 - (k + q * 2) % 3 * 0.025;
          const p = [x + Math.cos(a) * 0.045 * big, top, z + Math.sin(a) * 0.045 * big];
          add(rod([x, y, z], p, 0.0025, 3), '#5c7f4d', MATTE);
          add(lathe([[0.004, 0], [0.042 * big, 0.02], [0, 0.008]], ...p, 6), cols[(i + (j >> 1)) % 4], MATTE);
          add(cylinder(0.011, 0.008, p[0], p[1] + 0.008, p[2], 5, 0.006), '#c98a3a', MATTE);
        }
      }
    }
  },
  garden_bed(add, w, d, h, c) {
    // короб из досок с брусками по углам, гребни земли, рядами — зелень
    for (const s of [-1, 1]) {
      add(softBox(w, h, 0.035, 0, 0, s * (d / 2 - 0.0175), 0.007), WOOD);
      add(softBox(0.035, h - 0.002, d - 0.07, s * (w / 2 - 0.0175), 0, 0, 0.007), WOOD);
    }
    corners4(w, d, 0.06, (x, z) => add(box(0.05, h + 0.03, 0.05, x, 0, z), WOOD));
    const rows = Math.max(1, Math.round(d / 0.4));
    const y = h * 0.8;
    const id = d - 0.074;
    // земля волной: гребень под каждым рядом
    add(sheet([-w / 2 + 0.036, 0, w / 2 - 0.036], marks(-id / 2, id / 2, rows * (fine() ? 6 : 2)), (x, z) => [x, y + 0.02 * Math.sin(((z + id / 2) / id) * rows * Math.PI * 2 - Math.PI / 2), z]), c);
    for (let i = 0; i < rows; i++) {
      const z = -id / 2 + (id / rows) * (i + 0.5);
      const step = Math.max(fine() ? 0.27 : 0.4, ((w - 0.2) * rows) / 55);
      const n = Math.max(1, Math.floor((w - 0.2) / step));
      for (let k = 0; k < n; k++) {
        const x = -((n - 1) * step) / 2 + k * step;
        if (!fine()) add(sphere(0.1, x, y + 0.06, z, 0.8, 0), '#6c8a50', MATTE);
        else if (i % 3 === 1) {
          // капуста: плотный кочан в раскрытых листьях
          add(sphere(0.06, x, y + 0.075, z, 0.85, 1), '#9fb67c', MATTE);
          tuft(add, x, y + 0.02, z, 0.15, 9, k + i * 7, ['#7f9c68', '#8fab74'], 0.75);
        } else tuft(add, x, y + 0.016, z, 0.2, 10, k + i * 7, i % 3 ? ['#6f9159', '#7f9f5f'] : ['#5c7f4d', '#4c6e43'], 0.2);
      }
    }
  },

  // ── козырьки над входом ──
  canopy_gable(add, w, d, h, c) {
    // два ската, конёк — от стены
    for (const sx of [-1, 1]) {
      const g = beam({ x: (sx * w) / 2, y: 0.04, z: 0 }, { x: 0, y: h, z: 0 }, d, 0.05);
      if (g) add(g, c);
    }
    add(box(0.07, 0.07, d, 0, h - 0.02, 0), shade(c, 0.75)); // конёк
    brackets(add, w, d, 0.02);
  },
  canopy_arch(add, w, d, h) {
    const pt = arcRoof(add, w, d, 0, h, POLY, { opacity: 0.55 });
    // дуги каркаса по краям
    for (const z of [-d / 2 + 0.02, d / 2 - 0.02]) {
      for (let k = 0; k < 10; k++) {
        const a = pt(k);
        const b = pt(k + 1);
        const g = beam({ ...a, z }, { ...b, z }, 0.04, 0.04);
        if (g) add(g, METAL);
      }
    }
    brackets(add, w, d, 0);
  },
  canopy_glass(add, w, d, h) {
    // стекло с небольшим уклоном от стены, на двух тягах
    const g = beam({ x: 0, y: 0.12, z: -d / 2 }, { x: 0, y: 0, z: d / 2 }, w, 0.02);
    if (g) add(g, null, { glass: true });
    for (const sx of [-1, 1]) {
      const x = sx * (w / 2 - 0.2);
      const rod = beam({ x, y: h + 0.3, z: -d / 2 + 0.02 }, { x, y: 0.04, z: d / 2 - 0.25 }, 0.02, 0.02);
      if (rod) add(rod, '#9aa1a8');
      add(box(0.08, 0.08, 0.03, x, h + 0.26, -d / 2 + 0.015), '#9aa1a8');
    }
  },

  // ── навесы для машины ──
  carport_gable(add, w, d, h, c) {
    const eave = h - 0.7;
    posts(add, w, d, eave, c);
    for (const sx of [-1, 1]) add(box(0.1, 0.16, d, sx * (w / 2 - 0.1), eave - 0.16, 0), c);
    const roof = shade(c, 0.7);
    for (const sx of [-1, 1]) {
      const g = beam({ x: sx * (w / 2 + 0.25), y: eave - 0.08, z: 0 }, { x: 0, y: h, z: 0 }, d + 0.4, 0.05);
      if (g) add(g, roof);
    }
    // стропильные фермы по торцам
    for (const z of [-d / 2 + 0.1, d / 2 - 0.1]) add(box(w - 0.2, 0.08, 0.08, 0, eave - 0.04, z), c);
  },
  carport_arch(add, w, d, h, c) {
    const eave = h - 0.6;
    posts(add, w, d, eave, c);
    for (const sx of [-1, 1]) add(box(0.1, 0.12, d, sx * (w / 2 - 0.1), eave - 0.12, 0), c);
    const pt = arcRoof(add, w + 0.3, d + 0.3, eave, 0.6, POLY, { opacity: 0.55 });
    for (let i = 0; i < 4; i++) {
      const z = -d / 2 + 0.05 + ((d - 0.1) * i) / 3;
      for (let k = 0; k < 10; k++) {
        const g = beam({ ...pt(k), z }, { ...pt(k + 1), z }, 0.05, 0.05);
        if (g) add(g, c);
      }
    }
  },
  carport_flat(add, w, d, h, c) {
    posts(add, w, d, h - 0.14, c, 0.12);
    add(box(w + 0.3, 0.14, d + 0.3, 0, h - 0.14, 0), c);
    add(box(w + 0.34, 0.03, d + 0.34, 0, h, 0), shade(c, 0.7));
  },
  pergola(add, w, d, h, c) {
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) add(box(0.12, h - 0.2, 0.12, sx * (w / 2 - 0.12), 0, sz * (d / 2 - 0.12)), c);
    for (const sx of [-1, 1]) add(box(0.08, 0.18, d + 0.4, sx * (w / 2 - 0.12), h - 0.36, 0), c);
    const n = Math.max(4, Math.round(d / 0.5));
    for (let i = 0; i <= n; i++) add(box(w + 0.4, 0.14, 0.05, 0, h - 0.18, -d / 2 + (d * i) / n), shade(c, 0.9));
  },
};

// ── ограждения: один участок в своём стиле; цвет предмета — цвет стоек и заполнения ──
for (const item of CATALOG.filter((x) => x.rail)) {
  OUTDOOR[item.type] = (add, w, d, h, c) => {
    const s = RAIL_STYLES[item.rail];
    const g = railingGeos(
      [
        { x: -w / 2, y: 0, h: 0 },
        { x: w / 2, y: 0, h: 0 },
      ],
      h,
      { style: item.rail },
    );
    const own = c && c.toLowerCase() !== item.color.toLowerCase();
    for (const r of g.rail) add(r, own && item.rail !== 'bars' ? c : s.rail);
    for (const m of g.metal) add(m, own ? c : s.fill);
    for (const gl of g.glass) add(gl, null, { glass: true });
  };
}
