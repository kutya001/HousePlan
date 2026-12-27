/**
 * Предметы многоэтажных домов: каталог, цены и условные знаки для плана.
 * Смысл полей — в шапке catalog.js; 3D-модели — buildLift.js и itemsTower.js в view3d/builders.
 */
export const CATALOG_TOWER = [
  // лифт ставится на каждый этаж на одно и то же место: вместе они — одна шахта
  { type: 'lift', name: 'Лифт', category: 'structure', w: 1.75, d: 2.0, h: 2.8, color: '#d9d5cc', wallSnap: true },
  { type: 'loggia', name: 'Балкон остеклённый (лоджия)', category: 'structure', w: 3.0, d: 1.3, h: 2.8, color: '#e3ded4', wallSnap: true, attached: true, family: 'balcony' },
  { type: 'parking_place', name: 'Машиноместо', category: 'structure', w: 2.5, d: 5.3, h: 0.012, color: '#f2f2ee' },
];

/** Ориентировочные цены за штуку, сом (Кыргызстан). Лифт — на одну остановку. */
export const PRICES_TOWER = { lift: 290000, loggia: 95000, parking_place: 1500 };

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
