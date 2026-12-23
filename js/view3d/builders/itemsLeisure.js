/**
 * Подробные модели: спорт и досуг, кабинет, сауна и джакузи.
 * Локальная система — как в itemsInterior.js: X — ширина, Y — вверх, Z — глубина, «спинка» на −Z.
 */
import * as THREE from 'three';
import { box as plainBox, cylinder } from '../meshUtils.js';
import { beam } from './railing.js';
import { WOOD, DARK, WHITE, METAL, box, cushion, sphere, zcyl, xcyl, lathe, tube, disc, lighten, darken } from './itemParts.js';

const BLACK = '#1e1f22';
const SCREEN = '#0b0d10';
const CLOTH = '#1f7a4d';

/** Материал предметов по их основному цвету. */
export const LEISURE_KIND = {
  jacuzzi: 'ceramic',
  sauna_bench: 'wood',
  sauna_stove: 'metal',
  executive_desk: 'wood',
  meeting_table: 'wood',
  file_cabinet: 'metal',
  printer_stand: 'plastic',
  safe: 'metal',
  whiteboard: 'metal',
  billiard: 'wood',
  ping_pong: 'lacquer',
  exercise_bike: 'metal',
  weight_bench: 'fabric',
  dumbbell_rack: 'metal',
  punching_bag: 'fabric',
  wall_bars: 'wood',
};

const chrome = { kind: 'chrome' };
const each4 = (w, d, inset, fn) => {
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) fn(sx * (w / 2 - inset), sz * (d / 2 - inset), sx, sz);
};
const v = (x, y, z) => ({ x, y, z });

/** Диск штанги или гантели вдоль оси X. */
const plate = (add, r, t, x, y, z, color = BLACK) => add(xcyl(r, t, x, y, z, 20), color);

export const LEISURE = {
  billiard(add, w, d, h, c) {
    const rail = 0.13;
    const bed = h - 0.05;
    add(box(w, 0.2, d, 0, h - 0.24, 0, 0.02), c);
    add(plainBox(w - 2 * rail + 0.02, 0.012, d - 2 * rail + 0.02, 0, bed, 0), CLOTH, { kind: 'fabric' });
    // борта: деревянный верх и сукно с внутренней стороны, разрывы у луз
    const pocket = 0.075;
    for (const s of [-1, 1]) {
      for (const half of [-1, 1]) {
        const len = w / 2 - rail - pocket * 1.4;
        add(box(len, 0.055, rail - 0.03, half * (w / 4 - 0.01), h - 0.045, s * (d / 2 - rail / 2 + 0.015), 0.01), lighten(c, 0.12));
        add(plainBox(len, 0.035, 0.045, half * (w / 4 - 0.01), bed + 0.006, s * (d / 2 - rail - 0.005)), darken(CLOTH), { kind: 'fabric' });
      }
      const dl = d - 2 * rail - pocket * 1.6;
      add(box(rail - 0.03, 0.055, dl, s * (w / 2 - rail / 2 + 0.015), h - 0.045, 0, 0.01), lighten(c, 0.12));
      add(plainBox(0.045, 0.035, dl, s * (w / 2 - rail - 0.005), bed + 0.006, 0), darken(CLOTH), { kind: 'fabric' });
    }
    const holes = [];
    each4(w, d, rail - 0.01, (x, z) => holes.push([x, z]));
    for (const s of [-1, 1]) holes.push([0, s * (d / 2 - rail + 0.035)]);
    for (const [x, z] of holes) {
      add(cylinder(pocket, 0.012, x, bed + 0.004, z, 18), BLACK);
      add(cylinder(pocket * 0.8, 0.12, x, bed - 0.2, z, 12), '#5a4334', { kind: 'fabric' });
    }
    each4(w * 0.88, d * 0.82, 0.08, (x, z) => add(lathe([[0.045, 0], [0.06, 0.06], [0.05, 0.12], [0.075, h - 0.34], [0.085, h - 0.22]], x, 0, z, 18), c));
    // пирамида шаров, биток и кий
    const r = 0.03;
    const cols = ['#d7b23a', '#2f5fa8', '#b5322b', '#5a3a86', '#d26a2a', '#2f7d4a', '#7a2230', '#1b1b1d', '#d7b23a', '#2f5fa8'];
    let k = 0;
    for (let row = 0; row < 4; row++) for (let i = 0; i <= row; i++) add(sphere(r, w * 0.2 + row * r * 1.75, bed + 0.012 + r, (i - row / 2) * r * 2.05, 1, 1), cols[k++ % cols.length], { kind: 'ceramic' });
    add(sphere(r, -w * 0.24, bed + 0.012 + r, 0.04, 1, 1), '#f7f4ea', { kind: 'ceramic' });
    add(beam(v(-w * 0.3, h + 0.02, 0.1), v(-w * 0.02, h + 0.02, d * 0.42), 0.016, 0.016), '#c9a06a');
  },
  ping_pong(add, w, d, h, c) {
    const t = 0.025;
    for (const s of [-1, 1]) add(box(w / 2 - 0.006, t, d, (s * w) / 4, h - t, 0), c);
    const line = (lw, ld, x, z) => add(plainBox(lw, 0.002, ld, x, h, z), WHITE);
    for (const s of [-1, 1]) {
      line(w, 0.02, 0, s * (d / 2 - 0.01));
      line(0.02, d - 0.04, s * (w / 2 - 0.01), 0);
    }
    line(w - 0.04, 0.006, 0, 0);
    // сетка на стойках
    add(plainBox(0.006, 0.15, d + 0.04, 0, h + 0.002, 0), '#2b3036', { opacity: 0.55 });
    add(plainBox(0.01, 0.014, d + 0.04, 0, h + 0.146, 0), WHITE);
    for (const s of [-1, 1]) add(box(0.02, 0.19, 0.02, 0, h - 0.03, s * (d / 2 + 0.01)), DARK);
    for (const s of [-1, 1]) {
      for (const sz of [-1, 1]) {
        add(box(0.04, h - t, 0.04, s * w * 0.36, 0, sz * d * 0.36), DARK);
        add(beam(v(s * w * 0.36, 0.25, sz * d * 0.36), v(s * w * 0.1, h - 0.05, sz * d * 0.36), 0.025, 0.025), DARK);
      }
      add(box(0.03, 0.03, d * 0.72, s * w * 0.36, 0.14, 0), DARK);
    }
    // ракетки и мяч
    for (const [x, z, col] of [[-w * 0.32, 0.25, '#b5322b'], [w * 0.3, -0.3, '#23272c']]) {
      add(disc(0.078, 0.085, 0.012, x, h + 0.002, z, 20), col);
      add(box(0.03, 0.02, 0.1, x, h + 0.001, z + 0.13), WOOD);
    }
    add(sphere(0.02, w * 0.12, h + 0.022, 0.1, 1, 1), WHITE);
  },
  exercise_bike(add, w, d, h, c) {
    for (const s of [-1, 1]) add(box(w, 0.05, 0.07, 0, 0, s * (d / 2 - 0.05), 0.02), DARK);
    add(beam(v(0, 0.06, -d / 2 + 0.08), v(0, 0.1, d / 2 - 0.08), 0.06, 0.06), c);
    // маховик в кожухе, педали
    add(xcyl(0.24, 0.1, 0, 0.34, d * 0.16, 28), c);
    add(xcyl(0.17, 0.112, 0, 0.34, d * 0.16, 24), METAL);
    for (const s of [-1, 1]) {
      const px = s * 0.1;
      add(beam(v(px, 0.32, -0.02), v(px, 0.32 + s * 0.16, 0.06), 0.02, 0.025), METAL);
      add(box(0.1, 0.025, 0.09, s * 0.17, 0.31 + s * 0.16, 0.06), BLACK);
    }
    // седло сзади, руль и экран спереди
    add(beam(v(0, 0.3, -d * 0.08), v(0, h * 0.68, -d * 0.24), 0.05, 0.05), c);
    add(cushion(0.24, 0.07, 0.27, 0, h * 0.68, -d * 0.26), BLACK, { kind: 'fabric' });
    add(beam(v(0, 0.36, d * 0.2), v(0, h - 0.18, d * 0.3), 0.05, 0.05), c);
    add(tube([[-w * 0.42, h - 0.14, d * 0.12], [-w * 0.4, h - 0.16, d * 0.28], [0, h - 0.2, d * 0.31], [w * 0.4, h - 0.16, d * 0.28], [w * 0.42, h - 0.14, d * 0.12]], 0.016, 24, 8), BLACK);
    add(box(0.24, 0.16, 0.03, 0, h - 0.17, d * 0.33), BLACK);
    add(plainBox(0.2, 0.12, 0.002, 0, h - 0.15, d * 0.33 - 0.017), '#27455e', { kind: 'screen' });
  },
  weight_bench(add, w, d, h, c) {
    const sy = 0.44;
    const bw = 0.3;
    add(cushion(bw, 0.08, d * 0.72, 0, sy - 0.04, d * 0.1), c);
    add(box(0.06, 0.05, d * 0.84, 0, sy - 0.1, d * 0.05), DARK);
    for (const z of [-d * 0.18, d * 0.42]) {
      add(box(0.05, sy - 0.1, 0.05, 0, 0, z), DARK);
      add(box(0.46, 0.04, 0.05, 0, 0, z), DARK);
    }
    // стойки и штанга над изголовьем
    const z = -d / 2 + 0.3;
    for (const s of [-1, 1]) {
      add(box(0.05, h - 0.12, 0.05, s * 0.5, 0, z), DARK);
      add(box(0.05, 0.05, 0.5, s * 0.5, 0, z + 0.02), DARK);
      add(box(0.05, 0.08, 0.1, s * 0.5, h - 0.17, z + 0.05), DARK);
    }
    add(box(1.0, 0.04, 0.04, 0, 0.2, z - 0.02), DARK);
    const by = h - 0.08;
    add(xcyl(0.014, w, 0, by, z + 0.06, 12), METAL, chrome);
    for (const s of [-1, 1]) {
      plate(add, 0.2, 0.035, s * (w / 2 - 0.15), by, z + 0.06);
      plate(add, 0.14, 0.03, s * (w / 2 - 0.115), by, z + 0.06, '#8a2f2a');
      plate(add, 0.028, 0.03, s * (w / 2 - 0.085), by, z + 0.06, METAL);
    }
  },
  dumbbell_rack(add, w, d, h, c) {
    for (const s of [-1, 1]) {
      add(beam(v(s * (w / 2 - 0.03), 0, d / 2 - 0.05), v(s * (w / 2 - 0.03), h, -d / 2 + 0.06), 0.05, 0.05), c);
      add(box(0.06, 0.04, d, s * (w / 2 - 0.03), 0, 0), c);
    }
    const rows = 3;
    for (let r = 0; r < rows; r++) {
      const y = 0.16 + (r * (h - 0.28)) / (rows - 1);
      const z = d * 0.28 - (r * d * 0.5) / (rows - 1);
      for (const k of [-0.07, 0.07]) add(box(w - 0.06, 0.03, 0.04, 0, y, z + k), c);
      const n = Math.max(2, Math.floor((w - 0.16) / 0.2));
      const rad = 0.075 - r * 0.014;
      for (let i = 0; i < n; i++) {
        const x = -w / 2 + 0.08 + ((w - 0.16) / n) * (i + 0.5);
        add(zcyl(0.014, 0.22, x, y + 0.03 + rad, z, 8), METAL, chrome);
        for (const k of [-1, 1]) add(zcyl(rad, 0.07, x, y + 0.03 + rad, z + k * 0.085, 12), BLACK);
      }
    }
  },
  punching_bag(add, w, d, h, c) {
    // мешок на Г-образной стойке
    add(box(w, 0.05, 0.08, 0, 0, d / 2 - 0.06), DARK);
    add(box(w, 0.05, 0.08, 0, 0, -d / 2 + 0.05), DARK);
    add(box(0.08, 0.05, d - 0.1, 0, 0, 0), DARK);
    add(box(0.07, h, 0.07, 0, 0, -d / 2 + 0.06), DARK);
    add(box(0.06, 0.06, d * 0.62, 0, h - 0.06, -d * 0.16), DARK);
    add(beam(v(0, h - 0.4, -d / 2 + 0.08), v(0, h - 0.06, -d * 0.18), 0.04, 0.04), DARK);
    const bz = d * 0.1;
    const top = h - 0.42;
    const len = Math.min(1.1, h * 0.52);
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + 0.4;
      add(beam(v(0, h - 0.07, bz), v(Math.sin(a) * 0.13, top, bz + Math.cos(a) * 0.13), 0.008, 0.008), METAL);
    }
    add(lathe([[0, 0], [0.12, 0.01], [0.165, 0.05], [0.17, len / 2], [0.165, len - 0.04], [0.14, len], [0, len]], 0, top - len, bz, 24), c);
    for (const k of [0.12, 0.82]) add(cylinder(0.173, 0.06, 0, top - len + len * k, bz, 24), BLACK);
  },
  wall_bars(add, w, d, h, c) {
    for (const s of [-1, 1]) add(box(0.035, h, d * 0.7, s * (w / 2 - 0.018), 0, -d * 0.15), c);
    const n = Math.max(4, Math.round((h - 0.2) / 0.16));
    for (let i = 0; i < n; i++) add(xcyl(0.018, w - 0.05, 0, 0.14 + ((h - 0.24) * i) / (n - 1), i === n - 1 ? d * 0.38 : 0, 12), lighten(c, 0.12));
    add(box(w, 0.06, 0.02, 0, h - 0.3, -d / 2 + 0.01), c);
    add(box(w, 0.06, 0.02, 0, 0.3, -d / 2 + 0.01), c);
    for (const s of [-1, 1]) add(box(0.03, 0.05, d * 0.5, s * (w / 2 - 0.018), h - 0.13, d * 0.25), c);
  },

  // ── Кабинет ──
  executive_desk(add, w, d, h, c) {
    // двухтумбовый стол: сидят со стороны −Z, к посетителю — глухая панель
    add(box(w, 0.045, d, 0, h - 0.045, 0, 0.012), c);
    add(box(w - 0.5, 0.004, d * 0.5, 0, h, -d * 0.12), '#3c2f28', { kind: 'fabric' });
    const cw = Math.min(0.46, w * 0.27);
    for (const s of [-1, 1]) {
      const x = s * (w / 2 - cw / 2 - 0.03);
      add(box(cw, h - 0.045, d - 0.1, x, 0, 0), c);
      for (let i = 0; i < 3; i++) {
        const fh = (h - 0.11) / 3;
        add(box(cw - 0.03, fh - 0.014, 0.016, x, 0.05 + i * fh, -d / 2 + 0.044), lighten(c, 0.1));
        add(box(0.12, 0.012, 0.016, x, 0.05 + i * fh + fh * 0.6, -d / 2 + 0.03), '#c8a24a', chrome);
      }
    }
    add(box(w - 2 * cw - 0.04, h * 0.6, 0.02, 0, h * 0.34, d / 2 - 0.09), c);
    // ноутбук, настольная лампа, бумаги
    add(box(0.34, 0.016, 0.24, -0.05, h + 0.004, -d * 0.12), '#a7adb3', { kind: 'metal' });
    add(beam(v(-0.05, h + 0.02, d * 0.02), v(-0.05, h + 0.23, d * 0.1), 0.34, 0.01), '#a7adb3', { kind: 'metal' });
    add(lathe([[0.075, 0], [0.07, 0.015], [0.012, 0.03], [0.01, 0.3]], w * 0.36, h, d * 0.2, 18), '#c8a24a', chrome);
    add(xcyl(0.06, 0.24, w * 0.36, h + 0.32, d * 0.2, 18), '#2f6b4f', { kind: 'ceramic' });
    add(box(0.21, 0.02, 0.3, -w * 0.33, h, -d * 0.05), WHITE);
  },
  meeting_table(add, w, d, h, c) {
    // овальная столешница на двух опорах, папки на столе
    add(disc(w / 2, d / 2, 0.035, 0, h - 0.035, 0, 48), c);
    add(disc(w / 2 - 0.05, d / 2 - 0.05, 0.02, 0, h - 0.055, 0, 40), darken(c));
    for (const s of [-1, 1]) {
      add(box(0.12, h - 0.06, d * 0.4, s * w * 0.26, 0, 0, 0.02), DARK);
      add(box(0.3, 0.03, d * 0.62, s * w * 0.26, 0, 0, 0.01), DARK);
    }
    add(box(w * 0.5, 0.08, 0.04, 0, h * 0.4, 0), DARK);
    for (const [x, z] of [[-0.3, 0.26], [0.22, 0.26], [-0.18, -0.26], [0.34, -0.26]]) add(box(0.21, 0.008, 0.29, x * w * 0.9, h, z * d), WHITE);
    add(disc(0.09, 0.09, 0.03, 0, h, 0, 24), BLACK);
  },
  file_cabinet(add, w, d, h, c) {
    // сверху — застеклённые полки с папками, снизу — ящики
    const y0 = h * 0.42;
    add(box(w, y0, d - 0.02, 0, 0, -0.01), c);
    for (const s of [-1, 1]) add(box(0.02, h - y0, d - 0.02, s * (w / 2 - 0.01), y0, -0.01), c);
    add(box(w, 0.02, d - 0.02, 0, h - 0.02, -0.01), c);
    add(box(w - 0.04, h - y0, 0.01, 0, y0, -d / 2 + 0.005), c);
    const cols = ['#3f5d7a', '#7a3f3f', '#4f6b4a', '#2f3236'];
    const shelves = 3;
    const sh = (h - y0 - 0.02) / shelves;
    for (let r = 0; r < shelves; r++) {
      if (r) add(box(w - 0.04, 0.015, d - 0.06, 0, y0 + r * sh, -0.02), c);
      for (let x = -w / 2 + 0.05, k = r; x < w / 2 - 0.09; x += 0.075, k++) if ((k * 5 + r) % 7) add(plainBox(0.068, Math.min(0.31, sh - 0.05), d * 0.66, x + 0.034, y0 + r * sh + 0.016, -0.03), cols[k % 4]);
    }
    for (const s of [-1, 1]) {
      add(plainBox(w / 2 - 0.008, h - y0 - 0.03, 0.006, (s * w) / 4, y0 + 0.01, d / 2 - 0.018), null, { glass: true });
      add(box(0.012, 0.14, 0.014, s * 0.03, y0 + (h - y0) * 0.45, d / 2 - 0.006), METAL, chrome);
    }
    for (let i = 0; i < 2; i++) {
      const fh = (y0 - 0.05) / 2;
      add(box(w - 0.02, fh - 0.012, 0.016, 0, 0.04 + i * fh, d / 2 - 0.012), lighten(c, 0.1));
      add(box(0.16, 0.014, 0.016, 0, 0.04 + i * fh + fh * 0.68, d / 2 + 0.002), METAL, chrome);
    }
  },
  printer_stand(add, w, d, h, c) {
    const ph = 0.38;
    const y = h - ph;
    add(box(w, y, d - 0.03, 0, 0, -0.015), '#8f7a62', { kind: 'wood' });
    for (const s of [-1, 1]) {
      add(box(w / 2 - 0.008, y - 0.06, 0.016, (s * w) / 4, 0.03, d / 2 - 0.02), '#a08a70', { kind: 'wood' });
      add(box(0.012, 0.12, 0.014, s * 0.03, y * 0.55, d / 2 - 0.006), METAL);
    }
    const pw = w * 0.8;
    const pd = d * 0.8;
    add(box(pw, ph * 0.62, pd, 0, y, -d * 0.05, 0.02), c);
    add(box(pw * 0.98, ph * 0.2, pd * 0.94, 0, y + ph * 0.62, -d * 0.06, 0.02), DARK);
    add(box(pw * 0.9, 0.03, pd * 0.8, 0, y + ph * 0.82, -d * 0.08), c);
    add(plainBox(pw * 0.72, 0.05, 0.02, 0, y + ph * 0.34, pd / 2 - d * 0.05 - 0.008), BLACK);
    add(box(pw * 0.6, 0.008, 0.16, 0, y + ph * 0.32, pd / 2 - d * 0.05 + 0.02), WHITE);
    add(plainBox(0.09, 0.045, 0.004, pw * 0.3, y + ph * 0.68, pd / 2 - d * 0.075 + 0.004), '#6fd0c0');
  },
  safe(add, w, d, h, c) {
    add(box(w, h, d - 0.02, 0, 0, -0.01, 0.012), c);
    add(box(w - 0.07, h - 0.07, 0.02, 0, 0.035, d / 2 - 0.02, 0.006), lighten(c, 0.12));
    const z = d / 2 - 0.004;
    add(zcyl(0.05, 0.02, w * 0.02, h * 0.58, z, 24), METAL, chrome);
    for (let i = 0; i < 3; i++) {
      const a = (i * Math.PI) / 3;
      add(beam(v(w * 0.02 - Math.cos(a) * 0.08, h * 0.58 - Math.sin(a) * 0.08, z + 0.01), v(w * 0.02 + Math.cos(a) * 0.08, h * 0.58 + Math.sin(a) * 0.08, z + 0.01), 0.012, 0.012), METAL, chrome);
    }
    add(box(0.09, 0.11, 0.012, -w * 0.26, h * 0.52, z - 0.002), BLACK);
    add(plainBox(0.07, 0.02, 0.002, -w * 0.26, h * 0.52 + 0.08, z + 0.005), '#6fd0c0');
    for (const k of [0.2, 0.8]) add(cylinder(0.014, 0.1, w / 2 - 0.02, h * k - 0.05, z - 0.004, 10), METAL);
  },
  whiteboard(add, w, d, h, c) {
    add(plainBox(w - 0.03, h - 0.03, 0.012, 0, 0.015, -d / 2 + 0.01), '#fbfcfd', { kind: 'ceramic' });
    for (const y of [0, h - 0.022]) add(box(w, 0.022, d * 0.5, 0, y, -d * 0.24), c);
    for (const s of [-1, 1]) add(box(0.022, h, d * 0.5, s * (w / 2 - 0.011), 0, -d * 0.24), c);
    add(box(w * 0.5, 0.012, d, 0, -0.004, 0), c);
    ['#2f5fa8', '#b5322b', '#1e1f22'].forEach((col, i) => add(xcyl(0.008, 0.11, -0.16 + i * 0.13, 0.016, d * 0.2, 8), col));
    // схема на доске
    const z = -d / 2 + 0.018;
    for (const [x0, y0, x1, y1] of [[-0.36, 0.3, -0.36, 0.72], [-0.36, 0.3, 0.02, 0.3], [-0.34, 0.36, -0.22, 0.5], [-0.22, 0.5, -0.1, 0.46], [-0.1, 0.46, 0, 0.68]])
      add(beam(v(x0 * w, y0 * h, z), v(x1 * w, y1 * h, z), 0.002, 0.008), '#2f5fa8');
    for (let i = 0; i < 4; i++) add(plainBox(w * (0.26 - (i % 2) * 0.06), 0.012, 0.002, w * 0.27, h * (0.7 - i * 0.12), z), i ? '#4a4f55' : '#b5322b');
  },

  // ── Сауна и джакузи ──
  jacuzzi(add, w, d, h, c) {
    const wood = '#8a6a4a';
    const t = 0.18;
    // обшивка рейками
    const nx = Math.round(w / 0.1);
    const nz = Math.round(d / 0.1);
    for (let i = 0; i < nx; i++) for (const s of [-1, 1]) add(plainBox(w / nx - 0.008, h - 0.1, 0.02, -w / 2 + (w / nx) * (i + 0.5), 0.03, s * (d / 2 - 0.012)), wood, { kind: 'wood' });
    for (let i = 0; i < nz; i++) for (const s of [-1, 1]) add(plainBox(0.02, h - 0.1, d / nz - 0.008, s * (w / 2 - 0.012), 0.03, -d / 2 + (d / nz) * (i + 0.5)), wood, { kind: 'wood' });
    // борт и чаша с сиденьем
    for (const s of [-1, 1]) {
      add(box(w, 0.09, t, 0, h - 0.09, s * (d / 2 - t / 2), 0.03), c);
      add(box(t, 0.09, d - 2 * t + 0.04, s * (w / 2 - t / 2), h - 0.09, 0, 0.03), c);
      add(box(w - 2 * t + 0.04, h - 0.1, 0.03, 0, 0.04, s * (d / 2 - t)), c);
      add(box(0.03, h - 0.1, d - 2 * t, s * (w / 2 - t), 0.04, 0), c);
      add(box(w - 2 * t, 0.4, 0.34, 0, 0.05, s * (d / 2 - t - 0.17)), c);
    }
    add(plainBox(w - 2 * t, 0.05, d - 2 * t, 0, 0.02, 0), c);
    add(plainBox(w - 2 * t - 0.01, 0.01, d - 2 * t - 0.01, 0, h - 0.17, 0), '#7fc6de', { opacity: 0.6, kind: 'water' });
    for (let i = 0; i < 16; i++) add(sphere(0.02 + (i % 3) * 0.008, Math.sin(i * 2.4) * (w * 0.09 + i * w * 0.013), h - 0.16, Math.cos(i * 2.4) * (d * 0.09 + i * d * 0.013), 0.4, 0), WHITE);
    each4(w, d, t + 0.02, (x, z) => add(cushion(0.24, 0.06, 0.12, x * 0.86, h - 0.05, z), DARK, { kind: 'fabric' }));
    add(box(0.16, 0.012, 0.09, w * 0.24, h, -d / 2 + t / 2), SCREEN, { kind: 'screen' });
  },
  sauna_bench(add, w, d, h, c) {
    // двухъярусный полок: доски с щелями, подголовник, ведро с ковшом
    const step = (y, z0, z1) => {
      const n = Math.max(3, Math.round((z1 - z0) / 0.1));
      const bw = (z1 - z0) / n;
      for (let i = 0; i < n; i++) add(box(w, 0.028, bw - 0.012, 0, y - 0.028, z0 + bw * (i + 0.5)), c);
      add(box(w - 0.04, 0.06, 0.03, 0, y - 0.09, z1 - 0.05), darken(c));
      for (const s of [-1, 1]) {
        add(box(0.05, y - 0.03, 0.05, s * (w / 2 - 0.05), 0, z1 - 0.06), c);
        add(box(0.05, y - 0.03, 0.05, s * (w / 2 - 0.05), 0, z0 + 0.05), c);
      }
    };
    step(h, -d / 2, -d / 2 + d * 0.5);
    step(h * 0.48, -d / 2 + d * 0.5, d / 2);
    for (let i = 0; i < 4; i++) add(box(0.34, 0.02, 0.07, -w / 2 + 0.24, h + 0.03 + i * 0.022, -d / 2 + 0.08 + i * 0.085), lighten(c, 0.15));
    add(lathe([[0.1, 0], [0.125, 0.2], [0.115, 0.2], [0.09, 0.02], [0, 0.02]], w * 0.36, h * 0.48, d * 0.24, 18), c);
    for (const k of [0.04, 0.15]) add(cylinder(0.116 + k * 0.09, 0.014, w * 0.36, h * 0.48 + k, d * 0.24, 18), '#b8894a', chrome);
    add(beam(v(w * 0.36, h * 0.48 + 0.08, d * 0.24), v(w * 0.28, h * 0.48 + 0.42, d * 0.3), 0.02, 0.02), c);
  },
  sauna_stove(add, w, d, h, c) {
    const bh = h * 0.66;
    const bw = w * 0.74;
    const bd = d * 0.78;
    add(box(bw, bh, bd, 0, 0.08, 0, 0.015), c);
    each4(bw, bd, 0.05, (x, z) => add(box(0.05, 0.08, 0.05, x, 0, z), BLACK));
    // дверца со стеклом, за ним огонь
    add(box(bw * 0.66, bh * 0.46, 0.03, 0, bh * 0.36, bd / 2 + 0.012), BLACK);
    add(plainBox(bw * 0.5, bh * 0.32, 0.004, 0, bh * 0.43, bd / 2 + 0.029), '#e8873a', { kind: 'screen' });
    add(box(0.02, 0.1, 0.03, bw * 0.28, bh * 0.52, bd / 2 + 0.04), METAL, chrome);
    add(box(bw * 0.6, 0.07, 0.02, 0, 0.13, bd / 2 + 0.008), BLACK);
    // камни в сетке
    for (let i = 0; i < 34; i++) {
      const a = i * 2.399;
      const r = Math.sqrt(i / 34) * 0.46;
      add(sphere(0.05 + ((i * 7) % 5) * 0.006, Math.sin(a) * r * bw, bh + 0.1 + ((i * 5) % 4) * 0.022, Math.cos(a) * r * bd, 0.8, 0), i % 3 ? '#7d7f82' : '#66686b');
    }
    for (const s of [-1, 1]) {
      add(box(bw + 0.02, 0.02, 0.02, 0, h * 0.86, s * (bd / 2)), METAL);
      add(box(0.02, 0.02, bd, s * (bw / 2), h * 0.86, 0), METAL);
    }
    each4(bw, bd, 0, (x, z) => add(box(0.02, h * 0.2, 0.02, x, h * 0.67, z), METAL));
    add(cylinder(0.06, h * 0.75, 0, h * 0.84, -bd * 0.28, 18), METAL, chrome);
  },
};
