/**
 * Поиск замкнутых контуров стен (комнат).
 * Оси стен превращаются в планарный граф: стены режутся в точках пересечений,
 * затем обходом «правой рукой» находятся все грани графа.
 * Клик внутри контура → самая маленькая грань, содержащая точку.
 */
import { cutPolygon, simpleLoops } from './polygonCut.js';
import {
  dist,
  sub,
  segmentIntersect,
  projectOnSegment,
  polygonSignedArea,
  pointInPolygon,
  simplifyPolygon,
  insetPolygon,
  polygonArea,
  polygonLabelPoint,
  isSimplePolygon,
} from '../core/geometry.js';

const TOL = 0.015;

function buildGraph(walls) {
  const segs = walls.map((w) => ({ a: { x: w.x1, y: w.y1 }, b: { x: w.x2, y: w.y2 }, ts: [0, 1], wall: w }));
  for (let i = 0; i < segs.length; i++) {
    for (let j = i + 1; j < segs.length; j++) {
      const s1 = segs[i];
      const s2 = segs[j];
      const hit = segmentIntersect(s1.a, s1.b, s2.a, s2.b, 1e-6);
      if (hit) {
        s1.ts.push(hit.t);
        s2.ts.push(hit.u);
      }
      // Т-примыкания с небольшим зазором
      for (const [s, o] of [
        [s1, s2],
        [s2, s1],
      ]) {
        for (const p of [o.a, o.b]) {
          const pr = projectOnSegment(p, s.a, s.b);
          if (pr.dist < TOL && pr.rawT > 0 && pr.rawT < 1) s.ts.push(pr.rawT);
        }
      }
    }
  }

  const verts = [];
  const vertAt = (p) => {
    for (let i = 0; i < verts.length; i++) if (dist(verts[i], p) < TOL) return i;
    verts.push({ x: p.x, y: p.y });
    return verts.length - 1;
  };
  const edgeSet = new Set();
  const edges = [];
  for (const s of segs) {
    const ts = [...new Set(s.ts.map((t) => Math.round(t * 1e6) / 1e6))].sort((a, b) => a - b);
    for (let k = 0; k < ts.length - 1; k++) {
      const pa = { x: s.a.x + (s.b.x - s.a.x) * ts[k], y: s.a.y + (s.b.y - s.a.y) * ts[k] };
      const pb = { x: s.a.x + (s.b.x - s.a.x) * ts[k + 1], y: s.a.y + (s.b.y - s.a.y) * ts[k + 1] };
      const u = vertAt(pa);
      const v = vertAt(pb);
      if (u === v) continue;
      const key = u < v ? `${u}_${v}` : `${v}_${u}`;
      if (edgeSet.has(key)) continue;
      edgeSet.add(key);
      edges.push({ u, v, wall: s.wall });
    }
  }
  return { verts, edges };
}

/** Все ограниченные грани графа стен. */
export function findFaces(walls) {
  return traceFaces(walls).inner;
}

/**
 * Пятно застройки этажа: внешние контуры стен, раздвинутые наружу на полутолщину
 * стен. Нужно, чтобы вырезать в грунте котлован под подвал.
 * @param opts { rooms — комнаты этажа: тогда отдельно стоящие стены внутреннего двора постройкой не считаются;
 *   axis — контуры по осям стен, без сдвига наружу }
 * @returns {Array<Array<{x,y}>>}
 */
export function levelFootprints(walls, { rooms = null, axis = false } = {}) {
  const out = [];
  const yards = rooms ? yardFaces(walls, rooms) : [];
  // «висячие» стены (перегородка наружу, недорисованная пристройка) в контур не входят
  for (const loop of traceFaces(walls, { prune: true }).outer) {
    let pts = loop.map((e) => ({ ...e.p }));
    let dist = loop.map((e) => e.wall.thickness / 2);
    // убрать вершины на прямой (стена, разрезанная примыканием)
    for (let i = 0; i < pts.length && pts.length > 3; ) {
      const a = pts[(i + pts.length - 1) % pts.length];
      const b = pts[i];
      const c = pts[(i + 1) % pts.length];
      const cr = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
      if (Math.abs(cr) < 1e-6 * Math.max(1, Math.hypot(c.x - a.x, c.y - a.y))) {
        const k = (i + pts.length - 1) % pts.length;
        dist[k] = Math.max(dist[k], dist[i]);
        pts.splice(i, 1);
        dist.splice(i, 1);
      } else i++;
    }
    if (pts.length < 3) continue;
    if (yards.some((y) => pointInPolygon(polygonLabelPoint(pts), y) && Math.abs(polygonArea(y) - polygonArea(pts)) < 0.05)) continue;
    if (axis) {
      out.push(pts);
      continue;
    }
    const offset = insetPolygon(pts, dist.map((d) => -d));
    // Наружный сдвиг самопересекается на узких изломах невыпуклого контура —
    // earcut тогда оставляет газон внутри подвала. Откат к простому контуру осей:
    // он накрывает все комнаты, а кромка в полутолщину стены скрыта в теле стены.
    out.push(isSimplePolygon(offset) ? offset : pts);
  }
  return out;
}

/**
 * Внутренние дворы: замкнутые контуры наружных стен без комнаты внутри, со всех сторон окружённые домом.
 * Отдельного поля в проекте нет — двор видно по самим стенам, поэтому его понимает и файл от помощника.
 * @returns {Array<Array<{x,y}>>} контуры по осям стен
 */
export function yardFaces(walls, rooms) {
  const exterior = walls.filter((w) => w.kind === 'exterior');
  // двор и дом вокруг него — не меньше шести-семи стен; у простых домов искать нечего
  if (exterior.length < 6 || !rooms.length) return [];
  const { inner, outer } = traceFaces(walls, { prune: true });
  const loops = outer.map((l) => l.map((e) => e.p));
  // стены, выходящие на улицу: внешние контуры, не лежащие внутри других
  const street = new Set(outer.filter((l, i) => !loops.some((q, j) => j !== i && pointInPolygon(loops[i][0], q))).flatMap((l) => l.map((e) => e.key)));
  return inner
    .filter((f) => f.area > 1 && f.edges.every((e) => e.wall.kind === 'exterior' && !street.has(e.key)))
    .map((f) => f.poly)
    .filter((poly) => ((c) => !rooms.some((r) => pointInPolygon(c, r.points)))(polygonLabelPoint(poly)));
}

/** Замкнутые контуры стен как полы комнат: дворы пропущены, а дом вокруг двора разрезан на куски без дыр. */
export function floorFaces(walls, yards = []) {
  const faces = findFaces(walls).map((f) => f.poly);
  if (!yards.length) return faces;
  return faces.filter((f) => !yards.some((y) => pointInPolygon(polygonLabelPoint(f), y))).flatMap((f) => {
    const own = yards.filter((y) => pointInPolygon(y[0], f));
    return own.length ? cutPolygon(f, own).flatMap(simpleLoops) : [f];
  });
}

/** Внутренние дворы этажа: axis — по осям стен, open — по граням, где под ногами земля и над головой небо. */
export function levelYards(project, levelId) {
  const walls = project.walls.filter((w) => w.levelId === levelId);
  return yardFaces(walls, project.rooms.filter((r) => r.levelId === levelId)).map((axis) => ({ axis, open: roomNetPolygon({ points: axis }, walls) }));
}

/** Убрать «висячие» рёбра: те, у которых конец ни с чем не соединён (и так до конца). */
function pruneDangling(edges) {
  let list = edges;
  for (;;) {
    const deg = new Map();
    for (const e of list) {
      deg.set(e.u, (deg.get(e.u) || 0) + 1);
      deg.set(e.v, (deg.get(e.v) || 0) + 1);
    }
    const next = list.filter((e) => deg.get(e.u) > 1 && deg.get(e.v) > 1);
    if (next.length === list.length) return list;
    list = next;
  }
}

function traceFaces(walls, { prune = false } = {}) {
  const graph = buildGraph(walls);
  const verts = graph.verts;
  const edges = prune ? pruneDangling(graph.edges) : graph.edges;
  const out = verts.map(() => []);
  const half = [];
  for (const e of edges) {
    const key = `${Math.min(e.u, e.v)}_${Math.max(e.u, e.v)}`;
    const h1 = { from: e.u, to: e.v, wall: e.wall, key, used: false };
    const h2 = { from: e.v, to: e.u, wall: e.wall, key, used: false };
    h1.twin = h2;
    h2.twin = h1;
    half.push(h1, h2);
    out[e.u].push(h1);
    out[e.v].push(h2);
  }
  for (let i = 0; i < verts.length; i++) {
    for (const h of out[i]) {
      const d = sub(verts[h.to], verts[i]);
      h.ang = Math.atan2(d.y, d.x);
    }
    out[i].sort((a, b) => a.ang - b.ang);
  }

  const faces = [];
  const outer = [];
  for (const start of half) {
    if (start.used) continue;
    const loop = [];
    let h = start;
    let guard = 0;
    while (!h.used && guard++ < 10000) {
      h.used = true;
      loop.push(h);
      const list = out[h.to];
      const idx = list.indexOf(h.twin);
      // следующее ребро — ближайшее по часовой стрелке от обратного
      h = list[(idx - 1 + list.length) % list.length];
    }
    if (loop.length < 3) continue;
    const poly = loop.map((e) => verts[e.from]);
    const area = polygonSignedArea(poly);
    if (area > 1e-4) faces.push({ poly: simplifyPolygon(poly.map((p) => ({ ...p }))), area, edges: loop });
    else if (area < -1e-4) outer.push(loop.map((e) => ({ p: verts[e.from], wall: e.wall, key: e.key })));
  }
  return { inner: faces, outer };
}

/** Контур комнаты под точкой или null. */
export function detectRoomAt(walls, point) {
  const faces = findFaces(walls).filter((f) => pointInPolygon(point, f.poly));
  if (!faces.length) return null;
  faces.sort((a, b) => a.area - b.area);
  return faces[0].poly;
}

/** Контур комнаты по внутренним граням: рёбра сдвинуты на половину толщины стены, которая вдоль них идёт. */
export function roomNetPolygon(room, walls) {
  const pts = room.points;
  const insets = pts.map((a, i) => {
    const b = pts[(i + 1) % pts.length];
    let best = 0;
    for (const w of walls) {
      const wa = { x: w.x1, y: w.y1 };
      const wb = { x: w.x2, y: w.y2 };
      const d1 = projectOnSegment(a, wa, wb).dist;
      const d2 = projectOnSegment(b, wa, wb).dist;
      if (d1 < TOL && d2 < TOL) best = Math.max(best, w.thickness / 2);
    }
    return best;
  });
  return insetPolygon(pts, insets);
}

/** «Чистая» площадь комнаты — внутри стен. */
export const roomNetArea = (room, walls) => (room.points.length < 3 ? 0 : polygonArea(roomNetPolygon(room, walls)));
