/** Просмотр инженерии на плане: дом приглушён, поверх — трассы сетей активного этажа. */
import { THEME, withAlpha } from './theme.js';
import { ROUTES } from '../../geometry/mepRoutes.js';
import { MEP_VIEWS } from '../../model/layers.js';

/** Приглушить всё, что нарисовано до этого: стены и мебель остаются видны как подложка. */
export function drawMepVeil(ctx, r) {
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = withAlpha(THEME.paper, 0.66);
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.restore();
}

/** Штрих и сдвиг в пикселях: подача рядом с обраткой, горячая рядом с холодной. */
const LOOK = {
  cable: { w: 1.6, dash: [6, 3], off: 0 },
  cold: { w: 2.2, off: -2 },
  hot: { w: 2.2, off: 2 },
  sewer: { w: 4, dash: [10, 3], off: 5 },
  supply: { w: 2.2, off: -2 },
  return: { w: 2.2, dash: [7, 3], off: 2 },
  floor: { w: 1.3, off: 0 },
};

export function drawMepRoutes(ctx, r, routes) {
  const view = r.settings.mepView;
  const kinds = MEP_VIEWS[view]?.kinds;
  if (!kinds) return;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const kind of ['floor', 'sewer', 'return', 'supply', 'cold', 'hot', 'cable']) {
    if (!kinds.includes(kind)) continue;
    const look = LOOK[kind];
    ctx.save();
    ctx.translate(r.px(look.off), r.px(look.off));
    ctx.strokeStyle = ROUTES[kind].color;
    ctx.globalAlpha = kind === 'floor' ? 0.6 : 0.95;
    ctx.lineWidth = r.px(look.w);
    ctx.setLineDash((look.dash || []).map((v) => r.px(v)));
    ctx.beginPath();
    for (const l of routes.lines) {
      if (l.kind !== kind || l.levelId !== r.levelId) continue;
      l.pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    }
    ctx.stroke();
    ctx.restore();
  }
  // откуда сеть идёт, если щита или котла в проекте нет
  for (const h of routes.hubs) {
    if (!h.assumed || h.levelId !== r.levelId || (view !== 'all' && h.layer !== view)) continue;
    r.dot(ctx, h, 6, THEME.paper, Object.values(ROUTES).find((k) => k.layer === h.layer).color, 2.5);
    r.label(ctx, { x: h.x, y: h.y - r.px(15) }, h.name, { size: 11, weight: 600 });
  }
  ctx.restore();
}
