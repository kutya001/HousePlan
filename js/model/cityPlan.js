/**
 * Своё в городе: дороги, кварталы, парки, парковки и дома, которые нарисовал человек. Без DOM и без three.
 *
 * plan = { buildings, roads, areas } — в метрах города, поверх карты; сама карта не меняется:
 * - здание: { id, x, y, w, d, a — поворот, градусы; дальше как у правок здания: kind, floors, look, color, name, house, turn,
 *   form, glass, parts, front };
 * - дорога: { id, cls, width, name, points, lift, deep } — lift, м: это эстакада, она поднимается над улицами (geometry/cityBridges.js);
 *   deep, м: это тоннель, он уходит под улицы (geometry/cityTunnels.js); или то, или другое;
 * - участок: { id, kind, points, fill } — fill { style, seed, tall } только у квартала (quarter): по нему он застраивается;
 *   about — описание словами, если квартал построил ИИ-помощник (тогда fill нет);
 * - q у здания, дороги и участка — id квартала, который их построил: с ним они и исчезают.
 *
 * Что мешает своему, скрывается само (composeTile) и возвращается, когда своё убрали.
 */
import { bboxOf, distToPolygonEdges, isSimplePolygon, pointInPolygon, polygonArea, polygonSignedArea, polygonsOverlap, rectCorners } from '../core/geometry.js';
import { uid } from '../core/ids.js';
import { OVERPASS, ownBridge } from '../geometry/cityBridges.js';
import { TUNNEL, inPits, openStretches, settleTunnels, tunnelPits } from '../geometry/cityTunnels.js';

export const ROAD_KINDS = {
  primary: { name: 'Проспект', width: 18 },
  tertiary: { name: 'Улица', width: 10 },
  residential: { name: 'Жилая улица', width: 7 },
  service: { name: 'Проезд', width: 4.5 },
  footway: { name: 'Дорожка', width: 2.5 },
};

export const AREA_KINDS = {
  quarter: { name: 'Квартал' },
  park: { name: 'Парк' },
  grass: { name: 'Газон' },
  yard: { name: 'Двор, площадь' },
  parking: { name: 'Парковка' },
  playground: { name: 'Детская площадка' },
  pitch: { name: 'Спортплощадка' },
  water: { name: 'Пруд' },
};

export const QUARTER_STYLES = { private: 'Частный сектор', micro: 'Микрорайон', center: 'Центр города' };
export const QUARTER_TALL = ['Пониже', 'Обычная', 'Повыше'];
export const MIN_QUARTER = 1200; // м²: меньше — некуда ставить дома
export const MAX_QUARTER = 800000; // м²: больше — это уже район из нескольких кварталов

/** Заготовки зданий для инструмента «Здание». */
export const BUILDING_PRESETS = {
  house: { name: 'Частный дом', kind: 'house', floors: 2, w: 12, d: 10 },
  five: { name: 'Пятиэтажка', kind: 'apartments', floors: 5, look: 'brick', w: 64, d: 12 },
  nine: { name: 'Девятиэтажка', kind: 'apartments', floors: 9, look: 'panel', w: 72, d: 13 },
  tower: { name: 'Высотка', kind: 'apartments', floors: 16, look: 'plaster', w: 28, d: 22 },
  office: { name: 'Офисы', kind: 'office', floors: 10, w: 36, d: 20 },
  mall: { name: 'Торговый центр', kind: 'retail', floors: 3, w: 90, d: 55 },
  school: { name: 'Школа', kind: 'school', floors: 3, w: 70, d: 18 },
  kindergarten: { name: 'Детский сад', kind: 'kindergarten', floors: 2, w: 40, d: 16 },
  garage: { name: 'Гаражи', kind: 'garage', floors: 1, w: 30, d: 6 },
  // с формой и элементами: их даёт стиль (cityStyles.js)
  bc: { name: 'Стеклянный бизнес-центр', style: 'glass', floors: 16, w: 44, d: 26 },
  spiral: { name: 'Скрученная башня', style: 'twist', floors: 36, w: 48, d: 34 },
  living: { name: 'Современный ЖК', style: 'living', floors: 16, w: 40, d: 20 },
  stalin: { name: 'Сталинский дом', style: 'stalin', floors: 5, w: 60, d: 18 },
  palace: { name: 'Дворец с куполом', style: 'neo', floors: 3, w: 54, d: 28 },
  bazaar: { name: 'Восточный с аркадой', style: 'east', floors: 3, w: 44, d: 26 },
};

/** Большие улицы карты: их свой участок не закрывает. */
export const BIG = new Set(['motorway', 'trunk', 'primary', 'secondary', 'tertiary']);
export const LIMIT = { buildings: 6000, roads: 2000, areas: 2000 };
export const MAX_POINTS = 200; // узлов у дороги или участка
const FAR = 200000; // м: дальше от центра города ничего не бывает
const ID = /^[\w-]{1,60}$/;

/** Что не так с размером квартала; пусто — всё в порядке. */
export function quarterProblem(pts) {
  const area = polygonArea(pts);
  if (area < MIN_QUARTER) return 'Квартал слишком мал: обведите место побольше, хотя бы 35×35 м';
  return area > MAX_QUARTER ? 'Квартал слишком велик: разделите его на части до 0,8 км²' : '';
}

/** Помещается ли план в пределы: лишнее не отрезаем молча, а отказываемся от правки. */
export const planFits = (plan) => Object.keys(LIMIT).every((k) => plan[k].length <= LIMIT[k]);

export const emptyPlan = () => ({ buildings: [], roads: [], areas: [] });
export const planSize = (plan) => plan.buildings.length + plan.roads.length + plan.areas.length;

const round = (v) => Math.round(v * 100) / 100;
const num = (v, min, max) => (Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : null);

function points(raw, min) {
  if (!Array.isArray(raw) || raw.length < min || raw.length > MAX_POINTS) return null;
  if (!raw.every((p) => Math.abs(p?.x) < FAR && Math.abs(p?.y) < FAR)) return null;
  const out = raw.map((p) => ({ x: round(p.x), y: round(p.y) }));
  return out.filter((p, i) => !i || Math.hypot(p.x - out[i - 1].x, p.y - out[i - 1].y) > 0.05);
}

/**
 * План из файла или хранилища: только известные поля с допустимыми значениями.
 * @param cleanLook(raw) → общие с правками поля здания (floors, kind, look, color, name, house, turn, form, glass, parts, front)
 */
export function normalizePlan(raw, cleanLook) {
  const out = emptyPlan();
  if (!raw || typeof raw !== 'object') return out;
  const seen = new Set();
  const each = (key, make) => {
    for (const r of Array.isArray(raw[key]) ? raw[key] : []) {
      if (out[key].length >= LIMIT[key]) break;
      if (!r || typeof r !== 'object' || !ID.test(r.id) || r.id === '__proto__' || seen.has(r.id)) continue;
      const v = make(r);
      if (!v) continue;
      seen.add(r.id);
      if (ID.test(r.q || '')) v.q = r.q;
      out[key].push({ id: r.id, ...v });
    }
  };
  each('areas', (r) => {
    const pts = points(r.points, 3);
    if (!pts || pts.length < 3 || !Object.hasOwn(AREA_KINDS, r.kind) || !isSimplePolygon(pts) || polygonArea(pts) < 4) return null;
    const v = { kind: r.kind, points: pts };
    if (r.kind === 'quarter' && typeof r.about === 'string' && r.about.trim()) v.about = r.about.trim().slice(0, 2000);
    if (r.kind === 'quarter' && Object.hasOwn(QUARTER_STYLES, r.fill?.style)) v.fill = { style: r.fill.style, seed: num(r.fill.seed, 0, 1e6) || 0, tall: [0, 1, 2].includes(r.fill.tall) ? r.fill.tall : 1 };
    return v;
  });
  each('roads', (r) => {
    const pts = points(r.points, 2);
    if (!pts || pts.length < 2 || !Object.hasOwn(ROAD_KINDS, r.cls)) return null;
    const lift = num(r.lift, OVERPASS.min, OVERPASS.max);
    const deep = lift == null ? num(r.deep, TUNNEL.min, TUNNEL.max) : null;
    return { cls: r.cls, width: num(r.width, 1, 40) ?? ROAD_KINDS[r.cls].width, name: typeof r.name === 'string' ? r.name.slice(0, 80) : '', points: pts, ...(lift != null && { lift: round(lift) }), ...(deep != null && { deep: round(deep) }) };
  });
  each('buildings', (r) => {
    if (!(Math.abs(r.x) < FAR && Math.abs(r.y) < FAR)) return null;
    const w = num(r.w, 2, 400);
    const d = num(r.d, 2, 400);
    if (w == null || d == null) return null;
    return { x: round(r.x), y: round(r.y), w: round(w), d: round(d), a: round((((num(r.a, -1e6, 1e6) || 0) % 360) + 360) % 360), floors: 1, kind: 'house', ...cleanLook(r) };
  });
  // квартала больше нет — и построенного им тоже
  const quarters = new Set(out.areas.filter((a) => a.kind === 'quarter').map((a) => a.id));
  for (const key of Object.keys(out)) out[key] = out[key].filter((v) => !v.q || quarters.has(v.q));
  return out;
}

/** Своё здание — в том же виде, что здание с карты. */
export function planBuilding(r, tileSize) {
  // длинная сторона — всегда w; у готового дома стороны не меняем: по ним он повёрнут
  const [w, d, angle] = r.d > r.w && !r.house ? [r.d, r.w, r.a + 90] : [r.w, r.d, r.a];
  let pts = rectCorners(r.x, r.y, w, d, angle);
  if (polygonSignedArea(pts) < 0) pts = pts.reverse();
  const tile = `${Math.floor(r.x / tileSize)}_${Math.floor(r.y / tileSize)}`;
  return { id: r.id, tile, own: true, q: r.q, rec: r, points: pts, x: r.x, y: r.y, area: w * d, floors: r.floors, height: 0, kind: r.kind, name: '', floorsGuess: false, kindGuess: false, rect: { x: r.x, y: r.y, w, d, angle, fill: 1 } };
}

const grow = (b, k) => ({ minX: b.minX - k, minY: b.minY - k, maxX: b.maxX + k, maxY: b.maxY + k });
export const boxesMeet = (a, b) => a.minX < b.maxX && a.maxX > b.minX && a.minY < b.maxY && a.maxY > b.minY;
const within = (b, p) => p.x > b.minX && p.x < b.maxX && p.y > b.minY && p.y < b.maxY;

/** Проходит ли дорога по дому. */
function roadHits(road, poly, box) {
  if (!boxesMeet(road.bb, box)) return false;
  const half = road.width / 2 + 0.3;
  for (let i = 1; i < road.points.length; i++) {
    const [a, b] = [road.points[i - 1], road.points[i]];
    if (!boxesMeet(grow(bboxOf([a, b]), half), box)) continue;
    const L = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const [nx, ny] = [(-(b.y - a.y) / L) * half, ((b.x - a.x) / L) * half];
    if (polygonsOverlap([{ x: a.x + nx, y: a.y + ny }, { x: b.x + nx, y: b.y + ny }, { x: b.x - nx, y: b.y - ny }, { x: a.x - nx, y: a.y - ny }], poly)) return true;
  }
  return false;
}

/** План, готовый к раскладке по квадратам: габариты посчитаны один раз. */
export function indexPlan(plan, tileSize) {
  return {
    buildings: plan.buildings.map((r) => planBuilding(r, tileSize)).map((b) => ({ ...b, bb: bboxOf(b.points) })),
    roads: plan.roads.map((r) => ({ ...r, own: true, bb: grow(bboxOf(r.points), r.width / 2 + 2) })),
    areas: plan.areas.map((a) => ({ ...a, own: true, bb: bboxOf(a.points) })),
  };
}

/** Улицы и рельсы под своей эстакадой — из всех загруженных квадратов: иначе в соседних у неё вышли бы разные пролёты. */
function streetsUnder(road, index, tiles) {
  const own = index.roads.filter((r) => !r.lift && !r.deep && boxesMeet(r.bb, road.bb));
  const meets = (t) => boxesMeet(road.bb, { minX: t.x - 40, minY: t.y - 40, maxX: t.x + t.size + 40, maxY: t.y + t.size + 40 });
  return [...tiles.filter(meets).flatMap((t) => t.map.roads), ...own];
}

export const MARGIN = 80; // м: дом или тротуар с соседнего квадрата может заходить на этот

/** Свои тоннели с оглядкой друг на друга и на тоннели карты: Map id → см. settleTunnels. Один расчёт на план и набор квадратов. */
export function ownTunnels(index, tiles) {
  const deep = index.roads.filter((r) => r.deep);
  if (!deep.length) return new Map();
  const near = tiles.filter((t) => t.map.tunnels?.length && deep.some((r) => boxesMeet(r.bb, { minX: t.x - 40, minY: t.y - 40, maxX: t.x + t.size + 40, maxY: t.y + t.size + 40 })));
  const key = near.map((t) => t.key).sort().join();
  if (index.sunk?.key !== key) {
    const map = new Map(near.flatMap((t) => t.map.tunnels).map((b) => [b.id, b]));
    index.sunk = { key, made: settleTunnels(deep, [...map.values()].sort((a, b) => (a.id < b.id ? -1 : 1)), (r) => 10 + index.roads.indexOf(r)) };
  }
  return index.sunk.made;
}

/** Квадрат карты и своё поверх него: что скрыть, что добавить. tile.map — квадрат как на карте. gone(id) — здание снесли, tiles — все загруженные квадраты. */
export function composeTile(tile, index, gone, tiles = [tile]) {
  const { map } = tile;
  const box = grow({ minX: tile.x, minY: tile.y, maxX: tile.x + tile.size, maxY: tile.y + tile.size }, MARGIN);
  const areas = index.areas.filter((a) => boxesMeet(a.bb, box));
  const roads = index.roads.filter((r) => boxesMeet(r.bb, box));
  const near = index.buildings.filter((b) => boxesMeet(b.bb, box));
  const deck = (r) => 10 + index.roads.findIndex((q) => q.id === r.id); // своё — в своём слое, отдельно от того, что на карте
  const sunk = ownTunnels(index, tiles);
  /** Где дорога занимает землю: у тоннеля — только съезды. */
  const onLand = roads.flatMap((r) => {
    const made = sunk.get(r.id);
    return made?.tunnel ? [...openStretches([made.tunnel]), ...made.stubs].map((v) => ({ ...v, q: r.q, bb: grow(bboxOf(v.points), v.width / 2 + 2) })) : [r];
  });
  const covers = (list, p) => list.some((a) => within(a.bb, p) && pointInPolygon(p, a.points));
  /** Участки, нарисованные позже квартала: они важнее его застройки. */
  const later = (q) => areas.slice(areas.findIndex((a) => a.id === q) + 1).filter((a) => a.q !== q);
  const lifted = [...(map.bridges || []).map((b) => ({ cls: b.cls, width: b.side * 2, points: b.points })), ...openStretches(map.tunnels || [])];
  const big = [...map.roads.filter((r) => BIG.has(r.cls)), ...lifted].map((r) => ({ ...r, bb: grow(bboxOf(r.points), r.width / 2 + 2) }));
  const cleared = new Map();
  const over = (q) => {
    if (!cleared.has(q)) cleared.set(q, later(q));
    return cleared.get(q);
  };
  const manual = near.filter((b) => !b.q);
  const stand = near.filter(
    (b) => !b.q || !(covers(over(b.q), b) || manual.some((m) => boxesMeet(m.bb, b.bb) && polygonsOverlap(m.points, b.points)) || onLand.some((r) => r.q !== b.q && roadHits(r, b.points, b.bb)) || big.some((r) => roadHits(r, b.points, b.bb))),
  );
  tile.buildings = map.buildings.filter((b) => {
    if (gone(b.id)) return false;
    if (covers(areas, b)) return false;
    const bb = bboxOf(b.points);
    return !stand.some((o) => boxesMeet(o.bb, bb) && polygonsOverlap(o.points, b.points)) && !onLand.some((r) => roadHits(r, b.points, bb));
  });
  tile.buildings.push(...stand.filter((b) => b.tile === tile.key));
  tile.areas = [...map.areas, ...areas];
  tile.trees = map.trees.filter((p) => !covers(areas, p));
  const cut = (r, list) => {
    const bb = r.bb || grow(bboxOf(r.points), r.width);
    const hit = list.filter((a) => boxesMeet(a.bb, bb));
    return hit.length ? { ...r, cut: hit } : r;
  };
  tile.roads = [...map.roads.map((r) => (BIG.has(r.cls) || !areas.length ? r : cut(r, areas))), ...roads.map((r) => (r.q ? cut(r, over(r.q)) : r))];
  // своя эстакада: концы остаются улицей, середина уходит на мост; каждая — в своём слое, выше тех, что на карте
  tile.bridges = map.bridges || [];
  const raised = tile.roads.map((r) => (r.lift ? ownBridge(r, deck(r), streetsUnder(r, index, tiles)) : r.deep ? sunk.get(r.id) : null));
  if (raised.some(Boolean)) {
    tile.bridges = [...tile.bridges, ...raised.flatMap((v) => v?.bridge || [])];
    tile.roads = tile.roads.flatMap((r, i) => raised[i]?.stubs || [r]);
  }
  tile.tunnels = [...(map.tunnels || []), ...raised.flatMap((v) => v?.tunnel || [])];
  tile.pits = tile.tunnels.length === (map.tunnels || []).length ? (map.pits ||= tunnelPits(tile.tunnels)) : tunnelPits(tile.tunnels);
  tile.openings = openStretches(tile.tunnels);
  if (tile.pits.length) tile.trees = tile.trees.filter((p) => !inPits(tile.pits, p, 1.5));
  tile.rev = (tile.rev || 0) + 1; // по номеру 3D узнаёт, что землю и деревья пора перерисовать
}

/** Что поменялось между двумя планами: id и габариты затронутых мест. */
export function planDiff(before, after) {
  const ids = [];
  const boxes = [];
  for (const key of ['buildings', 'roads', 'areas']) {
    const [a, b] = [before, after].map((p) => new Map(p[key].map((r) => [r.id, r])));
    for (const id of new Set([...a.keys(), ...b.keys()])) {
      const [x, y] = [a.get(id), b.get(id)];
      if (x && y && JSON.stringify(x) === JSON.stringify(y)) continue;
      ids.push(id);
      for (const r of [x, y]) if (r) boxes.push(grow(bboxOf(r.points || rectCorners(r.x, r.y, r.w, r.d, r.a)), (r.width || 0) / 2 + 12));
    }
  }
  return { ids, boxes };
}

/** Найти своё по id: { type: 'buildings' | 'roads' | 'areas', rec }. */
export function findInPlan(plan, id) {
  for (const type of ['buildings', 'roads', 'areas']) {
    const rec = plan[type].find((r) => r.id === id);
    if (rec) return { type, rec };
  }
  return null;
}

/** Убрать из плана объект; квартал уходит со всем, что построил. */
export function removeFromPlan(plan, id) {
  for (const key of Object.keys(plan)) plan[key] = plan[key].filter((r) => r.id !== id && r.q !== id);
}

/** Своя дорога или участок под точкой: дорога важнее, участок — верхний. slack — запас вокруг дороги, м. */
export function pickInPlan(plan, p, slack = 0) {
  const road = plan.roads.findLast((r) => distToPolygonEdges(p, r.points, false) < r.width / 2 + slack);
  if (road) return road.q || road.id;
  const area = plan.areas.findLast((a) => pointInPolygon(p, a.points));
  return area ? area.q || area.id : null;
}

/**
 * Застроить квартал заново по его fill.
 * @param generate(points, fill) → { buildings, roads, areas } — модель cityFill.js
 */
export function rebuildQuarter(plan, id, generate) {
  const area = plan.areas.find((a) => a.id === id);
  if (!area?.fill) return;
  placeQuarter(plan, area, generate(area.points, area.fill));
}

/** Заменить построенное кварталом: made = { buildings, roads, areas } — записи без id. */
export function placeQuarter(plan, area, made) {
  const { id } = area;
  for (const key of Object.keys(plan)) plan[key] = plan[key].filter((r) => r.q !== id);
  const own = (list) => list.map((r) => ({ ...r, id: uid('q'), q: id }));
  plan.buildings.push(...own(made.buildings));
  plan.roads.push(...own(made.roads));
  // площадки и парковки — сразу за кварталом: нарисованное поверх него остаётся сверху
  plan.areas.splice(plan.areas.indexOf(area) + 1, 0, ...own(made.areas));
}

/** Квартал по описанию сузили: построенное за новой границей убрать — заново его расставил бы только Claude. */
export function trimQuarter(plan, area) {
  const inside = (p) => pointInPolygon(p, area.points) || distToPolygonEdges(p, area.points) < 6;
  const body = (r) => (r.points ? r.points : rectCorners(r.x, r.y, r.w, r.d, r.a));
  for (const key of Object.keys(plan)) plan[key] = plan[key].filter((r) => r.q !== area.id || body(r).every(inside));
}
