/**
 * Где манекен может сесть или лечь: стулья, кресла, диваны, скамейки, кровати.
 * Положения считаются в локальной системе предмета: X — ширина, Y (плана) — глубина,
 * «спинка» на −Y, лицом сидящий смотрит в +Y.
 */
import { toLocal, toWorld, clamp } from '../../core/geometry.js';
import { catalogItem } from '../../model/catalog.js';

// h — высота сиденья (null — по высоте предмета), z — где сидеть по глубине, inset — запас от краёв по ширине
const SIT = {
  chair: { h: 0.46, z: 0.03 },
  rocking_chair: { h: 0.44, z: 0.02 },
  bean_bag: { h: 0.33, z: 0.08 },
  daybed: { h: 0.42, z: 0.05, inset: 0.4 },
  corner_bench: { h: 0.47, z: null, inset: 0.4 },
  garden_swing: { h: 0.48, z: 0, inset: 0.4 },
  sunbed: { h: 0.37, z: 0.2 },
  garden_table: { h: 0.45, z: 'edge', inset: 0.35 },
  office_chair: { h: 0.5, z: 0.02 },
  armchair: { h: 0.44, z: 0.1, inset: 0.42 },
  sofa: { h: 0.45, z: 0.1, inset: 0.45 },
  sofa_corner: { h: 0.45, z: null, inset: 0.6 },
  bench: { h: 0.45, z: 0.02, inset: 0.3 },
  mon_bench: { h: 0.46, z: 0.06, inset: 0.3 },
  bar_stool: { h: 0.75, z: 0 },
  pouf: { h: null, z: 0 },
  hall_bench: { h: null, z: 0, inset: 0.25 },
  blanket_box: { h: null, z: 0, inset: 0.3 },
  bunk_bed: { h: 0.46, z: 0, inset: 0.35 },
  sauna_bench: { h: 0.46, z: 'edge', inset: 0.35 },
  exercise_bike: { h: 0.92, z: -0.26 },
  toilet: { h: 0.42, z: 0.1 },
  bed_double: { h: null, z: 'foot', inset: 0.35 },
  bed_single: { h: null, z: 'foot', inset: 0.35 },
  bathtub: { h: null, z: 'edge', inset: 0.4 },
  // несколько мест: доли ширины, отступ по глубине от края (или от центра) и куда смотрит сидящий
  food_table: { h: 0.45, spots: (w, d) => [-1, 1].flatMap((sx) => [-1, 1].map((sy) => ({ x: sx * w * 0.25, y: sy * (d / 2 - 0.24), dir: { x: 0, y: -sy } }))) },
  cinema_seats: { h: 0.45, spots: (w) => seatRow(w).map((x) => ({ x, y: 0.05, dir: { x: 0, y: 1 } })) },
  mall_planter: {
    h: 0.45,
    spots: (w, d) => Array.from({ length: 8 }, (_, i) => (i * Math.PI) / 4).map((a) => ({ x: Math.cos(a) * w * 0.42, y: Math.sin(a) * d * 0.42, dir: { x: Math.cos(a), y: Math.sin(a) } })),
  },
};

/** Середины кресел ряда шириной w. */
const seatRow = (w) => {
  const n = Math.max(1, Math.round(w / 0.6));
  return Array.from({ length: n }, (_, i) => -w / 2 + (w / n) * (i + 0.5));
};

// along — вдоль какой оси лежит тело: 'y' (кровать) или 'x' (диван)
const LIE = {
  bed_double: { along: 'y', top: null, inset: 0.38 },
  bed_single: { along: 'y', top: null, inset: 0.4 },
  bunk_bed: { along: 'y', top: 0.48, inset: 0.4 },
  sofa: { along: 'x', top: 0.47 },
  daybed: { along: 'x', top: 0.44 },
  sunbed: { along: 'y', top: 0.37, inset: 0.3 },
  sofa_corner: { along: 'x', top: 0.47 },
  bench: { along: 'x', top: 0.45 },
  mon_bench: { along: 'x', top: 0.47 },
};

function yawOf(item, dir = { x: 0, y: 1 }) {
  const f = toWorld(dir, 0, 0, item.rotation || 0);
  return Math.atan2(f.x, f.y);
}

/** Расстояние от точки до прямоугольника предмета (0 — внутри). */
function distToItem(item, p) {
  const l = toLocal(p, item.x, item.y, item.rotation || 0);
  const dx = Math.max(0, Math.abs(l.x) - item.w / 2);
  const dy = Math.max(0, Math.abs(l.y) - item.d / 2);
  return Math.hypot(dx, dy);
}

/**
 * Ближайшее место, чтобы сесть или лечь.
 * @param items — предметы этажа (и участка), на котором стоит манекен
 * @param p — точка в плане {x, y}
 * @param reachable — (spot) => можно ли дотянуться: за стеной сидеть нельзя
 * @returns {{ item, point, yaw, height, name } | null}
 *   point — где окажется таз (в плане), height — высота поверхности над полом предмета
 */
export function findSpot(items, p, kind = 'sit', maxDist = 0.9, reachable = null) {
  const table = kind === 'lie' ? LIE : SIT;
  let best = null;
  for (const it of items) {
    const def = table[it.type];
    if (!def) continue;
    const d = distToItem(it, p);
    if (d > maxDist || (best && d >= best.d)) continue;
    const spot = kind === 'lie' ? lieSpot(it, def, p) : sitSpot(it, def, p);
    if (spot && (!reachable || reachable(spot))) best = { ...spot, d, item: it, name: catalogItem(it.type)?.name?.toLowerCase() || 'предмет' };
  }
  return best;
}

function sitSpot(it, def, p) {
  const l = toLocal(p, it.x, it.y, it.rotation || 0);
  if (def.spots) {
    const far = (s) => Math.hypot(s.x - l.x, s.y - l.y);
    const s = def.spots(it.w, it.d).reduce((a, b) => (far(b) < far(a) ? b : a));
    return { point: toWorld(s, it.x, it.y, it.rotation || 0), yaw: yawOf(it, s.dir), height: def.h };
  }
  const half = it.w / 2 - (def.inset ?? 0);
  const lx = half > 0 ? clamp(l.x, -half, half) : 0;
  let ly = def.z;
  if (def.z === 'foot') ly = it.d / 2 - 0.28;
  else if (def.z === 'edge') ly = it.d / 2 - 0.08;
  else if (def.z === null) ly = -it.d / 2 + Math.min(0.95, it.d * 0.6) / 2 + 0.08;
  const height = def.h ?? it.h + 0.03;
  return { point: toWorld({ x: lx, y: ly }, it.x, it.y, it.rotation || 0), yaw: yawOf(it), height: Math.min(height, it.h + 0.05) };
}

function lieSpot(it, def, p) {
  const l = toLocal(p, it.x, it.y, it.rotation || 0);
  const top = def.top ?? it.h + 0.04;
  if (def.along === 'y') {
    if (it.d < 1.5) return null;
    const half = it.w / 2 - def.inset;
    const lx = half > 0 ? clamp(l.x, -half, half) : 0;
    // голова у изголовья (−Y), таз чуть ближе к ногам от центра
    return { point: toWorld({ x: lx, y: 0.1 }, it.x, it.y, it.rotation || 0), yaw: yawOf(it), height: top };
  }
  if (it.w < 1.5) return null;
  // диван: голова к подлокотнику со стороны, где стоит манекен
  const s = l.x >= 0 ? 1 : -1;
  const ly = def.top ? 0.08 : 0;
  return { point: toWorld({ x: s * 0.1, y: ly }, it.x, it.y, it.rotation || 0), yaw: yawOf(it, { x: -s, y: 0 }), height: top };
}
