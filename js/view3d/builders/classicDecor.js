/**
 * Классический декор фасада (project.facadeDecor = 'classic'): карниз на кронштейнах под
 * крышей, пояс между этажами, пилястры с капителями, наличники и лучковые сандрики окон.
 * Всё строится само по стенам и проёмам. Меры — в долях места над окнами: у особняка
 * с потолками 4–5 м карниз крупный, у обычного дома — скромный.
 * Как и другие мелочи дома, не выделяется и в смету не идёт.
 */
import { prism3D } from '../meshUtils.js';
import { getQuality } from '../materials.js';
import { isAttic, isBasement, levelElevation, levelIndex, levelTop, levelWallHeight, repeatOf } from '../../model/project.js';
import { roofGeometry } from '../../geometry/roofGeometry.js';
import { bar, loft, ROOF_LIFT, STUCCO_COLOR } from './buildRoof.js';
import { at, freeRuns, intersect, rect, samePlane, strip, subtract } from './facade.js';

const STUCCO = { color: STUCCO_COLOR, roughness: 0.85 };
const FULL = 1.8; // полная высота антаблемента (карниз, кронштейны, архитрав), м
const CASING = 0.15; // ширина наличника
const IN = -0.01; // лепнина чуть утоплена в стену: нет щели и мерцания

/** Стороны, под которыми стоит дом: заделка в стену, скосы на углах — из facade.js. */
export function classicDecor(project, level, facades, bins) {
  const edges = facades.get(level.id);
  if (!edges?.length || isBasement(level)) return;
  const i = levelIndex(project, level.id);
  const base = levelElevation(project, level.id);
  const top = base + levelWallHeight(level);
  // у типового этажа и над ним, и под ним — такой же
  const above = facades.get((repeatOf(project, level) > 1 ? level : project.levels[i + 1])?.id) || [];
  const below = i > 0 && !isBasement(project.levels[i - 1]) ? facades.get(project.levels[i - 1].id) || [] : [];
  const heads = edges.flatMap((e) => e.blocks.map((b) => b.y1)).filter((y) => y < top - 0.2);
  const free = top - (heads.length ? Math.max(...heads) : top - 1);
  // под скатами мансарды карнизу не место: верх стен там наклонный
  const crown = isAttic(level) || free < 0.3 ? 0 : Math.min(FULL, free * 0.78);
  const belt = above.length ? Math.min(0.42, free * 0.5) : 0;
  const model = typical(edges);
  for (const e of edges) {
    const whole = freeRuns(e, top - 0.02, top - 0.01, { pad: () => 0 });
    const covered = samePlane(e, above);
    const own = crown ? subtract(whole, covered).filter(([p, q]) => q - p > 0.3) : [];
    const mid = belt ? intersect(whole, covered) : [];
    for (const run of own) entablature(e, run, top, crown, bins);
    for (const run of mid) interfloor(e, run, top, belt, bins);
    /** До какой высоты свободно под карнизом или поясом в точке s. */
    const lid = (s) => (own.some(([p, q]) => s > p && s < q) ? top - crown : mid.some(([p, q]) => s > p && s < q) ? top - belt : null);
    pilasters(e, base, lid, bins, i > 0 && samePlane(e, below).length > 0);
    // порог открытого проёма наверху (лоджия): плита вместо среза стены
    if (i > 0) for (const b of e.blocks) if (b.o.kind === 'arch') bins.put(STUCCO, piece(e, b.s0, b.s1, rect(-2 * b.face.g.half, 0.05, base - 0.05, base + 0.012)));
    for (const b of e.blocks) if (b.o.kind !== 'arch') surround(e, b, base, lid((b.s0 + b.s1) / 2), bins);
    blindWindow(e, model, base, lid(e.L / 2), bins);
  }
}

/** Деталь с прямыми торцами: section — [[наружу, отметка], …]. */
const piece = (e, s0, s1, section) => bar(at(e, s0, 0, 0), at(e, s1, 0, 0), e.out, section);

/** Антаблемент под крышей: архитрав в две ступени, фриз с кронштейнами, выносная плита. */
function entablature(e, run, top, h, bins) {
  const k = h / FULL;
  const y = (v) => top - v * k;
  const u = (v) => v * Math.max(0.45, k);
  bins.put(
    STUCCO,
    strip(e, run, 0, rect(IN, u(0.05), y(1.8), y(1.62))),
    strip(e, run, 0, rect(IN, u(0.08), y(1.62), y(1.44))),
    strip(e, run, 0, [[IN, y(1.44)], [u(0.1), y(1.44)], [u(0.17), y(1.36)], [u(0.17), y(1.31)], [IN, y(1.27)]]),
    strip(e, run, 0, [[IN, y(0.64)], [u(0.5), y(0.64)], [u(0.6), y(0.54)], [u(0.6), y(0.42)], [IN, y(0.32)]]),
  );
  // кронштейны: верхний брус и поджатая волюта под ним
  const step = Math.max(0.4, 0.81 * k);
  const w = Math.max(0.07, 0.2 * k);
  const len = run[1] - run[0];
  const n = Math.max(1, Math.round((len - w) / step));
  const lite = getQuality() === 'low';
  for (let i = 0; i <= n; i++) {
    const s = run[0] + w / 2 + ((len - w) * i) / n;
    const [a, b] = [s - w / 2, s + w / 2];
    if (lite) {
      bins.put(STUCCO, piece(e, a, b, [[IN, y(0.64)], [u(0.4), y(0.64)], [u(0.34), y(0.84)], [u(0.1), y(1.13)], [IN, y(1.13)]]));
      continue;
    }
    bins.put(
      STUCCO,
      piece(e, a, b, [[IN, y(0.64)], [u(0.42), y(0.64)], [u(0.42), y(0.76)], [u(0.36), y(0.82)], [IN, y(0.82)]]),
      piece(e, a + w * 0.12, b - w * 0.12, [[IN, y(0.82)], [u(0.32), y(0.82)], [u(0.3), y(0.9)], [u(0.17), y(0.99)], [IN, y(0.99)]]),
      piece(e, a + w * 0.12, b - w * 0.12, [[IN, y(0.99)], [u(0.13), y(0.99)], [u(0.17), y(1.07)], [u(0.13), y(1.15)], [IN, y(1.17)]]),
    );
  }
}

/** Пояс между этажами: полка с выносом и отлив. */
function interfloor(e, run, top, h, bins) {
  const y = (v) => top - v * h;
  bins.put(
    STUCCO,
    strip(e, run, 0, rect(IN, 0.05, y(1), y(0.55))),
    strip(e, run, 0, [[IN, y(0.55)], [0.09, y(0.55)], [0.2, y(0.25)], [0.2, y(0.08)], [IN, y(0)]]),
  );
}

/**
 * Пилястры: у углов, между окнами и на узких простенках. Простенок между открытыми
 * проёмами (портик, лоджия) закрыт целиком — выглядит колонной.
 */
function pilasters(e, base, lid, bins, raised) {
  const list = [...e.blocks].sort((p, q) => p.s0 - q.s0);
  const open = (b) => b.o?.kind === 'arch';
  const stops = [{ s1: 0 }, ...list, { s0: e.L }];
  for (let i = 0; i < stops.length - 1; i++) {
    const [p, q] = [stops[i], stops[i + 1]];
    const s0 = p.s1;
    const s1 = q.s0;
    const gap = s1 - s0;
    if (gap < 0.24) continue;
    const [first, last] = [i === 0, i === stops.length - 2];
    if ((open(p) || first) && (open(q) || last) && gap < 1 && (open(p) || open(q))) {
      pilaster(e, [s0, s1], base, lid((s0 + s1) / 2), bins, raised, [s0, s1]);
      continue;
    }
    // отступ от окна — наличник и просвет, от угла — почти вплотную
    const a = s0 + (first ? 0.06 : open(p) ? 0 : CASING + 0.08);
    const b = s1 - (last ? 0.06 : open(q) ? 0 : CASING + 0.08);
    if (b - a < 0.22) continue;
    const w = Math.min(0.55, Math.max(0.22, gap * 0.4), b - a);
    const put = (x) => pilaster(e, [x, x + w], base, lid(x + w / 2), bins, raised, [s0, s1]);
    if (first && last) {
      if (b - a > 2.4 * w) put(a), put(b - w);
      else put((a + b - w) / 2);
    } else if (first || last) {
      put(first ? a : b - w);
      if (gap > 3.2) put(first ? b - w : a);
    } else if (gap > 4) put(a), put(b - w);
    else put((a + b - w) / 2);
  }
}

/** Пилястра на отрезке run; база и капитель шире ствола, но не дальше простенка room. */
function pilaster(e, run, base, top, bins, raised, room) {
  if (top == null || top - base < 1.6) return;
  const h = top - base;
  const foot = raised ? 0.3 * Math.min(1, h / 3) : 0.22; // на верхнем этаже — пьедестал
  const cap = Math.min(0.5, h * 0.13);
  const [s0, s1] = run;
  const grow = (d) => [Math.max(room[0], s0 - d), Math.min(room[1], s1 + d)];
  const y1 = top - cap;
  bins.put(
    STUCCO,
    strip(e, grow(0.03), 0, rect(IN, 0.13, base + 0.004, base + foot)),
    strip(e, grow(0.015), 0, [[IN, base + foot], [0.11, base + foot], [0.09, base + foot + 0.08], [IN, base + foot + 0.08]]),
    strip(e, run, 0, rect(IN, 0.07, base + foot + 0.08, y1)),
    // капитель: валик, расширение кверху, плита
    strip(e, grow(0.02), 0, rect(IN, 0.1, y1, y1 + cap * 0.1)),
    strip(e, run, 0, [[IN, y1 + cap * 0.1], [0.08, y1 + cap * 0.1], [0.11, y1 + cap * 0.5], [0.17, y1 + cap * 0.8], [IN, y1 + cap * 0.8]]),
    strip(e, grow(0.05), 0, rect(IN, 0.18, y1 + cap * 0.8, top)),
  );
  const w = s1 - s0;
  if (getQuality() === 'low' || w < 0.3) return;
  // два листа капители и волюты по краям
  for (const x of [s0 + w * 0.3, s0 + w * 0.7]) bins.put(STUCCO, piece(e, x - w * 0.13, x + w * 0.13, [[0.05, y1 + cap * 0.14], [0.115, y1 + cap * 0.14], [0.155, y1 + cap * 0.5], [0.13, y1 + cap * 0.56], [0.05, y1 + cap * 0.56]]));
  for (const x of [s0 + 0.045, s1 - 0.045]) bins.put(STUCCO, piece(e, x - 0.045, x + 0.045, [[0.1, y1 + cap * 0.56], [0.16, y1 + cap * 0.56], [0.2, y1 + cap * 0.68], [0.17, y1 + cap * 0.82], [0.1, y1 + cap * 0.82]]));
}

/** Наличник окна или двери; у высоких проёмов — сандрик: лучковая арка с замковым камнем. */
function surround(e, b, base, lid, bins) {
  const w = b.s1 - b.s0;
  if (w < 0.35 || b.face.finish === 'glass') return;
  const door = b.y0 < base + 0.06;
  const [a, z] = [b.s0 - CASING, b.s1 + CASING];
  if (a < 0 || z > e.L) return;
  const y0 = door ? base + 0.004 : b.y0 - 0.02;
  const y1 = b.y1 + CASING * 0.8;
  const arched = b.o.arched;
  bins.put(STUCCO, piece(e, a, b.s0, rect(IN, 0.06, y0, arched ? b.y1 - Math.min(w / 2, 0.5) : y1)), piece(e, b.s1, z, rect(IN, 0.06, y0, arched ? b.y1 - Math.min(w / 2, 0.5) : y1)));
  if (!arched) bins.put(STUCCO, piece(e, b.s0, b.s1, rect(IN, 0.06, b.y1, y1)));
  // подоконная полка на двух сухариках
  if (!door && b.y0 > base + 0.3) {
    bins.put(STUCCO, piece(e, a - 0.05, z + 0.05, [[IN, b.y0 - 0.14], [0.1, b.y0 - 0.14], [0.15, b.y0 - 0.08], [0.15, b.y0 - 0.03], [IN, b.y0 - 0.02]]));
    for (const x of [a + 0.09, z - 0.09]) bins.put(STUCCO, piece(e, x - 0.07, x + 0.07, [[IN, b.y0 - 0.14], [0.09, b.y0 - 0.14], [0.03, b.y0 - 0.32], [IN, b.y0 - 0.32]]));
  }
  if (!arched && w > 0.6 && b.y1 - b.y0 > w * 0.9) sandrik(e, a, z, y1, lid ?? b.y1, bins);
}

/** Лучковый сандрик над наличником [a, z] от y до потолка lid. */
function sandrik(e, a, z, y, lid, bins) {
  const room = lid - y - 0.03;
  if (room < 0.14) return;
  const c = (a + z) / 2;
  const half = (z - a) / 2 + 0.08;
  const t = Math.min(0.13, room * 0.35); // толщина дуги
  const rise = Math.min(room - t, half * 0.42);
  const R = (half * half + rise * rise) / (2 * rise);
  const cy = y + rise - R;
  const am = Math.asin(Math.min(1, half / R));
  const n = getQuality() === 'low' ? 6 : 8;
  const P = (ang, r, u) => at(e, c + Math.sin(ang) * r, u, cy + Math.cos(ang) * r);
  // поле между наличником и дугой
  const field = Array.from({ length: n + 1 }, (_, i) => P(-am + (2 * am * i) / n, R, 0.045));
  bins.put(STUCCO, prism3D(field, { x: -e.out.x * 0.055, y: 0, z: -e.out.z * 0.055 }));
  const cut = (ang, r0, r1, u) => [P(ang, r0, IN), P(ang, r0, u * 0.8), P(ang, r0 + (r1 - r0) * 0.45, u), P(ang, r1, u), P(ang, r1, IN)];
  for (let i = 0; i < n; i++) {
    const [p, q] = [-am + (2 * am * i) / n, -am + (2 * am * (i + 1)) / n];
    bins.put(STUCCO, loft(cut(p, R, R + t, 0.17), cut(q, R, R + t, 0.17)));
  }
  // полка под дугой, пяты по краям и замковый камень
  bins.put(STUCCO, piece(e, c - half, c + half, rect(IN, 0.1, y - 0.03, y + Math.min(0.05, rise * 0.3))));
  for (const s of [-1, 1]) {
    const x = c + s * (half - 0.07);
    bins.put(STUCCO, piece(e, x - 0.09, x + 0.09, [[IN, y - 0.22], [0.08, y - 0.22], [0.15, y - 0.03], [IN, y - 0.03]]));
  }
  const kw = Math.min(0.13, half * 0.16);
  const ky = y + rise + t + 0.02;
  const stone = (u) => [at(e, c - kw * 0.7, u, y - 0.1), at(e, c + kw * 0.7, u, y - 0.1), at(e, c + kw, u, ky), at(e, c - kw, u, ky)];
  bins.put(STUCCO, loft(stone(IN), stone(0.2)));
}

/** Самое частое высокое окно этажа — образец для ложных окон. */
function typical(edges) {
  const all = edges.flatMap((e) => e.blocks).filter((b) => b.o.kind === 'window' && !b.o.arched && b.y1 - b.y0 > (b.s1 - b.s0) * 0.9 && b.s1 - b.s0 > 0.6);
  const key = (b) => [b.s1 - b.s0, b.y0, b.y1].map((v) => v.toFixed(2)).join();
  const count = new Map();
  for (const b of all) count.set(key(b), (count.get(key(b)) || 0) + 1);
  return all.sort((p, q) => count.get(key(q)) - count.get(key(p)))[0] || null;
}

/** Глухая короткая стена: ложное окно — наличник, сандрик и рамка, — чтобы ряд не прерывался. */
function blindWindow(e, model, base, lid, bins) {
  if (!model || lid == null || e.blocks.length || e.L < 1.9 || e.L > 3.6) return;
  const w = Math.min(model.s1 - model.s0, e.L - 1.1);
  if (w < 0.6) return;
  const s0 = e.L / 2 - w / 2;
  const fake = { s0, s1: s0 + w, y0: model.y0, y1: model.y1, o: { kind: 'window' }, face: { finish: 'plaster' } };
  surround(e, fake, base, lid, bins);
  // филёнка: рамка в поле стены
  const [a, b, y0, y1] = [s0 + 0.18, s0 + w - 0.18, model.y0 + 0.2, model.y1 - 0.2];
  const f = 0.06;
  for (const [p, q, v0, v1] of [[a, a + f, y0, y1], [b - f, b, y0, y1], [a + f, b - f, y0, y0 + f], [a + f, b - f, y1 - f, y1]]) bins.put(STUCCO, piece(e, p, q, rect(IN, 0.03, v0, v1)));
}

/** Фронтон двускатной крыши: косые карнизы под свесом и овальное слуховое окно посередине. */
export function classicPediments(project, roof, bins) {
  if (roof.type === 'flat' || isAttic(project.levels[levelIndex(project, roof.levelId)])) return;
  const H = levelTop(project, roof.levelId);
  for (const poly of roofGeometry(roof, H).gables) {
    const [a, b] = poly;
    const L = Math.hypot(b.x - a.x, b.z - a.z);
    const rise = Math.max(...poly.map((p) => p.y)) - H;
    if (L < 2.5 || rise < 0.5) continue;
    const d = { x: (b.x - a.x) / L, z: (b.z - a.z) / L };
    let out = { x: d.z, z: -d.x };
    if (out.x * (roof.x - a.x) + out.z * (roof.y - a.z) > 0) out = { x: -out.x, z: -out.z };
    // косые карнизы: вдоль скатов, чуть ниже подшивки
    for (let i = 1; i < poly.length; i++) {
      const [p, q] = [poly[i], poly[(i + 1) % poly.length]];
      if (Math.abs(p.y - q.y) < 0.05 || Math.hypot(q.x - p.x, q.z - p.z) < 0.3) continue;
      const drop = ROOF_LIFT - 0.02;
      bins.put(STUCCO, bar({ ...p, y: p.y + drop }, { ...q, y: q.y + drop }, out, [[IN, -0.3], [0.08, -0.3], [0.2, -0.16], [0.2, -0.02], [IN, 0.04]]));
    }
    if (L < 6 || rise < 1.1) continue;
    const c = { x: (a.x + b.x) / 2, y: H + rise * 0.42, z: (a.z + b.z) / 2 };
    const ry = Math.min(0.38, rise * 0.27);
    const rx = ry * 0.8;
    const E = (ang, k, u) => ({ x: c.x + d.x * Math.cos(ang) * (rx + k) + out.x * u, y: c.y + Math.sin(ang) * (ry + k), z: c.z + d.z * Math.cos(ang) * (rx + k) + out.z * u });
    const n = getQuality() === 'low' ? 12 : 24;
    bins.put({ color: '#33251f', roughness: 0.35 }, prism3D(Array.from({ length: n }, (_, i) => E((i * 2 * Math.PI) / n, 0.01, 0.015)), { x: -out.x * 0.03, y: 0, z: -out.z * 0.03 }));
    const ring = (ang) => [E(ang, -0.01, IN), E(ang, -0.01, 0.05), E(ang, 0.05, 0.08), E(ang, 0.11, 0.05), E(ang, 0.11, IN)];
    for (let i = 0; i < n; i++) bins.put(STUCCO, loft(ring((i * 2 * Math.PI) / n), ring(((i + 1) * 2 * Math.PI) / n)));
  }
}

/** Нужен ли проекту классический декор. */
export const hasClassicDecor = (project) => project.facadeDecor === 'classic';
