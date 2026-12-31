/** Плоская крыша здания города с парапетом. Без DOM и без three. */
import { insetPolygon, polygonSignedArea, subtractConvex } from '../core/geometry.js';
import { flat, rgb, wall } from './cityTris.js';

export const PARAPET = 0.7; // м: борт плоской крыши

/** Крыша по контуру pts; parapet — высота борта (0 — без него), wallColor — цвет стен, holes — вырезы под стеклянные фонари. */
export function roofCap(t, pts, y0, parapet, color, wallColor, holes = []) {
  for (const part of holes.reduce((list, h) => list.flatMap((q) => subtractConvex(q, h)), [pts])) flat(t, part, y0, rgb(color));
  if (!parapet) return;
  const n = pts.length;
  const y = y0 + parapet;
  pts.forEach((p, i) => wall(t, p, pts[(i + 1) % n], y0, y, rgb(wallColor, 0.92)));
  // внутренняя сторона парапета: сверху видно борт, а не пустоту за стеной
  const inner = insetPolygon(pts, pts.map(() => 0.3));
  if (Math.sign(polygonSignedArea(inner)) !== 1) return;
  const cap = rgb('#a9a69f');
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    wall(t, inner[j], inner[i], y0, y, rgb(wallColor, 0.8));
    t.tri([pts[i].x, y, pts[i].y], [inner[i].x, y, inner[i].y], [inner[j].x, y, inner[j].y], [0, 1, 0], cap);
    t.tri([pts[i].x, y, pts[i].y], [inner[j].x, y, inner[j].y], [pts[j].x, y, pts[j].y], [0, 1, 0], cap);
  }
}
