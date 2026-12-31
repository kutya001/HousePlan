/**
 * Наклонные стены и то, что стоит у них: как задать наклон этажу или одной стороне, что наверху не помещается
 * и как это поправить (окно уже, шкаф дальше от стены). Само построение — geometry/lean.js.
 */
import { pointInPolygon, polygonsOverlap, projectOnSegment, rectCorners } from '../core/geometry.js';
import { leanProblem, levelLean, sideWalls } from '../geometry/lean.js';
import { stairLayout } from '../geometry/stairGeometry.js';
import { computeWallGeometry, pointOnWall } from '../geometry/wallGeometry.js';
import { catalogItem } from './catalog.js';
import { itemElevation } from './layers.js';
import { cleanLean, getLevel } from './project.js';

/** Уже этого проём не сужают: он теряется, м. */
export const MIN_OPEN = { window: 0.4, door: 0.7 };
/** Меньше этого предмет заходит в стену незаметно, м. */
const TOUCH = 0.02;

/** Наклон всего этажа (0 — отвесные стены). Окна и мебель не меняются: чего не помещается, покажет проверка. */
export function setLevelLean(level, v) {
  const lean = cleanLean(v);
  if (lean) level.lean = lean;
  else delete level.lean;
}

/** Наклон одной стороны дома: всем стенам на ней; null — как у этажа. */
export function setWallLean(project, wall, v) {
  for (const w of sideWalls(project, wall)) {
    if (v === null || !Number.isFinite(v)) delete w.lean;
    else w.lean = cleanLean(v);
  }
}

/** Висит на стене, а не стоит на полу или на другом предмете (микроволновка на столешнице остаётся на столешнице). */
export function hung(project, it) {
  const c = catalogItem(it.type);
  const up = it.elevation || 0;
  if (c?.ceiling || c?.onTop || c?.skylight || c?.roofMount || !(up > 0.3 || (up > 0.05 && c?.wallSnap))) return false;
  const y = itemElevation(project, it);
  return !project.items.some((b) => b !== it && b.levelId === it.levelId && catalogItem(b.type)?.category !== 'mep' &&
    Math.abs(itemElevation(project, b) + (b.h || 0) - y) < 0.06 && pointInPolygon(it, rectCorners(b.x, b.y, b.w, b.d, b.rotation || 0)));
}

/** Предмет развёрнут вдоль стороны с направлением d — спиной или лицом к ней. */
export const faces = (it, d) => ((a) => Math.abs(Math.cos(a) * d.x + Math.sin(a) * d.y) > 0.98)(((it.rotation || 0) * Math.PI) / 180);

/** На какой стене, уходящей кверху наружу, висит предмет: { e, s } — сторона и на сколько он на своей высоте от неё отъехал. */
function holder(project, lean, it, k) {
  const y0 = itemElevation(project, it);
  if (!hung(project, it)) return null;
  const at = Math.max(0, Math.min(1, y0 / lean.H));
  const { e, depth } = rectCorners(it.x, it.y, it.w, it.d, it.rotation || 0).map((p) => lean.near(p, k ?? at)).sort((a, b) => a.depth - b.depth)[0];
  return e.lean > 0 && Math.abs(depth) < 0.2 && faces(it, e.d) ? { e, s: e.lean * at } : null;
}

/** Вернуть предметы со стен, наклонённых наружу раньше, туда, где они висели бы у отвесной стены, — перед новой формой этажа. */
export function straighten(project, levelId) {
  const lean = levelLean(project, levelId);
  if (!lean) return;
  for (const it of project.items) {
    const hold = it.levelId === levelId && holder(project, lean, it);
    if (hold) Object.assign(it, { x: it.x - hold.e.n.x * hold.s, y: it.y - hold.e.n.y * hold.s });
  }
}

/** Куда отодвинуть предмет, чтобы он не заходил в наклонную стену. @returns {{ x, y, ok }} */
function clear(project, lean, it, y1) {
  const poly = (p) => rectCorners(p.x, p.y, it.w, it.d, it.rotation || 0);
  const k = Math.max(0, Math.min(1, y1 / lean.H));
  const pos = { x: it.x, y: it.y };
  // висел на стене, которая уходит наружу, — едет за ней
  const hold = holder(project, lean, it, 0);
  if (hold) return { x: it.x + hold.e.n.x * hold.s, y: it.y + hold.e.n.y * hold.s, ok: true };
  const need = poly(pos).map((p) => Math.min(0, lean.near(p, 0).depth));
  for (let i = 0; i < 8; i++) {
    const bad = poly(pos).map((p, j) => ((n) => ({ n, miss: need[j] - n.depth }))(lean.near(p, k))).sort((a, b) => b.miss - a.miss)[0];
    if (bad.miss < 0.003) return { ...pos, ok: true };
    pos.x -= bad.n.e.n.x * bad.miss;
    pos.y -= bad.n.e.n.y * bad.miss;
    if (Math.hypot(pos.x - it.x, pos.y - it.y) > Math.abs(bad.n.e.lean) + 1) break;
  }
  return { ...pos, ok: false };
}

/** Упирается ли марш в стену, завалившуюся внутрь. */
export const stairHits = (lean, layout) => layout.steps.some((st) => st.poly.some((p) => {
  const n = lean.near(p, Math.max(0, Math.min(1, st.top / lean.H)));
  return n.e.lean < 0 && n.depth < -TOUCH;
}));

/**
 * Что на этаже не уживается с наклоном стен.
 * @returns null — наклона нет; иначе {{ openings, doors, stairs, items: [{ it, to, gone }] }}:
 *   openings — окна и двери, которым наверху не хватает длины стены; doors — проёмы перегородок, срезанные наклонной стеной;
 *   to — где предмету место, gone — места нет
 */
export function leanIssues(project, levelId) {
  const lean = levelLean(project, levelId);
  if (!lean) return null;
  const walls = project.walls.filter((w) => w.levelId === levelId);
  const geoms = computeWallGeometry(walls);
  const [openings, doors] = [[], []];
  for (const o of project.openings) {
    const g = geoms.get(o.wallId);
    if (!g) continue;
    if (lean.edgeOf(o.wallId)) {
      if (!lean.fits(o)) openings.push(o);
    } else if (!lean.fin(g)) {
      const k = Math.min(1, (o.sill + o.height) / lean.H);
      const cut = [-1, 1].some((s) => ((n) => n.e.lean < 0 && n.depth < TOUCH)(lean.near(pointOnWall(g, o.t + (s * o.width) / 2), k)));
      if (cut) doors.push(o);
    }
  }
  const stairs = project.stairs.filter((s) => s.levelId === levelId && stairHits(lean, stairLayout(s, lean.H)));
  const items = [];
  const floor = lean.contour(0);
  for (const it of project.items) {
    if (it.levelId !== levelId) continue;
    const y0 = itemElevation(project, it);
    const y1 = y0 + (it.h || 0);
    if (floor.some((c) => pointInPolygon(it, c))) {
      const to = clear(project, lean, it, y1);
      if (Math.hypot(to.x - it.x, to.y - it.y) > TOUCH) items.push({ it, to, gone: !to.ok });
      continue;
    }
    // снаружи: балкон, кондиционер, вывеска
    const { e } = lean.near(it, 0);
    const far = Math.min(...rectCorners(it.x, it.y, it.w, it.d, it.rotation || 0).map((p) => projectOnSegment(p, e.a, e.b).dist));
    if (!e.lean || far > e.half + 0.4) continue;
    const box = it.type === 'loggia' || (it.type === 'balcony' && e.lean > 0) || !!catalogItem(it.type)?.toGround;
    const s = e.lean * Math.max(0, Math.min(1, (e.lean > 0 ? y1 : y0) / lean.H));
    if (box || Math.abs(s) > TOUCH) items.push({ it, to: { x: it.x + e.n.x * s, y: it.y + e.n.y * s }, gone: box && Math.abs(e.lean) > 0.1, outside: true });
  }
  return { openings, doors, stairs, items };
}

/** Предметы, стоящие друг в друге (стул под столом, техника в кухне): ключи пар «id|id». */
export function touchingItems(project, levelId) {
  const list = project.items.filter((it) => it.levelId === levelId && catalogItem(it.type)?.category !== 'mep').map((it) => ({ it, y: itemElevation(project, it) }));
  const out = new Set();
  list.forEach((a, i) => list.slice(i + 1).forEach((b) => meet(a, b) && out.add(pair(a.it, b.it))));
  return out;
}
const pair = (a, b) => (a.id < b.id ? `${a.id}|${b.id}` : `${b.id}|${a.id}`);
const NARROW = 0.03;
const body = (it) => rectCorners(it.x, it.y, Math.max(0.02, it.w - NARROW), Math.max(0.02, it.d - NARROW), it.rotation || 0);
const meet = (a, b) =>
  Math.hypot(a.it.x - b.it.x, a.it.y - b.it.y) < (Math.hypot(a.it.w, a.it.d) + Math.hypot(b.it.w, b.it.d)) / 2 &&
  Math.min(a.y + a.it.h, b.y + b.it.h) - Math.max(a.y, b.y) > 0.05 && polygonsOverlap(body(a.it), body(b.it));

/** Отодвинутые от стены предметы толкают соседей дальше (ряд кухни едет целиком); кому двигаться некуда, тот не поместился. */
function crowd(project, levelId, touching, from, gone) {
  const lean = levelLean(project, levelId);
  const list = project.items.filter((it) => it.levelId === levelId && catalogItem(it.type)?.category !== 'mep').map((it) => ({ it, y: itemElevation(project, it) }));
  const inWall = ({ it, y }) => rectCorners(it.x, it.y, it.w, it.d, it.rotation || 0).some((p) => lean.near(p, Math.max(0, Math.min(1, (y + it.h) / lean.H))).depth < -TOUCH);
  const clash = (a) => list.filter((b) => b !== a && !gone.has(b.it) && !touching.has(pair(a.it, b.it)) && meet(a, b));
  const shove = (a, b, depth) => {
    const was = { x: b.it.x, y: b.it.y };
    const start = from.get(a.it);
    const L = start ? Math.hypot(a.it.x - start.x, a.it.y - start.y) : 0;
    if (depth > 3 || L < TOUCH) return false;
    const d = { x: (a.it.x - start.x) / L, y: (a.it.y - start.y) / L };
    for (let s = 0.02; s < L + 0.04; s += 0.02) {
      Object.assign(b.it, { x: was.x + d.x * s, y: was.y + d.y * s });
      if (meet(a, b)) continue;
      if (!from.has(b.it)) from.set(b.it, was);
      if (!inWall(b) && clash(b).every((c) => c !== a && shove(b, c, depth + 1))) return true;
      break;
    }
    Object.assign(b.it, was);
    return false;
  };
  for (const a of list) {
    if (gone.has(a.it)) continue;
    for (const b of clash(a)) {
      if (gone.has(a.it) || !meet(a, b) || shove(a, b, 0) || shove(b, a, 0)) continue;
      gone.add(b.it.w * b.it.d < a.it.w * a.it.d ? b.it : a.it);
    }
  }
}

/**
 * Подогнать этаж под наклон, который только что задан.
 * @param touching — кто с кем стоял вместе до всех перемен (touchingItems)
 * @returns сколько не поместилось: { openings, items, stairs }
 */
export function fitLean(project, levelId, touching = touchingItems(project, levelId)) {
  const lost = { openings: 0, items: 0, stairs: 0 };
  const bad = leanIssues(project, levelId);
  if (!bad) return lost;
  const dead = new Set(bad.doors);
  const drop = () => (project.openings = project.openings.filter((o) => !dead.has(o)));
  drop();
  // сузили одно окно — соседям досталось другое место, поэтому в несколько заходов
  for (let i = 0; i < 4; i++) {
    const lean = levelLean(project, levelId);
    const tight = project.openings.filter((o) => lean.edgeOf(o.wallId) && !lean.fits(o));
    if (!tight.length) break;
    for (const o of tight) {
      const [f] = lean.fit([o]);
      if (i < 3 && f && f.width >= Math.min(o.width, MIN_OPEN[o.kind] || MIN_OPEN.door)) Object.assign(o, { t: f.t, width: f.width });
      else dead.add(o);
    }
    drop();
  }
  lost.openings = dead.size;
  project.stairs = project.stairs.filter((s) => !bad.stairs.includes(s));
  lost.stairs = bad.stairs.length;
  const gone = new Set(bad.items.filter((x) => x.gone).map((x) => x.it));
  const from = new Map(bad.items.map(({ it }) => [it, { x: it.x, y: it.y }]));
  for (const { it, to } of bad.items) if (!gone.has(it)) Object.assign(it, { x: to.x, y: to.y });
  crowd(project, levelId, touching, from, gone);
  project.items = project.items.filter((it) => !gone.has(it));
  lost.items = gone.size;
  return lost;
}

/** Замечания для проверки проекта (мебель в стене ловит общая проверка по настоящей форме стен): { id, level, title, text, refs, at }. */
export function leanNotes(project, levelId) {
  const problem = leanProblem(project, getLevel(project, levelId));
  if (problem) return [{ id: `lean:${levelId}`, level: 'error', title: 'Наклон стен не получается', text: `${problem} Пока стены этажа отвесные.`, refs: [], at: null }];
  const bad = leanIssues(project, levelId);
  if (!bad) return [];
  const at = (o) => {
    const w = project.walls.find((x) => x.id === o.wallId);
    const L = Math.hypot(w.x2 - w.x1, w.y2 - w.y1) || 1;
    return { x: w.x1 + ((w.x2 - w.x1) * o.t) / L, y: w.y1 + ((w.y2 - w.y1) * o.t) / L };
  };
  const name = (it) => it.name || catalogItem(it.type)?.name || 'Предмет';
  const note = (kind, e, level, title, text, p) => ({ id: `lean:${kind}:${e.id}`, level, title, text, refs: [{ kind, id: e.id }], at: { x: p.x, y: p.y } });
  return [
    ...bad.openings.map((o) => note('opening', o, 'error', 'Проём не помещается в наклонную стену',
      'Наверху эта стена короче, поэтому проём показан уже или не показан совсем. Уменьшите его, отодвиньте от угла или сделайте наклон меньше.', at(o))),
    ...bad.doors.map((o) => note('opening', o, 'error', 'Наклонная стена срезает проём в перегородке', 'Подвиньте его дальше от наружной стены.', at(o))),
    ...bad.stairs.map((s) => note('stair', s, 'error', 'Лестница упирается в наклонную стену',
      'Наверху стена заходит на марш. Подвиньте лестницу к середине дома.', s)),
    ...bad.items.filter((x) => x.outside && x.gone).map(({ it }) => note('item', it, 'warn', `${name(it)} у наклонной стены`,
      'Он рассчитан на отвесный фасад: стена пройдёт сквозь него или отойдёт. Перенесите его на прямую сторону или уберите наклон этой.', it)),
  ];
}
