/**
 * Твёрдые части архитектурных, городских и торговых предметов: призмы «многоугольник × высоты».
 * По ним ходит манекен (CollisionWorld) и проверяется, что предмет ничего не загородил (validate).
 * Под аркой и портиком пусто — твёрдые только опоры; по дороге, тротуару и ступеням ходят (walk).
 */
import { circlePolygon, rectCorners, toWorld } from '../core/geometry.js';
import { catalogItem } from '../model/catalog.js';
import { itemProp } from '../model/itemProps.js';
import { archSpans, bayPlan, colonnadeRadius, colonnadeSpots, porticoRadius } from '../model/catalogArch.js';
import { PIT_RIM, TRAMPOLINE_TOP, TURNSTILE_POST } from '../model/catalogTrade.js';
import { ROAD, crossPlan, triumphPiers } from '../model/catalogMonuments.js';

const ARCHES = new Set(['arch_arch', 'arch_arcade', 'arch_iwan']);
/** Торговля: сквозь турникет и в примерочную проходят, у остального твёрд весь прямоугольник. */
const TRADE = new Set(['turnstile', 'fitting_room', 'ball_pit', 'trampoline_park', 'mall_planter']);
/** Предметы круглой формы: твёрдое — вписанный круг, а не углы прямоугольника. */
const ROUND = new Set([
  'arch_column',
  'arch_mushroom',
  'arch_dome',
  'arch_spire',
  'arch_turret',
  'mon_flame',
  'mon_fountain',
  'mon_bin',
  'mon_planter',
  'mon_clock',
  'mon_park_lamp',
]);

/**
 * Тела предмета или null — обычный прямоугольник во всю высоту.
 * @param foot на сколько предмет продолжается ниже своего пола, до земли (портик первого этажа)
 * @returns {Array<{ poly, y0, y1, walk? }> | null} высоты — от низа предмета
 */
export function itemSolids(it, foot = 0) {
  const c = catalogItem(it.type);
  if (c?.category !== 'arch' && c?.category !== 'monument' && !TRADE.has(it.type)) return null;
  const { w, d, h } = it;
  const prop = (key) => itemProp(it, key);
  const out = [];
  const world = (x, y) => toWorld({ x, y }, it.x, it.y, it.rotation || 0);
  const put = (poly, y0, y1, walk = false) => out.push({ poly, y0, y1, ...(walk ? { walk } : {}) });
  const rect = (x, y, ww, dd, y0, y1, walk) => {
    const p = world(x, y);
    put(rectCorners(p.x, p.y, ww, dd, it.rotation || 0), y0, y1, walk);
  };
  const round = (x, y, r, y0, y1, n = 10) => {
    const p = world(x, y);
    put(circlePolygon(p.x, p.y, r, n), y0, y1);
  };
  const shape = (pts, y0, y1, walk) =>
    put(
      pts.map((p) => (Array.isArray(p) ? world(p[0], p[1]) : world(p.x, p.y))),
      y0,
      y1,
      walk,
    );

  if (ARCHES.has(it.type)) {
    if (it.type === 'arch_iwan') {
      for (const s of [-1, 1]) rect(s * w * 0.405, 0, w * 0.19, d, 0, h);
      rect(0, 0, w, d, h * 0.86, h);
      return out;
    }
    const n = it.type === 'arch_arcade' ? prop('count') : 1;
    const { pier, open } = archSpans(w, n);
    for (let i = 0; i <= n; i++) rect(-w / 2 + pier / 2 + i * (open + pier), 0, pier, d, 0, h);
    rect(0, 0, w, d, h * 0.93, h);
    return out;
  }
  switch (it.type) {
    case 'turnstile':
      for (const s of [-1, 1]) rect(s * (w / 2 - TURNSTILE_POST / 2), 0, TURNSTILE_POST, d, 0, h);
      return out;
    case 'fitting_room':
      rect(0, -d / 2 + 0.03, w, 0.06, 0, h);
      for (const s of [-1, 1]) rect(s * (w / 2 - 0.02), 0, 0.04, d, 0, h);
      return out;
    case 'ball_pit':
      for (const s of [-1, 1]) {
        rect(s * (w / 2 - PIT_RIM / 2), 0, PIT_RIM, d, 0, h * 0.8);
        rect(0, s * (d / 2 - PIT_RIM / 2), w - 2 * PIT_RIM, PIT_RIM, 0, h * 0.8);
      }
      return out;
    case 'trampoline_park':
      rect(0, 0, w, d, 0, Math.min(h, TRAMPOLINE_TOP));
      rect(0, -d / 2 + 0.12, w, 0.24, 0, h);
      return out;
    case 'mall_planter': {
      const oval = (k) => Array.from({ length: 16 }, (_, i) => [(Math.cos((i / 8) * Math.PI) * w * k) / 2, (Math.sin((i / 8) * Math.PI) * d * k) / 2]);
      shape(oval(1), 0, h * 0.3);
      shape(oval(0.68), 0, h);
      return out;
    }
    case 'arch_colonnade': {
      const r = colonnadeRadius(it, prop('form'));
      for (const p of colonnadeSpots(w, d, prop('form'), prop('count'), r * 1.16)) round(p.x, p.y, r, 0, h);
      return out;
    }
    case 'arch_mushroom':
      round(0, 0, Math.min(w, d) * 0.14, 0, h);
      return out;
    case 'arch_portico': {
      const r = porticoRadius(it);
      rect(0, 0, w, d, -foot, Math.min(0.12, h * 0.03), true);
      for (const p of colonnadeSpots(w - r * 0.6, d, 'line', prop('count'), r)) round(p.x, d / 2 - r * 1.3, r, 0, h * 0.7);
      rect(0, 0, w, d, h * 0.68, h * (prop('form') === 'flat' ? 0.84 : 0.8));
      return out;
    }
    case 'arch_bay':
      shape(bayPlan(w, d, prop('form')), -foot, h);
      return out;
    case 'arch_steps': {
      const n = prop('count');
      const form = prop('form');
      for (let i = 0; i < n; i++) {
        const [y0, y1] = [(h * i) / n, (h * (i + 1)) / n];
        const k = i / n;
        if (form === 'round') {
          const [rx, ry] = [(w / 2) * (1 - k * 0.6), d * (1 - k * 0.75)];
          shape(
            Array.from({ length: 13 }, (_, j) => [Math.cos((j / 12) * Math.PI) * rx, -d / 2 + Math.sin((j / 12) * Math.PI) * ry]),
            y0,
            y1,
            true,
          );
        } else {
          const run = (form === 'open' ? Math.min(d, w / 2) / (n + 0.5) : d / (n + 0.6)) * i;
          rect(0, -run / 2, form === 'open' ? w - run * 2 : w, d - run, y0, y1, true);
        }
      }
      return out;
    }
    case 'arch_membrane':
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) round(sx * (w / 2 - 0.15), sy * (d / 2 - 0.15), 0.1, 0, h * 0.6, 6);
      if (prop('form') === 'cone') round(0, 0, 0.1, 0, h, 6);
      return out;
    case 'arch_vault':
      // пройти можно: свод опирается по краям, а середина высоко
      if (prop('form') === 'barrel') for (const s of [-1, 1]) rect(s * w * 0.485, 0, w * 0.03, d, 0, h * 0.35);
      else for (const sx of [-1, 1]) for (const sy of [-1, 1]) rect(sx * w * 0.485, sy * d * 0.485, w * 0.03, d * 0.03, 0, h * 0.35);
      rect(0, 0, w * 0.5, d, h * 0.84, h);
      return out;
    case 'mon_statue':
    case 'mon_rider':
    case 'mon_obelisk':
      rect(0, 0, w, d, 0, h * 0.06, true);
      rect(0, 0, w * 0.62, d * (it.type === 'mon_rider' ? 0.74 : 0.62), 0, h);
      return out;
    case 'mon_arch': {
      const three = prop('form') === 'three';
      for (const [x0, x1] of triumphPiers(w, three)) rect((x0 + x1) / 2, 0, x1 - x0, d, 0, h * 0.72);
      if (three) for (const s of [-1, 1]) rect(s * w * 0.3175, 0, w * 0.17, d * 0.72, h * 0.37, h * 0.72);
      rect(0, 0, w, d, h * 0.68, h);
      return out;
    }
    case 'mon_flag':
      round(-w / 2 + 0.3, 0, 0.2, 0, h, 8);
      return out;
    case 'mon_road_lamp':
      round(prop('form') === 'double' ? 0 : -w / 2 + d / 2, 0, 0.12, 0, h, 8);
      return out;
    case 'mon_twin_lamp':
    case 'mon_park_lamp':
      round(0, 0, 0.13, 0, h, 8);
      return out;
    case 'mon_traffic':
      round(prop('form') === 'arm' ? -w / 2 + 0.26 : 0, -d * 0.3, 0.12, 0, h, 8);
      return out;
    case 'mon_sign':
      round(0, -d * 0.2, 0.05, 0, h, 6);
      return out;
    case 'mon_billboard':
      if (prop('form') === 'pillar') round(0, 0, Math.min(w, d) / 2, 0, h, 12);
      else for (const x of prop('form') === 'pole' ? [0] : [-w * 0.28, w * 0.28]) round(x, -d * 0.08, 0.22, 0, h, 8);
      return out;
    case 'mon_stop': {
      rect(0, 0, w, d, 0, 0.08, true);
      rect(0, -d / 2 + 0.12, w, 0.1, 0, h);
      if (prop('form') === 'roof') rect(w * 0.29, 0, w * 0.42, d - 0.3, 0, h);
      for (const s of prop('form') === 'roof' ? [-1] : [-1, 1]) rect(s * (w / 2 - 0.1), -0.16, 0.1, d - 0.6, 0, h);
      rect(0, 0, w, d, h - 0.16, h);
      return out;
    }
    case 'mon_bollards': {
      const n = prop('count');
      const form = prop('form');
      if (form === 'fence') rect(0, 0, w, 0.08, 0, h);
      else for (let i = 0; i < n; i++) round(-w / 2 + d / 2 + ((w - d) * i) / (n - 1), 0, d / 2, 0, form === 'domes' ? Math.min(h, d * 0.85) : h, 8);
      return out;
    }
    case 'mon_road':
    case 'mon_parking':
      rect(0, 0, w, d, 0, ROAD.top, true);
      if (it.type === 'mon_parking') rect(0, -d / 2 + ROAD.curbW / 2, w, ROAD.curbW, 0, ROAD.curb, true);
      else if (prop('extra')) for (const s of [-1, 1]) rect(0, s * (d / 2 - ROAD.curbW / 2), w, ROAD.curbW, 0, ROAD.curb, true);
      return out;
    case 'mon_cross': {
      const form = prop('form');
      const oval = (k) =>
        Array.from({ length: 24 }, (_, i) => [(Math.cos((i / 24) * Math.PI * 2) * w * k) / 2, (Math.sin((i / 24) * Math.PI * 2) * d * k) / 2]);
      if (form === 'ring') {
        shape(oval(1), 0, ROAD.top, true);
        shape(oval(0.42), 0, ROAD.curb, true);
        return out;
      }
      rect(0, 0, w, d, 0, ROAD.top, true);
      for (const p of crossPlan(w, d, form).arms.corners) shape(p, 0, ROAD.curb, true);
      return out;
    }
    default:
  }
  if (c.walk) rect(0, 0, w, d, 0, c.walk, true);
  else if (ROUND.has(it.type)) round(0, 0, Math.min(w, d) / 2, it.type === 'arch_turret' ? -foot : 0, h, 16);
  else rect(0, 0, w, d, c.toGround ? -foot : 0, h);
  return out;
}

/** На сколько предмет первого этажа продолжить вниз до земли: портик, эркер, башенка, контрфорс. */
export function itemFoot(it, base, grounded) {
  return grounded && catalogItem(it.type)?.toGround && !(it.elevation > 0.05) ? Math.max(0, base) : 0;
}
