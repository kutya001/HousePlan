/**
 * Где на этаже нет пола: проёмы в перекрытии («второй свет», атриум), лестницы и эскалаторы снизу,
 * стеклянные шахты лифтов. Одно место для 3D, физики прогулки, плана и проверок:
 *  - floorCutter — на какие куски (с отверстиями) режется пол комнаты;
 *  - floorAt — есть ли пол в точке;
 *  - floorGuards — где по краям проёмов нужна ограда.
 *
 * Проём — объект этажа, в полу которого он вырезан; through — сквозь сколько этажей списка он идёт
 * вверх (типовой этаж с повторами — один). Пола нет — нет и потолка этажом ниже: это одна плита.
 */
import { bboxOf, convexHull, insetPolygon, pointInPolygon, polygonArea, rectCorners, toWorld } from '../core/geometry.js';
import { catalogItem } from '../model/catalog.js';
import { getLevel, levelIndex, levelWallHeight, voidsOf } from '../model/project.js';
import { stairLayout } from './stairGeometry.js';
import { cutPolygon, partsArea } from './polygonCut.js';
import { stairsUnder } from './stairHoles.js';
import { edgesOf, outward, stairFootprintsOverOpening } from './stairRails.js';
import { isEscalator } from './escalator.js';
import { isGlassLift, isLift, liftOutline, shaftBelow } from './lift.js';

/** Ограда стоит на полу, отступив от края, м. */
const GUARD_IN = 0.06;
/** Шаг проверки вдоль края: проход к эскалатору не должен сужаться, м. */
const FINE = 0.05;
/** Свободное место перед лестницей и дверью лифта, м. */
const WAY = 0.4;

const shaftsOf = (project, levelId) => project.items.filter((it) => it.levelId === levelId && isGlassLift(it) && shaftBelow(project, it));

/** Все вырезы этажа; stairs — обычные лестницы: они режут пол, только если целиком внутри комнаты. */
function holesOf(project, levelId) {
  const under = stairsUnder(project, levelId);
  return {
    stairs: under.filter((u) => !isEscalator(u.stair)).map((u) => u.outline),
    voids: voidsOf(project, levelId).map((v) => v.points),
    tight: [...under.filter((u) => isEscalator(u.stair)).map((u) => u.outline), ...shaftsOf(project, levelId).map((it) => liftOutline(it))],
  };
}

/**
 * Резак пола этажа.
 * @param pad — насколько вырезы лестниц, эскалаторов и шахт шире их самих: торец плиты не должен лечь на их грань
 * @returns {(points) => Array<{ outer, holes }>} контур комнаты → куски пола
 */
export function floorCutter(project, levelId, pad = 0) {
  const { stairs, voids, tight } = holesOf(project, levelId);
  const wide = (h) => (pad ? insetPolygon(h, h.map(() => -pad)) : h);
  return (points) => {
    const own = stairs.filter((h) => h.every((p) => pointInPolygon(p, points))).map(wide);
    if (!voids.length && !tight.length) return [{ outer: points, holes: own }];
    const bb = bboxOf(points);
    const near = (h) => h.some((p) => p.x > bb.minX) && h.some((p) => p.x < bb.maxX) && h.some((p) => p.y > bb.minY) && h.some((p) => p.y < bb.maxY);
    return cutPolygon(points, [...voids, ...own, ...tight.map(wide)].filter(near));
  };
}

/** @returns {(p) => boolean} есть ли в точке плана пол этажа */
export function floorAt(project, levelId) {
  const { voids, tight } = holesOf(project, levelId);
  const holes = [...voids, ...tight];
  const rooms = project.rooms.filter((r) => r.levelId === levelId);
  return (p) => rooms.some((r) => pointInPolygon(p, r.points)) && !holes.some((h) => pointInPolygon(p, h));
}

/** Какая доля пола комнаты осталась после проёмов в перекрытии: 1 — проёмов нет. */
export function floorShare(project, room) {
  const voids = voidsOf(project, room.levelId);
  if (!voids.length) return 1;
  return Math.min(1, partsArea(cutPolygon(room.points, voids.map((v) => v.points))) / Math.max(0.01, polygonArea(room.points)));
}

const centre = (poly) => poly.reduce((s, p) => ({ x: s.x + p.x / poly.length, y: s.y + p.y / poly.length }), { x: 0, y: 0 });

/** Ступень и место перед ней: здесь на лестницу входят или с неё сходят. */
function way(step, next) {
  const a = centre(step.poly);
  const b = centre(next.poly);
  const L = Math.hypot(a.x - b.x, a.y - b.y) || 1;
  const d = { x: ((a.x - b.x) / L) * WAY, y: ((a.y - b.y) / L) * WAY };
  return convexHull([...step.poly, ...step.poly.map((p) => ({ x: p.x + d.x, y: p.y + d.y }))]);
}

/** Места, куда ограду ставить нельзя: проходы на лестницы и к дверям лифтов. */
function passages(project, levelId) {
  const out = [];
  for (const { lay } of stairsUnder(project, levelId)) if (lay.steps.length > 1) out.push(way(lay.steps.at(-1), lay.steps.at(-2)));
  for (const s of project.stairs.filter((x) => x.levelId === levelId)) {
    const { steps } = stairLayout(s, levelWallHeight(getLevel(project, levelId)));
    if (steps.length > 1) out.push(way(steps[0], steps[1]));
  }
  for (const it of project.items) {
    if (it.levelId !== levelId || !isLift(it)) continue;
    const at = (x, y) => toWorld({ x, y }, it.x, it.y, it.rotation || 0);
    out.push([at(-it.w / 2 - 0.05, -it.d / 2 - 0.05), at(it.w / 2 + 0.05, -it.d / 2 - 0.05), at(it.w / 2 + 0.05, it.d / 2 + WAY), at(-it.w / 2 - 0.05, it.d / 2 + WAY)]);
  }
  return out;
}

/** Отрезки [a, b] на [0, L], где ok(s) истинно. */
function spans(L, ok) {
  const n = Math.max(1, Math.round(L / FINE));
  const out = [];
  let from = null;
  for (let i = 0; i <= n; i++) {
    const good = i < n && ok(((i + 0.5) * L) / n);
    if (good && from === null) from = (i * L) / n;
    if (!good && from !== null) {
      out.push([from, (i * L) / n]);
      from = null;
    }
  }
  return out.filter(([a, b]) => b - a > 0.15);
}

/** Ограда вдоль края одного выреза: ломаные; соседние стороны сходятся в углу. */
function guardLines(outline, free) {
  const wide = insetPolygon(outline, outline.map(() => -GUARD_IN));
  const lines = [];
  edgesOf(outline).forEach(([a, b], i) => {
    const L = Math.hypot(b.x - a.x, b.y - a.y);
    if (L < 0.1) return;
    const n = outward(outline, a, b);
    const at = (s) => ({ x: a.x + ((b.x - a.x) * s) / L, y: a.y + ((b.y - a.y) * s) / L });
    const off = (s) => ({ x: at(s).x + n.x * GUARD_IN, y: at(s).y + n.y * GUARD_IN });
    for (const [s0, s1] of spans(L, (s) => free(at(s), n))) lines.push([s0 < 1e-6 ? wide[i] : off(s0), s1 > L - 1e-6 ? wide[(i + 1) % wide.length] : off(s1)]);
  });
  const meet = (p, q) => Math.hypot(p.x - q.x, p.y - q.y) < 1e-6;
  const out = [];
  for (const l of lines) {
    const prev = out.at(-1);
    if (prev && meet(prev.at(-1), l[0])) prev.push(l[1]);
    else out.push([...l]);
  }
  // круг замкнулся: последняя ломаная продолжается первой
  if (out.length > 1 && meet(out.at(-1).at(-1), out[0][0])) out[0] = [...out.pop(), ...out[0].slice(1)];
  return out;
}

/**
 * Ограды по краям проёмов и эскалаторов этажа: там, где рядом есть пол, нет стены, лестницы и двери лифта.
 * @param wallPolys — многоугольники стен этажа
 * @returns {Array<{ void?, stair?, lines: Array<Array<{x,y}>> }>}
 */
export function floorGuards(project, levelId, wallPolys) {
  const voids = voidsOf(project, levelId).filter((v) => v.railing !== 'none');
  const belts = stairsUnder(project, levelId).filter((u) => isEscalator(u.stair));
  if (!voids.length && !belts.length) return [];
  const floor = floorAt(project, levelId);
  const ways = passages(project, levelId);
  const make = (outline) => {
    const over = stairFootprintsOverOpening(project, levelId, outline).filter((b) => b.y0 < 1);
    return guardLines(outline, (p, n) => {
      const q = (k) => ({ x: p.x + n.x * k, y: p.y + n.y * k });
      if (!floor(q(0.15)) || !floor(q(0.03))) return false;
      if (wallPolys.some((w) => [-0.05, 0, 0.1].some((k) => pointInPolygon(q(k), w)))) return false;
      return !ways.some((w) => pointInPolygon(q(GUARD_IN), w)) && !over.some((b) => pointInPolygon(q(GUARD_IN), b.poly));
    });
  };
  return [...voids.map((v) => ({ void: v, lines: make(v.points) })), ...belts.map((u) => ({ stair: u.stair, lines: make(u.outline) }))].filter((g) => g.lines.length);
}

/** Световые фонари над верхним этажом: вырезы под ними в потолке и плоской крыше; кромка фонаря лежит на плите. */
export function skylightHoles(project, levelId, inset = 0.18) {
  return project.items.filter((it) => it.levelId === levelId && catalogItem(it.type)?.skylight).map((it) => rectCorners(it.x, it.y, it.w - inset * 2, it.d - inset * 2, it.rotation || 0));
}

/** Разделить проём мостиком: полоса пола шириной width поперёк него через точку at. @returns {Array<Array<{x,y}>>} */
export function bridgeVoid(points, at, angleDeg, width = 2) {
  const R = 1000;
  const strip = [[-R, -width / 2], [R, -width / 2], [R, width / 2], [-R, width / 2]].map(([x, y]) => toWorld({ x, y }, at.x, at.y, angleDeg));
  return cutPolygon(points, [strip]).map((p) => p.outer);
}

/** Можно ли прорезать пол этажа: у нижнего под полом земля. */
export const canCut = (project, levelId) => levelIndex(project, levelId) > 0 && !!getLevel(project, levelId);
