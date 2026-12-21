/** Участок: граница, забор, зоны ландшафта и объекты на земле. */
import { fenceRuns } from '../../geometry/fence.js';
import { FENCE_TYPES } from '../../model/fence.js';
import { THEME, withAlpha } from './theme.js';
import { ZONE_MATERIALS } from '../../model/defaults.js';
import { bboxOf, polygonArea, dist, lerp } from '../../core/geometry.js';
import { fmtSotki } from '../../core/format.js';
import { drawItemSymbol } from './symbols2d.js';
import { itemVisible } from '../../model/layers.js';
import { SITE_LEVEL } from '../../model/project.js';
import { contourLines, heightMarks, isHeightMark } from '../../geometry/terrain.js';

export function drawSite(ctx, r) {
  const site = r.project.site;
  const b = site.boundary;
  if (!b || b.length < 3) return;
  ctx.save();
  if (!r.ground) ctx.globalAlpha = 0.35;

  r.path(ctx, b);
  ctx.fillStyle = THEME.siteFill;
  ctx.fill();

  if (r.ground) for (const z of r.project.zones) drawZone(ctx, r, z);
  if (r.ground) drawContours(ctx, r);

  // граница участка
  r.path(ctx, b);
  ctx.setLineDash([r.px(10), r.px(6)]);
  ctx.lineWidth = r.px(1.5);
  ctx.strokeStyle = THEME.siteStroke;
  ctx.stroke();
  ctx.setLineDash([]);

  // забор — сплошной линией по пролётам (в воротах — разрыв), столбики; сквозной — тоньше
  if (site.fence?.enabled && r.vp.scale > 6) {
    ctx.fillStyle = THEME.siteStroke;
    ctx.strokeStyle = THEME.siteStroke;
    const s = r.px(3);
    for (const run of fenceRuns(r.project)) {
      ctx.lineWidth = r.px(FENCE_TYPES[run.type].see ? 1 : 2.2);
      ctx.beginPath();
      ctx.moveTo(run.a.x, run.a.y);
      ctx.lineTo(run.b.x, run.b.y);
      ctx.stroke();
      const n = Math.max(1, Math.round(run.length / 2.5));
      for (let k = 0; k <= n; k++) {
        const p = lerp(run.a, run.b, k / n);
        ctx.fillRect(p.x - s / 2, p.y - s / 2, s, s);
      }
    }
  }

  if (r.ground && !r.exportMode) {
    const bb = bboxOf(b);
    r.label(ctx, { x: bb.minX, y: bb.minY }, `Участок · ${fmtSotki(polygonArea(b))}`, {
      align: 'left',
      baseline: 'bottom',
      size: 12,
      color: THEME.siteStroke,
    });
  }
  ctx.restore();
}

function drawZone(ctx, r, z) {
  const mat = ZONE_MATERIALS[z.material] || ZONE_MATERIALS.lawn;
  r.path(ctx, z.points);
  ctx.fillStyle = withAlpha(mat.color, 0.6);
  ctx.fill();
  ctx.save();
  r.path(ctx, z.points);
  ctx.clip();
  const bb = bboxOf(z.points);
  ctx.strokeStyle = 'rgba(40, 50, 40, 0.18)';
  ctx.lineWidth = r.px(1);
  const big = r.vp.scale > 25;
  if (z.material === 'paving' && big) gridLines(ctx, bb, 0.5, 0.5);
  else if (z.material === 'deck' && big) gridLines(ctx, bb, 0, 0.15);
  else if (z.material === 'soil' && big) gridLines(ctx, bb, 0, 0.6);
  else if (z.material === 'gravel' && big) dots(ctx, bb, 0.25, r.px(1.2), 'rgba(90, 80, 60, 0.35)');
  else if (z.material === 'flowers' && big) dots(ctx, bb, 0.3, r.px(2.5), 'rgba(200, 60, 120, 0.55)');
  else if (z.material === 'water') {
    ctx.strokeStyle = 'rgba(255,255,255,0.6)';
    for (let y = bb.minY + 0.3; y < bb.maxY; y += 0.6) {
      ctx.beginPath();
      for (let x = bb.minX; x <= bb.maxX; x += 0.15) {
        const yy = y + Math.sin(x * 3) * 0.06;
        if (x === bb.minX) ctx.moveTo(x, yy);
        else ctx.lineTo(x, yy);
      }
      ctx.stroke();
    }
  }
  ctx.restore();
  r.path(ctx, z.points);
  ctx.strokeStyle = withAlpha(mat.color, 1);
  ctx.lineWidth = r.px(1);
  ctx.stroke();
}

function gridLines(ctx, bb, sx, sy) {
  ctx.beginPath();
  if (sx > 0) for (let x = Math.floor(bb.minX / sx) * sx; x <= bb.maxX; x += sx) {
    ctx.moveTo(x, bb.minY);
    ctx.lineTo(x, bb.maxY);
  }
  if (sy > 0) for (let y = Math.floor(bb.minY / sy) * sy; y <= bb.maxY; y += sy) {
    ctx.moveTo(bb.minX, y);
    ctx.lineTo(bb.maxX, y);
  }
  ctx.stroke();
}

function dots(ctx, bb, step, radius, color) {
  ctx.fillStyle = color;
  let k = 0;
  for (let y = Math.floor(bb.minY / step) * step; y <= bb.maxY; y += step) {
    const off = k++ % 2 ? step / 2 : 0;
    for (let x = Math.floor(bb.minX / step) * step + off; x <= bb.maxX; x += step) {
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

export function drawSiteItems(ctx, r) {
  const items = r.project.items.filter((i) => i.levelId === SITE_LEVEL && itemVisible(r.settings, i));
  // низкие объекты (бассейн, грядки) — первыми, отметки высот — поверх всего
  items.sort((a, b) => Number(isHeightMark(a)) - Number(isHeightMark(b)) || a.h - b.h);
  for (const it of items) drawItemSymbol(ctx, it, r.px(1.1));
  for (const it of items) {
    if (!isHeightMark(it)) continue;
    r.label(ctx, { x: it.x, y: it.y - Math.max(0.45, it.d * 0.6) }, fmtGround(it.ground), { size: 11, weight: 600, color: '#8a3d1c', baseline: 'bottom' });
  }
}

/** «+0,80» / «−0,35» — как отметки на генплане. */
export function fmtGround(v) {
  const n = +v || 0;
  const s = Math.abs(n).toFixed(2).replace('.', ',');
  return n > 0.004 ? `+${s}` : n < -0.004 ? `−${s}` : `±${s}`;
}

// горизонтали пересчитываются, только когда меняются отметки, граница или стены
let contourCache = { key: '', data: null };

function contourKey(project) {
  let k = heightMarks(project).map((m) => `${m.x.toFixed(2)},${m.y.toFixed(2)},${m.ground}`).join(';');
  if (!k) return '';
  k += '|' + project.site.boundary.map((p) => `${p.x},${p.y}`).join(';');
  let sw = 0;
  for (const w of project.walls) sw += w.x1 * 3 + w.y1 * 7 + w.x2 * 11 + w.y2 * 13 + (w.thickness || 0);
  return `${k}|${project.walls.length}|${sw.toFixed(3)}|${project.blindArea}|${project.levels.map((l) => l.id + l.kind).join()}`;
}

/** Горизонтали рельефа: тонкие линии, каждая метровая — потолще. */
function drawContours(ctx, r) {
  const key = contourKey(r.project);
  if (!key) return;
  if (contourCache.key !== key) contourCache = { key, data: contourLines(r.project) };
  const { lines } = contourCache.data;
  if (!lines.length) return;
  ctx.save();
  ctx.strokeStyle = 'rgba(138, 92, 52, 0.55)';
  for (const major of [false, true]) {
    ctx.beginPath();
    for (const l of lines) {
      const isMajor = Math.abs(l.h - Math.round(l.h)) < 1e-6;
      if (isMajor !== major) continue;
      ctx.moveTo(l.a.x, l.a.y);
      ctx.lineTo(l.b.x, l.b.y);
    }
    ctx.lineWidth = r.px(major ? 1.6 : 0.9);
    ctx.stroke();
  }
  ctx.restore();
}
