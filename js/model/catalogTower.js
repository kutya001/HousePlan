/**
 * Предметы многоэтажных домов: каталог, цены и условные знаки для плана.
 * Смысл полей — в шапке catalog.js; 3D-модели — buildLift.js, buildEscalator.js и buildItems.js в view3d/builders.
 */
import { podiumParts } from '../geometry/podium.js';

export const CATALOG_TOWER = [
  // лифт ставится на каждый этаж на одно и то же место: вместе они — одна шахта
  { type: 'lift', name: 'Лифт', category: 'structure', w: 1.75, d: 2.0, h: 2.8, color: '#d9d5cc', wallSnap: true },
  // вид лифта (liftKind), направление и парность траволатора — в свойствах
  { type: 'moving_walk', name: 'Траволатор (дорожка)', category: 'structure', w: 1.6, d: 12, h: 1.0, color: '#b9c0c6' },
  // фонарь стоит на кровле: программа сама ставит его на верх этажа и вырезает под ним потолок и плоскую крышу
  { type: 'atrium_roof', name: 'Фонарь стеклянный над атриумом', category: 'structure', w: 8, d: 6, h: 1.6, color: '#aeb6bc', skylight: true },
  // мебель на подиуме сама поднимается на его высоту (geometry/podium.js)
  { type: 'podium', name: 'Подиум (уровень пола)', category: 'structure', w: 4, d: 3, h: 0.32, color: '#b08a5e' },
  { type: 'loggia', name: 'Балкон остеклённый (лоджия)', category: 'structure', w: 3.0, d: 1.3, h: 2.8, color: '#e3ded4', wallSnap: true, attached: true, family: 'balcony' },
  { type: 'parking_place', name: 'Машиноместо', category: 'structure', w: 2.5, d: 5.3, h: 0.012, color: '#f2f2ee' },
];

/** Ориентировочные цены за штуку, сом (Кыргызстан). Лифт — на одну остановку. */
export const PRICES_TOWER = { lift: 290000, moving_walk: 1900000, atrium_roof: 780000, podium: 48000, loggia: 95000, parking_place: 1500 };

export const SYMBOLS_TOWER = {
  lift(ctx, w, d) {
    ctx.beginPath();
    ctx.rect(-w / 2, -d / 2, w, d);
    ctx.fill();
    ctx.stroke();
    // кабина — крест, как на чертежах
    const [a, b] = [w / 2 - 0.14, d / 2 - 0.16];
    ctx.beginPath();
    ctx.rect(-a, -b, a * 2, b * 2);
    ctx.moveTo(-a, -b);
    ctx.lineTo(a, b);
    ctx.moveTo(a, -b);
    ctx.lineTo(-a, b);
    ctx.stroke();
    const door = Math.min(1.1, Math.max(0.7, w * 0.52)) / 2;
    const lw = ctx.lineWidth;
    ctx.lineWidth = lw * 2.6;
    ctx.beginPath();
    ctx.moveTo(-door, d / 2 - 0.05);
    ctx.lineTo(door, d / 2 - 0.05);
    ctx.stroke();
    ctx.lineWidth = lw;
  },
  moving_walk(ctx, w, d) {
    ctx.beginPath();
    ctx.rect(-w / 2, -d / 2, w, d);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.rect(-w / 2 + 0.23, -d / 2 + 0.9, w - 0.46, d - 1.8);
    for (let y = -d / 2 + 1.3; y < d / 2 - 0.9; y += 0.4) {
      ctx.moveTo(-w / 2 + 0.23, y);
      ctx.lineTo(w / 2 - 0.23, y);
    }
    // стрелка хода
    ctx.moveTo(-w * 0.12, -d / 2 + 0.75);
    ctx.lineTo(0, -d / 2 + 0.2);
    ctx.lineTo(w * 0.12, -d / 2 + 0.75);
    ctx.stroke();
  },
  atrium_roof(ctx, w, d) {
    ctx.beginPath();
    ctx.rect(-w / 2, -d / 2, w, d);
    const n = Math.max(2, Math.round(w / 1.2));
    for (let i = 1; i < n; i++) {
      ctx.moveTo(-w / 2 + (w * i) / n, -d / 2);
      ctx.lineTo(-w / 2 + (w * i) / n, d / 2);
    }
    ctx.moveTo(-w / 2, 0);
    ctx.lineTo(w / 2, 0);
    ctx.setLineDash?.([0.25, 0.15]);
    ctx.stroke();
    ctx.setLineDash?.([]);
  },
  podium(ctx, w, d, color, prop, item) {
    ctx.beginPath();
    ctx.rect(-w / 2, -d / 2, w, d);
    ctx.fill();
    ctx.stroke();
    const { deck, steps, ramp } = podiumParts({ d, h: 0.32, ...item });
    ctx.beginPath();
    for (const y of [deck[1], ...steps.map((s) => s.y1)]) {
      ctx.moveTo(-w / 2, y);
      ctx.lineTo(w / 2, y);
    }
    if (ramp) {
      // стрелка подъёма
      ctx.moveTo(0, ramp[1] - 0.05);
      ctx.lineTo(0, ramp[0] + 0.05);
      ctx.moveTo(-0.15, ramp[0] + 0.3);
      ctx.lineTo(0, ramp[0] + 0.05);
      ctx.lineTo(0.15, ramp[0] + 0.3);
    }
    ctx.stroke();
  },
  loggia(ctx, w, d) {
    ctx.beginPath();
    ctx.rect(-w / 2, -d / 2, w, d);
    ctx.fill();
    ctx.stroke();
    // парапет и рама остекления — двойной линией с трёх сторон
    ctx.beginPath();
    ctx.moveTo(-w / 2 + 0.12, -d / 2);
    ctx.lineTo(-w / 2 + 0.12, d / 2 - 0.12);
    ctx.lineTo(w / 2 - 0.12, d / 2 - 0.12);
    ctx.lineTo(w / 2 - 0.12, -d / 2);
    ctx.stroke();
  },
  parking_place(ctx, w, d) {
    ctx.beginPath();
    ctx.moveTo(-w / 2, d / 2);
    ctx.lineTo(-w / 2, -d / 2);
    ctx.lineTo(w / 2, -d / 2);
    ctx.lineTo(w / 2, d / 2);
    ctx.stroke();
    ctx.save();
    ctx.fillStyle = ctx.strokeStyle;
    ctx.font = `600 ${Math.min(w, d) * 0.4}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('P', 0, 0);
    ctx.restore();
  },
};
