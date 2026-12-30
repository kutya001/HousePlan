/**
 * Окружение: трава и цветы на газоне, перелески, кустики и камни на лугу за участком, горы на горизонте.
 * Всё — InstancedMesh (одна отрисовка на вид), расставлено детерминированно: картинка не «прыгает»
 * между пересборками. На графике «Быстро» травы и перелесков меньше, горы — всегда.
 * В клик, столкновения и выгрузку 3D-модели не попадает.
 */
import * as THREE from 'three';
import { bboxOf, pointInPolygon, distToPolygonEdges, polygonSignedArea } from '../core/geometry.js';
import { SITE_LEVEL, groundLevel } from '../model/project.js';
import { catalogItem } from '../model/catalog.js';
import { levelFootprints, levelYards } from '../geometry/roomDetect.js';
import { excavationOutlines } from '../geometry/excavation.js';
import { foundationOf } from '../model/foundation.js';
import { TEX } from './materials.js';
import { rng } from './random.js';
import { crownGeometry, coniferGeometry, leafMat } from './leaves.js';

const PLANTS = new Set(['tree', 'conifer', 'fruit_tree', 'bush', 'height_mark']);
const DENSITY = { low: 1, medium: 5, high: 10 }; // пучков травы на м²
const FAR_TREES = { low: 90, medium: 220, high: 360 };
const EDGE_GRASS = { low: 0, medium: 4, high: 5 }; // пучков на метр забора
/** Луг у участка: пучков высокой травы, кустиков, камней. На «Быстро» — ничего. */
const MEADOW = { medium: { grass: 260, bush: 34, rock: 22 }, high: { grass: 480, bush: 60, rock: 36 } };

const noRaycast = (o) => {
  o.raycast = () => {};
  o.userData.scenery = true;
  return o;
};

/**
 * Где растёт трава: внутри участка, не на дорожках и покрытиях, не у дома
 * (пятно, отмостка, приямки) и не под постройками участка.
 * @returns {(p) => boolean}
 */
function lawnTest(project) {
  const b = project.site.boundary;
  const zones = project.zones.filter((z) => z.material !== 'lawn').map((z) => ({ poly: z.points, bb: bboxOf(z.points) }));
  const ground = groundLevel(project);
  const fps = [];
  for (const lvl of new Set([project.levels[0], ground])) if (lvl) fps.push(...levelFootprints(project.walls.filter((w) => w.levelId === lvl.id)));
  const yards = ground ? levelYards(project, ground.id).map((y) => y.open) : []; // во дворе трава растёт
  fps.push(...excavationOutlines(project));
  const pad = (foundationOf(project).blind || 0) + 0.15;
  const houses = fps.map((poly) => ({ poly, bb: bboxOf(poly) }));
  const items = project.items
    .filter((it) => it.levelId === SITE_LEVEL && !PLANTS.has(it.type) && !catalogItem(it.type)?.fenceGate)
    .map((it) => ({ x: it.x, y: it.y, r: Math.hypot(it.w, it.d) / 2 + 0.1 }));
  const inBox = (p, q, m) => p.x > q.minX - m && p.x < q.maxX + m && p.y > q.minY - m && p.y < q.maxY + m;
  return (p) => {
    if (!pointInPolygon(p, b) || distToPolygonEdges(p, b) < 0.12) return false;
    if (zones.some((z) => inBox(p, z.bb, 0.05) && (pointInPolygon(p, z.poly) || distToPolygonEdges(p, z.poly) < 0.05))) return false;
    if (!yards.some((y) => pointInPolygon(p, y) && distToPolygonEdges(p, y) > pad) && houses.some((h) => inBox(p, h.bb, pad) && (pointInPolygon(p, h.poly) || distToPolygonEdges(p, h.poly) < pad))) return false;
    return !items.some((it) => Math.hypot(p.x - it.x, p.y - it.y) < it.r);
  };
}

/** Точки газона, где можно посадить траву, — равномерно по участку. */
export function lawnSpots(project, density, terrainAt = null, seed = 7) {
  const bb = bboxOf(project.site.boundary);
  const r = rng(seed);
  const step = 1 / Math.sqrt(Math.max(0.01, density));
  const grows = lawnTest(project);
  const out = [];
  const max = 24000;
  for (let y = bb.minY + step / 2; y < bb.maxY; y += step) {
    for (let x = bb.minX + step / 2; x < bb.maxX; x += step) {
      const p = { x: x + (r() - 0.5) * step, y: y + (r() - 0.5) * step };
      const s = r();
      const turn = r();
      if (!grows(p)) continue;
      out.push({ x: p.x, y: p.y, z: terrainAt ? terrainAt(p.x, p.y) : 0, s, turn });
      if (out.length >= max) return out;
    }
  }
  return out;
}

/**
 * Трава, до которой не достаёт косилка: полоска у забора (выше) и вдоль дорожек (гуще).
 * tall — во сколько раз пучок выше обычного; perM — пучков на метр края.
 */
export function edgeSpots(project, perM, terrainAt = null, seed = 19) {
  const r = rng(seed);
  const grows = lawnTest(project);
  const out = [];
  const max = 2200;
  const walk = (poly, side, near, far, tall, k) => {
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      const c = poly[(i + 1) % poly.length];
      const L = Math.hypot(c.x - a.x, c.y - a.y);
      const n = Math.floor(L * k);
      for (let j = 0; j < n && out.length < max; j++) {
        const s = ((j + r()) / n) * L;
        // у самого края гуще
        const u = side * (near + (far - near) * r() ** 1.6);
        const h = tall * (0.75 + r() * 0.5);
        const turn = r();
        const p = { x: a.x + ((c.x - a.x) * s + (c.y - a.y) * u) / L, y: a.y + ((c.y - a.y) * s - (c.x - a.x) * u) / L };
        if (L > 0.2 && grows(p)) out.push({ x: p.x, y: p.y, z: terrainAt ? terrainAt(p.x, p.y) : 0, s: r(), turn, tall: h });
      }
    }
  };
  // «наружу» для обхода по часовой стрелке и против — разные стороны
  const outside = (poly) => (polygonSignedArea(poly) > 0 ? 1 : -1);
  const b = project.site.boundary;
  if (project.site.fence?.enabled) walk(b, -outside(b), 0.13, 0.42, 1.75, perM);
  for (const z of project.zones) if (z.material !== 'lawn' && z.material !== 'water' && z.points.length > 2) walk(z.points, outside(z.points), 0.055, 0.2, 1.15, perM * 0.8);
  return out;
}

/** Пучок травы: изогнутые травинки веером, у корня темнее, кончики светлее. Размеры — метры. */
function tuftGeometry(blades = 7, { h0 = 0.07, h1 = 0.145, bend = 0.1, spread = 0.05 } = {}) {
  const pos = [];
  const col = [];
  const r = rng(3);
  const tri = (a, b, c, ka, kb, kc) => {
    pos.push(...a, ...b, ...c);
    for (const k of [ka, kb, kc]) col.push(k, k, k * 0.94);
  };
  for (let i = 0; i < blades; i++) {
    const a = (i / blades) * Math.PI * 2 + r() * 0.7;
    const lean = bend * (0.3 + r() * 0.7);
    const hgt = h0 + r() * (h1 - h0);
    const w = 0.0055 + r() * 0.003;
    const dx = Math.cos(a);
    const dz = Math.sin(a);
    const ox = dx * spread * r();
    const oz = dz * spread * r();
    const at = (t, s) => {
      const bend = lean * t * t;
      const q = w * (1 - t * 0.45) * s;
      return [ox + dx * bend - dz * q, hgt * t, oz + dz * bend + dx * q];
    };
    const tip = [ox + dx * lean, hgt, oz + dz * lean];
    tri(at(0, 1), at(0, -1), at(0.55, 1), 0.78, 0.78, 0.98);
    tri(at(0, -1), at(0.55, -1), at(0.55, 1), 0.78, 0.98, 0.98);
    tri(at(0.55, 1), at(0.55, -1), tip, 0.98, 0.98, 1.2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  // нормали травы — вверх: пучки освещаются как газон, без чёрных изнанок
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  return g;
}

/** Материал травинок: цвет — в вершинах, изнанка светится как лицо. */
function bladeMat() {
  const m = new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: 1, side: THREE.DoubleSide });
  m.customProgramCacheKey = () => 'grass-blade';
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace(/gl_FrontFacing \? 1\.0 : - ?1\.0/, '1.0'));
  };
  m.userData.scenery = true;
  return m;
}

/** Трава и полевые цветы на газоне участка. */
export function buildLawnDetail(project, quality = 'medium', terrainAt = null) {
  const group = new THREE.Group();
  group.name = 'lawn-detail';
  const spots = lawnSpots(project, DENSITY[quality] ?? DENSITY.medium, terrainAt);
  if (!spots.length) return group;
  const flowers = spots.filter((p, i) => i % 41 === 3);
  if (EDGE_GRASS[quality]) spots.push(...edgeSpots(project, EDGE_GRASS[quality], terrainAt));
  const grassMat = bladeMat();
  const grass = new THREE.InstancedMesh(tuftGeometry(quality === 'high' ? 9 : quality === 'low' ? 4 : 6), grassMat, spots.length);
  const flowerMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.8 });
  const fl = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.022, 1), flowerMat, Math.max(1, flowers.length));
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const c = new THREE.Color();
  const greens = ['#739c4d', '#7da754', '#698f45', '#88a75b', '#7a9b4b'].map((h) => new THREE.Color(h));
  spots.forEach((p, i) => {
    const k = 0.7 + p.s * 0.7;
    q.setFromAxisAngle(up, p.turn * Math.PI * 2);
    m.compose(new THREE.Vector3(p.x, p.z + 0.01, p.y), q, new THREE.Vector3(k, k * (0.8 + p.turn * 0.5) * (p.tall || 1), k));
    grass.setMatrixAt(i, m);
    c.copy(greens[i % greens.length]);
    grass.setColorAt(i, c);
  });
  const palette = ['#f4f1e6', '#f2cf4a', '#b48ad8', '#6f8fe0', '#f08aa8'].map((h) => new THREE.Color(h));
  flowers.forEach((p, i) => {
    const k = 0.8 + p.s * 0.6;
    m.compose(new THREE.Vector3(p.x + 0.03, p.z + 0.09 + p.s * 0.05, p.y), q.identity(), new THREE.Vector3(k, k * 0.7, k));
    fl.setMatrixAt(i, m);
    fl.setColorAt(i, palette[i % palette.length]);
  });
  fl.count = flowers.length;
  for (const im of [grass, fl]) {
    im.castShadow = false;
    im.receiveShadow = true;
    im.frustumCulled = false;
    im.userData.noAO = true;
    group.add(noRaycast(im));
  }
  return group;
}

/** Крона дальнего дерева в единичных размерах. */
function farCrown() {
  const blobs = [{ x: 0, y: 0, z: 0, r: 0.62, sy: 1.1 }];
  for (let i = 0; i < 5; i++) blobs.push({ x: Math.cos(i * 1.257) * 0.5, y: [-0.25, 0.2, -0.05, 0.3, 0.05][i], z: Math.sin(i * 1.257) * 0.5, r: 0.42, sy: 0.9 });
  return crownGeometry(blobs, { R: 1, y0: -1, y1: 1 }, { size: 0.62, count: 18, seed: 2 });
}

/** Перелески на лугу за забором: лиственные кроны, ели и стволы — три отрисовки. */
export function buildFarTrees(project, quality = 'medium', terrainAt = null) {
  const group = new THREE.Group();
  group.name = 'far-trees';
  const bb = bboxOf(project.site.boundary);
  const cx = (bb.minX + bb.maxX) / 2;
  const cy = (bb.minY + bb.maxY) / 2;
  const inner = Math.max(bb.w, bb.h) / 2 + 10;
  const outer = inner + 110;
  const n = FAR_TREES[quality] ?? FAR_TREES.medium;
  const r = rng(1234);
  // рощами: центры групп, вокруг них деревья
  const groves = Array.from({ length: Math.ceil(n / 9) }, () => {
    const a = r() * Math.PI * 2;
    const d = inner + 6 + r() * (outer - inner);
    return { x: cx + Math.cos(a) * d, y: cy + Math.sin(a) * d };
  });
  const trees = [];
  for (let i = 0; i < n; i++) {
    const g = groves[i % groves.length];
    const a = r() * Math.PI * 2;
    const d = r() * 9;
    const x = g.x + Math.cos(a) * d;
    const y = g.y + Math.sin(a) * d;
    if (x > bb.minX - 6 && x < bb.maxX + 6 && y > bb.minY - 6 && y < bb.maxY + 6) continue;
    trees.push({ x, y, z: terrainAt ? terrainAt(x, y) : 0, h: 6 + r() * 9, conifer: r() < 0.35, tone: r() });
  }
  const dec = trees.filter((t) => !t.conifer);
  const con = trees.filter((t) => t.conifer);
  // на «Быстро» и без текстур — простые кроны; иначе листва из карточек
  const cards = quality !== 'low' && TEX.on;
  const crownG = cards ? farCrown() : new THREE.IcosahedronGeometry(1, 1);
  const coneG = cards ? coniferGeometry(1, 1, { seed: 3, tiers: 9, boughs: 7, bottom: 0.06 }) : new THREE.ConeGeometry(1, 1, 7).translate(0, 0.5, 0);
  const trunkG = new THREE.CylinderGeometry(0.06, 0.1, 1, 5);
  trunkG.translate(0, 0.5, 0);
  const plainMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, flatShading: true });
  const trunkMat = new THREE.MeshStandardMaterial({ color: '#4d3b2c', roughness: 1 });
  const crowns = new THREE.InstancedMesh(crownG, cards ? leafMat('#ffffff') : plainMat, Math.max(1, dec.length));
  const cones = new THREE.InstancedMesh(coneG, cards ? leafMat('#ffffff', 'needle') : plainMat, Math.max(1, con.length));
  const trunks = new THREE.InstancedMesh(trunkG, trunkMat, Math.max(1, trees.length));
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const c = new THREE.Color();
  const decColors = (cards ? ['#7ba552', '#88ad59', '#6d9649', '#95b161', '#82a553'] : ['#5d8a3c', '#6b9443', '#4f7a35', '#7a9a48', '#668c3f']).map((h) => new THREE.Color(h));
  const conColors = (cards ? ['#54805a', '#5d8a60', '#4a7450'] : ['#2f5a3a', '#355f3c', '#2a4f35']).map((h) => new THREE.Color(h));
  const up = new THREE.Vector3(0, 1, 0);
  const turn = (t) => q.setFromAxisAngle(up, t.tone * 40);
  dec.forEach((t, i) => {
    const R = t.h * 0.34;
    m.compose(new THREE.Vector3(t.x, t.z + t.h * 0.6, t.y), turn(t), new THREE.Vector3(R, R * 1.15, R));
    crowns.setMatrixAt(i, m);
    crowns.setColorAt(i, c.copy(decColors[Math.floor(t.tone * decColors.length)]));
  });
  con.forEach((t, i) => {
    const R = t.h * 0.2;
    m.compose(new THREE.Vector3(t.x, t.z + t.h * 0.08, t.y), turn(t), new THREE.Vector3(R * 1.15, t.h * 0.92, R * 1.15));
    cones.setMatrixAt(i, m);
    cones.setColorAt(i, c.copy(conColors[Math.floor(t.tone * conColors.length)]));
  });
  trees.forEach((t, i) => {
    m.compose(new THREE.Vector3(t.x, t.z, t.y), q.identity(), new THREE.Vector3(t.h * 0.06 + 0.6, t.h * 0.45, t.h * 0.06 + 0.6));
    trunks.setMatrixAt(i, m);
  });
  crowns.count = dec.length;
  cones.count = con.length;
  trunks.count = trees.length;
  for (const im of [crowns, cones, trunks]) {
    im.castShadow = false;
    im.receiveShadow = false;
    im.userData.noAO = true;
    group.add(noRaycast(im));
  }
  if (MEADOW[quality]) for (const im of buildMeadow(project, MEADOW[quality], terrainAt, cards)) group.add(im);
  return group;
}

/** Валун: сплюснутый многогранник с неровными гранями, наполовину в земле. */
function rockGeometry() {
  const g = new THREE.IcosahedronGeometry(1, 1);
  const pos = g.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    // сдвиг зависит только от места вершины — соседние грани не расходятся
    const k = 1 + 0.16 * Math.sin(v.x * 5.1 + v.y * 3.7) + 0.13 * Math.sin(v.z * 6.3 - v.x * 2.9 + 1.3);
    pos.setXYZ(i, v.x * k, v.y * k * 0.62, v.z * k * 0.86);
  }
  g.computeVertexNormals();
  return g;
}

/**
 * Луг сразу за участком: пучки высокой травы, низкие кустики и камни — ближе к забору гуще.
 * Без них между забором и перелеском лежит ровная зелёная плоскость.
 */
function buildMeadow(project, count, terrainAt, cards) {
  const b = project.site.boundary;
  const bb = bboxOf(b);
  const r = rng(77);
  const cx = (bb.minX + bb.maxX) / 2;
  const cy = (bb.minY + bb.maxY) / 2;
  const outside = (p, gap) => !pointInPolygon(p, b) && distToPolygonEdges(p, b) > gap;
  /** Случайная точка луга: в полосе reach метров вокруг участка, к забору чаще. */
  const spot = (gap, reach) => {
    for (let k = 0; k < 12; k++) {
      const a = r() * Math.PI * 2;
      const d = gap + r() ** 1.5 * reach;
      const ex = Math.cos(a);
      const ey = Math.sin(a);
      // от края прямоугольника участка по лучу из середины
      const t = Math.min(Math.abs(bb.w / 2 / (ex || 1e-6)), Math.abs(bb.h / 2 / (ey || 1e-6)));
      const p = { x: cx + ex * (t + d), y: cy + ey * (t + d) };
      if (outside(p, gap)) return { ...p, z: terrainAt ? terrainAt(p.x, p.y) : 0 };
    }
    return null;
  };
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const c = new THREE.Color();
  const make = (geo, material, list, colors) => {
    const im = new THREE.InstancedMesh(geo, material, Math.max(1, list.length));
    list.forEach((p, i) => {
      q.setFromEuler(e.set(p.tilt || 0, p.turn * Math.PI * 2, 0));
      m.compose(new THREE.Vector3(p.x, p.z + p.y0, p.y), q, new THREE.Vector3(p.kx, p.ky, p.kx));
      im.setMatrixAt(i, m);
      im.setColorAt(i, c.set(colors[i % colors.length]).multiplyScalar(0.88 + p.tone * 0.24));
    });
    im.count = list.length;
    im.castShadow = false;
    im.receiveShadow = false;
    im.frustumCulled = false;
    im.userData.noAO = true;
    return noRaycast(im);
  };
  const many = (n, gap, reach, props) => Array.from({ length: n }, () => spot(gap, reach)).filter(Boolean).map((p) => ({ ...p, turn: r(), tone: r(), y0: 0, ...props() }));
  // высокая трава растёт куртинами, а не поодиночке
  const grass = [];
  for (const p of many(Math.ceil(count.grass / 8), 0.5, 40, () => ({ k: 0.5 + r() * 1.1 }))) {
    for (let i = 0; i < 8; i++) {
      const a = r() * Math.PI * 2;
      const d = Math.sqrt(r()) * p.k;
      const s = { x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d };
      const k = 1.25 - (d / p.k) * 0.55 + r() * 0.2;
      if (outside(s, 0.3)) grass.push({ ...p, ...s, z: terrainAt ? terrainAt(s.x, s.y) : 0, kx: k, ky: k, turn: r(), tone: p.tone * 0.5 + r() * 0.5 });
    }
  }
  const bushes = many(count.bush, 1.4, 60, () => {
    const k = 0.45 + r() * 0.6;
    return { kx: k, ky: k * (0.7 + r() * 0.3) };
  });
  // камни — по одному и кучками по два-три
  const rocks = [];
  for (const p of many(Math.ceil(count.rock / 2), 0.8, 45, () => ({ k: 0.14 + r() ** 2 * 0.42 }))) {
    const n = r() < 0.45 ? 1 : r() < 0.6 ? 2 : 3;
    for (let i = 0; i < n && rocks.length < count.rock; i++) {
      const k = p.k * (i ? 0.35 + r() * 0.3 : 1);
      const a = r() * Math.PI * 2;
      const s = { x: p.x + (i ? Math.cos(a) * p.k * 1.4 : 0), y: p.y + (i ? Math.sin(a) * p.k * 1.4 : 0) };
      if (outside(s, 0.6)) rocks.push({ ...p, ...s, z: terrainAt ? terrainAt(s.x, s.y) : 0, y0: k * 0.12, kx: k, ky: k, tilt: (r() - 0.5) * 0.4, turn: r(), tone: r() });
    }
  }
  const crown = cards
    ? crownGeometry([{ x: 0, y: 0.4, z: 0, r: 0.5, sy: 0.8 }, { x: 0.35, y: 0.28, z: 0.2, r: 0.36, sy: 0.8 }, { x: -0.3, y: 0.3, z: -0.25, r: 0.38, sy: 0.8 }], { R: 1, y0: -0.12, y1: 1 }, { size: 0.5, count: 10, seed: 5 })
    : new THREE.IcosahedronGeometry(0.6, 1).translate(0, 0.35, 0);
  return [
    make(tuftGeometry(9, { h0: 0.2, h1: 0.46, bend: 0.2, spread: 0.13 }), bladeMat(), grass, ['#86a052', '#7b9a4e', '#929f58', '#6f924a']),
    make(crown, cards ? leafMat('#ffffff') : new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, flatShading: true }), bushes, ['#7d9f55', '#6f9650', '#8ea65c']),
    make(rockGeometry(), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.95 }), rocks, ['#9b988f', '#8c8a84', '#a8a294']),
  ];
}

/** Высота гребня гор по углу (рад): плавные вершины; на юге (Ала-Тоо у Бишкека) — выше. */
export function ridgeHeight(a, layer = 0) {
  const n = Math.sin(a * 3 + layer) * 0.35 + Math.sin(a * 7.3 + 1.7 + layer) * 0.25 + Math.sin(a * 17.1 + 0.4) * 0.12 + Math.sin(a * 41 + layer * 3) * 0.05;
  const south = Math.max(0, Math.sin(a)); // a = π/2 — юг (+y плана)
  return (55 + 70 * (n + 0.6)) * (0.55 + 0.9 * south) * (layer ? 1.25 : 1);
}

/**
 * Горы на горизонте: два хребта-кольца без тумана, окрашенные «воздушной перспективой»
 * (дальний — светлее и голубее), со снегом на вершинах. Цвет дымки и ночь — setMountainLight.
 */
export function buildMountains() {
  const group = new THREE.Group();
  group.name = 'mountains';
  const rock = new THREE.Color('#6f7f86');
  const snow = new THREE.Color('#f3f6f8');
  const haze = new THREE.Color('#dde7ee');
  for (const [layer, R, mix] of [[1, 1700, 0.62], [0, 1150, 0.38]]) {
    const N = 360;
    const pos = [];
    const col = [];
    const idx = [];
    for (let i = 0; i <= N; i++) {
      const a = (i / N) * Math.PI * 2;
      const h = ridgeHeight(a, layer);
      const x = Math.cos(a);
      const z = Math.sin(a);
      const rows = [
        [-40, 0],
        [h * 0.55, 0.55],
        [h, 1],
      ];
      for (const [y, t] of rows) {
        // чуть ближе к зрителю у подножия — склон, а не стена
        const rr = R * (1 - (1 - t) * 0.04);
        pos.push(x * rr, y, z * rr);
        const cc = rock.clone().lerp(new THREE.Color('#8b9a8a'), 1 - t);
        if (t === 1 && h > 120) cc.lerp(snow, Math.min(1, (h - 120) / 60));
        cc.lerp(haze, mix + (1 - t) * 0.25);
        col.push(cc.r, cc.g, cc.b);
      }
      if (i < N) {
        const k = i * 3;
        for (const [a0, a1] of [[0, 1], [1, 2]]) idx.push(k + a0, k + 3 + a0, k + a1, k + a1, k + 3 + a0, k + 3 + a1);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    const m = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(g, m);
    mesh.renderOrder = -1 + layer * -1; // после купола неба, дальний хребет — первым
    mesh.frustumCulled = false;
    mesh.userData.noAO = true;
    group.add(noRaycast(mesh));
  }
  return group;
}

/** Освещённость гор: днём — как есть, в сумерки теплее, ночью — тёмный силуэт. */
export function setMountainLight(group, day, warm = 0) {
  const c = new THREE.Color(1, 1, 1).multiplyScalar(0.18 + 0.82 * day);
  if (warm > 0) c.lerp(new THREE.Color('#ffc59a'), warm * 0.4);
  group.traverse((o) => o.isMesh && o.material.color.copy(c));
}
