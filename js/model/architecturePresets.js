/** Пресеты с архитектурой: особняк с портиком и круглый стеклянный павильон — примеры того, что собирают из новых элементов. */
import { shapeOutline } from '../geometry/shapeOutline.js';
import { B, R } from './presetBuilder.js';
import { setAutoRoofs } from './operations.js';

const STONE = '#efe6d2';

/** Два этажа 14 × 10 с портиком на четырёх ионических колоннах; дом смотрит на улицу (+y). */
function portico() {
  const b = new B('Особняк с портиком', { foundation: 0.6, height: 3.2 });
  const walls = [];
  const cross = [];
  for (const i of [0, 1]) {
    walls.push(b.loop(i, R(-7, -5, 7, 5), { color: STONE }));
    // холл с лестницей посередине, по две комнаты с каждой стороны; стены холла несущие
    cross.push([
      b.wall(i, -2.4, -5, -2.4, 5, { type: 'bearing_block', thickness: 0.3 }),
      b.wall(i, 2.4, -5, 2.4, 5, { type: 'bearing_block', thickness: 0.3 }),
      b.wall(i, -7, -0.5, -2.4, -0.5),
      b.wall(i, 2.4, -0.5, 7, -0.5),
    ]);
  }
  b.p.levels[1].height = 3.2;

  b.room(0, 'Парадный холл', R(-2.4, -5, 2.4, 5), 'tile');
  b.room(0, 'Гостиная', R(-7, -0.5, -2.4, 5), 'parquet');
  b.room(0, 'Столовая', R(2.4, -0.5, 7, 5), 'parquet');
  b.room(0, 'Кухня', R(2.4, -5, 7, -0.5), 'tile');
  b.room(0, 'Кабинет', R(-7, -5, -2.4, -0.5), 'parquet');
  b.room(1, 'Верхний холл', R(-2.4, -5, 2.4, 5), 'parquet');
  b.room(1, 'Спальня хозяев', R(-7, -0.5, -2.4, 5), 'parquet');
  b.room(1, 'Спальня', R(2.4, -0.5, 7, 5), 'parquet');
  b.room(1, 'Ванная', R(2.4, -5, 7, -0.5), 'tile');
  b.room(1, 'Детская', R(-7, -5, -2.4, -0.5), 'parquet');

  const [, , front0] = walls[0];
  b.door(front0, 0, 5, { style: 'double', width: 1.6, height: 2.4 });
  for (const i of [0, 1]) {
    const [top, right, front, left] = walls[i];
    const [iL, iR] = cross[i];
    for (const x of [-5.7, -4.1, 4.1, 5.7]) b.win(front, x, 5, { width: 1, height: 1.8, sill: 0.7, style: 'double' });
    for (const x of [-4.7, 4.7]) b.win(top, x, -5, { width: 1.4, height: 1.6, sill: 0.9 });
    for (const [w, x] of [
      [left, -7],
      [right, 7],
    ])
      for (const y of [-2.8, 2.2]) b.win(w, x, y, { width: 1.2, height: 1.7, sill: 0.8 });
    b.door(iL, -2.4, 2.4, i ? {} : { style: 'double', width: 1.4 });
    b.door(iR, 2.4, 2.4, i ? {} : { style: 'double', width: 1.4 });
    // к задним комнатам — мимо лестницы
    b.door(iL, -2.4, 0.3 - 1.5);
    b.door(iR, 2.4, 0.3 - 1.5);
  }
  for (const x of [-1.2, 1.2]) b.win(walls[1][2], x, 5, { width: 1, height: 1.8, sill: 0.7, style: 'double' });
  b.stair(0, 'U', 0, -3.05, 0, { width: 2.4, length: 3.4 });
  b.roof(1, 'hip', 0, 0, 14.4, 10.4, 0, { pitch: 26, overhang: 0.45 });

  // архитектура фасада
  b.item(0, 'arch_portico', 0, 5.2 + 1.3, 0, { w: 6.4, d: 2.6, h: 6.5 });
  b.out('arch_steps', 0, 5.2 + 2.6 + 0.95, 0, { w: 5.4, d: 1.9, h: 0.6 });
  for (const x of [-6.75, 6.75]) b.item(0, 'arch_pilaster', x, 5.2 + 0.09, 0, { w: 0.55, d: 0.18, h: 6.5 });
  for (const x of [-5.2, 5.2]) b.item(0, 'arch_cornice', x, 5.2 + 0.17, 0, { w: 3.7, d: 0.34, h: 0.3, elevation: 3.15 });

  b.item(0, 'sofa', -4.7, 4.2, 180);
  b.item(0, 'coffee_table', -4.7, 2.9);
  b.item(0, 'fireplace', -5.9, -0.18, 0);
  b.item(0, 'chandelier', -4.7, 2.2);
  b.item(0, 'dining_table', 4.7, 2.2, 90);
  for (const [x, y, r] of [
    [4.05, 1.8, 270],
    [4.05, 2.6, 270],
    [5.35, 1.8, 90],
    [5.35, 2.6, 90],
  ])
    b.item(0, 'chair', x, y, r);
  b.item(0, 'chandelier', 4.7, 2.2);
  b.item(0, 'kitchen_counter', 5.2, -0.86, 180);
  b.item(0, 'desk', -4.7, -3.2);
  b.item(0, 'office_chair', -4.7, -2.5, 180);
  b.item(0, 'chandelier', 0, 2.2);
  b.item(0, 'arch_rosette', 0, 2.2, 0, { w: 1.4, d: 1.4 });
  b.item(1, 'bed_double', -4.7, 3.7, 180);
  b.item(1, 'wardrobe', -5.9, -0.14, 0);
  b.item(1, 'bed_double', 4.7, 3.7, 180);
  b.item(1, 'bed_single', -6.2, -3.8);
  b.item(1, 'bathtub', 5.8, -4.4, 0);
  b.item(1, 'toilet', 3.2, -4.4);
  b.item(1, 'washbasin', 4.4, -4.55);

  // двор: аллея с фонарями, фонтан, статуя
  b.site(30, 44);
  b.zone('paving', R(-1.6, 9.7, 1.6, 22));
  b.zone('paving', R(-4, 12.4, 4, 19));
  b.out('mon_fountain', 0, 15.7, 0, { w: 4.4, d: 4.4, h: 2.8 });
  for (const [x, y] of [
    [-2.4, 11],
    [2.4, 11],
    [-2.4, 20.4],
    [2.4, 20.4],
  ])
    b.out('mon_park_lamp', x, y);
  b.out('mon_bench', -4.7, 15.7, 270);
  b.out('mon_bench', 4.7, 15.7, 90);
  b.out('mon_planter', -4, 8.4);
  b.out('mon_planter', 4, 8.4);
  b.out('mon_statue', -10, 12, 0, { form: 'bust', w: 1.4, d: 1.4, h: 2.6 });
  for (const [x, y] of [
    [-12, 18],
    [12, 18],
    [-12, 4],
    [12, 4],
  ])
    b.out('conifer', x, y);
  for (const [x, y] of [
    [-10, -14],
    [9, -14],
  ])
    b.out('tree', x, y);
  return b.p;
}

/** Круглое кафе Ø 12 м: стеклянный фасад, плоская крыша с парапетом и пирамида света, внутри кольцо колонн. */
function pavilion() {
  const b = new B('Круглый стеклянный павильон', { foundation: 0.3, height: 4 });
  const pts = shapeOutline('round', 12, 12, 20);
  const walls = b.loop(0, pts, { type: 'curtain', thickness: 0.16 });
  b.room(0, 'Зал кафе', pts, 'stone');
  /** Стена, смотрящая в сторону (x, y). */
  const facing = (x, y) => walls.reduce((m, w) => (x * (w.x1 + w.x2) + y * (w.y1 + w.y2) > x * (m.x1 + m.x2) + y * (m.y1 + m.y2) ? w : m));
  const front = facing(0.15, 1);
  const back = facing(0.1, -1);
  const mid = (w) => [(w.x1 + w.x2) / 2, (w.y1 + w.y2) / 2];
  b.door(front, ...mid(front), { style: 'double', width: 1.6, height: 2.3, leaf: 'glass' });
  b.door(back, ...mid(back), { width: 0.95, height: 2.1 });
  setAutoRoofs(b.p, b.p.levels[0].id, { type: 'flat', overhang: 0.5, parapet: 0.35 });
  for (const r of b.p.roofs) r.color = '#8d9296';

  for (let i = 0; i < 6; i++) {
    const a = ((i + 0.5) / 6) * Math.PI * 2;
    b.item(0, 'arch_column', Math.cos(a) * 3.4, Math.sin(a) * 3.4, 0, { order: 'plain', flutes: false, w: 0.42, d: 0.42, h: 4 });
  }
  b.item(0, 'arch_skylight', 0, 0, 0, { form: 'pyramid', w: 4, d: 4, h: 1.7 });
  b.item(0, 'bar_counter', 0, -2.4, 180);
  for (const x of [-0.6, 0, 0.6]) b.item(0, 'bar_stool', x, -1.6, 180);
  for (const [x, y] of [
    [-1.5, 1.3],
    [1.5, 1.3],
    [-4.4, 0],
    [4.4, 0],
  ]) {
    b.item(0, 'round_table', x, y, 0, { w: 0.8, d: 0.8 });
    b.item(0, 'chair', x, y - 0.72, 0);
    b.item(0, 'chair', x, y + 0.72, 180);
  }
  b.item(0, 'plant', -2.2, -4.6);
  b.item(0, 'plant', 2.6, -4.4);

  b.site(26, 34);
  const [dx] = mid(front);
  b.zone('paving', R(dx - 1.6, 7.6, dx + 1.6, 17));
  b.out('arch_membrane', -8.6, 11.5, 0, { w: 5, d: 5, h: 3.6 });
  b.out('mon_bench', -8.6, 11.5, 0);
  for (const y of [9.5, 14.5]) for (const s of [-1, 1]) b.out('mon_park_lamp', dx + s * 2.3, y, 0, { form: 'globe' });
  b.out('mon_planter', dx + 3.4, 8.4, 0, { form: 'box' });
  b.out('mon_flag', 8.6, 12.5);
  b.out('mon_bin', dx + 2.3, 12);
  for (const [x, y] of [
    [-10, -12],
    [10, -12],
    [10.5, 3],
  ])
    b.out('tree', x, y);
  return b.p;
}

export const ARCHITECTURE_PRESETS = [
  {
    id: 'portico',
    name: 'Особняк с портиком',
    description: 'Два этажа 14×10 в классическом стиле: портик с колоннами, парадная лестница, фонтан во дворе.',
    build: portico,
  },
  {
    id: 'pavilion',
    name: 'Круглый стеклянный павильон',
    description: 'Кафе Ø 12 м: стеклянный фасад по кругу, колонны, плоская крыша с пирамидой света.',
    build: pavilion,
  },
];
