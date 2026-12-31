/**
 * Где над комнатой есть потолок. На крыше-террасе крыша может стоять только над
 * надстройкой: открытая часть этажа остаётся под небом.
 */
import { convexParts, intersectConvex, subtractConvex, polygonArea } from '../core/geometry.js';
import { getLevel, levelElevation } from '../model/project.js';
import { levelLean } from './lean.js';
import { roofOutline } from './roofGeometry.js';

/** Меньшая доля — это лишь край чужой крыши над комнатой, а не потолок. */
const MIN_COVER = 0.15;

/**
 * Части комнаты под крышей своего этажа. У наклонных стен комната под потолком не та, что на полу.
 * @returns {{ parts: Array<Array<{x,y}>>, share: number }} share — доля площади под крышей, 0…1
 */
export function roomUnderRoof(project, room) {
  const covers = project.roofs.filter((r) => r.levelId === room.levelId).map((r) => roofOutline({ ...r, overhang: 0 }));
  const lean = levelLean(project, room.levelId);
  const shapes = lean ? lean.room(room.points, lean.part(levelElevation(project, room.levelId) + getLevel(project, room.levelId).height)).map((p) => p.outer) : [room.points];
  const total = shapes.reduce((s, p) => s + polygonArea(p), 0);
  if (!covers.length || total < 1e-3) return { parts: [], share: 0 };
  const parts = [];
  let rest = shapes.flatMap((p) => convexParts(p));
  for (const cover of covers.flatMap(convexParts)) {
    rest = rest.flatMap((p) => {
      const cut = intersectConvex(p, cover);
      if (cut.length < 3 || polygonArea(cut) < 1e-3) return [p];
      parts.push(cut);
      return subtractConvex(p, cover).filter((q) => polygonArea(q) > 1e-3 && q !== p);
    });
  }
  const share = parts.reduce((s, p) => s + polygonArea(p), 0) / total;
  if (share < MIN_COVER) return { parts: [], share: 0 };
  if (share > 0.97) return { parts: shapes, share: 1 };
  return { parts, share };
}
