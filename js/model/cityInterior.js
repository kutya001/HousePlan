/**
 * Здание города изнутри: обычный проект дома — стены, окна, двери, лестницы, лифт, комнаты и мебель, —
 * построенный по контуру, этажам и виду здания. По нему собираются и сцена, и тела для прогулки.
 * Стены, окна и двери стоят там же, где они нарисованы на фасаде (geometry/cityFacade.js). Без DOM и без three.
 */
import { insetPolygon, isSimplePolygon, pointInPolygon, polygonArea, polygonSignedArea, rotate } from '../core/geometry.js';
import { buildingBalconies, buildingEdges, buildingEntries, buildingFront, buildingLevels } from '../geometry/cityFacade.js';
import { createItem, createOpening, createRoom, createStair, createVoid, createWall } from './factories.js';
import { createEmptyProject, createLevel, renumberLevels } from './project.js';
import { detachTopStorey } from './operations.js';
import { buildingUse, layoutFloor, planDoors, sharedWalls } from './cityRooms.js';
import { cityHash } from './city.js';
import { furnishRoom, roomFloor, roomName } from './cityFurniture.js';
import { floorProgram, hasSign, storeKind } from './mallPlan.js';

const T = 0.3; // наружная стена
const PART = 0.12; // перегородка
const SLAB = 0.3;

/** Окно по облику: ширина — доля шага, низ и верх — доли высоты этажа, как на рисунке фасада. */
const WINDOWS = {
  panel: { w: 0.52, sill: 0.3, h: 0.5 },
  brick: { w: 0.46, sill: 0.28, h: 0.52 },
  plaster: { w: 0.6, sill: 0.24, h: 0.58 },
  glass: { w: 0.9, sill: 0.1, h: 0.72, frame: '#6d7a82' },
  public: { w: 0.6, sill: 0.22, h: 0.58 },
  private: { w: 0.44, sill: 0.3, h: 0.5 },
  industrial: { w: 0.7, sill: 0.62, h: 0.24, frame: '#7d8488' },
};
const FACADE = { brick: 'brick' };

/**
 * @param b — здание с правками (buildingView); front — стена со входом
 * @returns {{ project, origin: { x, y }, base, use }} проект — в метрах от origin, стороны света — как у города;
 *   base — высота его нуля (пол первого этажа) в городе
 */
export function interiorProject(b, groundAt, front) {
  const steps = interiorSteps(b, groundAt, front);
  for (;;) {
    const s = steps.next();
    if (s.done) return s.value;
  }
}

/** То же по этажам: у большого здания планировка занимает заметную долю секунды. */
export function* interiorSteps(b, groundAt, front = buildingFront(b)) {
  const { floor, floorH } = buildingLevels(b, groundAt);
  const use = b.use || buildingUse(b);
  const edges = buildingEdges(b);
  const entry = buildingEntries(b, groundAt, front).list;
  const e0 = edges[front];
  const angle = Math.atan2(e0.uy, e0.ux);
  // оси: x — вдоль стены со входом, y — внутрь
  const local = (p) => rotate({ x: p.x - e0.p.x, y: p.y - e0.p.y }, -angle);
  const contour = b.points.map(local);
  const axis = axisOf(contour);
  const y0 = (axis[front].y + axis[(front + 1) % axis.length].y) / 2;

  const project = createEmptyProject(b.name || 'Здание');
  project.foundation = 0;
  project.facade = FACADE[b.look] || 'plaster';
  project.site.fence.enabled = false;
  const n = b.floors;
  // у торговых и бизнес-центров этажи разные, у остальных одинаковые: первый, типовой и последний
  const program = floorProgram(b, use);
  const repeats = program ? program.map((f) => f.repeat) : n > 1 ? [1, n - 1] : [1];
  project.levels = repeats.map((k, i) => createLevel(i, { height: floorH - SLAB, slab: SLAB, ...(k > 1 && { repeat: k }) }));
  renumberLevels(project);

  const piers = { x: [], y: [] };
  contour.forEach((p, i) => {
    const q = contour[(i + 1) % contour.length];
    const a = Math.abs(q.y - p.y) < 0.15 * edges[i].L ? 'x' : Math.abs(q.x - p.x) < 0.15 * edges[i].L ? 'y' : null;
    if (a) for (let k = 1; k < edges[i].bays; k++) piers[a].push(p[a] + ((q[a] - p[a]) * k) / edges[i].bays);
  });
  const floorPlan = (f) => {
    const plan = layoutFloor(axis, entry.map((d) => d.s), y0, { use, floors: n, floorH, area: b.area, piers, program: program?.[f], seed: `${b.id}${f}`, open: use === 'store' ? storeKind(b) : null });
    const { cells } = plan;
    const { walls: runs, pairs } = sharedWalls(cells, axis);
    // отсчёт — от вестибюля: помещение сразу за входной дверью
    const behind = (x) => cells.find((c) => pointInPolygon({ x, y: y0 + 0.4 }, c.poly)) || cells[0];
    const starts = entry.map((d) => behind(d.s).id);
    return { plan, cells, walls: runs.flatMap((w) => glassParts(w, pairs, cells)), doors: planDoors(cells, pairs, starts, plan.arches, n > 1 ? plan.stairs : []) };
  };
  const same = program ? null : floorPlan(0);
  yield;

  for (const [f, level] of project.levels.entries()) {
    const { plan, cells, walls, doors } = same || floorPlan(f);
    const keep = []; // у дверей и лестниц мебели не место
    const glass = [];
    // перегородки, двери и проёмы в них
    for (const w of walls) {
      const [a, z] = w.axis === 'x' ? [{ x: w.at, y: w.a }, { x: w.at, y: w.b }] : [{ x: w.a, y: w.at }, { x: w.b, y: w.at }];
      const wall = createWall(level.id, a, z, w.glass ? { type: 'glass', thickness: 0.06 } : { type: 'part_block', thickness: PART });
      project.walls.push(wall);
      if (w.glass && use === 'retail') glass.push(zoneAt(w.axis, w.at, (w.a + w.b) / 2, w.b - w.a, 0.6)); // высокие стеллажи витрину не загораживают
      const on = (at, v) => w.axis === (at.axis ?? w.axis) && Math.abs(at.at - w.at) < 0.03 && v > w.a && v < w.b;
      for (const arch of plan.arches) {
        const v = arch.axis === 'x' ? arch.y : arch.x;
        if (!on({ axis: arch.axis, at: arch.axis === 'x' ? arch.x : arch.y }, v)) continue;
        const width = Math.min(arch.width, w.b - w.a - 0.2);
        project.openings.push(createOpening(wall.id, 'arch', { t: v - w.a, width, height: Math.min(2.3, level.height - 0.15) }));
        keep.push(zoneAt(w.axis, w.at, v, width, 1.2));
      }
      for (const d of doors) {
        const { pair } = d;
        if (!on({ axis: pair.axis, at: pair.at }, (pair.a + pair.b) / 2)) continue;
        if (pair.spot == null) {
          const width = pair.b - pair.a - 0.1;
          project.openings.push(createOpening(wall.id, 'arch', { t: (pair.a + pair.b) / 2 - w.a, width, height: level.height - 0.15 }));
          keep.push(zoneAt(w.axis, w.at, (pair.a + pair.b) / 2, width, 0.8));
          continue;
        }
        const o = doorOf(cells[d.from], cells[d.to], pair, level.height);
        project.openings.push(createOpening(wall.id, o.kind, { t: o.at - w.a, ...o.opts }));
        keep.push(zoneAt(w.axis, w.at, o.at, o.opts.width, 1));
        if (o.sign) project.items.push(createItem(level.id, 'shop_sign', ...signAt(w, o), { onLevel: true }));
      }
    }
    // лестницы и лифты
    if (n > 1) {
      const last = !!program && f === project.levels.length - 1; // выше последнего этажа идти некуда: лестницы там нет
      for (const s of plan.stairs) {
        if (!last) project.stairs.push(createStair(level.id, s.x, s.y, { shape: s.shape, rotation: s.rotation, width: s.width, length: s.length, pair: s.pair }));
        const [hw, hl] = s.rotation % 180 ? [s.length / 2, s.width / 2] : [s.width / 2, s.length / 2];
        keep.push({ minX: s.x - hw - 0.7, maxX: s.x + hw + 0.7, minY: s.y - hl - 0.7, maxY: s.y + hl + 0.7 });
      }
      for (const l of plan.lifts) {
        project.items.push(createItem(level.id, 'lift', l.x, l.y, { rotation: 0, h: level.height, ...(l.liftKind ? { w: l.w, d: l.d, liftKind: l.liftKind, color: '#8fa3ad' } : {}) }));
        keep.push({ minX: l.x - 1, maxX: l.x + 1, minY: l.y - 1, maxY: l.y + 2.2 });
      }
    }
    // атриум: на первом этаже — открытый зал, выше — проём в полу с галереями вокруг
    for (const points of f ? plan.voids : []) {
      project.voids.push(createVoid(level.id, points));
      const xs = points.map((p) => p.x);
      const ys = points.map((p) => p.y);
      keep.push({ minX: Math.min(...xs) - 0.2, maxX: Math.max(...xs) + 0.2, minY: Math.min(...ys) - 0.2, maxY: Math.max(...ys) + 0.2 });
      // над атриумом известного центра — стеклянный фонарь, а не глухая крыша
      if (b.mark?.params?.skylight && level === project.levels.at(-1)) {
        const [x0, x1, y0v, y1v] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
        project.items.push(createItem(level.id, 'atrium_roof', (x0 + x1) / 2, (y0v + y1v) / 2, { w: x1 - x0 + 0.7, d: y1v - y0v + 0.7, h: 2.2, color: '#eef0f0' }));
      }
    }
    // наружные стены с окнами
    const balconies = f ? buildingBalconies(b, front) : [];
    axis.forEach((p, i) => {
      const q = axis[(i + 1) % axis.length];
      const L = Math.hypot(q.x - p.x, q.y - p.y);
      if (L < 0.02) return;
      // комнаты — со стороны A, улица — со стороны B
      const wall = Object.assign(createWall(level.id, p, q, { thickness: T }), { colorB: b.color });
      project.walls.push(wall);
      const [ux, uy] = [(q.x - p.x) / L, (q.y - p.y) / L];
      const shift = (contour[i].x - p.x) * ux + (contour[i].y - p.y) * uy; // начало контура вдоль оси стены
      const ends = walls.flatMap((w) => (w.axis === 'x' ? [{ x: w.at, y: w.a }, { x: w.at, y: w.b }] : [{ x: w.a, y: w.at }, { x: w.b, y: w.at }]))
        .filter((c) => Math.abs((c.x - p.x) * -uy + (c.y - p.y) * ux) < 0.05)
        .map((c) => (c.x - p.x) * ux + (c.y - p.y) * uy);
      const at = (t, w, deep) => {
        const [x, y] = [p.x + ux * t, p.y + uy * t];
        const [hx, hy] = [Math.abs(ux) * (w / 2) + Math.abs(uy) * deep, Math.abs(uy) * (w / 2) + Math.abs(ux) * deep];
        return { minX: x - hx, maxX: x + hx, minY: y - hy, maxY: y + hy };
      };
      const taken = [];
      if (i === front && !f) {
        for (const d of entry) {
          const t = d.s + shift;
          project.openings.push(createOpening(wall.id, 'door', { t, ...entryLook(b, d) }));
          taken.push([t - d.wide / 2 - 0.2, t + d.wide / 2 + 0.2]);
          keep.push({ ...at(t, d.wide + 0.2, 1.3), pass: { x: p.x + ux * t, y: p.y + uy * t } });
        }
      }
      const { bays } = edges[i];
      const step = edges[i].L / (bays || 1);
      const look = WINDOWS[b.look] || WINDOWS.plaster;
      const h = Math.min(level.height - 0.35, floorH * look.h);
      const sill = Math.min(level.height - 0.2 - h, Math.max(b.look === 'glass' ? 0.25 : 0.5, Math.min(b.look === 'industrial' ? 9 : 1.4, floorH * look.sill)));
      for (let k = 0; k < bays && h > 0.4; k++) {
        const c = (k + 0.5) * step + shift;
        const balcony = balconies.find((x) => x.edge === i && x.bay === k);
        const half = balcony ? Math.min(1.1, balcony.w / 2 - 0.1) : Math.max(0.3, (step * look.w) / 2);
        const span = gap(c - half, c + half, ends, [...taken], L);
        if (!span) continue;
        let [a, z] = span;
        if (balcony && z - a > 0.85 && sill > 0.3) {
          // на балкон — стеклянная дверь, рядом окно
          project.openings.push(createOpening(wall.id, 'door', { t: a + 0.4, width: 0.8, height: Math.min(2.1, level.height - 0.2), leaf: 'glazed', flipSide: false }));
          keep.push(at(a + 0.4, 1, 1));
          a += 0.95;
          if (z - a < 0.5) continue;
        }
        const width = z - a;
        project.openings.push(createOpening(wall.id, 'window', { t: (a + z) / 2, width, height: h, sill, style: width < 0.9 ? 'single' : width < 1.9 ? 'double' : 'triple', ...(look.frame ? { frameColor: look.frame } : {}) }));
        glass.push(at((a + z) / 2, width, 0.6));
      }
    });
    yield;
    // помещения и мебель
    for (const c of cells) {
      const kind = f ? { lobby: 'corridor', atrium: 'gallery' }[c.kind] || c.kind : c.kind;
      project.rooms.push(createRoom(level.id, c.poly, { name: c.name || roomName(kind), floor: roomFloor(kind) }));
      for (const { type, x, y, ...opts } of furnishRoom({ ...c, kind, mall: use, food: program?.[f].food }, keep, glass, `${b.id}${c.id}${f}`, cells.length)) project.items.push(createItem(level.id, type, x, y, { ...opts, onLevel: true }));
    }
    yield;
  }
  if (!program && n > 2) {
    const top = detachTopStorey(project, project.levels[1].id);
    project.stairs = project.stairs.filter((s) => s.levelId !== top.id);
  } else if (!program && n === 2) project.stairs = project.stairs.filter((s) => s.levelId === project.levels[0].id);
  const origin = { x: b.rect.x, y: b.rect.y };
  moveProject(project, (angle * 180) / Math.PI, { x: e0.p.x - origin.x, y: e0.p.y - origin.y });
  return { project, origin, base: floor, use };
}

const HALLS = new Set(['atrium', 'corridor', 'lobby']);
const WORK = new Set(['open', 'meeting']);
/** Помещение без двери: из прохода — сразу внутрь. */
const OPEN = { foodcourt: 9, market: 5, arcade: 4, reception: 4 };

/** Витрина: стена магазина у прохода — стеклянная; у офисов — вдоль атриума, у рабочих залов и переговорных — везде. */
function glassParts(w, pairs, cells) {
  const cuts = [];
  for (const p of pairs) {
    if (p.axis !== w.axis || Math.abs(p.at - w.at) > 0.03) continue;
    const kinds = p.cells.map((id) => cells[id].kind);
    const hall = kinds.find((k) => HALLS.has(k));
    const room = kinds.find((k) => !HALLS.has(k));
    if (!hall || !room || !(hasSign(room) || WORK.has(room) || (hall === 'atrium' && ['shop', 'office'].includes(room)))) continue;
    const [a, b] = [Math.max(w.a, p.a), Math.min(w.b, p.b)];
    if (b - a > 0.5) cuts.push([a, b]);
  }
  const out = [];
  let at = w.a;
  for (const [a, b] of cuts.sort((p, q) => p[0] - q[0])) {
    if (a - at > 0.05) out.push({ ...w, a: at, b: a });
    out.push({ ...w, a, b, glass: true });
    at = b;
  }
  if (w.b - at > 0.05) out.push({ ...w, a: at });
  return out;
}

/** Оси наружных стен: контур, сдвинутый внутрь на половину стены. У контура с мелкими уступами — сам контур. */
function axisOf(contour) {
  const inner = insetPolygon(contour, contour.map(() => T / 2));
  const same = inner.every((p, i) => {
    const [q, a, c] = [inner[(i + 1) % inner.length], contour[i], contour[(i + 1) % contour.length]];
    return (q.x - p.x) * (c.x - a.x) + (q.y - p.y) * (c.y - a.y) > 0;
  });
  return same && polygonSignedArea(inner) > 0 && polygonArea(inner) > 0.5 * polygonArea(contour) && isSimplePolygon(inner) ? inner : contour;
}

/** Место у двери или проёма, которое должно быть свободно; pass — сам проём: к нему нужен проход через комнату. */
function zoneAt(axis, at, v, width, deep) {
  const w = width / 2 + 0.1;
  const pass = axis === 'x' ? { x: at, y: v } : { x: v, y: at };
  return axis === 'x' ? { minX: at - deep, maxX: at + deep, minY: v - w, maxY: v + w, pass } : { minX: v - w, maxX: v + w, minY: at - deep, maxY: at + deep, pass };
}

/** Окно между перегородками, дверями и углами: самый широкий свободный промежуток. */
function gap(a, z, ends, taken, L) {
  let spans = [[Math.max(a, T + 0.05), Math.min(z, L - T - 0.05)]];
  for (const [p, q] of [...ends.map((t) => [t - PART / 2 - 0.08, t + PART / 2 + 0.08]), ...taken]) {
    spans = spans.flatMap(([x, y]) => (q <= x || p >= y ? [[x, y]] : [[x, p], [q, y]]));
  }
  const best = spans.sort((x, y) => y[1] - y[0] - (x[1] - x[0]))[0];
  return best && best[1] - best[0] >= 0.5 ? best : null;
}

/** Где и какой висит вывеска: над входом, со стороны прохода. @returns [x, y, свойства] */
function signAt(w, { at, sign }) {
  const { side, text, width, elevation, color } = sign;
  const off = w.at + side * 0.13;
  const [x, y, rotation] = w.axis === 'x' ? [off, at, side > 0 ? 270 : 90] : [at, off, side > 0 ? 0 : 180];
  return [x, y, { rotation, text, w: width, h: 0.45, elevation, color }];
}

const PLATES = ['#1f2a36', '#7b2136', '#0f5c4a', '#d9822b', '#2b4c9b', '#f1ede4', '#5a2a6b', '#c23b3b', '#e8c547', '#2f2f2f'];

/** Вход в магазин: широкий проём без двери и вывеска над ним со стороны прохода. */
function shopFront(shop, hall, pair, height) {
  const L = pair.b - pair.a;
  const width = Math.min(OPEN[shop.kind] || 2.4, L - 0.5);
  const elevation = Math.min(2.5, height - 0.55);
  const half = width / 2 + 0.15;
  const at = Math.max(pair.a + half, Math.min(pair.b - half, OPEN[shop.kind] ? (pair.a + pair.b) / 2 : pair.spot + 0.8));
  const side = pointInPolygon(pair.axis === 'x' ? { x: pair.at + 0.3, y: at } : { x: at, y: pair.at + 0.3 }, hall.poly) ? 1 : -1;
  const color = PLATES[Math.floor(cityHash(shop.name || shop.kind) * PLATES.length)];
  return { kind: 'arch', at, opts: { width, height: elevation - 0.08 }, sign: { side, text: shop.name, width: Math.min(L - 0.3, Math.max(1.6, Math.min(3.4, 0.6 + (shop.name || '').length * 0.2))), elevation, color } };
}

/** Дверь между помещениями: вид и место в общей стене. */
function doorOf(a, b, pair, height) {
  const [shop, hall] = hasSign(a.kind) ? [a, b] : [b, a];
  if (hasSign(shop.kind) && HALLS.has(hall.kind) && pair.b - pair.a > 1.9) return shopFront(shop, hall, pair, height);
  const kinds = [a.kind, b.kind];
  const has = (...list) => list.some((k) => kinds.includes(k));
  const L = pair.b - pair.a;
  let opts = { width: 0.9, height: 2.05 };
  if (a.zone !== b.zone) opts = { width: 0.95, height: 2.05, leaf: 'metal' };
  else if (has('bath', 'wc', 'closet')) opts = { width: 0.75, height: 2 };
  else if (has('shop', 'clothes', 'cafe', 'assembly', 'prayer', 'museum', 'gym', 'waiting') && L > 2.4) opts = { width: 1.8, height: 2.3, style: 'double', leaf: has('assembly', 'prayer') ? 'panel' : 'glass' };
  else if (has('workshop') && L > 2.4) opts = { width: 1.6, height: 2.3, style: 'double', leaf: 'metal' };
  else if (has('office', 'meeting', 'open')) opts = { width: 0.9, height: 2.05, leaf: 'glazed' };
  opts.width = Math.min(opts.width, L - 0.3);
  opts.height = Math.min(opts.height, height - 0.15);
  const half = opts.width / 2 + 0.1;
  return { kind: 'door', at: Math.max(pair.a + half, Math.min(pair.b - half, pair.spot)), opts };
}

/** Входная дверь по виду здания. */
function entryLook(b, d) {
  const size = { width: d.wide, height: d.h };
  if (b.kind === 'garage' && d.wide > 2) return { ...size, style: 'garage_swing', color: '#6f7a80' };
  if (['private', 'plain'].includes(b.look)) return { ...size, leaf: 'metal', color: '#5b4a3c' };
  if (b.kind === 'apartments') return { ...size, style: d.wide > 1.2 ? 'double' : 'single', leaf: 'metal', color: '#4a5257' };
  return { ...size, style: d.wide > 1.2 ? 'double' : 'single', leaf: 'glass' };
}

/** Повернуть и сдвинуть проект целиком: стены, комнаты, лестницы, предметы, крыши. */
export function moveProject(project, angle, by) {
  const a = (angle * Math.PI) / 180;
  const go = (p) => {
    const q = rotate(p, a);
    return { x: q.x + by.x, y: q.y + by.y };
  };
  for (const w of project.walls) {
    const [p, q] = [go({ x: w.x1, y: w.y1 }), go({ x: w.x2, y: w.y2 })];
    Object.assign(w, { x1: p.x, y1: p.y, x2: q.x, y2: q.y });
  }
  for (const r of [...project.rooms, ...project.zones, ...(project.voids || [])]) r.points = r.points.map(go);
  for (const o of [...project.stairs, ...project.items, ...project.roofs]) Object.assign(o, go(o), { rotation: ((((o.rotation || 0) + angle) % 360) + 360) % 360 });
  if (project.site?.boundary) project.site.boundary = project.site.boundary.map(go);
  return project;
}
