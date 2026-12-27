/**
 * Лифт в 3D: шахта в этаж высотой, раздвижные двери и кабина за ними.
 * Кабина нарисована на каждом этаже: двери закрыты, и какая из них настоящая, не видно.
 * Локальная система: X — ширина, Y — вверх, двери — на +Z.
 */
import * as THREE from 'three';
import { box, mergeGeometries, mesh } from '../meshUtils.js';
import { mat, lampGlowMat } from '../materials.js';
import { DEG } from '../../core/geometry.js';
import { liftParts } from '../../geometry/lift.js';

const STEEL = '#b9c0c6';
const DARK = '#3a4046';

export function buildLift(item, baseY) {
  const group = new THREE.Group();
  const ref = { kind: 'item', id: item.id };
  const { w, d, h } = item;
  const { wall, door, doorH, front } = liftParts(item);
  const put = (host, list, material, cast = true) => {
    const g = mergeGeometries(list.filter(Boolean));
    if (g) host.add(mesh(g, material, ref, { cast }));
  };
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
  put(group, [box(iw * 0.6, 0.012, id * 0.5, 0, top - 0.018, zc)], lampGlowMat, false);
  // снаружи: наличник, кнопка вызова и табло
  put(group, [...[-1, 1].map((s) => box(0.07, doorH + 0.07, 0.02, s * (door / 2 + 0.035), 0, z1 + 0.01)), box(door, 0.07, 0.02, 0, doorH, z1 + 0.01)], steel);
  if (cheek > 0.2) put(group, [box(0.09, 0.2, 0.015, door / 2 + 0.07 + (cheek - 0.07) / 2, 1.0, z1 + 0.0075)], dark);
  put(group, [box(0.24, 0.09, 0.016, 0, doorH + 0.12, z1 + 0.008)], dark);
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
