/** Мечети и храмы: купола, полукупола, минареты, колокольни. */
import { arch, box, circle, crescent, cross3, domeProfile, drum, facade, lathe, quad, slab, sweep } from './shapes.js';
import { DOOR, archWindow, band, foot, looks, pane, spread, walls } from './kit.js';

const WALL = '#e3dac8'; // светлый известняк
const LEAD = '#8b9aa3';
const GOLD = '#d8b04a';
const GLASS = '#39454d';

/** Купол на барабане с окнами: r — радиус, y0 — низ барабана, hd — высота барабана, h — высота купола. */
function domed(t, x, y, r, y0, hd, h, { wall = WALL, roof = LEAD, windows = 0, seg = 24, tip = 0, n = 8 } = {}) {
  if (seg < 11) lathe(t, x, y, [[r * 1.08, y0], [r * 1.08, y0 + hd]], wall, seg);
  else lathe(t, x, y, [[r * 1.02, y0], [r * 1.02, y0 + hd - 0.3], [r * 1.08, y0 + hd - 0.3], [r * 1.08, y0 + hd]], wall, seg);
  lathe(t, x, y, [[r * 1.08, y0 + hd], ...domeProfile(r, y0 + hd + 0.02, h, tip, n)], roof, seg);
  for (let i = 0; i < windows; i++) {
    const a = ((i + 0.5) / windows) * 360;
    const c = (a * Math.PI) / 180;
    pane(t, slab(x + Math.cos(c) * r * 1.02, y + Math.sin(c) * r * 1.02, a), 0, 0.04, r * 0.14, y0 + hd * 0.18, hd * 0.6, GLASS);
  }
}

/** Турецкий минарет: гранёный ствол, balconies — высоты балконов, свинцовый конус, полумесяц. */
function minaret(ctx, F, s, o, r, top, balconies, { wall = WALL, roof = LEAD, base = 11 } = {}) {
  const { t } = ctx;
  const p = F.at(s, o);
  const y0 = foot(ctx, F, s, o);
  const w = r * 2.7;
  box(t, F, s, o, w, w, y0, y0 + base, wall);
  ctx.solid(F.rect(s - w / 2, s + w / 2, o - w / 2, o + w / 2), y0, y0 + base);
  const cone = top - r * 4.2;
  const prof = [[w * 0.62, y0 + base], [r * 0.95, y0 + base + 6]];
  balconies.forEach((h, i) => {
    const q = r * (1 - 0.1 * i);
    prof.push([q, h - 1.1], [q * 1.7, h], [q * 1.7, h + 1.05], [q * 1.55, h + 1.05], [q * 1.55, h + 0.1], [q * 0.9, h + 0.1]);
  });
  prof.push([r * 0.72, cone]);
  lathe(t, p.x, p.y, prof, wall, 8);
  lathe(t, p.x, p.y, [[r * 0.95, cone], [0, top - 1.6]], roof, 8);
  crescent(t, p.x, p.y, top - 1.8, 0.65);
}

/** Центральная мечеть имени Имама Сарахси: каскад куполов над залом, двор с галереей, четыре минарета. */
function sarakhsi(ctx) {
  const { t, b } = ctx;
  const { top, low } = ctx.levels;
  const F = facade(b, -29); // к двору и улице
  const g = ctx.ground(b.x, b.y);
  const YARD = 44.6; // глубина двора: по контуру карты
  // места куполов и минаретов сняты с частей здания на карте
  const H = F.move(0.8, -71.6);
  band(t, b.points, 0.5, top - 0.35, top + 0.2, WALL);
  // зал: уступы под куполами
  box(t, H, 0, 0, 47, 47, top - 0.1, g + 18, WALL, false);
  box(t, H, 0, 0, 47.8, 47.8, g + 18, g + 18.45, WALL);
  box(t, H, 0, 0, 30, 30, g + 18.4, g + 23, WALL, false);
  box(t, H, 0, 0, 30.8, 30.8, g + 23, g + 23.4, WALL);
  domed(t, H.x, H.y, 12.3, g + 23.35, 3.8, 10, { windows: 24, seg: 28, n: 8 });
  crescent(t, H.x, H.y, g + 37, 1);
  for (const k of [0, 90, 180, 270]) {
    // полукупол с каждой стороны: половина уходит в стену, снаружи видна четверть шара
    const S = H.move(0, 0, k);
    const p = S.at(0, 14.2);
    lathe(t, p.x, p.y, [[9.2, g + 18.4], [9.2, g + 20], ...domeProfile(9, g + 20.02, 6, 0, 5)], (i) => (i ? LEAD : WALL), 18);
    for (const s of spread(7, 36)) pane(t, S, s, 23.53, 1.8, top + 1.2, 4.4, GLASS);
    const q = S.at(17.6, 17.6);
    domed(t, q.x, q.y, 4.4, g + 18.4, 1.3, 3.6, { seg: 12, n: 4 });
    const w = S.at(13.6, 13.6);
    drum(t, w.x, w.y, 1.5, 1.4, g + 23.35, g + 26.8, WALL, 8);
    lathe(t, w.x, w.y, domeProfile(1.5, g + 26.82, 1.6, 0, 3), LEAD, 8);
  }
  // малые купола галереи вокруг двора
  const at = [];
  for (const s of spread(7, 43.3)) at.push([s - 0.8, -4], [s - 0.8, -YARD - 0.3]);
  for (const o of [-10.9, -17.7, -24.6, -31.4, -38]) at.push([20.8, o], [-22.5, o]);
  for (const [s, o] of at) {
    const p = F.at(s, o);
    domed(t, p.x, p.y, 2.95, top + 0.05, 0.8, 2.2, { seg: 8, n: 2 });
  }
  box(t, F, -0.8, -YARD / 2 + 1.5, 33, 27, top + 0.04, top + 0.1, '#cfcac0', false); // мощёный двор
  // портал входа и простенки галереи
  for (const s of spread(8, 47)) if (Math.abs(s) > 6) box(t, F, s, 0.32, 0.9, 0.7, low, top - 0.36, WALL);
  for (const k of [-1, 1]) box(t, F, k * 4.4, 0.75, 1.9, 1.56, low, top + 2.6, WALL);
  arch(t, F, 0, 1.5, 6.88, 1.5, top - 3.4, top - 1.6, top + 2.58, 6, WALL);
  for (const [s, o] of [[26.1, -48.9], [-25.8, -50.8], [26.6, -95.5], [-25.9, -92.3]]) minaret(ctx, F, s, o, 1.85, g + 68, [g + 31, g + 41.5, g + 50.5]);
}

/** Главка-луковица на барабане с крестом. */
function onion(t, F, s, o, r, y0, hd, wall, roof, crossH = 2) {
  const p = F.at(s, o);
  lathe(t, p.x, p.y, [[r * 0.72, y0], [r * 0.72, y0 + hd], [r * 0.85, y0 + hd], [r * 0.85, y0 + hd + 0.25], [r * 0.7, y0 + hd + 0.25]], wall, 12);
  const h = r * 2.5;
  lathe(t, p.x, p.y, [
    [r * 0.7, y0 + hd + 0.25], [r * 0.98, y0 + hd + h * 0.2], [r, y0 + hd + h * 0.32], [r * 0.82, y0 + hd + h * 0.52],
    [r * 0.4, y0 + hd + h * 0.74], [r * 0.12, y0 + hd + h * 0.92], [0.05, y0 + hd + h],
  ], roof, 14);
  cross3(t, F.move(s, o), y0 + hd + h - 0.1, crossH, GOLD);
}

/** Шатёр: пирамида n граней. */
export function tent(t, x, y, r, y0, h, color, n = 8, a0 = Math.PI / 8) {
  const pts = circle(x, y, r, n, a0);
  pts.forEach((p, i) => {
    const q = pts[(i + 1) % n];
    quad(t, [p.x, y0, p.y], [q.x, y0, q.y], [x, y0 + h, y], [x, y0 + h, y], [(p.x + q.x) / 2 - x, r * 0.4, (p.y + q.y) / 2 - y], color);
  });
}

/** Крыша с загнутыми вверх углами: w вдоль фасада, d поперёк, конёк вдоль s; lift — подъём углов, ridge — длина конька. */
function pagodaRoof(t, F, w, d, y, rise, ridge, lift, color, edge) {
  const n = 8;
  const P = (s, o, h) => F.p(s, o, h);
  // край ската: от угла к углу прогибается вниз
  const eave = (k) => y + lift * Math.abs(k) ** 3;
  for (const side of [-1, 1]) {
    for (let i = 0; i < n; i++) {
      const [a, b] = [(i / n) * 2 - 1, ((i + 1) / n) * 2 - 1];
      const mid = (k) => P((k * (w + ridge)) / 4, (side * d) / 4.4, y + rise * 0.36 + lift * 0.12);
      const top = (k) => P((k * ridge) / 2, 0, y + rise);
      quad(t, P((a * w) / 2, (side * d) / 2, eave(a)), P((b * w) / 2, (side * d) / 2, eave(b)), mid(b), mid(a), F.v(0, side * 0.4, 1), color);
      quad(t, mid(a), mid(b), top(b), top(a), F.v(0, side, 0.6), color);
      // торец — такой же прогиб по короткой стороне
      const q = (k) => P(side * (w + ridge) / 4, (k * d) / 4.4, y + rise * 0.36 + lift * 0.12);
      quad(t, P((side * w) / 2, (a * d) / 2, eave(a)), P((side * w) / 2, (b * d) / 2, eave(b)), q(b), q(a), F.v(side * 0.4, 0, 1), color);
      const e = P((side * ridge) / 2, 0, y + rise);
      quad(t, q(a), q(b), e, e, F.v(side, 0, 0.6), color);
      // кромка и подшивка
      const down = (p) => [p[0], p[1] - 0.22, p[2]];
      const edges = [
        [P((a * w) / 2, (side * d) / 2, eave(a)), P((b * w) / 2, (side * d) / 2, eave(b)), F.v(0, side, 0)],
        [P((side * w) / 2, (a * d) / 2, eave(a)), P((side * w) / 2, (b * d) / 2, eave(b)), F.v(side, 0, 0)],
      ];
      for (const [p, r, out] of edges) quad(t, p, r, down(r), down(p), out, edge);
    }
  }
  const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => P((a * w) / 2, (b * d) / 2, y - 0.02));
  quad(t, ...c, [0, -1, 0], edge);
  // конёк с приподнятыми концами
  sweep(t, [-1.12, -0.95, -0.5, 0, 0.5, 0.95, 1.12].map((k) => P((k * ridge) / 2, 0, y + rise + 0.12 + 0.55 * Math.max(0, Math.abs(k) - 0.8) * 3)), () => [0.28, 0.4], edge);
}

const DUNGAN = { red: '#a8402f', green: '#3f7a55', yellow: '#d8a838', blue: '#4f7f9c' };

/** Дунганская мечеть: деревянная галерея из красных колонн, зелёная крыша с загнутыми углами, трёхъярусный резной карниз. */
function dungan(ctx) {
  const { t, b } = ctx;
  const { top } = ctx.levels;
  const F = facade(b, 'E');
  const C = F.move(0, -F.D / 2);
  const S = C.move(0, 0, 90); // конёк вдоль длинной стороны
  // ярусы кронштейнов под крышей
  [
    [0.25, DUNGAN.red], [0.6, DUNGAN.yellow], [0.95, DUNGAN.green],
  ].forEach(([o, color], i) => band(t, b.points, o, top - 0.9 + i * 0.3, top - 0.62 + i * 0.3, color, -0.05));
  for (const dir of ['N', 'E', 'S']) {
    const G = facade(b, dir);
    const n = Math.max(6, Math.round(G.L / 3));
    for (const s of spread(n + (n % 2), G.L + 1.6)) {
      if (Math.abs(s) < DOOR.half) continue;
      const p = G.at(s, 1.5);
      const y0 = foot(ctx, G, s, 1.5);
      drum(t, p.x, p.y, 0.24, 0.24, y0, y0 + 0.75, '#b9b2a6', 8);
      drum(t, p.x, p.y, 0.15, 0.14, y0 + 0.74, top - 0.92, DUNGAN.red, 8);
      box(t, G, s, 1.5, 0.95, 0.2, top - 1.35, top - 0.93, DUNGAN.yellow);
      ctx.solid(G.rect(s - 0.2, s + 0.2, 1.3, 1.7), y0, top - 1);
    }
    box(t, G, 0, 1.5, G.L + 2.4, 0.16, top - 0.92, top - 0.3, DUNGAN.green);
    box(t, G, 0, 1.5, G.L + 2.4, 0.2, top - 0.29, top - 0.02, DUNGAN.red);
  }
  pagodaRoof(t, S, F.D + 5.6, F.L + 5.6, top + 0.05, 4.4, F.D * 0.62, 1.1, DUNGAN.green, DUNGAN.red);
  crescent(t, C.x, C.y, top + 4.5, 0.4);
}

/** Деревянный минарет Дунганской мечети: ярусная башенка с загнутой крышей. */
function dunganMinaret(ctx) {
  const { t, mark } = ctx;
  const F = slab(mark.x, mark.y, mark.angle);
  const g = ctx.ground(mark.x, mark.y);
  box(t, F, 0, 0, 3.9, 3.9, g - 0.5, g + 4.2, '#c9bfae');
  ctx.solid(F.rect(-1.95, 1.95, -1.95, 1.95), g - 0.5, g + 4.2);
  box(t, F, 0, 0, 4.5, 4.5, g + 4.18, g + 4.5, DUNGAN.green);
  box(t, F, 0, 0, 2.2, 2.2, g + 4.48, g + 7.6, DUNGAN.blue);
  for (const a of [-1.7, 1.7]) for (const c of [-1.7, 1.7]) box(t, F, a, c, 0.24, 0.24, g + 4.48, g + 7.62, DUNGAN.red);
  for (const k of [0, 90, 180, 270]) box(t, F.move(0, 0, k), 0, 1.7, 3.2, 0.1, g + 5.2, g + 5.36, DUNGAN.red);
  box(t, F, 0, 0, 4.1, 4.1, g + 7.6, g + 7.95, DUNGAN.yellow);
  pagodaRoof(t, F, 5.6, 5.6, g + 7.98, 2.3, 0.3, 0.7, DUNGAN.green, DUNGAN.red);
  crescent(t, mark.x, mark.y, g + 10.3, 0.35);
}

/**
 * Православный храм: четверик с главами над средокрестием, колокольня над западным входом.
 * params: body — [длина, ширина] основной крыши, at — её глубина от западной стены, cube, cubeH — четверик,
 * tower — [глубина, ширина] колокольни, spire — высота её шатра, цвета wood, roof, trim, dome
 */
function church(ctx) {
  const { t, b, params: p } = ctx;
  const { top, low, floor } = ctx.levels;
  const {
    body = [25, 16.5], at = 21, cube = 9.4, cubeH = 6.4, tower = [4.2, 6.2],
    wood = '#8a7660', roof = '#4f7257', trim = '#e4ddcc', dome = GOLD, spire = 5.2,
  } = p;
  const W = facade(b, 'W');
  const C = W.move(0, -at);
  band(t, b.points, 0.45, top - 0.35, top + 0.3, trim, -0.35);
  tentRoof(t, C, body[0], body[1], top + 0.32, 3.4, roof);
  const y1 = top + 0.2 + cubeH;
  box(t, C, 0, 0, cube, cube, top + 0.2, y1, wood);
  box(t, C, 0, 0, cube + 0.6, cube + 0.6, y1 - 0.02, y1 + 0.35, trim);
  tentRoof(t, C, cube + 1.2, cube + 1.2, y1 + 0.36, 2.6, roof);
  const e = cube / 2;
  for (const k of [0, 90, 180, 270]) {
    const S = C.move(0, 0, k);
    for (const s of [-0.28, 0, 0.28]) archWindow(t, S, s * cube, e + 0.05, 1.05, top + 2.9, 2.6, GLASS, trim);
    for (const s of [-e + 0.08, e - 0.08]) box(t, S, s, e - 0.04, 0.3, 0.3, top + 0.3, y1 - 0.04, trim);
  }
  onion(t, C, 0, 0, 1.9, y1 + 2, 2.4, wood, dome, 1.7);
  const q = cube * 0.38;
  for (const [a, c] of [[-q, -q], [q, -q], [-q, q], [q, q]]) onion(t, C, a, c, 1.05, y1 + 0.6, 2, wood, dome, 1.1);
  // колокольня над входом
  const [deep, w] = tower;
  const T = W.move(0, -deep);
  box(t, T, 0, 0, w, w, top + 0.2, top + 4.2, wood);
  box(t, T, 0, 0, w + 0.6, w + 0.6, top + 4.18, top + 4.5, trim);
  const c = w / 2 - 0.8;
  for (const [s, o] of [[-c, -c], [c, -c], [-c, c], [c, c]]) box(t, T, s, o, 0.8, 0.8, top + 4.48, top + 7.8, wood);
  box(t, T, 0, 0, w, w, top + 7.78, top + 8.15, trim);
  tent(t, T.x, T.y, w * 0.63, top + 8.14, spire, roof, 8);
  onion(t, T, 0, 0, 0.8, top + 7.5 + spire, 0.9, wood, dome, 1.2);
  // наличники на длинных стенах; середину не занимаем
  for (const F of walls(b, 8)) {
    if (!looks(F, 'N') && !looks(F, 'S')) continue;
    for (const s of spread(Math.max(2, Math.round(F.L / 4.3)), F.L - 3)) if (Math.abs(s) > DOOR.half + 1) archWindow(t, F, s, 0.05, 1.1, floor + 1.4, 2.6, GLASS, trim);
  }
  band(t, b.points, 0.16, low, floor + 0.12, '#8f8c85');
}

/** Вальма w×d по сетке F; конёк — вдоль длинной стороны. */
function tentRoof(t, F, d, w, y, rise, color) {
  const P = (s, o, h) => F.p(s, o, h);
  const long = Math.max(0, (d - w) / 2);
  const wide = Math.max(0, (w - d) / 2);
  const [a, c] = [w / 2, d / 2];
  const R = [P(-wide, -long, y + rise), P(wide, long, y + rise)];
  const q = [P(-a, -c, y), P(a, -c, y), P(a, c, y), P(-a, c, y)];
  // при квадрате конёк вырождается в точку
  quad(t, q[0], q[1], wide ? R[1] : R[0], R[0], F.v(0, -1, 0.7), color);
  quad(t, q[2], q[3], wide ? R[0] : R[1], R[1], F.v(0, 1, 0.7), color);
  quad(t, q[1], q[2], R[1], long ? R[0] : R[1], F.v(1, 0, 0.7), color);
  quad(t, q[3], q[0], R[0], long ? R[1] : R[0], F.v(-1, 0, 0.7), color);
}

export const TEMPLES = { sarakhsi, dungan, dunganMinaret, church };
