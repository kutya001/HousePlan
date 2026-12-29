/**
 * Ручки редактирования выделенного объекта.
 * Один источник правды и для отрисовки, и для попадания курсора.
 */
import { getEntity } from '../model/project.js';
import { toWorld, mid, rectCorners, bboxOf } from '../core/geometry.js';
import { stairLayout } from '../geometry/stairGeometry.js';
import { roofGeometry } from '../geometry/roofGeometry.js';
import { stairRise } from './render/drawStairs.js';
import { openingFrame } from './render/drawOpenings.js';
import { isMarker, planRect } from '../model/layers.js';

/** Радиус попадания по ручке, px. */
export const HANDLE_TOL = { mouse: 10, touch: 22 };
/** Для пальца ручка размера стоит не ближе этого к центру: иначе у мелкой мебели она закрывает сам предмет, px. */
const TOUCH_REACH = 38;

export function computeHandles(editor) {
  const { state, project } = editor.app;
  if (state.selection.length !== 1) return [];
  const ref = state.selection[0];
  const e = getEntity(project, ref.kind, ref.id);
  if (!e) return [];
  const px = (n) => editor.viewport.px(n);
  const coarse = state.coarse;
  const handles = [];

  if (ref.kind === 'wall') {
    handles.push({ type: 'wall-end', ref, end: 1, pos: { x: e.x1, y: e.y1 } });
    handles.push({ type: 'wall-end', ref, end: 2, pos: { x: e.x2, y: e.y2 } });
  } else if (ref.kind === 'item' || ref.kind === 'roof' || ref.kind === 'stair') {
    let w = e.w ?? e.width;
    let d = e.d ?? e.length;
    if (ref.kind === 'item' && isMarker(e)) {
      // мелкий значок: ручка поворота от видимого контура, размер не тянем
      const pr = planRect(e, px(1));
      const rot = e.rotation || 0;
      handles.push({ type: 'rotate', ref, anchor: toWorld({ x: 0, y: -pr.d / 2 }, pr.x, pr.y, rot), pos: toWorld({ x: 0, y: -pr.d / 2 - px(24) }, pr.x, pr.y, rot) });
      return handles;
    }
    if (ref.kind === 'stair') {
      w = e.width;
      d = e.shape === 'spiral' ? e.width : e.length;
    }
    const rot = e.rotation || 0;
    const top = toWorld({ x: 0, y: -d / 2 }, e.x, e.y, rot);
    handles.push({
      type: 'rotate',
      ref,
      anchor: top,
      pos: toWorld({ x: 0, y: -d / 2 - px(coarse ? 36 : 28) }, e.x, e.y, rot),
    });
    if (!(ref.kind === 'stair' && e.shape === 'spiral')) {
      const h = { type: 'resize', ref, pos: toWorld({ x: w / 2, y: d / 2 }, e.x, e.y, rot) };
      const reach = Math.hypot(w, d) / 2;
      if (coarse && reach < px(TOUCH_REACH)) {
        // отнесена от угла наружу; anchor — сам угол, который она двигает
        const k = px(TOUCH_REACH) / reach / 2;
        h.anchor = h.pos;
        h.pos = toWorld({ x: w * k, y: d * k }, e.x, e.y, rot);
      }
      handles.push(h);
    }
  } else if (['room', 'zone', 'void'].includes(ref.kind)) {
    addPolyHandles(handles, ref, e.points, coarse ? px(HANDLE_TOL.touch * 4) : 0);
  } else if (ref.kind === 'site') {
    addPolyHandles(handles, ref, project.site.boundary, coarse ? px(HANDLE_TOL.touch * 4) : 0);
  }
  return handles;
}

/** @param minEdge — у рёбер короче этого (м) середину не показываем: пальцем её не отличить от вершин */
function addPolyHandles(handles, ref, points, minEdge) {
  points.forEach((p, i) => handles.push({ type: 'vertex', ref, index: i, pos: { ...p } }));
  points.forEach((p, i) => {
    const q = points[(i + 1) % points.length];
    if (Math.hypot(q.x - p.x, q.y - p.y) < minEdge) return;
    handles.push({ type: 'edge-mid', ref, index: i, pos: mid(p, q) });
  });
}

/** Контур объекта на плане: обводка при выделении, поиск видимого места. */
export function entityOutline(editor, ref) {
  const { project } = editor.app;
  const e = getEntity(project, ref.kind, ref.id);
  if (!e) return null;
  if (ref.kind === 'wall') return editor.geomsFor(e.levelId).get(e.id)?.poly || null;
  if (ref.kind === 'opening') {
    const wall = getEntity(project, 'wall', e.wallId);
    const g = wall && editor.geomsFor(wall.levelId).get(wall.id);
    return g ? openingFrame(g, e).poly : null;
  }
  if (ref.kind === 'item') {
    const r = planRect(e, editor.viewport.px(1));
    return rectCorners(r.x, r.y, r.w, r.d, r.rotation);
  }
  if (ref.kind === 'stair') return stairLayout(e, stairRise(project, e)).outline;
  if (ref.kind === 'roof') return roofGeometry(e, 0).plan.outline;
  if (['room', 'zone', 'void'].includes(ref.kind)) return e.points;
  if (ref.kind === 'site') return project.site.boundary;
  return null;
}

/** Рамка вокруг объектов, м; null — показывать нечего. */
export function outlineBox(editor, refs) {
  const pts = refs.flatMap((r) => entityOutline(editor, r) || []);
  return pts.length ? bboxOf(pts) : null;
}

/**
 * Ручка под указателем. Вершины важнее середин рёбер; для пальца зоны крупнее,
 * а из соседних ручек берётся ближайшая.
 */
export function hitHandle(handles, p, tol, { touch = false } = {}) {
  let best = null;
  let bestD = touch ? Infinity : tol;
  for (const h of handles) {
    const d = Math.hypot(h.pos.x - p.x, h.pos.y - p.y);
    if (touch && d > tol) continue;
    const rank = d + (h.type === 'edge-mid' ? (touch ? 0.25 : 0.6) * tol : 0);
    if (rank < bestD) {
      best = h;
      bestD = rank;
    }
  }
  return best;
}

/** Палец ближе к середине самого объекта, чем к его ручке, — тянут объект, а не ручку. */
export function bodyCloser(outline, handle, p) {
  if (!outline || !handle) return false;
  const b = bboxOf(outline);
  return Math.hypot((b.minX + b.maxX) / 2 - p.x, (b.minY + b.maxY) / 2 - p.y) < Math.hypot(handle.pos.x - p.x, handle.pos.y - p.y);
}
