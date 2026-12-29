/** Поиск объекта под курсором и объектов в рамке выделения. */
import { pointInPolygon, pointInRotRect, distToPolygonEdges, polygonArea, dist, rectCorners } from '../core/geometry.js';
import { isGroundLevel, SITE_LEVEL, voidsOf } from '../model/project.js';
import { openingFrame } from './render/drawOpenings.js';
import { stairLayout } from '../geometry/stairGeometry.js';
import { stairRise } from './render/drawStairs.js';
import { roofGeometry } from '../geometry/roofGeometry.js';
import { itemVisible, isMarker, planRect } from '../model/layers.js';

const ROUND_ITEMS = new Set(['tree', 'conifer', 'fruit_tree', 'bush', 'plant', 'round_table', 'well']);

export function hitTest(editor, p, { tolPx = 6, kinds = null } = {}) {
  const { project, state } = editor.app;
  const levelId = state.activeLevelId;
  const tol = editor.viewport.px(tolPx);
  const geoms = editor.geomsFor(levelId);
  const ground = isGroundLevel(project, levelId);
  const want = (k) => !kinds || kinds.includes(k);

  if (want('opening')) {
    for (const o of project.openings) {
      const g = geoms.get(o.wallId);
      if (!g) continue;
      const f = openingFrame(g, o);
      if (pointInPolygon(p, f.poly) || distToPolygonEdges(p, f.poly) < tol * 0.6) return { kind: 'opening', id: o.id };
    }
  }

  if (want('item')) {
    // значки инженерии — первыми: они мелкие и часто лежат поверх мебели
    const px = editor.viewport.px(1);
    const items = project.items
      .filter((i) => i.levelId === levelId && itemVisible(state.settings, i))
      .sort((a, b) => Number(isMarker(b)) - Number(isMarker(a)) || b.elevation + b.h - (a.elevation + a.h));
    for (const it of items) {
      const r = planRect(it, px);
      if (pointInRotRect(p, r.x, r.y, r.w, r.d, r.rotation, tol * 0.5)) return { kind: 'item', id: it.id };
    }
  }

  if (want('stair')) {
    for (const s of project.stairs.filter((x) => x.levelId === levelId)) {
      if (pointInPolygon(p, stairLayout(s, stairRise(project, s)).outline)) return { kind: 'stair', id: s.id };
    }
  }

  if (want('wall')) {
    let best = null;
    let bestD = tol;
    for (const g of geoms.values()) {
      if (pointInPolygon(p, g.poly)) return { kind: 'wall', id: g.wall.id };
      const d = distToPolygonEdges(p, g.poly);
      if (d < bestD) {
        best = g;
        bestD = d;
      }
    }
    if (best) return { kind: 'wall', id: best.wall.id };
  }

  if (want('roof') && state.settings.roofs2d) {
    for (const roof of project.roofs.filter((x) => x.levelId === levelId)) {
      const geo = roofGeometry(roof, 0);
      if (distToPolygonEdges(p, geo.plan.outline) < tol * 1.5) return { kind: 'roof', id: roof.id };
    }
  }

  if (ground && want('item')) {
    const items = project.items.filter((i) => i.levelId === SITE_LEVEL && itemVisible(state.settings, i)).sort((a, b) => a.w * a.d - b.w * b.d);
    for (const it of items) {
      if (ROUND_ITEMS.has(it.type)) {
        if (dist(p, it) < Math.min(it.w, it.d) / 2) return { kind: 'item', id: it.id };
      } else if (pointInRotRect(p, it.x, it.y, it.w, it.d, it.rotation, tol * 0.5)) return { kind: 'item', id: it.id };
    }
  }

  if (want('void')) {
    const voids = voidsOf(project, levelId).filter((v) => pointInPolygon(p, v.points));
    if (voids.length) {
      voids.sort((a, b) => polygonArea(a.points) - polygonArea(b.points));
      return { kind: 'void', id: voids[0].id };
    }
  }

  if (want('room')) {
    const rooms = project.rooms.filter((r) => r.levelId === levelId && pointInPolygon(p, r.points));
    if (rooms.length) {
      rooms.sort((a, b) => polygonArea(a.points) - polygonArea(b.points));
      return { kind: 'room', id: rooms[0].id };
    }
  }

  if (ground && want('zone')) {
    const zones = project.zones.filter((z) => pointInPolygon(p, z.points));
    if (zones.length) {
      zones.sort((a, b) => polygonArea(a.points) - polygonArea(b.points));
      return { kind: 'zone', id: zones[0].id };
    }
  }

  if (want('site') && distToPolygonEdges(p, project.site.boundary) < tol * 1.5) return { kind: 'site', id: 'site' };
  return null;
}

/** Тонкое и мелкое: в него трудно попасть пальцем, поэтому ищем с запасом. */
const SMALL_KINDS = ['opening', 'item', 'stair', 'wall', 'roof'];
const AREA_KINDS = ['item', 'void', 'room', 'zone', 'site'];

/**
 * Объект под пальцем. Перегородка на экране телефона — 3 px, а пол комнаты под ней занимает всё вокруг:
 * если палец не попал в предмет или стену точно, берём ближайшие рядом и только потом — пол.
 */
export function hitTestTouch(editor, p, { tolPx = 14 } = {}) {
  const exact = hitTest(editor, p, { tolPx: 0, kinds: SMALL_KINDS });
  // садовые объекты бывают огромными (газон, навес) — дом и стены рядом важнее
  if (exact && !(exact.kind === 'item' && isSiteItem(editor, exact.id))) return exact;
  return (
    nearestSmall(editor, p) ||
    exact ||
    hitTest(editor, p, { tolPx: 0, kinds: AREA_KINDS }) ||
    hitTest(editor, p, { tolPx, kinds: ['roof', ...AREA_KINDS] })
  );
}

const isSiteItem = (editor, id) => editor.app.project.items.find((i) => i.id === id)?.levelId === SITE_LEVEL;

/**
 * Запас вокруг объекта, px: цель под палец — 44 px (22 от середины), поэтому крупному на экране запас
 * не нужен. Мебели и значкам он почти не даётся: на телефоне они стоят тесно и отбирали бы касание
 * у пола комнаты (числа подобраны на обставленном доме: полу остаётся больше четверти площади плана).
 */
const HALF_TARGET = 22;
const REACH = { opening: 11, wall: 7, item: 3, marker: 2 };

/** Ближайший к точке проём, предмет этажа или стена — в пределах запаса. */
function nearestSmall(editor, p) {
  const { project, state } = editor.app;
  const levelId = state.activeLevelId;
  const geoms = editor.geomsFor(levelId);
  const px = editor.viewport.px(1);
  let best = null;
  let bestD = Infinity;
  const check = (poly, side, reach, ref) => {
    const d = distToPolygonEdges(p, poly);
    if (d >= bestD || d >= Math.min(reach * px, HALF_TARGET * px - side / 2)) return;
    best = ref;
    bestD = d;
  };
  for (const g of geoms.values()) check(g.poly, g.half * 2, REACH.wall, { kind: 'wall', id: g.wall.id });
  bestD += px; // проём лежит в самой стене: при равном расстоянии нужен он
  for (const o of project.openings) {
    const g = geoms.get(o.wallId);
    if (g) check(openingFrame(g, o).poly, g.half * 2, REACH.opening, { kind: 'opening', id: o.id });
  }
  for (const it of project.items) {
    if (it.levelId !== levelId || !itemVisible(state.settings, it)) continue;
    const r = planRect(it, px);
    check(rectCorners(r.x, r.y, r.w, r.d, r.rotation), Math.min(r.w, r.d), isMarker(it) ? REACH.marker : REACH.item, { kind: 'item', id: it.id });
  }
  return best;
}

/** Объекты, целиком попавшие в прямоугольник рамки. */
export function entitiesInRect(editor, rect) {
  const { project, state } = editor.app;
  const levelId = state.activeLevelId;
  const ground = isGroundLevel(project, levelId);
  const inside = (pt) => pt.x >= rect.minX && pt.x <= rect.maxX && pt.y >= rect.minY && pt.y <= rect.maxY;
  const out = [];
  for (const w of project.walls)
    if (w.levelId === levelId && inside({ x: w.x1, y: w.y1 }) && inside({ x: w.x2, y: w.y2 })) out.push({ kind: 'wall', id: w.id });
  for (const it of project.items)
    if ((it.levelId === levelId || (ground && it.levelId === SITE_LEVEL)) && itemVisible(state.settings, it) && inside(it)) out.push({ kind: 'item', id: it.id });
  for (const s of project.stairs) if (s.levelId === levelId && inside(s)) out.push({ kind: 'stair', id: s.id });
  for (const r of project.rooms) if (r.levelId === levelId && r.points.every(inside)) out.push({ kind: 'room', id: r.id });
  for (const v of voidsOf(project, levelId)) if (v.points.every(inside)) out.push({ kind: 'void', id: v.id });
  for (const r of project.roofs) if (r.levelId === levelId && inside(r)) out.push({ kind: 'roof', id: r.id });
  if (ground) for (const z of project.zones) if (z.points.every(inside)) out.push({ kind: 'zone', id: z.id });
  return out;
}
