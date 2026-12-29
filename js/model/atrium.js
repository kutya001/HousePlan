/**
 * Готовые действия с проёмами в перекрытии и лифтами: «второй свет над комнатой», мостик через атриум, второй лифт рядом.
 * Меняют проект на месте (вызывать внутри store.commit); null — не получилось.
 */
import { uid } from '../core/ids.js';
import { distToPolygonEdges, pointInPolygon, polygonArea, rectCorners, toWorld } from '../core/geometry.js';
import { bridgeVoid } from '../geometry/floorHoles.js';
import { cutPolygon } from '../geometry/polygonCut.js';
import { liftStops } from '../geometry/lift.js';
import { roomNetPolygon } from '../geometry/roomDetect.js';
import { createVoid } from './factories.js';
import { levelAbove, voidsOf } from './project.js';

/** Мостик уже этого — не мостик, м. */
const BRIDGE = 2;

/** Убрать перекрытие над комнатой: проём в полу этажа выше — по стенам. @returns {object|null} новый проём */
export function voidOverRoom(project, room) {
  const above = levelAbove(project, room.levelId);
  if (!above) return null;
  const walls = project.walls.filter((w) => w.levelId === room.levelId || w.levelId === above.id);
  const net = roomNetPolygon(room, walls);
  // уже вырезанное не повторяем
  const parts = cutPolygon(net, voidsOf(project, above.id).map((v) => v.points)).filter((p) => polygonArea(p.outer) > 0.5);
  if (!parts.length) return null;
  const made = parts.map((p) => createVoid(above.id, p.outer));
  project.voids.push(...made);
  return made[0];
}

/** Мостик поперёк проёма через точку at: проём делится на части. Мостик идёт вдоль короткой стороны. */
export function addBridge(project, voidId, at) {
  const v = project.voids.find((x) => x.id === voidId);
  if (!v) return null;
  // направление длинной стороны — мостик ей поперёк
  let best = { L: 0, a: 0 };
  v.points.forEach((a, i) => {
    const b = v.points[(i + 1) % v.points.length];
    const L = Math.hypot(b.x - a.x, b.y - a.y);
    if (L > best.L) best = { L, a: (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI };
  });
  if (best.L < BRIDGE + 1) return null;
  const parts = bridgeVoid(v.points, at, best.a + 90, BRIDGE).filter((p) => polygonArea(p) > 0.5);
  if (parts.length < 2) return null;
  const made = parts.map((points) => ({ ...v, id: uid('void'), points }));
  project.voids.splice(project.voids.indexOf(v), 1, ...made);
  return made;
}

/** Второй лифт вплотную к этому — на всех этажах шахты. @returns {Array|null} новые предметы */
export function twinLift(project, item) {
  const items = [...new Set(liftStops(project, item).map((s) => s.item))];
  for (const side of [1, -1]) {
    const c = toWorld({ x: side * (item.w + 0.04), y: 0 }, item.x, item.y, item.rotation || 0);
    const poly = rectCorners(c.x, c.y, item.w, item.d, item.rotation || 0);
    const fits = items.every((it) => {
      const room = project.rooms.find((r) => r.levelId === it.levelId && pointInPolygon(item, r.points));
      if (!room || !poly.every((p) => pointInPolygon(p, room.points))) return false;
      const wall = project.walls.some((w) => w.levelId === it.levelId && [0.02, 0.25, 0.5, 0.75, 0.98].some((t) => {
        const p = { x: w.x1 + (w.x2 - w.x1) * t, y: w.y1 + (w.y2 - w.y1) * t };
        return pointInPolygon(p, poly) && distToPolygonEdges(p, poly) > 0.05;
      }));
      return !wall && !project.items.some((o) => o.levelId === it.levelId && o.type === 'lift' && Math.hypot(o.x - c.x, o.y - c.y) < item.w * 0.9);
    });
    if (!fits) continue;
    const made = items.map((it) => ({ ...it, id: uid('item'), x: c.x, y: c.y }));
    project.items.push(...made);
    return made;
  }
  return null;
}
