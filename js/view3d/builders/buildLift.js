/**
 * Лифт в 3D: шахта в этаж высотой, раздвижные двери и кабина за ними.
 * Кабина нарисована на каждом этаже: двери закрыты, и какая из них настоящая, не видно.
 * Панорамный (glass, round): шахта — стойки, пояса и стекло, а кабина с противовесом одна
 * (buildLiftCar), её возит motion.js.
 * Локальная система: X — ширина, Y — вверх, двери — на +Z.
 */
import * as THREE from 'three';
import { box, cylinder, extrudePolygon, mergeGeometries, mesh } from '../meshUtils.js';
import { mat, glassMat, lampGlowMat } from '../materials.js';
import { liftSign } from '../liftSign.js';
import { beam } from './railing.js';
import { DEG } from '../../core/geometry.js';
import { isGlassLift, liftKind, liftParts, liftShape, shaftKey } from '../../geometry/lift.js';

const STEEL = '#b9c0c6';
const DARK = '#3a4046';

export function buildLift(item, baseY) {
  if (isGlassLift(item)) return buildGlassShaft(item, baseY);
  const group = new THREE.Group();
  const ref = { kind: 'item', id: item.id };
  const { w, d, h } = item;
  const { wall, door, doorH, front } = liftParts(item);
  const put = (host, list, material, cast = true) => {
    const g = mergeGeometries(list.filter(Boolean));
    if (g) host.add(mesh(g, material, ref, { cast }));
  };
  const cargo = liftKind(item) === 'cargo';
  const shaft = mat(item.color || '#d9d5cc', { roughness: 0.85 });
  const steel = mat(STEEL, { roughness: 0.35, metalness: 0.55 });
  const dark = mat(DARK, { roughness: 0.5, metalness: 0.3 });
  const cheek = (w - door) / 2;
  const z1 = d / 2;
  // шахта: спинка, бока, простенки у двери и перемычка над ней
  put(
    group,
    [
      box(w, h, wall, 0, 0, -d / 2 + wall / 2),
      ...[-1, 1].flatMap((s) => [box(wall, h, d - wall - front, s * (w / 2 - wall / 2), 0, (wall - front) / 2), box(cheek, h, front, s * (w / 2 - cheek / 2), 0, z1 - front / 2)]),
      box(door, h - doorH, front, 0, doorH, z1 - front / 2),
    ],
    shaft,
  );
  // кабина: обшивка стен, поручень, потолок со светом
  const iw = w - wall * 2;
  const id = d - wall - front;
  const zc = (wall - front) / 2;
  const top = Math.min(2.3, h - 0.12);
  put(group, [box(iw - 0.02, top, 0.02, 0, 0.012, -d / 2 + wall + 0.02), ...[-1, 1].map((s) => box(0.02, top, id - 0.03, s * (iw / 2 - 0.02), 0.012, zc)), box(iw - 0.06, 0.03, id - 0.06, 0, top, zc)], steel);
  put(group, [box(iw - 0.02, 0.01, id - 0.02, 0, 0.004, zc), box(iw * 0.7, 0.04, 0.03, 0, 0.9, -d / 2 + wall + 0.07), box(0.02, 0.5, 0.16, iw / 2 - 0.045, 0.95, z1 - front - 0.35)], dark);
  // грузовой: отбойные доски вдоль стен кабины
  if (cargo) put(group, [0.25, 0.75].flatMap((y) => [-1, 1].map((s) => box(0.03, 0.16, id - 0.2, s * (iw / 2 - 0.045), y, zc))), mat('#8a6f4d', { roughness: 0.75 }));
  put(group, [box(iw * 0.6, 0.012, id * 0.5, 0, top - 0.018, zc)], lampGlowMat, false);
  // снаружи: наличник, кнопка вызова и табло
  put(group, [...[-1, 1].map((s) => box(0.07, doorH + 0.07, 0.02, s * (door / 2 + 0.035), 0, z1 + 0.01)), box(door, 0.07, 0.02, 0, doorH, z1 + 0.01)], steel);
  if (cheek > 0.2) put(group, [box(0.09, 0.2, 0.015, door / 2 + 0.07 + (cheek - 0.07) / 2, 1.0, z1 + 0.0075)], dark);
  addSign(group, item, doorH + 0.12, z1 + 0.008, dark, ref);
  // створки разъезжаются в стороны, внутрь простенков
  const parts = [];
  for (const s of [-1, 1]) {
    const node = new THREE.Group();
    node.position.set((s * door) / 4, 0, z1 - front / 2);
    put(node, [box(door / 2 - 0.004, doorH, 0.04, 0, 0.004, 0)], steel);
    group.add(node);
    parts.push({ node, motion: { type: 'slide', dx: s * Math.min(door / 2 - 0.02, cheek - 0.03) }, base: node.position.clone() });
  }
  group.position.set(item.x, baseY, item.y);
  group.rotation.y = -(item.rotation || 0) * DEG;
  group.userData.door = { id: item.id, parts };
  group.userData.ref = ref;
  return group;
}

/** Табло над дверью: где сейчас кабина. */
function addSign(group, item, y, z, dark, ref) {
  group.add(mesh(box(0.3, 0.13, 0.016, 0, y - 0.02, z), dark, ref, { cast: false }));
  const face = new THREE.PlaneGeometry(0.26, 0.1);
  face.translate(0, y + 0.045, z + 0.012);
  group.add(mesh(face, liftSign(shaftKey(item)), ref, { cast: false }));
}

/** Грани контура (без передней, где дверь): [начало, конец]. */
const sidesOf = (shape, front) => shape.map((p, i) => [p, shape[(i + 1) % shape.length]]).filter(([p, q]) => !(p.y > front && q.y > front));

/** Стекло грани от y0 до y1. */
function pane([p, q], y0, y1, cut = 0.05) {
  const L = Math.hypot(q.x - p.x, q.y - p.y);
  if (L < cut * 2 + 0.05) return null;
  const g = box(L - cut * 2, y1 - y0, 0.012, 0, y0, 0);
  g.rotateY(-Math.atan2(q.y - p.y, q.x - p.x));
  g.translate((p.x + q.x) / 2, 0, (p.y + q.y) / 2);
  return g;
}

/** Прозрачная шахта одного этажа: стальные стойки по углам, пояса, стекло и стеклянные створки. */
function buildGlassShaft(item, baseY) {
  const group = new THREE.Group();
  const ref = { kind: 'item', id: item.id };
  const { d, h } = item;
  const { door, doorH } = liftParts(item);
  const steel = mat(/^#d9d5cc$/i.test(item.color || '#d9d5cc') ? '#aeb6bc' : item.color, { roughness: 0.32, metalness: 0.55 });
  const dark = mat(DARK, { roughness: 0.5, metalness: 0.3 });
  const put = (host, list, material, cast = true) => {
    const g = mergeGeometries(list.filter(Boolean));
    if (g) host.add(mesh(g, material, ref, { cast }));
  };
  const z1 = d / 2;
  const shape = liftShape(item, 0.045);
  const front = Math.max(...shape.filter((p) => p.y > z1 - 0.06).map((p) => p.x));
  const sides = sidesOf(shape, z1 - 0.06);
  const ring = (y, t) => shape.map((p, i) => {
    const q = shape[(i + 1) % shape.length];
    return beam({ x: p.x, y, z: p.y }, { x: q.x, y, z: q.y }, 0.06, t);
  });
  const post = liftKind(item) === 'round' ? 0.06 : 0.08;
  put(group, [
    ...shape.map((p) => box(post, h, post, p.x, 0, p.y)),
    ...ring(h - 0.07, 0.1), ...ring(doorH + 0.05, 0.08),
    // порог и рама двери
    box(front * 2, 0.012, 0.09, 0, 0, z1 - 0.045),
    ...[-1, 1].map((s) => box(0.05, doorH, 0.075, s * (door / 2 + 0.025), 0, z1 - 0.045)),
  ], steel);
  // направляющие кабины и противовеса
  put(group, [...[-1, 1].map((s) => box(0.04, h - 0.004, 0.05, s * Math.min(0.5, item.w * 0.25), 0.002, -d / 2 + 0.13))], dark);
  const wing = front - door / 2 - 0.05;
  put(group, [
    ...sides.flatMap((s) => [pane(s, 0.03, doorH), pane(s, doorH + 0.1, h - 0.13)]),
    pane([{ x: -front, y: z1 - 0.045 }, { x: front, y: z1 - 0.045 }], doorH + 0.1, h - 0.13),
    ...(wing > 0.12 ? [-1, 1].map((s) => box(wing - 0.05, doorH - 0.03, 0.012, s * (door / 2 + 0.05 + wing / 2), 0.03, z1 - 0.045)) : []),
  ], glassMat(), false);
  if (wing > 0.1) put(group, [box(0.08, 0.2, 0.03, door / 2 + 0.05 + Math.min(wing / 2, 0.12), 1, z1 + 0.012)], dark);
  addSign(group, item, doorH + 0.02, z1 + 0.002, dark, ref);
  const parts = [];
  for (const s of [-1, 1]) {
    const node = new THREE.Group();
    node.position.set((s * door) / 4, 0, z1 - 0.115);
    const w = door / 2 - 0.004;
    put(node, [box(w, 0.06, 0.03, 0, 0.02, 0), box(w, 0.05, 0.03, 0, doorH - 0.06, 0), ...[-1, 1].map((k) => box(0.035, doorH - 0.12, 0.03, k * (w / 2 - 0.018), 0.07, 0))], steel);
    put(node, [box(w - 0.07, doorH - 0.13, 0.01, 0, 0.075, 0)], glassMat(), false);
    group.add(node);
    parts.push({ node, motion: { type: 'slide', dx: s * Math.min(door / 2 - 0.02, Math.max(0.12, front - door / 2 - 0.02)) }, base: node.position.clone() });
  }
  group.position.set(item.x, baseY, item.y);
  group.rotation.y = -(item.rotation || 0) * DEG;
  group.userData.door = { id: item.id, parts };
  group.userData.ref = ref;
  return group;
}

/** Высота кабины панорамного лифта, м. */
const CAR_H = 2.35;

/**
 * Кабина, противовес и тросы панорамной шахты — одни на все остановки.
 * @param shaft — { item, stops } из liftShafts(); отметки — от земли
 * @returns узел с userData.liftCar: { key, stops, car, weight, ropes, y0, y1 }
 */
export function buildLiftCar({ item, stops }) {
  const group = new THREE.Group();
  const ref = { kind: 'item', id: item.id };
  const put = (host, list, material, cast = true) => {
    const g = mergeGeometries(list.filter(Boolean));
    if (g) host.add(mesh(g, material, ref, { cast }));
  };
  const steel = mat('#c3cacf', { roughness: 0.3, metalness: 0.6 });
  const dark = mat(DARK, { roughness: 0.5, metalness: 0.3 });
  // сзади — место для противовеса, спереди — для створок
  const inner = { ...item, w: item.w - 0.3, d: item.d - 0.52 };
  const dz = 0.09;
  const shape = liftShape(inner).map((p) => ({ x: p.x, y: p.y + dz }));
  const front = Math.max(...shape.map((p) => p.y));
  const y = (elev) => stops[0].y + elev;
  const car = new THREE.Group();
  const floor = extrudePolygon(shape, -0.1, 0.014);
  const roof = extrudePolygon(shape, CAR_H - 0.08, CAR_H);
  put(car, [floor, roof], dark);
  put(car, [
    ...shape.map((p) => box(0.045, CAR_H - 0.094, 0.045, p.x * 0.975, 0.014, dz + (p.y - dz) * 0.975)),
    ...sidesOf(shape, front - 0.02).map(([p, q]) => beam({ x: p.x * 0.93, y: 0.95, z: dz + (p.y - dz) * 0.93 }, { x: q.x * 0.93, y: 0.95, z: dz + (q.y - dz) * 0.93 }, 0.04, 0.04)),
  ], steel);
  put(car, sidesOf(shape, front - 0.02).map((s) => pane(s, 0.03, CAR_H - 0.1, 0.03)), glassMat(), false);
  const lamp = liftShape({ ...inner, w: inner.w * 0.62, d: inner.d * 0.62 }).map((p) => ({ x: p.x, y: p.y + dz }));
  put(car, [extrudePolygon(lamp, CAR_H - 0.1, CAR_H - 0.086)], lampGlowMat, false);
  const side = Math.max(...shape.map((p) => p.x)) - 0.05;
  put(car, [box(0.03, 0.5, 0.16, side - 0.03, 0.95, dz)], dark);
  const weight = new THREE.Group();
  const zw = -item.d / 2 + 0.17;
  put(weight, [box(Math.min(0.9, item.w * 0.46), 1.5, 0.1, 0, 0.2, zw)], mat('#5b6167', { roughness: 0.6, metalness: 0.4 }));
  const ropes = new THREE.Group();
  const rope = () => mesh(mergeGeometries([-0.06, 0.06].map((x) => cylinder(0.008, 1, x, 0, 0, 6))), dark, ref, { cast: false });
  const [toCar, toWeight] = [rope(), rope()];
  toCar.position.z = dz;
  toWeight.position.z = zw;
  ropes.add(toCar, toWeight);
  group.add(car, weight, ropes);
  group.position.set(item.x, 0, item.y);
  group.rotation.y = -(item.rotation || 0) * DEG;
  const top = stops.at(-1).y + stops.at(-1).item.h;
  group.userData.liftCar = { key: shaftKey(item), stops: stops.map((s) => ({ id: s.item.id, storey: s.storey, y: s.y + (s.item.elevation || 0), label: s.label })), car, weight, ropes: [toCar, toWeight], y0: y(0), top };
  group.userData.ref = ref;
  placeCar(group, y(item.elevation || 0));
  return group;
}

/** Поставить кабину полом на высоту y; противовес идёт навстречу. */
export function placeCar(group, y) {
  const c = group.userData.liftCar;
  c.car.position.y = y;
  const w = c.top - 1.95 - (y - c.y0);
  c.weight.position.y = Math.max(c.y0, w);
  const set = (rope, from) => {
    rope.position.y = from;
    rope.scale.y = Math.max(0.05, c.top - 0.12 - from);
  };
  set(c.ropes[0], y + CAR_H);
  set(c.ropes[1], c.weight.position.y + 1.7);
}
