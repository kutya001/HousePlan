/**
 * Эскалатор и траволатор: профиль подъёма, полотна, опора и балюстрады для физики, проём в перекрытии.
 *
 * В проекте это лестница с shape: 'escalator' (30°) или 'travelator' (12°, без ступеней).
 * Траволатор на ровном полу — предмет каталога moving_walk: то же устройство без подъёма.
 * Локальная система — как у лестниц: X — поперёк, подъём от +Y к −Y; u — путь в плане от нижнего края.
 */
import { toWorld } from '../core/geometry.js';

/** Площадка с гребёнкой у каждого конца, м. */
export const PLATE = 0.9;
/** Ровный участок полотна у гребёнки (две ступени): успеть встать на ступень, м. */
export const FLAT = 0.8;
/** На таком пути полотно плавно меняет наклон, м. */
const BEND = 0.7;
/** Глубина ступени, м. */
export const STEP = 0.4;
/** Скорость полотна, м/с. */
export const SPEED = 0.5;
/** Поручень над ступенью, м. */
export const HANDRAIL = 0.95;
/** Кромка по краям полотна: щёки и стекло балюстрады, м с каждой стороны. */
export const DECK = 0.23;
/** Толщина фермы под полотном, м. */
export const TRUSS = 0.85;
/** Над головой до потолка нужно столько, м: дальше перекрытие вырезано. */
const HEAD = 2.3;
/** Короче физического куска опоры не бывает, м. */
const SLICE = 0.3;

const ANGLE = { escalator: 30, travelator: 12 };
/** Круче этого эскалаторов не делают, градусы. */
export const MAX_ANGLE = { escalator: 36, travelator: 13 };

export const ESCALATOR_DIRS = { up: 'Вверх', down: 'Вниз', stop: 'Стоит' };

export const isEscalator = (stair) => stair?.shape === 'escalator' || stair?.shape === 'travelator';
export const isMovingWalk = (item) => item?.type === 'moving_walk';

/** Короче и уже полотно не помещается: место на площадки, гребёнки и балюстрады, м. */
const MIN_LENGTH = 3;
const MIN_WIDTH = 0.9;

/** Размеры лестницы-эскалатора (width, length) или предмета «траволатор» (w, d) — не меньше возможных. */
export function fitBelt(o) {
  const [w, l] = isMovingWalk(o) ? ['w', 'd'] : ['width', 'length'];
  const min = MIN_WIDTH * (o.pair ? 2 : 1);
  o[w] = Number.isFinite(o[w]) ? Math.max(min, o[w]) : 1.6 * (o.pair ? 2 : 1);
  o[l] = Number.isFinite(o[l]) && o[l] > 0 ? Math.max(MIN_LENGTH, o[l]) : 10;
  return o;
}

/** Длина в плане под нужный подъём при обычном наклоне, м. */
export function escalatorLength(shape, rise) {
  return Math.round((2 * (PLATE + FLAT) + rise / Math.tan(((ANGLE[shape] || 30) * Math.PI) / 180)) * 20) / 20;
}

/** Наклон при заданной длине, градусы. */
export function escalatorAngle(stair, rise) {
  return (Math.atan2(rise, Math.max(0.1, stair.length - 2 * (PLATE + FLAT))) * 180) / Math.PI;
}

/** Высота полотна на пути u от нижнего края. Переломы скруглены — ступени не прыгают. */
export function beltHeight(u, length, rise) {
  const flat = PLATE + Math.min(FLAT, Math.max(0.1, length / 2 - PLATE - 0.6));
  const run = Math.max(0.5, length - 2 * flat);
  const k = rise / run;
  const b = Math.min(BEND, run / 2, flat - PLATE);
  const up = (x) => (x <= -b / 2 ? 0 : x >= b / 2 ? x : ((x + b / 2) * (x + b / 2)) / (2 * b));
  return k * (up(u - flat) - up(u - flat - run));
}

/**
 * Полотна: у парного — два встречных, идущий вверх — справа по ходу (как правостороннее движение).
 * @returns {Array<{ x, w, dir: 1|-1|0 }>} x — ось полотна, w — ширина с балюстрадами, dir: 1 — везёт вверх
 */
export function beltUnits(o) {
  const dir = o.dir === 'down' ? -1 : o.dir === 'stop' ? 0 : 1;
  if (!o.pair) return [{ x: 0, w: o.width, dir }];
  const w = o.width / 2;
  return [{ x: w / 2, w, dir }, { x: -w / 2, w, dir: -dir }];
}

/** Предмет «траволатор» — тем же описанием, что и лестница. */
export const walkAsBelt = (it) => ({ shape: 'travelator', x: it.x, y: it.y, rotation: it.rotation || 0, width: it.w, length: it.d, dir: it.dir, pair: it.pair, color: it.color, id: it.id });

const place = (o) => (x, u) => toWorld({ x, y: o.length / 2 - u }, o.x, o.y, o.rotation || 0);

/** Полоса поперёк хода: x от x0 до x1, путь от u0 до u1. */
const strip = (at, x0, x1, u0, u1) => [at(x0, u0), at(x1, u0), at(x1, u1), at(x0, u1)];

/** Концы кусков полотна между гребёнками. */
function marks(o, step) {
  const n = Math.max(1, Math.ceil((o.length - 2 * PLATE) / step));
  return Array.from({ length: n + 1 }, (_, i) => PLATE + ((o.length - 2 * PLATE) * i) / n);
}

/** С какого места пути под перекрытием уже тесно: отсюда и до верхнего края — проём. */
function holeFrom(o, rise, slab) {
  for (let u = 0; u < o.length; u += 0.1) if (beltHeight(u, o.length, rise) > rise - slab - HEAD) return Math.max(0, u - 0.3);
  return 0;
}

/**
 * Раскладка в том же виде, что у обычных лестниц (stairLayout): по ней план, клик и проверки.
 * hole — проём в перекрытии этажа выше: только там, где человеку не хватило бы высоты.
 */
export function escalatorLayout(o, rise, slab = 0.3) {
  const at = place(o);
  const half = o.width / 2;
  const { length: L } = o;
  const us = marks(o, SLICE);
  const steps = [{ poly: strip(at, -half, half, 0, PLATE), top: 0.03, landing: true, th: 0.03 }];
  for (let i = 0; i + 1 < us.length; i++) {
    const top = beltHeight(us[i + 1], L, rise) + 0.03;
    steps.push({ poly: strip(at, -half, half, us[i], us[i + 1]), top, th: Math.min(top, TRUSS) });
  }
  steps.push({ poly: strip(at, -half, half, L - PLATE, L), top: rise, landing: true, th: Math.min(rise, TRUSS) });
  const up = beltUnits(o)[0].dir >= 0;
  const path = [at(0, 0.3), at(0, L - 0.3)];
  return {
    steps,
    outline: strip(at, -half, half, 0, L),
    hole: strip(at, -half, half, holeFrom(o, rise, slab), L),
    path: up ? path : path.reverse(),
    risers: us.length,
    riser: rise / us.length,
  };
}

/** Направление подъёма в мире. */
function ahead(o) {
  const a = toWorld({ x: 0, y: -1 }, 0, 0, o.rotation || 0);
  return { x: a.x, z: a.y };
}

/**
 * Опора для физики: наклонные куски полотна с движением и площадки. Высоты — от пола этажа.
 * @returns {Array<{ poly, y0, y1, tilt?, belt? }>} tilt — верх куска наклонный (см. CollisionWorld), belt — скорость, м/с
 */
export function escalatorSolids(o, rise) {
  const at = place(o);
  const d = ahead(o);
  const { length: L } = o;
  const us = marks(o, SLICE);
  const out = [];
  for (const { x, w, dir } of beltUnits(o)) {
    const [x0, x1] = [x - w / 2, x + w / 2];
    if (rise > 0.05) out.push({ poly: strip(at, x0, x1, L - PLATE, L), y0: rise - Math.min(rise, TRUSS), y1: rise });
    for (let i = 0; i + 1 < us.length; i++) {
      const [h0, h1] = [beltHeight(us[i], L, rise), beltHeight(us[i + 1], L, rise)];
      const p = at(0, us[i + 1]);
      out.push({
        poly: strip(at, x0, x1, us[i], us[i + 1]),
        y0: Math.max(0, h0 - TRUSS) - 0.02,
        y1: h1 + 0.012,
        tilt: { x: p.x, z: p.y, dx: d.x, dz: d.z, k: (h1 - h0) / (us[i + 1] - us[i]) },
        belt: dir ? { x: d.x * SPEED * dir, z: d.z * SPEED * dir } : null,
      });
    }
  }
  return out;
}

/** Балюстрады: ломаные { x, y, h } по обе стороны каждого полотна, h — высота полотна над полом этажа. */
export function balustradeLines(o, rise) {
  const at = place(o);
  const { length: L } = o;
  const us = [PLATE * 0.45, ...marks(o, SLICE), L - PLATE * 0.45];
  const xs = new Set(beltUnits(o).flatMap(({ x, w }) => [x - w / 2 + DECK / 2, x + w / 2 - DECK / 2]));
  return [...xs].map((x) => us.map((u) => ({ ...at(x, u), h: beltHeight(u, L, rise) })));
}
