/**
 * Где над комнатой есть потолок. На крыше-террасе крыша может стоять только над
 * надстройкой: открытая часть этажа остаётся под небом.
 */
import { convexParts, clipPolygonHalfPlane, subtractConvex, polygonArea, polygonSignedArea } from '../core/geometry.js';
import { roofOutline } from './roofGeometry.js';

/** Меньшая доля — это лишь край чужой крыши над комнатой, а не потолок. */
const MIN_COVER = 0.15;

/**
 * Части комнаты под крышей своего этажа.
 * @returns {{ parts: Array<Array<{x,y}>>, share: number }} share — доля площади под крышей, 0…1
 */
export function roomUnderRoof(project, room) {
  const covers = project.roofs.filter((r) => r.levelId === room.levelId).map((r) => roofOutline({ ...r, overhang: 0 }));
  const total = polygonArea(room.points);
  if (!covers.length || total < 1e-3) return { parts: [], share: 0 };
  const parts = [];
  let rest = convexParts(room.points);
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
  if (share > 0.97) return { parts: [room.points], share: 1 };
  return { parts, share };
}

function intersectConvex(poly, convex) {
  const c = polygonSignedArea(convex) < 0 ? [...convex].reverse() : convex;
  let out = poly;
  for (let i = 0; i < c.length && out.length >= 3; i++) {
    const a = c[i];
    const b = c[(i + 1) % c.length];
    out = clipPolygonHalfPlane(out, a, { x: -(b.y - a.y), y: b.x - a.x });
  }
  return out;
}
