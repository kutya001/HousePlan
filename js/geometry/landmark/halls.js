/** Дворцы, театры, музеи и дома власти. Каждая функция дополняет коробку здания; размеры сверены по свободным фото. */
import { beam, blob, box, drum, facade, facet, lathe, pediment, quad, ring, rod } from './shapes.js';
import { DOOR, archWindow, band, colonnade, extrude, foot, group, loft, pier, ribs, spread, walls } from './kit.js';

const MARBLE = '#e8e6df';
const WHITE = '#f1f0ec';
const DARK = '#33393e';

/** Исторический музей: белый мраморный куб, каждый фасад — ступенчатая рама вокруг тёмного стекла. */
function museum(ctx) {
  const { t, b } = ctx;
  const { top, low } = ctx.levels;
  for (const dir of ['N', 'S', 'E', 'W']) {
    const F = facade(b, dir);
    const front = dir === 'N' || dir === 'S';
    const half = F.L / 2;
    const wide = front ? half + 2.4 : half; // углы закрывают рамы главных фасадов
    const inner = half - 7.5;
    for (const k of [-1, 1]) box(t, F, (k * (wide + inner)) / 2, 1.17, wide - inner, 2.46, low, top - 4.2, MARBLE);
    box(t, F, 0, 1.17, wide * 2, 2.46, top - 4.2, top + 1.6, MARBLE);
    if (front) {
      // три уступа рамы, как у портала
      [[inner, 1.75], [inner - 1.7, 1.15], [inner - 3.4, 0.55]].forEach(([h, o], i) => {
        for (const k of [-1, 1]) box(t, F, k * (h - 0.85), o / 2 - 0.03, 1.68, o + 0.06, low, top - 4.23 - i * 1.3, i % 2 ? '#dcdad2' : MARBLE);
        box(t, F, 0, o / 2 - 0.03, h * 2 - 0.02, o + 0.06, top - 5.5 - i * 1.3, top - 4.22 - i * 1.3, i % 2 ? '#dcdad2' : MARBLE);
      });
      // портал входа из красно-бурого мрамора
      for (const k of [-1, 1]) box(t, F, k * 6.2, 0.55, 1.6, 1.2, low, top - 13, '#7b4a40');
      box(t, F, 0, 0.55, 14, 1.2, top - 13, top - 11.4, '#7b4a40');
    } else {
      ribs(ctx, F, spread(12, inner * 2 - 2.4), 0.8, 1.7, low, top - 4.21, WHITE);
    }
  }
  box(t, facade(b, 'S'), 0, -F2(b), 27, 27, top - 0.1, top + 3.6, MARBLE);
  box(t, facade(b, 'S'), 0, -F2(b), 22, 22, top + 3.55, top + 4.3, '#cfcdc6');
}
const F2 = (b) => b.rect.d / 2;

/** Белый дом: белые рёбра во всю высоту, вверху расходящийся карниз над лентой окон, три высоких проёма входа. */
function whiteHouse(ctx) {
  const { t, b } = ctx;
  const { top, floor } = ctx.levels;
  const poly = b.points;
  const eaves = top - 3.7;
  band(t, poly, 2.3, eaves - 0.7, eaves, WHITE);
  // лента верхнего этажа: частые простенки между маленькими окнами
  loft(t, poly, [[-0.02, top - 0.95], [1.7, top - 0.95], [4.1, top + 1.5], [4.1, top + 2.5], [-1.2, top + 2.5], [-1.2, top + 0.4]], (k) => (k === 1 ? '#e2e0d9' : WHITE));
  for (const dir of ['N', 'S', 'E', 'W']) {
    const F = facade(b, dir);
    const n = Math.round(F.L / 6.2);
    const main = dir === 'S';
    for (const s of spread(n + 1, F.L - 1)) {
      if (main && Math.abs(s) < 17) continue;
      const y0 = Math.abs(s) < DOOR.half + 1 ? floor + DOOR.high : foot(ctx, F, s, 1);
      extrude(t, F, s, 1.05, [[-0.03, y0], [1.15, y0], [1.35, eaves - 4], [2.1, eaves - 0.71], [-0.03, eaves - 0.71]], WHITE);
    }
    for (const s of spread(Math.round(F.L / 2.1), F.L - 1.4)) box(t, F, s, 0.4, 0.85, 0.86, eaves + 0.02, top - 0.97, WHITE);
    // горизонтальные пояса между рёбрами
    for (let f = 2; f < b.floors - 1; f++) {
      const y = floor + f * ctx.levels.floorH;
      box(t, F, 0, 0.24, F.L - 1, 0.54, y - 0.45, y + 0.35, '#e4e2db');
    }
  }
  const F = facade(b, 'S');
  for (const s of [-15.6, -8.2, -5.4, 5.4, 8.2, 15.6]) pier(ctx, F, s, 1.9, 1.25, 3.9, eaves - 0.72, WHITE);
  for (const s of [-11.9, 0, 11.9]) box(t, F, s, 1.2, s ? 6.1 : 9.5, 2.4, floor + 7.4, floor + 8.6, WHITE);
  // герб на карнизе
  const c = F.p(0, 3.6, top + 1.1);
  ring(t, [c[0] + F.n[0] * 0.6, c[1], c[2] + F.n[1] * 0.6], F.v(1, 0, 0), [0, 1, 0], 1.55, 0.16, '#d6b25a', 18);
  blob(t, F.p(0, 4.1, top + 1.1), [F.v(1.3, 0, 0), [0, 1.3, 0], F.v(0, 0.16, 0)], '#e9dfc0', 12);
  // на крыше — зал между двумя световыми дворами
  const o = -F.D / 2;
  box(t, F, 0, o, 30, 24, top - 0.1, top + 3.9, '#dedcd6');
  for (const k of [-1, 1]) box(t, F, k * 21, o, 3, 24, top - 0.1, top + 4.6, '#cdb79a');
}

/** Театр оперы и балета: портик в восемь белых колонн под фронтоном, три скульптурные группы. */
function opera(ctx) {
  const { t, b } = ctx;
  const { top, floor } = ctx.levels;
  const F = facade(b, 'W').move(-0.5, 0);
  const W = 37.6;
  const y1 = top - 1.6;
  colonnade(ctx, F, spread(8, W - 2.2), 6.6, 0.88, y1, WHITE, { seg: 14 });
  // пилястры на стене за колоннами
  for (const s of spread(8, W - 2.2)) if (Math.abs(s) > DOOR.half + 0.5) box(t, F, s, 0.17, 1.5, 0.4, foot(ctx, F, s, 0.2), y1, WHITE);
  box(t, F, 0, 3.75, W + 0.6, 7.56, y1, top + 0.76, WHITE); // антаблемент и потолок портика
  box(t, F, 0, 3.9, W + 1.8, 8.3, top + 0.76, top + 1.2, WHITE);
  const back = -53;
  pediment(t, F, 0, back, 7.7, W + 1.6, top + 1.22, 6.3, '#a9aaa6', '#c99a80');
  for (const k of [-1, 1]) {
    // белая рама фронтона
    const A = F.p(k * (W / 2 + 1.2), 7.95, top + 1.4);
    const B = F.p(0, 7.95, top + 7.9);
    const n = 0.45;
    quad(t, A, B, [B[0], B[1] - n * 2, B[2]], [A[0], A[1] - 0.19, A[2]], F.v(0, 1, 0), WHITE);
    const push = (p) => { const v = F.v(0, -0.75, 0); return [p[0] + v[0], p[1], p[2] + v[2]]; };
    quad(t, A, B, push(B), push(A), [0, 1, 0], WHITE);
  }
  // лепной венок в поле фронтона
  for (let i = -4; i <= 4; i++) blob(t, F.p(i * 1.05, 7.75, top + 3.1 - Math.abs(i) * 0.16), [F.v(0.75, 0, 0), [0, 0.95 - Math.abs(i) * 0.13, 0], F.v(0, 0.22, 0)], WHITE, 6);
  // высокие арочные окна фойе
  for (const s of spread(7, ((W - 2.2) * 6) / 7)) archWindow(t, F, s, 0.06, 1.9, floor + 5.2, 5.4, DARK, WHITE);
  group(t, F.move(0, 7), top + 7.75, 4.4, WHITE, [[-1.2, 0, 2.3, 1], [0, 0.1, 3.1, 1], [1.2, 0, 2.3, 0]]);
  group(t, F.move(-W / 2, 6.8), top + 1.35, 2.6, WHITE, [[-0.4, 0, 2.5, 1], [0.6, 0, 1.7, 0]]);
  group(t, F.move(W / 2, 6.8), top + 1.35, 2.6, WHITE, [[0.4, 0, 2.5, 1], [-0.6, 0, 1.7, 0]]);
  band(t, b.points, 0.45, top - 1.1, top - 0.35, WHITE);
  for (const dir of ['N', 'S']) {
    const S = facade(b, dir);
    // лопатки по боковым стенам корпуса: их плоскость внутри габарита, поэтому берём стену зала
    const o = -(b.rect.d - 37.4) / 2;
    const half = S.L / 2;
    const k = dir === 'N' ? 1 : -1;
    for (let i = 0; i < 11; i++) box(t, S, k * (half - 2.5 - i * 4.9), o + 0.2, 0.9, 0.5, ctx.levels.low, top - 1.12, WHITE);
  }
}

/** Филармония: белый мрамор, столбы главного фасада расходятся кверху «сталактитовым» карнизом. */
function philharmonic(ctx) {
  const { t, b } = ctx;
  const { top } = ctx.levels;
  const F0 = facade(b, 'S');
  const frieze = top - 3.4;
  for (const dir of ['S', 'N', 'E', 'W']) {
    const F = facade(b, dir);
    const main = dir === 'S';
    const out = main ? 5.2 : 1.6;
    const n = Math.round(F.L / 5.6);
    for (const s of spread(n % 2 ? n + 1 : n, F.L - 1.4)) {
      if (main) pier(ctx, F, s, out - 0.8, 1.1, 1.3, frieze - 2.7, WHITE);
      else ribs(ctx, F, [s], 0.9, out - 0.4, ctx.levels.low, frieze - 2.7, WHITE);
      // ярусы сталактитов
      [
        [1.6, 0.9], [2.7, 1.8], [4.1, 2.7],
      ].forEach(([w, h], i) => box(t, F, s, (out + 0.1) / 2 + i * 0.12, w, out + i * 0.24, frieze - 2.72 + i * 0.9, frieze - 2.72 + h - 0.02, i % 2 ? '#e0ddd4' : WHITE));
    }
  }
  loft(t, b.points, [[-0.02, frieze], [5.9, frieze], [5.9, top + 1.1], [-1, top + 1.1], [-1, top + 0.3]], WHITE);
  for (const y of [frieze + 0.7, top + 0.1]) band(t, b.points, 6.05, y, y + 0.35, '#d9d5ca', 5.88);
  // сценическая коробка
  const o = -F0.D * 0.6;
  box(t, F0, 0, o, 40, 34, top - 0.1, top + 8, '#e6e3da');
  box(t, F0, 0, o, 41, 35, top + 7.98, top + 8.8, WHITE);
}

/** Цирк: круглое здание-«тарелка», розовая складчатая кровля над зубчатым поясом стекла. */
function circus(ctx) {
  const { t, b } = ctx;
  const { top, floor } = ctx.levels;
  const { x, y } = b.rect;
  const R = Math.sqrt(b.area / Math.PI);
  const N = 28;
  const P = (r, i, h) => [x + r * Math.cos((i / N) * Math.PI * 2), h, y + r * Math.sin((i / N) * Math.PI * 2)];
  const out = (i, up) => [Math.cos((i / N) * Math.PI * 2), up, Math.sin((i / N) * Math.PI * 2)];
  const pink = '#c98d86';
  const glass = '#4b6473';
  band(t, b.points, 1.6, top - 0.5, top + 0.5, WHITE);
  for (let i = 0; i < N; i++) {
    const [a, c, m] = [i, i + 1, i + 0.5];
    // стекло уступом наружу, складка кровли опускается треугольником между рёбрами
    quad(t, P(R - 2, a, top + 0.4), P(R - 2, c, top + 0.4), P(R + 1.2, c, top + 5), P(R + 1.2, a, top + 5), out(m, -0.4), glass);
    facet(t, P(R + 1.3, a, top + 5.02), P(R + 1.3, c, top + 5.02), P(R - 0.6, m, top + 1.6), out(m, -0.3), WHITE);
    const [ea, em, ec] = [P(R + 2.4, a, top + 5.1), P(R + 2.8, m, top + 6.7), P(R + 2.4, c, top + 5.1)];
    const [ia, im, ic] = [P(R * 0.3, a, top + 11), P(R * 0.3, m, top + 11.7), P(R * 0.3, c, top + 11)];
    const [qa, qm, qc] = [P(R * 0.7, a, top + 8.6), P(R * 0.7, m, top + 10), P(R * 0.7, c, top + 8.6)];
    for (const [p, q, r, s] of [[ea, em, qm, qa], [em, ec, qc, qm], [qa, qm, im, ia], [qm, qc, ic, im]]) quad(t, p, q, r, s, out(m, 3), pink);
    facet(t, ea, em, ec, out(m, 0), WHITE);
    quad(t, P(R + 1.2, a, top + 5), P(R + 1.2, c, top + 5), ec, ea, [0, -1, 0], WHITE);
  }
  lathe(t, x, y, [[R * 0.33, top + 10.7], [R * 0.31, top + 12.6], [R * 0.2, top + 13.8], [0, top + 14.4]], pink, 24);
  drum(t, x, y, 1.2, 1.2, top + 14.2, top + 16, WHITE, 12);
  // круглые окна-иллюминаторы первого этажа
  for (const F of walls(b)) {
    const n = Math.max(1, Math.floor(F.L / 4.6));
    for (const s of spread(n, F.L - 4.6)) {
      if (Math.abs(s) < DOOR.half + 0.6) continue;
      ring(t, F.p(s, 0.08, floor + 2.7), F.v(1, 0, 0), [0, 1, 0], 1, 0.17, WHITE, 10);
    }
  }
}

/** Музей изобразительных искусств: глухие бетонные стены, белый мраморный вход с нишей и тяжёлой плитой сверху. */
function artMuseum(ctx) {
  const { t, b, params } = ctx;
  const { top, floor, low } = ctx.levels;
  const F = facade(b, params.front || 'E');
  const stone = '#dcd9d0';
  const H = top + 1.4;
  const y1 = floor + 4;
  // блок входа чуть сужается кверху; над дверью — ниша с балконом
  for (const k of [-1, 1]) {
    const pts = [[k * 3.2, 0], [k * 11, 0]];
    extrudeBlock(t, F, pts, 3.2, low, y1, stone);
    box(t, F, k * 7.6, 1.45, 6.2, 2.94, y1 + 0.02, H - 2.4, stone);
    ctx.solid(F.rect(Math.min(k * 3.2, k * 11), Math.max(k * 3.2, k * 11), 0, 3.2), low, y1);
  }
  box(t, F, 0, 1.45, 9, 2.94, y1 + 0.02, y1 + 1.3, stone);
  box(t, F, 0, 1.45, 9, 2.94, H - 4.2, H - 2.4, stone);
  box(t, F, 0, 1.6, 6.4, 3.2, floor + 3.2, y1, '#4c4a47');
  box(t, F, 0, 1, 23.4, 5.6, H - 2.38, H, '#cfccc3');
  band(t, b.points, 0.35, top + 0.1, top + 0.85, '#b9b6ae');
}

/** Призма у стены: участок [s0, s1] на вынос d. */
function extrudeBlock(t, F, [[a], [c]], d, y0, y1, color) {
  box(t, F, (a + c) / 2, d / 2 - 0.03, Math.abs(c - a), d + 0.06, y0, y1, color);
}

/** Дворец бракосочетания: крест в плане, узкие высокие окна-«грани» и острые щипцы, в середине — стеклянный шатёр. */
function wedding(ctx) {
  const { t, b } = ctx;
  const { top, low, floor } = ctx.levels;
  const marble = '#f0eee8';
  const glass = '#54707f';
  for (const F of walls(b, 5)) {
    const n = Math.max(2, Math.round(F.L / 2.6));
    ribs(ctx, F, spread(n, F.L - 0.7), 0.6, 0.7, low, top + 0.8, marble);
    // щипец — стеклянный треугольник в мраморной раме
    const h = F.L * 0.62;
    const [a, c, k] = [F.p(-F.L / 2, 0.3, top + 0.82), F.p(F.L / 2, 0.3, top + 0.82), F.p(0, 0.3, top + 0.82 + h)];
    facet(t, a, c, k, F.v(0, 1, 0), glass);
    const back = F.p(0, -F.L * 0.55, top + 0.82);
    facet(t, a, k, back, F.v(-1, 0, 0.6), marble);
    facet(t, c, k, back, F.v(1, 0, 0.6), marble);
    beam(t, F.p(-F.L / 2, 0.42, top + 0.9), F.p(0, 0.42, top + 0.9 + h), 0.5, 0.5, marble);
    beam(t, F.p(F.L / 2, 0.42, top + 0.9), F.p(0, 0.42, top + 0.9 + h), 0.5, 0.5, marble);
  }
  const { x, y } = b.rect;
  lathe(t, x, y, [[7.5, top + 0.7], [7.5, top + 2.4], [0.25, top + 15]], (k) => (k ? glass : marble), 8);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    rod(t, [x + 7.6 * Math.cos(a), top + 2.4, y + 7.6 * Math.sin(a)], [x, top + 15.3, y], 0.2, marble, 5);
  }
  band(t, b.points, 0.2, low, floor + 0.1, '#b9b4aa');
}

/** Дворец спорта: бетонный верх зала нависает над площадью, его держат косые пилоны. */
function sports(ctx) {
  const { t, b } = ctx;
  const { top, floor } = ctx.levels;
  const stone = '#d9d5ca';
  for (const F of walls(b, 8)) {
    const n = Math.round(F.L / 6);
    for (const s of spread(n, F.L - 2)) {
      // косой пилон: внизу у стены, наверху вынесен на три метра
      const y0 = Math.abs(s) < DOOR.half + 0.6 || !ctx.free(F.rect(s - 0.4, s + 0.4, 0, 1)) ? floor + DOOR.high + 0.4 : foot(ctx, F, s, 0.4);
      extrude(t, F, s, 0.7, [[-0.03, y0], [0.6, y0], [2.6, top - 8.5], [-0.03, top - 8.5]], stone);
    }
    // бетон сборных стен — частыми вертикальными складками
    for (const s of spread(Math.round(F.L / 2.4), F.L - 1)) extrude(t, F, s, 0.5, [[1.2, top - 8.45], [1.75, top - 8.45], [5.45, top + 2.4], [4.9, top + 2.4]], '#a9a79f');
  }
  // верх зала нависает над площадью
  loft(t, b.points, [[-0.02, top - 8.52], [1.4, top - 8.52], [5.1, top + 2.6], [-0.6, top + 2.6], [-0.6, top + 0.4]], '#bfbcb3');
}

export const HALLS = { museum, whiteHouse, opera, philharmonic, circus, artMuseum, wedding, sports };
