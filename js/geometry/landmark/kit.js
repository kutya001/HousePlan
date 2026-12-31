/** Части фасадов из форм: пояса и карнизы по контуру, колоннады, рёбра, профили, арочные окна, статуи на парапете. */
import { insetPolygon } from '../../core/geometry.js';
import { arch, box, column, facade, facet, frame, person, quad } from './shapes.js';

/** Проход в середине любой стены: ниже этой высоты над полом и уже этой полуширины ничего не ставим. */
export const DOOR = { half: 1.9, high: 3.1 };

/** Поверхность вокруг контура: profile — [[вынос наружу, высота], …]; каждый пояс соединяет соседние точки. */
export function loft(t, poly, profile, color) {
  const rings = profile.map(([off, y]) => ({ y, p: Math.abs(off) < 1e-6 ? poly : insetPolygon(poly, poly.map(() => -off)) }));
  for (let k = 0; k + 1 < rings.length; k++) {
    const [a, b] = [rings[k], rings[k + 1]];
    const [dOff, dy] = [profile[k + 1][0] - profile[k][0], b.y - a.y];
    const c = typeof color === 'function' ? color(k) : color;
    poly.forEach((_, i) => {
      const j = (i + 1) % poly.length;
      const [p, q] = [a.p[i], a.p[j]];
      const L = Math.hypot(q.x - p.x, q.y - p.y) || 1;
      // пояс идёт снизу вверх — нормаль наружу; прямо наружу — вниз, прямо внутрь — вверх
      const out = [((q.y - p.y) / L) * dy, -dOff, (-(q.x - p.x) / L) * dy];
      quad(t, [p.x, a.y, p.y], [q.x, a.y, q.y], [b.p[j].x, b.y, b.p[j].y], [b.p[i].x, b.y, b.p[i].y], out, c);
    });
  }
}

/** Пояс вокруг здания: карниз, межэтажная тяга. Чуть внутри стены он начинается, поэтому щелей нет. */
export const band = (t, poly, out, y0, y1, color, inner = -0.02) => loft(t, poly, [[inner, y0], [out, y0], [out, y1], [inner, y1]], color);

/** Профиль [[o, y], …] (по порядку обхода), вытянутый вдоль фасада на ширину w. */
export function extrude(t, F, s, w, profile, color) {
  const n = profile.length;
  const [cx, cy] = [0, 1].map((k) => profile.reduce((a, p) => a + p[k], 0) / n);
  for (let i = 0; i < n; i++) {
    const [a, b] = [profile[i], profile[(i + 1) % n]];
    let [no, ny] = [b[1] - a[1], a[0] - b[0]];
    if (no * ((a[0] + b[0]) / 2 - cx) + ny * ((a[1] + b[1]) / 2 - cy) < 0) [no, ny] = [-no, -ny];
    quad(t, F.p(s - w / 2, a[0], a[1]), F.p(s + w / 2, a[0], a[1]), F.p(s + w / 2, b[0], b[1]), F.p(s - w / 2, b[0], b[1]), F.v(0, no, ny), color);
    if (i > 0 && i < n - 1) {
      for (const k of [-1, 1]) facet(t, F.p(s + (k * w) / 2, ...profile[0]), F.p(s + (k * w) / 2, ...a), F.p(s + (k * w) / 2, ...b), F.v(k, 0, 0), color);
    }
  }
}

/** Места n опор на ширине span, симметрично. */
export const spread = (n, span) => Array.from({ length: n }, (_, i) => (n === 1 ? 0 : (i / (n - 1) - 0.5) * span));

/** Ниже земли опору сажаем, чтобы на склоне она не висела. */
export const foot = (ctx, F, s, o) => {
  const p = F.at(s, o);
  return ctx.ground(p.x, p.y) - 0.4;
};

/** Ряд круглых колонн от земли; у каждой — квадратная база и тело для столкновений. */
export function colonnade(ctx, F, places, o, r, y1, color, { seg = 12, base = 0.6, foot: stone = color } = {}) {
  for (const s of places) {
    if (!ctx.free(F.rect(s - r * 1.45, s + r * 1.45, o - r * 1.45, o + r * 1.45))) continue;
    const y0 = foot(ctx, F, s, o);
    box(ctx.t, F, s, o, r * 2.9, r * 2.9, y0, y0 + 0.4 + base, stone, false);
    column(ctx.t, F, s, o, r, y0 + 0.4 + base, y1, color, seg);
    ctx.solid(F.rect(s - r * 1.45, s + r * 1.45, o - r * 1.45, o + r * 1.45), y0, y1);
  }
}

/** Прямоугольный столб от земли с телом. */
export function pier(ctx, F, s, o, w, d, y1, color) {
  if (!ctx.free(F.rect(s - w / 2, s + w / 2, o - d / 2, o + d / 2))) return;
  const y0 = foot(ctx, F, s, o);
  box(ctx.t, F, s, o, w, d, y0, y1, color);
  ctx.solid(F.rect(s - w / 2, s + w / 2, o - d / 2, o + d / 2), y0, y1);
}

/** Плоские рёбра (лопатки, пилястры) на стене: середину у входа внизу не закрывают. */
export function ribs(ctx, F, places, w, out, y0, y1, color) {
  const { floor } = ctx.levels;
  for (const s of places) {
    const from = !ctx.free(F.rect(s - w / 2, s + w / 2, 0, out + 0.1)) ? Math.max(y0, floor + DOOR.high) : y0;
    box(ctx.t, F, s, out / 2 - 0.03, w, out + 0.06, from, y1, color);
  }
}

/** Арочное окно на стене: тёмное стекло, светлый наличник. */
export function archWindow(t, F, s, o, w, y0, h, glass, trim) {
  const r = w / 2;
  const pts = [[-r, y0], [r, y0]];
  for (let i = 0; i <= 8; i++) pts.push([r * Math.cos((i / 8) * Math.PI), y0 + h - r + r * Math.sin((i / 8) * Math.PI)]);
  for (let i = 1; i + 1 < pts.length; i++) facet(t, F.p(s + pts[0][0], o, pts[0][1]), F.p(s + pts[i][0], o, pts[i][1]), F.p(s + pts[i + 1][0], o, pts[i + 1][1]), F.v(0, 1, 0), glass);
  arch(t, F, s, o + 0.12, w + 0.5, 0.16, y0, y0 + h - r, y0 + h + 0.25, w, trim, { seg: 8 });
  box(t, F, s, o + 0.05, w + 0.6, 0.3, y0 - 0.22, y0 - 0.02, trim);
  box(t, F, s, o + 0.06, 0.1, 0.06, y0, y0 + h - 0.05, trim);
}

/** Сетки всех стен по настоящему контуру (у здания с выступами габарит не совпадает со стенами): L — длина стены. */
export const walls = (b, min = 2) =>
  b.points
    .map((p, i) => {
      const q = b.points[(i + 1) % b.points.length];
      const L = Math.hypot(q.x - p.x, q.y - p.y);
      return frame((p.x + q.x) / 2, (p.y + q.y) / 2, (Math.atan2(-(q.x - p.x), q.y - p.y) * 180) / Math.PI, L, 0);
    })
    .filter((F) => F.L >= min);

/** Смотрит ли сетка на сторону dir (N, E, S, W или градусы), с допуском 45°. */
export const looks = (F, dir) => {
  const want = typeof dir === 'number' ? dir : { N: -90, E: 0, S: 90, W: 180 }[dir];
  return Math.abs(((((F.deg - want) % 360) + 540) % 360) - 180) <= 45;
};

/** Самая длинная стена, которая смотрит на сторону dir; вывеска не должна висеть перед уступом. */
export const mainWall = (b, dir) => walls(b).filter((F) => looks(F, dir)).sort((p, q) => q.L - p.L)[0] || facade(b, dir);

/** Дешёвое арочное окно: одно тёмное стекло без наличника — для барабанов и дальних стен. */
export function pane(t, F, s, o, w, y0, h, color, seg = 5) {
  const r = w / 2;
  const pts = [[-r, y0], [r, y0]];
  for (let i = 0; i <= seg; i++) pts.push([r * Math.cos((i / seg) * Math.PI), y0 + h - r + r * Math.sin((i / seg) * Math.PI)]);
  for (let i = 1; i + 1 < pts.length; i++) facet(t, F.p(s + pts[0][0], o, pts[0][1]), F.p(s + pts[i][0], o, pts[i][1]), F.p(s + pts[i + 1][0], o, pts[i + 1][1]), F.v(0, 1, 0), color);
}

/** Группа фигур на постаменте: heads — [сдвиг, вперёд, рост, рука]. */
export function group(t, F, y0, w, color, heads) {
  box(t, F, 0, 0, w, 1.5, y0, y0 + 0.5, color);
  for (const [s, o, h, arm] of heads) person(t, F.move(s, o), y0 + 0.5, h, color, { arm });
}
