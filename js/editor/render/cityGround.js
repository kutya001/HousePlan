/**
 * Земля города: газоны, дворы, вода, дороги с разметкой. Один и тот же рисунок — на карте
 * и на земле в 3D (текстурой, поэтому слои не мерцают). Холст уже настроен на метры города.
 */

const AREA = { field: '#a9a87c', yard: '#c9c6ba', construction: '#c4b79f', park: '#7d9a62', grass: '#8aa56c', water: '#7fa9c4', parking: '#8d9194', pitch: '#7f9f7c', playground: '#cbb691' };
export const GROUND = '#9aa582';
const ASPHALT = '#7a7975';
const WALK = '#c3bfb5';
const WALKS = new Set(['footway', 'path', 'cycleway', 'steps', 'pedestrian', 'track']);
const CURBED = new Set(['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'residential', 'unclassified', 'living_street']);

function trace(ctx, points, close = false) {
  ctx.beginPath();
  points.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  if (close) ctx.closePath();
}

/**
 * @param pixel — метров в точке экрана: тонкое не рисуем, когда его всё равно не видно
 * @param part { x, y, size } — нужный кусок квадрата; без него — весь
 */
export function drawCityGround(ctx, tile, pixel = 0.25, part = tile) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(part.x, part.y, part.size, part.size);
  ctx.clip();
  ctx.fillStyle = GROUND;
  ctx.fillRect(part.x, part.y, part.size, part.size);
  for (const a of tile.areas) {
    ctx.fillStyle = AREA[a.kind] || GROUND;
    trace(ctx, a.points, true);
    ctx.fill();
    if (a.kind === 'pitch' && pixel < 0.6) {
      ctx.strokeStyle = 'rgba(255,255,255,0.7)';
      ctx.lineWidth = 0.3;
      ctx.stroke();
    }
  }
  // отмостка и двор у домов: дом не стоит прямо в траве
  if (pixel < 1.5) {
    ctx.strokeStyle = '#b9b6ac';
    ctx.lineJoin = 'round';
    for (const b of tile.buildings) {
      if (b.area < 60) continue;
      ctx.lineWidth = b.area > 300 ? 5 : 2.4;
      trace(ctx, b.points, true);
      ctx.stroke();
    }
  }
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const pass = (test, color, extra) => {
    ctx.strokeStyle = color;
    for (const r of tile.roads) {
      if (!test(r)) continue;
      ctx.lineWidth = r.width + extra;
      trace(ctx, r.points);
      ctx.stroke();
    }
  };
  const walk = (r) => WALKS.has(r.cls);
  if (pixel < 2) pass(walk, WALK, 0);
  if (pixel < 1) pass((r) => CURBED.has(r.cls), '#cfccc4', 3.4); // тротуары вдоль улиц
  if (pixel < 2.5) pass((r) => !walk(r) && !CURBED.has(r.cls), ASPHALT, 0);
  pass((r) => CURBED.has(r.cls), ASPHALT, Math.max(0, pixel * 0.8));
  if (pixel < 0.8) {
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineCap = 'butt';
    ctx.lineWidth = 0.18;
    ctx.setLineDash([3, 5]);
    for (const r of tile.roads) {
      if (!['primary', 'secondary', 'tertiary'].includes(r.cls)) continue;
      trace(ctx, r.points);
      ctx.stroke();
    }
    ctx.setLineDash([]);
  }
  ctx.restore();
}
