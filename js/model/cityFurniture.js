/**
 * Обстановка помещений здания города: что стоит в комнате и где. Предметы — из каталога, расстановка — вдоль стен
 * с проверкой: двери и проходы свободны, высокое не загораживает окна, предметы не налезают друг на друга.
 * Одинаковое здание обставлено всегда одинаково. Без DOM и без three.
 */
import { distToPolygonEdges, pointInPolygon, polygonArea, polygonLabelPoint } from '../core/geometry.js';
import { inside, largestRect } from '../geometry/splitPlan.js';
import { catalogItem } from './catalog.js';
import { cityHash } from './city.js';
import { FOOD, ISLANDS } from './mallPlan.js';

/** Помещения: название, пол, что стоит. W — у стены, C — посередине, G — рядами. */
const KINDS = {
  lobby: ['Вестибюль', 'tile'],
  corridor: ['Коридор', 'tile'],
  atrium: ['Атриум', 'tile'],
  gallery: ['Галерея', 'tile'],
  landing: ['Лестничная площадка', 'tile'],
  stair: ['Лестничная клетка', 'tile'],
  lift: ['Лифт', 'tile'],
  hallway: ['Прихожая', 'laminate'],
  living: ['Гостиная', 'laminate'],
  bedroom: ['Спальня', 'laminate'],
  kids: ['Детская', 'laminate'],
  kitchen: ['Кухня', 'tile'],
  studio: ['Кухня-гостиная', 'laminate'],
  bath: ['Санузел', 'tile'],
  wc: ['Туалет', 'tile'],
  closet: ['Кладовая', 'tile'],
  store: ['Склад', 'concrete'],
  office: ['Кабинет', 'laminate'],
  open: ['Рабочий зал', 'laminate'],
  meeting: ['Переговорная', 'laminate'],
  hotel: ['Номер', 'laminate'],
  class: ['Класс', 'laminate'],
  lab: ['Компьютерный класс', 'laminate'],
  library: ['Библиотека', 'laminate'],
  play: ['Игровая', 'laminate'],
  nap: ['Спальня группы', 'laminate'],
  dining: ['Столовая', 'tile'],
  doctor: ['Кабинет врача', 'tile'],
  ward: ['Палата', 'tile'],
  assembly: ['Зал', 'laminate'],
  prayer: ['Молельный зал', 'laminate'],
  museum: ['Выставочный зал', 'laminate'],
  gym: ['Спортивный зал', 'laminate'],
  waiting: ['Зал ожидания', 'tile'],
  shop: ['Магазин', 'tile'],
  clothes: ['Магазин одежды', 'tile'],
  cafe: ['Кафе', 'tile'],
  shoes: ['Обувь', 'laminate'],
  kidswear: ['Детская одежда', 'laminate'],
  sportswear: ['Спорттовары', 'laminate'],
  cosmetics: ['Косметика', 'tile'],
  jewelry: ['Ювелирный', 'carpet'],
  tech: ['Электроника', 'tile'],
  toys: ['Игрушки', 'laminate'],
  homeware: ['Всё для дома', 'tile'],
  books: ['Книги', 'laminate'],
  pharmacy: ['Аптека', 'tile'],
  optics: ['Оптика', 'laminate'],
  flowers: ['Цветы', 'tile'],
  bank: ['Банк', 'tile'],
  beauty: ['Салон красоты', 'tile'],
  repair: ['Услуги', 'tile'],
  coffee: ['Кофейня', 'laminate'],
  market: ['Супермаркет', 'tile'],
  foodcourt: ['Фуд-корт', 'tile'],
  kidszone: ['Детский центр', 'carpet'],
  arcade: ['Игровые автоматы', 'carpet'],
  cinema: ['Кинотеатр', 'carpet'],
  fitness: ['Фитнес-клуб', 'laminate'],
  reception: ['Ресепшен', 'tile'],
  pantry: ['Кухня офиса', 'tile'],
  workshop: ['Цех', 'concrete'],
  garage: ['Гараж', 'concrete'],
};

export const roomName = (kind) => KINDS[kind]?.[0] || 'Комната';
export const roomFloor = (kind) => KINDS[kind]?.[1] || 'laminate';

const WALL = 0.2; // от оси стены до мебели: половина наружной стены и зазор
const SIDES = ['y0', 'x1', 'y1', 'x0'];
const TURN = { y0: 0, x1: 90, y1: 180, x0: 270 }; // спинкой к этой стене
const EACH = 34; // предметов в одном помещении, не больше
const BIG = { market: 5, foodcourt: 4, kidszone: 3, cinema: 3, reception: 2, open: 12, atrium: 2, corridor: 1.5 }; // в этих залах вещей больше
const PER_FLOOR = 420; // и на всём этаже: у большого здания в каждой комнате — только главное
const PER_MALL = 620; // в торговом центре — больше: товар на полках виден из прохода

class Room {
  /**
   * @param keep — прямоугольники, где ничего не ставим: у дверей и лестниц
   * @param glass — окна: { minX, … } полосы у стен, где нельзя высокое
   */
  constructor(cell, keep, glass, seed, limit) {
    this.poly = cell.poly;
    const r = largestRect(cell.poly);
    this.r = r && { minX: r.minX + WALL, maxX: r.maxX - WALL, minY: r.minY + WALL, maxY: r.maxY - WALL };
    this.w = this.r ? this.r.maxX - this.r.minX : 0;
    this.h = this.r ? this.r.maxY - this.r.minY : 0;
    this.used = [...keep];
    this.glass = glass;
    this.items = [];
    this.seed = seed;
    this.limit = limit;
  }

  roll(k) {
    return cityHash(`${this.seed}${k}`);
  }

  free(b, tall) {
    const hit = (u) => b.minX < u.maxX - 0.01 && b.maxX > u.minX + 0.01 && b.minY < u.maxY - 0.01 && b.maxY > u.minY + 0.01;
    return !this.used.some(hit) && !(tall && this.glass.some(hit));
  }

  put(type, x, y, rotation, opts, b) {
    this.items.push({ type, x, y, rotation: ((rotation % 360) + 360) % 360, ...opts });
    this.used.push(b);
    return true;
  }

  /** К стене side ('any' — где найдётся место); front — сколько свободного места нужно перед предметом. */
  wall(type, side = 'any', { w, d, from = 0, front = 0.5, ...opts } = {}) {
    if (!this.r || this.items.length >= this.limit) return false;
    const c = catalogItem(type);
    w ??= c.w;
    d ??= c.d;
    const tall = (opts.elevation ?? c.elevation ?? 0) + (opts.h ?? c.h) > 1.05;
    const first = Math.floor(this.roll(type) * 4);
    const list = side === 'any' ? SIDES.map((_, i) => SIDES[(i + first) % 4]) : [side];
    for (const s of list) {
      const flat = s[0] === 'y';
      const run = (flat ? this.w : this.h) - w;
      const deep = flat ? this.h : this.w;
      if (run < -0.001 || deep < d + front) continue;
      const n = Math.max(1, Math.ceil(run / 0.2));
      for (let i = 0; i <= n; i++) {
        const t = (from + i / n) % 1.0001;
        const a = (flat ? this.r.minX : this.r.minY) + run * t;
        const lo = s === 'y0' ? this.r.minY : s === 'y1' ? this.r.maxY - d : s === 'x0' ? this.r.minX : this.r.maxX - d;
        const b = flat ? { minX: a, maxX: a + w, minY: lo, maxY: lo + d } : { minX: lo, maxX: lo + d, minY: a, maxY: a + w };
        if (!this.free(b, tall)) continue;
        return this.put(type, (b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2, TURN[s], { ...opts, w, d, side: s }, b);
      }
    }
    return false;
  }

  /** Стена, у которой вход: по свободным местам у дверей. */
  doorSide() {
    if (!this.r) return null;
    const { minX, maxX, minY, maxY } = this.r;
    let best = null;
    for (const { pass } of this.used) {
      if (!pass || pass.x < minX - 0.6 || pass.x > maxX + 0.6 || pass.y < minY - 0.6 || pass.y > maxY + 0.6) continue;
      for (const [s, d] of [['y0', pass.y - minY], ['y1', maxY - pass.y], ['x0', pass.x - minX], ['x1', maxX - pass.x]]) if (!best || Math.abs(d) < best.d) best = { s, d: Math.abs(d) };
    }
    return best?.s || null;
  }

  /** Сколько поместится вдоль стен, но не больше max. */
  line(type, max, opts = {}) {
    let n = 0;
    while (n < max && this.wall(type, 'any', { front: 0.9, ...opts })) n++;
    return n;
  }

  /** Предмет перед только что поставленным у стены, на расстоянии gap от стены. */
  before(type, gap) {
    const it = this.items.at(-1);
    if (!it?.side) return false;
    const [dx, dy] = { y0: [0, 1], y1: [0, -1], x0: [1, 0], x1: [-1, 0] }[it.side];
    const c = catalogItem(type);
    const [x, y] = [it.x + dx * (gap + c.d / 2 - it.d / 2), it.y + dy * (gap + c.d / 2 - it.d / 2)];
    return this.spot(type, x, y, it.rotation);
  }

  /** Предмет в точке, если там свободно. */
  spot(type, x, y, rotation, opts = {}) {
    if (!this.r || this.items.length >= this.limit) return false;
    const c = catalogItem(type);
    const [w, d] = rotation % 180 ? [opts.d ?? c.d, opts.w ?? c.w] : [opts.w ?? c.w, opts.d ?? c.d];
    const b = { minX: x - w / 2, maxX: x + w / 2, minY: y - d / 2, maxY: y + d / 2 };
    if (b.minX < this.r.minX || b.maxX > this.r.maxX || b.minY < this.r.minY || b.maxY > this.r.maxY || !this.free(b)) return false;
    return this.put(type, x, y, rotation, opts, b);
  }

  /** Предмет в глубине комнаты: t — доля вдоль стены side, deep — метров от неё. */
  inside(side, t, deep, type, rotation, opts) {
    if (!this.r) return false;
    const { minX, maxX, minY, maxY } = this.r;
    const [x, y] = side[0] === 'y' ? [minX + this.w * t, side === 'y0' ? minY + deep : maxY - deep] : [side === 'x0' ? minX + deep : maxX - deep, minY + this.h * t];
    return this.spot(type, x, y, rotation, opts);
  }

  /** Ряды стеллажей от стены side вглубь: первые skip метров — кассы и проход. */
  aisles(side, skip, make) {
    if (!this.r) return;
    const flat = side[0] === 'y'; // ряды идут вглубь
    const [W, H] = flat ? [this.w, this.h] : [this.h, this.w];
    const rows = Math.max(1, Math.floor((W - 3) / 2.9));
    const w = Math.min(6, H - skip - 2.4); // длинный стеллаж — один предмет
    if (w < 1.6) return;
    const len = Math.floor((H - skip - 2.4 + 1.6) / (w + 1.6)); // между ними — поперечный проход
    const every = Math.max(1, Math.ceil((rows * len) / Math.max(8, this.limit - this.items.length)));
    let n = 0;
    for (let i = 0; i < rows; i++) {
      if (i % every) continue; // в огромном зале рядов меньше, зато они целые
      for (let j = 0; j < len; j++) {
        this.inside(side, (1.5 + ((W - 3) * (i + 0.5)) / rows) / W, skip + w / 2 + j * (w + 1.6), 'shop_shelf', flat ? 90 : 0, { w, ...make(n) });
      }
      n++;
    }
  }

  /** Группа посередине комнаты: [тип, dx, dy, поворот, свойства]; w × d — место под неё с проходом. */
  center(w, d, list, at = [0.5, 0.5]) {
    if (!this.r) return false;
    const turn = this.w < this.h !== w < d; // длинной стороной — вдоль комнаты
    const [W, D] = turn ? [d, w] : [w, d];
    if (this.w < W + 0.1 || this.h < D + 0.1) return false;
    const cx = this.r.minX + W / 2 + (this.w - W) * at[0];
    const cy = this.r.minY + D / 2 + (this.h - D) * at[1];
    const b = { minX: cx - W / 2, maxX: cx + W / 2, minY: cy - D / 2, maxY: cy + D / 2 };
    if (!this.free(b)) return false;
    for (const [type, dx, dy, r = 0, opts] of list) {
      this.items.push({ type, x: cx + (turn ? -dy : dx), y: cy + (turn ? dx : dy), rotation: (r + (turn ? 90 : 0)) % 360, ...opts });
    }
    this.used.push(b);
    return true;
  }

  /** Ряды одинаковых мест w × d с проходами; make(i) → предметы места. */
  grid(w, d, make, { max = 12, margin = 0.7, top = 0 } = {}) {
    if (!this.r) return 0;
    max = Math.min(max, Math.max(2, Math.ceil(this.limit / make(0).length)));
    const cols = Math.floor((this.w - margin * 2) / w);
    const rows = Math.floor((this.h - margin * 2 - top) / d);
    if (cols < 1 || rows < 1) return 0;
    const every = Math.max(1, Math.ceil((cols * rows) / max));
    const pitch = Math.sqrt(every); // большой зал — реже, но по всей площади
    const nr = Math.max(1, Math.min(rows, Math.round(rows / pitch)));
    const nc = Math.max(1, Math.min(cols, Math.floor(max / nr))); // в длинном зале рядов несколько, а не один
    let n = 0;
    for (let j = 0; j < nr; j++) {
      for (let i = 0; i < nc; i++) {
        const x = this.r.minX + margin + ((this.w - margin * 2) * (i + 0.5)) / nc;
        const y = this.r.minY + margin + top + ((this.h - margin * 2 - top) * (j + 0.5)) / nr;
        const b = { minX: x - w / 2 + 0.05, maxX: x + w / 2 - 0.05, minY: y - d / 2 + 0.05, maxY: y + d / 2 - 0.05 };
        if (n >= max || !this.free(b)) continue;
        for (const [type, dx, dy, r = 0, opts] of make(n)) this.items.push({ type, x: x + dx, y: y + dy, rotation: r, ...opts });
        this.used.push(b);
        n++;
      }
    }
    return n;
  }
}

const DESK = (i) => [['desk', 0, -0.25, 180, {}], ['chair', 0, 0.45, 180, {}], ...(i % 4 === 9 ? [['plant', 0.9, 0, 0]] : [])];
const TABLE = [['dining_table', 0, 0, 0, { w: 1.2, d: 0.8 }], ['chair', -0.3, -0.62, 0], ['chair', 0.3, -0.62, 0], ['chair', -0.3, 0.62, 180], ['chair', 0.3, 0.62, 180]];

/** Кухонный ряд вдоль одной стены. */
function cooking(r) {
  if (r.wall('kitchen_counter', 'any', { w: Math.min(2.4, Math.max(1.2, Math.max(r.w, r.h) - 1.5)) })) {
    const { side } = r.items.at(-1);
    r.wall('stove', side) || r.wall('stove');
    r.wall('fridge', side) || r.wall('fridge');
  } else {
    r.wall('kitchen_sink');
    r.wall('stove');
  }
}

function lounge(r) {
  r.wall('sofa', 'any', { from: 0.5 });
  const back = { y0: 'y1', y1: 'y0', x0: 'x1', x1: 'x0' }[r.items.at(-1)?.side] || 'any';
  r.wall('tv_stand', back, { from: 0.5 }) || r.wall('tv_stand', 'any', { w: 1.2 });
  r.center(2.2, 1.5, [['rug', 0, 0], ['coffee_table', 0, 0]]);
}

const FILL = {
  hallway(r) {
    r.wall('hall_wardrobe', 'any', { front: 0.7 }) || r.wall('coat_rack', 'any', { front: 0.7 });
    r.wall('shoe_cabinet', 'any', { front: 0.7 });
    r.wall('mirror', 'any', { front: 0.7 });
  },
  living(r) {
    lounge(r);
    r.wall('bookshelf');
    r.wall('armchair');
    r.wall('picture', 'any', { front: 0 });
    r.wall('plant');
  },
  studio(r) {
    cooking(r);
    if (Math.min(r.w, r.h) > 2.6) r.wall('sofa', 'any', { w: 1.8 });
    if (r.w * r.h > 14) r.wall('bed_double', 'any', { from: 0.9, w: 1.6, d: 2 });
    r.wall('wardrobe', 'any', { w: 1.2 });
    r.center(1.5, 2, TABLE.map(([t, x, y, a, o]) => [t, x, y, a, o]));
    r.wall('tv_wall', 'any', { front: 0 });
  },
  bedroom(r) {
    r.wall('bed_double', 'any', { from: 0.5, w: 1.6 });
    r.wall('wardrobe') || r.wall('wardrobe', 'any', { w: 1.2 });
    r.wall('nightstand', r.items[0]?.side || 'any', { front: 0.3 });
    r.wall('dresser');
    r.wall('picture', 'any', { front: 0 });
  },
  kids(r) {
    r.wall('bunk_bed') || r.wall('bed_single');
    r.wall('desk');
    r.wall('wardrobe', 'any', { w: 1.2 });
    r.wall('toy_box');
    r.center(1.9, 1.9, [['round_rug', 0, 0]]);
  },
  kitchen(r) {
    cooking(r);
    r.center(1.6, 2.1, TABLE) || r.wall('dining_table', 'any', { w: 1, d: 0.7, front: 0.3 });
  },
  bath(r) {
    r.wall('bathtub', 'any', { front: 0.6 }) || r.wall('shower', 'any', { w: 0.8, d: 0.8 });
    r.wall('toilet', 'any', { front: 0.3 });
    r.wall('washbasin', 'any', { front: 0.3 });
    r.wall('washing_machine', 'any', { front: 0.4 });
  },
  wc(r) {
    for (let i = 0; i < 3; i++) r.wall('toilet', 'y0');
    for (let i = 0; i < 3; i++) r.wall('washbasin', 'y1');
    if (r.items.length < 2) r.wall('toilet');
    r.wall('washbasin');
  },
  closet(r) {
    r.wall('box');
    r.wall('bookshelf');
  },
  store(r) {
    for (let i = 0; i < 6; i++) r.wall(i % 2 ? 'box' : 'bookcase_wide', 'any', { from: (i * 0.23) % 1 });
    r.grid(2.8, 1.8, () => [['bookcase_wide', 0, -0.2, 0], ['box', 0.2, 0.4, 180]], { max: 6, margin: 1.2 });
  },
  office(r) {
    r.wall('gaming_desk', 'any', { from: 0.5, front: 0.9 });
    seatAtDesk(r);
    r.wall('file_cabinet');
    r.wall('gaming_desk', 'any', { from: 0.2, front: 0.9 }) && seatAtDesk(r);
    r.wall('bookshelf');
    r.wall('plant');
    r.wall('picture', 'any', { front: 0 });
  },
  open(r) {
    r.grid(2.2, 2, () => [['gaming_desk', 0, -0.3, 180], ['office_chair', 0, 0.45, 180]], { max: 40 });
    r.wall('printer_stand');
    r.wall('water_cooler');
    r.wall('file_cabinet');
  },
  meeting(r) {
    r.center(3.4, 2.6, [['meeting_table', 0, 0], ...[-0.85, 0, 0.85].flatMap((x) => [['office_chair', x, -0.9, 0], ['office_chair', x, 0.9, 180]])]);
    r.wall('whiteboard', 'any', { front: 0 });
    r.wall('water_cooler');
    r.wall('plant');
  },
  hotel(r) {
    r.wall('bed_double', 'any', { from: 0.5 });
    r.wall('nightstand', r.items[0]?.side || 'any', { front: 0.3 });
    r.wall('wardrobe', 'any', { w: 1.2 });
    r.wall('tv_stand', 'any', { w: 1.4 });
    r.wall('armchair');
    r.wall('picture', 'any', { front: 0 });
  },
  class(r) {
    r.wall('whiteboard', 'y0', { from: 0.5, front: 0 });
    r.grid(1.9, 1.5, DESK, { max: 12, top: 1.6 });
    r.wall('bookshelf');
  },
  lab(r) {
    r.wall('whiteboard', 'y0', { from: 0.5, front: 0 });
    r.grid(2.1, 1.7, () => [['gaming_desk', 0, -0.25, 180, { w: 1.4 }], ['office_chair', 0, 0.45, 180]], { max: 10, top: 1.4 });
  },
  library(r) {
    for (let i = 0; i < 5; i++) r.wall('bookcase_wide', 'any', { from: (i * 0.27) % 1 });
    r.grid(2.4, 2.2, () => TABLE, { max: 4, margin: 1.2 });
    r.wall('armchair');
  },
  play(r) {
    r.wall('toy_box');
    r.wall('bookshelf');
    r.grid(2.4, 2.2, (i) => (i % 2 ? [['round_rug', 0, 0]] : [['kids_table', 0, 0]]), { max: 6 });
    r.wall('toy_box');
    r.wall('piano');
  },
  nap(r) {
    r.grid(1.4, 2.5, () => [['bed_single', 0, 0, 0, { w: 0.7, d: 1.5, h: 0.4 }]], { max: 12, margin: 0.4 });
    r.wall('wardrobe');
  },
  dining(r) {
    r.wall('bar_counter');
    r.grid(2, 2.3, () => TABLE, { max: 6 });
  },
  doctor(r) {
    r.wall('gaming_desk', 'any', { from: 0.5, front: 0.9 });
    seatAtDesk(r);
    r.wall('bed_single', 'any', { w: 0.7, d: 1.9 });
    r.wall('file_cabinet');
    r.wall('washbasin');
  },
  ward(r) {
    for (let i = 0; i < 4; i++) if (r.wall('bed_single')) r.wall('nightstand', r.items.at(-1).side, { front: 0.3 });
    r.wall('washbasin');
  },
  assembly(r) {
    // ряды кресел лицом к сцене у дальней стены
    r.wall('projector_screen', 'y1', { from: 0.5, w: Math.min(6, r.w * 0.5), h: Math.min(3, Math.max(1.2, r.w * 0.2)), front: 0 });
    r.wall('piano', 'y1', { from: 0.1 });
    r.grid(2.2, 1.3, () => [-0.75, -0.25, 0.25, 0.75].map((x) => ['chair', x, 0, 0]), { max: 26, margin: 1.4 });
  },
  prayer(r) {
    r.grid(2.4, 1.9, () => [['rug', 0, 0]], { max: 24, margin: 1.2 });
    r.wall('bookcase_wide');
    r.wall('bookcase_wide');
  },
  museum(r) {
    for (let i = 0; i < 8; i++) r.wall(i % 2 ? 'picture' : 'display_cabinet', 'any', { from: (i * 0.31) % 1, front: 1 });
    r.grid(2.8, 2.6, (i) => [i % 3 ? ['display_cabinet', 0, 0, 0] : ['floor_vase', 0, 0, 0]], { max: 6, margin: 1.4 });
    r.center(1.5, 0.6, [['blanket_box', 0, 0]]);
  },
  gym(r) {
    r.grid(3, 3, (i) => [[['treadmill', 0, 0], ['weight_bench', 0, 0], ['elliptical', 0, 0], ['exercise_bike', 0, 0], ['ping_pong', 0, 0]][i % 5]], { max: 10, margin: 1.2 });
    r.wall('wall_bars', 'any', { front: 1 });
    r.wall('dumbbell_rack');
  },
  waiting(r) {
    r.grid(2.6, 2.4, () => [[-0.75], [-0.25], [0.25], [0.75]].flatMap(([x]) => [['chair', x, -0.3, 180], ['chair', x, 0.3, 0]]), { max: 8, margin: 1.4 });
    r.wall('bar_counter');
    r.wall('water_cooler');
    r.wall('plant');
  },
  shop(r) {
    r.wall('checkout', 'any', { front: 1 });
    r.grid(3, 2.3, () => [['shop_shelf', 0, 0, 0, { goods: 'grocery' }]], { max: 9, margin: 1.2 });
    r.line('fridge_wall', 2);
    r.line('shop_wall', 6, { goods: 'grocery' });
  },
  clothes(r) {
    boutique(r, 'clothes', () => ['clothes_rail', 0, 0]);
  },
  kidswear(r) {
    boutique(r, 'clothes', (i) => (i % 4 === 3 ? ['shop_shelf', 0, 0, 0, { goods: 'toys', w: 1.6 }] : ['clothes_rail', 0, 0, 0, { h: 1.2 }]));
  },
  sportswear(r) {
    boutique(r, 'shoes', (i) => [['clothes_rail', 0, 0], ['shop_shelf', 0, 0, 0, { goods: 'shoes', w: 1.6 }]][i % 2]);
  },
  shoes(r) {
    boutique(r, 'shoes', (i) => (i % 2 ? ['pouf', 0, 0] : ['shop_shelf', 0, 0, 0, { goods: 'shoes', w: 1.6, h: 1.2 }]));
  },
  cosmetics(r) {
    trade(r, 'cosmetics');
  },
  toys(r) {
    trade(r, 'toys');
  },
  homeware(r) {
    trade(r, 'home');
  },
  books(r) {
    trade(r, 'books');
  },
  pharmacy(r) {
    counter(r, 'drugs');
    r.grid(3, 2.4, () => [['shop_shelf', 0, 0, 0, { goods: 'drugs', w: 1.6 }]], { max: 3, margin: 1.6 });
  },
  optics(r) {
    counter(r, 'cosmetics');
    r.grid(2.6, 2.4, () => [['display_counter', 0, 0]], { max: 4, margin: 1.4 });
  },
  jewelry(r) {
    counter(r, 'cosmetics');
    r.grid(2.8, 2, () => [['display_counter', 0, 0]], { max: 8, margin: 1.3 });
  },
  tech(r) {
    counter(r, 'tech');
    r.grid(3, 2.3, (i) => [i % 3 ? ['display_counter', 0, 0, 0, { w: 2 }] : ['shop_shelf', 0, 0, 0, { goods: 'tech', h: 1.3 }]], { max: 9, margin: 1.3 });
  },
  flowers(r) {
    r.wall('display_counter', 'any', { front: 1.1 });
    for (let i = 0; i < 9; i++) r.wall(i % 3 ? 'plant' : 'floor_vase', 'any', { from: (i * 0.21) % 1 });
    r.grid(2.2, 2, () => [['plant', -0.4, 0], ['floor_vase', 0.3, 0.1]], { max: 5, margin: 1.2 });
  },
  bank(r) {
    r.wall('atm', 'any', { from: 0.1 }) && r.wall('atm', r.items.at(-1).side, { from: 0.1 });
    for (let i = 0; i < 4; i++) r.wall('gaming_desk', 'any', { from: 0.4 + i * 0.15, front: 1.4 }) && seatAtDesk(r);
    r.grid(2.6, 2.2, () => [-0.75, -0.25, 0.25, 0.75].map((x) => ['chair', x, 0, 0]), { max: 2, margin: 1.6 });
    r.wall('plant');
  },
  beauty(r) {
    for (let i = 0; i < 6; i++) r.wall('mirror', 'any', { from: (i * 0.23) % 1, front: 1.3 }) && r.before('office_chair', 0.7);
    r.wall('washbasin');
    r.wall('reception_desk', 'any', { front: 1.1, w: 1.8 });
    r.wall('shop_wall', 'any', { goods: 'cosmetics' });
    r.wall('sofa', 'any', { w: 1.8 });
  },
  repair(r) {
    counter(r, 'tech');
    r.wall('desk', 'any', { front: 0.9 }) && seatAtDesk(r);
    r.wall('file_cabinet');
    r.wall('chair');
    r.wall('chair');
  },
  market(r) {
    // от входа: кассы, ряды стеллажей, по стенам — холодильники; овощи — у дальней стены
    const near = r.doorSide() || 'y0';
    const along = near[0] === 'y';
    const n = Math.min(6, Math.floor((along ? r.w : r.h) / 5));
    for (let i = 0; i < n; i++) r.inside(near, (i + 0.5) / n, 3.1, 'checkout', along ? 90 : 0);
    r.wall('cart_row', near, { front: 1 });
    r.wall('cart_row', near, { front: 1, from: 0.6 });
    r.line('fridge_wall', 7, { front: 1.6, w: 5 });
    for (let i = 0; i < 4; i++) r.wall('produce_stand', OPPOSITE[near], { from: (i * 0.25) % 1, front: 1.5 });
    r.aisles(near, 4.8, (i) => ({ goods: ['grocery', 'grocery', 'home', 'grocery', 'cosmetics'][i % 5] }));
  },
  foodcourt(r, cell) {
    const names = [...(cell.food || []), ...FOOD];
    let k = 0;
    const near = r.doorSide();
    for (const side of SIDES) {
      if (side === near) continue;
      for (let i = 0; i < 4 && k < 9; i++) if (r.wall('food_counter', side, { from: (i * 0.26) % 1, front: 1.8, text: names[k % names.length] })) k++;
    }
    r.grid(2.5, 2.8, () => [['food_table', 0, 0]], { max: 56, margin: 1.6 });
    r.wall('plant');
  },
  kidszone(r) {
    r.wall('reception_desk', r.doorSide() || 'any', { front: 1.2 });
    for (let i = 0; i < 2; i++) r.wall('play_maze', 'any', { from: i * 0.5, front: 1.4 });
    r.wall('trampoline_park', 'any', { front: 1.2 });
    r.wall('ball_pit', 'any', { front: 1.2 });
    r.grid(3.8, 3.8, (i) => [[['ball_pit', 0, 0]], [['trampoline_park', 0, 0]], [['kids_table', 0, 0], ['round_rug', 0, 0]], [['play_maze', 0, 0, 0, { w: 3.4, d: 2.8 }]]][i % 4], { max: 18, margin: 1.4 });
    for (let i = 0; i < 6; i++) r.wall('arcade_machine', 'any', { from: (i * 0.09) % 1, front: 1.1 });
    r.wall('toy_box');
    r.wall('sofa');
  },
  arcade(r) {
    r.line('arcade_machine', 12, { front: 1.1 });
    r.grid(2.4, 2.8, () => [['arcade_machine', -0.45, 0], ['arcade_machine', 0.45, 0]], { max: 6, margin: 1.4 });
  },
  cinema(r) {
    // экран напротив входа, ряды кресел лицом к нему
    const back = OPPOSITE[r.doorSide()] || 'y1';
    const W = back[0] === 'y' ? r.w : r.h;
    r.wall('projector_screen', back, { from: 0.5, w: Math.min(9, W * 0.7), h: Math.min(3.6, W * 0.3), front: 3, elevation: 0.9 });
    r.grid(...(back[0] === 'y' ? [2.7, 1.5] : [1.5, 2.7]), () => [['cinema_seats', 0, 0, (TURN[back] + 180) % 360]], { max: 30, margin: 1.7 });
    r.wall('food_counter', 'any', { text: 'Попкорн', front: 1.5 });
  },
  fitness(r) {
    r.wall('reception_desk', r.doorSide() || 'any', { front: 1.1 });
    FILL.gym(r);
    r.wall('mirror', 'any', { front: 1 });
  },
  reception(r) {
    r.wall('reception_desk', OPPOSITE[r.doorSide()] || 'any', { from: 0.5, front: 1.4 }) || r.wall('reception_desk', 'any', { front: 1.1, w: 1.8 });
    r.wall('sofa', 'any', { front: 0.9 });
    r.grid(3, 2.6, () => [['armchair', -0.95, 0, 270], ['coffee_table', 0, 0], ['armchair', 0.95, 0, 90]], { max: 3, margin: 0.9 });
    r.wall('atm');
    r.wall('water_cooler');
    for (let i = 0; i < 3; i++) r.wall('plant', 'any', { from: i * 0.3 });
  },
  pantry(r) {
    cooking(r);
    r.grid(2, 2.3, () => TABLE, { max: 4, margin: 0.8 });
    r.wall('water_cooler');
  },
  coffee(r) {
    r.wall('food_counter', 'any', { front: 1.4, text: 'Кофе' }) || r.wall('bar_counter', 'any', { front: 1.2 });
    r.wall('sofa', 'any', { w: 1.8 });
    r.grid(1.9, 1.9, (i) => [['coffee_table', 0, 0, 0, { w: 0.7, d: 0.7, h: 0.72 }], ['chair', 0, -0.62, 0], ['chair', 0, 0.62, 180], ...(i % 3 ? [] : [['chair', 0.62, 0, 90]])], { max: 8, margin: 0.9 });
    r.wall('plant');
  },
  cafe(r) {
    r.wall('bar_counter', 'any', { front: 1.4, w: 2.4 });
    r.wall('fridge_double');
    r.grid(2, 2.3, () => TABLE, { max: 8, margin: 0.9 });
    r.wall('plant');
  },
  workshop(r) {
    for (let i = 0; i < 6; i++) r.wall(i % 2 ? 'box' : 'bookcase_wide', 'any', { from: (i * 0.27) % 1 });
    r.grid(5, 4, (i) => [['kitchen_counter', 0, 0, 0, { w: 2.4, d: 1, color: '#7f8a90' }], ['box', 1.8, 0.2], ...(i % 2 ? [['box', -1.8, -0.2]] : [])], { max: 9, margin: 1.6 });
  },
  garage(r) {
    r.center(2.2, 4.8, [['car', 0, 0, 90]], [0.5, 1]);
    r.wall('bookshelf');
    r.wall('box');
  },
  lobby(r, cell) {
    if (cell.mall === 'office') r.wall('atm', 'any', { front: 1.1 });
    r.wall('hall_bench', 'any', { front: 1.1 });
    r.wall('plant', 'any', { front: 1.1 });
  },
  atrium(r, cell) {
    if (cell.kind === 'atrium' && cell.mall === 'retail') {
      islands(r, 4.6, 4.2, 6);
      r.wall('atm', 'any', { front: 1.1 });
    }
    if (cell.kind === 'atrium' && cell.mall === 'office') {
      // вестибюль бизнес-центра: ресепшен, турникеты к лифтам, диваны для посетителей
      r.wall('reception_desk', 'any', { from: 0.5, front: 1.6 });
      r.center(4.6, 1.4, [-1.5, -0.5, 0.5, 1.5].map((x) => ['turnstile', x, 0]), [0.5, 0.75]);
      r.grid(4.2, 3.4, (i) => (i % 2 ? [['mall_planter', 0, 0]] : [['sofa', 0, -0.95, 0], ['coffee_table', 0, 0.1], ['armchair', 0, 1.1, 180]]), { max: 5, margin: 1 });
    }
    for (let i = 0; i < 6; i++) r.wall(['plant', 'hall_bench'][i % 2], 'any', { from: (i * 0.29) % 1, front: 0.9 });
  },
  gallery(r, cell) {
    FILL.atrium(r, cell);
  },
  corridor(r, cell) {
    // в торговом центре посреди широкого прохода — островки
    if (cell.mall === 'retail' && Math.min(r.w, r.h) > 3.8) {
      const flat = r.w > r.h;
      const n = Math.min(7, Math.floor(Math.max(r.w, r.h) / 7));
      for (let i = 0; i < n; i++) r.inside(flat ? 'y0' : 'x0', (i + 0.5) / n, Math.min(r.w, r.h) / 2, ...island(r, i, flat));
    }
    // у стен и нечасто: проход остаётся свободным
    if (Math.min(r.w, r.h) < 1.9) return;
    const n = Math.min(6, Math.floor(Math.max(r.w, r.h) / 7));
    for (let i = 0; i < n; i++) r.wall(['hall_bench', 'plant', 'water_cooler'][i % 3], 'any', { from: (i * 0.37) % 1, front: 1.2 });
  },
};

const OPPOSITE = { y0: 'y1', y1: 'y0', x0: 'x1', x1: 'x0' };

/** Магазин одежды и обуви: вешала и стеллажи посередине, полки по стенам, примерочные, касса, манекены у входа. */
function boutique(r, goods, middle) {
  const back = OPPOSITE[r.doorSide()] || 'any';
  for (let i = 0; i < 3; i++) r.wall('fitting_room', back, { from: i * 0.02, front: 1 });
  r.wall('display_counter', 'any', { front: 1, from: 0.7 });
  r.wall('mannequin', r.doorSide() || 'any', { front: 0.8 });
  r.wall('mannequin', r.doorSide() || 'any', { front: 0.8, from: 0.8 });
  r.grid(2.5, 2.1, (i) => [middle(i)], { max: 10, margin: 1.3 });
  r.line('shop_wall', 8, { goods });
  r.wall('mirror', 'any', { front: 0.8 });
}

/** Магазин товаров на полках. */
function trade(r, goods) {
  r.wall('checkout', r.doorSide() || 'any', { front: 1, w: 1.8 }) || r.wall('display_counter', 'any', { front: 1 });
  r.grid(3, 2.3, () => [['shop_shelf', 0, 0, 0, { goods }]], { max: 9, margin: 1.3 });
  r.line('shop_wall', 8, { goods });
}

/** Торговля через прилавок: за ним — полки. */
function counter(r, goods) {
  const back = OPPOSITE[r.doorSide()] || 'any';
  r.wall('shop_wall', back, { goods, front: 2.4 });
  if (r.items.length) r.before('display_counter', 1.25);
  r.line('shop_wall', 6, { goods });
}

/** Торговые островки w × d с проходом вокруг. */
function islands(r, w, d, max, margin = 0.4) {
  r.grid(w, d, (i) => {
    const [type, turn, opts] = island(r, i, r.w >= r.h);
    return [[type, 0, 0, turn, opts]];
  }, { max, margin });
}

/** Островок вдоль прохода, каждый четвёртый — клумба со скамьёй. @returns [тип, поворот, свойства] */
function island(r, i, flat) {
  if (i % 4 === 3) return ['mall_planter', 0, { w: 1.4, d: 1.4 }];
  return ['kiosk_island', flat ? 0 : 90, { text: ISLANDS[(Math.floor(r.roll('i') * ISLANDS.length) + i) % ISLANDS.length], w: 2.2, d: 1.4 }];
}

/** Кресло к только что поставленному столу. */
function seatAtDesk(r) {
  const it = r.items.at(-1);
  if (!it?.side || !/desk/.test(it.type)) return;
  const [dx, dy] = { y0: [0, 1], y1: [0, -1], x0: [1, 0], x1: [-1, 0] }[it.side];
  const k = it.d / 2 + 0.3;
  const [x, y] = [it.x + dx * k, it.y + dy * k];
  const b = { minX: x - 0.3, maxX: x + 0.3, minY: y - 0.3, maxY: y + 0.3 };
  if (r.free(b)) r.put('office_chair', x, y, it.rotation + 180, {}, b);
}

const CELL = 0.15; // м: клетка, по которой проверяется проход
const BODY = 0.3; // м: полширины идущего и запас

/**
 * Убрать предметы, которые перегородили путь от двери к двери или отрезали большую часть комнаты.
 * Предметы ставятся по одному: мешающий пропускается, остальные остаются.
 */
function keepPassable(cell, items, keep) {
  const r = largestRect(cell.poly);
  if (!r) return items;
  const xs = cell.poly.map((p) => p.x);
  const ys = cell.poly.map((p) => p.y);
  const [x0, y0] = [Math.min(...xs), Math.min(...ys)];
  const size = Math.max(CELL, Math.sqrt(polygonArea(cell.poly) / 6000)); // в большом зале — клетка крупнее
  const [nx, ny] = [Math.ceil((Math.max(...xs) - x0) / size), Math.ceil((Math.max(...ys) - y0) / size)];
  const free = new Uint8Array(nx * ny);
  let total = 0;
  const [x1, y1] = [Math.max(...xs), Math.max(...ys)];
  const plain = polygonArea(cell.poly) > (x1 - x0) * (y1 - y0) * 0.995; // прямая комната — считать просто
  const open = (p) => (plain ? Math.min(p.x - x0, x1 - p.x, p.y - y0, y1 - p.y) > 0.34 : pointInPolygon(p, cell.poly) && distToPolygonEdges(p, cell.poly) > 0.34);
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const p = { x: x0 + (i + 0.5) * size, y: y0 + (j + 0.5) * size };
      if (open(p)) total += free[j * nx + i] = 1;
    }
  }
  if (!total) return items;
  // место у каждой двери — ближайшая свободная клетка
  const doors = keep.filter((k) => k.pass && (pointInPolygon(k.pass, cell.poly) || distToPolygonEdges(k.pass, cell.poly) < 0.2)).map(({ pass }) => {
    let best = null;
    for (let c = 0; c < free.length; c++) {
      if (!free[c]) continue;
      const [dx, dy] = [x0 + ((c % nx) + 0.5) * size - pass.x, y0 + (((c / nx) | 0) + 0.5) * size - pass.y];
      const d = dx * dx + dy * dy;
      if (!best || d < best.d) best = { d, c };
    }
    return best.c;
  });
  if (!doors.length) return items;
  const reach = () => {
    const seen = new Uint8Array(free.length);
    const queue = [doors[0]];
    seen[doors[0]] = 1;
    let n = 0;
    while (queue.length) {
      const c = queue.pop();
      n++;
      const i = c % nx;
      for (const k of [i > 0 ? c - 1 : -1, i < nx - 1 ? c + 1 : -1, c - nx, c + nx]) {
        if (k < 0 || k >= free.length || seen[k] || !free[k]) continue;
        seen[k] = 1;
        queue.push(k);
      }
    }
    return doors.every((d) => seen[d]) ? n : 0;
  };
  const start = reach();
  return items.filter((it) => {
    const c = catalogItem(it.type);
    if ((it.elevation ?? c.elevation ?? 0) > 1.6 || (it.h ?? c.h) < 0.1) return true; // над головой или ковёр
    const [w, d] = [(it.w ?? c.w) / 2 + BODY, (it.d ?? c.d) / 2 + BODY];
    const [hx, hy] = it.rotation % 180 ? [d, w] : [w, d];
    const taken = [];
    for (let j = Math.max(0, Math.floor((it.y - hy - y0) / size)); j < Math.min(ny, Math.ceil((it.y + hy - y0) / size)); j++) {
      for (let i = Math.max(0, Math.floor((it.x - hx - x0) / size)); i < Math.min(nx, Math.ceil((it.x + hx - x0) / size)); i++) if (free[j * nx + i]) taken.push(j * nx + i);
    }
    for (const k of taken) free[k] = 0;
    // место у двери занимать нельзя, и половина свободного пола должна остаться доступной
    if (start && !doors.some((k) => !free[k]) && reach() > start * 0.3) return true;
    for (const k of taken) free[k] = 1;
    return false;
  });
}

/**
 * Мебель помещения.
 * @param rooms — сколько помещений на этаже: от этого зависит, сколько предметов в каждом
 * @param cell { poly, kind }; keep, glass — прямоугольники { minX, maxX, minY, maxY }; seed — строка: своё у каждого дома
 * @returns [{ type, x, y, rotation, w?, d?, … }]
 */
export function furnishRoom(cell, keep, glass, seed, rooms = 1) {
  if (cell.kind === 'stair' || cell.kind === 'lift') return [];
  const r = new Room(cell, keep, glass, seed, Math.max(6, Math.min(EACH, Math.ceil((cell.mall === 'retail' ? PER_MALL : PER_FLOOR) / rooms))) * (BIG[cell.kind] || 1));
  FILL[cell.kind]?.(r, cell);
  const out = keepPassable(cell, r.items, keep).map(({ side, ...it }) => it); // eslint-disable-line no-unused-vars
  // свет: один в комнате, в большом зале — несколько
  const A = polygonArea(cell.poly);
  if (cell.lights) out.push(...cell.lights.map((p) => ({ type: 'ceiling_light', ...p, rotation: 0 }))); // над проёмом потолка нет
  else if (A > 90 && r.r) {
    const [nx, ny] = [Math.min(3, Math.max(1, Math.round(r.w / 8))), Math.min(3, Math.max(1, Math.round(r.h / 8)))];
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) out.push({ type: 'ceiling_light', x: r.r.minX + (r.w * (i + 0.5)) / nx, y: r.r.minY + (r.h * (j + 0.5)) / ny, rotation: 0 });
  } else if (A > 1.5) {
    const p = r.r && r.w > 0 && r.h > 0 ? { x: (r.r.minX + r.r.maxX) / 2, y: (r.r.minY + r.r.maxY) / 2 } : polygonLabelPoint(cell.poly);
    if (inside(cell.poly, p.x - 0.3, p.y - 0.3, p.x + 0.3, p.y + 0.3)) out.push({ type: 'ceiling_light', ...p, rotation: 0 });
  }
  return out;
}
