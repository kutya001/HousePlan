/**
 * Планировка этажа здания города: контур режется прямыми на комнаты, коридоры и лестничный узел.
 * Настоящих планов карта не знает — раскладка обычная для такого здания. Одна и та же на всех этажах:
 * лестница и лифт стоят друг над другом. План — в осях стены со входом: x — вдоль неё, y — вглубь дома.
 * Без DOM и без three.
 */
import { bboxOf, distToPolygonEdges, pointInPolygon, polygonArea } from '../core/geometry.js';
import { inside, splitPolygon } from '../geometry/splitPlan.js';
import { escalatorLength } from '../geometry/escalator.js';
import { stepCount } from '../geometry/stairGeometry.js';
import { nameShops } from './mallPlan.js';

const HALL = 2; // глубина холла за лестницей
const PASS = 1.9; // проход от входа к холлу
const WIDE = 5.6; // и он же в большом торговом или деловом центре
const STAIR = 2.6; // ширина лестничной клетки
const LIFT = 2.1;
const LIFT_FROM = 6; // этажей: с такой высоты в доме есть лифт
export const DOOR_GAP = 1; // м: общая стена комнат не короче — иначе двери в ней не поместиться

/** Чем занято здание: размер комнат, ширина коридора и что в комнатах. Глубже deep — ещё один коридор. */
const USES = {
  flats: { cw: 2 },
  house: { cw: 1.8 },
  office: { cw: 2, room: 5.8, deep: 8.5, kinds: ['office', 'office', 'meeting', 'office', 'open'] },
  hotel: { cw: 1.9, room: 4, deep: 8, kinds: ['hotel'] },
  school: { cw: 3, room: 8, deep: 8, kinds: ['class', 'class', 'class', 'lab', 'library'] },
  kindergarten: { cw: 2.4, room: 7, deep: 9, kinds: ['play', 'nap', 'play', 'dining'] },
  clinic: { cw: 2.4, room: 4.5, deep: 7, kinds: ['doctor', 'ward', 'ward', 'doctor'] },
  public: { cw: 2.6, room: 7, deep: 9, kinds: ['office', 'meeting', 'library', 'assembly', 'office'] },
  museum: { cw: 3, room: 12, deep: 14, kinds: ['museum'] },
  theatre: { cw: 4, room: 60, deep: 60, kinds: ['assembly'] },
  prayer: { cw: 3, room: 60, deep: 60, kinds: ['prayer'] },
  sport: { cw: 3, room: 16, deep: 20, kinds: ['gym'] },
  station: { cw: 3, room: 30, deep: 30, kinds: ['waiting'] },
  retail: { cw: 4.6, room: 8, deep: 12, kinds: ['shop', 'clothes', 'shop', 'cafe', 'shop'] },
  store: { open: 'shop', back: true },
  industrial: { cw: 2.4, room: 12, deep: 16, kinds: ['workshop', 'store'] },
  hangar: { open: 'workshop', back: true },
  garage: { open: 'garage' },
  shed: { open: 'store' },
};

const BY_NAME = [
  [/мечет|собор|церк|храм|mosque|church|cathedral/i, 'prayer'],
  [/театр|филармон|цирк|кино|cinema|theatre|theater|концерт/i, 'theatre'],
  [/музе|museum|галере/i, 'museum'],
  [/гостиниц|отель|hotel|hyatt|hostel|хостел/i, 'hotel'],
  [/больниц|поликлин|клиник|госпитал|медцентр|hospital|clinic|цсм/i, 'clinic'],
  [/стадион|спорт|фитнес|бассейн|манеж|арена|arena|gym/i, 'sport'],
  [/вокзал|аэропорт|airport/i, 'station'],
  [/библиотек/i, 'public'],
];

const MALL_AREA = 1800; // м²: одноэтажный магазин больше — уже торговые ряды с проходами

/** Чем занято здание: по названию, а без него — по виду, площади и этажам. */
export function buildingUse(b) {
  const named = b.name && !['apartments', 'house', 'garage', 'shed'].includes(b.kind) && BY_NAME.find(([re]) => re.test(b.name));
  if (named) return named[1];
  if (b.kind === 'apartments') return b.floors < 2 ? 'house' : 'flats';
  if (b.kind === 'retail') return (b.floors > 1 ? b.area > 260 : b.area > MALL_AREA) ? 'retail' : 'store';
  if (b.kind === 'industrial') return b.floors > 1 ? 'industrial' : 'hangar';
  if (b.kind === 'house' || (['office', 'public', 'kindergarten', 'school'].includes(b.kind) && b.area < 110)) return 'house';
  return USES[b.kind] ? b.kind : 'house';
}

const box = (p) => {
  const bb = bboxOf(p);
  return { ...bb, w: bb.maxX - bb.minX, h: bb.maxY - bb.minY };
};

/** В больших торговых и деловых центрах за холлом — атриум: вместо коридора галереи вокруг второго света. */
const ATRIUM_AREA = 1100; // м² пятна здания
const ATRIUM_USES = { retail: true, office: true };
const GALLERY = 2.4; // ширина галереи вдоль проёма
const END = 2.1; // место у площадок эскалатора

/**
 * Атриум за коридором: эскалаторы (в торговом центре) и стеклянные лифты у дальнего края проёма.
 * @param list — куски этажа за коридором; H — его дальний край
 * @returns {Array} куски, которые остались под комнаты
 */
function atrium(L, out, list, s, H, { use, floorH }) {
  const main = list.toSorted((a, b) => polygonArea(b) - polygonArea(a))[0];
  if (!main) return list;
  const bb = box(main);
  const shop = use === 'retail';
  const run = shop ? escalatorLength('escalator', floorH) : 11.6;
  const w = shop ? run + END * 2 : 15;
  const hole = shop ? 7.6 : 6.6; // проём поперёк
  const d = hole + GALLERY * 2;
  const mid = (bb.minX + bb.maxX) / 2;
  // ровно напротив входа, а если там стена — посередине
  const c = [s, mid, (s + mid) / 2].find((x) => inside(main, x - w / 2 - 0.1, H, x + w / 2 + 0.1, H + d + 0.3));
  if (c == null) return list;
  // узкие остатки у стен комнатами не станут — отдаём их галерее
  const x0 = c - w / 2 - bb.minX < 4 ? -Infinity : c - w / 2;
  const x1 = bb.maxX - c - w / 2 < 4 ? Infinity : c + w / 2;
  const y1 = bb.maxY - H - d < 4 ? Infinity : H + d;
  const across = band([main], 'x', x0, x1);
  const deep = band(across.mid, 'y', -Infinity, y1);
  const hx = shop ? run / 2 - 1.2 : run / 2;
  const v = { minX: c - hx, maxX: c + hx, minY: H + GALLERY, maxY: H + GALLERY + hole };
  // в коридор — почти во всю ширину
  out.arches.push({ x: c, y: H, axis: 'y', width: w - 1.2 });
  out.voids.push([{ x: v.minX, y: v.minY }, { x: v.maxX, y: v.minY }, { x: v.maxX, y: v.maxY }, { x: v.minX, y: v.maxY }]);
  if (shop) out.stairs.push({ x: c, y: v.minY + 2.2, rotation: 90, shape: 'escalator', width: 3.2, length: run, pair: true });
  for (const x of shop ? [c] : [c - 1.04, c + 1.04]) out.lifts.push({ x, y: v.maxY - 1, w: 2, d: 2, liftKind: 'glass' });
  const lights = [-1, 0, 1].flatMap((k) => [{ x: c + (k * w) / 3, y: H + GALLERY / 2 }, { x: c + (k * w) / 3, y: v.maxY + GALLERY / 2 }]);
  for (const p of deep.mid) L.cells.push({ poly: p, kind: 'atrium', zone: 0, id: L.cells.length, lights, hole: v });
  return [...list.filter((p) => p !== main), ...across.before, ...across.after, ...deep.after];
}

/** Жилых комнат в магазине и офисе не бывает: тесная раскладка — та же, что у дома, а помещения — свои. */
const NOT_HOME = { bath: 'wc', hallway: 'lobby' };
const HOME = new Set(['living', 'bedroom', 'kids', 'kitchen', 'studio']);

class Layout {
  /** @param kinds — помещения нежилого здания; без них — квартира или дом */
  constructor(piers, kinds = null) {
    this.kinds = kinds;
    this.cells = [];
    this.piers = piers; // простенки: перегородки лучше ставить между окнами
    this.zones = 0;
  }

  add(poly, kind, zone = 0, more = {}) {
    if (this.kinds) kind = HOME.has(kind) ? this.kinds[this.cells.length % this.kinds.length] : NOT_HOME[kind] || kind;
    this.cells.push({ poly, kind, zone, id: this.cells.length, ...more });
  }

  /** Ближайший простенок к месту разреза, но не дальше far. */
  snap(axis, v, far) {
    let best = v;
    let d = far;
    for (const p of this.piers[axis]) {
      if (Math.abs(p - v) < d) {
        d = Math.abs(p - v);
        best = p;
      }
    }
    return best;
  }

  /** Порезать кусок на полосы вдоль оси: примерно по size, границы — по простенкам. */
  slice(poly, axis, size) {
    const bb = box(poly);
    const [lo, len] = axis === 'x' ? [bb.minX, bb.w] : [bb.minY, bb.h];
    const n = Math.max(1, Math.round(len / size));
    let rest = [poly];
    const out = [];
    for (let i = 1; i < n; i++) {
      const c = this.snap(axis, lo + (len * i) / n, Math.min(0.9, len / n / 4));
      const next = [];
      for (const p of rest) {
        const s = splitPolygon(p, axis, c);
        out.push(...s.lo);
        next.push(...s.hi);
      }
      rest = next;
    }
    return [...out, ...rest];
  }
}

const split = (list, axis, c) => {
  const out = { lo: [], hi: [] };
  for (const p of list) {
    const s = splitPolygon(p, axis, c);
    out.lo.push(...s.lo);
    out.hi.push(...s.hi);
  }
  return out;
};

/** Полоса из списка кусков: до lo, внутри, после hi. */
const band = (list, axis, lo, hi) => {
  const a = split(list, axis, lo);
  const b = split(a.hi, axis, hi);
  return { before: a.lo, mid: b.lo, after: b.hi };
};

/**
 * Лестничный узел у входа: лестница, проход, лифт — у фасада, за ними холл поперёк.
 * В узком доме лестница стоит вдоль фасада сбоку от холла, в совсем маленьком — винтовая.
 */
function findCore(poly, s, y0, { floors, floorH, cw, lift, wide = false }) {
  const n = stepCount(floorH);
  const len = Math.max(3, 1.1 + Math.ceil((n - 1) / 2) * 0.27);
  const F = y0 + len + 0.35;
  const fits = (x0, x1, d) => inside(poly, x0, y0, x1, d);
  if (floors < 2) return null;
  let mid = PASS / 2;
  for (const [withLift, pass] of (lift ? [true, false] : [false]).flatMap((l) => (wide ? [WIDE, 3.6, PASS] : [PASS]).map((p) => [l, p]))) {
    mid = pass / 2;
    for (const depth of [cw, 1.5]) {
      for (const side of [-1, 1]) {
        const a = mid + STAIR; // край лестницы
        const b = withLift ? mid + LIFT : mid;
        const [x0, x1] = side < 0 ? [s - a, s + b] : [s - b, s + a];
        if (!fits(x0, x1, F + depth)) continue;
        const stairX = s + side * (mid + STAIR / 2);
        return {
          type: 'front', x0, x1, F, H: F + depth, pass: [s - mid, s + mid],
          stair: { x: stairX, y: y0 + 0.17 + len / 2, rotation: 0, shape: 'U', width: 2.3, length: len },
          lift: withLift ? { x: s - side * (mid + LIFT / 2), y: F - 0.07 - 1 } : null,
        };
      }
    }
  }
  mid = PASS / 2;
  const bb = box(poly);
  for (const side of [-1, 1]) {
    // вдоль фасада: подъём от холла. За лестницей должен остаться проход в ту часть дома — или там дом и кончается
    const past = side < 0 ? s - mid - len - 0.2 - bb.minX : bb.maxX - s - mid - len - 0.2;
    if (past > 0.9 && !inside(poly, side < 0 ? s - mid - len - 0.9 : s, y0, side < 0 ? s : s + mid + len + 0.9, y0 + STAIR + 1.5)) continue;
    const w = len + 0.2;
    const [x0, x1] = side < 0 ? [s - mid - w, s + mid] : [s - mid, s + mid + w];
    if (fits(x0, x1, y0 + STAIR + 0.1)) {
      const edge = s + side * mid;
      return { type: 'side', x0, x1, edge, side, F: y0 + STAIR + 0.1, stair: { x: edge + side * (0.08 + len / 2), y: y0 + 0.1 + STAIR / 2, rotation: side > 0 ? 90 : 270, shape: 'U', width: 2.3, length: len } };
    }
  }
  for (const side of [-1, 1]) {
    const c = s + side * (0.6 + 1.05);
    const [x0, x1] = side < 0 ? [c - 1.05, s + 0.6] : [s - 0.6, c + 1.05];
    if (fits(x0, x1, y0 + 2.2)) return { type: 'spiral', x0, x1, stair: { x: c, y: y0 + 1.12, rotation: 0, shape: 'spiral', width: 1.8, length: 1.8 } };
  }
  return null;
}

/**
 * Разложить этаж на комнаты.
 * @param poly — контур по осям наружных стен, в осях стены со входом
 * @param doors — места входов на этой стене (x); y0 — её линия
 * @param opts { use, floors, floorH, area, piers: { x: [], y: [] }, program, seed } — program: что на этом этаже, open: { kind, name } — чем торгует магазин в один зал (mallPlan.js)
 * @returns {{ cells: Array<{ id, poly, kind, zone }>, stairs, lifts, arches, voids }}
 *   arches — между помещениями проём без двери; voids — проёмы в полу этажей выше первого (атриум)
 */
export function layoutFloor(poly, doors, y0, { use, floors, floorH, area, piers, program = null, seed = '', open = null }) {
  const spec = { ...USES[use], ...(program && { kinds: program.kinds }), ...(open && USES[use].open && { open: open.kind, name: open.name }) };
  const L = new Layout(piers, use === 'flats' || use === 'house' ? null : spec.kinds || [spec.open]);
  const out = { stairs: [], lifts: [], arches: [], voids: [] };
  const lift = floors >= LIFT_FROM;
  const done = () => {
    if (program) nameShops(L.cells, program, seed);
    return { cells: L.cells, ...out };
  };
  // большие здания — крупнее комнаты: сотен кабинетов на этаже не нужно
  const big = Math.max(1, Math.sqrt(area / 2600));
  if (spec.open && floors < 2) {
    openHall(L, poly, spec, y0, area);
    return done();
  }
  const sp = spec.open ? { ...USES[use === 'store' ? 'retail' : 'industrial'], ...(program && { kinds: program.kinds }), big } : { ...spec, big };
  if (use === 'house' && floors < 2 && area < 26) {
    L.add(poly, 'studio');
    return done();
  }
  if (use === 'flats' || use === 'house') {
    // секции: у каждого подъезда своя часть дома
    let rest = [poly];
    doors.forEach((s, i) => {
      const cut = i < doors.length - 1 ? L.snap('x', (s + doors[i + 1]) / 2, 1.8) : Infinity;
      const part = cut === Infinity ? { lo: rest, hi: [] } : split(rest, 'x', cut);
      rest = part.hi;
      section(L, out, part.lo, s, y0, { sp, floors, floorH, lift, house: use === 'house' });
    });
    return done();
  }
  const s = doors[0];
  const core = findCore(poly, s, y0, { floors, floorH, cw: sp.cw, lift, wide: !!ATRIUM_USES[use] && area >= ATRIUM_AREA });
  if (core?.type === 'front') {
    const b = band([poly], 'y', core.F, core.H);
    for (const p of b.mid) L.add(p, 'corridor');
    const f = band(b.before, 'x', core.x0, core.x1);
    coreCells(L, out, f.mid, core);
    const back = ATRIUM_USES[use] && area >= ATRIUM_AREA ? atrium(L, out, b.after, s, core.H, { use, floorH }) : b.after;
    for (const [p, from] of anchors(L, [...[...f.before, ...f.after].map((q) => [q, 'y1']), ...back.map((q) => [q, 'y0'])], s, program)) zone(L, p, from, sp);
    return done();
  }
  if (floors > 1) {
    // узел «спереди» не поместился: дом узкий — раскладываем как жилой
    section(L, out, [poly], s, y0, { sp, floors, floorH, lift: false, house: true, core });
    return done();
  }
  // один этаж: вестибюль у входа и коридор за ним
  const bb = box(poly);
  const depth = Math.min(sp.deep, Math.max(3.2, (bb.h - sp.cw) / 2));
  if (bb.h < sp.cw + 5.5 || !inside(poly, s - 1.2, y0, s + 1.2, y0 + depth + sp.cw)) {
    section(L, out, [poly], s, y0, { sp, floors, floorH, lift: false, house: true });
    return done();
  }
  const F = L.snap('y', y0 + depth, 0.8);
  const b = band([poly], 'y', F, F + sp.cw);
  for (const p of b.mid) L.add(p, 'corridor');
  const f = band(b.before, 'x', s - 1.6, s + 1.6);
  for (const p of f.mid) {
    L.add(p, 'lobby');
    out.arches.push({ x: s, y: F, axis: 'y', width: 1.8 });
  }
  for (const [p, from] of anchors(L, [...[...f.before, ...f.after].map((q) => [q, 'y1']), ...b.after.map((q) => [q, 'y0'])], s, program)) zone(L, p, from, sp);
  return done();
}

/** Сколько от куска до входа вдоль фасада. */
const gapTo = (p, s) => Math.max(0, box(p).minX - s, s - box(p).maxX);

/**
 * Большие помещения этажа — супермаркет, фуд-корт, детский центр: каждому самый просторный кусок у коридора.
 * @param pieces — [[контур, с какой стороны коридор]]; @returns куски, которые остались под обычные помещения
 */
function anchors(L, pieces, s, program) {
  let rest = pieces;
  for (const a of program?.anchors || []) {
    // у входа — кусок не глубже 14 м: узкая полоса в глубину здания на ресепшен не похожа
    const fits = a.near ? ({ w, h }) => Math.min(w, h) >= 3.5 && h <= 14 : ({ w, h }) => Math.min(w, h) >= 7;
    const better = a.near ? (p, q) => gapTo(p, s) - gapTo(q, s) : (p, q) => polygonArea(q) - polygonArea(p);
    const [best] = rest.filter(([p]) => polygonArea(p) >= a.min && fits(box(p))).toSorted((p, q) => better(p[0], q[0]));
    // мелким магазинам тоже нужно место
    if (!best || (rest.length < 2 && polygonArea(best[0]) < a.min * 1.6)) continue;
    rest = rest.filter((p) => p !== best);
    const [poly, from] = best;
    const bb = box(poly);
    const share = Math.max(a.want / polygonArea(poly), (a.near ? 6 : 10) / bb.w);
    if (share > 0.8) {
      L.add(poly, a.kind, 0, { name: a.name });
      continue;
    }
    // дальним от входа краем: у входа остаются магазины
    const far = (bb.minX + bb.maxX) / 2 >= s !== !!a.near;
    const cut = splitPolygon(poly, 'x', L.snap('x', far ? bb.maxX - bb.w * share : bb.minX + bb.w * share, 1.5));
    const [mine, other] = far ? [cut.hi, cut.lo] : [cut.lo, cut.hi];
    mine.forEach((p, i) => L.add(p, i ? 'store' : a.kind, 0, i ? {} : { name: a.name }));
    rest = [...rest, ...other.map((p) => [p, from])];
  }
  return rest;
}

/** Открытый зал: магазин, цех, гараж. Сзади — подсобные комнаты, если есть место. */
function openHall(L, poly, spec, y0, area) {
  const bb = box(poly);
  if (!spec.back || area < 60 || bb.h < 9) return void L.add(poly, spec.open, 0, { name: spec.name });
  const c = L.snap('y', bb.maxY - Math.min(5, bb.h * 0.28), 0.8);
  const cut = splitPolygon(poly, 'y', c);
  for (const p of cut.lo) L.add(p, spec.open, 0, { name: spec.name });
  let k = 0;
  for (const p of cut.hi) for (const q of L.slice(p, 'x', Math.max(5, box(p).w / 4))) L.add(q, ['store', 'wc', 'office', 'store'][k++ % 4]);
}

/** Клетки узла у фасада: лестница | проход | лифт. */
function coreCells(L, out, list, core) {
  const parts = band(list, 'x', core.pass[0], core.pass[1]);
  const stairLeft = core.stair.x < core.pass[0];
  for (const p of parts.mid) L.add(p, 'lobby');
  for (const p of stairLeft ? parts.before : parts.after) L.add(p, 'stair');
  for (const p of stairLeft ? parts.after : parts.before) L.add(p, 'lift');
  out.stairs.push(core.stair);
  out.arches.push({ x: (core.pass[0] + core.pass[1]) / 2, y: core.F, axis: 'y', width: core.pass[1] - core.pass[0] - 0.4 }, { x: core.stair.x, y: core.F, axis: 'y', width: 2.2 });
  if (core.lift) {
    out.lifts.push(core.lift);
    out.arches.push({ x: core.lift.x, y: core.F, axis: 'y', width: 1.7 });
  }
}

/** Секция жилого дома (или весь небольшой дом): узел у входа, по бокам — квартиры или комнаты. */
function section(L, out, list, s, y0, { sp, floors, floorH, lift, house, core: given }) {
  const main = list.find((p) => inside(p, s - 0.4, y0, s + 0.4, y0 + 1.2)) || list.toSorted((a, b) => polygonArea(b) - polygonArea(a))[0];
  if (!main) return;
  const bb = box(main);
  const core = given || findCore(main, s, y0, { floors, floorH, cw: sp.cw, lift });
  const zoneId = () => (house ? 0 : ++L.zones);
  const side = (p, from) => (house ? rooms(L, p, from) : homes(L, p, from, core?.F ?? y0, core?.H ?? y0 + 3, zoneId));
  for (const p of list) if (p !== main) house ? rooms(L, p, 'x0') : home(L, p, 'x0', zoneId());
  if (core?.type === 'front') {
    const m = band([main], 'x', core.x0, core.x1);
    for (const p of m.before) side(p, 'x1');
    for (const p of m.after) side(p, 'x0');
    const b = band(m.mid, 'y', core.F, core.H);
    coreCells(L, out, b.before, core);
    for (const p of b.mid) L.add(p, 'landing');
    for (const p of b.after) {
      const h = box(p).h;
      if (house) for (const q of h > 7 ? L.slice(p, 'y', 4) : [p]) L.add(q, h < 2.6 ? 'bath' : 'kitchen');
      else if (h < 3.6) L.add(p, 'closet');
      else if (h > 12) wing(L, p, 'y0', zoneId);
      else flatlet(L, p, 'y0', zoneId());
    }
    return;
  }
  if (core?.type === 'side') {
    const cut = band([main], 'x', core.x0, core.x1);
    const hall = band(cut.mid, 'x', core.side > 0 ? -Infinity : core.edge, core.side > 0 ? core.edge : Infinity);
    const st = [...hall.before, ...hall.after];
    for (const p of hall.mid) L.add(p, 'landing');
    const c = split(st, 'y', core.F);
    for (const p of c.lo) L.add(p, 'stair');
    for (const p of c.hi) L.add(p, house ? 'kitchen' : 'closet');
    out.stairs.push(core.stair);
    out.arches.push({ x: core.edge, y: core.stair.y, axis: 'x', width: 2.1 });
    for (const p of cut.before) side(p, 'x1');
    for (const p of cut.after) side(p, 'x0');
    return;
  }
  if (core) {
    out.stairs.push(core.stair);
    // винтовая стоит в холле, мимо неё проходят в комнаты
    if (inside(main, core.x0, y0, core.x1, y0 + 3.2)) {
      const m = band([main], 'x', core.x0, core.x1);
      for (const p of m.mid) L.add(p, 'landing');
      for (const p of m.before) side(p, 'x1');
      for (const p of m.after) side(p, 'x0');
    } else L.add(main, 'studio');
    return;
  }
  if ((bb.w < 5.5 && bb.h < 5.5) || polygonArea(main) < 26) {
    // тесно: одна комната, лестница — в ней
    L.add(main, 'studio');
    return;
  }
  // прихожая от входа вглубь, комнаты — по бокам, санузел — в конце
  const half = Math.min(1.1, bb.w / 5);
  // узкую щель у стены отдаём прихожей
  const m = band([main], 'x', s - half - bb.minX < 1.5 ? -Infinity : s - half, bb.maxX - s - half < 1.5 ? Infinity : s + half);
  if (!m.mid.length) return void L.add(main, 'studio');
  for (const p of m.before) side(p, 'x1');
  for (const p of m.after) side(p, 'x0');
  for (const p of m.mid) {
    const q = box(p);
    if (q.h < 5) L.add(p, 'hallway');
    else {
      const c = splitPolygon(p, 'y', q.maxY - Math.min(2.6, q.h * 0.35));
      for (const x of c.lo) L.add(x, 'hallway');
      for (const x of c.hi) L.add(x, 'bath');
    }
  }
}

/** Комнаты частного дома сбоку от прихожей. */
function rooms(L, p, from) {
  const bb = box(p);
  const kinds = from === 'x1' ? ['living', 'bedroom', 'kids', 'bedroom'] : ['kitchen', 'bedroom', 'living', 'kids'];
  // длинное крыло: второй ряд комнат проходной — коридор съел бы полдома
  const cols = bb.w > 8 && L.cells.length < 60 ? L.slice(p, 'x', 5) : [p];
  let k = 0;
  for (const c of cols) for (const q of box(c).h > 6 ? L.slice(c, 'y', 4.4) : [c]) L.add(q, polygonArea(q) < 5 ? 'closet' : kinds[k++ % kinds.length]);
}

/** Квартиры сбоку от лестничного узла; если места много — коридор и квартиры вдоль него. */
function homes(L, p, from, F, H, zoneId) {
  const bb = box(p);
  const A = polygonArea(p);
  if (bb.w > 11 && bb.minY < F - 2 && bb.maxY > H + 2) {
    const b = band([p], 'y', F, H);
    for (const q of b.mid) L.add(q, 'landing');
    for (const [list, side] of [[b.before, 'y1'], [b.after, 'y0']]) {
      for (const q of list) for (const f of L.slice(q, 'x', 7.4)) flatlet(L, f, side, zoneId());
    }
    return;
  }
  if (bb.h > 17 && bb.w > 6.5) {
    // длинное крыло: холл продолжается, от него — коридор вдоль крыла
    const b = band([p], 'y', F, H);
    const c = from === 'x1' ? [bb.maxX - 1.6, Infinity] : [-Infinity, bb.minX + 1.6];
    for (const [list, y] of [[b.before, 'y1'], [b.after, 'y0']]) {
      for (const q of list) {
        if (box(q).h < 9) home(L, q, from, zoneId(), y === 'y1' ? 'hi' : 'lo');
        else {
          const s = band([q], 'x', ...c);
          for (const x of s.mid) L.add(x, 'landing');
          for (const x of [...s.before, ...s.after]) for (const f of L.slice(x, 'y', 7.4)) flatlet(L, f, from, zoneId());
        }
      }
    }
    for (const q of b.mid) {
      const s = band([q], 'x', ...c);
      for (const x of s.mid) L.add(x, 'landing');
      for (const x of [...s.before, ...s.after]) L.add(x, 'closet');
    }
    return;
  }
  const mid = (F + H) / 2;
  if (A > 88 && mid - bb.minY > 5 && bb.maxY - mid > 5) {
    const c = splitPolygon(p, 'y', mid);
    for (const q of c.lo) home(L, q, from, zoneId(), 'hi');
    for (const q of c.hi) home(L, q, from, zoneId(), 'lo');
    return;
  }
  home(L, p, from, zoneId());
}

/** Крыло вглубь от холла: коридор посередине (в узком — сбоку), квартиры по сторонам. */
function wing(L, p, from, zoneId) {
  const bb = box(p);
  if (bb.w < 6.5) {
    for (const f of L.slice(p, 'y', 9)) flatlet(L, f, from, zoneId());
    return;
  }
  const two = bb.w > 13;
  const lo = two ? (bb.minX + bb.maxX) / 2 - 0.9 : bb.minX;
  const b = band([p], 'x', two ? lo : -Infinity, lo + 1.8);
  for (const q of b.mid) L.add(q, 'landing');
  for (const [list, side] of [[b.before, 'x1'], [b.after, 'x0']]) for (const q of list) for (const f of L.slice(q, 'y', 7.4)) flatlet(L, f, side, zoneId());
}

/**
 * Квартира: у стены подъезда — прихожая с кухней и санузлом, дальше — комнаты.
 * @param door — с какого конца входная дверь: у квартиры в половину секции она у края
 */
function home(L, p, from, zone, door = null) {
  const bb = box(p);
  if (bb.w < 4.6 || polygonArea(p) < 26) return void flatlet(L, p, from, zone);
  const c = splitPolygon(p, 'x', from === 'x0' ? bb.minX + 2.3 : bb.maxX - 2.3);
  const [strip, rest] = from === 'x0' ? [c.lo, c.hi] : [c.hi, c.lo];
  for (const q of strip) {
    const h = box(q);
    if (h.h < 3.6) L.add(q, 'hallway', zone);
    else if (door) {
      const b = splitPolygon(q, 'y', door === 'hi' ? h.minY + 2.2 : h.maxY - 2.2);
      for (const x of door === 'hi' ? b.lo : b.hi) L.add(x, 'bath', zone);
      for (const x of door === 'hi' ? b.hi : b.lo) L.add(x, 'hallway', zone);
    } else {
      const b = band([q], 'y', h.h > 7.5 ? h.minY + 3 : -Infinity, h.maxY - 2.2);
      for (const x of b.before) L.add(x, 'kitchen', zone);
      for (const x of b.mid) L.add(x, 'hallway', zone);
      for (const x of b.after) L.add(x, 'bath', zone);
    }
  }
  const kinds = door ? ['living', 'bedroom', 'kids'] : ['living', 'bedroom', 'kids', 'bedroom'];
  let k = 0;
  for (const q of rest) for (const r of L.slice(q, 'y', door ? 3.2 : 3.7)) L.add(r, k++ === 0 && door ? 'studio' : kinds[(k - 1) % kinds.length], zone);
}

/** Небольшая квартира от коридора: прихожая с санузлом, за ними одна-две комнаты. */
function flatlet(L, p, from, zone) {
  const bb = box(p);
  const across = from[0] === 'y'; // коридор вдоль x
  const depth = across ? bb.h : bb.w;
  const len = across ? bb.w : bb.h;
  if (depth < 4.2 || len < 3.8) return void L.add(p, 'studio', zone);
  const ax = across ? 'y' : 'x';
  const al = across ? 'x' : 'y';
  const low = from[1] === '0';
  const lo = across ? bb.minY : bb.minX;
  const c = splitPolygon(p, ax, low ? lo + 2 : lo + depth - 2);
  const [strip, rest] = low ? [c.lo, c.hi] : [c.hi, c.lo];
  for (const q of strip) {
    const b = splitPolygon(q, al, (across ? bb.minX : bb.minY) + Math.min(2.2, len * 0.45));
    for (const x of b.lo) L.add(x, 'bath', zone);
    for (const x of b.hi) L.add(x, 'hallway', zone);
  }
  for (const q of rest) {
    const list = len > 6.4 ? L.slice(q, al, len / 2) : [q];
    list.forEach((x, i) => L.add(x, i === list.length - 1 ? 'studio' : 'bedroom', zone));
  }
}

/**
 * Часть этажа у коридора: ряд комнат, а в глубокой части — ещё коридоры.
 * @param from — с какой стороны куска коридор: 'y0' — снизу по y, 'x1' — со стороны большего x…
 */
function zone(L, p, from, sp, level = 0) {
  const bb = box(p);
  const across = from[0] === 'y';
  const len = across ? bb.w : bb.h;
  const depth = across ? bb.h : bb.w;
  const ax = across ? 'y' : 'x'; // вглубь
  const al = across ? 'x' : 'y'; // вдоль коридора
  const lo = across ? bb.minY : bb.minX;
  const at = across ? bb.minX : bb.minY;
  const low = from[1] === '0';
  const room = sp.room * sp.big;
  const deep = sp.deep * sp.big;
  const row = (q) => {
    for (const r of L.slice(q, al, room)) {
      const k = L.rooms = (L.rooms || 0) + 1;
      L.add(r, polygonArea(r) < 7 ? 'closet' : k === 2 ? 'wc' : sp.kinds[(k * 7) % sp.kinds.length]);
    }
  };
  if (depth <= deep + sp.cw + 2 || level > 4) return row(p);
  if (depth > len * 1.15) {
    // крыло: коридор уходит вглубь
    if (len < 5) return row(p);
    const wide = len >= sp.cw + 6;
    const cw = wide ? sp.cw : 1.6;
    const c0 = L.snap(al, wide ? at + (len - cw) / 2 : at, wide ? 1 : 0);
    const b = band([p], al, wide ? c0 : -Infinity, c0 + cw);
    for (const q of b.mid) L.add(q, 'corridor');
    for (const q of b.before) zone(L, q, `${al}1`, sp, level + 1);
    for (const q of b.after) zone(L, q, `${al}0`, sp, level + 1);
    return;
  }
  // широкая и глубокая часть: ряд комнат, проход между ними и второй коридор
  const c1 = low ? lo + deep : lo + depth - deep;
  const near = splitPolygon(p, ax, c1);
  const [first, rest] = low ? [near.lo, near.hi] : [near.hi, near.lo];
  const m = at + len / 2;
  const link = band(first, al, m - sp.cw / 2, m + sp.cw / 2);
  for (const q of link.mid) L.add(q, 'corridor');
  for (const q of [...link.before, ...link.after]) row(q);
  const c2 = low ? c1 + sp.cw : c1 - sp.cw;
  const far = split(rest, ax, c2);
  for (const q of low ? far.lo : far.hi) L.add(q, 'corridor');
  for (const q of low ? far.hi : far.lo) zone(L, q, from, sp, level + 1);
}

/** Общие стены помещений: кто с кем граничит и где. Прямые разрезов — вдоль осей, поэтому сравниваются по координате. */
export function sharedWalls(cells, outline) {
  const lines = new Map();
  const outer = (x, y) => outline.some((a, i) => {
    const b = outline[(i + 1) % outline.length];
    const l2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2 || 1;
    const t = Math.max(0, Math.min(1, ((x - a.x) * (b.x - a.x) + (y - a.y) * (b.y - a.y)) / l2));
    return Math.hypot(a.x + (b.x - a.x) * t - x, a.y + (b.y - a.y) * t - y) < 0.02;
  });
  for (const cell of cells) {
    cell.poly.forEach((a, i) => {
      const b = cell.poly[(i + 1) % cell.poly.length];
      const axis = Math.abs(a.x - b.x) < 0.005 ? 'x' : Math.abs(a.y - b.y) < 0.005 ? 'y' : null;
      if (!axis || outer((a.x + b.x) / 2, (a.y + b.y) / 2)) return;
      const o = axis === 'x' ? 'y' : 'x';
      const key = `${axis}${Math.round(a[axis] * 50)}`;
      if (!lines.has(key)) lines.set(key, { axis, at: a[axis], list: [] });
      lines.get(key).list.push({ cell: cell.id, a: Math.min(a[o], b[o]), b: Math.max(a[o], b[o]) });
    });
  }
  const walls = [];
  const pairs = [];
  for (const { axis, at, list } of lines.values()) {
    list.sort((p, q) => p.a - q.a);
    let run = null;
    for (const s of list) {
      if (run && s.a <= run.b + 0.01) run.b = Math.max(run.b, s.b);
      else walls.push((run = { axis, at, a: s.a, b: s.b }));
    }
    list.forEach((p, i) => {
      for (const q of list.slice(i + 1)) {
        const [a, b] = [Math.max(p.a, q.a), Math.min(p.b, q.b)];
        if (p.cell !== q.cell && b - a > 0.3) pairs.push({ axis, at, a, b, cells: [p.cell, q.cell] });
      }
    });
  }
  return { walls: walls.filter((w) => w.b - w.a > 0.05), pairs };
}

const COMMON = new Set(['lobby', 'corridor', 'landing', 'atrium']);
/** Через это помещение дальше не ходят, если можно иначе. */
const LEAF = { bath: 60, wc: 60, closet: 40, stair: 400, lift: 5000, store: 20, bedroom: 8, kids: 8 };

/**
 * Место двери в общей стене: по обе стороны должно быть куда ступить — ни косой наружной стены, ни лестницы.
 * У длинной стены дверь ближе к краю: остаётся место для мебели. @returns координата вдоль стены или null
 */
function doorSpot(a, b, { axis, at, a: lo, b: hi }, stairs) {
  if (hi - lo < DOOR_GAP) return null;
  const L = hi - lo;
  const stand = (cell, v, clear) => {
    // точки по обе стороны стены; годится та, что в этой комнате
    for (const side of [-clear - 0.02, clear + 0.02]) {
      const p = axis === 'x' ? { x: at + side, y: v } : { x: v, y: at + side };
      if (!pointInPolygon(p, cell.poly)) continue;
      const blocked = stairs.some((s) => {
        const [w, l] = s.rotation % 180 ? [s.length, s.width] : [s.width, s.length];
        return Math.abs(p.x - s.x) < w / 2 + 0.35 && Math.abs(p.y - s.y) < l / 2 + 0.35;
      });
      if (!blocked && distToPolygonEdges(p, cell.poly) > clear) return true;
    }
    return false;
  };
  const edge = lo + 0.8 + Math.min(0.8, L / 8);
  const tries = L > 4 ? [edge] : [];
  for (let k = 0; k <= 8; k++) tries.push((lo + hi) / 2 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * ((L / 2 - 0.5) / 4));
  // просторное место, а в узкой кладовой — где хотя бы пройти боком
  for (const clear of [0.43, 0.34]) {
    const v = tries.find((t) => stand(a, t, clear) && stand(b, t, clear));
    if (v != null) return v;
  }
  return null;
}

/**
 * Двери: из каждого помещения есть путь ко входу — короткий и не через ванную.
 * @param starts — помещения у входов: у каждого подъезда свои квартиры, между секциями дверей нет
 * @returns [{ pair, from, to }] — в какой общей стене дверь
 */
export function planDoors(cells, pairs, starts, arches, stairs = []) {
  const byId = new Map(cells.map((c) => [c.id, c]));
  const near = new Map(cells.map((c) => [c.id, []]));
  const open = ({ axis, at, a, b }) => arches.some((q) => {
    const [line, v] = q.axis === 'x' ? [q.x, q.y] : [q.y, q.x];
    return q.axis === axis && Math.abs(line - at) < 0.03 && v > a && v < b;
  });
  for (const p of pairs) {
    if (p.b - p.a < 0.7) continue;
    p.spot = doorSpot(byId.get(p.cells[0]), byId.get(p.cells[1]), p, stairs);
    near.get(p.cells[0]).push({ to: p.cells[1], p });
    near.get(p.cells[1]).push({ to: p.cells[0], p });
  }
  const cost = (from, to) => {
    const [f, t] = [byId.get(from), byId.get(to)];
    if (f.zone !== t.zone) {
      // в квартиру — только с площадки и только в прихожую
      const enter = COMMON.has(f.kind) && !f.zone;
      return enter ? (t.kind === 'hallway' ? 2 : t.kind === 'studio' ? 12 : 90) : 900;
    }
    return (COMMON.has(f.kind) || f.kind === 'hallway' ? 1 : 5) + (LEAF[f.kind] || 0);
  };
  const seen = new Set(starts);
  const doors = [];
  const entered = new Set([0]);
  while (seen.size < cells.length) {
    let best = null;
    for (const id of seen) {
      for (const { to, p } of near.get(id)) {
        if (seen.has(to)) continue;
        const free = open(p);
        const zone = byId.get(to).zone;
        // в квартире уже есть входная дверь — вторую с площадки не делаем
        // двери встать негде — убираем стену: ниша становится частью соседней комнаты
        const c = free ? 0 : (p.spot == null ? 2000 : 0) + cost(id, to) + (byId.get(id).zone !== zone && entered.has(zone) && zone ? 300 : 0) - Math.min(3, p.b - p.a) * 0.01;
        if (!best || c < best.c) best = { c, from: id, to, p, free };
      }
    }
    if (!best) break; // ниша без прохода
    seen.add(best.to);
    entered.add(byId.get(best.to).zone);
    if (!best.free) doors.push({ pair: best.p, from: best.from, to: best.to });
  }
  return doors;
}
