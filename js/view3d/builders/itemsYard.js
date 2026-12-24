/**
 * Подробные модели: предметы участка (качели, батут, фонтан, велосипед…) и мелкая инженерия
 * (роутер, датчик дыма, счётчик, коллекторы, тепловой насос…).
 * Локальная система — как в itemsLeisure.js: X — ширина, Y — вверх, Z — глубина, «спинка» на −Z.
 * Велосипед и мотоцикл стоят вдоль X, передом к +X — как автомобиль.
 */
import * as THREE from 'three';
import { box as plainBox, cylinder } from '../meshUtils.js';
import { beam } from './railing.js';
import { WOOD, DARK, WHITE, METAL, LINEN, box, cushion, sphere, zcyl, xcyl, lathe, tube, disc, lighten, darken } from './itemParts.js';

const BLACK = '#1e1f22';
const BRASS = '#b8944a';
const RED = '#c23b2e';
const BLUE = '#2f7fd1';
const LEAF = '#5e8f4e';

/** Материал предметов по их основному цвету. */
export const YARD_KIND = {
  garden_swing: 'fabric',
  sunbed: 'fabric',
  sun_umbrella: 'fabric',
  garden_table: 'wood',
  fire_pit: 'metal',
  dog_house: 'wood',
  woodshed: 'wood',
  fountain: 'stone',
  street_lamp: 'metal',
  mailbox: 'metal',
  bicycle: 'lacquer',
  trampoline: 'plastic',
  sandbox: 'wood',
  clothesline: 'metal',
  garden_arch: 'metal',
  compost_bin: 'wood',
  water_tank: 'plastic',
  tap_post: 'wood',
  motorcycle: 'lacquer',
  basketball_hoop: 'metal',
  wifi_router: 'plastic',
  smoke_detector: 'plastic',
  camera: 'plastic',
  intercom: 'plastic',
  internet_socket: 'plastic',
  exhaust_fan: 'plastic',
  led_strip: 'metal',
  water_meter: 'plastic',
  manifold: 'metal',
  pump_station: 'lacquer',
  water_filter: 'plastic',
  thermostat: 'plastic',
  floor_manifold: 'lacquer',
  heat_pump: 'lacquer',
  convector: 'lacquer',
};

const chrome = { kind: 'chrome' };
const wood = { kind: 'wood' };
const fabric = { kind: 'fabric' };
const metal = { kind: 'metal' };
const v = (x, y, z) => ({ x, y, z });
const TAU = Math.PI * 2;

const each4 = (w, d, inset, fn) => {
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) fn(sx * (w / 2 - inset), sz * (d / 2 - inset), sx, sz);
};

/** Круглый пруток от точки к точке [x, y, z]. */
function rod(a, b, r, seg = 8) {
  const A = new THREE.Vector3(...a);
  const dir = new THREE.Vector3(...b).sub(A);
  const L = dir.length();
  if (L < 1e-4) return null;
  const g = new THREE.CylinderGeometry(r, r, L, seg);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()));
  g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
  return g;
}

/**
 * Доска или лист шириной w (по X) и толщиной t, наклонённые в плоскости YZ: от точки a до b [y, z].
 * beam() для таких не годится: широкий брус он разворачивает вокруг оси.
 */
function slab(a, b, w, t, x = 0) {
  const g = plainBox(w, t, Math.hypot(b[0] - a[0], b[1] - a[1]), 0, -t / 2, 0);
  g.rotateX(-Math.atan2(b[0] - a[0], b[1] - a[1]));
  g.translate(x, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
  return g;
}

/** Мягкая плита шириной w (по X), наклонённая в плоскости YZ: от точки a до b [y, z]. */
function slope(a, b, w, t, x = 0) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const g = cushion(w, t, L, 0, -t / 2, 0);
  g.rotateX(-Math.atan2(b[0] - a[0], b[1] - a[1]));
  g.translate(x, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
  return g;
}

/** Кольцо: axis 'z' — колесо, стоящее вдоль X, 'y' — лежит на земле. */
function ring(R, r, x, y, z, axis = 'z', seg = 24, radial = 6, arc = TAU, from = 0) {
  const g = new THREE.TorusGeometry(R, r, radial, seg, arc);
  if (from) g.rotateZ(from);
  if (axis === 'y') g.rotateX(Math.PI / 2);
  if (axis === 'x') g.rotateY(Math.PI / 2);
  g.translate(x, y, z);
  return g;
}

/** Круглую деталь — в овал w×d (для предметов, у которых ширина и глубина разные). */
const oval = (g, kx, kz) => g.scale(kx, 1, kz);

/** Плоский контур [[x, y], …], вытянутый по Z от z0 на толщину t; holes — вырезы. */
function plateXY(pts, t, z0, holes = []) {
  const s = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
  for (const h of holes) s.holes.push(new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x, y))));
  const g = new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: false, steps: 1 });
  g.translate(0, 0, z0);
  return g;
}

/** Контур с полукруглым верхом: низ на y0, прямая часть до y1, дальше дуга. */
function archPts(w, y0, y1, n = 10) {
  const pts = [[-w / 2, y0], [w / 2, y0]];
  for (let i = 0; i <= n; i++) pts.push([(Math.cos((i * Math.PI) / n) * w) / 2, y1 + (Math.sin((i * Math.PI) / n) * w) / 2]);
  return pts;
}

export const YARD = {
  // ── Участок: отдых ──
  garden_swing(add, w, d, h, c) {
    const sx = w / 2 - 0.04;
    const top = h - 0.17;
    for (const s of [-1, 1]) {
      for (const k of [-1, 1]) add(rod([s * sx, 0.02, k * (d / 2 - 0.05)], [s * sx, top, 0], 0.022), DARK, metal);
      add(rod([s * sx, 0.022, -d / 2 + 0.03], [s * sx, 0.022, d / 2 - 0.03], 0.02), DARK, metal);
      add(rod([s * sx, h * 0.3, -d * 0.34], [s * sx, h * 0.3, d * 0.34], 0.014), DARK, metal);
    }
    add(xcyl(0.026, w - 0.06, 0, top, 0, 12), DARK, metal);
    // навес из двух скатов с оборкой
    const cz = d * 0.42;
    const cy = h - 0.13;
    for (const k of [-1, 1]) {
      add(slab([h - 0.02, 0], [cy, k * cz], w, 0.018), c);
      const n = Math.max(6, Math.round(w / 0.2));
      for (let i = 0; i < n; i++) add(plainBox(w / n - 0.004, i % 2 ? 0.09 : 0.11, 0.008, -w / 2 + (w / n) * (i + 0.5), cy - (i % 2 ? 0.09 : 0.11), k * cz), i % 2 ? lighten(c, 0.55) : c, fabric);
      add(xcyl(0.012, w - 0.04, 0, cy - 0.016, k * (cz - 0.02), 8), DARK, metal);
    }
    for (const s of [-1, 1]) for (const k of [-1, 1]) add(rod([s * sx, top, 0], [s * sx, cy - 0.016, k * (cz - 0.02)], 0.01), DARK, metal);
    // диван на подвесах
    const sw = w - 0.36;
    const sd = Math.min(0.52, d * 0.44);
    const sy = Math.min(0.36, h * 0.22);
    add(box(sw, 0.03, sd, 0, sy, 0), DARK, metal);
    const n = Math.max(2, Math.round(sw / 0.6));
    const cw = sw / n;
    for (let i = 0; i < n; i++) {
      const x = -sw / 2 + cw * (i + 0.5);
      add(cushion(cw - 0.012, 0.09, sd - 0.03, x, sy + 0.033, 0.01), c);
      add(slope([sy + 0.12, -sd / 2 + 0.03], [sy + 0.12 + h * 0.25, -sd / 2 - 0.07], cw - 0.012, 0.08, x), c);
    }
    for (const s of [-1, 1]) {
      const x = s * (sw / 2 + 0.03);
      add(box(0.05, 0.03, sd * 0.86, x, sy + 0.26, 0.02), WOOD);
      add(rod([x, sy + 0.01, sd * 0.36], [x, sy + 0.26, sd * 0.4], 0.012), DARK, metal);
      add(rod([x, sy + 0.01, -sd * 0.4], [x, top, 0], 0.009), METAL);
      add(rod([x, sy + 0.01, sd * 0.36], [x, top, 0], 0.009), METAL);
    }
    add(cushion(0.34, 0.3, 0.1, -sw * 0.34, sy + 0.13, -sd / 2 + 0.17), lighten(c, 0.55), fabric);
  },
  sunbed(add, w, d, h, c) {
    // изголовье поднято у −Z, на задних ножках — колёса
    const y = Math.min(0.3, h * 0.36);
    const zp = -d * 0.14; // шарнир спинки
    for (const s of [-1, 1]) {
      add(box(0.045, 0.07, d - 0.06, s * (w / 2 - 0.03), y - 0.07, 0), WOOD);
      add(box(0.05, y - 0.07, 0.05, s * (w / 2 - 0.035), 0, d / 2 - 0.16), WOOD);
      add(box(0.05, y - 0.12, 0.05, s * (w / 2 - 0.035), 0.05, -d / 2 + 0.24), WOOD);
      add(xcyl(0.075, 0.03, s * (w / 2 - 0.08), 0.075, -d / 2 + 0.24, 18), BLACK);
    }
    add(xcyl(0.012, w - 0.12, 0, 0.075, -d / 2 + 0.24, 8), METAL);
    const n = Math.max(5, Math.round((d / 2 - zp) / 0.13));
    const p = (d / 2 - 0.03 - zp) / n;
    for (let i = 0; i < n; i++) add(plainBox(w - 0.09, 0.018, p - 0.025, 0, y - 0.02, zp + p * (i + 0.5)), WOOD);
    const bz = -d / 2 + 0.1;
    const by = h - 0.09;
    for (const s of [-1, 1]) {
      add(slab([y, zp], [by, bz], 0.035, 0.04, s * (w / 2 - 0.09)), WOOD);
      add(slab([y - 0.04, -d / 2 + 0.12], [y + (by - y) * 0.6, zp + (bz - zp) * 0.6], 0.025, 0.025, s * (w / 2 - 0.13)), WOOD);
    }
    for (let i = 0; i < 5; i++) {
      const k = (i + 0.5) / 5;
      add(xcyl(0.014, w - 0.16, 0, y + (by - y) * k, zp + (bz - zp) * k, 6), WOOD);
    }
    // матрас: лежак и спинка, подушка под голову
    const len = d / 2 - 0.04 - zp;
    for (let i = 0; i < 2; i++) add(cushion(w - 0.08, 0.07, len / 2 - 0.008, 0, y + 0.002, zp + 0.02 + (len / 2) * (i + 0.5) - 0.01), c);
    add(slope([y + 0.055, zp - 0.005], [by + 0.045, bz + 0.03], w - 0.08, 0.07), c);
    add(slope([y + (by - y) * 0.7 + 0.11, zp + (bz - zp) * 0.7 + 0.04], [by + 0.09, bz + 0.055], w * 0.6, 0.06), lighten(c, 0.6), fabric);
  },
  sun_umbrella(add, w, d, h, c) {
    // купол из восьми клиньев через один цвет, с оборкой
    const rise = h * 0.2;
    const y0 = h - rise - 0.06;
    const n = 8;
    const at = (a, r, y) => [Math.cos(a) * r * w * 0.5, y, Math.sin(a) * r * d * 0.5];
    for (let i = 0; i < n; i++) {
      const g = new THREE.LatheGeometry(
        [[0, y0 + rise - 0.015], [0.985, y0 + 0.1], [0.985, y0], [1, y0], [1, y0 + 0.11], [0, y0 + rise]].map(([r, y]) => new THREE.Vector2(r, y)),
        1,
        (i * TAU) / n,
        TAU / n,
      ).toNonIndexed();
      oval(g, w / 2, d / 2);
      g.computeVertexNormals();
      add(g, i % 2 ? lighten(c, 0.7) : c, fabric);
      const a = (i * TAU) / n;
      add(rod(at(a, 0.02, y0 + rise - 0.03), at(a, 0.97, y0 + 0.09), 0.007, 6), WOOD);
      add(rod(at(a, 0.02, y0 - 0.12), at(a, 0.5, y0 + rise * 0.5 + 0.03), 0.006, 6), WOOD);
    }
    add(cylinder(0.024, h - 0.09, 0, 0.03, 0, 14), WOOD);
    add(lathe([[0.03, 0], [0.05, 0.02], [0.05, 0.06], [0.03, 0.08]], 0, y0 - 0.17, 0, 14), WOOD);
    add(lathe([[0.02, 0], [0.032, 0.02], [0.02, 0.045], [0, 0.055]], 0, h - 0.055, 0, 12), WOOD);
    // тяжёлое основание
    add(lathe([[0, 0], [0.26, 0], [0.26, 0.045], [0.24, 0.06], [0.06, 0.075], [0.04, 0.09], [0.04, 0.3], [0, 0.3]], 0, 0, 0, 28), '#8d8a84', { kind: 'stone' });
    add(xcyl(0.008, 0.07, 0.05, 0.26, 0, 8), METAL);
  },
  garden_table(add, w, d, h, c) {
    // стол для пикника: скамьи на одной раме со столом
    const tw = d * 0.48;
    const n = 5;
    for (let i = 0; i < n; i++) add(box(w, 0.035, tw / n - 0.01, 0, h - 0.035, -tw / 2 + (tw / n) * (i + 0.5), 0.006), c);
    const sy = h * 0.6;
    const bz = d / 2 - 0.13;
    for (const s of [-1, 1]) for (const k of [-0.065, 0.065]) add(box(w, 0.035, 0.12, 0, sy - 0.035, s * bz + k, 0.006), c);
    const dark = darken(c);
    for (const s of [-1, 1]) {
      const x = s * (w / 2 - w * 0.14);
      add(plainBox(0.045, 0.08, d - 0.06, x, sy - 0.118, 0), dark, wood);
      add(plainBox(0.045, 0.07, tw - 0.06, x, h - 0.108, 0), dark, wood);
      for (const k of [-1, 1]) add(slab([0.035, k * (d * 0.37)], [h - 0.06, k * tw * 0.3], 0.04, 0.085, x + s * 0.045), dark, wood);
      add(beam(v(x - s * 0.03, sy - 0.08, 0), v(x - s * w * 0.2, h - 0.05, 0), 0.07, 0.04), dark, wood);
    }
    // тарелка с яблоками
    add(lathe([[0, 0], [0.07, 0], [0.12, 0.015], [0.118, 0.018], [0.07, 0.005], [0, 0.005]], 0, h + 0.001, 0, 20), WHITE, { kind: 'ceramic' });
    for (const [x, z, col] of [[-0.03, 0.02, '#c23b2e'], [0.035, 0.015, '#8fae3a'], [0, -0.035, '#d9a03a']]) add(sphere(0.021, x, h + 0.027, z, 1, 1), col);
  },
  fire_pit(add, w, d, h, c) {
    const R = 0.5;
    const rim = h * 0.62;
    const y0 = h * 0.2;
    const bowl = lathe([[0, y0], [R * 0.4, y0 + 0.01], [R * 0.75, y0 + (rim - y0) * 0.4], [R * 0.92, rim - 0.02], [R, rim - 0.01], [R, rim], [R * 0.92, rim], [R * 0.7, y0 + (rim - y0) * 0.5], [R * 0.35, y0 + 0.03], [0, y0 + 0.022]], 0, 0, 0, 32);
    add(oval(bowl, w, d), c);
    for (let i = 0; i < 4; i++) {
      const a = (i * TAU) / 4 + TAU / 8;
      add(rod([Math.cos(a) * w * 0.4, 0.01, Math.sin(a) * d * 0.4], [Math.cos(a) * w * 0.27, y0 + (rim - y0) * 0.26, Math.sin(a) * d * 0.27], 0.016), c);
      const b = (i * TAU) / 4;
      if (i % 2 === 0) add(tube([[Math.cos(b) * w * 0.47, rim - 0.02, -0.07], [Math.cos(b) * (w * 0.5 + 0.015), rim + 0.02, 0], [Math.cos(b) * w * 0.47, rim - 0.02, 0.07]], 0.009, 8, 6), c);
    }
    // угли, поленья шалашом, языки огня
    add(oval(disc(R * 0.62, R * 0.62, 0.02, 0, y0 + (rim - y0) * 0.42, 0, 24), w, d), '#3a2622');
    const yl = y0 + (rim - y0) * 0.55;
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4;
      add(sphere(0.03 + (i % 3) * 0.008, Math.cos(a) * w * 0.2, yl - 0.01, Math.sin(a) * d * 0.2, 0.7, 0), i % 2 ? '#e0602a' : '#2b2523');
    }
    for (let i = 0; i < 5; i++) {
      const a = (i * TAU) / 5;
      add(rod([Math.cos(a) * w * 0.27, yl, Math.sin(a) * d * 0.27], [-Math.cos(a) * w * 0.03, h * 0.86, -Math.sin(a) * d * 0.03], Math.min(w, d) * 0.04, 8), i % 2 ? '#6b4a33' : '#7d5a3e', wood);
    }
    const fire = (x, z, r, y1, col, o) => add(lathe([[0, 0], [r * 0.8, (y1 - yl) * 0.12], [r, (y1 - yl) * 0.3], [r * 0.45, (y1 - yl) * 0.7], [0, y1 - yl]], x, yl, z, 10), col, { opacity: o });
    fire(0, 0, w * 0.1, h, '#f0a03a', 0.75);
    fire(w * 0.1, d * 0.06, w * 0.07, h * 0.9, '#ea7a2c', 0.75);
    fire(-w * 0.09, -d * 0.08, w * 0.075, h * 0.93, '#ea7a2c', 0.75);
  },
  fountain(add, w, d, h, c) {
    // чаша-бассейн, колонна, верхняя чаша и струи; единичный радиус → овал w×d
    const kx = w / 2;
    const kz = d / 2;
    const rim = h * 0.28;
    const water = { kind: 'water', opacity: 0.7 };
    add(oval(lathe([[0, 0], [0.96, 0], [0.96, 0.05], [0.9, 0.07], [0.9, rim - 0.08], [1, rim - 0.05], [1, rim], [0.84, rim], [0.84, 0.08], [0, 0.08]], 0, 0, 0, 40), kx, kz), c);
    add(oval(disc(0.838, 0.838, 0.01, 0, rim - 0.09, 0, 40), kx, kz), '#7fc6de', water);
    const yb = h * 0.68;
    add(oval(lathe([[0.2, 0.07], [0.2, rim - 0.05], [0.11, rim], [0.085, h * 0.42], [0.12, h * 0.5], [0.085, h * 0.55], [0.1, yb - 0.08], [0.3, yb - 0.04], [0.44, yb + 0.03], [0.44, yb + 0.055], [0.39, yb + 0.05], [0.2, yb], [0, yb]], 0, 0, 0, 28), kx, kz), c);
    add(oval(disc(0.35, 0.35, 0.008, 0, yb + 0.028, 0, 28), kx, kz), '#7fc6de', water);
    add(oval(lathe([[0.07, 0], [0.05, h * 0.06], [0.09, h * 0.1], [0.04, h * 0.14], [0, h * 0.15]], 0, yb, 0, 18), kx, kz), c);
    add(cylinder(0.012, h * 0.17, 0, h * 0.83, 0, 8, 0.004), '#dff1f7', { kind: 'water', opacity: 0.75 });
    for (let i = 0; i < 10; i++) {
      const a = (i * TAU) / 10;
      const p = (r, y) => [Math.cos(a) * r * kx, y, Math.sin(a) * r * kz];
      add(tube([p(0.425, yb + 0.055), p(0.5, yb + 0.02), p(0.57, yb - h * 0.16), p(0.6, rim - 0.08)], 0.01, 8, 5), '#dff1f7', { kind: 'water', opacity: 0.6 });
      if (i % 2) add(tube([p(0.01, h * 0.96), p(0.12, h * 0.985), p(0.24, h * 0.88), p(0.29, yb + 0.04)], 0.006, 8, 5), '#dff1f7', { kind: 'water', opacity: 0.6 });
    }
  },
  trampoline(add, w, d, h, c) {
    const y = Math.min(0.8, h * 0.31);
    const kx = w / 2 - 0.1;
    const kz = d / 2 - 0.1;
    // полотно, мат по краю, рама
    add(oval(disc(0.84, 0.84, 0.008, 0, y - 0.01, 0, 36), kx, kz), BLACK);
    add(oval(lathe([[0.82, y + 0.003], [1, y - 0.04], [1.02, y - 0.005], [0.98, y + 0.022], [0.84, y + 0.022], [0.82, y + 0.003]], 0, 0, 0, 40), kx, kz), c);
    add(oval(ring(0.985, 0.02 / kx, 0, 0, 0, 'y', 40, 6).scale(1, kx, 1).translate(0, y - 0.062, 0), kx, kz), METAL);
    // сетка на стойках в мягких чехлах
    const n = 8;
    const r = 1;
    const net = new THREE.CylinderGeometry(0.9, 0.9, h - y - 0.09, 40, 1, true);
    net.translate(0, (h + y - 0.03) / 2, 0);
    add(oval(net, kx, kz), BLACK, { opacity: 0.25 });
    add(oval(ring(0.9, 0.012 / kx, 0, 0, 0, 'y', 40, 5).scale(1, kx, 1).translate(0, h - 0.06, 0), kx, kz), c);
    for (let i = 0; i < n; i++) {
      const a = (i * TAU) / n + TAU / 16;
      const x = Math.cos(a) * (kx * r + 0.05);
      const z = Math.sin(a) * (kz * r + 0.05);
      add(cylinder(0.02, h - 0.03, x, 0, z, 8), METAL);
      add(cylinder(0.032, h - y - 0.3, x, y + 0.12, z, 10), i % 2 ? lighten(c, 0.45) : c, fabric);
      add(sphere(0.03, x, h - 0.03, z, 1, 1), c);
      add(rod([x, h - 0.075, z], [Math.cos(a) * kx * 0.9, h - 0.06, Math.sin(a) * kz * 0.9], 0.008, 6), METAL);
    }
    for (let i = 0; i < 4; i++) {
      // W-образные опоры: низ между соседними стойками
      const a0 = (2 * i * TAU) / n + TAU / 16;
      const a1 = a0 + TAU / n;
      const p = (a, q, yy) => [Math.cos(a) * kx * q, yy, Math.sin(a) * kz * q];
      add(rod(p(a0, 1.03, 0.02), p(a1, 1.03, 0.02), 0.02), METAL);
    }
    // лесенка у входа (+Z)
    for (const s of [-1, 1]) add(rod([s * 0.2, 0, d / 2 - 0.02], [s * 0.2, y - 0.03, d / 2 - 0.05], 0.016), METAL);
    for (let i = 1; i <= 3; i++) add(plainBox(0.38, 0.02, 0.05, 0, (y * i) / 3.6, d / 2 - 0.03), METAL);
  },
  sandbox(add, w, d, h, c) {
    const t = 0.05;
    const rows = 2;
    const bh = (h - 0.03) / rows;
    for (const s of [-1, 1]) {
      for (let i = 0; i < rows; i++) {
        add(box(w - 0.06, bh - 0.006, t, 0, i * bh, s * (d / 2 - 0.03 - t / 2), 0.008), i % 2 ? lighten(c, 0.1) : c, wood);
        add(box(t, bh - 0.006, d - 0.06 - 2 * t - 0.006, s * (w / 2 - 0.03 - t / 2), i * bh, 0, 0.008), i % 2 ? c : lighten(c, 0.1), wood);
      }
      // сиденья-полочки по краю
      add(box(w, 0.028, 0.2, 0, h - 0.028, s * (d / 2 - 0.1), 0.008), c);
      add(box(0.2, 0.028, d - 0.41, s * (w / 2 - 0.1), h - 0.028, 0, 0.008), c);
    }
    const sand = '#dcc58f';
    const iw = w - 0.18;
    const id = d - 0.18;
    const ys = h * 0.5;
    add(plainBox(iw, ys, id, 0, 0.003, 0), sand);
    for (const [x, z, r] of [[-0.16, -0.1, 0.24], [0.14, 0.16, 0.2], [0.02, -0.02, 0.28]]) add(oval(sphere(r, 0, 0, 0, 0.35 * h, 2), w, d).translate(x * w, ys, z * d), sand);
    // ведёрко, куличи и совок
    const bx = w * 0.22;
    const bz = -d * 0.2;
    add(lathe([[0, 0], [0.055, 0], [0.07, 0.1], [0.065, 0.1], [0.05, 0.01]], bx, ys + 0.004, bz, 16), RED, { kind: 'plastic' });
    add(tube([[bx - 0.068, ys + 0.1, bz], [bx - 0.05, ys + 0.112, bz + 0.05], [bx + 0.05, ys + 0.112, bz + 0.05], [bx + 0.068, ys + 0.1, bz]], 0.004, 10, 5), WHITE);
    for (const [x, z] of [[0.27, 0.02], [0.2, -0.02]]) add(cylinder(0.055, 0.08, x * w, ys, z * d, 12, 0.042), darken(sand));
    const kx = -w * 0.2;
    const kz = d * 0.22;
    add(rod([kx, ys + 0.03, kz], [kx + 0.14, ys + 0.05, kz - 0.06], 0.009, 6), BLUE);
    add(disc(0.045, 0.035, 0.014, kx - 0.03, ys + 0.015, kz + 0.012, 14), BLUE);
  },
  garden_arch(add, w, d, h, c) {
    // две боковые решётки и свод; вдоль Z проходят насквозь
    const R = w / 2 - 0.05;
    const rise = Math.min(R, h * 0.35);
    const y1 = h - rise - 0.03;
    const at = (t, k = 1) => {
      // t: 0…1 по контуру — левая стойка, свод, правая стойка
      const arc = (Math.PI / 2) * (R + rise) * 0.5 * 2;
      const L = 2 * y1 + arc;
      let s = t * L;
      if (s <= y1) return [-R * k, s];
      s -= y1;
      if (s >= arc) return [R * k, y1 - (s - arc)];
      const a = Math.PI - (s / arc) * Math.PI;
      return [Math.cos(a) * R * k, y1 + Math.sin(a) * rise * k];
    };
    for (const z of [-d / 2 + 0.03, d / 2 - 0.03]) {
      for (const s of [-1, 1]) add(cylinder(0.018, y1, s * R, 0, z, 8), c);
      const g = ring(R, 0.018, 0, 0, 0, 'z', 24, 7, Math.PI);
      g.scale(1, rise / R, 1);
      g.translate(0, y1, z);
      add(g, c);
      for (const s of [-1, 1]) add(disc(0.045, 0.028, 0.01, s * R, 0, z, 12), c);
    }
    const n = 21;
    for (let i = 0; i < n; i++) {
      const [x, y] = at((i + 0.7) / (n + 0.4));
      add(zcyl(0.008, d - 0.06, x, y, 0, 6), c);
    }
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) {
      const a = (y1 / 4) * i + 0.06;
      const b = a + y1 / 4 - 0.04;
      add(rod([s * R, a, -d / 2 + 0.04], [s * R, b, d / 2 - 0.04], 0.006, 6), c);
      add(rod([s * R, a, d / 2 - 0.04], [s * R, b, -d / 2 + 0.04], 0.006, 6), c);
    }
    // плетистая роза: листва и цветы
    for (let i = 0; i < 130; i++) {
      const t = (i + 0.5) / 130;
      const [x, y] = at(t, 1 - 0.012 * (i % 3));
      const r = 0.055 + ((i * 7) % 4) * 0.006;
      const z = Math.sin(i * 2.4) * (d / 2 - 0.07);
      add(sphere(r, x, Math.max(r, y), z, 0.8, 0), i % 3 ? LEAF : '#4f7f42', { kind: 'leaf' });
      if (i % 5 === 2) add(sphere(0.028, x * 0.955, Math.max(0.12, y - 0.01), z + 0.04 * (i % 2 ? 1 : -1), 0.9, 0), i % 2 ? '#d9617f' : '#e89ab0');
    }
  },

  // ── Участок: хозяйство ──
  dog_house(add, w, d, h, c) {
    const bw = w - 0.16;
    const bd = d - 0.16;
    const y0 = 0.05;
    const eave = h * 0.6;
    const k = (h - 0.03 - eave) / (w / 2); // уклон крыши
    const wall = h - 0.055 - (k * bw) / 2;
    const gable = [[-bw / 2, y0], [bw / 2, y0], [bw / 2, wall], [0, h - 0.055], [-bw / 2, wall]];
    const dw = bw * 0.46;
    const door = archPts(dw, y0 + 0.07, y0 + h * 0.3);
    add(plateXY(gable, 0.025, bd / 2 - 0.025, [door]), c);
    add(plateXY(gable, 0.025, -bd / 2), c);
    for (const s of [-1, 1]) {
      const n = 4;
      const bh = (wall - y0) / n;
      for (let i = 0; i < n; i++) add(plainBox(0.025, bh - 0.006, bd - 0.052, s * (bw / 2 - 0.0125), y0 + i * bh, 0), i % 2 ? lighten(c, 0.08) : c, wood);
      add(plainBox(bw * 0.9, 0.05, 0.06, 0, 0, s * bd * 0.36), darken(c), wood);
      // скаты с рядами черепицы
      const roof = '#7c3f34';
      add(beam(v(0, h - 0.018, 0), v(s * (w / 2 - 0.006), eave + 0.012, 0), d - 0.02, 0.022), roof);
      for (let i = 1; i < 5; i++) {
        const x = s * (w / 2 - 0.02) * (i / 4.4);
        add(beam(v(x, h - 0.003 - k * Math.abs(x), 0), v(x + s * 0.03, h - 0.003 - k * (Math.abs(x) + 0.03), 0), d - 0.03, 0.01), darken(roof));
      }
    }
    add(zcyl(0.02, d - 0.01, 0, h - 0.012, 0, 10), '#5e2f27');
    add(plainBox(bw - 0.056, 0.02, bd - 0.056, 0, y0 + 0.003, 0), darken(c), wood);
    add(cushion(bw * 0.8, 0.06, bd * 0.7, 0, y0 + 0.026, 0), '#a8564a', fabric);
    // наличник проёма и табличка-косточка
    const out = archPts(dw + 0.07, y0 + 0.035, y0 + h * 0.3);
    add(plateXY(out, 0.014, bd / 2 + 0.001, [door]), lighten(c, 0.45), wood);
    const yb = h * 0.68;
    add(xcyl(0.016, 0.12, 0, yb, bd / 2 + 0.008, 8), WHITE);
    for (const s of [-1, 1]) for (const q of [-1, 1]) add(sphere(0.02, s * 0.065, yb + q * 0.015, bd / 2 + 0.008, 1, 1), WHITE);
  },
  woodshed(add, w, d, h, c) {
    const y0 = 0.1;
    const front = h - 0.05;
    const back = h - 0.05 - Math.min(0.22, h * 0.12);
    for (const s of [-1, 1]) {
      const x = s * (w / 2 - 0.09);
      add(box(0.07, front - 0.03, 0.07, x, 0, d / 2 - 0.09, 0.006), c);
      add(box(0.07, back - 0.03, 0.07, x, 0, -d / 2 + 0.07, 0.006), c);
      const n = Math.max(5, Math.round((back - y0) / 0.16));
      for (let i = 0; i < n; i++) add(plainBox(0.018, 0.1, d - 0.12, s * (w / 2 - 0.045), y0 + ((back - y0 - 0.12) * i) / (n - 1), -0.01), lighten(c, 0.1), wood);
      add(plainBox(w - 0.2, 0.06, 0.04, 0, y0 - 0.082, s * (d / 2 - 0.13)), darken(c), wood);
    }
    for (let i = 0; i < 5; i++) add(plainBox(w - 0.12, 0.02, (d - 0.12) / 5 - 0.02, 0, y0 - 0.02, -d / 2 + 0.06 + ((d - 0.12) / 5) * (i + 0.5)), c);
    const nb = Math.max(5, Math.round((back - y0) / 0.16));
    for (let i = 0; i < nb; i++) add(plainBox(w - 0.09, 0.1, 0.018, 0, y0 + ((back - y0 - 0.12) * i) / (nb - 1), -d / 2 + 0.022), lighten(c, 0.1), wood);
    // кровля с уклоном назад и рейки
    add(slab([front + 0.022, d / 2 - 0.005], [back + 0.022, -d / 2 + 0.005], w, 0.022), '#5b5f63', metal);
    for (const x of [-w / 2 + 0.09, w / 2 - 0.09]) add(slab([front - 0.018, d / 2 - 0.03], [back - 0.018, -d / 2 + 0.03], 0.05, 0.05, x), c);
    for (let i = 0; i <= 8; i++) add(slab([front + 0.037, d / 2 - 0.012], [back + 0.037, -d / 2 + 0.012], 0.02, 0.01, -w / 2 + 0.02 + ((w - 0.04) * i) / 8), '#6d7276', metal);
    // поленья рядами «в шахмат», торцы светлые
    const iw = w - 0.27;
    const ih = back - y0 - 0.16;
    const p = Math.max(0.12, Math.sqrt((iw * ih) / 130));
    const nx = Math.max(1, Math.floor(iw / p));
    const px = iw / nx;
    const rows = Math.max(1, Math.floor((ih - px) / (px * 0.88)) + 1);
    const bark = ['#6b4f3a', '#7a5b42', '#5d4635'];
    const zf = d / 2 - 0.07;
    for (let r = 0; r < rows; r++) {
      const odd = r % 2;
      for (let i = 0; i < nx - odd; i++) {
        const m = (i * 7 + r * 5) % 6;
        const x = -iw / 2 + px * (i + 0.5 + odd * 0.5);
        const y = y0 + 0.003 + px * (0.5 + r * 0.88);
        const rad = px * (0.43 + m * 0.012);
        const z1 = zf - m * 0.008;
        const z0 = -d / 2 + 0.05;
        const g = new THREE.CylinderGeometry(rad, rad, z1 - z0, 7, 1, true);
        g.rotateX(Math.PI / 2);
        g.rotateZ(m);
        g.translate(x, y, (z0 + z1) / 2);
        add(g, bark[m % 3], wood);
        const cap = new THREE.CircleGeometry(rad, 7);
        cap.rotateZ(m + Math.PI / 2);
        cap.translate(x, y, z1);
        add(cap, m % 2 ? '#d2ae7c' : '#c49b68', wood);
      }
    }
  },
  clothesline(add, w, d, h, c) {
    // две Т-образные стойки, верёвки вдоль X и бельё
    const x = w / 2 - 0.05;
    const y = h - 0.05;
    for (const s of [-1, 1]) {
      add(cylinder(0.026, h - 0.03, s * x, 0, 0, 12), c);
      add(zcyl(0.02, d - 0.02, s * x, h - 0.035, 0, 10), c);
      for (const k of [-1, 1]) add(rod([s * x, h - 0.32, 0], [s * x, h - 0.05, k * d * 0.24], 0.01, 6), c);
      add(cylinder(0.05, 0.025, s * x, 0, 0, 14), darken(c), metal);
    }
    const n = 4;
    const rows = [];
    for (let i = 0; i < n; i++) rows.push(-d / 2 + 0.07 + ((d - 0.14) * i) / (n - 1));
    for (const z of rows) add(xcyl(0.004, w - 0.1, 0, y, z, 5), WHITE);
    // [верёвка, центр по X, ширина, длина, цвет]
    const things = [[0, -0.28, 0.24, 0.62, LINEN], [0, 0.1, 0.16, 0.48, '#9db7c9'], [1, -0.05, 0.22, 0.58, '#d9a9a0'], [2, 0.26, 0.2, 0.5, '#e7d9a8'], [3, 0.3, 0.16, 0.42, '#8fae94'], [3, 0.02, 0.24, 0.6, LINEN]];
    const clip = (px, z) => add(plainBox(0.012, 0.06, 0.018, px, y - 0.035, z), '#c79a5e', wood);
    for (const [r, k, kw, len, col] of things) {
      const lw = kw * w;
      const lh = Math.min(len * 1.3, h * 0.45);
      for (const s of [-1, 1]) add(plainBox(lw, s > 0 ? lh : lh * 0.86, 0.005, k * w, y + 0.003 - (s > 0 ? lh : lh * 0.86), rows[r] + s * 0.008), col, { kind: 'linen' });
      add(plainBox(lw, 0.005, 0.021, k * w, y + 0.005, rows[r]), col, { kind: 'linen' });
      for (const s of [-1, 1]) clip(k * w + s * (lw / 2 - 0.04), rows[r]);
    }
    // футболка
    const tx = -w * 0.3;
    const tz = rows[2];
    const f = 0.27;
    const shirt = [[-f, -0.02], [-f - 0.14, -0.13], [-f - 0.07, -0.23], [-f + 0.03, -0.17], [-f + 0.03, -0.66], [f - 0.03, -0.66], [f - 0.03, -0.17], [f + 0.07, -0.23], [f + 0.14, -0.13], [f, -0.02], [0.1, 0], [0, -0.05], [-0.1, 0]].map(([a, b]) => [tx + a * Math.min(1, w / 3), y + b * Math.min(1, h / 1.9)]);
    add(plateXY([...shirt].reverse(), 0.012, tz - 0.006), '#5f86b0', fabric);
    for (const s of [-1, 1]) clip(tx + s * 0.2 * Math.min(1, w / 3), tz);
  },
  compost_bin(add, w, d, h, c) {
    each4(w, d, 0.035, (x, z) => add(box(0.06, h, 0.06, x, 0, z, 0.006), darken(c), wood));
    const n = 6;
    const p = (h - 0.06) / n;
    for (let i = 0; i < n; i++) {
      const y = 0.03 + i * p;
      const col = i % 2 ? lighten(c, 0.08) : c;
      for (const s of [-1, 1]) add(plainBox(0.022, p - 0.03, d - 0.15, s * (w / 2 - 0.03), y, 0), col, wood);
      add(plainBox(w - 0.15, p - 0.03, 0.022, 0, y, -d / 2 + 0.03), col, wood);
      if (i < n - 1) add(plainBox(w - 0.15, p - 0.03, 0.022, 0, y, d / 2 - 0.03), col, wood);
    }
    // содержимое: тёмный компост горкой, трава и корки
    const top = h * 0.66;
    add(plainBox(w - 0.13, top, d - 0.13, 0, 0.003, 0), '#4a3828');
    add(oval(sphere(0.38, 0, 0, 0, 0.42 * h, 2), w, d).translate(0, top, 0), '#574331');
    const cols = ['#6f9d4f', '#8a6a3c', '#c9803a', '#5d8a45', '#b9a24a'];
    for (let i = 0; i < 26; i++) {
      const a = i * 2.4;
      const r = Math.sqrt(i / 26) * 0.32;
      const y = top + 0.42 * h * Math.sqrt(Math.max(0, 0.1444 - r * r));
      add(sphere(0.022 + (i % 3) * 0.008, Math.cos(a) * r * w, y, Math.sin(a) * r * d, 0.5, 0), cols[i % 5]);
    }
  },
  water_tank(add, w, d, h, c) {
    // сварная подставка, бак с рёбрами, крышка, кран и труба
    const y0 = h * 0.45;
    each4(w, d, 0.07, (x, z) => add(box(0.05, y0 - 0.05, 0.05, x, 0, z, 0.004), DARK, metal));
    for (const s of [-1, 1]) {
      for (const y of [h * 0.13, y0 - 0.05]) {
        add(plainBox(w - 0.19, 0.045, 0.04, 0, y, s * (d / 2 - 0.07)), DARK, metal);
        add(plainBox(0.04, 0.045, d - 0.19, s * (w / 2 - 0.07), y, 0), DARK, metal);
      }
      add(slab([h * 0.17, -d / 2 + 0.1], [y0 - 0.07, d / 2 - 0.1], 0.02, 0.02, s * (w / 2 - 0.07)), DARK, metal);
    }
    for (let i = 0; i < 6; i++) add(plainBox(w - 0.06, 0.028, (d - 0.06) / 6 - 0.02, 0, y0 - 0.002, -d / 2 + 0.03 + ((d - 0.06) / 6) * (i + 0.5)), WOOD);
    const yb = y0 + 0.029;
    const th = h - yb;
    const pr = [[0, 0], [0.9, 0], [0.95, th * 0.03]];
    for (let i = 0; i < 4; i++) {
      const a = th * (0.08 + i * 0.17);
      pr.push([0.95, a], [0.99, a + th * 0.02], [0.99, a + th * 0.06], [0.95, a + th * 0.08]);
    }
    pr.push([0.95, th * 0.74], [0.86, th * 0.83], [0.42, th * 0.92], [0.4, th * 0.92]);
    add(oval(lathe(pr, 0, yb, 0, 32), w / 2, d / 2), c);
    add(oval(lathe([[0.41, 0], [0.41, th * 0.06], [0.36, th * 0.08], [0, th * 0.08]], 0, yb + th * 0.915, 0, 24), w / 2, d / 2), darken(c), { kind: 'plastic' });
    const zf = d / 2;
    add(zcyl(0.02, 0.08, 0, yb + 0.07, zf - 0.05, 12), BRASS, metal);
    add(rod([0, yb + 0.07, zf - 0.02], [0, h * 0.2, zf - 0.02], 0.014), METAL);
    add(box(0.09, 0.016, 0.02, 0.02, yb + 0.092, zf - 0.02), RED);
    add(tube([[0, h * 0.21, zf - 0.02], [0, h * 0.19, zf - 0.01], [0, h * 0.17, zf + 0.008]], 0.013, 6, 8), BRASS, metal);
  },
  tap_post(add, w, d, h, c) {
    // каменный поддон с решёткой, стойка, кран вперёд и бухта шланга
    add(box(w, 0.05, d, 0, 0, 0, 0.012), '#8d8a84', { kind: 'stone' });
    const pz = -d / 2 + 0.07;
    for (let i = 0; i < 5; i++) add(plainBox(w * 0.6, 0.006, 0.012, 0, 0.0505, d * 0.02 + i * d * 0.09), DARK);
    add(box(0.09, h - 0.09, 0.09, 0, 0.05, pz, 0.008), c);
    add(box(0.12, 0.025, 0.12, 0, h - 0.04, pz, 0.006), darken(c), wood);
    add(plainBox(0.05, 0.015, 0.05, 0, h - 0.015, pz), darken(c), wood);
    const y = h * 0.8;
    const z = pz + 0.046;
    add(zcyl(0.028, 0.012, 0, y, z + 0.005, 16), BRASS, chrome);
    add(tube([[0, y, z], [0, y + 0.003, z + 0.07], [0, y - 0.015, z + 0.105], [0, y - 0.06, z + 0.11]], 0.013, 14, 10), BRASS, chrome);
    add(cylinder(0.009, 0.045, 0, y + 0.005, z + 0.05, 10), BRASS, chrome);
    add(box(0.075, 0.012, 0.016, 0, y + 0.05, z + 0.05), RED);
    const hy = h * 0.42;
    const R = Math.min(0.12, w * 0.4);
    add(zcyl(0.014, 0.1, 0, hy + R - 0.024, z + 0.045, 10), METAL);
    for (let i = 0; i < 3; i++) add(ring(R - i * 0.006, 0.011, 0, hy - i * 0.004, z + 0.02 + i * 0.024, 'z', 24, 6), '#3f8a4f', { kind: 'plastic' });
    add(tube([[R * 0.9, hy - 0.03, z + 0.07], [R * 0.8, hy - R * 1.2, z + 0.08], [R * 0.6, hy - R * 1.6, z + 0.07]], 0.011, 10, 6), '#3f8a4f', { kind: 'plastic' });
    add(rod([R * 0.6, hy - R * 1.6, z + 0.07], [R * 0.52, hy - R * 1.9, z + 0.068], 0.015), '#e0a030');
  },
  street_lamp(add, w, d, h, c) {
    const r = Math.min(w, d) / 2;
    const y1 = h * 0.835; // низ фонаря
    add(lathe([[0, 0], [r * 0.8, 0], [r * 0.8, 0.04], [r * 0.5, 0.07], [r * 0.42, 0.22], [r * 0.5, 0.24], [r * 0.3, 0.3], [r * 0.2, 0.36], [r * 0.16, y1 - 0.12], [r * 0.3, y1 - 0.09], [r * 0.2, y1 - 0.06], [r * 0.5, y1], [0, y1]], 0, 0, 0, 20), c);
    // гранёный плафон в рамке под колпаком
    const y2 = h * 0.94;
    add(cylinder(r * 0.52, y2 - y1 - 0.006, 0, y1 + 0.003, 0, 6, r * 0.8), null, { glow: true });
    for (let i = 0; i < 6; i++) {
      const a = (i * TAU) / 6;
      add(rod([Math.sin(a) * r * 0.55, y1, Math.cos(a) * r * 0.55], [Math.sin(a) * r * 0.84, y2, Math.cos(a) * r * 0.84], 0.007, 6), c);
    }
    add(cylinder(r * 0.58, 0.014, 0, y1 - 0.004, 0, 6), c);
    add(cylinder(r, 0.014, 0, y2, 0, 6), c);
    add(cylinder(r * 0.92, h * 0.04, 0, y2 + 0.014, 0, 6, r * 0.25), c);
    add(sphere(0.02, 0, h - 0.018, 0, 1, 1), c);
    // перекладина под фонарём
    add(xcyl(0.009, r * 1.5, 0, y1 - 0.17, 0, 8), c);
    for (const s of [-1, 1]) add(sphere(0.014, s * r * 0.76, y1 - 0.17, 0, 1, 1), c);
  },
  mailbox(add, w, d, h, c) {
    const bw = w - 0.05;
    const bh = Math.min(0.26, h * 0.22);
    const y = h - bh;
    const straight = y + bh - bw / 2;
    add(box(0.09, y - 0.034, 0.09, 0, 0.004, 0, 0.008), WOOD);
    add(plainBox(bw * 0.8, 0.028, d * 0.8, 0, y - 0.031, 0), WOOD);
    add(slab([y - 0.22, 0.045], [y - 0.035, d * 0.32], 0.05, 0.05), WOOD);
    add(box(0.16, 0.05, 0.16, 0, 0, 0, 0.01), '#8d8a84', { kind: 'stone' });
    // ящик со скруглённым верхом, дверца спереди (+Z), флажок сбоку
    add(plateXY(archPts(bw - 0.012, y, straight - 0.003, 14), d - 0.05, -d / 2 + 0.015), c);
    add(plateXY(archPts(bw, y - 0.002, straight, 14), 0.014, d / 2 - 0.034), lighten(c, 0.15), metal);
    add(plateXY(archPts(bw, y - 0.002, straight, 14), 0.014, -d / 2 + 0.001), lighten(c, 0.15), metal);
    add(box(0.05, 0.018, 0.018, 0, y + bh * 0.72, d / 2 - 0.013), METAL, chrome);
    add(plainBox(bw * 0.6, 0.012, 0.004, 0, y + bh * 0.45, d / 2 - 0.018), BLACK);
    const fx = bw / 2 + 0.004;
    add(plainBox(0.008, bh * 0.75, 0.018, fx, y + bh * 0.3, d * 0.1), RED);
    add(plainBox(0.008, 0.05, 0.08, fx, y + bh * 1.02 - 0.05, d * 0.1 - 0.05), RED);
  },

  // ── Участок: спорт и техника ──
  bicycle(add, w, d, h, c) {
    const R = Math.min(h * 0.32, w * 0.19);
    const xr = -w / 2 + R;
    const xf = w / 2 - R;
    const tire = { kind: 'plastic' };
    for (const x of [xr, xf]) {
      add(ring(R - 0.018, 0.018, x, R, 0, 'z', 30, 6), BLACK, tire);
      add(ring(R - 0.042, 0.009, x, R, 0, 'z', 30, 5), METAL, chrome);
      add(zcyl(0.02, 0.07, x, R, 0, 10), METAL, chrome);
      for (let i = 0; i < 14; i++) {
        const a = (i * TAU) / 14;
        const s = i % 2 ? 0.018 : -0.018;
        add(beam(v(x + Math.cos(a) * 0.018, R + Math.sin(a) * 0.018, s), v(x + Math.cos(a) * (R - 0.05), R + Math.sin(a) * (R - 0.05), 0), 0.003, 0.003), METAL);
      }
      // крыло
      add(ring(R + 0.016, 0.012, x, R, 0, 'z', 14, 5, Math.PI * 0.72, x === xf ? Math.PI * 0.32 : Math.PI * 0.18), darken(c), metal);
    }
    const bb = [-w * 0.045, R * 0.84, 0]; // каретка
    const st = [-w * 0.135, h * 0.76, 0]; // верх подседельной трубы
    const hd = [xf - R * 0.72, h * 0.8, 0]; // рулевой стакан
    const hb = [xf - R * 0.6, h * 0.68, 0];
    add(rod(bb, st, 0.017), c);
    add(rod(bb, hb, 0.02), c);
    add(rod([st[0] + 0.01, st[1] - 0.05, 0], [hd[0], hd[1] - 0.03, 0], 0.017), c);
    add(rod(hd, hb, 0.023), c);
    for (const s of [-1, 1]) {
      add(rod([bb[0], bb[1], s * 0.015], [xr, R, s * 0.045], 0.01, 6), c);
      add(rod([st[0], st[1] - 0.05, s * 0.012], [xr, R, s * 0.045], 0.009, 6), c);
      add(rod([hb[0], hb[1], s * 0.03], [xf, R, s * 0.045], 0.012, 6), c);
      // шатуны и педали
      add(rod([bb[0], bb[1], s * 0.06], [bb[0] + s * 0.13, bb[1] - s * 0.08, s * 0.07], 0.009, 6), METAL, chrome);
      add(box(0.09, 0.02, 0.07, bb[0] + s * 0.13, bb[1] - s * 0.08 - 0.01, s * 0.11), BLACK);
    }
    add(plainBox(0.03, 0.02, 0.07, hb[0], hb[1] - 0.01, 0), c);
    // цепь и звёзды с правой стороны (+Z)
    add(zcyl(0.085, 0.006, bb[0], bb[1], 0.045, 22), METAL, chrome);
    add(zcyl(0.04, 0.012, xr, R, 0.052, 14), METAL, chrome);
    add(rod([bb[0], bb[1] + 0.083, 0.045], [xr, R + 0.038, 0.052], 0.005, 5), DARK);
    add(rod([bb[0], bb[1] - 0.083, 0.045], [xr, R - 0.038, 0.052], 0.005, 5), DARK);
    // седло и руль
    const sx = st[0] - 0.02;
    add(rod(st, [sx, h * 0.9, 0], 0.012), METAL, chrome);
    add(cushion(0.16, 0.055, Math.min(0.16, d * 0.28), sx - 0.05, h * 0.9, 0), BLACK, fabric);
    add(cushion(0.17, 0.045, 0.065, sx + 0.07, h * 0.9 + 0.006, 0), BLACK, fabric);
    const hy = h - 0.02;
    add(rod(hd, [hd[0] - 0.02, hy - 0.05, 0], 0.013), METAL, chrome);
    const hz = d / 2 - 0.02;
    add(tube([[hd[0] - 0.13, hy, -hz], [hd[0] - 0.05, hy, -hz * 0.6], [hd[0] - 0.02, hy - 0.05, 0], [hd[0] - 0.05, hy, hz * 0.6], [hd[0] - 0.13, hy, hz]], 0.011, 24, 8), METAL, chrome);
    for (const s of [-1, 1]) add(rod([hd[0] - 0.07, hy, s * hz * 0.7], [hd[0] - 0.13, hy, s * hz], 0.017, 10), BLACK);
    // фара, багажник и подножка
    add(xcyl(0.03, 0.04, hd[0] + 0.05, hd[1] - 0.01, 0, 12), '#f4efd8', { kind: 'ceramic' });
    const ry = R * 2 + 0.065;
    add(plainBox(0.34, 0.012, 0.12, xr + 0.02, ry, 0), DARK, metal);
    for (const s of [-1, 1]) add(rod([xr - 0.08, ry, s * 0.055], [xr, R, s * 0.052], 0.006, 6), DARK, metal);
    add(rod([bb[0] - 0.06, bb[1] - 0.02, 0.03], [bb[0] - 0.1, 0.008, d * 0.26], 0.009, 6), METAL);
  },
  motorcycle(add, w, d, h, c) {
    const R = Math.min(h * 0.28, w * 0.155);
    const xr = -w / 2 + R + 0.04;
    const xf = w / 2 - R - 0.03;
    for (const [x, t] of [[xr, 0.065], [xf, 0.052]]) {
      add(ring(R - t, t, x, R, 0, 'z', 26, 8), BLACK, { kind: 'plastic' });
      add(ring(R - t * 1.9, 0.014, x, R, 0, 'z', 24, 5), METAL, chrome);
      for (let i = 0; i < 5; i++) {
        const a = (i * TAU) / 5 + 0.3;
        add(beam(v(x, R, 0), v(x + Math.cos(a) * (R - t * 1.8), R + Math.sin(a) * (R - t * 1.8), 0), 0.03, 0.03), METAL);
      }
      add(zcyl(0.045, 0.13, x, R, 0, 14), METAL);
      add(zcyl(R * 0.45, 0.006, x, R, 0.078, 20), '#8f959b', metal);
    }
    // передняя вилка, крыло, фара
    const top = [xf - R * 1.05, h * 0.83];
    for (const s of [-1, 1]) {
      add(rod([xf, R, s * 0.095], [top[0], top[1], s * 0.095], 0.022, 10), METAL, chrome);
      add(rod([xf - 0.02, R + 0.04, s * 0.095], [xf - (xf - top[0]) * 0.45, R + (top[1] - R) * 0.45, s * 0.095], 0.031, 10), DARK, metal);
    }
    for (const k of [0.72, 0.97]) add(box(0.09, 0.03, 0.25, xf + (top[0] - xf) * k, R + (top[1] - R) * k, 0), DARK, metal);
    const fender = (x, len, from, wide) => {
      const g = ring(R + 0.02, 0.05, 0, 0, 0, 'z', 12, 6, len, from);
      g.scale(1, 1, wide);
      return g.translate(x, R, 0);
    };
    add(fender(xf, Math.PI * 0.55, Math.PI * 0.28, 1.35), c);
    add(fender(xr, Math.PI * 0.6, Math.PI * 0.32, 1.7), c);
    const lx = top[0] + 0.12;
    const ly = h * 0.76;
    add(xcyl(0.085, 0.12, lx, ly, 0, 18), DARK, metal);
    add(xcyl(0.076, 0.012, lx + 0.064, ly, 0, 18), '#f4efd8', { kind: 'ceramic' });
    // руль, зеркала, приборы
    const hz = d / 2 - 0.02;
    const hy = h * 0.9;
    add(tube([[top[0] - 0.2, hy, -hz], [top[0] - 0.08, hy + 0.01, -hz * 0.6], [top[0] - 0.01, top[1] + 0.02, 0], [top[0] - 0.08, hy + 0.01, hz * 0.6], [top[0] - 0.2, hy, hz]], 0.014, 24, 8), METAL, chrome);
    for (const s of [-1, 1]) {
      add(rod([top[0] - 0.12, hy + 0.004, s * hz * 0.75], [top[0] - 0.2, hy, s * hz], 0.021, 10), BLACK);
      add(rod([top[0] - 0.09, hy, s * hz * 0.64], [top[0] - 0.06, h - 0.05, s * hz * 0.72], 0.006, 6), DARK);
      add(xcyl(0.045, 0.016, top[0] - 0.06, h - 0.045, s * hz * 0.72, 14), DARK);
      // подножки и задние амортизаторы
      add(zcyl(0.014, 0.14, -w * 0.02, R * 0.85, s * 0.23, 8), BLACK);
      add(rod([xr, R, s * 0.12], [xr + 0.16, h * 0.6, s * 0.12], 0.026, 10), METAL, chrome);
      add(rod([xr, R, s * 0.09], [-w * 0.03, R * 0.95, s * 0.1], 0.02, 8), DARK, metal);
    }
    add(zcyl(0.045, 0.03, top[0] - 0.03, top[1] + 0.06, 0, 14), DARK);
    // рама, двигатель с рёбрами цилиндров
    add(rod([top[0], top[1] - 0.06, 0], [xf - R * 1.55, R * 0.8, 0], 0.024), DARK, metal);
    add(rod([top[0], top[1] - 0.06, 0], [xr + 0.2, h * 0.6, 0], 0.024), DARK, metal);
    const ex = w * 0.055;
    add(box(w * 0.2, h * 0.2, 0.24, ex - 0.03, R * 0.55, 0, 0.03), '#8a8f95', metal);
    add(zcyl(h * 0.085, 0.3, ex - 0.09, R * 0.55 + h * 0.1, 0, 20), METAL);
    add(zcyl(h * 0.055, 0.29, ex + 0.08, R * 0.55 + h * 0.09, 0, 18), METAL);
    for (let i = 0; i < 6; i++) add(plainBox(0.16 - (i % 2) * 0.02, 0.012, 0.19, ex + 0.02, R * 0.55 + h * 0.2 + 0.004 + i * h * 0.022, 0), i % 2 ? DARK : '#8a8f95', metal);
    // бак, сиденье, хвост
    const tank = new THREE.SphereGeometry(0.5, 18, 10);
    tank.scale(w * 0.25, h * 0.21, Math.min(0.32, d * 0.42));
    tank.translate(w * 0.075, h * 0.69, 0);
    add(tank, c);
    add(cylinder(0.028, 0.014, w * 0.085, h * 0.79, 0, 14), METAL, chrome);
    const seat = h * 0.69;
    add(cushion(w * 0.17, 0.08, Math.min(0.29, d * 0.36), -w * 0.105, seat - 0.08, 0), BLACK, fabric);
    add(cushion(w * 0.13, 0.08, Math.min(0.23, d * 0.3), -w * 0.245, seat - 0.035, 0), BLACK, fabric);
    add(box(w * 0.24, 0.06, 0.17, -w * 0.17, seat - 0.143, 0, 0.02), c);
    add(box(0.03, 0.045, 0.12, -w * 0.325, seat - 0.02, 0), RED, { kind: 'ceramic' });
    add(plainBox(0.006, 0.11, 0.17, xr - R * 0.72, R * 2 - 0.02, 0), WHITE);
    // выхлоп справа, боковая подножка слева
    const ez = 0.19;
    add(tube([[ex + 0.1, R * 0.55 + h * 0.24, 0.08], [ex + 0.17, R + 0.08, 0.14], [ex + 0.08, R * 0.5, ez], [-w * 0.08, R * 0.5, ez]], 0.022, 18, 8), METAL, chrome);
    add(rod([-w * 0.08, R * 0.5, ez], [xr - R * 0.2, R * 0.72, ez], 0.045, 14), METAL, chrome);
    add(rod([-w * 0.02, R * 0.6, -0.1], [-w * 0.05, 0.012, -d * 0.32], 0.013, 6), DARK, metal);
  },
  basketball_hoop(add, w, d, h, c) {
    // тумба-противовес сзади, стойка, щит и кольцо с сеткой
    const bd = Math.min(0.75, d * 0.5);
    const bw = Math.min(0.9, w * 0.75);
    const zb = -d / 2 + bd / 2;
    add(box(bw, 0.16, bd, 0, 0.03, zb, 0.05), DARK);
    for (const s of [-1, 1]) add(xcyl(0.05, 0.04, s * bw * 0.32, 0.05, -d / 2 + bd - 0.05, 14), BLACK);
    const pz = -d / 2 + bd * 0.45;
    const bh = Math.min(0.8, h * 0.21);
    const yb = h - bh;
    const zs = d / 2 - 0.64; // щит
    add(box(0.09, yb + bh * 0.3 - 0.1, 0.09, 0, 0.1, pz, 0.01), c);
    for (const s of [-1, 1]) add(rod([s * bw * 0.4, 0.17, zb + bd * 0.35], [s * 0.03, h * 0.26, pz], 0.016), c);
    for (const y of [yb + bh * 0.22, yb + bh * 0.62]) for (const s of [-1, 1]) add(rod([s * 0.055, y - bh * 0.3, pz], [s * 0.055, y, zs - 0.03], 0.018), c);
    add(plainBox(0.2, bh * 0.6, 0.02, 0, yb + bh * 0.12, zs - 0.032), DARK, metal);
    add(box(w, bh, 0.03, 0, yb, zs, 0.006), WHITE);
    const zf = zs + 0.0175;
    for (const s of [-1, 1]) {
      add(plainBox(w, 0.035, 0.003, 0, s < 0 ? yb : h - 0.035, zf), RED);
      add(plainBox(0.035, bh - 0.076, 0.003, s * (w / 2 - 0.0175), yb + 0.038, zf), RED);
      add(plainBox(0.03, bh * 0.42, 0.003, s * 0.27, yb + bh * 0.2, zf), RED);
      add(plainBox(0.51, 0.03, 0.003, 0, yb + bh * (s < 0 ? 0.2 : 0.62) - 0.001 * s, zf + 0.004), RED);
    }
    const R = 0.225;
    const yr = yb + bh * 0.17;
    const zc = d / 2 - R - 0.02;
    add(ring(R, 0.011, 0, yr, zc, 'y', 28, 7), '#e0662a', metal);
    add(box(0.16, 0.11, 0.02, 0, yr - 0.08, zs + 0.026), '#e0662a', metal);
    for (const s of [-1, 1]) add(rod([s * 0.06, yr - 0.02, zs + 0.03], [s * 0.1, yr, zc - R * 0.9], 0.009, 6), '#e0662a', metal);
    const lv = [[R, 0], [R * 0.86, 0.13], [R * 0.68, 0.27], [R * 0.6, 0.4]];
    const m = 12;
    for (let k = 0; k < 3; k++) for (let i = 0; i < m; i++) {
      const p = (j, l) => v(Math.sin((j * TAU) / m) * lv[l][0], yr - 0.008 - lv[l][1], zc + Math.cos((j * TAU) / m) * lv[l][0]);
      const o = k % 2 ? 0.5 : 0;
      add(beam(p(i + o, k), p(i + o + 0.5, k + 1), 0.005, 0.005), WHITE);
      add(beam(p(i + o, k), p(i + o - 0.5, k + 1), 0.005, 0.005), WHITE);
    }
  },

  // ── Инженерия: электрика ──
  wifi_router(add, w, d, h, c) {
    const bh = h * 0.46;
    add(box(w, bh, d * 0.62, 0, 0, -d / 2 + d * 0.33, 0.012), c);
    add(plainBox(w * 0.9, bh * 0.16, 0.003, 0, bh * 0.68, -d / 2 + d * 0.64 + 0.002), DARK);
    for (let i = 0; i < 5; i++) add(plainBox(0.006, 0.006, 0.003, -w * 0.2 + i * w * 0.1, bh * 0.3, -d / 2 + d * 0.64 + 0.002), i === 4 ? '#e0a030' : '#43c26a');
    for (const k of [-0.42, -0.14, 0.14, 0.42]) {
      add(xcyl(0.007, 0.016, k * w, bh, -d / 2 + d * 0.3, 10), c);
      add(box(0.014, h - bh, 0.008, k * w, bh + 0.002, -d / 2 + d * 0.3), c);
    }
  },
  smoke_detector(add, w, d, h, c) {
    // низ — выпуклая крышка, верх — основание под потолком
    const kx = w / 2;
    const kz = d / 2;
    add(oval(lathe([[0, 0], [0.42, 0], [0.62, h * 0.14], [0.66, h * 0.3], [0, h * 0.3]], 0, 0, 0, 28), kx, kz), c);
    add(oval(cylinder(0.6, h * 0.22, 0, h * 0.28, 0, 24), kx, kz), DARK);
    for (let i = 0; i < 12; i++) {
      const a = (i * TAU) / 12;
      add(plainBox(0.005, h * 0.21, 0.005, Math.cos(a) * kx * 0.64, h * 0.29, Math.sin(a) * kz * 0.64), c);
    }
    add(oval(lathe([[0.62, h * 0.49], [0.9, h * 0.56], [1, h * 0.72], [1, h], [0, h]], 0, 0, 0, 28), kx, kz), c);
    add(sphere(0.004, kx * 0.24, 0.0005, 0, 0.7, 1), RED);
    add(oval(cylinder(0.14, 0.003, 0, -0.002, 0, 14), kx, kz), lighten(c, 0.5), { kind: 'plastic' });
  },
  camera(add, w, d, h, c) {
    // кронштейн на стене и корпус-«пуля», чуть наклонённый вниз
    const r = Math.min(w * 0.42, h * 0.3);
    add(zcyl(Math.min(w / 2, h * 0.4), 0.014, 0, h * 0.42, -d / 2 + 0.007, 20), c);
    add(rod([0, h * 0.42, -d / 2 + 0.01], [0, h * 0.42, -d * 0.2], 0.01), c);
    add(sphere(0.017, 0, h * 0.42, -d * 0.2, 1, 1), DARK);
    add(rod([0, h * 0.42, -d * 0.2], [0, h * 0.62, -d * 0.12], 0.01), c);
    const a = [0, h * 0.68, -d * 0.22];
    const b = [0, h * 0.54, d * 0.42];
    const at = (k) => [0, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
    add(rod(a, b, r, 20), c);
    add(rod(at(0.995), at(1.03), r * 0.88, 20), BLACK);
    add(rod(at(1.02), at(1.06), r * 0.42, 16), '#27455e', { kind: 'screen' });
    for (let i = 0; i < 6; i++) add(sphere(0.003, Math.cos((i * TAU) / 6) * r * 0.65, at(1.03)[1] + Math.sin((i * TAU) / 6) * r * 0.65, at(1.03)[2] + 0.001, 1, 0), RED);
    // козырёк
    add(slab([a[1] + r + 0.005, a[2]], [b[1] + r + 0.005, d / 2 - 0.002], r * 1.7, 0.005), c);
  },
  intercom(add, w, d, h, c) {
    add(box(w, h, d * 0.7, 0, 0, -d * 0.15, 0.008), c);
    const z = d * 0.2;
    add(plainBox(w * 0.84, h * 0.5, 0.003, 0, h * 0.42, z + 0.0015), BLACK);
    add(plainBox(w * 0.76, h * 0.43, 0.002, 0, h * 0.455, z + 0.0055), '#4d7f9c', { kind: 'screen' });
    for (const s of [-1, 1]) add(zcyl(Math.min(w * 0.11, h * 0.08), 0.008, s * w * 0.22, h * 0.28, z + 0.004, 18), s < 0 ? '#3fa35a' : RED);
    for (let i = 0; i < 5; i++) add(plainBox(w * 0.3, 0.003, 0.002, 0, h * 0.05 + i * 0.006, z + 0.001), DARK);
    add(zcyl(0.005, 0.004, 0, h * 0.95, z + 0.002, 12), BLACK);
  },
  internet_socket(add, w, d, h, c) {
    add(box(w, h, d * 0.4, 0, 0, -d * 0.3, 0.005), c);
    add(box(w * 0.7, h * 0.7, d * 0.12, 0, h * 0.15, -d * 0.04), lighten(c, 0.3), { kind: 'plastic' });
    const z = d * 0.02;
    // гнездо сети и круглое гнездо антенны
    add(plainBox(w * 0.2, h * 0.17, 0.003, -w * 0.17, h * 0.42, z + 0.003), BLACK);
    add(plainBox(w * 0.1, h * 0.05, 0.003, -w * 0.17, h * 0.372, z + 0.003), BLACK);
    add(zcyl(w * 0.1, 0.012, w * 0.17, h * 0.5, z + 0.005, 16), METAL, chrome);
    add(zcyl(w * 0.05, 0.004, w * 0.17, h * 0.5, z + 0.012, 12), BLACK);
    add(plainBox(w * 0.3, h * 0.035, 0.002, 0, h * 0.24, z + 0.003), BLUE);
  },
  exhaust_fan(add, w, d, h, c) {
    const R = Math.min(w, h) * 0.42;
    const cy = h / 2;
    add(box(w, h, d * 0.24, 0, 0, -d / 2 + d * 0.12, 0.008), c);
    // раструб, тёмная глубина, лопасти, решётка
    const g = lathe([[R * 1.1, 0], [R * 1.08, d * 0.5], [R, d * 0.62], [R * 0.94, d * 0.56], [R * 0.94, 0.004]], 0, 0, 0, 28);
    g.rotateX(Math.PI / 2);
    g.translate(0, cy, -d / 2 + d * 0.2);
    add(g, c);
    add(zcyl(R * 0.94, 0.004, 0, cy, -d / 2 + d * 0.28, 28), BLACK);
    for (let i = 0; i < 6; i++) {
      const b = plainBox(R * 0.62, R * 0.4, 0.004, R * 0.54, -R * 0.2, 0);
      b.rotateX(0.5);
      b.rotateZ((i * TAU) / 6);
      b.translate(0, cy, -d / 2 + d * 0.5);
      add(b, '#d9dcdf', { kind: 'plastic' });
    }
    add(zcyl(R * 0.26, d * 0.26, 0, cy, -d / 2 + d * 0.5, 16), c);
    for (let i = -3; i <= 3; i++) {
      const y = (i / 3.8) * R;
      add(plainBox(2 * Math.sqrt(R * R - y * y) * 0.96, 0.004, 0.005, 0, cy + y - 0.002, -d / 2 + d * 0.8), c);
    }
    add(plainBox(0.004, R * 1.9, 0.004, 0, cy - R * 0.95, -d / 2 + d * 0.87), c);
  },
  led_strip(add, w, d, h, c) {
    // алюминиевый профиль и светящийся рассеиватель вперёд и вниз
    add(plainBox(w, h * 0.28, d, 0, h * 0.72, 0), c);
    add(plainBox(w, h * 0.7, d * 0.22, 0, 0, -d * 0.39), c);
    add(slab([h * 0.08, -d * 0.22], [h * 0.66, d * 0.42], w - 0.012, h * 0.16), null, { glow: true });
    for (const s of [-1, 1]) add(plainBox(0.005, h * 0.98, d * 0.98, s * (w / 2 - 0.002), h * 0.008, 0), lighten(c, 0.3), metal);
  },

  // ── Инженерия: вода ──
  water_meter(add, w, d, h, c) {
    const y = h * 0.34;
    const r = Math.min(h * 0.13, d * 0.16);
    add(xcyl(r, w, 0, y, 0, 14), METAL, chrome);
    for (const s of [-1, 1]) add(xcyl(r * 1.55, w * 0.13, s * w * 0.32, y, 0, 6), BRASS, metal);
    const R = Math.min(d / 2, w * 0.24);
    add(lathe([[0, 0], [R * 0.6, 0], [R * 0.86, h * 0.15], [R * 0.86, h * 0.55], [0, h * 0.55]], 0, 0.002, 0, 24), BRASS, metal);
    // счётный механизм лицом вверх, с откинутой крышкой
    add(cylinder(R, h * 0.24, 0, h * 0.56, 0, 28), c);
    add(cylinder(R * 0.88, 0.003, 0, h * 0.8 + 0.001, 0, 28), WHITE);
    add(plainBox(R * 1.1, 0.002, R * 0.32, 0, h * 0.8 + 0.006, -R * 0.18), BLACK);
    for (let i = 0; i < 5; i++) add(plainBox(R * 0.13, 0.0015, R * 0.2, (i - 2) * R * 0.2, h * 0.8 + 0.0105, -R * 0.18), i > 2 ? RED : WHITE);
    add(cylinder(R * 0.18, 0.002, R * 0.2, h * 0.8 + 0.006, R * 0.42, 14), RED);
    const lid = cylinder(R * 0.92, 0.005, 0, 0, R * 0.92, 24);
    lid.rotateX(-1.2);
    lid.scale(1, (h * 0.18) / (R * 1.72), 0.3);
    lid.translate(0, h * 0.81, -R * 0.88);
    add(lid, c);
  },
  manifold(add, w, d, h, c) {
    // две гребёнки: холодная и горячая, с вентилями и отводами вниз
    const z = 0;
    const r = Math.min(0.018, d * 0.16);
    for (const s of [-1, 1]) add(box(0.025, h * 0.86, 0.02, s * w * 0.36, h * 0.1, -d / 2 + 0.01), METAL);
    for (const [y, col, zz] of [[h * 0.8, RED, -d * 0.08], [h * 0.48, BLUE, d * 0.1]]) {
      add(xcyl(r, w * 0.86, w * 0.03, y, zz, 14), c);
      add(xcyl(r * 1.25, 0.03, w / 2 - 0.028, y, zz, 6), BRASS, metal);
      // входной кран с рычагом
      add(xcyl(r * 1.45, 0.05, -w / 2 + 0.05, y, zz, 14), BRASS, metal);
      add(xcyl(r, 0.03, -w / 2 + 0.015, y, zz, 12), METAL);
      add(cylinder(0.007, r + 0.022, -w / 2 + 0.05, y + r * 0.6, zz, 8), METAL);
      add(plainBox(0.085, 0.007, 0.016, -w / 2 + 0.072, y + r * 1.6 + 0.02, zz), col);
      for (const s of [-1, 1]) add(plainBox(0.02, 0.012, zz + d / 2 - 0.02, s * w * 0.36, y - r - 0.012, (zz - d / 2 + 0.02) / 2), METAL);
      const n = Math.max(3, Math.round(w / 0.1));
      for (let i = 0; i < n; i++) {
        const x = -w / 2 + 0.13 + ((w - 0.2) * i) / (n - 1) - (col === RED ? 0.0 : 0.016);
        add(zcyl(0.013, d * 0.26, x, y, zz + r + d * 0.08, 12), col);
        add(cylinder(0.011, 0.045, x, y - r - 0.04, zz, 6), BRASS, metal);
        add(cylinder(0.008, y - r - 0.04, x, 0, zz, 8), col, { kind: 'plastic' });
      }
    }
    add(zcyl(0.022, 0.016, w / 2 - 0.028, h * 0.8 + r + 0.036, z, 16), WHITE);
    add(cylinder(0.006, 0.02, w / 2 - 0.028, h * 0.8 + r * 0.9, -d * 0.08, 8), BRASS, metal);
  },
  pump_station(add, w, d, h, c) {
    // лежачий бак на лапах, сверху насос с мотором, реле и манометр
    const R = Math.min(d / 2 - 0.005, h * 0.29);
    const cy = R + h * 0.07;
    const L = w - 0.03;
    const body = lathe([[0, 0], [R * 0.6, L * 0.03], [R * 0.9, L * 0.1], [R, L * 0.2], [R, L * 0.8], [R * 0.9, L * 0.9], [R * 0.6, L * 0.97], [0, L]], 0, 0, 0, 28);
    body.rotateZ(-Math.PI / 2);
    body.translate(-L / 2 + 0.012, cy, 0);
    add(body, c);
    add(ring(R + 0.001, 0.005, 0.012, cy, 0, 'x', 28, 5), darken(c), { kind: 'lacquer' });
    for (const s of [-1, 1]) {
      add(box(0.035, cy * 0.7, d * 0.62, s * L * 0.27, 0.008, 0), DARK, metal);
      add(plainBox(0.06, 0.008, d * 0.74, s * L * 0.27, 0, 0), DARK, metal);
    }
    const y1 = cy + R;
    add(box(w * 0.62, 0.012, d * 0.5, -w * 0.02, y1 + 0.004, 0), DARK, metal);
    for (const s of [-1, 1]) add(plainBox(0.02, 0.03, d * 0.42, s * w * 0.2, y1 - 0.022, 0), DARK, metal);
    const mr = (h - y1) * 0.34;
    const my = y1 + 0.022 + mr;
    // мотор с рёбрами, кожух вентилятора, голова насоса
    add(xcyl(mr, w * 0.3, -w * 0.09, my, 0, 20), '#6d7276', metal);
    for (let i = 0; i < 7; i++) add(xcyl(mr * 1.1, 0.006, -w * 0.21 + i * w * 0.04, my, 0, 18), '#7d8287', metal);
    add(xcyl(mr * 1.14, w * 0.07, -w * 0.28, my, 0, 20), DARK);
    add(xcyl(mr * 1.18, w * 0.12, w * 0.13, my, 0, 22), METAL, chrome);
    add(xcyl(mr * 0.8, w * 0.1, w * 0.23, my, 0, 18), METAL, chrome);
    add(box(w * 0.14, mr * 0.5, d * 0.24, -w * 0.08, my + mr + 0.002, 0), BLACK);
    // вход спереди-сбоку, выход вверх, манометр и реле
    add(xcyl(0.02, w * 0.12, w * 0.33, my, 0, 12), BRASS, metal);
    add(xcyl(0.028, 0.025, w * 0.39, my, 0, 6), BRASS, metal);
    const hx = w * 0.13;
    const yo = my + mr * 1.12;
    add(cylinder(0.017, h - yo - 0.004, hx, yo, 0, 12), BRASS, metal);
    add(cylinder(0.024, 0.02, hx, h - 0.03, 0, 6), BRASS, metal);
    const yg = yo + (h - yo) * 0.5;
    add(zcyl(0.007, 0.05, hx, yg, 0.035, 8), BRASS, metal);
    add(zcyl(0.034, 0.02, hx, yg, 0.068, 20), DARK);
    add(zcyl(0.029, 0.003, hx, yg, 0.081, 20), WHITE);
    add(beam(v(hx, yg - 0.004, 0.085), v(hx + 0.014, yg + 0.016, 0.085), 0.002, 0.003), RED);
    add(xcyl(0.007, 0.05, hx + 0.035, yg, 0, 8), BRASS, metal);
    add(box(0.07, Math.min(0.06, (h - y1) * 0.26), 0.06, hx + 0.09, yg - Math.min(0.06, (h - y1) * 0.26) / 2, 0), BLACK);
    // гибкая подводка от насоса к баку
    add(tube([[w * 0.13, my - mr * 0.6, mr * 1.05], [w * 0.28, my - mr * 0.9, d * 0.36], [w * 0.45, cy + R * 0.85, d * 0.32], [w * 0.495, cy + R * 0.35, d * 0.14], [w * 0.49, cy, 0]], 0.012, 24, 8), '#aeb4ba', chrome);
    add(xcyl(0.03, 0.02, L / 2 + 0.012, cy, 0, 16), METAL, chrome);
  },
  water_filter(add, w, d, h, c) {
    const n = Math.max(1, Math.round(w / 0.13));
    const p = w / n;
    const r = Math.min(p * 0.44, d * 0.42);
    const zc = d / 2 - r - 0.004;
    add(plainBox(w, h * 0.2, 0.008, 0, h * 0.78, -d / 2 + 0.004), METAL);
    add(plainBox(w, 0.008, zc + d / 2 - 0.01, 0, h * 0.985, (zc - d / 2) / 2 + 0.005), METAL);
    for (let i = 0; i < n; i++) {
      const x = -w / 2 + p * (i + 0.5);
      add(cylinder(r, h * 0.17, x, h * 0.8, zc, 24), BLACK);
      add(cylinder(r * 1.02, h * 0.035, x, h * 0.765, zc, 12), DARK);
      // прозрачная колба и картридж внутри
      add(cylinder(r * 0.5, h * 0.64, x, h * 0.1, zc, 16), [LINEN, '#8d7a62', '#4b4f55'][i % 3], fabric);
      add(lathe([[0, 0], [r * 0.55, 0], [r * 0.82, h * 0.05], [r * 0.9, h * 0.76]], x, 0.002, zc, 24), c, { opacity: 0.45, kind: 'ceramic' });
      add(cylinder(0.008, 0.012, x, h * 0.968, zc, 10), RED);
      if (i) add(xcyl(0.012, p - r * 1.9, x - p / 2, h * 0.88, zc, 10), BRASS, metal);
    }
    for (const s of [-1, 1]) add(xcyl(0.012, (p / 2 - r) + 0.012, s * (w / 2 - (p / 2 - r) / 2), h * 0.88, zc, 10), BRASS, metal);
  },

  // ── Инженерия: отопление ──
  thermostat(add, w, d, h, c) {
    add(box(w, h, d * 0.62, 0, 0, -d * 0.19, 0.008), c);
    const z = d * 0.12;
    add(plainBox(w * 0.78, h * 0.5, 0.002, 0, h * 0.38, z + 0.002), BLACK);
    // цифры «22» и кнопки
    const seg = (x, y, sw, sh) => add(plainBox(sw, sh, 0.0015, x, y, z + 0.006), '#7fe0d0');
    const s = w * 0.13;
    const t = w * 0.028;
    for (const k of [-1, 1]) {
      const x = k * w * 0.13;
      const y = h * 0.48;
      for (const j of [0, 1, 2]) seg(x, y + j * s, s, t);
      seg(x + s / 2 - t / 2, y + s + t, t, s - t);
      seg(x - s / 2 + t / 2, y + t, t, s - t);
    }
    for (const k of [-1, 1]) add(zcyl(w * 0.075, d * 0.14, k * w * 0.22, h * 0.19, z + d * 0.07, 16), k < 0 ? BLUE : RED);
    add(zcyl(w * 0.03, d * 0.08, 0, h * 0.19, z + d * 0.04, 12), '#43c26a');
  },
  floor_manifold(add, w, d, h, c) {
    // открытый шкаф: рамка, гребёнки подачи и обратки, расходомеры, петли вниз
    const f = 0.045;
    add(plainBox(w - 0.01, h - 0.01, 0.006, 0, 0.005, -d / 2 + 0.004), lighten(c, 0.2), { kind: 'lacquer' });
    for (const s of [-1, 1]) {
      add(plainBox(0.012, h - 0.024, d - 0.02, s * (w / 2 - 0.012), 0.012, -0.002), c);
      add(plainBox(w - 0.036, 0.012, d - 0.02, 0, s < 0 ? 0.008 : h - 0.02, -0.002), c);
      add(box(f, h, 0.01, s * (w / 2 - f / 2), 0, d / 2 - 0.006), c);
      add(box(w - 2 * f - 0.002, f, 0.01, 0, s < 0 ? 0 : h - f, d / 2 - 0.006), c);
    }
    const zc = 0;
    const r = 0.016;
    const n = Math.max(3, Math.round((w - 0.26) / 0.075));
    const x0 = -w / 2 + 0.17;
    const px = (w - 0.27) / (n - 1);
    for (const s of [-1, 1]) add(plainBox(0.022, h * 0.5, 0.012, s > 0 ? w / 2 - 0.075 : x0 - 0.035, h * 0.36, -d / 2 + 0.014), METAL);
    for (const [y, col] of [[h * 0.72, RED], [h * 0.46, BLUE]]) {
      add(xcyl(r, w - 0.15, 0.012, y, zc, 14), BRASS, metal);
      add(xcyl(r * 1.4, 0.04, -w / 2 + 0.085, y, zc, 12), METAL);
      add(cylinder(0.006, 0.026, -w / 2 + 0.085, y + r, zc, 8), METAL);
      add(plainBox(0.07, 0.007, 0.014, -w / 2 + 0.1, y + r + 0.026, zc), col);
      add(zcyl(0.018, 0.012, w / 2 - 0.085, y + 0.042, zc, 16), WHITE);
      add(cylinder(0.006, 0.02, w / 2 - 0.085, y + r * 0.8, zc, 8), BRASS, metal);
      for (let i = 0; i < n; i++) {
        const x = x0 + px * i;
        const k = col === RED ? 0.011 : -0.011;
        const z = col === RED ? 0.026 : -0.012;
        if (col === RED) {
          add(cylinder(0.009, 0.045, x, y + r * 0.8, zc, 10), '#cfe3ea', { opacity: 0.6, kind: 'ceramic' });
          add(cylinder(0.011, 0.01, x, y + r * 0.8 + 0.045, zc, 10), RED);
        } else {
          add(cylinder(0.015, 0.03, x, y + r * 0.8, zc, 14), WHITE);
        }
        add(cylinder(0.011, 0.026, x + k, y - r - 0.02, col === RED ? 0.012 : -0.004, 6), BRASS, metal);
        add(tube([[x + k, y - r - 0.018, col === RED ? 0.012 : -0.004], [x + k, y - r - 0.05, z], [x + k, y * 0.45, z], [x + k, 0.02, z]], 0.008, 8, 7), col === RED ? '#d98a7e' : '#8fb6dc', { kind: 'plastic' });
      }
    }
  },
  heat_pump(add, w, d, h, c) {
    // наружный блок: вентилятор за решёткой лицом к +Z, рёбра теплообменника сзади
    const y0 = 0.07;
    const bd = d - 0.07;
    const bh = h - y0;
    for (const s of [-1, 1]) {
      add(box(0.07, 0.045, d, s * w * 0.32, 0, 0, 0.008), DARK);
      add(plainBox(0.09, 0.024, bd * 0.9, s * w * 0.32, y0 - 0.024, 0), METAL);
    }
    add(box(w, bh - 0.024, bd, 0, y0, 0, 0.018), c);
    add(box(w + 0.01, 0.022, bd + 0.012, 0, h - 0.022, 0, 0.008), lighten(c, 0.3), { kind: 'lacquer' });
    const zf = bd / 2;
    const cy = y0 + bh * 0.5;
    const R = Math.min(bh * 0.44, w * 0.34);
    const cx = -w / 2 + R + w * 0.05;
    add(zcyl(R, 0.006, cx, cy, zf + 0.001, 36), '#2a2d31', { kind: 'plastic' });
    for (let i = 0; i < 3; i++) {
      const b = plainBox(R * 0.72, R * 0.42, 0.003, R * 0.5, -R * 0.21, 0);
      b.rotateZ((i * TAU) / 3 + 0.5);
      b.translate(cx, cy, zf + 0.0085);
      add(b, '#5d6369', { kind: 'plastic' });
    }
    add(zcyl(R * 0.2, 0.014, cx, cy, zf + 0.01, 18), DARK);
    for (let i = 1; i <= 7; i++) add(ring((R * i) / 7, 0.003, cx, cy, zf + 0.024, 'z', 30, 4), DARK, metal);
    for (let i = 0; i < 8; i++) {
      const a = (i * TAU) / 8;
      add(beam(v(cx, cy, zf + 0.029), v(cx + Math.cos(a) * R, cy + Math.sin(a) * R, zf + 0.029), 0.004, 0.006), DARK, metal);
    }
    add(ring(R + 0.004, 0.012, cx, cy, zf + 0.006, 'z', 36, 6), lighten(c, 0.2), { kind: 'lacquer' });
    // сервисная панель справа: шов, жалюзи, табличка
    const sx = cx + R + 0.03;
    const sw = w / 2 - sx;
    add(plainBox(0.004, bh - 0.06, 0.002, sx, y0 + 0.015, zf + 0.003), DARK);
    for (let i = 0; i < 6; i++) add(plainBox(sw * 0.7, 0.007, 0.003, sx + sw * 0.5, y0 + bh * 0.16 + i * 0.022, zf + 0.003), DARK);
    add(plainBox(sw * 0.6, bh * 0.05, 0.003, sx + sw * 0.5, y0 + bh * 0.82, zf + 0.002), BLUE);
    const m = 22;
    for (let i = 0; i < m; i++) add(plainBox(0.004, bh * 0.84, 0.008, -w * 0.45 + (w * 0.8 * i) / (m - 1), y0 + bh * 0.07, -zf - 0.003), METAL);
    // вентили и трубки в изоляции справа
    for (const [k, r] of [[0.02, 0.011], [-0.05, 0.016]]) {
      add(xcyl(0.013, 0.02, w / 2 + 0.004, y0 + bh * 0.2, k, 10), BRASS, metal);
      add(tube([[w / 2 + 0.008, y0 + bh * 0.2, k], [w / 2 + 0.011, y0 + bh * 0.16, k], [w / 2 + 0.011, 0.05, k], [w / 2 + 0.011, 0.018, k]], r, 10, 8), '#e4e2dc', { kind: 'plastic' });
    }
  },
  convector(add, w, d, h, c) {
    const y0 = h * 0.24;
    const bh = h - y0;
    for (const s of [-1, 1]) {
      add(cylinder(0.012, y0 + 0.02, s * w * 0.38, 0.006, 0, 10), METAL);
      add(box(0.05, 0.008, d * 0.86, s * w * 0.38, 0, 0), METAL);
    }
    // кожух, в котором снизу и сверху видны щели и рёбра
    for (const s of [-1, 1]) add(box(w, bh, 0.012, 0, y0, s * (d / 2 - 0.006), 0.004), c);
    for (const s of [-1, 1]) add(plainBox(0.012, bh - 0.004, d - 0.026, s * (w / 2 - 0.007), y0 + 0.002, 0), c);
    const n = Math.max(10, Math.min(70, Math.round(w / 0.03)));
    for (let i = 0; i < n; i++) add(plainBox(0.004, 0.008, d - 0.03, -w / 2 + 0.03 + ((w - 0.06) * i) / (n - 1), h - 0.01, 0), darken(c), { kind: 'lacquer' });
    add(plainBox(w - 0.03, 0.006, d - 0.03, 0, h - 0.03, 0), BLACK);
    for (let i = 0; i < n; i++) add(plainBox(0.002, bh * 0.4, d * 0.7, -w / 2 + 0.05 + ((w - 0.1) * i) / (n - 1), y0 + 0.006, 0), METAL);
    for (const k of [-1, 1]) add(xcyl(0.01, w - 0.03, 0, y0 + bh * 0.2, k * d * 0.18, 10), '#b8744a', metal);
    // линия штампа, термоголовка и подводка
    add(plainBox(w - 0.06, 0.004, 0.002, 0, y0 + bh * 0.78, d / 2 + 0.001), darken(c), { kind: 'lacquer' });
    const tx = w / 2 - 0.05;
    add(zcyl(0.017, 0.022, tx, y0 + bh * 0.5, d / 2 + 0.012, 16), WHITE);
    for (const k of [-0.025, 0.025]) add(cylinder(0.009, y0 + 0.01, tx - 0.03 + k, 0, 0, 10), METAL, chrome);
  },
};
