/**
 * Здания и памятники по фотографиям: аркады площади Ала-Тоо, Агропром, кинотеатры, угловые башни со шпилем,
 * Дом Ассамблеи, Главпочтамт, Ынтымак Ордо, Бишкек Арена, памятники Бишкек-баатыру и Курманжан Датке.
 */
import { circle, domeProfile, drum, facet, frame, blob, box, jet, kyrgyzFlag, lathe, person, prism, quad, ring, rod, arch, facade } from './shapes.js';
import { band, colonnade, extrude, foot, loft, looks, pane, pier, ribs, spread, walls } from './kit.js';
import { letters } from './letters.js';

const MARBLE = '#dcdcd8';
const GOLD = '#c9a24a';
const DARK = '#39454e';
const BRONZE = '#4d4a40';
const TAU = Math.PI * 2;

/** Арочное окно в светлой раме — плоское, потому что таких окон на здании десятки. */
function archWindow(t, F, s, o, w, y0, h, glass, trim) {
  pane(t, F, s, o, w + 0.5, y0 - 0.2, h + 0.45, trim, 6);
  pane(t, F, s, o + 0.05, w, y0, h, glass, 6);
  for (const [u, v, a, b] of [[-0.05, 0.05, 0, h - 0.1], [-w / 2, w / 2, h * 0.5, h * 0.5 + 0.1]]) {
    quad(t, F.p(s + u, o + 0.09, y0 + a), F.p(s + v, o + 0.09, y0 + a), F.p(s + v, o + 0.09, y0 + b), F.p(s + u, o + 0.09, y0 + b), F.v(0, 1, 0), trim);
  }
}

/** Флаг на крыше: древко от y0 и полотнище. */
function roofFlag(t, F, y0, h, w = 3.2) {
  rod(t, F.p(0, 0, y0 - 0.2), F.p(0, 0, y0 + h), 0.09, '#d5d8da');
  kyrgyzFlag(t, F, y0 + h - 0.15, w, w * 0.6);
}

/** Аркада вдоль стены F: устои от земли и арки между ними; у дверей устоя нет, арка остаётся. */
function arcade(ctx, F, { step = 5.6, out = 2.2, from = 0, wide = 1.25, y1, color, seg = 8 }) {
  const n = Math.max(1, Math.round((F.L - from) / step));
  const w = (F.L - from) / n;
  const open = w - wide;
  const spring = y1 - open / 2 - 1.1;
  const at = (i) => -F.L / 2 + from + i * w;
  for (let i = 0; i <= n; i++) pier(ctx, F, Math.min(F.L / 2 - wide / 2, Math.max(at(0) + wide / 2, at(i))), out - wide / 2, wide - 0.01, wide, spring - 0.4, color);
  for (let i = 0; i < n; i++) arch(ctx.t, F, at(i) + w / 2, out, w - 0.01, wide, spring - 0.4, spring, y1, open, color, { seg });
  box(ctx.t, F, from / 2, out / 2 - 0.02, F.L - from, out + 0.1, y1 + 0.01, y1 + 0.9, color);
}

/**
 * Корпус с аркадой и угловой башней под золотым куполом.
 * params: corner [x, y] — угол здания, sides — стороны с аркадой, turn — угол стен.
 */
function arcadeTower(ctx) {
  const { t, b, params: { corner, sides } } = ctx;
  const { top } = ctx.levels;
  const near = (F, k) => Math.hypot(F.at((k * F.L) / 2, 0).x - corner[0], F.at((k * F.L) / 2, 0).y - corner[1]) < 3;
  const T = 11.4; // сторона башни
  for (const F of walls(b, 20)) {
    if (!sides.some((d) => looks(F, d))) continue;
    // стены двора смотрят туда же — аркада только на улицу
    if (!near(F, 1) && !near(F, -1)) continue;
    const k = near(F, 1) ? 1 : -1;
    const G = F.move((-k * (T - 1.6)) / 2, 0, 0, F.L - T + 1.6);
    arcade(ctx, G, { y1: top - 0.6, color: MARBLE });
    if (k === ctx.params.awnings) awnings(ctx, G);
  }
  band(t, b.points, 0.35, top - 0.5, top + 0.75, MARBLE);
  const S = frame(corner[0], corner[1], ctx.params.turn);
  const F = S.move((T / 2 - 1.8) * ctx.params.inward[0], (T / 2 - 1.8) * ctx.params.inward[1]);
  const high = top + 5.4;
  const g = Math.min(...F.rect(-T / 2, T / 2, -T / 2, T / 2).map((p) => ctx.ground(p.x, p.y)));
  for (const [s, o] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    box(t, F, s * (T / 2 - 1.35), o * (T / 2 - 1.35), 2.7, 2.7, g - 0.5, high - 6, MARBLE, false);
    const q = F.move(s * (T / 2 - 1.35), o * (T / 2 - 1.35));
    ctx.solid(q.rect(-1.35, 1.35, -1.35, 1.35), g - 0.5, high);
  }
  box(t, F, 0, 0, T - 1.8, T - 1.8, g + 5.2, high - 0.6, '#5b6a73');
  for (const turn of [0, 90, 180, 270]) {
    const G = F.move(0, 0, turn).move(0, T / 2);
    arch(t, G, 0, 0, T - 5.4, 1.5, g + 5.2, top - 5, top - 0.6, T - 6.2, MARBLE);
    for (const y of [g + 5.2, high - 6]) box(t, G, 0, -0.75, T - 5.42, 1.3, y, y + 0.7, MARBLE);
    // окна под карнизом в глубокой раме
    box(t, G, 0, -1.0, T - 5.42, 0.5, high - 5.28, high - 0.02, '#7d8c94');
    for (const s of spread(4, T - 7)) box(t, G, s, -0.7, 0.25, 0.3, high - 5.28, high - 1.6, MARBLE);
  }
  for (const [s, o] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) box(t, F, s * (T / 2 - 1.35), o * (T / 2 - 1.35), 2.7, 2.7, high - 6, high, MARBLE, false);
  box(t, F, 0, 0, T + 0.2, T + 0.2, high, high + 1.1, MARBLE);
  const c = F.at(0, 0);
  drum(t, c.x, c.y, 4.5, 4.5, high + 1.08, high + 1.8, '#d2d2cd', 24);
  lathe(t, c.x, c.y, domeProfile(4.3, high + 1.78, 4.1, 0, 7), GOLD, 24);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    rod(t, [c.x + Math.cos(a) * 4.34, high + 1.8, c.y + Math.sin(a) * 4.34], [c.x + Math.cos(a) * 3.1, high + 4.75, c.y + Math.sin(a) * 3.1], 0.05, '#a78335', 4);
  }
  roofFlag(t, F, high + 5.8, 4.6);
}

/** Круглые козырьки кафе вдоль аркады. */
function awnings(ctx, F) {
  const step = 5.6;
  const n = Math.floor((F.L - 12) / step);
  for (const s of spread(n, (n - 1) * step)) {
    const y = ctx.levels.floor + 2.7;
    const P = (i) => [Math.cos((i / 6) * Math.PI) * 2.6, Math.sin((i / 6) * Math.PI) * 1.5];
    for (let i = 0; i < 6; i++) {
      const [a, c] = [P(i), P(i + 1)];
      const o = [a[0] + c[0], a[1] + c[1]];
      quad(ctx.t, F.p(s + a[0], 2.3, y + a[1]), F.p(s + c[0], 2.3, y + c[1]), F.p(s + c[0], 5.4, y + c[1]), F.p(s + a[0], 5.4, y + a[1]), F.v(o[0], 0, o[1]), '#d9dadb');
      quad(ctx.t, F.p(s + a[0] * 0.97, 2.3, y + a[1] - 0.06), F.p(s + c[0] * 0.97, 2.3, y + c[1] - 0.06), F.p(s + c[0] * 0.97, 5.4, y + c[1] - 0.06), F.p(s + a[0] * 0.97, 5.4, y + a[1] - 0.06), F.v(-o[0], 0, -o[1]), '#b8bbbd');
    }
  }
}

/** Агропром: средняя часть на высоких арках под золотым куполом, крылья уступами с тёмными щелями окон. */
function agroprom(ctx) {
  const { t, b, params: { at, deg } } = ctx;
  const { top, low } = ctx.levels;
  const F = frame(at[0], at[1], deg);
  // арки: пять проёмов на белых столбах, за ними — глубокая тень
  const step = 6.8;
  const y1 = low + 15.5;
  for (const s of spread(6, step * 5)) pier(ctx, F, s, 3.2, 1.5, 2.2, y1 - 4.8, MARBLE);
  box(t, F, 0, 1.2, step * 5, 0.3, low + 4.4, y1 - 0.02, '#2f3a41');
  for (let i = -2; i <= 2; i++) arch(t, F, i * step, 4.3, step - 0.01, 2.2, y1 - 4.8, y1 - 4, y1, step - 1.5, MARBLE, { seg: 12 });
  box(t, F, 0, 2.5, step * 5 + 1.5, 4.4, y1 + 0.01, top + 1.4, MARBLE);
  for (const y of [y1 + 1.4, y1 + 4.6]) for (const k of [-1, 1]) box(t, F, k * 13, 4.72, 8, 0.12, y, y + 1.5, DARK);
  // экран над входом
  box(t, F, 0, 4.9, 11.6, 0.5, y1 + 0.4, y1 + 5.8, '#15181c');
  box(t, F, 0, 5.16, 10.6, 0.06, y1 + 0.9, y1 + 5.3, '#7c2f33');
  const c = F.at(0, -7);
  drum(t, c.x, c.y, 6.6, 6.6, top - 0.1, top + 1.7, MARBLE, 28);
  lathe(t, c.x, c.y, domeProfile(6.4, top + 1.68, 5, 0, 7), GOLD, 28);
  roofFlag(t, frame(c.x, c.y, deg), top + 6.4, 3.6, 2.4);
  // крылья: глухие плиты и щели во всю высоту
  for (const G of walls(b, 8)) {
    ribs(ctx, G, spread(Math.max(2, Math.round(G.L / 4.4) + 1), G.L - 2.6), 2.6, 0.45, low, top + 0.6, MARBLE);
  }
  band(t, b.points, 0.6, top - 1.1, top + 0.8, '#cfd0cd');
}

/** Кинотеатр «Ала-Тоо»: вогнутый угол с пилонами во всю высоту, витражи-мозаики и буквы на крыше. */
function cinemaAlaToo(ctx) {
  const { t, b, params: { arc, deg } } = ctx;
  const { top, low, floor } = ctx.levels;
  const wall = '#ece4cf';
  const pts = arc.map(([x, y]) => ({ x, y }));
  const mid = pts[(pts.length - 1) / 2 | 0];
  // пилоны на изломах вогнутой стены и мозаика между ними
  const parts = pts.slice(1).map((q, i) => {
    const p = pts[i];
    return frame((p.x + q.x) / 2, (p.y + q.y) / 2, (Math.atan2(q.x - p.x, -(q.y - p.y)) * 180) / Math.PI, Math.hypot(q.x - p.x, q.y - p.y));
  });
  for (const F of parts) {
    if (F.L < 1.6) continue;
    box(t, F, 0, 0.1, F.L * 0.6, 0.16, floor + 3.4, floor + 5.6, '#7fa0ae');
    box(t, F, 0, 0.1, F.L * 0.6, 0.16, floor + 6.2, floor + 8.6, '#b3762f');
    for (const k of [-0.17, 0.05, 0.2]) box(t, F, k * F.L, 0.2, 0.14, 0.08, floor + 6.25, floor + 8.55, '#e8d9a8');
  }
  for (const p of pts) {
    const F = frame(p.x, p.y, deg);
    const end = p === pts[0] || p === pts.at(-1);
    box(t, F, 0, 0, end ? 1.6 : 0.7, end ? 1.6 : 0.9, low, top + (end ? 1.6 : 0.4), wall, false);
    if (end) ctx.solid(F.rect(-0.8, 0.8, -0.8, 0.8), low, top);
  }
  const M = frame(mid.x, mid.y, deg);
  box(t, M, 0, 1.2, 3, 1, floor - 0.7, floor + 2.7, '#5b2f22');
  box(t, M, 0, 1.72, 2.2, 0.08, floor - 0.6, floor + 2.3, '#c7a77a');
  box(t, M, 0, 1.3, 4.6, 0.5, floor + 3, floor + 5.4, '#1b1e22');
  const S = M.move(0, 4.2);
  letters(t, S, 'АЛА-ТОО', { y: top + 1.2, h: 1.5, color: '#e3b72c', back: true });
  letters(t, S.move(-7.6, 0.6, 14), 'КИНО', { y: top + 1.6, h: 1, color: '#c23a33', back: true });
  letters(t, S.move(7.6, 0.6, -14), 'ТЕАТРЫ', { y: top + 1.6, h: 1, color: '#c23a33', back: true });
  for (const F of walls(b, 12)) ribs(ctx, F, spread(Math.round(F.L / 4.6) + 1, F.L - 0.9), 0.8, 0.45, low, top - 0.3, wall);
  band(t, b.points, 0.5, top - 0.35, top + 0.75, '#e2d9c2');
}

/** Кинотеатр «Россия»: белая лента со скруглёнными углами над витриной, выше — уступами зал и надпись. */
function cinemaRossiya(ctx) {
  const { t, b } = ctx;
  const { top, low } = ctx.levels;
  const white = '#e6e7e6';
  const F = facade(b, 'S').move(0, 0);
  const W = F.L + 1;
  // лента нависает над входом, по краям спускается до земли круглыми плечами с отверстиями
  box(t, F, 0, 1.6, W - 7, 6, top - 1.7, top + 0.9, white);
  for (const k of [-1, 1]) {
    const c = F.at(k * (W / 2 - 3.6), 0.9);
    const y0 = foot(ctx, F, k * (W / 2 - 3.6), 0.9);
    lathe(t, c.x, c.y, [[3.7, y0], [3.7, top + 0.9], [0, top + 0.91]], white, 20);
    ctx.solid(circle(c.x, c.y, 3.7, 14), y0, top + 0.9);
    for (let i = 0; i < 5; i++) for (let j = 0; j < 3; j++) {
      const G = frame(c.x, c.y, F.deg - k * (12 + i * 16));
      blob(t, G.p(0, 3.68, y0 + 1.9 + j * 1.3 + (i % 2) * 0.6), [G.v(0.2, 0, 0), [0, 0.2, 0], G.v(0, 0.06, 0)], '#6b7075', 5);
    }
  }
  const H = F.move(0, -F.D / 2);
  box(t, H, 0, 0, F.L - 6, F.D - 13, top - 0.1, top + 3.4, '#cfd8dc');
  for (const s of spread(12, F.L - 6.4)) box(t, H, s, (F.D - 13) / 2 + 0.03, 0.14, 0.1, top + 0.8, top + 3.38, '#8d989e');
  box(t, H, 0, -2, F.L - 9, F.D - 19, top + 3.41, top + 8.2, white);
  box(t, H, 0, (F.D - 23) / 2 + 0.14, F.L - 9.4, 0.4, top + 6.7, top + 8.1, '#58c3cd');
  letters(t, H.move(0, (F.D - 24) / 2), 'РОССИЯ', { y: top + 8.7, h: 2.2, color: '#3f86c4', back: true });
  letters(t, H.move(0, (F.D - 13) / 2 + 0.1), '3D', { y: top + 1.4, h: 1.4, color: '#c23a33' });
  band(t, b.points, 0.3, top - 0.9, top + 0.75, white);
  box(t, H, 9, -4, 4, 3, top + 8.19, top + 9.8, '#9ea4a7');
}

/**
 * Угловое здание со шпилем: портики на двух улицах, над углом — ярусная башня.
 * params: at [x, y] — середина башни, deg — куда смотрит первый портик, porches [[x, y, deg, L]], style 'carved' | 'plain'.
 */
function spireCorner(ctx) {
  const { t, b, params: p } = ctx;
  const { top, low, floor, floorH } = ctx.levels;
  const carved = p.style === 'carved';
  const { stone = '#b9a487', trim = '#efece4' } = p;
  const B = frame(p.at[0], p.at[1], p.deg);
  const up = top + p.lift;
  box(t, B, 0, 0, p.block, p.block, top - 0.1, up, stone);
  box(t, B, 0, 0, p.block + 0.8, p.block + 0.8, up, up + 0.5, trim);
  for (const [x, y, deg, span] of p.porches) {
    const F = frame(x, y, deg, span);
    const n = 4;
    const places = spread(n, span - 1.6);
    if (carved) for (const s of places) {
      pier(ctx, F, s, 1.5, 1.35, 1.35, top - 2.2, stone);
      box(t, F, s, 1.5, 1.7, 1.7, top - 3.4, top - 1.9, trim);
    } else colonnade(ctx, F, places, 2, 0.62, top - 1.9, trim, { seg: 14, base: 1, foot: '#8a5648' });
    if (!carved) for (const s of places) lathe(t, F.at(s, 2).x, F.at(s, 2).y, [[0.6, top - 3.1], [0.95, top - 2], [0.95, top - 1.9]], '#6d5232', 12);
    const out = carved ? 2.5 : 3.1;
    box(t, F, 0, out / 2, span + 1, out, top - 1.89, top + 0.2, carved ? stone : trim);
    box(t, F, 0, out / 2 + 0.15, span + 1.8, out + 0.5, top + 0.21, top + 0.75, trim);
    if (carved) {
      // лепной щит над карнизом
      for (const [w, y0, y1] of [[span * 0.66, 0.76, 1.5], [span * 0.42, 1.5, 2.3], [span * 0.2, 2.3, 3.3]]) box(t, F, 0, out - 0.5, w, 0.5, top + y0, top + y1, trim);
      ring(t, F.p(0, out - 0.18, top + 2), F.v(1, 0, 0), [0, 1, 0], 0.7, 0.14, '#d8d3c6', 12);
      for (const s of [-1, 0, 1]) archWindow(t, F, (s * (span - 1.6)) / 3, 0.12, 1.7, floor + floorH * (b.floors - 2) + 0.6, floorH * 2 - 2.6, DARK, trim);
    } else {
      for (const s of [-1, 0, 1]) archWindow(t, F, (s * (span - 1.6)) / 3, 0.1, 1.5, floor + floorH * (b.floors - 1) + 0.4, floorH - 1, DARK, trim);
    }
  }
  const { x, y } = B;
  const top2 = carved ? octTower(t, B, up + 0.5, stone, trim) : roundTower(t, B, up + 0.5, trim, p.roof || '#aeb4b6', p.block);
  // шпиль с кольцом
  lathe(t, x, y, [[0.75, top2], [0.6, top2 + 1], [0.12, top2 + 11]], carved ? trim : '#c9cdcf', 8);
  ring(t, [x, top2 + 11.8, y], B.v(1, 0, 0), [0, 1, 0], 0.62, 0.1, '#8d8468', 14);
  blob(t, [x, top2 + 11.8, y], [B.v(0.3, 0, 0), [0, 0.3, 0], B.v(0, 0.12, 0)], '#8d8468', 6);
  band(t, b.points, 0.7, top - 0.3, top + 0.4, trim);
  for (const F of walls(b, 9)) {
    if (!(p.streets || []).some((d) => looks(F, d))) continue;
    const n = Math.round(F.L / 4.2);
    for (const s of spread(n, F.L - 4.2)) {
      const q = F.at(s, 1);
      if (p.porches.some(([px, py, , span]) => Math.hypot(q.x - px, q.y - py) < span / 2 + 2)) continue;
      if (carved) archWindow(t, F, s, 0.1, 1.7, floor + floorH * (b.floors - 1) + 0.2, floorH - 0.7, DARK, trim);
      else box(t, F, s, 0.08, 2, 0.2, floor + floorH * (b.floors - 1) + floorH * 0.82, floor + floorH * b.floors - 0.36, trim);
    }
    if (carved) for (const s of spread(Math.round(F.L / 1.1), F.L - 0.8)) box(t, F, s, -0.25, 0.22, 0.22, top + 0.42, top + 1.3, trim, false);
    if (carved) box(t, F, 0, -0.25, F.L - 0.4, 0.36, top + 1.31, top + 1.55, trim);
  }
  band(t, b.points, 0.2, low, floor + 0.4, '#a58f80');
}

/** Восьмигранная беседка с колоннами и резной фонарь над ней. @returns отметка под шпиль */
function octTower(t, B, y, stone, trim) {
  const { x, y: z } = B;
  const oct = (r) => circle(x, z, r, 8, Math.PI / 8);
  prism(t, oct(5), y - 0.4, y + 2.4, stone);
  prism(t, oct(5.3), y + 2.4, y + 3, '#a08a66');
  const at = y + 3;
  prism(t, oct(3), at, at + 5.4, '#c9bba2');
  for (const q of oct(4.6)) {
    const F = frame(q.x, q.y, 0);
    lathe(t, q.x, q.y, [[0.5, at], [0.4, at + 0.5], [0.36, at + 4.9], [0.55, at + 5.4]], trim, 8);
  }
  for (let i = 0; i < 8; i++) {
    const F = frame(x, z, i * 45);
    pane(t, F, 0, 2.8, 1.3, at + 0.6, 3.6, DARK);
    box(t, F, 0, 4.2, 2.6, 0.12, at, at + 1, trim);
  }
  prism(t, oct(5.1), at + 5.4, at + 6.6, trim, true);
  prism(t, oct(5.6), at + 6.6, at + 7.1, '#a08a66', true);
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * TAU;
    box(t, frame(x + Math.cos(a) * 5, z + Math.sin(a) * 5, i * 15), 0, 0, 0.7, 0.25, at + 7.1, at + 7.9, '#b49a6c');
  }
  const f = at + 7.1;
  prism(t, oct(2.3), f, f + 1.3, trim);
  prism(t, oct(1.7), f + 1.3, f + 6, trim);
  for (let i = 0; i < 8; i++) {
    const F = frame(x, z, i * 45);
    pane(t, F, 0, 1.62, 0.75, f + 1.9, 3, '#8a744a');
    // зубцы-лепестки под шпилем
    facet(t, F.p(-0.75, 1.75, f + 6), F.p(0.75, 1.75, f + 6), F.p(0, 1.95, f + 7.3), F.v(0, 1, 0), '#6d6047');
    facet(t, F.p(-0.75, 1.75, f + 6), F.p(0.75, 1.75, f + 6), F.p(0, 1.6, f + 7.3), F.v(0, -1, 0), '#6d6047');
  }
  lathe(t, x, z, [[1.75, f + 6], [0.75, f + 7.4]], trim, 8);
  return f + 7.4;
}

/** Шатровая крыша углового объёма и два открытых яруса с тонкими столбами. @returns отметка под шпиль */
function roundTower(t, B, y, trim, roof, block) {
  const { x, y: z } = B;
  const h = 2.6;
  const [a, c] = [block / 2 + 0.7, 3.3];
  for (const turn of [0, 90, 180, 270]) {
    const F = frame(x, z, B.deg + turn);
    quad(t, F.p(-a, a, y), F.p(a, a, y), F.p(c, c, y + h), F.p(-c, c, y + h), F.v(0, a, h), roof);
  }
  const at = y + h;
  const oct = (r) => circle(x, z, r, 8, Math.PI / 8);
  // два открытых яруса: столбики по восьмиграннику и широкие плоские кровли
  for (const [y0, tall, r, eave] of [[at - 0.3, 4.4, 3.2, 4.5], [at + 5.1, 2.4, 1.7, 2.6]]) {
    prism(t, oct(r + 0.35), y0, y0 + 0.7, trim);
    prism(t, oct(r * 0.62), y0 + 0.7, y0 + tall, '#8f999e');
    for (const q of circle(x, z, r - 0.1, 16, Math.PI / 16)) box(t, frame(q.x, q.y, (Math.atan2(q.y - z, q.x - x) * 180) / Math.PI), 0, 0, 0.3, 0.3, y0 + 0.7, y0 + tall, trim);
    prism(t, oct(eave), y0 + tall, y0 + tall + 0.55, trim, true);
    lathe(t, x, z, [[eave, y0 + tall + 0.56], [r * 0.6, y0 + tall + 1.4]], '#7f888b', 8);
  }
  return at + 8.8;
}

/** Дом Ассамблеи народа: персиковые стены, белые наличники, зубчатый карниз, над серединой — золотой купол. */
function assembly(ctx) {
  const { t, b } = ctx;
  const { top, low, floor, floorH } = ctx.levels;
  const white = '#f3f1ec';
  band(t, b.points, 0.45, top - 0.35, top + 0.35, white);
  band(t, b.points, 0.2, top - 1, top - 0.8, white);
  band(t, b.points, 0.14, floor + floorH - 0.25, floor + floorH + 0.1, white);
  band(t, b.points, 0.2, low, floor + 0.2, '#b97b5e');
  for (const F of walls(b, 7)) {
    const n = Math.max(2, Math.round(F.L / 4));
    spread(n, F.L - F.L / n).forEach((s) => archWindow(t, F, s, 0.1, 1.35, floor + floorH + 0.9, floorH - 2, DARK, white));
    for (const s of spread(Math.round(F.L / 1.8), F.L - 0.6)) box(t, F, s, 0.2, 0.42, 0.34, top - 0.79, top - 0.36, white);
    // уступчатый щипец над серединой каждой длинной стены
    if (F.L < 9) continue;
    const w = Math.min(F.L - 1, 14);
    box(t, F, 0, -0.35, w, 0.7, top + 0.36, top + 1.5, '#eecfae');
    box(t, F, 0, -0.35, w * 0.55, 0.7, top + 1.5, top + 2.4, '#eecfae');
    box(t, F, 0, -0.32, w * 0.57, 0.86, top + 2.4, top + 2.65, white);
    for (const k of [-1, 1]) box(t, F, k * (w / 2 - 0.5), -0.33, 1, 0.8, top + 1.5, top + 2.1, white);
  }
  const { x, y } = b.rect;
  const F = frame(x, y, 90 + b.rect.angle);
  drum(t, x, y, 4.6, 4.6, top - 0.1, top + 2.6, '#eecfae', 24);
  drum(t, x, y, 4.9, 4.9, top + 2.6, top + 3, white, 24);
  lathe(t, x, y, domeProfile(4.4, top + 2.98, 4, 0, 7), GOLD, 24);
  roofFlag(t, F, top + 6.8, 5, 3);
}

/** Главпочтамт: корпус связи в узких щелях окон над низкими этажами, на площади — чаша фонтана. */
function glavpochtamt(ctx) {
  const { t, b, params: { slab, fountain } } = ctx;
  const { top, low } = ctx.levels;
  const [x, y, w, d, deg, h] = slab;
  const F = frame(x, y, deg);
  const conc = '#b9b6ac';
  box(t, F, 0, 0, w - 1.2, d - 1.2, top - 0.1, top + h - 0.6, '#2f373d');
  for (const turn of [0, 90, 180, 270]) {
    const L = turn % 180 ? d : w;
    const G = F.move(0, 0, turn).move(0, (turn % 180 ? w : d) / 2);
    const n = Math.round(L / 5);
    // глухие плиты, между ними — двойные щели окон
    for (const s of spread(n, L - L / n)) for (const k of [-1, 1]) box(t, G, s + k * 1.15, -0.35, 1.7, 0.7, top + 1.2, top + h, conc);
    for (const yy of [1.9, 4.9, 7.9, 10.9, 13.9]) if (yy < h - 1) box(t, G, 0, -0.56, L - 1.3, 0.1, top + yy, top + yy + 0.9, '#8a8980');
    box(t, G, 0, -0.3, L + 0.4, 0.9, top + 0.02, top + 1.19, conc);
    box(t, G, 0, -0.3, L, 0.72, top + h, top + h + 0.8, conc);
  }
  // пояс с орнаментом над первым этажом
  band(t, b.points, 1.1, top - 2.2, top + 0.7, conc);
  for (const G of walls(b, 10)) {
    for (const s of spread(Math.round(G.L / 2.2), G.L - 2)) box(t, G, s, 1.14, 0.9, 0.12, top - 1.4, top - 0.5, '#d2cfc6');
    ribs(ctx, G, spread(Math.round(G.L / 6) + 1, G.L - 1), 0.8, 0.5, low, top - 2.21, conc);
  }
  letters(t, F.move(w / 2 - 9, d / 2 + 0.7), 'ПОЧТАМТ', { y: top + 1.4, h: 1.2, color: '#f2f2ee', back: true });
  const [fx, fy] = fountain;
  const g = ctx.ground(fx, fy);
  lathe(t, fx, fy, [[9, g - 0.5], [9, g + 0.55], [8.3, g + 0.55], [8.3, g + 0.3], [0, g + 0.31]], (k) => (k > 2 ? '#7fa9bd' : '#a9a69d'), 28);
  lathe(t, fx, fy, [[2.3, g + 0.3], [2.5, g + 1.1], [3.4, g + 1.2], [3.4, g + 2.2], [0, g + 2.21]], '#c2bfb5', 20);
  ctx.solid(circle(fx, fy, 9, 20), g - 0.5, g + 0.55);
  ctx.solid(circle(fx, fy, 3.2, 12), g - 0.5, g + 2.2);
  for (let i = 0; i < 6; i++) jet(t, fx + Math.cos((i / 6) * TAU) * 5.6, fy + Math.sin((i / 6) * TAU) * 5.6, g + 0.3, 1.8);
}

/** Ынтымак Ордо: каменные крылья под широким карнизом, в середине — синяя стеклянная башня с гербом и куполом. */
function yntymak(ctx) {
  const { t, b, params: { front, back } } = ctx;
  const { top, low, floor, floorH } = ctx.levels;
  const stone = '#dcdddb';
  const blue = '#2c4f86';
  loft(t, b.points, [[-0.02, top - 0.4], [1.9, top + 0.4], [2.3, top + 3.6], [-1.5, top + 3.6], [-1.5, top + 0.3]], stone);
  // решётчатый фриз и лента окон под карнизом
  band(t, b.points, 0.22, floor + floorH * (b.floors - 1) - 0.2, top - 1.5, '#38598c');
  band(t, b.points, 0.45, top - 1.49, top - 0.6, '#b9bec4');
  for (const F of walls(b, 8)) ribs(ctx, F, spread(Math.round(F.L / 6) + 1, F.L - 4.4), 4.4, 0.35, low, floor + floorH * (b.floors - 1) - 0.21, stone);
  const [fx, fy, deg, W] = front;
  const F = frame(fx, fy, deg);
  const D = Math.hypot(back[0] - fx, back[1] - fy);
  const high = top + 14;
  const C = F.move(0, -D / 2);
  box(t, C, 0, 0, W, D - 3, top - 0.2, high, blue);
  // стекло вестибюля: от козырька до карниза крыльев
  box(t, F, 0, 0.4, W * 0.62, 1, floor + 4.6, top + 0.5, blue);
  for (const [G, o] of [[F, -1.4], [F.move(0, -D, 180), -1.4]]) {
    const E = G.move(0, o);
    for (const s of spread(13, W - 1.4)) box(t, E, s, 0.06, 0.12, 0.16, top + 3.7, high - 0.02, '#8fb0d6');
    for (let y = top + 4; y < high; y += 3.3) box(t, E, 0, 0.05, W - 0.2, 0.14, y, y + 0.22, '#1f3b68');
    // каменный щипец с прорезью под купол
    for (const k of [-1, 1]) {
      box(t, E, k * (W / 2 - 1.2), 0.3, 5.4, 2.6, high - 3.6, high + 0.6, stone);
      const P = (s, h, oo) => E.p(k * s, oo, high + h);
      const edge = [[W / 2 + 1.5, 0.6], [W / 2 + 1.5, 3.2], [W * 0.34, 5.8], [1.3, 13], [1.3, 7], [W * 0.27, 0.6]];
      for (const [oo, dir] of [[1.7, 1], [-0.6, -1]]) for (let i = 1; i + 1 < edge.length; i++) facet(t, P(...edge[0], oo), P(...edge[i], oo), P(...edge[i + 1], oo), E.v(0, dir, 0), stone);
      edge.forEach((e, i) => {
        const n = edge[(i + 1) % edge.length];
        quad(t, P(...e, 1.7), P(...n, 1.7), P(...n, -0.6), P(...e, -0.6), E.v(k * (n[1] - e[1]), 0, e[0] - n[0]), stone);
      });
      // решётка «кереге» — полоса, которая уходит в стороны над крыльями
      box(t, E, k * W * 0.2, 0.3, 2.2, 0.2, top + 3.7, high - 4, '#c9d6e6');
      for (let y = top + 4; y < high - 5; y += 1.5) for (const d of [-1, 1]) rod(t, E.p(k * W * 0.2 - d * 0.9, 0.46, y), E.p(k * W * 0.2 + d * 0.9, 0.46, y + 1.5), 0.07, '#5f7fae', 3);
    }
    // герб
    const c = [E.p(0, 0.5, high - 1.2), E.v(1, 0, 0)];
    ring(t, c[0], c[1], [0, 1, 0], 3, 0.24, GOLD, 24);
    blob(t, c[0], [E.v(2.8, 0, 0), [0, 2.8, 0], E.v(0, 0.2, 0)], '#4f83bb', 14);
    blob(t, E.p(0, 0.72, high - 0.8), [E.v(1.3, 0, 0), [0, 1.3, 0], E.v(0, 0.12, 0)], '#e2c263', 10);
    // клин стекла между половинами щипца
    facet(t, E.p(-W * 0.27, 0.2, high), E.p(W * 0.27, 0.2, high), E.p(0, 0.2, high + 10.6), E.v(0, 1, 0), blue);
  }
  box(t, C, 0, 0, 13, D - 8, high, high + 6.4, stone);
  const c = C.at(0, 0);
  drum(t, c.x, c.y, 6, 6, high + 6.38, high + 10, '#3d5f93', 24);
  lathe(t, c.x, c.y, domeProfile(6.2, high + 10, 5.2, 0, 7), (k, i) => (i % 4 ? '#3a5e95' : '#c9d6e6'), 24);
  roofFlag(t, C, high + 15, 5);
  // козырёк и столбы входа
  box(t, F, 0, 3.2, 15, 6.4, floor + 3.6, floor + 4.6, '#3b4046');
  for (const k of [-1, 1]) pier(ctx, F, k * 6.6, 5.6, 1, 1, floor + 3.6, '#3b4046');
}

/** Бишкек Арена: чаша на стилобате, красные трибуны в два яруса, белая кровля кольцом и решётка «кереге» снаружи. */
function arena(ctx) {
  const { t, mark, params: { field } } = ctx;
  const { x, y } = mark;
  const N = 48;
  const deck = Math.max(...circle(x, y, 139, 24).map((p) => ctx.ground(p.x, p.y))) + 0.12;
  const low = Math.min(...circle(x, y, 139, 24).map((p) => ctx.ground(p.x, p.y))) - 1;
  const A = (i) => ((i - 0.5) / N) * TAU;
  const P = (r, i, h) => [x + r * Math.cos(A(i)), h, y + r * Math.sin(A(i))];
  const out = (i, h = 0) => [Math.cos(A(i + 0.5)), h, Math.sin(A(i + 0.5))];
  const wave = (i) => Math.cos(2 * A(i) - (Math.PI / 90) * field) * 2.6; // края кровли выше у длинных трибун
  const piece = (i, r0, r1) => [[r0, i], [r1, i], [r1, i + 1], [r0, i + 1]].map(([r, k]) => ({ x: x + r * Math.cos(A(k)), y: y + r * Math.sin(A(k)) }));
  lathe(t, x, y, [[139, low], [139, deck], [61, deck]], (k) => (k ? '#bdbab2' : '#a7a49c'), N);
  // поле
  const F = frame(x, y, field);
  for (let i = 0; i < 10; i++) quad(t, ...[[-34, i], [34, i], [34, i + 1], [-34, i + 1]].map(([s, k]) => F.p(s, -52.5 + k * 10.5, deck + 0.05)), [0, 1, 0], i % 2 ? '#5d9a4c' : '#549044');
  quad(t, ...[[-44, -61], [44, -61], [44, 61], [-44, 61]].map(([s, o]) => F.p(s * 0.99, o * 0.7, deck + 0.02)), [0, 1, 0], '#8f9c86');
  for (const [s, o, w, d] of [[0, 0, 68, 0.16], [-34, 0, 0.16, 105], [34, 0, 0.16, 105], [0, 52.4, 68, 0.16], [0, -52.4, 68, 0.16]]) {
    quad(t, ...[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, c]) => F.p(s + (a * w) / 2, o + (c * d) / 2, deck + 0.08)), [0, 1, 0], '#eef2ea');
  }
  ctx.solid(circle(x, y, 139, N, TAU / N / 2), low, deck);
  const tier = (i, r0, r1, y0, y1, rows) => {
    for (let k = 0; k < rows; k++) {
      const [a, c] = [r0 + ((r1 - r0) * k) / rows, r0 + ((r1 - r0) * (k + 1)) / rows];
      const [h0, h1] = [y0 + ((y1 - y0) * k) / rows, y0 + ((y1 - y0) * (k + 1)) / rows];
      const red = i % 6 === 3 ? '#a9554c' : k % 2 ? '#c4574c' : '#b34439';
      quad(t, P(a, i, h0), P(a, i + 1, h0), P(a, i + 1, h1), P(a, i, h1), out(i).map((v) => -v), '#8d6a62');
      quad(t, P(a, i, h1), P(a, i + 1, h1), P(c, i + 1, h1), P(c, i, h1), [0, 1, 0], red);
    }
  };
  for (let i = 0; i < N; i++) {
    const gate = i % (N / 4) === 0;
    const h = deck + 38;
    const [w0, w1] = [wave(i), wave(i + 1)];
    if (gate) {
      // проход на поле: стены по бокам, трибуна над ним
      for (const k of [i, i + 1]) quad(t, P(64, k, deck), P(111, k, deck), P(111, k, deck + 15), P(64, k, deck + 1), [-Math.sin(A(k)) * (k === i ? 1 : -1), 0, Math.cos(A(k)) * (k === i ? 1 : -1)], '#8f8a83');
      quad(t, P(88, i, deck + 7), P(88, i + 1, deck + 7), P(111, i + 1, deck + 7), P(111, i, deck + 7), [0, -1, 0], '#6f6a64');
    } else {
      tier(i, 64, 90, deck + 1.2, deck + 12.5, 6);
      quad(t, P(64, i, deck), P(64, i + 1, deck), P(64, i + 1, deck + 1.2), P(64, i, deck + 1.2), out(i).map((v) => -v), '#c23a30');
      for (const [r0, r1, top] of [[64, 72.7, 3.1], [72.7, 81.4, 6.9], [81.4, 111, 12.5]]) ctx.solid(piece(i, r0, r1), low, deck + top);
    }
    tier(i, 88, 110, deck + 17, deck + 33, 6);
    quad(t, P(88, i, deck + 13.4), P(88, i + 1, deck + 13.4), P(88, i + 1, deck + 17), P(88, i, deck + 17), out(i).map((v) => -v), '#c23a30');
    quad(t, P(88, i, deck + 13.4), P(88, i + 1, deck + 13.4), P(110, i + 1, deck + 13.4), P(110, i, deck + 13.4), [0, -1, 0], '#77706a');
    // наружная стена под решёткой
    const y0 = gate ? deck + 7 : deck;
    quad(t, P(111, i, y0), P(111, i + 1, y0), P(116, i + 1, h - 1 + w1), P(116, i, h - 1 + w0), out(i, -0.1), i % 2 ? '#8494a0' : '#7b8b97');
    quad(t, P(110, i, deck + 17), P(110, i + 1, deck + 17), P(115.4, i + 1, h + w1), P(115.4, i, h + w0), out(i).map((v) => -v), '#d9d4cb');
    // ромбы решётки: два слоя перекладин навстречу
    const rows = 5;
    for (let k = 0; k < rows; k++) {
      const R = (j, lift) => {
        const f = Math.min(1, Math.max(0, j / rows));
        return [112.2 + f * 5.6 + lift, deck + 1 + f * 37];
      };
      for (const s of [0, 1]) {
        const lift = s * 0.25;
        const [[ra, ha], [rb, hb]] = [R(k, lift), R(k + 1, lift)];
        if (gate && ha < deck + 7) continue;
        const [ia, ib] = s ? [i + 1, i] : [i, i + 1];
        const [wa, wb] = [wave(ia) * (k / rows), wave(ib) * ((k + 1) / rows)];
        const v = 0.055;
        quad(t, P(ra, ia - v, ha + wa), P(ra, ia + v, ha + wa), P(rb, ib + v, hb + wb), P(rb, ib - v, hb + wb), out(i), '#f0f0ec');
      }
    }
    // кровля: белое кольцо, снизу светлее, по внутреннему краю ферма
    quad(t, P(119, i, h + 1 + w0), P(119, i + 1, h + 1 + w1), P(98, i + 1, h + 6 + w1), P(98, i, h + 6 + w0), [0, 1, 0], '#eceeed');
    quad(t, P(98, i, h + 6 + w0), P(98, i + 1, h + 6 + w1), P(76, i + 1, h + 7 + w1 * 0.4), P(76, i, h + 7 + w0 * 0.4), [0, 1, 0], '#e2e6e7');
    quad(t, P(119, i, h + 0.4 + w0), P(119, i + 1, h + 0.4 + w1), P(76, i + 1, h + 4.6 + w1 * 0.4), P(76, i, h + 4.6 + w0 * 0.4), [0, -1, 0], '#cfd3d4');
    quad(t, P(76, i, h + 4.6 + w0 * 0.4), P(76, i + 1, h + 4.6 + w1 * 0.4), P(76, i + 1, h + 7 + w1 * 0.4), P(76, i, h + 7 + w0 * 0.4), out(i).map((v) => -v), '#b43a33');
    quad(t, P(119, i, h + 0.4 + w0), P(119, i + 1, h + 0.4 + w1), P(119, i + 1, h + 1 + w1), P(119, i, h + 1 + w0), out(i), '#f4f5f4');
  }
  // лестницы на стилобат там, где земля ниже
  for (const deg of [-90, 0, 90, 180]) {
    const S = frame(x, y, deg).move(0, 137.4);
    const g = (o) => ctx.ground(S.at(0, o).x, S.at(0, o).y);
    const n = Math.ceil((deck - g(12)) / 0.17);
    if (n < 2) continue;
    const L = n * 0.32;
    for (let i = 0; i < n; i += 1) {
      const depth = 1.6 + L - i * 0.32;
      const y1 = deck - 0.02 - (n - 1 - i) * ((deck - g(L)) / n);
      ctx.solid(S.rect(-9, 9, 0, depth), low, y1);
      if (i % 2) quad(t, S.p(-9, depth, y1 - 0.34), S.p(9, depth, y1 - 0.34), S.p(9, depth, y1), S.p(-9, depth, y1), S.v(0, 1, 0), '#a9a69e');
      if (i % 2) quad(t, S.p(-9, depth, y1), S.p(9, depth, y1), S.p(9, depth - 0.64, y1), S.p(-9, depth - 0.64, y1), [0, 1, 0], '#c6c3bb');
    }
    for (const k of [-1, 1]) extrude(t, S, k * 9.3, 0.6, [[0, low], [1.6 + L, low], [1.6 + L, g(L) + 0.3], [1.4, deck + 0.5], [0, deck + 0.5]], '#b3b0a8');
  }
}

/** Бишкек-баатыр: бронзовая фигура перед белым каменным диском с рельефом букв и птицами. */
function baatyr(ctx) {
  const { t, mark } = ctx;
  const F = frame(mark.x, mark.y, mark.angle);
  const g = Math.max(...F.rect(-8, 8, -5, 5).map((p) => ctx.ground(p.x, p.y)));
  const low = g - 2.5;
  for (const [w, d, h] of [[17, 10, 0.18], [14.5, 8, 0.36]]) box(t, F, 0, 0, w, d, low, g + h, '#a8988b', false);
  ctx.solid(F.rect(-8.5, 8.5, -5, 5), low, g + 0.18);
  ctx.solid(F.rect(-7.2, 7.2, -4, 4), low, g + 0.36);
  extrude(t, F, 0, 1.6, [[-3, g + 0.35], [2.6, g + 0.35], [-0.4, g + 2.2], [-3, g + 2.6]], '#c9c2b9');
  for (const k of [-1, 1]) facet(t, F.p(k * 0.8, -1.5, g + 2.4), F.p(k * 6.2, -1.5, g + 0.36), F.p(k * 0.8, 1.8, g + 0.36), F.v(k, 0.7, 1), '#d5d0c8');
  // диск
  const c = F.move(0, -1.9);
  const R = 5.2;
  const cy = g + 1.3 + R;
  const n = 40;
  const D = (i, o) => c.p(Math.cos((i / n) * TAU) * R, o, cy + Math.sin((i / n) * TAU) * R);
  for (let i = 0; i < n; i++) {
    for (const [o, dir] of [[0.35, 1], [-0.35, -1]]) facet(t, c.p(0, o, cy), D(i, o), D(i + 1, o), c.v(0, dir, 0), i % 2 ? '#e4e5e4' : '#dbdddc');
    quad(t, D(i, 0.35), D(i + 1, 0.35), D(i + 1, -0.35), D(i, -0.35), c.v(Math.cos(((i + 0.5) / n) * TAU), 0, Math.sin(((i + 0.5) / n) * TAU)), '#c7c9c8');
  }
  ctx.solid(c.rect(-R * 0.8, R * 0.8, -0.35, 0.35), low, cy + R);
  // каменные «буквы»: ряды выступающих брусков
  for (let j = 0; j < 8; j++) for (let i = 0; i < 9; i++) {
    const [s, h] = [-2.6 + i * 0.78 + (j % 2) * 0.3, 2.9 - j * 0.62];
    if (Math.hypot(s, h) > R - 0.9 || (i * 5 + j * 3) % 7 === 0) continue;
    box(t, c, s, 0.45, 0.5, 0.22, cy + h, cy + h + ((i + j) % 3 ? 0.16 : 0.4), '#b9bcbd');
  }
  for (const [s, h] of [[0.4, 4.4], [1.6, 3.9], [2.5, 4.1], [3.3, 3.5], [3.9, 3.9]]) for (const k of [-1, 1]) facet(t, c.p(s, 0.7, cy + h), c.p(s + k * 0.6, 0.6, cy + h + 0.32), c.p(s + k * 0.12, 0.6, cy + h - 0.12), c.v(0, 1, 0.4), BRONZE);
  const S = F.move(-1.6, 1.5);
  box(t, S, 0, 0, 2.5, 2.2, g + 0.2, g + 2.7, '#ab9484', false);
  ctx.solid(S.rect(-1.25, 1.25, -1.1, 1.1), low, g + 2.7);
  person(t, S, g + 2.68, 5, BRONZE, {});
  letters(t, S.move(0, 1.1), 'БИШКЕК', { o: 0.02, y: g + 1.8, h: 0.28, deep: 0.05, color: '#e6e1d8' });
  // щит и шлем у подножия
  const Q = F.move(5.2, 1.8);
  blob(t, Q.p(0, 0, g + 1.15), [Q.v(0.85, 0, 0), [0, 0.85, 0], Q.v(0, 0.16, 0)], '#6d655a', 12);
  blob(t, Q.p(0.9, -0.6, g + 0.8), [Q.v(0.5, 0, 0), [0, 0.6, 0], Q.v(0, 0.5, 0)], BRONZE, 8);
}

/** Курманжан Датка: каменная фигура перед полукруглой колоннадой с изломом-юртой посередине. */
function datka(ctx) {
  const { t, mark } = ctx;
  const F = frame(mark.x, mark.y, mark.angle);
  const g = Math.max(...circle(F.x, F.y, 9, 8).map((p) => ctx.ground(p.x, p.y)));
  const low = g - 2;
  const pink = '#b08578';
  const conc = '#b4b1a8';
  drum(t, F.x, F.y, 11, 11, low, g + 0.12, '#c6beb2', 32);
  ctx.solid(circle(F.x, F.y, 11, 24), low, g + 0.12);
  const O = (a, r, h) => F.p(Math.sin(a) * r, -Math.cos(a) * r, h);
  const M = 13;
  const at = (i) => ((i / (M - 1)) * 2 - 1) * 1.7;
  // скамьи-ступени по дуге
  for (let i = 0; i + 1 < M * 2; i++) {
    const [a, c] = [at(i / 2), at((i + 1) / 2)];
    for (const [r0, r1, y0, y1] of [[8.2, 9.2, g + 0.1, g + 0.5], [9.2, 10.4, g + 0.1, g + 1]]) {
      const n = F.v(Math.sin((a + c) / 2), 0, Math.cos((a + c) / 2) * -1);
      quad(t, O(a, r1, y1), O(c, r1, y1), O(c, r0, y1), O(a, r0, y1), [0, 1, 0], pink);
      quad(t, O(a, r0, y0), O(c, r0, y0), O(c, r0, y1), O(a, r0, y1), n.map((v) => -v), '#a27a6e');
      quad(t, O(a, r1, y0), O(c, r1, y0), O(c, r1, y1), O(a, r1, y1), n, '#a27a6e');
      ctx.solid([O(a, r0, 0), O(c, r0, 0), O(c, r1, 0), O(a, r1, 0)].map((p) => ({ x: p[0], y: p[2] })), low, y1);
    }
  }
  // столбы и двойная балка; над серединой балка поднимается углом
  const h = 6.6;
  const col = [-1.55, -1.1, -0.65, -0.26, 0.26, 0.65, 1.1, 1.55];
  for (const a of col) {
    const p = O(a, 9.8, 0);
    lathe(t, p[0], p[2], [[0.36, low], [0.36, g + 2.2], [0.24, g + 2.9], [0.42, g + 3.4], [0.3, g + 4], [0.34, g + h - 0.7], [0.62, g + h]], conc, 8);
    ctx.solid(circle(p[0], p[2], 0.45, 8), low, g + h);
  }
  const line = [-1.7, -1.35, -1, -0.65, -0.3, -0.26, -0.13, 0.13, 0.26, 0.3, 0.65, 1, 1.35, 1.7];
  const rise = (a) => (Math.abs(a) < 0.2 ? 3.4 : Math.abs(a) < 0.28 ? 1.4 : 0);
  for (let i = 0; i + 1 < line.length; i++) {
    const [a, c] = [line[i], line[i + 1]];
    for (const [r, y0] of [[9.4, h], [10.2, h]]) {
      const [ya, yc] = [g + y0 + rise(a), g + y0 + rise(c)];
      const q = [[r - 0.28, 0], [r + 0.28, 0], [r + 0.28, 0.62], [r - 0.28, 0.62]];
      const n = O((a + c) / 2, 1, 0).map((v, k) => v - [F.x, 0, F.y][k]);
      const sides = [[0, -1, 0], n, [0, 1, 0], n.map((v) => -v)];
      q.forEach(([ra, da], k) => {
        const [rb, db] = q[(k + 1) % 4];
        quad(t, O(a, ra, ya + da), O(c, ra, yc + da), O(c, rb, yc + db), O(a, rb, ya + db), sides[k], conc);
      });
    }
  }
  const S = F.move(0, -5.6);
  box(t, S, 0, 0, 2.6, 2.4, g + 0.1, g + 0.5, '#6f716f', false);
  box(t, S, 0, 0, 1.9, 1.7, g + 0.5, g + 3, '#7c7f7d', false);
  box(t, S, 0, 0, 2.05, 1.85, g + 3, g + 3.2, '#8a8d8b');
  ctx.solid(S.rect(-1.3, 1.3, -1.2, 1.2), low, g + 3.2);
  person(t, S, g + 3.18, 3.6, '#a9a8a2', { hat: true });
  // цветник перед памятником
  const Q = F.at(3, 3.5);
  lathe(t, Q.x, Q.y, [[2.8, g + 0.1], [2.7, g + 0.34], [1.7, g + 0.36], [0, g + 0.4]], (k) => (k === 1 ? '#d9b52e' : k ? '#6b2f3a' : '#7d7a55'), 16);
}


export const CIVIC = { arcadeTower, agroprom, cinemaAlaToo, cinemaRossiya, spireCorner, assembly, glavpochtamt, yntymak, arena, baatyr, datka };
