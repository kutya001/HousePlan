/**
 * Процедурные текстуры без файлов: штукатурка, кирпич, камень, доска, полы, кровля.
 * Цвет — светлые оттенки серого: цвет материала умножается на рисунок, поэтому выбранный
 * пользователем цвет сохраняется. Рельеф — отдельная карта по настоящей высоте в миллиметрах,
 * блеск — отдельная карта: плитка гладкая, шов матовый (см. reliefMaps.js).
 * UV у геометрии — в метрах (planarUV), повтор текстуры — по её реальному размеру.
 */
import * as THREE from 'three';
import { Surface, colorPixels, normalPixels, roughPixels } from './reliefMaps.js';

const cache = new Map();

/** Светлота кусков кладки: большинство близки, изредка — заметно темнее (пережжённый кирпич). */
export const toneOf = (r, spread, rare = 0.1) => 1 - r() * spread - (r() < rare ? spread * 0.6 : 0);

/** Доска из дерева: свои волокна у каждой (сдвиг узора), чуть свой тон. */
const plank = (spread) => (r) => ({ tone: 1 - r() * spread, k: 0.75 + r() * 0.5 });

/**
 * period — размер повторяющегося фрагмента в метрах [по u, по v]; чем он больше, тем
 * незаметнее повтор. px — размер рисунка в точках.
 * tone — средняя светлота (от неё зависит, насколько рисунок темнит цвет материала);
 * warm — тёмные места теплее (дерево, глина); relief — усиление рельефа (0 — без него);
 * rotate — поворот рисунка, градусы; shine — есть карта блеска.
 * paint(s) заполняет поверхность: s.a — светлота, s.z — высота в мм, s.gloss() — матовость.
 */
const PATTERNS = {
  // гладкая штукатурка и краска в комнатах: едва заметная фактура валика, без пятен
  plaster: {
    period: [1.6, 1.6],
    px: [512, 512],
    tone: 0.966,
    paint(s) {
      s.noise(s.a, 160, 160, 0.006);
      s.noise(s.a, 5, 5, 0.004);
      s.noise(s.z, 190, 190, 0.22);
      s.noise(s.z, 90, 90, 0.2);
      s.noise(s.z, 22, 22, 0.35);
    },
  },
  // декоративная штукатурка фасада «короед»: короткие бороздки в зернистом слое
  stucco: {
    period: [2, 2],
    px: [512, 512],
    tone: 0.955,
    paint(s) {
      const { w, h, mx, a, z, r } = s;
      s.noise(a, 256, 256, 0.02);
      s.noise(a, 4, 4, 0.008);
      s.noise(z, 256, 256, 0.55);
      s.noise(z, 120, 120, 0.5);
      for (let i = 0; i < 5200; i++) {
        const lean = (r() - 0.5) * 1.1;
        const len = 14 + r() * 40;
        const deep = 0.6 + r() * 0.9;
        const n = Math.ceil(len / mx);
        let x = r() * w;
        let y = r() * h;
        for (let j = 0; j < n; j++) {
          const t = Math.sin(((j + 0.5) / n) * Math.PI);
          const k = ((y | 0) % h) * w + (((x | 0) + w) % w);
          a[k] -= 0.05 * t * deep;
          z[k] -= 2.2 * t * deep;
          x += lean;
          y += 1;
        }
      }
    },
  },
  brick: {
    period: [2.08, 1.2],
    px: [768, 448],
    tone: 0.884,
    warm: 0.12,
    paint(s) {
      const fa = s.clouds(s.field(), 90, 0.05, 4);
      s.noise(fa, s.w / 2, s.h / 2, 0.035);
      const fz = s.clouds(s.field(), 40, 0.5, 4);
      const edge = s.noise(s.field(), s.W / 22, s.H / 16, 1);
      const list = [];
      for (let y = 0; y < 16; y++)
        for (let x = 0; x < 8; x++)
          list.push({
            x: x * 260 + (y % 2 ? 130 : 0),
            y: y * 75,
            w: 260,
            h: 75,
            tone: toneOf(s.r, 0.14),
            lift: s.r() * 1.2,
            tx: (s.r() - 0.5) * 2.4,
            ty: (s.r() - 0.5) * 1.2,
            ox: (s.r() * s.w) | 0,
            oy: (s.r() * s.h) | 0,
          });
      s.cells(list, { gap: 9, bevel: 3.5, depth: 5, joint: 0.72, radius: 5, fa, fz, edge, edgeAmp: 1.4 });
      // раствор — зернистый
      s.noise(s.a, s.w / 2, s.h / 2, 0.02);
    },
  },
  // доска внахлёст: нижний край каждой выступает и бросает тень на следующую
  siding: {
    period: [2.4, 1.2],
    px: [512, 512],
    tone: 0.917,
    paint(s) {
      const { a, z } = s;
      const g = s.wood({ rings: 34, warp: 2.4, knots: 0, ring: 0.035, fibre: 0.022, pores: 0.4, relief: 0.22 });
      const boards = s.courses(8, () => s.W, (r) => ({ tone: 1 - r() * 0.035 }));
      for (const b of boards) b.x = s.r() * s.W;
      s.cells(boards, { gap: 0, bevel: 0.1, depth: 0, fa: g.a, fz: g.z });
      s.each((x, y, i) => {
        const t = (y % 150) / 150; // 0 — верх доски
        // тень под выступом верхней доски и тёмная кромка самой доски
        a[i] *= 1 - 0.36 * Math.exp(-t * 24) - 0.07 * Math.exp(-t * 4) - (t > 0.955 ? 0.2 * ((t - 0.955) / 0.045) : 0);
        z[i] += t < 0.955 ? t * 9 : 9 * (1 - ((t - 0.955) / 0.045) ** 2);
      });
    },
  },
  // цоколь из колотого камня: ряды разной длины, грубая сколотая грань
  stone: {
    period: [2.4, 1.2],
    px: [768, 384],
    tone: 0.841,
    warm: 0.06,
    paint(s) {
      const fa = s.clouds(s.field(), 160, 0.07, 5);
      s.noise(fa, s.w / 2, s.h / 2, 0.04);
      const fz = s.clouds(s.field(), 110, 6, 5);
      const edge = s.noise(s.field(), s.W / 40, s.H / 30, 1);
      const list = s.courses(
        6,
        (r) => 190 + r() * 300,
        (r) => ({ tone: 1 - r() * 0.24, lift: r() * 4, tx: (r() - 0.5) * 9, ty: (r() - 0.5) * 7 }),
      );
      s.cells(list, { gap: 10, bevel: 14, depth: 12, joint: 0.6, radius: 14, fa, fz, edge, edgeAmp: 3 });
      s.noise(s.a, s.w / 2, s.h / 2, 0.02);
    },
  },
  // ── полы ──
  // настоящая «ёлочка» планками 60 × 7,5 см, зигзаг идёт вдоль стен
  parquet: {
    period: [1.2, 1.2],
    px: [512, 512],
    tone: 0.893,
    warm: 0.28,
    rotate: 45,
    shine: true,
    paint(s) {
      const g = s.wood({ rings: 40, warp: 2.6, knots: 0, ring: 0.1, fibre: 0.04, relief: 0.06 });
      const W = 75;
      const n = 8;
      const list = [];
      for (let j = 0; j < 2 * n; j++) {
        // в каждой строке начинается одна лежачая планка, в каждом столбце — одна стоячая
        const own = () => ({ tone: 1 - s.r() * 0.17, k: 0.7 + s.r() * 0.6, ox: (s.r() * s.w) | 0, oy: (s.r() * s.h) | 0 });
        list.push({ x: j * W, y: j * W, w: n * W, h: W, ...own() });
        list.push({ x: j * W, y: (j + 1) * W, w: W, h: n * W, turn: true, ...own() });
      }
      s.cells(list, { gap: 0.6, bevel: 1.6, depth: 0.6, joint: 0.62, fa: g.a, fz: g.z, face: 0.62 });
    },
  },
  laminate: {
    period: [3.6, 1.6],
    px: [1024, 512],
    tone: 0.925,
    warm: 0.26,
    shine: true,
    paint(s) {
      const g = s.wood({ rings: 52, warp: 3, knots: 7, knot: 9, ring: 0.085, fibre: 0.035, pores: 0.7, relief: 0.07 });
      const list = s.courses(8, () => 1200, plank(0.12));
      s.cells(list, { gap: 0.8, bevel: 2, depth: 0.7, joint: 0.66, fa: g.a, fz: g.z, face: 0.7 });
    },
  },
  tile: {
    period: [1.2, 1.2],
    px: [512, 512],
    tone: 0.948,
    shine: true,
    paint(s) {
      glazed(s, 300, 0.03);
    },
  },
  // керамогранит под камень 60 × 60: мягкие облака и тонкие прожилки
  floorstone: {
    period: [2.4, 1.2],
    px: [1024, 512],
    tone: 0.908,
    shine: true,
    paint(s) {
      const fa = s.clouds(s.field(), 420, 0.032, 5);
      const vein = s.clouds(s.field(), 500, 0.5, 4);
      for (let i = 0; i < fa.length; i++) fa[i] -= Math.max(0, 1 - Math.abs(vein[i]) * 14) * 0.028;
      s.noise(fa, s.w, s.h, 0.012);
      const list = [];
      for (let y = 0; y < 2; y++)
        for (let x = 0; x < 4; x++)
          list.push({ x: x * 600, y: y * 600, w: 600, h: 600, tone: 1 - s.r() * 0.035, tx: (s.r() - 0.5) * 3, ty: (s.r() - 0.5) * 3, ox: (s.r() * s.w) | 0, oy: (s.r() * s.h) | 0 });
      s.cells(list, { gap: 3, bevel: 2, depth: 1.2, joint: 0.66, fa, face: 0.5 });
    },
  },
  // ковролин: плотные петли ворса
  carpet: {
    period: [1.2, 1.2],
    px: [512, 512],
    tone: 0.895,
    paint(s) {
      const { a, z } = s;
      s.noise(z, 170, 170, 0.8);
      s.noise(z, 340, 340, 1.1);
      for (let i = 0; i < a.length; i++) a[i] += z[i] * 0.04;
      s.noise(a, 400, 400, 0.03);
      s.noise(a, 7, 7, 0.012);
    },
  },
  concrete: {
    period: [3.2, 3.2],
    px: [512, 512],
    tone: 0.912,
    paint(s) {
      const { a, z, w, r } = s;
      s.clouds(a, 900, 0.03, 6);
      s.noise(a, 512, 512, 0.02);
      s.clouds(z, 120, 0.5, 4);
      // раковины от пузырьков воздуха
      for (let i = 0; i < 420; i++) {
        const k = (r() * a.length) | 0;
        const d = 0.2 + r() * r() * 0.8;
        for (const j of [k, k + 1, k + w]) {
          if (j >= a.length) continue;
          a[j] -= 0.09 * d;
          z[j] -= 1.4 * d;
        }
      }
    },
  },
  // ── кровля: u — вдоль карниза, v — вверх по скату ──
  // металлочерепица: волна 18 см, ступенька через 35 см
  metal: {
    period: [0.732, 0.7],
    px: [256, 256],
    tone: 0.858,
    warm: 0.05,
    shine: true,
    paint(s) {
      const { a, z } = s;
      const g = s.gloss(0.75);
      s.each((x, y, i) => {
        const u = (x / 183) % 1;
        const c = 0.5 - 0.5 * Math.cos(u * Math.PI * 2);
        const wave = c ** 0.8; // гребень шире ложбины
        // край листа изогнут вслед за волной
        const t = (((y - (1 - wave) * 26) / 350) % 1 + 1) % 1;
        const step = t < 0.94 ? t / 0.94 : 1 - (t - 0.94) / 0.06;
        z[i] = wave * 24 + step * 15;
        a[i] = 0.86 + wave * 0.14 - 0.3 * Math.exp(-t * 16) - (t > 0.95 ? 0.12 : 0);
        g[i] = 0.75 + 0.25 * Math.exp(-t * 14);
      });
      s.noise(s.a, 6, 6, 0.01);
    },
  },
  // керамическая черепица: S-профиль, ряд через 32 см, у каждой свой обжиг
  tiles: {
    period: [1.6, 1.28],
    px: [512, 416],
    tone: 0.79,
    warm: 0.16,
    shine: true,
    paint(s) {
      const { a, z, r } = s;
      const cols = 8;
      const rows = 4;
      const cw = s.W / cols;
      const rh = s.H / rows;
      const own = Array.from({ length: cols * rows }, () => ({ tone: toneOf(r, 0.11), lift: r() * 4, lean: (r() - 0.5) * 6 }));
      const fa = s.clouds(s.field(), 120, 0.03, 5);
      const g = s.gloss(0.8);
      s.each((x, y, i) => {
        const cx = Math.floor(x / cw);
        const u = x / cw - cx;
        // валик слева, пологий лоток справа
        const roll = u < 0.42 ? Math.sin((u / 0.42) * Math.PI) : -0.35 * Math.sin(((u - 0.42) / 0.58) * Math.PI);
        const cut = y + 10 - roll * 9 - (u - 0.5) ** 2 * 26;
        const ry = Math.floor(cut / rh);
        const t = cut / rh - ry;
        const c = own[(((ry % rows) + rows) % rows) * cols + cx];
        const lip = t > 0.95 ? 1 - ((t - 0.95) / 0.05) ** 2 : 1;
        z[i] = roll * 26 + (t * 17 + c.lift + c.lean * (u - 0.5)) * lip;
        const side = Math.min(u, 1 - u) * cw;
        a[i] = (c.tone + fa[i]) * (0.86 + 0.14 * roll) * (1 - 0.42 * Math.exp(-t * 15)) * (side < 4 ? 0.72 + side * 0.07 : 1) * (t > 0.965 ? 0.85 : 1);
        g[i] = 0.78 + 0.22 * Math.exp(-t * 10);
      });
    },
  },
  // гибкая черепица: лепестки со сдвигом, каменная посыпка
  shingle: {
    period: [2, 1.6],
    px: [512, 416],
    tone: 0.852,
    paint(s) {
      const { a, z, r } = s;
      const rows = 8;
      const cols = 8;
      const cw = s.W / cols;
      const rh = s.H / rows;
      const own = Array.from({ length: cols * rows }, () => 1 - r() * 0.2);
      const fa = s.clouds(s.field(), 300, 0.03, 3);
      s.noise(fa, s.w, s.h, 0.075);
      s.each((x, y, i) => {
        const row = Math.floor(y / rh);
        const t = y / rh - row;
        const xx = x / cw + (row % 2) * 0.5;
        const cx = Math.floor(xx);
        const u = Math.abs(xx - cx - 0.5) * 2; // 0 — середина лепестка, 1 — прорезь
        // нижний край лепестка скруглён; в вырезе виден лепесток ряда ниже — он темнее
        const end = 1 - 0.3 * u ** 3.2;
        const slot = u > 0.965;
        const over = t < end && !slot;
        a[i] = over ? own[row * cols + (cx % cols)] * (1 - 0.16 * Math.exp(-t * 14)) : 0.62;
        a[i] += fa[i];
        z[i] = over ? 3 + t * 1.5 : 0;
      });
      s.noise(z, s.w, s.h, 0.5);
    },
  },
  // ── участок ──
  grass: {
    period: [4, 4],
    px: [512, 512],
    tone: 0.814,
    relief: 0, // траву объёмной делают травинки (scenery.js), карта рельефа только рябила бы
    paint(s) {
      const { a, w, h, r } = s;
      // крупные пятна: где трава гуще и темнее, где выгорела — без них газон «пластиковый»
      s.noise(a, 6, 6, 0.05);
      s.noise(a, 13, 13, 0.035);
      // травинки: тёмные и светлые штрихи с наклоном
      for (let i = 0; i < 12000; i++) {
        let x = r() * w + w;
        let y = r() * h + h;
        const len = 2 + r() * 5;
        const lean = ((r() - 0.5) * 2.5) / len;
        const d = r() < 0.7 ? -(0.05 + r() * 0.1) * 0.86 : (0.05 + r() * 0.12) * 0.14;
        const wide = r() * 0.8;
        for (let j = 0; j < len; j++) {
          const k = ((y | 0) % h) * w;
          a[k + ((x | 0) % w)] += d;
          a[k + (((x | 0) + 1) % w)] += d * wide;
          x += lean;
          y -= 1;
        }
      }
    },
  },
  // брусчатка: ряды по 16 см, камни трёх длин, стёртые края
  paving: {
    period: [1.92, 1.92],
    px: [512, 512],
    tone: 0.903,
    paint(s) {
      const fa = s.clouds(s.field(), 60, 0.035, 3);
      s.noise(fa, s.w, s.h, 0.03);
      const fz = s.clouds(s.field(), 50, 0.7, 3);
      const list = s.courses(
        12,
        (r) => [120, 160, 240][(r() * 3) | 0],
        (r) => ({ tone: 1 - r() * 0.17, lift: r() * 1.5, tx: (r() - 0.5) * 2.5, ty: (r() - 0.5) * 2 }),
      );
      s.cells(list, { gap: 5, bevel: 9, depth: 6, joint: 0.62, radius: 9, fa, fz });
    },
  },
  // террасная доска 14 см: щель, снятая фаска, волокна и сучки, стыки вразбежку
  deck: {
    period: [3.2, 1.2],
    px: [1024, 512],
    tone: 0.868,
    warm: 0.3,
    paint(s) {
      const g = s.wood({ rings: 34, warp: 3.4, knots: 16, knot: 10, ring: 0.15, fibre: 0.05, relief: 0.35 });
      const list = s.courses(8, () => s.W, (r) => ({ tone: 1 - r() * 0.22, k: 0.75 + r() * 0.5, lift: r() * 0.8, ty: (r() - 0.5) * 1.6 }));
      for (const b of list) b.x = s.r() * s.W;
      s.cells(list, { gap: 7, bevel: 4.5, depth: 9, joint: 0.22, fa: g.a, fz: g.z });
    },
  },
  gravel: {
    period: [1.2, 1.2],
    px: [512, 512],
    tone: 0.864,
    relief: 0.75,
    paint(s) {
      s.a.fill(0.64);
      s.pebbles(
        9000,
        (r) => 8 + r() * r() * 14,
        (r) => 1 - r() * 0.3,
        { high: 0.6, edge: 0.16 },
      );
      s.noise(s.a, s.w / 2, s.h / 2, 0.025);
    },
  },
};

/** Глазурованная плитка со стороной size мм: лёгкий развод, скруглённая кромка, матовый шов. */
export function glazed(s, size, spread) {
  const fa = s.clouds(s.field(), 260, 0.012, 3);
  const list = [];
  for (let y = 0; y < s.H - 1; y += size)
    for (let x = 0; x < s.W - 1; x += size)
      list.push({
        x,
        y,
        w: size,
        h: size,
        tone: 1 - s.r() * spread,
        // плитки лежат не идеально ровно — отражения в них разные
        tx: (s.r() - 0.5) * 3,
        ty: (s.r() - 0.5) * 3,
        ox: (s.r() * s.w) | 0,
        oy: (s.r() * s.h) | 0,
      });
  s.cells(list, { gap: 3, bevel: 3, depth: 1.4, joint: 0.72, radius: 2, fa, face: 0.35 });
}

/** Добавить текстуры (см. texturePack.js). */
export function registerPatterns(defs) {
  Object.assign(PATTERNS, defs);
}

/** Какой текстурой покрыть пол из данного материала. */
export const FLOOR_TEXTURE = { parquet: 'parquet', laminate: 'laminate', tile: 'tile', stone: 'floorstone', carpet: 'carpet', concrete: 'concrete' };
export const ZONE_TEXTURE = { lawn: 'grass', paving: 'paving', deck: 'deck', gravel: 'gravel', asphalt: 'concrete', soil: 'soil' };

/** Настройка рисунка в материале three: бесшовный повтор по настоящему размеру. */
function texture(def, canvas) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1 / def.period[0], 1 / def.period[1]);
  if (def.rotate) tex.rotation = (def.rotate * Math.PI) / 180;
  tex.anisotropy = anisotropy;
  return tex;
}

function toCanvas(pixels, w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  // холст живёт в памяти процессора: рисунок сразу уходит в видеокарту, рисовать на нём нечего
  c.getContext('2d', { willReadFrequently: true }).putImageData(new ImageData(pixels, w, h), 0, 0);
  return c;
}

/**
 * Рассчитать поверхность рисунка. На быстрой графике — вчетверо меньше точек.
 * Отдельно от холста: так рисунки проверяют тесты в node.
 */
export function paintPattern(kind, lite = false) {
  const def = PATTERNS[kind];
  if (!def) return null;
  const k = lite ? 2 : 1;
  const s = new Surface(def.px[0] / k, def.px[1] / k, def.period, kind.length * 7919 + kind.charCodeAt(0));
  def.paint(s);
  return s;
}

/**
 * Карты рисунка: { map, normalMap, roughnessMap } — рельеф и блеск есть не у всех.
 * Считаются один раз, при первом обращении. lite — только цвет (быстрая графика).
 * Без браузера (тесты) — null.
 */
export function patternMaps(kind, lite = false) {
  const key = lite ? `${kind}|lite` : kind;
  if (cache.has(key)) return cache.get(key);
  const def = PATTERNS[kind];
  if (!def || typeof document === 'undefined') return null;
  const s = paintPattern(kind, lite);
  const maps = { map: texture(def, toCanvas(colorPixels(s, def.tone, def.warm), s.w, s.h)) };
  if (!lite && def.relief !== 0) maps.normalMap = texture(def, toCanvas(normalPixels(s, def.relief), s.w, s.h));
  if (!lite && def.shine) maps.roughnessMap = texture(def, toCanvas(roughPixels(s), s.w, s.h));
  maps.map.colorSpace = THREE.SRGBColorSpace;
  cache.set(key, maps);
  return maps;
}

/** Все имена рисунков — для проверок. */
export const patternNames = () => Object.keys(PATTERNS);
export const patternDef = (kind) => PATTERNS[kind];

// чёткость рисунков под углом (газон, плитка, кровля вдали): чем больше, тем меньше «мыла»
let anisotropy = 4;

/** Анизотропная фильтрация всех рисунков: View3D задаёт её по видеокарте и качеству графики. */
export function setTextureAnisotropy(n) {
  if (n === anisotropy) return;
  anisotropy = n;
  for (const maps of cache.values()) {
    for (const tex of Object.values(maps)) {
      tex.anisotropy = n;
      tex.needsUpdate = true;
    }
  }
}
