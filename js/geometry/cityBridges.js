/**
 * Мосты, эстакады и путепроводы города: ось с высотой вдоль неё, что срезать с земли, плита с балками, опоры,
 * подпорные стенки спусков, перила, фонари, ступени. Асфальт, тротуары и разметку на мосту кладёт тот же
 * cityRoads.js — на поверхность моста вместо земли. Высоту на карте считает tools/city/bridges.py, у своей
 * эстакады — ownBridge(). Координаты — метры города, высота — от земли. Без DOM и без three.
 */
import { convexHull } from '../core/geometry.js';
import { Tris, rgb } from './cityTris.js';
import { LIFT } from './cityRoads.js';
import { BIG, LOCAL, WALKS, walkWidth } from './cityRoadNet.js';
import { StreetPath } from './streetSpace.js';

export const DECK_GRID = 5; // м: шаг сетки, по которой изгибается полотно моста
const DEEP = { road: 1, rail: 1.2, foot: 0.35 }; // м: от верха моста до низа балок
const PLATE = 0.32; // м: сама плита, ниже — балки
export const EDGE = 0.25; // м: бортик по краю, на нём перила
export const RAIL_H = 1.1; // м: перила
const GUARD = { road: 0.6, rail: 0.6, foot: 0.4 }; // м: с такой высоты нужны перила
const OPEN = 2.4; // м: ниже — насыпь, под мостом уже не пройти
const LOW = 1.45; // м: мост через реку: невысокий, но под ним вода
const APRON = 14; // м: сколько пролёта за краем нижней дороги
const PIER = 20; // м: шаг опор
const LAMP = 30; // м: шаг фонарей
const STAIR = 0.25; // круче — лестница
const TOUCH = 0.7; // м: дорога на карте и ось моста — одна линия
/** Своя эстакада: пределы высоты и обычная высота, м. */
export const OVERPASS = { min: 3, max: 15, road: 6.5, foot: 4.8 };
const RISE = { road: 0.07, foot: 0.5 }; // уклон спуска
const STEEP = { road: 0.13, foot: 0.6 }; // круче не бывает: короткая эстакада выйдет ниже

const COLORS = {
  plate: rgb('#a9a69e'),
  under: rgb('#8b8983'),
  wall: rgb('#b1ada3'),
  pier: rgb('#aca99f'),
  edge: rgb('#c4c0b6'),
  rail: rgb('#6f7f88'),
  ballast: rgb('#8d857a'),
  steel: rgb('#6b5a4e'),
  tie: rgb('#a19a8e'),
  step: rgb('#b9b4a8'),
  pole: rgb('#7c8489'),
};

export const bridgeKind = (cls) => (cls === 'rail' ? 'rail' : WALKS.has(cls) ? 'foot' : 'road');
export const walkOf = (cls) => (BIG.has(cls) || LOCAL.has(cls) ? walkWidth(cls) : 0);

/** Высота по узлам [[s, h]]. */
export function heightAt(z, s) {
  if (s <= z[0][0]) return z[0][1];
  for (let i = 1; i < z.length; i++) {
    if (s > z[i][0]) continue;
    const [[a, p], [b, q]] = [z[i - 1], z[i]];
    return p + ((q - p) * (s - a)) / (b - a || 1);
  }
  return z.at(-1)[1];
}

/** Кусок ломаной от a до b. */
export function cutPath(path, a, b) {
  const pt = (s) => {
    const p = path.at(s);
    return { x: p.x, y: p.y };
  };
  return [pt(a), ...path.pts.filter((_, i) => path.cum[i] > a + 0.01 && path.cum[i] < b - 0.01), pt(b)];
}

/**
 * Мост, готовый к постройке. raw { id, cls, width, name, points, z: [[s, h]], under: [[a, b]], level, own }:
 * z — высота верха над землёй, under — где под мостом дорога или рельсы, level — кто выше, если мосты пересекаются.
 * Ровное начало у земли остаётся обычной улицей: мост начинается там, где пошёл подъём. null — подняться негде.
 */
export function makeBridge(raw) {
  const whole = new StreetPath(raw.points);
  if (whole.pts.length < 2 || !(raw.z?.length > 1)) return null;
  const { z } = raw;
  const up = z.map(([, h]) => h > 0.02);
  if (!up.includes(true)) return null;
  const from = z[0][1] > 0.02 ? 0 : z[Math.max(0, up.indexOf(true) - 1)][0];
  const to = z.at(-1)[1] > 0.02 ? whole.L : Math.min(whole.L, z[Math.min(z.length - 1, up.lastIndexOf(true) + 1)][0]);
  if (to - from < 1) return null;
  const path = new StreetPath(cutPath(whole, from, to));
  const inner = z.filter(([s]) => s > from + 0.01 && s < to - 0.01).map(([s, h]) => [s - from, h]);
  const b = {
    id: raw.id,
    cls: raw.cls,
    width: raw.width,
    name: raw.name || '',
    level: raw.level || 1,
    own: !!raw.own,
    kind: bridgeKind(raw.cls),
    half: raw.width / 2,
    points: path.pts,
    path,
    z: [[0, heightAt(z, from)], ...inner, [path.L, heightAt(z, to)]],
    under: (raw.under || []).map(([p, q]) => [Math.max(0, p - from), Math.min(path.L, q - from)]).filter(([p, q]) => q > p),
  };
  b.side = b.half + walkOf(b.cls); // м: от оси до бортика
  b.top = Math.max(...b.z.map(([, h]) => h));
  b.open = openSpans(b);
  const r = b.side + EDGE;
  b.bb = { minX: path.b.x0 - r, minY: path.b.y0 - r, maxX: path.b.x1 + r, maxY: path.b.y1 + r };
  return b;
}

/** Где мост на опорах; остальное — насыпь с подпорными стенками. */
function openSpans(b) {
  const { z, under, path } = b;
  const above = (least, from, to) => {
    const out = [];
    let start = null;
    for (let s = from; ; s = Math.min(to, s + 0.5)) {
      const ok = heightAt(z, s) > least;
      if (ok) start ??= s;
      if ((!ok || s >= to) && start !== null) {
        if (s - start > 1) out.push([start, s]);
        start = null;
      }
      if (s >= to) return out;
    }
  };
  if (b.kind === 'foot') return above(b.top < LOW ? 0.6 : 1.1, 0, path.L);
  if (!under.length) return b.top < LOW ? above(0.75, 0, path.L) : [];
  const spans = [];
  for (const [p, q] of under) {
    const [from, to] = [Math.max(0, p - APRON), Math.min(path.L, q + APRON)];
    const last = spans.at(-1);
    if (last && from < last[1] + 12) last[1] = Math.max(last[1], to);
    else spans.push([from, to]);
  }
  // над самой дорогой пролёт есть всегда, даже если мост здесь невысок
  return spans.flatMap(([p, q]) => {
    const inside = under.filter(([a, c]) => a >= p && c <= q);
    const wide = above(OPEN, p, q);
    return merge([...wide, ...inside]);
  });
}

export function merge(list) {
  const out = [];
  for (const [a, b] of [...list].sort((p, q) => p[0] - q[0])) {
    const last = out.at(-1);
    if (last && a <= last[1] + 0.5) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
}

export const isOpen = (b, s) => b.open.some(([p, q]) => s >= p && s <= q);
/** Толщина моста: у невысокого — тоньше, чтобы под ним оставался просвет. */
export const deepAt = (b, h) => Math.min(DEEP[b.kind], Math.max(0.12, h * 0.42));

/** Мосты на земле не лежат: срезать с дорог карты то, что поднято. lines — [{ cls, path }]. Концы среза — open: это не тупик. */
export function cutRoads(roads, lines) {
  if (!lines.length) return roads;
  return roads.flatMap((r) => {
    const near = lines.filter((l) => l.cls === r.cls);
    if (!near.length) return [r];
    const path = new StreetPath(r.points);
    if (path.pts.length < 2) return [r];
    const gone = near.flatMap((l) => shared(path, l.path));
    if (!gone.length) return [r];
    const left = [];
    let at = 0;
    for (const [a, b] of [...merge(gone), [path.L, path.L]]) {
      if (a - at > 0.5) left.push({ ...r, points: cutPath(path, at, a), open: [at > 0, a < path.L] });
      at = Math.max(at, b);
    }
    return left;
  });
}

/** Куски дороги path, которые идут по оси axis: [[s0, s1]]. */
function shared(path, axis) {
  const [p, q] = [path.b, axis.b];
  if (p.x0 > q.x1 + 1 || p.x1 < q.x0 - 1 || p.y0 > q.y1 + 1 || p.y1 < q.y0 - 1) return [];
  const at = (s) => {
    const a = path.at(s);
    const n = axis.near(a);
    return { d: n.d, on: n.d <= TOUCH && Math.abs(n.ux * a.ux + n.uy * a.uy) > 0.94 && n.s > 0.01 && n.s < axis.L - 0.01 };
  };
  const step = path.L / Math.max(2, Math.ceil(path.L));
  const out = [];
  let start = null;
  let was = 0;
  for (let s = 0; ; ) {
    const { d, on } = at(s);
    if (on) start ??= s;
    if ((!on || s >= path.L) && start !== null) {
      out.push([start, on ? s : was]);
      start = null;
    }
    if (s >= path.L) break;
    was = s;
    // ось далеко — раньше, чем через столько метров, дорога до неё не дойдёт
    s = Math.min(path.L, s + Math.max(step, d - TOUCH - step));
  }
  // край среза — ровно конец моста или конец самой дороги
  const ends = [axis.pts[0], axis.pts.at(-1)].map((e) => path.near(e)).filter((e) => e.d < TOUCH).map((e) => e.s);
  const snap = (s) => ends.reduce((best, e) => (Math.abs(e - s) < Math.min(1.6, Math.abs(best - s)) ? e : best), s < 0.8 ? 0 : s > path.L - 0.8 ? path.L : s);
  return merge(out)
    .map(([a, b]) => {
      const near = [a, b].map((s) => ends.find((e) => Math.abs(e - s) < 1.6));
      return [near[0] ?? snap(a), near[1] ?? snap(b)];
    })
    .filter(([a, b]) => b - a > Math.min(3, path.L * 0.6, axis.L * 0.6));
}

/** Высота полотна в слое мостов: на мосту — его собственная, у слияния двух — плавно от одной к другой. */
export function deckField(bridges) {
  return (x, y) => {
    let [sum, all] = [0, 0];
    for (const b of bridges) {
      const pad = 30;
      if (x < b.bb.minX - pad || x > b.bb.maxX + pad || y < b.bb.minY - pad || y > b.bb.maxY + pad) continue;
      const n = b.path.near({ x, y });
      const w = 1 / (Math.max(0, n.d - b.half) + 0.25) ** 3;
      sum += w * heightAt(b.z, n.s);
      all += w;
    }
    return all ? sum / all : 0;
  };
}

/** Дороги моста для cityRoads.js: слой мостов — как отдельный кусок города без домов и земли. */
export const deckRoads = (bridges) =>
  bridges.map((b) => ({ cls: b.cls, width: b.width, name: b.name, points: b.points, own: true, tight: true, open: [b.z[0][1] < 0.05, b.z.at(-1)[1] < 0.05] }));

// ── Своя эстакада ───────────────────────────────────────────────────────

/** Какой выйдет эстакада длиной L: высота (короткая — ниже, чем просили), длина спуска и ровное начало у земли. */
export function overpassShape(L, lift, cls) {
  const kind = bridgeKind(cls);
  const flat = Math.min(kind === 'foot' ? 3 : 8, L * 0.1);
  const len = L - flat * 2;
  const ease = kind === 'foot' ? 1 : 1.5; // у плавного подъёма середина круче среднего
  const ramp = Math.min(len * 0.42, (lift * ease) / RISE[kind]);
  return { flat, ramp, height: Math.min(lift, (ramp * STEEP[kind]) / ease) };
}

/** Своя дорога с высотой lift → { bridge, stubs }: stubs — ровные концы, они остаются на земле и сходятся с улицами. */
export function ownBridge(road, level, around = []) {
  const path = new StreetPath(road.points);
  if (path.pts.length < 2) return null;
  const { flat, ramp, height } = overpassShape(path.L, road.lift, road.cls);
  if (height < 1) return null;
  const foot = bridgeKind(road.cls) === 'foot';
  const n = foot ? 1 : 10;
  const rise = Array.from({ length: n + 1 }, (_, i) => [(ramp * i) / n, height * (foot ? i / n : (i / n) ** 2 * (3 - (2 * i) / n))]);
  const z = [...rise.map(([s, h]) => [flat + s, h]), ...rise.map(([s, h]) => [path.L - flat - s, h]).reverse()];
  const raw = { ...road, points: path.pts, z: [[0, 0], ...z, [path.L, 0]].filter(([s], i, a) => !i || s > a[i - 1][0] + 1e-6), level, own: true };
  raw.under = crossings(path, road, raw.z, around);
  const bridge = makeBridge(raw);
  if (!bridge) return null;
  const { lift, ...plain } = road; // eslint-disable-line no-unused-vars
  const stubs = [
    [0, flat, [false, true]],
    [path.L - flat, path.L, [true, false]],
  ].map(([a, b, open]) => ({ ...plain, points: cutPath(path, a, b), open }));
  return { bridge, stubs };
}

/** Где под эстакадой проходят дороги и рельсы: [[s0, s1]]. */
function crossings(path, road, z, around) {
  const out = [];
  const side = road.width / 2 + walkOf(road.cls);
  for (const q of around) {
    for (let j = 1; j < q.points.length; j++) {
      const [c, d] = [q.points[j - 1], q.points[j]];
      if (Math.max(c.x, d.x) < path.b.x0 || Math.min(c.x, d.x) > path.b.x1 || Math.max(c.y, d.y) < path.b.y0 || Math.min(c.y, d.y) > path.b.y1) continue;
      for (let i = 1; i < path.pts.length; i++) {
        const [a, b] = [path.pts[i - 1], path.pts[i]];
        const [rx, ry, qx, qy] = [b.x - a.x, b.y - a.y, d.x - c.x, d.y - c.y];
        const k = rx * qy - ry * qx;
        if (Math.abs(k) < 1e-9) continue;
        const t = ((c.x - a.x) * qy - (c.y - a.y) * qx) / k;
        const u = ((c.x - a.x) * ry - (c.y - a.y) * rx) / k;
        if (t < 0 || t > 1 || u < 0 || u > 1) continue;
        const s = path.cum[i - 1] + t * (path.cum[i] - path.cum[i - 1]);
        if (heightAt(z, s) < OPEN) continue;
        const sin = Math.max(0.25, Math.abs(k) / (Math.hypot(rx, ry) * Math.hypot(qx, qy)));
        const reach = Math.min(40, (q.width / 2 + walkOf(q.cls) + 0.7 + side * Math.sqrt(1 - Math.min(1, sin) ** 2)) / sin);
        out.push([s - reach, s + reach]);
      }
    }
  }
  return merge(out);
}

// ── Постройка ───────────────────────────────────────────────────────────

/** Точка у края моста: s вдоль оси, o — вправо от неё; на повороте — по биссектрисе. */
export function rim(path, s, o) {
  const p = path.at(s);
  const i = path.cum.findIndex((c, k) => k && k < path.cum.length - 1 && Math.abs(c - s) < 1e-6);
  let [nx, ny] = [-p.uy, p.ux];
  let k = 1;
  if (i > 0) {
    const [a, b] = [path._seg(i, s), path._seg(i + 1, s)];
    const [mx, my] = [-a.uy - b.uy, a.ux + b.ux];
    const l = Math.hypot(mx, my) || 1;
    [nx, ny] = [mx / l, my / l];
    k = 1 / Math.max(0.6, nx * -a.uy + ny * a.ux);
  }
  return { x: p.x + nx * o * k, y: p.y + ny * o * k };
}

/** Четырёхугольник a-b-c-d (точки [x, y, z]) с нормалью в сторону out. */
export function quad(t, a, b, c, d, out, color) {
  const u = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const v = [d[0] - b[0], d[1] - b[1], d[2] - b[2]];
  let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const l = Math.hypot(...n);
  if (l < 1e-9) return;
  n = n.map((k) => k / l);
  if (n[0] * out[0] + n[1] * out[1] + n[2] * out[2] > 0) {
    t.tri(a, b, c, n, color);
    t.tri(a, c, d, n, color);
  } else {
    n = n.map((k) => -k);
    t.tri(a, c, b, n, color);
    t.tri(a, d, c, n, color);
  }
}

/** Столб: число граней n, снизу доверху. */
function column(t, x, y, r, y0, y1, color, n = 10) {
  const at = (i) => [Math.cos((i / n) * Math.PI * 2), Math.sin((i / n) * Math.PI * 2)];
  for (let i = 0; i < n; i++) {
    const [[a, b], [c, d]] = [at(i), at(i + 1)];
    quad(t, [x + a * r, y0, y + b * r], [x + c * r, y0, y + d * r], [x + c * r, y1, y + d * r], [x + a * r, y1, y + b * r], [a + c, 0, b + d], color);
  }
}

const ring = (x, y, r) => [
  { x: x - r, y: y - r },
  { x: x + r, y: y - r },
  { x: x + r, y: y + r },
  { x: x - r, y: y + r },
];

/** Брус между точками p и q ([x, y, z] — середина низа) шириной w и высотой h: верх и бока. */
export function bar(t, p, q, w, h, color, bottom = false) {
  const l = Math.hypot(q[0] - p[0], q[2] - p[2]) || 1;
  const [nx, ny] = [(-(q[2] - p[2]) / l) * (w / 2), ((q[0] - p[0]) / l) * (w / 2)];
  const at = (e, k, up) => [e[0] + nx * k, e[1] + up, e[2] + ny * k];
  quad(t, at(p, 1, h), at(q, 1, h), at(q, -1, h), at(p, -1, h), [0, 1, 0], color);
  if (bottom) quad(t, at(p, 1, 0), at(q, 1, 0), at(q, -1, 0), at(p, -1, 0), [0, -1, 0], color);
  for (const k of [1, -1]) quad(t, at(p, k, 0), at(q, k, 0), at(q, k, h), at(p, k, h), [nx * k, 0, ny * k], color);
}

/** Перила вдоль отрезка p→q ([x, y, z]): стойки, поручень и две перекладины. */
export function railing(t, p, q, posts = true) {
  const l = Math.hypot(q[0] - p[0], q[2] - p[2]);
  for (const [up, w, h] of [
    [RAIL_H - 0.06, 0.07, 0.06],
    [0.66, 0.035, 0.035],
    [0.32, 0.035, 0.035],
  ])
    bar(t, [p[0], p[1] + up, p[2]], [q[0], q[1] + up, q[2]], w, h, COLORS.rail);
  const n = posts ? Math.max(1, Math.round(l / 2)) : 0;
  for (let i = 0; i < n; i++) {
    const k = (i + 0.5) / n;
    column(t, p[0] + (q[0] - p[0]) * k, p[2] + (q[2] - p[2]) * k, 0.035, p[1] + (q[1] - p[1]) * k, p[1] + (q[1] - p[1]) * k + RAIL_H, COLORS.rail, 4);
  }
}

/** Закрыто ли место соседним мостом того же слоя: там не нужны ни перила, ни стенка — дорога продолжается. */
const joinedAt = (b, mates, p) => mates.some((q) => q !== b && !q.path.beyond(p, q.side) && q.path.near(p).d < q.side + 0.05 && inside(q, p));
const inside = (q, p) => {
  const n = q.path.near(p);
  const along = (p.x - n.x) * n.ux + (p.y - n.y) * n.uy;
  return Math.abs(along) < 0.05;
};

/** Мост продолжается другим такой же ширины: куда тот идёт от конца s (по ходу нашего) или null. */
export function follow(b, mates, s) {
  const e = b.path.at(s);
  const next = [];
  for (const q of mates) {
    if (q === b) continue;
    for (const t of [0, q.path.L]) {
      const p = q.path.at(t);
      if (Math.hypot(p.x - e.x, p.y - e.y) > 0.25) continue;
      const sign = (t === 0) === s > 0 ? 1 : -1; // встречная ось — в обратную сторону
      next.push({ ux: p.ux * sign, uy: p.uy * sign, side: q.side });
    }
  }
  return next.length === 1 && Math.abs(next[0].side - b.side) < 0.5 && next[0].ux * e.ux + next[0].uy * e.uy > 0.3 ? next[0] : null;
}

/** Точки, где резать мост: через шаг и в узлах оси, пролётов и высоты. */
export function stations(b) {
  const step = b.kind === 'foot' ? 2 : 4;
  const marks = [0, b.path.L, ...b.path.cum, ...b.open.flat()];
  if (b.kind === 'foot') marks.push(...b.z.map(([s]) => s));
  marks.sort((p, q) => p - q);
  const out = [0];
  for (const m of marks) {
    const from = out.at(-1);
    if (m - from < 0.05) continue;
    const n = Math.max(1, Math.ceil((m - from) / step - 0.01));
    for (let i = 1; i <= n; i++) out.push(i === n ? m : from + ((m - from) * i) / n);
  }
  out[out.length - 1] = b.path.L;
  return out;
}

/** Места опор: не ближе полуметра к нижней дороге. [{ s }] */
export function piers(b) {
  const out = [];
  const r = b.kind === 'foot' ? 0.45 : 0.75;
  for (const [p, q] of b.open) {
    if (b.top < LOW) {
      // мост через реку: опора посередине длинного пролёта
      const n = Math.floor((q - p) / 24);
      for (let i = 1; i <= n; i++) out.push(p + ((q - p) * i) / (n + 1));
      continue;
    }
    const busy = b.under.filter(([a, c]) => c > p && a < q);
    let at = p;
    for (const [a, c] of [...busy, [q, q]]) {
      // свободное место от at до a
      const [from, to] = [at + r, a - r];
      if (to >= from) {
        const edge = [];
        if (busy.length && at > p) edge.push(from);
        if (a < q) edge.push(to);
        const room = to - from;
        if (edge.length === 2 && room < 6) out.push((from + to) / 2);
        else {
          out.push(...edge);
          const [s0, s1] = [edge.includes(from) ? from : at, edge.includes(to) ? to : a];
          const n = Math.floor((s1 - s0) / (b.kind === 'foot' ? 12 : PIER) - 0.2);
          for (let i = 1; i <= n; i++) out.push(s0 + ((s1 - s0) * i) / (n + 1));
        }
      }
      at = Math.max(at, c);
    }
  }
  return out.filter((s) => heightAt(b.z, s) - deepAt(b, heightAt(b.z, s)) > (b.top < LOW ? 0.1 : 0.9)).sort((p, q) => p - q);
}

/**
 * Всё, что под полотном и по его краям, — для куска part { x, y, size }.
 * @param mates — мосты того же слоя; field(x, y) — высота полотна над землёй; ground(x, y) — земля
 * @returns {{ base: Tris, lamp: Tris, solids: [{ poly, y0, y1, kind }] }}
 */
export function* bridgeSteps(b, mates, field, ground, part) {
  const out = { base: new Tris(), lamp: new Tris(), solids: [] };
  const { path, side, kind } = b;
  const t = out.base;
  const own = (p) => p.x >= part.x && p.x < part.x + part.size && p.y >= part.y && p.y < part.y + part.size;
  const deck = (p) => ground(p.x, p.y) + field(p.x, p.y);
  const lift = kind === 'rail' ? 0.04 : side > b.half ? LIFT.slab : LIFT.path;
  const list = stations(b);
  const [first, last] = [0, path.L].map((s) => follow(b, mates, s));
  /** Край моста; на стыке с продолжением — по биссектрисе, чтобы стенки и перила сошлись без щели. */
  const rimAt = (s, o) => {
    const q = s < 0.01 ? first : s > path.L - 0.01 ? last : null;
    if (!q) return rim(path, s, o);
    const p = path.at(s);
    const [mx, my] = [-p.uy - q.uy, p.ux + q.ux];
    const l = Math.hypot(mx, my) || 1;
    const k = o / Math.max(0.6, (mx * -p.uy + my * p.ux) / l);
    return { x: p.x + (mx / l) * k, y: p.y + (my / l) * k };
  };
  let n = 0;
  for (let i = 1; i < list.length; i++) {
    const [s0, s1] = [list[i - 1], list[i]];
    const mid = path.at((s0 + s1) / 2);
    if (!own(mid)) continue;
    const open = isOpen(b, (s0 + s1) / 2);
    const axis = [s0, s1].map((s) => path.at(s));
    const deep = axis.map((p) => deepAt(b, field(p.x, p.y)));
    for (const k of [1, -1]) {
      const [a, c] = [s0, s1].map((s) => rimAt(s, side * k));
      const m = { x: (a.x + c.x) / 2, y: (a.y + c.y) / 2 };
      if (joinedAt(b, mates, m)) continue;
      const [A, C] = [s0, s1].map((s) => rimAt(s, (side + EDGE) * k));
      const [ya, yc] = [deck(a), deck(c)];
      const h = (ya + yc) / 2 - ground(m.x, m.y);
      const nx = -mid.uy * k;
      const ny = mid.ux * k;
      const guard = h > GUARD[kind];
      const curb = guard ? (kind === 'foot' ? 0.12 : 0.3) : lift + 0.02;
      // бортик: верх и внутренняя грань
      quad(t, [a.x, ya + curb, a.y], [c.x, yc + curb, c.y], [C.x, yc + curb, C.y], [A.x, ya + curb, A.y], [0, 1, 0], COLORS.edge);
      quad(t, [a.x, ya, a.y], [c.x, yc, c.y], [c.x, yc + curb, c.y], [a.x, ya + curb, a.y], [-nx, 0, -ny], COLORS.edge);
      const foot = [A, C].map((p, j) => (open ? [ya, yc][j] - Math.min(deep[j], PLATE + 0.1) : ground(p.x, p.y) - 0.4));
      quad(t, [A.x, foot[0], A.y], [C.x, foot[1], C.y], [C.x, yc + curb, C.y], [A.x, ya + curb, A.y], [nx, 0, ny], open ? COLORS.edge : COLORS.wall);
      const poly = convexHull([a, c, C, A]);
      if (guard) {
        const at = (p, q, y) => [(p.x + q.x) / 2, y + curb, (p.y + q.y) / 2];
        railing(t, at(a, A, ya), at(c, C, yc));
        out.solids.push({ poly, y0: open ? Math.min(ya, yc) - deep[0] : Math.min(...foot), y1: Math.max(ya, yc) + RAIL_H, kind: 'rail' });
      } else if (!open) out.solids.push({ poly, y0: Math.min(...foot), y1: Math.min(ya, yc), kind: 'wall' });
    }
    if (open) span(t, b, [s0, s1], axis, deep, deck);
    if (kind === 'rail') track(t, b, [s0, s1], axis, deck);
    else if (kind === 'foot') stairs(t, b, s0, s1, deck);
    if (++n % 12 === 0) yield;
  }
  for (const s of b.open.flat()) {
    const p = path.at(s);
    if (own(p) && s > 0.1 && s < path.L - 0.1) abutment(out, b, s, deck, ground);
  }
  for (const s of piers(b)) if (own(path.at(s))) pier(out, b, s, deck, ground);
  yield;
  if (kind === 'road' && b.width >= 7 && b.top > 2) {
    for (let s = LAMP / 2, k = 1; s < path.L; s += LAMP, k = -k) {
      const p = rim(path, s, (side + EDGE / 2) * k);
      if (!own(path.at(s)) || field(p.x, p.y) < GUARD.road || joinedAt(b, mates, rim(path, s, side * k))) continue;
      lamp(out, p, path.at(s), k, deck(p) + 0.3);
    }
  }
  return out;
}

/** Пролёт между двумя сечениями: низ плиты и балки вдоль. */
function span(t, b, [s0, s1], axis, deep, deck) {
  const wide = b.side + EDGE;
  const plate = deep.map((d) => Math.min(d, PLATE + 0.1));
  const at = (j, o, down) => {
    const p = rim(b.path, [s0, s1][j], o);
    return [p.x, deck(p) - down, p.y]; // земля под мостом бывает с поперечным уклоном: низ повторяет верх
  };
  quad(t, at(0, -wide, plate[0]), at(1, -wide, plate[1]), at(1, wide, plate[1]), at(0, wide, plate[0]), [0, -1, 0], COLORS.under);
  if (deep[0] - plate[0] < 0.1 && deep[1] - plate[1] < 0.1) return;
  const n = Math.max(2, Math.round((wide * 2) / 2.6));
  for (let i = 0; i < n; i++) {
    const o = -wide + 0.6 + ((wide * 2 - 1.2) * i) / (n - 1);
    const w = 0.24;
    quad(t, at(0, o - w, deep[0]), at(1, o - w, deep[1]), at(1, o + w, deep[1]), at(0, o + w, deep[0]), [0, -1, 0], COLORS.under);
    for (const k of [1, -1]) {
      const { ux, uy } = axis[0];
      quad(t, at(0, o + w * k, plate[0]), at(1, o + w * k, plate[1]), at(1, o + w * k, deep[1]), at(0, o + w * k, deep[0]), [-uy * k, 0, ux * k], COLORS.plate);
    }
  }
}

/** Путь на мосту: щебень, шпалы, два рельса. */
function track(t, b, [s0, s1], axis, deck) {
  const [p, q] = axis.map((a) => [a.x, deck(a) + 0.04, a.y]);
  bar(t, p, q, b.side * 2, 0.001, COLORS.ballast);
  const { ux, uy } = axis[0];
  for (const o of [-0.76, 0.76]) {
    const [a, c] = [s0, s1].map((s, j) => {
      const r = rim(b.path, s, o);
      return [r.x, [p, q][j][1] + 0.1, r.y];
    });
    bar(t, a, c, 0.08, 0.14, COLORS.steel);
  }
  const n = Math.max(1, Math.round((s1 - s0) / 0.8));
  for (let i = 0; i < n; i++) {
    const k = (i + 0.5) / n;
    const [x, y, z] = [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k + 0.05, p[2] + (q[2] - p[2]) * k];
    const at = (u, v) => [x + ux * u - uy * v, y, z + uy * u + ux * v];
    quad(t, at(-0.13, -1.3), at(0.13, -1.3), at(0.13, 1.3), at(-0.13, 1.3), [0, 1, 0], COLORS.tie);
  }
}

/** Ступени там, где тропинка круче пандуса; в тоннеле (sunk) z — глубина. */
export function stairs(t, b, s0, s1, deck) {
  const rise = (heightAt(b.z, s1) - heightAt(b.z, s0)) * (b.sunk ? -1 : 1);
  if (Math.abs(rise) / (s1 - s0) < STAIR) return;
  const n = Math.max(1, Math.round(Math.abs(rise) / 0.16));
  const w = b.half - 0.01;
  for (let i = 0; i < n; i++) {
    const [a, c] = [s0 + ((s1 - s0) * i) / n, s0 + ((s1 - s0) * (i + 1)) / n];
    const [p, q] = [b.path.at(a), b.path.at(c)];
    const y = Math.max(deck(p), deck(q)) + LIFT.path + 0.02;
    const [low, k] = rise > 0 ? [a, -1] : [c, 1];
    const [L, R] = [rim(b.path, low, -w), rim(b.path, low, w)];
    const [A, B, C, D] = [rim(b.path, a, -w), rim(b.path, c, -w), rim(b.path, c, w), rim(b.path, a, w)];
    quad(t, [A.x, y, A.y], [B.x, y, B.y], [C.x, y, C.y], [D.x, y, D.y], [0, 1, 0], COLORS.step);
    quad(t, [L.x, y - 0.2, L.y], [R.x, y - 0.2, R.y], [R.x, y, R.y], [L.x, y, L.y], [p.ux * k, 0, p.uy * k], COLORS.wall);
  }
}

/** Устой: стена под мостом там, где насыпь кончается и начинается пролёт. */
function abutment(out, b, s, deck, ground) {
  const wide = b.side + EDGE;
  const [p, q] = [rim(b.path, s, -wide), rim(b.path, s, wide)];
  const m = b.path.at(s);
  const [yp, yq] = [deck(p) - 0.1, deck(q) - 0.1];
  const low = Math.min(ground(p.x, p.y), ground(q.x, q.y)) - 0.4;
  if (b.kind === 'foot' && field0(b, s) < 1.2) return;
  for (const k of [1, -1]) quad(out.base, [p.x, low, p.y], [q.x, low, q.y], [q.x, yq, q.y], [p.x, yp, p.y], [m.ux * k, 0, m.uy * k], COLORS.wall);
  const d = 0.15;
  out.solids.push({
    poly: [
      { x: p.x - m.ux * d, y: p.y - m.uy * d },
      { x: q.x - m.ux * d, y: q.y - m.uy * d },
      { x: q.x + m.ux * d, y: q.y + m.uy * d },
      { x: p.x + m.ux * d, y: p.y + m.uy * d },
    ],
    y0: low,
    y1: Math.min(yp, yq) - 0.2,
    kind: 'wall',
  });
}
const field0 = (b, s) => heightAt(b.z, s);

/** Опора: столбы и ригель поперёк. */
function pier(out, b, s, deck, ground) {
  const m = b.path.at(s);
  const h = heightAt(b.z, s);
  const topAt = (p) => deck(p) - deepAt(b, h) + 0.02;
  const wide = b.side + EDGE;
  const foot = b.kind === 'foot';
  const cap = foot || h < 3 ? 0 : 0.6;
  const n = wide < 2.6 ? 1 : Math.max(2, Math.round((wide * 2) / 5.5));
  const r = foot ? 0.24 : b.top < LOW ? 0.35 : 0.5;
  for (let i = 0; i < n; i++) {
    const o = n === 1 ? 0 : -wide + 1.5 + ((wide * 2 - 3) * i) / (n - 1);
    const p = rim(b.path, s, o);
    const y0 = ground(p.x, p.y) - 0.4;
    const y1 = topAt(p);
    column(out.base, p.x, p.y, r, y0, y1 - cap, COLORS.pier, foot ? 8 : 12);
    out.solids.push({ poly: ring(p.x, p.y, r * 0.9), y0, y1: y1 - 0.05, kind: 'wall' });
  }
  if (cap || foot) {
    const [p, q] = [rim(b.path, s, -wide + 0.15), rim(b.path, s, wide - 0.15)];
    const deep = cap || 0.2;
    bar(out.base, [p.x, topAt(p) - deep, p.y], [q.x, topAt(q) - deep, q.y], foot ? 0.3 : 1.1, deep, COLORS.pier, true);
    for (const [e, k] of [
      [p, -1],
      [q, 1],
    ]) {
      const w = (foot ? 0.3 : 1.1) / 2;
      const y1 = topAt(e);
      const [A, B] = [
        [e.x - m.ux * w, e.y - m.uy * w],
        [e.x + m.ux * w, e.y + m.uy * w],
      ];
      quad(out.base, [A[0], y1 - deep, A[1]], [B[0], y1 - deep, B[1]], [B[0], y1, B[1]], [A[0], y1, A[1]], [-m.uy * k, 0, m.ux * k], COLORS.pier);
    }
  }
}

/** Фонарь на бортике: столб, кронштейн над проезжей частью, светильник. */
function lamp(out, p, m, k, y0) {
  const y1 = y0 + 7.5;
  column(out.base, p.x, p.y, 0.08, y0, y1, COLORS.pole, 6);
  const [ix, iy] = [m.uy * k, -m.ux * k];
  const e = [p.x + ix * 2, y1 + 0.25, p.y + iy * 2];
  bar(out.base, [p.x, y1 - 0.05, p.y], e, 0.07, 0.07, COLORS.pole, true);
  bar(out.lamp, [e[0] - ix * 0.35, e[1] - 0.06, e[2] - iy * 0.35], [e[0] + ix * 0.35, e[1] - 0.02, e[2] + iy * 0.35], 0.26, 0.1, COLORS.edge, true);
}

/**
 * Мостик вровень с дорогой: только бортик и перила по сторонам. roads — дороги рядом: на них перила не ставим.
 * @param rail { cls, width, points }
 */
export function flatRails(rail, roads, ground, part) {
  const out = { base: new Tris(), solids: [] };
  const path = new StreetPath(rail.points);
  if (path.pts.length < 2) return out;
  const walk = walkOf(rail.cls);
  const o = rail.width / 2 + walk + 0.12;
  const n = Math.max(1, Math.ceil(path.L / 4));
  const cuts = [...new Set([...Array.from({ length: n + 1 }, (_, i) => (path.L * i) / n), ...path.cum])].sort((p, q) => p - q);
  const clear = (p) => roads.every((r) => r.path.beyond(p, r.half) || r.path.near(p).d > r.half + 0.1);
  for (let i = 1; i < cuts.length; i++) {
    if (cuts[i] - cuts[i - 1] < 0.05) continue;
    const m = path.at((cuts[i] + cuts[i - 1]) / 2);
    if (m.x < part.x || m.y < part.y || m.x >= part.x + part.size || m.y >= part.y + part.size) continue;
    for (const k of [1, -1]) {
      const [a, c] = [cuts[i - 1], cuts[i]].map((s) => rim(path, s, o * k));
      if (![a, c, { x: (a.x + c.x) / 2, y: (a.y + c.y) / 2 }].every(clear)) continue;
      const [ya, yc] = [a, c].map((p) => ground(p.x, p.y));
      const curb = walk ? 0.28 : 0.16;
      bar(out.base, [a.x, ya - 0.3, a.y], [c.x, yc - 0.3, c.y], 0.22, 0.3 + curb, COLORS.edge);
      railing(out.base, [a.x, ya + curb, a.y], [c.x, yc + curb, c.y]);
      const w = 0.11;
      const [nx, ny] = [-m.uy * w, m.ux * w];
      out.solids.push({
        poly: [
          { x: a.x + nx, y: a.y + ny },
          { x: c.x + nx, y: c.y + ny },
          { x: c.x - nx, y: c.y - ny },
          { x: a.x - nx, y: a.y - ny },
        ],
        y0: Math.min(ya, yc) - 0.3,
        y1: Math.max(ya, yc) + curb + RAIL_H,
        kind: 'rail',
      });
    }
  }
  return out;
}
