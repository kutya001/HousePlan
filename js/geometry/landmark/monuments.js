/** Памятники и площади целиком: постаменты, фигуры, флагшток, фонтаны. Земля под ними — ground(x, y). */
import { beam, blob, box, circle, drum, frame, jet, kyrgyzFlag, lathe, person, quad, rider, ring, rod, sweep } from './shapes.js';
import { extrude, spread } from './kit.js';

const BRONZE = '#5d5a49';
const GRANITE = '#8a5a50';
const PINK = '#a98a80';
const GREY = '#9b9a95';

const home = (ctx) => frame(ctx.mark.x, ctx.mark.y, ctx.mark.angle);

/** Ступенчатое основание: sizes — [ширина, глубина, высота] снизу вверх. @returns отметка верха */
function plinth(ctx, F, sizes, color, { round = false } = {}) {
  let y = ctx.ground(F.x, F.y);
  const y0 = y - 0.5;
  sizes.forEach(([w, d, h], i) => {
    const from = i ? y - 0.02 : y0;
    if (round) drum(ctx.t, F.x, F.y, w / 2, w / 2, from, y + h, color, 28);
    else box(ctx.t, F, 0, 0, w, d, from, y + h, Array.isArray(color) ? color[i] : color, false);
    ctx.solid(round ? circle(F.x, F.y, w / 2, 16) : F.rect(-w / 2, w / 2, -d / 2, d / 2), y0, y + h);
    y += h;
  });
  return y;
}

/** Манас на площади Ала-Тоо (август 2026): белый каменный клин поднимается вперёд уступами, на нём — всадник в прыжке со знаменем. */
function manasSquare(ctx) {
  const F = home(ctx);
  const { t } = ctx;
  const white = '#e4e6e6';
  const y = plinth(ctx, F, [[26, 34, 0.32], [24, 32, 0.32], [22, 30, 0.32], [20, 28, 0.32], [10.5, 24, 2]], ['#c9cccd', '#d3d5d6', '#c9cccd', '#d3d5d6', '#dadddd']);
  // клин: сзади пологий скат, впереди стена нависает; слои камня чуть выступают друг над другом
  const layers = [[3.9, -10.4, 7.6], [3.4, -8, 8.4], [2.9, -5.2, 9.4], [2.4, -2, 10.6]];
  const H = [0, 5.4, 10.8, 16];
  const top = 19.6;
  const front = (h) => 7 + (h / top) * 4.4;
  const back = (h) => -10.8 + (h / top) * 16.6;
  layers.forEach(([half], i) => {
    const [h0, h1] = [H[i], H[i + 1] ?? top];
    extrude(t, F, 0, half * 2, [[back(h0) - 0.3, y + h0 - 0.02], [front(h0) + 0.35, y + h0 - 0.02], [front(h1) + 0.35, y + h1], [back(h1) - 0.3, y + h1]], i % 2 ? '#dcdfdf' : white);
    ctx.solid(F.rect(-half, half, back(h0), front(h1)), y - 8, y + h1);
  });
  for (const k of [-1, 1]) box(t, F, k * 5.26, 0, 0.06, 22, y - 1.5, y - 0.5, '#8d8f8c');
  // тамга на лицевой стороне
  ring(t, F.p(0, front(13) + 0.45, y + 13), F.v(1, 0, 0), [0, 1, 0], 0.7, 0.08, '#4d4a40', 12);
  rod(t, F.p(0, front(12.3) + 0.45, y + 12.3), F.p(0, front(11) + 0.45, y + 11), 0.08, '#4d4a40', 4);
  const S = F.move(0, 8.6);
  box(t, S, 0, -0.4, 2.4, 3.4, y + top - 0.02, y + top + 0.9, '#4a4238');
  rider(t, S, y + top + 0.86, 2.3, BRONZE, { rear: 14, banner: true });
}

/** Государственный флагшток: стальная конусная мачта с флагом. */
function flagpole(ctx) {
  const { x, y } = ctx.mark;
  const { h = 100, w = 33, d = 18 } = ctx.params;
  const g = ctx.ground(x, y);
  const F = home(ctx);
  drum(ctx.t, x, y, 5.4, 5.4, g - 0.5, g + 0.35, '#b9b2a9', 28);
  drum(ctx.t, x, y, 2.6, 2.2, g + 0.33, g + 2.2, GRANITE, 24);
  lathe(ctx.t, x, y, [[1.15, g + 2.1], [0.85, g + h * 0.5], [0.42, g + h], [0, g + h]], '#d9dcde', 16);
  drum(ctx.t, x, y, 0.75, 0.55, g + h - 0.02, g + h + 0.7, '#d8b04a', 14);
  ctx.solid(circle(x, y, 2.6, 12), g - 0.5, g + 2.2);
  kyrgyzFlag(ctx.t, F.move(0, 0.75), g + h - 1.2, w, d);
}

/** Фонтаны: бассейны с низким бортом, params.pools — [[x, y, w, d, поворот, струй], …]. */
function fountains(ctx) {
  const { t } = ctx;
  for (const [x, y, w, d, turn, n = 3, high = 4] of ctx.params.pools) {
    const F = frame(x, y, turn);
    const g = ctx.ground(x, y);
    const rim = 0.42;
    for (const k of [-1, 1]) {
      box(t, F, 0, (k * (d - rim)) / 2, w, rim, g - 0.4, g + 0.45, '#c9c4ba');
      box(t, F, (k * (w - rim)) / 2, 0, rim, d - rim * 2 - 0.02, g - 0.4, g + 0.44, '#c9c4ba');
      ctx.solid(F.rect(-w / 2, w / 2, (k * d) / 2 - (k > 0 ? rim : 0), (k * d) / 2 + (k > 0 ? 0 : rim)), g - 0.4, g + 0.45);
      ctx.solid(F.rect((k * w) / 2 - (k > 0 ? rim : 0), (k * w) / 2 + (k > 0 ? 0 : rim), -d / 2 + rim, d / 2 - rim), g - 0.4, g + 0.45);
    }
    box(t, F, 0, 0, w - rim, d - rim, g - 0.3, g + 0.24, '#7fb2cf', false);
    for (const s of spread(n, w * 0.72)) {
      const p = F.at(s, 0);
      drum(t, p.x, p.y, 0.9, 1.25, g + 0.2, g + 0.75, '#c9b9a2', 12);
      jet(t, p.x, p.y, g + 0.74, high);
    }
  }
}

/** Монумент Победы: рёбра юрты из красного гранита сходятся к тундуку, под ним женщина у Вечного огня. */
function victory(ctx) {
  const { t } = ctx;
  const F = home(ctx);
  const g = ctx.ground(F.x, F.y);
  const { legs = [0, 90, 180], R = 12.6, H = 13.9, ringR = 1.9 } = ctx.params;
  drum(t, F.x, F.y, 6.5, 6.5, g - 0.4, g + 0.24, '#8a8984', 32);
  const n = 12;
  for (const deg of legs) {
    const S = F.move(0, 0, deg);
    const at = (i) => {
      const a = ((i / n) * Math.PI) / 2;
      return S.p(0, ringR + (R - ringR) * Math.cos(a), g - 0.3 + (H + 0.3) * Math.sin(a));
    };
    sweep(t, Array.from({ length: n + 1 }, (_, i) => at(i)), (k) => [2.7 - 1.3 * (k / n), 4.6 - 3.5 * (k / n) ** 0.8], '#7c544c');
    ctx.solid(S.rect(-1.35, 1.35, R - 2.3, R + 2.3), g - 0.4, g + 4);
  }
  const c = [F.x, g + H + 0.2, F.y];
  ring(t, c, [1, 0, 0], [0, 0, 1], ringR, 0.38, '#8f8a78', 24);
  for (const k of [-1, 0, 1]) {
    // перекрестья тундука — слегка выгнуты
    for (const turn of [45, -45]) {
      const S = F.move(0, 0, turn);
      const l = Math.sqrt(ringR ** 2 - (k * 0.55) ** 2);
      rod(t, S.p(k * 0.55, -l, c[1]), S.p(k * 0.55, 0, c[1] + 0.8), 0.13, '#8f8a78');
      rod(t, S.p(k * 0.55, 0, c[1] + 0.8), S.p(k * 0.55, l, c[1]), 0.13, '#8f8a78');
    }
  }
  // женщина с чашей и огонь
  const P = F.move(0, -1.6);
  box(t, P, 0, 0, 1.7, 1.7, g + 0.2, g + 0.75, '#6e6a62');
  person(t, P, g + 0.75, 3.6, BRONZE, { hat: true });
  ctx.solid(P.rect(-0.85, 0.85, -0.85, 0.85), g, g + 4);
  const E = F.move(0, 1.7);
  drum(t, E.x, E.y, 1.3, 1.1, g + 0.2, g + 0.6, '#6e6a62', 16);
  lathe(t, E.x, E.y, [[0.12, g + 0.58], [0.34, g + 0.85], [0.2, g + 1.3], [0, g + 1.75]], (k) => ['#ffb03a', '#ff8a1f', '#ffd35a'][k], 8);
  ctx.solid(circle(E.x, E.y, 1.3, 10), g, g + 0.6);
}

/** Комплекс «Манас» у филармонии: богатырь на коне над поверженным драконом, рядом Каныкей и Бакай, сказители на стелах. */
function manasPhilharmonic(ctx) {
  const { t } = ctx;
  const F = home(ctx);
  const g = ctx.ground(F.x, F.y);
  const y = plinth(ctx, F, [[7.4, 10.4, 0.5], [4.6, 7.4, 6.8], [5.1, 7.9, 0.45]], ['#7c7a75', PINK, PINK]);
  // дракон под копытами
  let prev = null;
  for (let i = 0; i <= 9; i++) {
    const p = F.p(Math.sin(i * 1.1) * 1.25, 3.3 - i * 0.72, y + 0.45 + 0.35 * Math.sin(i * 1.7));
    if (prev) rod(t, prev, p, 0.42 - i * 0.035, BRONZE, 7, 0.4 - i * 0.035);
    prev = p;
  }
  rod(t, F.p(0, 3.2, y + 0.5), F.p(-0.5, 4.1, y + 1.3), 0.45, BRONZE, 7, 0.2);
  rider(t, F, y + 0.75, 2.3, BRONZE, { rear: 14, sword: true });
  for (const k of [-1, 1]) {
    const S = F.move(k * 9.5, 2.5);
    box(t, S, 0, 0, 1.9, 1.9, g - 0.5, g + 2.7, PINK);
    ctx.solid(S.rect(-0.95, 0.95, -0.95, 0.95), g - 0.5, g + 2.7);
    person(t, S, g + 2.7, 3.7, BRONZE, { hat: k < 0 });
  }
  // красные гранитные стелы с головами сказителей-манасчи
  for (const s of [-15.5, -12.6, 12.6, 15.5]) {
    const S = F.move(s, 6.5);
    const p = S.at(0, 0);
    drum(t, p.x, p.y, 0.55, 0.5, g - 0.5, g + 4.4, GRANITE, 10);
    lathe(t, p.x, p.y, [[0.62, g + 4.38], [0.5, g + 4.75], [0.3, g + 4.95], [0.44, g + 5.3], [0.4, g + 5.75], [0, g + 6]], GRANITE, 10);
    ctx.solid(circle(p.x, p.y, 0.6, 8), g - 0.5, g + 6);
  }
}

/** Памятник Пржевальскому: скала из гранитных глыб, наверху орёл, на лицевой стороне крест, медальон и ступени. */
function przhevalsky(ctx) {
  const { t } = ctx;
  const F = home(ctx);
  const g = ctx.ground(F.x, F.y);
  const tones = ['#9a958c', '#8c887f', '#a5a097', '#949087'];
  const H = 8.2;
  let y = g - 0.4;
  for (let i = 0; i < 9; i++) {
    // глыбы кверху уже и чуть развёрнуты: скала, а не башня
    const k = i / 9;
    const h = i ? H / 9 : H / 9 + 0.4;
    const S = F.move(Math.sin(i * 2.3) * 0.16, Math.cos(i * 1.7) * 0.16, Math.sin(i * 3.1) * 7);
    box(t, S, 0, 0, 5.2 * (1 - k * 0.62), 4.2 * (1 - k * 0.6), y, y + h - 0.02, tones[i % 4]);
    y += h;
  }
  ctx.solid(F.rect(-2.6, 2.6, -2.1, 2.1), g - 0.4, g + H);
  // орёл с раскрытыми крыльями
  const top = g + H - 0.05;
  blob(t, F.p(0, 0, top + 0.75), [F.v(0.32, 0, 0), F.v(0, 0.35, 0.75), F.v(0, 0.3, -0.12)], BRONZE, 8);
  blob(t, F.p(0, 0.48, top + 1.52), [F.v(0.17, 0, 0), [0, 0.2, 0], F.v(0, 0.24, 0)], BRONZE, 8);
  for (const k of [-1, 1]) {
    // крыло: плечо и веер маховых перьев
    const root = F.p(k * 0.18, 0.1, top + 1.15);
    const wrist = F.p(k * 1.05, 0.12, top + 1.85);
    const tip = F.p(k * 2.1, -0.35, top + 1.65);
    const low = F.p(k * 1.2, -0.5, top + 0.75);
    const base = F.p(k * 0.2, -0.45, top + 0.55);
    for (const o of [F.v(0, 0.06, 0), F.v(0, -0.06, 0)]) {
      const P = [root, wrist, tip, low, base].map((p) => p.map((v, i) => v + o[i]));
      quad(t, P[0], P[1], P[3], P[4], o, BRONZE);
      quad(t, P[1], P[2], P[3], P[3], o, BRONZE);
    }
    rod(t, root, wrist, 0.12, BRONZE, 5);
    rod(t, wrist, tip, 0.1, BRONZE, 5, 0.02);
  }
  beam(t, F.p(0, -0.2, top + 0.4), F.p(0, -0.95, top + 0.05), 0.5, 0.1, BRONZE, 0.7, 0.05);
  // крест и медальон на лицевой стороне
  box(t, F, 0, 1.15, 0.2, 0.3, g + 6.2, g + 7.9, BRONZE);
  box(t, F, 0, 1.15, 0.9, 0.28, g + 7.15, g + 7.36, BRONZE);
  blob(t, F.p(0, 1.62, g + 4.6), [F.v(0.62, 0, 0), [0, 0.62, 0], F.v(0, 0.12, 0)], BRONZE, 14);
  // ступени к медальону
  for (let i = 0; i < 10; i++) box(t, F, 0, 2 + (10 - i) * 0.15, 1.8, (10 - i) * 0.3, g + i * 0.18 - (i ? 0.02 : 0.4), g + (i + 1) * 0.18, '#a7a299', false);
  ctx.solid(F.rect(-0.9, 0.9, 2, 5), g - 0.4, g + 0.9);
}

/** Борцам революции: женщина с флагом на высоком постаменте, по бокам — две группы восставших. */
function fighters(ctx) {
  const { t } = ctx;
  const F = home(ctx);
  const g = ctx.ground(F.x, F.y);
  box(t, F, 0, 0, 3, 3, g - 0.5, g + 8.4, GRANITE);
  ctx.solid(F.rect(-1.5, 1.5, -1.5, 1.5), g - 0.5, g + 8.4);
  person(t, F, g + 8.38, 4.6, BRONZE, { arm: 1 });
  rod(t, F.p(0.95, 0.5, g + 9.5), F.p(1.5, 0.3, g + 15.4), 0.09, BRONZE);
  for (const k of [0.02, -0.02]) quad(t, F.p(1.42, 0.3 + k, g + 15), F.p(1.25, 0.32 + k, g + 13.1), F.p(-1.6, -0.5 + k, g + 13.5), F.p(-1.3, -0.4 + k, g + 15.3), F.v(0, k, 0), BRONZE);
  for (const k of [-1, 1]) {
    const S = F.move(k * 8.2, 0.8);
    box(t, S, 0, 0, 6, 2.6, g - 0.5, g + 2.1, GRANITE);
    ctx.solid(S.rect(-3, 3, -1.3, 1.3), g - 0.5, g + 2.1);
    [
      [-1.9, 0.2, 3], [-0.6, -0.4, 3.5], [0.7, 0.35, 3.1], [1.9, -0.2, 3.4],
    ].forEach(([s, o, h], i) => person(t, S.move(s * k, o), g + 2.08, h, BRONZE, { arm: i === 1 ? 1 : i === 3 ? 0.5 : 0, robe: i % 2 === 0 }));
  }
}

/** Фигура на постаменте: params — рост h, постамент [ширина, глубина, высота], цвета. */
function statue(ctx) {
  const F = home(ctx);
  const { h = 5, base = [3, 3, 4], arm = 0, stone = GRANITE, steps = 2, color = BRONZE, hat = false, robe = false } = ctx.params;
  const list = [];
  for (let i = steps; i > 0; i--) list.push([base[0] + i * 1.6, base[1] + i * 1.6, 0.17]);
  const y = plinth(ctx, F, [...list, [base[0], base[1], base[2]]], [...list.map(() => GREY), stone]);
  person(ctx.t, F, y, h, color, { arm, hat, robe });
}

export const MONUMENTS = { manasSquare, flagpole, fountains, victory, manasPhilharmonic, przhevalsky, fighters, statue };
