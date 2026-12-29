/** Настраиваемые модели: дом с колоннами, здание с рёбрами и поясами, высотка, стадион. Отличия задаёт params в model/landmarks.js. */
import { insetPolygon } from '../../core/geometry.js';
import { blob, box, circle, domeProfile, drum, facade, facet, frame, kyrgyzFlag, lathe, pediment, prism, quad, ring, rod, sweep } from './shapes.js';
import { letters, textWidth } from './letters.js';
import { band, colonnade, loft, looks, pier, ribs, spread, walls } from './kit.js';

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
 * caps — цвет капителей, crown { h, color } — стена с гербом над портиком, field — цвет поля фронтона, flag — флаг наверху;
 * attic — высота антаблемента, gable — высота фронтона (0 — без него), pilasters — шаг лопаток, square — столбы вместо колонн.
 */
function classic(ctx) {
  const { t, b, params: p } = ctx;
  const { top, low, floor } = ctx.levels;
  const {
    front = 'S', n = 6, span = 20, out = 4, r = 0.55, s = 0, o = 0, attic = 1.6, gable = 0, pilasters = 0,
    square = false, caps = null, crown = null, flag = false, color = WHITE, field = color, cornice = 0.7, drop = 0, skirt = 0,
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
    // капители другого цвета, стена с гербом над портиком, флаг
    const stands = (x) => ctx.free(F.rect(x - r * 1.45, x + r * 1.45, out - r * 2.95, out - r * 0.05));
    if (caps && !square) for (const x of at.filter(stands)) lathe(t, F.at(x, out - r * 1.5).x, F.at(x, out - r * 1.5).y, [[r * 0.98, y1 - 0.95], [r * 1.5, y1 - 0.12], [r * 1.5, y1]], caps, 12);
    if (crown) {
      box(t, F, 0, out / 2 - 1.2, w - 1, out - 0.6, y2 + 0.39, y2 + crown.h, crown.color || color);
      box(t, F, 0, out / 2 - 1.2, w - 0.4, out, y2 + crown.h, y2 + crown.h + 0.35, color);
      ring(t, F.p(0, out - 1.42, y2 + crown.h * 0.55), F.v(1, 0, 0), [0, 1, 0], 1.05, 0.14, '#c9a24a', 16);
      blob(t, F.p(0, out - 1.45, y2 + crown.h * 0.55), [F.v(0.95, 0, 0), [0, 0.95, 0], F.v(0, 0.14, 0)], '#4f86b3', 10);
    }
    if (crown || flag) {
      const y3 = y2 + (crown ? crown.h : gable) + 0.3;
      rod(t, F.p(0, 0, y3), F.p(0, 0, y3 + 6), 0.09, '#d5d8da');
      kyrgyzFlag(t, F.move(0, 0), y3 + 5.9, 3, 1.8);
    }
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
 * signs [{ dir, text, h, s, o, y, color, plate, roof, down }] — вывеска буквами: на самой длинной стене этой стороны,
 *   на крыше (roof) или сверху вниз (down); o — вынос, если вывеска висит на объёме перед стеной,
 * checks { dirs, dark, glass, trim } — плиты в шахматном порядке
 *   с круглыми окнами, mansard { h, slope, color, step } — крутая тёмная крыша поверх этажей,
 * panels [{ dir, s, w, y0, y1, color, light, dark, rim }] — глухая стена из плит с пятнами light и щелями dark;
 *   rim — цвет рамы со скруглёнными нижними углами,
 * portals [{ dir, s, o, w, d, y0, y1, rise, color }] — щит с верхом-дугой перед фасадом: y1 — у краёв, rise — подъём дуги,
 * camels [{ dir, s, o, turn }] — лежащий верблюд на постаменте,
 * fins и bands могут быть списком: например, низ и верх фасада — разные,
 * tops [{ dir, s, o, w, h, y, color }] — купол над крышей,
 * canopies [{ dir, s, w, out, h, posts }], boxes [{ dir, s, o, w, d, y0, y1, color, up, grid }] — объёмы в сетке фасада,
 *   grid — цвет переплёта, если объём стеклянный
 */
function slabs(ctx) {
  const { t, b } = ctx;
  const { top, low, floor, floorH } = ctx.levels;
  const p = fitted(ctx);
  for (const c of [p.bands || []].flat()) {
    const { out = 0.5, h = 0.9, color = WHITE, every = 1, from = 1, to = 0 } = c;
    for (let f = from; f < b.floors - to; f += every) band(t, b.points, out, floor + f * floorH - h * 0.6, floor + f * floorH + h * 0.4, color);
  }
  for (const c of [p.fins || []].flat()) {
    const { step = 6, w = 0.6, out = 0.7, color = WHITE, dirs = DIRS, from = null, to = null } = c;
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
  if (p.checks) checks(ctx, p.checks);
  for (const c of p.portals || []) portal(ctx, c);
  for (const c of p.camels || []) camel(ctx, c);
  for (const c of p.panels || []) panel(ctx, c);
  if (p.mansard) mansard(ctx, p.mansard);
  for (const c of p.canopies || []) canopy(ctx, facade(b, c.dir), c);
  for (const c of p.boxes || []) {
    const F = facade(b, c.dir || 'S');
    const [y0, y1] = c.up ? [top + c.y0, top + c.y1] : [floor + c.y0, floor + c.y1];
    if (!c.up && c.y0 <= 0) pier(ctx, F, c.s || 0, c.o, c.w, c.d, y1, c.color);
    else box(t, F, c.s || 0, c.o, c.w, c.d, y0, y1, c.color);
    if (c.grid) {
      const o = c.o + c.d / 2;
      for (const x of spread(Math.round(c.w / 1.9) + 1, c.w - 0.14)) box(t, F, (c.s || 0) + x, o + 0.03, 0.1, 0.1, y0 + 0.02, y1 - 0.02, c.grid);
      const n = Math.max(1, Math.round((y1 - y0) / floorH));
      for (let i = 1; i < n; i++) box(t, F, c.s || 0, o + 0.02, c.w - 0.02, 0.07, y0 + ((y1 - y0) * i) / n - 0.13, y0 + ((y1 - y0) * i) / n + 0.13, c.grid);
    }
  }
  for (const c of p.tops || []) {
    const q = facade(b, c.dir || 'S').at(c.s || 0, c.o);
    lathe(t, q.x, q.y, [[c.w / 2, top - 0.1], ...domeProfile(c.w / 2, top + (c.y || 0), c.h)], c.color, 24);
  }
  for (const c of p.signs || []) sign(ctx, c);
  for (const c of p.masts || []) {
    const q = facade(b, c.dir || 'S').at(c.s || 0, c.o);
    rod(t, [q.x, top, q.y], [q.x, top + c.h, q.y], c.r || 0.25, c.color || '#c8ccd0', 6, 0.06);
  }
}

/** Фасад в шахматном порядке: тёмные плиты через одну, на светлых — круглые окна. */
function checks({ t, b, levels }, { dirs = DIRS, step = 3.6, from = 1, dark = '#23262b', glass = '#3f5564', trim = '#c9ccce' }) {
  const { floor, floorH } = levels;
  for (const F of walls(b, step * 2)) {
    if (!dirs.some((d) => looks(F, d))) continue;
    const n = Math.floor(F.L / step);
    spread(n, (n - 1) * step).forEach((s, i) => {
      for (let f = from; f < b.floors; f++) {
        const y = floor + (f + 0.5) * floorH;
        if ((i + f) % 2) {
          for (const k of [-1, 1]) box(t, F, s + k * step * 0.4, 0.06, step * 0.18, 0.16, y - floorH * 0.5, y + floorH * 0.5 - 0.02, dark);
          box(t, F, s, 0.05, step * 0.62, 0.14, y + floorH * 0.34, y + floorH * 0.5 - 0.02, dark);
        } else {
          porthole(t, F, s, 0.1, 1.32, y, trim);
          porthole(t, F, s, 0.14, 1.12, y, glass);
        }
      }
    });
  }
}

/** Круг на стене. */
function porthole(t, F, s, o, r, y, color, seg = 14) {
  const at = (i) => [s + r * Math.cos((i / seg) * 2 * Math.PI), y + r * Math.sin((i / seg) * 2 * Math.PI)];
  for (let i = 0; i < seg; i++) {
    const [a, c] = [at(i), at(i + 1)];
    facet(t, F.p(s, o, y), F.p(a[0], o, a[1]), F.p(c[0], o, c[1]), F.v(0, 1, 0), color);
  }
}

/** Высоты в params — для настоящей этажности; если её поменяли в карточке, детали сжимаются вместе с домом. */
function fitted({ params: p, mark, levels }) {
  const k = mark.patch?.height ? (levels.top - levels.floor) / mark.patch.height : 1;
  if (Math.abs(k - 1) < 0.03) return p;
  const fit = (c) => (c.up ? c : Object.fromEntries(Object.entries(c).map(([n, v]) => [n, ['y', 'y0', 'y1', 'from', 'to', 'rise'].includes(n) && v ? v * k : v])));
  const out = { ...p };
  for (const n of ['fins', 'boxes', 'panels', 'portals', 'signs']) if (p[n]) out[n] = [p[n]].flat().map(fit);
  return out;
}

/** Глухая стена из цветных плит: светлые пятна вразбивку, узкие тёмные щели, вокруг — рама со скруглёнными нижними углами. */
function panel({ t, b, levels }, { dir = 'S', s = 0, w, y0 = 4, y1, color, light, dark = null, rim = null }) {
  const F = mainWall(b, dir);
  const at = (y) => levels.floor + y;
  if (rim) {
    // внизу поле уступами уже: иначе его углы торчат из-под скругления рамы
    box(t, F, s, 0.5, w - 4, 0.96, at(y0), at(y0 + 1), color);
    box(t, F, s, 0.5, w - 1.6, 0.96, at(y0 + 1), at(y0 + 3.2), color);
    box(t, F, s, 0.5, w, 0.96, at(y0 + 3.2), at(y1), color);
  } else box(t, F, s, 0.5, w, 0.96, at(y0), at(y1), color);
  const rows = Math.max(1, Math.floor((y1 - y0 - 2) / 1.5));
  const cols = Math.floor((w - 4) / 4);
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < cols; j++) {
      if ((i * 5 + j * 3 + ((i * j) % 4)) % 7 > 2) continue;
      box(t, F, s + (j - (cols - 1) / 2) * 4, 0.99, 3.9, 0.1, at(y0 + 1 + i * 1.5), at(y0 + 2.45 + i * 1.5), light);
    }
  }
  if (dark) {
    [-0.2, 0.05, 0.3].forEach((k, i) => box(t, F, s + k * w, 1.05, 1, 0.3, at(y0 + (y1 - y0) * (i === 1 ? 0.55 : 0.3)), at(y0 + (y1 - y0) * (i === 1 ? 1 : 0.8)), dark));
  }
  if (!rim) return;
  const r = 3.2;
  const pts = [[-w / 2, y1 + 1.2], [-w / 2, y0 + r]];
  for (let i = 1; i <= 5; i++) pts.push([-w / 2 + r - r * Math.cos((i / 5) * (Math.PI / 2)), y0 + r - r * Math.sin((i / 5) * (Math.PI / 2))]);
  const all = [...pts, ...[...pts].reverse().map(([x, y]) => [-x, y])];
  sweep(t, all.map(([x, y]) => F.p(s + x, 0.9, at(y))), () => [1.8, 1.2], rim);
}

/** Щит с верхом-дугой: лицо, спинка и торец. */
function portal({ t, b, levels }, { dir = 'S', s = 0, o = 0.6, w, d = 1, y0 = 0, y1, rise = 3, color }) {
  const F = facade(b, dir);
  const n = 10;
  const at = (i) => [s + (i / n - 0.5) * w, levels.floor + y1 + rise * (1 - (i / (n / 2) - 1) ** 2)];
  const low = levels.floor + y0;
  for (let i = 0; i < n; i++) {
    const [a, c] = [at(i), at(i + 1)];
    for (const k of [-1, 1]) {
      const q = o + (k * d) / 2;
      quad(t, F.p(a[0], q, low), F.p(c[0], q, low), F.p(c[0], q, c[1]), F.p(a[0], q, a[1]), F.v(0, k, 0), color);
    }
    quad(t, F.p(a[0], o - d / 2, a[1]), F.p(c[0], o - d / 2, c[1]), F.p(c[0], o + d / 2, c[1]), F.p(a[0], o + d / 2, a[1]), F.v(0, 0, 1), color);
    quad(t, F.p(a[0], o - d / 2, low), F.p(c[0], o - d / 2, low), F.p(c[0], o + d / 2, low), F.p(a[0], o + d / 2, low), F.v(0, 0, -1), color);
  }
  for (const k of [-1, 1]) {
    const x = s + (k * w) / 2;
    quad(t, F.p(x, o - d / 2, low), F.p(x, o + d / 2, low), F.p(x, o + d / 2, levels.floor + y1), F.p(x, o - d / 2, levels.floor + y1), F.v(k, 0, 0), color);
  }
}

/** Лежащий верблюд: поджатые ноги, два горба, изогнутая шея. */
function camel(ctx, { dir = 'S', s = 0, o = 4, turn = 0, color = '#b8935c' }) {
  const { t, b } = ctx;
  const G = facade(b, dir).move(s, o, turn);
  pier(ctx, G, 0, 0, 1.6, 3.6, ctx.ground(G.x, G.y) + 0.7, '#6e3a33');
  const y = ctx.ground(G.x, G.y) + 0.7;
  const ball = (side, at, h, rx, rl, rh) => blob(t, G.p(side, at, y + h), [G.v(rx, 0, 0), G.v(0, rl, 0), G.v(0, 0, rh)], color);
  ball(0, -0.2, 0.62, 0.6, 1.25, 0.6);
  for (const at of [-0.65, 0.2]) ball(0, at, 1.2, 0.3, 0.36, 0.45);
  for (const k of [-1, 1]) for (const at of [-0.9, 0.6]) ball(k * 0.5, at, 0.22, 0.2, 0.6, 0.2);
  sweep(t, [[0.8, 0.7], [1.25, 0.75], [1.45, 1.2], [1.4, 1.75]].map(([at, h]) => G.p(0, at, y + h)), () => [0.34, 0.4], color);
  ball(0, 1.6, 1.85, 0.2, 0.42, 0.22);
}

/** Мансарда: крутые скаты поверх здания, в них — окна в домиках. */
function mansard({ t, b, levels }, { h = 3.2, slope = 1.4, color = '#3e444c', step = 5, trim = WHITE }) {
  const y0 = levels.top - 0.1;
  loft(t, b.points, [[0.7, y0 - 0.25], [0.7, y0], [-slope, y0 + h]], (k) => (k ? color : trim));
  prism(t, insetPolygon(b.points, b.points.map(() => slope)), y0 + h - 0.6, y0 + h + 0.02, color);
  for (const F of walls(b, step)) {
    const n = Math.max(1, Math.floor(F.L / step));
    for (const s of spread(n, (n - 1) * step)) {
      box(t, F, s, -0.55, 1.7, 1.5, y0 + 0.1, y0 + 2.1, trim);
      box(t, F, s, 0.22, 1.15, 0.08, y0 + 0.5, y0 + 1.8, '#41525f');
    }
  }
}

/** Самая длинная стена, которая смотрит на сторону dir; вывеска не должна висеть перед уступом. */
const mainWall = (b, dir) => walls(b).filter((F) => looks(F, dir)).sort((p, q) => q.L - p.L)[0] || facade(b, dir);

/** Вывеска: буквы на стене под карнизом (y — низ букв над полом первого этажа) или на раме над крышей. */
function sign(ctx, { dir = 'S', text, h = 1.6, s = 0, o = 0, y = null, color = '#f4f4f1', plate = null, roof = false, down = false }) {
  const { t, b, levels } = ctx;
  const F = mainWall(b, dir);
  const w = textWidth(text, h);
  if (roof) {
    const y0 = levels.top + 1.7;
    for (const x of spread(Math.max(2, Math.round(w / 4) + 1), w)) box(t, F, s + x, -1.25, 0.16, 0.16, levels.top, y0 + h * 0.8, '#7b8186', false);
    letters(t, F, text, { s, o: -1.1, y: y0, h, color, back: true });
    return;
  }
  const y0 = y === null ? levels.top - h - 1.3 : levels.floor + y;
  if (down) {
    [...text].forEach((c, i) => letters(t, F, c, { s, o: o + 0.02, y: y0 - i * h * 1.35, h, color, deep: 0.3 }));
    return;
  }
  if (plate) box(t, F, s, o + 0.2, w + h * 1.2, 0.44, y0 - h * 0.35, y0 + h * 1.35, plate);
  letters(t, F, text, { s, o: o + (plate ? 0.4 : 0.02), y: y0, h, color, deep: plate ? 0.16 : 0.3 });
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
