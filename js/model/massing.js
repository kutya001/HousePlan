/**
 * Объём здания: этажи разной формы, крылья и вырезы, внутренний двор, скруглённые углы.
 * Всё сводится к одному действию — reshapeLevel: у этажа новый наружный контур, а внутреннее (стены, комнаты,
 * лестницы, мебель) остаётся на месте и подрезается или дотягивается до него. Поэтому лестницы, лифты и колонны
 * стоят друг над другом и в закрученной башне. Функции меняют проект и не знают об интерфейсе (вызывать внутри store.commit).
 */
import {
  bboxOf, dist, distToPolygonEdges, insetPolygon, isSimplePolygon, lerp, lineIntersect, pointInPolygon, polygonArea,
  polygonLabelPoint, polygonSignedArea, projectOnSegment, rectCorners, simplifyPolygon, toWorld,
} from '../core/geometry.js';
import { clipPolygon, cutPolygon, joinPolygons, partsArea, simpleLoops } from '../geometry/polygonCut.js';
import { findFaces, levelFootprints, levelYards } from '../geometry/roomDetect.js';
import { stairLayout } from '../geometry/stairGeometry.js';
import { topShape } from '../geometry/lean.js';
import { autoRoofRects } from '../geometry/roofAuto.js';
import { uid } from '../core/ids.js';
import { createOpening, createRoom, createWall } from './factories.js';
import { MIN_OPEN, faces as alongside, fitLean, hung, setLevelLean, straighten, touchingItems } from './leanFit.js';
import { seatStairs, sweep, troubles, underRoof } from './leanSettle.js';
import { detachTopStorey, setAutoRoofs } from './operations.js';
import { MAX_LEAN, canLean, getLevel, groundLevel, isAttic, isBasement, levelIndex, levelWallHeight, repeatOf } from './project.js';

/** Точка лежит на оси стены, м. */
const ON = 0.05;
/** Короче этого стороны контура не бывают: стене негде соединиться с соседней, м. */
export const MIN_EDGE = 0.3;
/** Одна грань дуги, м. */
const FACET = 0.9;
/** Отдельных этажей в проекте после разбора типовых — не больше: иначе 3D и список этажей не потянут. */
export const MAX_SPLIT = 40;
/** Уже этого проём не сужают: окно и дверь, м. */
/** Отступ проёма от угла, м. */
const OPEN_PAD = 0.12;

const EMPTY = () => ({ openings: 0, items: 0, stairs: 0, rooms: 0, voids: 0 });
const addLost = (a, b) => (Object.keys(a).forEach((k) => (a[k] += b[k] || 0)), a);
/** «окон и дверей: 3, предметов: 2» — что не поместилось; пусто — всё на месте. */
export function lostText(lost) {
  const names = { openings: 'окон и дверей', items: 'предметов', stairs: 'лестниц', rooms: 'комнат', voids: 'проёмов в полу' };
  return Object.entries(names).filter(([k]) => lost[k]).map(([k, name]) => `${name}: ${lost[k]}`).join(', ');
}

const loopsOf = (parts) => parts.flatMap((p) => [p.outer, ...p.holes]);
const inParts = (p, parts) => parts.some((q) => pointInPolygon(p, q.outer) && !q.holes.some((h) => pointInPolygon(p, h)));
const nearLoops = (p, loops) => Math.min(Infinity, ...loops.map((l) => distToPolygonEdges(p, l)));
const edges = (loop) => loop.map((a, i) => ({ a, b: loop[(i + 1) % loop.length] }));
const unit = (a, b) => ((L) => ({ x: (b.x - a.x) / L, y: (b.y - a.y) / L }))(dist(a, b) || 1);
const ends = (w) => [{ x: w.x1, y: w.y1 }, { x: w.x2, y: w.y2 }];
const oriented = (loop, ccw) => (polygonSignedArea(loop) > 0 === ccw ? loop : [...loop].reverse());

/** Контур этажа по осям наружных стен: внешние обходы против часовой, дворы — по часовой. */
export function levelShape(project, levelId) {
  const walls = project.walls.filter((w) => w.levelId === levelId);
  const rooms = project.rooms.filter((r) => r.levelId === levelId);
  const yards = levelYards(project, levelId).map((y) => oriented(simplifyPolygon(y.axis), false));
  const all = levelFootprints(walls, { rooms, axis: true }).map((p) => oriented(simplifyPolygon(p), true));
  return all
    .filter((p, i) => polygonArea(p) > 0.5 && !all.some((q, j) => j !== i && pointInPolygon(p[0], q)))
    .map((outer) => ({ outer, holes: yards.filter((y) => pointInPolygon(y[0], outer)) }));
}

/** Обрезки сторон короче MIN_EDGE, которые остаются от сложения форм, — убрать с наименьшей потерей площади. */
function tidy(loop) {
  const l = [...loop];
  for (let guard = l.length; guard > 0 && l.length > 3; guard--) {
    const i = l.findIndex((p, k) => dist(p, l[(k + 1) % l.length]) < MIN_EDGE);
    if (i < 0) break;
    const ear = (k) => polygonArea([l[(k + l.length - 1) % l.length], l[k], l[(k + 1) % l.length]]);
    const j = (i + 1) % l.length;
    l.splice(ear(i) <= ear(j) ? i : j, 1);
  }
  return l;
}

/** Все ли контуры годятся для стен. */
export function shapeFits(parts) {
  return parts.length > 0 && loopsOf(parts).every((l) => l.length >= 3 && isSimplePolygon(l) && polygonArea(l) > 1 && edges(l).every((e) => dist(e.a, e.b) > MIN_EDGE - 1e-6));
}

/** Отрезок, разрезанный контурами: доли [from, to] в метрах от начала. */
function cutsBy(a, b, loops) {
  const L = dist(a, b);
  const at = new Set([0, L]);
  const d = unit(a, b);
  for (const l of loops) {
    for (const e of edges(l)) {
      const hit = lineIntersect(a, d, e.a, unit(e.a, e.b));
      if (hit && projectOnSegment(hit, e.a, e.b).dist < 1e-3) at.add((hit.x - a.x) * d.x + (hit.y - a.y) * d.y);
      for (const p of [e.a, e.b]) if (projectOnSegment(p, a, b).dist < 1e-3) at.add(projectOnSegment(p, a, b).along);
    }
  }
  const s = [...at].filter((v) => v > -1e-6 && v < L + 1e-6).sort((p, q) => p - q).filter((v, i, m) => !i || v - m[i - 1] > 0.02);
  return s.slice(1).map((v, i) => [s[i], v]);
}

/**
 * Новый наружный контур этажа.
 * @param next — части [{ outer, holes }] по осям стен; holes — внутренние дворы
 * @param opts carry(p) — куда на плане переехала точка прежнего фасада (поворот и сдвиг этажа);
 *   reach — на каком расстоянии от прежней стены искать её замену, м;
 *   keepWalls — прежние наружные стены внутри нового контура остаются внутренними (пристроенное крыло);
 *   stairsOut — список, куда сложить лестницы за новым контуром вместо того, чтобы их убрать
 * @returns сколько чего не поместилось: { openings, items, stairs, rooms, voids }
 */
export function reshapeLevel(project, levelId, next, { carry = (p) => p, reach = 0.1, keepWalls = false, roomName = 'Комната', stairsOut = null } = {}) {
  const lost = EMPTY();
  const old = levelShape(project, levelId);
  const [oldLoops, loops] = [loopsOf(old), loopsOf(next)];
  const own = project.walls.filter((w) => w.levelId === levelId);
  const onOld = (w) => {
    const [a, b] = ends(w);
    return [0.1, 0.5, 0.9].every((t) => nearLoops(lerp(a, b, t), oldLoops) < ON);
  };
  const shell = new Set(own.filter(onOld));
  const opened = new Map(own.map((w) => [w, project.openings.filter((o) => o.wallId === w.id)]));
  const faces = [...shell].map((w) => {
    const [p, q] = ends(w);
    const m = lerp(p, q, 0.5);
    const d = unit(p, q);
    const left = inParts({ x: m.x - d.y * 0.1, y: m.y + d.x * 0.1 }, old);
    const [a, b] = [carry(p), carry(q)];
    return { w, a, b, d: unit(a, b), left, L: dist(a, b) };
  });
  const style = faces.reduce((best, f) => (!best || f.L > best.L ? f : best), null);

  // ── наружные стены нового контура: вид берут у прежней стены на этом месте ──
  const fresh = [];
  const kept = new Set();
  for (const e of loops.flatMap(edges)) {
    const L = dist(e.a, e.b);
    const d = unit(e.a, e.b);
    const like = faces.filter((f) => Math.abs(f.d.x * d.x + f.d.y * d.y) > 0.9995).map((f) => {
      const s = [f.a, f.b].map((p) => (p.x - e.a.x) * d.x + (p.y - e.a.y) * d.y).sort((p, q) => p - q);
      const off = Math.abs((f.a.x - e.a.x) * -d.y + (f.a.y - e.a.y) * d.x);
      return { f, s0: s[0], s1: s[1], off };
    }).filter((x) => x.off < reach + ON && x.s1 > 0.05 && x.s0 < L - 0.05);
    const at = [0, ...like.flatMap((x) => [x.s0, x.s1]).filter((s) => s > MIN_EDGE && s < L - MIN_EDGE), L].sort((p, q) => p - q);
    const marks = at.filter((v, i) => !i || i === at.length - 1 || v - at[i - 1] > MIN_EDGE);
    let run = null;
    const flush = () => {
      if (!run) return;
      const f = run.f || style;
      const same = run.f && f.w && !kept.has(f.w) && [ends(f.w), ends(f.w).reverse()].some(([p, q]) => dist(p, run.a) < 1e-3 && dist(q, run.b) < 1e-3);
      if (same) kept.add(f.w);
      else {
        const flip = f ? !f.left : false; // внутри дома — та же сторона стены, что и была
        const [a, b] = flip ? [run.b, run.a] : [run.a, run.b];
        const w = createWall(levelId, a, b, { kind: 'exterior' });
        const { id, x1, y1, x2, y2 } = w;
        if (f) Object.assign(w, f.w, { id, x1, y1, x2, y2, kind: 'exterior' });
        if (!run.f) delete w.lean; // вид стены взят у другой стороны дома, а наклон — её собственный
        fresh.push(w);
      }
      run = null;
    };
    for (let i = 0; i + 1 < marks.length; i++) {
      const m = (marks[i] + marks[i + 1]) / 2;
      const f = like.filter((x) => x.s0 < m && x.s1 > m).sort((p, q) => p.off - q.off)[0]?.f
        // прежняя стена короче новой стороны — продолжаем ближайшую
        || like.map((x) => ({ f: x.f, gap: Math.max(x.s0 - m, m - x.s1) })).sort((p, q) => p.gap - q.gap)[0]?.f || null;
      const p = { x: e.a.x + d.x * marks[i], y: e.a.y + d.y * marks[i] };
      const q = i + 2 === marks.length ? e.b : { x: e.a.x + d.x * marks[i + 1], y: e.a.y + d.y * marks[i + 1] };
      if (run && run.f === f) run.b = q;
      else {
        flush();
        run = { f, a: i ? p : e.a, b: q };
      }
    }
    flush();
  }

  // ── прежние стены: внутренние подрезаются или дотягиваются до нового контура ──
  const parted = []; // бывшие наружные между домом и крылом
  const inner = [];
  /** Кусок стены от s0 до s1 вместе с проёмами, которые на нём помещаются. */
  const piece = (w, s0, s1, props = {}) => {
    const [a, b] = ends(w);
    const L = dist(a, b);
    if (s1 - s0 < 0.12) return null;
    const p = lerp(a, b, s0 / L);
    const q = lerp(a, b, s1 / L);
    const n = createWall(levelId, p, q);
    const { id, x1, y1, x2, y2 } = n;
    Object.assign(n, w, { id, x1, y1, x2, y2 }, props);
    for (const o of [...(opened.get(w) || [])]) {
      if (o.t < s0 || o.t > s1 || (n.kind !== 'exterior' && w.kind === 'exterior' && o.kind === 'window')) continue;
      if (!place(o, n, o.t - s0)) continue;
      opened.set(w, opened.get(w).filter((x) => x !== o));
    }
    return n;
  };
  for (const w of own) {
    const [a, b] = ends(w);
    if (shell.has(w)) {
      if (kept.has(w)) {
        inner.push(w);
        opened.set(w, []);
      } else if (keepWalls) {
        for (const [s0, s1] of cutsBy(a, b, loops)) {
          const m = lerp(a, b, (s0 + s1) / 2 / dist(a, b));
          if (nearLoops(m, loops) < ON || !inParts(m, next)) continue;
          const n = piece(w, s0, s1, { kind: 'interior' });
          if (n) parted.push(n);
        }
      }
      continue;
    }
    const far = keepWalls ? null : reachOut(w, oldLoops, loops, next);
    const [p, q] = far || [a, b];
    const shift = far ? dist(p, a) : 0;
    if (far) {
      [w.x1, w.y1, w.x2, w.y2] = [p.x, p.y, q.x, q.y];
      for (const o of opened.get(w)) o.t += shift;
    }
    const runs = [];
    for (const [s0, s1] of cutsBy(p, q, loops)) {
      const m = lerp(p, q, (s0 + s1) / 2 / dist(p, q));
      if (!inParts(m, next) || nearLoops(m, loops) < ON) continue;
      if (runs.at(-1)?.[1] === s0) runs.at(-1)[1] = s1;
      else runs.push([s0, s1]);
    }
    if (runs.length === 1 && runs[0][0] < 0.02 && runs[0][1] > dist(p, q) - 0.02) {
      inner.push(w);
      opened.set(w, []);
    } else for (const [s0, s1] of runs) ((n) => n && inner.push(n))(piece(w, s0, s1));
  }
  const gone = new Set(own.filter((w) => !inner.includes(w)));
  const put = [...fresh, ...parted, ...inner.filter((w) => !own.includes(w))];
  const from = project.walls.indexOf(own[0]);
  project.walls = project.walls.filter((w) => !gone.has(w));
  project.walls.splice(from < 0 ? project.walls.length : from, 0, ...put);

  // ── окна и двери фасада — на стену, которая встала на место прежней ──
  for (const f of faces) {
    for (const o of opened.get(f.w) || []) {
      const c = lerp(f.a, f.b, o.t / f.L);
      const spots = fresh.map((w) => {
        const [a, b] = ends(w);
        const pr = projectOnSegment(c, a, b);
        const d = unit(a, b);
        return { w, s: pr.along, far: pr.dist, turn: Math.abs(f.d.x * d.x + f.d.y * d.y) };
      }).filter((x) => x.turn > 0.95 && x.far < reach * 1.5 + 0.6).sort((x, y) => x.far - y.far || y.turn - x.turn);
      if (!spots.some((x) => place(o, x.w, x.s))) continue;
      opened.set(f.w, opened.get(f.w).filter((x) => x !== o));
    }
  }
  const dead = new Set([...opened.values()].flat());
  lost.openings = dead.size;
  project.openings = project.openings.filter((o) => !dead.has(o));

  /** Проём на стену в точке s: сдвигается вдоль неё и сужается, если иначе не встаёт. */
  function place(o, w, s) {
    const L = dist(...ends(w));
    const least = MIN_OPEN[o.kind] || MIN_OPEN.door;
    const others = project.openings.filter((x) => x.wallId === w.id && x !== o).map((x) => [x.t - x.width / 2 - 0.1, x.t + x.width / 2 + 0.1]).sort((p, q) => p[0] - q[0]);
    const gaps = [];
    let at = OPEN_PAD;
    for (const [p, q] of others) {
      gaps.push([at, p]);
      at = Math.max(at, q);
    }
    gaps.push([at, L - OPEN_PAD]);
    // насколько пришлось бы сдвинуть: дальше ширины самого проёма — это уже другое место
    const best = gaps.map(([p, q]) => {
      const width = Math.min(o.width, q - p);
      const t = Math.min(Math.max(s, p + width / 2), q - width / 2);
      return { width, t, move: Math.abs(t - s) };
    }).filter((g) => g.width >= Math.min(least, o.width) && g.move <= Math.max(1, o.width)).sort((p, q) => p.move - q.move)[0];
    if (!best) return false;
    Object.assign(o, { wallId: w.id, t: best.t, width: best.width });
    return true;
  }

  reshapeRooms(project, levelId, old, next, lost, roomName);

  // проход из дома в крыло: иначе в пристройку не попасть
  if (keepWalls) {
    const doors = new Set(project.openings.map((o) => o.wallId));
    const best = parted.filter((w) => dist(...ends(w)) > 1.5).sort((p, q) => dist(...ends(q)) - dist(...ends(p)))[0];
    if (best && !parted.some((w) => doors.has(w.id))) {
      const L = dist(...ends(best));
      project.openings.push(createOpening(best.id, 'arch', { t: L / 2, width: Math.min(2, L - 0.5), height: 2.4, sill: 0 }));
    }
  }

  // ── лестницы, проёмы в полу, предметы ──
  const level = getLevel(project, levelId);
  const out = (poly) => !poly.every((p) => inParts(p, next) || nearLoops(p, loops) < 0.02);
  const outside = project.stairs.filter((s) => s.levelId === levelId && out(stairLayout(s, levelWallHeight(level)).outline));
  if (stairsOut) stairsOut.push(...outside);
  else {
    project.stairs = project.stairs.filter((s) => !outside.includes(s));
    lost.stairs = outside.length;
  }
  project.voids = (project.voids || []).flatMap((v) => {
    if (v.levelId !== levelId || !out(v.points)) return [v];
    const parts = within(v.points, next).filter((p) => polygonArea(p) > 0.5);
    if (!parts.length) lost.voids++;
    return parts.map((points, i) => ({ ...v, id: i ? uid('void') : v.id, points }));
  });
  const skin = Math.max(0.05, ...fresh.map((w) => w.thickness / 2));
  const hangers = new Set(project.items.filter((it) => it.levelId === levelId && hung(project, it)));
  project.items = project.items.filter((it) => {
    if (it.levelId !== levelId) return true;
    const ok = settle(it, { hangs: hangers.has(it), old, oldLoops, next, loops, skin, carry, faces, fresh, reach });
    if (!ok) lost.items++;
    return ok;
  });
  refitRoofs(project, levelId);
  return lost;
}

/** Общая часть контура и этажа — простыми контурами без дыр. */
const within = (poly, parts) => parts.flatMap((q) => clipPolygon(poly, q.outer).flatMap((p) => cutPolygon(p.outer, [...p.holes, ...q.holes]))).flatMap(simpleLoops).map((p) => simplifyPolygon(p)).filter((p) => p.length >= 3 && polygonArea(p) > 0.05);

/** Концы внутренней стены, стоявшие на прежнем фасаде, тянутся до нового; null — тянуть нечего. */
function reachOut(w, oldLoops, loops, next) {
  const pts = ends(w);
  let moved = false;
  const out = pts.map((p, i) => {
    if (nearLoops(p, oldLoops) > ON || !inParts(p, next) || nearLoops(p, loops) < ON) return p;
    const d = unit(pts[1 - i], p);
    const near = nearLoops(p, loops);
    const hits = loops.flatMap(edges).map((e) => {
      const hit = lineIntersect(p, d, e.a, unit(e.a, e.b));
      const s = hit ? (hit.x - p.x) * d.x + (hit.y - p.y) * d.y : -1;
      return hit && s > 0 && projectOnSegment(hit, e.a, e.b).dist < 1e-3 ? { p: { x: hit.x, y: hit.y }, s } : null;
    }).filter(Boolean).sort((a, b) => a.s - b.s);
    if (!hits.length || hits[0].s > near * 4 + 0.3) return p;
    moved = true;
    return hits[0].p;
  });
  return moved ? out : null;
}

/** Комнаты под новый контур: лишнее срезано, прибавка отходит соседней комнате или становится новой. */
function reshapeRooms(project, levelId, old, next, lost, name) {
  const rooms = project.rooms.filter((r) => r.levelId === levelId);
  const made = [];
  for (const r of rooms) {
    const parts = within(r.points, next).filter((p) => polygonArea(p) > Math.min(0.5, polygonArea(r.points) * 0.5)).sort((a, b) => polygonArea(b) - polygonArea(a));
    if (!parts.length) {
      lost.rooms++;
      continue;
    }
    const whole = parts.length === 1 && Math.abs(polygonArea(parts[0]) - polygonArea(r.points)) < 1e-3;
    if (!whole) r.points = parts[0];
    made.push(r, ...parts.slice(1).map((p) => createRoom(levelId, p, { name: r.name, floor: r.floor })));
  }
  const faces = findFaces(project.walls.filter((w) => w.levelId === levelId)).map((f) => f.poly);
  const yards = old.flatMap((p) => p.holes);
  const grown = next.flatMap((p) => {
    const rest = cutPolygon(p.outer, [...p.holes, ...old.map((q) => q.outer)]);
    return [...rest, ...yards.flatMap((y) => clipPolygon(y, p.outer).flatMap((q) => cutPolygon(q.outer, [...q.holes, ...p.holes])))];
  }).flatMap(simpleLoops).filter((p) => polygonArea(p) > 0.02);
  // прибавку делят стены: каждый кусок — своей комнате
  const bits = grown.flatMap((g) => {
    const cut = faces.flatMap((f) => clipPolygon(g, f)).flatMap(simpleLoops).map((p) => ({ p, f: faces.find((q) => pointInPolygon(polygonLabelPoint(p), q)) }));
    const rest = cutPolygon(g, faces).flatMap(simpleLoops).map((p) => ({ p, f: null }));
    return [...cut, ...rest].filter((b) => polygonArea(b.p) > 0.02);
  });
  const touch = (a, b) => edges(a).reduce((s, e) => s + edges(b).reduce((q, g) => {
    if (projectOnSegment(lerp(e.a, e.b, 0.5), g.a, g.b).dist > 0.01 && projectOnSegment(lerp(g.a, g.b, 0.5), e.a, e.b).dist > 0.01) return q;
    const d = unit(e.a, e.b);
    if (Math.abs(d.x * unit(g.a, g.b).x + d.y * unit(g.a, g.b).y) < 0.999) return q;
    const t = [g.a, g.b].map((p) => (p.x - e.a.x) * d.x + (p.y - e.a.y) * d.y).sort((x, y) => x - y);
    return q + Math.max(0, Math.min(t[1], dist(e.a, e.b)) - Math.max(t[0], 0));
  }, 0), 0);
  for (const { p, f } of bits.sort((a, b) => polygonArea(b.p) - polygonArea(a.p))) {
    const near = made
      .filter((r) => !f || pointInPolygon(polygonLabelPoint(r.points), f))
      .map((r) => ({ r, len: touch(r.points, p) }))
      .filter((x) => x.len > 0.1)
      .sort((a, b) => b.len - a.len);
    const host = near.find(({ r }) => {
      const sum = joinPolygons(r.points, p);
      if (sum.length !== 1 || sum[0].holes.length) return false;
      const poly = simplifyPolygon(sum[0].outer);
      if (!isSimplePolygon(poly)) return false;
      r.points = poly;
      return true;
    });
    if (!host && polygonArea(p) > 0.5) made.push(createRoom(levelId, simplifyPolygon(p), { name, floor: rooms[0]?.floor }));
  }
  project.rooms = [...project.rooms.filter((r) => r.levelId !== levelId), ...made];
}

/** На сколько наружу отъехала стена, на которой изнутри висит предмет: { x, y }; null — она на месте, ушла внутрь или её тут больше нет. */
function follow(it, { loops, carry, faces, reach }) {
  const corners = rectCorners(it.x, it.y, it.w, it.d, it.rotation || 0);
  const held = faces.map((f) => {
    const [a, b] = ends(f.w);
    const far = Math.min(...corners.map((p) => projectOnSegment(p, a, b).dist)) - f.w.thickness / 2;
    return { f, a, d: unit(a, b), far, past: projectOnSegment(it, a, b).dist > far + f.w.thickness / 2 + Math.max(it.w, it.d) };
  }).filter((x) => x.far < 0.2 && !x.past && alongside(it, x.d)).sort((p, q) => p.far - q.far)[0];
  if (!held) return null;
  const n = held.f.left ? { x: held.d.y, y: -held.d.x } : { x: -held.d.y, y: held.d.x };
  const most = reach + ON + dist(carry(held.a), held.a);
  const steps = loops.flatMap(edges).filter((e) => Math.abs(unit(e.a, e.b).x * held.d.x + unit(e.a, e.b).y * held.d.y) > 0.9995).map((e) => {
    const s = (e.a.x - held.a.x) * n.x + (e.a.y - held.a.y) * n.y;
    const p = { x: it.x + n.x * s, y: it.y + n.y * s };
    return { s, on: projectOnSegment(p, e.a, e.b).dist < 0.2 + held.f.w.thickness / 2 + Math.max(it.w, it.d) };
  }).filter((x) => x.on && x.s < most).sort((p, q) => Math.abs(p.s) - Math.abs(q.s));
  return steps[0]?.s > 0.005 ? { x: n.x * steps[0].s, y: n.y * steps[0].s } : null;
}

/** Предмет на новом этаже: стоял у фасада — отъезжает внутрь вместе с ним, висел на стене — едет за ней и наружу. false — места нет. */
function settle(it, { hangs, old, oldLoops, next, loops, skin, carry, faces, fresh, reach }) {
  const c = { x: it.x, y: it.y };
  const poly = (x, y) => rectCorners(x, y, it.w, it.d, it.rotation || 0);
  if (!inParts(c, old)) {
    // балкон, кондиционер, вывеска: держатся за стену снаружи и едут с ней
    const wall = faces.map((f) => ({ f, d: projectOnSegment(carry(c), f.a, f.b).dist })).sort((a, b) => a.d - b.d)[0];
    if (!wall) return !inParts(c, next);
    const p = carry(c);
    const near = [...fresh.map((w) => ends(w)), ...edges(loops[0]).map((e) => [e.a, e.b])].map(([a, b]) => ({ a, b, pr: projectOnSegment(p, a, b), turn: Math.abs(unit(a, b).x * wall.f.d.x + unit(a, b).y * wall.f.d.y) }))
      .filter((x) => x.turn > 0.95).sort((a, b) => a.pr.dist - b.pr.dist)[0];
    if (!near || Math.abs(near.pr.dist - wall.d) > reach + 0.3) return !faces.length;
    if (near.pr.along < it.w * 0.3 || near.pr.along > dist(near.a, near.b) - it.w * 0.3) return false;
    const k = wall.d / (near.pr.dist || 1);
    const to = { x: near.pr.point.x + (p.x - near.pr.point.x) * k, y: near.pr.point.y + (p.y - near.pr.point.y) * k };
    if (inParts(to, next) && wall.d > skin) return false;
    const [o, x] = [carry({ x: 0, y: 0 }), carry({ x: 1, y: 0 })];
    Object.assign(it, to, { rotation: (it.rotation || 0) + (Math.atan2(x.y - o.y, x.x - o.x) * 180) / Math.PI });
    return true;
  }
  const depth = (p, parts, ls) => (inParts(p, parts) ? 1 : -1) * nearLoops(p, ls);
  const need = poly(it.x, it.y).map((p) => Math.min(depth(p, old, oldLoops), skin + 0.02));
  const off = hangs && follow(it, { loops, carry, faces, reach });
  const pos = off ? { x: c.x + off.x, y: c.y + off.y } : { ...c };
  const start = { ...pos };
  for (let k = 0; k < 6; k++) {
    const bad = poly(pos.x, pos.y).map((p, i) => ({ p, miss: need[i] - depth(p, next, loops) })).sort((a, b) => b.miss - a.miss)[0];
    if (bad.miss < 0.005) {
      Object.assign(it, pos);
      return inParts(pos, next);
    }
    const e = loops.flatMap(edges).map((g) => ({ g, d: projectOnSegment(bad.p, g.a, g.b).dist })).sort((a, b) => a.d - b.d)[0].g;
    const d = unit(e.a, e.b); // контур обходится так, что дом слева
    pos.x -= d.y * bad.miss;
    pos.y += d.x * bad.miss;
    if (dist(pos, start) > reach + 1) return false;
  }
  return false;
}

/** Крыши этажа — заново по изменившемуся контуру, вид и уклон прежние. */
export function refitRoofs(project, levelId) {
  const old = project.roofs.find((r) => r.levelId === levelId);
  if (!old) return;
  const { id, levelId: lid, x, y, w, d, rotation, contour, ...look } = old;
  setAutoRoofs(project, levelId, look);
}

/** Форму этажа поменять, а конёк единственной крыши оставить вдоль той же стороны: сама она встала бы вдоль длинной, и окна фронтона упёрлись бы в скат. */
function* keepRidge(project, levelId, change) {
  const own = () => project.roofs.filter((r) => r.levelId === levelId);
  const was = own();
  yield* change();
  const [r, ...more] = own();
  if (was.length !== 1 || !r || more.length) return;
  const rotation = was[0].rotation || 0;
  const turn = Math.sin(((rotation - (r.rotation || 0)) * Math.PI) / 180);
  if (Math.abs(turn) < 0.9998) return;
  const k = Math.sign(turn);
  Object.assign(r, { w: r.d, d: r.w, rotation });
  if (r.contour) r.contour = r.contour.map(([u, v]) => [v * k, -u * k]);
}

/** Правка, меняющая верх этажа: крыша, стоявшая точно по контуру, переезжает за ним; поставленная руками остаётся на месте. */
export function withRoofs(project, levelId, change) {
  const roofs = project.roofs.filter((r) => r.levelId === levelId);
  const rects = roofs.length ? autoRoofRects(project, levelId, { flat: roofs[0].type === 'flat' }) : [];
  const auto = roofs.length > 0 && rects.length === roofs.length && rects.every((r, i) => ['x', 'y', 'w', 'd'].every((k) => Math.abs(r[k] - roofs[i][k]) < 0.05));
  change();
  if (auto) refitRoofs(project, levelId);
}

// ── Этажи разной формы ─────────────────────────────────────────────────────

/** Этажи, форму которых можно менять по высоте: обычные выше первого надземного. */
export const massLevels = (project) => project.levels.filter((l) => !isBasement(l) && !isAttic(l) && l !== groundLevel(project));

const turned = (p, c, k, { dx, dy, angle }) => {
  const q = toWorld({ x: p.x - c.x, y: p.y - c.y }, c.x, c.y, angle * k);
  return { x: q.x + dx * k, y: q.y + dy * k };
};

/**
 * Расчёт этажей разной формы — без изменений проекта, для чертёжика и чисел в окне.
 * @param opts from, to — id этажей списка; inset — на сколько меньше каждая сторона на шаг, м (минус — шире);
 *   dx, dy — сдвиг на шаг, м; angle — поворот на шаг, °; every — шаг раз в столько этажей;
 *   lean — наклонные стены вместо уступов: 'sides' — все стороны, 'facets' — только срезанные углы (шаг — каждый этаж)
 * @returns {{ base, steps: [{ levelId, k, n, inset, shape, area, w, h }], stopped, split }}
 *   base — контур этажа под первым шагом, n — этажей на шаге, stopped — с какого шага уменьшать уже некуда
 */
export function planFloors(project, opts) {
  if (opts.lean) return planLean(project, opts);
  const { from, to, inset = 0, dx = 0, dy = 0, angle = 0 } = opts;
  const every = Math.max(1, Math.round(opts.every || 1));
  const list = massLevels(project);
  const [i0, i1] = [list.findIndex((l) => l.id === from), list.findIndex((l) => l.id === to)];
  const range = list.slice(Math.max(0, i0), (i1 < 0 ? list.length - 1 : Math.max(i0, i1)) + 1);
  const under = range.length ? project.levels[levelIndex(project, range[0].id) - 1] : null;
  const base = under ? levelShape(project, under.id) : [];
  const steps = [];
  let storey = 0;
  let stopped = null;
  const main = range.length ? levelShape(project, range[0].id) : [];
  if (!main.length) return { base, steps, stopped, split: 0, centre: null };
  const box = bboxOf(main.flatMap((p) => p.outer));
  const centre = { x: (box.minX + box.maxX) / 2, y: (box.minY + box.maxY) / 2 };
  for (const level of range) {
    const own = levelShape(project, level.id);
    if (!own.length) continue;
    for (let left = repeatOf(project, level); left > 0; ) {
      const k = Math.floor(storey / every) + 1;
      const n = Math.min(left, every - (storey % every));
      const at = (m) => own.map((p) => ({ outer: shrink(p.outer, inset * m), holes: p.holes.map((h) => shrink(h, inset * m)) }));
      // у каждого этажа — последний шаг, на котором его контур ещё годится
      let m = k;
      while (m > 0 && !valid(own, at(m))) m--;
      if (m < k) stopped ??= k;
      const shape = at(m).map((p) => ({ outer: p.outer.map((q) => turned(q, centre, k, { dx, dy, angle })), holes: p.holes.map((h) => h.map((q) => turned(q, centre, k, { dx, dy, angle }))) }));
      const b = bboxOf(at(m).flatMap((p) => p.outer));
      steps.push({ levelId: level.id, k, n, inset: inset * m, shape, area: partsArea(shape), w: b.w, h: b.h });
      storey += n;
      left -= n;
    }
  }
  const split = steps.length - new Set(steps.map((s) => s.levelId)).size;
  return { base, steps, stopped, split, centre, same: !inset && !dx && !dy && !angle };
}

/** Этажи, которым можно задать наклон стен: и первый тоже. */
export const leanLevels = (project) => project.levels.filter((l) => !isBasement(l) && !isAttic(l));

/** Контур со срезанными наружными углами; t — сколько снято с каждой стороны. null — срезать столько не выйдет. */
function facet(loop, t) {
  const n = loop.length;
  const cut = loop.map((p, i) => {
    const [u, v] = [unit(loop[(i + n - 1) % n], p), unit(p, loop[(i + 1) % n])];
    return u.x * v.y - u.y * v.x > 0.35 ? { u, v } : null; // почти прямые и внутренние углы не трогаем
  });
  if (!cut.some(Boolean)) return null;
  for (let i = 0; i < n; i++) if (dist(loop[i], loop[(i + 1) % n]) - (cut[i] ? t : 0) - (cut[(i + 1) % n] ? t : 0) < MIN_EDGE) return null;
  return loop.flatMap((p, i) => (cut[i] ? [{ x: p.x - cut[i].u.x * t, y: p.y - cut[i].u.y * t }, { x: p.x + cut[i].v.x * t, y: p.y + cut[i].v.y * t }] : [p]));
}

/** Расчёт этажей с наклонными стенами: пол каждого — верх предыдущего. Ответ — как у planFloors, у шагов ещё top (верх) и lean. */
function planLean(project, { from, to, inset = 0, lean }) {
  const list = leanLevels(project);
  const [i0, i1] = [list.findIndex((l) => l.id === from), list.findIndex((l) => l.id === to)];
  const range = list.slice(Math.max(0, i0), (i1 < 0 ? list.length - 1 : Math.max(i0, i1)) + 1);
  const cuts = lean === 'facets';
  const d = Math.max(-MAX_LEAN, Math.min(MAX_LEAN, cuts ? Math.abs(inset) : inset));
  const steps = [];
  let stopped = null;
  let k = 0;
  const base = range.length ? levelShape(project, range[0].id) : [];
  for (const level of range) {
    const own = levelShape(project, level.id);
    if (!own.length) continue;
    // дворы остаются отвесными
    const at = (m) => {
      const outer = own.map((p) => (cuts ? facet(p.outer, d * (m + 1)) : shrink(p.outer, d * m)));
      const next = outer.every(Boolean) && own.map((p, i) => ({ outer: outer[i], holes: p.holes }));
      return next && (cuts ? shapeFits(next) && next.every((p) => p.holes.every((h) => h.every((q) => pointInPolygon(q, p.outer) && distToPolygonEdges(q, p.outer) > 1))) : valid(own, next)) ? next : null;
    };
    for (let i = 0; i < repeatOf(project, level); i++, k++) {
      let m = k;
      while (m > 0 && !at(m)) m--;
      const shape = at(m) || own;
      const top = m === k && at(m) ? at(m + 1) : null;
      if (!top) stopped ??= k + 1;
      const b = bboxOf(shape.flatMap((p) => p.outer));
      steps.push({ levelId: level.id, k: k + 1, n: 1, inset: d, shape, top, area: partsArea(shape), w: b.w, h: b.h, cut: cuts && !!at(m) });
    }
  }
  const same = !d || !steps.some((s) => s.top);
  return { base, steps, stopped, split: steps.length - new Set(steps.map((s) => s.levelId)).size, centre: null, same, above: same ? null : overLean(project, steps) };
}

/**
 * Этаж над последним наклонённым: { levelId, seat }. seat — мансарда стояла ровно на его стенах и пересядет на новый верх;
 * иначе этаж остаётся прежним, и на стыке будет уступ или нависание. null — над ним ничего нет.
 */
function overLean(project, steps) {
  const last = steps.at(-1);
  const level = project.levels[levelIndex(project, last.levelId) + 1];
  const shape = level ? levelShape(project, level.id) : [];
  if (!shape.length) return null;
  const like = (a, b) => a.length === b.length && Math.abs(partsArea(a) - partsArea(b)) < 0.05 && loopsOf(a).flat().every((p) => nearLoops(p, loopsOf(b)) < ON);
  if (like(shape, last.top || last.shape)) return null;
  const under = topShape(project, last.levelId) || levelShape(project, last.levelId);
  return { levelId: level.id, seat: isAttic(level) && like(shape, under) };
}

/** Задать этажу наклон из расчёта и подогнать под него окна, лестницы, мебель и крышу. */
function* leanLevel(project, levelId, step, mode, { touching, stairsOut, known }) {
  const level = getLevel(project, levelId);
  setLevelLean(level, mode === 'sides' && step.top ? -step.inset : 0);
  const walls = project.walls.filter((w) => w.levelId === levelId);
  for (const w of walls) delete w.lean;
  if (mode === 'facets' && step.top) {
    // срезы идут парами вершин: сторона, у которой нет такой же в верхнем контуре по длине, и есть срез
    step.shape.forEach((p, i) => edges(p.outer).forEach((e, j) => {
      const t = edges(step.top[i].outer)[j];
      const n = { x: unit(e.a, e.b).y, y: -unit(e.a, e.b).x };
      const out = (t.a.x - e.a.x) * n.x + (t.a.y - e.a.y) * n.y;
      if (Math.abs(out) > 1e-3) for (const w of walls) if (ends(w).every((q) => projectOnSegment(q, e.a, e.b).dist < ON)) w.lean = out;
    }));
  }
  const above = project.levels[levelIndex(project, levelId) + 1];
  const stairs = yield* seatStairs(project, levelId, { out: stairsOut, shape: step.shape, known: new Set([...known.get(levelId), ...(known.get(above?.id) || [])]) });
  const lost = fitLean(project, levelId, touching);
  lost.stairs += stairs;
  refitRoofs(project, levelId);
  return addLost(lost, yield* sweep(project, levelId, known.get(levelId)));
}

/** Поставить этаж на верхний контур наклонных стен под ним (после копирования планировки снизу). @returns потери или null — стены отвесные */
export function seatOnLean(project, levelId) {
  const under = project.levels[levelIndex(project, levelId) - 1];
  const shape = under && canLean(project, under) && topShape(project, under.id);
  if (!shape || !levelShape(project, levelId).length) return null;
  return reshapeLevel(project, levelId, shape, { reach: MAX_LEAN });
}

/** Контур, сжатый на d (минус — расширенный); двор при этом не меняется в размере наружу дома — он сжимается сам. */
const shrink = (loop, d) => (d ? insetPolygon(loop, loop.map(() => (polygonSignedArea(loop) > 0 ? d : -d))) : loop);
/** Каждая сторона сохранила направление, и контур годится для стен. */
const valid = (own, next) =>
  shapeFits(next) &&
  own.every((p, i) => [p.outer, ...p.holes].every((l, j) => {
    const q = [next[i].outer, ...next[i].holes][j];
    return edges(l).every((e, k) => ((a, b) => a.x * b.x + a.y * b.y > 0)(unit(e.a, e.b), unit(edges(q)[k].a, edges(q)[k].b)));
  })) &&
  next.every((p) => p.holes.every((h) => h.every((q) => pointInPolygon(q, p.outer) && distToPolygonEdges(q, p.outer) > 1)));

/**
 * Этажи разной формы: уступы, расширение, сдвиг и поворот (opts — как у planFloors).
 * Типовой этаж, которому нужны разные формы, разбирается на отдельные.
 * @returns {null | { lost, levels, split, stopped }} null — менять нечего или этажей вышло бы слишком много
 */
export function transformFloors(project, opts) {
  const work = floorSteps(project, opts);
  let step = work.next();
  while (!step.done) step = work.next();
  return step.value;
}

/** То же действие по шагам: после каждого этажа — остановка с уже потерянным, чтобы длинный расчёт можно было делать частями. */
function* floorSteps(project, opts) {
  const plan = planFloors(project, opts);
  if (plan.same || !plan.steps.length || project.levels.length + plan.split > MAX_SPLIT) return null;
  const lost = EMPTY();
  const { dx = 0, dy = 0, angle = 0 } = opts;
  // сначала разобрать типовые этажи: сверху вниз, чтобы номера повторов не сбивались
  const target = new Map();
  for (const id of new Set(plan.steps.map((s) => s.levelId))) {
    const own = plan.steps.filter((s) => s.levelId === id);
    for (const s of own.slice(1).reverse()) target.set(s, peel(project, id, s.n));
    target.set(own[0], id);
  }
  // что проверка говорила о каждом этаже до перемен: новых бед наклон добавить не должен
  const known = new Map();
  const top = opts.lean && project.levels[levelIndex(project, target.get(plan.steps.at(-1))) + 1];
  if (opts.lean) {
    for (const id of [...plan.steps.map((s) => target.get(s)), ...(top ? [top.id] : [])]) {
      yield lost;
      known.set(id, troubles(project, id));
    }
  }
  for (const s of plan.steps) {
    yield lost;
    if (opts.lean) {
      const id = target.get(s);
      const stairsOut = [];
      straighten(project, id);
      const touching = touchingItems(project, id);
      const now = levelShape(project, id);
      yield* keepRidge(project, id, function* () {
        if (Math.abs(partsArea(now) - s.area) > 1e-3) addLost(lost, reshapeLevel(project, id, s.shape, { reach: Math.abs(s.inset) * s.k * 1.5 + 0.1, stairsOut }));
        addLost(lost, yield* leanLevel(project, id, s, opts.lean, { touching, stairsOut, known }));
      });
      continue;
    }
    const c = plan.centre;
    addLost(lost, reshapeLevel(project, target.get(s), s.shape, { carry: (p) => turned(p, c, s.k, { dx, dy, angle }), reach: Math.abs(s.inset) * 1.5 + 0.1 }));
  }
  if (top) {
    yield lost;
    // мансарда пересаживается на новый верх стен, крыша — вместе с ней
    const { top: up, shape } = plan.steps.at(-1);
    if (plan.above?.seat) {
      yield* keepRidge(project, top.id, function* () {
        yield;
        addLost(lost, reshapeLevel(project, top.id, up || shape, { reach: MAX_LEAN * plan.steps.length }));
      });
      lost.openings += underRoof(project, top.id, known.get(top.id));
    }
    addLost(lost, yield* sweep(project, top.id, known.get(top.id)));
  }
  return { lost, levels: plan.steps.map((s) => target.get(s)), split: plan.split, stopped: plan.stopped, above: plan.above };
}

/**
 * Что не поместится, если применить transformFloors с этими настройками: само действие на копии проекта.
 * Большой дом считается порциями по budget мс, между ними окно успевает отвечать на движения.
 * @param opts как у transformFloors
 * @param done(lost | null) — готово; null — менять нечего
 * @param tools later(fn) — отложить следующую порцию, budget — длина порции, мс
 * @returns функция отмены: настройки сменились, прежний ответ не нужен
 */
export function previewLosses(project, opts, done, { later = (fn) => setTimeout(fn, 0), budget = 40 } = {}) {
  let live = true;
  let work = null;
  const run = () => {
    if (!live) return;
    const until = Date.now() + budget;
    work ??= floorSteps(structuredClone(project), opts);
    let step;
    do step = work.next();
    while (!step.done && Date.now() < until);
    if (step.done) done(step.value?.lost || null);
    else later(run);
  };
  later(run);
  return () => (live = false);
}

/** Верхние n повторов типового этажа — отдельной записью. @returns id нового этажа */
function peel(project, levelId, n) {
  const level = getLevel(project, levelId);
  const all = repeatOf(project, level);
  const top = detachTopStorey(project, levelId);
  if (all - n > 1) level.repeat = all - n;
  else delete level.repeat;
  if (n > 1) top.repeat = n;
  return top.id;
}

// ── Сложение и вычитание форм ──────────────────────────────────────────────

/**
 * Пристроить к этажам крыло или вырезать из них кусок; вырез внутри дома — внутренний двор.
 * @param mode 'add' | 'cut'
 * @returns {{ lost, done: string[], missed: number, yard: boolean }} done — изменённые этажи, missed — где не вышло
 */
export function combineOutline(project, levelIds, points, mode) {
  const poly = oriented(simplifyPolygon(points), true);
  const res = { lost: EMPTY(), done: [], missed: 0, yard: false };
  for (const id of levelIds) {
    const own = levelShape(project, id);
    if (!own.length) {
      res.missed++;
      continue;
    }
    let next;
    if (mode === 'add') {
      // сперва прибавляем к одной части, потом сливаем с остальными, до которых крыло достало
      let sum = { outer: poly, holes: [] };
      const apart = [];
      for (const p of own) {
        const j = joinPolygons(p.outer, sum.outer);
        if (j.length !== 1) apart.push(p);
        else sum = { outer: j[0].outer, holes: [...j[0].holes, ...sum.holes, ...p.holes.flatMap((h) => cutPolygon(h, [poly]).map((q) => q.outer))] };
      }
      next = [sum, ...apart];
    } else next = own.flatMap((p) => cutPolygon(p.outer, [...p.holes, poly]));
    next = next.map((p) => ({ outer: oriented(tidy(simplifyPolygon(p.outer)), true), holes: p.holes.map((h) => oriented(tidy(simplifyPolygon(h)), false)).filter((h) => polygonArea(h) > 1) })).filter((p) => polygonArea(p.outer) > 1);
    if (!shapeFits(next) || Math.abs(partsArea(next) - partsArea(own)) < 0.1) {
      res.missed++;
      continue;
    }
    res.yard = res.yard || next.reduce((n, p) => n + p.holes.length, 0) > own.reduce((n, p) => n + p.holes.length, 0);
    addLost(res.lost, reshapeLevel(project, id, next, { keepWalls: mode === 'add', roomName: 'Крыло' }));
    res.done.push(id);
  }
  return res;
}

// ── Углы ───────────────────────────────────────────────────────────────────

/** Угол контура, срезанный или скруглённый; r ограничен длиной соседних сторон. */
function softCorner(prev, p, next, r, chamfer) {
  const [u, v] = [unit(p, prev), unit(p, next)];
  const cos = u.x * v.x + u.y * v.y;
  const half = Math.acos(Math.max(-1, Math.min(1, cos))) / 2;
  if (half > 1.5 || half < 0.05) return [p]; // почти прямая или игла
  const most = Math.min(dist(p, prev), dist(p, next)) - MIN_EDGE;
  const t = Math.min(chamfer ? r : r / Math.tan(half), most);
  if (t < 0.15) return [p];
  const a = { x: p.x + u.x * t, y: p.y + u.y * t };
  const b = { x: p.x + v.x * t, y: p.y + v.y * t };
  if (chamfer) return [a, b];
  const R = t * Math.tan(half);
  const n = Math.max(2, Math.min(24, Math.round((R * (Math.PI - 2 * half)) / FACET), Math.floor((R * (Math.PI - 2 * half)) / 0.45)));
  const k = R / Math.sin(half);
  const m = unit({ x: 0, y: 0 }, { x: u.x + v.x, y: u.y + v.y });
  const c = { x: p.x + m.x * k, y: p.y + m.y * k };
  const a0 = Math.atan2(a.y - c.y, a.x - c.x);
  let da = Math.atan2(b.y - c.y, b.x - c.x) - a0;
  da = Math.atan2(Math.sin(da), Math.cos(da));
  return Array.from({ length: n + 1 }, (_, i) => (i === 0 ? a : i === n ? b : { x: c.x + Math.cos(a0 + (da * i) / n) * R, y: c.y + Math.sin(a0 + (da * i) / n) * R }));
}

/** Углы контура этажа для окна «Углы»: настоящие, не грани дуги. */
export function shapeCorners(project, levelId) {
  return loopsOf(levelShape(project, levelId)).flatMap((l) => l.map((p, i) => {
    const [a, b] = [l[(i + l.length - 1) % l.length], l[(i + 1) % l.length]];
    const [u, v] = [unit(a, p), unit(p, b)];
    return { x: p.x, y: p.y, u, v, turn: u.x * v.y - u.y * v.x, cos: u.x * v.x + u.y * v.y };
  })).filter((c) => c.cos < 0.92);
}

/** Контур с обработанными углами (corners — как у shapeCorners); found — сколько углов нашлось. */
export function softenShape(parts, corners, radius, chamfer = false) {
  let found = 0;
  const soft = (l) => {
    const pick = l.map((p, i) => {
      const [a, b] = [l[(i + l.length - 1) % l.length], l[(i + 1) % l.length]];
      const [u, v] = [unit(a, p), unit(p, b)];
      return corners.some((c) => dist(c, p) < 8 && u.x * c.u.x + u.y * c.u.y > 0.999 && v.x * c.v.x + v.y * c.v.y > 0.999 && nearest(c, l) === p);
    });
    return l.flatMap((p, i) => {
      if (!pick[i]) return [p];
      const [j, k] = [(i + l.length - 1) % l.length, (i + 1) % l.length];
      // сосед тоже скругляется — сторону делят пополам
      const share = (q, on) => (on ? lerp(p, q, 0.5) : q);
      const out = softCorner(share(l[j], pick[j]), p, share(l[k], pick[k]), radius, chamfer);
      if (out.length > 1) found++;
      return out;
    });
  };
  return { shape: parts.map((p) => ({ outer: soft(p.outer), holes: p.holes.map(soft) })), found };
}
/** Тот же угол на другом этаже: ближайший с такими же направлениями сторон. */
function nearest(c, loop) {
  let best = null;
  loop.forEach((p, i) => {
    const [a, b] = [loop[(i + loop.length - 1) % loop.length], loop[(i + 1) % loop.length]];
    const [u, v] = [unit(a, p), unit(p, b)];
    if (u.x * c.u.x + u.y * c.u.y < 0.999 || v.x * c.v.x + v.y * c.v.y < 0.999) return;
    if (!best || dist(c, p) < dist(c, best)) best = p;
  });
  return best;
}

/**
 * Скруглить или срезать выбранные углы сразу на нескольких этажах.
 * @returns {{ lost, corners: number, done: string[], missed: number }} missed — этажи, где такого угла нет
 */
export function roundCorners(project, levelIds, corners, radius, { chamfer = false } = {}) {
  const res = { lost: EMPTY(), corners: 0, done: [], missed: 0 };
  for (const id of levelIds) {
    const own = levelShape(project, id);
    const { shape, found } = softenShape(own, corners, radius, chamfer);
    if (!found || !shapeFits(shape)) {
      res.missed++;
      continue;
    }
    addLost(res.lost, reshapeLevel(project, id, shape, { reach: 0.1 }));
    res.corners = Math.max(res.corners, found);
    res.done.push(id);
  }
  return res;
}

// ── Контур точками ─────────────────────────────────────────────────────────

/**
 * Контур, нарисованный точками, где стороны могут быть дугой или плавной кривой.
 * @param sides — вид стороны после каждой точки: 'line' | 'arc' (выгнута наружу) | 'smooth' (плавно через соседние точки)
 * @param bulge — прогиб дуги в долях стороны; минус — вогнуть внутрь. У стороны может быть свой: { kind, bulge }
 */
export function curvedOutline(points, sides = [], common = 0.25) {
  const n = points.length;
  if (n < 3) return points.map((p) => ({ x: p.x, y: p.y }));
  const ccw = polygonSignedArea(points) > 0;
  const out = [];
  points.forEach((a, i) => {
    const b = points[(i + 1) % n];
    const L = dist(a, b);
    out.push({ x: a.x, y: a.y });
    const { kind, bulge = common } = typeof sides[i] === 'object' ? sides[i] : { kind: sides[i] || 'line' };
    const steps = Math.min(32, Math.round((L * (kind === 'arc' ? 1 + 2 * bulge * bulge : 1.05)) / FACET));
    if (kind === 'line' || steps < 2) return;
    const [p, q] = [points[(i + n - 1) % n], points[(i + 2) % n]];
    const d = unit(a, b);
    const side = { x: ccw ? d.y : -d.y, y: ccw ? -d.x : d.x };
    const s = bulge * L;
    const R = Math.abs(s) > 1e-3 ? (L * L) / 4 / Math.abs(s) / 2 + Math.abs(s) / 2 : 0;
    for (let k = 1; k < steps; k++) {
      const t = k / steps;
      if (kind === 'smooth') {
        const f = (u, v, w, z) => 0.5 * (2 * v + (w - u) * t + (2 * u - 5 * v + 4 * w - z) * t * t + (3 * v - u - 3 * w + z) * t * t * t);
        out.push({ x: f(p.x, a.x, b.x, q.x), y: f(p.y, a.y, b.y, q.y) });
        continue;
      }
      if (!R) continue;
      const half = Math.abs(s) > L / 2 ? Math.PI - Math.asin(Math.min(1, L / 2 / R)) : Math.asin(Math.min(1, L / 2 / R));
      const an = -half + 2 * half * t;
      const [along, up] = [L / 2 + R * Math.sin(an), (R * Math.cos(an) - R * Math.cos(half)) * Math.sign(s)];
      out.push({ x: a.x + d.x * along + side.x * up, y: a.y + d.y * along + side.y * up });
    }
  });
  return out;
}
