/**
 * Дома необычной формы и каркас: контур на несколько этажей, дуговая стена, стеклянный фасад, сетка колонн.
 * Функции меняют переданный проект и не знают об интерфейсе — их вызывают инструменты и команды (внутри store.commit).
 */
import {
  cross,
  dist,
  insetPolygon,
  lerp,
  pointInPolygon,
  polygonSignedArea,
  projectOnSegment,
  rectCorners,
  polygonsOverlap,
  bboxOf,
  distToPolygonEdges,
} from '../core/geometry.js';
import { arcLength, arcPoints, shapeOutline } from '../geometry/shapeOutline.js';
import { computeWallGeometry } from '../geometry/wallGeometry.js';
import { levelFootprints } from '../geometry/roomDetect.js';
import { stairLayout } from '../geometry/stairGeometry.js';
import { catalogItem } from './catalog.js';
import { createItem, createRoom, createWall } from './factories.js';
import { ITEM_MATERIALS, setItemProp } from './itemProps.js';
import { addStackedBox, ensureLevel, setAutoRoofs } from './operations.js';
import { getLevel, isBasement, levelIndex, levelWallHeight } from './project.js';
import { WALL_TYPES } from './wallTypes.js';

/** Стены по контуру и одна комната на этаже. */
export function addOutline(project, levelId, pts, opts = {}) {
  const walls = pts.map((p, i) => createWall(levelId, p, pts[(i + 1) % pts.length], { kind: 'exterior', type: opts.type, thickness: opts.thickness }));
  project.walls.push(...walls);
  const room = createRoom(
    levelId,
    pts.map((p) => ({ ...p })),
    { name: opts.roomName || 'Комната', floor: opts.floor },
  );
  project.rooms.push(room);
  return { walls, room };
}

/**
 * Дом любой формы на floors этажей, при желании с крышей. x, y — левый верхний угол, w × d — размер по осям стен.
 * @returns {{ levels: string[], points }}
 */
export function addStackedShape(project, startLevelId, x, y, w, d, opts = {}) {
  if (!opts.shape || opts.shape === 'rect') return { ...addStackedBox(project, startLevelId, x, y, w, d, opts), points: null };
  const points = shapeOutline(opts.shape, w, d, opts.sides).map((p) => ({ x: p.x + x + w / 2, y: p.y + y + d / 2 }));
  const start = Math.max(0, levelIndex(project, startLevelId));
  const levels = [];
  for (let i = 0; i < Math.max(1, opts.floors || 1); i++) {
    const lvl = ensureLevel(project, start + i);
    addOutline(project, lvl.id, points, opts);
    levels.push(lvl.id);
  }
  if (opts.roof && opts.roof !== 'none') setAutoRoofs(project, levels[levels.length - 1], { type: opts.roof });
  return { levels, points };
}

/** Крыши этажа — заново по изменившемуся контуру, вид и уклон прежние. */
function refitRoofs(project, levelId) {
  const old = project.roofs.find((r) => r.levelId === levelId);
  if (!old) return;
  const { id, levelId: lid, x, y, w, d, rotation, contour, ...look } = old;
  setAutoRoofs(project, levelId, look);
}

const ON = 0.06; // точка лежит на оси стены

/**
 * Стена дугой: вместо прямой — n коротких стен с прогибом sag метров (плюс — вправо по ходу стены).
 * Проёмы переезжают на ближайшую грань, примыкающие стены дотягиваются до дуги, пол и крыша идут по ней.
 * stack — так же изогнуть такие же наружные стены на других этажах.
 * @returns {{ ids: string[], dropped: number, sides: number } | null} новые стены этажа и сколько проёмов не поместилось
 */
export function arcWall(project, wallId, sag, { sides = null, stack = false } = {}) {
  const wall = project.walls.find((w) => w.id === wallId);
  if (!wall) return null;
  const [a, b] = [
    { x: wall.x1, y: wall.y1 },
    { x: wall.x2, y: wall.y2 },
  ];
  const L = dist(a, b);
  if (L < 1.2 || Math.abs(sag) < 0.02) return null;
  const same = (w) => {
    const [p, q] = [
      { x: w.x1, y: w.y1 },
      { x: w.x2, y: w.y2 },
    ];
    return (dist(p, a) < 0.05 && dist(q, b) < 0.05) || (dist(p, b) < 0.05 && dist(q, a) < 0.05);
  };
  const list = [
    wall,
    ...(stack && wall.kind === 'exterior' ? project.walls.filter((w) => w !== wall && w.levelId !== wall.levelId && w.kind === 'exterior' && same(w)) : []),
  ];
  // грани не уже самого широкого проёма
  const ids = new Set(list.map((w) => w.id));
  const widest = Math.max(0, ...project.openings.filter((o) => ids.has(o.wallId)).map((o) => o.width));
  const long = arcLength(L, sag);
  const most = Math.max(2, Math.floor(long / Math.max(0.6, widest ? widest + 0.3 : 0)));
  const n = Math.max(2, Math.min(most, 32, Math.round(sides || long / 0.9)));
  let dropped = 0;
  let own = [];
  for (const w of list) {
    const forward = dist({ x: w.x1, y: w.y1 }, a) < 0.05;
    const r = bend(project, w, forward ? sag : -sag, n);
    dropped += r.dropped;
    if (w === wall) own = r.ids;
    refitRoofs(project, w.levelId);
  }
  return { ids: own, dropped, sides: n };
}

function bend(project, w, sag, n) {
  const [a, b] = [
    { x: w.x1, y: w.y1 },
    { x: w.x2, y: w.y2 },
  ];
  const L = dist(a, b);
  const pts = arcPoints(a, b, sag, n);
  const parts = pts.slice(1).map((q, i) => createWall(w.levelId, pts[i], q));
  parts.forEach((p) => {
    const { id, x1, y1, x2, y2 } = p;
    Object.assign(p, w, { id, x1, y1, x2, y2 });
  });
  const along = pts.map((p) => projectOnSegment(p, a, b).along);
  /** Точка дуги напротив точки прямой стены. */
  const map = (s) => {
    if (s <= 1e-6) return { ...a };
    if (s >= L - 1e-6) return { ...b };
    const i = Math.max(
      1,
      along.findIndex((v) => v >= s),
    );
    return lerp(pts[i - 1], pts[i], (s - along[i - 1]) / (along[i] - along[i - 1] || 1));
  };
  const onWall = (p) => {
    const pr = projectOnSegment(p, a, b);
    return pr.dist < ON ? pr.along : null;
  };
  project.walls.splice(project.walls.indexOf(w), 1, ...parts);

  // проёмы — на свои грани; на одной грани помещается один
  const seg = dist(pts[0], pts[1]);
  const room = seg - 0.16;
  const used = new Set();
  let dropped = 0;
  for (const o of project.openings.filter((x) => x.wallId === w.id).sort((p, q) => p.t - q.t)) {
    const want = Math.max(0, Math.min(n - 1, Math.floor((o.t / L) * n)));
    const k = [want, want + 1, want - 1, want + 2, want - 2].find((i) => i >= 0 && i < n && !used.has(i));
    const width = Math.min(o.width, room);
    if (k == null || width < (o.kind === 'window' ? 0.4 : 0.7)) {
      project.openings.splice(project.openings.indexOf(o), 1);
      dropped++;
      continue;
    }
    used.add(k);
    Object.assign(o, { wallId: parts[k].id, width, t: seg / 2 });
  }
  // примыкающие стены этажа
  for (const x of project.walls) {
    if (x.levelId !== w.levelId || parts.includes(x)) continue;
    for (const [kx, ky] of [
      ['x1', 'y1'],
      ['x2', 'y2'],
    ]) {
      const s = onWall({ x: x[kx], y: x[ky] });
      if (s == null || s < 0.05 || s > L - 0.05) continue;
      const p = map(s);
      x[kx] = p.x;
      x[ky] = p.y;
    }
  }
  // пол комнат: край вдоль стены становится дугой
  for (const r of project.rooms) {
    if (r.levelId !== w.levelId) continue;
    const out = [];
    let hit = false;
    r.points.forEach((p, i) => {
      const q = r.points[(i + 1) % r.points.length];
      const [s0, s1] = [onWall(p), onWall(q)];
      const edge = s0 != null && s1 != null && Math.abs(s1 - s0) > 0.05;
      const prev = r.points[(i + r.points.length - 1) % r.points.length];
      const sp = onWall(prev);
      out.push(s0 != null && (edge || (sp != null && Math.abs(sp - s0) > 0.05)) ? map(s0) : p);
      if (!edge) return;
      hit = true;
      const inner = pts.filter((_, k) => k > 0 && k < n && along[k] > Math.min(s0, s1) + 1e-4 && along[k] < Math.max(s0, s1) - 1e-4);
      out.push(...(s1 > s0 ? inner : [...inner].reverse()).map((v) => ({ ...v })));
    });
    if (hit) r.points = out;
  }
  return { ids: parts.map((p) => p.id), dropped };
}

/** Знак прогиба, который выгибает наружную стену наружу (дом — с другой стороны). */
export function outwardSign(project, wall) {
  const [a, b] = [
    { x: wall.x1, y: wall.y1 },
    { x: wall.x2, y: wall.y2 },
  ];
  const L = dist(a, b) || 1;
  const n = { x: -(b.y - a.y) / L, y: (b.x - a.x) / L };
  const probe = (k) => ({ x: (a.x + b.x) / 2 + n.x * k, y: (a.y + b.y) / 2 + n.y * k });
  const rooms = project.rooms.filter((r) => r.levelId === wall.levelId);
  const inside = (k) => rooms.some((r) => pointInPolygon(probe(k), r.points));
  return inside(0.4) && !inside(-0.4) ? -1 : 1;
}

/**
 * Наружные стены — стеклянный фасад (витраж). levelIds — этажи, по умолчанию все надземные.
 * @returns {number} сколько стен стало стеклянными
 */
export function setGlassFacade(project, levelIds = null) {
  const ids = new Set(levelIds || project.levels.map((l) => l.id));
  let n = 0;
  for (const w of project.walls) {
    const level = getLevel(project, w.levelId);
    if (w.kind !== 'exterior' || w.type === 'curtain' || !ids.has(w.levelId) || !level || isBasement(level)) continue;
    w.type = 'curtain';
    w.thickness = WALL_TYPES.curtain.thickness;
    for (const k of ['finishA', 'finishB', 'colorA', 'colorB']) delete w[k];
    w.color = null;
    n++;
  }
  return n;
}

/** Какие колонны ставит сетка: тип каталога → сторона сечения по умолчанию, м. */
export const GRID_COLUMNS = { arch_rc_column: 0.4, arch_steel_column: 0.3, arch_column: 0.5, arch_pier: 0.45, arch_mushroom: 1.8 };
/** Балка под колонну: материал, вид, ширина и высота. */
const BEAM = {
  arch_steel_column: { material: 'steel', form: 'ibeam', d: 0.2, h: 0.35 },
  def: { material: 'concrete', form: 'beam', d: 0.3, h: 0.45 },
};

/**
 * Сетка колонн на этаже: колонны вдоль наружных стен и на пересечениях осей внутри, балки по осям под потолком.
 * Колонна, попавшая на дверь или окно, сдвигается вдоль стены; на лестницы, лифты и мебель не ставится.
 * @returns {{ columns: number, beams: number, skipped: number, ids: string[] }}
 */
export function columnGrid(project, levelId, { step = 6, type = 'arch_rc_column', size = null, beams = true } = {}) {
  const level = getLevel(project, levelId);
  const res = { columns: 0, beams: 0, skipped: 0, ids: [] };
  if (!level) return res;
  const walls = project.walls.filter((w) => w.levelId === levelId);
  const geoms = [...computeWallGeometry(walls).values()];
  const out = geoms.filter((g) => g.wall.kind === 'exterior');
  if (!out.length) return res;
  const half = Math.max(...out.map((g) => g.half));
  const S = size || GRID_COLUMNS[type] || 0.4;
  const solid = type === 'arch_mushroom' ? S * 0.3 : S; // у «гриба» внизу только ствол
  const height = level.height;
  const block = blocked(project, levelId, geoms, solid);
  // колонны и балки, которые уже стоят: второй раз на то же место не ставим
  const here = project.items.filter((it) => it.levelId === levelId);
  const have = here.filter((it) => Object.hasOwn(GRID_COLUMNS, it.type)).map(({ x, y }) => ({ x, y }));
  const laid = here.filter((it) => it.type === 'arch_beam');
  const spots = [...have];
  const near = (p) => spots.some((q) => dist(p, q) < Math.min(step * 0.4, 1.6));
  const put = (p, must = false) => {
    if (near(p)) return;
    if (block(p)) {
      if (must) res.skipped++;
      return;
    }
    spots.push(p);
  };
  const lines = [];
  for (const fp of levelFootprints(walls)) {
    const outline = polygonSignedArea(fp) < 0 ? [...fp].reverse() : fp;
    // оси колонн у стены: толщина стены, половина колонны и зазор; у косой стены квадрат упирается углом
    const ring = insetPolygon(
      outline,
      outline.map((p, i) => {
        const q = outline[(i + 1) % outline.length];
        const k = (Math.abs(q.x - p.x) + Math.abs(q.y - p.y)) / (dist(p, q) || 1);
        return half * 2 + (S / 2) * k + 0.02;
      }),
    );
    if (!ring || ring.length < 3) continue;
    const bb = bboxOf(ring);
    const axis = (from, to) => {
      const k = Math.max(1, Math.ceil((to - from) / step - 0.05));
      return Array.from({ length: k + 1 }, (_, i) => from + ((to - from) * i) / k);
    };
    const [xs, ys] = [axis(bb.minX, bb.maxX), axis(bb.minY, bb.maxY)];
    // углы дома — там, где стена заметно поворачивает
    ring.forEach((p, i) => {
      const [q, r] = [ring[(i + ring.length - 1) % ring.length], ring[(i + 1) % ring.length]];
      const [L0, L1] = [dist(q, p), dist(p, r)];
      const turn = Math.abs(cross({ x: (p.x - q.x) / L0, y: (p.y - q.y) / L0 }, { x: (r.x - p.x) / L1, y: (r.y - p.y) / L1 }));
      if (turn > 0.55) put(p, true);
    });
    // оси: где входят в контур — колонна у стены
    for (const [at, vert, first] of [
      ...xs.map((v, i) => [v, true, i === 0 || i === xs.length - 1]),
      ...ys.map((v, i) => [v, false, i === 0 || i === ys.length - 1]),
    ]) {
      const cuts = chords(ring, at, vert, first);
      for (const [s0, s1] of cuts) {
        const mk = (s) => (vert ? { x: at, y: s } : { x: s, y: at });
        for (const s of [s0, s1]) if (!near(mk(s))) put(slide(mk(s), ring, block));
        if (s1 - s0 > 1.2) lines.push([mk(s0), mk(s1)]);
      }
    }
    for (const x of xs) for (const y of ys) if (pointInPolygon({ x, y }, ring) && distToPolygonEdges({ x, y }, ring) > 1.2) put({ x, y }, true);
  }
  for (const p of spots.slice(have.length)) {
    const it = createItem(levelId, type, p.x, p.y, { onLevel: true });
    Object.assign(it, { w: S, d: S, h: height });
    project.items.push(it);
    res.ids.push(it.id);
    res.columns++;
  }
  if (!beams) return res;
  const look = BEAM[type] || BEAM.def;
  const stairs = stairOutlines(project, levelId);
  for (const [a, b] of lines) {
    const L = dist(a, b);
    // балка опирается на колонны своей оси; крайние концы — у стен
    const cuts = [
      0,
      ...spots
        .map((p) => projectOnSegment(p, a, b))
        .filter((pr) => pr.dist < 0.05 && pr.along > 0.3 && pr.along < L - 0.3)
        .map((pr) => pr.along)
        .sort((p, q) => p - q),
      L,
    ];
    for (let i = 0; i + 1 < cuts.length; i++) {
      const [p, q] = [lerp(a, b, cuts[i] / L), lerp(a, b, cuts[i + 1] / L)];
      const len = dist(p, q) - S * (type === 'arch_mushroom' ? 0.3 : 1) - 0.01;
      if (len < 0.8) continue;
      const it = createItem(levelId, 'arch_beam', (p.x + q.x) / 2, (p.y + q.y) / 2, { onLevel: true });
      const horizontal = Math.abs(q.x - p.x) > Math.abs(q.y - p.y);
      Object.assign(it, { w: len, d: look.d, h: look.h, rotation: horizontal ? 0 : 90, elevation: Math.max(0, height - look.h) });
      setItemProp(it, 'material', look.material);
      setItemProp(it, 'form', look.form);
      it.color = ITEM_MATERIALS[look.material].color;
      // над лестницей балки нет: о неё ударялись бы головой
      const poly = rectCorners(it.x, it.y, it.w, it.d, it.rotation);
      if (stairs.some((s) => polygonsOverlap(poly, s))) continue;
      if (laid.some((o) => o.elevation < it.elevation + it.h && o.elevation + o.h > it.elevation && polygonsOverlap(poly, rectCorners(o.x, o.y, o.w, o.d, o.rotation || 0)) && (o.rotation || 0) % 180 === it.rotation)) continue;
      project.items.push(it);
      res.ids.push(it.id);
      res.beams++;
    }
  }
  return res;
}

/** Отрезки прямой x = at (или y = at) внутри многоугольника; крайняя ось чуть сдвигается внутрь, чтобы не скользить по краю. */
function chords(poly, at, vert, edge) {
  const bb = bboxOf(poly);
  const mid = vert ? (bb.minX + bb.maxX) / 2 : (bb.minY + bb.maxY) / 2;
  const line = edge ? at + Math.sign(mid - at) * 1e-4 : at;
  const [u, v] = vert ? ['x', 'y'] : ['y', 'x'];
  const hits = [];
  poly.forEach((p, i) => {
    const q = poly[(i + 1) % poly.length];
    if (p[u] > line !== q[u] > line) hits.push(p[v] + ((q[v] - p[v]) * (line - p[u])) / (q[u] - p[u]));
  });
  hits.sort((x, y) => x - y);
  const out = [];
  for (let i = 0; i + 1 < hits.length; i += 2) if (hits[i + 1] - hits[i] > 0.4) out.push([hits[i], hits[i + 1]]);
  return out;
}

const stairOutlines = (project, levelId) =>
  project.stairs.filter((s) => s.levelId === levelId).map((s) => stairLayout(s, levelWallHeight(getLevel(project, levelId))).outline);

/** Мешает ли колонне что-нибудь в этой точке: проём, лестница, лифт, мебель, другая колонна. */
function blocked(project, levelId, geoms, S) {
  const openings = [];
  for (const o of project.openings) {
    const g = geoms.find((x) => x.wall.id === o.wallId);
    if (g)
      openings.push(
        rectCorners(
          g.a.x + g.d.x * o.t,
          g.a.y + g.d.y * o.t,
          o.width + 0.1,
          g.half * 2 + (o.kind === 'window' ? 0.3 : 1.7),
          (Math.atan2(g.d.y, g.d.x) * 180) / Math.PI,
        ),
      );
  }
  const things = project.items
    .filter(
      (it) =>
        it.levelId === levelId &&
        !['mep', 'decor'].includes(catalogItem(it.type)?.category) &&
        !catalogItem(it.type)?.ceiling &&
        !catalogItem(it.type)?.decor &&
        (it.elevation || 0) < 1.9,
    )
    .map((it) => rectCorners(it.x, it.y, it.w, it.d, it.rotation || 0));
  const all = [...openings, ...things, ...stairOutlines(project, levelId)];
  return (p) => {
    const sq = rectCorners(p.x, p.y, S, S);
    return all.some((q) => polygonsOverlap(sq, q));
  };
}

/** Сдвинуть колонну вдоль стены от проёма: ближайшее свободное место не дальше 1,6 м. */
function slide(p, ring, block) {
  if (!block(p)) return p;
  let edge = null;
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length];
    const pr = projectOnSegment(p, a, b);
    if (!edge || pr.dist < edge.dist) edge = { a, b, dist: pr.dist, s: pr.along, L: dist(a, b) };
  });
  for (let k = 0.1; k <= 1.6; k += 0.1) {
    for (const s of [edge.s - k, edge.s + k]) {
      if (s < 0 || s > edge.L) continue;
      const q = lerp(edge.a, edge.b, s / edge.L);
      if (!block(q)) return q;
    }
  }
  return p;
}
