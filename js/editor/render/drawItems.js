import { isPodium } from '../../geometry/podium.js';
import { isFixture } from '../../geometry/mepRoutes.js';
import { drawItemSymbol } from './symbols2d.js';
import { itemVisible, isMarker } from '../../model/layers.js';
import { catalogItem } from '../../model/catalog.js';

const isMep = (it) => catalogItem(it.type)?.category === 'mep';

/** Мебель активного этажа: ковры снизу, высокие объекты сверху. Инженерия — отдельно, поверх стен. */
export function drawItems(ctx, r) {
  const items = r.project.items.filter((i) => i.levelId === r.levelId && !isMep(i) && itemVisible(r.settings, i));
  items.sort((a, b) => Number(isPodium(b)) - Number(isPodium(a)) || a.elevation + a.h - (b.elevation + b.h));
  for (const it of items) drawItemSymbol(ctx, it, r.px(1.1));
}

/** Просмотр сетей: приборы, к которым подведена вода, — в полный цвет поверх приглушённого дома. */
export function drawFixtures(ctx, r) {
  if (!['all', 'plumbing'].includes(r.settings.mepView)) return;
  for (const it of r.project.items) if (it.levelId === r.levelId && !isMep(it) && isFixture(it.type)) drawItemSymbol(ctx, it, r.px(1.1));
}

/** Слои инженерии: розетки, светильники, выводы труб, радиаторы — поверх стен и проёмов. */
export function drawMepItems(ctx, r) {
  const items = r.project.items.filter((i) => i.levelId === r.levelId && isMep(i) && itemVisible(r.settings, i));
  // крупные (радиатор, щит) снизу, значки сверху
  items.sort((a, b) => Number(isMarker(a)) - Number(isMarker(b)));
  const px = r.px(1);
  for (const it of items) drawItemSymbol(ctx, it, r.px(1.1), { px });
}
