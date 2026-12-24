/**
 * Дополнительная мебель и техника для дома: каталог, цены и условные знаки для плана.
 * Смысл полей — в шапке catalog.js, 3D-модели — в view3d/builders/itemsHome.js.
 * Здесь нет ни three, ни DOM: значок получает готовый ctx с выставленными цветами.
 */

export const CATALOG_HOME = [
  // Гостиная
  { type: 'round_rug', name: 'Ковёр круглый', category: 'living', w: 1.8, d: 1.8, h: 0.01, color: '#a8b0a0' },
  { type: 'rocking_chair', name: 'Кресло-качалка', category: 'living', w: 0.64, d: 0.95, h: 1.05, color: '#8b6a4e' },
  { type: 'bean_bag', name: 'Кресло-мешок', category: 'living', w: 0.9, d: 0.95, h: 0.85, color: '#b5694f' },
  { type: 'daybed', name: 'Кушетка', category: 'living', w: 1.8, d: 0.8, h: 0.8, color: '#7f9088', wallSnap: true },
  { type: 'side_table', name: 'Приставной столик', category: 'living', w: 0.45, d: 0.45, h: 0.55, color: '#a07a56' },
  { type: 'display_cabinet', name: 'Витрина', category: 'living', w: 1.0, d: 0.4, h: 1.9, color: '#8b6a4e', wallSnap: true },
  { type: 'floor_vase', name: 'Ваза напольная', category: 'living', w: 0.36, d: 0.36, h: 1.2, color: '#5d7c86' },
  { type: 'speaker', name: 'Колонка напольная', category: 'living', w: 0.24, d: 0.32, h: 1.0, color: '#5a4636', wallSnap: true },
  { type: 'air_conditioner', name: 'Кондиционер настенный', category: 'living', w: 0.85, d: 0.2, h: 0.29, color: '#eef0f2', wallSnap: true, elevation: 2.2, decor: true },
  { type: 'projector_screen', name: 'Экран для проектора', category: 'living', w: 2.0, d: 0.1, h: 1.5, color: '#e4e6e8', wallSnap: true, elevation: 0.8, decor: true },

  // Спальня и детская
  { type: 'wardrobe_sliding', name: 'Шкаф-купе с зеркалом', category: 'bedroom', w: 2.0, d: 0.65, h: 2.4, color: '#c8b296', wallSnap: true },
  { type: 'changing_table', name: 'Пеленальный комод', category: 'bedroom', w: 0.9, d: 0.55, h: 0.98, color: '#e9e4da', wallSnap: true },
  { type: 'toy_box', name: 'Ящик для игрушек', category: 'bedroom', w: 0.8, d: 0.42, h: 0.5, color: '#d2b48c', wallSnap: true },
  { type: 'kids_table', name: 'Детский столик со стульчиками', category: 'bedroom', w: 1.3, d: 0.55, h: 0.56, color: '#d9c09a' },

  // Кухня
  { type: 'wall_cabinet', name: 'Шкаф навесной', category: 'kitchen', w: 0.8, d: 0.33, h: 0.7, color: '#e9e6e1', wallSnap: true, elevation: 1.45, decor: true },
  { type: 'fridge_double', name: 'Холодильник двухдверный', category: 'kitchen', w: 0.92, d: 0.74, h: 1.8, color: '#c3c8cd', wallSnap: true },
  { type: 'bar_counter', name: 'Барная стойка', category: 'kitchen', w: 1.6, d: 0.6, h: 1.1, color: '#a07a56' },
  { type: 'corner_bench', name: 'Кухонный уголок', category: 'kitchen', w: 1.7, d: 1.3, h: 0.88, color: '#8f7a66', wallSnap: true },
  { type: 'high_chair', name: 'Стульчик для кормления', category: 'kitchen', w: 0.55, d: 0.62, h: 1.0, color: '#eef0f2' },
  { type: 'coffee_machine', name: 'Кофемашина', category: 'kitchen', w: 0.3, d: 0.4, h: 0.38, color: '#c3c8cd', wallSnap: true, elevation: 0.9 },
  { type: 'water_cooler', name: 'Кулер для воды', category: 'kitchen', w: 0.32, d: 0.34, h: 1.35, color: '#e4e6e8', wallSnap: true },
  { type: 'trash_bin', name: 'Мусорное ведро', category: 'kitchen', w: 0.28, d: 0.32, h: 0.5, color: '#b9bec4' },

  // Санузел
  { type: 'double_basin', name: 'Раковина двойная с тумбой', category: 'bath', w: 1.3, d: 0.5, h: 1.05, color: '#b89572', wallSnap: true },
  { type: 'dryer', name: 'Сушильная машина', category: 'bath', w: 0.6, d: 0.6, h: 0.85, color: '#eef0f2', wallSnap: true },
  { type: 'urinal', name: 'Писсуар', category: 'bath', w: 0.36, d: 0.33, h: 0.65, color: '#f4f5f6', wallSnap: true, elevation: 0.4 },
  { type: 'bath_mirror', name: 'Зеркало с подсветкой', category: 'bath', w: 0.8, d: 0.05, h: 0.7, color: '#b9bec4', wallSnap: true, elevation: 1.1, decor: true, lamp: true },

  // Прихожая
  { type: 'hall_wardrobe', name: 'Прихожая с вешалкой и тумбой', category: 'hall', w: 1.6, d: 0.42, h: 2.1, color: '#b89572', wallSnap: true },
  { type: 'umbrella_stand', name: 'Подставка для зонтов', category: 'hall', w: 0.26, d: 0.26, h: 0.88, color: '#3d3f43' },

  // Кабинет
  { type: 'gaming_desk', name: 'Стол с компьютером и двумя мониторами', category: 'office', w: 1.6, d: 0.75, h: 1.25, color: '#4a4d52', wallSnap: true },
  { type: 'bookcase_wide', name: 'Библиотека', category: 'office', w: 2.4, d: 0.36, h: 2.2, color: '#8b6a4e', wallSnap: true },
  { type: 'server_rack', name: 'Серверный шкаф', category: 'office', w: 0.6, d: 0.8, h: 1.8, color: '#3f4449', wallSnap: true },

  // Спорт и досуг
  { type: 'foosball', name: 'Настольный футбол', category: 'leisure', w: 1.4, d: 1.15, h: 0.9, color: '#7a5236' },
  { type: 'dartboard', name: 'Дартс', category: 'leisure', w: 0.46, d: 0.12, h: 0.46, color: '#6f5138', wallSnap: true, elevation: 1.5, decor: true },
  { type: 'yoga_mat', name: 'Коврик для йоги', category: 'leisure', w: 0.61, d: 1.8, h: 0.01, color: '#6f86a8' },
  { type: 'elliptical', name: 'Эллиптический тренажёр', category: 'leisure', w: 0.65, d: 1.5, h: 1.6, color: '#3f4449' },
  { type: 'guitar_stand', name: 'Гитара на стойке', category: 'leisure', w: 0.4, d: 0.42, h: 1.05, color: '#c98f4f' },
  { type: 'drum_kit', name: 'Барабанная установка', category: 'leisure', w: 1.8, d: 1.5, h: 1.25, color: '#8a2f2a' },
];

/** Ориентировочные цены за штуку, сом (Кыргызстан). */
export const PRICES_HOME = {
  // гостиная
  round_rug: 8000, rocking_chair: 16000, bean_bag: 6500, daybed: 26000, side_table: 4500, display_cabinet: 24000, floor_vase: 3500, speaker: 18000,
  air_conditioner: 36000, projector_screen: 11000,
  // спальня и детская
  wardrobe_sliding: 48000, changing_table: 15000, toy_box: 4000, kids_table: 7500,
  // кухня
  wall_cabinet: 8500, fridge_double: 95000, bar_counter: 32000, corner_bench: 24000, high_chair: 7500, coffee_machine: 38000, water_cooler: 12000, trash_bin: 2200,
  // санузел
  double_basin: 34000, dryer: 48000, urinal: 9500, bath_mirror: 8500,
  // прихожая
  hall_wardrobe: 27000, umbrella_stand: 2000,
  // кабинет
  gaming_desk: 110000, bookcase_wide: 42000, server_rack: 45000,
  // спорт и досуг
  foosball: 34000, dartboard: 4500, yoga_mat: 1500, elliptical: 48000, guitar_stand: 14000, drum_kit: 58000,
};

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

function ellipse(ctx, x, y, rx, ry, rot = 0) {
  ctx.beginPath();
  ctx.ellipse(x, y, Math.max(0.001, rx), Math.max(0.001, ry), rot, 0, TAU);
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

/** Контур предмета целиком. */
function body(ctx, w, d, r = 0) {
  rr(ctx, -w / 2, -d / 2, w, d, r);
  fs(ctx);
}

/** Линия со штрихом: то, что выше уровня плана или скрыто. */
function dashed(ctx, ...pts) {
  ctx.save();
  ctx.setLineDash([0.06, 0.04]);
  line(ctx, ...pts);
  ctx.restore();
}

export const SYMBOLS_HOME = {
  round_rug(ctx, w, d) {
    ellipse(ctx, 0, 0, (w / 2) * 0.95, (d / 2) * 0.95);
    fs(ctx);
    for (const k of [0.8, 0.72, 0.3]) {
      ellipse(ctx, 0, 0, (w / 2) * k, (d / 2) * k);
      ctx.stroke();
    }
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * TAU;
      line(ctx, (Math.cos(a) * w * 0.95) / 2, (Math.sin(a) * d * 0.95) / 2, (Math.cos(a) * w) / 2, (Math.sin(a) * d) / 2);
    }
  },
  rocking_chair(ctx, w, d) {
    // полозья длиннее сиденья
    for (const s of [-1, 1]) {
      rr(ctx, s * (w / 2 - 0.05) - 0.02, -d / 2, 0.04, d, 0.02);
      fs(ctx);
    }
    rr(ctx, -w / 2 + 0.07, -d * 0.26, w - 0.14, d * 0.52, 0.05);
    fs(ctx);
    rr(ctx, -w / 2 + 0.05, -d * 0.42, w - 0.1, d * 0.12, 0.03);
    fs(ctx);
    for (const s of [-1, 1]) {
      rr(ctx, s * (w / 2 - 0.05) - 0.035, -d * 0.3, 0.07, d * 0.54, 0.03);
      fs(ctx);
    }
  },
  bean_bag(ctx, w, d) {
    ctx.beginPath();
    ctx.moveTo(0, -d / 2);
    ctx.bezierCurveTo(w * 0.28, -d * 0.5, w * 0.5, -d * 0.2, w * 0.5, d * 0.08);
    ctx.bezierCurveTo(w * 0.5, d * 0.36, w * 0.28, d * 0.5, 0, d * 0.5);
    ctx.bezierCurveTo(-w * 0.28, d * 0.5, -w * 0.5, d * 0.36, -w * 0.5, d * 0.08);
    ctx.bezierCurveTo(-w * 0.5, -d * 0.2, -w * 0.28, -d * 0.5, 0, -d / 2);
    ctx.closePath();
    fs(ctx);
    ellipse(ctx, 0, d * 0.14, w * 0.28, d * 0.22);
    ctx.stroke();
    circle(ctx, 0, -d * 0.24, Math.min(w, d) * 0.04);
    ctx.stroke();
    for (const s of [-1, 1]) line(ctx, s * w * 0.03, -d * 0.21, s * w * 0.2, -d * 0.02);
  },
  daybed(ctx, w, d) {
    body(ctx, w, d, 0.06);
    const back = Math.min(0.14, d * 0.2);
    rr(ctx, -w / 2, -d / 2, w * 0.76, back, 0.04);
    fs(ctx);
    rr(ctx, -w / 2, -d / 2, Math.min(0.22, w * 0.14), d, 0.06);
    fs(ctx);
    rr(ctx, -w / 2 + w * 0.15, -d * 0.2, w * 0.1, d * 0.54, 0.04);
    ctx.stroke();
    rr(ctx, w / 2 - w * 0.12, -d * 0.28, w * 0.08, d * 0.62, 0.04);
    ctx.stroke();
  },
  side_table(ctx, w, d) {
    ellipse(ctx, 0, 0, w / 2, d / 2);
    fs(ctx);
    ellipse(ctx, 0, 0, w / 2 - 0.03, d / 2 - 0.03);
    ctx.stroke();
    ctx.save();
    ctx.setLineDash([0.04, 0.03]);
    ellipse(ctx, 0, 0, w * 0.3, d * 0.3);
    ctx.stroke();
    ctx.restore();
  },
  display_cabinet(ctx, w, d) {
    body(ctx, w, d);
    // стекло спереди — двойная линия, внутри посуда
    line(ctx, -w / 2, d / 2 - 0.04, w / 2, d / 2 - 0.04);
    line(ctx, 0, d / 2 - 0.04, 0, d / 2);
    for (const k of [-0.32, 0, 0.32]) {
      circle(ctx, k * w, -0.02, Math.min(w * 0.1, d * 0.26));
      ctx.stroke();
      circle(ctx, k * w, -0.02, Math.min(w * 0.05, d * 0.13));
      ctx.stroke();
    }
  },
  floor_vase(ctx, w, d) {
    const r = Math.min(w, d) / 2;
    circle(ctx, 0, 0, r * 0.86);
    fs(ctx);
    circle(ctx, 0, 0, r * 0.42);
    ctx.stroke();
    for (let i = 0; i < 7; i++) {
      const a = i * 2.4;
      const k = r * (0.7 + 0.1 * (i % 3));
      line(ctx, 0, 0, Math.cos(a) * k, Math.sin(a) * k);
    }
  },
  speaker(ctx, w, d) {
    body(ctx, w, d, 0.02);
    line(ctx, -w / 2, d / 2 - 0.05, w / 2, d / 2 - 0.05);
    ctx.beginPath();
    ctx.moveTo(-w * 0.32, d / 2 - 0.05);
    ctx.lineTo(-w * 0.12, -d * 0.12);
    ctx.lineTo(w * 0.12, -d * 0.12);
    ctx.lineTo(w * 0.32, d / 2 - 0.05);
    ctx.stroke();
  },
  air_conditioner(ctx, w, d) {
    body(ctx, w, d, 0.03);
    line(ctx, -w / 2 + 0.04, d / 2 - 0.05, w / 2 - 0.04, d / 2 - 0.05);
    // поток воздуха
    for (const k of [-0.28, 0, 0.28]) {
      const x = k * w;
      const y = d / 2 + 0.03;
      line(ctx, x, y, x, y + 0.12);
      line(ctx, x - 0.03, y + 0.08, x, y + 0.12, x + 0.03, y + 0.08);
    }
  },
  projector_screen(ctx, w, d) {
    body(ctx, w, d, 0.02);
    const lw = ctx.lineWidth;
    ctx.lineWidth = lw * 2.2;
    line(ctx, -w / 2 + 0.05, 0, w / 2 - 0.05, 0);
    ctx.lineWidth = lw;
    for (const s of [-1, 1]) dashed(ctx, s * (w / 2 - 0.05), d / 2, s * w * 0.32, d / 2 + 0.25);
  },
  wardrobe_sliding(ctx, w, d) {
    body(ctx, w, d);
    const zone = Math.min(0.09, d * 0.18);
    const y0 = d / 2 - zone;
    line(ctx, -w / 2, y0, w / 2, y0);
    // двери внахлёст в двух рельсах
    const n = Math.max(2, Math.round(w / 0.8));
    const dw = w / n;
    for (let i = 0; i < n; i++) {
      ctx.beginPath();
      ctx.rect(-w / 2 + dw * i + (i ? -0.015 : 0.01), y0 + (i % 2 ? zone * 0.54 : zone * 0.08), dw + (i && i < n - 1 ? 0.03 : 0.005), zone * 0.36);
      fs(ctx);
    }
    const ym = -zone / 2;
    dashed(ctx, -w / 2 + 0.05, ym, w / 2 - 0.05, ym);
    for (let x = -w / 2 + 0.12; x < w / 2 - 0.08; x += 0.14) line(ctx, x - 0.03, ym - d * 0.16, x + 0.03, ym + d * 0.16);
  },
  changing_table(ctx, w, d) {
    body(ctx, w, d, 0.02);
    line(ctx, -w / 2, d / 2 - 0.03, w / 2, d / 2 - 0.03);
    rr(ctx, -w / 2 + 0.03, -d / 2 + 0.04, w * 0.62, d - 0.1, 0.05);
    fs(ctx);
    for (const s of [-1, 1]) line(ctx, -w / 2 + 0.07, s * d * 0.27 - 0.01, -w / 2 + w * 0.62 - 0.01, s * d * 0.27 - 0.01);
    rr(ctx, w * 0.2, -d * 0.4, w * 0.24, d * 0.34, 0.02);
    ctx.stroke();
    circle(ctx, w * 0.27, d * 0.12, Math.min(w, d) * 0.045);
    ctx.stroke();
    circle(ctx, w * 0.38, d * 0.12, Math.min(w, d) * 0.045);
    ctx.stroke();
  },
  toy_box(ctx, w, d) {
    body(ctx, w, d, 0.02);
    ctx.beginPath();
    ctx.rect(-w / 2 + 0.03, -d / 2 + 0.03, w - 0.06, d - 0.06);
    ctx.stroke();
    // мишка, мяч и кубик
    const r = Math.min(d * 0.22, w * 0.12);
    const x = -w * 0.26;
    for (const s of [-1, 1]) {
      circle(ctx, x + s * r * 0.75, -r * 0.75, r * 0.38);
      fs(ctx);
    }
    circle(ctx, x, 0, r);
    fs(ctx);
    circle(ctx, w * 0.06, 0, r);
    ctx.stroke();
    line(ctx, w * 0.06 - r, 0, w * 0.06 + r, 0);
    ctx.beginPath();
    ctx.rect(w * 0.26, -r * 0.7, r * 1.4, r * 1.4);
    ctx.stroke();
  },
  kids_table(ctx, w, d) {
    const cs = Math.min(w * 0.23, d * 0.56);
    for (const s of [-1, 1]) {
      const x = s * (w / 2 - cs / 2);
      rr(ctx, x - cs / 2, -cs / 2, cs, cs, 0.04);
      fs(ctx);
      const bx = s < 0 ? -w / 2 : w / 2 - 0.04;
      rr(ctx, bx, -cs / 2, 0.04, cs, 0.015);
      fs(ctx);
    }
    rr(ctx, -w / 4, -d / 2, w / 2, d, 0.04);
    fs(ctx);
    ctx.beginPath();
    ctx.rect(-w * 0.15, -d * 0.1, w * 0.16, d * 0.28);
    ctx.stroke();
    circle(ctx, w * 0.12, -d * 0.26, 0.03);
    ctx.stroke();
  },
  wall_cabinet(ctx, w, d) {
    // навесной: контур и диагонали штрихом, как у верхних шкафов на чертежах
    body(ctx, w, d);
    dashed(ctx, -w / 2, -d / 2, w / 2, d / 2);
    dashed(ctx, -w / 2, d / 2, w / 2, -d / 2);
    line(ctx, -w / 2, d / 2 - 0.025, w / 2, d / 2 - 0.025);
  },
  fridge_double(ctx, w, d) {
    body(ctx, w, d, 0.02);
    const y = d / 2 - Math.min(0.09, d * 0.14);
    line(ctx, -w / 2, y, w / 2, y);
    line(ctx, 0, y, 0, d / 2);
    for (const s of [-1, 1]) line(ctx, s * 0.045, y + 0.03, s * 0.045, d / 2 + 0.02);
    // снежинка
    const r = Math.min(w, d) * 0.15;
    for (let i = 0; i < 3; i++) {
      const a = (i * Math.PI) / 3 + Math.PI / 6;
      line(ctx, -Math.cos(a) * r, -Math.sin(a) * r - 0.04, Math.cos(a) * r, Math.sin(a) * r - 0.04);
    }
  },
  bar_counter(ctx, w, d) {
    body(ctx, w, d, 0.03);
    // корпус под столешницей и подножка для гостей
    dashed(ctx, -w / 2 + 0.04, d / 2 - d * 0.28, w / 2 - 0.04, d / 2 - d * 0.28);
    dashed(ctx, -w / 2 + 0.04, d / 2 - 0.035, w / 2 - 0.04, d / 2 - 0.035);
    for (const k of [-0.3, 0, 0.3]) {
      circle(ctx, k * w, -d * 0.12, Math.min(0.05, d * 0.1));
      ctx.stroke();
    }
  },
  corner_bench(ctx, w, d) {
    const s = Math.min(0.52, w * 0.4, d * 0.45);
    ctx.beginPath();
    ctx.moveTo(-w / 2, -d / 2);
    ctx.lineTo(w / 2, -d / 2);
    ctx.lineTo(w / 2, -d / 2 + s);
    ctx.lineTo(-w / 2 + s, -d / 2 + s);
    ctx.lineTo(-w / 2 + s, d / 2);
    ctx.lineTo(-w / 2, d / 2);
    ctx.closePath();
    fs(ctx);
    const b = 0.08;
    line(ctx, -w / 2 + b, d / 2, -w / 2 + b, -d / 2 + b, w / 2, -d / 2 + b);
    line(ctx, -w / 2 + s, -d / 2 + b, -w / 2 + s, -d / 2 + s);
    line(ctx, -w / 2 + b, -d / 2 + s, -w / 2 + s, -d / 2 + s);
  },
  high_chair(ctx, w, d) {
    // ножки по углам, сиденье и столик
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      line(ctx, sx * w * 0.2, sz * d * 0.17, sx * (w / 2 - 0.02), sz * (d / 2 - 0.02));
      circle(ctx, sx * (w / 2 - 0.02), sz * (d / 2 - 0.02), 0.018);
      fs(ctx);
    }
    rr(ctx, -w * 0.31, -d * 0.34, w * 0.62, d * 0.56, 0.05);
    fs(ctx);
    rr(ctx, -w * 0.29, -d * 0.38, w * 0.58, d * 0.09, 0.03);
    fs(ctx);
    rr(ctx, -w * 0.45, d * 0.12, w * 0.9, d * 0.33, 0.05);
    fs(ctx);
    circle(ctx, -w * 0.12, d * 0.285, Math.min(w, d) * 0.09);
    ctx.stroke();
    circle(ctx, w * 0.22, d * 0.285, Math.min(w, d) * 0.045);
    ctx.stroke();
  },
  coffee_machine(ctx, w, d) {
    body(ctx, w, d, 0.02);
    line(ctx, -w / 2, d * 0.36, w / 2, d * 0.36);
    // чашка с ручкой
    const r = Math.min(w, d) * 0.2;
    circle(ctx, 0, -d * 0.06, r);
    fs(ctx);
    circle(ctx, 0, -d * 0.06, r * 0.65);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(r * 1.2, -d * 0.06, r * 0.36, -Math.PI * 0.62, Math.PI * 0.62);
    ctx.stroke();
  },
  water_cooler(ctx, w, d) {
    body(ctx, w, d, 0.03);
    const r = Math.min(w, d) * 0.42;
    circle(ctx, 0, 0, r);
    fs(ctx);
    // капля
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.6);
    ctx.bezierCurveTo(r * 0.2, -r * 0.2, r * 0.42, 0, r * 0.42, r * 0.2);
    ctx.arc(0, r * 0.2, r * 0.42, 0, Math.PI);
    ctx.bezierCurveTo(-r * 0.42, 0, -r * 0.2, -r * 0.2, 0, -r * 0.6);
    ctx.stroke();
  },
  trash_bin(ctx, w, d) {
    rr(ctx, -0.04, d / 2 - 0.06, 0.08, 0.06, 0.01);
    fs(ctx);
    ellipse(ctx, 0, -0.02, w / 2, d / 2 - 0.02);
    fs(ctx);
    ellipse(ctx, 0, -0.02, w * 0.38, d * 0.38 - 0.01);
    ctx.stroke();
    line(ctx, -w * 0.14, -d / 2 + 0.03, w * 0.14, -d / 2 + 0.03);
  },
  double_basin(ctx, w, d) {
    body(ctx, w, d, 0.02);
    for (const s of [-1, 1]) {
      const x = s * w * 0.25;
      ellipse(ctx, x, d * 0.07, Math.min(0.23, w * 0.175), Math.min(0.17, d * 0.35));
      fs(ctx);
      ellipse(ctx, x, d * 0.07, Math.min(0.19, w * 0.145), Math.min(0.135, d * 0.28));
      ctx.stroke();
      circle(ctx, x, d * 0.07, 0.018);
      ctx.stroke();
      circle(ctx, x, -d / 2 + 0.05, 0.022);
      fs(ctx);
      line(ctx, x, -d / 2 + 0.05, x, -d * 0.12);
    }
  },
  dryer(ctx, w, d) {
    body(ctx, w, d, 0.02);
    line(ctx, -w / 2, d / 2 - 0.06, w / 2, d / 2 - 0.06);
    const r = Math.min(w, d) * 0.3;
    circle(ctx, 0, -0.03, r);
    ctx.stroke();
    // волны тёплого воздуха
    for (const k of [-0.42, 0, 0.42]) {
      const x = k * r;
      ctx.beginPath();
      ctx.moveTo(x, r * 0.5 - 0.03);
      ctx.bezierCurveTo(x - r * 0.3, r * 0.15 - 0.03, x + r * 0.3, -r * 0.15 - 0.03, x, -r * 0.5 - 0.03);
      ctx.stroke();
    }
  },
  urinal(ctx, w, d) {
    ctx.beginPath();
    ctx.moveTo(-w * 0.4, -d / 2);
    ctx.lineTo(w * 0.4, -d / 2);
    ctx.bezierCurveTo(w * 0.54, d * 0.05, w * 0.36, d * 0.5, 0, d * 0.5);
    ctx.bezierCurveTo(-w * 0.36, d * 0.5, -w * 0.54, d * 0.05, -w * 0.4, -d / 2);
    ctx.closePath();
    fs(ctx);
    ellipse(ctx, 0, d * 0.08, w * 0.31, d * 0.28);
    ctx.stroke();
    circle(ctx, 0, d * 0.04, Math.min(w, d) * 0.06);
    ctx.stroke();
    circle(ctx, 0, -d / 2 + 0.05, 0.025);
    ctx.stroke();
  },
  bath_mirror(ctx, w, d) {
    body(ctx, w, d);
    line(ctx, -w / 2, d * 0.2, w / 2, d * 0.2);
    // лучи света
    for (const k of [-0.36, -0.18, 0, 0.18, 0.36]) line(ctx, k * w, d / 2 + 0.03, k * w * 1.1, d / 2 + 0.1);
  },
  hall_wardrobe(ctx, w, d) {
    body(ctx, w, d);
    const x = -w / 2 + w * 0.38;
    line(ctx, x, -d / 2, x, d / 2);
    // шкаф — штанга с плечиками, рядом сиденье и крючки
    dashed(ctx, -w / 2 + 0.04, 0, x - 0.04, 0);
    for (let q = -w / 2 + 0.1; q < x - 0.06; q += 0.13) line(ctx, q - 0.02, -d * 0.2, q + 0.02, d * 0.2);
    line(ctx, -w / 2, d / 2 - 0.03, x, d / 2 - 0.03);
    rr(ctx, x + 0.03, -d / 2 + 0.09, w / 2 - x - 0.06, d - 0.12, 0.04);
    ctx.stroke();
    const n = Math.max(3, Math.round((w * 0.62) / 0.2));
    for (let i = 0; i < n; i++) {
      circle(ctx, x + ((w * 0.62) / n) * (i + 0.5), -d / 2 + 0.045, 0.016);
      ctx.stroke();
    }
  },
  umbrella_stand(ctx, w, d) {
    const r = Math.min(w, d) / 2;
    circle(ctx, 0, 0, r);
    fs(ctx);
    circle(ctx, 0, 0, r * 0.84);
    ctx.stroke();
    // раскрытый зонтик — знак внутри
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.52, Math.PI, TAU);
    ctx.closePath();
    ctx.stroke();
    line(ctx, 0, 0, 0, r * 0.42);
    ctx.beginPath();
    ctx.arc(r * 0.11, r * 0.42, r * 0.11, 0, Math.PI);
    ctx.stroke();
  },
  gaming_desk(ctx, w, d) {
    body(ctx, w, d, 0.02);
    const mw = Math.min(0.58, w * 0.36);
    // мониторы развёрнуты к сидящему
    for (const s of [-1, 1]) {
      const x = s * (mw * 0.5 + 0.012);
      const y = -d / 2 + 0.17;
      const dx = (mw / 2) * 0.987;
      const dy = (mw / 2) * 0.16 * s;
      ctx.beginPath();
      ctx.moveTo(x - dx, y - dy - 0.02);
      ctx.lineTo(x + dx, y + dy - 0.02);
      ctx.lineTo(x + dx, y + dy + 0.02);
      ctx.lineTo(x - dx, y - dy + 0.02);
      ctx.closePath();
      fs(ctx);
    }
    rr(ctx, -Math.min(0.25, w * 0.16), d * 0.15, Math.min(0.4, w * 0.25), d * 0.17, 0.01);
    ctx.stroke();
    ellipse(ctx, Math.min(0.28, w * 0.18), d * 0.24, 0.03, 0.05);
    ctx.stroke();
    ctx.save();
    ctx.setLineDash([0.05, 0.03]);
    ctx.beginPath();
    ctx.rect(w / 2 - 0.375, -d * 0.35, 0.21, d * 0.62);
    ctx.stroke();
    ctx.restore();
  },
  bookcase_wide(ctx, w, d) {
    body(ctx, w, d);
    const n = Math.max(1, Math.round(w / 0.8));
    const cw = w / n;
    for (let i = 1; i < n; i++) line(ctx, -w / 2 + cw * i, -d / 2, -w / 2 + cw * i, d / 2);
    line(ctx, -w / 2, d * 0.3, w / 2, d * 0.3);
    // корешки книг
    for (let i = 0; i < n; i++) {
      const x0 = -w / 2 + cw * i;
      for (let k = 1; k < 8; k++) if ((k + i) % 5) line(ctx, x0 + (cw * k) / 8, -d * 0.4, x0 + (cw * k) / 8, d * 0.2);
    }
  },
  server_rack(ctx, w, d) {
    body(ctx, w, d);
    line(ctx, -w / 2, d / 2 - 0.04, w / 2, d / 2 - 0.04);
    ctx.beginPath();
    ctx.rect(-w / 2 + 0.05, -d * 0.4, w - 0.1, d * 0.78);
    ctx.stroke();
    const r = Math.min(w * 0.16, d * 0.16);
    for (const s of [-1, 1]) {
      const x = s * w * 0.22;
      circle(ctx, x, -d * 0.1, r);
      ctx.stroke();
      line(ctx, x - r * 0.7, -d * 0.1 - r * 0.7, x + r * 0.7, -d * 0.1 + r * 0.7);
      line(ctx, x - r * 0.7, -d * 0.1 + r * 0.7, x + r * 0.7, -d * 0.1 - r * 0.7);
    }
  },
  foosball(ctx, w, d) {
    const bd = d - Math.min(0.42, d * 0.38);
    // штанги с ручками под коробом
    const team = [0, 0, 1, 0, 1, 0, 1, 1];
    const rod = (i, y0, y1) => line(ctx, (-0.5 + (i + 0.5) / 8) * (w - 0.07), y0, (-0.5 + (i + 0.5) / 8) * (w - 0.07), y1);
    rr(ctx, -w / 2, -bd / 2, w, bd, 0.02);
    fs(ctx);
    ctx.beginPath();
    ctx.rect(-w / 2 + 0.04, -bd / 2 + 0.04, w - 0.08, bd - 0.08);
    ctx.stroke();
    circle(ctx, 0, 0, bd * 0.13);
    ctx.stroke();
    team.forEach((t, i) => {
      const s = t ? -1 : 1;
      rod(i, -s * (bd / 2 + (d - bd) * 0.18), s * (d / 2 - 0.1));
      const x = (-0.5 + (i + 0.5) / 8) * (w - 0.07);
      rr(ctx, x - 0.018, s > 0 ? d / 2 - 0.11 : -d / 2, 0.036, 0.11, 0.015);
      fs(ctx);
    });
  },
  dartboard(ctx, w, d) {
    // вид сверху: щит у стены и дротики
    const t = d * 0.4;
    ctx.beginPath();
    ctx.rect(-w / 2, -d / 2, w, t);
    fs(ctx);
    line(ctx, -w * 0.46, -d / 2 + t * 0.5, w * 0.46, -d / 2 + t * 0.5);
    for (const k of [-0.08, 0.02, 0.18]) {
      const y0 = -d / 2 + t;
      line(ctx, k * w, y0, k * w, d / 2);
      line(ctx, k * w - 0.012, d / 2, k * w, d / 2 - 0.02, k * w + 0.012, d / 2);
    }
  },
  yoga_mat(ctx, w, d) {
    body(ctx, w, d, 0.01);
    line(ctx, -w / 2, -d / 2 + 0.05, w / 2, -d / 2 + 0.05);
    ctx.beginPath();
    ctx.rect(-w / 2 + 0.05, -d / 2 + 0.1, w - 0.1, d - 0.15);
    ctx.stroke();
    const r = w * 0.22;
    circle(ctx, 0, 0.025, r);
    ctx.stroke();
    line(ctx, 0, -d / 2 + 0.14, 0, 0.025 - r);
    line(ctx, 0, 0.025 + r, 0, d / 2 - 0.09);
  },
  elliptical(ctx, w, d) {
    // опоры, рама, педали, маховик спереди и рукояти
    for (const s of [-1, 1]) {
      rr(ctx, -w * 0.45, s * (d / 2 - 0.05) - 0.035, w * 0.9, 0.07, 0.03);
      fs(ctx);
    }
    rr(ctx, -0.045, -d / 2 + 0.08, 0.09, d - 0.16, 0.02);
    fs(ctx);
    const x = Math.min(0.17, w * 0.27);
    for (const s of [-1, 1]) {
      rr(ctx, s * x - 0.07, -d * 0.24, 0.14, 0.34, 0.03);
      fs(ctx);
      line(ctx, s * x, -d * 0.24, s * x, -d * 0.4);
      line(ctx, s * x, -d * 0.24 + 0.34, s * x, d * 0.2);
      line(ctx, 0, d * 0.38, s * (w / 2 - 0.05), d * 0.38, s * (w / 2 - 0.05), d * 0.2);
    }
    rr(ctx, -0.08, d * 0.08, 0.16, d * 0.36, 0.06);
    fs(ctx);
    rr(ctx, -0.13, d * 0.32, 0.26, 0.06, 0.02);
    fs(ctx);
  },
  guitar_stand(ctx, w, d) {
    // тренога и гитара: на плане узнаётся по силуэту, поэтому корпус развёрнут лицом вверх
    for (const [x, y] of [[-0.39, 0.45], [0.39, 0.45], [0, -0.47]]) {
      line(ctx, 0, 0, x * w, y * d);
      circle(ctx, x * w, y * d, 0.012);
      fs(ctx);
    }
    const p = (x, y) => [x * w, y * d];
    ctx.beginPath();
    ctx.moveTo(...p(0, 0.46));
    ctx.bezierCurveTo(...p(0.3, 0.46), ...p(0.36, 0.2), ...p(0.18, 0.12));
    ctx.bezierCurveTo(...p(0.12, 0.08), ...p(0.26, -0.1), ...p(0, -0.1));
    ctx.bezierCurveTo(...p(-0.26, -0.1), ...p(-0.12, 0.08), ...p(-0.18, 0.12));
    ctx.bezierCurveTo(...p(-0.36, 0.2), ...p(-0.3, 0.46), ...p(0, 0.46));
    ctx.closePath();
    fs(ctx);
    circle(ctx, 0, d * 0.1, Math.min(w, d) * 0.065);
    ctx.stroke();
    ctx.beginPath();
    ctx.rect(-w * 0.035, -d * 0.4, w * 0.07, d * 0.42);
    fs(ctx);
    rr(ctx, -w * 0.06, -d * 0.49, w * 0.12, d * 0.1, 0.01);
    fs(ctx);
    line(ctx, -w * 0.1, d * 0.3, w * 0.1, d * 0.3);
  },
  drum_kit(ctx, w, d) {
    const k = Math.min(w / 1.8, d / 1.5);
    const y0 = -d / 2;
    const bl = 0.4 * k;
    const yb = d / 2 - bl / 2 - 0.02;
    const drum = (x, y, r) => {
      circle(ctx, x, y, r);
      fs(ctx);
      circle(ctx, x, y, r * 0.86);
      ctx.stroke();
    };
    const cymbal = (x, y, r) => {
      circle(ctx, x, y, r);
      fs(ctx);
      circle(ctx, x, y, r * 0.2);
      ctx.stroke();
    };
    // большой барабан — прямоугольник, сиденье — у спинки
    rr(ctx, -0.28 * k, yb - bl / 2, 0.56 * k, bl, 0.02);
    fs(ctx);
    drum(-0.44 * k, y0 + 0.58 * k, 0.2 * k);
    drum(0.36 * k, y0 + 0.62 * k, 0.175 * k);
    drum(-0.19 * k, yb - 0.1 * k, 0.14 * k);
    drum(0.19 * k, yb - 0.1 * k, 0.16 * k);
    circle(ctx, 0, y0 + 0.18 * k, 0.17 * k);
    fs(ctx);
    cymbal(0.7 * k, y0 + 0.66 * k, 0.17 * k);
    cymbal(0.62 * k, yb - 0.02, 0.21 * k);
    cymbal(-0.6 * k, yb - 0.06, 0.25 * k);
  },
};
