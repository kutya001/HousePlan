/**
 * Куда встанет предмет, который ставят или двигают в 3D: прижать спинкой к стене,
 * ворота — в линию забора, остальное — по сетке. Без DOM и three.
 */
import { add, sub, mul, dot, projectOnSegment, normalizeDeg, rectCorners, polygonsOverlap } from '../core/geometry.js';
import { computeWallGeometry } from './wallGeometry.js';
import { snapToFence } from './fence.js';
import { roofSurfaceAt, slopeRotation } from './roofSurface.js';
import { catalogItem, isBuildingPart } from '../model/catalog.js';
import { itemElevation } from '../model/layers.js';
import { wallHeight } from '../model/project.js';

const GRID = 0.05;
/** К сетке 5 см, без «хвостов» двоичной дроби. */
export const snapGrid = (v) => Math.round(Math.round(v / GRID) * GRID * 1000) / 1000;
/** Ближе этого к стене предмет прижимается к ней, м. */
const WALL_REACH = 0.75;

/**
 * @param item — предмет с его размерами и поворотом, p — точка, куда показывают
 * @returns {{ x, y, rotation, snapped: boolean }}
 */
export function solvePlace(project, item, p, { free = false } = {}) {
  const c = catalogItem(item.type) || {};
  const plain = { x: snapGrid(p.x), y: snapGrid(p.y), rotation: item.rotation || 0, snapped: false };
  if (free) return plain;
  if (c.fenceGate) {
    const sn = snapToFence(project, p, item.w);
    return sn ? { x: sn.x, y: sn.y, rotation: sn.rotation, snapped: true } : plain;
  }
  if (c.roofMount) {
    const surf = roofSurfaceAt(project, item.levelId, p);
    const rot = surf && slopeRotation(surf);
    return rot == null ? plain : { ...plain, rotation: Math.round(rot * 10) / 10, snapped: true };
  }
  if (!c.wallSnap) return plain;
  const geoms = computeWallGeometry(project.walls.filter((w) => w.levelId === item.levelId));
  let best = null;
  for (const g of geoms.values()) {
    const pr = projectOnSegment(p, g.a, g.b);
    if (pr.rawT < -0.03 || pr.rawT > 1.03) continue;
    const off = dot(sub(p, g.a), g.n);
    const gap = Math.max(0, Math.abs(off) - g.half);
    if (gap > Math.max(WALL_REACH, item.d * 0.75)) continue;
    if (!best || gap < best.gap) best = { g, gap, side: off >= 0 ? 1 : -1, along: pr.along };
  }
  if (!best) return plain;
  const { g, side } = best;
  let along = snapGrid(best.along);
  // у самого угла — вплотную к нему: шкаф не заходит в соседнюю стену
  const ends = cornerInsets(geoms, g, side);
  if (g.len - ends[0] - ends[1] >= item.w) along = Math.max(ends[0] + item.w / 2, Math.min(g.len - ends[1] - item.w / 2, along));
  const pos = add(add(g.a, mul(g.d, along)), mul(g.n, side * (g.half + item.d / 2 + 0.002)));
  const back = mul(g.n, -side);
  const round = (v) => Math.round(v * 1000) / 1000;
  return { x: round(pos.x), y: round(pos.y), rotation: Math.round(normalizeDeg((Math.atan2(back.x, -back.y) * 180) / Math.PI) * 100) / 100, snapped: true };
}

/** На сколько у концов стены с этой стороны заходят соседние стены. */
function cornerInsets(geoms, g, side) {
  const out = [0, 0];
  for (const o of geoms.values()) {
    if (o === g || Math.abs(dot(o.d, g.d)) > 0.7) continue;
    [g.a, g.b].forEach((end, i) => {
      if (projectOnSegment(end, o.a, o.b).dist > 0.12) return;
      // сосед уходит в нашу сторону хотя бы одним концом
      if ([o.a, o.b].some((q) => dot(sub(q, end), g.n) * side > 0.15)) out[i] = Math.max(out[i], o.half);
    });
  }
  return out;
}

/** Не мешают стоять друг в друге: ковры, стулья у стола, то, что на стене и под потолком. */
const LOOSE = new Set(['rug', 'round_rug', 'yoga_mat', 'bush', 'height_mark']);
const TUCK = new Set(['chair', 'office_chair', 'armchair', 'bar_stool', 'pouf', 'high_chair']);
const TOPS = new Set(['dining_table', 'round_table', 'desk', 'gaming_desk', 'executive_desk', 'meeting_table', 'kitchen_island', 'bar_counter', 'coffee_table', 'dressing_table', 'garden_table']);

/** Стоит ли предмет в стене или в другом предмете. */
export function placeBlocked(project, item, ignoreId = null) {
  const c = catalogItem(item.type) || {};
  if (LOOSE.has(item.type) || c.marker || c.walk || isBuildingPart(item.type)) return false;
  // чуть меньше настоящего размера: вплотную — не помеха
  const rect = rectCorners(item.x, item.y, Math.max(0.02, item.w - 0.06), Math.max(0.02, item.d - 0.06), item.rotation || 0);
  const y0 = itemElevation(project, item) + 0.02;
  const y1 = y0 + item.h - 0.04;
  for (const it of project.items) {
    if (it.id === ignoreId || it.levelId !== item.levelId || LOOSE.has(it.type) || catalogItem(it.type)?.marker) continue;
    if ((TUCK.has(it.type) && TOPS.has(item.type)) || (TUCK.has(item.type) && TOPS.has(it.type))) continue;
    const e = itemElevation(project, it);
    if (e >= y1 || e + it.h <= y0) continue;
    if (Math.hypot(it.x - item.x, it.y - item.y) > (Math.hypot(it.w, it.d) + Math.hypot(item.w, item.d)) / 2) continue;
    if (polygonsOverlap(rect, rectCorners(it.x, it.y, it.w - 0.02, it.d - 0.02, it.rotation || 0))) return true;
  }
  for (const w of project.walls) {
    if (w.levelId !== item.levelId || wallHeight(project, w) <= y0) continue;
    const L = Math.hypot(w.x2 - w.x1, w.y2 - w.y1);
    const deg = (Math.atan2(w.y2 - w.y1, w.x2 - w.x1) * 180) / Math.PI;
    if (L > 0.02 && polygonsOverlap(rect, rectCorners((w.x1 + w.x2) / 2, (w.y1 + w.y2) / 2, L, w.thickness, deg))) return true;
  }
  return false;
}
