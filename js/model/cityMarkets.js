/**
 * Рынки Бишкека: ряды контейнеров и навесов, приметные павильоны и уточнения к домам внутри рынков. Без DOM и без three.
 *
 * Границы и проходы Дордоя, «Оберона» и «Кудайбергена» — из OpenStreetMap: проходы там нарисованы и подписаны.
 * Где проходов на карте нет (соседние с Дордоем ряды, навесы Ошского рынка и «Мадины»), расстановка условная —
 * в описании места это сказано. Облик — по фотографиям в новостях. Модели — в geometry/landmark/market.js.
 */
const GAP = 0.1; // м: щель между рядами, стоящими спина к спине

/** Проходы с глубиной рядов по сторонам: ряд занимает место до середины между соседними проходами. */
function withDepth(lines, half, max) {
  return lines.map(([x0, y0, x1, y1], i) => {
    const L = Math.hypot(x1 - x0, y1 - y0);
    // слева и справа — как у сетки прохода: наружу смотрит (−dy, dx)
    const side = (x, y) => ((x - x0) * -(y1 - y0) + (y - y0) * (x1 - x0)) / L;
    const depth = [-1, 1].map((k) => {
      let room = max;
      lines.forEach((l, j) => {
        if (i === j) return;
        const [a, b] = [side(l[0], l[1]) * k, side(l[2], l[3]) * k];
        if (a > 0 || b > 0) room = Math.min(room, Math.min(a, b) / 2 - half - GAP);
      });
      return Math.max(0, Math.round(room * 100) / 100);
    });
    return [x0, y0, x1, y1, ...depth];
  });
}

/** Проходы внутри многоугольника: направление deg (0 — на восток), шаг pitch, отступ от границы edge. */
export function aislesIn(poly, deg, pitch, edge = 2) {
  const a = (deg * Math.PI) / 180;
  const [c, s] = [Math.cos(a), Math.sin(a)];
  const own = poly.map(([x, y]) => [x * c + y * s, y * c - x * s]);
  const [lo, hi] = [Math.min(...own.map((p) => p[1])), Math.max(...own.map((p) => p[1]))];
  const n = Math.max(1, Math.floor((hi - lo) / pitch));
  const spans = (v) => {
    const cuts = [];
    own.forEach((p, i) => {
      const q = own[(i + 1) % own.length];
      if (p[1] > v !== q[1] > v) cuts.push(p[0] + ((v - p[1]) / (q[1] - p[1])) * (q[0] - p[0]));
    });
    return cuts.sort((p, q) => p - q);
  };
  const out = [];
  for (let i = 0; i < n; i++) {
    const v = (lo + hi) / 2 + (i - (n - 1) / 2) * pitch;
    const [mid, near, far] = [v, v - pitch / 2 + 0.2, v + pitch / 2 - 0.2].map(spans);
    // ряд с обеих сторон прохода не должен выйти за границу — берём общую часть трёх сечений
    if (mid.length !== 2 || near.length < 2 || far.length < 2) continue;
    const from = Math.max(mid[0], near[0], far[0]) + edge;
    const to = Math.min(mid[1], near.at(-1), far.at(-1)) - edge;
    if (to - from < 15) continue;
    out.push([from * c - v * s, from * s + v * c, to * c - v * s, to * s + v * c].map((k) => Math.round(k * 100) / 100));
  }
  return out;
}

/** Рынок из рядов: проходы делятся на части по few, чтобы ни одна модель не была тяжёлой. Искать и подписывать нужно только первую. */
function market({ key, name, about, lines, half = 2.85, depth = 5.9, few = 4, hide, ...params }) {
  const aisles = withDepth(lines, half, depth);
  const out = [];
  for (let i = 0; i < aisles.length; i += few) {
    const list = aisles.slice(i, i + few);
    const mid = (k) => Math.round((list.reduce((s, a) => s + a[k] + a[k + 2], 0) / list.length / 2) * 10) / 10;
    const [x, y] = [mid(0), mid(1)];
    const r = Math.ceil(Math.max(...list.flatMap((a) => [Math.hypot(a[0] - x, a[1] - y), Math.hypot(a[2] - x, a[3] - y)])) + half + depth);
    out.push({ key: `${key}${i || ''}`, name, about, building: null, x, y, angle: 0, r, parts: 'rows', params: { aisles: list, half, ...params }, ...(i ? { part: true } : hide && { hide }) });
  }
  return out;
}

const BLUE = ['#3f86a8', '#3f86a8', '#518eaf', '#4a93b0', '#357690', '#518eaf', '#3f86a8', '#c9c2ae', '#7fae98', '#a5502f'];
const DORDOY = { tiers: 2, colors: BLUE, roof: { color: '#a9adab', ridge: '#eef2ee' } };
const FOOD = ['#b8482f', '#d79a2f', '#5f8a3a', '#c9b23c', '#7a3b57', '#d8cdb0', '#a5622f'];

/** Проходы Дордоя с севера на юг: «−1 проход» … «16 проход». */
const PASSAGES = [
  [1380, -7074, 1608, -7058], [1378, -7057, 1604, -7040], [1377, -7038, 1600, -7020], [1376, -7019, 1596, -7002], [1376, -7001, 1592, -6985],
  [1374, -6982, 1588, -6964], [1374, -6965, 1584, -6948], [1373, -6945, 1581, -6930], [1372, -6928, 1576, -6910], [1372, -6912, 1574, -6895],
  [1371, -6895, 1572, -6881], [1370, -6873, 1568, -6862], [1369, -6853, 1564, -6842], [1368, -6836, 1561, -6824], [1367, -6817, 1558, -6805],
  [1366, -6802, 1555, -6787], [1366, -6782, 1552, -6773], [1365, -6771, 1550, -6761],
];
/** Косой проход через весь рынок. */
const SLANT = [[1408, -6743, 1509, -7020]];

const near = (what) => `${what} рядом с Дордоем: контейнеры в два яруса. Проходов на открытой карте нет, поэтому ряды расставлены условно.`;
const sector = (key, name, poly, hide) => market({ key, name: `Рынок «Дордой»: ${name}`, about: near(`Ряды «${name}»`), lines: aislesIn(poly, 4, 17.8), few: 8, hide, ...DORDOY });

/** Здание рынка с приметной крышей. */
const hall = (key, name, about, building, x, y, patch, parts, params) => ({
  key, name, about, building, x, y, angle: 0, patch: { name, look: 'plaster', kind: 'retail', ...patch }, parts, params,
});
const redVault = (building, x, y, i) => ({
  ...hall(`ortosay${i || ''}`, 'Орто-Сайский рынок', 'Главный рынок юга города: крытые ряды под красными сводами. Какие именно ряды под сводами, взято по снимку с воздуха приблизительно.', building, x, y, { floors: 1, height: 4, color: '#cdbd95' }, 'vaults', { color: '#b5595a', rise: 2.4 }),
  ...(i && { part: true }),
});

export const BISHKEK_MARKETS = [
  ...market({
    key: 'dordoy', name: 'Рынок «Дордой»',
    about: 'Один из самых больших рынков Центральной Азии. Контейнеры в два яруса: внизу магазин, наверху склад, над проходами — общая крыша. Проходы стоят на своих местах, от «−1» до «16».',
    lines: PASSAGES, cuts: SLANT, hide: ['eb4a5d82ad6f'], ...DORDOY,
  }),
  ...market({
    key: 'dordoySouth', name: 'Рынок «Дордой»: южные ряды', about: 'Проходы у южного входа, рядом с «Дордой Азией».',
    lines: [[1377, -6742, 1378, -6690], [1393, -6742, 1394, -6694], [1434, -6742, 1435, -6672], [1449, -6742, 1450, -6672], [1467, -6742, 1468, -6666], [1485, -6742, 1486, -6687]],
    few: 6, hide: ['02fcc73420e6'], ...DORDOY,
  }),
  ...sector('dordoyChina', 'Китайские ряды', [[1267, -6879], [1264, -6763], [1361, -6751], [1365, -6869]]),
  ...sector('dordoyKerben', 'Кербен', [[1144, -7112], [1140, -6883], [1246, -6880], [1254, -7107]]),
  ...sector('dordoyWest', 'западные ряды', [[1140, -6883], [1135, -6872], [1132, -6784], [1264, -6763], [1267, -6879]]),
  ...sector('dordoyMiddle', 'средние ряды', [[1254, -7107], [1246, -6880], [1364, -6870], [1370, -7096]], ['01857dd5b642']),
  ...sector('dordoyKerbenNorth', 'Кербен, север', [[1083, -7360], [1068, -7175], [1147, -7137], [1180, -7137], [1184, -7360]]),

  ...market({
    key: 'oberon', name: 'Рынок «Оберон»', about: 'Восточная часть Орто-Сайского рынка: ряды вдоль проходов, как они подписаны на открытой карте.',
    lines: [[1270, 4491, 1420, 4500.6], [1300, 4521, 1439, 4530], [1299, 4531, 1439, 4539], [1330, 4546, 1436, 4551.9], [1329, 4563, 1442, 4567.7]],
    hide: ['bdae618c45fc'], half: 1.9, few: 5, tiers: 1, colors: ['#9aaab7', '#bdc9d4', '#cdbd95', '#8fa3b2'], top: '#aab8c4', roof: { color: '#b5595a', arch: true, rise: 1.6 },
  }),
  redVault('7d09f68a7cb5', 1097.9, 4496, 0),
  redVault('60c01853b0d1', 1125.8, 4493.5, 1),
  redVault('7c029282c345', 1156.7, 4496.1, 2),
  redVault('57a3ff439471', 1187.4, 4508.1, 3),

  hall('osh', 'Ошский рынок: «Кыял»', 'Торговый дом «Кыял» — ромб с двумя башенками у самого большого продуктового рынка города. Рынок готовят к переезду на новое место.', 'b9be413eacc6', -2789.3, -112.4, { floors: 2, height: 9, look: 'public', color: '#d8cdb2' }, 'kyyal'),
  hall('oshHall', 'Ошский рынок: крытый зал', 'Зал с тремя зелёными сводами рядом с «Кыялом».', '4939474d89c0', -2664.6, -122.8, { floors: 2, height: 8, color: '#d2bd7e' }, 'vaults', { n: 3, color: '#2f6b55', rise: 4, end: '#d2bd7e' }),
  ...market({
    key: 'oshStalls', name: 'Ошский рынок: навесы', about: 'Жестяные навесы с прилавками к югу от «Кыяла». Место — по снимку с воздуха, расстановка условная.',
    lines: aislesIn([[-2868, -146], [-2855, -112], [-2813, -68], [-2813, -57], [-2867, -57]], 90, 7.6, 1),
    half: 1.7, depth: 2, few: 12, tiers: 0, roof: { color: '#aab2b0', rise: 1.2 }, goods: FOOD,
  }),

  hall('alamedin', 'Аламединский рынок', 'Старый крытый рынок: над залом поднят тёмный куб с окнами по кругу, на его крыше — конусы вытяжек.', '3a3434952300', 2773.9, -1193.4, { floors: 1, height: 8, color: '#b9bdb9' }, 'smokeHall'),
  hall('alamedinArches', 'Аламединский рынок: крытые ряды', 'Ряды под светлыми сводами в восточной части рынка.', '8e168a66adf6', 2879.8, -1182.1, { floors: 1, height: 6, color: '#c9ced0' }, 'vaults', { n: 6, color: '#a1b4ba', rise: 2.6, end: '#c9ced0' }),

  hall('madina', 'Рынок «Мадина»', 'Рынок тканей. Павильон-звезда под голубым шатром — его главная примета. По сообщениям новостей, рынок закрывают, на его месте собираются строить жильё.', '742b1620ce5b', 2817.9, 462.8, { floors: 1, height: 6.5, color: '#8fb6cf' }, 'starTent', { color: '#4f97cf', rise: 6 }),
  hall('madinaGate', 'Рынок «Мадина»: павильон у дороги', 'Небольшой павильон под голубым сводом.', 'd657ff0ef817', 2756.7, 403.5, { floors: 1, height: 5, color: '#c9d2d4' }, 'vaults', { color: '#6fb1c9', rise: 3, end: '#94becc' }),

  ...market({
    key: 'kudaybergen', name: 'Авторынок «Кудайберген»', about: 'Запчасти и автосервисы. Проходы — с открытой карты; облик рядов условный: хорошего снимка не нашлось.',
    lines: [[-6719, -619], [-6715, -602], [-6712, -585], [-6709, -568], [-6708, -552]].map(([x, y]) => [x, y, -6662, y + 1]),
    few: 6, tiers: 1, colors: ['#cfc09a', '#c4b48c', '#d6caa9', '#7a9a86', '#8a4a44'], top: '#7f8f80',
  }),
];

/** Дома внутри рынков, которые карта принимает за жильё: на деле это павильоны. Строка — этажей и id. */
const PAVILIONS = [
  [1, '75058e6783d0 868ec366f6aa 34330e5441bb 4d9e3248a98e e567d550a484 12452c81fc0a e7356de3d402 2f72980d765e 9ed6579ba689 ee22b5654dbd f3625ac83140 28ff5c7d26c8 ed8cc4a60a81 193e0ada785e 3881a9506b23'],
  [2, '6d4ad0b17544 ad3fc73a0e36 a32e72d9f73b db8b19e362f7 642eaf9dacdb a652d1e5ac8f f3d8f19b1ef9 1ad6c0776216'],
  [2, 'a85d7a4de3a4 c80a9b074ebf 28e584a69575 c858eaf40c67 0ad4ab262e07 704cf6caa388 a1140a96e049 a6ecd3351f02 603375ea2088 70aa61fc3002 df6def05e401 9e47fcb207d5 f53c45083ce4 fb8a2206b26e ba9298bd2398 6d5937e3b986 1e0dbfb4534f f61b098ec075'],
  [1, 'f5bf73855e4b e0ba0b72b25a 21bd1046f8ff d33e261a4a53 1e9a74bee0e2 359f4e3609d2 972194211872 686376de1883 cbce23e84ef5 bcb1851494de bafc2e9d87c8 953e0deeb2c5 4720f28a0e92 9dc57545d482 da0feff9d6cf'],
];

/** Корпуса Ошского рынка к югу от «Кыяла»: два-три этажа со светлыми стенами, а не стеклянные офисы. */
const OSH_HALLS = 'de72b5c68070 36452e684b3b 3ae79fc86798 d830259d71ba 8a2687e5bdd1 aeef91736fa2 b3c8392ed6c8 113d618947b2 2c28f409755d 490efe7d14b2 49f8c26daf78 4f3f1509b198 544b4d698519 5ed8cfe19265 88ce3aecf1c1 92b183288728 9476d876be9b 9ddeac9de7c8 add6d59a7e86 d548aadae1fc e754ba6435f2 f0899ed7f7bd f72b3672a015'.split(' ');
/** Этим четырём тень приписала 4–7 этажей: выше трёх там нет. Сколько точно у каждого — неизвестно, это по-прежнему оценка. */
const OSH_TALL = OSH_HALLS.slice(0, 4);

const WALLS = ['#d5cdb8', '#c9ced0', '#cdbd95', '#dadbd6'];

/** Уточнения к домам рынков: [id, поля]. */
export const marketFacts = (cityId) =>
  cityId === 'bishkek' ? [...OSH_HALLS.map((id, i) => [id, { look: 'plaster', color: WALLS[i % WALLS.length], ...(OSH_TALL.includes(id) && { est: 3 }) }]), ...PAVILIONS.flatMap(([floors, ids]) => ids.split(' ').map((id, i) => [id, { kind: 'retail', kindGuess: false, floors, floorsGuess: false, est: 0, height: 0, look: 'plaster', color: WALLS[i % WALLS.length] }]))] : [];
