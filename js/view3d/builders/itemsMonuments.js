/**
 * 3D-модели раздела «Город и памятники»: статуи, фонтаны, фонари, остановки, дороги с толщиной и бордюром.
 * Формы — geometry/archShapes.js и geometry/landmark/shapes.js, планы дорог — model/catalogMonuments.js.
 * Локальная система — как у мебели: X — ширина, Y — вверх, Z — глубина, лицом к +Z.
 */
import { Tris } from '../../geometry/cityTris.js';
import { beam, blob, box, facet, jet, kyrgyzFlag, lathe, person, prism, quad, rider, rod } from '../../geometry/landmark/shapes.js';
import { band } from '../../geometry/landmark/kit.js';
import {
  FRONT,
  at,
  tone,
  orderColumn,
  entablature,
  archWall,
  archivolt,
  bust,
  domeCurve,
  finial,
  ngon,
  pedestal,
  plate,
  sitter,
} from '../../geometry/archShapes.js';
import { ROAD, triumphPiers, laneMarks, crossPlan, zebraMarks } from '../../model/catalogMonuments.js';
import { itemProp } from '../../model/itemProps.js';
import { kindOfItem } from './itemsArch.js';

const F = FRONT;
const TAU = Math.PI * 2;
const GRANITE = '#8d8883';
const DARK = '#2f3336';
const WHITE = '#f3f3ee';
const LIGHT = '#fff1cf';
const GLASS = '#9cc4d8';
const LEAF = '#5e8f4e';

/**
 * Обёртка: fn(наборы, w, d, h, цвет, prop, item). Наборы собираются по видам поверхности: at('stone')…
 * main — вид основного материала предмета.
 */
const model = (main, fn) => (add, w, d, h, c, item) => {
  const bins = new Map();
  const own = main || kindOfItem(item);
  const pick = (kind = own) => {
    if (!bins.has(kind)) bins.set(kind, new Tris());
    return bins.get(kind);
  };
  fn(pick, w, d, h, c, (key) => itemProp(item, key), item);
  for (const [kind, t] of bins) {
    if (!t.pos.length) continue;
    if (kind === 'glass') add(t, null, { glass: true });
    else if (kind === 'glow') add(t, null, { glow: true });
    else add(t, null, { paint: kind });
  }
};

/** Пятиконечная звезда: [[x, y], …]. */
const star = (r, k = 0.42, n = 5) =>
  Array.from({ length: n * 2 }, (_, i) => [Math.sin((i * Math.PI) / n) * r * (i % 2 ? k : 1), Math.cos((i * Math.PI) / n) * r * (i % 2 ? k : 1)]);

/** Плоская фигура на щите знака: точки по кругу. */
const disc = (r, n = 24, y = 0) => Array.from({ length: n }, (_, i) => [Math.cos((i / n) * TAU) * r, y + Math.sin((i / n) * TAU) * r]);

/** Кованая стойка с базой и утолщениями. */
function castPost(t, x, z, r, y0, y1, c) {
  const h = y1 - y0;
  lathe(
    t,
    x,
    z,
    [
      [r * 2.6, y0],
      [r * 2.6, y0 + h * 0.04],
      [r * 1.9, y0 + h * 0.07],
      [r * 1.7, y0 + h * 0.2],
      [r * 2.1, y0 + h * 0.22],
      [r * 1.1, y0 + h * 0.26],
      [r, y0 + h * 0.6],
      [r * 1.35, y0 + h * 0.62],
      [r * 0.85, y0 + h * 0.65],
      [r * 0.7, y1],
    ],
    c,
    12,
  );
}

/** Старинный фонарь-«корзинка»: светящийся стакан, рамка, крышка с шишкой. Низ — y, высота — h. */
function lantern(pick, x, z, y, h, r, c) {
  const m = pick('metal');
  lathe(
    pick('glow'),
    x,
    z,
    [
      [0, y + h * 0.1],
      [r * 0.58, y + h * 0.1],
      [r * 0.86, y + h * 0.62],
      [0, y + h * 0.62],
    ],
    LIGHT,
    6,
  );
  lathe(
    m,
    x,
    z,
    [
      [r * 0.2, y],
      [r * 0.66, y + h * 0.05],
      [r * 0.66, y + h * 0.1],
      [0, y + h * 0.1],
    ],
    c,
    6,
  );
  lathe(
    m,
    x,
    z,
    [
      [r * 0.8, y + h * 0.615],
      [r, y + h * 0.62],
      [r * 0.98, y + h * 0.66],
      [r * 0.34, y + h * 0.82],
      [r * 0.3, y + h * 0.87],
      [0, y + h],
    ],
    c,
    6,
  );
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    rod(
      m,
      [x + Math.cos(a) * r * 0.62, y + h * 0.08, z + Math.sin(a) * r * 0.62],
      [x + Math.cos(a) * r * 0.9, y + h * 0.64, z + Math.sin(a) * r * 0.9],
      r * 0.05,
      c,
      4,
    );
  }
}

/** Клумба: зелёная шапка и цветы. */
function flowers(pick, rx, rz, y, h, n = 14) {
  const t = pick('matte');
  blob(
    t,
    [0, y, 0],
    [
      [rx, 0, 0],
      [0, h * 0.85, 0],
      [0, 0, rz],
    ],
    LEAF,
    14,
  );
  const col = ['#d9527c', '#f0b429', '#e8e4dc', '#b064c4'];
  for (let i = 0; i < n; i++) {
    const a = i * 2.4;
    const k = Math.sqrt((i + 0.5) / n) * 0.86;
    const top = y + h * 0.84 * Math.sqrt(1 - k * k);
    const s = Math.min(rx, rz) * 0.15;
    blob(
      t,
      [Math.cos(a) * rx * k, top + h * 0.08, Math.sin(a) * rz * k],
      [
        [s, 0, 0],
        [0, s * 0.8, 0],
        [0, 0, s],
      ],
      col[i % 4],
      6,
    );
  }
}

/** Человек на постаменте: вид фигуры — свойство form. */
function figure(t, stone, form, w, d, y, room, c) {
  const k = room / (form === 'raised' ? 1.9 : 1.81);
  const G = F.move(0, 0);
  const legs = (S, hh) => {
    // шаг и пальто: ноги видны ниже полы
    const q = hh / 1.8;
    for (const s of [-1, 1]) {
      rod(t, S.p(s * 0.1 * q, s * 0.05 * q, y + 0.02), S.p(s * 0.1 * q, 0, y + 0.82 * q), 0.085 * q, c, 8, 0.115 * q);
      blob(t, S.p(s * 0.1 * q, s * 0.05 * q + 0.07 * q, y + 0.045 * q), [S.v(0.075 * q, 0, 0), [0, 0.05 * q, 0], S.v(0, 0.16 * q, 0)], c, 8);
    }
  };
  const man = (S, hh, arm) => {
    legs(S, hh);
    const q = hh / 1.8;
    const p = S.at(0, 0);
    lathe(
      t,
      p.x,
      p.y,
      [
        [0.255 * q, y + 0.55 * q],
        [0.2 * q, y + 0.95 * q],
        [0.265 * q, y + 1.32 * q],
        [0.24 * q, y + 1.42 * q],
        [0.09 * q, y + 1.5 * q],
        [0.075 * q, y + 1.58 * q],
      ],
      c,
      14,
    );
    blob(t, S.p(0, 0.015 * q, y + 1.66 * q), [S.v(0.1 * q, 0, 0), [0, 0.135 * q, 0], S.v(0, 0.12 * q, 0)], c, 12);
    // лацканы и пола пальто
    beam(t, S.p(0, 0.215 * q, y + 0.6 * q), S.p(0, 0.225 * q, y + 1.36 * q), 0.03 * q, 0.03 * q, tone(c, 0.8));
    for (const s of [-1, 1]) {
      const up = s === 1 && arm;
      const sh = S.p(s * 0.26 * q, 0, y + 1.36 * q);
      const el = up ? S.p(s * 0.42 * q, 0.16 * q, y + 1.5 * q) : S.p(s * 0.33 * q, 0.02 * q, y + 1.05 * q);
      const ha = up
        ? S.p(s * 0.46 * q, 0.42 * q, y + 1.8 * q)
        : S.p(s * (s === 1 ? 0.27 : 0.18) * q, (s === 1 ? 0.12 : 0.24) * q, y + (s === 1 ? 0.8 : 1.12) * q);
      rod(t, sh, el, 0.085 * q, c, 8, 0.07 * q);
      rod(t, el, ha, 0.07 * q, c, 8, 0.05 * q);
      blob(
        t,
        ha,
        [
          [0.055 * q, 0, 0],
          [0, 0.055 * q, 0],
          [0, 0, 0.055 * q],
        ],
        c,
        6,
      );
    }
  };
  if (form === 'bust') return bust(t, G, y, room * 0.97, c);
  if (form === 'sit') return sitter(t, G.move(0, 0.05 * room), y, room * 1.2, c, stone);
  if (form === 'woman') return person(t, G, y, room * 0.95, c, {});
  if (form === 'pair') {
    man(F.move(-w * 0.105, 0, 12), 1.8 * k, false);
    return man(F.move(w * 0.105, 0, -12), 1.8 * k * 0.94, false);
  }
  return man(G, 1.8 * k, form === 'raised');
}

/** Полотно с бордюрами по длинным сторонам. */
function carriageway(pick, w, d, c, curbs = true) {
  box(pick('asphalt'), F, 0, 0, w, d - (curbs ? ROAD.curbW * 2 : 0), 0, ROAD.top, c, false);
  if (curbs) for (const s of [-1, 1]) curb(pick, -w / 2, w / 2, s * (d / 2 - ROAD.curbW / 2));
}

/** Бортовой камень по прямой вдоль X — из блоков со швами. */
function curb(pick, x0, x1, z, along = true) {
  const t = pick('granite');
  const n = Math.max(1, Math.round((x1 - x0) / 1));
  const S = along ? F : F.move(0, 0, 90);
  for (let i = 0; i < n; i++) {
    const [a, b] = [x0 + ((x1 - x0) * i) / n, x0 + ((x1 - x0) * (i + 1)) / n];
    box(t, S, (a + b) / 2, z, b - a - (n > 1 ? 0.012 : 0), ROAD.curbW, 0, ROAD.curb, tone('#a9a59c', i % 2 ? 1 : 0.95), false);
  }
}

const paintLine = (t, x0, z0, x1, z1, color = WHITE, y = ROAD.top) =>
  box(t, F, (x0 + x1) / 2, (z0 + z1) / 2, Math.abs(x1 - x0), Math.abs(z1 - z0), y, y + ROAD.line, color, false);

export const MONUMENT_ITEMS = {
  mon_statue: model(null, (pick, w, d, h, c, prop) => {
    const stone = pick('granite');
    const S = '#8a5247';
    const form = prop('form');
    const base = h * (form === 'bust' ? 0.62 : 0.42);
    const k = form === 'bust' ? 0.34 : 0.56;
    const y = pedestal(
      stone,
      [
        [w, d, h * 0.03],
        [w * 0.84, d * 0.84, h * 0.03],
        [w * (k + 0.1), d * (k + 0.1), h * 0.05],
        [w * k, d * k, base - h * 0.14],
        [w * (k + 0.08), d * (k + 0.08), h * 0.03],
      ],
      0,
      S,
      ['#a39e95', '#979289'],
    );
    // табличка
    box(pick('bronze'), F, 0, (d * k) / 2, w * k * 0.56, 0.05, base * 0.5, base * 0.72, '#b08d4a');
    figure(pick(), S, form, w, d, y, h - y - (form === 'raised' ? h * 0.03 : 0), c);
  }),

  mon_rider: model(null, (pick, w, d, h, c, prop) => {
    const stone = pick('granite');
    const S = '#8d8883';
    const form = prop('form');
    const rear = form === 'rear';
    const base = h * 0.4;
    const y = pedestal(
      stone,
      [
        [w, d, h * 0.03],
        [w * 0.9, d * 0.92, h * 0.03],
        [w * 0.72, d * 0.8, h * 0.06],
        [w * 0.62, d * 0.74, base - h * 0.15],
        [w * 0.7, d * 0.79, h * 0.03],
      ],
      0,
      S,
      ['#a39e95', '#979289'],
    );
    box(pick('bronze'), F, 0, d * 0.37, w * 0.36, 0.06, base * 0.45, base * 0.7, '#b08d4a');
    // высота группы: шлем — 3,2 м при масштабе 1, на дыбах — выше
    const tall = rear ? 3.45 : form === 'banner' ? 4 : 3.05;
    const k = Math.min((h - y) / tall, (d * 0.5) / 1.65, (w * 0.5) / 0.72);
    rider(pick(), F.move(0, rear ? 0.15 * k : -0.05 * k), y, k, c, { rear: rear ? 24 : 0, banner: form === 'banner', sword: rear });
  }),

  mon_obelisk: model(null, (pick, w, d, h, c, prop) => {
    const t = pick();
    const form = prop('form');
    const steps = prop('extra')
      ? [
          [w, d, h * 0.02],
          [w * 0.86, d * 0.86, h * 0.02],
          [w * 0.72, d * 0.72, h * 0.02],
        ]
      : [];
    const y = pedestal(
      t,
      [...steps, [w * 0.52, d * 0.52, h * 0.12], [w * 0.58, d * 0.58, h * 0.02]],
      0,
      c,
      steps.map((_, i) => tone(c, 0.82 + i * 0.05)),
    );
    if (form === 'column') {
      const R = Math.min(w, d) * 0.21;
      const ball = R * 0.95;
      orderColumn(t, 0, 0, R, y, h - ball * 2.1, c, { order: 'corinth', flutes: true });
      lathe(
        pick('gold'),
        0,
        0,
        Array.from({ length: 11 }, (_, i) => [Math.sin((i / 10) * Math.PI) * ball, h - ball * 1.06 - Math.cos((i / 10) * Math.PI) * ball * 1.06]),
        '#d2a63f',
        20,
      );
      return;
    }
    const [r0, r1] = [Math.min(w, d) * 0.2, Math.min(w, d) * 0.125];
    const top = form === 'star' ? h * 0.84 : h * 0.93;
    const P = (r, yy, i) =>
      [
        [-r, yy, -r],
        [r, yy, -r],
        [r, yy, r],
        [-r, yy, r],
      ][i % 4];
    const out = [
      [0, 0.05, -1],
      [1, 0.05, 0],
      [0, 0.05, 1],
      [-1, 0.05, 0],
    ];
    const tip = form === 'star' ? top + r1 * 0.6 : h;
    for (let i = 0; i < 4; i++) {
      quad(t, P(r0, y, i), P(r0, y, i + 1), P(r1, top, i + 1), P(r1, top, i), out[i], c);
      facet(t, P(r1, top, i), P(r1, top, i + 1), [0, tip, 0], [out[i][0], 0.6, out[i][2]], tone(c, 1.08));
    }
    if (form === 'star') {
      const g = pick('gold');
      const R = Math.min(h * 0.075, w * 0.3);
      rod(g, [0, top, 0], [0, h - R * 2, 0], 0.04, '#d2a63f', 8);
      // звезда объёмная: ребро к зрителю
      const s = star(R).map(([x, v]) => [x, h - R + v]);
      for (const dir of [-1, 1])
        s.forEach((p, i) =>
          facet(g, [0, h - R, dir * R * 0.24], [p[0], p[1], 0], [s[(i + 1) % 10][0], s[(i + 1) % 10][1], 0], [0, 0, dir], tone('#d2a63f', i % 2 ? 1 : 0.86)),
        );
    }
    box(pick('bronze'), F, 0, d * 0.26, w * 0.3, 0.05, y - h * 0.1, y - h * 0.045, '#b08d4a');
  }),

  mon_stele: model(null, (pick, w, d, h, c, prop) => {
    const t = pick();
    const form = prop('form');
    const y = pedestal(
      t,
      [
        [w, d, 0.12],
        [w * 0.94, d * 0.78, 0.14],
      ],
      0,
      tone(c, 0.75),
    );
    const gold = pick('bronze');
    const lines = (x, o, ww, y0, n, step) => {
      for (let i = 0; i < n; i++) box(gold, F, x, o, ww * (i % 3 === 2 ? 0.6 : 0.92), 0.02, y0 - i * step, y0 - i * step + step * 0.38, '#d8b765');
    };
    if (form === 'trio') {
      [
        [-1, 0.8],
        [0, 1],
        [1, 0.86],
      ].forEach(([k, hh]) => {
        const S = F.move(k * w * 0.31, k ? -d * 0.05 : d * 0.08);
        const top = y + (h - y) * hh;
        const ww = w * 0.13;
        plate(
          t,
          S,
          0,
          -d * 0.12,
          [
            [-ww, y],
            [ww, y],
            [ww, top],
            [-ww, top - w * 0.05],
          ],
          d * 0.24,
          tone(c, k ? 0.94 : 1),
        );
        lines(k * w * 0.31, (k ? -d * 0.05 : d * 0.08) + d * 0.12, w * 0.2, y + (top - y) * 0.62, 6, (h - y) * 0.07);
      });
      return;
    }
    const n = form === 'wave' ? 18 : 1;
    const top = (u) => (form === 'wave' ? y + (h - y) * (0.8 + 0.2 * Math.sin(u * Math.PI * 1.7 + 0.5)) : h);
    const W = w * 0.86;
    const pts = [
      [-W / 2, y],
      [W / 2, y],
    ];
    for (let i = n; i >= 0; i--) pts.push([-W / 2 + (W * i) / n, top(i / n)]);
    const th = d * 0.34;
    for (let i = 0; i < n; i++) {
      const [a, b] = [-W / 2 + (W * i) / n, -W / 2 + (W * (i + 1)) / n];
      const [ya, yb] = [top(i / n), top((i + 1) / n)];
      for (const s of [-1, 1]) quad(t, F.p(a, (s * th) / 2, y), F.p(b, (s * th) / 2, y), F.p(b, (s * th) / 2, yb), F.p(a, (s * th) / 2, ya), F.v(0, s, 0), c);
      quad(t, F.p(a, -th / 2, ya), F.p(b, -th / 2, yb), F.p(b, th / 2, yb), F.p(a, th / 2, ya), [0, 1, 0], tone(c, 1.05));
    }
    for (const [s, e] of [
      [-1, top(0)],
      [1, top(1)],
    ])
      quad(t, F.p((s * W) / 2, -th / 2, y), F.p((s * W) / 2, th / 2, y), F.p((s * W) / 2, th / 2, e), F.p((s * W) / 2, -th / 2, e), F.v(s, 0, 0), c);
    lines(0, th / 2, W * 0.7, y + (h - y) * 0.58, 7, (h - y) * 0.065);
    plate(
      gold,
      F,
      0,
      th / 2,
      star((h - y) * 0.075).map(([x, v]) => [x, v + y + (h - y) * 0.7]),
      0.03,
      '#d8b765',
    );
  }),

  mon_arch: model(null, (pick, w, d, h, c, prop) => {
    const t = pick();
    const three = prop('form') === 'three';
    const piers = triumphPiers(w, three);
    const attic = h * 0.2;
    const ent = h * 0.1;
    const top = h - attic - ent;
    const o = d * 0.36;
    // главный проём выше боковых: стену собираем из трёх частей
    const wide = piers[three ? 2 : 1][0] - piers[three ? 1 : 0][1];
    const midW = three ? wide + (piers[1][1] - piers[1][0]) * 2 : w * 0.98;
    archWall(t, F, { centers: [0], open: wide, w: midW, o0: -o, o1: o, y0: 0, spring: top - wide / 2 - h * 0.06, y1: top, form: 'round', color: c, seg: 16 });
    if (three) {
      const side = piers[1][0] - piers[0][1];
      const sw = w * 0.99 - midW;
      for (const s of [-1, 1]) {
        const cx = s * (midW / 2 + sw / 4);
        const ox = s * (-(piers[0][1] + piers[1][0]) / 2) - cx;
        archWall(t, F, {
          centers: [ox],
          open: side,
          w: sw / 2 - 0.004,
          o0: -o + 0.03,
          o1: o - 0.03,
          y0: 0,
          spring: top * 0.5 - side / 2,
          y1: top,
          form: 'round',
          color: tone(c, 0.97),
          seg: 12,
          s: cx,
        });
        for (const dir of [-1, 1]) {
          archivolt(t, F, {
            s: cx + ox,
            open: side,
            o: dir * (o - 0.03),
            spring: top * 0.5 - side / 2,
            form: 'round',
            color: tone(c, 1.06),
            band: side * 0.12,
            out: 0.07,
            dir,
            seg: 12,
          });
          // барельеф над боковым проёмом
          box(t, F, cx + ox, dir * (o - 0.03), side * 1.1, 0.1, top * 0.64, top * 0.84, tone(c, 0.86));
          box(t, F, cx + ox, dir * (o - 0.03), side * 1.0, 0.16, top * 0.66, top * 0.82, tone(c, 0.95));
        }
      }
    }
    for (const dir of [-1, 1])
      archivolt(t, F, {
        s: 0,
        open: wide,
        o: dir * o,
        spring: top - wide / 2 - h * 0.06,
        form: 'round',
        color: tone(c, 1.06),
        band: wide * 0.09,
        out: 0.1,
        dir,
        seg: 16,
      });
    // колонны на цоколях перед опорами
    const R = Math.min(w * 0.032, d * 0.075);
    const base = h * 0.12;
    for (const [x0, x1] of piers) {
      const x = (x0 + x1) / 2;
      for (const s of [-1, 1]) {
        const z = s * (d / 2 - R * 1.3);
        box(t, F, x, s * (d / 2 - R * 1.2), Math.min(R * 2.6, x1 - x0), R * 2.4, 0, base, tone(c, 0.93), true);
        orderColumn(t, x, z, R, base, top, c, { order: prop('order'), seg: 10 });
      }
    }
    entablature(t, F, 0, 0, w, d, top, top + ent, c);
    box(t, F, 0, 0, w * 0.96, d * 0.8, top + ent, h - attic * 0.12, c, false);
    box(t, F, 0, 0, w * 0.985, d * 0.86, h - attic * 0.12, h, tone(c, 1.04));
    for (const s of [-1, 1]) {
      box(t, F, 0, s * d * 0.4, w * 0.46, 0.1, top + ent + attic * 0.2, h - attic * 0.26, tone(c, 0.88));
      for (let i = 0; i < 3; i++)
        box(
          pick('bronze'),
          F,
          0,
          s * (d * 0.4 + 0.05),
          w * (0.36 - i * 0.05),
          0.05,
          top + ent + attic * (0.5 - i * 0.12),
          top + ent + attic * (0.57 - i * 0.12),
          '#9c7b3c',
        );
    }
  }),

  mon_flame: model(null, (pick, w, d, h, c, prop) => {
    const t = pick();
    const R = Math.min(w, d) / 2;
    lathe(
      t,
      0,
      0,
      [
        [R, 0],
        [R, 0.1],
        [R * 0.96, 0.12],
        [0, 0.12],
      ],
      tone(c, 0.72),
      40,
    );
    let y = 0.12;
    if (prop('form') === 'star') {
      const s = star(R * 0.86);
      const top = 0.3;
      const g = pick('bronze');
      s.forEach((p, i) => {
        const q = s[(i + 1) % 10];
        const o = [p[0] + q[0], 0, p[1] + q[1]];
        quad(t, [p[0], 0.12, p[1]], [q[0], 0.12, q[1]], [q[0], 0.2, q[1]], [p[0], 0.2, p[1]], o, c);
        // грани звезды поднимаются к чаше
        facet(g, [p[0] * 0.94, 0.2, p[1] * 0.94], [q[0] * 0.94, 0.2, q[1] * 0.94], [0, top, 0], [0, 1, 0], tone('#a8843f', i % 2 ? 1 : 0.8));
        quad(t, [p[0], 0.2, p[1]], [q[0], 0.2, q[1]], [q[0] * 0.94, 0.2, q[1] * 0.94], [p[0] * 0.94, 0.2, p[1] * 0.94], [0, 1, 0], tone(c, 1.1));
      });
      y = 0.27;
      lathe(
        g,
        0,
        0,
        [
          [R * 0.1, y - 0.06],
          [R * 0.13, y + 0.06],
          [R * 0.1, y + 0.06],
          [0, y],
        ],
        '#6a5128',
        16,
      );
    } else {
      const top = h * 0.42;
      lathe(
        t,
        0,
        0,
        [
          [R * 0.5, y],
          [R * 0.44, y + 0.08],
          [R * 0.2, y + 0.12],
          [R * 0.17, top * 0.62],
          [R * 0.52, top * 0.94],
          [R * 0.54, top],
          [R * 0.48, top],
          [R * 0.2, top * 0.78],
          [0, top * 0.76],
        ],
        c,
        32,
      );
      y = top * 0.78;
    }
    // языки пламени
    const f = pick('signal');
    const fh = h - y;
    lathe(
      f,
      0,
      0,
      [
        [R * 0.05, y],
        [R * 0.12, y + fh * 0.22],
        [R * 0.075, y + fh * 0.6],
        [0, h],
      ],
      '#ff9a2e',
      9,
    );
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU + 0.4;
      const x = Math.cos(a) * R * 0.075;
      const z = Math.sin(a) * R * 0.075;
      lathe(
        f,
        x,
        z,
        [
          [R * 0.03, y],
          [R * 0.06, y + fh * 0.16],
          [0, y + fh * (0.42 + (i % 3) * 0.12)],
        ],
        '#ffb64d',
        6,
      );
    }
  }),

  mon_fountain: model(null, (pick, w, d, h, c, prop) => {
    const t = pick();
    const water = pick('water');
    const R = Math.min(w, d) / 2;
    const rim = Math.min(0.55, h * 0.18);
    const seg = 40;
    lathe(
      t,
      0,
      0,
      [
        [R, 0],
        [R * 0.985, rim * 0.16],
        [R * 0.95, rim * 0.24],
        [R * 0.95, rim * 0.72],
        [R, rim * 0.86],
        [R, rim],
        [R * 0.88, rim],
        [R * 0.88, 0.04],
        [0, 0.04],
      ],
      c,
      seg,
    );
    lathe(
      water,
      0,
      0,
      [
        [R * 0.89, rim * 0.76],
        [0, rim * 0.76],
      ],
      '#7fb6cf',
      seg,
    );
    const wy = rim * 0.76;
    const form = prop('form');
    const drops = (r0, y0, r1, y1, n, th) => {
      // дуги воды: от кромки чаши наружу и вниз
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU;
        let prev = null;
        for (let k = 0; k <= 5; k++) {
          const u = k / 5;
          const r = r0 + (r1 - r0) * u;
          const y = y0 + (y1 - y0) * u * u;
          const p = [Math.cos(a) * r, y, Math.sin(a) * r];
          if (prev) rod(water, prev, p, th, '#d9ebf2', 4);
          prev = p;
        }
      }
    };
    if (form === 'bowls') {
      const lvl = [
        [0.52, 0.36],
        [0.33, 0.62],
        [0.17, 0.84],
      ];
      let y = 0.04;
      lvl.forEach(([k, yy], i) => {
        const r = R * k;
        const top = h * yy;
        const stem = R * (0.13 - i * 0.03);
        lathe(
          t,
          0,
          0,
          [
            [stem * 1.6, y],
            [stem * 1.3, y + (top - y) * 0.1],
            [stem * 0.8, y + (top - y) * 0.35],
            [stem, y + (top - y) * 0.55],
            [r * 0.6, top - (top - y) * 0.2],
            [r, top],
            [r * 0.9, top],
            [r * 0.5, top - (top - y) * 0.12],
            [0, top - (top - y) * 0.12],
          ],
          c,
          28,
        );
        lathe(
          water,
          0,
          0,
          [
            [r * 0.86, top - 0.03],
            [0, top - 0.03],
          ],
          '#8fc3d8',
          28,
        );
        const under = i ? h * lvl[i - 1][1] - 0.03 : wy;
        const reach = i ? R * lvl[i - 1][0] * 0.78 : R * 0.72;
        drops(r * 0.99, top, reach, under, 18 - i * 4, 0.014);
        y = top - (top - y) * 0.13;
      });
      jet(water, 0, 0, h * 0.8, h * 0.2, R * 0.012);
      return;
    }
    if (form === 'cascade') {
      const n = 4;
      for (let i = 0; i < n; i++) {
        const r = R * (0.72 - i * 0.17);
        const y0 = i ? wy + (h * 0.62 * i) / n : 0.04;
        const y1 = wy + (h * 0.62 * (i + 1)) / n;
        lathe(
          t,
          0,
          0,
          [
            [r, y0],
            [r, y1 - 0.06],
            [r * 1.03, y1 - 0.05],
            [r * 1.03, y1],
            [0, y1],
          ],
          tone(c, i % 2 ? 0.95 : 1),
          32,
        );
        // плёнка воды стекает по уступу
        lathe(
          water,
          0,
          0,
          [
            [r * 1.055, y0 + (i ? 0 : wy - 0.04)],
            [r * 1.045, y1 + 0.012],
            [0, y1 + 0.012],
          ],
          (k, j) => (k ? '#8fc3d8' : j % 2 ? '#a9d3e2' : '#c6e2ec'),
          32,
        );
      }
      jet(water, 0, 0, wy + h * 0.62, h - wy - h * 0.62, R * 0.035);
      return;
    }
    const n = 12;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU;
      let prev = null;
      for (let k = 0; k <= 8; k++) {
        const u = k / 8;
        const r = R * (0.74 - 0.56 * u);
        const p = [Math.cos(a) * r, wy + h * 0.62 * 4 * u * (1 - u), Math.sin(a) * r];
        if (prev) rod(water, prev, p, 0.022, '#dcecf3', 5);
        prev = p;
      }
      lathe(
        t,
        Math.cos(a) * R * 0.74,
        Math.sin(a) * R * 0.74,
        [
          [0.07, 0.04],
          [0.05, wy + 0.06],
          [0, wy + 0.06],
        ],
        DARK,
        6,
      );
    }
    lathe(
      t,
      0,
      0,
      [
        [R * 0.2, 0.04],
        [R * 0.17, wy + 0.14],
        [0, wy + 0.14],
      ],
      c,
      24,
    );
    jet(water, 0, 0, wy + 0.13, h - wy - 0.13, R * 0.035);
  }),

  mon_flag: model('metal', (pick, w, d, h, c, prop) => {
    const x = -w / 2 + 0.3;
    const t = pick();
    lathe(
      pick('granite'),
      x,
      0,
      [
        [0.3, 0],
        [0.3, 0.1],
        [0.2, 0.12],
        [0.2, 0.28],
        [0, 0.28],
      ],
      GRANITE,
      20,
    );
    lathe(
      t,
      x,
      0,
      [
        [0.07, 0.28],
        [0.055, h * 0.5],
        [0.035, h - 0.16],
        [0, h - 0.16],
      ],
      '#d9dcde',
      14,
    );
    lathe(
      pick('gold'),
      x,
      0,
      [
        [0.02, h - 0.17],
        [0.075, h - 0.09],
        [0.05, h - 0.02],
        [0, h],
      ],
      '#d2a63f',
      12,
    );
    const fw = w - 0.42;
    const fh = fw * 0.6;
    const S = at(x + 0.05, 0, -90); // полотнище тянется вдоль +X
    const y1 = h - 0.3;
    if (prop('form') === 'kg') return kyrgyzFlag(pick('fabric'), S, y1, fw, fh);
    const n = 12;
    const P = (k, v) => S.p(Math.sin(k * Math.PI * 2.2) * fw * 0.07 * k, k * fw, y1 - v * fh - k * k * fh * 0.12);
    for (let i = 0; i < n; i++) quad(pick('fabric'), P(i / n, 0), P((i + 1) / n, 0), P((i + 1) / n, 1), P(i / n, 1), S.v(1, 0, 0), tone(c, i % 2 ? 1 : 0.95));
  }),

  mon_clock: model('metal', (pick, w, d, h, c, prop) => {
    const t = pick();
    const R = Math.min(w, d) / 2;
    const cy = h * 0.85;
    const modern = prop('form') === 'modern';
    if (modern) {
      box(t, F, 0, 0, w * 0.3, d * 0.3, 0, h * 0.72, c, false);
      box(t, F, 0, 0, w * 0.94, d * 0.94, h * 0.72, h, c);
    } else {
      castPost(t, 0, 0, R * 0.17, 0, h * 0.74, c);
      box(t, F, 0, 0, w * 0.8, d * 0.8, h * 0.735, h * 0.76, c);
      box(t, F, 0, 0, w * 0.72, d * 0.72, h * 0.76, h * 0.935, c, false);
      box(t, F, 0, 0, w * 0.86, d * 0.86, h * 0.935, h * 0.95, c);
      finial(pick('gold'), 0, 0, h * 0.95, h * 0.05, '#d2a63f');
    }
    const r = R * (modern ? 0.76 : 0.6);
    const o = modern ? d * 0.47 : d * 0.36;
    for (let i = 0; i < 4; i++) {
      const S = at(0, 0, i * 90);
      const T = (rr, a, oo) => S.p(Math.sin(a) * rr, oo, cy + Math.cos(a) * rr);
      for (let k = 0; k < 24; k++)
        facet(pick('glow'), S.p(0, o + 0.012, cy), T(r, (k / 24) * TAU, o + 0.012), T(r, ((k + 1) / 24) * TAU, o + 0.012), S.v(0, 1, 0), '#fff8e6');
      for (let k = 0; k < 24; k++)
        quad(
          t,
          T(r, (k / 24) * TAU, o + 0.02),
          T(r, ((k + 1) / 24) * TAU, o + 0.02),
          T(r * 1.12, ((k + 1) / 24) * TAU, o + 0.02),
          T(r * 1.12, (k / 24) * TAU, o + 0.02),
          S.v(0, 1, 0),
          modern ? '#e8e8e4' : '#b08d4a',
        );
      for (let k = 0; k < 12; k++) beam(t, T(r * 0.8, (k / 12) * TAU, o + 0.02), T(r * 0.93, (k / 12) * TAU, o + 0.02), 0.014, 0.012, DARK);
      // десять минут одиннадцатого
      for (const [a, l, q] of [
        [(10.17 / 12) * TAU, 0.5, 0.026],
        [(10 / 60) * TAU, 0.78, 0.018],
      ])
        beam(t, S.p(0, o + 0.026, cy), T(r * l, a, o + 0.026), q, q, DARK);
    }
  }),

  mon_road_lamp: model('metal', (pick, w, d, h, c, prop) => {
    const t = pick();
    const two = prop('form') === 'double';
    const x = two ? 0 : -w / 2 + d / 2;
    lathe(
      pick('concrete'),
      x,
      0,
      [
        [d / 2, 0],
        [d / 2, 0.08],
        [d * 0.42, 0.1],
        [0, 0.1],
      ],
      '#a9a59c',
      16,
    );
    lathe(
      t,
      x,
      0,
      [
        [0.11, 0.1],
        [0.11, 1],
        [0.085, 1.05],
        [0.05, h * 0.9],
        [0, h * 0.9],
      ],
      c,
      12,
    );
    box(t, F, x, 0.1, 0.12, 0.03, 0.5, 0.85, tone(c, 0.8)); // дверца ревизии
    for (const s of two ? [-1, 1] : [1]) {
      const reach = s * (two ? w / 2 : w - d / 2);
      const end = x + reach - s * 0.62;
      const pts = [0, 1, 2, 3, 4].map((i) => {
        const a = (i / 4) * (Math.PI / 2);
        return [x + (end - x) * Math.sin(a) * (i / 4) ** 0.4, h * 0.88 + (h * 0.985 - h * 0.88) * Math.sin(a), 0];
      });
      for (let i = 0; i < 4; i++) rod(t, pts[i], pts[i + 1], 0.045, c, 8, 0.04);
      const y = h * 0.985;
      beam(t, [end - s * 0.04, y, 0], [end + s * 0.6, y - 0.02, 0], 0.26, 0.075, tone(c, 1.15), 0.18, 0.045);
      box(pick('glow'), F, end + s * 0.33, 0, 0.42, 0.17, y - 0.062, y - 0.046, LIGHT);
    }
  }),

  mon_park_lamp: model('metal', (pick, w, d, h, c, prop) => {
    const t = pick();
    const R = Math.min(w, d) / 2;
    const form = prop('form');
    if (form === 'post') {
      lathe(
        t,
        0,
        0,
        [
          [R * 0.62, 0],
          [R * 0.62, 0.04],
          [R * 0.34, 0.05],
          [R * 0.34, h * 0.72],
          [0, h * 0.72],
        ],
        c,
        18,
      );
      lathe(
        pick('glow'),
        0,
        0,
        [
          [R * 0.32, h * 0.72],
          [R * 0.32, h * 0.96],
          [0, h * 0.96],
        ],
        LIGHT,
        18,
      );
      for (let i = 0; i < 6; i++) box(t, at(0, 0, i * 60), 0, R * 0.33, 0.014, 0.02, h * 0.72, h * 0.96, c, false);
      for (let k = 1; k < 4; k++) band(t, ngon(R * 0.31, 18), R * 0.05, h * (0.72 + 0.06 * k) - 0.008, h * (0.72 + 0.06 * k) + 0.008, c);
      lathe(
        t,
        0,
        0,
        [
          [R * 0.3, h * 0.955],
          [R * 0.5, h * 0.96],
          [R * 0.46, h],
          [0, h],
        ],
        c,
        18,
      );
      return;
    }
    const top = form === 'globe' ? h - R * 1.7 : h * 0.76;
    castPost(t, 0, 0, R * 0.17, 0, top, c);
    if (form === 'globe') {
      lathe(
        t,
        0,
        0,
        [
          [R * 0.12, top - 0.02],
          [R * 0.42, top + 0.02],
          [R * 0.36, top + 0.08],
          [0, top + 0.08],
        ],
        c,
        14,
      );
      const r = (h - top - 0.04) / 2;
      lathe(
        pick('glow'),
        0,
        0,
        Array.from({ length: 13 }, (_, i) => [Math.sin((i / 12) * Math.PI) * r, top + 0.04 + r - Math.cos((i / 12) * Math.PI) * r]),
        LIGHT,
        20,
      );
      return;
    }
    // перекладина для лестницы фонарщика
    rod(t, [-R * 0.8, h * 0.7, 0], [R * 0.8, h * 0.7, 0], 0.014, c, 6);
    lantern(pick, 0, 0, top, h - top, R * 0.98, c);
  }),

  mon_twin_lamp: model('metal', (pick, w, d, h, c, prop) => {
    const t = pick();
    const n = prop('count');
    const lh = h * 0.2;
    const r = Math.min(d / 2, w * 0.18) * 0.96;
    const y = n % 2 ? h * 0.72 : h * 0.785;
    castPost(t, 0, 0, d * 0.09, 0, h * 0.8, c);
    if (n % 2) lantern(pick, 0, 0, h - lh, lh, r, c);
    else finial(t, 0, 0, h * 0.8, h * 0.12, c);
    const arms = Math.floor(n / 2);
    for (const s of [-1, 1]) {
      for (let k = 0; k < arms; k++) {
        const x = s * (w / 2 - r) * (1 - k * 0.52);
        const yy = y + k * h * 0.02 - (n % 2 ? h * 0.06 : 0);
        // завиток кронштейна
        const pts = Array.from({ length: 7 }, (_, i) => [
          x * (i / 6),
          yy - h * 0.1 * Math.cos((i / 6) * (Math.PI / 2)) - h * 0.03 * Math.sin((i / 6) * Math.PI),
          0,
        ]);
        for (let i = 0; i < 6; i++) rod(t, pts[i], pts[i + 1], 0.024, c, 6);
        rod(t, [x, yy, 0], [x, yy + h * 0.012, 0], 0.03, c, 8);
        lantern(pick, x, 0, yy + h * 0.01, lh, r, c);
      }
    }
  }),

  mon_traffic: model('metal', (pick, w, d, h, c, prop) => {
    const t = pick();
    const form = prop('form');
    const arm = form === 'arm';
    const x = arm ? -w / 2 + Math.min(0.2, w * 0.2) + 0.06 : 0;
    const pr = Math.min(0.06, d * 0.13);
    const bw = Math.min(0.32, w * 0.62, d * 0.72);
    lathe(
      t,
      x,
      -d * 0.3,
      [
        [pr * 2, 0],
        [pr * 2, 0.04],
        [pr, 0.05],
        [pr, h - 0.02],
        [0, h - 0.02],
      ],
      '#8b9298',
      12,
    );
    const head = (px, top, lamps) => {
      const step = bw * 1.02;
      const hh = step * lamps.length + bw * 0.1;
      const z = -d * 0.3 + pr + 0.05 + bw * 0.3;
      box(t, F, px, z, bw, bw * 0.6, top - hh, top, c);
      box(t, F, px, -d * 0.3 + pr, 0.05, 0.12, top - hh * 0.75, top - hh * 0.65, '#8b9298');
      lamps.forEach(([col, on], i) => {
        const y = top - bw * 0.05 - step * (i + 0.5);
        const face = z + bw * 0.3;
        rod(on ? pick('signal') : pick('gloss'), F.p(px, face - 0.002, y), F.p(px, face + 0.012, y), bw * 0.36, col, 16);
        // козырёк над линзой
        for (let k = 0; k < 8; k++) {
          const [a, b] = [(k / 8) * Math.PI, ((k + 1) / 8) * Math.PI];
          const P = (an, o) => F.p(px + Math.cos(an) * bw * 0.4, face + o, y + Math.sin(an) * bw * 0.4);
          quad(t, P(a, 0), P(b, 0), P(b, bw * 0.26), P(a, bw * 0.26), [Math.cos((a + b) / 2), Math.sin((a + b) / 2), 0], tone(c, 0.7));
        }
      });
    };
    const car = [
      ['#d63a2a', false],
      ['#e8a823', false],
      ['#35c26a', true],
    ];
    if (arm) {
      const y = h - 0.14;
      rod(t, [x, y, -d * 0.3], [w / 2 - bw * 0.6, y, -d * 0.3], pr * 0.8, '#8b9298', 10, pr * 0.6);
      rod(t, [x, h - 0.02, -d * 0.3], [x + (w / 2 - x) * 0.5, y, -d * 0.3], 0.014, '#8b9298', 6);
      head(w / 2 - bw * 0.6, h - 0.02, car);
      return head(x, Math.min(h * 0.62, 3), [car[0], car[2]]);
    }
    head(
      0,
      h,
      form === 'walk'
        ? [
            ['#d63a2a', true],
            ['#35c26a', false],
          ]
        : car,
    );
  }),

  mon_sign: model('metal', (pick, w, d, h, c, prop) => {
    const t = pick();
    lathe(
      t,
      0,
      -d * 0.2,
      [
        [0.045, 0],
        [0.03, 0.02],
        [0.03, h],
        [0, h],
      ],
      c,
      10,
    );
    const s = Math.min(w, h * 0.4) / 2;
    const y = h - s;
    const face = -d * 0.2 + 0.034;
    const g = pick('gloss');
    let k = 0;
    // каждый слой знака чуть ближе к зрителю
    const layer = (list, col) =>
      plate(
        g,
        F,
        0,
        face + k++ * 0.005,
        list.map(([a, b]) => [a, y + b]),
        k === 1 ? 0.012 : 0.0049 + 0.007,
        col,
      );
    const sq = (r) => [
      [-r, -r],
      [r, -r],
      [r, r],
      [-r, r],
    ];
    const tri = (r) => [
      [0, -r * 0.92],
      [r, r * 0.8],
      [-r, r * 0.8],
    ];
    const bar = (x0, y0, x1, y1) => [
      [x0, y0],
      [x1, y0],
      [x1, y1],
      [x0, y1],
    ];
    const form = prop('form');
    if (form === 'crossing' || form === 'parking') {
      layer(sq(s), '#f4f4f0');
      layer(sq(s * 0.95), '#1f5fae');
      if (form === 'crossing') {
        layer(
          [
            [0, s * 0.74],
            [-s * 0.78, -s * 0.66],
            [s * 0.78, -s * 0.66],
          ],
          '#f4f4f0',
        );
        const dark = '#1b1d20';
        for (let i = 0; i < 4; i++)
          plate(
            g,
            F,
            0,
            face + 0.018,
            bar(-s * 0.5 + i * s * 0.28, -s * 0.6, -s * 0.36 + i * s * 0.28, -s * 0.5).map(([a, b]) => [a, y + b]),
            0.006,
            dark,
          );
        plate(
          g,
          F,
          0,
          face + 0.018,
          disc(s * 0.09, 10, s * 0.36).map(([a, b]) => [a, y + b]),
          0.006,
          dark,
        );
        for (const [a, b, th] of [
          [[0, 0.26], [-0.04, -0.08], 0.17],
          [[-0.04, -0.06], [-0.24, -0.46], 0.09],
          [[-0.04, -0.06], [0.2, -0.46], 0.09],
          [[0, 0.22], [0.24, 0], 0.07],
          [[0, 0.22], [-0.24, 0.02], 0.07],
        ])
          beam(g, F.p(a[0] * s, face + 0.022, y + a[1] * s), F.p(b[0] * s, face + 0.022, y + b[1] * s), 0.008, th * s, dark);
      } else {
        plate(
          g,
          F,
          0,
          face + 0.014,
          bar(-s * 0.36, -s * 0.62, -s * 0.12, s * 0.62).map(([a, b]) => [a, y + b]),
          0.006,
          '#f4f4f0',
        );
        for (let i = 0; i < 10; i++) {
          const T = (a, r) => F.p(-s * 0.12 + Math.sin(a) * r * 1.25, face + 0.02, y + s * 0.24 + Math.cos(a) * r);
          const [a, b] = [(i / 10) * Math.PI, ((i + 1) / 10) * Math.PI];
          quad(g, T(a, s * 0.38), T(b, s * 0.38), T(b, s * 0.16), T(a, s * 0.16), F.v(0, 1, 0), '#f4f4f0');
        }
      }
    } else if (form === 'main') {
      const rh = (r) => [
        [0, -r],
        [r, 0],
        [0, r],
        [-r, 0],
      ];
      layer(rh(s), '#f4f4f0');
      layer(rh(s * 0.92), '#1b1d20');
      layer(rh(s * 0.88), '#f4f4f0');
      layer(rh(s * 0.62), '#f2b51d');
    } else if (form === 'yield') {
      layer(tri(s), '#c92a22');
      layer(tri(s * 0.68), '#f4f4f0');
    } else {
      const oct = Array.from({ length: 8 }, (_, i) => [Math.cos(((i + 0.5) / 8) * TAU) * s, Math.sin(((i + 0.5) / 8) * TAU) * s]);
      layer(form === 'stop' ? oct : disc(s), form === 'stop' ? '#f4f4f0' : '#c92a22');
      if (form === 'stop') {
        layer(
          oct.map(([a, b]) => [a * 0.93, b * 0.93]),
          '#c92a22',
        );
        // буквы STOP брусками
        const L = {
          S: [
            [0, 4, 2, 4],
            [0, 2, 0, 4],
            [0, 2, 2, 2],
            [2, 0, 2, 2],
            [0, 0, 2, 0],
          ],
          T: [
            [0, 4, 2, 4],
            [1, 0, 1, 4],
          ],
          O: [
            [0, 0, 0, 4],
            [2, 0, 2, 4],
            [0, 0, 2, 0],
            [0, 4, 2, 4],
          ],
          P: [
            [0, 0, 0, 4],
            [0, 4, 2, 4],
            [2, 2, 2, 4],
            [0, 2, 2, 2],
          ],
        };
        const u = s * 0.115;
        letters(g, 'STOP', L, u, y, face + 0.014, '#f4f4f0');
      } else if (form === 'noentry') layer(bar(-s * 0.7, -s * 0.16, s * 0.7, s * 0.16), '#f4f4f0');
      else {
        layer(disc(s * 0.78), '#f4f4f0');
        const L = {
          4: [
            [0, 2, 0, 4],
            [0, 2, 2, 2],
            [2, 0, 2, 4],
          ],
          0: [
            [0, 0, 0, 4],
            [2, 0, 2, 4],
            [0, 0, 2, 0],
            [0, 4, 2, 4],
          ],
        };
        letters(g, '40', L, s * 0.19, y, face + 0.014, '#1b1d20');
      }
    }
  }),

  mon_stop: model('metal', (pick, w, d, h, c, prop) => {
    const t = pick();
    const [a, b] = [w / 2, d / 2];
    const kiosk = prop('form') === 'roof';
    const wall = kiosk ? w * 0.42 : 0; // место киоска справа
    box(pick('tile'), F, 0, 0, w, d, 0, 0.08, '#b3aea5', false);
    const y = 0.08;
    const top = h - 0.16;
    const xs = kiosk ? [-a + 0.1, a - wall] : [-a + 0.1, 0, a - 0.1];
    for (const x of xs) {
      for (const z of [-b + 0.12, ...(x && !kiosk ? [b - 0.45] : kiosk && x < 0 ? [b - 0.45] : [])]) box(t, F, x, z, 0.09, 0.09, y, top, c, false);
    }
    box(t, F, 0, 0, w, d, top, top + 0.1, tone(c, 0.95));
    box(t, F, 0, -0.04, w * 0.97, d * 0.92, top + 0.1, h, tone(c, 1.2));
    const g = pick('glass');
    const right = kiosk ? a - wall - 0.05 : a - 0.15;
    box(g, F, (-a + 0.15 + right) / 2, -b + 0.12, right + a - 0.15, 0.014, 0.28, top - 0.1, GLASS);
    const sides = kiosk ? [-a + 0.1] : [-a + 0.1, a - 0.1];
    for (const x of sides) box(g, F, x, -0.165, 0.014, d - 0.7, 0.28, top - 0.1, GLASS);
    // скамья
    const bw = kiosk ? w * 0.36 : w * 0.52;
    const bx = kiosk ? -a + 0.3 + bw / 2 : 0;
    for (let i = 0; i < 4; i++) box(pick('wood'), F, bx, -b + 0.34 + i * 0.1, bw, 0.08, y + 0.4, y + 0.44, '#9a6b47');
    for (const s of [-1, 1]) box(t, F, bx + s * bw * 0.38, -b + 0.49, 0.05, 0.36, y, y + 0.4, tone(c, 0.8), false);
    // расписание и знак «А»
    box(pick('gloss'), F, kiosk ? -a + 0.35 + bw : a * 0.76, -b + 0.15, 0.5, 0.03, y + 0.9, y + 1.7, '#f2f4f5');
    box(pick('gloss'), F, 0, b - 0.004, w * 0.36, 0.02, top + 0.012, top + 0.088, '#1f5fae');
    if (!kiosk) return;
    const m = pick('lacquer');
    const kx = a - wall / 2 - 0.02;
    box(m, F, kx, -0.06, wall - 0.08, d - 0.36, y, y + 0.95, '#3f6b57', false);
    box(m, F, kx, -0.06, wall - 0.08, d - 0.36, top - 0.45, top - 0.012, '#3f6b57');
    for (const s of [-1, 1])
      for (const o of [-1, 1]) box(m, F, kx + s * (wall / 2 - 0.1), -0.06 + o * (d / 2 - 0.24), 0.1, 0.1, y + 0.95, top - 0.45, '#3f6b57', false);
    box(g, F, kx, -0.06 + d / 2 - 0.22, wall - 0.28, 0.014, y + 0.95, top - 0.45, GLASS);
    box(m, F, kx, -0.06 - d / 2 + 0.24, wall - 0.28, 0.05, y + 0.95, top - 0.45, '#e9e4d8', false);
    box(m, F, kx, b - 0.2, wall - 0.12, 0.2, y + 0.9, y + 0.95, '#e9e4d8');
  }),

  mon_kiosk: model('lacquer', (pick, w, d, h, c, prop) => {
    const t = pick();
    const [a, b] = [w / 2 - 0.16, d / 2 - 0.16];
    const g = pick('glass');
    const light = '#efe9db';
    if (prop('form') === 'round') {
      const n = 8;
      const R = Math.min(w, d) / 2;
      const r = R * 0.84;
      const ap = r * Math.cos(Math.PI / n);
      prism(t, ngon(R * 0.92, n, Math.PI / n), 0, 0.12, '#8d8883');
      prism(t, ngon(r, n, Math.PI / n), 0.12, h * 0.34, c);
      prism(t, ngon(r, n, Math.PI / n), h * 0.68, h * 0.74, c, true);
      prism(t, ngon(R, n, Math.PI / n), h * 0.74, h * 0.77, light, true);
      const side = 2 * r * Math.sin(Math.PI / n);
      for (let i = 0; i < n; i++) {
        const S = at(0, 0, i * 45).move(0, ap);
        box(g, S, 0, -0.04, side - 0.1, 0.014, h * 0.34, h * 0.68, GLASS);
        box(t, S, 0, 0.012, side * 0.7, 0.024, h * 0.1, h * 0.29, light);
        const p = S.at(side / 2, 0);
        lathe(
          t,
          p.x * 0.985,
          p.y * 0.985,
          [
            [0.06, h * 0.33],
            [0.05, h * 0.36],
            [0.045, h * 0.66],
            [0.07, h * 0.69],
          ],
          light,
          8,
        );
      }
      const curve = domeCurve('onion', R * 0.62, h * 0.77, h * 0.17);
      lathe(t, 0, 0, [[R * 0.9, h * 0.765], ...curve.slice(3)], (k, i) => tone(c, i % 2 ? 1.1 : 0.9), 16);
      finial(pick('gold'), 0, 0, h * 0.93, h * 0.07, '#d2a63f');
      box(t, F, 0, ap + 0.09, side * 0.94, 0.18, h * 0.33, h * 0.345, light);
      return;
    }
    box(t, F, 0, 0, a * 2 + 0.06, b * 2 + 0.06, 0, 0.12, '#8d8883', false);
    box(t, F, 0, 0, a * 2, b * 2, 0.12, h * 0.34, c, false);
    box(t, F, 0, 0, a * 2, b * 2, h * 0.74, h * 0.88, c);
    box(t, F, 0, 0, w, d, h * 0.88, h * 0.92, light);
    box(t, F, 0, 0, w * 0.93, d * 0.92, h * 0.92, h, tone(c, 0.85));
    for (const s of [-1, 1]) for (const o of [-1, 1]) box(t, F, s * (a - 0.06), o * (b - 0.06), 0.12, 0.12, h * 0.34, h * 0.74, c, false);
    for (const s of [-1, 1]) box(g, F, s * (a - 0.06), 0, 0.014, b * 2 - 0.24, h * 0.34, h * 0.74, GLASS);
    box(g, F, 0, b - 0.06, a * 2 - 0.24, 0.014, h * 0.34, h * 0.74, GLASS);
    box(t, F, 0, -b + 0.05, a * 2 - 0.24, 0.08, h * 0.34, h * 0.74, light, false);
    for (const k of [-1, 0, 1]) box(t, F, k * a * 0.62, b - 0.06, 0.05, 0.05, h * 0.34, h * 0.74, light, false);
    box(t, F, 0, b + 0.06, a * 2 - 0.1, 0.16, h * 0.325, h * 0.34, light);
    // журналы на полках за стеклом
    const col = ['#c8452f', '#e8b23a', '#3f7fb0', '#e9e4d8', '#7a9a57'];
    for (let r = 0; r < 2; r++)
      for (let i = 0; i < 9; i++)
        box(t, F, -a + 0.3 + ((a * 2 - 0.6) * i) / 8, -b + 0.16, 0.17, 0.02, h * (0.38 + r * 0.17), h * (0.48 + r * 0.17), col[(i * 3 + r) % 5]);
    // полосатая маркиза над окошком
    const m = 9;
    for (let i = 0; i < m; i++) {
      const x = -a + (a * 2 * (i + 0.5)) / m;
      beam(t, F.p(x, b + 0.002, h * 0.8), F.p(x, d / 2 - 0.004, h * 0.725), (a * 2) / m - 0.002, 0.012, i % 2 ? '#f4f1e8' : c);
    }
    box(pick('gloss'), F, 0, b + 0.012, a * 1.2, 0.024, h * 0.815, h * 0.87, '#f4f1e8');
  }),

  mon_bench: model('wood', (pick, w, d, h, c, prop) => {
    const t = pick();
    const iron = pick('metal');
    const seat = Math.min(0.45, h * 0.52);
    const z0 = -d / 2;
    const stone = prop('form') === 'stone';
    for (const x of stone ? [-0.34, 0.34] : w > 2.4 ? [-0.42, 0, 0.42] : [-0.42, 0.42]) {
      const X = x * w;
      if (stone) {
        box(pick('concrete'), F, X, 0.02, 0.24, d * 0.72, 0, seat - 0.05, '#bdb8ae');
        beam(iron, F.p(X, z0 + d * 0.2, seat - 0.06), F.p(X, z0 + 0.03, h - 0.03), 0.05, 0.03, DARK);
        continue;
      }
      // чугунная боковина: ножки дугой, спинка, подлокотник
      const P = (o, y) => F.p(X, z0 + o * d, y);
      const run = (list, r) => list.slice(1).forEach((p, i) => rod(iron, P(...list[i]), P(...p), r, DARK, 6));
      run(
        [
          [0.08, 0],
          [0.16, 0.12],
          [0.24, seat * 0.6],
          [0.2, seat - 0.03],
          [0.13, seat + 0.14],
          [0.06, h - 0.02],
        ],
        0.02,
      );
      run(
        [
          [0.96, 0],
          [0.88, 0.1],
          [0.8, seat * 0.6],
          [0.86, seat - 0.03],
        ],
        0.02,
      );
      run(
        [
          [0.2, seat - 0.03],
          [0.5, seat - 0.045],
          [0.86, seat - 0.03],
        ],
        0.02,
      );
      run(
        [
          [0.12, seat + 0.22],
          [0.5, seat + 0.24],
          [0.88, seat + 0.2],
          [0.94, seat + 0.1],
          [0.86, seat - 0.02],
        ],
        0.017,
      );
    }
    for (let i = 0; i < 5; i++) box(t, F, 0, z0 + d * (0.27 + i * 0.145), w, d * 0.115, seat - 0.012, seat + 0.018, tone(c, i % 2 ? 1 : 0.95));
    for (let i = 0; i < 4; i++) {
      const u = 0.24 + i * 0.21;
      const y = seat + (h - seat) * u;
      beam(t, F.p(-w / 2, z0 + d * (0.2 - 0.13 * u), y), F.p(w / 2, z0 + d * (0.2 - 0.13 * u), y), 0.028, (h - seat) * 0.16, tone(c, i % 2 ? 0.95 : 1));
    }
  }),

  mon_bin: model('metal', (pick, w, d, h, c, prop) => {
    const t = pick();
    const R = Math.min(w, d) / 2;
    const top = h * 0.8;
    if (prop('form') === 'wood') {
      lathe(
        t,
        0,
        0,
        [
          [R * 0.8, 0.05],
          [R * 0.8, top - 0.04],
          [R * 0.74, top - 0.04],
          [R * 0.74, h * 0.4],
          [0, h * 0.4],
        ],
        DARK,
        18,
      );
      for (let i = 0; i < 18; i++) box(pick('wood'), at(0, 0, i * 20), 0, R * 0.9, R * 0.24, R * 0.14, 0.08, top - 0.03, tone('#9a6b47', i % 2 ? 1 : 0.9));
    } else
      lathe(
        t,
        0,
        0,
        [
          [R * 0.7, 0.04],
          [R * 0.9, h * 0.3],
          [R * 0.96, top],
          [R * 0.86, top],
          [R * 0.8, h * 0.4],
          [0, h * 0.4],
        ],
        c,
        22,
      );
    lathe(
      t,
      0,
      0,
      [
        [R * 0.6, 0],
        [R * 0.6, 0.06],
        [0, 0.06],
      ],
      tone(c, 0.7),
      16,
    );
    // крышка-зонтик на трёх стойках
    lathe(
      t,
      0,
      0,
      [
        [R * 0.99, h * 0.9],
        [R * 0.94, h * 0.93],
        [R * 0.4, h * 0.985],
        [0, h],
      ],
      c,
      22,
    );
    lathe(
      t,
      0,
      0,
      [
        [0, h * 0.9],
        [R * 0.99, h * 0.9],
      ],
      tone(c, 0.8),
      22,
    );
    for (let i = 0; i < 3; i++) box(t, at(0, 0, i * 120 + 60), 0, R * 0.86, 0.03, 0.012, top - 0.05, h * 0.91, c, false);
  }),

  mon_planter: model(null, (pick, w, d, h, c, prop) => {
    const t = pick();
    const [a, b] = [w / 2, d / 2];
    const top = h * 0.62;
    if (prop('form') === 'box') {
      box(t, F, 0, 0, w * 0.86, d * 0.86, 0, top * 0.12, tone(c, 0.85), false);
      box(t, F, 0, 0, w * 0.94, d * 0.94, top * 0.12, top - 0.07, c, true);
      for (const s of [-1, 1]) {
        box(t, F, 0, s * (b - 0.04), w, 0.08, top - 0.07, top, tone(c, 1.05));
        box(t, F, s * (a - 0.04), 0, 0.08, d - 0.16, top - 0.07, top - 0.002, tone(c, 1.05));
      }
      box(pick('matte'), F, 0, 0, w - 0.17, d - 0.17, top - 0.06, top - 0.03, '#5a4433');
      return flowers(pick, a - 0.1, b - 0.1, top - 0.03, h - top + 0.02);
    }
    const R = Math.min(a, b);
    lathe(
      t,
      0,
      0,
      [
        [R * 0.62, 0],
        [R * 0.62, top * 0.08],
        [R * 0.34, top * 0.16],
        [R * 0.3, top * 0.3],
        [R * 0.44, top * 0.38],
        [R * 0.86, top * 0.72],
        [R * 0.93, top * 0.9],
        [R, top * 0.93],
        [R, top],
        [R * 0.88, top],
        [R * 0.86, top * 0.92],
        [0, top * 0.92],
      ],
      c,
      28,
    );
    flowers(pick, R * 0.84, R * 0.84, top * 0.94, h - top * 0.94);
  }),

  mon_bollards: model('metal', (pick, w, d, h, c, prop) => {
    const t = pick();
    const n = prop('count');
    const r = d / 2;
    const form = prop('form');
    const X = (i) => -w / 2 + r + ((w - d) * i) / (n - 1);
    for (let i = 0; i < n; i++) {
      const x = X(i);
      if (form === 'domes') {
        const hh = Math.min(h, r * 1.7);
        lathe(
          pick('concrete'),
          x,
          0,
          Array.from({ length: 8 }, (_, k) => [r * Math.cos((k / 7) * (Math.PI / 2)), hh * Math.sin((k / 7) * (Math.PI / 2))]),
          '#bdb8ae',
          18,
        );
      } else if (form === 'fence') box(t, F, x, 0, 0.06, 0.06, 0, h, c);
      else {
        lathe(
          t,
          x,
          0,
          [
            [r, 0],
            [r, h * 0.05],
            [r * 0.62, h * 0.08],
            [r * 0.56, h * 0.74],
            [r * 0.72, h * 0.76],
            [r * 0.72, h * 0.8],
            [r * 0.5, h * 0.82],
            [r * 0.62, h * 0.9],
            [r * 0.4, h * 0.98],
            [0, h],
          ],
          c,
          14,
        );
        lathe(
          pick('gloss'),
          x,
          0,
          [
            [r * 0.6, h * 0.62],
            [r * 0.6, h * 0.69],
          ],
          WHITE,
          14,
        );
      }
      if (i === n - 1) continue;
      const x1 = X(i + 1);
      if (form === 'chain') {
        const m = Math.max(4, Math.min(14, Math.round((x1 - x) / 0.12)));
        const P = (k) => F.p(x + ((x1 - x) * k) / m, 0, h * 0.78 - h * 0.28 * 4 * (k / m) * (1 - k / m));
        for (let k = 0; k < m; k++) beam(t, P(k), P(k + 1), k % 2 ? 0.045 : 0.016, k % 2 ? 0.016 : 0.045, tone(c, 0.9));
      }
      if (form === 'fence') {
        for (const y of [0.97, 0.18]) box(t, F, (x + x1) / 2, 0, x1 - x - 0.06, 0.045, h * y - 0.022, h * y + 0.022, c);
        const m = Math.max(1, Math.round((x1 - x) / 0.16));
        for (let k = 1; k < m; k++) box(t, F, x + ((x1 - x) * k) / m, 0, 0.018, 0.018, h * 0.2, h * 0.95, c, false);
      }
    }
  }),

  mon_road: model('asphalt', (pick, w, d, h, c, prop) => {
    const curbs = prop('extra');
    carriageway(pick, w, d, c, curbs);
    const t = pick('matte');
    for (const m of laneMarks(w, d, prop('count'))) paintLine(t, m.x0, m.y - 0.06, m.x1, m.y + 0.06);
    // краевые линии
    const e = d / 2 - (curbs ? ROAD.curbW : 0) - 0.22;
    for (const s of [-1, 1]) paintLine(t, -w / 2, s * e - 0.05, w / 2, s * e + 0.05);
    // решётка ливнёвки у бордюра
    if (curbs && w >= 6) {
      const z = d / 2 - ROAD.curbW - 0.2;
      box(pick('metal'), F, w * 0.25, z + 0.02, 0.5, 0.3, ROAD.top, ROAD.top + 0.008, '#3a3d40', false);
      for (let i = 0; i < 6; i++) box(pick('metal'), F, w * 0.25 - 0.2 + i * 0.08, z + 0.02, 0.035, 0.26, ROAD.top + 0.008, ROAD.top + 0.014, '#6a6f74', false);
    }
  }),

  mon_cross: model('asphalt', (pick, w, d, h, c, prop) => {
    const form = prop('form');
    if (form === 'ring') return ringRoad(pick, w, d, c);
    const { a, arms } = crossPlan(w, d, form);
    box(pick(), F, 0, 0, w, d, 0, ROAD.top, c, false);
    const slab = pick('tile');
    const stone = pick('granite');
    for (const p of arms.corners) {
      prism(slab, p, ROAD.top - 0.02, ROAD.curb - 0.012, '#b3aea5');
      // борт вдоль проезжей части
      p.forEach((q, i) => {
        const r = p[(i + 1) % p.length];
        const onEdge =
          (Math.abs(Math.abs(q.x) - w / 2) < 1e-6 && Math.abs(q.x - r.x) < 1e-6) || (Math.abs(Math.abs(q.y) - d / 2) < 1e-6 && Math.abs(q.y - r.y) < 1e-6);
        if (onEdge) return;
        const m = { x: (q.x + r.x) / 2, y: (q.y + r.y) / 2 };
        const cen = p.reduce((s, v) => ({ x: s.x + v.x / p.length, y: s.y + v.y / p.length }), { x: 0, y: 0 });
        const L = Math.hypot(r.x - q.x, r.y - q.y);
        if (L < 1e-3) return;
        let n = { x: (r.y - q.y) / L, y: -(r.x - q.x) / L };
        if (n.x * (cen.x - m.x) + n.y * (cen.y - m.y) < 0) n = { x: -n.x, y: -n.y };
        const k = ROAD.curbW;
        prism(stone, [q, r, { x: r.x + n.x * k, y: r.y + n.y * k }, { x: q.x + n.x * k, y: q.y + n.y * k }], ROAD.top - 0.02, ROAD.curb, '#a9a59c');
      });
    }
    const t = pick('matte');
    if (prop('extra')) for (const [x0, z0, x1, z1] of zebraMarks(w, d, a, arms.open)) paintLine(t, x0, z0, x1, z1);
  }),

  mon_sidewalk: model('tile', (pick, w, d, h, c, prop) => {
    const form = prop('form');
    for (const s of [-1, 1]) curb(pick, -w / 2, w / 2, s * (d / 2 - ROAD.curbW / 2));
    const inner = d - ROAD.curbW * 2;
    const top = h - 0.012;
    if (form === 'asphalt') return box(pick('asphalt'), F, 0, 0, w, inner, 0, top, '#6a6d70', false);
    const t = pick(form === 'brick' ? 'brick' : 'concrete');
    if (form === 'brick') return box(t, F, 0, 0, w, inner, 0, top, c === '#b3aea5' ? '#a8745c' : c, false);
    // плиты с тонкими швами: шов — тёмная подложка
    box(pick('matte'), F, 0, 0, w, inner, 0, top - 0.012, '#6f6b64', false);
    const nx = Math.min(40, Math.max(1, Math.round(w / 0.6)));
    const nz = Math.min(12, Math.max(1, Math.round(inner / 0.6)));
    for (let i = 0; i < nx; i++) {
      for (let j = 0; j < nz; j++) {
        const [x, z] = [-w / 2 + (w * (i + 0.5)) / nx, -inner / 2 + (inner * (j + 0.5)) / nz];
        const [pw, pd] = [w / nx / 2 - 0.006, inner / nz / 2 - 0.006];
        quad(
          t,
          [x - pw, top, z - pd],
          [x + pw, top, z - pd],
          [x + pw, top, z + pd],
          [x - pw, top, z + pd],
          [0, 1, 0],
          tone(c, [1, 0.94, 0.98, 1.04][(i * 7 + j * 3) % 4]),
        );
      }
    }
  }),

  mon_parking: model('asphalt', (pick, w, d, h, c, prop) => {
    const n = prop('count');
    box(pick(), F, 0, ROAD.curbW / 2, w, d - ROAD.curbW, 0, ROAD.top, c, false);
    curb(pick, -w / 2, w / 2, -d / 2 + ROAD.curbW / 2);
    const t = pick('matte');
    const x = (i) => -w / 2 + 0.2 + ((w - 0.4) * i) / n;
    const [z0, z1] = [-d / 2 + 0.35, d / 2 - 0.35];
    for (let i = 0; i <= n; i++) paintLine(t, x(i) - 0.05, z0, x(i) + 0.05, z1);
    for (let i = 0; i < n; i++) {
      const cx = (x(i) + x(i + 1)) / 2;
      const sw = x(i + 1) - x(i);
      // колесоотбойник
      box(pick('concrete'), F, cx, z0 + 0.42, sw * 0.6, 0.14, ROAD.top, ROAD.top + 0.09, '#c9c5bb', false);
      if (i || !prop('extra')) {
        paintLine(t, cx - 0.22, z1 - 1.3, cx - 0.1, z1 - 0.3);
        paintLine(t, cx - 0.1, z1 - 1.3, cx + 0.2, z1 - 1.18);
        paintLine(t, cx - 0.1, z1 - 0.88, cx + 0.2, z1 - 0.76);
        paintLine(t, cx + 0.2, z1 - 1.3, cx + 0.32, z1 - 0.76);
        continue;
      }
      // место для инвалидов: синее поле и кресло-каталка
      paintLine(t, cx - sw * 0.36, z1 - 1.8, cx + sw * 0.36, z1 - 0.2, '#2a62ad');
      const y = ROAD.top + ROAD.line + 0.006;
      const Z = z1 - 1;
      for (let k = 0; k < 14; k++) {
        const P = (a, r) => [cx + 0.02 + Math.cos(a) * r, y, Z + 0.18 + Math.sin(a) * r];
        const [a, b] = [-0.6 + (k / 14) * 4.6, -0.6 + ((k + 1) / 14) * 4.6];
        quad(t, P(a, 0.36), P(b, 0.36), P(b, 0.28), P(a, 0.28), [0, 1, 0], WHITE);
      }
      const bar = (x0, zz0, x1, zz1) => quad(t, [cx + x0, y, Z + zz0], [cx + x1, y, Z + zz0], [cx + x1, y, Z + zz1], [cx + x0, y, Z + zz1], [0, 1, 0], WHITE);
      bar(-0.12, -0.32, -0.02, 0.12);
      bar(-0.02, 0.02, 0.32, 0.12);
      bar(0.24, 0.12, 0.34, 0.46);
      bar(-0.14, -0.58, 0.02, -0.42);
    }
  }),

  mon_zebra: model('matte', (pick, w, d, h, c, prop) => {
    const t = pick();
    const n = Math.max(1, Math.round(w / 1.05));
    const yellow = prop('form') === 'yellow';
    for (let i = 0; i < n; i++) {
      box(t, F, -w / 2 + (w * (i + 0.5)) / n, 0, (w / n) * 0.5, d, 0, h, c, false);
      if (yellow && i) box(t, F, -w / 2 + (w * i) / n, 0, (w / n) * 0.498, d, 0, h * 0.9, '#f0b81f', false);
    }
  }),

  mon_billboard: model('metal', (pick, w, d, h, c, prop) => {
    const t = pick();
    const form = prop('form');
    const colors = ['#2a7fb8', '#e9f1f4', '#f0b429', '#d9583b', '#3f7d58'];
    if (form === 'pillar') {
      const R = Math.min(w, d) / 2;
      const top = h * 0.8;
      lathe(
        t,
        0,
        0,
        [
          [R * 0.98, 0],
          [R * 0.98, h * 0.06],
          [R * 0.86, h * 0.08],
          [R * 0.86, top],
          [R, top + h * 0.02],
          [R, top + h * 0.04],
          [R * 0.6, top + h * 0.1],
          [R * 0.2, h * 0.96],
          [0, h],
        ],
        c,
        32,
      );
      const g = pick('gloss');
      for (let i = 0; i < 6; i++) {
        const a0 = (i / 6) * TAU + 0.05;
        const a1 = ((i + 1) / 6) * TAU - 0.05;
        for (let k = 0; k < 5; k++) {
          const [p, q] = [a0 + ((a1 - a0) * k) / 5, a0 + ((a1 - a0) * (k + 1)) / 5];
          for (const [y0, y1, col] of [
            [0.14, 0.42, colors[i % 5]],
            [0.45, 0.74, colors[(i + 2) % 5]],
          ]) {
            const P = (a, y) => [Math.cos(a) * R * 0.875, h * y, Math.sin(a) * R * 0.875];
            quad(g, P(p, y0), P(q, y0), P(q, y1), P(p, y1), [Math.cos(p), 0, Math.sin(p)], col);
          }
        }
      }
      lathe(
        pick('glow'),
        0,
        0,
        [
          [R * 0.93, top - 0.02],
          [R * 0.93, top + h * 0.012],
        ],
        LIGHT,
        32,
      );
      return;
    }
    const ph = Math.min(w * 0.5, h * 0.55);
    const y0 = h - ph;
    const z = 0;
    const xs = form === 'pole' ? [0] : [-w * 0.28, w * 0.28];
    for (const x of xs) {
      const r = form === 'pole' ? Math.min(0.26, d * 0.3) : 0.13;
      lathe(
        t,
        x,
        z - d * 0.08,
        [
          [r * 1.3, 0],
          [r * 1.3, 0.05],
          [r, 0.06],
          [r, y0 + ph * 0.2],
        ],
        c,
        16,
      );
      box(t, F, x, z - d * 0.08, 0.14, 0.12, y0 - 0.02, h - ph * 0.08, c);
    }
    box(t, F, 0, z, w, 0.18, y0, h, tone(c, 0.8));
    const g = pick('gloss');
    // плакат: небо, горы, солнце — без надписей
    const face = z + 0.09;
    const W = w - 0.24;
    const [b, e] = [y0 + 0.12, h - 0.12];
    const H = e - b;
    box(g, F, 0, face + 0.004, W, 0.008, b, e, '#8cc4e4');
    const pl = (list, k, col) =>
      plate(
        g,
        F,
        0,
        face + 0.008 + k * 0.004,
        list.map(([u, v]) => [(u - 0.5) * W, b + v * H]),
        0.004,
        col,
      );
    pl(
      Array.from({ length: 18 }, (_, i) => [0.76 + Math.cos((i / 18) * TAU) * 0.13 * (H / W), 0.74 + Math.sin((i / 18) * TAU) * 0.13]),
      0,
      '#ffd65a',
    );
    pl(
      [
        [0, 0],
        [0, 0.35],
        [0.2, 0.72],
        [0.48, 0.24],
        [0.48, 0],
      ],
      0,
      '#7d93a8',
    );
    pl(
      [
        [0.3, 0],
        [0.3, 0.2],
        [0.58, 0.62],
        [1, 0.22],
        [1, 0],
      ],
      1,
      '#5f7c92',
    );
    pl(
      [
        [0.14, 0.6],
        [0.2, 0.72],
        [0.27, 0.6],
        [0.2, 0.56],
      ],
      1,
      '#f4f7f8',
    );
    pl(
      [
        [0, 0],
        [0, 0.22],
        [1, 0.14],
        [1, 0],
      ],
      2,
      '#5e9455',
    );
    for (const s of [-1, 1]) {
      // прожекторы на кронштейнах снизу
      const x = s * w * 0.3;
      beam(t, F.p(x, z + 0.06, y0 + 0.03), F.p(x, d / 2 - 0.06, y0 - 0.1), 0.03, 0.03, c);
      box(t, F, x, d / 2 - 0.05, 0.34, 0.1, y0 - 0.16, y0 - 0.06, DARK);
      box(pick('glow'), F, x, d / 2 - 0.05, 0.28, 0.07, y0 - 0.06, y0 - 0.052, LIGHT);
    }
  }),
};

/** Кольцевая развязка: полотно, островок с клумбой, тротуар по краю. */
function ringRoad(pick, w, d, c) {
  const oval = (k) => Array.from({ length: 48 }, (_, i) => ({ x: (Math.cos((i / 48) * TAU) * w * k) / 2, y: (Math.sin((i / 48) * TAU) * d * k) / 2 }));
  const ring = (t, a, b, y0, y1, col) => {
    const [p, q] = [oval(a), oval(b)];
    for (let i = 0; i < 48; i++) prism(t, [p[i], p[(i + 1) % 48], q[(i + 1) % 48], q[i]], y0, y1, col);
  };
  prism(pick(), oval(1), 0, ROAD.top, c);
  const inner = 0.42;
  ring(pick('granite'), inner, inner - (ROAD.curbW * 2) / Math.min(w, d), ROAD.top - 0.02, ROAD.curb, '#a9a59c');
  prism(pick('matte'), oval(inner - (ROAD.curbW * 2) / Math.min(w, d)), ROAD.top - 0.02, ROAD.curb - 0.02, LEAF);
  const t = pick('matte');
  for (let i = 0; i < 24; i++) {
    const [a, b] = [((i + 0.2) / 24) * TAU, ((i + 0.8) / 24) * TAU];
    const P = (an, k) => ({ x: (Math.cos(an) * w * k) / 2, y: (Math.sin(an) * d * k) / 2 });
    const e = 0.12 / Math.min(w, d);
    prism(t, [P(a, 0.71 - e), P(b, 0.71 - e), P(b, 0.71 + e), P(a, 0.71 + e)], ROAD.top, ROAD.top + ROAD.line, WHITE);
  }
}

/** Надпись из брусков: у буквы сетка 2 × 4, u — шаг сетки. */
function letters(g, text, map, u, y, o, color) {
  const step = u * 3;
  [...text].forEach((ch, i) => {
    const x = (i - (text.length - 1) / 2) * step - u;
    for (const [x0, y0, x1, y1] of map[ch]) {
      const th = u * 0.62;
      const [a, b] = [x + Math.min(x0, x1) * u - th / 2, x + Math.max(x0, x1) * u + th / 2];
      box(g, F, (a + b) / 2, o + 0.003, b - a, 0.006, y + (Math.min(y0, y1) - 2) * u - th / 2, y + (Math.max(y0, y1) - 2) * u + th / 2, color);
    }
  });
}
