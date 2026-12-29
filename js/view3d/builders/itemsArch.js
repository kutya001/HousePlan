/**
 * 3D-модели раздела «Архитектура»: колонны, арки, купола, фронтоны, балки, фермы…
 * Формы — geometry/archShapes.js (общие с памятниками), свойства — model/itemProps.js.
 * Локальная система — как у мебели: X — ширина, Y — вверх, Z — глубина, спинка (стена) на −Z.
 * item.foot — на сколько продолжить предмет вниз, до земли (портик, эркер, контрфорс первого этажа).
 */
import { Tris } from '../../geometry/cityTris.js';
import { beam, box, facet, lathe, prism, quad, rod, sweep } from '../../geometry/landmark/shapes.js';
import { band, pane } from '../../geometry/landmark/kit.js';
import {
  FRONT,
  at,
  tone,
  orderColumn,
  entablature,
  arcBand,
  archWall,
  archivolt,
  archRise,
  balustrade,
  domeCurve,
  domeRibs,
  finial,
  plate,
  gable,
  ngon,
} from '../../geometry/archShapes.js';
import { ITEM_MATERIALS, itemProp } from '../../model/itemProps.js';
import { archSpans, bayPlan, colonnadeRadius, colonnadeSpots, porticoRadius } from '../../model/catalogArch.js';

const F = FRONT;
const PANE = '#33434f';
const TAU = Math.PI * 2;

/** Поверхность предмета по его материалу. */
export const kindOfItem = (item) => ITEM_MATERIALS[itemProp(item, 'material')]?.kind || 'matte';

/** Обёртка: набор треугольников основного материала собирает fn(t, размеры…), он же и добавляется. */
const solid = (fn) => (add, w, d, h, c, item) => {
  const t = new Tris();
  fn(t, w, d, h, c, (key) => itemProp(item, key), item, add);
  add(t, null, { paint: kindOfItem(item) });
};

/** Контур из пар [x, z]. */
const pts = (list) => list.map(([x, y]) => ({ x, y }));

/** Призма с фасками сверху и снизу — квадратные и гранёные столбы. */
function pillar(t, r, n, y0, y1, color, rz = r) {
  prism(t, ngon(r, n, Math.PI / n, rz), y0, y1, color, true);
}

export const ARCH = {
  arch_column: solid((t, w, d, h, c, prop) => {
    orderColumn(t, 0, 0, Math.min(w, d) / 2, 0, h, c, { order: prop('order'), flutes: prop('flutes'), seg: 24 });
  }),

  arch_pier: solid((t, w, d, h, c, prop) => {
    const oct = prop('form') === 'octagon';
    const trim = prop('extra');
    const m = Math.min(w, d, h / 6);
    const k = trim ? 0.8 : 1;
    const [y0, y1] = trim ? [m * 0.3, h - m * 0.42] : [0, h];
    if (oct) pillar(t, (w * k) / 2 / Math.cos(Math.PI / 8), 8, y0, y1, c, (d * k) / 2 / Math.cos(Math.PI / 8));
    else box(t, F, 0, 0, w * k, d * k, y0, y1, c);
    if (!trim) return;
    box(t, F, 0, 0, w, d, 0, m * 0.2, c, false);
    box(t, F, 0, 0, w * 0.9, d * 0.9, m * 0.2, m * 0.3, c, false);
    box(t, F, 0, 0, w * 0.88, d * 0.88, y1 - m * 0.16, y1 - m * 0.08, c);
    box(t, F, 0, 0, w * 0.9, d * 0.9, y1, y1 + m * 0.16, c);
    box(t, F, 0, 0, w, d, y1 + m * 0.16, h, c);
  }),

  arch_rc_column: solid((t, w, d, h, c, prop) => {
    if (prop('form') === 'round')
      return lathe(
        t,
        0,
        0,
        [
          [0, 0],
          [w / 2, 0],
          [w / 2, h],
          [0, h],
        ],
        c,
        24,
      );
    // квадратная — с фасками, как из опалубки
    const [a, b, f] = [w / 2, d / 2, Math.min(w, d) * 0.06];
    prism(
      t,
      pts([
        [-a + f, -b],
        [a - f, -b],
        [a, -b + f],
        [a, b - f],
        [a - f, b],
        [-a + f, b],
        [-a, b - f],
        [-a, -b + f],
      ]),
      0,
      h,
      c,
      true,
    );
  }),

  arch_steel_column: solid((t, w, d, h, c, prop) => {
    const [a, b] = [w / 2, d / 2];
    const p = 0.02;
    // опорная плита и оголовок
    for (const [y0, y1] of [
      [0, p],
      [h - p, h],
    ])
      box(t, F, 0, 0, w, d, y0, y1, tone(c, 0.9));
    for (const x of [-1, 1])
      for (const z of [-1, 1])
        lathe(
          t,
          x * a * 0.78,
          z * b * 0.78,
          [
            [0.016, p],
            [0.016, p + 0.03],
            [0, p + 0.03],
          ],
          tone(c, 1.3),
          6,
        );
    const form = prop('form');
    if (form === 'tube')
      return lathe(
        t,
        0,
        0,
        [
          [a * 0.62, p],
          [a * 0.62, h - p],
        ],
        c,
        20,
      );
    const th = Math.max(0.012, Math.min(w, d) * 0.06);
    const [iw, id] = [w * 0.72, d * 0.72];
    box(t, F, 0, 0, th, id - th * 2.2, p, h - p, tone(c, 0.94), false);
    if (form === 'cross') {
      box(t, F, 0, 0, iw - th * 2.2, th * 1.02, p, h - p, tone(c, 0.94), false);
      for (const s of [-1, 1]) box(t, F, (s * (iw - th)) / 2, 0, th, id * 0.55, p, h - p, c, false);
    }
    for (const s of [-1, 1]) box(t, F, 0, (s * (id - th)) / 2, form === 'cross' ? iw * 0.55 : iw, th * 1.1, p, h - p, c, false);
  }),

  arch_mushroom: solid((t, w, d, h, c, prop) => {
    const r = Math.min(w, d) / 2;
    const hc = Math.min(h * 0.4, r * 0.85);
    const s = r * 0.26;
    const y0 = h - hc;
    if (prop('form') === 'square') {
      lathe(
        t,
        0,
        0,
        [
          [s * 1.15, 0],
          [s, 0.1],
          [s, y0 + 0.02],
        ],
        c,
        20,
      );
      const [a, b] = [w / 2, d / 2];
      const at4 = (x, z, y) => [
        [-x, y, -z],
        [x, y, -z],
        [x, y, z],
        [-x, y, z],
      ];
      const [lo, hi] = [at4(s * 0.9, s * 0.9, y0), at4(a, b, h - 0.12)];
      const outs = [
        [0, -1, -1],
        [1, -1, 0],
        [0, -1, 1],
        [-1, -1, 0],
      ];
      for (let i = 0; i < 4; i++) quad(t, lo[i], lo[(i + 1) % 4], hi[(i + 1) % 4], hi[i], outs[i], c);
      return box(t, F, 0, 0, w, d, h - 0.12, h, c, false);
    }
    const prof = [
      [s * 1.15, 0],
      [s, 0.1],
      [s, y0],
    ];
    for (let i = 1; i <= 8; i++) prof.push([s + (r - s) * (1 - Math.cos((i / 8) * (Math.PI / 2))), y0 + (hc - 0.08) * Math.sin((i / 8) * (Math.PI / 2))]);
    prof.push([r, h], [0, h]);
    lathe(t, 0, 0, prof, c, 32);
  }),

  arch_pilaster: solid((t, w, d, h, c, prop) => {
    const order = prop('order');
    const u = Math.min(w / 2, h / 8);
    const cap0 = h - u * { plain: 0.6, doric: 0.85, ionic: 0.95, corinth: 1.7 }[order];
    const base = u * (order === 'plain' ? 0.35 : 0.8);
    const sd = d * 0.62;
    const o = (k) => -d / 2 + (d * k) / 2; // середина слоя глубиной d·k у стены
    box(t, F, 0, 0, w, d, 0, base * 0.55, c, false);
    box(t, F, 0, o(0.86), w * 0.93, d * 0.86, base * 0.55, base, c, false);
    const sw = w * 0.78;
    box(t, F, 0, -d / 2 + sd / 2, sw, sd, base, cap0, c, false);
    if (prop('flutes')) {
      // бороздки: тёмные узкие полосы между выступающими рёбрами
      const n = 5;
      for (let i = 0; i <= n; i++)
        box(t, F, -sw / 2 + sw * (0.06 + (0.88 * i) / n), -d / 2 + sd + d * 0.05, sw * 0.09, d * 0.1, base + u * 0.4, cap0 - u * 0.4, tone(c, 1.02));
    }
    if (order === 'ionic') {
      const v = u * 0.3;
      box(t, F, 0, o(0.8), w * 0.76, d * 0.8, cap0, h - u * 0.18, c);
      for (const s of [-1, 1]) {
        rod(t, F.p(s * (w / 2 - v), -d / 2, cap0 + u * 0.45), F.p(s * (w / 2 - v), d * 0.42, cap0 + u * 0.45), v, c, 14);
        rod(t, F.p(s * (w / 2 - v), d * 0.4, cap0 + u * 0.45), F.p(s * (w / 2 - v), d * 0.48, cap0 + u * 0.45), v * 0.45, tone(c, 0.82), 10);
      }
    } else if (order === 'corinth') {
      box(t, F, 0, o(0.66), sw * 0.96, d * 0.66, cap0, h - u * 0.2, tone(c, 0.92));
      for (const [row, n] of [
        [0, 4],
        [1, 3],
      ]) {
        for (let i = 0; i < n; i++) {
          const x = sw * ((i + 0.5) / n - 0.5);
          const y = cap0 + u * (0.1 + row * 0.6);
          const lw = (sw / n) * 0.42;
          plate(
            t,
            F,
            x,
            d * 0.16,
            [
              [-lw, y],
              [lw, y],
              [lw * 0.8, y + u * 0.5],
              [0, y + u * 0.68],
              [-lw * 0.8, y + u * 0.5],
            ],
            d * 0.2,
            c,
          );
        }
      }
    } else {
      box(t, F, 0, o(0.78), w * 0.84, d * 0.78, cap0, cap0 + u * 0.14, c);
      box(t, F, 0, o(0.7), sw, d * 0.7, cap0 + u * 0.14, h - u * 0.42, c, false);
      box(t, F, 0, o(0.88), w * 0.92, d * 0.88, h - u * 0.42, h - u * 0.24, c);
    }
    box(t, F, 0, 0, w, d, h - u * 0.24, h, c);
  }),

  arch_colonnade: solid((t, w, d, h, c, prop, item) => {
    const form = prop('form');
    const n = prop('count');
    const r = colonnadeRadius(item, form);
    const top = Math.min(h * 0.17, 1);
    const seg = n > 10 ? 12 : 18;
    for (const p of colonnadeSpots(w, d, form, n, r * 1.16))
      orderColumn(t, p.x, p.y, r, 0, h - top, c, { order: prop('order'), flutes: prop('flutes') && n <= 14, turn: p.a - 90, seg });
    if (form !== 'semi') return entablature(t, F, 0, 0, w, r * 2.32, h - top, h, c);
    const th = r * 2.32;
    const y0 = h - top;
    const z = -d / 2 + r * 1.16;
    const [rx, rz] = [w / 2, d - r * 1.16];
    arcBand(t, 0, z, rx - r * 0.2, rz - r * 0.2, th - r * 0.4, y0, y0 + top * 0.36, c, 24);
    arcBand(t, 0, z, rx - r * 0.28, rz - r * 0.28, th - r * 0.56, y0 + top * 0.36, y0 + top * 0.74, tone(c, 0.95), 24);
    arcBand(t, 0, z, rx, rz, th, y0 + top * 0.74, h, c, 24);
  }),

  arch_beam: solid((t, w, d, h, c, prop) => {
    const form = prop('form');
    if (form === 'ibeam') {
      const [f, web] = [Math.max(0.012, h * 0.06), Math.max(0.01, d * 0.07)];
      box(t, F, 0, 0, w, d, 0, f, c);
      box(t, F, 0, 0, w, d, h - f, h, c);
      box(t, F, 0, 0, w, web, f, h - f, tone(c, 0.93), false);
      const n = Math.max(1, Math.round(w / 1.5));
      for (let i = 0; i <= n; i++) box(t, F, -w / 2 + 0.01 + ((w - 0.02) * i) / n, 0, 0.012, d * 0.92, f, h - f, tone(c, 0.97), false);
      return;
    }
    if (form === 'beam') {
      const f = Math.min(d, h) * 0.05;
      // фаски снизу
      const [b, z] = [d / 2, 0];
      const prof = [
        [-b + f, z],
        [b - f, z],
        [b, z + f],
        [b, h],
        [-b, h],
        [-b, z + f],
      ];
      for (let i = 0; i < prof.length; i++) {
        const [p, q] = [prof[i], prof[(i + 1) % prof.length]];
        quad(t, F.p(-w / 2, ...p), F.p(w / 2, ...p), F.p(w / 2, ...q), F.p(-w / 2, ...q), F.v(0, (p[0] + q[0]) / 2, (p[1] + q[1]) / 2 - h / 2), c);
      }
      for (const s of [-1, 1])
        for (let i = 1; i < prof.length - 1; i++)
          facet(t, F.p((s * w) / 2, ...prof[0]), F.p((s * w) / 2, ...prof[i]), F.p((s * w) / 2, ...prof[i + 1]), F.v(s, 0, 0), c);
      return;
    }
    const run = Math.min(w * 0.22, 1.1);
    const k = form === 'haunch' ? 0.62 : 0.55; // доля высоты самой балки
    box(t, F, 0, 0, w, d, h * (1 - k), h, c);
    for (const s of [-1, 1]) {
      if (form === 'haunch') {
        // вута — утолщение у опоры
        plate(
          t,
          F,
          0,
          -d * 0.48,
          [
            [(s * w) / 2, 0],
            [(s * w) / 2, h * (1 - k)],
            [s * (w / 2 - run), h * (1 - k)],
          ],
          d * 0.96,
          c,
        );
      } else beam(t, F.p(s * (w / 2 - 0.02 - h * 0.1), 0, h * 0.06), F.p(s * (w / 2 - run), 0, h * (1 - k) + 0.01), d * 0.7, Math.min(0.1, h * 0.2), c);
    }
  }),

  arch_truss: solid((t, w, d, h, c, prop) => {
    const form = prop('form');
    const n = Math.max(2, prop('count') + (form === 'tri' ? prop('count') % 2 : 0));
    const th = Math.min(d, h * 0.14);
    const top = (x) => {
      const u = Math.abs(x) / (w / 2);
      if (form === 'parallel') return h - th / 2;
      return form === 'bow' ? th * 1.5 + (h - th * 2) * (1 - u * u) : th * 0.6 + (h - th * 1.1) * (1 - u);
    };
    const X = (i) => -w / 2 + th / 2 + ((w - th) * i) / n;
    const lo = (i) => F.p(X(i), 0, th / 2);
    const hi = (i) => F.p(X(i), 0, top(X(i)));
    box(t, F, 0, 0, w, d, 0, th, c);
    for (let i = 0; i < n; i++) beam(t, hi(i), hi(i + 1), d * 0.98, th, c);
    const web = th * 0.62;
    for (let i = 0; i <= n; i++) {
      if (top(X(i)) > th * 1.6) beam(t, lo(i), hi(i), d * 0.6, web, tone(c, 0.96));
      if (i === n) break;
      // раскосы — к середине фермы
      const [a, b] = i < n / 2 ? [hi(i), lo(i + 1)] : [lo(i), hi(i + 1)];
      if (Math.max(top(X(i)), top(X(i + 1))) > th * 2) beam(t, a, b, d * 0.5, web * 0.8, tone(c, 0.94));
    }
    // узловые накладки
    for (let i = 0; i <= n; i++)
      for (const o of [-1, 1]) box(t, F, Math.max(-w / 2 + th, Math.min(w / 2 - th, X(i))), o * d * 0.32, th * 1.9, d * 0.06, th * 0.3, th * 1.5, tone(c, 0.9));
  }),

  arch_arch: solid((t, w, d, h, c, prop) => arcade(t, w, d, h, c, 1, prop('form'), prop('extra'))),
  arch_arcade: solid((t, w, d, h, c, prop) => arcade(t, w, d, h, c, prop('count'), prop('form'), prop('extra'))),

  arch_iwan: solid((t, w, d, h, c, prop, item, add) => {
    // пештак: высокая рама, в ней глубокая ниша со стрельчатым сводом; сквозь арку можно пройти
    const frameW = w * 0.13;
    const open = w * 0.62;
    const spring = h * 0.5;
    const back = d * 0.72;
    archWall(t, F, {
      centers: [0],
      open,
      w: w - 0.02,
      o0: -d / 2,
      o1: -d / 2 + back,
      y0: 0,
      spring,
      y1: h * 0.97,
      form: 'eastern',
      color: tone(c, 0.95),
      seg: 18,
    });
    for (const s of [-1, 1]) box(t, F, s * (w / 2 - frameW / 2), 0, frameW, d, 0, h, c, false);
    box(t, F, 0, 0, w - frameW * 2, d, h - frameW * 1.05, h, c);
    archivolt(t, F, { s: 0, open, o: -d / 2 + back, spring, form: 'eastern', color: tone(c, 1.06), band: w * 0.035, out: d * 0.07, key: false, seg: 18 });
    // угловые колонки
    for (const s of [-1, 1])
      lathe(
        t,
        s * (w / 2 - frameW - w * 0.028),
        d / 2 - d * 0.16,
        [
          [w * 0.022, 0],
          [w * 0.022, h * 0.86],
          [w * 0.032, h * 0.89],
          [0, h * 0.89],
        ],
        c,
        10,
      );
    if (!prop('extra')) return;
    const g = new Tris();
    const blue = ['#1f6f8f', '#2e9aa8', '#e3c77a'];
    const m = frameW * 0.56;
    const f = d / 2 - 0.004;
    // изразцовый пояс по раме: ромбы в ряд
    const n = Math.round((h * 0.94) / (m * 1.02));
    const tile = (x, y, k) => {
      box(g, F, x, f, m * 0.94, 0.024, y - m / 2 + 0.01, y + m / 2 - 0.01, blue[k % 2]);
      plate(
        g,
        F,
        x,
        f + 0.012,
        [
          [0, y - m * 0.34],
          [m * 0.34, y],
          [0, y + m * 0.34],
          [-m * 0.34, y],
        ],
        0.008,
        blue[2],
      );
    };
    for (const s of [-1, 1]) for (let i = 0; i < n; i++) tile(s * (w / 2 - frameW / 2), m * 0.7 + ((h - m * 1.1) * i) / n, i);
    const nx = Math.max(2, Math.round((w - frameW * 2) / (m * 1.02)));
    for (let i = 0; i < nx; i++) tile(-(w - frameW * 2) / 2 + ((w - frameW * 2) * (i + 0.5)) / nx, h - frameW * 0.52, i);
    add(g, null, { paint: 'glaze' });
  }),

  arch_cornice: solid((t, w, d, h, c, prop) => {
    // профиль от стены: полка, четвертной вал, выносная плита
    const o = (k) => -d / 2 + (d * k) / 2;
    const step = [
      [0.2, 0, 0.16],
      [0.34, 0.16, 0.26],
      [0.42, 0.42, 0.56],
      [0.86, 0.6, 0.8],
      [1, 0.8, 1],
    ];
    for (const [k, y0, y1] of step) box(t, F, 0, o(k), w - (1 - k) * 0.004, d * k, h * y0, h * y1, c);
    box(t, F, 0, o(0.24), w - 0.006, d * 0.24, h * 0.24, h * 0.44, tone(c, 0.95), false);
    box(t, F, 0, o(0.6), w - 0.005, d * 0.6, h * 0.54, h * 0.62, c);
    if (!prop('extra')) return;
    const n = Math.min(80, Math.max(1, Math.round(w / Math.max(0.09, h * 0.42))));
    for (let i = 0; i < n; i++) box(t, F, -w / 2 + (w * (i + 0.5)) / n, -d / 2 + d * 0.33, (w / n) * 0.55, d * 0.18, h * 0.27, h * 0.43, c);
  }),

  arch_pediment: solid((t, w, d, h, c, prop) => gable(t, F, 0, -d / 2, d / 2, w, 0, h, c, { form: prop('form'), medal: prop('extra') })),

  arch_portico: solid((t, w, d, h, c, prop, item) => {
    const foot = item.foot || 0;
    const r = porticoRadius(item);
    const n = prop('count');
    const y0 = Math.min(0.12, h * 0.03);
    const flatTop = prop('form') === 'flat';
    const roof = flatTop ? Math.min(1, h * 0.18) : Math.min(h * 0.24, w * 0.22);
    const ent = Math.min(h * 0.13, 0.75);
    const top = h - roof - ent;
    // площадка до земли
    box(t, F, 0, 0, w, d, foot > 0.02 ? -foot : 0, 0.02, tone(c, 0.82), false);
    box(t, F, 0, -0.01, w - 0.04, d - 0.03, 0.02, y0, tone(c, 0.9), false);
    const z = d / 2 - r * 1.3;
    for (const p of colonnadeSpots(w - r * 0.6, d, 'line', n, r))
      orderColumn(t, p.x, z, r, y0, top, c, { order: prop('order'), flutes: prop('flutes') && n <= 12, seg: n > 8 ? 12 : 18 });
    // у стены — плоские пилястры за крайними колоннами
    for (const s of [-1, 1]) box(t, F, s * (w / 2 - r * 1.3), -d / 2 + r * 0.3, r * 1.5, r * 0.6, y0, top, c, false);
    entablature(t, F, 0, 0, w, d, top, top + ent, c);
    if (flatTop) {
      box(t, F, 0, 0, w * 0.97, d * 0.97, top + ent, top + ent + 0.05, tone(c, 0.93));
      const dd = Math.min(0.24, r);
      balustrade(t, F, 0, d / 2 - dd * 0.8, w * 0.96, dd, top + ent + 0.05, h, c, { square: true });
      for (const s of [-1, 1])
        balustrade(t, F.move(s * (w * 0.48 - dd / 2), -dd * 0.9, 90), 0, 0, d - dd * 2, dd, top + ent + 0.05, h, c, { posts: false, square: true });
    } else gable(t, F, 0, -d / 2, d / 2, w, top + ent, roof, c);
  }),

  arch_dome: solid((t, w, d, h, c, prop, item, add) => {
    const form = prop('form');
    const R = Math.min(w, d) / 2;
    const stone = new Tris();
    const pale = '#ece5d6';
    let y = 0;
    let r = R * 0.94;
    if (prop('extra')) {
      const dh = h * 0.32;
      r = R * 0.86;
      lathe(
        stone,
        0,
        0,
        [
          [R * 0.98, 0],
          [R * 0.98, dh * 0.1],
          [r, dh * 0.16],
          [r, dh * 0.82],
          [R * 0.93, dh * 0.88],
          [R * 0.99, dh * 0.94],
          [R * 0.99, dh],
          [0, dh],
        ],
        pale,
        32,
      );
      const n = 12;
      for (let i = 0; i < n; i++) {
        const S = at(0, 0, (i / n) * 360).move(0, r * Math.cos(Math.PI / 32));
        const pw = ((TAU * r) / n) * 0.42;
        pane(stone, S, 0, 0.022, pw, dh * 0.24, dh * 0.5, PANE);
        archivolt(stone, S, {
          s: 0,
          open: pw,
          o: -0.03,
          spring: dh * 0.74 - pw / 2,
          form: 'round',
          color: tone(pale, 1.04),
          band: pw * 0.16,
          out: 0.07,
          key: false,
          seg: 8,
        });
        const P = at(0, 0, ((i + 0.5) / n) * 360).move(0, r);
        box(stone, P, 0, 0.0, pw * 0.36, 0.1, dh * 0.16, dh * 0.82, tone(pale, 1.03), false);
      }
      y = dh;
      r = R * 0.9;
    }
    const fin = Math.min(h * 0.18, R * 0.5);
    const hd = h - y - fin * 0.92;
    const curve = domeCurve(form, r, y, hd);
    if (form === 'onion') curve.unshift([r * 0.66, y]);
    if (form === 'ribbed') {
      // дольки: рёбра поверх гладкого купола
      lathe(t, 0, 0, curve, (k, i) => tone(c, i % 4 < 2 ? 1 : 0.92), 32);
      domeRibs(t, curve, 16, R * 0.055, tone(c, 1.08));
    } else if (form === 'eastern') {
      const deep = '#1c5f82';
      lathe(t, 0, 0, curve, (k, i) => (k === 1 || k === 3 ? tone(i % 2 ? '#e3c77a' : deep, 1) : tone(c, i % 2 ? 1 : 0.9)), 36);
    } else lathe(t, 0, 0, curve, c, 36);
    const g = new Tris();
    finial(g, 0, 0, h - fin, fin, '#d2a63f');
    add(g, null, { paint: 'gold' });
    if (stone.pos.length) add(stone, null, { paint: 'masonry' });
  }),

  arch_spire: solid((t, w, d, h, c, prop, item, add) => {
    const R = Math.min(w, d) / 2;
    const form = prop('form');
    const n = form === 'round' ? 24 : 8;
    const stone = new Tris();
    const pale = '#ece5d6';
    const base = Math.min(h * 0.1, R);
    prism(stone, ngon(R, form === 'round' ? 24 : 8, Math.PI / 8), 0, base * 0.55, pale);
    prism(stone, ngon(R * 0.9, form === 'round' ? 24 : 8, Math.PI / 8), base * 0.55, base, tone(pale, 0.94));
    add(stone, null, { paint: 'masonry' });
    const [r, tip] = form === 'needle' ? [R * 0.42, h * 0.86] : [R * 0.84, h * 0.9];
    const y = (k) => base + (tip - base) * k;
    if (form === 'oct') {
      const pt = (i, rr, yy) => [Math.cos(((i + 0.5) / n) * TAU) * rr, yy, Math.sin(((i + 0.5) / n) * TAU) * rr];
      for (let i = 0; i < n; i++) {
        const out = [Math.cos(((i + 1) / n) * TAU), 0.2, Math.sin(((i + 1) / n) * TAU)];
        quad(t, pt(i, r, base), pt(i + 1, r, base), pt(i + 1, r * 0.62, y(0.12)), pt(i, r * 0.62, y(0.12)), out, tone(c, i % 2 ? 1 : 0.9));
        quad(t, pt(i, r * 0.62, y(0.12)), pt(i + 1, r * 0.62, y(0.12)), pt(i + 1, 0.02, tip), pt(i, 0.02, tip), out, tone(c, i % 2 ? 1 : 0.9));
      }
    } else
      lathe(
        t,
        0,
        0,
        [
          [r, base],
          [r * 0.66, y(0.1)],
          [0.02, tip],
        ],
        c,
        24,
      );
    if (form === 'needle')
      for (const [k, s] of [
        [0.1, 1],
        [0.28, 0.72],
        [0.45, 0.5],
      ])
        lathe(
          t,
          0,
          0,
          Array.from({ length: 9 }, (_, i) => [Math.sin((i / 8) * Math.PI) * R * 0.6 * s, y(k) - Math.cos((i / 8) * Math.PI) * R * 0.6 * s]),
          tone(c, 1.04),
          16,
        );
    finial(t, 0, 0, tip - h * 0.012, h - tip + h * 0.012, c);
  }),

  arch_turret: solid((t, w, d, h, c, prop, item, add) => {
    const R = Math.min(w, d) / 2;
    const n = prop('form') === 'octagon' ? 8 : 24;
    const a0 = Math.PI / n;
    const foot = item.foot || 0;
    const top = h * 0.72;
    const r = R * 0.84;
    const roof = new Tris();
    prism(t, ngon(R * 0.9, n, a0), foot > 0.02 ? -foot : 0, Math.min(0.5, h * 0.08), tone(c, 0.8), false);
    const wallY = Math.min(0.5, h * 0.08);
    prism(t, ngon(r, n, a0), wallY, top, c, false);
    const floors = Math.max(1, Math.round(top / 3));
    for (let k = 1; k < floors; k++) band(t, ngon(r, n, a0), R * 0.05, (top * k) / floors - 0.08, (top * k) / floors + 0.06, tone(c, 1.03));
    band(t, ngon(r, n, a0), R * 0.07, top - 0.4, top - 0.3, tone(c, 1.03));
    band(t, ngon(r, n, a0), R * 0.12, top - 0.22, top, tone(c, 1.03));
    const m = 8;
    const ap = r * Math.cos(a0);
    for (let i = 0; i < m; i++) {
      const S = at(0, 0, (i / m) * 360).move(0, n === 8 ? ap : r * Math.cos(Math.PI / n) + 0.002);
      for (let k = 0; k < floors; k++) {
        const y0 = (top * k) / floors + (k ? 0.75 : 0.95);
        const wh = Math.min(1.5, top / floors - 1.5);
        if (wh < 0.4) continue;
        const pw = Math.min(0.55, r * 0.46);
        pane(t, S, 0, 0.024, pw, y0, wh, PANE);
        archivolt(t, S, { s: 0, open: pw, o: -0.05, spring: y0 + wh - pw / 2, form: 'round', color: tone(c, 1.04), band: 0.07, out: 0.11, key: false, seg: 8 });
        for (const s of [-1, 1]) box(t, S, s * (pw / 2 + 0.035), 0, 0.07, 0.11, y0, y0 + wh - pw / 2, tone(c, 1.04), false);
        box(t, S, 0, 0.02, pw + 0.24, 0.16, y0 - 0.09, y0, tone(c, 1.04));
      }
    }
    // шатёр с чуть загнутым свесом
    const rc = '#7a4334';
    const fin = (h - top) * 0.2;
    const tip = h - fin * 0.9;
    const prof = [
      [R * 0.6, top - 0.012],
      [R * 0.99, top - 0.03],
      [R, top + 0.02],
      [R * 0.74, top + (tip - top) * 0.26],
      [0.03, tip],
    ];
    if (n === 24) lathe(roof, 0, 0, prof, (k, i) => tone(rc, i % 2 ? 1 : 0.93), 24);
    else {
      const p = (i, [rr, y]) => [Math.cos(((i + 0.5) / n) * TAU) * rr, y, Math.sin(((i + 0.5) / n) * TAU) * rr];
      for (let k = 0; k + 1 < prof.length; k++)
        for (let i = 0; i < n; i++)
          quad(
            roof,
            p(i, prof[k]),
            p(i + 1, prof[k]),
            p(i + 1, prof[k + 1]),
            p(i, prof[k + 1]),
            [Math.cos(((i + 1) / n) * TAU), k ? 0.6 : -3, Math.sin(((i + 1) / n) * TAU)],
            tone(rc, i % 2 ? 1 : 0.92),
          );
    }
    finial(roof, 0, 0, h - fin, fin, '#d2a63f');
    add(roof, null, { paint: 'lacquer' });
  }),

  arch_bay: solid((t, w, d, h, c, prop, item, add) => {
    const foot = item.foot || 0;
    const plan = (kw, kd) => bayPlan(w * kw, d * kd, prop('form')).map(([x, z]) => ({ x, y: z - (d - d * kd) / 2 }));
    const body = plan(0.94, 0.92);
    const [sill, head] = [Math.min(0.85, h * 0.3), h - Math.min(0.42, h * 0.14)];
    prism(t, body, foot > 0.02 ? -foot : 0.1, sill, c, true);
    if (!(foot > 0.02)) prism(t, plan(0.8, 0.8), 0, 0.1, tone(c, 0.95), true);
    prism(t, body, head, h - 0.12, c, true);
    prism(t, plan(1, 1), h - 0.14, h, tone(c, 1.02), true);
    prism(t, plan(0.975, 0.965), sill - 0.07, sill, tone(c, 1.03), true);
    prism(t, plan(0.97, 0.955), head, head + 0.09, tone(c, 1.03), true);
    // стойки по углам, стекло с переплётом
    const glass = new Tris();
    const bars = new Tris();
    const open = body.filter((p) => p.y > -d / 2 + 1e-6 || prop('form') !== 'round');
    const post = prop('form') === 'round' ? 0.07 : 0.12;
    const line = [...open];
    for (let i = 0; i < body.length; i++) {
      const [a, b] = [body[i], body[(i + 1) % body.length]];
      if (a.y < -d / 2 + 1e-6 && b.y < -d / 2 + 1e-6) continue; // спинка у стены
      const L = Math.hypot(b.x - a.x, b.y - a.y);
      const [ux, uz] = [(b.x - a.x) / L, (b.y - a.y) / L];
      let [nx, nz] = [uz, -ux];
      if (nx * ((a.x + b.x) / 2) + nz * ((a.y + b.y) / 2 + d / 2) < 0) [nx, nz] = [-nx, -nz];
      const P = (s, k, y) => [a.x + ux * s - nx * k, y, Math.max(-d / 2 + 0.03, a.y + uz * s - nz * k)];
      quad(glass, P(0, 0.06, sill), P(L, 0.06, sill), P(L, 0.06, head), P(0, 0.06, head), [nx, 0, nz], '#9cc4d8');
      const bar = (s0, s1, y0, y1) => beam(bars, P((s0 + s1) / 2, 0.06, y0), P((s0 + s1) / 2, 0.06, y1), Math.abs(s1 - s0), 0.05, '#f4f2ec');
      const hbar = (y, th) => beam(bars, P(0.03, 0.06, y), P(L - 0.03, 0.06, y), 0.045, th, '#f4f2ec');
      const m = L > 1.1 ? Math.round(L / 0.65) : 1;
      for (let k = 1; k < m; k++) bar((L * k) / m - 0.025, (L * k) / m + 0.025, sill, head);
      hbar(sill + 0.03, 0.06);
      hbar(head - 0.03, 0.06);
      if (head - sill > 1.1) hbar(head - (head - sill) * 0.27, 0.045);
    }
    for (const p of line) {
      const k = post / 2;
      box(t, F, p.x * (1 - k / (w / 2)), Math.max(-d / 2 + k, p.y - k), post, post, sill, head, c, false);
    }
    add(bars, null, { paint: 'lacquer' });
    add(glass, null, { glass: true });
  }),

  arch_buttress: solid((t, w, d, h, c, prop, item) => {
    const foot = item.foot || 0;
    const y0 = foot > 0.02 ? -foot : 0;
    const z = -d / 2;
    if (prop('form') === 'slope') {
      const prof = [
        [0, y0],
        [d, y0],
        [d, Math.min(0.5, h * 0.14)],
        [d * 0.86, Math.min(0.62, h * 0.18)],
        [d * 0.24, h * 0.94],
        [0, h],
      ];
      plate(
        t,
        F.move(0, 0, 90),
        0,
        -w / 2,
        prof.map(([o, y]) => [z + o, y]),
        w,
        c,
      );
      return;
    }
    // ступени: каждая выше — короче, сверху скошенный слив
    const tiers = [
      [1, 0, 0.36],
      [0.68, 0.36, 0.7],
      [0.38, 0.7, 0.94],
    ];
    tiers.forEach(([k, a, b], i) => {
      const ww = w * (1 - i * 0.07);
      box(t, F, 0, z + (d * k) / 2, ww, d * k, i ? h * a : y0, h * b - d * 0.1, c, false);
      const inner = tiers[i + 1]?.[0] ?? 0;
      const [yb, yt] = [h * b - d * 0.1, h * b + (i === 2 ? h * 0.06 : d * 0.04)];
      plate(
        t,
        F.move(0, 0, 90),
        0,
        -ww / 2 - 0.012,
        [
          [z + d * k, yb],
          [z + d * inner, yb],
          [z + d * inner, yt],
        ],
        ww + 0.024,
        tone(c, 1.05),
      );
    });
  }),

  arch_rosette: solid((t, w, d, h, c, prop) => {
    // лепнина под потолком: пояса и лепестки смотрят вниз
    const k = d / w;
    const flat = new Tris();
    const R = w / 2;
    const y = (v) => h * (1 - v);
    lathe(
      flat,
      0,
      0,
      [
        [0, y(0.98)],
        [R * 0.1, y(0.92)],
        [R * 0.17, y(0.6)],
        [R * 0.2, y(0.45)],
        [R * 0.86, y(0.36)],
        [R * 0.9, y(0.62)],
        [R * 0.95, y(0.62)],
        [R, y(0.3)],
        [R, y(0)],
      ].reverse(),
      c,
      36,
    );
    const n = prop('count');
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU;
      const P = (r, s, v) => [Math.cos(a) * r - Math.sin(a) * s, y(v), Math.sin(a) * r + Math.cos(a) * s];
      const m = (Math.PI * R * 0.62) / n;
      const mid = P(R * 0.5, 0, 0.92);
      const rim = [
        P(R * 0.21, 0, 0.5),
        P(R * 0.4, m * 0.7, 0.42),
        P(R * 0.68, m * 0.75, 0.42),
        P(R * 0.83, 0, 0.42),
        P(R * 0.68, -m * 0.75, 0.42),
        P(R * 0.4, -m * 0.7, 0.42),
      ];
      for (let j = 0; j < 6; j++) facet(flat, mid, rim[j], rim[(j + 1) % 6], [0, -1, 0], tone(c, j % 2 ? 1 : 0.96));
    }
    for (let i = 0; i < flat.pos.length; i += 3) flat.pos[i + 2] *= k;
    for (const key of ['pos', 'nor', 'uv', 'col']) for (const v of flat[key]) t[key].push(v);
  }),

  arch_balustrade: solid((t, w, d, h, c, prop) => balustrade(t, F, 0, 0, w, d, 0, h, c, { square: prop('form') === 'square' })),

  arch_steps: solid((t, w, d, h, c, prop) => {
    const n = prop('count');
    const form = prop('form');
    const rise = h / n;
    const tint = (i) => tone(c, i % 2 ? 1 : 0.95);
    if (form === 'round') {
      for (let i = 0; i < n; i++) {
        const k = i / n;
        const [rx, rz] = [(w / 2) * (1 - k * 0.6), d * (1 - k * 0.75)];
        const p = Array.from({ length: 21 }, (_, j) => ({ x: Math.cos((j / 20) * Math.PI) * rx, y: -d / 2 + Math.sin((j / 20) * Math.PI) * rz }));
        prism(t, p, i * rise, (i + 1) * rise, tint(i));
      }
      return;
    }
    const cheek = form === 'side' ? Math.min(0.42, w * 0.12) : 0;
    const run = form === 'open' ? Math.min(d, w / 2) / (n + 0.5) : d / (n + 0.6);
    for (let i = 0; i < n; i++) {
      const k = i * run;
      box(t, F, 0, -k / 2, form === 'open' ? w - k * 2 : w - cheek * 2, d - k, i * rise, (i + 1) * rise, tint(i), false);
    }
    if (!cheek) return;
    for (const s of [-1, 1]) {
      const x = s * (w / 2 - cheek / 2);
      box(t, F, x, -d * 0.14, cheek * 0.94, d * 0.72, 0, h - 0.02, tone(c, 0.9), false);
      box(t, F, x, -d * 0.14, cheek, d * 0.72 + 0.04, h - 0.02, h, c);
      box(t, F, x, d * 0.36, cheek * 0.94, d * 0.27, 0, h * 0.52, tone(c, 0.9), false);
      box(t, F, x, d * 0.36, cheek, d * 0.28, h * 0.52, h * 0.52 + 0.06, c);
    }
  }),

  arch_glazed: solid((t, w, d, h, c, prop, item, add) => {
    const form = prop('form');
    const n = prop('count');
    const glass = new Tris();
    const rows = Math.max(1, Math.round(h / 1.7));
    const b = Math.min(d * 0.9, 0.12);
    const z = form === 'slats' ? -d * 0.2 : 0;
    box(glass, F, 0, z, w - 0.02, 0.02, 0.03, h - 0.03, '#9cc4d8');
    if (form === 'spider') {
      // стёкла держат «пауки» на рёбрах из стекла за фасадом
      box(t, F, 0, 0, w, b, 0, 0.06, c);
      box(t, F, 0, 0, w, b, h - 0.06, h, c);
      for (let i = 0; i <= n; i++) {
        const x = -w / 2 + 0.05 + ((w - 0.1) * i) / n;
        rod(t, F.p(x, -d * 0.36, 0.05), F.p(x, -d * 0.36, h - 0.05), 0.024, c, 10);
        for (let k = 1; k < rows * 2; k++) {
          const y = (h * k) / (rows * 2);
          rod(t, F.p(x, -d * 0.36, y), F.p(x, -0.02, y), 0.014, c, 6);
          for (const s of [-1, 1])
            for (const u of [-1, 1]) if (Math.abs(x + s * 0.09) < w / 2) rod(t, F.p(x, -0.03, y), F.p(x + s * 0.09, 0.016, y + u * 0.09), 0.011, c, 5, 0.016);
        }
      }
    } else {
      for (let i = 0; i <= n; i++) box(t, F, -w / 2 + 0.03 + ((w - 0.06) * i) / n, z, 0.06, i % n ? b : b * 1.1, 0, h, c, false);
      for (let k = 0; k <= rows; k++) box(t, F, 0, z, w - 0.01, b * 0.82, Math.max(0, (h * k) / rows - 0.03), Math.min(h, (h * k) / rows + 0.03), c);
      if (form === 'slats') {
        const m = Math.round(h / 0.22);
        for (let k = 1; k < m; k++) box(t, F, 0, d * 0.3, w - 0.01, d * 0.36, (h * k) / m - 0.008, (h * k) / m + 0.012, tone(c, 1.35));
        for (let i = 0; i <= n; i++) box(t, F, -w / 2 + 0.03 + ((w - 0.06) * i) / n, d * 0.1, 0.02, d * 0.3, 0.02, h - 0.02, c, false);
      }
    }
    add(glass, null, { glass: true });
  }),

  arch_skylight: solid((t, w, d, h, c, prop, item, add) => {
    const form = prop('form');
    const n = prop('count');
    const glass = new Tris();
    const curb = Math.min(0.28, h * 0.35);
    const [a, b] = [w / 2, d / 2];
    for (const s of [-1, 1]) {
      box(t, F, 0, s * (b - 0.05), w, 0.1, 0, curb, tone(c, 0.92));
      box(t, F, s * (a - 0.05), 0, 0.1, d - 0.2, 0, curb - 0.002, tone(c, 0.92));
    }
    const [ga, gb] = [a - 0.05, b - 0.05];
    const G = '#a9cfe0';
    if (form === 'pyramid') {
      const apex = [0, h - 0.03, 0];
      const q = [
        [-ga, curb, -gb],
        [ga, curb, -gb],
        [ga, curb, gb],
        [-ga, curb, gb],
      ];
      const outs = [
        [0, 1, -1],
        [1, 1, 0],
        [0, 1, 1],
        [-1, 1, 0],
      ];
      for (let i = 0; i < 4; i++) {
        const [p, r] = [q[i], q[(i + 1) % 4]];
        facet(glass, p, r, apex, outs[i], G);
        beam(t, p, apex, 0.05, 0.05, c);
        for (let k = 1; k < 3; k++) {
          const m = p.map((v, j) => v + ((r[j] - v) * k) / 3);
          // импост поднимается от борта к ребру пирамиды
          const from = k === 1 ? p : r;
          beam(
            t,
            m,
            from.map((v, j) => v + (apex[j] - v) * 0.66),
            0.035,
            0.035,
            c,
          );
        }
      }
      return add(glass, null, { glass: true });
    }
    const top = h - 0.03;
    const prof =
      form === 'vault'
        ? Array.from({ length: 9 }, (_, i) => [-gb * Math.cos((i / 8) * Math.PI), curb + (top - curb) * Math.sin((i / 8) * Math.PI)])
        : [
            [-gb, curb],
            [0, top],
            [gb, curb],
          ];
    for (let i = 0; i + 1 < prof.length; i++) {
      const [p, q] = [prof[i], prof[i + 1]];
      quad(glass, F.p(-ga, ...p), F.p(ga, ...p), F.p(ga, ...q), F.p(-ga, ...q), F.v(0, (p[0] + q[0]) / 2, 0.3), G);
      for (let k = 0; k <= n; k++) beam(t, F.p(-ga + (2 * ga * k) / n, ...p), F.p(-ga + (2 * ga * k) / n, ...q), 0.04, 0.05, c);
      for (const s of [-1, 1]) facet(glass, F.p(s * ga, 0, curb), F.p(s * ga, ...p), F.p(s * ga, ...q), F.v(s, 0, 0), G);
    }
    beam(t, F.p(-ga, 0, top), F.p(ga, 0, top), 0.06, 0.06, c);
    add(glass, null, { glass: true });
  }),

  arch_membrane: solid((t, w, d, h, c, prop, item, add) => {
    const frame3 = new Tris();
    const [a, b] = [w / 2 - 0.12, d / 2 - 0.12];
    const M = '#8b9298';
    const n = 14;
    const sail = prop('form') === 'sail';
    const y = sail
      ? // гипар: две мачты высокие, две низкие, полотно провисает к середине
        (u, v) => h * (0.7 + 0.24 * (2 * u - 1) * (2 * v - 1)) - h * 0.03
      : (u, v) => {
          const r = Math.min(1, Math.hypot(2 * u - 1, 2 * v - 1) / 1.02);
          return h * (0.6 + 0.36 * (1 - r) ** 2.1);
        };
    // край вырезан дугой — трос натягивает полотно к углам
    const pull = (u, v) => {
      const e = 0.16;
      const x = (2 * u - 1) * a * (1 - e * (1 - (2 * v - 1) ** 2) * Math.abs(2 * u - 1));
      const z = (2 * v - 1) * b * (1 - e * (1 - (2 * u - 1) ** 2) * Math.abs(2 * v - 1));
      return [x, y(u, v), z];
    };
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        const [p, q, r, s] = [pull(i / n, j / n), pull((i + 1) / n, j / n), pull((i + 1) / n, (j + 1) / n), pull(i / n, (j + 1) / n)];
        const col = tone(c, (i + (sail ? 0 : j)) % 2 ? 1 : 0.985);
        facet(t, p, q, r, [0, 1, 0], col);
        facet(t, p, r, s, [0, 1, 0], col);
      }
    }
    for (const [u, v] of [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ]) {
      const p = pull(u, v);
      const [sx, sz] = [Math.sign(p[0]), Math.sign(p[2])];
      rod(frame3, [p[0] * 0.98 + sx * 0.05, 0, p[2] * 0.98 + sz * 0.05], [p[0] + sx * 0.02, p[1] + h * 0.03, p[2] + sz * 0.02], 0.07, M, 12, 0.05);
      lathe(
        frame3,
        p[0] * 0.98 + sx * 0.02,
        p[2] * 0.98 + sz * 0.02,
        [
          [0.14, 0],
          [0.14, 0.03],
          [0, 0.03],
        ],
        M,
        12,
      );
    }
    if (!sail) rod(frame3, [0, 0, 0], [0, h, 0], 0.09, M, 14, 0.05);
    add(frame3, null, { paint: 'metal' });
  }),

  arch_vault: solid((t, w, d, h, c, prop) => {
    const form = prop('form');
    const th = Math.min(0.16, h * 0.08);
    const H = h - th;
    const [a, b] = [w / 2, d / 2];
    const round = (u) => Math.sqrt(Math.max(0, 1 - u * u));
    const n = 16;
    const low = tone(c, 0.94);
    if (form === 'barrel') {
      const p = (i, k) => [-a * Math.cos((i / n) * Math.PI) * (k ? 1 : 1 - th / a), (k ? h : H) * Math.sin((i / n) * Math.PI)];
      for (let i = 0; i < n; i++) {
        const [p0, p1, q0, q1] = [p(i, 0), p(i + 1, 0), p(i, 1), p(i + 1, 1)];
        const mid = [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2 + 0.01];
        quad(t, F.p(p0[0], -b, p0[1]), F.p(p1[0], -b, p1[1]), F.p(p1[0], b, p1[1]), F.p(p0[0], b, p0[1]), F.v(-mid[0], 0, -mid[1]), low);
        quad(t, F.p(q0[0], -b, q0[1]), F.p(q1[0], -b, q1[1]), F.p(q1[0], b, q1[1]), F.p(q0[0], b, q0[1]), F.v(mid[0], 0, mid[1]), c);
        for (const s of [-1, 1])
          quad(t, F.p(p0[0], s * b, p0[1]), F.p(p1[0], s * b, p1[1]), F.p(q1[0], s * b, q1[1]), F.p(q0[0], s * b, q0[1]), F.v(0, s, 0), c);
      }
      // подпружные арки
      const m = Math.max(1, Math.round(d / 2));
      for (let k = 0; k <= m; k++) {
        const o = -b + 0.12 + ((d - 0.24) * k) / m;
        sweep(
          t,
          Array.from({ length: 13 }, (_, i) =>
            F.p(-(a - th - 0.02) * Math.cos((i / 12) * Math.PI), o, Math.max(0.03, (H - 0.03) * Math.sin((i / 12) * Math.PI))),
          ),
          () => [0.2, 0.07],
          tone(c, 1.03),
        );
      }
      return;
    }
    const f = form === 'cross' ? (u, v) => Math.max(round(u), round(v)) : (u, v) => Math.sqrt(Math.max(0, 1 - (u * u + v * v) / 2));
    // у углов крестового свода высоты падают круто — точки сетки сгущены к краям
    const g = (i) => -Math.cos((i / n) * Math.PI);
    const P = (i, j, k) => [g(i) * a, f(g(i), g(j)) * H + k * th, g(j) * b];
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        for (const k of [0, 1]) {
          const [p, q, r, s] = [P(i, j, k), P(i + 1, j, k), P(i + 1, j + 1, k), P(i, j + 1, k)];
          const out = [0, k ? 1 : -1, 0];
          facet(t, p, q, r, out, k ? c : low);
          facet(t, p, r, s, out, k ? c : low);
        }
      }
      for (const j of [0, n]) {
        const z = j ? 1 : -1;
        quad(t, P(i, j, 0), P(i + 1, j, 0), P(i + 1, j, 1), P(i, j, 1), [0, 0, z], c);
        quad(t, P(j, i, 0), P(j, i + 1, 0), P(j, i + 1, 1), P(j, i, 1), [z, 0, 0], c);
      }
    }
    // рёбра по диагоналям
    if (form === 'cross')
      for (const s of [-1, 1])
        sweep(
          t,
          Array.from({ length: 17 }, (_, i) => [g(i) * (a - 0.1), Math.max(0.03, f(g(i), g(i)) * H - 0.02), s * g(i) * (b - 0.1)]),
          () => [0.14, 0.08],
          tone(c, 1.04),
        );
  }),
};

/** Арка и аркада: простенок с проёмами, наличники, импосты у пят, карниз поверху. */
function arcade(t, w, d, h, c, n, form, trim) {
  const { open, pier } = archSpans(w, n);
  const centers = Array.from({ length: n }, (_, i) => -w / 2 + pier + open / 2 + i * (open + pier));
  const cor = trim && n > 1 ? Math.min(0.24, h * 0.06) : 0;
  const rise = archRise(form) * (open / 2);
  const top = h - cor;
  const spring = Math.max(h * 0.2, top - rise - Math.max(0.24, h * 0.09));
  const squeeze = Math.min(1, (top - 0.08 - spring) / Math.max(0.01, rise));
  const dd = trim ? d - 0.15 : d;
  const kit = { form, seg: n > 6 ? 10 : 16 };
  if (squeeze < 1) kit.form = 'segment'; // высокой арке не хватает места — ставим пологую
  archWall(t, F, { centers, open, w: trim ? w - 0.04 : w, o0: -dd / 2, o1: dd / 2, y0: 0, spring, y1: top, color: c, ...kit });
  if (!trim) return;
  const bandW = Math.min(0.16, pier * 0.46);
  for (const s of centers)
    for (const dir of [-1, 1]) archivolt(t, F, { s, open, o: (dir * dd) / 2, spring, color: tone(c, 1.05), band: bandW, out: 0.04, dir, ...kit });
  // импост — полка, с которой начинается арка; цоколь опоры
  for (let i = 0; i <= n; i++) {
    const x = -w / 2 + pier / 2 + i * (open + pier);
    const edge = i === 0 || i === n;
    const pw = edge ? pier : pier + 0.06;
    box(t, F, edge ? x + (i ? -0.015 : 0.015) : x, 0, pw, d - 0.02, spring - 0.1, spring, tone(c, 1.05));
    box(t, F, edge ? x + (i ? -0.015 : 0.015) : x, 0, pw, d, 0, Math.min(0.3, h * 0.09), tone(c, 0.86));
  }
  if (cor) {
    box(t, F, 0, 0, w - 0.02, d - 0.05, top, top + cor * 0.55, c);
    box(t, F, 0, 0, w, d, top + cor * 0.55, h, tone(c, 1.04));
  }
}
