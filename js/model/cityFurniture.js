/**
 * Обстановка помещений здания города: что стоит в комнате и где. Предметы — из каталога, расстановка — вдоль стен
 * с проверкой: двери и проходы свободны, высокое не загораживает окна, предметы не налезают друг на друга.
 * Одинаковое здание обставлено всегда одинаково. Без DOM и без three.
 */
import { distToPolygonEdges, pointInPolygon, polygonArea, polygonLabelPoint } from '../core/geometry.js';
import { inside, largestRect } from '../geometry/splitPlan.js';
import { catalogItem } from './catalog.js';
import { cityHash } from './city.js';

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
  workshop: ['Цех', 'concrete'],
  garage: ['Гараж', 'concrete'],
};

export const roomName = (kind) => KINDS[kind]?.[0] || 'Комната';
export const roomFloor = (kind) => KINDS[kind]?.[1] || 'laminate';

const WALL = 0.2; // от оси стены до мебели: половина наружной стены и зазор
const SIDES = ['y0', 'x1', 'y1', 'x0'];
const TURN = { y0: 0, x1: 90, y1: 180, x0: 270 }; // спинкой к этой стене
const EACH = 34; // предметов в одном помещении, не больше
const PER_FLOOR = 420; // и на всём этаже: у большого здания в каждой комнате — только главное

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
    const [nc, nr] = [Math.max(1, Math.floor(cols / pitch)), Math.max(1, Math.floor(rows / pitch))];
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
    r.grid(2.2, 2, () => [['gaming_desk', 0, -0.3, 180], ['office_chair', 0, 0.45, 180]], { max: 10 });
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
    r.wall('bar_counter', 'any', { front: 1 });
    r.grid(2.8, 2, () => [['bookcase_wide', 0, -0.19, 180], ['bookcase_wide', 0, 0.19, 0]], { max: 9, margin: 1.2 });
    for (let i = 0; i < 4; i++) r.wall(i % 2 ? 'fridge_double' : 'display_cabinet', 'any', { from: (i * 0.29) % 1 });
  },
  clothes(r) {
    r.wall('bar_counter', 'any', { front: 1 });
    r.grid(2.4, 2.2, (i) => [['coat_rack', 0, 0.02, 0, { elevation: 0.3 }], ...(i % 3 ? [] : [['pouf', 0.8, 0.6]])], { max: 9, margin: 1.2 });
    r.wall('mirror', 'any', { front: 1 });
    for (let i = 0; i < 4; i++) r.wall('bookcase_wide', 'any', { from: (i * 0.29) % 1 });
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
  lobby(r) {
    r.wall('hall_bench', 'any', { front: 1.1 });
    r.wall('plant', 'any', { front: 1.1 });
  },
  atrium(r) {
    for (let i = 0; i < 6; i++) r.wall(['plant', 'hall_bench'][i % 2], 'any', { from: (i * 0.29) % 1, front: 0.9 });
  },
  gallery(r) {
    FILL.atrium(r);
  },
  corridor(r) {
    // у стен и нечасто: проход остаётся свободным
    if (Math.min(r.w, r.h) < 1.9) return;
    const n = Math.min(6, Math.floor(Math.max(r.w, r.h) / 7));
    for (let i = 0; i < n; i++) r.wall(['hall_bench', 'plant', 'water_cooler'][i % 3], 'any', { from: (i * 0.37) % 1, front: 1.2 });
  },
};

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
  const r = new Room(cell, keep, glass, seed, Math.max(6, Math.min(EACH, Math.ceil(PER_FLOOR / rooms))));
  FILL[cell.kind]?.(r);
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
