/**
 * Торговля и офис: оборудование магазинов, фуд-корта, детских зон и кинозала — каталог, цены, знаки на плане.
 * Смысл полей — в шапке catalog.js, 3D-модели — в view3d/builders/itemsTrade.js, товары на полках — tradeGoods.js.
 * props — свои поля предмета (itemProps.js): goods — что лежит на полках, text — надпись на вывеске.
 * Здесь нет ни three, ни DOM: значок получает готовый ctx с выставленными цветами.
 */

/** Что продают: по этому полю собираются полки (view3d/builders/tradeGoods.js). */
export const GOODS = {
  grocery: 'Продукты',
  clothes: 'Одежда',
  shoes: 'Обувь',
  cosmetics: 'Косметика',
  tech: 'Техника',
  toys: 'Игрушки',
  home: 'Для дома',
  books: 'Книги',
  drugs: 'Аптека',
};

export const CATALOG_TRADE = [
  // Магазин
  { type: 'clothes_rail', name: 'Вешало с одеждой', category: 'trade', w: 1.4, d: 0.6, h: 1.5, color: '#3d4146' },
  { type: 'mannequin', name: 'Манекен в одежде', category: 'trade', w: 0.5, d: 0.5, h: 1.85, color: '#3f6d8c' },
  { type: 'shop_shelf', name: 'Торговый стеллаж', category: 'trade', w: 2.0, d: 0.9, h: 1.6, color: '#e9ebec', props: { goods: 'grocery' } },
  { type: 'shop_wall', name: 'Пристенная витрина', category: 'trade', w: 2.0, d: 0.45, h: 2.2, color: '#e6ddcf', wallSnap: true, props: { goods: 'clothes' } },
  { type: 'display_counter', name: 'Прилавок-витрина', category: 'trade', w: 1.6, d: 0.6, h: 1.0, color: '#4a4038' },
  { type: 'checkout', name: 'Касса с лентой', category: 'trade', w: 2.2, d: 1.1, h: 1.25, color: '#c8473c' },
  { type: 'fridge_wall', name: 'Холодильная горка', category: 'trade', w: 2.5, d: 0.9, h: 2.05, color: '#f0f2f3', wallSnap: true },
  { type: 'produce_stand', name: 'Овощи и фрукты', category: 'trade', w: 1.8, d: 1.1, h: 1.1, color: '#a87b4f' },
  { type: 'cart_row', name: 'Тележки', category: 'trade', w: 2.4, d: 0.6, h: 1.0, color: '#d0453a' },
  { type: 'kiosk_island', name: 'Торговый островок', category: 'trade', w: 2.4, d: 1.8, h: 2.5, color: '#2f5f73', props: { text: 'АКСЕССУАРЫ' } },
  { type: 'shop_sign', name: 'Вывеска', category: 'trade', w: 2.4, d: 0.12, h: 0.45, color: '#22577a', wallSnap: true, elevation: 2.45, decor: true, props: { text: 'МАГАЗИН' } },
  { type: 'fitting_room', name: 'Примерочная', category: 'trade', w: 1.1, d: 1.1, h: 2.1, color: '#7c4a55', wallSnap: true },

  // Фуд-корт
  { type: 'food_counter', name: 'Стойка фуд-корта', category: 'trade', w: 3.0, d: 1.1, h: 2.6, color: '#c65a34', wallSnap: true, props: { text: 'КАФЕ' } },
  { type: 'food_table', name: 'Стол фуд-корта', category: 'trade', w: 1.4, d: 1.7, h: 0.78, color: '#d9a441' },

  // Развлечения
  { type: 'play_maze', name: 'Детский лабиринт', category: 'trade', w: 4.0, d: 3.0, h: 2.8, color: '#3b8fc4' },
  { type: 'ball_pit', name: 'Бассейн с шариками', category: 'trade', w: 2.6, d: 2.6, h: 0.6, color: '#4aa3c7' },
  { type: 'trampoline_park', name: 'Батут', category: 'trade', w: 3.0, d: 3.0, h: 0.9, color: '#e2703a' },
  { type: 'arcade_machine', name: 'Игровой автомат', category: 'trade', w: 0.75, d: 0.9, h: 1.8, color: '#5b3f8f' },
  { type: 'cinema_seats', name: 'Кресла кинозала', category: 'trade', w: 2.4, d: 0.9, h: 1.05, color: '#8c2f39' },

  // Вестибюль и офис
  { type: 'reception_desk', name: 'Стойка ресепшен', category: 'trade', w: 2.8, d: 0.9, h: 1.15, color: '#a67c52' },
  { type: 'turnstile', name: 'Турникет', category: 'trade', w: 0.9, d: 1.2, h: 1.0, color: '#b4bac0' },
  { type: 'atm', name: 'Банкомат', category: 'trade', w: 0.6, d: 0.7, h: 1.7, color: '#2f7a5b', wallSnap: true },
  { type: 'mall_planter', name: 'Клумба со скамьёй', category: 'trade', w: 1.8, d: 1.8, h: 1.5, color: '#b98a5a' },
];

/** Ориентировочные цены за штуку, сом: оборудование без товара. */
export const PRICES_TRADE = {
  clothes_rail: 9000,
  mannequin: 14000,
  shop_shelf: 26000,
  shop_wall: 38000,
  display_counter: 32000,
  checkout: 85000,
  fridge_wall: 320000,
  produce_stand: 42000,
  cart_row: 72000,
  kiosk_island: 240000,
  shop_sign: 28000,
  fitting_room: 24000,
  food_counter: 280000,
  food_table: 24000,
  play_maze: 650000,
  ball_pit: 85000,
  trampoline_park: 180000,
  arcade_machine: 160000,
  cinema_seats: 68000,
  reception_desk: 95000,
  turnstile: 120000,
  atm: 550000,
  mall_planter: 78000,
};

/** Турникет: ширина боковой тумбы; между тумбами — проход. */
export const TURNSTILE_POST = 0.12;
/** Высоты, общие для модели и для тел прогулки. */
export const TRAMPOLINE_TOP = 0.34;
export const PIT_RIM = 0.2;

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
  ctx.arc(x, y, Math.max(0.001, r), 0, TAU);
}

function line(ctx, ...pts) {
  ctx.beginPath();
  ctx.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
  ctx.stroke();
}

function fs(ctx) {
  ctx.fill();
  ctx.stroke();
}

function body(ctx, w, d, r = 0) {
  rr(ctx, -w / 2, -d / 2, w, d, r);
  fs(ctx);
}

function dashed(ctx, ...pts) {
  ctx.save();
  ctx.setLineDash([0.06, 0.04]);
  line(ctx, ...pts);
  ctx.restore();
}

/** Частые деления вдоль полки: товар стоит рядами. */
function facings(ctx, x0, x1, y0, y1, step) {
  const n = Math.max(1, Math.round((x1 - x0) / step));
  for (let i = 1; i < n; i++) line(ctx, x0 + ((x1 - x0) * i) / n, y0, x0 + ((x1 - x0) * i) / n, y1);
}

export const SYMBOLS_TRADE = {
  clothes_rail(ctx, w, d) {
    // штанга и плечики поперёк неё
    const n = Math.max(4, Math.round(w / 0.11));
    for (let i = 0; i < n; i++) {
      const x = -w / 2 + 0.06 + ((w - 0.12) * i) / (n - 1);
      const k = 0.42 + 0.06 * ((i * 7) % 3) * 0.5;
      line(ctx, x - 0.015, -d * k, x + 0.015, d * k);
    }
    rr(ctx, -w / 2, -0.02, w, 0.04, 0.02);
    fs(ctx);
    for (const s of [-1, 1]) line(ctx, s * (w / 2 - 0.02), -d / 2, s * (w / 2 - 0.02), d / 2);
  },
  mannequin(ctx, w, d) {
    circle(ctx, 0, 0, Math.min(w, d) / 2 - 0.02);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(0, 0, w * 0.44, d * 0.2, 0, 0, TAU);
    fs(ctx);
    circle(ctx, 0, 0.01, Math.min(w, d) * 0.17);
    fs(ctx);
  },
  shop_shelf(ctx, w, d) {
    body(ctx, w, d);
    line(ctx, -w / 2, 0, w / 2, 0);
    for (const s of [-1, 1]) facings(ctx, -w / 2, w / 2, s * d * 0.12, s * (d / 2 - 0.03), 0.2);
    for (const s of [-1, 1]) line(ctx, -w / 2, s * (d / 2 - 0.03), w / 2, s * (d / 2 - 0.03));
  },
  shop_wall(ctx, w, d) {
    body(ctx, w, d);
    line(ctx, -w / 2, -d / 2 + 0.04, w / 2, -d / 2 + 0.04);
    line(ctx, -w / 2, d / 2 - 0.04, w / 2, d / 2 - 0.04);
    facings(ctx, -w / 2, w / 2, -d * 0.2, d / 2 - 0.04, 0.2);
  },
  display_counter(ctx, w, d) {
    body(ctx, w, d);
    rr(ctx, -w / 2 + 0.04, -d / 2 + 0.04, w - 0.08, d - 0.08, 0);
    ctx.stroke();
    // блик стекла
    for (const k of [-0.2, -0.08, 0.2]) line(ctx, w * k - 0.08, d * 0.3, w * k + 0.08, -d * 0.3);
  },
  checkout(ctx, w, d) {
    // лента слева, касса и место кассира справа
    rr(ctx, -w / 2, -d * 0.02, w, d * 0.52, 0.04);
    fs(ctx);
    rr(ctx, -w / 2 + 0.05, d * 0.06, w * 0.56, d * 0.36, 0.03);
    ctx.stroke();
    line(ctx, -w * 0.42, d * 0.24, -w * 0.02, d * 0.24);
    line(ctx, -w * 0.08, d * 0.18, -w * 0.02, d * 0.24, -w * 0.08, d * 0.3);
    rr(ctx, w * 0.12, d * 0.06, w * 0.13, d * 0.3, 0.01);
    fs(ctx);
    circle(ctx, w * 0.18, -d * 0.27, d * 0.17);
    fs(ctx);
    rr(ctx, -w * 0.1, -d / 2, 0.06, d * 0.48, 0.02);
    fs(ctx);
  },
  fridge_wall(ctx, w, d) {
    body(ctx, w, d);
    line(ctx, -w / 2, -d / 2 + 0.1, w / 2, -d / 2 + 0.1);
    line(ctx, -w / 2, d / 2 - 0.1, w / 2, d / 2 - 0.1);
    facings(ctx, -w / 2, w / 2, -d / 2 + 0.1, d / 2 - 0.1, 0.62);
    // снежинка
    const r = Math.min(0.14, d * 0.18);
    for (let i = 0; i < 3; i++) {
      const a = (i * Math.PI) / 3 + Math.PI / 6;
      line(ctx, -w * 0.375 - Math.cos(a) * r, -Math.sin(a) * r, -w * 0.375 + Math.cos(a) * r, Math.sin(a) * r);
    }
  },
  produce_stand(ctx, w, d) {
    body(ctx, w, d);
    line(ctx, -w / 2, 0, w / 2, 0);
    for (let i = 1; i < 4; i++) line(ctx, -w / 2 + (w * i) / 4, -d / 2, -w / 2 + (w * i) / 4, d / 2);
    const r = Math.min(w / 4, d / 2) * 0.13;
    for (let i = 0; i < 4; i++) {
      for (const s of [-1, 1]) {
        for (const [a, b] of [[-1, -0.6], [1, -0.6], [0, 0.7]]) {
          circle(ctx, -w / 2 + (w * (i + 0.5)) / 4 + a * r * 1.1, (s * d) / 4 + b * r * 1.2, r);
          ctx.stroke();
        }
      }
    }
  },
  cart_row(ctx, w, d) {
    const n = Math.max(2, Math.round((w - 0.9) / 0.21) + 1);
    const step = (w - 0.9) / (n - 1);
    for (let i = 0; i < n; i++) {
      const x = -w / 2 + step * i;
      ctx.beginPath();
      ctx.moveTo(x + 0.06, -d / 2 + 0.02);
      ctx.lineTo(x + 0.88, -d / 2 + 0.09);
      ctx.lineTo(x + 0.88, d / 2 - 0.09);
      ctx.lineTo(x + 0.06, d / 2 - 0.02);
      ctx.closePath();
      if (i === 0) ctx.fill();
      ctx.stroke();
      line(ctx, x + 0.02, -d / 2, x + 0.02, d / 2);
    }
  },
  kiosk_island(ctx, w, d) {
    body(ctx, w, d, 0.04);
    const t = Math.min(0.5, w * 0.22, d * 0.28);
    ctx.save();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
    rr(ctx, -w / 2 + t, -d / 2 + t, w - 2 * t, d - 2 * t, 0);
    fs(ctx);
    ctx.restore();
    rr(ctx, -w / 2 + 0.05, -d / 2 + 0.05, w - 0.1, d - 0.1, 0);
    ctx.stroke();
    circle(ctx, 0, 0, 0.17);
    ctx.stroke();
    // вход продавца
    dashed(ctx, -w * 0.12, -d / 2 + t / 2, w * 0.12, -d / 2 + t / 2);
  },
  shop_sign(ctx, w, d) {
    body(ctx, w, d, 0.02);
    const lw = ctx.lineWidth;
    ctx.lineWidth = lw * 2.2;
    line(ctx, -w / 2 + 0.08, d * 0.3, w / 2 - 0.08, d * 0.3);
    ctx.lineWidth = lw;
  },
  fitting_room(ctx, w, d) {
    // три стенки, спереди — шторка волной
    ctx.beginPath();
    ctx.rect(-w / 2, -d / 2, w, d);
    ctx.fill();
    const lw = ctx.lineWidth;
    ctx.lineWidth = lw * 2;
    line(ctx, -w / 2 + 0.02, d / 2, -w / 2 + 0.02, -d / 2 + 0.02, w / 2 - 0.02, -d / 2 + 0.02, w / 2 - 0.02, d / 2);
    ctx.lineWidth = lw;
    ctx.beginPath();
    const n = 5;
    const x0 = -w / 2 + 0.04;
    const len = (w - 0.08) * 0.42;
    ctx.moveTo(x0, d / 2 - 0.05);
    for (let i = 0; i < n; i++) ctx.quadraticCurveTo(x0 + (len * (i + 0.5)) / n, d / 2 - 0.05 + (i % 2 ? 0.09 : -0.09), x0 + (len * (i + 1)) / n, d / 2 - 0.05);
    ctx.stroke();
    rr(ctx, w / 2 - 0.42, -d / 2 + 0.08, 0.34, 0.34, 0.04);
    ctx.stroke();
    line(ctx, -w * 0.3, -d / 2 + 0.06, w * 0.05, -d / 2 + 0.06);
  },
  food_counter(ctx, w, d) {
    // спереди прилавок, у стены — рабочий стол; между ними стоит продавец
    rr(ctx, -w / 2, d * 0.02, w, d * 0.48, 0.03);
    fs(ctx);
    rr(ctx, -w / 2, -d / 2, w, d * 0.26, 0);
    fs(ctx);
    rr(ctx, -w * 0.02, d * 0.14, w * 0.12, d * 0.2, 0.01);
    ctx.stroke();
    line(ctx, -w * 0.46, d * 0.26, -w * 0.08, d * 0.26);
    for (const k of [-0.36, -0.26]) {
      circle(ctx, w * k, -d * 0.37, d * 0.08);
      ctx.stroke();
    }
    for (const k of [0.22, 0.32, 0.42]) {
      circle(ctx, w * k, d * 0.26, d * 0.07);
      ctx.stroke();
    }
    dashed(ctx, -w / 2 + 0.05, -d * 0.18, w / 2 - 0.05, -d * 0.18);
  },
  food_table(ctx, w, d) {
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        rr(ctx, sx * w * 0.25 - 0.21, sy * (d / 2 - 0.22) - 0.2, 0.42, 0.4, 0.09);
        fs(ctx);
        rr(ctx, sx * w * 0.25 - 0.2, sy > 0 ? d / 2 - 0.07 : -d / 2, 0.4, 0.07, 0.03);
        fs(ctx);
      }
    }
    rr(ctx, -w / 2, -d * 0.22, w, d * 0.44, 0.08);
    fs(ctx);
  },
  play_maze(ctx, w, d) {
    body(ctx, w, d, 0.06);
    // этажи сетки, столбы и горка
    ctx.save();
    ctx.setLineDash([0.05, 0.05]);
    for (let i = 1; i < 4; i++) line(ctx, -w / 2 + (w * i) / 4, -d / 2, -w / 2 + (w * i) / 4, d / 2);
    line(ctx, -w / 2, 0, w / 2, 0);
    ctx.restore();
    for (let i = 0; i <= 4; i++) {
      for (const y of [-1, 0, 1]) {
        circle(ctx, -w / 2 + 0.07 + ((w - 0.14) * i) / 4, y * (d / 2 - 0.07), 0.07);
        fs(ctx);
      }
    }
    rr(ctx, w * 0.07, d * 0.02, w * 0.36, d * 0.42, 0.05);
    fs(ctx);
    line(ctx, w * 0.12, d * 0.23, w * 0.38, d * 0.23);
    line(ctx, w * 0.34, d * 0.17, w * 0.38, d * 0.23, w * 0.34, d * 0.29);
  },
  ball_pit(ctx, w, d) {
    body(ctx, w, d, 0.12);
    const t = PIT_RIM;
    rr(ctx, -w / 2 + t, -d / 2 + t, w - 2 * t, d - 2 * t, 0.06);
    ctx.stroke();
    const r = 0.1;
    const [iw, id] = [w - 2 * t - 0.3, d - 2 * t - 0.3];
    for (let i = 0; i < 14; i++) {
      circle(ctx, (((i * 0.618) % 1) - 0.5) * iw, (((i * 0.382 + 0.1 * (i % 3)) % 1) - 0.5) * id, r);
      ctx.stroke();
    }
  },
  trampoline_park(ctx, w, d) {
    body(ctx, w, d, 0.08);
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        rr(ctx, sx * w * 0.235 - w * 0.19, sy * d * 0.235 - d * 0.19, w * 0.38, d * 0.38, 0.04);
        ctx.stroke();
        line(ctx, sx * w * 0.235 - 0.12, sy * d * 0.235, sx * w * 0.235 + 0.12, sy * d * 0.235);
        line(ctx, sx * w * 0.235, sy * d * 0.235 - 0.12, sx * w * 0.235, sy * d * 0.235 + 0.12);
      }
    }
  },
  arcade_machine(ctx, w, d) {
    body(ctx, w, d, 0.03);
    line(ctx, -w / 2, d * 0.12, w / 2, d * 0.12);
    rr(ctx, -w * 0.38, -d * 0.2, w * 0.76, d * 0.28, 0.01);
    ctx.stroke();
    circle(ctx, -w * 0.22, d * 0.3, 0.04);
    ctx.stroke();
    for (const k of [0.06, 0.18, 0.3]) {
      circle(ctx, w * k, d * 0.3, 0.025);
      ctx.stroke();
    }
  },
  cinema_seats(ctx, w, d) {
    const n = Math.max(1, Math.round(w / 0.6));
    const s = w / n;
    for (let i = 0; i < n; i++) {
      const x = -w / 2 + s * (i + 0.5);
      rr(ctx, x - s / 2 + 0.05, -d * 0.16, s - 0.1, d * 0.62, 0.06);
      fs(ctx);
      rr(ctx, x - s / 2 + 0.04, -d / 2, s - 0.08, d * 0.3, 0.05);
      fs(ctx);
    }
    for (let i = 0; i <= n; i++) {
      rr(ctx, Math.min(w / 2 - 0.08, Math.max(-w / 2, -w / 2 + s * i - 0.04)), -d * 0.28, 0.08, d * 0.6, 0.03);
      fs(ctx);
    }
  },
  reception_desk(ctx, w, d) {
    body(ctx, w, d, 0.06);
    // высокая полка для посетителей спереди, рабочий стол за ней
    line(ctx, -w / 2, d * 0.18, w / 2, d * 0.18);
    rr(ctx, -w * 0.3, -d * 0.2, 0.46, 0.06, 0.01);
    ctx.stroke();
    rr(ctx, -w * 0.3 + 0.03, -d * 0.38, 0.4, 0.12, 0.01);
    ctx.stroke();
    circle(ctx, w * 0.36, d * 0.33, 0.06);
    ctx.stroke();
  },
  turnstile(ctx, w, d) {
    const t = TURNSTILE_POST;
    for (const s of [-1, 1]) {
      rr(ctx, s * (w / 2 - t / 2) - t / 2, -d / 2, t, d, 0.05);
      fs(ctx);
      line(ctx, s * (w / 2 - t), 0, s * (w / 2 - t - 0.2), d * 0.1);
    }
    line(ctx, 0, d * 0.36, 0, -d * 0.3);
    line(ctx, -0.07, -d * 0.2, 0, -d * 0.3, 0.07, -d * 0.2);
  },
  atm(ctx, w, d) {
    body(ctx, w, d, 0.03);
    line(ctx, -w / 2, d * 0.2, w / 2, d * 0.2);
    rr(ctx, -w * 0.3, d * 0.06, w * 0.6, d * 0.08, 0);
    ctx.stroke();
    rr(ctx, -w * 0.2, d * 0.28, w * 0.24, d * 0.14, 0);
    ctx.stroke();
    line(ctx, w * 0.12, d * 0.35, w * 0.34, d * 0.35);
  },
  mall_planter(ctx, w, d) {
    const r = Math.min(w, d) / 2;
    const at = (a, k) => [(Math.cos(a) * w * k) / 2, (Math.sin(a) * d * k) / 2];
    ctx.beginPath();
    ctx.ellipse(0, 0, w / 2, d / 2, 0, 0, TAU);
    fs(ctx);
    for (let i = 0; i < 24; i++) line(ctx, ...at((i / 24) * TAU, 0.66), ...at((i / 24) * TAU, 1));
    ctx.save();
    ctx.fillStyle = 'rgba(96, 145, 82, 0.45)';
    ctx.beginPath();
    ctx.ellipse(0, 0, w * 0.33, d * 0.33, 0, 0, TAU);
    fs(ctx);
    ctx.restore();
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4;
      const k = r * (0.34 + 0.08 * (i % 3));
      line(ctx, 0, 0, Math.cos(a) * k * 1.4, Math.sin(a) * k * 1.4);
    }
  },
};
