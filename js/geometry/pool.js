/**
 * Бассейн на участке: чаша в земле, борта, ступени для входа.
 * Общее для вырезания земли, 3D-модели и прогулки. На этаже дома или крыше чаша
 * стоит сверху — копать там нечего.
 */
import { toWorld } from '../core/geometry.js';
import { SITE_LEVEL } from '../model/project.js';

/** Ширина борта, м. */
export const POOL_RIM = 0.25;
/** Вода ниже верха борта, м. */
export const POOL_FREEBOARD = 0.12;
const STEP_D = 0.3;

export const isDugPool = (it) => it.type === 'pool' && it.levelId === SITE_LEVEL && it.w > 1.2 && it.d > 1.2;

/** Глубина чаши от земли: обычный бассейн 1,4 м, маленький мельче. */
export const poolDepth = (it) => Math.min(1.4, Math.max(0.5, Math.min(it.w, it.d) * 0.5));

/** Прямоугольник в осях бассейна → точки плана. */
function rect(it, x0, x1, y0, y1) {
  return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => toWorld({ x, y }, it.x, it.y, it.rotation || 0));
}

/** Чаша (внутренний контур) на плане. */
export const poolHole = (it) => rect(it, -it.w / 2 + POOL_RIM, it.w / 2 - POOL_RIM, -it.d / 2 + POOL_RIM, it.d / 2 - POOL_RIM);

/**
 * Ступени у короткой стороны (−X): верх каждой — от земли, м.
 * local — в осях бассейна { x0, x1, z0, z1 }, poly — на плане.
 */
export function poolSteps(it) {
  const depth = poolDepth(it);
  const total = depth + it.h; // от верха борта до дна
  const n = Math.max(1, Math.ceil(total / 0.34) - 1);
  const x = -it.w / 2 + POOL_RIM;
  const hz = Math.min(0.75, it.d / 2 - POOL_RIM);
  const out = [];
  for (let i = 0; i < n; i++) {
    const top = it.h - (total * (i + 1)) / (n + 1);
    out.push({ top, local: { x0: x + i * STEP_D, x1: x + (i + 1) * STEP_D, z0: -hz, z1: hz }, poly: rect(it, x + i * STEP_D, x + (i + 1) * STEP_D, -hz, hz) });
  }
  return out;
}

/** Борта чаши на плане — четыре полосы. */
export function poolRims(it) {
  const w = it.w / 2;
  const d = it.d / 2;
  const r = POOL_RIM;
  return [rect(it, -w, w, -d, -d + r), rect(it, -w, w, d - r, d), rect(it, -w, -w + r, -d + r, d - r), rect(it, w - r, w, -d + r, d - r)];
}

/** Уровень воды от земли, м. */
export const poolWater = (it) => it.h - POOL_FREEBOARD;
