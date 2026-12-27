/**
 * Лифт: размеры шахты и дверей и остановки. Лифт на плане — предмет каждого этажа;
 * предметы на одном и том же месте — это одна шахта, и кабина ходит между ними.
 */
import { isBasement, isAttic, levelElevation, repeatOf, storeyNumber } from '../model/project.js';
import { toLocal, toWorld } from '../core/geometry.js';

/** Насколько могут разойтись предметы одной шахты на разных этажах, м. */
const SAME = 0.3;

export const isLift = (item) => item?.type === 'lift';

/** @returns {{ wall, front, door, doorH }} толщина стен шахты и передней стенки, проём двери */
export function liftParts(item) {
  const wall = 0.12;
  return { wall, front: 0.14, door: Math.min(1.1, Math.max(0.7, item.w * 0.52)), doorH: Math.min(2.1, item.h - 0.2) };
}

/** Стенки шахты и дверь для физики: { poly, y0, y1, door? } — y от пола этажа. */
export function liftSolids(item) {
  const { w, d, h } = item;
  const { wall, front, door, doorH } = liftParts(item);
  const rect = (x0, x1, z0, z1) =>
    [
      { x: x0, y: z0 },
      { x: x1, y: z0 },
      { x: x1, y: z1 },
      { x: x0, y: z1 },
    ].map((p) => toWorld(p, item.x, item.y, item.rotation || 0));
  const z = d / 2;
  return [
    { poly: rect(-w / 2, w / 2, -z, -z + wall + 0.02), y0: 0, y1: h },
    { poly: rect(-w / 2, -w / 2 + wall + 0.02, -z, z), y0: 0, y1: h },
    { poly: rect(w / 2 - wall - 0.02, w / 2, -z, z), y0: 0, y1: h },
    { poly: rect(-w / 2, -door / 2, z - front, z), y0: 0, y1: h },
    { poly: rect(door / 2, w / 2, z - front, z), y0: 0, y1: h },
    { poly: rect(-door / 2, door / 2, z - front, z), y0: doorH, y1: h },
    { poly: rect(-door / 2, door / 2, z - front, z), y0: 0, y1: doorH, door: true },
  ];
}

/** Стоит ли точка плана внутри кабины. */
export function inCabin(item, p) {
  const l = toLocal(p, item.x, item.y, item.rotation || 0);
  return Math.abs(l.x) < item.w / 2 - 0.1 && l.y > -item.d / 2 && l.y < item.d / 2 - 0.12;
}

/**
 * Остановки лифта снизу вверх.
 * @returns {Array<{ item, levelId, storey, y, label }>} label — «5» или «−1»
 */
export function liftStops(project, item) {
  const out = [];
  for (const level of project.levels) {
    const it = project.items.find((x) => isLift(x) && x.levelId === level.id && Math.hypot(x.x - item.x, x.y - item.y) < SAME);
    if (!it) continue;
    for (let k = 0; k < repeatOf(project, level); k++) {
      out.push({ item: it, levelId: level.id, storey: k, y: levelElevation(project, level.id, k), label: String(storeyNumber(project, level.id, k)).replace('-', '−') });
    }
  }
  return out;
}

/** Этажи, где у шахты нет предмета, хотя выше и ниже он есть: лифт проедет мимо. */
export function liftGaps(project, item) {
  const has = project.levels.map((l) => project.items.some((x) => isLift(x) && x.levelId === l.id && Math.hypot(x.x - item.x, x.y - item.y) < SAME));
  const [a, b] = [has.indexOf(true), has.lastIndexOf(true)];
  return project.levels.filter((l, i) => i > a && i < b && !has[i] && !isBasement(l) && !isAttic(l));
}

