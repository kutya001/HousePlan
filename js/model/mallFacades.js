/**
 * Фасады Asia Mall и Bulvar Mall для модели mall (geometry/landmark/malls.js).
 * Точки — [s, y]: метры от середины стены вправо, если смотреть на неё с улицы, и вверх от пола первого этажа.
 * Пропорции — по снимкам в новостях, приблизительные. Панно — свой рисунок: горы, солнце и степь.
 */
const WHITE = '#f1f1ee';
const TEAL = '#1f8f96';
const round = (x, y, r, n = 18) => Array.from({ length: n }, (_, i) => [x + r * Math.cos((i / n) * 2 * Math.PI), y + r * Math.sin((i / n) * 2 * Math.PI)]);
const TOP = 18.5;
const END = 53.7; // половина главного фасада Asia Mall

/** Слои панно снизу вверх; каждый следующий чуть ближе к зрителю. Середина внизу свободна — там вход. */
const MURAL = [
  ['#58b4d8', [[-END, 0.3], [-9, 0.3], [-9, 4], [9, 4], [9, 0.3], [END, 0.3], [END, TOP], [-END, TOP]]],
  ['#e9a23b', [[-END, 0.3], [-9.2, 0.3], [-9.2, 4.6], [-22, 7], [-36, 9.6], [-END, 6]]],
  ['#6fa24a', [[-END, 0.3], [-9.2, 0.3], [-9.2, 2.2], [-24, 4], [-38, 2.8], [-END, 4]]],
  ['#2f8f9f', [[-9, 4.1], [0, 9.4], [5, 7], [14, 13.4], [21, 8.4], [27, 10], [34, 5], [34, 0.3], [9.2, 0.3], [9.2, 4.1]]],
  ['#d8322f', [[-16, 6.4], [-9.5, 5], [12, TOP], [2, TOP]]],
  ['#f2b632', [[25, 0.3], [33, 0.3], [30.5, 7.5], [24, 12.6], [20, 14], [25.5, 8]]],
  ['#24365e', [[33, 0.3], [END, 0.3], [END, 4], [42, 7.6], [36, 6]]],
  ['#3f8a4f', [[43, 0.3], [END, 0.3], [END, 2.8]]],
  ['#f5b52e', round(-15.5, 13.2, 4.6)],
  ['#ffd968', round(-15.5, 13.2, 3)],
  [WHITE, [[11.4, 11.2], [14, 13.4], [16.9, 11.3], [15.2, 11.9], [14, 10.8], [12.8, 11.9]]],
];

/** Белые ленты: левая с вырезом-ромбом и правая — зигзагом через весь фасад. */
const LEFT = [
  [-END, TOP + 0.1], [-17.6, TOP + 0.1], [-23.3, 15.7], [-28.2, 17.2], [-39.8, 12.5], [-37.4, 10.7], [-26.4, 15.1], [-14.1, 9.2],
  [-20.8, 7.8], [-25.4, 10.1], [-30.3, 8.1], [-33.1, 9.1], [-48, 1.7], [-END, 1],
];
const RIGHT = [
  [-17.6, 5.4], [12.6, TOP + 0.1], [16, TOP + 0.1], [35.9, 9.9], [38.5, 9.8], [42.5, 11.6], [24, TOP + 0.1], [END, TOP + 0.1],
  [END, 3], [50, 3], [41, 7], [36.5, 5.8], [14.1, 16.3], [-16, 4.1],
];

export const ASIA = {
  fins: [{ step: 6, w: 5.96, out: 0.3, color: WHITE, from: 4, dirs: ['N', 'S', 'W'] }],
  cornice: { out: 1.05, h: 0.7, color: WHITE, lift: 0.5 },
  plates: [
    ...MURAL.map(([color, pts], i) => ({ dir: 'E', pts, color, o: 0.14 + i * 0.05, flat: i > 0 })),
    { dir: 'E', pts: LEFT, o: 0.95, color: WHITE },
    { dir: 'E', pts: RIGHT, o: 0.95, color: WHITE },
    { dir: 'E', pts: round(-44.6, 15.4, 1.5), o: 1.05, color: TEAL, flat: true },
    { dir: 'E', pts: round(-44.6, 15.4, 0.85), o: 1.12, color: '#f0a81e', flat: true },
  ],
  petals: [
    { dir: 'E', o: 1.03, color: TEAL, area: [[-53, 12.6], [-53, 2.2], [-48.6, 2.6], [-42, 6.2], [-43, 9]], thin: -41 },
    { dir: 'E', o: 1.03, color: TEAL, area: [[34.5, 17.6], [52.9, 17.6], [52.9, 4.2], [50.4, 4], [44.5, 7], [44.5, 12.4]], thin: 34 },
  ],
  signs: [{ dir: 'E', text: 'ASIA MALL', s: -36.2, h: 1.6, o: 0.96, y: 14.7, color: '#f0a81e' }],
  lanterns: [
    { dir: 'E', s: -34.5, o: -16, w: 9, d: 12, h: 3.4, side: TEAL, color: '#f3d21c' },
    { dir: 'E', s: -11, o: -17, w: 15, d: 12, h: 2.2, rise: 2, color: '#f3d21c', atrium: true }, // над атриумом: внутри вместо него стеклянный
    { dir: 'E', s: 10.5, o: -20, w: 9, d: 14, h: 2.2, color: '#c9ced1' },
    { dir: 'E', s: 26.5, o: -36, w: 11, d: 26, h: 1.6, rise: 1.6, color: '#f3d21c' },
  ],
  square: { dir: 'E' },
  skylight: true,
};

const PALE = '#e6dfd0';
const BRICK = '#b0654a';
const LOW = 4.8; // верх белого пояса над первым этажом

/** Стена Bulvar Mall, которая отходит от угла: k = 1 — угол слева, −1 — справа; half — половина её длины. */
const wing = (dir, k, half) => {
  const at = (pts) => pts.map(([s, y]) => [k * s, y]);
  return {
    plates: [
      {
        dir, o: 0.35, color: PALE,
        pts: at([[-half, 17.5], [-24, 17.5], [-22.5, 16.6], [-17.2, LOW], [-7.6, LOW], [0.6, 16], [2.4, 16.8], [half, 16.8], [half, 26.4], [-half, 26.4]]),
      },
      { dir, o: 0.12, color: '#5a3226', pts: at([[-7.4, LOW], [half, LOW], [half, 16.7], [2.4, 16.7], [0.7, 15.9]]) },
    ],
    slats: [{ dir, edge: at([[-7, LOW + 0.2], [1.4, 16.5]]), to: k * half, color: BRICK }],
    rims: [
      { dir, pts: at([[half, 16.8], [2.4, 16.8], [0.6, 16], [-7.2, 5.4], [-8.6, LOW + 0.15], [-17.2, LOW + 0.15]]) },
      { dir, pts: at([[-half, 17.6], [-24, 17.6], [-22.4, 16.6], [-17.2, LOW + 0.1]]), size: [0.6, 0.3] },
    ],
    boxes: [-12.5, 9, 18.5, 28].map((s) => ({ dir, s: k * s, o: 0.12, w: 7, d: 0.16, y0: 1.1, y1: 3.5, color: '#3d2fc4' })),
    signs: [['BULVAR', 2, 12.4], ['MALL', 1.1, 10.7]].map(([text, h, y]) => ({ dir, text, h, y, s: k * -11, o: 0.36, color: '#2b2c30' })),
  };
};
const wings = [wing('E', 1, 33.2), wing('S', -1, 32.4)];
const both = (name) => wings.flatMap((w) => w[name]);

export const BULVAR = {
  fins: [{ step: 5, w: 4.95, out: 0.35, color: PALE, from: LOW, dirs: ['N', 'W'] }],
  bands: { out: 0.8, h: 0.9, color: WHITE, from: 1, every: 9 },
  cornice: { out: 0.6, h: 1.2, color: WHITE },
  plates: both('plates'),
  slats: both('slats'),
  rims: both('rims'),
  boxes: both('boxes'),
  signs: both('signs'),
  wraps: [
    { dirs: ['S', 'E'], y0: 17.5, y1: 26.4, out: 0.35, color: PALE },
    { dirs: ['S', 'E'], run: 12, y0: LOW + 0.5, y1: 11.6, out: 0.4, color: '#4a3bd6' },
  ],
  tops: [{ dir: 'S', o: -33, w: 24, h: 5, y: 1.2, color: '#b4d0dc' }],
};
