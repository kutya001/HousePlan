/**
 * Рынки: ряды контейнеров с крышей над проходом, навесы с прилавками, своды и шатры павильонов.
 *
 * params ряда: aisles — проходы [x0, y0, x1, y1, глубина ряда слева, справа] (метры города, см. model/cityMarkets.js),
 * half — половина ширины прохода, tiers — ярусов (0 — прилавки под навесом), colors — цвета контейнеров,
 * skip — контуры своего участка или дома поверх рынка: там рядов нет (их добавляет CityDoc),
 * roof { color, ridge, arch } — крыша над проходом (ridge — прозрачная полоса по коньку), cuts [[x0, y0, x1, y1]] — поперечные проходы.
 */
import { distToPolygonEdges, polygonsOverlap } from '../../core/geometry.js';
import { cityHash } from '../../model/city.js';
import { spread } from './kit.js';
import { beam, box, facet, frame, lathe, prism, quad, rod } from './shapes.js';

const CELL = 2.44; // м: ширина контейнера
const TIER = 2.6; // м: высота
const RUN = 8; // контейнеров в куске: крыша и тело ряда идут по земле кусками
const GOODS = ['#2f3a44', '#5b3140', '#3d4a35', '#6a5a3a', '#2b4660', '#54433d'];
const pick = (list, key) => list[Math.floor(cityHash(key) * list.length)];

/** Сетка прохода: s — вдоль, начало в середине, o — поперёк. */
function aisle([x0, y0, x1, y1]) {
  const L = Math.hypot(x1 - x0, y1 - y0);
  return frame((x0 + x1) / 2, (y0 + y1) / 2, (Math.atan2(x1 - x0, y0 - y1) * 180) / Math.PI, L);
}

const under = (skip, poly) => skip.some((s) => polygonsOverlap(s, poly));

/** Куски крыши вдоль прохода, метров по двадцать: [начало, конец]. w — половина ширины. */
function pieces(F, w, skip = []) {
  const n = Math.max(1, Math.round(F.L / 20));
  return Array.from({ length: n }, (_, i) => [(i / n - 0.5) * F.L, ((i + 1) / n - 0.5) * F.L]).filter(([s0, s1]) => !under(skip, F.rect(s0, s1, -w, w)));
}

/** Куски рядов вдоль проходов: { F, k — сторона, D — глубина, s0, s1, first, last }. На поперечных проходах — разрыв. */
function* runs({ aisles, half = 2.85, cuts = [], skip = [] }) {
  for (const a of aisles) {
    const F = aisle(a);
    const n = Math.floor(F.L / CELL);
    for (const k of [-1, 1]) {
      const D = a[k < 0 ? 4 : 5];
      if (D < 1.5) continue;
      const open = (i) => under(skip, F.rect((i - n / 2) * CELL, (i + 1 - n / 2) * CELL, k * half, k * (half + D))) || cuts.some(([x0, y0, x1, y1]) => distToPolygonEdges(F.at((i + 0.5 - n / 2) * CELL, k * (half + D / 2)), [{ x: x0, y: y0 }, { x: x1, y: y1 }], false) < D / 2 + 2.2);
      let from = -1;
      for (let i = 0; i <= n; i++) {
        const stop = i === n || open(i);
        if (from >= 0 && (stop || i - from === RUN)) {
          yield { F, k, D, i0: from, i1: i, s0: (from - n / 2) * CELL, s1: (i - n / 2) * CELL, first: from === 0 || open(from - 1), last: stop };
          from = -1;
        }
        if (!stop && from < 0) from = i;
      }
    }
  }
}

/** Ряды сверху — для карты: [{ poly, color }]. */
export function marketPlan(params) {
  const { half = 2.85, tiers = 2, roof } = params;
  if (!tiers) {
    return params.aisles.flatMap((a) => {
      const F = aisle(a);
      const w = half + Math.min(a[4], a[5]) - 0.15;
      return pieces(F, w, params.skip).map(([s0, s1]) => ({ poly: F.rect(s0, s1, -w, w), color: roof.color }));
    });
  }
  return [...runs(params)].map(({ F, k, D, s0, s1 }) => ({ poly: F.rect(s0, s1, k * half, k * (half + D)), color: params.colors[0] }));
}

/** Скат крыши: видно и сверху, и снизу, из прохода. */
function sheet(t, F, s0, s1, [o0, y0], [o1, y1], color) {
  const up = Math.abs(o1 - o0) / Math.hypot(o1 - o0, y1[0] - y0[0]);
  for (const [dy, k] of [[0, 1], [-0.05, -1]]) quad(t, F.p(s0, o0, y0[0] + dy), F.p(s1, o0, y0[1] + dy), F.p(s1, o1, y1[1] + dy), F.p(s0, o1, y1[0] + dy), F.v(0, 0, k * up), color);
}

/** Крыша над проходом: двускатная с прозрачным коньком или свод. y — [высота карниза в начале и в конце куска]. */
function cover(t, F, s0, s1, w, y, roof) {
  const lift = (h) => y.map((v) => v + h);
  const rise = roof.rise ?? 1.5;
  if (roof.arch) {
    const at = (i) => [-w * Math.cos((i / 6) * Math.PI), lift(rise * Math.sin((i / 6) * Math.PI))];
    for (let i = 0; i < 6; i++) sheet(t, F, s0, s1, at(i), at(i + 1), roof.color);
    return;
  }
  const strip = roof.ridge ? 0.7 : 0;
  const h = lift(rise * (1 - strip / w));
  for (const k of [-1, 1]) {
    sheet(t, F, s0, s1, [k * w, y], [k * strip, h], roof.color);
    if (strip) sheet(t, F, s0, s1, [k * strip, h], [0, lift(rise)], roof.ridge);
  }
}

/** Ряды контейнеров или прилавков вдоль проходов. */
function rows(ctx) {
  const { t, params: p, mark } = ctx;
  const { half = 2.85, tiers = 2, colors, roof } = p;
  const H = tiers * TIER;
  for (const a of p.aisles) {
    const F = aisle(a);
    const G = (s, o = 0) => {
      const q = F.at(s, o);
      return ctx.ground(q.x, q.y);
    };
    const eave = tiers ? H + 0.35 : 2.7;
    const w = tiers ? half + 0.8 : half + Math.min(a[4], a[5]) - 0.15;
    for (const [s0, s1] of pieces(F, w, p.skip)) {
      if (roof) cover(t, F, s0, s1, w, [G(s0) + eave, G(s1) + eave], roof);
      const mid = (s0 + s1) / 2;
      const y = G(mid) + eave;
      if (tiers) {
        if (roof) beam(t, F.p(mid, -w, y - 0.08), F.p(mid, w, y - 0.08), 0.1, 0.1, '#e6e8e6');
        continue;
      }
      for (const k of [-1, 1]) {
        // прилавок с товаром и столб навеса
        const L = s1 - s0 - 1.6;
        const o = k * (w - 1.1);
        const g = G(mid, o);
        box(t, F, mid, o, L, 1.3, g - 0.3, g + 0.85, '#8b7a66', false);
        for (const s of spread(4, L * 0.75)) box(t, F, mid + s, o, L / 5, 1.1, g + 0.86, g + 1.15, pick(p.goods, `${mark.key}${s0.toFixed()}${k}${s}`), false);
        rod(t, F.p(s0 + 0.4, k * (w - 0.3), G(s0 + 0.4, k * (w - 0.3)) - 0.3), F.p(s0 + 0.4, k * (w - 0.3), y + 0.1), 0.07, '#8f9797', 4);
        ctx.solid(F.rect(s0 + 0.8, s1 - 0.8, o - 0.65, o + 0.65), Math.min(G(s0, o), G(s1, o), g) - 0.4, g + 1.1);
      }
    }
  }
  if (!tiers) return;
  for (const { F, k, D, i0, i1, s0, s1, first, last } of runs(p)) {
    const G = (s, o) => {
      const q = F.at(s, k * o);
      return ctx.ground(q.x, q.y);
    };
    const g = [G(s0, half), G(s1, half)];
    const y = (s, h) => g[0] + ((g[1] - g[0]) * (s - s0)) / (s1 - s0) + h;
    const wall = (a, b, o, h0, h1, out, color) => quad(t, F.p(a, k * o, y(a, h0)), F.p(b, k * o, y(b, h0)), F.p(b, k * o, y(b, h1)), F.p(a, k * o, y(a, h1)), F.v(0, k * out, 0), color);
    for (let i = i0; i < i1; i++) {
      const a = s0 + (i - i0) * CELL;
      const id = `${mark.key}${F.x.toFixed()}${F.y.toFixed()}${k}${i}`;
      for (let j = 0; j < tiers; j++) wall(a, a + CELL, half, j ? j * TIER : -0.5, (j + 1) * TIER, -1, pick(colors, `${id}${j}`));
      if (cityHash(`${id}o`) < 0.8) wall(a + 0.18, a + CELL - 0.18, half - 0.05, 0.08, 2.2, -1, pick(GOODS, `${id}g`)); // открытый магазин
    }
    const far = half + D;
    wall(s0, s1, far, -0.5, H, 1, colors[0]);
    quad(t, F.p(s0, k * half, y(s0, H)), F.p(s1, k * half, y(s1, H)), F.p(s1, k * far, y(s1, H)), F.p(s0, k * far, y(s0, H)), F.v(0, 0, 1), p.top || '#7f9aa6');
    for (const [s, on, out] of [[s0, first, -1], [s1, last, 1]]) if (on) quad(t, F.p(s, k * half, y(s, -0.5)), F.p(s, k * far, y(s, -0.5)), F.p(s, k * far, y(s, H)), F.p(s, k * half, y(s, H)), F.v(out, 0, 0), colors[0]);
    const low = Math.min(...g, G(s0, far), G(s1, far), G((s0 + s1) / 2, (half + far) / 2));
    ctx.solid(F.rect(s0, s1, k * half, k * far), low - 0.4, Math.max(...g) + H);
  }
}

/** Крыша из сводов вдоль здания: params { n, color, rise, end }. */
function vaults(ctx) {
  const { t, b, params: { n = 1, color, rise = 2.2, end = '#cdbd95' } } = ctx;
  const { x, y, w, d, angle } = b.rect;
  const F = frame(x, y, angle + 90);
  const top = ctx.levels.top + 0.05;
  const r = d / n / 2;
  for (let i = 0; i < n; i++) {
    const G = F.move(0, (i - (n - 1) / 2) * 2 * r);
    const at = (j) => [-(r - 0.05) * Math.cos((j / 8) * Math.PI), top + rise * Math.sin((j / 8) * Math.PI)];
    for (let j = 0; j < 8; j++) {
      const [p, q] = [at(j), at(j + 1)];
      const m = ((j + 0.5) / 8) * Math.PI;
      quad(t, G.p(-w / 2, ...p), G.p(w / 2, ...p), G.p(w / 2, ...q), G.p(-w / 2, ...q), G.v(0, -Math.cos(m), Math.sin(m)), color);
      if (j && j < 8) for (const k of [-1, 1]) facet(t, G.p((k * w) / 2, ...at(0)), G.p((k * w) / 2, ...p), G.p((k * w) / 2, ...q), G.v(k, 0, 0), end);
    }
  }
}

/** Шатёр по контуру звёздчатого павильона, наверху — фонарь. */
function starTent({ t, b, levels, params: { color, rise } }) {
  const top = levels.top + 0.1;
  const peak = [b.x, top + rise, b.y];
  b.points.forEach((p, i) => {
    const q = b.points[(i + 1) % b.points.length];
    facet(t, [p.x, top, p.y], [q.x, top, q.y], peak, [0, 1, 0], color);
  });
  lathe(t, b.x, b.y, [[3.2, top + rise * 0.55], [3.2, top + rise + 0.6], [0.05, top + rise + 3]], color, 8);
}

/** Старый зал Аламединского рынка: над крышей тёмный куб с окнами по кругу, на нём — конусы вытяжек. */
function smokeHall({ t, b, levels }) {
  const F = frame(b.x, b.y, b.rect.angle + 90);
  const [y0, w, d] = [levels.top - 0.1, 58, 50];
  box(t, F, 0, 0, w, d, y0, y0 + 4, '#74736f', false);
  for (const [G, L, o] of [[F, w, d], [F.move(0, 0, 180), w, d], [F.move(0, 0, 90), d, w], [F.move(0, 0, -90), d, w]]) {
    for (const s of spread(9, L - 7)) box(t, G, s, o / 2 + 0.05, 4.4, 0.16, y0 + 1.2, y0 + 3.2, '#d6dcdd');
  }
  for (const [s, o] of [[-13, -5], [-6, 4], [0, -6], [6, 4], [12, -4], [18, 5], [-19, 4]]) {
    const p = F.at(s, o);
    lathe(t, p.x, p.y, [[2.6, y0 + 4], [2.3, y0 + 5.5], [0.8, y0 + 9.5], [0.8, y0 + 10.3], [0.05, y0 + 10.4]], (k) => (k < 1 ? '#a9583f' : '#a08a78'), 10);
  }
}

/** «Кыял» у Ошского рынка: корпус ромбом, по углам на север и на юг — квадратные башенки. */
function kyyal({ t, b, levels }) {
  const { x, y, w, d, angle } = b.rect;
  const F = frame(x, y, angle + 90);
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => [i * (w / 2 - 6), j * (d / 2 - 6)]).sort((p, q) => F.at(...p).y - F.at(...q).y);
  for (const [i, [s, o]] of [corners[0], corners[3]].entries()) {
    const up = levels.top + (i ? 5.5 : 8);
    box(t, F, s, o, 10, 10, levels.top - 0.2, up, '#d8cdb2');
    box(t, F, s, o, 11, 11, up, up + 0.5, '#b9ad91');
    box(t, F, s, o, 4.6, 4.6, up + 0.5, up + 3, '#c9b98f');
    prism(t, F.move(s, o).rect(-3, 3, -3, 3), up + 3, up + 3.4, i ? '#8f8a7c' : '#4f7fa3');
  }
}

export const MARKETS = { rows, vaults, starTent, smokeHall, kyyal };
