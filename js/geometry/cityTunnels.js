/**
 * Тоннели города: проезды под рельсами и улицами, подземные переходы. Тот же мост, только вниз: ось с глубиной вдоль неё,
 * cover — где сверху перекрытие, остальное — открытая выемка с подпорными стенками. Здесь — вырез в земле, стенки, перила
 * сверху, порталы, потолок со светильниками, ступени. Асфальт, тротуары и разметку внизу кладёт тот же cityRoads.js.
 * Глубину на карте считает tools/city/tunnels.py, у своего тоннеля — ownTunnel(). Координаты — метры города. Без DOM и без three.
 */
import { bboxOf, clipPolygonHalfPlane, convexHull, polygonArea } from '../core/geometry.js';
import { DECK_GRID, EDGE, RAIL_H, bar, bridgeKind, cutPath, deckField, deckRoads, follow, heightAt, makeBridge, merge, quad, railing, rim, stairs, stations } from './cityBridges.js';
import { LIFT } from './cityRoads.js';
import { inConvex, positive } from './cityRoadNet.js';
import { Tris, rgb } from './cityTris.js';
import { StreetPath } from './streetSpace.js';

/** Перекрытие: от земли до потолка, м. */
export const ROOF = { road: 0.9, foot: 0.6 };
/** Свой тоннель: пределы глубины и обычная глубина, м. */
export const TUNNEL = { min: 3, max: 8, road: 5.7, foot: 3.2 };
const FALL = { road: 0.08, foot: 0.5 }; // уклон спуска
const STEEP = { road: 0.13, foot: 0.6 }; // круче не бывает: короткий тоннель выйдет мельче
const HEAD = { road: 3.4, foot: 2.1 }; // м: ниже потолок не опускаем — вместо перекрытия открытая выемка
const GUARD = 0.5; // м: с такой глубины вокруг выемки перила
const HOLE = 0.15; // м: край выреза в земле — под бортиком, он шириной EDGE
const SNAP = 0.7; // м
const LIGHT = { road: 8, foot: 5 }; // м: шаг светильников

const COLORS = {
  wall: rgb('#a9a59b'),
  edge: rgb('#c4c0b6'),
  tile: rgb('#d9d3c4'),
  band: rgb('#8f9aa0'),
  roof: rgb('#b7b4ab'),
  floor: rgb('#b3ada0'),
  light: [1.6, 1.5, 1.28],
};
const shade = (c, k) => c.map((v) => v * k);
const kindOf = (cls) => (bridgeKind(cls) === 'foot' ? 'foot' : 'road');

/** Тоннель, готовый к постройке. raw { id, cls, width, name, points, z: [[s, глубина]], cover: [[a, b]], level, own }; null — опуститься негде. */
export function makeTunnel(raw) {
  const b = makeBridge({ ...raw, under: raw.cover });
  if (!b || b.kind === 'rail') return null;
  // на стыке под землёй перекрытие доходит до самого конца: в данных оно округлено и оставило бы щель в улице
  const under = [0, b.path.L].map((s) => heightAt(b.z, s) > ROOF[b.kind] + 1.5);
  const cover = merge(b.under)
    .filter(([p, q]) => q - p > 0.5)
    .map(([p, q]) => [under[0] && p < SNAP ? 0 : p, under[1] && q > b.path.L - SNAP ? b.path.L : q]);
  b.under = [];
  b.sunk = true;
  return roofed(b, cover);
}

/** Записать тоннелю перекрытия: остальное — открытая выемка. */
function roofed(b, cover) {
  b.cover = cover;
  b.top = Math.max(...b.z.map(([, h]) => h));
  b.open = [];
  let at = 0;
  for (const [p, q] of [...b.cover, [b.path.L, b.path.L]]) {
    if (p - at > 0.05) b.open.push([at, p]);
    at = Math.max(at, q);
  }
  return b;
}

export const isCovered = (b, s) => b.cover.some(([p, q]) => s >= p - 1e-3 && s <= q + 1e-3);

/** Куски тоннеля в плане: [{ s0, s1, covered, poly }] — полоса шириной side + extra в каждую сторону. */
function strips(b, extra = 0) {
  const list = stations(b);
  return list.slice(1).map((s1, i) => {
    const s0 = list[i];
    const o = b.side + extra;
    return { s0, s1, covered: isCovered(b, (s0 + s1) / 2), poly: positive(convexHull([rim(b.path, s0, -o), rim(b.path, s1, -o), rim(b.path, s1, o), rim(b.path, s0, o)])) };
  });
}

/** Углы, где тоннели сходятся под землёй: снаружи поворота между ними остался бы клин — его закрывает круглая площадка. */
function jointsOf(tunnels) {
  const ends = new Map();
  for (const b of tunnels)
    for (const s of [0, b.path.L]) {
      if (heightAt(b.z, s) < 0.3) continue;
      const p = b.path.at(s);
      const key = `${Math.round(p.x * 4)}:${Math.round(p.y * 4)}`;
      if (!ends.has(key)) ends.set(key, { x: p.x, y: p.y });
    }
  const out = [];
  for (const e of ends.values()) {
    const arms = [];
    for (const b of tunnels) {
      if (b.path.beyond(e, 0.4)) continue;
      const n = b.path.near(e);
      if (n.d > 0.4) continue;
      const add = (s, k) => {
        const q = b.path.at(s);
        arms.push({ b, s: n.s, a: Math.atan2(q.uy * k, q.ux * k) });
      };
      if (n.s > 0.4) add(Math.max(0, n.s - 0.05), -1);
      if (n.s < b.path.L - 0.4) add(Math.min(b.path.L, n.s + 0.05), 1);
    }
    if (arms.length < 2) continue;
    const turn = arms.map((q) => q.a).sort((p, q) => p - q);
    const gap = Math.max(...turn.map((a, i) => (i ? a - turn[i - 1] : a + Math.PI * 2 - turn.at(-1))));
    if (gap < Math.PI + 0.12) continue;
    const r = Math.max(...arms.map((q) => q.b.side));
    const ring = (o) => Array.from({ length: 12 }, (_, i) => ({ x: e.x + Math.cos((i / 6) * Math.PI) * (r + o), y: e.y + Math.sin((i / 6) * Math.PI) * (r + o) }));
    out.push({ ...e, r, poly: ring(0), hole: ring(HOLE), covered: arms.every((q) => isCovered(q.b, q.s)), kind: arms.some((q) => q.b.kind === 'road') ? 'road' : 'foot' });
  }
  return out;
}

/** Слой тоннелей, которые сходятся на одной глубине: всё, что нужно для постройки и для вопросов «что здесь». */
export function tunnelLayer(tunnels) {
  const rooms = tunnels.flatMap((b) => strips(b).map((c) => ({ ...c, tunnel: b, bb: bboxOf(c.poly) })));
  const joints = jointsOf(tunnels).map((j) => ({ ...j, bb: bboxOf(j.poly) }));
  return { tunnels, field: deckField(tunnels), roads: deckRoads(tunnels), rooms, joints };
}

/** Вырезы в земле над открытыми выемками: [{ poly, bb }], выпуклые. */
export function tunnelPits(tunnels) {
  if (!tunnels.length) return NONE;
  const out = [];
  for (const b of tunnels) for (const c of strips(b, HOLE)) if (!c.covered) out.push(c.poly);
  for (const list of layersOf(tunnels).values()) for (const j of jointsOf(list)) if (!j.covered) out.push(j.hole);
  return out.map((poly) => ({ poly: positive(poly), bb: bboxOf(poly) }));
}
const NONE = [];

/** Тоннели, которые сходятся или пересекаются под землёй, — один слой: между ними проход, а не стена. Map: номер → [тоннель]. */
export function layersOf(tunnels) {
  const of = tunnels.map((_, i) => i);
  const root = (i) => (of[i] === i ? i : (of[i] = root(of[i])));
  for (let i = 1; i < tunnels.length; i++) for (let j = 0; j < i; j++) if (root(i) !== root(j) && touch(tunnels[i], tunnels[j])) of[root(i)] = root(j);
  const out = new Map();
  tunnels.forEach((b, i) => out.set(root(i), [...(out.get(root(i)) || []), b]));
  return out;
}

const apart = (a, b) => a.bb.minX > b.bb.maxX || a.bb.maxX < b.bb.minX || a.bb.minY > b.bb.maxY || a.bb.maxY < b.bb.minY;
/** Тоннели карты уже увязаны между собой: хватит того, что они рядом. Свой ещё должен сойтись и по глубине. */
const touch = (a, b) => !apart(a, b) && overlaps(a, b, 0).some((c) => (!a.own && !b.own) || c.list.some((v) => Math.abs(v.h - v.g) < 0.6));

/** Где a под землёй (не мельче least) занимает то же место, что b: [{ from, to, list: [{ s, h, g, roof }] }] — h и g — их глубины, roof — закрыт ли там b, portal — не весь ли. */
function overlaps(a, b, least = 0.05) {
  const out = [];
  const n = Math.max(1, Math.ceil(a.path.L));
  for (let i = 0; i <= n; i++) {
    const s = (a.path.L * i) / n;
    const near = b.path.near(a.path.at(s));
    if (near.d > a.side + b.side + EDGE) continue;
    const [h, g] = [heightAt(a.z, s), heightAt(b.z, near.s)];
    if (h < least || g < least) continue;
    if (!out.length || s - out.at(-1).to > 4) out.push({ from: s, to: s, list: [] });
    const last = out.at(-1);
    last.to = s;
    const roof = isCovered(b, near.s);
    // край своего полотна уже под чужим перекрытием, а середина нет — здесь портал
    const portal = [-a.side, a.side].some((o) => {
      const e = b.path.near(rim(a.path, s, o));
      return e.d < b.side && isCovered(b, e.s) !== roof;
    });
    last.list.push({ s, h, g, roof, portal });
  }
  return out;
}

/** Мост, чья лестница начинается прямо над открытой выемкой (на карте она поднимается со дна), — с её края: бортик не висит поперёк прохода. */
export function offPits(b, tunnels) {
  const near = tunnels.filter((u) => !apart(b, u));
  if (b.kind !== 'foot' || !near.length) return b;
  const over = (s) => {
    const p = b.path.at(s);
    return heightAt(b.z, s) < 0.7 && near.some((u) => {
      const n = u.path.near(p);
      return n.d < u.side + b.side && heightAt(u.z, n.s) > 0.12 && !isCovered(u, n.s);
    });
  };
  let [from, to] = [0, b.path.L];
  while (from < to - 1 && over(from)) from += 0.25;
  while (to > from + 1 && over(to)) to -= 0.25;
  if (from === 0 && to === b.path.L) return b;
  const z = [[0, from ? 0 : heightAt(b.z, 0)], ...b.z.filter(([s]) => s > from + 0.5 && s < to - 0.5).map(([s, h]) => [s - from, h]), [to - from, to < b.path.L ? 0 : heightAt(b.z, to)]];
  return makeBridge({ ...b, points: cutPath(b.path, from, to), z, under: b.under.map(([p, q]) => [p - from, q - from]) });
}

/** Шаг сетки, по которой лежит пол слоя: на лестнице излом круче — сетка мельче. */
export const gridOf = (tunnels) => (tunnels.some((b) => b.kind === 'foot') ? 1 : DECK_GRID);

/** Открытые части тоннелей — как широкие дороги: там не стоят дома, деревья и столбы. */
export const openStretches = (tunnels) => tunnels.flatMap((b) => b.open.map(([p, q]) => ({ cls: b.cls, width: b.side * 2, side: b.side, points: cutPath(b.path, p, q) })));

export const inPits = (pits, p, pad = 0) => (pits || NONE).some(({ poly, bb }) => p.x > bb.minX - pad && p.x < bb.maxX + pad && p.y > bb.minY - pad && p.y < bb.maxY + pad && (inConvex(poly, p.x, p.y) || (pad > 0 && gapTo(poly, p) < pad)));

function gapTo(poly, p) {
  let best = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const [a, b] = [poly[i], poly[(i + 1) % poly.length]];
    const [ex, ey] = [b.x - a.x, b.y - a.y];
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * ex + (p.y - a.y) * ey) / (ex * ex + ey * ey || 1)));
    best = Math.min(best, Math.hypot(a.x + ex * t - p.x, a.y + ey * t - p.y));
  }
  return best;
}

/** Разрезать выпуклый кусок земли вырезами: out — что осталось землёй, holes — что над выемкой. */
export function splitByPits(poly, pits) {
  let out = [poly];
  const holes = [];
  const bb = bboxOf(poly);
  for (const h of pits) {
    if (h.bb.minX >= bb.maxX || h.bb.maxX <= bb.minX || h.bb.minY >= bb.maxY || h.bb.maxY <= bb.minY) continue;
    out = out.flatMap((p) => {
      let rest = p;
      const kept = [];
      for (let i = 0; i < h.poly.length && rest.length > 2; i++) {
        const [a, b] = [h.poly[i], h.poly[(i + 1) % h.poly.length]];
        const n = { x: -(b.y - a.y), y: b.x - a.x }; // внутрь: обход положительный
        const far = clipPolygonHalfPlane(rest, a, { x: -n.x, y: -n.y });
        if (far.length > 2 && polygonArea(far) > 1e-5) kept.push(far);
        rest = clipPolygonHalfPlane(rest, a, n);
      }
      if (rest.length < 3 || polygonArea(rest) < 1e-5) return [p];
      holes.push(rest);
      return kept;
    });
  }
  return { out, holes };
}

// ── Свой тоннель ────────────────────────────────────────────────────────

/** Какой выйдет тоннель длиной L: глубина (короткий — мельче, чем просили), длина спуска и ровное начало у земли. */
export function tunnelShape(L, deep, cls) {
  const kind = kindOf(cls);
  const flat = Math.min(kind === 'foot' ? 2 : 6, L * 0.08);
  const len = L - flat * 2;
  const ease = kind === 'foot' ? 1 : 1.5; // у плавного спуска середина круче среднего
  const ramp = Math.min(len * 0.42, (deep * ease) / FALL[kind]);
  return { flat, ramp, depth: Math.min(deep, (ramp * STEEP[kind]) / ease) };
}

/** Своя дорога глубиной deep → { tunnel, stubs }: stubs — ровные концы, они остаются на земле и сходятся с улицами. */
export function ownTunnel(road, level) {
  const path = new StreetPath(road.points);
  if (path.pts.length < 2) return null;
  const kind = kindOf(road.cls);
  const { flat, ramp, depth } = tunnelShape(path.L, road.deep, road.cls);
  if (depth < 1) return null;
  const n = kind === 'foot' ? 1 : 10;
  const fall = Array.from({ length: n + 1 }, (_, i) => [(ramp * i) / n, depth * (n === 1 ? i : (i / n) ** 2 * (3 - (2 * i) / n))]);
  const z = [[0, 0], ...fall.map(([s, h]) => [flat + s, h]), ...fall.map(([s, h]) => [path.L - flat - s, h]).reverse(), [path.L, 0]].filter(([s], i, a) => !i || s > a[i - 1][0] + 1e-6);
  const { deep, ...plain } = road; // eslint-disable-line no-unused-vars
  const tunnel = makeTunnel({ ...plain, points: path.pts, z, cover: coverOf(z, kind), level, own: true });
  if (!tunnel) return null;
  const stubs = [
    [0, flat, [false, true]],
    [path.L - flat, path.L, [true, false]],
  ].map(([a, b, open]) => ({ ...plain, points: cutPath(path, a, b), open }));
  return { tunnel, stubs };
}

/** Перекрытие — везде, где под него хватает глубины. */
function coverOf(z, kind) {
  const least = ROOF[kind] + HEAD[kind];
  const cover = [];
  for (let i = 1; i < z.length; i++) {
    const [[a, p], [b, q]] = [z[i - 1], z[i]];
    if (Math.max(p, q) <= least) continue;
    const at = (h) => a + ((h - p) / (q - p)) * (b - a);
    cover.push([p < least ? at(least) : a, q < least ? at(least) : b]);
  }
  return merge(cover);
}

const MATCH = 1.5; // м: при такой разнице глубин свой тоннель ещё подстроится под встречный

/**
 * Свои тоннели вместе с теми, что на карте. Где пути пересекаются под землёй, свой подстраивает глубину и проходит насквозь,
 * как перекрёсток; если глубины далеки или на пересечении портал, честного прохода нет — тогда это обычная улица.
 * @param roads — свои дороги с deep, по порядку; tunnels — тоннели карты; level(road) — номер слоя
 * @returns Map id → { tunnel, stubs } | { clash: { name, depth, portal } } | null — коротко, опуститься негде
 */
export function settleTunnels(roads, tunnels, level = () => 10) {
  const out = new Map();
  const others = [...tunnels];
  for (const road of roads) {
    const made = ownTunnel(road, level(road));
    if (made) {
      const near = others.filter((o) => !apart(made.tunnel, o));
      const clash = near.reduce((bad, o) => bad || adapt(made, o), null) || near.reduce((bad, o) => bad || agrees(made.tunnel, o), null);
      if (clash) {
        out.set(road.id, { clash });
        continue;
      }
      others.push(made.tunnel);
    }
    out.set(road.id, made);
  }
  return out;
}

const refuse = (o, list, portal = false) => ({ name: o.name, own: o.own, depth: Math.round(Math.max(...list.map((v) => v.g)) * 10) / 10, portal });

/** Почему свой тоннель не построить — словами для пользователя. */
export function clashText({ name, own, depth, portal }) {
  const other = name ? `тоннель «${name}»` : own ? 'ваш другой тоннель' : 'другой тоннель';
  const m = String(depth).replace('.', ',');
  if (portal) return `На пути ${other}: пересечь его можно только там, где оба уже под землёй. Сдвиньте линию.`;
  return `На пути ${other}, он на глубине ${m} м, и разойтись с ним негде. Сделайте глубину ближе к ${m} м или протяните линию дальше.`;
}

/** Сошлись ли глубины и перекрытия на пересечении; null — да. */
function agrees(b, o) {
  for (const { list } of overlaps(b, o)) {
    if (list.some((v) => Math.abs(v.h - v.g) > 0.3)) return refuse(o, list);
    if (list.some((v) => v.portal || v.roof !== isCovered(b, v.s))) return refuse(o, list, true);
  }
  return null;
}

/** Подстроить свой тоннель made под встречный o: глубина на пересечении — как у него, дальше плавно возвращается к своей. */
function adapt(made, o) {
  const b = made.tunnel;
  const { L } = b.path;
  for (const { from, to, list } of overlaps(b, o)) {
    const gap = Math.max(...list.map((v) => Math.abs(v.h - v.g)));
    if (gap > MATCH) return refuse(o, list);
    const foot = b.kind === 'foot';
    const [short, long] = foot ? [2, 4] : [10, 20];
    if (gap > 0.02) {
      if (Math.min(from, L - to) < gap * short) return refuse(o, list);
      const was = b.z;
      const want = list.map((v) => [v.s, v.g - v.h]);
      const [p, q] = [from, L - to].map((v) => Math.min(v, Math.max(foot ? 2 : 12, gap * long)));
      const fade = (k) => Math.max(0, 1 - k) ** 2 * (1 + 2 * Math.min(1, k));
      const at = (s) => heightAt(was, s) + heightAt(want, s) * (s < from ? fade((from - s) / p) : s > to ? fade((s - to) / q) : 1);
      const n = Math.ceil(L);
      const marks = [...was.map(([s]) => s), ...Array.from({ length: n + 1 }, (_, i) => (L * i) / n)].sort((x, y) => x - y);
      b.z = marks.filter((s, i) => !i || s - marks[i - 1] > 1e-3).map((s) => [s, Math.max(0, at(s))]);
    }
    let cover = coverOf(b.z, b.kind);
    // над встречной выемкой крыши нет
    for (const c of overlaps(b, o)) if (c.list.every((v) => !v.roof)) cover = cover.flatMap(([p, q]) => [[p, Math.min(q, c.from - 1)], [Math.max(p, c.to + 1), q]].filter(([x, y]) => y - x > 1));
    roofed(b, cover);
  }
  return null;
}

// ── Постройка ───────────────────────────────────────────────────────────

/** Куски отрезка a→b, которые не попали ни в один из rooms: [[k0, k1]] в долях. */
function outside(a, b, rooms, slack = -0.02) {
  let free = [[0, 1]];
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const L = Math.hypot(dx, dy) || 1;
  for (const { poly, bb } of rooms) {
    if (!free.length) break;
    if (Math.max(a.x, b.x) < bb.minX || Math.min(a.x, b.x) > bb.maxX || Math.max(a.y, b.y) < bb.minY || Math.min(a.y, b.y) > bb.maxY) continue;
    let [k0, k1] = [0, 1];
    const p = poly;
    for (let i = 0; i < p.length && k1 > k0; i++) {
      const [c, d] = [p[i], p[(i + 1) % p.length]];
      const [ex, ey] = [d.x - c.x, d.y - c.y];
      const l = Math.hypot(ex, ey) || 1;
      const at = (ex * (a.y - c.y) - ey * (a.x - c.x)) / l + slack; // стенка на самом краю соседа нужна, а торец — уже нет
      const v = (ex * dy - ey * dx) / l;
      if (Math.abs(v) < 1e-9) {
        if (at < 0) k1 = -1;
      } else if (v > 0) k0 = Math.max(k0, -at / v);
      else k1 = Math.min(k1, -at / v);
    }
    if (k1 - k0 < 0.01 / L) continue;
    free = free.flatMap(([f, e]) => [[f, Math.min(e, k0)], [Math.max(f, k1), e]].filter(([q, w]) => (w - q) * L > 0.02));
  }
  // обломок между двумя проходами — зазор между кусками соседа, а не стенка: он торчал бы ребром посреди проезда
  return free.filter(([f, e]) => (e - f) * L > (f > 0 || e < 1 ? (f > 0 && e < 1 ? 0.3 : 0.08) : 0.02));
}

/**
 * Стенки, перекрытие, порталы и ступени тоннеля b — для куска part { x, y, size }.
 * @param layer — tunnelLayer(); field(x, y) — глубина; ground(x, y) — земля
 * @returns {{ base: Tris, inner: Tris, solids: [{ poly, y0, y1, kind }] }} inner — то, что под перекрытием: светится своим светом
 */
export function* tunnelSteps(b, layer, field, ground, part) {
  const out = { base: new Tris(), inner: new Tris(), solids: [] };
  const { path, side, kind } = b;
  const mine = (p) => p.x >= part.x && p.x < part.x + part.size && p.y >= part.y && p.y < part.y + part.size;
  const low = (p) => ground(p.x, p.y) - field(p.x, p.y);
  const reach = (r) => r.bb.minX < b.bb.maxX && r.bb.maxX > b.bb.minX && r.bb.minY < b.bb.maxY && r.bb.maxY > b.bb.minY;
  const others = [...layer.rooms.filter((r) => r.tunnel !== b), ...layer.joints].filter(reach);
  const [first, last] = [0, path.L].map((s) => follow(b, layer.tunnels, s));
  // переход кольцом: его конец приходит к своему же началу, и стенка там не нужна
  const [head, tail] = [path.at(0), path.at(path.L)];
  const ring = path.L > 12 && Math.hypot(head.x - tail.x, head.y - tail.y) < 0.4 ? layer.rooms.filter((r) => r.tunnel === b) : [];
  /** Край; на стыке с продолжением — по биссектрисе. */
  const rimAt = (s, o) => {
    const q = s < 0.01 ? first : s > path.L - 0.01 ? last : null;
    if (!q) return rim(path, s, o);
    const p = path.at(s);
    const [mx, my] = [-p.uy - q.uy, p.ux + q.ux];
    const l = Math.hypot(mx, my) || 1;
    const k = o / Math.max(0.6, (mx * -p.uy + my * p.ux) / l);
    return { x: p.x + (mx / l) * k, y: p.y + (my / l) * k };
  };
  const list = stations(b);
  let n = 0;
  for (let i = 1; i < list.length; i++) {
    const [s0, s1] = [list[i - 1], list[i]];
    const mid = path.at((s0 + s1) / 2);
    if (!mine(mid)) continue;
    const covered = isCovered(b, (s0 + s1) / 2);
    const rooms = ring.length ? [...others, ...ring.filter((r) => Math.max(r.s0 - s1, s0 - r.s1) > path.L / 2)] : others;
    for (const k of [1, -1]) {
      const [a, c] = [s0, s1].map((s) => rimAt(s, side * k));
      const [A, C] = [s0, s1].map((s) => rimAt(s, (side + EDGE) * k));
      wallRun(out, a, c, A, C, { covered, kind, low, ground, others: rooms });
    }
    if (covered) ceiling(out.inner, [s0, s1].flatMap((s, j) => (j ? [rimAt(s, side), rimAt(s, -side)] : [rimAt(s, -side), rimAt(s, side)])), ground, ROOF[kind]);
    if (kind === 'foot') stairs(covered ? out.inner : out.base, b, s0, s1, low);
    if (++n % 12 === 0) yield;
  }
  // тупик под землёй: торцевая стена
  for (const [s, k] of [[0, 1], [path.L, -1]]) {
    const p = path.at(s);
    if (!mine(p) || heightAt(b.z, s) < 0.3) continue;
    const at = (o, d) => ({ x: rim(path, s, o).x - p.ux * k * d, y: rim(path, s, o).y - p.uy * k * d });
    wallRun(out, at(-side, 0), at(side, 0), at(-side, EDGE), at(side, EDGE), { covered: isCovered(b, s), kind, low, ground, others, slack: 0.02 });
  }
  for (const [p, q] of b.cover) {
    for (const [s, k] of [[p, -1], [q, 1]]) if (s > 0.2 && s < path.L - 0.2 && mine(path.at(s))) portal(out, b, s, k, low, ground);
    const step = LIGHT[kind];
    const m = Math.max(1, Math.round((q - p) / step));
    for (let i = 0; i < m; i++) {
      const s = p + ((q - p) * (i + 0.5)) / m;
      if (mine(path.at(s))) for (const o of kind === 'foot' ? [0] : [-side + 1.1, side - 1.1]) light(out.inner, b, s, o, ground);
    }
  }
  yield;
  return out;
}

/** Площадка на повороте под землёй: пол, стенки вокруг, потолок. */
export function jointTris(j, layer, field, ground, part) {
  const out = { base: new Tris(), inner: new Tris(), solids: [] };
  if (j.x < part.x || j.y < part.y || j.x >= part.x + part.size || j.y >= part.y + part.size) return out;
  const low = (p) => ground(p.x, p.y) - field(p.x, p.y);
  const others = layer.rooms.filter((r) => r.bb.minX < j.bb.maxX + 1 && r.bb.maxX > j.bb.minX - 1 && r.bb.minY < j.bb.maxY + 1 && r.bb.maxY > j.bb.minY - 1);
  const t = j.covered ? out.inner : out.base;
  const wide = (p) => ({ x: j.x + ((p.x - j.x) * (j.r + EDGE)) / j.r, y: j.y + ((p.y - j.y) * (j.r + EDGE)) / j.r });
  for (let i = 0; i < j.poly.length; i++) {
    const [a, c] = [j.poly[i], j.poly[(i + 1) % j.poly.length]];
    wallRun(out, a, c, wide(a), wide(c), { covered: j.covered, kind: j.kind, low, ground, others });
    const y = (p) => low(p) + LIFT.asphalt - 0.012; // чуть ниже дороги: она лежит сверху
    quad(t, [j.x, y(j), j.y], [a.x, y(a), a.y], [c.x, y(c), c.y], [j.x, y(j), j.y], [0, 1, 0], COLORS.floor);
  }
  if (j.covered) for (let i = 0; i < 12; i += 1) ceiling(out.inner, [j, j.poly[i], j.poly[(i + 1) % 12], j], ground, ROOF[j.kind]);
  return out;
}

/** Стенка a→c (снаружи A→C): от пола до земли с бортиком и перилами или до потолка. Где проход в соседний тоннель — пусто. */
function wallRun(out, a, c, A, C, { covered, kind, low, ground, others, slack }) {
  const mix = (p, q, k) => ({ x: p.x + (q.x - p.x) * k, y: p.y + (q.y - p.y) * k });
  for (const [k0, k1] of outside(a, c, others, slack)) {
    const [p, q, P, Q] = [mix(a, c, k0), mix(a, c, k1), mix(A, C, k0), mix(A, C, k1)];
    const n = [(p.x + q.x - P.x - Q.x) / 2, 0, (p.y + q.y - P.y - Q.y) / 2]; // внутрь
    const [gp, gq] = [ground(p.x, p.y), ground(q.x, q.y)];
    const [lp, lq] = [low(p) - 0.1, low(q) - 0.1];
    const poly = convexHull([p, q, Q, P]);
    if (covered) {
      const [tp, tq] = [gp - ROOF[kind], gq - ROOF[kind]];
      // понизу темнее, пояс на высоте плеч: иначе в коридоре не за что зацепиться глазу
      const marks = [0, 1, 1.18, null];
      for (let i = 1; i < marks.length; i++) {
        const y = (lo, hi, m) => (m === null ? hi : Math.min(hi, lo + 0.1 + m));
        const [y0, y1] = [marks[i - 1], marks[i]].map((m) => [m === 0 ? lp : y(lp, tp, m), m === 0 ? lq : y(lq, tq, m)]);
        quad(out.inner, [p.x, y0[0], p.y], [q.x, y0[1], q.y], [q.x, y1[1], q.y], [p.x, y1[0], p.y], n, i === 2 ? COLORS.band : shade(COLORS.tile, i === 1 ? 0.8 : 0.92));
      }
      out.solids.push({ poly, y0: Math.min(lp, lq) - 0.3, y1: Math.min(tp, tq), kind: 'wall' });
      continue;
    }
    const deep = (gp - low(p) + gq - low(q)) / 2;
    const guard = deep > GUARD;
    const curb = guard ? 0.2 : LIFT.slab + 0.02;
    quad(out.base, [p.x, lp, p.y], [q.x, lq, q.y], [q.x, gq + curb, q.y], [p.x, gp + curb, p.y], n, COLORS.wall);
    const [gP, gQ] = [ground(P.x, P.y), ground(Q.x, Q.y)];
    quad(out.base, [p.x, gp + curb, p.y], [q.x, gq + curb, q.y], [Q.x, gQ + curb, Q.y], [P.x, gP + curb, P.y], [0, 1, 0], COLORS.edge);
    quad(out.base, [P.x, gP - 0.2, P.y], [Q.x, gQ - 0.2, Q.y], [Q.x, gQ + curb, Q.y], [P.x, gP + curb, P.y], n.map((v) => -v), COLORS.edge);
    if (guard) railing(out.base, [(p.x + P.x) / 2, gp + curb, (p.y + P.y) / 2], [(q.x + Q.x) / 2, gq + curb, (q.y + Q.y) / 2]);
    if (deep > 0.12) out.solids.push({ poly, y0: Math.min(lp, lq) - 0.3, y1: Math.max(gp, gq) + curb + (guard ? RAIL_H : 0), kind: 'rail' });
  }
}

function ceiling(t, pts, ground, roof) {
  const p = pts.map((q) => [q.x, ground(q.x, q.y) - roof, q.y]);
  quad(t, p[0], p[1], p[2], p[3], [0, -1, 0], COLORS.roof);
}

/** Портал: лоб перекрытия, парапет и перила поперёк. k — в какую сторону открытая выемка. */
function portal(out, b, s, k, low, ground) {
  const o = b.side + EDGE;
  const m = b.path.at(s);
  const [p, q] = [rim(b.path, s, -o), rim(b.path, s, o)];
  const [n, back] = [[m.ux * k, 0, m.uy * k], 0.3];
  const [gp, gq] = [ground(p.x, p.y), ground(q.x, q.y)];
  const roof = ROOF[b.kind];
  const curb = 0.35;
  quad(out.base, [p.x, gp - roof, p.y], [q.x, gq - roof, q.y], [q.x, gq + curb, q.y], [p.x, gp + curb, p.y], n, COLORS.edge);
  const at = (e, g, d) => [e.x - m.ux * k * d, g, e.y - m.uy * k * d];
  bar(out.base, at(p, gp - 0.1, back / 2), at(q, gq - 0.1, back / 2), back, curb + 0.1, COLORS.edge);
  // перила продолжают те, что идут вдоль выемки
  railing(out.base, at(p, gp + curb, back / 2), at(q, gq + curb, back / 2));
  const pt = (e, d) => ({ x: e.x - m.ux * k * d, y: e.y - m.uy * k * d });
  out.solids.push({ poly: convexHull([p, q, pt(q, back), pt(p, back)]), y0: Math.min(gp, gq) - roof, y1: Math.max(gp, gq) + curb + RAIL_H, kind: 'rail' });
}

/** Светильник под потолком: полоса вдоль тоннеля. */
function light(t, b, s, o, ground) {
  const l = b.kind === 'foot' ? 0.6 : 0.9;
  const [p, q] = [s - l, s + l].map((v) => rim(b.path, Math.max(0, Math.min(b.path.L, v)), o));
  const y = (e) => ground(e.x, e.y) - ROOF[b.kind] - 0.09;
  bar(t, [p.x, y(p), p.y], [q.x, y(q), q.y], b.kind === 'foot' ? 0.16 : 0.24, 0.1, COLORS.light, true);
}
