/**
 * Земля города: газоны, дворы, вода, дороги с разметкой. Один и тот же рисунок — на карте
 * и на земле в 3D (текстурой, поэтому слои не мерцают). Рядом с камерой поверх него лежат объёмные дороги
 * (geometry/cityRoads.js) — ширина и тон здесь те же, чтобы переход был незаметен.
 * Холст уже настроен на метры города.
 */
import { minRect } from '../../model/city.js';
import { cutPath, isOpen, rim } from '../../geometry/cityBridges.js';
import { BIG, LOCAL, WALKS, walkWidth } from '../../geometry/cityRoadNet.js';

const AREA = { field: '#a9a87c', yard: '#c9c6ba', construction: '#c4b79f', park: '#7d9a62', grass: '#8aa56c', water: '#7fa9c4', parking: '#8d9194', pitch: '#7f9f7c', playground: '#cbb691', quarter: '#a9b08e' };
export const GROUND = '#9aa582';
const ASPHALT = '#82807b';
const STREET = { big: '#6f6e6b', local: '#777572' };
const WALK = '#c3bfb5';
const CURBED = new Set([...BIG, ...LOCAL]);

function trace(ctx, points, close = false) {
  ctx.beginPath();
  points.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  if (close) ctx.closePath();
}

/** Дорога; под чужими участками (cut) её не видно. */
function line(ctx, r, part) {
  if (r.cut) {
    ctx.save();
    for (const a of r.cut) {
      // «всё, кроме участка»: рамка с дыркой
      trace(ctx, a.points, true);
      ctx.rect(part.x - 10, part.y - 10, part.size + 20, part.size + 20);
      ctx.clip('evenodd');
    }
  }
  trace(ctx, r.points);
  ctx.stroke();
  if (r.cut) ctx.restore();
}

/** Разметка парковки: места 2,5×5 м рядами вдоль длинной стороны, между рядами — проезд. */
function bays(ctx, points) {
  const r = minRect(points);
  ctx.save();
  trace(ctx, points, true);
  ctx.clip();
  ctx.translate(r.x, r.y);
  ctx.rotate((r.angle * Math.PI) / 180);
  ctx.strokeStyle = 'rgba(255,255,255,0.8)';
  ctx.lineWidth = 0.12;
  ctx.beginPath();
  for (let y = -r.d / 2, k = 0; y + 5 <= r.d / 2 + 0.5; y += k++ % 2 ? 5 : 11) {
    for (let x = -r.w / 2; x <= r.w / 2; x += 2.5) {
      ctx.moveTo(x, y);
      ctx.lineTo(x, y + 5);
    }
  }
  ctx.stroke();
  ctx.restore();
}

/** Рынок: асфальт вокруг рядов, в проходах — серая плитка с рыжей. */
function market(ctx, { aisles, half = 2.85, cuts = [] }, pixel) {
  const all = [...aisles, ...cuts];
  const stroke = (color, width, list = all) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    for (const [x0, y0, x1, y1] of list) {
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
    }
    ctx.stroke();
  };
  ctx.lineCap = 'square';
  stroke('#a3a19a', (half + 6) * 2, aisles);
  ctx.lineCap = 'butt';
  stroke('#b9b7ac', half * 2);
  if (pixel < 0.2) {
    ctx.setLineDash([0.5, 1]);
    for (const w of [half * 2 - 0.4, half * 1.3, half * 0.5]) {
      // рамка из двух линий: так плитка идёт рядами, а не сплошной полосой
      stroke('#b5746a', w);
      stroke('#b9b7ac', w - 0.8);
    }
    ctx.setLineDash([]);
  }
}

/**
 * @param pixel — метров в точке экрана: тонкое не рисуем, когда его всё равно не видно
 * @param part { x, y, size } — нужный кусок квадрата; без него — весь
 * @param map — это карта: мосты целиком и с каёмкой. На земле в 3D их рисуем только там, где под ними насыпь
 */
export function drawCityGround(ctx, tile, pixel = 0.25, part = tile, { map = false } = {}) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(part.x, part.y, part.size, part.size);
  ctx.clip();
  ctx.fillStyle = GROUND;
  ctx.fillRect(part.x, part.y, part.size, part.size);
  // асфальт рынка — над землёй карты, но под своими участками
  for (const a of [...tile.areas.filter((v) => !v.own), null, ...tile.areas.filter((v) => v.own)]) {
    if (!a) {
      for (const m of tile.markets || []) market(ctx, m, pixel);
      continue;
    }
    ctx.fillStyle = AREA[a.kind] || GROUND;
    trace(ctx, a.points, true);
    ctx.fill();
    if (a.own && a.kind === 'parking' && pixel < 0.3) bays(ctx, a.points);
    if (a.kind === 'pitch' && pixel < 0.6) {
      ctx.strokeStyle = 'rgba(255,255,255,0.7)';
      ctx.lineWidth = 0.3;
      ctx.stroke();
    }
  }
  // тень крон со снимков: зелень видна и там, где деревья в 3D уже не рисуются
  if (tile.grown && pixel < 4) {
    ctx.fillStyle = 'rgba(74,112,58,0.34)';
    ctx.beginPath();
    for (const p of tile.trees) {
      if (p.x < part.x - 5 || p.y < part.y - 5 || p.x > part.x + part.size + 5 || p.y > part.y + part.size + 5) continue;
      const r = Math.max(pixel * 0.7, Math.min(4.8, 0.8 + p.h * 0.17));
      ctx.moveTo(p.x + r, p.y);
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    }
    ctx.fill();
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
      ctx.lineWidth = r.width + (extra.call ? extra(r) : extra);
      line(ctx, r, part);
    }
  };
  const walk = (r) => WALKS.has(r.cls);
  if (pixel < 2) pass(walk, WALK, 0);
  if (pixel < 1) pass((r) => CURBED.has(r.cls), '#cfccc4', (r) => walkWidth(r.cls) * 2); // тротуары вдоль улиц
  if (pixel < 2.5) pass((r) => !walk(r) && !CURBED.has(r.cls), ASPHALT, 0);
  pass((r) => LOCAL.has(r.cls), STREET.local, Math.max(0, pixel * 0.8));
  pass((r) => BIG.has(r.cls), STREET.big, Math.max(0, pixel * 0.8));
  if (pixel < 0.8) {
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineCap = 'butt';
    ctx.lineWidth = 0.18;
    ctx.setLineDash([3, 5]);
    for (const r of tile.roads) {
      if (!['primary', 'secondary', 'tertiary'].includes(r.cls)) continue;
      line(ctx, r, part);
    }
    ctx.setLineDash([]);
  }
  tunnels(ctx, tile, pixel, part, map);
  bridges(ctx, tile, pixel, part, map);
  ctx.restore();
}

/** Тоннели: выемка — как улица между стенками, под перекрытием — пунктир поверх верхней улицы, на границе — портал. */
function tunnels(ctx, tile, pixel, part, map) {
  const list = (tile.tunnels || []).filter((b) => meetsPart(b.bb, part) && (b.kind !== 'foot' || pixel < 2));
  if (!list.length) return;
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'round';
  const stroke = (path, color, width) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    path();
    ctx.stroke();
  };
  const along = (points) => () => points.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  for (const b of list) {
    const foot = b.kind === 'foot';
    const color = foot ? '#b9b3a5' : BIG.has(b.cls) ? STREET.big : LOCAL.has(b.cls) ? STREET.local : ASPHALT;
    for (const [p, q] of b.open) {
      const pts = along(cutPath(b.path, p, q));
      if (map) stroke(pts, '#4a5157', b.side * 2 + 0.8 + pixel * 2);
      if (pixel < 1 && !foot) stroke(pts, '#cfccc4', b.side * 2);
      stroke(pts, color, foot ? b.side * 2 : b.width + Math.max(0, pixel * 0.8));
      if (foot && pixel < 0.3) for (let s = p + 0.6; s < q; s += 0.6) stroke(along([rim(b.path, s, -b.side), rim(b.path, s, b.side)]), 'rgba(60,66,72,0.45)', 0.1);
    }
  }
  if (!map) return;
  for (const b of list)
    for (const [p, q] of b.cover) {
      ctx.setLineDash([2 + pixel * 3, 1.6 + pixel * 2.4]);
      const n = Math.max(1, Math.ceil((q - p) / 6));
      for (const o of pixel < 1.5 ? [-b.side, b.side] : [0]) stroke(along(Array.from({ length: n + 1 }, (_, i) => rim(b.path, p + ((q - p) * i) / n, o))), 'rgba(52,56,60,0.8)', 0.35 + pixel * 1.1);
      ctx.setLineDash([]);
      for (const s of [p, q]) if (s > 0.3 && s < b.path.L - 0.3) stroke(along([rim(b.path, s, -b.side - 0.8), rim(b.path, s, b.side + 0.8)]), '#33393f', 0.8 + pixel * 1.6);
    }
}

const meetsPart = (bb, part) => bb.minX < part.x + part.size && bb.maxX > part.x && bb.minY < part.y + part.size && bb.maxY > part.y;

/** Мосты — поверх улиц, верхние — последними. */
function bridges(ctx, tile, pixel, part, map) {
  const list = (tile.bridges || []).filter((b) => b.bb.minX < part.x + part.size && b.bb.maxX > part.x && b.bb.minY < part.y + part.size && b.bb.maxY > part.y);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'butt';
  const stroke = (list, color, width, dash = []) => {
    ctx.strokeStyle = color;
    ctx.setLineDash(dash);
    for (const b of list) {
      ctx.lineWidth = width(b);
      ctx.beginPath();
      if (map) b.points.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      else
        for (let s = 0; s < b.path.L; s += 2) {
          const to = Math.min(b.path.L, s + 2.1);
          if (isOpen(b, (s + to) / 2) && b.under.length) continue;
          const [p, q] = [b.path.at(s), b.path.at(to)];
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(q.x, q.y);
        }
      ctx.stroke();
    }
    ctx.setLineDash([]);
  };
  const tone = { rail: '#8d857a', foot: '#cfcabf', road: ASPHALT };
  for (const level of [...new Set(list.map((b) => b.level))].sort((p, q) => p - q)) {
    const here = list.filter((b) => b.level === level && (b.kind !== 'foot' || pixel < 2));
    if (map && pixel < 4) {
      stroke(here, 'rgba(52,56,60,0.5)', (b) => b.side * 2 + 1.4 + pixel * 3);
      stroke(here, '#f4f2ec', (b) => b.side * 2 + 0.6 + pixel * 1.2);
    }
    for (const [kind, color] of Object.entries(tone)) {
      const same = here.filter((b) => b.kind === kind);
      if (pixel < 1 && kind === 'road') stroke(same, '#cfccc4', (b) => b.side * 2);
      stroke(same.filter((b) => !CURBED.has(b.cls)), color, (b) => b.width);
      stroke(same.filter((b) => LOCAL.has(b.cls)), STREET.local, (b) => b.width);
      stroke(same.filter((b) => BIG.has(b.cls)), STREET.big, (b) => b.width + Math.max(0, pixel * 0.8));
    }
    if (pixel < 0.8) {
      stroke(here.filter((b) => ['primary', 'secondary', 'tertiary', 'trunk'].includes(b.cls)), 'rgba(255,255,255,0.85)', () => 0.18, [3, 5]);
      stroke(here.filter((b) => b.kind === 'rail'), '#5d5650', () => 1.5, [0.3, 0.6]);
    }
  }
}
