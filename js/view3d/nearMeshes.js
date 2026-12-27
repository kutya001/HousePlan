/**
 * Общее для просмотра дома и здания города: сетки рядом с манекеном — по ним камера прогулки
 * ищет стены перед собой, — и двери типовых этажей.
 */
import { isLift } from '../geometry/lift.js';

/** Сетки сцены с шарами вокруг них: лучу не нужно каждый кадр обходить весь дом и участок. */
export function collectMeshes(root, storeys) {
  const out = [];
  root.updateMatrixWorld(true);
  const add = (o) => out.push({ o, s: o.geometry.boundingSphere.clone().applyMatrix4(o.matrixWorld) });
  root.traverse((o) => {
    if (!o.isMesh || o.userData.batch || o.isInstancedMesh) return;
    if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
    // с готовой коробкой луч отсеивает сетку сразу, не перебирая её треугольники
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    add(o);
  });
  for (const o of storeys.slabs()) add(o);
  return out;
}

/** Сетки не дальше reach от точки. */
export const nearMeshes = (list, p, reach = 11) => list.filter(({ s }) => s.center.distanceTo(p) < s.radius + reach).map((x) => x.o);

/** Двери и лифты типовых этажей → повтор, на котором они сейчас: на соседнем они закрыты. */
export function doorStoreys(project, storeys) {
  const out = new Map();
  for (const { level } of storeys.levels) {
    const k = storeys.of(level.id);
    const walls = new Set(project.walls.filter((w) => w.levelId === level.id).map((w) => w.id));
    for (const o of project.openings) if (walls.has(o.wallId)) out.set(o.id, k);
    for (const it of project.items) if (it.levelId === level.id && isLift(it)) out.set(it.id, k);
  }
  return out;
}
