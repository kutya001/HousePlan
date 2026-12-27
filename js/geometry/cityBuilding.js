/**
 * Здание города в треугольниках. Без DOM и без three: массивы проверяются в node.
 *
 * Три уровня: простая коробка (simple) — без цоколя и парапета, вдали; shell — коробка с крышей, окна на ней нарисованы текстурой;
 * details — балконы, подъезды, надстройки на крыше: добавляются поверх коробки вблизи.
 * Стена в текстуре — сетка «шаг окна × этаж»: 1 по u — BAYS шагов, 1 по v — FLOORS этажей.
 */
import { bboxOf, insetPolygon, polygonSignedArea, rectCorners, triangulate } from '../core/geometry.js';
import { cityHash } from '../model/city.js';

export const BAYS = 8;
export const FLOORS = 8;
const BAY = 3.3; // м: обычный шаг окон жилого дома
const PLINTH = 0.7; // цоколь над самой высокой точкой земли у дома
const DEEP = 1.2; // стены уходят в землю: на склоне щели не видно
const PARAPET = 0.7;

/** Шаг окон по облику: у витрин и цехов — шире. */
const BAY_OF = { glass: 3, industrial: 6, public: 3.4, private: 3.6 };

/** Набор треугольников одного материала. */
class Tris {
  constructor() {
    this.pos = [];
    this.nor = [];
    this.uv = [];
    this.col = [];
  }

  tri(a, b, c, n, color, ua = [0, 0], ub = [0, 0], uc = [0, 0]) {
    this.pos.push(...a, ...b, ...c);
    for (let i = 0; i < 3; i++) {
      this.nor.push(...n);
      this.col.push(...color);
    }
    this.uv.push(...ua, ...ub, ...uc);
  }
}

const rgb = (hex, k = 1) => [1, 3, 5].map((i) => Math.min(1, srgb(parseInt(hex.slice(i, i + 2), 16) / 255) * k));
/** Цвет вершин three ждёт в линейных числах. */
const srgb = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

/** Стена a→b (обход контура: снаружи — справа по ходу) от y0 до y1. */
function wall(t, a, b, y0, y1, color, uv = null) {
  const L = Math.hypot(b.x - a.x, b.y - a.y);
  if (L < 1e-6 || y1 - y0 < 1e-6) return;
  const n = [(b.y - a.y) / L, 0, -(b.x - a.x) / L];
  const A0 = [a.x, y0, a.y];
  const B0 = [b.x, y0, b.y];
  const A1 = [a.x, y1, a.y];
  const B1 = [b.x, y1, b.y];
  // снаружи «вправо» — от b к a, поэтому u растёт к a: рисунок не зеркальный
  const [u0, v0, u, v] = uv || [0, 0, 0, 0];
  t.tri(A0, B1, B0, n, color, [u0 + u, v0], [u0, v0 + v], [u0, v0]);
  t.tri(A0, A1, B1, n, color, [u0 + u, v0], [u0 + u, v0 + v], [u0, v0 + v]);
}

/** Горизонтальная плоскость. */
function flat(t, points, y, color, up = true) {
  for (const [a, b, c] of triangulate(points)) {
    const [p, q] = up ? [c, b] : [b, c];
    t.tri([a.x, y, a.y], [p.x, y, p.y], [q.x, y, q.y], [0, up ? 1 : -1, 0], color);
  }
}

/** Коробка: середина низа (x, y0, y), вдоль оси angle — w, поперёк — d. Низ не нужен. */
function block(t, x, y, w, d, angle, y0, y1, color, bottom = false) {
  const c = rectCorners(x, y, w, d, angle);
  const pts = polygonSignedArea(c) < 0 ? [...c].reverse() : c;
  pts.forEach((p, i) => wall(t, p, pts[(i + 1) % 4], y0, y1, color));
  flat(t, pts, y1, color);
  if (bottom) flat(t, pts, y0, color, false);
}

/** Треугольник ската: нормаль считается по точкам и всегда смотрит вверх. */
function slope(t, a, b, c, color) {
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const l = Math.hypot(...n) || 1;
  n = n.map((k) => k / l);
  if (n[1] < 0) t.tri(a, c, b, n.map((k) => -k), color);
  else t.tri(a, b, c, n, color);
}

/** Отметки здания: низ стен в земле, пол первого этажа, верх стен. */
export function buildingLevels(b, groundAt) {
  let lo = Infinity;
  let hi = -Infinity;
  for (const p of b.points) {
    const h = groundAt(p.x, p.y);
    lo = Math.min(lo, h);
    hi = Math.max(hi, h);
  }
  const small = ['shed', 'garage', 'roof'].includes(b.kind) ? 0.1 : PLINTH;
  const floor = hi + small;
  // высота из карты точнее, чем этажи; но этажи тогда растягиваются под неё
  const h = b.height > 2 ? Math.max(2.2, b.height - small) : b.floors * b.floorH;
  return { low: lo - DEEP, floor, top: floor + h, floorH: h / b.floors };
}

const ROOFS = ['#7d4a3a', '#6b5146', '#5f6a70', '#8a5a44', '#4f6b5a'];

/** Скатная ли крыша: у частного дома с почти прямоугольным планом. */
export const hasPitchedRoof = (b) => b.look === 'private' && b.floors <= 3 && b.rect.fill > 0.72 && b.rect.d < 16;

/** Сколько шагов окон на стене; 0 — глухая: короткая или торец панельного дома. */
function baysOf(b, L) {
  if (['plain', 'canopy'].includes(b.look) || L < 2.2) return 0;
  if (b.look === 'panel' && b.floors >= 5 && b.points.length <= 6 && L < 15 && L < b.rect.w * 0.4) return 0;
  return Math.max(1, Math.round(L / (BAY_OF[b.look] || BAY)));
}

/**
 * Коробка здания. simple — для средней дали: без цоколя, парапета, столбов и подшивки крыши.
 * @returns {{ wall: Tris, plain: Tris }} wall — с окнами (материал облика), plain — всё остальное, цвет в вершинах
 */
export function buildingShell(b, groundAt, { simple = false } = {}) {
  const out = { wall: new Tris(), plain: new Tris() };
  const { low, floor, top } = buildingLevels(b, groundAt);
  const color = rgb(b.color);
  const pts = b.points;
  const n = pts.length;
  if (b.look === 'canopy') {
    flat(out.plain, pts, top, color);
    flat(out.plain, pts, top - 0.25, color, false);
    pts.forEach((p, i) => wall(out.plain, p, pts[(i + 1) % n], top - 0.25, top, color));
    if (simple) return out;
    const inner = insetPolygon(pts, pts.map(() => 0.4));
    for (const p of inner) block(out.plain, p.x, p.y, 0.2, 0.2, b.rect.angle, low, top - 0.25, rgb('#7d8489'));
    return out;
  }
  const pitched = hasPitchedRoof(b);
  const parapet = simple || pitched || b.kind === 'shed' || b.kind === 'garage' ? 0 : PARAPET;
  const dark = rgb('#8b8882');
  pts.forEach((p, i) => {
    const q = pts[(i + 1) % n];
    const L = Math.hypot(q.x - p.x, q.y - p.y);
    const bays = baysOf(b, L);
    if (!simple) wall(out.plain, p, q, low, floor, dark);
    // рисунок у каждой стены начинается со своего окна: одинаковых фасадов рядом нет
    const from = (s, n) => Math.floor(cityHash(`${b.id}${i}${s}`) * n) / n;
    if (bays) wall(out.wall, p, q, simple ? low : floor, top, color, [from('u', BAYS), from('v', FLOORS), bays / BAYS, b.floors / FLOORS]);
    else wall(out.plain, p, q, simple ? low : floor, top, color);
    if (parapet) wall(out.plain, p, q, top, top + parapet, rgb(b.color, 0.92));
  });
  if (pitched) {
    pitchedRoof(out.plain, b, top, rgb(ROOFS[Math.floor(cityHash(`${b.id}r`) * ROOFS.length)]), color, simple);
    if (!simple) flat(out.plain, pts, top - 0.02, color); // контур бывает больше прямоугольника крыши — дыры сверху не видно
    return out;
  }
  const roof = rgb(b.look === 'industrial' ? '#9aa3a6' : '#77756f');
  flat(out.plain, pts, top, roof);
  if (parapet) {
    // внутренняя сторона парапета: сверху видно борт, а не пустоту за стеной
    const inner = insetPolygon(pts, pts.map(() => 0.3));
    const ok = Math.sign(polygonSignedArea(inner)) === 1;
    if (ok) {
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        wall(out.plain, inner[j], inner[i], top, top + parapet, rgb(b.color, 0.8));
        const y = top + parapet;
        const cap = rgb('#a9a69f');
        out.plain.tri([pts[i].x, y, pts[i].y], [inner[i].x, y, inner[i].y], [inner[j].x, y, inner[j].y], [0, 1, 0], cap);
        out.plain.tri([pts[i].x, y, pts[i].y], [inner[j].x, y, inner[j].y], [pts[j].x, y, pts[j].y], [0, 1, 0], cap);
      }
    }
  }
  return out;
}

/** Вальмовая или двускатная крыша по прямоугольнику вокруг дома. */
function pitchedRoof(t, b, top, color, wallColor, simple) {
  const r = b.rect;
  const over = 0.5;
  const w = r.w + over * 2;
  const d = r.d + over * 2;
  const rise = Math.min(3.2, d * 0.3);
  const hip = cityHash(`${b.id}h`) < 0.55 ? Math.min(d / 2, w / 2) : 0;
  const drop = (rise * over) / (d / 2); // свес продолжает скат ниже верха стены
  const c = Math.cos((r.angle * Math.PI) / 180);
  const s = Math.sin((r.angle * Math.PI) / 180);
  const at = (u, v, y) => [r.x + u * c - v * s, y, r.y + u * s + v * c];
  const y0 = top - drop;
  const y1 = y0 + rise;
  const [A, B, C, D] = [at(-w / 2, -d / 2, y0), at(w / 2, -d / 2, y0), at(w / 2, d / 2, y0), at(-w / 2, d / 2, y0)];
  const E = at(-w / 2 + hip, 0, y1);
  const F = at(w / 2 - hip, 0, y1);
  for (const [p, q, k] of [[A, B, F], [A, F, E], [C, D, E], [C, E, F]]) slope(t, p, q, k, color);
  if (hip) {
    slope(t, B, C, F, color);
    slope(t, D, A, E, color);
  } else {
    // фронтоны — по стене, а не по краю свеса
    for (const side of [-1, 1]) {
      const u = (side * r.w) / 2;
      const g = [at(u, -r.d / 2, top - 0.02), at(u, r.d / 2, top - 0.02), at(u, 0, y1)];
      const nor = [side * c, 0, side * s];
      if (side > 0) t.tri(g[0], g[2], g[1], nor, wallColor);
      else t.tri(g[0], g[1], g[2], nor, wallColor);
    }
  }
  if (simple) return;
  // подшивка свеса: снизу крыша не дырявая
  t.tri(A, B, C, [0, -1, 0], wallColor);
  t.tri(A, C, D, [0, -1, 0], wallColor);
}

/** Подробности вблизи: балконы, подъезды с козырьком, входы, надстройки и вентшахты на крыше. */
export function buildingDetails(b, groundAt) {
  const t = new Tris();
  if (['canopy', 'plain'].includes(b.look)) return t;
  const { floor, top, floorH } = buildingLevels(b, groundAt);
  const n = b.points.length;
  const rail = rgb(b.color, 0.86);
  const pale = rgb('#e9e7e1');
  const glass = rgb('#5d7587');
  const metal = rgb('#4a5257');
  const flats = b.kind === 'apartments' && b.floors >= 3;
  const edges = b.points.map((p, i) => {
    const q = b.points[(i + 1) % n];
    const L = Math.hypot(q.x - p.x, q.y - p.y);
    return { p, L, ux: (q.x - p.x) / L, uy: (q.y - p.y) / L, bays: baysOf(b, L) };
  });
  const long = Math.max(...edges.map((e) => e.L));
  const door = edges.findIndex((e) => e.L === long); // подъезды — с одной длинной стороны, во двор
  edges.forEach((e, k) => {
    if (!e.bays) return;
    const an = (Math.atan2(e.uy, e.ux) * 180) / Math.PI;
    const step = e.L / e.bays;
    // точка на стене: s — вдоль, out — наружу
    const at = (s, out) => ({ x: e.p.x + e.ux * s + e.uy * out, y: e.p.y + e.uy * s - e.ux * out });
    const entries = new Set();
    if (k === door) {
      const every = flats ? 7 : Math.max(7, e.bays);
      for (let i = Math.floor(Math.min(every, e.bays) / 2); i < e.bays; i += every) entries.add(i);
    }
    const seed = Math.floor(cityHash(`${b.id}${k}`) * 4);
    for (let i = 0; i < e.bays; i++) {
      const s = (i + 0.5) * step;
      if (entries.has(i)) {
        const y = floor;
        const m = at(s, 0.06);
        const wide = flats ? 1.5 : Math.min(2.2, step * 0.7);
        block(t, m.x, m.y, wide, 0.12, an, y, y + 2.2, metal);
        const cn = at(s, 0.75);
        block(t, cn.x, cn.y, wide + 1.2, 1.5, an, y + 2.45, y + 2.6, pale, true);
        const st = at(s, 0.7);
        block(t, st.x, st.y, wide + 0.8, 1.4, an, floor - PLINTH - 0.8, floor - 0.03, rgb('#a5a29b'));
        continue;
      }
      if (!flats || e.L < 9 || (i + seed) % 4 > 1) continue;
      // балконы — столбцами, со второго этажа; часть застеклена
      for (let f = 1; f < b.floors; f++) {
        const y = floor + f * floorH;
        const w = step * 0.92;
        const c = at(s, 0.5);
        block(t, c.x, c.y, w, 1, an, y - 0.12, y + 1.05, rail, true);
        if (cityHash(`${b.id}${k}${i}${f}`) < 0.6) {
          const g = at(s, 0.47);
          block(t, g.x, g.y, w - 0.08, 0.94, an, y + 1.05, y + floorH - 0.25, glass);
          const r = at(s, 0.5);
          block(t, r.x, r.y, w, 1, an, y + floorH - 0.25, y + floorH - 0.17, pale, true);
        }
      }
    }
  });
  if (!hasPitchedRoof(b) && b.area > 150) {
    // на крыше: выходы лифтов у высоких домов, вентшахты у всех
    const r = b.rect;
    const c = Math.cos((r.angle * Math.PI) / 180);
    const s = Math.sin((r.angle * Math.PI) / 180);
    const count = Math.max(1, Math.round(r.w / 22));
    for (let i = 0; i < count; i++) {
      const u = ((i + 0.5) / count - 0.5) * r.w;
      const x = r.x + u * c;
      const y = r.y + u * s;
      if (!inside(b.points, x, y, 3)) continue;
      if (b.floors >= 7) block(t, x, y, 5, 3.4, r.angle, top, top + 2.6, rgb(b.color, 0.9));
      else block(t, x, y, 1.6, 0.8, r.angle, top, top + 1.3, rgb('#a9a49a'));
    }
  }
  return t;
}

/** Точка внутри контура и не ближе pad к стенам. */
function inside(poly, x, y, pad) {
  let odd = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) odd = !odd;
    const l2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2 || 1;
    const t = Math.max(0, Math.min(1, ((x - a.x) * (b.x - a.x) + (y - a.y) * (b.y - a.y)) / l2));
    if (Math.hypot(a.x + (b.x - a.x) * t - x, a.y + (b.y - a.y) * t - y) < pad) return false;
  }
  return odd;
}

/**
 * Деревья куска квадрата: с карты и посаженные нами — в парках, на газонах и вдоль улиц. Не на домах и дорогах.
 * @param part { x, y, size } — кусок; без него — весь квадрат
 * @returns [{ x, y, r }] — r: радиус кроны
 */
export function cityTrees(tile, limit = 700, part = tile) {
  const { x: x0, y: y0, size } = part;
  const cell = 9;
  const n = Math.floor(size / cell);
  const touches = (b) => b.minX < x0 + size + 60 && b.maxX > x0 - 60 && b.minY < y0 + size + 60 && b.maxY > y0 - 60;
  const on = (b, x, y) => x > b.minX && x < b.maxX && y > b.minY && y < b.maxY;
  const boxes = tile.buildings.map((b) => ({ b, r: Math.hypot(b.rect.w, b.rect.d) / 2 + 7 })).filter(({ b, r }) => touches({ minX: b.x - r, maxX: b.x + r, minY: b.y - r, maxY: b.y + r }));
  const roads = tile.roads
    .flatMap((r) => r.points.slice(1).map((q, i) => ({ a: r.points[i], b: q, bb: bboxOf([r.points[i], q]), half: r.width / 2, street: ['primary', 'secondary', 'tertiary', 'residential'].includes(r.cls) })))
    .filter((s) => touches(s.bb));
  const areas = tile.areas.map((a) => ({ ...a, bb: bboxOf(a.points) })).filter((a) => touches(a.bb));
  const green = areas.filter((a) => ['park', 'grass', 'yard'].includes(a.kind));
  const own = areas.filter((a) => a.own); // нарисованное человеком важнее карты под ним
  const bare = areas.filter((a) => ['parking', 'pitch', 'water', 'construction', 'playground', 'field'].includes(a.kind));
  /** Сколько метров от точки до края ближайшей дороги и до края ближайшей улицы. */
  const toRoads = (x, y) => {
    let near = Infinity;
    let street = Infinity;
    for (const s of roads) {
      if (s.bb.minX - 14 > x || s.bb.maxX + 14 < x || s.bb.minY - 14 > y || s.bb.maxY + 14 < y) continue;
      const l2 = (s.b.x - s.a.x) ** 2 + (s.b.y - s.a.y) ** 2 || 1;
      const t = Math.max(0, Math.min(1, ((x - s.a.x) * (s.b.x - s.a.x) + (y - s.a.y) * (s.b.y - s.a.y)) / l2));
      const d = Math.hypot(s.a.x + (s.b.x - s.a.x) * t - x, s.a.y + (s.b.y - s.a.y) * t - y) - s.half;
      near = Math.min(near, d);
      if (s.street) street = Math.min(street, d);
    }
    return { near, street };
  };
  // деревья с карты; ширина дорог — по их виду, поэтому дерево с обочины может попасть на асфальт
  const out = tile.trees.filter((p) => p.x >= x0 && p.y >= y0 && p.x < x0 + size && p.y < y0 + size && toRoads(p.x, p.y).near > 0.3).map((p) => ({ ...p, r: 2.6 }));
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const id = `${tile.key}:${x0}:${y0}:${i}:${j}`;
      const roll = cityHash(`${id}t`);
      if (roll > 0.6) continue; // больше ни одна вероятность ниже не даёт
      const x = x0 + (i + 0.15 + cityHash(id) * 0.7) * cell;
      const y = y0 + (j + 0.15 + cityHash(`${id}y`) * 0.7) * cell;
      const { near, street } = toRoads(x, y);
      if (near < 1.8) continue;
      // у домов и дворов — сады, в степи — одинокие деревья
      const lived = boxes.some(({ b }) => Math.abs(b.x - x) < 45 && Math.abs(b.y - y) < 45);
      const top = own.findLast((a) => on(a.bb, x, y) && inside(a.points, x, y, 0));
      const lush = top ? ['park', 'yard'].includes(top.kind) : green.some((a) => on(a.bb, x, y) && inside(a.points, x, y, 0.5));
      if (roll > (street < 7 && lived ? 0.6 : lush ? 0.4 : lived ? 0.13 : 0.008)) continue;
      if (top ? !['park', 'grass', 'yard', 'quarter'].includes(top.kind) : bare.some((a) => on(a.bb, x, y) && inside(a.points, x, y, 0))) continue;
      if (boxes.some(({ b, r }) => Math.hypot(b.x - x, b.y - y) < r && !clearOf(b.points, x, y, 3))) continue;
      out.push({ x, y, r: 1.7 + cityHash(`${id}r`) * 1.8 });
    }
  }
  // лишние убираем равномерно, а не с одного края
  return out.length <= limit ? out : out.filter((_, i) => Math.floor((i * limit) / out.length) !== Math.floor(((i - 1) * limit) / out.length));
}

/** Точка снаружи контура и не ближе pad к нему. */
function clearOf(poly, x, y, pad) {
  const flipped = !inside(poly, x, y, 0);
  if (!flipped) return false;
  return poly.every((a, i) => {
    const b = poly[(i + 1) % poly.length];
    const l2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2 || 1;
    const t = Math.max(0, Math.min(1, ((x - a.x) * (b.x - a.x) + (y - a.y) * (b.y - a.y)) / l2));
    return Math.hypot(a.x + (b.x - a.x) * t - x, a.y + (b.y - a.y) * t - y) >= pad;
  });
}
