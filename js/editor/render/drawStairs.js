/** Лестницы: ступени, линия хода со стрелкой, проём на этаже выше. */
import { THEME, floorFill, tint } from './theme.js';
import { stairLayout } from '../../geometry/stairGeometry.js';
import { DECK, PLATE, STEP, beltUnits, isEscalator } from '../../geometry/escalator.js';
import { getLevel, levelAbove, levelWallHeight, voidsOf } from '../../model/project.js';
import { sub, norm, add, mul, perp, toWorld, bboxOf, polygonLabelPoint } from '../../core/geometry.js';

export function stairRise(project, stair) {
  const lvl = getLevel(project, stair.levelId);
  return lvl ? levelWallHeight(lvl) : 3;
}

export function drawStairs(ctx, r) {
  const stairs = r.project.stairs.filter((s) => s.levelId === r.levelId);
  for (const s of stairs) {
    const lay = stairLayout(s, stairRise(r.project, s));
    if (isEscalator(s)) {
      drawBelts(ctx, r, s, lay.outline);
      continue;
    }
    ctx.save();
    ctx.lineWidth = r.px(1);
    ctx.strokeStyle = THEME.itemStroke;
    for (const st of lay.steps) {
      r.path(ctx, st.poly);
      ctx.fillStyle = THEME.dark ? floorFill(s.color) : tint(s.color, st.landing ? 0.45 : 0.6);
      ctx.fill();
      ctx.stroke();
    }
    r.path(ctx, lay.outline);
    ctx.lineWidth = r.px(1.6);
    ctx.stroke();
    drawArrow(ctx, r, lay.path);
    ctx.restore();
  }
}

/** Эскалатор и траволатор: балюстрады, полотно с поперечными штрихами и стрелка хода у каждого полотна. */
function drawBelts(ctx, r, s, outline) {
  ctx.save();
  r.path(ctx, outline);
  ctx.fillStyle = THEME.dark ? floorFill(s.color) : tint(s.color, 0.6);
  ctx.fill();
  ctx.strokeStyle = THEME.itemStroke;
  ctx.lineWidth = r.px(1.4);
  ctx.stroke();
  const at = (x, u) => toWorld({ x, y: s.length / 2 - u }, s.x, s.y, s.rotation || 0);
  const line = (...ps) => ps.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  for (const { x, w, dir } of beltUnits(s)) {
    const half = w / 2 - DECK;
    ctx.beginPath();
    for (const k of [-1, 1]) line(at(x + k * half, 0.25), at(x + k * half, s.length - 0.25));
    for (let u = PLATE; u <= s.length - PLATE + 0.01; u += STEP) line(at(x - half, u), at(x + half, u));
    ctx.lineWidth = r.px(0.8);
    ctx.stroke();
    if (dir) drawArrow(ctx, r, dir > 0 ? [at(x, 0.4), at(x, s.length - 0.4)] : [at(x, s.length - 0.4), at(x, 0.4)]);
  }
  ctx.restore();
}

/** Проёмы в перекрытии: на своём этаже — штриховой контур и крест, на этаже ниже — тонкий пунктир «над головой». */
export function drawVoids(ctx, r) {
  const { project, levelId } = r;
  const own = voidsOf(project, levelId);
  const above = levelAbove(project, levelId);
  const over = above ? voidsOf(project, above.id) : [];
  ctx.save();
  ctx.strokeStyle = THEME.ink;
  ctx.setLineDash([r.px(5), r.px(5)]);
  ctx.lineWidth = r.px(0.9);
  ctx.globalAlpha = 0.55;
  for (const v of over) {
    if (own.includes(v)) continue;
    r.path(ctx, v.points);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  for (const v of own) {
    r.path(ctx, v.points);
    ctx.fillStyle = THEME.voidFill;
    ctx.fill();
    ctx.setLineDash([r.px(8), r.px(4)]);
    ctx.lineWidth = r.px(1.5);
    ctx.stroke();
    // крест — знак проёма: от угла к углу, внутри контура
    ctx.save();
    r.path(ctx, v.points);
    ctx.clip();
    const b = bboxOf(v.points);
    ctx.globalAlpha = 0.45;
    ctx.lineWidth = r.px(1);
    ctx.beginPath();
    ctx.moveTo(b.minX, b.minY);
    ctx.lineTo(b.maxX, b.maxY);
    ctx.moveTo(b.maxX, b.minY);
    ctx.lineTo(b.minX, b.maxY);
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

/** Подписи проёмов — поверх стен и мебели. */
export function drawVoidLabels(ctx, r) {
  for (const v of voidsOf(r.project, r.levelId)) r.label(ctx, polygonLabelPoint(v.points), 'второй свет', { size: 11, weight: 600, color: THEME.muted });
}

function drawArrow(ctx, r, path) {
  if (path.length < 2) return;
  ctx.beginPath();
  path.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  ctx.strokeStyle = THEME.ink;
  ctx.lineWidth = r.px(1.3);
  ctx.stroke();
  const a = path[path.length - 2];
  const b = path[path.length - 1];
  const d = norm(sub(b, a));
  const n = perp(d);
  const s = r.px(9);
  ctx.beginPath();
  ctx.moveTo(b.x, b.y);
  const l = add(add(b, mul(d, -s)), mul(n, s * 0.45));
  const rr = add(add(b, mul(d, -s)), mul(n, -s * 0.45));
  ctx.lineTo(l.x, l.y);
  ctx.lineTo(rr.x, rr.y);
  ctx.closePath();
  ctx.fillStyle = THEME.ink;
  ctx.fill();
  // точка старта
  ctx.beginPath();
  ctx.arc(path[0].x, path[0].y, r.px(2.5), 0, Math.PI * 2);
  ctx.fill();
}

/** На верхнем этаже — контур лестничного проёма от лестницы снизу. */
export function drawStairwellsFromBelow(ctx, r, belowId) {
  const stairs = r.project.stairs.filter((s) => s.levelId === belowId);
  for (const s of stairs) {
    const lay = stairLayout(s, stairRise(r.project, s));
    ctx.save();
    r.path(ctx, lay.hole || lay.outline);
    ctx.fillStyle = THEME.voidFill;
    ctx.fill();
    ctx.setLineDash([r.px(6), r.px(4)]);
    ctx.lineWidth = r.px(1.2);
    ctx.strokeStyle = THEME.ink;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 0.35;
    ctx.lineWidth = r.px(0.8);
    for (const st of lay.steps) {
      r.path(ctx, st.poly);
      ctx.stroke();
    }
    ctx.restore();
    const c = lay.path[lay.path.length - 1];
    r.label(ctx, c, 'проём', { size: 10, color: THEME.muted });
  }
}
