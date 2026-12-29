/**
 * Эскалатор и траволатор в 3D: ферма с обшивкой, стеклянные балюстрады с поручнем, площадки и гребёнки.
 * Ступени — отдельно (buildBelts): одна InstancedMesh на полотно сразу для всех повторов типового этажа;
 * её двигает motion.js, не перестраивая сцену. Размеры и профиль — geometry/escalator.js.
 * Локальная система: X — поперёк, Y — вверх, Z — к нижнему краю.
 */
import * as THREE from 'three';
import { itemElevation } from '../../model/layers.js';
import { box, mergeGeometries, mesh, toGeometry } from '../meshUtils.js';
import { mat, glassMat, getQuality } from '../materials.js';
import { DEG } from '../../core/geometry.js';
import { beltHeight, beltUnits, DECK, HANDRAIL, isEscalator, isMovingWalk, PLATE, STEP, TRUSS, walkAsBelt } from '../../geometry/escalator.js';
import { levelStep, levelWallHeight, repeatOf } from '../../model/project.js';

/** Верх полотна и площадок над чистым полом: слои не должны совпасть (мерцание), м. */
const BELT_UP = 0.012;
const PLATE_UP = 0.022;
/** Верх щёк над полотном, м. */
const SIDE_UP = 0.1;
/** Балюстрада начинается не у самого края площадки, м. */
const END = 0.16;
/** Полотно начинается под площадкой, чтобы у гребёнки не открывалась щель, м. */
const UNDER = 0.32;
/** Скруглённый торец балюстрады, м. */
const ROUND = (HANDRAIL - SIDE_UP) / 2;

/** Лента переменной высоты вдоль хода: сечение x0…x1, низ и верх — функции пути. */
function ribbon(L, us, x0, x1, bottom, top) {
  const pos = [];
  const quad = (a, b, c, d) => pos.push(...a, ...b, ...c, ...a, ...c, ...d);
  for (let i = 0; i + 1 < us.length; i++) {
    const [z0, z1] = [L / 2 - us[i], L / 2 - us[i + 1]];
    const [b0, b1, t0, t1] = [bottom(us[i]), bottom(us[i + 1]), top(us[i]), top(us[i + 1])];
    quad([x0, t0, z0], [x1, t0, z0], [x1, t1, z1], [x0, t1, z1]);
    quad([x0, b0, z0], [x0, b1, z1], [x1, b1, z1], [x1, b0, z0]);
    quad([x1, b0, z0], [x1, b1, z1], [x1, t1, z1], [x1, t0, z0]);
    quad([x0, b0, z0], [x0, t0, z0], [x0, t1, z1], [x0, b1, z1]);
  }
  const cap = (u, turn) => {
    const z = L / 2 - u;
    const p = [[x0, bottom(u), z], [x1, bottom(u), z], [x1, top(u), z], [x0, top(u), z]];
    quad(...(turn ? p.reverse() : p));
  };
  cap(us[0], false);
  cap(us.at(-1), true);
  return toGeometry(pos);
}

/** Точки пути: чаще у концов, где торец скруглён. */
function samples(L, round = false) {
  const out = [];
  const n = Math.max(8, Math.ceil((L - END * 2) / 0.25));
  for (let i = 0; i <= n; i++) out.push(END + ((L - END * 2) * i) / n);
  if (round) for (const k of [0.015, 0.05, 0.11, 0.18, 0.28, 0.4]) out.push(END + k, L - END - k);
  return [...new Set(out)].sort((a, b) => a - b);
}

/**
 * Неподвижная часть.
 * @param o — эскалатор-лестница или walkAsBelt(предмет); rise — подъём, м; base — отметка пола
 */
export function buildEscalator(o, rise, base, ref) {
  const group = new THREE.Group();
  const L = o.length;
  const h = (u) => beltHeight(u, L, rise);
  const flat = rise < 0.05;
  const under = (u) => (flat ? 0.002 : Math.max(0.004, h(u) - TRUSS));
  const steel = mat(o.color || '#b9c0c6', { roughness: 0.38, metalness: 0.45 });
  const dark = mat('#2f3438', { roughness: 0.5, metalness: 0.35 });
  const rubber = mat('#17191b', { roughness: 0.55 });
  const put = (list, material, cast = true) => {
    const g = mergeGeometries(list.filter(Boolean));
    if (g) group.add(mesh(g, material, ref, { cast }));
  };
  const us = samples(L);
  const round = samples(L, true);
  const shell = [];
  const glass = [];
  const rails = [];
  const plates = [];
  const combs = [];
  // торец балюстрады — полукруг: стекло сужается к концу по дуге
  const bow = (u) => {
    const e = Math.min(u - END, L - END - u);
    return e >= ROUND ? 1 : Math.sqrt(Math.max(0.0004, 1 - ((ROUND - e) / ROUND) ** 2));
  };
  const mid = (u) => h(u) + SIDE_UP + ROUND;
  const xs = new Set();
  for (const { x, w } of beltUnits(o)) {
    const [x0, x1] = [x - w / 2, x + w / 2];
    // щёки до низа фермы, поддон под ступенями
    for (const [a, b] of [[x0 + 0.004, x0 + DECK], [x1 - DECK, x1 - 0.004]]) shell.push(ribbon(L, us, a, b, under, (u) => h(u) + SIDE_UP));
    if (!flat) shell.push(ribbon(L, us.filter((u) => h(u) > TRUSS * 0.9), x0 + DECK, x1 - DECK, (u) => under(u) + 0.01, (u) => under(u) + 0.05));
    xs.add(+(x0 + DECK / 2).toFixed(3));
    xs.add(+(x1 - DECK / 2).toFixed(3));
    // площадки с гребёнками; верхняя чуть заходит на пол этажа
    plates.push(box(w - 0.01, PLATE_UP - 0.002, PLATE - 0.01, x, 0.002, L / 2 - PLATE / 2));
    if (flat) plates.push(box(w - 0.01, PLATE_UP - 0.002, PLATE - 0.01, x, 0.002, -L / 2 + PLATE / 2));
    else plates.push(box(w - 0.01, TRUSS, PLATE + 0.03, x, rise + PLATE_UP - TRUSS, -L / 2 + PLATE / 2 - 0.015));
    const inner = w - DECK * 2 - 0.02;
    combs.push(box(inner, 0.004, 0.05, x, PLATE_UP, L / 2 - PLATE + 0.035), box(inner, 0.004, 0.05, x, rise + PLATE_UP, -L / 2 + PLATE - 0.035));
  }
  for (const x of xs) {
    glass.push(ribbon(L, round, x - 0.006, x + 0.006, (u) => mid(u) - ROUND * bow(u) + 0.002, (u) => mid(u) + ROUND * bow(u) - 0.03));
    // поручень: по верху стекла и по дугам торцов вниз к щекам
    const line = round.map((u) => new THREE.Vector3(x, mid(u) + ROUND * bow(u), L / 2 - u));
    const down = (u, k) => new THREE.Vector3(x, mid(u) - ROUND * Math.sqrt(1 - k * k), L / 2 - u);
    const ends = [0.55, 0.9].map((k) => ROUND * (1 - k));
    const pts = [
      down(END + ends[0], 0.55), down(END + ends[1], 0.9), new THREE.Vector3(x, mid(END), L / 2 - END + 0.004), ...line.slice(1, -1),
      new THREE.Vector3(x, mid(L - END), -L / 2 + END - 0.004), down(L - END - ends[1], 0.9), down(L - END - ends[0], 0.55),
    ];
    const low = getQuality() === 'low';
    rails.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), pts.length * (low ? 1 : 2), 0.036, low ? 5 : 8, false));
  }
  put(shell, steel);
  put(plates, dark);
  put(rails, rubber);
  put(combs, mat('#e0b62c', { roughness: 0.6 }), false);
  put(glass, glassMat(), false);
  group.position.set(o.x, base, o.y);
  group.rotation.y = -(o.rotation || 0) * DEG;
  group.updateMatrix();
  return group;
}

/** Геометрия одной ступени (или плиты траволатора): верх на нуле. */
function stepGeos(w, ramp) {
  const top = [box(w, 0.03, STEP - 0.008, 0, -0.03, 0)];
  // подступёнок с нижней стороны; у траволатора плиты лежат сплошной лентой
  if (!ramp) top.push(box(w, 0.25, 0.02, 0, -0.27, STEP / 2 - 0.02));
  const edge = ramp ? [box(w, 0.004, 0.012, 0, 0, STEP / 2 - 0.02)] : [box(w, 0.004, 0.025, 0, 0, STEP / 2 - 0.018), ...[-1, 1].map((s) => box(0.03, 0.004, STEP - 0.06, s * (w / 2 - 0.018), 0, -0.01))];
  return [mergeGeometries(top), mergeGeometries(edge)];
}

const M = new THREE.Matrix4();
const Q = new THREE.Matrix4();

/** Расставить ступени: phase — насколько полотно ушло вперёд, м. */
export function placeSteps(node, phase) {
  const b = node.userData.belt;
  const shift = ((phase % STEP) + STEP) % STEP;
  for (let i = 0; i < b.per; i++) {
    const u = PLATE - UNDER + i * STEP + shift;
    const y = beltHeight(u, b.length, b.rise);
    M.makeTranslation(b.x, y + BELT_UP, b.length / 2 - u);
    if (b.ramp && b.rise > 0.05) M.multiply(Q.makeRotationX(Math.atan2(beltHeight(u + 0.1, b.length, b.rise) - y, 0.1)));
    M.premultiply(b.matrix);
    for (let k = 0; k < b.repeat; k++) {
      M.elements[13] += k ? b.step : 0;
      for (const m of node.children) m.setMatrixAt(k * b.per + i, M);
    }
  }
  for (const m of node.children) m.instanceMatrix.needsUpdate = true;
}

/** Полотна одного эскалатора: узел с userData.belt — его находит motion.js. */
function beltNodes(o, rise, base, ref, repeat, step) {
  const matrix = new THREE.Matrix4().makeRotationY(-(o.rotation || 0) * DEG).setPosition(o.x, base, o.y);
  const per = Math.max(1, Math.ceil((o.length - PLATE * 2 + UNDER - STEP / 2) / STEP) + 1);
  const ramp = o.shape === 'travelator';
  return beltUnits(o).map(({ x, w, dir }) => {
    const node = new THREE.Group();
    const [tread, edge] = stepGeos(w - DECK * 2 - 0.012, ramp);
    const mats = [mat('#4a4f54', { roughness: 0.55, metalness: 0.4 }), mat(ramp ? '#6d7378' : '#d9ae2a', { roughness: 0.6 })];
    [tread, edge].forEach((g, i) => {
      const m = new THREE.InstancedMesh(g, mats[i], per * repeat);
      m.receiveShadow = true;
      m.frustumCulled = false; // габарит полотна знает только расстановка
      if (ref) m.userData.ref = ref;
      node.add(m);
    });
    node.userData.belt = { x, per, repeat, step, length: o.length, rise, ramp, matrix, dir };
    placeSteps(node, 0);
    return node;
  });
}

/** Полотна всех эскалаторов и траволаторов этажа — для всех его повторов сразу. */
export function buildBelts(project, level, base) {
  const n = repeatOf(project, level);
  const rise = levelWallHeight(level);
  const out = project.stairs.filter((s) => s.levelId === level.id && isEscalator(s)).flatMap((s) => beltNodes(s, rise, base, { kind: 'stair', id: s.id }, n, levelStep(level)));
  for (const it of project.items) {
    if (it.levelId === level.id && isMovingWalk(it)) out.push(...beltNodes(walkAsBelt(it), 0, base + itemElevation(project, it), { kind: 'item', id: it.id }, n, levelStep(level)));
  }
  return out;
}

/** Предмет «траволатор»: неподвижная часть и гладкое полотно — подвижные плиты лягут сверху. */
export function buildMovingWalk(item, baseY) {
  const o = walkAsBelt(item);
  const ref = { kind: 'item', id: item.id };
  const group = buildEscalator(o, 0, baseY, ref);
  const geo = mergeGeometries(beltUnits(o).map(({ x, w }) => box(w - DECK * 2 - 0.012, 0.004, o.length - PLATE * 2 + 0.06, x, 0.003, 0)));
  group.add(mesh(geo, mat('#4a4f54', { roughness: 0.55, metalness: 0.4 }), ref, { cast: false }));
  group.userData.ref = ref;
  return group;
}

export const hasBelts = (project, levelId) => project.stairs.some((s) => s.levelId === levelId && isEscalator(s)) || project.items.some((it) => it.levelId === levelId && isMovingWalk(it));
