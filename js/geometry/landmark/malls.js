/**
 * Торговые центры с рисунком на фасаде: к настраиваемому зданию (towers.js, slabs) добавлены плиты любой формы, рейки,
 * лента вокруг скруглённого угла, фонари на крыше и площадь перед входом. Рисунки свои, а не копии настоящих панно.
 */
import { insetPolygon, pointInPolygon, triangulate } from '../../core/geometry.js';
import { box, circle, facet, lathe, quad, rod, sweep } from './shapes.js';
import { extrude, mainWall, pier } from './kit.js';
import { TOWERS } from './towers.js';

const WHITE = '#f1f1ee';

/** Плита по контуру pts [[s, y], …] на стене: лицо на выносе o и торцы от стены. y — от пола первого этажа. */
function plate(ctx, { dir, pts, o = 0.3, color, flat = false }) {
  const { t, b } = ctx;
  const F = mainWall(b, dir);
  const y = (v) => ctx.levels.floor + v * ctx.k;
  for (const tri of triangulate(pts.map(([x, h]) => ({ x, y: h })))) facet(t, ...tri.map((p) => F.p(p.x, o, y(p.y))), F.v(0, 1, 0), color);
  if (flat) return;
  const turn = Math.sign(pts.reduce((a, [x, h], i) => { const q = pts[(i + 1) % pts.length]; return a + x * q[1] - q[0] * h; }, 0));
  pts.forEach((p, i) => {
    const q = pts[(i + 1) % pts.length];
    quad(t, F.p(p[0], 0.01, y(p[1])), F.p(q[0], 0.01, y(q[1])), F.p(q[0], o, y(q[1])), F.p(p[0], o, y(p[1])), F.v((q[1] - p[1]) * turn, 0, (p[0] - q[0]) * turn), color);
  });
}

/** Узор «четыре лепестка» вразбивку внутри контура area; к стороне s = thin он мельчает. */
function petals(ctx, { dir, area, o, r = 0.62, step = 1.7, color, thin = null }) {
  const { t, b } = ctx;
  const F = mainWall(b, dir);
  const zone = area.map(([x, y]) => ({ x, y }));
  const [xs, ys] = [area.map((p) => p[0]), area.map((p) => p[1])];
  for (let j = 0, y = Math.min(...ys); y <= Math.max(...ys); y += step / 2, j++) {
    for (let x = Math.min(...xs) + (j % 2 ? step / 2 : 0), i = 0; x <= Math.max(...xs); x += step, i++) {
      if (!pointInPolygon({ x, y }, zone)) continue;
      const k = thin === null ? 1 : Math.min(1, 0.45 + Math.abs(x - thin) / 14);
      const at = (n) => {
        const [a, q] = [(n * Math.PI) / 4, (n % 2 ? 0.3 : 1) * r * k];
        return F.p(x + q * Math.cos(a), o, ctx.levels.floor + (y + q * Math.sin(a)) * ctx.k);
      };
      for (let n = 0; n < 8; n += 2) quad(t, F.p(x, o, ctx.levels.floor + y * ctx.k), at(n + 7), at(n), at(n + 1), F.v(0, 1, 0), color);
    }
  }
}

/** Горизонтальные рейки между наклонным левым краем edge [[s, y] снизу, [s, y] сверху] и концом стены to. */
function slats(ctx, { dir, edge: [[s0, y0], [s1, y1]], to, step = 0.72, o = 0.3, color }) {
  const F = mainWall(ctx.b, dir);
  const y = (v) => ctx.levels.floor + v * ctx.k;
  const n = Math.floor((y1 - y0) / step);
  for (let i = 0; i < n; i++) {
    const h = y0 + (i + 0.5) * step;
    const s = s0 + ((s1 - s0) * (h - y0)) / (y1 - y0);
    box(ctx.t, F, (s + to) / 2, o, Math.abs(to - s), 0.24, y(h - step * 0.27), y(h + step * 0.27), color);
  }
}

/** Кайма вдоль ломаной pts [[s, y], …] на стене. */
function rim(ctx, { dir, pts, o = 0.5, size = [0.7, 0.55], color = WHITE }) {
  const F = mainWall(ctx.b, dir);
  sweep(ctx.t, pts.map(([s, h]) => F.p(s, o, ctx.levels.floor + h * ctx.k)), () => size, color);
}

/** Лента вокруг угла между стенами dirs: заходит на каждую на run метров, огибает все точки скругления. */
function wrap(ctx, { dirs, run = 0.01, y0, y1, out = 0.35, color }) {
  const { t, b, levels } = ctx;
  const n = b.points.length;
  const outer = insetPolygon(b.points, b.points.map(() => -out));
  // стена, с которой начинается обход угла, — та, после которой по контуру идёт другая
  const edge = (dir) => {
    const F = mainWall(b, dir);
    return b.points.findIndex((p, i) => {
      const q = b.points[(i + 1) % n];
      return Math.hypot((p.x + q.x) / 2 - F.x, (p.y + q.y) / 2 - F.y) < 1e-6;
    });
  };
  let [i, j] = dirs.map(edge);
  if ((j - i + n) % n > n / 2) [i, j] = [j, i];
  const on = (a, c, d) => {
    const L = Math.hypot(c.x - a.x, c.y - a.y);
    return { x: a.x + ((c.x - a.x) * d) / L, y: a.y + ((c.y - a.y) * d) / L };
  };
  const chain = (poly) => {
    const mid = [];
    for (let k = (i + 1) % n; ; k = (k + 1) % n) {
      mid.push(poly[k]);
      if (k === j) break;
    }
    return [on(mid[0], poly[i], run), ...mid, on(mid.at(-1), poly[(j + 1) % n], run)];
  };
  const [A, B] = [chain(b.points), chain(outer)];
  const [lo, hi] = [y0, y1].map((v) => levels.floor + v * ctx.k);
  const p = (q, h) => [q.x, h, q.y];
  for (let k = 0; k + 1 < A.length; k++) {
    const dir = [B[k].x - A[k].x + B[k + 1].x - A[k + 1].x, 0, B[k].y - A[k].y + B[k + 1].y - A[k + 1].y];
    quad(t, p(B[k], lo), p(B[k + 1], lo), p(B[k + 1], hi), p(B[k], hi), dir, color);
    quad(t, p(A[k], hi), p(A[k + 1], hi), p(B[k + 1], hi), p(B[k], hi), [0, 1, 0], color);
    quad(t, p(A[k], lo), p(A[k + 1], lo), p(B[k + 1], lo), p(B[k], lo), [0, -1, 0], color);
  }
  for (const [k, m] of [[0, 1], [A.length - 1, A.length - 2]]) {
    quad(t, p(A[k], lo), p(B[k], lo), p(B[k], hi), p(A[k], hi), [A[k].x - A[m].x, 0, A[k].y - A[m].y], color);
  }
}

/** Фонарь на крыше: остеклённый короб под двускатной крышей; без rise — просто короб. */
function lantern(ctx, { dir, s, o, w, d, h, rise = 0, color, side = '#a9c6d3' }) {
  const F = mainWall(ctx.b, dir);
  const y = ctx.levels.top - 0.1;
  box(ctx.t, F, s, o, w, d, y, y + h, side);
  if (rise) extrude(ctx.t, F.move(s, o, 90), 0, d + 0.8, [[-w / 2 - 0.6, y + h + 0.02], [w / 2 + 0.6, y + h + 0.02], [0, y + h + rise]], color);
  else box(ctx.t, F, s, o, w + 0.5, d + 0.5, y + h + 0.01, y + h + 0.5, color);
}

/** Площадь перед фасадом: фонари по краям дорожки и ёлочки в кадках. */
function square(ctx, { dir, half = 15, from = 12, to = 42, step = 7.5, lamps = 3 }) {
  const { t, b } = ctx;
  const F = mainWall(b, dir);
  for (const k of [-1, 1]) {
    for (let o = from; o <= to; o += step) {
      const q = F.at(k * half, o);
      const g = ctx.ground(q.x, q.y);
      pier(ctx, F, k * half, o, 1.5, 1.5, g + 0.9, '#3b3f44');
      lathe(t, q.x, q.y, [[0.75, g + 0.95], [0.5, g + 2], [0.02, g + 3.6]], '#3f6b45', 7);
    }
    for (let i = 0; i < lamps; i++) {
      const q = F.at(k * half * 2, from + ((to - from) * i) / Math.max(1, lamps - 1));
      const g = ctx.ground(q.x, q.y);
      rod(t, [q.x, g - 0.3, q.y], [q.x, g + 8.6, q.y], 0.11, '#4a4e53', 6, 0.07);
      lathe(t, q.x, q.y, [[0.1, g + 8.5], [0.75, g + 8.72], [0.7, g + 8.9], [0.02, g + 8.95]], '#4a4e53', 10);
      ctx.solid(circle(q.x, q.y, 0.2, 6), g - 0.3, g + 8.6);
    }
  }
}

/**
 * params — как у slabs и ещё списки: plates, petals, slats, rims, wraps, lanterns, square.
 * Высоты — для настоящей этажности; поменяли её в карточке — рисунок растягивается вместе со стеной.
 */
function mall(ctx) {
  const { mark, levels, params: p } = ctx;
  TOWERS.slabs(ctx);
  const c = { ...ctx, k: mark.patch?.height ? (levels.top - levels.floor) / mark.patch.height : 1 };
  for (const x of p.plates || []) plate(c, x);
  for (const x of p.petals || []) petals(c, x);
  for (const x of p.slats || []) slats(c, x);
  for (const x of p.rims || []) rim(c, x);
  for (const x of p.wraps || []) wrap(c, x);
  for (const x of p.lanterns || []) lantern(c, x);
  if (p.square) square(c, p.square);
}

export const MALLS = { mall };
