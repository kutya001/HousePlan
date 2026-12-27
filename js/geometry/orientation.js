/**
 * Куда смотрят окна комнаты: по наружной нормали окна и северу участка —
 * «Ю, З». Помогает понять, где солнечно, а где всегда тень.
 */
import { computeWallGeometry, pointOnWall } from './wallGeometry.js';
import { pointInPolygon } from '../core/geometry.js';
import { siteGeo, vectorAzimuth, compassPoint } from './sun.js';
import { catalogItem } from '../model/catalog.js';
import { wallType } from '../model/wallTypes.js';
import { roofSurfaceAt } from './roofSurface.js';

/** Окна и двери этажа и стеклянные наружные стены — «окном» на каждые полтора метра. */
export function lightOpenings(project, levelId) {
  const walls = new Map(project.walls.filter((w) => w.levelId === levelId).map((w) => [w.id, w]));
  const out = project.openings.filter((o) => walls.has(o.wallId));
  for (const w of walls.values()) {
    if (w.kind !== 'exterior' || !wallType(w).glass) continue;
    const L = Math.hypot(w.x2 - w.x1, w.y2 - w.y1);
    const n = Math.max(1, Math.round(L / 1.5));
    for (let k = 0; k < n; k++) out.push({ wallId: w.id, kind: 'window', t: (L * (k + 0.5)) / n, width: L / n, height: 2.4, sill: 0 });
  }
  return out;
}

/** Список сторон света (по порядку обхода С→СЗ) для окон комнаты. */
export function roomWindowDirections(project, room) {
  const geoms = computeWallGeometry(project.walls.filter((w) => w.levelId === room.levelId));
  const { north } = siteGeo(project.site);
  const found = new Set();
  for (const o of lightOpenings(project, room.levelId)) {
    if (o.kind !== 'window') continue;
    const g = geoms.get(o.wallId);
    if (!g) continue;
    const c = pointOnWall(g, o.t);
    for (const side of [1, -1]) {
      const inside = { x: c.x + g.n.x * side * (g.half + 0.25), y: c.y + g.n.y * side * (g.half + 0.25) };
      if (!pointInPolygon(inside, room.points)) continue;
      // окно смотрит от комнаты наружу
      found.add(compassPoint(vectorAzimuth({ x: -g.n.x * side, y: -g.n.y * side }, north)));
    }
  }
  // мансардные окна смотрят вниз по скату
  for (const it of project.items) {
    if (it.levelId !== room.levelId || !catalogItem(it.type)?.roofMount || !pointInPolygon(it, room.points)) continue;
    const surf = roofSurfaceAt(project, room.levelId, it);
    if (surf && Math.hypot(surf.a, surf.b) > 1e-6) found.add(compassPoint(vectorAzimuth({ x: -surf.a, y: -surf.b }, north)));
  }
  const order = ['С', 'СВ', 'В', 'ЮВ', 'Ю', 'ЮЗ', 'З', 'СЗ'];
  return order.filter((p) => found.has(p));
}
