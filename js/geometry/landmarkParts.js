/**
 * Узнаваемые здания и памятники города: то, что рисуется поверх обычной коробки дома, и памятники целиком.
 * Сами модели — в landmark/, какие места ими украшены — в model/landmarks.js. Без DOM и без three.
 */
import { Tris } from './cityTris.js';
import { buildingEdges, buildingLevels } from './cityFacade.js';
import { bboxOf } from '../core/geometry.js';
import { looks } from './landmark/kit.js';
import { boundsOf } from './landmark/shapes.js';
import { MONUMENTS } from './landmark/monuments.js';
import { HALLS } from './landmark/halls.js';
import { TEMPLES } from './landmark/temples.js';
import { MARKETS, marketPlan } from './landmark/market.js';
import { TOWERS } from './landmark/towers.js';
import { MALLS } from './landmark/malls.js';
import { CIVIC } from './landmark/civic.js';

export const LANDMARK_MODELS = { ...HALLS, ...TEMPLES, ...TOWERS, ...MALLS, ...CIVIC, ...MARKETS, ...MONUMENTS };

/**
 * Дорожки к возможным дверям. Вход — на самой длинной свободной стене (cityFacade.buildingFront) или на стороне главного фасада,
 * в среднем шаге окон (при чётном числе шагов — рядом с серединой).
 */
export function doorways(b, front) {
  const edges = buildingEdges(b);
  const long = Math.max(...edges.map((e) => e.L)) * 0.7;
  const main = (e) => front !== undefined && e.L >= 6 && looks({ deg: (Math.atan2(-e.ux, e.uy) * 180) / Math.PI }, front);
  return edges.filter((e) => e.L >= long || main(e)).map((e) => ({ e, s: e.bays ? ((Math.floor(e.bays / 2) + 0.5) * e.L) / e.bays : e.L / 2 }));
}

/** Стоит ли площадка poly на дорожке к двери: полоса ±1,5 м от стены на 8 м. */
export function onDoorway(poly, ways) {
  return ways.some(({ e, s }) => {
    const at = poly.map((p) => [(p.x - e.p.x) * e.ux + (p.y - e.p.y) * e.uy - s, (p.x - e.p.x) * e.uy - (p.y - e.p.y) * e.ux]);
    const [a, o] = [0, 1].map((k) => [Math.min(...at.map((q) => q[k])), Math.max(...at.map((q) => q[k]))]);
    return a[0] < 1.5 && a[1] > -1.5 && o[0] < 8 && o[1] > 0.02;
  });
}

/** Посчитанное по модели: тела и габарит нужны на каждом шагу прогулки, а строить её ради них долго. Ключ — здание или место. */
const known = new WeakMap();

/** Построить модель один раз: и рисунок, и тела собираются вместе, поэтому не расходятся. */
function build(mark, b, groundAt) {
  const t = new Tris();
  const solids = [];
  const model = LANDMARK_MODELS[mark.parts];
  if (!model) return { t, solids };
  const lv = b ? buildingLevels(b, groundAt) : null;
  const ways = b ? doorways(b, mark.front) : [];
  const ctx = {
    t,
    b,
    params: mark.params || {},
    mark,
    /** Высота земли в точке. */
    ground: groundAt,
    levels: lv,
    /** Можно ли поставить опору: не мешает ли она двери. */
    free: (poly) => !onDoorway(poly, ways),
    /** Тело, сквозь которое нельзя пройти. */
    solid: (poly, y0, y1) => solids.push({ poly, y0, y1 }),
  };
  model(ctx);
  known.set(b || mark, { mark, groundAt, solids, box: boundsOf(t) });
  return { t, solids };
}

/** Украшения здания (b — здание с правками patch) или памятник целиком (b — null). @returns {Tris} */
export const landmarkParts = (mark, b, groundAt) => build(mark, b, groundAt).t;

/** То же место, когда открыт дом внутри: фонарь над атриумом — настоящий, стеклянный, нарисованный поверх него не нужен. */
export const openMark = (mark) => ({ ...mark, params: { ...mark.params, lanterns: mark.params.lanterns?.filter((l) => !l.atrium) } });

/** Тела для столкновений: колонны, постаменты, минареты. @returns [{ poly: [{x,y}], y0, y1 }] */
export const landmarkSolids = (mark, b, groundAt) => facts(mark, b, groundAt).solids;

function facts(mark, b, groundAt) {
  const had = known.get(b || mark);
  if (had?.mark === mark && had.groundAt === groundAt) return had;
  const { solids } = build(mark, b, groundAt);
  return known.get(b || mark) || { solids, box: null };
}

/** Занятые места — габаритами: там не растут деревья и не стоят фонари. У рынка — по кускам рядов вместе с проходом. */
export function landmarkBoxes(mark, b, groundAt) {
  if (mark.parts === 'rows') {
    const k = (mark.params.half ?? 2.85) * 2;
    return marketPlan(mark.params).map((r) => bboxOf(r.poly)).map((o) => ({ minX: o.minX - k, minY: o.minY - k, maxX: o.maxX + k, maxY: o.maxY + k }));
  }
  const { box } = facts(mark, b, groundAt);
  return box && Number.isFinite(box.minX) ? [box] : [];
}
