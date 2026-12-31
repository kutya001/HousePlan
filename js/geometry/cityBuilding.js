/**
 * Здание города в треугольниках. Без DOM и без three: массивы проверяются в node.
 *
 * Три уровня: простая коробка (simple) — без цоколя и парапета, вдали; shell — коробка с крышей, окна на ней нарисованы текстурой;
 * details — балконы, подъезды, надстройки на крыше: добавляются поверх коробки вблизи.
 * Стена в текстуре — сетка «шаг окна × этаж»: 1 по u — BAYS шагов, 1 по v — FLOORS этажей.
 */
import { bboxOf, insetPolygon, polygonSignedArea } from '../core/geometry.js';
import { Tris, block, flat, rgb, slope, wall } from './cityTris.js';
import { BALCONY, atEdge, baysOf, buildingBalconies, buildingEdges, buildingEntries, buildingFront, buildingLevels, patch } from './cityFacade.js';
import { chimney, facadeDetails, roofDetails, shiny } from './cityDetails.js';
import { formShell } from './cityFormMesh.js';
import { PARAPET, roofCap } from './cityRoof.js';
import { cityHash } from '../model/city.js';

export { buildingLevels };

export const BAYS = 8;
export const FLOORS = 8;

const ROOFS = ['#7d4a3a', '#6b5146', '#5f6a70', '#8a5a44', '#4f6b5a'];

/** Скатная ли крыша: у частного дома с почти прямоугольным планом. */
export const hasPitchedRoof = (b) => b.look === 'private' && !b.tiers && b.floors <= 3 && b.rect.fill > 0.72 && b.rect.d < 16;

/**
 * Коробка здания. simple — для средней дали: без цоколя, парапета, столбов и подшивки крыши;
 * open — без стен этажей: внутри здания гуляют, стены с окнами строит CityInterior; у здания необычной формы так открыты только нижние
 * этажи с одинаковым контуром.
 * holes — вырезы в плоской крыше под стеклянные фонари.
 * pit(x, y) — здесь выемка тоннеля: столб навеса встанет у её края.
 * @returns {{ wall: Tris, plain: Tris }} wall — с окнами (материал облика), plain — всё остальное, цвет в вершинах
 */
export function buildingShell(b, groundAt, { simple = false, open = false, pit = null, holes = [] } = {}) {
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
    const post = (p, i) => {
      if (!pit?.(p.x, p.y)) return p;
      const sides = [inner[(i + 1) % n], inner[(i + n - 1) % n]].map((q) => ({ q, L: Math.hypot(q.x - p.x, q.y - p.y) || 1 }));
      for (let d = 0.5; d < 30; d += 0.5) for (const { q, L } of sides) {
        const e = { x: p.x + ((q.x - p.x) * d) / L, y: p.y + ((q.y - p.y) * d) / L };
        if (d < L && !pit(e.x, e.y)) return e;
      }
      return null;
    };
    for (const p of inner.map(post)) if (p) block(out.plain, p.x, p.y, 0.2, 0.2, b.rect.angle, low, top - 0.25, rgb('#7d8489'));
    return out;
  }
  if (b.tiers || b.glass) {
    formShell(out, b, buildingLevels(b, groundAt), { simple, open });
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
    if (open) {
      // стены этажей — настоящие
    } else if (bays) wall(out.wall, p, q, simple ? low : floor, top, color, [from('u', BAYS), from('v', FLOORS), bays / BAYS, b.floors / FLOORS]);
    else wall(out.plain, p, q, simple ? low : floor, top, color);
  });
  if (pitched) {
    pitchedRoof(out.plain, b, top, rgb(ROOFS[Math.floor(cityHash(`${b.id}r`) * ROOFS.length)]), color, simple);
    if (!simple) flat(out.plain, pts, top - 0.02, color); // контур бывает больше прямоугольника крыши — дыры сверху не видно
    return out;
  }
  roofCap(out.plain, pts, top, parapet, b.look === 'industrial' ? '#9aa3a6' : '#77756f', b.color, holes);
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
  const y0 = top - drop + 0.03; // чуть выше стены: её край не просвечивает сквозь скат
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
      const g = [at(u, -r.d / 2, top - 0.02), at(u, r.d / 2, top - 0.02), at(u, 0, y1 - 0.04)];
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

/**
 * Подробности вблизи: балконы, входы с козырьком и крыльцом, пояса, витрины, надстройки на крыше; full — ещё и рамы окон, трубы,
 * кондиционеры, буквы вывесок: их видно только рядом.
 * @param front — стена со входом (buildingFront); live — внутри гуляют: двери настоящие, на балкон можно выйти
 */
export function buildingDetails(b, groundAt, { front = buildingFront(b), live = false, full = true } = {}) {
  const t = new Tris();
  if (b.look === 'canopy') return t;
  const { low, floor, top, floorH } = buildingLevels(b, groundAt);
  const rail = rgb(b.color, 0.86);
  const pale = rgb('#e9e7e1');
  const glass = rgb('#5d7587');
  const metal = rgb('#4a5257');
  const stone = rgb('#a5a29b');
  const plain = b.look === 'plain';
  const doors = buildingEntries(b, groundAt, front).list;
  const balconies = buildingBalconies(b, front);
  for (const d of doors) {
    const at = (out) => ({ x: d.x + d.out.x * out, y: d.y + d.out.y * out });
    if (!live) {
      const m = at(0.06);
      block(t, m.x, m.y, d.wide, 0.12, d.angle, floor, floor + d.h, metal);
      if (!plain && b.look !== 'private') {
        const g = at(0.125);
        shiny(t, 1, 0.5, () => {
          for (const k of d.wide > 1.2 ? [-1, 1] : [0]) block(t, g.x - (d.out.y * k * d.wide) / 4, g.y + (d.out.x * k * d.wide) / 4, d.wide / (k ? 2 : 1) - 0.24, 0.02, d.angle, floor + 0.35, floor + d.h - 0.16, glass);
        });
      }
    }
    // у узнаваемого здания козырёк и надстройки — в своей модели (landmarkParts)
    if (!plain && !b.mark) {
      const cn = at(0.75);
      block(t, cn.x, cn.y, d.wide + 1.2, 1.5, d.angle, floor + d.h + 0.25, floor + d.h + 0.4, pale, true);
    }
    d.steps.forEach((st, i) => solid(t, st.poly, low, st.y - (i ? 0 : 0.012), stone)); // площадка чуть ниже порога: пол дома с ней не мерцает
  }
  const edges = buildingEdges(b);
  for (const { edge, bay, s, w } of balconies) {
    const e = edges[edge];
    const an = (Math.atan2(e.uy, e.ux) * 180) / Math.PI;
    // балконы — со второго этажа; часть застеклена
    for (let f = 1; f < b.floors; f++) {
      const y = floor + f * floorH;
      const glazed = cityHash(`${b.id}${edge}${bay}${f}`) < 0.6;
      const c = atEdge(e, s, BALCONY / 2);
      if (live) {
        solid(t, patch(e, s - w / 2, s + w / 2, 0, BALCONY), y - 0.12, y - 0.006, rail, true);
        for (const p of balconySides(e, s, w)) solid(t, p, y - 0.006, y + 1.05, rail, true);
      } else block(t, c.x, c.y, w, BALCONY, an, y - 0.12, y + 1.05, rail, true);
      if (!glazed || live) continue;
      const g = atEdge(e, s, 0.47);
      shiny(t, 0.9, 0, () => block(t, g.x, g.y, w - 0.08, 0.94, an, y + 1.05, y + floorH - 0.25, glass));
      if (full && balconies.length * b.floors < 240) {
        for (const k of [-0.5, -0.17, 0.17, 0.5]) {
          const p = atEdge(e, s + k * (w - 0.12), 0.95);
          block(t, p.x, p.y, 0.06, 0.06, an, y + 1.05, y + floorH - 0.25, pale);
        }
      }
      block(t, c.x, c.y, w, BALCONY, an, y + floorH - 0.25, y + floorH - 0.17, pale, true);
    }
  }
  if (plain || b.mark) return t;
  facadeDetails(t, b, { low, floor, top, floorH }, { front, doors, balconies, full, live });
  if (hasPitchedRoof(b)) {
    if (b.area > 45) chimney(t, b, top);
    return t;
  }
  // у башни своей формы крыша занята завершением
  if (b.tiers) return t;
  roofDetails(t, b, top, full, (x, y, pad) => inside(b.points, x, y, pad));
  if (b.area > 150) {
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

/** Ограждение балкона с трёх сторон — тонкие стенки. */
export function balconySides(e, s, w) {
  const [a, b] = [s - w / 2, s + w / 2];
  return [patch(e, a, b, BALCONY - 0.08, BALCONY), patch(e, a, a + 0.08, 0, BALCONY - 0.08), patch(e, b - 0.08, b, 0, BALCONY - 0.08)];
}

/** Призма по контуру; bottom — с нижней гранью. */
function solid(t, poly, y0, y1, color, bottom = false) {
  const pts = polygonSignedArea(poly) < 0 ? [...poly].reverse() : poly;
  pts.forEach((p, i) => wall(t, p, pts[(i + 1) % pts.length], y0, y1, color));
  flat(t, pts, y1, color);
  if (bottom) flat(t, pts, y0, color, false);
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
 * Деревья куска квадрата: со снимков, а где их нет — с карты и посаженные нами: в парках, на газонах и вдоль улиц.
 * Не на домах и дорогах. Если деревья со снимков, сами сажаем только на своих участках.
 * @param part { x, y, size } — кусок; без него — весь квадрат
 * @returns [{ x, y, r, h }] — r: радиус кроны, h: высота, если известна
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
    .concat(
      // под мостом, у самых перил и на съезде в тоннель деревья не растут
      (tile.bridges || []).flatMap((b) => b.points.slice(1).map((q, i) => ({ a: b.points[i], b: q, bb: bboxOf([b.points[i], q]), half: b.side + 1.6, street: false }))),
      (tile.openings || []).flatMap((o) => o.points.slice(1).map((q, i) => ({ a: o.points[i], b: q, bb: bboxOf([o.points[i], q]), half: o.side + 1.6, street: false }))),
    )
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
  const out = tile.trees.filter((p) => p.x >= x0 && p.y >= y0 && p.x < x0 + size && p.y < y0 + size && toRoads(p.x, p.y).near > 0.3).map((p) => ({ ...p, r: p.h ? Math.min(4.8, 0.8 + p.h * 0.17) : 2.6 }));
  if (tile.grown) {
    // крона не проходит сквозь стену: у дома дерево тоньше, а вплотную к нему не растёт
    for (let i = out.length - 1; i >= 0; i--) {
      const p = out[i];
      const gap = Math.min(...boxes.filter(({ b, r }) => Math.hypot(b.x - p.x, b.y - p.y) < r).map(({ b }) => (inside(b.points, p.x, p.y, 0) ? 0 : edgeGap(b.points, p.x, p.y))), 9);
      // на поле и в воде — ошибка снимка
      if (gap < 0.9 || bare.some((a) => ['pitch', 'water'].includes(a.kind) && on(a.bb, p.x, p.y) && inside(a.points, p.x, p.y, 0))) out.splice(i, 1);
      else p.r = Math.min(p.r, gap - 0.1);
    }
  }
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n && (own.length || !tile.grown); i++) {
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
      if (tile.grown && !top) continue;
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
  return flipped && edgeGap(poly, x, y) >= pad;
}

/** От точки до ближайшей стороны контура, м. */
function edgeGap(poly, x, y) {
  let best = Infinity;
  poly.forEach((a, i) => {
    const b = poly[(i + 1) % poly.length];
    const l2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2 || 1;
    const t = Math.max(0, Math.min(1, ((x - a.x) * (b.x - a.x) + (y - a.y) * (b.y - a.y)) / l2));
    best = Math.min(best, Math.hypot(a.x + (b.x - a.x) * t - x, a.y + (b.y - a.y) * t - y));
  });
  return best;
}
