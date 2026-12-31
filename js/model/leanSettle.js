/**
 * Последняя подгонка этажа с наклонными стенами: лестница, в которую упёрлась стена, отъезжает внутрь, а после всех
 * перемен проект проверяется той же проверкой, что и в приложении: чего она не принимает, то сдвигается или не поместилось.
 * Работа идёт шагами (yield), чтобы предпросмотр большого дома не подвешивал окно.
 */
import { bboxOf, pointInPolygon } from '../core/geometry.js';
import { levelLean } from '../geometry/lean.js';
import { stairLayout } from '../geometry/stairGeometry.js';
import { stairHits } from './leanFit.js';
import { getLevel, levelAbove, levelWallHeight } from './project.js';
import { applyFix, checkProject } from './validate.js';

/** Дальше этого лестницу не двигают: это уже другое место дома, м. */
const MAX_SHIFT = 2.5;
/** Шаг, с которым лестнице ищут место, м. */
const GRID = 0.05;
/** Столько мест проверяется полностью: дальше искать дорого, а чаще всего и нечего. */
const MAX_TRIES = 60;

/** Ниже этого окно или дверь под скатом не бывает: они теряются, м. */
const MIN_HEIGHT = { window: 0.5, door: 1.9 };

/** Замечание без номера стены: стены новой формы — новые, а беда та же. */
const keyOf = (i) => [i.level, i.id.split(':')[0], ...i.refs.filter((r) => r.kind !== 'wall').map((r) => r.id).sort()].join('|');

/** Замечания, которые уже были на этаже: их подгонка не трогает. */
export const troubles = (project, levelId) => new Set(checkProject(project, { only: [levelId] }).map(keyOf));

/**
 * Убрать с этажа новые ошибки: предмет отодвигается, как предложила бы проверка, а кому места не нашлось — не поместился.
 * @param known — что проверка говорила об этом этаже раньше (troubles)
 */
export function* sweep(project, levelId, known) {
  const lost = { openings: 0, items: 0, stairs: 0 };
  for (let round = 0; round < 60; round++) {
    yield;
    const fresh = checkProject(project, { only: [levelId] }).filter((i) => i.level === 'error' && !known.has(keyOf(i)));
    const done = new Set();
    for (const i of fresh) {
      if (i.refs.some((r) => done.has(r.id))) continue;
      if (round < 6 && i.fix?.kind === 'move' && applyFix(project, i.fix)) {
        done.add(i.fix.itemId);
        continue;
      }
      const size = (r) => ((it) => it.w * it.d)(project.items.find((x) => x.id === r.id));
      const victim = i.refs.filter((r) => r.kind === 'item').sort((a, b) => size(a) - size(b))[0] || i.refs.find((r) => r.kind === 'opening' || r.kind === 'stair');
      if (!victim) continue;
      const list = `${victim.kind}s`;
      project[list] = project[list].filter((x) => x.id !== victim.id);
      lost[list]++;
      done.add(victim.id);
    }
    if (!done.size) break;
  }
  return lost;
}

/** Окна и двери мансарды, которая пересела вместе с крышей: упёршиеся в скат становятся ниже. @returns сколько не поместилось */
export function underRoof(project, levelId, known) {
  let lost = 0;
  for (let round = 0; round < 6; round++) {
    const bad = checkProject(project, { only: [levelId] }).filter((i) => i.lack && !known.has(keyOf(i)));
    if (!bad.length) break;
    for (const { lack, refs } of bad) {
      const o = project.openings.find((x) => x.id === refs[0].id);
      const height = o.height - lack - 0.01;
      if (round < 5 && height >= Math.min(o.height, MIN_HEIGHT[o.kind] || MIN_HEIGHT.door)) o.height = Math.floor(height * 100) / 100;
      else {
        project.openings = project.openings.filter((x) => x !== o);
        lost++;
      }
    }
  }
  return lost;
}

/** Сдвиги по сетке, от самого короткого. */
const SHIFTS = (() => {
  const n = Math.round(MAX_SHIFT / GRID);
  const out = [];
  for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) if ((i || j) && Math.hypot(i, j) <= n) out.push({ x: i * GRID, y: j * GRID });
  return out.sort((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y));
})();

/** Часть этажей вокруг лестницы: стены, проёмы и комнаты, до которых она может доехать, — большой дом иначе считался бы долго. */
function around(project, ids, outline, stairs) {
  const b = bboxOf(outline);
  const pad = MAX_SHIFT + 1.5;
  const near = (list) => ((c) => c.minX < b.maxX + pad && c.maxX > b.minX - pad && c.minY < b.maxY + pad && c.maxY > b.minY - pad)(bboxOf(list));
  const walls = project.walls.filter((w) => ids.includes(w.levelId) && near([{ x: w.x1, y: w.y1 }, { x: w.x2, y: w.y2 }]));
  const kept = new Set(walls.map((w) => w.id));
  return {
    ...project,
    items: [],
    walls: walls.map(({ lean, ...w }) => w),
    levels: project.levels.map(({ lean, ...l }) => l), // наклон уже учтён, а у части контура его не посчитать
    openings: project.openings.filter((o) => kept.has(o.wallId)),
    rooms: project.rooms.filter((r) => ids.includes(r.levelId) && near(r.points)),
    stairs: stairs.filter((x) => near([x])),
  };
}

/**
 * Лестницам этажа, в которые упёрлись стены, — ближайшее место внутри; проём в перекрытии считается по лестнице и едет с ней.
 * Перегородки и двери этажа и этажа над ним не задеваются, мебель уступает место (sweep).
 * @param out — лестницы, оказавшиеся за новым контуром этажа
 * @param shape — контур этажа внизу, @param known — прежние замечания этажа и этажа над ним
 * @returns сколько лестниц поставить не удалось: их больше нет
 */
export function* seatStairs(project, levelId, { out = [], shape, known }) {
  const level = getLevel(project, levelId);
  const lean = levelLean(project, levelId);
  const H = levelWallHeight(level);
  const above = levelAbove(project, levelId);
  const tops = lean ? lean.contour(1) : shape.map((p) => p.outer);
  const floors = lean ? lean.contour(0) : tops;
  const within = (poly, loops) => poly.every((p) => loops.some((l) => pointInPolygon(p, l)));
  /** Проём над лестницей вырезается, только если она вся под полом верхнего этажа. */
  const open = (lay) => !above || within(lay.outline, tops);
  const rooms = (id) => project.rooms.filter((r) => r.levelId === id);
  const upstairs = above ? rooms(above.id) : [];
  const same = (list, a, b) => list.every((r) => pointInPolygon(a, r.points) === pointInPolygon(b, r.points));
  let lost = 0;
  for (const s of project.stairs.filter((x) => x.levelId === levelId)) {
    yield;
    const lay = stairLayout(s, H);
    const bad = out.includes(s) || (!!lean && stairHits(lean, lay));
    const shut = !open(lay) && upstairs.some((r) => within(lay.outline, [r.points]));
    if (!bad && !shut) continue;
    const from = { x: s.x, y: s.y };
    // мебель не помеха, а лестницы этажа выше встанут на место после этой
    const ids = above ? [levelId, above.id] : [levelId];
    const bare = around(project, ids, lay.outline, project.stairs.filter((x) => x.levelId === levelId));
    const look = (p) => checkProject(p, { only: ids }).map(keyOf);
    const calm = new Set([...known, ...look({ ...bare, stairs: bare.stairs.filter((x) => x !== s) })]);
    let tries = 0;
    const spot = SHIFTS.find((d) => {
      if (tries >= MAX_TRIES) return false;
      const c = { x: from.x + d.x, y: from.y + d.y };
      if (!same(rooms(levelId), from, c) || !same(upstairs, from, c)) return false;
      const move = (poly) => poly.map((p) => ({ x: p.x + d.x, y: p.y + d.y }));
      const at = { outline: move(lay.outline), steps: lay.steps.map((st) => ({ ...st, poly: move(st.poly) })) };
      if (!within(at.outline, floors) || !open(at) || (lean && stairHits(lean, at))) return false;
      tries++;
      Object.assign(s, c);
      return look(bare).every((k) => calm.has(k));
    });
    Object.assign(s, spot ? { x: from.x + spot.x, y: from.y + spot.y } : from);
    if (spot || !bad) continue;
    project.stairs = project.stairs.filter((x) => x !== s);
    lost++;
  }
  return lost;
}
