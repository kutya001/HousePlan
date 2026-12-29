/**
 * «Город и памятники»: статуи, обелиски, фонтаны, фонари, светофоры, остановки и настоящие объёмные дороги.
 * Каталог, цены и знаки для плана; 3D-модели — view3d/builders/itemsMonuments.js. Смысл полей — в шапке catalogArch.js.
 * walk — по предмету ходят и ездят: дорога, тротуар, «зебра»; walk — высота, на которой стоит манекен.
 */
const city = (type, name, w, d, h, color, more = {}) => ({ type, name, category: 'monument', w, d, h, color, outdoor: true, ...more });

const BRONZE = '#6e5638';
const ASPHALT = '#55585b';
const STEEL = '#5b636a';
const FIGURES = ['bronze', 'marble', 'granite', 'steel', 'gold', 'concrete'];
const STONES = ['granite', 'redgranite', 'marble', 'sandstone', 'concrete'];

/** Дорожное полотно: верх асфальта, борт над ним, тротуар. Дорога и перекрёсток стыкуются без ступеньки. */
export const ROAD = { top: 0.06, curb: 0.18, curbW: 0.16, line: 0.006 };

export const CATALOG_MONUMENTS = [
  city('mon_statue', 'Памятник на постаменте', 2.4, 2.4, 5, BRONZE, {
    sizes: { bust: { w: 1.6, d: 1.6, h: 3 }, pair: { w: 3 } },
    props: { form: 'stand', material: 'bronze' },
    forms: { stand: 'Стоящая фигура', raised: 'С поднятой рукой', sit: 'Сидящая фигура', bust: 'Бюст', woman: 'Женщина в платье', pair: 'Двое' },
    mats: FIGURES,
  }),
  city('mon_rider', 'Конный памятник', 2.8, 4.6, 6.5, BRONZE, {
    sizes: { rear: { h: 7 } },
    props: { form: 'walk', material: 'bronze' },
    forms: { walk: 'Конь идёт', rear: 'Конь на дыбах', banner: 'Со знаменем' },
    mats: FIGURES,
  }),
  city('mon_obelisk', 'Обелиск', 2.4, 2.4, 10, '#8d8883', {
    props: { form: 'square', material: 'granite', extra: true },
    forms: { square: 'Четырёхгранный', star: 'Со звездой', column: 'Колонна с шаром' },
    labels: { extra: 'Ступени' },
    mats: STONES,
  }),
  city('mon_stele', 'Стела', 3, 1, 3.6, '#8a5247', {
    props: { form: 'flat', material: 'redgranite' },
    forms: { flat: 'Плита', wave: 'Волна', trio: 'Три плиты' },
    mats: STONES,
  }),
  city('mon_arch', 'Триумфальная арка', 11, 4, 11, '#d6bf97', {
    sizes: { one: { w: 8, h: 9 } },
    props: { form: 'three', order: 'corinth', material: 'sandstone' },
    forms: { one: 'Один проём', three: 'Три проёма' },
    mats: STONES,
  }),
  city('mon_flame', 'Вечный огонь', 3.6, 3.6, 1.3, '#8a5247', {
    lamp: true,
    lampAt: 0.8,
    props: { form: 'star', material: 'redgranite' },
    forms: { star: 'Звезда', bowl: 'Чаша' },
    mats: STONES,
  }),
  city('mon_fountain', 'Фонтан городской', 6, 6, 3.4, '#d6bf97', {
    props: { form: 'bowls', material: 'sandstone' },
    forms: { bowls: 'Чаши друг над другом', cascade: 'Каскад', jets: 'Струи по кругу' },
    mats: STONES,
  }),
  city('mon_flag', 'Флагшток с флагом', 2.6, 0.7, 9, '#d6202c', { props: { form: 'kg' }, forms: { kg: 'Флаг Кыргызстана', plain: 'Полотнище своего цвета' } }),
  city('mon_clock', 'Часы уличные', 0.9, 0.9, 4, '#34383c', {
    lamp: true,
    lampAt: 0.85,
    props: { form: 'classic' },
    forms: { classic: 'Старинные', modern: 'Современные' },
  }),
  city('mon_road_lamp', 'Фонарь дорожный', 2.4, 0.4, 8, STEEL, {
    lamp: true,
    lampAt: 0.94,
    sizes: { double: { w: 4 } },
    props: { form: 'single' },
    forms: { single: 'С одной стороны', double: 'На две стороны' },
  }),
  city('mon_park_lamp', 'Фонарь парковый', 0.6, 0.6, 3.8, '#2f3336', {
    lamp: true,
    lampAt: 0.86,
    sizes: { post: { w: 0.3, d: 0.3, h: 1.1 } },
    props: { form: 'lantern' },
    forms: { lantern: 'Старинный', globe: 'Шар', post: 'Столбик-цилиндр' },
  }),
  city('mon_twin_lamp', 'Фонарь двойной', 1.7, 0.6, 4.4, '#2f3336', {
    lamp: true,
    lampAt: 0.82,
    props: { count: 2 },
    range: [2, 5],
    labels: { count: 'Плафонов' },
  }),
  city('mon_traffic', 'Светофор', 0.5, 0.45, 3.4, '#3a3f44', {
    sizes: { arm: { w: 4.5, h: 6 } },
    props: { form: 'car' },
    forms: { car: 'Для машин', walk: 'Для пешеходов', arm: 'На консоли над дорогой' },
  }),
  city('mon_sign', 'Дорожный знак', 0.7, 0.14, 2.8, '#9aa1a6', {
    props: { form: 'crossing' },
    forms: {
      crossing: 'Пешеходный переход',
      stop: 'Стоп',
      yield: 'Уступите дорогу',
      main: 'Главная дорога',
      noentry: 'Въезд запрещён',
      speed: 'Ограничение 40',
      parking: 'Парковка',
    },
  }),
  city('mon_stop', 'Остановка', 4.4, 1.7, 2.7, STEEL, { props: { form: 'glass' }, forms: { glass: 'Стеклянная', roof: 'С навесом и киоском' } }),
  city('mon_kiosk', 'Киоск', 2.8, 2.4, 3, '#3f6b57', {
    sizes: { round: { w: 2.8, d: 2.8, h: 3.8 } },
    props: { form: 'news' },
    forms: { news: 'Прямой', round: 'Старинный с куполом' },
  }),
  city('mon_bench', 'Скамья парковая', 1.9, 0.7, 0.88, '#9a6b47', {
    props: { form: 'iron' },
    forms: { iron: 'На чугунных ножках', stone: 'На каменных опорах' },
  }),
  city('mon_bin', 'Урна', 0.46, 0.46, 0.95, '#3a3f44', { props: { form: 'round' }, forms: { round: 'Круглая', wood: 'С деревянными рейками' } }),
  city('mon_planter', 'Вазон с цветами', 1.2, 1.2, 1.05, '#d8d2c6', {
    props: { form: 'vase', material: 'concrete' },
    forms: { vase: 'Чаша', box: 'Квадратный' },
    mats: STONES,
  }),
  city('mon_bollards', 'Ограждение столбиками', 4, 0.26, 0.85, '#3a3f44', {
    sizes: { domes: { d: 0.5, h: 0.42 } },
    props: { form: 'posts', count: 4 },
    forms: { posts: 'Столбики', chain: 'С цепями', domes: 'Полусферы', fence: 'Перила вдоль дороги' },
    range: [2, 30],
    labels: { count: 'Столбиков' },
  }),
  city('mon_road', 'Дорога (кусок)', 10, 7, ROAD.curb, ASPHALT, {
    walk: ROAD.top,
    props: { count: 2, extra: true },
    range: [1, 6],
    labels: { count: 'Полос', extra: 'Бордюры' },
  }),
  city('mon_cross', 'Перекрёсток', 11, 11, ROAD.curb, ASPHALT, {
    walk: ROAD.top,
    sizes: { ring: { w: 16, d: 16 } },
    props: { form: 'x', extra: true },
    forms: { x: 'Крестовой', t: 'Т-образный', turn: 'Поворот', ring: 'Кольцо' },
    labels: { extra: '«Зебры»' },
  }),
  city('mon_sidewalk', 'Тротуар', 6, 2.2, ROAD.curb, '#b3aea5', {
    walk: ROAD.curb,
    props: { form: 'slabs' },
    forms: { slabs: 'Плитка', asphalt: 'Асфальт', brick: 'Брусчатка' },
  }),
  city('mon_parking', 'Парковка', 10.4, 5.6, ROAD.curb, ASPHALT, {
    walk: ROAD.top,
    props: { count: 4, extra: true },
    range: [1, 12],
    labels: { count: 'Мест', extra: 'Место для инвалидов' },
  }),
  city('mon_zebra', 'Пешеходный переход', 6.6, 3, 0.012, '#f0f0ea', {
    elevation: ROAD.top,
    walk: 0.006,
    props: { form: 'white' },
    forms: { white: 'Белая «зебра»', yellow: 'Бело-жёлтая' },
  }),
  city('mon_billboard', 'Билборд', 6.2, 0.7, 6.5, STEEL, {
    lamp: true,
    lampAt: 0.7,
    sizes: { pillar: { w: 1.4, d: 1.4, h: 3.6 }, pole: { d: 0.9 } },
    props: { form: 'wide' },
    forms: { wide: 'На двух опорах', pole: 'На одной опоре', pillar: 'Тумба с афишами' },
  }),
];

export const PRICES_MONUMENTS = {
  mon_statue: 850000,
  mon_rider: 2900000,
  mon_obelisk: 620000,
  mon_stele: 240000,
  mon_arch: 5200000,
  mon_flame: 380000,
  mon_fountain: 720000,
  mon_flag: 38000,
  mon_clock: 95000,
  mon_road_lamp: 42000,
  mon_park_lamp: 24000,
  mon_twin_lamp: 34000,
  mon_traffic: 130000,
  mon_sign: 6500,
  mon_stop: 185000,
  mon_kiosk: 260000,
  mon_bench: 14000,
  mon_bin: 4500,
  mon_planter: 12000,
  mon_bollards: 14000,
  mon_road: 145000,
  mon_cross: 260000,
  mon_sidewalk: 24000,
  mon_parking: 120000,
  mon_zebra: 9000,
  mon_billboard: 210000,
};

const TAU = Math.PI * 2;

function fs(ctx) {
  ctx.fill();
  ctx.stroke();
}

function rect(ctx, x0, y0, x1, y1) {
  ctx.beginPath();
  ctx.rect(x0, y0, x1 - x0, y1 - y0);
}

function ell(ctx, rx, ry, x = 0, y = 0) {
  ctx.beginPath();
  ctx.ellipse(x, y, Math.max(1e-4, rx), Math.max(1e-4, ry), 0, 0, TAU);
}

function line(ctx, x0, y0, x1, y1) {
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.stroke();
}

function poly(ctx, pts) {
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
}

const star = (r, n = 5, k = 0.42) =>
  Array.from({ length: n * 2 }, (_, i) => [Math.sin((i * TAU) / (n * 2)) * r * (i % 2 ? k : 1), -Math.cos((i * TAU) / (n * 2)) * r * (i % 2 ? k : 1)]);

/** Постамент с условной фигурой: круг-голова и плечи. */
function plinth(ctx, w, d) {
  rect(ctx, -w / 2, -d / 2, w / 2, d / 2);
  fs(ctx);
  rect(ctx, -w * 0.32, -d * 0.32, w * 0.32, d * 0.32);
  ctx.stroke();
}

function rays(ctx, x, y, r) {
  ell(ctx, r * 0.5, r * 0.5, x, y);
  fs(ctx);
  for (let i = 0; i < 8; i++)
    line(ctx, x + Math.cos((i * TAU) / 8) * r * 0.65, y + Math.sin((i * TAU) / 8) * r * 0.65, x + Math.cos((i * TAU) / 8) * r, y + Math.sin((i * TAU) / 8) * r);
}

/** Белая разметка на асфальте. */
const white = (ctx, fn) => {
  ctx.save();
  ctx.fillStyle = '#fbfbf7';
  fn();
  ctx.restore();
};

const mark = (ctx, x0, y0, x1, y1) => {
  rect(ctx, x0, y0, x1, y1);
  ctx.fill();
};

export const SYMBOLS_MONUMENTS = {
  mon_statue(ctx, w, d) {
    plinth(ctx, w, d);
    ell(ctx, w * 0.2, d * 0.11);
    ctx.stroke();
    ell(ctx, w * 0.08, d * 0.08);
    fs(ctx);
  },
  mon_rider(ctx, w, d) {
    rect(ctx, -w / 2, -d / 2, w / 2, d / 2);
    fs(ctx);
    ell(ctx, w * 0.13, d * 0.28);
    ctx.stroke();
    ell(ctx, w * 0.07, d * 0.09, 0, d * 0.33);
    ctx.stroke();
    ell(ctx, w * 0.17, d * 0.05);
    ctx.stroke();
  },
  mon_obelisk(ctx, w, d) {
    plinth(ctx, w, d);
    for (const s of [-1, 1]) line(ctx, -w * 0.32, s * d * 0.32, w * 0.32, -s * d * 0.32);
  },
  mon_stele(ctx, w, d) {
    rect(ctx, -w / 2, -d / 2, w / 2, d / 2);
    fs(ctx);
    rect(ctx, -w * 0.42, -d * 0.16, w * 0.42, d * 0.16);
    ctx.stroke();
  },
  mon_arch(ctx, w, d, c, prop) {
    rect(ctx, -w / 2, -d / 2, w / 2, d / 2);
    fs(ctx);
    ctx.save();
    ctx.fillStyle = 'rgba(52, 58, 64, 0.72)';
    for (const [x0, x1] of triumphPiers(w, prop('form') === 'three')) {
      rect(ctx, x0, -d / 2, x1, d / 2);
      fs(ctx);
    }
    ctx.restore();
  },
  mon_flame(ctx, w, d) {
    ell(ctx, w / 2, d / 2);
    fs(ctx);
    poly(ctx, star(Math.min(w, d) * 0.4));
    ctx.stroke();
    ell(ctx, w * 0.07, d * 0.07);
    fs(ctx);
  },
  mon_fountain(ctx, w, d) {
    ell(ctx, w / 2, d / 2);
    fs(ctx);
    for (const k of [0.45, 0.24, 0.1]) {
      ell(ctx, w * k, d * k);
      ctx.stroke();
    }
    for (let i = 0; i < 12; i++)
      line(
        ctx,
        Math.cos((i * TAU) / 12) * w * 0.28,
        Math.sin((i * TAU) / 12) * d * 0.28,
        Math.cos((i * TAU) / 12) * w * 0.38,
        Math.sin((i * TAU) / 12) * d * 0.38,
      );
  },
  mon_flag(ctx, w, d) {
    const x = -w / 2 + 0.3;
    ctx.beginPath();
    ctx.moveTo(x, -d * 0.1);
    ctx.quadraticCurveTo(w * 0.1, -d * 0.6, w / 2, 0);
    ctx.lineTo(w / 2, d * 0.14);
    ctx.quadraticCurveTo(w * 0.1, -d * 0.4, x, d * 0.1);
    ctx.closePath();
    fs(ctx);
    ell(ctx, 0.14, 0.14, x, 0);
    fs(ctx);
  },
  mon_clock(ctx, w, d) {
    ell(ctx, w / 2, d / 2);
    fs(ctx);
    line(ctx, 0, 0, 0, -d * 0.34);
    line(ctx, 0, 0, w * 0.22, 0);
  },
  mon_road_lamp(ctx, w, d, c, prop) {
    const two = prop('form') === 'double';
    const x = two ? 0 : -w / 2 + 0.2;
    line(ctx, two ? -w / 2 + 0.2 : x, 0, w / 2 - 0.2, 0);
    ell(ctx, 0.14, 0.14, x, 0);
    fs(ctx);
    rays(ctx, w / 2 - 0.35, 0, 0.35);
    if (two) rays(ctx, -w / 2 + 0.35, 0, 0.35);
  },
  mon_park_lamp(ctx, w, d) {
    rays(ctx, 0, 0, Math.min(w, d) / 2);
  },
  mon_twin_lamp(ctx, w, d) {
    line(ctx, -w / 2 + 0.2, 0, w / 2 - 0.2, 0);
    for (const s of [-1, 1]) rays(ctx, s * (w / 2 - 0.3), 0, 0.3);
    ell(ctx, 0.1, 0.1);
    fs(ctx);
  },
  mon_traffic(ctx, w, d, c, prop) {
    const arm = prop('form') === 'arm';
    const bw = arm ? d : w; // на консоли сам светофор висит у дальнего конца
    const cx = (w - bw) / 2;
    if (arm) {
      line(ctx, -w / 2 + 0.26, 0, cx, 0);
      ell(ctx, 0.12, 0.12, -w / 2 + 0.26);
      fs(ctx);
    }
    rect(ctx, cx - bw / 2, -d / 2, cx + bw / 2, d / 2);
    fs(ctx);
    ctx.save();
    ['#e0412f', '#f0b429', '#37a45a'].forEach((col, i) => {
      ctx.fillStyle = col;
      ell(ctx, bw * 0.12, bw * 0.12, cx + (i - 1) * bw * 0.3, 0);
      ctx.fill();
    });
    ctx.restore();
  },
  mon_sign(ctx, w, d) {
    rect(ctx, -w / 2, -d / 2, w / 2, d / 2);
    fs(ctx);
    ell(ctx, d * 0.3, d * 0.3);
    ctx.stroke();
  },
  mon_stop(ctx, w, d) {
    rect(ctx, -w / 2, -d / 2, w / 2, d / 2);
    fs(ctx);
    ctx.beginPath();
    ctx.moveTo(-w / 2 + 0.12, d * 0.3);
    ctx.lineTo(-w / 2 + 0.12, -d / 2 + 0.12);
    ctx.lineTo(w / 2 - 0.12, -d / 2 + 0.12);
    ctx.lineTo(w / 2 - 0.12, d * 0.3);
    ctx.stroke();
    rect(ctx, -w * 0.3, -d * 0.3, w * 0.3, -d * 0.02);
    ctx.stroke();
  },
  mon_kiosk(ctx, w, d) {
    rect(ctx, -w / 2, -d / 2, w / 2, d / 2);
    fs(ctx);
    rect(ctx, -w * 0.4, -d * 0.38, w * 0.4, d * 0.3);
    ctx.stroke();
    line(ctx, -w * 0.3, d * 0.4, w * 0.3, d * 0.4);
  },
  mon_bench(ctx, w, d) {
    rect(ctx, -w / 2, -d / 2, w / 2, d / 2);
    fs(ctx);
    line(ctx, -w / 2, -d * 0.24, w / 2, -d * 0.24);
    for (const k of [0, 0.2]) line(ctx, -w / 2, d * k, w / 2, d * k);
  },
  mon_bin(ctx, w, d) {
    ell(ctx, w / 2, d / 2);
    fs(ctx);
    ell(ctx, w * 0.3, d * 0.3);
    ctx.stroke();
  },
  mon_planter(ctx, w, d, c, prop) {
    if (prop('form') === 'box') rect(ctx, -w / 2, -d / 2, w / 2, d / 2);
    else ell(ctx, w / 2, d / 2);
    fs(ctx);
    ctx.save();
    for (let i = 0; i < 9; i++) {
      ctx.fillStyle = ['#d9527c', '#f0b429', '#7fae58'][i % 3];
      const r = i ? 0.28 : 0;
      ell(ctx, w * 0.09, d * 0.09, Math.cos((i * TAU) / 8) * w * r, Math.sin((i * TAU) / 8) * d * r);
      ctx.fill();
    }
    ctx.restore();
  },
  mon_bollards(ctx, w, d, c, prop) {
    const n = prop('count');
    if (prop('form') === 'chain' || prop('form') === 'fence') line(ctx, -w / 2 + d / 2, 0, w / 2 - d / 2, 0);
    for (let i = 0; i < n; i++) {
      ell(ctx, d / 2, d / 2, -w / 2 + d / 2 + ((w - d) * i) / (n - 1), 0);
      fs(ctx);
    }
  },
  mon_road(ctx, w, d, c, prop) {
    rect(ctx, -w / 2, -d / 2, w / 2, d / 2);
    fs(ctx);
    if (prop('extra')) for (const s of [-1, 1]) line(ctx, -w / 2, s * (d / 2 - ROAD.curbW), w / 2, s * (d / 2 - ROAD.curbW));
    white(ctx, () => {
      for (const m of laneMarks(w, d, prop('count'))) mark(ctx, m.x0, m.y - 0.07, m.x1, m.y + 0.07);
    });
  },
  mon_cross(ctx, w, d, c, prop) {
    const { arms, a } = crossPlan(w, d, prop('form'));
    if (prop('form') === 'ring') {
      ell(ctx, w / 2, d / 2);
      fs(ctx);
      ell(ctx, w * 0.2, d * 0.2);
      ctx.stroke();
      return;
    }
    rect(ctx, -w / 2, -d / 2, w / 2, d / 2);
    fs(ctx);
    ctx.save();
    ctx.fillStyle = 'rgba(200, 198, 190, 0.9)';
    for (const p of arms.corners) {
      poly(
        ctx,
        p.map((q) => [q.x, q.y]),
      );
      fs(ctx);
    }
    ctx.restore();
    if (prop('extra')) white(ctx, () => zebraMarks(w, d, a, arms.open).forEach((m) => mark(ctx, ...m)));
  },
  mon_sidewalk(ctx, w, d) {
    rect(ctx, -w / 2, -d / 2, w / 2, d / 2);
    fs(ctx);
    const step = Math.max(0.5, d / 4);
    for (let x = -w / 2 + step; x < w / 2 - 0.05; x += step) line(ctx, x, -d / 2, x, d / 2);
    line(ctx, -w / 2, 0, w / 2, 0);
  },
  mon_parking(ctx, w, d, c, prop) {
    rect(ctx, -w / 2, -d / 2, w / 2, d / 2);
    fs(ctx);
    const n = prop('count');
    white(ctx, () => {
      for (let i = 0; i <= n; i++) {
        const x = -w / 2 + 0.2 + ((w - 0.4) * i) / n;
        mark(ctx, x - 0.05, -d / 2 + 0.3, x + 0.05, d / 2 - 0.4);
      }
      ctx.font = `600 ${Math.min(w / n, d) * 0.4}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (let i = 0; i < n; i++) ctx.fillText('P', -w / 2 + 0.2 + ((w - 0.4) * (i + 0.5)) / n, 0);
    });
  },
  mon_zebra(ctx, w, d) {
    const n = Math.max(1, Math.round(w / 1.05));
    for (let i = 0; i < n; i++) {
      rect(ctx, -w / 2 + (w * (i + 0.25)) / n, -d / 2, -w / 2 + (w * (i + 0.75)) / n, d / 2);
      fs(ctx);
    }
  },
  mon_billboard(ctx, w, d, c, prop) {
    if (prop('form') === 'pillar') {
      ell(ctx, Math.min(w, d) / 2, Math.min(w, d) / 2);
      return fs(ctx);
    }
    rect(ctx, -w / 2, -d * 0.2, w / 2, d * 0.2);
    fs(ctx);
    for (const s of prop('form') === 'pole' ? [0] : [-0.28, 0.28]) {
      ell(ctx, d * 0.3, d * 0.3, w * s, 0);
      fs(ctx);
    }
  },
};

// ── Разметка и планы: одни и те же для знака, 3D-модели и тел прогулки ───

/** Опоры триумфальной арки: [[x0, x1], …]. */
export function triumphPiers(w, three) {
  if (!three)
    return [
      [-w / 2, -w * 0.2],
      [w * 0.2, w / 2],
    ];
  return [
    [-w / 2, -w * 0.4],
    [-w * 0.235, -w * 0.15],
    [w * 0.15, w * 0.235],
    [w * 0.4, w / 2],
  ];
}

/** Штрихи между полосами: середина дороги — сплошная линия, остальные — прерывистые. */
export function laneMarks(w, d, lanes) {
  const out = [];
  const inner = d - ROAD.curbW * 2;
  for (let i = 1; i < lanes; i++) {
    const y = -inner / 2 + (inner * i) / lanes;
    const solid = lanes > 2 && i * 2 === lanes;
    if (solid) for (const k of [-0.13, 0.13]) out.push({ y: y + k, x0: -w / 2, x1: w / 2 });
    else {
      const n = Math.max(1, Math.round(w / 3.3));
      for (let k = 0; k < n; k++) out.push({ y, x0: -w / 2 + (w * (k + 0.2)) / n, x1: -w / 2 + (w * (k + 0.8)) / n });
    }
  }
  return out;
}

/**
 * Перекрёсток: дороги шириной 2a сходятся в квадрате, по углам — тротуары со скруглением.
 * open — какие стороны открыты для проезда: n, e, s, w; закрытая сторона — сплошной тротуар.
 */
export function crossPlan(w, d, form) {
  const a = { x: w / 2 - Math.min(2.2, w * 0.2), y: d / 2 - Math.min(2.2, d * 0.2) };
  const open = { x: ['n', 'e', 's', 'w'], t: ['w', 'e', 's'], turn: ['e', 's'], ring: [] }[form] || [];
  const corners = [];
  const arc = (sx, sy) => {
    const r = Math.min(w / 2 - a.x, d / 2 - a.y) * 0.85;
    const pts = [
      { x: (sx * w) / 2, y: (sy * d) / 2 },
      { x: (sx * w) / 2, y: sy * a.y },
    ];
    for (let i = 0; i <= 5; i++) {
      const t = (i / 5) * (Math.PI / 2);
      pts.push({ x: sx * (a.x + r - r * Math.sin(t)), y: sy * (a.y + r - r * Math.cos(t)) });
    }
    pts.push({ x: sx * a.x, y: (sy * d) / 2 });
    return pts;
  };
  if (form !== 'ring') {
    for (const [sx, sy] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ])
      corners.push(arc(sx, sy));
    if (!open.includes('n'))
      corners.push([
        { x: -a.x, y: -d / 2 },
        { x: a.x, y: -d / 2 },
        { x: a.x, y: -a.y },
        { x: -a.x, y: -a.y },
      ]);
    if (!open.includes('w'))
      corners.push([
        { x: -w / 2, y: -a.y },
        { x: -a.x, y: -a.y },
        { x: -a.x, y: a.y },
        { x: -w / 2, y: a.y },
      ]);
  }
  return { a, arms: { open, corners } };
}

/** Полосы «зебр» у открытых сторон перекрёстка: [x0, y0, x1, y1]. */
export function zebraMarks(w, d, a, open) {
  const out = [];
  const band = (len) => Math.max(2, Math.round(len / 1.05));
  for (const side of open) {
    const along = side === 'n' || side === 's';
    const half = along ? a.x : a.y;
    const depth = (along ? d / 2 - a.y : w / 2 - a.x) - 0.45;
    const n = band(half * 2 - 0.4);
    const far = (along ? d / 2 : w / 2) - 0.2;
    const s = side === 'n' || side === 'w' ? -1 : 1;
    for (let i = 0; i < n; i++) {
      const u0 = -half + 0.2 + ((half * 2 - 0.4) * (i + 0.25)) / n;
      const u1 = u0 + ((half * 2 - 0.4) * 0.5) / n;
      const [v0, v1] = s < 0 ? [-far, -far + depth] : [far - depth, far];
      out.push(along ? [u0, v0, u1, v1] : [v0, u0, v1, u1]);
    }
  }
  return out;
}
