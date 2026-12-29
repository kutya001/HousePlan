/**
 * Лестницы, приходящие на этаж снизу, и проёмы под них в его полу.
 * На типовом этаже снизу приходит и своя же лестница — с предыдущего повтора.
 */
import { stairLayout } from './stairGeometry.js';
import { bboxOf, pointInPolygon } from '../core/geometry.js';
import { getLevel, levelBelow, levelWallHeight, repeatOf } from '../model/project.js';

/** @returns {Array<{ stair, lay, outline }>} outline — проём в полу этажа, одинаковый для всех повторов */
export function stairsUnder(project, levelId) {
  const level = getLevel(project, levelId);
  const below = levelBelow(project, levelId);
  const of = (l) => project.stairs.filter((s) => s.levelId === l.id).map((stair) => {
    const lay = stairLayout(stair, levelWallHeight(l));
    return { stair, lay, outline: lay.hole || lay.outline };
  });
  const own = level && repeatOf(project, level) > 1 ? of(level) : [];
  const out = [...own];
  for (const u of below ? of(below) : []) {
    // проёмы эскалаторов вырезаются по отдельности: общий прямоугольник захватил бы лишний пол
    if (u.lay.hole) {
      out.push(u);
      continue;
    }
    // лестница нижнего этажа обычно стоит там же: проём один — общий для обеих
    const same = own.find((o) => !o.lay.hole && (o.outline.some((p) => pointInPolygon(p, u.outline)) || u.outline.some((p) => pointInPolygon(p, o.outline)) || near(o.outline, u.outline)));
    if (!same) out.push(u);
    else if (!near(same.outline, u.outline)) {
      const b = bboxOf([...same.outline, ...u.outline]);
      same.outline = [{ x: b.minX, y: b.minY }, { x: b.maxX, y: b.minY }, { x: b.maxX, y: b.maxY }, { x: b.minX, y: b.maxY }];
    }
  }
  return out;
}

const near = (a, b) => a.length === b.length && a.every((p) => b.some((q) => Math.hypot(p.x - q.x, p.y - q.y) < 0.02));
