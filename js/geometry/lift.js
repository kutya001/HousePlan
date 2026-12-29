/**
 * Лифт: размеры шахты и дверей и остановки. Лифт на плане — предмет каждого этажа;
 * предметы на одном и том же месте — это одна шахта, и кабина ходит между ними.
 *
 * Вид лифта (liftKind): обычный и грузовой — глухая шахта, кабина нарисована на каждом этаже;
 * панорамный (glass, round) — прозрачная шахта, в ней одна настоящая кабина с противовесом.
 */
import { isBasement, isAttic, levelElevation, levelIndex, levelStep, repeatOf, storeyNumber } from '../model/project.js';
import { toLocal, toWorld } from '../core/geometry.js';

/** Насколько могут разойтись предметы одной шахты на разных этажах, м. */
const SAME = 0.3;

export const isLift = (item) => item?.type === 'lift';

export const LIFT_KINDS = { passenger: 'Обычный (глухая шахта)', glass: 'Панорамный стеклянный', round: 'Панорамный гранёный', cargo: 'Грузовой' };
export const liftKind = (item) => (Object.hasOwn(LIFT_KINDS, item?.liftKind) ? item.liftKind : 'passenger');
/** Шахта прозрачная: видно, где кабина, и она одна на все этажи. */
export const isGlassLift = (item) => isLift(item) && ['glass', 'round'].includes(liftKind(item));

/** Доля ширины, которую у гранёной шахты занимает передняя грань с дверью. */
const ROUND_FACE = 0.72;

/** Контур шахты в осях предмета (двери — на +Y): прямоугольник или восьмигранник; inset — отступ внутрь. */
function shaftShape(item, inset = 0) {
  const x = item.w / 2 - inset;
  const y = item.d / 2 - inset;
  if (liftKind(item) !== 'round') return [{ x: -x, y: -y }, { x, y: -y }, { x, y }, { x: -x, y }];
  const a = (item.w / 2) * ROUND_FACE - inset * 0.4;
  const b = item.d / 2 - (item.w / 2) * (1 - ROUND_FACE) * 1.2 - inset * 0.4;
  const c = a * 0.62;
  const e = b * 0.62;
  return [{ x: -c, y: -y }, { x: c, y: -y }, { x, y: -e }, { x, y: b }, { x: a, y }, { x: -a, y }, { x: -x, y: b }, { x: -x, y: -e }];
}

/** Контур шахты на плане. */
export const liftOutline = (item, inset = 0) => shaftShape(item, inset).map((p) => toWorld(p, item.x, item.y, item.rotation || 0));
/** Тот же контур в осях предмета. */
export const liftShape = shaftShape;

/** @returns {{ wall, front, door, doorH }} толщина стен шахты и передней стенки, проём двери */
export function liftParts(item) {
  const kind = liftKind(item);
  // стеклянная шахта: стойка 8 см, а у гранёной двери — в прямой передней грани
  if (kind === 'glass' || kind === 'round') {
    const face = kind === 'round' ? item.w * ROUND_FACE : item.w;
    return { wall: 0.1, front: 0.1, door: Math.min(1.1, Math.max(0.7, face - 0.5)), doorH: Math.min(2.2, item.h - 0.2) };
  }
  const wall = 0.12;
  if (kind === 'cargo') return { wall, front: 0.14, door: Math.max(1, item.w - 0.5), doorH: Math.min(2.3, item.h - 0.2) };
  return { wall, front: 0.14, door: Math.min(1.1, Math.max(0.7, item.w * 0.52)), doorH: Math.min(2.1, item.h - 0.2) };
}

/** Стенки шахты и дверь для физики: { poly, y0, y1, door? } — y от пола этажа. */
export function liftSolids(item) {
  const { w, d, h } = item;
  const { wall, front, door, doorH } = liftParts(item);
  const rect = (x0, x1, z0, z1) =>
    [
      { x: x0, y: z0 },
      { x: x1, y: z0 },
      { x: x1, y: z1 },
      { x: x0, y: z1 },
    ].map((p) => toWorld(p, item.x, item.y, item.rotation || 0));
  const z = d / 2;
  if (isGlassLift(item)) {
    // грани шахты — стекло; у остановки под ногами пол кабины: сама она ездит только в 3D
    const s = shaftShape(item);
    const faces = s.map((p, i) => [p, s[(i + 1) % s.length]]).filter(([p, q]) => !(p.y > z - 0.01 && q.y > z - 0.01));
    const plate = ([p, q]) => {
      const L = Math.hypot(q.x - p.x, q.y - p.y);
      const [nx, ny] = [((q.y - p.y) / L) * 0.1, (-(q.x - p.x) / L) * 0.1]; // внутрь шахты
      return { poly: [p, q, { x: q.x - nx, y: q.y - ny }, { x: p.x - nx, y: p.y - ny }].map((t) => toWorld(t, item.x, item.y, item.rotation || 0)), y0: 0, y1: h };
    };
    const front = Math.max(...s.filter((p) => p.y > z - 0.01).map((p) => p.x));
    return [
      { poly: liftOutline(item, 0.02), y0: -0.06, y1: 0, floor: true },
      ...faces.map(plate),
      { poly: rect(-front, -door / 2, z - 0.1, z), y0: 0, y1: h },
      { poly: rect(door / 2, front, z - 0.1, z), y0: 0, y1: h },
      { poly: rect(-door / 2, door / 2, z - 0.1, z), y0: doorH, y1: h },
      { poly: rect(-door / 2, door / 2, z - 0.1, z), y0: 0, y1: doorH, door: true },
    ];
  }
  return [
    { poly: rect(-w / 2, w / 2, -z, -z + wall + 0.02), y0: 0, y1: h },
    { poly: rect(-w / 2, -w / 2 + wall + 0.02, -z, z), y0: 0, y1: h },
    { poly: rect(w / 2 - wall - 0.02, w / 2, -z, z), y0: 0, y1: h },
    { poly: rect(-w / 2, -door / 2, z - front, z), y0: 0, y1: h },
    { poly: rect(door / 2, w / 2, z - front, z), y0: 0, y1: h },
    { poly: rect(-door / 2, door / 2, z - front, z), y0: doorH, y1: h },
    { poly: rect(-door / 2, door / 2, z - front, z), y0: 0, y1: doorH, door: true },
  ];
}

/** Стоит ли точка плана внутри кабины. */
export function inCabin(item, p) {
  const l = toLocal(p, item.x, item.y, item.rotation || 0);
  return Math.abs(l.x) < item.w / 2 - 0.1 && l.y > -item.d / 2 && l.y < item.d / 2 - 0.12;
}

/**
 * Остановки лифта снизу вверх.
 * @returns {Array<{ item, levelId, storey, y, label }>} label — «5» или «−1»
 */
export function liftStops(project, item) {
  const out = [];
  for (const level of project.levels) {
    const it = project.items.find((x) => isLift(x) && x.levelId === level.id && Math.hypot(x.x - item.x, x.y - item.y) < SAME);
    if (!it) continue;
    for (let k = 0; k < repeatOf(project, level); k++) {
      out.push({ item: it, levelId: level.id, storey: k, y: levelElevation(project, level.id, k), label: String(storeyNumber(project, level.id, k)).replace('-', '−') });
    }
  }
  return out;
}

/** Имя шахты: одно на все её этажи. */
export const shaftKey = (item) => `${item.x.toFixed(1)},${item.y.toFixed(1)}`;

/** Лифты дома по шахтам — от каждой по нижнему предмету. */
export function liftShafts(project) {
  const seen = new Set();
  const out = [];
  for (const level of project.levels) {
    for (const it of project.items) {
      if (!isLift(it) || it.levelId !== level.id || seen.has(it.id)) continue;
      const stops = liftStops(project, it);
      for (const s of stops) seen.add(s.item.id);
      out.push({ item: it, stops });
    }
  }
  return out;
}

/** Приходит ли стеклянная шахта на этаж снизу: тогда в его полу — вырез. */
export function shaftBelow(project, item) {
  const i = levelIndex(project, item.levelId);
  return repeatOf(project, project.levels[i]) > 1 || project.levels.some((l, j) => j < i && project.items.some((x) => isLift(x) && x.levelId === l.id && Math.hypot(x.x - item.x, x.y - item.y) < SAME));
}

/** Стеклянная шахта — до пола следующего этажа, если лифт идёт выше: иначе у перекрытия был бы разрыв. */
export function glassShaft(project, item) {
  if (!isGlassLift(item)) return item;
  const i = levelIndex(project, item.levelId);
  const level = project.levels[i];
  const up = repeatOf(project, level) > 1 || project.levels.some((l, j) => j > i && project.items.some((x) => isLift(x) && x.levelId === l.id && Math.hypot(x.x - item.x, x.y - item.y) < SAME));
  return up ? { ...item, h: levelStep(level) } : item;
}

/** Этажи, где у шахты нет предмета, хотя выше и ниже он есть: лифт проедет мимо. */
export function liftGaps(project, item) {
  const has = project.levels.map((l) => project.items.some((x) => isLift(x) && x.levelId === l.id && Math.hypot(x.x - item.x, x.y - item.y) < SAME));
  const [a, b] = [has.indexOf(true), has.lastIndexOf(true)];
  return project.levels.filter((l, i) => i > a && i < b && !has[i] && !isBasement(l) && !isAttic(l));
}

