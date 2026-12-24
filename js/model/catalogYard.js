/**
 * Новые предметы участка и инженерии: каталог, цены и условные знаки на плане.
 * Смысл полей — в шапке catalog.js; 3D-модели тех же типов — view3d/builders/itemsYard.js.
 * Без three и без импорта других модулей.
 */

const yard = (type, name, w, d, h, color, more = {}) => ({ type, name, category: 'outdoor', w, d, h, color, outdoor: true, ...more });
const mep = (layer, type, name, w, d, h, color, more = {}) => ({ type, name, category: 'mep', layer, w, d, h, color, ...more });
/** Мелкий значок на стене: на плане не меньше 15×15 пикселей. */
const onWall = (elevation, more = {}) => ({ wallSnap: true, marker: true, markerPx: [15, 15], elevation, ...more });

export const CATALOG_YARD = [
  // Участок: отдых
  yard('garden_swing', 'Садовые качели с навесом', 2.1, 1.3, 1.75, '#7f9a6d'),
  yard('sunbed', 'Шезлонг', 0.7, 1.95, 0.85, '#5b8f98'),
  yard('sun_umbrella', 'Зонт от солнца', 2.6, 2.6, 2.4, '#c2694a'),
  yard('garden_table', 'Садовый стол со скамьями', 1.8, 1.5, 0.75, '#a77a52'),
  yard('fire_pit', 'Костровая чаша', 0.9, 0.9, 0.55, '#4b4440'),
  yard('fountain', 'Фонтан', 1.8, 1.8, 1.5, '#b9b2a6'),
  yard('garden_arch', 'Садовая арка', 1.4, 0.5, 2.3, '#4a4f4c'),
  yard('street_lamp', 'Фонарь садовый', 0.3, 0.3, 2.4, '#34383c', { lamp: true, lampAt: 0.89 }),
  // Участок: дети и спорт
  yard('trampoline', 'Батут с сеткой', 3.05, 3.05, 2.6, '#3f7fb5'),
  yard('sandbox', 'Песочница', 1.5, 1.5, 0.3, '#b98a5a'),
  yard('basketball_hoop', 'Баскетбольное кольцо на стойке', 1.2, 1.7, 3.8, '#4a5a6a'),
  yard('bicycle', 'Велосипед', 1.75, 0.6, 1.05, '#c0392b'),
  yard('motorcycle', 'Мотоцикл', 2.1, 0.8, 1.15, '#8a2f2a'),
  // Участок: хозяйство
  yard('dog_house', 'Будка', 0.9, 1.1, 0.95, '#b08355'),
  yard('woodshed', 'Дровница с дровами', 1.8, 0.6, 1.8, '#8f6a48'),
  yard('mailbox', 'Почтовый ящик на стойке', 0.27, 0.48, 1.25, '#3f5f7a'),
  yard('clothesline', 'Сушилка для белья уличная', 3.0, 1.2, 1.9, '#8d949b'),
  yard('compost_bin', 'Компостер', 1.0, 1.0, 0.9, '#8a6a4a'),
  yard('water_tank', 'Бак для воды на подставке', 1.1, 1.1, 2.2, '#3f78a8'),
  yard('tap_post', 'Кран для полива на стойке', 0.35, 0.35, 0.95, '#8a6a4a'),

  // Электрика и слаботочные сети
  mep('electric', 'wifi_router', 'Wi-Fi роутер', 0.24, 0.06, 0.2, '#f1f2f3', onWall(2.3)),
  mep('electric', 'smoke_detector', 'Датчик дыма', 0.11, 0.11, 0.045, '#f3f3f1', { marker: true, markerPx: [15, 15], ceiling: true }),
  mep('electric', 'camera', 'Видеокамера', 0.1, 0.22, 0.12, '#eceef0', onWall(2.4)),
  mep('electric', 'intercom', 'Домофон', 0.15, 0.035, 0.22, '#eceef0', onWall(1.4)),
  mep('electric', 'internet_socket', 'Розетка интернет/ТВ', 0.08, 0.04, 0.08, '#f3f3f1', onWall(0.3)),
  mep('electric', 'exhaust_fan', 'Вентилятор вытяжной', 0.18, 0.09, 0.18, '#f1f2f3', onWall(2.3)),
  mep('electric', 'led_strip', 'Светодиодная лента', 2.0, 0.03, 0.03, '#c9ccd0', { wallSnap: true, marker: true, markerPx: [15, 6], elevation: 2.4, lamp: true }),
  // Водоснабжение
  mep('plumbing', 'water_meter', 'Счётчик воды', 0.19, 0.1, 0.12, '#2f7fd1', onWall(0.5)),
  mep('plumbing', 'manifold', 'Коллектор воды', 0.5, 0.12, 0.4, '#c4c9ce', onWall(0.4)),
  mep('plumbing', 'pump_station', 'Насосная станция с баком', 0.6, 0.35, 0.6, '#2f6fb0', { wallSnap: true }),
  mep('plumbing', 'water_filter', 'Фильтр воды', 0.4, 0.14, 0.36, '#6fb0dc', onWall(0.4)),
  // Отопление
  mep('heating', 'thermostat', 'Термостат', 0.09, 0.03, 0.09, '#f3f3f1', onWall(1.4)),
  mep('heating', 'floor_manifold', 'Коллектор тёплого пола', 0.7, 0.12, 0.7, '#eceef0', { wallSnap: true, elevation: 0.4 }),
  mep('heating', 'heat_pump', 'Тепловой насос', 0.95, 0.38, 0.85, '#e6e8ea', { outdoor: true }),
  mep('heating', 'convector', 'Конвектор напольный', 1.2, 0.12, 0.3, '#f1f2f3', { wallSnap: true }),
];

/** Ориентировочные цены за штуку, сом (только предметы участка). */
export const PRICES_YARD = {
  garden_swing: 24000, sunbed: 9500, sun_umbrella: 8500, garden_table: 16000, fire_pit: 9000, fountain: 65000, garden_arch: 7500, street_lamp: 6500,
  trampoline: 32000, sandbox: 8000, basketball_hoop: 28000, bicycle: 22000, motorcycle: 180000,
  dog_house: 9000, woodshed: 18000, mailbox: 3500, clothesline: 6000, compost_bin: 5500, water_tank: 24000, tap_post: 4500,
};

// ── Рисование знаков ──
const TAU = Math.PI * 2;

function rr(ctx, x, y, w, h, r) {
  const rad = Math.max(0, Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function circle(ctx, x, y, r) {
  ctx.beginPath();
  ctx.arc(x, y, Math.max(0.0001, r), 0, TAU);
}

function ellipse(ctx, rx, ry, x = 0, y = 0) {
  ctx.beginPath();
  ctx.ellipse(x, y, Math.max(0.0001, rx), Math.max(0.0001, ry), 0, 0, TAU);
}

function line(ctx, x0, y0, x1, y1) {
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.stroke();
}

/** Ломаная по точкам [[x, y], …]. */
function path(ctx, pts, close = false) {
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  if (close) ctx.closePath();
}

function fs(ctx) {
  ctx.fill();
  ctx.stroke();
}

function plain(ctx, w, d, r = 0.02) {
  rr(ctx, -w / 2, -d / 2, w, d, r);
  fs(ctx);
}

/** Точка, залитая цветом линии. */
function dot(ctx, x, y, r) {
  ctx.save();
  ctx.fillStyle = ctx.strokeStyle;
  circle(ctx, x, y, r);
  ctx.fill();
  ctx.restore();
}

/** Условные знаки предметов участка: вид сверху, «спинка» на −Y. */
export const SYMBOLS_YARD = {
  garden_swing(ctx, w, d) {
    // навес пунктиром, под ним диван с подушками и боковые опоры
    const sw = w - 0.17 * w;
    const sd = d * 0.42;
    for (const s of [-1, 1]) line(ctx, s * (w / 2 - 0.02 * w), -d / 2, s * (w / 2 - 0.02 * w), d / 2);
    rr(ctx, -sw / 2, -sd / 2 - d * 0.06, sw, sd + d * 0.06, 0.05);
    fs(ctx);
    line(ctx, -sw / 2, -sd / 2 + d * 0.04, sw / 2, -sd / 2 + d * 0.04);
    for (const s of [-1, 1]) line(ctx, (s * sw) / 6, -sd / 2 + d * 0.04, (s * sw) / 6, sd / 2);
    ctx.save();
    ctx.setLineDash?.([0.08, 0.06]);
    rr(ctx, -w / 2, -d * 0.42, w, d * 0.84, 0.03);
    ctx.stroke();
    ctx.restore();
  },
  sunbed(ctx, w, d) {
    plain(ctx, w, d, 0.06);
    const y = -d * 0.14;
    line(ctx, -w / 2, y, w / 2, y);
    rr(ctx, -w * 0.32, -d / 2 + d * 0.04, w * 0.64, d * 0.13, 0.04);
    ctx.stroke();
    for (let i = 1; i < 5; i++) line(ctx, -w * 0.4, y + (d * 0.62 * i) / 5, w * 0.4, y + (d * 0.62 * i) / 5);
  },
  sun_umbrella(ctx, w, d) {
    const p = Array.from({ length: 8 }, (_, i) => [(Math.cos((i * TAU) / 8 + TAU / 16) * w) / 2, (Math.sin((i * TAU) / 8 + TAU / 16) * d) / 2]);
    path(ctx, p, true);
    fs(ctx);
    for (const [x, y] of p) line(ctx, 0, 0, x, y);
    circle(ctx, 0, 0, Math.min(w, d) * 0.03);
    fs(ctx);
  },
  garden_table(ctx, w, d) {
    for (const s of [-1, 1]) for (const k of [-1, 1]) line(ctx, s * w * 0.36, 0, s * w * 0.36, k * d * 0.45);
    for (const s of [-1, 1]) {
      rr(ctx, -w / 2, s < 0 ? -d / 2 : d / 2 - d * 0.17, w, d * 0.17, 0.02);
      fs(ctx);
    }
    rr(ctx, -w / 2, -d * 0.24, w, d * 0.48, 0.02);
    fs(ctx);
    for (let i = 1; i < 5; i++) line(ctx, -w / 2, -d * 0.24 + (d * 0.48 * i) / 5, w / 2, -d * 0.24 + (d * 0.48 * i) / 5);
  },
  fire_pit(ctx, w, d) {
    ellipse(ctx, w / 2, d / 2);
    fs(ctx);
    ellipse(ctx, w * 0.42, d * 0.42);
    ctx.stroke();
    // язык пламени
    const k = Math.min(w, d) * 0.27;
    ctx.beginPath();
    ctx.moveTo(0, -k);
    ctx.quadraticCurveTo(k * 0.95, -k * 0.05, k * 0.55, k * 0.6);
    ctx.quadraticCurveTo(0, k * 1.15, -k * 0.55, k * 0.6);
    ctx.quadraticCurveTo(-k * 0.85, k * 0.05, -k * 0.3, -k * 0.25);
    ctx.quadraticCurveTo(-k * 0.1, -k * 0.4, 0, -k);
    ctx.closePath();
    ctx.stroke();
  },
  fountain(ctx, w, d) {
    ellipse(ctx, w / 2, d / 2);
    fs(ctx);
    for (const k of [0.42, 0.22]) {
      ellipse(ctx, w * k, d * k);
      ctx.stroke();
    }
    for (let i = 0; i < 8; i++) {
      const a = (i * TAU) / 8;
      line(ctx, Math.cos(a) * w * 0.25, Math.sin(a) * d * 0.25, Math.cos(a) * w * 0.34, Math.sin(a) * d * 0.34);
    }
    dot(ctx, 0, 0, Math.min(w, d) * 0.04);
  },
  garden_arch(ctx, w, d) {
    const p = Math.min(w * 0.09, 0.14);
    ctx.save();
    ctx.setLineDash?.([0.06, 0.05]);
    for (const s of [-1, 1]) line(ctx, -w / 2 + p, (s * d) / 2, w / 2 - p, (s * d) / 2);
    ctx.restore();
    for (const s of [-1, 1]) {
      rr(ctx, s < 0 ? -w / 2 : w / 2 - p, -d / 2, p, d, 0.03);
      fs(ctx);
    }
    for (let i = 1; i < 6; i++) line(ctx, -w / 2 + p + ((w - 2 * p) * i) / 6, -d / 2, -w / 2 + p + ((w - 2 * p) * i) / 6, d / 2);
  },
  street_lamp(ctx, w, d) {
    const r = Math.min(w, d) / 2;
    circle(ctx, 0, 0, r * 0.55);
    fs(ctx);
    dot(ctx, 0, 0, r * 0.2);
    for (let i = 0; i < 8; i++) {
      const a = (i * TAU) / 8;
      line(ctx, Math.cos(a) * r * 0.7, Math.sin(a) * r * 0.7, (Math.cos(a) * w) / 2, (Math.sin(a) * d) / 2);
    }
  },
  trampoline(ctx, w, d) {
    ellipse(ctx, w / 2, d / 2);
    fs(ctx);
    ellipse(ctx, w * 0.4, d * 0.4);
    ctx.stroke();
    for (let i = 0; i < 8; i++) {
      const a = (i * TAU) / 8 + TAU / 16;
      dot(ctx, Math.cos(a) * w * 0.48, Math.sin(a) * d * 0.48, Math.min(w, d) * 0.018);
    }
    for (let i = 0; i < 24; i++) {
      const a = (i * TAU) / 24;
      line(ctx, Math.cos(a) * w * 0.37, Math.sin(a) * d * 0.37, Math.cos(a) * w * 0.4, Math.sin(a) * d * 0.4);
    }
  },
  sandbox(ctx, w, d) {
    plain(ctx, w, d, 0.03);
    const t = Math.min(w, d) * 0.13;
    rr(ctx, -w / 2 + t, -d / 2 + t, w - 2 * t, d - 2 * t, 0.02);
    ctx.stroke();
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) line(ctx, (sx * w) / 2, (sy * d) / 2, sx * (w / 2 - t), sy * (d / 2 - t));
    // песок точками
    for (let i = 0; i < 22; i++) {
      const a = i * 2.4;
      const k = Math.sqrt((i + 0.5) / 22) * 0.31;
      dot(ctx, Math.cos(a) * k * w, Math.sin(a) * k * d, Math.min(w, d) * 0.008);
    }
  },
  basketball_hoop(ctx, w, d) {
    const r = Math.min(w * 0.19, d * 0.14);
    const cy = d / 2 - r - d * 0.012;
    const yb = cy - r * 1.7;
    rr(ctx, -w * 0.37, -d / 2, w * 0.74, d * 0.42, 0.06);
    fs(ctx);
    for (const s of [-1, 1]) line(ctx, s * w * 0.05, -d * 0.3, s * w * 0.05, yb);
    rr(ctx, -w / 2, yb - d * 0.02, w, d * 0.04, 0.005);
    fs(ctx);
    line(ctx, 0, yb + d * 0.02, 0, cy - r);
    circle(ctx, 0, cy, r);
    fs(ctx);
    circle(ctx, 0, cy, r * 0.6);
    ctx.stroke();
  },
  bicycle(ctx, w, d) {
    // перед — к +X
    for (const s of [-1, 1]) {
      rr(ctx, s < 0 ? -w / 2 : w / 2 - w * 0.38, -d * 0.045, w * 0.38, d * 0.09, d * 0.045);
      fs(ctx);
    }
    line(ctx, -w * 0.3, 0, w * 0.26, 0);
    // руль, седло, педали
    ctx.beginPath();
    ctx.moveTo(w * 0.1, -d / 2);
    ctx.quadraticCurveTo(w * 0.24, -d * 0.2, w * 0.24, 0);
    ctx.quadraticCurveTo(w * 0.24, d * 0.2, w * 0.1, d / 2);
    ctx.stroke();
    path(ctx, [[-w * 0.24, -d * 0.13], [-w * 0.24, d * 0.13], [-w * 0.06, d * 0.03], [-w * 0.06, -d * 0.03]], true);
    fs(ctx);
    line(ctx, -w * 0.02, -d * 0.2, -w * 0.02, d * 0.2);
    for (const s of [-1, 1]) line(ctx, -w * 0.05, s * d * 0.2, w * 0.01, s * d * 0.2);
  },
  motorcycle(ctx, w, d) {
    // перед — к +X
    for (const s of [-1, 1]) {
      rr(ctx, s < 0 ? -w / 2 : w / 2 - w * 0.3, -d * 0.08, w * 0.3, d * 0.16, d * 0.06);
      fs(ctx);
    }
    rr(ctx, -w * 0.33, -d * 0.17, w * 0.34, d * 0.34, d * 0.12);
    fs(ctx);
    ellipse(ctx, w * 0.13, d * 0.21, w * 0.08, 0);
    fs(ctx);
    ctx.beginPath();
    ctx.moveTo(w * 0.12, -d / 2);
    ctx.quadraticCurveTo(w * 0.24, -d * 0.25, w * 0.24, 0);
    ctx.quadraticCurveTo(w * 0.24, d * 0.25, w * 0.12, d / 2);
    ctx.stroke();
    circle(ctx, w * 0.29, 0, d * 0.1);
    fs(ctx);
    line(ctx, -w * 0.13, -d * 0.17, -w * 0.13, d * 0.17);
  },
  dog_house(ctx, w, d) {
    plain(ctx, w, d);
    line(ctx, 0, -d / 2, 0, d / 2);
    for (const s of [-1, 1]) for (const k of [0.25, 0.375]) line(ctx, s * w * k, -d / 2, s * w * k, d / 2);
    // вход — стрелкой к +Y
    path(ctx, [[-w * 0.16, d * 0.32], [0, d * 0.46], [w * 0.16, d * 0.32]]);
    ctx.stroke();
  },
  woodshed(ctx, w, d) {
    plain(ctx, w, d, 0.01);
    line(ctx, -w / 2, -d / 2 + d * 0.1, w / 2, -d / 2 + d * 0.1);
    const n = Math.max(3, Math.round(w / 0.16));
    const p = w / n;
    const r = Math.min(p * 0.4, d * 0.18);
    for (let i = 0; i < n; i++) {
      const x = -w / 2 + p * (i + 0.5);
      circle(ctx, x, d / 2 - r - d * 0.05, r);
      ctx.stroke();
      line(ctx, x - r, d / 2 - r - d * 0.05, x - r, -d / 2 + d * 0.16);
      line(ctx, x + r, d / 2 - r - d * 0.05, x + r, -d / 2 + d * 0.16);
    }
  },
  mailbox(ctx, w, d) {
    plain(ctx, w, d, 0.02);
    // конверт
    const k = Math.min(w * 0.36, d * 0.24);
    path(ctx, [[-k, -k * 0.65], [k, -k * 0.65], [k, k * 0.65], [-k, k * 0.65]], true);
    ctx.stroke();
    path(ctx, [[-k, -k * 0.65], [0, k * 0.15], [k, -k * 0.65]]);
    ctx.stroke();
    line(ctx, -w / 2, d * 0.42, w / 2, d * 0.42);
  },
  clothesline(ctx, w, d) {
    const p = Math.min(0.06, w * 0.04);
    for (let i = 0; i < 4; i++) {
      const y = -d / 2 + d * 0.06 + (d * 0.88 * i) / 3;
      line(ctx, -w / 2 + p, y, w / 2 - p, y);
    }
    for (const s of [-1, 1]) {
      rr(ctx, s < 0 ? -w / 2 : w / 2 - p, -d / 2, p, d, 0.01);
      fs(ctx);
    }
    // бельё сверху видно узкими полосами
    for (const [i, x, l] of [[0, -0.28, 0.24], [1, 0.08, 0.26], [2, -0.2, 0.2], [3, 0.2, 0.24]]) {
      rr(ctx, (x - l / 2) * w, -d / 2 + d * 0.06 + (d * 0.88 * i) / 3 - d * 0.03, l * w, d * 0.06, 0.02);
      fs(ctx);
    }
  },
  compost_bin(ctx, w, d) {
    plain(ctx, w, d, 0.01);
    const t = Math.min(w, d) * 0.09;
    rr(ctx, -w / 2 + t, -d / 2 + t, w - 2 * t, d - 2 * t, 0.01);
    ctx.stroke();
    // листок
    const k = Math.min(w, d) * 0.25;
    ctx.beginPath();
    ctx.moveTo(-k, k);
    ctx.quadraticCurveTo(-k * 1.1, -k * 0.9, k, -k);
    ctx.quadraticCurveTo(k * 0.9, k * 1.1, -k, k);
    ctx.stroke();
    line(ctx, -k, k, k * 0.45, -k * 0.45);
  },
  water_tank(ctx, w, d) {
    rr(ctx, -w / 2, -d / 2, w, d, 0.01);
    ctx.stroke();
    ellipse(ctx, w * 0.48, d * 0.48);
    fs(ctx);
    ellipse(ctx, w * 0.2, d * 0.2);
    ctx.stroke();
    // две волны — вода
    for (const y of [0.29, 0.37]) {
      ctx.beginPath();
      ctx.moveTo(-w * 0.18, y * d);
      ctx.quadraticCurveTo(-w * 0.09, (y - 0.06) * d, 0, y * d);
      ctx.quadraticCurveTo(w * 0.09, (y + 0.06) * d, w * 0.18, y * d);
      ctx.stroke();
    }
  },
  tap_post(ctx, w, d) {
    plain(ctx, w, d, 0.03);
    rr(ctx, -w * 0.14, -d * 0.44, w * 0.28, d * 0.28, 0.01);
    ctx.stroke();
    line(ctx, 0, -d * 0.16, 0, d * 0.16);
    line(ctx, -w * 0.14, -d * 0.02, w * 0.14, -d * 0.02);
    // капля
    const k = Math.min(w, d) * 0.1;
    ctx.beginPath();
    ctx.moveTo(0, d * 0.2);
    ctx.quadraticCurveTo(k * 1.6, d * 0.2 + k * 2.2, 0, d * 0.2 + k * 2.3);
    ctx.quadraticCurveTo(-k * 1.6, d * 0.2 + k * 2.2, 0, d * 0.2);
    ctx.stroke();
  },
};

/** Квадратная рамка значка во весь w×d. */
function frame(ctx, w, d, r = 0.12) {
  rr(ctx, -w / 2, -d / 2, w, d, Math.min(w, d) * r);
  fs(ctx);
}

/** Круг значка (овал, если w и d разные). */
function round(ctx, w, d) {
  ellipse(ctx, w / 2, d / 2);
  fs(ctx);
}

/** Значки инженерии: «спина» к стене на −Y; letter(ctx, текст, размер) рисует прямые буквы в центре. */
export const MEP_SYMBOLS_YARD = {
  wifi_router(ctx, w, d) {
    // точка у стены и волны в комнату
    frame(ctx, w, d);
    const r = Math.min(w, d);
    const y = -d / 2 + r * 0.2;
    dot(ctx, 0, y, r * 0.08);
    for (const k of [0.26, 0.45, 0.64]) {
      ctx.beginPath();
      ctx.arc(0, y, r * k, Math.PI * 0.25, Math.PI * 0.75, false);
      ctx.stroke();
    }
  },
  smoke_detector(ctx, w, d, letter) {
    round(ctx, w, d);
    letter(ctx, 'ДД', Math.min(w, d) * 0.46);
  },
  camera(ctx, w, d) {
    // корпус и расходящийся сектор обзора
    path(ctx, [[-w * 0.12, 0], [-w / 2, d / 2], [w / 2, d / 2], [w * 0.12, 0]], true);
    ctx.stroke();
    rr(ctx, -w * 0.24, -d / 2, w * 0.48, d * 0.56, Math.min(w, d) * 0.06);
    fs(ctx);
    dot(ctx, 0, -d * 0.06, Math.min(w, d) * 0.08);
  },
  intercom(ctx, w, d) {
    // экран и две кнопки
    frame(ctx, w, d);
    const r = Math.min(w, d);
    rr(ctx, -w * 0.32, -d * 0.36, w * 0.64, d * 0.4, r * 0.04);
    ctx.stroke();
    for (const s of [-1, 1]) dot(ctx, s * w * 0.18, d * 0.26, r * 0.08);
  },
  internet_socket(ctx, w, d) {
    // полукруг розетки, внутри буква «И» линиями
    const r = Math.min(w / 2, d * 0.95);
    const y = -d / 2;
    ctx.beginPath();
    ctx.moveTo(-r, y);
    ctx.arc(0, y, r, Math.PI, 0, true);
    ctx.closePath();
    fs(ctx);
    const k = r * 0.3;
    path(ctx, [[-k, y + r * 0.18], [-k, y + r * 0.78], [k, y + r * 0.18], [k, y + r * 0.78]]);
    ctx.stroke();
    line(ctx, 0, y + r, 0, d / 2);
    line(ctx, -r * 0.5, d / 2, r * 0.5, d / 2);
  },
  exhaust_fan(ctx, w, d) {
    // круг с тремя лопастями
    round(ctx, w, d);
    const r = Math.min(w, d) / 2;
    for (let i = 0; i < 3; i++) {
      ctx.save();
      ctx.rotate((i * TAU) / 3);
      ellipse(ctx, r * 0.17, r * 0.34, 0, -r * 0.48);
      ctx.stroke();
      ctx.restore();
    }
    dot(ctx, 0, 0, r * 0.12);
  },
  led_strip(ctx, w, d) {
    rr(ctx, -w / 2, -d / 2, w, d, d * 0.2);
    fs(ctx);
    const n = Math.max(3, Math.min(60, Math.round(w / Math.max(d * 1.4, 0.0001))));
    for (let i = 0; i < n; i++) dot(ctx, -w / 2 + (w / n) * (i + 0.5), 0, Math.min(d * 0.2, (w / n) * 0.3));
  },
  water_meter(ctx, w, d) {
    // круг в разрыве трубы и стрелка
    const r = Math.min(w, d) / 2;
    line(ctx, -w / 2, 0, w / 2, 0);
    circle(ctx, 0, 0, r);
    fs(ctx);
    line(ctx, -r * 0.5, r * 0.4, r * 0.4, -r * 0.45);
    path(ctx, [[r * 0.02, -r * 0.42], [r * 0.4, -r * 0.45], [r * 0.4, -r * 0.05]]);
    ctx.stroke();
  },
  manifold(ctx, w, d) {
    // гребёнка: труба у стены и отводы
    frame(ctx, w, d, 0.06);
    line(ctx, -w * 0.42, -d * 0.2, w * 0.42, -d * 0.2);
    const r = Math.min(w * 0.07, d * 0.1);
    for (let i = 0; i < 4; i++) {
      const x = -w * 0.33 + w * 0.22 * i;
      line(ctx, x, -d * 0.2, x, d * 0.4);
      dot(ctx, x, d * 0.08, r);
    }
  },
  pump_station(ctx, w, d, letter) {
    frame(ctx, w, d, 0.3);
    const r = Math.min(w, d) * 0.36;
    circle(ctx, 0, 0, r);
    ctx.stroke();
    letter(ctx, 'НС', r * 0.95);
    for (const s of [-1, 1]) line(ctx, s * r, 0, (s * w) / 2, 0);
  },
  water_filter(ctx, w, d, letter) {
    // ромб фильтра в разрыве трубы
    path(ctx, [[-w / 2, 0], [0, -d / 2], [w / 2, 0], [0, d / 2]], true);
    fs(ctx);
    letter(ctx, 'Ф', Math.min(w, d) * 0.5);
  },
  thermostat(ctx, w, d, letter) {
    frame(ctx, w, d);
    letter(ctx, 'T°', Math.min(w, d) * 0.62);
  },
  floor_manifold(ctx, w, d) {
    // шкаф и петли тёплого пола
    frame(ctx, w, d, 0.04);
    const n = Math.max(4, Math.round(w / Math.max(d * 0.8, 0.0001)));
    const p = (w * 0.9) / n;
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const x = -w * 0.45 + p * i;
      const a = i % 2 ? d * 0.3 : -d * 0.3;
      pts.push([x, a], [x, -a]);
    }
    path(ctx, pts);
    ctx.stroke();
  },
  heat_pump(ctx, w, d, letter) {
    // наружный блок: корпус и решётка вентилятора спереди
    frame(ctx, w, d, 0.05);
    line(ctx, -w / 2, d * 0.36, w / 2, d * 0.36);
    line(ctx, -w / 2, -d * 0.36, w / 2, -d * 0.36);
    for (let i = 1; i < 8; i++) line(ctx, -w / 2 + (w / 8) * i, d * 0.36, -w / 2 + (w / 8) * i, d / 2);
    letter(ctx, 'ТН', Math.min(w, d) * 0.5);
  },
  convector(ctx, w, d) {
    // корпус и решётка наклонными штрихами
    frame(ctx, w, d, 0.05);
    rr(ctx, -w * 0.47, -d * 0.28, w * 0.94, d * 0.56, 0);
    ctx.stroke();
    const n = Math.max(6, Math.min(40, Math.round(w / Math.max(d * 0.5, 0.0001))));
    for (let i = 0; i < n; i++) {
      const x = -w * 0.47 + (w * 0.94 * (i + 0.25)) / n;
      line(ctx, x, d * 0.28, x + (w * 0.47) / n, -d * 0.28);
    }
  },
};
