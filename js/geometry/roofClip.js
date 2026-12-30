/**
 * Срез стен мансарды скатами крыши. Верх стены — нижняя огибающая
 * нескольких плоскостей (горизонтальный верх стены и скаты), поэтому контур
 * стены в плане делится на участки, где «работает» одна плоскость.
 */
import { clipPolygonHalfPlane, convexParts, intersectConvex, lowerEnvelope, pointInPolygon, polygonArea, toWorld } from '../core/geometry.js';
import { levelIndex } from '../model/project.js';
import { levelFootprints, levelYards } from './roomDetect.js';
import { roofOutline, roofPlanes } from './roofGeometry.js';

/**
 * Выпуклые части пятна этажей, которые стоят выше крыши (башенка, второй этаж над частью дома):
 * они проходят сквозь крышу нижнего этажа, и внутри них её скатов нет.
 */
export function storeysAbove(project, roof) {
  const own = levelIndex(project, roof.levelId);
  return project.levels.filter((_, i) => i > own).flatMap((l) => levelFootprints(project.walls.filter((w) => w.levelId === l.id), { rooms: project.rooms.filter((r) => r.levelId === l.id) })).flatMap(convexParts);
}

/**
 * Свес крыши, который попал внутрь дома, под скат соседней крыши того же этажа (крыло,
 * фронтон, портик врезаны в основную крышу): его не строят, иначе карниз торчит из потолка.
 */
export function buriedOverhang(project, roof) {
  const o = roof.overhang ?? 0.5;
  if (roof.type === 'flat' || roof.contour || o < 0.02) return [];
  const others = project.roofs.filter((r) => r !== roof && r.levelId === roof.levelId && r.type !== 'flat');
  if (!others.length) return [];
  const [X, Y, E] = [roof.w / 2, roof.d / 2, o + 0.05];
  const strips = [
    [-X - E, -Y - E, X + E, -Y],
    [-X - E, Y, X + E, Y + E],
    [-X - E, -Y, -X, Y],
    [X, -Y, X + E, Y],
  ].map(([x0, y0, x1, y1]) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => toWorld({ x, y }, roof.x, roof.y, roof.rotation || 0)));
  const out = [];
  for (const [r, cover] of others.flatMap((q) => convexParts(roofOutline({ ...q, overhang: 0 })).map((part) => [q, part]))) {
    const { planes } = roofPlanes(r, 0);
    for (const s of strips) {
      // свес — ниже верха стен, поэтому он закрыт там, где чужой скат выше их верха
      let part = intersectConvex(s, cover);
      for (const { a, b, c } of planes) {
        const n2 = a * a + b * b;
        if (n2 > 1e-9 && part.length >= 3) part = clipPolygonHalfPlane(part, { x: (a * (0.02 - c)) / n2, y: (b * (0.02 - c)) / n2 }, { x: a, y: b });
      }
      if (part.length >= 3 && polygonArea(part) > 1e-3) out.push(part);
    }
  }
  return out;
}

/** Плоскости скатов крыш, накрывающих точку (верх кровли минус запас под толщину). */
export function coveringPlanes(roofs, baseHeight, point, inset = 0.1) {
  const out = [];
  for (const r of roofs) {
    const rp = roofPlanes(r, baseHeight);
    if (!rp.contains(point)) continue;
    for (const pl of rp.planes) out.push({ a: pl.a, b: pl.b, c: pl.c - inset });
  }
  return out;
}

/**
 * Разбить контур на участки с одной плоскостью верха.
 * @param poly — контур в плане, top — высота горизонтального верха
 * @returns {Array<{ poly, plane:{a,b,c} }>}
 */
export function splitByLowestPlane(poly, top, planes) {
  return lowerEnvelope(poly, [{ a: 0, b: 0, c: top }, ...planes]);
}

/** Высота плоскости в точке плана. */
export const planeAt = (pl, p) => pl.a * p.x + pl.b * p.y + pl.c;



/** Внутренние дворы под плоской крышей: над ними кровли нет. Скаты двор не прорезает — над ним кладут отдельные крыши. */
export function roofYards(project, roof) {
  if (roof.type !== 'flat') return [];
  const outline = roofOutline(roof);
  return levelYards(project, roof.levelId).map((y) => y.open).filter((q) => q.every((p) => pointInPolygon(p, outline)));
}
