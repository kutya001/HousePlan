/**
 * Открытые края перекрытий, когда этажи разной формы. Верхний этаж меньше — над выступом нижнего остаётся
 * терраса: настил, крышка по верху стены и ограда. Верхний нависает — снизу его закрывает плита с подшивкой.
 * У нижнего этажа с наклонными стенами берётся контур по их верху.
 * Ничего этого в проекте нет: всё считается из контуров двух соседних этажей, одинаково для 3D, прогулки, плана и сметы.
 */
import { bboxOf, insetPolygon, isSimplePolygon, pointInPolygon, polygonArea, projectOnSegment } from '../core/geometry.js';
import { getLevel, groundLevel, isBasement, levelIndex } from '../model/project.js';
import { RAIL_STYLES, terraceRail } from '../model/railings.js';
import { topWalls } from './lean.js';
import { clipPolygon, cutPolygon, partsArea } from './polygonCut.js';
import { levelFootprints, levelYards } from './roomDetect.js';
import { roofOutline } from './roofGeometry.js';

/** Высота ограды террасы и толщина парапета, м. */
export const TERRACE_RAIL_H = 1.1;
export const PARAPET_T = 0.2;

/** Уже этого — не терраса, а полка: ограда на ней не нужна, м. */
const WALKABLE = 0.9;
/** Короче этого ограды не бывает: на острых уголках закрученной башни ходить негде, м. */
const RAIL_MIN = 2;
/** Крышка стены выступает из неё на столько, м: грани не совпадают, а вода капает мимо фасада. */
const COPING_OUT = 0.045;
/** Обрезки тоньше этого — погрешность контуров, м. */
const THIN = 0.02;

const wide = (p) => {
  const len = [p.outer, ...p.holes].reduce((s, l) => s + l.reduce((q, a, i) => q + Math.hypot(l[(i + 1) % l.length].x - a.x, l[(i + 1) % l.length].y - a.y), 0), 0);
  return (partsArea([p]) * 2) / (len || 1) > THIN;
};
const inPart = (p, part) => pointInPolygon(p, part.outer) && !part.holes.some((h) => pointInPolygon(p, h));
const cut = (polys, holes) => {
  const list = polys.flatMap((q) => {
    const bb = bboxOf(q);
    const near = holes.filter((h) => ((b) => b.minX < bb.maxX && b.maxX > bb.minX && b.minY < bb.maxY && b.maxY > bb.minY)(bboxOf(h)));
    return cutPolygon(q, near);
  });
  return list.filter(wide);
};
/** Контур, раздвинутый наружу; на узких изломах — как был. */
function grow(poly, d) {
  const out = insetPolygon(poly, poly.map(() => -d));
  return isSimplePolygon(out) ? out : poly;
}

/**
 * @returns {null | {
 *   decks: [{outer, holes}] — настил над нижним этажом, area — его площадь,
 *   coping: [{outer, holes}] — крышка по верху стен нижнего этажа,
 *   rails: [[{x, y}]] — ломаные ограды, soffits — подшивка под нависающей частью,
 *   lips: [{outer, holes}] — торец плиты под стенами нависающей части, over — площадь нависания }}
 */
export function openSlabs(project, levelId) {
  const i = levelIndex(project, levelId);
  const level = getLevel(project, levelId);
  const low = project.levels[i - 1];
  if (i < 1 || !level || isBasement(level)) return null;
  const at = (l) => project.walls.filter((w) => w.levelId === l.id);
  const roomsOf = (l) => project.rooms.filter((r) => r.levelId === l.id);
  const [rooms, lowRooms] = [roomsOf(level), roomsOf(low)];
  // этаж ещё без пола или нижний пуст — закрывать рано
  if (!rooms.length || !at(level).length) return null;
  const upAxis = levelFootprints(at(level), { rooms, axis: true });
  if (!upAxis.length) return null;
  const upFace = levelFootprints(at(level), { rooms });
  const lowWalls = topWalls(project, low.id);
  const lowAxis = levelFootprints(lowWalls, { rooms: lowRooms, axis: true });
  const lowFace = levelFootprints(lowWalls, { rooms: lowRooms });
  const upYards = levelYards(project, level.id);
  const lowYards = levelYards(project, low.id);
  const roofs = project.roofs.filter((r) => r.levelId === low.id).map((r) => roofOutline({ ...r, overhang: 0 }));
  const floors = rooms.map((r) => r.points);

  // двор верхнего этажа над нижним — такая же терраса, только внутри дома
  const court = upYards.flatMap((y) => lowAxis.flatMap((l) => clipPolygon(y.axis, l))).flatMap((p) => cut([p.outer], [...p.holes, ...lowYards.map((y) => y.axis), ...roofs, ...floors]));
  const ground = level === groundLevel(project);
  const yard = lowYards.map((y) => y.axis);
  const decks = ground ? court : [...cut(lowAxis, [...upAxis, ...yard, ...roofs, ...floors]), ...court];
  const area = partsArea(decks);
  if (ground) return decks.length ? { decks, area, coping: [], rails: [], soffits: [], lips: [], over: 0 } : null;

  // крышка — полосой по стене нижнего этажа, с напуском наружу
  const half = Math.max(0.05, ...at(low).filter((w) => w.kind === 'exterior').map((w) => w.thickness / 2));
  const strip = (outer, hole) => (isSimplePolygon(hole) && polygonArea(hole) < polygonArea(outer) ? cutPolygon(outer, [hole]) : []);
  const bands = decks.length
    ? [
        ...lowAxis.flatMap((p) => strip(grow(p, half + COPING_OUT), insetPolygon(p, p.map(() => half + 0.01)))),
        ...lowYards.flatMap((y) => strip(grow(y.axis, half + 0.01), insetPolygon(y.axis, y.axis.map(() => half + COPING_OUT)))),
      ]
    : [];
  // у края крыши и у чужого этажа крышки нет
  const coping = bands.flatMap((b) => cut([b.outer], [...b.holes, ...upFace, ...roofs, ...floors])).concat(upYards.flatMap((y) => bands.flatMap((b) => clipPolygon(y.open, b.outer).flatMap((p) => cut([p.outer], [...p.holes, ...b.holes])))));

  // нависание: пятно верхнего этажа за пределами стен нижнего и над его дворами
  const open = lowYards.map((y) => y.open);
  const over = [
    ...cut(upFace, [...lowFace, ...upYards.map((y) => y.open)]),
    ...open.flatMap((y) => upFace.flatMap((u) => clipPolygon(y, u))).flatMap((p) => cut([p.outer], [...p.holes, ...upYards.map((y) => y.open)])),
  ];
  const voids = (project.voids || []).filter((v) => v.levelId === level.id).map((v) => v.points);
  // под полом — подшивка, под самими стенами — торец плиты: полосы не перекрываются
  const under = floors.flatMap((f) => over.flatMap((p) => clipPolygon(f, p.outer).flatMap((q) => cut([q.outer], [...q.holes, ...p.holes, ...voids]))));
  const lips = over.flatMap((p) => cut([p.outer], [...p.holes, ...floors]));
  if (!decks.length && !over.length) return null;
  const solid = [...upAxis.filter(Boolean), ...floors, ...roofs];
  const rails = terraceRail(level) === 'none' ? [] : railLines(decks, (p) => solid.some((q) => pointInPolygon(p, q)) && !upYards.some((y) => pointInPolygon(p, y.axis)), upAxis);
  return { decks, area, coping, rails, soffits: under, lips, over: partsArea(under) + partsArea(lips) };
}

/** Края настила, за которыми пусто и у которых есть где стоять. */
function railLines(decks, blocked, upAxis) {
  const lines = [];
  for (const part of decks) {
    for (const loop of [part.outer, ...part.holes]) {
      const own = [];
      loop.forEach((a, i) => {
        const b = loop[(i + 1) % loop.length];
        const L = Math.hypot(b.x - a.x, b.y - a.y);
        if (L < 0.05) return;
        const d = { x: (b.x - a.x) / L, y: (b.y - a.y) / L };
        // внешний контур обходится против часовой, дыра — по часовой: настил всегда слева от хода
        const inn = { x: -d.y, y: d.x };
        const at = (s, k) => ({ x: a.x + d.x * s + inn.x * k, y: a.y + d.y * s + inn.y * k });
        const free = (s) => {
          if (blocked(at(s, -0.12)) || decks.some((q) => inPart(at(s, -0.12), q))) return false;
          if (upAxis.some((q) => q.some((p, k) => projectOnSegment(at(s, 0), p, q[(k + 1) % q.length]).dist < 0.02))) return false;
          return inPart(at(s, 0.05), part) && [WALKABLE * 0.5, WALKABLE].every((k) => decks.some((q) => inPart(at(s, k), q)));
        };
        const n = Math.max(1, Math.round(L / 0.2));
        let from = null;
        for (let k = 0; k <= n; k++) {
          const ok = k < n && free(((k + 0.5) * L) / n);
          if (ok && from === null) from = k;
          if (!ok && from !== null) {
            if (k - from > 1 || n < 3) own.push([at((from * L) / n, 0), at((k * L) / n, 0)]);
            from = null;
          }
        }
      });
      lines.push(...chainUp(own));
    }
  }
  return lines;
}

/** Отрезки, сходящиеся концами, — в ломаные. */
function chainUp(segs) {
  const meet = (p, q) => Math.hypot(p.x - q.x, p.y - q.y) < 1e-3;
  const out = [];
  for (const s of segs) {
    const prev = out.at(-1);
    if (prev && meet(prev.at(-1), s[0])) prev.push(s[1]);
    else out.push([...s]);
  }
  if (out.length > 1 && meet(out.at(-1).at(-1), out[0][0])) out[0] = [...out.pop(), ...out[0].slice(1)];
  return out.filter((l) => l.slice(1).reduce((s, p, i) => s + Math.hypot(p.x - l[i].x, p.y - l[i].y), 0) > RAIL_MIN);
}

/** Стиль перил террасы для railingMesh; у парапета своего поручня нет. */
export const terraceLook = (level) => (RAIL_STYLES[terraceRail(level)] ? { railStyle: terraceRail(level) } : null);

/** Есть ли в точке настил террасы этого этажа. */
export function deckAt(slabs, p) {
  return !!slabs?.decks.some((d) => inPart(p, d));
}
