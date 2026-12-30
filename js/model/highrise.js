/**
 * Готовые высотные здания: панельная девятиэтажка, кирпичная пятиэтажка, жилой комплекс
 * с подземной парковкой, торговый центр и небоскрёб. Одинаковые этажи — один типовой
 * с повтором (level.repeat), поэтому здание любой высоты правится как двухэтажный дом.
 */
import { createLevel, renumberLevels } from './project.js';
import { detachTopStorey } from './operations.js';
import { businessCenter } from './businessCenter.js';
import { furnishRoom } from './cityFurniture.js';
import { createItem } from './factories.js';
import { B, R } from './presetBuilder.js';

// ── Жилая секция: один подъезд, три квартиры на этаже ─────────────────────

const HALF = 11; // половина секции вдоль дома
const DEEP = 6; // половина глубины дома
const CORE = 3.2; // половина лестнично-лифтового узла
const BEAR = { type: 'bearing_concrete' };
/** Плоская кровля: рулонная, почти без свеса. */
const FLAT = { overhang: 0.12, color: '#6f757a' };
const PART = { type: 'part_block', thickness: 0.12 };

/** Этаж секции с центром в cx: узел с лестницей и лифтом и три квартиры. */
function section(b, i, cx, { front, ground = false, lift = true, bearing = BEAR, h, stairs = true, stairLen = 3.4 }) {
  const X = (x) => cx + x;
  const wall = (x1, y1, x2, y2, opts) => b.wall(i, X(x1), y1, X(x2), y2, opts);
  const box = (x0, y0, x1, y1) => R(X(Math.min(x0, x1)), y0, X(Math.max(x0, x1)), y1);

  // узел: лестница слева, проход к окну (внизу — вход), лифт справа
  const left = wall(-CORE, 0.2, -CORE, DEEP, bearing);
  const right = wall(CORE, 0.2, CORE, DEEP, bearing);
  const mid = wall(-CORE, 0.2, CORE, 0.2, bearing);
  wall(-0.6, 2.2, -0.6, DEEP, bearing);
  const cell = wall(-CORE, 2.2, -0.6, 2.2, bearing);
  const shaft = wall(1, 2.2, 1, DEEP, bearing);
  wall(1, 4.45, CORE, 4.45, bearing);
  b.arch(cell, X(-1.9), 2.2, { width: 2.2, height: 2.3 });
  b.door(shaft, X(1), 5.25, { width: 0.8, height: 2, leaf: 'metal' });
  const P = (x, y) => ({ x: X(x), y });
  b.room(i, ground ? 'Вестибюль' : 'Лифтовый холл', [P(-CORE, 0.2), P(CORE, 0.2), P(CORE, 4.45), P(1, 4.45), P(1, DEEP), P(-0.6, DEEP), P(-0.6, 2.2), P(-CORE, 2.2)], 'tile');
  b.room(i, 'Лестничная клетка', box(-CORE, 2.2, -0.6, DEEP), 'tile');
  b.room(i, lift ? 'Электрощитовая' : 'Кладовая', box(1, 4.45, CORE, DEEP), 'tile');
  if (stairs) b.stair(i, 'U', X(-1.9), 2.2 + 0.12 + stairLen / 2, 180, { width: 2.3, length: stairLen });
  if (lift) b.item(i, 'lift', X(2.1), 3.3, 180, { w: 1.95, h });
  b.item(i, 'ceiling_light', X(0.2), 1.2);
  if (ground) b.door(front, X(0.2), DEEP, { width: 1.2, height: 2.1, leaf: 'metal', color: '#4a5560' });
  else b.win(front, X(0.2), DEEP, { width: 1, height: 1.4, sill: 0.9, style: 'single' });
  b.win(front, X(-1.9), DEEP, { width: 1.4, height: 0.7, sill: 1.75, style: 'single' });
  return { X, wall, box, left, right, mid };
}

/** Квартиры этажа секции: по бокам — трёхкомнатные (зеркально), сзади — однокомнатная. */
function flats(b, i, cx, s, { front, back, t, glass = {} }) {
  const { X, wall, box } = s;
  const item = (type, x, y, r, opts) => b.item(i, type, X(x), y, r, opts);
  const end = HALF - t / 2 - 0.02; // внутренняя грань торцевой стены
  for (const m of [-1, 1]) {
    // m — сторона: +1 — правая квартира, −1 — левая, зеркально
    const M = (x) => m * x;
    const turn = (r) => (m > 0 ? r : (360 - r) % 360);
    const put = (type, x, y, r = 0, opts = undefined) => item(type, M(x), y, turn(r), opts);
    const long = wall(M(7.2), -DEEP, M(7.2), DEEP, PART);
    const kitchen = wall(M(3.2), 2.2, M(7.2), 2.2, PART);
    const kids = wall(M(3.2), -2, M(7.2), -2, PART);
    const wc = wall(M(5.4), -2, M(5.4), 0.2, PART);
    wall(M(3.2), 0.2, M(5.4), 0.2, PART);
    wall(M(7.2), 0.2, M(11), 0.2, PART);
    // наружная часть стены соседней квартиры
    wall(M(3.2), -DEEP, M(3.2), 0.2, BEAR);
    b.door(m > 0 ? s.right : s.left, X(M(3.2)), 1.2, { width: 0.95, leaf: 'metal' });
    b.door(long, X(M(7.2)), 1.2, { width: 0.8 });
    b.door(long, X(M(7.2)), -0.9, { width: 0.8 });
    b.door(kitchen, X(M(6.3)), 2.2, { width: 0.8 });
    b.door(kids, X(M(6.3)), -2, { width: 0.8 });
    b.door(wc, X(M(5.4)), -0.9, { width: 0.7, height: 2 });
    b.room(i, 'Коридор', [[7.2, -2], [5.4, -2], [5.4, 0.2], [3.2, 0.2], [3.2, 2.2], [7.2, 2.2]].map(([x, y]) => ({ x: X(M(x)), y })), 'laminate');
    b.room(i, 'Санузел', box(M(3.2), -2, M(5.4), 0.2), 'tile');
    b.room(i, 'Кухня', box(M(3.2), 2.2, M(7.2), DEEP), 'tile');
    b.room(i, 'Гостиная', box(M(7.2), 0.2, M(11), DEEP), 'laminate');
    b.room(i, 'Спальня', box(M(7.2), -DEEP, M(11), 0.2), 'laminate');
    b.room(i, 'Детская', box(M(3.2), -DEEP, M(7.2), -2), 'laminate');
    b.win(front, X(M(5.2)), DEEP, { width: 1.5, ...glass });
    b.win(back, X(M(5.2)), -DEEP, { width: 1.5, ...glass });
    b.win(back, X(M(9.1)), -DEEP, { width: 1.8, ...glass });
    put('kitchen_counter', 3.65, 3.7, 270, { w: 2.3 });
    put('fridge', 3.7, DEEP - t / 2 - 0.4, 270);
    put('dining_table', 6.1, 4.4, 90, { w: 1.2, d: 0.8 });
    put('chair', 5.3, 4.4, 270);
    put('sofa', end - 0.48, 2.4, 90);
    put('tv_stand', 7.52, 3.2, 270);
    put('rug', 9.1, 2.6, 90);
    put('bed_double', end - 1.04, -3.1, 90);
    put('wardrobe', 9.1, -0.2, 180);
    put('bed_single', 6.55, -4.7, 0);
    put('desk', 3.7, -3.4, 270);
    put('bathtub', 3.7, -0.9, 270, { w: 1.7, d: 0.75 });
    put('toilet', 4.7, -1.55, 0);
    put('ceiling_light', 9.1, 3);
  }
  // однокомнатная квартира за узлом
  const row = wall(-CORE, -2, CORE, -2, PART);
  const bathW = wall(1.6, -2, 1.6, 0.2, PART);
  const store = wall(-1, -2, -1, 0.2, PART);
  wall(0.4, -DEEP, 0.4, -2, PART);
  b.door(s.mid, X(0.2), 0.2, { width: 0.95, leaf: 'metal' });
  b.door(row, X(-0.35), -2, { width: 0.8 });
  b.door(row, X(1.02), -2, { width: 0.8 });
  b.door(bathW, X(1.6), -0.9, { width: 0.7, height: 2 });
  b.door(store, X(-1), -0.9, { width: 0.8 });
  b.room(i, 'Прихожая', box(-1, -2, 1.6, 0.2), 'laminate');
  b.room(i, 'Санузел', box(1.6, -2, CORE, 0.2), 'tile');
  b.room(i, 'Гардеробная', box(-CORE, -2, -1, 0.2), 'laminate');
  b.room(i, 'Кухня-гостиная', box(-CORE, -DEEP, 0.4, -2), 'laminate');
  b.room(i, 'Спальня', box(0.4, -DEEP, CORE, -2), 'laminate');
  b.win(back, X(-1.4), -DEEP, { width: 1.8, ...glass });
  b.win(back, X(1.8), -DEEP, { width: 1.4, ...glass });
  item('kitchen_counter', -2.75, -3.9, 270, { w: 2.4 });
  item('sofa', -0.15, -4.4, 90, { w: 1.8, d: 0.85 });
  item('bed_double', 2.05, -4.5, 90, { w: 1.6, d: 2 });
  item('toilet', 2.4, -1.5, 0);
  item('shower', 2.65, -0.35, 180, { w: 0.8, d: 0.8 });
}

/** Наружные стены этажа жилого дома: [сзади, справа, спереди, слева]. */
const shell = (b, i, half, opts) => {
  const [back, right, front, left] = b.loop(i, R(-half, -DEEP, half, DEEP), opts);
  return { back, right, front, left };
};

/** Выход на балкон у гостиных: дверь, окно рядом и сам балкон. */
function balcony(b, i, cx, front, type, t, h) {
  for (const m of [-1, 1]) {
    b.door(front, cx + m * 8.05, DEEP, { width: 0.8, height: 2.1, leaf: 'glass' });
    b.win(front, cx + m * 9.4, DEEP, { width: 1.3, height: 1.3, sill: 0.8 });
    b.item(i, type, cx + m * 9, DEEP + t / 2 + 0.6, 0, { w: 3.3, d: 1.2, ...(type === 'loggia' ? { h } : {}) });
  }
}

/** Последний этаж отдельно от типовых: выше идти некуда, лестницы на нём нет. */
function lastStorey(b, i) {
  const top = detachTopStorey(b.p, b.p.levels[i].id);
  b.p.stairs = b.p.stairs.filter((s) => s.levelId !== top.id);
  return b.p;
}

const centers = (n) => Array.from({ length: n }, (_, k) => (k - (n - 1) / 2) * HALF * 2);

/** Двор: дорога вдоль дома, дорожки к подъездам, деревья, стоянка и площадка. */
function yard(b, half, xs, { t = 0.3 } = {}) {
  const w = half * 2 + 36;
  b.site(w, 74, 0, 6);
  b.p.site.fence.enabled = false;
  const f = DEEP + t / 2;
  b.zone('asphalt', R(-half - 8, 13, half + 8, 18.5));
  for (const cx of xs) {
    b.zone('paving', R(cx - 0.9, f + 0.05, cx + 1.3, 13));
    b.out('bench', cx + 2.6, 10.6, 90);
    b.out('bush', cx - 2.6, 9.6);
    b.out('street_lamp', cx - 1.7, 11.8);
    for (const x of [-9.5, -5.5, 6, 9.5]) b.out('tree', cx + x, 10.6);
    for (const x of [-8, 0, 8]) b.out('tree', cx + x, -12.5);
  }
  const places = Math.floor((half * 2) / 2.6);
  b.zone('asphalt', R(-half, 18.5, -half + places * 2.6, 24));
  for (let k = 0; k < places; k++) {
    const x = -half + 1.3 + k * 2.6;
    b.out('parking_place', x, 21.3, 180, { elevation: 0.034 });
    if (k % 3 !== 1) b.out('car', x, 21.2, 90, { elevation: 0.03 });
  }
  b.out('playground', -half + 6, 32);
  b.out('sandbox', -half + 12, 31);
  b.out('gazebo', half - 6, 32);
  for (let x = -half + 18; x < half - 10; x += 7) b.out('tree', x, 33);
}

/** Подъезды: дверь, козырёк. */
function porches(b, i, xs, t) {
  for (const cx of xs) b.item(i, 'canopy', cx + 0.2, DEEP + t / 2 + 0.75, 0, { w: 2.6, d: 1.5, elevation: 2.35 });
}

/** Обычный жилой дом: первый этаж и типовой над ним. */
function block({ name, stairLen = 3.4, floors, sections, wall, facade, h, lift, balconyType, foundation = 0.6, color = null }) {
  const b = new B(name, { height: h, foundation });
  const typical = createLevel(1, { height: h });
  b.p.levels.push(typical);
  if (floors > 2) typical.repeat = floors - 1;
  renumberLevels(b.p);
  b.p.facade = facade;
  const xs = centers(sections);
  const half = sections * HALF;
  const t = wall.thickness;
  for (const i of [0, 1]) {
    const s = shell(b, i, half, { ...wall, color });
    for (let k = 1; k < sections; k++) b.wall(i, -half + k * HALF * 2, -DEEP, -half + k * HALF * 2, DEEP, BEAR);
    for (const cx of xs) {
      const core = section(b, i, cx, { front: s.front, ground: i === 0, lift, h, stairLen });
      flats(b, i, cx, core, { front: s.front, back: s.back, t });
      if (i) balcony(b, i, cx, s.front, balconyType, t, h);
      else for (const m of [-1, 1]) b.win(s.front, cx + m * 9.1, DEEP, { width: 1.8 });
    }
  }
  porches(b, 0, xs, t);
  b.roof(1, 'flat', 0, 0, half * 2, DEEP * 2, 0, FLAT);
  yard(b, half, xs, { t });
  return lastStorey(b, 1);
}

const panel9 = ({ floors, sections }) =>
  block({ name: `Панельная ${floors}-этажка`, floors, sections, wall: { type: 'concrete', thickness: 0.35 }, facade: 'plaster', color: '#e4dfd3', h: 2.55, lift: true, balconyType: 'loggia' });

const brick5 = ({ floors, sections }) => block({ name: `Кирпичная ${floors}-этажка`, floors, sections, wall: { type: 'brick', thickness: 0.51 }, facade: 'brick', h: 2.6, stairLen: 3.15, lift: false, balconyType: 'balcony' });

// ── Жилой комплекс: парковка, магазины, квартиры ──────────────────────────

function complex({ floors, sections }) {
  const b = new B(`Жилой комплекс, ${floors} этажей`, { foundation: 0.3 });
  const parking = createLevel(0, { name: 'Парковка', kind: 'basement', height: 2.9, slab: 0.3 });
  const shops = createLevel(1, { height: 3.2, slab: 0.3 });
  const typical = createLevel(2, { height: 2.8 });
  typical.repeat = floors - 1;
  b.p.levels = [parking, shops, typical];
  renumberLevels(b.p);
  const xs = centers(sections);
  const half = sections * HALF;
  const T = 0.35;
  const LEN = 3.4;

  // подземная парковка: места вдоль задней стены, проезд, въезд по пандусу с торца
  const u = shell(b, 0, half, { type: 'concrete', thickness: T });
  b.door(u.left, -half, -0.4, { style: 'garage_roll', width: 3.4, height: 2.3, descent: 'ramp' });
  const P = (x, y) => ({ x, y });
  const hall = [P(-half, -DEEP), P(half, -DEEP), P(half, DEEP)];
  for (const cx of [...xs].reverse()) hall.push(P(cx + CORE, DEEP), P(cx + CORE, 2.2), P(cx - CORE, 2.2), P(cx - CORE, DEEP));
  hall.push(P(-half, DEEP));
  b.room(0, 'Парковка', hall, 'concrete');
  const n = Math.floor((half * 2 - 1.2) / 2.6);
  for (let k = 0; k < n; k++) {
    const x = -((n - 1) / 2) * 2.6 + k * 2.6;
    b.item(0, 'parking_place', x, -DEEP + T / 2 + 2.4, 0, { d: 4.7 });
    if (k % 4 !== 2) b.item(0, 'car', x, -DEEP + T / 2 + 2.45, 90, { w: 4.4, color: ['#556b8a', '#8a3f3a', '#d9dce0', '#33383e'][k % 4] });
  }
  for (const cx of xs) {
    b.wall(0, cx - CORE, 2.2, cx - CORE, DEEP, BEAR);
    b.wall(0, cx + CORE, 2.2, cx + CORE, DEEP, BEAR);
    const lobby = b.wall(0, cx - CORE, 2.2, cx + 1, 2.2, BEAR);
    b.wall(0, cx - 0.6, 2.2, cx - 0.6, DEEP, BEAR);
    b.wall(0, cx + 1, 2.2, cx + 1, DEEP, BEAR);
    b.arch(lobby, cx - 1.9, 2.2, { width: 2.2, height: 2.3 });
    b.door(lobby, cx + 0.2, 2.2, { width: 0.9, leaf: 'metal' });
    b.room(0, 'Лестничная клетка', R(cx - CORE, 2.2, cx - 0.6, DEEP), 'tile');
    b.room(0, 'Техпомещение', R(cx - 0.6, 2.2, cx + 1, DEEP), 'concrete');
    b.room(0, 'Лифт', R(cx + 1, 2.2, cx + CORE, DEEP), 'tile');
    b.stair(0, 'U', cx - 1.9, 2.32 + 1.65, 180, { width: 2.3, length: 3.3 });
    b.item(0, 'lift', cx + 2.1, 3.45, 180, { w: 1.95, h: 2.9 });
    for (const x of [-7.8, 7.8]) b.item(0, 'column', cx + x, 2.6, 0, { h: 2.9, w: 0.5, d: 0.5 });
    for (const x of [-8, 0, 8]) b.item(0, 'ceiling_light', cx + x, 0.6);
  }

  // первый этаж: магазины за витражом и вестибюли подъездов
  const g = shell(b, 1, half, { type: 'curtain' });
  for (let k = 1; k < sections; k++) b.wall(1, -half + k * HALF * 2, -DEEP, -half + k * HALF * 2, DEEP, BEAR);
  for (const cx of xs) {
    const s = section(b, 1, cx, { front: g.front, ground: true, h: 3.2, stairLen: LEN });
    for (const m of [-1, 1]) {
      b.wall(1, cx + m * CORE, -DEEP, cx + m * CORE, 0.2, BEAR);
      b.room(1, m < 0 ? 'Магазин' : 'Кафе', R(cx + Math.min(m * CORE, m * HALF), -DEEP, cx + Math.max(m * CORE, m * HALF), DEEP), 'tile');
      b.door(g.front, cx + m * 7.1, DEEP, { style: 'double', width: 1.8, height: 2.4, leaf: 'glass' });
      for (const y of [-3, 0]) b.item(1, 'ceiling_light', cx + m * 7, y);
    }
    b.room(1, 'Колясочная', R(cx - CORE, -DEEP, cx + CORE, 0.2), 'tile');
    b.door(s.mid, cx + 0.2, 0.2, { width: 1 });
    for (const x of [-9.8, -7.6, -5.4]) b.item(1, 'display_cabinet', cx + x, -5.5, 0, { w: 1.6 });
    b.item(1, 'bar_counter', cx - 5, 3.4, 90);
    for (const [x, y] of [[5.4, -3.6], [8.6, -3.6], [5.4, -0.6], [8.6, -0.6]]) {
      b.item(1, 'dining_table', cx + x, y, 0, { w: 1, d: 0.8 });
      b.item(1, 'chair', cx + x, y - 0.75, 0);
      b.item(1, 'chair', cx + x, y + 0.75, 180);
    }
    b.item(1, 'bar_counter', cx + 9.8, 3, 90);
  }

  // квартиры
  const wall = { type: 'concrete', thickness: T };
  const s2 = shell(b, 2, half, wall);
  for (const w of [s2.left, s2.right]) w.color = '#8d979f';
  for (let k = 1; k < sections; k++) b.wall(2, -half + k * HALF * 2, -DEEP, -half + k * HALF * 2, DEEP, BEAR);
  const glass = { height: 1.7, sill: 0.6 };
  for (const cx of xs) {
    const core = section(b, 2, cx, { front: s2.front, h: 2.8, stairLen: LEN });
    flats(b, 2, cx, core, { front: s2.front, back: s2.back, t: T, glass });
    balcony(b, 2, cx, s2.front, 'loggia', T, 2.8);
  }
  b.roof(2, 'flat', 0, 0, half * 2, DEEP * 2, 0, FLAT);
  yard(b, half, xs, { t: T });
  b.site(half * 2 + 70, 74, -14, 6); // слева — пандус в парковку
  b.zone('asphalt', R(-half - 25, -2.4, -half - 19.5, 18.5));
  b.zone('asphalt', R(-half - 19.5, 13, -half - 8, 18.5));
  return lastStorey(b, 2);
}

// ── Торговый центр ───────────────────────────────────────────────────────

function mall() {
  const H = 4.2;
  const b = new B('Торговый центр', { height: H, foundation: 0.15 });
  const upper = createLevel(1, { height: H, repeat: 2 });
  b.p.levels.push(upper);
  renumberLevels(b.p);
  const [W, D] = [30, 18]; // половины габаритов
  const SHOPS = [
    [['Косметика', 'cosmetics'], ['Телефоны', 'tech'], ['Ювелирный', 'jewelry'], ['Аптека', 'pharmacy'], ['Кофейня', 'coffee']],
    [['Женская одежда', 'clothes'], ['Обувь', 'shoes'], ['Мужская одежда', 'clothes'], ['Игрушки', 'toys'], ['Книги', 'books']],
  ];
  /** Товар, прилавки и вывеска магазина: вход — в точке (x, y), side — куда смотрит вывеска (1 — к зрителю плана). */
  const stock = (i, [name, kind], poly, x, y, side) => {
    const keep = [{ minX: x - 1.5, maxX: x + 1.5, minY: y - 1.2, maxY: y + 1.2, pass: { x, y } }];
    for (const { type, x: px, y: py, rotation, ...opts } of furnishRoom({ poly, kind, mall: 'retail' }, keep, [], `${name}${i}`, 16)) b.item(i, type, px, py, rotation, opts);
    b.item(i, 'shop_sign', x, y + side * 0.13, side > 0 ? 0 : 180, { text: name, w: 3, elevation: 2.65 });
  };
  for (const i of [0, 1]) {
    const [back, , front, left] = b.loop(i, R(-W, -D, W, D), { type: 'curtain' });
    // задний и передний ряд магазинов, между ними — галерея
    const rowB = b.wall(i, -W, -7, W, -7, { type: 'glass', thickness: 0.06 });
    const rowF1 = b.wall(i, -W, 7, -7, 7, { type: 'glass', thickness: 0.06 });
    const rowF2 = b.wall(i, 7, 7, W, 7, { type: 'glass', thickness: 0.06 });
    for (let k = 0; k < 6; k++) {
      const x0 = -W + k * 10;
      if (k) b.wall(i, x0, -D, x0, -7, PART);
      const wc = k === 5;
      b.room(i, wc ? 'Санузлы и служебные' : SHOPS[i][k][0], R(x0, -D, x0 + 10, -7), 'tile');
      b.door(rowB, x0 + 5, -7, { style: 'double', width: 2, height: 2.4, leaf: 'glass' });
      if (wc) for (const x of [1.2, 2.6, 4, 6, 7.4, 8.8]) b.item(i, 'toilet', x0 + x, -D + 0.5);
      else stock(i, SHOPS[i][k], R(x0, -D, x0 + 10, -7), x0 + 5, -7, 1);
      if (wc) b.item(i, 'ceiling_light', x0 + 5, -12.5);
    }
    for (const [x0, name] of [[-W, 'Супермаркет'], [7, 'Бытовая техника']]) {
      b.wall(i, x0 < 0 ? -7 : 7, 7, x0 < 0 ? -7 : 7, D, PART);
      const hall = i ? (x0 < 0 ? ['Фуд-корт', 'foodcourt'] : ['Детский центр', 'kidszone']) : [name, x0 < 0 ? 'market' : 'tech'];
      b.room(i, hall[0], R(x0, 7, x0 + 23, D), 'tile');
      b.door(x0 < 0 ? rowF1 : rowF2, x0 + 11.5, 7, { style: 'double', width: 2.4, height: 2.4, leaf: 'glass' });
      stock(i, hall, R(x0, 7, x0 + 23, D), x0 + 11.5, 7, -1);
    }
    // галерея с вестибюлем: лестницы и лифты
    b.room(i, i ? 'Галерея' : 'Галерея и вход', [[-W, -7], [W, -7], [W, 7], [7, 7], [7, D], [-7, D], [-7, 7], [-W, 7]].map(([x, y]) => ({ x, y })), 'tile');
    for (const m of [-1, 1]) b.stair(i, 'U', m * 23.5, 0, m < 0 ? 270 : 90, { width: 3.6, length: 4.7 });
    b.stair(i, 'escalator', 10.6, 0, 90, { pair: true, rise: H + 0.25 });
    if (i) b.void(i, R(-18.5, -3.2, -4.5, 3.2));
    for (const x of [-1.1, 1.1]) b.item(i, 'lift', x, -0.2, 0, { w: 2, d: 2.2, h: H });
    for (const x of [-24, -8, 8, 24]) for (const y of [-5.6, 5.6]) b.item(i, 'column', x, y, 0, { w: 0.6, d: 0.6, h: H });
    for (const x of [-26, -10, 0, 10, 26]) b.item(i, 'ceiling_light', x, 3.8);
    for (const x of [-22, 22]) b.item(i, 'bench', x, 4.4);
    if (!i) {
      // островки под вторым светом
      for (const [x, text] of [[-15.5, 'Чехлы'], [-7.5, 'Сладости']]) b.item(i, 'kiosk_island', x, 0, 0, { text });
      b.item(i, 'mall_planter', -11.5, 0);
      for (const x of [-3, 3]) b.door(front, x, D, { style: 'double', width: 2.4, height: 2.6, leaf: 'glass' });
      b.door(left, -W, 0, { style: 'double', width: 2, height: 2.4, leaf: 'glass' });
      b.door(back, 25, -D, { style: 'double', width: 1.8, height: 2.4, leaf: 'metal' });
    }
  }
  b.roof(1, 'flat', 0, 0, W * 2, D * 2, 0, FLAT);
  b.item(0, 'canopy_glass', 0, D + 1.6, 0, { w: 9, d: 3, elevation: 3 });
  b.site(96, 104, 0, 16);
  b.p.site.fence.enabled = false;
  b.zone('paving', R(-W, D + 0.1, W, D + 7));
  b.zone('asphalt', R(-W - 6, D + 7, W + 6, 62));
  for (const y of [30.6, 41.6, 52.6]) {
    for (let k = 0; k < 23; k++) {
      const x = -28.6 + k * 2.6;
      b.out('parking_place', x, y, y === 41.6 ? 180 : 0, { elevation: 0.034 });
      if ((k * 7 + y) % 3 > 1.2) b.out('car', x, y, 90, { elevation: 0.03, color: ['#556b8a', '#d9dce0', '#8a3f3a', '#33383e', '#7f8c6d'][k % 5] });
    }
  }
  for (const x of [-26, -18, -10, 10, 18, 26]) {
    b.out('tree', x, 21.6);
    b.out('street_lamp', x + 3, 23.6);
  }
  const p = lastStorey(b, 1);
  p.items.push(createItem(p.levels.at(-1).id, 'atrium_roof', -11.5, 0, { w: 14.6, d: 7, h: 1.7 }));
  return p;
}

// ── Небоскрёб ────────────────────────────────────────────────────────────

/** Бизнес-центр: сам план — в businessCenter.js. */
const atriumCenter = (o) => lastStorey(businessCenter(o), 2);

function tower({ floors }) {
  const b = new B(`Небоскрёб, ${floors} этажей`, { height: 4.2, foundation: 0.15 });
  const typical = createLevel(1, { height: 3.2, slab: 0.3 });
  typical.repeat = floors - 1;
  b.p.levels[0].slab = 0.3;
  b.p.levels.push(typical);
  renumberLevels(b.p);
  const S = 15; // половина стороны
  const [CX, CY] = [6.4, 6.8]; // половины ядра
  const L = 1.6; // половина ширины лифтового холла
  for (const i of [0, 1]) {
    const [, right, front, left] = b.loop(i, R(-S, -S, S, S), { type: 'curtain', color: '#5f8aa3' });
    const h = i ? 3.2 : 4.2;
    const run = i ? 3.9 : 4.4; // марш выше — лестница длиннее
    // ядро: холл насквозь, по сторонам — лестницы, лифты и санузлы
    b.wall(i, -CX, -CY, CX, -CY, BEAR);
    b.wall(i, -CX, CY, CX, CY, BEAR);
    b.wall(i, -CX, -CY, -CX, -L, BEAR);
    b.wall(i, CX, -CY, CX, -L, BEAR);
    b.wall(i, -CX, L, -CX, CY, BEAR);
    b.wall(i, CX, L, CX, CY, BEAR);
    const P = (x, y) => ({ x, y });
    // холл заходит в ниши лифтов: перед дверями стены нет
    b.room(i, i ? 'Лифтовый холл' : 'Лифты', [P(-CX, -L), P(-2.6, -L), P(-2.6, -4), P(1.8, -4), P(1.8, -L), P(CX, -L), P(CX, L), P(2.6, L), P(2.6, 4), P(-1.8, 4), P(-1.8, L), P(-CX, L)], 'tile');
    for (const m of [-1, 1]) {
      // верх и низ ядра одинаковы, повёрнуты на 180°
      const x = (v) => m * v;
      const y = (v) => m * v;
      const stairWall = b.wall(i, x(CX), y(L), x(2.6), y(L), BEAR);
      b.wall(i, x(2.6), y(L), x(2.6), y(CY), BEAR);
      b.wall(i, x(2.6), y(4), x(-1.8), y(4), BEAR);
      const wcSide = b.wall(i, x(-1.8), y(L), x(-1.8), y(CY), BEAR);
      const wcWall = b.wall(i, x(-1.8), y(L), x(-CX), y(L), BEAR);
      b.arch(stairWall, x(4.5), y(L), { width: 2.3, height: 2.3 });
      b.door(wcWall, x(-4.1), y(L), { width: 0.9 });
      b.door(wcSide, x(-1.8), y(5.4), { width: 0.9, leaf: 'metal' });
      const box = (x0, y0, x1, y1) => R(Math.min(x(x0), x(x1)), Math.min(y(y0), y(y1)), Math.max(x(x0), x(x1)), Math.max(y(y0), y(y1)));
      b.room(i, 'Лестничная клетка', box(2.6, L, CX, CY), 'tile');
      b.room(i, 'Санузел', box(-CX, L, -1.8, CY), 'tile');
      b.room(i, 'Техпомещение', box(-1.8, 4, 2.6, CY), 'concrete');
      b.stair(i, 'U', x(4.5), y(L + 0.12 + run / 2), m > 0 ? 180 : 0, { width: 2.6, length: run });
      for (const v of [-0.65, 1.45]) b.item(i, 'lift', x(v), y(L + 1.1), m > 0 ? 180 : 0, { w: 1.9, d: 2.1, h });
      for (const v of [-5.8, -4.8, -3.8]) b.item(i, 'toilet', x(v), y(CY - 0.5), m > 0 ? 180 : 0);
    }
    // вокруг ядра — вестибюль или открытый офис с переговорными в углах
    const half = (m) => [P(m * CX, -CY), P(0, -CY), P(0, -S), P(m * S, -S), P(m * S, S), P(0, S), P(0, CY), P(m * CX, CY)];
    for (const m of [-1, 1]) b.room(i, i ? 'Офис' : 'Вестибюль', half(m), i ? 'laminate' : 'tile');
    for (const x of [-10.6, 10.6]) for (const y of [-10.6, 0, 10.6]) b.item(i, 'column', x, y, 0, { w: 0.7, d: 0.7, h });
    for (const x of [-12, -4, 4, 12]) for (const y of [-11, 11]) b.item(i, 'ceiling_light', x, y);
    b.item(i, 'ceiling_light', 0, 0);
    if (i) {
      for (const m of [-1, 1]) {
        for (let k = 0; k < 4; k++) {
          for (const v of [-13, -9]) {
            b.item(i, 'desk', v + k * 2.1 + (k > 1 ? 7 : 0), m * 13, m > 0 ? 180 : 0, { w: 1.4 });
            b.item(i, 'office_chair', v + k * 2.1 + (k > 1 ? 7 : 0), m * 12.2, m > 0 ? 0 : 180);
          }
        }
        b.item(i, 'meeting_table', m * 12.6, 5.4, 90);
        b.item(i, 'sofa', m * 8.2, -4, m > 0 ? 270 : 90);
      }
    } else {
      b.door(front, 0, S, { style: 'double', width: 2.4, height: 2.6, leaf: 'glass' });
      for (const x of [-4, 4]) b.door(front, x, S, { style: 'double', width: 2.4, height: 2.6, leaf: 'glass' });
      b.door(left, -S, 0, { style: 'double', width: 2, height: 2.4, leaf: 'glass' });
      b.door(right, S, 0, { style: 'double', width: 2, height: 2.4, leaf: 'glass' });
      b.item(0, 'bar_counter', 0, 9.6, 0, { w: 4 });
      for (const m of [-1, 1]) for (const y of [-6, 6]) b.item(0, 'sofa', m * 13.6, y, m > 0 ? 90 : 270);
    }
  }
  b.roof(1, 'flat', 0, 0, S * 2, S * 2, 0, FLAT);
  b.item(0, 'canopy_glass', 0, S + 1.6, 0, { w: 12, d: 3, elevation: 3 });
  b.site(80, 80, 0, 6);
  b.p.site.fence.enabled = false;
  b.zone('paving', R(-24, S + 0.1, 24, 34));
  b.zone('paving', R(-24, -22, -S - 0.1, S + 0.1));
  b.zone('paving', R(S + 0.1, -22, 24, S + 0.1));
  for (const x of [-20, -13, 13, 20]) {
    b.out('tree', x, 21);
    b.out('bench', x, 24, 180);
    b.out('street_lamp', x + 2.4, 28);
  }
  b.out('fountain', 0, 27, 0, { w: 4, d: 4 });
  for (const x of [-30, 30]) for (const y of [-20, -10, 0, 10]) b.out('tree', x, y);
  return lastStorey(b, 1);
}

const num = (key, label, value, min, max) => ({ key, label, value, min, max, step: 1 });

export const HIGHRISE_PRESETS = [
  { id: 'brick5', group: 'tall', name: 'Кирпичная 5-этажка', description: 'Подъезды с тремя квартирами на этаже, балконы, двор со стоянкой.', params: [num('sections', 'Подъездов', 3, 1, 6), num('floors', 'Этажей', 5, 3, 5)], build: brick5 },
  { id: 'panel9', group: 'tall', name: 'Панельная 9-этажка', description: 'Лифт и лестница в каждом подъезде, остеклённые балконы, типовой этаж.', params: [num('sections', 'Подъездов', 2, 1, 6), num('floors', 'Этажей', 9, 6, 12)], build: panel9 },
  { id: 'complex', group: 'tall', name: 'Жилой комплекс', description: 'Подземная парковка с пандусом, магазины за витражом, квартиры с лоджиями выше.', params: [num('sections', 'Подъездов', 2, 1, 4), num('floors', 'Этажей', 16, 9, 25)], build: complex },
  { id: 'mall', group: 'tall', name: 'Торговый центр', description: 'Три этажа 60×36 м: галерея со вторым светом, эскалаторы, магазины, фуд-корт, лифты, стоянка.', build: mall },
  { id: 'atrium', group: 'tall', name: 'Бизнес-центр с атриумом', description: 'Двусветный вестибюль, эскалаторы, стеклянные лифты, галереи и офисы вокруг атриума под стеклянным фонарём.', params: [num('floors', 'Этажей', 6, 4, 12)], build: atriumCenter },
  { id: 'tower', group: 'tall', name: 'Небоскрёб', description: 'Стеклянная башня: вестибюль, офисные этажи вокруг ядра с четырьмя лифтами и двумя лестницами.', params: [num('floors', 'Этажей', 40, 12, 60)], build: tower },
];
