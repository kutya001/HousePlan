/** Выравнивание нескольких предметов: по краю, по оси, с равными промежутками. */
import { rectCorners, bboxOf } from '../core/geometry.js';

export const ARRANGE = {
  left: 'По левому краю',
  centerX: 'По вертикальной оси',
  right: 'По правому краю',
  top: 'По верхнему краю',
  centerY: 'По горизонтальной оси',
  bottom: 'По нижнему краю',
  spaceX: 'Равные промежутки в ряд',
  spaceY: 'Равные промежутки в столбик',
};

/** Габариты предмета на плане с учётом поворота. */
export const itemBox = (it) => bboxOf(rectCorners(it.x, it.y, it.w, it.d, it.rotation || 0));

/**
 * Сдвигает предметы (меняет x, y). Крайние при «равных промежутках» остаются на месте;
 * при выравнивании по краю на месте остаётся самый крайний.
 * @returns {boolean} изменилось ли что-нибудь
 */
export function arrangeItems(items, mode) {
  if (items.length < 2 || !ARRANGE[mode]) return false;
  const list = items.map((it) => ({ it, b: itemBox(it) }));
  const all = {
    minX: Math.min(...list.map((e) => e.b.minX)),
    maxX: Math.max(...list.map((e) => e.b.maxX)),
    minY: Math.min(...list.map((e) => e.b.minY)),
    maxY: Math.max(...list.map((e) => e.b.maxY)),
  };
  let changed = false;
  const shift = (e, dx, dy) => {
    if (Math.abs(dx) + Math.abs(dy) < 1e-6) return;
    e.it.x = Math.round((e.it.x + dx) * 1e4) / 1e4;
    e.it.y = Math.round((e.it.y + dy) * 1e4) / 1e4;
    changed = true;
  };
  const midX = (all.minX + all.maxX) / 2;
  const midY = (all.minY + all.maxY) / 2;
  const by = {
    left: (e) => shift(e, all.minX - e.b.minX, 0),
    right: (e) => shift(e, all.maxX - e.b.maxX, 0),
    centerX: (e) => shift(e, midX - (e.b.minX + e.b.maxX) / 2, 0),
    top: (e) => shift(e, 0, all.minY - e.b.minY),
    bottom: (e) => shift(e, 0, all.maxY - e.b.maxY),
    centerY: (e) => shift(e, 0, midY - (e.b.minY + e.b.maxY) / 2),
  }[mode];
  if (by) {
    list.forEach(by);
    return changed;
  }
  if (list.length < 3) return false;
  const [lo, hi] = mode === 'spaceX' ? ['minX', 'maxX'] : ['minY', 'maxY'];
  list.sort((a, b) => a.b[lo] + a.b[hi] - b.b[lo] - b.b[hi]);
  const span = list.at(-1).b[hi] - list[0].b[lo];
  const gap = (span - list.reduce((s, e) => s + e.b[hi] - e.b[lo], 0)) / (list.length - 1);
  let at = list[0].b[lo];
  for (const e of list) {
    const d = at - e.b[lo];
    shift(e, mode === 'spaceX' ? d : 0, mode === 'spaceX' ? 0 : d);
    at += e.b[hi] - e.b[lo] + gap;
  }
  return changed;
}
