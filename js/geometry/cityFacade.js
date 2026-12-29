/**
 * Фасад здания города: отметки, шаг окон, балконы, входы со ступенями. Одни и те же числа нужны рисунку
 * коробки (cityBuilding.js), телам прогулки (CityWorld) и планировке внутри (model/cityInterior.js):
 * дверь на фасаде, в стене и под ногами — в одном месте. Без DOM и без three.
 */
import { pointInPolygon } from '../core/geometry.js';
import { cityHash } from '../model/city.js';
import { uprightFloors } from './cityForms.js';

const BAY = 3.3; // м: обычный шаг окон жилого дома
const PLINTH = 0.7; // цоколь над самой высокой точкой земли у дома
const DEEP = 1.2; // стены уходят в землю: на склоне щели не видно
const RISER = 0.17; // ступень крыльца
const TREAD = 0.3;
/** Шаг окон по облику: у витрин и цехов — шире. */
const BAY_OF = { glass: 3, industrial: 6, public: 3.4, private: 3.6 };
/** Окон в секции: между подъездами жилого дома. */
const SECTION = 7;
export const BALCONY = 1; // м: вынос балкона

/** Окно в ячейке «шаг × этаж»: доли ширины и высоты от верха этажа. По ним рисуется фасад и ставятся объёмные рамы вблизи. */
export const WINDOW_CELLS = {
  panel: { x: 0.24, w: 0.52, y: 0.2, h: 0.5 },
  brick: { x: 0.27, w: 0.46, y: 0.2, h: 0.52 },
  plaster: { x: 0.18, w: 0.64, y: 0.14, h: 0.62 },
  glass: { x: 0.03, w: 0.94, y: 0.05, h: 0.8 },
  public: { x: 0.2, w: 0.6, y: 0.18, h: 0.6 },
  private: { x: 0.28, w: 0.44, y: 0.2, h: 0.5 },
  industrial: { x: 0.08, w: 0.84, y: 0.1, h: 0.24 },
};

const OWN_FRONT = new Set(['loggia', 'balconies', 'bay', 'arcade', 'portico', 'archwin']); // с ними обычные балконы сталкиваются
const isSmall = (b) => ['shed', 'garage', 'roof'].includes(b.kind);

/** Жилой дом с подъездами и балконами. */
export const isBlock = (b) => b.kind === 'apartments' && b.floors >= 3;

/** Отметки здания: низ стен в земле, пол первого этажа, верх стен. */
export function buildingLevels(b, groundAt) {
  let lo = Infinity;
  let hi = -Infinity;
  for (const p of b.points) {
    const h = groundAt(p.x, p.y);
    lo = Math.min(lo, h);
    hi = Math.max(hi, h);
  }
  const small = isSmall(b) ? 0.1 : PLINTH;
  const floor = hi + small;
  // высота из карты точнее, чем этажи; но этажи тогда растягиваются под неё
  const h = b.height > 2 ? Math.max(2.2, b.height - small) : b.floors * b.floorH;
  return { low: lo - DEEP, floor, top: floor + h, floorH: h / b.floors };
}

/** Сколько шагов окон на стене; 0 — глухая: короткая или торец панельного дома. */
export function baysOf(b, L) {
  if (['plain', 'canopy'].includes(b.look) || L < 2.2) return 0;
  if (b.look === 'panel' && b.floors >= 5 && b.points.length <= 6 && L < 15 && L < b.rect.w * 0.4) return 0;
  return Math.max(1, Math.round(L / (BAY_OF[b.look] || BAY)));
}

/** Стоек витража на стене: шаг свой, на двери и окна внутри он не влияет. */
export const glassBays = (b, L) => Math.max(1, Math.round(L / b.glass.step));

/**
 * Здание для прогулки внутри: у необычной формы открываются нижние этажи с одинаковым контуром (uprightFloors),
 * остальное сверху остаётся сплошным.
 */
export function innerView(b, groundAt) {
  const floors = uprightFloors(b);
  if (floors >= b.floors) return b;
  const { floorH } = buildingLevels(b, groundAt);
  return { ...b, floors, height: floors * floorH + (isSmall(b) ? 0.1 : PLINTH), tiers: null, partial: true };
}

/**
 * Грани стен по ярусам: у обычного здания ярус один. at(s, o, y) — точка грани: s — вдоль стены, o — наружу, y — высота;
 * наклонная грань (skew) считается так же. tier — ярус, edge — номер стены в контуре.
 * @returns [{ tier, edge, L, bays, f0, f1, y0, y1, n: [x, y] наружу, skew, at }]
 */
export function buildingFaces(b, lv) {
  const tiers = b.tiers || [{ body: 0, f0: 0, f1: b.floors, lo: b.points, hi: b.points, last: true }];
  return tiers.flatMap((tier) => {
    const { lo, hi, f0, f1 } = tier;
    const [y0, y1] = [f0, f1].map((f) => lv.floor + f * lv.floorH);
    return lo.map((p, i) => {
      const j = (i + 1) % lo.length;
      const q = lo[j];
      const L = Math.hypot(q.x - p.x, q.y - p.y) || 1e-6;
      const n = [(q.y - p.y) / L, -(q.x - p.x) / L];
      const [dx, dy] = [(q.x - p.x) / L, (q.y - p.y) / L];
      const skew = lo !== hi;
      const at = skew
        ? (s, o, y) => {
            const [t, k] = [s / L, (y - y0) / (y1 - y0)];
            const x = p.x + dx * s + (hi[i].x - p.x + (hi[j].x - q.x - hi[i].x + p.x) * t) * k;
            const z = p.y + dy * s + (hi[i].y - p.y + (hi[j].y - q.y - hi[i].y + p.y) * t) * k;
            return [x + n[0] * o, y, z + n[1] * o];
          }
        : (s, o, y) => [p.x + dx * s + n[0] * o, y, p.y + dy * s + n[1] * o];
      return { tier, edge: i, L, bays: baysOf(b, L), f0, f1, y0, y1, n, skew, at };
    });
  });
}

/** Стены здания: начало p, длина L, направление (ux, uy), сколько шагов окон. Наружу смотрит (uy, −ux). */
export function buildingEdges(b) {
  return b.points.map((p, i) => {
    const q = b.points[(i + 1) % b.points.length];
    const L = Math.hypot(q.x - p.x, q.y - p.y) || 1e-6;
    return { p, L, ux: (q.x - p.x) / L, uy: (q.y - p.y) / L, bays: baysOf(b, L) };
  });
}

/** Точка у стены: s — вдоль неё, out — наружу. */
export const atEdge = (e, s, out) => ({ x: e.p.x + e.ux * s + e.uy * out, y: e.p.y + e.uy * s - e.ux * out });

/** Прямоугольник у стены: от s0 до s1 вдоль, от o0 до o1 наружу. */
export const patch = (e, s0, s1, o0, o1) => [atEdge(e, s0, o0), atEdge(e, s1, o0), atEdge(e, s1, o1), atEdge(e, s0, o1)];

/** Где входы на стене: у жилого дома — подъезд на каждую секцию, у остальных — один посередине. */
function doorPlaces(b, e) {
  if (!e.bays) return [e.L / 2];
  const every = isBlock(b) ? SECTION : e.bays;
  const out = [];
  for (let i = Math.floor(Math.min(every, e.bays) / 2); i < e.bays; i += every) out.push(((i + 0.5) * e.L) / e.bays);
  return out;
}

const SIDES = { E: 0, S: 90, W: 180, N: 270 };

/**
 * Стена со входом: самая длинная из тех, к которым можно подойти, — не вплотную к соседу.
 * @param neighbours — здания рядом (само здание среди них не мешает)
 */
export function buildingFront(b, neighbours = []) {
  const edges = buildingEdges(b);
  // собранное человеком стоит, как он поставил: колонны и дверь не переезжают из-за соседей
  const near = b.frontDeg != null || b.parts || b.tiers ? [] : neighbours.filter((n) => n.id !== b.id);
  const free = (e) => doorPlaces(b, e).filter((s) => [1, 2.8].every((out) => {
    const p = atEdge(e, s, out);
    return !pointInPolygon(p, b.points) && !near.some((n) => pointInPolygon(p, n.points));
  })).length / doorPlaces(b, e).length;
  // у узнаваемого здания главный фасад известен
  const side = b.frontDeg ?? b.mark?.front;
  const main = side == null ? null : ((SIDES[side] ?? side) * Math.PI) / 180;
  const facing = edges.map((e, i) => ({ i, L: e.L, at: main == null ? 1 : e.uy * Math.cos(main) - e.ux * Math.sin(main) }));
  // у круглого здания стороны одинаковые: вход — на той, что смотрит точнее
  const even = b.frontDeg != null || !!b.tiers;
  const longer = (p, q) => (even && Math.abs(p.L - q.L) < 0.05 * Math.max(p.L, q.L) ? q.at - p.at : q.L - p.L);
  const order = (facing.some((e) => e.at > 0.7) ? facing.filter((e) => e.at > 0.7) : facing).sort(longer);
  let best = { i: order[0].i, k: -1 };
  for (const { i, L } of order) {
    if (L < Math.min(2.2, order[0].L)) break;
    const k = free(edges[i]);
    if (k > best.k) best = { i, k };
    if (k === 1) break;
  }
  return best.i;
}

/**
 * Входы здания с крыльцом.
 * @returns {{ edge, list: Array<{ s, x, y, angle, wide, h, floor, out, steps: Array<{ poly, y }> }> }}
 *   edge — номер стены, s — место на ней, out — направление наружу, steps — площадка и ступени: контур и верх
 */
export function buildingEntries(b, groundAt, front = buildingFront(b)) {
  if (b.look === 'canopy') return { edge: -1, list: [] };
  const { floor, floorH } = buildingLevels(b, groundAt);
  const e = buildingEdges(b)[front];
  const step = e.bays ? e.L / e.bays : e.L;
  const car = b.kind === 'garage' && e.L > 3;
  const want = car ? 3 : isBlock(b) ? 1.4 : ['private', 'plain'].includes(b.look) ? 1 : Math.min(2.2, step * 0.7);
  const wide = Math.max(0.7, Math.min(want, e.L - 0.8));
  const h = Math.min(car ? 2.4 : 2.2, floorH - 0.4);
  const list = doorPlaces(b, e).map((s) => {
    const half = wide / 2 + 0.4;
    const deep = isSmall(b) ? 0.5 : 1.4;
    const steps = [{ poly: patch(e, s - half, s + half, 0, deep), y: floor }];
    for (let k = 1; k < 40; k++) {
      const o = deep + (k - 1) * TREAD;
      const mid = atEdge(e, s, o + TREAD / 2);
      const y = floor - k * RISER;
      if (y <= groundAt(mid.x, mid.y) + 0.03) break;
      steps.push({ poly: patch(e, s - half, s + half, o, o + TREAD), y });
    }
    return { s, ...atEdge(e, s, 0), angle: (Math.atan2(e.uy, e.ux) * 180) / Math.PI, wide, h, floor, out: { x: e.uy, y: -e.ux }, steps };
  });
  return { edge: front, list };
}

/**
 * Балконы жилого дома: столбцами, со второго этажа.
 * @returns [{ edge, bay, s, w }] — столбец балконов: номер стены и шага, середина и ширина
 */
export function buildingBalconies(b, front) {
  if (!isBlock(b) || ['canopy', 'plain'].includes(b.look) || b.glass || b.partial || b.parts?.some((p) => OWN_FRONT.has(p.kind)) || uprightFloors(b) < b.floors) return [];
  const out = [];
  buildingEdges(b).forEach((e, k) => {
    if (e.L < 9 || !e.bays) return;
    const step = e.L / e.bays;
    const doors = k === front ? doorPlaces(b, e).map((s) => Math.floor(s / step)) : [];
    const seed = Math.floor(cityHash(`${b.id}${k}`) * 4);
    for (let i = 0; i < e.bays; i++) if (!doors.includes(i) && (i + seed) % 4 <= 1) out.push({ edge: k, bay: i, s: (i + 0.5) * step, w: step * 0.92 });
  });
  return out;
}
