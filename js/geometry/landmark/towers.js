/** Настраиваемые модели: дом с колоннами, здание с рёбрами и поясами, высотка, стадион. Отличия задаёт params в model/landmarks.js. */
import { box, circle, drum, facade, frame, pediment, rod } from './shapes.js';
import { band, colonnade, looks, pier, ribs, spread, walls } from './kit.js';

const WHITE = '#efeee9';
const DIRS = ['N', 'E', 'S', 'W'];

/** Козырёк на стойках: w — ширина, out — вынос, h — высота над полом первого этажа. */
export function canopy(ctx, F, { s = 0, w = 10, out = 4, h = 4, thick = 0.5, color = WHITE, posts = 2, r = 0.2, o = 0 } = {}) {
  const y = ctx.levels.floor + h;
  box(ctx.t, F, s, o + out / 2, w, out - 0.04, y, y + thick, color);
  if (posts) for (const x of spread(posts, w - 1.2)) pier(ctx, F, s + x, o + out - 0.7, r * 2, r * 2, y - 0.02, color);
}

/**
 * Здание с портиком и карнизом. params: front — куда смотрит; n, span, out, r — колонны; s, o — сдвиг портика вдоль фасада и от него;
 * attic — высота антаблемента, gable — высота фронтона (0 — без него), pilasters — шаг лопаток, square — столбы вместо колонн.
 */
function classic(ctx) {
  const { t, b, params: p } = ctx;
  const { top, low, floor } = ctx.levels;
  const {
    front = 'S', n = 6, span = 20, out = 4, r = 0.55, s = 0, o = 0, attic = 1.6, gable = 0, pilasters = 0,
    square = false, color = WHITE, field = color, cornice = 0.7, drop = 0, skirt = 0,
  } = p;
  const F = facade(b, front).move(s, o);
  const y1 = top - drop - attic;
  if (n) {
    const at = spread(n, span);
    if (square) for (const x of at) pier(ctx, F, x, out - r - 0.2, r * 2, r * 2, y1, color);
    else colonnade(ctx, F, at, out - r * 1.5, r, y1, color);
    const w = span + r * 3.4;
    const y2 = top - drop + (drop ? 0 : 0.75);
    box(t, F, 0, out / 2 + 0.02, w, out, y1, y2, color);
    box(t, F, 0, out / 2 + 0.2, w + 0.7, out + 0.4, y2 + 0.01, y2 + 0.4, color);
    if (gable) pediment(t, F, 0, -2, out + 0.4, w + 0.7, y2 + 0.41, gable, color, field);
  }
  if (cornice) band(t, b.points, cornice, top - 0.3, top + 0.35, color);
  if (skirt) band(t, b.points, 0.18, low, floor + skirt, p.skirtColor || '#a49c90');
  if (pilasters) {
    for (const S of walls(b)) {
      const main = n && looks(S, front);
      // за колоннами портика лопатки не нужны
      const clear = (x) => {
        const q = S.at(x, 0);
        return Math.abs((q.x - F.x) * F.u[0] + (q.y - F.y) * F.u[1]) > span / 2 + 1;
      };
      if (p.dirs && !p.dirs.some((d) => looks(S, d))) continue;
      ribs(ctx, S, spread(Math.max(2, Math.round(S.L / pilasters) + 1), S.L - 0.9).filter((x) => !main || clear(x)), p.pilasterW || 0.8, 0.3, low, top - 0.31, color);
    }
  }
}

/**
 * Здание с поясами и рёбрами: торговые центры, гостиницы, модернизм.
 * params: fins { step, w, out, color, dirs, from, to }, bands { out, h, color, every }, cornice { out, h, color, lift },
 * canopies [{ dir, s, w, out, h, posts }], boxes [{ dir, s, o, w, d, y0, y1, color, up }] — объёмы в сетке фасада
 */
function slabs(ctx) {
  const { t, b, params: p } = ctx;
  const { top, low, floor, floorH } = ctx.levels;
  if (p.bands) {
    const { out = 0.5, h = 0.9, color = WHITE, every = 1, from = 1, to = 0 } = p.bands;
    for (let f = from; f < b.floors - to; f += every) band(t, b.points, out, floor + f * floorH - h * 0.6, floor + f * floorH + h * 0.4, color);
  }
  if (p.fins) {
    const { step = 6, w = 0.6, out = 0.7, color = WHITE, dirs = DIRS, from = null, to = null } = p.fins;
    for (const F of walls(b)) {
      if (!dirs.some((d) => looks(F, d))) continue;
      const k = Math.max(1, Math.round(F.L / step));
      ribs(ctx, F, spread(k + 1, F.L - w), w, out, from === null ? low : floor + from, to === null ? top + 0.2 : top + to, color);
    }
  }
  if (p.cornice) {
    const { out = 1, h = 1.2, color = WHITE, lift = 0.75 } = p.cornice;
    band(t, b.points, out, top + lift - h, top + lift + 0.06, color, -0.4);
  }
  for (const c of p.canopies || []) canopy(ctx, facade(b, c.dir), c);
  for (const c of p.boxes || []) {
    const F = facade(b, c.dir || 'S');
    const [y0, y1] = c.up ? [top + c.y0, top + c.y1] : [floor + c.y0, floor + c.y1];
    if (!c.up && c.y0 <= 0) pier(ctx, F, c.s || 0, c.o, c.w, c.d, y1, c.color);
    else box(t, F, c.s || 0, c.o, c.w, c.d, y0, y1, c.color);
  }
  for (const c of p.masts || []) {
    const q = facade(b, c.dir || 'S').at(c.s || 0, c.o);
    rod(t, [q.x, top, q.y], [q.x, top + c.h, q.y], c.r || 0.25, c.color || '#c8ccd0', 6, 0.06);
  }
}

/** Стадион: каждый сектор трибун — уступы, растущие от поля. params: field — середина поля, sectors [x, y, w, d, угол, цвет], masts [x, y]. */
function stadium(ctx) {
  const { t, params: p } = ctx;
  const [fx, fy] = p.field;
  for (const [x, y, w, d, angle, seat] of p.sectors) {
    // глубина сектора — та из его сторон, что смотрит от поля
    let best = null;
    for (const turn of [0, 90, 180, 270]) {
      const F = frame(x, y, angle + turn);
      const v = F.v(0, 1, 0);
      const k = v[0] * (x - fx) + v[2] * (y - fy);
      if (!best || k > best.k) best = { k, F, L: turn % 180 ? w : d, D: turn % 180 ? d : w };
    }
    const { F, L, D } = best;
    const g = Math.min(...F.rect(-L / 2, L / 2, -D / 2, D / 2).map((q) => ctx.ground(q.x, q.y)));
    const rows = 9;
    for (let i = 0; i < rows; i++) {
      const o = -D / 2 + ((i + 0.5) * D) / rows;
      box(t, F, 0, o, L - 0.9, D / rows + (i ? 0.02 : 0), g - 0.4, g + 1.1 + i * 0.62, i % 2 ? seat : '#cfcdc6', false);
    }
    ctx.solid(F.rect(-L / 2 + 0.45, L / 2 - 0.45, -D / 2, D / 2), g - 0.4, g + 1.1 + (rows - 1) * 0.62);
  }
  for (const [x, y] of p.masts) {
    const F = frame(x, y, (Math.atan2(fy - y, fx - x) * 180) / Math.PI);
    const g = ctx.ground(x, y);
    drum(t, x, y, 0.7, 0.35, g - 0.5, g + 32, '#c9ced1', 8);
    box(t, F, 0, 0.6, 6, 0.4, g + 30, g + 34, '#dfe3e4');
    ctx.solid(circle(x, y, 0.8, 8), g - 0.5, g + 32);
  }
}

export const TOWERS = { classic, slabs, stadium };
