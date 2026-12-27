/**
 * Сколько прямого солнца попадает в комнату за день: положение солнца каждые 10 минут,
 * куда смотрят окна, тень от стен самого дома (крылья, соседние этажи), забора и свеса крыши.
 * Деревья, соседние дома и облака не учитываются — это верхняя оценка.
 */
import { computeWallGeometry, pointOnWall } from './wallGeometry.js';
import { pointInPolygon } from '../core/geometry.js';
import { siteGeo, solarPosition, azimuthVector, fmtHour } from './sun.js';
import { roofSurfaceAt } from './roofSurface.js';
import { roofOutline } from './roofGeometry.js';
import { catalogItem } from '../model/catalog.js';
import { openingLook } from '../model/openings.js';
import { lightOpenings } from './orientation.js';
import { getLevel, levelElevation, levelTop, levelWallHeight, repeatOf, wallHeight } from '../model/project.js';
import { fenceRuns } from './fence.js';

const STEP = 1 / 6; // часа
const RAD = Math.PI / 180;
/** Ниже этой высоты солнце за горами и заборами — не считаем. */
const MIN_ELEVATION = 3;

/** Дни, по которым удобно сравнивать комнаты. */
export const SUN_DAYS = { winter: [12, 21], spring: [3, 21], summer: [6, 21] };

/** Светлые проёмы комнаты: точка, наружная нормаль, высота середины и верха. */
function roomLights(project, room, geoms, base) {
  const out = [];
  for (const o of lightOpenings(project, room.levelId)) {
    if (o.kind !== 'window' && !(o.kind === 'door' && openingLook(o).glass)) continue;
    const g = geoms.get(o.wallId);
    if (!g) continue;
    const c = pointOnWall(g, o.t);
    const at = (side) => ({ x: c.x + g.n.x * side * (g.half + 0.25), y: c.y + g.n.y * side * (g.half + 0.25) });
    for (const side of [1, -1]) {
      if (!pointInPolygon(at(side), room.points)) continue;
      // дверь или окно в соседнюю комнату солнца с улицы не даёт
      const out2 = at(-side);
      if (project.rooms.some((r) => r.levelId === room.levelId && r.id !== room.id && pointInPolygon(out2, r.points))) continue;
      out.push({ wallId: o.wallId, p: out2, n: { x: -g.n.x * side, y: -g.n.y * side }, z: base + (o.sill || 0) + o.height / 2 });
    }
  }
  for (const it of project.items) {
    if (it.levelId !== room.levelId || !catalogItem(it.type)?.roofMount || !pointInPolygon(it, room.points)) continue;
    const s = roofSurfaceAt(project, room.levelId, it);
    if (s) out.push({ roof: { x: -s.a, y: -s.b } });
  }
  return out;
}

/** Препятствия: отрезки стен всех этажей и забора с высотами низа и верха. */
function obstacles(project) {
  const out = project.walls.map((w) => {
    const z0 = levelElevation(project, w.levelId);
    // стены типового этажа стоят друг на друге до последнего повтора
    const level = getLevel(project, w.levelId);
    const tall = level && repeatOf(project, level) > 1 && wallHeight(project, w) >= levelWallHeight(level) - 0.01;
    return { id: w.id, a: { x: w.x1, y: w.y1 }, b: { x: w.x2, y: w.y2 }, z0, z1: tall ? levelTop(project, w.levelId) + 0.01 : Math.min(z0 + wallHeight(project, w), levelTop(project, w.levelId) + 0.01) };
  });
  for (const r of fenceRuns(project)) out.push({ id: null, a: r.a, b: r.b, z0: 0, z1: r.height });
  return out;
}

/** Расстояние вдоль луча p + d·s до отрезка ab или Infinity. */
function rayHit(p, d, a, b) {
  const ex = b.x - a.x;
  const ey = b.y - a.y;
  const den = d.x * ey - d.y * ex;
  if (Math.abs(den) < 1e-9) return Infinity;
  const s = ((a.x - p.x) * ey - (a.y - p.y) * ex) / den;
  const t = ((a.x - p.x) * d.y - (a.y - p.y) * d.x) / den;
  return s > 0.02 && t >= 0 && t <= 1 ? s : Infinity;
}

/**
 * @returns {Map<string, { hours, spans: Array<[from, to]>, windows }>} по id комнаты
 */
export function roomSunHours(project, [month, day], only = null) {
  const geo = siteGeo(project.site);
  const obs = obstacles(project);
  const eaves = project.roofs.map((r) => ({ poly: roofOutline(r), z: levelTop(project, r.levelId) }));
  const sky = [];
  for (let h = 0; h < 24; h += STEP) {
    const s = solarPosition(geo, month, day, h);
    if (s.elevation > MIN_ELEVATION) sky.push({ h, d: azimuthVector(s.azimuth, geo.north), tan: Math.tan(s.elevation * RAD), sin: Math.sin(s.elevation * RAD), cos: Math.cos(s.elevation * RAD) });
  }
  const geomsBy = new Map();
  const res = new Map();
  for (const room of project.rooms) {
    if (only && room.id !== only) continue;
    if (!geomsBy.has(room.levelId)) geomsBy.set(room.levelId, computeWallGeometry(project.walls.filter((w) => w.levelId === room.levelId)));
    const lights = roomLights(project, room, geomsBy.get(room.levelId), levelElevation(project, room.levelId));
    const spans = [];
    let hours = 0;
    for (const s of sky) {
      if (!lights.some((l) => lit(l, s, obs, eaves))) continue;
      hours += STEP;
      const last = spans.at(-1);
      if (last && s.h - last[1] < 1e-6) last[1] = s.h + STEP;
      else spans.push([s.h, s.h + STEP]);
    }
    res.set(room.id, { hours: Math.round(hours * 6) / 6, spans, windows: lights.length });
  }
  return res;
}

function lit(l, s, obs, eaves) {
  if (l.roof) return l.roof.x * s.d.x * s.cos + l.roof.y * s.d.y * s.cos + s.sin > 0.1;
  // скользящий луч вдоль стены в комнату не попадает
  if (l.n.x * s.d.x + l.n.y * s.d.y < 0.12) return false;
  for (const o of obs) {
    if (o.id && o.id === l.wallId) continue;
    const dist = rayHit(l.p, s.d, o.a, o.b);
    if (dist === Infinity) continue;
    const z = l.z + dist * s.tan;
    if (z > o.z0 && z < o.z1) return false;
  }
  // свес крыши: там, где луч поднимается до его высоты, над головой ещё кровля
  for (const e of eaves) {
    if (e.z < l.z) continue;
    const k = (e.z - l.z) / s.tan;
    if (pointInPolygon({ x: l.p.x + s.d.x * k, y: l.p.y + s.d.y * k }, e.poly)) return false;
  }
  return true;
}

/** «4 ч 20 мин» */
export function fmtSunHours(h) {
  const m = Math.round(h * 60);
  if (!m) return 'нет';
  return [m >= 60 ? `${Math.floor(m / 60)} ч` : '', m % 60 ? `${m % 60} мин` : ''].filter(Boolean).join(' ');
}

/** «4 ч (9:00–13:00)» для одной комнаты. */
export function roomSunText(project, room, day) {
  const r = roomSunHours(project, day, room.id).get(room.id);
  if (!r?.windows) return 'окон на улицу нет';
  if (!r.hours) return 'прямого солнца нет';
  return `${fmtSunHours(r.hours)} (${r.spans.map(([a, b]) => `${fmtHour(a)}–${fmtHour(b)}`).join(', ')})`;
}
