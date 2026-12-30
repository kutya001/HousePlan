/**
 * Процедурные 3D-модели мебели и объектов участка — без внешних файлов.
 * Локальная система модели: X — ширина, Y — вверх, Z — глубина; «спинка» на −Z.
 */
import * as THREE from 'three';
import { box as plainBox, cylinder, mergeGeometries, mesh, planarUV, prism3D, toGeometry } from '../meshUtils.js';
import { isDugPool, poolDepth, poolSteps, POOL_RIM, POOL_FREEBOARD } from '../../geometry/pool.js';
import { WOOD, DARK, WHITE, METAL, LINEN, STONE, setSoft, fine, box, sphere, cone, zcyl, xcyl, lathe, tube, place, ring, card, relief, slabFront, puff, lighten, darken } from './itemParts.js';
import { accent, towel } from './itemsDecor.js';
import { mat, glassMat, lampGlowMat, getQuality, TEX } from '../materials.js';
import { crownGeometry, coniferGeometry, leafMat } from '../leaves.js';
import { DEG } from '../../core/geometry.js';
import { railingGeos, beam } from './railing.js';
import { modelReady, requestModel } from '../models.js';
import { catalogItem } from '../../model/catalog.js';
import { OUTDOOR } from './itemsOutdoor.js';
import { INTERIOR, INTERIOR_KIND } from './itemsInterior.js';
import { LEISURE, LEISURE_KIND } from './itemsLeisure.js';
import { FURNITURE } from './itemsFurniture.js';
import { HOME, HOME_KIND } from './itemsHome.js';
import { TRADE } from './itemsTrade.js';
import { ARCH } from './itemsArch.js';
import { MONUMENT_ITEMS } from './itemsMonuments.js';
import { YARD, YARD_KIND } from './itemsYard.js';
import { buildGate } from './buildGates.js';
import { buildLift } from './buildLift.js';
import { podiumParts } from '../../geometry/podium.js';
import { buildMovingWalk } from './buildEscalator.js';

/**
 * Материалы мебели. Деталь получает вид по подсказке kind, по своему цвету
 * (дерево, металл) или по виду предмета (см. ITEM_KIND).
 */
const BARK = '#4d3b2c';

const KINDS = {
  wood: { roughness: 0.55, map: 'woodgrain' },
  fabric: { roughness: 0.95, map: 'fabric' },
  linen: { roughness: 0.9, map: 'fabric' },
  metal: { roughness: 0.32, metalness: 0.6 },
  chrome: { roughness: 0.18, metalness: 0.75 },
  ceramic: { roughness: 0.16 },
  lacquer: { roughness: 0.38 },
  stone: { roughness: 0.3 },
  plastic: { roughness: 0.5 },
  screen: { roughness: 0.08, metalness: 0.2 },
  mirror: { roughness: 0.05, metalness: 0.4 },
  leaf: { roughness: 0.7 },
  water: { roughness: 0.08, metalness: 0.2 },
  // мелочь на полках и столах, фартук кухни
  matte: { roughness: 0.82 },
  gloss: { roughness: 0.28 },
  tile: { roughness: 0.22, map: 'walltile' },
  // архитектура и городские предметы (itemsArch.js, itemsMonuments.js)
  marble: { roughness: 0.42 },
  granite: { roughness: 0.55 },
  masonry: { roughness: 0.88, map: 'plaster' },
  concrete: { roughness: 0.9, map: 'concrete' },
  asphalt: { roughness: 0.95, map: 'concrete' },
  brick: { roughness: 0.9, map: 'brick' },
  glaze: { roughness: 0.2 },
  bronze: { roughness: 0.45, metalness: 0.55 },
  gold: { roughness: 0.3, metalness: 0.7 },
  signal: {}, // пламя и горящий глазок светофора: светятся своим цветом (signalMat)
};

/** Основной материал предмета (его цвет из свойств). */
const ITEM_KIND = {
  sofa: 'fabric',
  sofa_corner: 'fabric',
  armchair: 'fabric',
  office_chair: 'fabric',
  rug: 'fabric',
  bed_double: 'fabric',
  bed_single: 'fabric',
  coffee_table: 'wood',
  dining_table: 'wood',
  round_table: 'wood',
  chair: 'wood',
  bookshelf: 'wood',
  nightstand: 'wood',
  wardrobe: 'wood',
  dresser: 'wood',
  desk: 'wood',
  crib: 'wood',
  tv_stand: 'wood',
  piano: 'lacquer',
  kitchen_counter: 'lacquer',
  kitchen_sink: 'lacquer',
  kitchen_island: 'lacquer',
  fridge: 'lacquer',
  stove: 'lacquer',
  washing_machine: 'lacquer',
  boiler: 'lacquer',
  water_heater: 'lacquer',
  toilet: 'ceramic',
  washbasin: 'ceramic',
  bathtub: 'ceramic',
  radiator: 'lacquer',
  towel_rail: 'chrome',
};

function kindOf(color, itemColor, itemType) {
  if (color === WOOD || color === '#a88a6a') return 'wood';
  if (color === METAL) return 'metal';
  if (color === LINEN) return 'linen';
  if (color === STONE) return 'stone';
  if (color === DARK || color === '#16181b' || color === '#1e1f22') return 'plastic';
  if (color === WHITE) return 'lacquer';
  if (!color || color === itemColor) return ITEM_KIND[itemType] || null;
  return null;
}

/** Гладкий детерминированный «шум» по направлению — бугры кроны, без случайности между сборками. */
function lumps(x, y, z, seed) {
  return (
    Math.sin(x * 3.1 + seed) * Math.sin(y * 2.7 + seed * 1.7) * 0.5 +
    Math.sin(z * 3.7 - seed * 0.6 + x * 1.3) * 0.35 +
    Math.sin((x + y + z) * 6.3 + seed * 2.1) * 0.15
  );
}

/**
 * Комок листвы: сфера с буграми (не идеальный шар — так крона выглядит живой).
 * Вершины смещаются функцией направления, поэтому стыки граней не расходятся.
 */
function foliage(r, x, y, z, sy = 1, seed = 1, rough = 0.22, center = null) {
  const g = new THREE.IcosahedronGeometry(r, 2);
  const pos = g.attributes.position;
  const nor = g.attributes.normal;
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).normalize();
    const k = 1 + rough * lumps(v.x, v.y, v.z, seed);
    const px = v.x * r * k;
    const py = v.y * r * k * sy;
    const pz = v.z * r * k;
    // нормали «от центра всей кроны»: комки освещаются как одна пышная крона, а не как шары
    if (center) n.set(px + x - center.x, (py + y - center.y) / (center.sy || 1), pz + z - center.z).normalize().lerp(v, 0.35).normalize();
    else n.copy(v);
    nor.setXYZ(i, n.x, n.y, n.z);
    pos.setXYZ(i, px, py, pz);
  }
  g.translate(x, y, z);
  return g;
}

/** Ярус ели: конус с неровным «рваным» краем лап. */
function conTier(r, h, y, seed, seg = 14) {
  const g = new THREE.ConeGeometry(r, h, seg, 1, true);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const py = pos.getY(i);
    if (py > -h / 2 + 1e-4) continue; // только нижнее кольцо
    const a = Math.atan2(pos.getZ(i), pos.getX(i));
    const k = 1 + 0.12 * Math.sin(a * 7 + seed) + 0.06 * Math.sin(a * 13 - seed);
    pos.setX(i, pos.getX(i) * k);
    pos.setZ(i, pos.getZ(i) * k);
    pos.setY(i, py - 0.05 * h * (1 + Math.sin(a * 5 + seed)));
  }
  g.computeVertexNormals();
  g.translate(0, y + h / 2, 0);
  return g;
}

/** Ветка от ствола: наклонённый цилиндр. */
function branch(len, r, y, ang, tilt) {
  const g = new THREE.CylinderGeometry(r * 0.6, r, len, 6);
  g.translate(0, len / 2, 0);
  g.rotateZ(tilt);
  g.rotateY(ang);
  g.translate(0, y, 0);
  return g;
}

const RAIL = '#3d4146';

/** Ограда по ломаной в локальных координатах модели (y — высота низа). */
function fence3(add, pts, height) {
  const g = railingGeos(
    pts.map(([x, z, y = 0]) => ({ x, y: z, h: y })),
    height,
  );
  for (const r of g.rail) add(r, '#7a5a3f');
  for (const m of g.metal) add(m, RAIL);
}

/** Рамка-накладка на стене (розетки, выключатели): лицо на +Z, задняя сторона у стены. */
function plate(add, w, h, d, c) {
  const t = d * 0.32;
  if (fine()) add(relief(w, h, [[0, 0], [0, t * 0.55], [0.0035, t], [0.0125, t], [0.0125, t - 0.004]], 0, 0, -d / 2), c);
  else add(plainBox(w, h, t, 0, 0, -d / 2 + t / 2), c);
  return -d / 2 + t;
}

const B = {
  // ── инженерия ──
  socket(add, w, d, h, c) {
    // рамка, утопленные круглые гнёзда с отверстиями и заземляющими лапками
    const z = plate(add, w, h, d, c);
    const n = Math.max(1, Math.round(w / 0.075));
    const cw = w / n;
    const R = Math.min(0.0205, cw / 2 - 0.0125);
    if (!fine()) {
      for (let i = 0; i < n; i++) add(zcyl(R, 0.006, -w / 2 + cw * (i + 0.5), h / 2, z + 0.003, 10), '#d9d9d5');
      return;
    }
    for (let i = 0; i < n; i++) {
      const x = -w / 2 + cw * (i + 0.5);
      const r = Math.min(cw, h) / 2 - 0.0135;
      add(relief(2 * r, 2 * r, [[0, -0.003], [0, 0.002], [0.002, 0.003]], x, h / 2 - r, z), c);
      add(place(lathe([[R, 0.0035], [R - 0.002, 0.0055], [R - 0.0035, 0.0042]], 0, 0, 0, 20), x, h / 2, z, { rx: Math.PI / 2 }), '#d9d9d5');
      add(zcyl(R - 0.003, 0.001, x, h / 2, z + 0.0042, 20), '#c4c4bf');
      for (const s of [-1, 1]) {
        add(zcyl(0.0026, 0.001, x + s * 0.0095, h / 2, z + 0.0056, 8), DARK);
        add(plainBox(0.006, 0.0045, 0.0016, x, h / 2 + s * (R - 0.0045) - 0.00225, z + 0.0055), METAL);
      }
    }
  },
  socket_double(add, w, d, h, c) {
    B.socket(add, w, d, h, c);
  },
  socket_kitchen(add, w, d, h, c) {
    B.socket(add, w, d, h, c);
  },
  switch(add, w, d, h, c) {
    // рамка и две клавиши, одна нажата: наклонены в разные стороны
    const z = plate(add, w, h, d, c);
    if (!fine()) {
      add(plainBox(w * 0.66, h * 0.66, 0.006, 0, h * 0.17, z + 0.003), '#e6e6e3');
      return;
    }
    const kw = w / 2 - 0.0135;
    const kh = h - 0.027;
    for (const s of [-1, 1]) add(place(relief(kw - 0.0008, kh, [[0, -0.004], [0, 0.002], [0.0015, 0.0035]], 0, -kh / 2, 0), s * kw * 0.5, h / 2, z + 0.0015, { rx: s * 0.045 }), c);
  },
  ceiling_light(add, w, d, h, c) {
    // плоский плафон на металлическом основании с кантом
    const seg = fine() ? 36 : 18;
    const oval = (g) => {
      g.scale(w / 2, h, d / 2);
      return g;
    };
    add(oval(lathe([[0.9, 0.78], [0.94, 0.8], [0.94, 0.98], [0, 0.98]], 0, 0, 0, seg)), c);
    if (fine()) add(oval(lathe([[0.965, 0.66], [1, 0.68], [1, 0.8], [0.93, 0.82]], 0, 0, 0, seg)), METAL, { kind: 'chrome' });
    add(oval(lathe([[0, 0.02], [0.35, 0.04], [0.68, 0.16], [0.88, 0.36], [0.965, 0.6], [0.965, 0.76]], 0, 0, 0, seg)), null, { glow: true });
  },
  spot_light(add, w, d, h, c) {
    add(lathe([[w * 0.38, h * 0.5], [w * 0.41, h * 0.55], [w * 0.5, h * 0.72], [w * 0.5, h * 0.9], [w * 0.44, h]], 0, 0, 0, fine() ? 22 : 14), c);
    add(cylinder(w * 0.38, 0.004, 0, h * 0.62, 0, 14), null, { glow: true });
  },
  wall_lamp(add, w, d, h, c) {
    // круглое основание на стене, гнутый кронштейн и открытый снизу абажур
    const r = Math.min(w / 2 - 0.004, d * 0.85);
    const zs = Math.max(0.005, d / 2 - r + 0.028);
    const sh = h * 0.62;
    add(zcyl(0.042, 0.014, 0, h * 0.3, -d / 2 + 0.007, 20), METAL, { kind: 'chrome' });
    add(tube([[0, h * 0.3, -d / 2 + 0.012], [0, h * 0.26, -d / 2 + 0.05], [0, h * 0.34, zs - 0.004], [0, h * 0.62, zs]], 0.006, 10, 6), METAL, { kind: 'chrome' });
    add(lathe([[r, 0], [r * 0.62, sh], [r * 0.6, sh], [r * 0.98, 0]], 0, h - sh, zs, fine() ? 26 : 14), null, { glow: true });
    if (!fine()) return;
    add(sphere(0.024, 0, h * 0.68, zs, 1.2, 1), null, { glow: true });
    add(zcyl(0.007, 0.014, 0, h * 0.3 - 0.024, -d / 2 + 0.02, 8), METAL, { kind: 'chrome' });
  },
  el_panel(add, w, d, h, c) {
    // корпус, дверца с окошком, за ним ряд автоматов; замок
    add(plainBox(w, h, d - 0.014, 0, 0, -0.007), c);
    const z = d / 2 - 0.014;
    add(slabFront(w * 0.94, h * 0.94, 0, h * 0.03, z, 0.012), lighten(c));
    const ww = w * 0.72;
    add(plainBox(ww, h * 0.26, 0.003, 0, h * 0.56, z + 0.0125), DARK);
    if (fine()) {
      const n = Math.max(4, Math.round(ww / 0.024));
      for (let i = 0; i < n; i++) {
        const x = -ww / 2 + (ww / n) * (i + 0.5);
        add(plainBox((ww / n) * 0.9, h * 0.17, 0.003, x, h * 0.605, z + 0.0155), '#e9e9e6');
        add(plainBox((ww / n) * 0.42, h * 0.05, 0.004, x, h * (i % 5 === 3 ? 0.655 : 0.685), z + 0.0185), DARK);
      }
    }
    add(zcyl(0.011, 0.008, w * 0.4, h * 0.45, z + 0.015, 12), METAL, { kind: 'chrome' });
  },
  water_point(add, w, d, h, c) {
    add(zcyl(0.035, 0.012, 0, h / 2, -d / 2 + 0.006), METAL);
    add(zcyl(0.015, d, 0, h / 2, 0, 10), c);
    add(zcyl(0.018, 0.02, 0, h / 2, d / 2 - 0.01, 10), METAL);
  },
  sewer_point(add, w, d, h, c) {
    add(zcyl(w / 2, d, 0, h / 2, 0, 14), '#8a6a52');
    add(zcyl(w / 2 - 0.012, 0.004, 0, h / 2, d / 2, 14), DARK);
  },
  floor_drain(add, w, d, h, c) {
    add(box(w, 0.008, d, 0, 0, 0), c);
    for (let i = 1; i < 5; i++) add(box(0.006, 0.004, d * 0.8, -w / 2 + (w / 5) * i, 0.008, 0), DARK);
  },
  water_heater(add, w, d, h, c) {
    // бак с выпуклыми крышками и поясами, панель с термометром, патрубки с предохранительным клапаном
    const r = Math.min(w, d) / 2;
    const seg = fine() ? 32 : 18;
    add(lathe([[0, 0], [r * 0.55, 0], [r * 0.86, 0.02], [r * 0.97, 0.05], [r, 0.09], [r, h - 0.09], [r * 0.97, h - 0.05], [r * 0.86, h - 0.02], [r * 0.55, h], [0, h]], 0, 0, 0, seg), c);
    for (const y of [0.09, h - 0.09]) if (fine()) add(ring(r, 0.0035, 0, y, 0, 'y', seg, 4), METAL);
    for (const sx of [-1, 1]) add(cylinder(0.011, 0.14, sx * 0.07, -0.13, 0, 8), METAL, { kind: 'chrome' });
    add(place(slabFront(0.15, 0.09, 0, -0.045, 0, 0.012), 0, h * 0.3, r - 0.008), '#e4e6e8');
    add(zcyl(0.026, 0.006, -0.035, h * 0.3, r + 0.0065, 20), DARK);
    if (!fine()) return;
    add(card(0.045, 0.02, 0.033, h * 0.3 - 0.004, r + 0.0065), '#7fd0b8', { paint: 'gloss' });
    add(zcyl(0.021, 0.002, -0.035, h * 0.3, r + 0.0105, 18), '#f3efe6', { paint: 'matte' });
    add(place(plainBox(0.002, 0.017, 0.001), -0.035, h * 0.3, r + 0.0122, { rz: -0.7 }), '#b5483a', { paint: 'matte' });
    for (const [sx, col] of [[-1, '#4477a5'], [1, '#b5483a']]) {
      add(cylinder(0.016, 0.02, sx * 0.07, -0.03, 0, 10), col, { paint: 'gloss' });
      add(cylinder(0.015, 0.03, sx * 0.07, -0.105, 0, 8), '#b9a06a', { paint: 'gloss' });
    }
    add(plainBox(0.008, 0.007, 0.05, -0.07, -0.088, 0.024), '#b5483a', { paint: 'gloss' });
    for (const y of [0.16, h - 0.18]) add(plainBox(r * 1.1, 0.03, 0.012, 0, y, -d / 2 + 0.007), METAL);
  },
  radiator(add, w, d, h, c) {
    // литые секции с проёмами между ними, коллекторы, вентиль с термоголовкой и подводка из стены
    const n = Math.max(3, Math.round(w / 0.08));
    const sw = (w - 0.05) / n; // справа место под вентиль
    const x0 = -w / 2;
    const soft = { r: 0.012, crown: 0, mid: 0, seg: 1, axis: 2 };
    for (let i = 0; i < n; i++) {
      const x = x0 + sw * (i + 0.5);
      add(puff(sw - 0.007, h, 0.03, x, 0, d / 2 - 0.0165, soft), c);
      if (!fine()) continue;
      add(plainBox(sw * 0.24, h - 0.08, d * 0.52, x, 0.04, 0.0), c);
      add(plainBox(sw - 0.01, h - 0.05, 0.004, x, 0.025, -d * 0.24), c);
    }
    for (const y of [0.035, h - 0.035]) add(xcyl(0.021, w - 0.062, -0.026, y, -0.004, fine() ? 10 : 6), c);
    const xv = w / 2 - 0.025;
    for (const y of [0.035, h - 0.035]) {
      add(xcyl(0.012, 0.05, xv - 0.012, y, -0.004, 8), METAL, { kind: 'chrome' });
      add(zcyl(0.009, d / 2 - 0.004, xv, y, -d / 4 - 0.002, 8), METAL, { kind: 'chrome' });
    }
    if (!fine()) return;
    for (const y of [0.035, h - 0.035]) add(zcyl(0.02, 0.004, xv, y, -d / 2 + 0.003, 12), METAL, { kind: 'chrome' });
    add(zcyl(0.017, 0.04, xv, h - 0.035, 0.022, 14), WHITE);
    add(zcyl(0.0175, 0.006, xv, h - 0.035, 0.0155, 14), DARK);
    add(xcyl(0.01, 0.008, x0 + 0.004, h - 0.035, -0.004, 6), METAL, { kind: 'chrome' });
    for (const sx of [-0.32, 0.26]) add(plainBox(0.022, 0.05, d * 0.22, sx * w, h * 0.72, -d * 0.385), METAL);
  },
  towel_rail(add, w, d, h, c) {
    // лесенка из труб: перекладины группами, крепления к стене, краны снизу, полотенце
    const z = d * 0.1;
    const xs = w / 2 - 0.016;
    for (const sx of [-1, 1]) {
      add(cylinder(0.0145, h - 0.01, sx * xs, 0.005, z, 10), c);
      add(sphere(0.0145, sx * xs, h - 0.005, z, 0.5, 1), c);
    }
    const n = Math.max(3, Math.round(h / 0.115));
    const rows = [];
    for (let i = 0; i < n; i++) if (n < 6 || i % 4 !== 3) rows.push(0.07 + ((h - 0.13) * i) / (n - 1));
    for (const y of rows) add(xcyl(0.0095, w - 0.04, 0, y, z, 8), c);
    for (const sy of [0.12, 0.88]) for (const sx of [-1, 1]) {
      add(zcyl(0.007, z + d / 2, sx * xs, h * sy, (z - d / 2) / 2, 8), METAL, { kind: 'chrome' });
      if (fine()) add(zcyl(0.017, 0.005, sx * xs, h * sy, -d / 2 + 0.003, 12), METAL, { kind: 'chrome' });
    }
    if (fine()) towel(add, w * 0.04, rows.at(-1) + 0.0095, z, w * 0.56, h * 0.44, accent(c, 4), { back: 0.75, r: 0.0145 });
  },

  roof_window(add, w, d, h, c) {
    // рама над кровлей, откос сквозь толщину крыши и стекло снаружи и изнутри
    const f = 0.07;
    add(box(w, 0.08, f, 0, 0, -d / 2 + f / 2), c);
    add(box(w, 0.08, f, 0, 0, d / 2 - f / 2), c);
    add(box(f, 0.08, d - 2 * f, -w / 2 + f / 2, 0, 0), c);
    add(box(f, 0.08, d - 2 * f, w / 2 - f / 2, 0, 0), c);
    add(box(w - 0.02, 0.012, d - 0.02, 0, 0.08, 0), lighten(c));
    add(box(w - 2 * f, 0.01, d - 2 * f, 0, 0.05, 0), null, { glass: true });
    const lin = '#ece8e1';
    add(box(w, 0.32, 0.03, 0, -0.32, -d / 2 + 0.015), lin);
    add(box(w, 0.32, 0.03, 0, -0.32, d / 2 - 0.015), lin);
    add(box(0.03, 0.32, d, -w / 2 + 0.015, -0.32, 0), lin);
    add(box(0.03, 0.32, d, w / 2 - 0.015, -0.32, 0), lin);
    add(box(w - 0.06, 0.01, d - 0.06, 0, -0.3, 0), null, { glass: true });
  },

  balcony(add, w, d, h, c) {
    // плита-консоль вровень с полом этажа и ограждение с трёх сторон
    add(box(w, 0.16, d, 0, -0.16, 0), c);
    add(box(w, 0.04, 0.06, 0, -0.2, d / 2 - 0.03), darken(c));
    fence3(
      add,
      [
        [-w / 2 + 0.04, -d / 2 + 0.05],
        [-w / 2 + 0.04, d / 2 - 0.04],
        [w / 2 - 0.04, d / 2 - 0.04],
        [w / 2 - 0.04, -d / 2 + 0.05],
      ],
      h,
    );
  },
  canopy(add, w, d, h, c) {
    // наклонная кровля козырька и два кронштейна к стене
    const p = beam({ x: 0, y: h + 0.18, z: -d / 2 }, { x: 0, y: h * 0.4, z: d / 2 }, w, 0.06);
    if (p) add(p, c);
    for (const sx of [-1, 1]) {
      const x = sx * (w / 2 - 0.18);
      const br = beam({ x, y: -0.6, z: -d / 2 + 0.03 }, { x, y: h * 0.4, z: d / 2 - 0.15 }, 0.05, 0.05);
      if (br) add(br, RAIL);
      add(box(0.05, 0.7, 0.05, x, -0.6, -d / 2 + 0.03), RAIL);
    }
  },
  podium(add, w, d, h, c, item) {
    const { deck, steps, ramp } = podiumParts(item);
    const slab = (y0, y1, top, bottom = 0) => plainBox(w, top - bottom, y1 - y0, 0, bottom, (y0 + y1) / 2);
    add(slab(deck[0], deck[1], h - 0.03), '#6f675d');
    add(slab(deck[0], deck[1] + 0.02, h, h - 0.03), c, { kind: 'wood' });
    for (const s of steps) {
      add(slab(s.y0, s.y1, s.top - 0.03), '#6f675d');
      add(slab(s.y0 + 0.004, s.y1 + 0.02, s.top, s.top - 0.03), c, { kind: 'wood' });
    }
    if (ramp) {
      const x = w / 2;
      const tri = (sx) => [{ x: sx, y: 0, z: ramp[0] }, { x: sx, y: h - 0.004, z: ramp[0] }, { x: sx, y: 0.004, z: ramp[1] }, { x: sx, y: 0, z: ramp[1] }];
      add(prism3D(tri(-x), { x: w, y: 0, z: 0 }), c, { kind: 'wood' });
    }
  },
  atrium_roof(add, w, d, h, c) {
    // борт на кровле, стальные рамы двускатного фонаря и стекло; конёк — вдоль длинной стороны
    const long = w >= d;
    const [L, S] = long ? [w, d] : [d, w];
    const P = (u, y, v) => (long ? { x: u, y, z: v } : { x: v, y, z: u });
    const curb = Math.min(0.55, h * 0.4);
    const bx = (a, b2, t, y0, u, v) => (long ? plainBox(a, t, b2, u, y0, v) : plainBox(b2, t, a, v, y0, u));
    for (const s of [-1, 1]) {
      add(bx(L, 0.14, curb, 0, 0, s * (S / 2 - 0.07)), c, { kind: 'metal' });
      add(bx(0.14, S - 0.28, curb, 0, s * (L / 2 - 0.07), 0), c, { kind: 'metal' });
    }
    const top = h - 0.05;
    const n = Math.max(2, Math.round(L / 1.25));
    const half = S / 2 - 0.09;
    for (let i = 0; i <= n; i++) {
      const u = -L / 2 + 0.07 + ((L - 0.14) * i) / n;
      for (const s of [-1, 1]) add(beam(P(u, curb, s * half), P(u, top, 0), 0.055, i % 3 ? 0.06 : 0.11), c, { kind: 'metal' });
      if (i % 3 === 0) add(beam(P(u, curb + 0.02, -half), P(u, curb + 0.02, half), 0.05, 0.05), c, { kind: 'metal' });
    }
    add(beam(P(-L / 2 + 0.07, top, 0), P(L / 2 - 0.07, top, 0), 0.09, 0.1), c, { kind: 'metal' });
    for (const s of [-1, 1]) {
      add(beam(P(-L / 2 + 0.07, (curb + top) / 2, (s * half) / 2), P(L / 2 - 0.07, (curb + top) / 2, (s * half) / 2), 0.045, 0.045), c, { kind: 'metal' });
      const q = [P(-L / 2 + 0.07, curb + 0.045, s * half), P(L / 2 - 0.07, curb + 0.045, s * half), P(L / 2 - 0.07, top + 0.045, 0), P(-L / 2 + 0.07, top + 0.045, 0)];
      const v = (p) => [p.x, p.y, p.z];
      add(toGeometry([...v(q[0]), ...v(q[1]), ...v(q[2]), ...v(q[0]), ...v(q[2]), ...v(q[3])]), c, { glass: true });
      const e = [P(s * (L / 2 - 0.08), curb, -half), P(s * (L / 2 - 0.08), curb, half), P(s * (L / 2 - 0.08), top, 0)];
      add(toGeometry(e.flatMap(v)), c, { glass: true });
    }
  },
  loggia(add, w, d, h, c) {
    // плита, глухой парапет, остекление с трёх сторон и крыша (у нижних её закрывает плита соседа сверху)
    add(plainBox(w, 0.16, d, 0, -0.16, 0), c);
    const P = 1.05; // верх парапета
    const T = 0.1;
    const top = h - 0.08;
    add(plainBox(w, P, T, 0, 0, d / 2 - T / 2), c);
    for (const s of [-1, 1]) add(plainBox(T, P, d - T, s * (w / 2 - T / 2), 0, -T / 2), c);
    add(plainBox(w, 0.08, d, 0, top, 0), c);
    const F = '#eceff1';
    const n = Math.max(2, Math.round(w / 0.8));
    const m = Math.max(1, Math.round(d / 0.8));
    const zf = d / 2 - T / 2;
    for (let i = 0; i <= n; i++) add(plainBox(0.06, top - P, 0.06, -w / 2 + T / 2 + ((w - T) * i) / n, P, zf), F, { kind: 'plastic' });
    for (const s of [-1, 1]) for (let i = 0; i < m; i++) add(plainBox(0.06, top - P, 0.06, s * (w / 2 - T / 2), P, -d / 2 + 0.03 + ((d - T) * i) / m), F, { kind: 'plastic' });
    for (const y of [P, top - 0.06]) {
      add(plainBox(w - T - 0.06, 0.05, 0.05, 0, y + 0.005, zf), F, { kind: 'plastic' });
      for (const s of [-1, 1]) add(plainBox(0.05, 0.05, d - T - 0.03, s * (w / 2 - T / 2), y + 0.005, -T / 2), F, { kind: 'plastic' });
    }
    add(plainBox(w - T, top - P, 0.012, 0, P, zf), c, { glass: true });
    for (const s of [-1, 1]) add(plainBox(0.012, top - P, d - T, s * (w / 2 - T / 2), P, -T / 2), c, { glass: true });
  },
  parking_place(add, w, d, h, c) {
    // разметка краской: две боковые линии и торец
    for (const s of [-1, 1]) add(box(0.1, h, d, s * (w / 2 - 0.05), 0, 0), c);
    add(box(w - 0.2, h, 0.1, 0, 0, -d / 2 + 0.05), c);
  },
  carport(add, w, d, h, c) {
    const n = d > 4.5 ? 3 : 2;
    for (let i = 0; i < n; i++) {
      const z = -d / 2 + 0.1 + ((d - 0.2) * i) / (n - 1);
      for (const sx of [-1, 1]) add(box(0.1, h - 0.15, 0.1, sx * (w / 2 - 0.1), 0, z), c);
    }
    // обвязка по верху и прозрачная кровля с уклоном
    for (const sx of [-1, 1]) add(box(0.1, 0.16, d, sx * (w / 2 - 0.1), h - 0.3, 0), c);
    for (let i = 0; i < 5; i++) add(box(w, 0.06, 0.06, 0, h - 0.18 + (i / 4) * -0.12, -d / 2 + 0.05 + ((d - 0.1) * i) / 4), c);
    const roof = beam({ x: 0, y: h, z: -d / 2 - 0.15 }, { x: 0, y: h - 0.25, z: d / 2 + 0.15 }, w + 0.3, 0.02);
    if (roof) add(roof, '#cfe3ea', { opacity: 0.55 });
  },

  // дымоход: кирпичный ствол (h — до верха над кровлей), оголовок и колпак
  chimney(add, w, d, h, c) {
    add(box(w, h - 0.16, d), c);
    add(box(w + 0.1, 0.1, d + 0.1, 0, h - 0.16, 0), lighten(c));
    add(box(w * 0.6, 0.06, d * 0.6, 0, h - 0.06, 0), '#2a2420');
    add(box(w + 0.16, 0.03, d + 0.16, 0, h + 0.1, 0), '#4b4f55');
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) add(box(0.03, 0.1, 0.03, (sx * w) / 2, h, (sz * d) / 2), '#4b4f55');
  },
  plant(add, w, d, h) {
    // кашпо с землёй и пышный куст из нескольких комков листвы
    add(cylinder(w * 0.28, h * 0.3, 0, 0, 0, 16, w * 0.33), '#b8734f', { kind: 'ceramic' });
    add(cylinder(w * 0.3, 0.01, 0, h * 0.28, 0, 16), '#4b3a2c');
    // стебли: листва держится на них, а не висит над кашпо
    for (const [x, z, r] of [[0, 0, 0.022], [0.07, 0.03, 0.016], [-0.07, -0.03, 0.016]]) add(cylinder(w * r, h * 0.36, w * x, h * 0.28, w * z, 8), '#6b5a3c');
    const seed = (w * 9.1 + h) % 10;
    if (cardLeaves()) {
      const blobs = [[0, 0.62, 0, 0.36], [0.16, 0.8, 0.06, 0.24], [-0.15, 0.52, -0.08, 0.24]].map(([x, y, z, q]) => ({ x: x * w, y: y * h, z: z * w, r: q * w, sy: 1.1 }));
      add(crownGeometry(blobs, { R: Math.min(w, d) / 2, y0: h * 0.3, y1: h }, { size: w * 0.34, count: 30, seed }), leafTone('#5e8f4e'), { leaf: 'leaf' });
      return;
    }
    add(foliage(w * 0.36, 0, h * 0.62, 0, 1.15, seed), '#5e8f4e');
    add(foliage(w * 0.24, w * 0.16, h * 0.8, w * 0.06, 1, seed + 2), '#6d9e58');
    add(foliage(w * 0.22, -w * 0.15, h * 0.52, -w * 0.08, 1, seed + 5), '#4f7f42');
  },
  box(add, w, d, h, c) {
    add(box(w, h, d), c);
  },
  column(add, w, d, h, c) {
    add(box(w, h, d), c);
  },

  // ── Участок ──
  tree(add, w, d, h, c) {
    // ствол сужается кверху, три ветки уходят в крону
    const R = Math.min(w, d) / 2;
    const seed = (w * 7.3 + h * 3.1) % 10;
    const trunkR = Math.max(0.09, Math.min(0.22, h * 0.025));
    add(cylinder(trunkR, h * 0.55, 0, 0, 0, 9, trunkR * 0.55), BARK);
    add(branch(R * 0.75, trunkR * 0.55, h * 0.38, 0.6, 0.85), BARK);
    add(branch(R * 0.65, trunkR * 0.5, h * 0.45, 3.4, 0.75), BARK);
    add(branch(R * 0.55, trunkR * 0.45, h * 0.5, 2.0, 0.6), BARK);
    // крона из многих комков: внизу и внутри — темнее, сверху на солнце — теплее (не белее),
    // у каждого дерева чуть свой оттенок
    const base = vary(c, seed);
    const shade = darken(base);
    const deep = darken(shade);
    const sun = sunlit(base);
    const cy = h * 0.64;
    const ry = (h * 0.5) / 2;
    if (cardLeaves()) {
      // комки разного размера с просветами между ними: силуэт неровный, как у живого дерева
      const blobs = [{ x: 0, y: h * 0.64, z: 0, r: R * 0.5, sy: ry / (R * 0.6) }];
      for (let i = 0; i < 9; i++) {
        const a = seed + i * 2.4;
        const out = R * (0.5 + 0.12 * Math.sin(seed + i * 1.7));
        blobs.push({ x: Math.cos(a) * out, y: h * (0.46 + 0.04 * i), z: Math.sin(a) * out * (1 - i * 0.035), r: R * (0.27 + 0.08 * Math.sin(i * 2.3 + seed)), sy: 0.75 });
      }
      blobs.push({ x: R * 0.1, y: h * 0.87, z: -R * 0.08, r: R * 0.3, sy: 0.9 });
      add(crownGeometry(blobs, { R, y0: h * 0.3, y1: h }, { size: Math.min(R * 0.36, 0.7), count: 44, seed }), leafTone(base), { leaf: 'leaf' });
      return;
    }
    const center = { x: 0, y: cy, z: 0, sy: ry / R };
    add(foliage(R * 0.6, 0, cy, 0, ry / (R * 0.6), seed, 0.2, center), shade);
    for (let i = 0; i < 8; i++) {
      const a = seed + i * 0.785 + 0.3 * Math.sin(i * 2.1);
      const rr = R * (0.34 + 0.07 * Math.sin(a * 3));
      const up = [-0.1, 0.05, 0.13, -0.04][i % 4];
      const out = R * (0.45 + 0.08 * Math.cos(a * 2));
      const tone = up < 0 ? deep : up > 0.1 ? sun : base;
      add(foliage(rr, Math.cos(a) * out, cy + h * up, Math.sin(a) * out, 0.85, a, 0.24, center), tone);
    }
    add(foliage(R * 0.4, R * 0.08, h * 0.84, -R * 0.06, 0.8, seed + 4, 0.22, center), sun);
    add(foliage(R * 0.26, -R * 0.3, h * 0.8, R * 0.2, 0.8, seed + 7, 0.22, center), base);
  },
  fruit_tree(add, w, d, h, c) {
    B.tree(add, w, d, h, c);
    for (let i = 0; i < 10; i++) {
      const a = i * 1.9;
      const rr = Math.min(w, d) * (0.33 + (i % 2) * 0.05);
      add(sphere(0.06, Math.cos(a) * rr, h * (0.5 + (i % 4) * 0.06), Math.sin(a) * rr, 1, 1), '#c8433a');
    }
  },
  conifer(add, w, d, h, c) {
    add(cylinder(0.12, h * 0.3, 0, 0, 0, 8, 0.06), BARK);
    const r = Math.min(w, d) / 2;
    const seed = (w * 5.1 + h) % 10;
    const base = vary(c, seed);
    if (cardLeaves()) {
      add(cylinder(0.1, h * 0.85, 0, 0, 0, 7, 0.02), BARK);
      add(coniferGeometry(r, h, { seed, tiers: Math.round(Math.min(22, 8 + h * 1.4)), boughs: 11, bottom: 0.08 }), leafTone(base), { leaf: 'needle' });
      return;
    }
    const n = 8;
    // ярусы лап: нижние шире и темнее, верхние на свету; макушка — тонкий шпиль
    for (let i = 0; i < n; i++) {
      const t = i / n;
      const tr = r * (1 - t * 0.85) * (1 + 0.05 * Math.sin(seed + i * 2.3));
      const th = h * 0.3 * (1 - t * 0.4);
      add(conTier(tr, th, h * (0.1 + t * 0.72), seed + i), i < 3 ? darken(base) : i % 2 ? base : sunlit(base));
    }
    add(cone(r * 0.08, h * 0.12, 0, h * 0.88, 0, 6), base);
  },
  bush(add, w, d, h, c) {
    // несколько комков разного размера вместо одного шара
    const seed = (w * 3.7 + d) % 10;
    const r = Math.min(w, d) / 2;
    const base = vary(c, seed);
    if (cardLeaves()) {
      const blobs = [[0, 0.5, 0, 0.72], [0.4, 0.4, 0.2, 0.5], [-0.38, 0.44, -0.18, 0.5], [0.05, 0.7, -0.3, 0.4], [-0.1, 0.36, 0.45, 0.45]].map(([x, y, z, q]) => ({ x: x * r, y: y * h, z: z * r, r: q * r, sy: Math.min(1.4, h / (1.7 * r)) }));
      add(crownGeometry(blobs, { R: r, y0: 0, y1: h }, { size: Math.min(r * 0.62, h * 0.4), count: 34, seed }), leafTone(base), { leaf: 'leaf' });
      return;
    }
    const center = { x: 0, y: h * 0.45, z: 0, sy: h / (2 * r) };
    add(foliage(r * 0.8, 0, h * 0.48, 0, (h * 0.5) / (r * 0.8), seed, 0.18, center), base);
    add(foliage(r * 0.55, r * 0.42, h * 0.38, r * 0.2, (h * 0.42) / (r * 0.55), seed + 2, 0.2, center), darken(base));
    add(foliage(r * 0.5, -r * 0.38, h * 0.42, -r * 0.18, (h * 0.45) / (r * 0.5), seed + 5, 0.2, center), sunlit(base));
    add(foliage(r * 0.4, r * 0.05, h * 0.7, -r * 0.3, (h * 0.3) / (r * 0.4), seed + 8, 0.2, center), sunlit(base));
  },
  pool(add, w, d, h, c, item) {
    // чаша из плитки в земле, ступени для входа, вода и поручни; на этаже — стоит сверху
    const t = POOL_RIM;
    const dug = isDugPool(item) || item.id === 'thumb';
    const it = { ...item, w, d, h };
    const floor = dug ? -poolDepth(it) : 0;
    const tile = '#d8ecf2';
    const rim = '#e2ddd3';
    for (const s of [-1, 1]) {
      add(box(w, h - floor - 0.05, t, 0, floor, s * (d / 2 - t / 2)), tile, { kind: 'ceramic' });
      add(box(t, h - floor - 0.05, d - 2 * t, s * (w / 2 - t / 2), floor, 0), tile, { kind: 'ceramic' });
      add(box(w + 0.06, 0.05, t + 0.06, 0, h - 0.05, s * (d / 2 - t / 2)), rim);
      add(box(t + 0.06, 0.05, d - 2 * t - 0.06, s * (w / 2 - t / 2), h - 0.05, 0), rim);
    }
    add(box(w - 2 * t, 0.06, d - 2 * t, 0, floor - 0.06, 0), tile, { kind: 'ceramic' });
    if (dug) {
      for (const st of poolSteps(it)) {
        const { x0, x1, z0, z1 } = st.local;
        add(box(x1 - x0, st.top - floor, z1 - z0, (x0 + x1) / 2, floor, 0), tile, { kind: 'ceramic' });
      }
      const x = -w / 2 + t;
      const hz = Math.min(0.8, d / 2 - t - 0.05);
      for (const s of [-1, 1])
        add(tube([[x - 0.12, h, s * hz], [x - 0.1, h + 0.7, s * hz], [x + 0.15, h + 0.8, s * hz], [x + 0.5, h + 0.35, s * hz], [x + 0.6, h - 0.3, s * hz]], 0.02, 20, 8), METAL, { kind: 'chrome' });
    }
    add(plainBox(w - 2 * t, 0.01, d - 2 * t, 0, Math.max(0.02, h - POOL_FREEBOARD), 0), c, { opacity: 0.55, kind: 'water' });
  },
};

/** Освещённая солнцем листва: теплее и чуть светлее, но не белая. */
function sunlit(hex) {
  const c = new THREE.Color(hex);
  c.lerp(new THREE.Color('#b9cc5a'), 0.22);
  return `#${c.getHexString()}`;
}

/** Листва карточками — на обычной и высокой графике, если текстуры включены. */
const cardLeaves = () => TEX.on && getQuality() !== 'low';

/** Рисунок листьев темнит цвет — компенсируем, чтобы крона осталась цвета из свойств. */
function leafTone(hex) {
  const c = new THREE.Color(hex);
  // живая листва приглушённее «кнопочного» зелёного
  const l = c.r * 0.3 + c.g * 0.6 + c.b * 0.1;
  c.lerp(new THREE.Color(l, l, l * 0.8), 0.28).multiplyScalar(1.6);
  for (const k of ['r', 'g', 'b']) c[k] = Math.min(1, c[k]);
  return `#${c.getHexString()}`;
}

/** Свой оттенок у каждого дерева: ±8 % яркости и лёгкий сдвиг тона. */
function vary(hex, seed) {
  const c = new THREE.Color(hex);
  const hsl = {};
  c.getHSL(hsl);
  const k = Math.sin(seed * 12.9898) * 0.5;
  c.setHSL(hsl.h + k * 0.03, hsl.s * (1 + k * 0.1), hsl.l * (1 + k * 0.16));
  return `#${c.getHexString()}`;
}

/**
 * Модель объекта. Детали одного цвета объединяются в одну геометрию.
 * @returns {THREE.Group}
 */
// навесы, козырьки, пергола, ограждения — виды одного предмета
Object.assign(B, FURNITURE, OUTDOOR, INTERIOR, LEISURE, HOME, TRADE, YARD, ARCH, MONUMENT_ITEMS);
Object.assign(ITEM_KIND, INTERIOR_KIND, LEISURE_KIND, HOME_KIND, YARD_KIND);

/**
 * Материал для деталей, раскрашенных по вершинам (opts.paint): много цветов — одно обращение
 * к видеокарте. Белая копия обычного материала, цвет даёт геометрия.
 */
const painted = new WeakMap();
const signalMat = new THREE.MeshBasicMaterial({ vertexColors: true });
signalMat.userData.shared = true;
function paintMat(base) {
  if (!painted.has(base)) {
    const m = base.clone();
    m.vertexColors = true;
    painted.set(base, m);
  }
  return painted.get(base);
}

/**
 * Куда идут волокна у деревянной детали: у ножек, стоек, дверей и боковин — снизу вверх,
 * у брусков, вытянутых вглубь, — вдоль бруска. tall — высокий предмет (шкаф, стеллаж):
 * у него вертикальны и широкие щиты.
 */
function grainOf(g, tall) {
  g.computeBoundingBox();
  const { x, y, z } = g.boundingBox.getSize(new THREE.Vector3());
  const side = Math.max(x, z);
  return { count: (g.index || g.attributes.position).count, up: y > side * (tall ? 0.7 : 1.4), deep: z > x * 1.4 };
}

/**
 * Рисунок по осям детали. Почти горизонтальные грани берут его прямо из плана: у складок одеяла
 * и выпуклых сидений наклон граней гуляет, и переплетение ткани поворачивалось бы на каждой.
 * grain — волокна по деталям (grainOf) в том же порядке, в каком они склеены; у ткани его нет.
 */
function alignPattern(g, grain) {
  const { position: p, uv } = g.attributes;
  const [a, b, c, n] = [0, 1, 2, 3].map(() => new THREE.Vector3());
  let part = 0;
  let end = grain ? grain[0].count : Infinity;
  for (let i = 0; i + 2 < p.count; i += 3) {
    while (i >= end) end += grain[++part].count;
    a.fromBufferAttribute(p, i);
    n.subVectors(b.fromBufferAttribute(p, i + 1), a).cross(c.fromBufferAttribute(p, i + 2).sub(a));
    const flat = n.y * n.y >= n.lengthSq() * 0.5;
    const turn = grain && (flat ? grain[part].deep : grain[part].up);
    for (let k = i; k < i + 3; k++) {
      const u = flat ? p.getX(k) : uv.getX(k);
      const v = flat ? p.getZ(k) : uv.getY(k);
      if (turn) uv.setXY(k, v, u);
      else uv.setXY(k, u, v);
    }
  }
}

/** Набор треугольников → геометрия three: точки и нормали, цвет вершин добавит paintVertices. */
function trisGeometry(t) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(t.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(t.nor, 3));
  return g;
}

/** Цвет вершин склеенной геометрии: tints = [[цвет или готовые числа, число вершин], …] по порядку деталей. */
function paintVertices(g, tints) {
  const a = new Float32Array(g.attributes.position.count * 3);
  const c = new THREE.Color();
  let at = 0;
  for (const [color, n] of tints) {
    if (Array.isArray(color)) {
      a.set(color, at);
      at += color.length;
      continue;
    }
    c.set(color);
    for (let i = 0; i < n; i++, at += 3) a.set([c.r, c.g, c.b], at);
  }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
}

export function buildItem(item, baseY, elevation = item.elevation || 0, tilt = null) {
  if (item.type === 'custom') return buildCustom(item, baseY, elevation);
  if (item.type === 'moving_walk') return buildMovingWalk(item, baseY + elevation);
  if (item.type === 'lift') return buildLift(item, baseY + elevation);
  if (catalogItem(item.type)?.fenceGate) return buildGate(item, baseY + elevation);
  setSoft(getQuality() !== 'low');
  const parts = new Map();
  const add = (geom, color, opts = {}) => {
    if (!geom) return; // брус нулевой длины
    const kind = opts.paint ?? opts.kind ?? kindOf(color, item.color, item.type);
    const key = opts.material ? opts.material.uuid : opts.paint ? `paint|${opts.paint}` : opts.leaf ? `leaf|${parts.size}` : opts.glass ? 'glass' : opts.glow ? 'glow' : `${color || item.color}|${opts.opacity ?? 1}|${kind || ''}`;
    if (!parts.has(key)) parts.set(key, { geoms: [], tints: [], color: color || item.color, opts: { ...opts, kind } });
    parts.get(key).geoms.push(geom.col ? trisGeometry(geom) : geom);
    // набор треугольников (geometry/cityTris.js) приходит уже раскрашенным по вершинам
    if (geom.col) parts.get(key).tints.push([geom.col, geom.pos.length / 3]);
    else if (opts.paint) parts.get(key).tints.push([color || item.color, (geom.index || geom.attributes.position).count]);
  };
  const fn = B[item.type] || B.box;
  fn(add, item.w, item.d, item.h, item.color || '#c9c3b8', item);
  const group = new THREE.Group();
  for (const p of parts.values()) {
    const k = KINDS[p.opts.kind];
    const mapped = k?.map && TEX.on && !p.opts.leaf;
    const grain = mapped && p.opts.kind === 'wood' ? p.geoms.map((x) => grainOf(x, item.h > 1.2)) : null;
    let g = mergeGeometries(p.geoms);
    if (!g) continue;
    // дерево и ткань — с рисунком: UV в метрах по граням
    if (mapped) {
      g = planarUV(g);
      alignPattern(g, grain);
    }
    if (p.opts.paint) paintVertices(g, p.tints);
    const material = p.opts.material
      ? p.opts.material // готовый: вывеска с надписью (signText.js)
      : p.opts.paint === 'signal'
      ? signalMat
      : p.opts.paint
      ? paintMat(mat('#ffffff', { roughness: k?.roughness, metalness: k?.metalness, map: k?.map }))
      : p.opts.leaf
      ? leafMat(p.color, p.opts.leaf)
      : p.opts.glass
      ? glassMat()
      : p.opts.glow
        ? lampGlowMat
        : mat(p.color, { opacity: p.opts.opacity, roughness: k?.roughness, metalness: k?.metalness, map: k?.map });
    group.add(mesh(g, material, { kind: 'item', id: item.id }, { cast: !p.opts.glass && !p.opts.glow }));
  }
  group.position.set(item.x, baseY + elevation, item.y);
  group.rotation.y = -(item.rotation || 0) * DEG;
  // мансардное окно ложится в плоскость ската h = a·x + b·y + c при любом повороте
  if (tilt) {
    const n = new THREE.Vector3(-tilt.a, 1, -tilt.b).normalize();
    const align = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), n);
    const yaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -(item.rotation || 0) * DEG);
    group.quaternion.copy(align.multiply(yaw));
  }
  group.userData.ref = { kind: 'item', id: item.id };
  return group;
}

/** Своя модель: копия загруженной, растянутая под размеры предмета; пока грузится — полупрозрачная коробка. */
function buildCustom(item, baseY, elevation) {
  const group = new THREE.Group();
  const src = modelReady(item.model);
  const ref = { kind: 'item', id: item.id };
  if (src) {
    const s = src.userData.size;
    const copy = src.clone(true);
    copy.scale.set(item.w / s.w, item.h / s.h, item.d / s.d);
    copy.traverse((o) => {
      if (o.isMesh) o.userData.ref = ref;
    });
    group.add(copy);
  } else {
    requestModel(item.model);
    group.add(mesh(box(item.w, item.h, item.d), mat(item.color || '#b8c4d0', { opacity: 0.45 }), ref, { cast: false }));
  }
  group.position.set(item.x, baseY + elevation, item.y);
  group.rotation.y = -(item.rotation || 0) * DEG;
  group.userData.ref = ref;
  return group;
}
