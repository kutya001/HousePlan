/**
 * Подробные модели: дополнительная мебель и техника для дома (гостиная, спальня, кухня,
 * санузел, прихожая, кабинет, досуг). Каталог, цены и значки — в model/catalogHome.js.
 * Локальная система — как в itemsInterior.js: X — ширина, Y — вверх, Z — глубина, «спинка» на −Z.
 */
import * as THREE from 'three';
import { box as plainBox, cylinder } from '../meshUtils.js';
import { WOOD, DARK, WHITE, METAL, LINEN, box, cushion, sphere, zcyl, xcyl, lathe, tube, disc, lighten, darken } from './itemParts.js';

const BLACK = '#1e1f22';
const SCREEN = '#0b0d10';
const MIRROR = '#dfe7ea';
const BRASS = '#c8a24a';
const BOOKS = ['#7a4e3a', '#3f5d7a', '#b49a5a', '#5b7a54', '#8a3e3e', '#d8cdb8'];

/** Материал предметов по их основному цвету. */
export const HOME_KIND = {
  round_rug: 'fabric',
  rocking_chair: 'wood',
  bean_bag: 'fabric',
  daybed: 'fabric',
  side_table: 'wood',
  display_cabinet: 'wood',
  floor_vase: 'ceramic',
  speaker: 'lacquer',
  air_conditioner: 'plastic',
  projector_screen: 'lacquer',
  wardrobe_sliding: 'wood',
  changing_table: 'lacquer',
  toy_box: 'wood',
  kids_table: 'wood',
  wall_cabinet: 'lacquer',
  fridge_double: 'metal',
  bar_counter: 'wood',
  corner_bench: 'fabric',
  high_chair: 'plastic',
  coffee_machine: 'metal',
  water_cooler: 'plastic',
  trash_bin: 'metal',
  double_basin: 'wood',
  dryer: 'lacquer',
  urinal: 'ceramic',
  bath_mirror: 'metal',
  hall_wardrobe: 'wood',
  umbrella_stand: 'metal',
  gaming_desk: 'wood',
  bookcase_wide: 'wood',
  server_rack: 'metal',
  foosball: 'wood',
  dartboard: 'wood',
  yoga_mat: 'plastic',
  elliptical: 'metal',
  guitar_stand: 'lacquer',
  drum_kit: 'lacquer',
};

const chrome = { kind: 'chrome' };
const fabric = { kind: 'fabric' };
const ceramic = { kind: 'ceramic' };
const glass = { glass: true };
const glow = { glow: true };
const PAIR = [-1, 1];
const UP = new THREE.Vector3(0, 1, 0);

const corners = (w, d, inset, fn) => {
  for (const sx of PAIR) for (const sz of PAIR) fn(sx * (w / 2 - inset), sz * (d / 2 - inset), sx, sz);
};

/** Круглый стержень между точками [x, y, z]. */
function rod(a, b, r, seg = 8, r2 = r) {
  const A = new THREE.Vector3(...a);
  const dir = new THREE.Vector3(...b).sub(A);
  const len = Math.max(dir.length(), 0.001);
  const g = new THREE.CylinderGeometry(r2, r, len, seg);
  g.translate(0, len / 2, 0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, dir.normalize()));
  g.translate(A.x, A.y, A.z);
  return g;
}

/** Повернуть деталь, собранную у начала координат, и поставить в точку. */
function place(g, x, y, z, { rx = 0, ry = 0, rz = 0 } = {}) {
  if (rx) g.rotateX(rx);
  if (rz) g.rotateZ(rz);
  if (ry) g.rotateY(ry);
  g.translate(x, y, z);
  return g;
}

/** Наклонная плита: x, y, z — её центр. */
const slab = (w, h, d, x, y, z, turn, r = null) => place(box(w, h, d, 0, -h / 2, 0, r), x, y, z, turn);

/** Кольцо: axis — ось, вокруг которой оно лежит. */
function ring(R, r, x, y, z, axis = 'y', seg = 20, radial = 6) {
  const g = new THREE.TorusGeometry(R, r, radial, seg);
  if (axis === 'y') g.rotateX(Math.PI / 2);
  if (axis === 'x') g.rotateY(Math.PI / 2);
  g.translate(x, y, z);
  return g;
}

/** Плоское кольцо лицом вверх, растянутое в овал. */
function flatRing(r0, r1, sx, sz, y, seg = 48) {
  const g = new THREE.RingGeometry(r0, r1, seg, 1);
  g.rotateX(-Math.PI / 2);
  g.scale(sx, 1, sz);
  g.translate(0, y, 0);
  return g;
}

/** Тело вращения, вытянутое по осям: профиль в долях, размеры — отдельно. */
function oval(profile, sx, sy, sz, x = 0, y = 0, z = 0, seg = 24) {
  const g = lathe(profile, 0, 0, 0, seg);
  g.scale(sx, sy, sz);
  g.translate(x, y, z);
  return g;
}

/** Фасад с зазором и накладной ручкой. z — плоскость корпуса, фасад выступает вперёд. */
function facade(add, w, h, x, y, z, color, handle = 'h', side = 1) {
  const gap = Math.min(0.004, w * 0.05);
  add(box(w - gap, h - gap, 0.018, x, y + gap / 2, z + 0.009), color);
  if (handle === 'h') add(plainBox(Math.min(0.18, w * 0.4), 0.012, 0.016, x, y + h * 0.78, z + 0.026), METAL, chrome);
  if (handle === 'v') add(plainBox(0.012, Math.min(0.24, h * 0.4), 0.016, x + side * (w / 2 - 0.04), y + h * 0.4, z + 0.026), METAL, chrome);
}

/** Ряд книг на полке от x0 до x1; k — «зерно», чтобы ряды не повторялись. */
function books(add, x0, x1, y, z, depth, maxH, k = 0, step = 1) {
  let x = x0;
  while (true) {
    const bw = (0.034 + ((k * 13) % 5) * 0.007) * step;
    if (x + bw > x1) return;
    add(plainBox(bw - 0.003, maxH * (0.72 + ((k * 7) % 4) * 0.08), depth * (0.86 + (k % 3) * 0.05), x + bw / 2, y, z), BOOKS[(k * 5 + (k >> 2)) % BOOKS.length]);
    x += bw;
    k++;
  }
}

/** Экран на подставке, повёрнутый к сидящему (лицо на +Z). */
function monitor(add, w, h, x, y, z, ry, picture) {
  const put = (g, color, opts) => add(place(g, x, y, z, { ry }), color, opts);
  put(box(w, h, 0.03, 0, 0.1, 0, 0.006), BLACK);
  put(plainBox(w - 0.016, h - 0.016, 0.004, 0, 0.108, 0.017), SCREEN, { kind: 'screen' });
  picture(put, 0.0225, 0.108, h - 0.016);
  put(plainBox(0.05, 0.16, 0.025, 0, 0.012, -0.034), DARK);
  put(plainBox(0.22, 0.012, 0.16, 0, 0, -0.01), DARK);
}

/** Барабан стоя: корпус, обручи и пластик. */
function drum(add, r, h, x, y, z, c, turn = {}) {
  const put = (g, color, opts) => add(place(g, x, y, z, turn), color, opts);
  put(cylinder(r, h, 0, 0, 0, 24), c);
  put(cylinder(r - 0.008, 0.006, 0, h, 0, 24), WHITE);
  for (const k of [0.012, h - 0.004]) put(ring(r + 0.004, 0.007, 0, k, 0, 'y', 24, 4), METAL, chrome);
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3 + 0.3;
    put(plainBox(0.012, h * 0.6, 0.012, Math.cos(a) * (r + 0.006), h * 0.2, Math.sin(a) * (r + 0.006)), METAL, chrome);
  }
}

export const HOME = {
  // ── Гостиная ──
  round_rug(add, w, d, h, c) {
    const H = Math.max(0.008, h);
    const R = 0.93; // дальше — бахрома
    add(disc((w / 2) * R, (d / 2) * R, H - 0.004, 0, 0, 0, 48), darken(c));
    // узор — кольца встык, поэтому лежат в одной плоскости и не перекрываются
    const tones = [lighten(c, 0.35), c, darken(c), c, lighten(c, 0.45), c];
    const edges = [0, 0.16, 0.3, 0.36, 0.72, 0.8, 0.985];
    tones.forEach((t, i) => add(flatRing(edges[i] * R, edges[i + 1] * R, w / 2, d / 2, H), t));
    const n = 48;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const g = plainBox(0.05, 0.004, 0.012, 0, 0.001, 0);
      g.rotateY(-a);
      g.translate(Math.cos(a) * ((w / 2) * R + 0.027), 0, Math.sin(a) * ((d / 2) * R + 0.027));
      add(g, lighten(c, 0.35));
    }
  },
  rocking_chair(add, w, d, h, c) {
    const sy = Math.min(0.42, h * 0.42);
    const x = w / 2 - 0.05;
    const zf = d * 0.2; // передние ножки
    const zb = -d * 0.2;
    const lift = Math.min(0.14, h * 0.13);
    const run = (z) => 0.02 + lift * (z / (d / 2)) ** 2; // высота полоза
    for (const s of PAIR) {
      const pts = [];
      for (let i = 0; i <= 8; i++) {
        const z = -d / 2 + 0.03 + ((d - 0.06) * i) / 8;
        pts.push([s * x, run(z), z]);
      }
      add(tube(pts, 0.019, 20, 6), c);
      add(rod([s * x, run(zf), zf], [s * x, h * 0.62, zf], 0.018), c);
      add(rod([s * x, run(zb), zb], [s * x * 0.94, h - 0.03, -d * 0.4], 0.018), c);
      add(box(0.055, 0.025, d * 0.56, s * x, h * 0.62, -d * 0.02, 0.01), c);
    }
    for (const z of [zf, zb]) add(xcyl(0.012, 2 * x, 0, sy * 0.5, z, 8), c);
    add(slab(w - 0.12, 0.03, d * 0.48, 0, sy - 0.055, 0, { rx: -0.05 }), c);
    add(slab(w - 0.14, 0.055, d * 0.46, 0, sy - 0.008, 0, { rx: -0.05 }, 0.022), '#d9cbb2', fabric);
    // спинка: рейки по наклону стоек и верхняя перекладина
    const top = [h - 0.09, -d * 0.385];
    const low = [sy, -d * 0.262];
    for (let i = 0; i < 6; i++) {
      const px = (-0.5 + (i + 0.5) / 6) * (2 * x - 0.06);
      add(rod([px, low[0], low[1]], [px, top[0], top[1]], 0.008, 6), c);
    }
    const tilt = -Math.atan2(low[1] - top[1], top[0] - low[0]);
    add(slab(2 * x - 0.01, 0.11, 0.026, 0, h - 0.07, -d * 0.39, { rx: tilt }), c);
    add(slab(2 * x - 0.03, 0.04, 0.024, 0, sy + 0.05, -d * 0.268, { rx: tilt }), c);
    add(slab(w * 0.56, 0.24, 0.06, 0, h * 0.66, -d * 0.31 + 0.045, { rx: tilt }, 0.026), '#d9cbb2', fabric);
  },
  bean_bag(add, w, d, h, c) {
    // «груша»: широкое дно, верх отклонён назад, спереди — промятое место
    const profile = [[0, 0], [0.36, 0], [0.44, 0.03], [0.48, 0.1], [0.485, 0.2], [0.455, 0.32], [0.39, 0.45], [0.3, 0.6], [0.22, 0.75], [0.14, 0.88], [0.07, 0.96], [0, 0.98]];
    const shape = (px, t, pz) => {
      const front = Math.max(0, pz + 0.1);
      const dent = front * Math.max(0, t - 0.25);
      return [px * w, (t - dent) * h, (pz - 0.2 * t ** 1.4) * d];
    };
    const g = lathe(profile, 0, 0, 0, 30);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setXYZ(i, ...shape(pos.getX(i), pos.getY(i), pos.getZ(i)));
    g.computeVertexNormals();
    add(g, c);
    // канты по швам и петля сверху
    for (let k = 0; k < 6; k++) {
      const a = (k * Math.PI) / 3;
      const pts = profile.slice(2, 11).map(([r, t]) => shape(Math.sin(a) * (r + 0.002), t, Math.cos(a) * (r + 0.002)));
      add(tube(pts, 0.006, 20, 5), darken(c));
    }
    const [tx, ty, tz] = shape(0, 0.97, 0);
    add(place(ring(0.03, 0.007, 0, 0, 0, 'x', 14, 5), tx, ty + 0.01, tz), darken(c));
  },
  daybed(add, w, d, h, c) {
    const lh = 0.12;
    const seat = Math.min(0.42, h * 0.54);
    corners(w, d, 0.07, (x, z) => add(cylinder(0.014, lh, x, 0, z, 10, 0.024), WOOD));
    add(box(w - 0.02, 0.11, d - 0.02, 0, lh, 0, 0.025), c);
    const y = lh + 0.115;
    const soft = lighten(c, 0.1);
    const hw = 0.3; // место под изголовье
    add(cushion(w - hw - 0.02, seat - y, d - 0.03, hw / 2 - 0.01, y, 0), soft);
    // изголовье отклонено наружу, сверху валик
    const hh = h - y - 0.04;
    add(slab(0.15, hh, d - 0.03, -w / 2 + 0.17, y + hh / 2, 0, { rz: 0.2 }, 0.05), c);
    add(zcyl(0.075, d - 0.01, -w / 2 + 0.085, h - 0.075, 0, 18), c);
    for (const s of PAIR) add(zcyl(0.03, 0.012, -w / 2 + 0.085, h - 0.075, s * (d / 2 - 0.003), 14), darken(c));
    // неполная спинка у стены: понижается к ногам
    add(cushion(w * 0.52, h * 0.88 - y, 0.13, -w / 2 + 0.24 + w * 0.26, y, -d / 2 + 0.075), c);
    add(cushion(w * 0.2, h * 0.7 - y, 0.125, -w / 2 + 0.22 + w * 0.6, y, -d / 2 + 0.075), c);
    // пуговицы-утяжки и подушка
    for (let i = 0; i < 4; i++) add(sphere(0.012, -w / 2 + 0.34 + (w * 0.44 * i) / 3, (h * 0.88 + seat) / 2, -d / 2 + 0.142, 1, 1), darken(c));
    add(slab(0.12, 0.3, d * 0.5, -w / 2 + 0.33, seat + 0.13, d * 0.08, { rz: 0.3 }, 0.05), '#d8c3a0', fabric);
    add(zcyl(0.075, d * 0.6, w / 2 - 0.13, seat + 0.07, 0, 18), '#d8c3a0', fabric);
  },
  side_table(add, w, d, h, c) {
    const rx = w / 2;
    const rz = d / 2;
    add(disc(rx, rz, 0.024, 0, h - 0.024, 0, 40), c);
    add(disc(rx * 0.72, rz * 0.72, 0.018, 0, h * 0.3, 0, 32), c);
    // три гнутые ножки, обруч под столешницей
    for (let i = 0; i < 3; i++) {
      const a = (i * Math.PI * 2) / 3 + Math.PI / 6;
      const p = (k, y) => [Math.cos(a) * rx * k, y, Math.sin(a) * rz * k];
      add(tube([p(0.9, 0.01), p(0.76, h * 0.32), p(0.7, h * 0.6), p(0.84, h - 0.026)], 0.009, 14, 6), BRASS, chrome);
      add(cylinder(0.014, 0.008, Math.cos(a) * rx * 0.9, 0, Math.sin(a) * rz * 0.9, 10), BLACK);
    }
    const hoop = ring(1, 0.018, 0, 0, 0, 'y', 32, 5);
    hoop.scale(rx * 0.84, 0.4, rz * 0.84);
    hoop.translate(0, h - 0.034, 0);
    add(hoop, BRASS, chrome);
    // журналы внизу, книга сверху
    const y = h * 0.3 + 0.018;
    add(plainBox(w * 0.46, 0.016, d * 0.34, 0, y, 0), '#7f94a6');
    add(place(plainBox(w * 0.42, 0.014, d * 0.32), 0, y + 0.016, 0, { ry: 0.25 }), '#c9785a');
    add(place(box(w * 0.36, 0.022, d * 0.26), w * 0.08, h, 0, { ry: -0.35 }), '#3f5d7a');
  },
  display_cabinet(add, w, d, h, c) {
    const base = h * 0.24;
    const t = 0.024;
    const top = h - 0.05;
    const zf = d / 2 - 0.028; // передняя плоскость корпуса
    const bd = zf + d / 2;
    const zc = -d / 2 + bd / 2;
    add(box(w - 0.04, 0.06, bd - 0.04, 0, 0, zc), DARK);
    add(box(w, base - 0.06, bd, 0, 0.06, zc), c);
    add(box(w + 0.02, 0.05, d - 0.006, 0, top, 0), c);
    for (const s of PAIR) {
      add(box(t, top - base, bd, s * (w / 2 - t / 2), base, zc), c);
      facade(add, w / 2 - 0.006, base - 0.08, (s * w) / 4, 0.07, zf, lighten(c, 0.08));
    }
    add(plainBox(w - 2 * t, top - base, 0.012, 0, base, -d / 2 + 0.008), lighten(c, 0.45));
    const rows = Math.max(2, Math.round((top - base) / 0.36));
    const sh = (top - base) / rows;
    for (let i = 1; i < rows; i++) add(plainBox(w - 2 * t - 0.004, 0.008, bd - 0.06, 0, base + i * sh, zc), null, glass);
    // посуда: тарелки у задней стенки, вазы, чашки, бокалы
    for (let i = 0; i < rows; i++) {
      const y = base + i * sh + 0.009;
      const k = Math.min(1, sh / 0.36);
      const cols = ['#f3f3f1', '#7fa3b8', '#c98f6a', '#8fa88a'];
      if (i % 2) {
        for (const x of [-0.32, 0, 0.32]) add(place(zcyl(0.1 * k, 0.012, 0, 0, 0, 24), x * (w - 0.1), y + 0.1 * k, -d * 0.24, { rx: -0.18 }), x ? WHITE : cols[1], ceramic);
        for (const x of [-0.18, 0.16, 0.36]) add(lathe([[0.02, 0], [0.024, 0.004], [0.036, 0.03], [0.038, 0.06], [0.034, 0.06], [0.03, 0.02], [0, 0.01]], x * (w - 0.1), y, d * 0.04, 14), cols[2], ceramic);
      } else {
        add(lathe([[0.03, 0], [0.055, 0.05], [0.05, 0.12], [0.02, 0.18], [0.03, 0.21]].map(([r, q]) => [r * k, q * k]), -w * 0.26, y, 0, 18), cols[(i + 3) % 4], ceramic);
        add(lathe([[0.035, 0], [0.06, 0.03], [0.065, 0.08], [0.04, 0.12], [0.012, 0.135], [0, 0.15]].map(([r, q]) => [r * k, q * k]), 0, y, -0.02, 18), cols[1], ceramic);
        for (const x of [0.2, 0.3, 0.4]) add(lathe([[0.028, 0], [0.004, 0.006], [0.004, 0.08], [0.028, 0.11], [0.03, 0.17]].map(([r, q]) => [r * k, q * k]), x * (w - 0.1), y, x === 0.3 ? -0.06 : 0.03, 12), '#cfe0e6', { opacity: 0.6 });
      }
    }
    // стеклянные дверцы в рамах
    const dw = w / 2 - 0.004;
    const dh = top - base - 0.008;
    const f = 0.045;
    for (const s of PAIR) {
      const x = (s * w) / 4;
      for (const e of PAIR) add(box(f, dh, 0.02, x + e * (dw / 2 - f / 2), base + 0.004, zf + 0.012, 0.004), c);
      for (const y of [base + 0.004, base + 0.004 + dh - f]) add(plainBox(dw - 2 * f, f, 0.018, x, y, zf + 0.012), c);
      add(plainBox(dw - 2 * f, dh - 2 * f, 0.005, x, base + 0.004 + f, zf + 0.01), null, glass);
      add(sphere(0.012, s * 0.026, base + dh * 0.42, zf + 0.03, 1, 1), BRASS, chrome);
    }
  },
  floor_vase(add, w, d, h, c) {
    const vh = h * 0.55;
    const r = Math.min(w, d) / 2;
    add(lathe([[0, 0], [0.42, 0], [0.5, 0.02], [0.72, 0.2], [0.86, 0.42], [0.8, 0.6], [0.5, 0.78], [0.34, 0.88], [0.36, 0.95], [0.46, 1], [0.4, 1], [0.3, 0.94], [0.28, 0.86]].map(([q, y]) => [q * r, y * vh]), 0, 0, 0, 32), c);
    add(disc(r * 0.29, r * 0.29, 0.004, 0, vh * 0.86, 0, 18), BLACK);
    add(ring(r * 0.845, 0.006, 0, vh * 0.47, 0, 'y', 32, 5), lighten(c, 0.4));
    add(ring(r * 0.795, 0.006, 0, vh * 0.27, 0, 'y', 32, 5), lighten(c, 0.4));
    // сухие стебли с метёлками
    const n = 7;
    for (let i = 0; i < n; i++) {
      const a = i * 2.4;
      const out = i ? r * (0.42 + 0.08 * (i % 3)) : 0;
      const top = h * (0.87 - 0.045 * (i % 4));
      const p = [Math.cos(a) * out, top, Math.sin(a) * out];
      add(tube([[Math.cos(a) * r * 0.1, vh * 0.86, Math.sin(a) * r * 0.1], [p[0] * 0.45, (vh + top) / 2, p[2] * 0.45], p], 0.003, 8, 4), '#a08a5e');
      const plume = lathe([[0, 0], [0.16, 0.12], [0.2, 0.4], [0.12, 0.75], [0, 1]], 0, 0, 0, 9);
      plume.scale(r * 0.85, h * 0.13, r * 0.85);
      add(place(plume, p[0], p[1] - h * 0.02, p[2], { rx: Math.sin(a) * 0.25, rz: -Math.cos(a) * 0.25 }), i % 2 ? '#d9c8a4' : '#c9b48a', fabric);
    }
  },
  speaker(add, w, d, h, c) {
    add(box(w, 0.025, d, 0, 0.012, 0, 0.006), BLACK);
    corners(w, d, 0.025, (x, z) => add(cylinder(0.012, 0.012, x, 0, z, 10), METAL, chrome));
    const y0 = 0.04;
    const bd = d - 0.03;
    add(box(w * 0.94, h - y0, bd, 0, y0, -0.015, 0.012), c);
    const z = d / 2 - 0.03;
    add(box(w * 0.86, h - y0 - 0.04, 0.014, 0, y0 + 0.02, z + 0.004, 0.005), BLACK);
    const face = z + 0.011;
    // динамик: обод, диффузор-воронка и колпачок
    const cone3 = (r, y) => {
      add(ring(r, 0.008, 0, y, face + 0.002, 'z', 28, 6), METAL, chrome);
      add(place(lathe([[r * 0.96, 0.005], [r * 0.84, 0.009], [r * 0.74, 0.004], [r * 0.3, 0.001]], 0, 0, 0, 28), 0, y, face, { rx: Math.PI / 2 }), '#3a3d42');
      const cap = new THREE.SphereGeometry(r * 0.32, 14, 5, 0, Math.PI * 2, 0, Math.PI / 2);
      cap.scale(1, 0.5, 1);
      add(place(cap, 0, y, face + 0.001, { rx: Math.PI / 2 }), '#8f959b', { kind: 'metal' });
    };
    const R = Math.min(w * 0.36, h * 0.1);
    cone3(R, h * 0.3);
    cone3(R, h * 0.54);
    cone3(R * 0.75, h * 0.74);
    cone3(R * 0.36, h * 0.88);
    add(ring(R * 0.42, 0.006, 0, h * 0.13, face, 'z', 20, 5), '#4a4e54');
    add(zcyl(R * 0.4, 0.006, 0, h * 0.13, face + 0.001, 20), SCREEN);
    add(plainBox(0.05, 0.008, 0.003, 0, h * 0.2, face + 0.001), METAL, chrome);
  },
  air_conditioner(add, w, d, h, c) {
    const zf = d / 2;
    add(box(w, h, d - 0.014, 0, 0, -0.007, Math.min(0.035, h * 0.14)), c);
    // передняя панель и шов над жалюзи
    add(box(w - 0.03, h * 0.62, 0.012, 0, h * 0.31, zf - 0.009, 0.005), lighten(c, 0.35));
    add(plainBox(w - 0.1, h * 0.17, 0.004, 0, h * 0.09, zf - 0.013), DARK);
    // жалюзи: приоткрытая створка и направляющие
    for (let i = 0; i < 9; i++) add(plainBox(0.004, h * 0.13, 0.008, (-0.5 + (i + 0.5) / 9) * (w - 0.14), h * 0.11, zf - 0.008), '#8d9298');
    add(slab(w - 0.11, 0.008, 0.055, 0, h * 0.13, zf - 0.008, { rx: 0.7 }), lighten(c, 0.35));
    for (let i = 0; i < 4; i++) add(plainBox(w - 0.1, 0.004, 0.012, 0, h - 0.0005, -d * 0.3 + i * d * 0.16), '#8d9298');
    add(plainBox(0.055, 0.02, 0.002, w * 0.36, h * 0.44, zf - 0.001), '#6fd0c0', { kind: 'screen' });
    add(plainBox(0.07, 0.012, 0.002, -w * 0.38, h * 0.8, zf - 0.001), '#8d9298');
    add(plainBox(0.006, h * 0.6, d * 0.5, w / 2 + 0.001, h * 0.2, -d * 0.1), '#c9cdd1');
  },
  projector_screen(add, w, d, h, c) {
    const ch = Math.min(0.1, h * 0.12);
    const zs = -d / 2 + d * 0.45;
    add(box(w, ch, d, 0, h - ch, 0, 0.02), c);
    for (const s of PAIR) {
      add(box(0.02, ch + 0.01, d + 0.008, s * (w / 2 - 0.004), h - ch - 0.005, 0), DARK);
      add(plainBox(0.03, 0.05, 0.02, s * w * 0.38, h - 0.02, -d / 2 + 0.012), METAL);
    }
    // полотно в чёрной кайме, внизу планка-груз
    const sw = w - 0.09;
    const y0 = 0.03;
    const sh = h - ch - y0;
    add(plainBox(sw, sh + 0.02, 0.003, 0, y0, zs), BLACK);
    const m = 0.035;
    const top = Math.min(0.16, sh * 0.14);
    add(plainBox(sw - 2 * m, sh - top - m, 0.003, 0, y0 + m, zs + 0.0045), '#fafbfb', { kind: 'linen' });
    add(box(sw + 0.02, 0.032, Math.min(0.032, d * 0.36), 0, 0, zs), c);
    add(plainBox(0.05, 0.012, 0.012, 0, -0.012, zs), DARK);
  },

  // ── Спальня и детская ──
  wardrobe_sliding(add, w, d, h, c) {
    const zone = 0.085; // место под рельсы дверей
    const bd = d - zone;
    const t = 0.03;
    add(box(w - 2 * t, h - 0.1, bd, 0, 0.05, -zone / 2), c);
    for (const s of PAIR) add(box(t, h, d, s * (w / 2 - t / 2), 0, 0), c);
    add(box(w - 2 * t, 0.05, d - 0.004, 0, h - 0.05, 0), c);
    add(box(w - 2 * t, 0.05, d - 0.004, 0, 0, 0), darken(c));
    const zb = d / 2 - zone;
    const n = Math.max(2, Math.round(w / 0.8));
    const iw = w - 2 * t;
    const over = 0.03; // двери заходят друг за друга
    const dw = (iw + over * (n - 1)) / n;
    const y0 = 0.062;
    const dh = h - 0.124;
    for (const z of [zb + 0.022, zb + 0.058]) for (const y of [0.05, h - 0.058]) add(plainBox(iw, 0.008, 0.012, 0, y, z), METAL, chrome);
    const mid = Math.floor(n / 2);
    for (let i = 0; i < n; i++) {
      const x = -iw / 2 + dw / 2 + i * (dw - over);
      const z = zb + (i % 2 ? 0.058 : 0.022);
      const mirror = i === mid;
      add(plainBox(dw - 0.05, dh - 0.01, 0.014, x, y0 + 0.005, z), mirror ? MIRROR : lighten(c, 0.1), mirror ? { kind: 'mirror' } : {});
      for (const s of PAIR) add(box(0.026, dh, 0.028, x + s * (dw / 2 - 0.013), y0, z, 0.005), METAL, { kind: 'metal' });
      for (const y of [y0, y0 + dh - 0.03]) add(plainBox(dw - 0.052, 0.03, 0.024, x, y, z), METAL, { kind: 'metal' });
      if (!mirror) for (const q of [0.36, 0.64]) add(plainBox(dw - 0.052, 0.014, 0.02, x, y0 + dh * q, z), METAL, { kind: 'metal' });
    }
  },
  changing_table(add, w, d, h, c) {
    const side = 0.1; // бортик вокруг матраса
    const top = h - side;
    const zf = d / 2 - 0.03;
    const bd = zf + d / 2;
    const zc = -d / 2 + bd / 2;
    corners(w, d, 0.05, (x, z) => add(cylinder(0.014, 0.1, x, 0, z - 0.01, 10, 0.022), WOOD));
    add(box(w - 0.02, top - 0.1, bd, 0, 0.1, zc), c);
    add(box(w, 0.022, d, 0, top, 0), c);
    const y = top + 0.022;
    for (const s of PAIR) add(box(0.018, side - 0.022, d - 0.01, s * (w / 2 - 0.012), y, 0), c);
    add(box(w - 0.04, side - 0.022, 0.018, 0, y, -d / 2 + 0.012), c);
    const tone = lighten(c, 0.35);
    const fh = (top - 0.12) / 3;
    for (let r = 0; r < 3; r++) {
      const cells = r === 2 ? 2 : 1;
      const cw = (w - 0.03) / cells;
      for (let i = 0; i < cells; i++) {
        const x = -(w - 0.03) / 2 + cw * (i + 0.5);
        add(box(cw - 0.006, fh - 0.006, 0.018, x, 0.11 + r * fh, zf + 0.009), tone);
        for (const k of cells === 1 ? [-0.25, 0.25] : [0]) add(sphere(0.014, x + k * cw, 0.11 + (r + 0.5) * fh, zf + 0.028, 1, 1), WOOD);
      }
    }
    // пеленальный матрасик с мягкими краями
    const mw = w * 0.62;
    const mx = -w / 2 + 0.03 + mw / 2;
    add(cushion(mw, 0.035, d - 0.08, mx, y + 0.002, 0.012), '#dfeaf0', fabric);
    for (const s of PAIR) add(xcyl(0.028, mw - 0.02, mx, y + 0.045, 0.012 + s * (d / 2 - 0.075), 12), '#b9d0dc', fabric);
    // корзинка с салфетками и флакон
    const bx = w / 2 - 0.03 - (w - mw - 0.08) / 2;
    const bw = w - mw - 0.12;
    add(box(bw, 0.07, d * 0.34, bx, y + 0.002, -d * 0.24), '#cdb692', fabric);
    add(cushion(bw * 0.84, 0.04, d * 0.28, bx, y + 0.055, -d * 0.24), WHITE, fabric);
    add(cylinder(0.022, 0.08, bx - bw * 0.2, y + 0.002, d * 0.08, 14), '#8fb8a0');
    add(cylinder(0.026, 0.05, bx + bw * 0.25, y + 0.002, d * 0.1, 14), '#e6b8a8');
  },
  toy_box(add, w, d, h, c) {
    const wh = 0.035;
    const bh = h * 0.72;
    const t = 0.02;
    corners(w, d, 0.06, (x, z) => add(xcyl(wh, 0.024, x, wh, z, 14), DARK));
    const y0 = 0.05;
    add(box(w - 2 * t, 0.018, d - 2 * t, 0, y0 + 0.012, 0), darken(c));
    for (const s of PAIR) {
      add(box(w, bh - y0, t, 0, y0, s * (d / 2 - t / 2 - 0.004)), c);
      add(box(t, bh - y0, d - 2 * t - 0.01, s * (w / 2 - t / 2), y0, 0), c);
      add(plainBox(0.006, 0.026, 0.1, s * (w / 2 + 0.001), bh - 0.08, 0), DARK);
    }
    // цветные накладки на передней стенке
    const zf = d / 2 - 0.001;
    ['#d9705a', '#e4b04a', '#5b9a8b', '#5f86b8'].forEach((col, i) => {
      const x = (-0.375 + i * 0.25) * w;
      const r = Math.min(w * 0.075, (bh - y0) * 0.3);
      if (i % 2) add(box(r * 1.7, r * 1.7, 0.01, x, y0 + (bh - y0) / 2 - r * 0.85, zf), col, { kind: 'lacquer' });
      else add(zcyl(r, 0.01, x, y0 + (bh - y0) / 2, zf, 20), col, { kind: 'lacquer' });
    });
    // игрушки: мишка, мяч, кубики, пирамидка
    const y = bh - 0.09;
    const k = h / 0.45;
    const bear = '#a87a4e';
    const bx = -w * 0.26;
    add(sphere(0.085 * k, bx, y + 0.03 * k, 0, 1, 2), bear, fabric);
    add(sphere(0.062 * k, bx, y + 0.145 * k, 0.01, 1, 2), bear, fabric);
    for (const s of PAIR) add(sphere(0.021 * k, bx + s * 0.045 * k, y + 0.195 * k, 0.005, 1, 1), bear, fabric);
    add(sphere(0.026 * k, bx, y + 0.135 * k, 0.062 * k, 0.8, 1), '#e2c9a4', fabric);
    for (const s of PAIR) add(sphere(0.007 * k, bx + s * 0.024 * k, y + 0.163 * k, 0.062 * k, 1, 0), BLACK);
    add(sphere(Math.min(0.1, d * 0.27), w * 0.06, y + 0.05, -d * 0.12, 1, 2), '#c8433a', { kind: 'plastic' });
    add(place(box(0.08, 0.08, 0.08), w * 0.28, y + 0.04, d * 0.14, { ry: 0.5, rz: 0.2 }), '#5f86b8', { kind: 'lacquer' });
    add(place(box(0.08, 0.08, 0.08), w * 0.38, y + 0.05, -d * 0.12, { ry: -0.3 }), '#e4b04a', { kind: 'lacquer' });
    for (let i = 0; i < 4; i++) add(ring(0.045 - i * 0.008, 0.014, w * 0.06, y + 0.05 + i * 0.025, d * 0.24, 'y', 14, 6), ['#5b9a8b', '#e4b04a', '#d9705a', '#5f86b8'][i], { kind: 'plastic' });
    // откинутая крышка у стены
    add(box(w - 0.01, h - bh, 0.016, 0, bh + 0.004, -d / 2 + 0.012), lighten(c, 0.15));
  },
  kids_table(add, w, d, h, c) {
    // стол посередине, два стульчика по бокам — лицом друг к другу
    const ty = h * 0.86;
    const tw = w * 0.5;
    add(box(tw, 0.025, d, 0, ty - 0.025, 0, 0.01), c);
    add(plainBox(tw - 0.08, 0.05, d - 0.08, 0, ty - 0.077, 0), darken(c));
    corners(tw, d, 0.05, (x, z) => add(rod([x * 1.08, 0, z * 1.04], [x, ty - 0.026, z], 0.014, 10, 0.02), WHITE));
    const sy = h * 0.48;
    const cs = Math.min(w * 0.23, d * 0.56);
    [['#e2a08c', -1], ['#8fb8c4', 1]].forEach(([col, s]) => {
      const x = s * (w / 2 - cs / 2);
      add(box(cs - 0.01, 0.022, cs, x, sy - 0.022, 0, 0.008), col, { kind: 'lacquer' });
      corners(cs - 0.01, cs, 0.03, (px, pz) => add(cylinder(0.013, sy - 0.024, x + px, 0, pz, 8), WHITE));
      for (const z of PAIR) add(cylinder(0.011, h - sy - 0.03, x + s * (cs / 2 - 0.022), sy, z * (cs / 2 - 0.04), 8), WHITE);
      add(box(0.018, Math.min(0.1, h * 0.2), cs, x + s * (cs / 2 - 0.02), h - Math.min(0.1, h * 0.2), 0, 0.008), col, { kind: 'lacquer' });
    });
    // рисунок, карандаши и стаканчик
    add(place(plainBox(0.21, 0.003, 0.15), -tw * 0.14, ty, d * 0.06, { ry: 0.2 }), WHITE);
    const pen = ['#c8433a', '#3f7fb0', '#5b9a5b'];
    pen.forEach((col, i) => add(place(xcyl(0.004, 0.1, 0, 0, 0, 6), tw * 0.2, ty + 0.004, d * (0.02 + i * 0.12), { ry: 0.4 + i * 0.2 }), col));
    add(cylinder(0.026, 0.045, tw * 0.24, ty, -d * 0.26, 14), '#e4b04a', { kind: 'plastic' });
    pen.forEach((col, i) => add(rod([tw * 0.24, ty + 0.02, -d * 0.26], [tw * 0.24 + (i - 1) * 0.02, ty + 0.095, -d * 0.26 + (i % 2) * 0.014], 0.004, 6), col));
  },

  // ── Кухня ──
  wall_cabinet(add, w, d, h, c) {
    const zf = d / 2 - 0.026;
    const bd = zf + d / 2;
    add(box(w, h, bd, 0, 0, -d / 2 + bd / 2), c);
    const n = Math.max(1, Math.round(w / 0.42));
    const fw = w / n;
    const tone = lighten(c, 0.12);
    for (let i = 0; i < n; i++) {
      const x = -w / 2 + fw * (i + 0.5);
      const side = i % 2 ? -1 : 1;
      // дверца-рамка: филёнка утоплена
      add(plainBox(fw - 0.01, h - 0.01, 0.008, x, 0.005, zf + 0.005), tone);
      const f = Math.min(0.06, fw * 0.18);
      for (const s of PAIR) add(box(f, h - 0.004, 0.02, x + s * (fw / 2 - 0.002 - f / 2), 0.002, zf + 0.01, 0.003), tone);
      for (const y of [0.002, h - 0.002 - f]) add(plainBox(fw - 2 * f - 0.002, f, 0.018, x, y, zf + 0.01), tone);
      add(plainBox(0.012, 0.14, 0.014, x + side * (fw / 2 - f / 2 - 0.002), 0.06, zf + 0.028), METAL, chrome);
    }
    // планка подсветки снизу
    add(plainBox(w - 0.1, 0.008, 0.03, 0, -0.008, zf - 0.05), METAL);
    add(plainBox(w - 0.12, 0.003, 0.018, 0, -0.012, zf - 0.05), null, glow);
  },
  fridge_double(add, w, d, h, c) {
    const door = 0.06;
    const zf = d / 2 - door - 0.03;
    const bd = zf + d / 2;
    add(box(w, h - 0.05, bd, 0, 0.05, -d / 2 + bd / 2), darken(c));
    add(box(w - 0.04, 0.05, bd - 0.03, 0, 0, -d / 2 + bd / 2), BLACK);
    corners(w, d - 0.08, 0.06, (x, z) => add(cylinder(0.02, 0.02, x, 0, z, 8), BLACK));
    const dw = w / 2 - 0.004;
    const front = zf + 0.004 + door;
    for (const s of PAIR) {
      add(box(dw, h - 0.075, door, (s * w) / 4, 0.065, zf + 0.004 + door / 2, 0.014), c);
      const hx = s * 0.045;
      add(cylinder(0.01, h * 0.5, hx, h * 0.28, front + 0.022, 12), METAL, chrome);
      for (const y of [0.3, 0.76]) add(zcyl(0.007, 0.024, hx, h * y, front + 0.01, 8), METAL, chrome);
      add(box(0.06, 0.012, 0.05, s * (w / 2 - 0.05), h - 0.01, zf + 0.01), DARK);
    }
    // диспенсер воды и льда на левой дверце, табло над ним
    const x = -w / 4 - 0.02;
    const pw = Math.min(0.2, dw * 0.5);
    add(box(pw, 0.34, 0.008, x, h * 0.5, front + 0.002, 0.002), BLACK);
    add(plainBox(pw - 0.04, 0.17, 0.003, x, h * 0.5 + 0.03, front + 0.0085), '#4a4f55');
    add(plainBox(pw - 0.05, 0.012, 0.02, x, h * 0.5 + 0.025, front + 0.012), METAL, chrome);
    add(plainBox(0.03, 0.05, 0.012, x, h * 0.5 + 0.15, front + 0.012), METAL, chrome);
    add(plainBox(pw - 0.06, 0.05, 0.003, x, h * 0.5 + 0.255, front + 0.0085), '#6fb7d0', { kind: 'screen' });
    add(plainBox(0.07, 0.012, 0.003, w / 4, h * 0.9, front + 0.001), METAL, chrome);
  },
  bar_counter(add, w, d, h, c) {
    // гости — со стороны +Z, хозяин — со стороны −Z, там открытые полки
    const top = 0.045;
    const bw = w - 0.08;
    const zf = d / 2 - Math.min(0.16, d * 0.28);
    const zb = -d / 2 + 0.03;
    add(box(w, top, d, 0, h - top, 0, 0.012), darken(c));
    const body = h - top;
    add(box(bw, body - 0.08, 0.03, 0, 0.08, zf - 0.015), darken(c));
    const n = Math.max(6, Math.round(bw / 0.09));
    for (let i = 0; i < n; i++) add(plainBox((bw / n) * 0.72, body - 0.1, 0.018, -bw / 2 + (bw / n) * (i + 0.5), 0.09, zf + 0.007), c);
    add(box(bw - 0.04, 0.08, zf - zb - 0.05, 0, 0, (zf + zb) / 2 - 0.005), DARK);
    const cd = zf - 0.03 - zb;
    const zc = zb + cd / 2;
    for (const s of PAIR) add(box(0.026, body - 0.08, cd, s * (bw / 2 - 0.013), 0.08, zc), c);
    add(box(0.022, body - 0.08, cd - 0.01, 0, 0.08, zc), c);
    const shelves = [0.08, 0.08 + (body - 0.08) * 0.36, 0.08 + (body - 0.08) * 0.7];
    for (const y of shelves) add(plainBox(bw - 0.054, 0.02, cd - 0.014, 0, y, zc), c);
    // бутылки и стаканы на полках
    const cols = ['#3f6b46', '#7a4a24', '#2f4a5e', '#8a2f2a', '#c9a24a'];
    const k = Math.min(1, ((body - 0.08) * 0.34) / 0.33);
    const bottle = [[0.034, 0], [0.036, 0.01], [0.036, 0.17], [0.014, 0.22], [0.013, 0.29], [0, 0.29]].map(([r, y]) => [r, y * k]);
    const cnt = Math.min(6, Math.max(2, Math.floor((bw / 2 - 0.1) / 0.11)));
    for (let i = 0; i < cnt; i++) add(lathe(bottle, 0.08 + 0.11 * i, shelves[1] + 0.02, zc, 10), cols[i % 5], ceramic);
    for (let i = 0; i < cnt; i++) add(lathe([[0.024, 0], [0.032, 0.1], [0.03, 0.1], [0.022, 0.01]], -0.08 - 0.11 * i, shelves[2] + 0.02, zc, 12), '#cfe0e6', { opacity: 0.6 });
    for (const x of [-0.27, 0.25]) add(box(bw * 0.3, 0.2 * k, cd * 0.6, x * bw, shelves[0] + 0.02, zc), '#cdb692', fabric);
    // подножка для гостей
    const y = Math.min(0.2, h * 0.18);
    const zr = d / 2 - 0.035;
    add(xcyl(0.018, w - 0.06, 0, y, zr, 12), BRASS, chrome);
    for (const q of [-0.42, 0, 0.42]) add(rod([q * w, y, zr], [q * w, y, zf], 0.01, 8), BRASS, chrome);
    for (const s of PAIR) add(sphere(0.024, s * (w / 2 - 0.03), y, zr, 1, 1), BRASS, chrome);
  },
  corner_bench(add, w, d, h, c) {
    // буква Г: длинная часть у стены (−Z), короткая — вдоль −X; под сиденьями ящики
    const s = Math.min(0.52, w * 0.4, d * 0.45);
    const sy = Math.min(0.47, h * 0.56);
    const pad = 0.08;
    const bt = 0.05; // спинка
    const wood = WOOD;
    add(box(w - 0.04, sy - pad - 0.06, s - 0.06, 0, 0.06, -d / 2 + s / 2 - 0.01), wood);
    add(box(s - 0.06, sy - pad - 0.06, d - s - 0.02, -w / 2 + s / 2 - 0.01, 0.06, s / 2 - 0.01), wood);
    add(plainBox(w - 0.1, 0.06, s - 0.12, 0, 0, -d / 2 + s / 2 - 0.02), DARK);
    add(plainBox(s - 0.12, 0.06, d - s, -w / 2 + s / 2 - 0.02, 0, s / 2 - 0.03), DARK);
    // накладные фасады ящиков
    const zf = -d / 2 + s - 0.036;
    const fx0 = -w / 2 + s;
    const nf = Math.max(1, Math.round((w - s) / 0.55));
    const fw = (w - s - 0.04) / nf;
    const fh = sy - pad - 0.1;
    for (let i = 0; i < nf; i++) {
      add(plainBox(fw - 0.012, fh, 0.012, fx0 + fw * (i + 0.5), 0.08, zf), lighten(wood, 0.15), { kind: 'wood' });
      add(plainBox(0.12, 0.012, 0.012, fx0 + fw * (i + 0.5), 0.08 + fh * 0.75, zf + 0.011), DARK);
    }
    const dl = d - s - 0.06;
    add(plainBox(0.012, fh, dl, -w / 2 + s - 0.036, 0.08, s / 2), lighten(wood, 0.15), { kind: 'wood' });
    add(plainBox(0.012, 0.012, 0.12, -w / 2 + s - 0.025, 0.08 + fh * 0.75, s / 2), DARK);
    // мягкие сиденья: угол отдельно
    const y = sy - pad;
    const soft = lighten(c, 0.08);
    add(cushion(s - 0.006, pad, s - 0.006, -w / 2 + s / 2 + 0.003, y, -d / 2 + s / 2 + 0.003), soft);
    add(cushion(w - s - 0.006, pad, s - 0.006, s / 2 + 0.003, y, -d / 2 + s / 2 + 0.003), soft);
    add(cushion(s - 0.006, pad, d - s - 0.006, -w / 2 + s / 2 + 0.003, y, s / 2 + 0.003), soft);
    // спинки: деревянная рама и подушки
    add(box(w, h - y, 0.026, 0, y, -d / 2 + 0.013), wood);
    add(box(0.026, h - y, d - 0.03, -w / 2 + 0.013, y, 0.015), wood);
    const by = sy + 0.03;
    const bh = h - by - 0.05;
    const nb = Math.max(2, Math.round((w - 0.1) / 0.55));
    const cw = (w - 0.1) / nb;
    for (let i = 0; i < nb; i++) add(cushion(cw - 0.012, bh, bt, -w / 2 + 0.09 + cw * (i + 0.5), by, -d / 2 + 0.026 + bt / 2), c);
    const ns = Math.max(1, Math.round((d - 0.12) / 0.55));
    const cl = (d - 0.12) / ns;
    for (let i = 0; i < ns; i++) add(cushion(bt, bh, cl - 0.012, -w / 2 + 0.026 + bt / 2, by, -d / 2 + 0.1 + cl * (i + 0.5)), c);
    // боковины
    add(box(0.026, h * 0.78 - 0.02, s * 0.96, w / 2 - 0.01, 0.02, -d / 2 + s * 0.48), wood);
    add(box(s * 0.96, h * 0.78 - 0.02, 0.026, -w / 2 + s * 0.48, 0.02, d / 2 - 0.01), wood);
  },
  high_chair(add, w, d, h, c) {
    const sy = h * 0.55;
    const sw = w * 0.62;
    // ножки расходятся к полу
    corners(w, d, 0.03, (x, z, sx, sz) => {
      add(rod([x, 0.012, z], [sx * sw * 0.36, sy - 0.02, sz * d * 0.17], 0.013, 10, 0.017), WOOD);
      add(cylinder(0.018, 0.02, x, 0, z, 10), DARK);
    });
    const mid = 0.45;
    const lx = (w / 2 - 0.03) * (1 - mid) + sw * 0.36 * mid;
    const lz = (d / 2 - 0.03) * (1 - mid) + d * 0.17 * mid;
    for (const s of PAIR) add(rod([s * lx, sy * mid, -lz], [s * lx, sy * mid, lz], 0.008, 8), WOOD);
    add(box(sw * 0.8, 0.018, 0.09, 0, sy * mid, lz - 0.01), c); // подножка
    // сиденье-ковш с вкладышем
    add(box(sw, 0.05, d * 0.5, 0, sy - 0.03, -d * 0.02, 0.02), c);
    add(cushion(sw * 0.8, 0.035, d * 0.42, 0, sy + 0.022, 0), '#a9c6b8', fabric);
    const bh = h - sy;
    add(slab(sw * 0.92, bh * 0.98, 0.04, 0, sy + bh * 0.49, -d * 0.29, { rx: -0.14 }, 0.02), c);
    add(slab(sw * 0.72, bh * 0.76, 0.03, 0, sy + bh * 0.47, -d * 0.29 + 0.033, { rx: -0.14 }, 0.014), '#a9c6b8', fabric);
    for (const s of PAIR) add(box(0.03, bh * 0.46, d * 0.44, s * (sw / 2 - 0.005), sy, -d * 0.04, 0.013), c);
    // столик с бортиком, миска и стаканчик
    const ty = sy + bh * 0.46;
    const td = d * 0.34;
    const tz = d / 2 - td / 2 - 0.03;
    add(box(w * 0.9, 0.018, td, 0, ty + 0.002, tz, 0.006), WHITE);
    for (const s of PAIR) {
      add(plainBox(w * 0.88, 0.014, 0.01, 0, ty + 0.018, tz + s * (td / 2 - 0.008)), WHITE);
      add(plainBox(0.01, 0.014, td - 0.03, s * (w * 0.44 - 0.006), ty + 0.018, tz), WHITE);
    }
    add(lathe([[0.03, 0], [0.055, 0.03], [0.05, 0.03], [0.026, 0.006], [0, 0.006]], -w * 0.12, ty + 0.021, tz, 18), '#e4b04a');
    add(cylinder(0.022, 0.06, w * 0.22, ty + 0.021, tz, 12, 0.026), '#d9705a');
    // ремни лежат по наклону спинки
    const strapZ = (q) => -d * 0.29 + 0.049 - (q - 0.47) * bh * Math.tan(0.14);
    for (const s of PAIR) add(rod([s * sw * 0.16, sy + bh * 0.78, strapZ(0.78)], [s * sw * 0.16, sy + bh * 0.16, strapZ(0.16)], 0.006, 6), DARK);
  },
  coffee_machine(add, w, d, h, c) {
    const lh = 0.012;
    corners(w, d, 0.03, (x, z) => add(cylinder(0.012, lh, x, 0, z, 10), BLACK));
    const baseH = h * 0.17;
    const colD = d * 0.56;
    const zc = -d / 2 + colD / 2;
    const zf = -d / 2 + colD; // передняя стенка корпуса под «козырьком»
    add(box(w, baseH, d, 0, lh, 0, 0.01), c);
    add(box(w, h * 0.56, colD, 0, lh + baseH - 0.004, zc, 0.01), c);
    const hy = h * 0.68;
    const hd = d * 0.86;
    const hz = -d / 2 + hd;
    add(box(w, h * 0.26, hd, 0, hy, -d / 2 + hd / 2, 0.014), c);
    // поддон с решёткой
    const y = lh + baseH;
    const trayD = d - colD - 0.03;
    const tz = zf + trayD / 2 + 0.008;
    add(plainBox(w - 0.05, 0.006, trayD, 0, y, tz), BLACK);
    for (let i = 0; i < 9; i++) add(plainBox(0.006, 0.004, trayD - 0.01, (-0.5 + (i + 0.5) / 9) * (w - 0.07), y + 0.006, tz), METAL, chrome);
    // варочная группа, холдер с ручкой, чашка
    const gx = -w * 0.12;
    const gz = zf + trayD * 0.5;
    add(cylinder(0.034, 0.03, gx, hy - 0.03, gz, 20), METAL, chrome);
    add(cylinder(0.029, 0.024, gx, hy - 0.056, gz, 20), DARK);
    add(rod([gx, hy - 0.044, gz + 0.025], [gx, hy - 0.052, Math.min(d / 2 + 0.02, gz + 0.13)], 0.009, 10, 0.012), BLACK);
    add(cylinder(0.006, 0.02, gx, hy - 0.075, gz, 8), METAL, chrome);
    add(lathe([[0.02, 0], [0.034, 0.02], [0.036, 0.05], [0.032, 0.05], [0.028, 0.02], [0, 0.012]], gx, y + 0.011, gz, 18), WHITE, ceramic);
    add(ring(0.013, 0.004, gx + 0.044, y + 0.038, gz, 'z', 12, 5), WHITE, ceramic);
    add(tube([[w * 0.32, hy + 0.01, gz], [w * 0.33, hy - 0.04, gz + 0.01], [w * 0.3, y + 0.045, gz + 0.02]], 0.005, 10, 6), METAL, chrome);
    // табло, кнопки, поворотная ручка
    add(plainBox(w * 0.36, h * 0.12, 0.004, -w * 0.12, hy + h * 0.08, hz + 0.001), SCREEN, { kind: 'screen' });
    add(plainBox(w * 0.2, h * 0.02, 0.003, -w * 0.12, hy + h * 0.13, hz + 0.0055), '#6fd0c0', { kind: 'screen' });
    add(zcyl(0.02, 0.018, w * 0.3, hy + h * 0.14, hz + 0.008, 18), METAL, chrome);
    // воронка для зёрен и чашки на подогреве
    const top = hy + h * 0.26;
    add(box(w * 0.42, h * 0.05, d * 0.3, w * 0.22, top, -d * 0.26, 0.005), BLACK);
    for (const x of [-0.3, -0.06]) add(lathe([[0.018, 0], [0.03, 0.02], [0.031, 0.04], [0.027, 0.04], [0, 0.01]], x * w, top + 0.001, -d * 0.22, 14), WHITE, ceramic);
  },
  water_cooler(add, w, d, h, c) {
    const bh = h * 0.7;
    const zf = d / 2;
    const niche = bh * 0.3;
    const ny = bh * 0.58;
    const depth = 0.09;
    // корпус с нишей под стакан
    add(box(w, ny, d - 0.012, 0, 0, -0.006, 0.016), c);
    add(box(w, bh - ny - niche, d - 0.012, 0, ny + niche, -0.006, 0.016), c);
    add(plainBox(w - 0.03, niche + 0.02, d - depth - 0.012, 0, ny - 0.01, -depth / 2 - 0.006), darken(c));
    for (const s of PAIR) add(plainBox(0.02, niche + 0.02, d - 0.018, s * (w / 2 - 0.013), ny - 0.01, -0.006), c);
    add(plainBox(w - 0.06, 0.006, depth - 0.02, 0, ny + 0.001, zf - depth / 2 - 0.008), DARK);
    // краны: горячая и холодная
    for (const [s, col] of [[-1, '#d6452f'], [1, '#2f7fd1']]) {
      const x = s * w * 0.2;
      const y = ny + niche * 0.72;
      const z = zf - depth;
      add(zcyl(0.013, 0.05, x, y, z + 0.012, 10), WHITE);
      add(cylinder(0.01, 0.04, x, y - 0.045, z + 0.034, 10), WHITE);
      add(plainBox(0.03, 0.016, 0.03, x, y + 0.011, z + 0.03), col);
      add(zcyl(0.007, 0.004, x, bh * 0.94, zf - 0.011, 10), col);
    }
    // дверца шкафчика
    add(box(w - 0.05, ny - 0.1, 0.012, 0, 0.05, zf - 0.006, 0.004), lighten(c, 0.4));
    add(plainBox(0.012, 0.1, 0.012, w / 2 - 0.055, ny * 0.55, zf + 0.004), METAL);
    // бутыль 19 литров горлышком вниз
    const r = Math.min(w, d) * 0.42;
    const H = h - bh;
    add(cylinder(r * 0.62, 0.02, 0, bh, 0, 24), DARK);
    add(lathe([[0.3, 0.05], [0.34, 0.1], [0.86, 0.24], [1, 0.32], [1, 0.46], [0.94, 0.49], [0.94, 0.53], [1, 0.56], [1, 0.7], [0.94, 0.73], [0.94, 0.77], [1, 0.8], [1, 0.94], [0.9, 1], [0, 1]].map(([q, y]) => [q * r, bh + y * H]), 0, 0, 0, 28), '#7fb9dc', { opacity: 0.5 });
    add(lathe([[0, 0.12], [0.3, 0.13], [0.8, 0.26], [0.9, 0.34], [0.9, 0.74], [0, 0.74]].map(([q, y]) => [q * r, bh + y * H]), 0, 0, 0, 24), '#a9d8ee', { opacity: 0.45 });
  },
  trash_bin(add, w, d, h, c) {
    const rx = w / 2;
    const rz = d / 2 - 0.02;
    const zc = -0.02;
    const bh = h * 0.82;
    add(disc(rx, rz, 0.03, 0, 0, zc, 32), BLACK);
    add(oval([[0.94, 0], [0.96, 0.02], [0.96, 1]], rx, bh - 0.03, rz, 0, 0.03, zc, 32), c);
    add(disc(rx, rz, 0.022, 0, bh, zc, 32), BLACK);
    add(oval([[1, 0], [0.99, 0.3], [0.86, 0.68], [0.5, 0.94], [0, 1]], rx * 0.99, h - bh - 0.022, rz * 0.99, 0, bh + 0.022, zc, 32), c);
    // педаль спереди, шарнир сзади, ручка на боку
    add(box(0.09, 0.012, 0.055, 0, 0.022, d / 2 - 0.02, 0.004), METAL, chrome);
    add(plainBox(0.03, 0.012, 0.05, 0, 0.012, d / 2 - 0.05), BLACK);
    add(box(0.08, 0.045, 0.02, 0, bh - 0.008, -d / 2 + 0.012), BLACK);
    add(tube([[-0.05, bh * 0.78, zc + rz * 0.95], [-0.04, bh * 0.75, zc + rz + 0.02], [0.04, bh * 0.75, zc + rz + 0.02], [0.05, bh * 0.78, zc + rz * 0.95]], 0.005, 14, 6), METAL, chrome);
  },

  // ── Санузел ──
  double_basin(add, w, d, h, c) {
    // столешница на 0.78 h, на ней две накладные чаши и смесители
    const ty = h * 0.78;
    const t = 0.04;
    const zf = d / 2 - 0.03;
    const bd = zf + d / 2;
    const y0 = 0.16;
    add(box(w - 0.03, ty - t - y0, bd, 0, y0, -d / 2 + bd / 2), c);
    add(box(w, t, d, 0, ty - t, 0, 0.008), '#d8d4cc', { kind: 'stone' });
    corners(w - 0.03, bd, 0.05, (x, z) => add(cylinder(0.012, y0, x, 0, z - (d - bd) / 2, 10, 0.018), BLACK));
    const fw = (w - 0.034) / 4;
    const fh = (ty - t - y0 - 0.008) / 2;
    // по краям — ящики, в середине — дверцы под сифоны
    for (const s of PAIR) {
      for (let r = 0; r < 2; r++) facade(add, fw, fh, s * fw * 1.5, y0 + 0.004 + r * fh, zf, lighten(c, 0.08));
      facade(add, fw, 2 * fh, (s * fw) / 2, y0 + 0.004, zf, lighten(c, 0.08), 'v', -s);
    }
    const rx = Math.min(0.23, w * 0.175);
    const rz = Math.min(0.17, d * 0.35);
    const bh = Math.min(0.13, h * 0.13);
    for (const s of PAIR) {
      const x = s * w * 0.25;
      const z = d * 0.07;
      add(oval([[0.62, 0], [0.8, 0.15], [0.97, 0.7], [1, 1], [0.95, 1], [0.88, 0.6], [0.6, 0.25], [0, 0.18]], rx, bh, rz, x, ty, z, 32), WHITE, ceramic);
      add(disc(0.02, 0.02, 0.005, x, ty + bh * 0.18 + 0.002, z, 14), METAL, chrome);
      // высокий смеситель за чашей
      const fz = -d / 2 + 0.05;
      add(cylinder(0.022, 0.01, x, ty, fz, 16), METAL, chrome);
      add(tube([[x, ty, fz], [x, h - 0.03, fz], [x, h - 0.012, fz + 0.03], [x, h - 0.02, fz + 0.12], [x, h - 0.045, fz + 0.13]], 0.011, 16, 8), METAL, chrome);
      add(rod([x + 0.008, ty + 0.1, fz], [x + 0.055, ty + 0.115, fz], 0.006, 8), METAL, chrome);
    }
    // дозатор и свёрнутое полотенце между чашами
    add(cylinder(0.025, 0.1, 0, ty, -d * 0.2, 14), '#8a9a8f', ceramic);
    add(rod([0, ty + 0.1, -d * 0.2], [0, ty + 0.13, -d * 0.2], 0.005, 6), METAL, chrome);
    add(zcyl(0.032, 0.18, 0, ty + 0.032, d * 0.12, 14), LINEN);
  },
  dryer(add, w, d, h, c) {
    const bd = d - 0.035;
    const zf = -d / 2 + bd;
    add(box(w, h - 0.02, bd, 0, 0.02, -d / 2 + bd / 2, 0.012), c);
    corners(w, d, 0.07, (x, z) => add(cylinder(0.02, 0.02, x, 0, z, 10), DARK));
    // панель с табло и ручкой программ
    const ph = h * 0.15;
    const py = h - ph - 0.01;
    add(box(w - 0.012, ph, 0.01, 0, py, zf + 0.003, 0.004), lighten(c, 0.3));
    add(plainBox(w * 0.3, ph * 0.5, 0.003, w * 0.22, py + ph * 0.25, zf + 0.01), SCREEN, { kind: 'screen' });
    add(plainBox(w * 0.12, ph * 0.16, 0.002, w * 0.18, py + ph * 0.42, zf + 0.0135), '#6fd0c0', { kind: 'screen' });
    add(zcyl(ph * 0.32, 0.022, -w * 0.04, py + ph * 0.5, zf + 0.016, 22), METAL, chrome);
    add(box(w * 0.26, ph * 0.62, 0.006, -w * 0.32, py + ph * 0.19, zf + 0.009, 0.002), c);
    // дверца: большой тёмный круг с кольцом и глазок
    const r = Math.min(w * 0.37, h * 0.3);
    const cy = h * 0.46;
    add(zcyl(r, 0.014, 0, cy, zf + 0.006, 40), '#4a4f55', { kind: 'metal' });
    add(ring(r * 0.95, 0.012, 0, cy, zf + 0.013, 'z', 40, 6), METAL, chrome);
    add(zcyl(r * 0.72, 0.004, 0, cy, zf + 0.0165, 36), SCREEN, { kind: 'screen' });
    add(ring(r * 0.72, 0.007, 0, cy, zf + 0.017, 'z', 36, 5), '#2b2e33');
    add(box(0.022, r * 0.5, 0.014, -r * 0.84, cy - r * 0.25, zf + 0.019, 0.005), METAL, chrome);
    // решётка теплообменника внизу
    add(plainBox(w * 0.4, h * 0.085, 0.004, w * 0.24, 0.045, zf + 0.002), darken(c));
    for (let i = 0; i < 4; i++) add(plainBox(w * 0.36, 0.005, 0.004, w * 0.24, 0.045 + h * 0.085 * (0.2 + i * 0.2), zf + 0.006), WHITE);
  },
  urinal(add, w, d, h, c) {
    // овальная чаша, открытая вперёд; нижний край выступает сильнее верхнего
    const top = h * 0.86;
    const bh = top - h * 0.04;
    const cy = h * 0.04 + bh / 2;
    const g = lathe([[0.8, 0], [0.93, 0.35], [1, 0.8], [1, 0.95], [0.96, 1], [0.86, 0.98], [0.8, 0.8], [0.62, 0.42], [0.36, 0.24], [0, 0.2]], 0, 0, 0, 36);
    g.rotateX(Math.PI / 2);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const k = 0.72 - 0.28 * y; // вылет: сверху 0.44, снизу 1
      const narrow = 1 - 0.08 * Math.max(0, y);
      pos.setXYZ(i, (pos.getX(i) * w * narrow) / 2, cy + (y * bh) / 2, -d / 2 + pos.getZ(i) * d * k);
    }
    g.computeVertexNormals();
    add(g, c);
    // слив с решёткой, форсунка, кнопка и подводка воды
    const zd = -d / 2 + d * 0.32;
    add(place(cylinder(0.03, 0.006, 0, 0, 0, 18), 0, cy - bh * 0.24, zd + 0.03, { rx: 0.7 }), METAL, chrome);
    add(zcyl(0.014, 0.03, 0, cy + bh * 0.27, -d / 2 + d * 0.2, 12), METAL, chrome);
    const pz = -d / 2 + 0.05;
    add(cylinder(0.012, h - top + 0.02, 0, top - 0.03, pz, 12), METAL, chrome);
    add(cylinder(0.028, 0.05, 0, h - 0.055, pz, 18), METAL, chrome);
    add(disc(0.02, 0.02, 0.01, 0, h - 0.004, pz, 16), METAL, chrome);
    add(zcyl(0.01, 0.045, 0, h - 0.03, -d / 2 + 0.024, 10), METAL, chrome);
    add(cylinder(0.022, 0.05, 0, 0, -d / 2 + 0.07, 14), METAL, chrome);
  },
  bath_mirror(add, w, d, h, c) {
    const f = d * 0.62;
    const z0 = -d / 2;
    add(box(w, h, f, 0, 0, z0 + f / 2, 0.008), c);
    add(plainBox(w - 0.012, h - 0.012, 0.004, 0, 0.006, z0 + f + 0.001), MIRROR, { kind: 'mirror' });
    // светящаяся рамка чуть отступает от края
    const m = Math.min(0.05, w * 0.07, h * 0.07);
    const t = 0.014;
    const z = z0 + f + 0.0065;
    for (const s of PAIR) {
      add(plainBox(w - 2 * m, t, 0.004, 0, h / 2 + s * (h / 2 - m - t / 2) - t / 2, z), null, glow);
      add(plainBox(t, h - 2 * m - 2 * t, 0.004, s * (w / 2 - m - t / 2), m + t, z), null, glow);
    }
    add(zcyl(0.011, 0.004, 0, m * 0.5 + 0.002, z, 16), '#7f8f96');
    // полочка снизу
    add(box(w * 0.94, 0.012, Math.max(0.03, d * 0.9), 0, -0.014, 0), c);
  },

  // ── Прихожая ──
  hall_wardrobe(add, w, d, h, c) {
    const cw = w * 0.38; // шкаф слева
    const ow = w - cw; // открытая часть справа
    const cx = -w / 2 + cw / 2;
    const ox = w / 2 - ow / 2;
    const zf = d / 2 - 0.028;
    const bd = zf + d / 2;
    const zc = -d / 2 + bd / 2;
    const tone = lighten(c, 0.12);
    add(box(cw, h - 0.06, bd, cx, 0.06, zc), c);
    add(box(w - 0.04, 0.06, bd - 0.03, 0, 0, zc - 0.01), DARK);
    // дверца шкафа с узким зеркалом и ящик внизу
    facade(add, cw - 0.004, h - 0.3, cx, 0.28, zf, tone, null);
    facade(add, cw - 0.004, 0.2, cx, 0.07, zf, tone);
    add(plainBox(cw * 0.52, h - 0.5, 0.004, cx, 0.38, zf + 0.0205), MIRROR, { kind: 'mirror' });
    add(plainBox(0.012, 0.26, 0.016, cx + cw / 2 - 0.035, h * 0.45, zf + 0.026), METAL, chrome);
    // тумба с сиденьем и полкой для обуви
    const seat = Math.min(0.46, h * 0.26);
    const ph = 0.05;
    const by = seat - ph;
    add(box(0.022, by - 0.06, bd, w / 2 - 0.011, 0.06, zc), c);
    add(box(ow, 0.022, bd, ox, by - 0.022, zc), c);
    add(box(ow - 0.024, 0.018, bd - 0.02, ox - 0.011, 0.06, zc - 0.005), c);
    add(plainBox(ow - 0.03, by - 0.09, 0.01, ox - 0.013, 0.078, -d / 2 + 0.006), darken(c));
    add(cushion(ow - 0.02, ph, bd - 0.02, ox + 0.002, by + 0.001, zc + 0.01), '#8f8a80', fabric);
    // обувь
    [['#2f3236', 0.16], ['#8a5a3c', 0.42], ['#d8d4cc', 0.7]].forEach(([col, q]) => {
      for (const s of PAIR) {
        const x = w / 2 - ow + ow * q + s * 0.048;
        add(box(0.075, 0.045, 0.24, x, 0.08, 0, 0.008), col);
        add(box(0.068, 0.05, 0.11, x, 0.115, -0.06, 0.008), col);
      }
    });
    // щит из реек, полка для шапок и крючки
    const n = Math.max(3, Math.round(ow / 0.15));
    const top = h - 0.3;
    for (let i = 0; i < n; i++) add(plainBox((ow / n) * 0.86, h - seat - 0.03, 0.016, w / 2 - ow + (ow / n) * (i + 0.5), seat, -d / 2 + 0.01), c);
    add(box(ow - 0.004, 0.024, bd * 0.86, ox + 0.002, top, -d / 2 + bd * 0.43), c);
    add(box(ow - 0.004, 0.024, bd * 0.86, ox + 0.002, h - 0.024, -d / 2 + bd * 0.43), c);
    add(box(0.022, 0.3, bd * 0.86, w / 2 - 0.011, h - 0.3, -d / 2 + bd * 0.43), c);
    const hooks = Math.max(3, Math.round(ow / 0.2));
    const hy = top - 0.1;
    const hx = (i) => w / 2 - ow + (ow / hooks) * (i + 0.5);
    for (let i = 0; i < hooks; i++) {
      add(zcyl(0.008, 0.08, hx(i), hy, -d / 2 + 0.056, 8), BLACK);
      add(sphere(0.014, hx(i), hy + 0.005, -d / 2 + 0.096, 1, 1), BLACK);
    }
    const coat = (x, len, col) => add(oval([[0.42, 0], [0.5, 0.05], [0.42, 0.7], [0.34, 0.92], [0.08, 1]], 0.32, len, 0.18, x, hy - len + 0.02, -d / 2 + 0.115, 18), col, fabric);
    coat(hx(0) + 0.05, Math.min(0.95, hy - seat - 0.02), '#4a5a6a');
    if (hooks > 3) coat(hx(2), Math.min(0.78, hy - seat - 0.02), '#a5694f');
    // коробка и шляпа на полке
    add(box(ow * 0.3, 0.15, bd * 0.6, w / 2 - ow * 0.24, top + 0.025, -d / 2 + bd * 0.42), '#cdb692', fabric);
    add(oval([[1, 0], [1, 0.06], [0.58, 0.1], [0.55, 0.8], [0.4, 1], [0, 0.94]], 0.13, 0.11, 0.13, w / 2 - ow * 0.7, top + 0.025, -d / 2 + bd * 0.43, 22), '#6b5a48', fabric);
  },
  umbrella_stand(add, w, d, h, c) {
    const r = Math.min(w, d) / 2 - 0.004;
    const bh = h * 0.56;
    add(cylinder(r * 0.98, 0.02, 0, 0, 0, 28), c);
    add(cylinder(r * 0.9, 0.006, 0, 0.021, 0, 24), BLACK);
    for (const y of [0.05, bh * 0.5, bh - 0.008]) add(ring(r - 0.006, 0.006, 0, y, 0, 'y', 28, 5), c);
    const n = 14;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const b = a + (Math.PI * 2) / n;
      const q = r - 0.006;
      add(rod([Math.cos(a) * q, 0.015, Math.sin(a) * q], [Math.cos(b) * q, bh - 0.008, Math.sin(b) * q], 0.0035, 5), c);
    }
    // два сложенных зонта и трость
    const umbrella = (x0, z0, x1, z1, top, col) => {
      const at = (t) => [x0 + (x1 - x0) * t, 0.035 + (top - 0.035) * t, z0 + (z1 - z0) * t];
      add(rod(at(0), at(0.12), 0.003, 6), METAL, chrome);
      add(rod(at(0.1), at(0.72), 0.01, 10, 0.03), col, fabric);
      add(rod(at(0.72), at(0.77), 0.03, 10, 0.008), col, fabric);
      add(rod(at(0.4), at(0.44), 0.0215, 10, 0.023), darken(col), fabric);
      const [hx, hy, hz] = at(0.9);
      add(rod(at(0.77), [hx, hy, hz], 0.006, 8), WOOD);
      add(tube([[hx, hy, hz], [hx, hy + 0.035, hz], [hx + 0.02, hy + 0.055, hz], [hx + 0.045, hy + 0.04, hz], [hx + 0.046, hy + 0.015, hz]], 0.009, 14, 6), WOOD);
    };
    umbrella(r * 0.3, 0, -r * 0.6, -r * 0.3, h * 0.96, '#2f4a6a');
    umbrella(-r * 0.3, r * 0.2, r * 0.25, r * 0.5, h * 0.9, '#a03a34');
    umbrella(0, -r * 0.4, r * 0.35, -r * 0.5, h * 0.84, '#3b3d40');
  },

  // ── Кабинет ──
  gaming_desk(add, w, d, h, c) {
    // h — вместе с мониторами; столешница — на 0.6 h
    const ty = h * 0.6;
    add(box(w, 0.03, d, 0, ty - 0.03, 0, 0.01), c);
    add(plainBox(w - 0.1, 0.006, 0.006, 0, ty - 0.024, d / 2 + 0.002), '#4fd0e0', { kind: 'screen' });
    for (const s of PAIR) {
      const x = s * (w / 2 - 0.09);
      add(box(0.06, 0.03, d * 0.92, x, 0, 0), BLACK);
      add(box(0.06, ty - 0.092, 0.09, x, 0.03, -d * 0.08), BLACK);
      add(box(0.06, 0.03, d * 0.8, x, ty - 0.062, 0), BLACK);
    }
    add(box(w - 0.24, 0.1, 0.02, 0, ty - 0.17, -d * 0.2), BLACK);
    // два монитора, повёрнутые к сидящему
    const mw = Math.min(0.58, w * 0.36);
    const mh = Math.min(h * 0.4 - 0.1, mw * 0.62);
    const mz = -d / 2 + 0.17;
    const mx = mw * 0.5 + 0.012;
    monitor(add, mw, mh, -mx, ty, mz, 0.16, (put, z, y, H) => {
      put(plainBox(mw * 0.88, H * 0.7, 0.002, 0, y + H * 0.2, z), '#274a6a', { kind: 'screen' });
      put(plainBox(mw * 0.4, H * 0.24, 0.002, -mw * 0.1, y + H * 0.42, z + 0.0045), '#d98a4a', { kind: 'screen' });
      put(plainBox(mw * 0.88, H * 0.06, 0.002, 0, y + H * 0.08, z), '#4fd0e0', { kind: 'screen' });
    });
    monitor(add, mw, mh, mx, ty, mz, -0.16, (put, z, y, H) => {
      for (let i = 0; i < 6; i++) put(plainBox(mw * [0.4, 0.6, 0.5, 0.3, 0.55, 0.36][i], H * 0.045, 0.002, -mw * (0.42 - [0.2, 0.34, 0.31, 0.21, 0.335, 0.18][i]), y + H * (0.8 - i * 0.12), z), ['#6fd0a0', '#7fa8d8', '#d8d8d2'][i % 3], { kind: 'screen' });
    });
    // коврик, клавиатура, мышь
    add(plainBox(Math.min(0.8, w * 0.5), 0.004, d * 0.38, 0.05, ty, d * 0.24), '#2b2f36', fabric);
    add(box(0.4, 0.02, 0.13, -0.05, ty + 0.005, d * 0.24), BLACK);
    for (let r = 0; r < 4; r++) add(plainBox(0.37, 0.005, 0.022, -0.05, ty + 0.025, d * 0.24 - 0.044 + r * 0.029), ['#5a7fd0', '#4fd0e0', '#8a6fd0', '#5a7fd0'][r]);
    add(box(0.06, 0.03, 0.1, Math.min(0.28, w * 0.18), ty + 0.005, d * 0.25, 0.013), BLACK);
    // системный блок под столом: стеклянный бок и подсвеченные вентиляторы
    const ph = Math.min(0.46, ty * 0.62);
    const px = w / 2 - 0.27;
    const pz = -d * 0.04;
    const pd = Math.min(0.44, d * 0.62);
    add(box(0.21, ph, pd, px, 0.02, pz, 0.008), BLACK);
    corners(0.21, pd, 0.03, (x, z) => add(cylinder(0.014, 0.02, px + x, 0, pz + z, 8), DARK));
    for (let i = 0; i < 3; i++) {
      const y = 0.02 + ph * (0.2 + i * 0.3);
      add(ring(ph * 0.12, 0.006, px, y, pz + pd / 2 + 0.003, 'z', 20, 5), ['#4fd0e0', '#8a6fd0', '#e06fa8'][i], { kind: 'screen' });
      add(zcyl(0.014, 0.008, px, y, pz + pd / 2 + 0.002, 10), '#4a4f55');
    }
    add(plainBox(0.005, ph * 0.8, pd * 0.84, px - 0.108, 0.02 + ph * 0.1, pz), '#2f3b52', { kind: 'screen' });
    // колонки по краям
    for (const s of PAIR) {
      const x = s * Math.min(w / 2 - 0.07, 2 * mx + 0.02);
      add(box(0.09, 0.18, 0.11, x, ty, d * 0.02, 0.008), BLACK);
      add(zcyl(0.03, 0.006, x, ty + 0.06, d * 0.02 + 0.056, 16), '#5b6168');
      add(zcyl(0.015, 0.006, x, ty + 0.13, d * 0.02 + 0.056, 12), '#5b6168');
    }
  },
  bookcase_wide(add, w, d, h, c) {
    const t = 0.024;
    const cab = h * 0.24; // закрытый низ
    const n = Math.max(1, Math.round(w / 0.8));
    const cw = (w - t) / n;
    const zf = d / 2 - 0.028;
    const zc = -d / 2 + zf / 2 + d / 4;
    const bd = zf + d / 2;
    add(plainBox(w - 0.03, h - 0.05, 0.01, 0, 0.04, -d / 2 + 0.006), darken(c));
    for (let i = 0; i <= n; i++) add(box(t, h - 0.03, bd, -w / 2 + t / 2 + i * cw, 0, zc), c);
    add(box(w + 0.02, 0.04, d - 0.006, 0, h - 0.04, 0), c);
    add(box(w, 0.03, d - 0.01, 0, cab, 0), c);
    add(plainBox(w - 2 * t, 0.06, bd - 0.03, 0, 0, zc - 0.01), darken(c));
    const rows = Math.max(2, Math.round((h - cab - 0.07) / 0.34));
    const y0 = cab + 0.03;
    const sh = (h - 0.04 - y0) / rows;
    const step = Math.max(1, w / 2.4) * Math.max(1, rows / 5) * 1.12;
    for (let i = 0; i < n; i++) {
      const x = -w / 2 + t / 2 + cw * (i + 0.5);
      for (const s of PAIR) facade(add, (cw - 0.006) / 2, cab - 0.075, x + (s * (cw - 0.006)) / 4, 0.07, zf, lighten(c, 0.08), 'v', -s);
      const a = x - (cw - t) / 2;
      const b = x + (cw - t) / 2;
      for (let r = 0; r < rows; r++) {
        const y = y0 + r * sh;
        if (r) add(plainBox(cw - t - 0.002, 0.022, bd - 0.02, x, y - 0.022, zc - 0.005), c);
        const seed = i * 7 + r * 11;
        const maxH = Math.min(0.29, sh - 0.045);
        const kind = (i + r * 2) % 4;
        const dz = zc - 0.01;
        if (kind === 1) {
          books(add, a + 0.01, a + (b - a) * 0.6, y, dz, bd * 0.62, maxH, seed, step);
          const k = Math.min(1, maxH / 0.27);
          add(lathe([[0.035, 0], [0.065, 0.05], [0.055, 0.13], [0.022, 0.19], [0.032, 0.22]].map(([q, p]) => [q * k, p * k]), a + (b - a) * 0.8, y, dz, 14), ['#c9785a', '#5d7c86', '#e6dfd0'][r % 3], ceramic);
        } else if (kind === 3) {
          books(add, a + (b - a) * 0.4, b - 0.01, y, dz, bd * 0.62, maxH, seed, step);
          for (let q = 0; q < 3; q++) add(plainBox(0.2 - q * 0.02, 0.03, bd * 0.55, a + (b - a) * 0.2, y + q * 0.031, dz), BOOKS[(seed + q) % 6]);
        } else books(add, a + 0.01, b - 0.02 - (seed % 3) * 0.05, y, dz, bd * 0.62, maxH, seed, step);
      }
    }
  },
  server_rack(add, w, d, h, c) {
    const f = 0.05;
    const y0 = 0.08;
    corners(w, d, 0.07, (x, z) => add(cylinder(0.026, y0, x, 0, z, 12), DARK));
    add(box(w, 0.05, d - 0.02, 0, y0, -0.01), c);
    add(box(w, 0.05, d - 0.02, 0, h - 0.05, -0.01), c);
    const ih = h - y0 - 0.1;
    const zf = d / 2 - 0.04;
    corners(w, d - 0.04, f / 2, (x, z) => add(box(f, ih, f, x, y0 + 0.05, z), c));
    for (const s of PAIR) add(plainBox(0.012, ih - 0.004, d - 0.15, s * (w / 2 - 0.012), y0 + 0.052, 0), darken(c));
    add(plainBox(w - 0.1, ih - 0.004, 0.012, 0, y0 + 0.052, -d / 2 + 0.03), darken(c));
    // оборудование: блоки питания внизу, серверы, коммутаторы сверху
    const u = ih / 20;
    const iw = w - 2 * f - 0.006;
    const zu = zf - 0.07;
    const unit = (k, size, col) => {
      add(plainBox(iw, u * size - 0.006, d * 0.7, 0, y0 + 0.052 + k * u, zu - d * 0.35), col);
      return [y0 + 0.052 + (k + size / 2) * u - 0.003, zu];
    };
    const led = (x, y, z, col) => add(plainBox(0.008, 0.006, 0.003, x, y - 0.003, z + 0.0015), col, { kind: 'screen' });
    const [uy, uz] = unit(0, 3, '#33373c');
    add(plainBox(iw * 0.3, u * 1.2, 0.004, 0, uy - u * 0.6, uz + 0.002), '#5fc0b0', { kind: 'screen' });
    for (let k = 4, i = 0; k < 14; k += 2, i++) {
      const [y, z] = unit(k, 2, i % 2 ? '#4a4f55' : '#3b4046');
      for (let j = 0; j < 6; j++) add(plainBox(iw * 0.115, u * 1.4, 0.005, iw * (-0.4 + j * 0.125), y - u * 0.7, z + 0.0025), '#24272b');
      led(iw * 0.4, y + u * 0.35, z, '#5fe08a');
      led(iw * 0.44, y + u * 0.35, z, i % 3 ? '#5fe08a' : '#f0a840');
    }
    for (const k of [15, 17]) {
      const [y, z] = unit(k, 1, '#5b6168');
      for (let j = 0; j < 12; j++) add(plainBox(iw * 0.045, u * 0.42, 0.004, iw * (-0.42 + j * 0.06), y - u * 0.2, z + 0.002), BLACK);
      for (let j = 0; j < 4; j++) led(iw * (0.34 + j * 0.035), y, z, '#5fe08a');
    }
    // провода между коммутаторами
    ['#3f7fb0', '#d9a441', '#c8433a', '#5b9a5b'].forEach((col, j) => {
      const x = iw * (-0.36 + j * 0.18);
      const a = y0 + 0.052 + 15.5 * u;
      add(tube([[x, a, zu + 0.004], [x + 0.01, a + u, zu + 0.028], [x + 0.03, a + 2 * u, zu + 0.004]], 0.004, 10, 5), col);
    });
    // стеклянная дверь в раме, ручка с замком
    const dz = d / 2 - 0.01;
    for (const s of PAIR) add(box(0.04, h - y0 - 0.01, 0.018, s * (w / 2 - 0.022), y0 + 0.005, dz, 0.004), c);
    for (const y of [y0 + 0.005, h - 0.045]) add(plainBox(w - 0.086, 0.04, 0.016, 0, y, dz), c);
    add(plainBox(w - 0.086, h - y0 - 0.09, 0.005, 0, y0 + 0.045, dz), null, glass);
    add(box(0.02, 0.14, 0.014, w / 2 - 0.022, h * 0.5, dz + 0.017), METAL, chrome);
    // вентиляторы на крыше
    for (const s of PAIR) {
      add(cylinder(Math.min(0.09, w * 0.16), 0.008, s * w * 0.22, h, -d * 0.1, 22), BLACK);
      add(ring(Math.min(0.06, w * 0.1), 0.004, s * w * 0.22, h + 0.009, -d * 0.1, 'y', 18, 4), METAL);
    }
  },

  // ── Спорт и досуг ──
  foosball(add, w, d, h, c) {
    // короб уже габарита: по бокам торчат ручки штанг
    const bd = d - Math.min(0.42, d * 0.38);
    const bh = Math.min(0.26, h * 0.3);
    const top = h - 0.03;
    const y0 = top - bh;
    const t = 0.035;
    for (const s of PAIR) {
      add(box(w, bh, t, 0, y0, s * (bd / 2 - t / 2), 0.008), c);
      add(box(t, bh, bd - 2 * t, s * (w / 2 - t / 2), y0, 0, 0.008), c);
    }
    add(plainBox(w - 0.03, 0.02, bd - 0.03, 0, y0 + 0.004, 0), darken(c));
    corners(w, bd, 0.06, (x, z) => add(box(0.075, y0 - 0.02, 0.075, x, 0.02, z, 0.01), darken(c)));
    corners(w, bd, 0.06, (x, z) => add(cylinder(0.03, 0.02, x, 0, z, 10), BLACK));
    for (const s of PAIR) add(box(0.03, 0.06, bd - 0.2, s * (w / 2 - 0.06), h * 0.2, 0), darken(c));
    // поле с разметкой
    const fy = y0 + bh * 0.4;
    const fw = w - 2 * t - 0.002;
    const fd = bd - 2 * t - 0.002;
    add(plainBox(fw, 0.012, fd, 0, fy - 0.012, 0), '#2f8a52', { kind: 'lacquer' });
    const line = (lw, ld, x, z) => add(plainBox(lw, 0.003, ld, x, fy + 0.0005, z), WHITE);
    line(0.008, fd - 0.02, 0, 0);
    const spot = new THREE.RingGeometry(fd * 0.14, fd * 0.14 + 0.008, 28, 1);
    spot.rotateX(-Math.PI / 2);
    spot.translate(0, fy + 0.0045, 0);
    add(spot, WHITE);
    for (const s of PAIR) {
      line(0.008, fd * 0.5, s * fw * 0.38, 0);
      for (const e of PAIR) line(fw * 0.12, 0.008, s * (fw * 0.44), e * fd * 0.25);
      add(plainBox(0.006, bh * 0.38, fd * 0.32, s * (fw / 2 - 0.004), fy + 0.004, 0), BLACK); // ворота
      // счёты для голов
      add(rod([s * (w / 2 - 0.05), top + 0.018, -bd * 0.2], [s * (w / 2 - 0.05), top + 0.018, bd * 0.2], 0.003, 6), METAL, chrome);
      for (let i = 0; i < 6; i++) add(plainBox(0.02, 0.02, 0.016, s * (w / 2 - 0.05), top + 0.008, -bd * 0.18 + i * 0.022), s > 0 ? '#c8433a' : '#2f5fa8');
    }
    // восемь штанг: 1-2-3-5-5-3-2-1 игроков двух команд
    const ry = top - bh * 0.22;
    const men = [1, 2, 3, 5, 5, 3, 2, 1];
    const team = [0, 0, 1, 0, 1, 0, 1, 1];
    const manH = ry - fy - 0.012;
    men.forEach((cnt, i) => {
      const x = (-0.5 + (i + 0.5) / 8) * fw;
      const side = team[i] ? -1 : 1;
      const col = team[i] ? '#c8433a' : '#2f5fa8';
      const zEnd = d / 2 - 0.1;
      const zBack = bd / 2 + (d - bd) * 0.18;
      add(zcyl(0.008, zEnd + zBack, x, ry, (side * (zEnd - zBack)) / 2, 8), METAL, chrome);
      add(zcyl(0.017, 0.11, x, ry, side * (d / 2 - 0.055), 10), BLACK);
      for (const e of PAIR) add(zcyl(0.016, 0.012, x, ry, e * (bd / 2 + 0.006), 10), BLACK);
      for (let k = 0; k < cnt; k++) {
        const z = ((k + 0.5) / cnt - 0.5) * fd * (cnt > 3 ? 0.96 : 0.82) + side * 0.012;
        add(plainBox(0.022, manH * 0.7, 0.03, x, fy + 0.012 + manH * 0.42, z), col);
        add(plainBox(0.028, manH * 0.42, 0.022, x, fy + 0.012, z), col);
        add(sphere(0.014, x, ry + manH * 0.24, z, 1, 0), '#e0b896');
      }
    });
    add(sphere(0.017, fw * 0.06, fy + 0.02, fd * 0.1, 1, 1), WHITE);
  },
  dartboard(add, w, d, h, c) {
    // мишень: деревянный щит, чёрный круг, 20 секторов с кольцами удвоения и утроения
    const R = Math.min(w, h) / 2;
    const cy = h / 2;
    const zb = -d / 2;
    const t = Math.min(0.045, d * 0.4);
    add(zcyl(R, t * 0.5, 0, cy, zb + t * 0.25, 48), c);
    add(zcyl(R * 0.95, t * 0.5, 0, cy, zb + t * 0.74, 48), BLACK);
    const z = zb + t * 0.99 + 0.0035;
    const parts = [[0.07, 0.42, 0], [0.42, 0.47, 1], [0.47, 0.71, 0], [0.71, 0.76, 1]];
    for (let i = 0; i < 20; i++) {
      const a0 = (i * Math.PI) / 10 - Math.PI / 20;
      for (const [r0, r1, bonus] of parts) {
        const g = new THREE.RingGeometry(r0 * R, r1 * R, 2, 1, a0, Math.PI / 10);
        g.translate(0, cy, z);
        add(g, bonus ? (i % 2 ? '#2f7d4a' : '#b5322b') : i % 2 ? '#e9dcbc' : '#26282b', { kind: 'fabric' });
      }
      // отметки на месте цифр
      const a = (i * Math.PI) / 10;
      add(place(plainBox(R * 0.05, R * (i % 2 ? 0.05 : 0.08), 0.002, 0, -R * 0.03, 0), Math.sin(a) * R * 0.86, cy + Math.cos(a) * R * 0.86, z, { rz: -a }), WHITE);
    }
    add(zcyl(0.075 * R, 0.003, 0, cy, z + 0.0015, 18), '#2f7d4a', fabric);
    add(zcyl(0.034 * R, 0.003, 0, cy, z + 0.005, 14), '#b5322b', fabric);
    for (const r of [0.42, 0.47, 0.71, 0.76]) add(ring(r * R, 0.0012, 0, cy, z + 0.001, 'z', 40, 3), METAL);
    // три дротика
    const len = d / 2 - z - 0.004;
    for (const [x, y, col] of [[0.02, 0.03, '#b5322b'], [-0.12, 0.44, '#2f5fa8'], [0.3, -0.2, '#d7a23a']]) {
      const p = (q) => [x * R, cy + y * R + len * 0.16 * q, z + 0.004 + len * q];
      add(rod(p(0), p(0.3), 0.0012, 5), METAL, chrome);
      add(rod(p(0.3), p(0.62), 0.0035, 8), METAL, chrome);
      add(rod(p(0.62), p(0.95), 0.0018, 6), col);
      const [fx, fy2, fz] = p(0.86);
      add(plainBox(0.001, 0.026, len * 0.28, fx, fy2 - 0.013, fz), col);
      add(plainBox(0.026, 0.001, len * 0.28, fx, fy2, fz), col);
    }
  },
  yoga_mat(add, w, d, h, c) {
    const H = Math.max(0.008, h);
    const roll = Math.min(0.024, d * 0.03);
    // дальний край не до конца раскатан
    add(plainBox(w, H - 0.004, d - roll, 0, 0, roll / 2), c);
    add(xcyl(roll, w, 0, roll, -d / 2 + roll, 18), c);
    for (const s of PAIR) {
      add(xcyl(roll * 0.72, 0.003, s * (w / 2 + 0.0015), roll, -d / 2 + roll, 14), lighten(c, 0.35));
      add(xcyl(roll * 0.4, 0.003, s * (w / 2 + 0.0045), roll, -d / 2 + roll, 12), darken(c));
    }
    // разметка: рамка, ось и круг в середине
    const tone = lighten(c, 0.4);
    const y = H - 0.003;
    const z0 = -d / 2 + roll * 2 + 0.05;
    const z1 = d / 2 - 0.05;
    const mid = (z0 + z1) / 2;
    for (const s of PAIR) add(plainBox(0.008, 0.003, z1 - z0, s * (w / 2 - 0.05), y, mid), tone);
    for (const z of [z0, z1]) add(plainBox(w - 0.11, 0.003, 0.008, 0, y, z), tone);
    const R = w * 0.22;
    for (const s of PAIR) {
      const len = (z1 - z0) / 2 - R - 0.03;
      add(plainBox(0.008, 0.003, len, 0, y, mid + s * (R + 0.015 + len / 2)), tone);
      add(plainBox(w * 0.2, 0.003, 0.008, s * (R + 0.012 + w * 0.02), y, mid + s * d * 0.26), tone);
    }
    for (const [r0, r1] of [[R - 0.008, R], [R * 0.5, R * 0.5 + 0.008]]) {
      const g = new THREE.RingGeometry(r0, r1, 36, 1);
      g.rotateX(-Math.PI / 2);
      g.translate(0, H, mid);
      add(g, tone);
    }
  },
  elliptical(add, w, d, h, c) {
    // маховик и стойка спереди (+Z), опора сзади
    for (const s of PAIR) add(box(w * 0.9, 0.05, 0.07, 0, 0, s * (d / 2 - 0.05), 0.02), DARK);
    add(box(0.09, 0.06, d - 0.16, 0, 0.03, 0, 0.015), c);
    const R = Math.min(0.26, d * 0.17, h * 0.17);
    const wz = d * 0.27;
    const wy = R + 0.1;
    add(xcyl(R + 0.03, 0.12, 0, wy, wz, 30), c);
    add(xcyl(R * 0.72, 0.132, 0, wy, wz, 26), METAL);
    add(xcyl(R * 0.2, 0.15, 0, wy, wz, 16), DARK);
    // стойка с табло
    const post = h - 0.2;
    const hz = d * 0.36;
    add(rod([0, 0.06, d * 0.42], [0, post, hz], 0.032, 14), c);
    add(slab(0.26, 0.17, 0.035, 0, h - 0.13, hz - 0.03, { rx: -0.35 }), BLACK);
    add(slab(0.21, 0.11, 0.003, 0, h - 0.137, hz - 0.052, { rx: -0.35 }), '#27455e', { kind: 'screen' });
    add(tube([[-0.17, post - 0.1, hz - 0.17], [-0.13, post - 0.12, hz - 0.02], [0, post - 0.12, hz + 0.02], [0.13, post - 0.12, hz - 0.02], [0.17, post - 0.1, hz - 0.17]], 0.014, 20, 7), BLACK);
    // педали на длинных тягах и подвижные рукояти
    const x = Math.min(0.17, w * 0.27);
    const ax = w / 2 - 0.05;
    for (const s of PAIR) {
      const a = s * 0.9;
      const crank = [s * 0.09, wy + Math.sin(a) * R * 0.6, wz - Math.cos(a) * R * 0.6];
      add(rod([s * 0.09, wy, wz], crank, 0.014, 8), METAL);
      const front = [s * x, crank[1] + 0.03, crank[2]];
      const back = [s * x, 0.16, -d * 0.4];
      add(rod(back, front, 0.02, 10), METAL);
      add(xcyl(0.012, Math.abs(x - 0.09) + 0.02, s * (x + 0.09) * 0.5, front[1], front[2], 8), METAL);
      add(xcyl(0.035, 0.04, s * x, 0.12, -d * 0.4, 14), BLACK);
      // площадка для ноги с бортиком
      const q = 0.45;
      const py = back[1] + (front[1] - back[1]) * q + 0.03;
      const pz = back[2] + (front[2] - back[2]) * q;
      add(box(0.14, 0.028, 0.34, s * x, py, pz, 0.01), BLACK);
      for (const e of PAIR) add(plainBox(0.012, 0.03, 0.3, s * x + e * 0.064, py + 0.024, pz), DARK);
      // рукоять: качается на стойке, внизу соединена с тягой
      const piv = [s * ax * 0.86, h * 0.52, hz + 0.03];
      add(xcyl(0.016, ax * 0.86, (s * ax * 0.86) / 2, piv[1], piv[2] - 0.01, 10), METAL);
      add(tube([[s * ax * 0.9, front[1] + 0.02, front[2] + 0.1], piv, [s * ax * 0.94, h * 0.78, hz - 0.1 - s * 0.04], [s * ax, h - 0.06, hz - 0.2 - s * 0.06]], 0.017, 18, 8), c);
      add(rod([s * ax * 0.965, h * 0.85, hz - 0.137 - s * 0.048], [s * ax, h - 0.03, hz - 0.215 - s * 0.064], 0.023, 10), BLACK);
      add(rod([s * x, front[1], front[2]], [s * ax * 0.9, front[1] + 0.02, front[2] + 0.1], 0.014, 8), METAL);
    }
    add(box(w * 0.7, 0.05, 0.05, 0, 0.05, -d * 0.4), DARK);
  },
  guitar_stand(add, w, d, h, c) {
    // акустическая гитара: корпус-«восьмёрка», гриф, струны; чуть отклонена назад
    const H = h - 0.1;
    const bw = Math.min(w * 0.94, H * 0.42);
    const bh = H * 0.48;
    const t = Math.min(0.095, d * 0.26);
    const half = (y) => {
      // полуширина корпуса на высоте y (0…1): низ шире, талия на 0.6, плечи уже
      const cap = Math.sqrt(Math.max(0, 1 - Math.max(0, 0.3 - y) ** 2 / 0.09)) * Math.sqrt(Math.max(0, 1 - Math.max(0, y - 0.82) ** 2 / 0.0324));
      return (bw / 2) * cap * (0.86 + 0.14 * Math.cos((y - 0.3) * 6.5) - 0.17 * Math.exp(-(((y - 0.62) / 0.13) ** 2)));
    };
    const outline = (k) => {
      const pts = [];
      const n = 20;
      for (let i = 0; i <= n; i++) {
        const y = (1 - Math.cos((i / n) * Math.PI)) / 2;
        pts.push([half(y) * k, bh * (0.5 + (y - 0.5) * k)]);
      }
      const shape = new THREE.Shape();
      pts.forEach(([x, y], i) => (i ? shape.lineTo(x, y) : shape.moveTo(x, y)));
      for (let i = n - 1; i > 0; i--) shape.lineTo(-pts[i][0], pts[i][1]);
      return shape;
    };
    const tilt = -0.16;
    const y0 = 0.14 * (h / 1.05);
    const z0 = d * 0.02;
    const put = (g, color, opts) => add(place(g, 0, y0, z0, { rx: tilt }), color, opts);
    const GH = H - y0 + 0.09; // длина гитары
    const body = (k, z, dep) => {
      const g = new THREE.ExtrudeGeometry(outline(k), { depth: dep, bevelEnabled: false, curveSegments: 1 });
      g.deleteAttribute('uv');
      g.translate(0, 0, z);
      return g;
    };
    put(body(1, 0, t), darken(c));
    put(body(0.95, t + 0.0005, 0.003), c);
    const f = t + 0.0035;
    const hole = bh * 0.63;
    put(zcyl(bw * 0.135, 0.003, 0, hole, f + 0.002, 26), '#e3cfa4');
    put(zcyl(bw * 0.11, 0.003, 0, hole, f + 0.0055, 26), BLACK);
    put(box(bw * 0.4, 0.02, 0.012, 0, bh * 0.28, f + 0.006), '#4a3024');
    put(plainBox(bw * 0.24, 0.005, 0.005, 0, bh * 0.29, f + 0.0145), LINEN);
    // гриф с ладами, головка с колками
    const neckTop = GH - 0.15;
    const nz = f + 0.004;
    put(box(0.05, neckTop - bh * 0.92, 0.024, 0, bh * 0.92, f - 0.014, 0.006), '#8a5a3c', { kind: 'wood' });
    put(plainBox(0.056, neckTop - bh * 0.76, 0.007, 0, bh * 0.76, nz + 0.0035), '#33241c');
    const fretLen = neckTop - bh * 0.76;
    for (let i = 1; i < 11; i++) put(plainBox(0.05, 0.0025, 0.003, 0, neckTop - fretLen * (1 - 0.88 ** i) * 1.3, nz + 0.0085), METAL, chrome);
    put(place(box(0.068, 0.15, 0.016, 0, 0, 0, 0.005), 0, neckTop, nz - 0.003, { rx: -0.14 }), '#4a3024');
    for (const s of PAIR) for (let i = 0; i < 3; i++) {
      const y = neckTop + 0.035 + i * 0.042;
      put(xcyl(0.004, 0.024, s * 0.042, y, nz - 0.012 - i * 0.004, 6), METAL, chrome);
      put(plainBox(0.012, 0.016, 0.008, s * 0.056, y - 0.008, nz - 0.012 - i * 0.004), LINEN);
    }
    for (let i = 0; i < 6; i++) {
      const x = -0.0175 + i * 0.007;
      put(plainBox(0.0012, neckTop - bh * 0.29, 0.0012, x, bh * 0.29, f + 0.018), '#d8d2c0', { kind: 'metal' });
    }
    // стойка: тренога, труба и держатели
    const bz = z0 - 0.045;
    const post = [0, h * 0.62, bz - h * 0.085];
    add(rod([0, h * 0.2, bz - 0.01], post, 0.011, 10), BLACK);
    for (const a of [0.55, Math.PI - 0.55, -Math.PI / 2]) {
      add(rod([0, h * 0.24, bz - 0.012], [Math.cos(a) * w * 0.46, 0.014, a < 0 ? -d / 2 + 0.02 : d / 2 - 0.03], 0.009, 8), BLACK);
      add(sphere(0.014, Math.cos(a) * w * 0.46, 0.014, a < 0 ? -d / 2 + 0.02 : d / 2 - 0.03, 1, 1), DARK);
    }
    for (const s of PAIR) {
      add(tube([[0, y0 - 0.025, bz - 0.005], [s * 0.09, y0 - 0.025, bz + 0.01], [s * 0.09, y0 - 0.022, z0 + t + 0.02], [s * 0.09, y0 + 0.03, z0 + t + 0.03]], 0.009, 16, 6), BLACK);
      add(rod([0, post[1] - 0.01, post[2]], [s * 0.045, post[1], post[2] + 0.06], 0.008, 8), BLACK);
    }
  },
  drum_kit(add, w, d, h, c) {
    // барабанщик сидит со стороны −Z, к зрителю (+Z) — большой барабан
    const k = Math.min(w / 1.8, d / 1.5, h / 1.25);
    const stand = (x, z, y, spread = 0.2) => {
      add(cylinder(0.011, y, x, 0, z, 8), METAL, chrome);
      for (let i = 0; i < 3; i++) {
        const a = (i * Math.PI * 2) / 3 + 0.5;
        add(rod([x, 0.24 * k, z], [x + Math.cos(a) * spread * k, 0.008, z + Math.sin(a) * spread * k], 0.008, 6), METAL, chrome);
      }
    };
    const cymbal = (r, x, y, z, turn = {}) => {
      add(place(lathe([[r, 0], [r * 0.3, 0.016], [r * 0.22, 0.02], [r * 0.16, 0.036], [0, 0.042]], 0, 0, 0, 26), x, y, z, turn), '#d0a746', chrome);
      add(cylinder(0.012, 0.03, x, y + 0.036, z, 8), BLACK);
    };
    // большой барабан лежит на боку
    const R = 0.28 * k;
    const bl = 0.4 * k;
    const bz = d / 2 - bl / 2 - 0.02;
    add(zcyl(R, bl, 0, R + 0.02, bz, 32), c);
    for (const s of PAIR) {
      add(zcyl(R - 0.01, 0.006, 0, R + 0.02, bz + s * (bl / 2 + 0.003), 32), WHITE);
      add(ring(R + 0.002, 0.012, 0, R + 0.02, bz + s * (bl / 2 - 0.006), 'z', 32, 5), BLACK);
      add(rod([s * R * 0.92, R * 0.9, bz + bl * 0.2], [s * (R + 0.1 * k), 0.008, bz + bl * 0.36], 0.008, 6), METAL, chrome);
    }
    add(ring(R * 0.42, 0.006, 0, R + 0.02, bz + bl / 2 + 0.004, 'z', 26, 4), c);
    // два тома на большом барабане
    const topY = 2 * R + 0.02;
    for (const s of PAIR) {
      const r = (s < 0 ? 0.14 : 0.16) * k;
      add(rod([0, topY - 0.03, bz - 0.04 * k], [s * 0.18 * k, topY + 0.14 * k, bz - 0.07 * k], 0.011, 8), METAL, chrome);
      drum(add, r, 0.2 * k, s * 0.19 * k, topY + 0.05 * k, bz - 0.1 * k, c, { rx: -0.28, rz: s * 0.1 });
    }
    // малый (слева от барабанщика — по +X), напольный том и стул
    const sx = 0.36 * k;
    const sz = -d / 2 + 0.62 * k;
    stand(sx, sz, 0.44 * k, 0.18);
    for (let i = 0; i < 3; i++) {
      const a = (i * Math.PI * 2) / 3;
      add(rod([sx, 0.44 * k, sz], [sx + Math.cos(a) * 0.15 * k, 0.5 * k, sz + Math.sin(a) * 0.15 * k], 0.007, 6), METAL, chrome);
    }
    drum(add, 0.175 * k, 0.13 * k, sx, 0.5 * k, sz, METAL);
    const fx = -0.44 * k;
    const fz = -d / 2 + 0.58 * k;
    drum(add, 0.2 * k, 0.4 * k, fx, 0.2 * k, fz, c);
    for (let i = 0; i < 3; i++) {
      const a = (i * Math.PI * 2) / 3 + 0.4;
      add(cylinder(0.008, 0.46 * k, fx + Math.cos(a) * 0.216 * k, 0, fz + Math.sin(a) * 0.216 * k, 8), METAL, chrome);
    }
    const tz = -d / 2 + 0.18 * k;
    stand(0, tz, 0.46 * k, 0.17);
    add(cylinder(0.165 * k, 0.07 * k, 0, 0.45 * k, tz, 24, 0.17 * k), BLACK, fabric);
    // хай-хэт, крэш и райд
    const hx = 0.7 * k;
    const hz = -d / 2 + 0.66 * k;
    stand(hx, hz, 0.9 * k, 0.17);
    cymbal(0.17 * k, hx, 0.8 * k, hz);
    add(place(lathe([[0.17 * k, 0], [0.05 * k, -0.014], [0, -0.03]], 0, 0, 0, 24), hx, 0.785 * k, hz), '#d0a746', chrome);
    add(box(0.08 * k, 0.02, 0.24 * k, hx, 0.03, hz - 0.14 * k), DARK);
    stand(0.62 * k, bz - 0.02, 1.14 * k);
    cymbal(0.21 * k, 0.62 * k, 1.14 * k, bz - 0.02, { rx: -0.2, rz: 0.14 });
    stand(-0.6 * k, bz - 0.06, 1.02 * k);
    cymbal(0.25 * k, -0.6 * k, 1.02 * k, bz - 0.06, { rx: -0.2, rz: -0.12 });
    // педаль и палочки на малом барабане
    add(slab(0.09 * k, 0.014, 0.24 * k, 0.02, 0.05, bz - bl / 2 - 0.15 * k, { rx: 0.22 }), METAL, { kind: 'metal' });
    for (const s of PAIR) add(rod([sx - 0.12 * k, 0.65 * k, sz + s * 0.03], [sx + 0.2 * k, 0.65 * k, sz + s * 0.07 - 0.04], 0.006, 6), '#d9b98a');
  },
};
