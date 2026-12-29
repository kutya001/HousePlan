/**
 * Архитектурные элементы здания города, которые собрал человек: портики, аркады, купола, эркеры, раскосы, статуи…
 * Какие бывают и какие у них поля — cityPartKinds.js. Рисунок и тела для столкновений собираются вместе. Без DOM и без three.
 */
import { polygonCentroid } from '../core/geometry.js';
import { Tris, rgb } from './cityTris.js';
import { bar, belt, sheet, shiny } from './cityDetails.js';
import { buildingEntries, buildingFaces, buildingFront, buildingLevels } from './cityFacade.js';
import { between } from './cityForms.js';
import { partValues } from './cityPartKinds.js';
import { onDoorway } from './landmarkParts.js';
import { DOOR, colonnade, foot, pane, pier, spread, walls } from './landmark/kit.js';
import { arch, beam, blob, box, circle, domeProfile, facade, facet, frame, lathe, pediment, person, prism, quad, rod } from './landmark/shapes.js';
import { letters, textWidth } from './landmark/letters.js';

const TURN = { front: 0, right: -90, back: 180, left: 90 };
const GLASS = '#7795a6';
const GOLD = '#d8b04a';
const off = (a, b) => Math.abs(((((a - b) % 360) + 540) % 360) - 180);

/** Собранное один раз: тела нужны на каждом шагу прогулки. Ключ — здание с правками. */
const known = new WeakMap();

/** @returns {{ t: Tris, solids: [{ poly, y0, y1 }] }} */
export function userParts(b, groundAt, { simple = false } = {}) {
  const had = known.get(b);
  if (had && had.groundAt === groundAt && (had.simple === simple || !had.simple)) return had;
  const ctx = context(b, groundAt, simple);
  for (const raw of b.parts || []) {
    const p = partValues(raw);
    if (b.look !== 'canopy') DRAW[p.kind]?.(ctx, p);
  }
  const out = { t: ctx.t, solids: ctx.solids, simple, groundAt };
  known.set(b, out);
  return out;
}

/** Всё, что нужно элементам: отметки, грани стен, двери, стороны. */
function context(b, groundAt, simple) {
  const levels = buildingLevels(b, groundAt);
  const front = buildingFront(b);
  const { list } = buildingEntries(b, groundAt, front);
  const edge = b.points.map((p, i) => ({ p, q: b.points[(i + 1) % b.points.length] }))[front];
  const L = Math.hypot(edge.q.x - edge.p.x, edge.q.y - edge.p.y) || 1;
  const e = { p: edge.p, ux: (edge.q.x - edge.p.x) / L, uy: (edge.q.y - edge.p.y) / L };
  const ways = list.map((d) => ({ e, s: d.s }));
  const main = b.frontDeg ?? (Math.atan2(-e.ux, e.uy) * 180) / Math.PI;
  const faces = buildingFaces(b, levels);
  const solids = [];
  const ctx = {
    t: new Tris(), b, levels, simple, faces, solids, ways,
    ground: groundAt,
    free: (poly) => !onDoorway(poly, ways),
    solid: (poly, y0, y1) => solids.push({ poly, y0, y1 }),
    /** Высота пола этажа, счёт с нуля; to: 0 — верх здания. */
    y: (f) => (f >= b.floors ? levels.top : levels.floor + f * levels.floorH),
    span: (p) => [Math.min((p.from || 1) - 1, b.floors - 1), p.to ? Math.min(b.floors, Math.max(p.to, p.from || 1)) : b.floors],
    /** Грани стен этой стороны, которые проходят через этажи from…to. */
    along(p) {
      const [f0, f1] = ctx.span(p);
      return faces.filter((f) => f.tier.body !== 2 && f.f1 > f0 && f.f0 < f1 && f.L > 1.2 && (p.side === 'all' || off(deg(f), main + TURN[p.side]) <= 45));
    },
    /** Контур корпуса на этаже: у ярусов он разный. */
    ring(f, body = 0) {
      const tier = b.tiers?.find((q) => q.body === body && f >= q.f0 && f < q.f1) || b.tiers?.findLast((q) => q.body === body);
      return tier ? between(tier, Math.min(1, Math.max(0, (f - tier.f0) / (tier.f1 - tier.f0)))) : b.points;
    },
    /** Сетка фасада для элемента: самая длинная стена стороны, а у круглых — касательная плоскость. */
    side(p, f = 0) {
      const pts = ctx.ring(f);
      const want = main + TURN[p.side === 'all' ? 'front' : p.side];
      const long = walls({ points: pts }).filter((F) => off(F.deg, want) <= 45).sort((q, r) => r.L - q.L)[0];
      const flatBox = facade(f && b.tiers ? { rect: rectOf(pts, want) } : b, want);
      return long && long.L > flatBox.L * 0.45 ? long : flatBox;
    },
    sides: (p) => (p.side === 'all' ? ['front', 'right', 'back', 'left'] : [p.side]),
    main,
  };
  return ctx;
}

const deg = (f) => (Math.atan2(f.n[1], f.n[0]) * 180) / Math.PI;

/** Прямоугольник вокруг контура, одна сторона которого смотрит на angle. */
function rectOf(pts, angle) {
  const a = (angle * Math.PI) / 180;
  const [cs, sn] = [Math.cos(a), Math.sin(a)];
  const u = pts.map((p) => p.x * cs + p.y * sn);
  const v = pts.map((p) => -p.x * sn + p.y * cs);
  const [u0, u1, v0, v1] = [Math.min(...u), Math.max(...u), Math.min(...v), Math.max(...v)];
  const [cu, cv] = [(u0 + u1) / 2, (v0 + v1) / 2];
  return { x: cu * cs - cv * sn, y: cu * sn + cv * cs, w: u1 - u0, d: v1 - v0, angle };
}

/** Места по границам окон: every — через сколько; крайние — у углов. */
function joints(f, every, w) {
  const n = f.bays || Math.max(1, Math.round(f.L / 3.3));
  const out = [];
  for (let i = 0; i <= n; i += every) out.push(Math.min(f.L - w / 2, Math.max(w / 2, (i * f.L) / n)));
  if ((n % every) && f.L > 6) out.push(f.L - w / 2);
  return out;
}

/** Стоит ли накладка на пути к двери. */
const blocked = (ctx, f, s0, s1, out) => {
  const at = (s, o) => {
    const [x, , y] = f.at(s, o, f.y0);
    return { x, y };
  };
  return f.f0 === 0 && !ctx.free([at(s0, 0), at(s1, 0), at(s1, out), at(s0, out)]);
};

/** Вертикальные накладки: пилястры, рёбра. */
function uprights(ctx, p, { heads = false } = {}) {
  const [f0, f1] = ctx.span(p);
  const color = rgb(p.color);
  for (const f of ctx.along(p)) {
    const [y0, y1] = [Math.max(f.y0, ctx.y(f0)), Math.min(f.f1 === ctx.b.floors ? ctx.levels.top : f.y1, ctx.y(f1))];
    if (y1 - y0 < 0.3) continue;
    for (const s of joints(f, p.every, p.w)) {
      const from = blocked(ctx, f, s - p.w / 2, s + p.w / 2, p.out) ? Math.max(y0, ctx.levels.floor + DOOR.high) : y0;
      const low = f0 === 0 && f.f0 === 0 && from === y0 ? ctx.levels.floor - 0.5 : from;
      if (y1 - from < 0.3) continue;
      bar(ctx.t, f, s - p.w / 2, s + p.w / 2, low, y1, p.out, color, { bottom: f0 > 0 || from > y0 });
      if (!heads || ctx.simple || f.skew) continue;
      const [a, b] = [Math.max(0, s - p.w / 2 - 0.12), Math.min(f.L, s + p.w / 2 + 0.12)];
      if (y1 === ctx.y(f1)) bar(ctx.t, f, a, b, y1 - 0.45, y1 - 0.02, p.out + 0.1, color);
      if (from === ctx.y(f0)) bar(ctx.t, f, a, b, from, from + 0.4, p.out + 0.08, color);
    }
  }
}

/** Колонны, антаблемент и фронтон. */
function portico(ctx, p) {
  const { t, levels } = ctx;
  const F0 = ctx.side(p);
  const span = Math.min(p.w || F0.L - p.r * 4, F0.L + 6);
  const F = F0.move(p.s, 0);
  const [, f1] = ctx.span(p);
  const y2 = ctx.y(f1);
  const attic = Math.min(1.6, (y2 - levels.floor) * 0.16);
  const y1 = y2 - attic;
  // колонна напротив двери отходит в сторону: проход свободен, а ряд — без дыры
  const o = p.out - p.r * 1.5;
  const clear = (s) => ctx.free(F.rect(s - p.r * 1.3, s + p.r * 1.3, o - p.r * 1.3, o + p.r * 1.3));
  const places = spread(p.n, span).map((s) => [0, 0.3, 0.6, 0.9, 1.2, 1.5, 1.8].map((k) => s + (s < 0 ? -k : k)).find(clear) ?? s);
  if (p.square) for (const s of places) pier(ctx, F, s, o, p.r * 2, p.r * 2, y1, p.color);
  else colonnade(ctx, F, places, o, p.r, y1, p.color, { seg: ctx.simple ? 6 : 12 });
  const w = span + p.r * 3.6;
  box(t, F, 0, p.out / 2 + 0.02, w, p.out, y1, y2, p.color);
  box(t, F, 0, p.out / 2 + 0.17, w + 0.7, p.out + 0.3, y2 + 0.01, y2 + 0.36, p.color);
  if (p.gable) {
    pediment(t, F, 0, 0.04, p.out + 0.3, w + 0.7, y2 + 0.37, p.gable, p.color);
    if (!ctx.simple) pediment(t, F, 0, p.out + 0.29, p.out + 0.34, (w + 0.7) * 0.72, y2 + 0.37 + p.gable * 0.1, p.gable * 0.68, p.color, rgb(p.color, 0.72));
  }
}

function arcade(ctx, p) {
  const { t } = ctx;
  for (const side of ctx.sides(p)) {
    const F = ctx.side({ ...p, side }).move(p.s, 0);
    const span = Math.min(p.w || F.L, F.L);
    const [, f1] = ctx.span(p);
    const y1 = ctx.y(f1) - 0.05;
    const n = Math.max(1, Math.round(span / p.step));
    const step = span / n;
    const deep = Math.min(0.7, p.out);
    const pierW = Math.min(0.9, step * 0.24);
    const r = (step - pierW) / 2;
    const spring = Math.max(ctx.levels.floor + 1.6, y1 - 0.5 - r * (p.pointed ? 1.25 : 1));
    if (y1 - ctx.levels.floor < r + 1.2) continue;
    // дверь — под аркой, а не за столбом: столб на дорожке не ставим, над ней — прямая балка
    const pierAt = (k) => (k - n / 2) * step;
    const stands = Array.from({ length: n + 1 }, (_, k) => {
      const s = Math.min(span / 2 - pierW / 2, Math.max(-span / 2 + pierW / 2, pierAt(k)));
      return { s, ok: ctx.free(F.rect(s - pierW / 2, s + pierW / 2, p.out - deep, p.out)) };
    });
    for (const { s, ok } of stands) if (ok) pier(ctx, F, s, p.out - deep / 2, pierW, deep, spring, p.color);
    for (let k = 0; k < n; k++) {
      const c = pierAt(k) + step / 2;
      if (stands[k].ok && stands[k + 1].ok) arch(t, F, c, p.out, step, deep, spring, spring, y1, step - pierW, p.color, { pointed: p.pointed, seg: ctx.simple ? 5 : 10 });
      else box(t, F, c, p.out - deep / 2, step, deep, y1 - 0.8, y1, p.color);
    }
    box(t, F, 0, p.out / 2 + 0.05, span + 0.1, p.out + 0.08, y1 + 0.005, y1 + 0.3, p.color);
  }
}

function belts(ctx, p) {
  const [f0, f1] = ctx.span(p);
  if (p.side !== 'all') {
    for (const f of ctx.along(p)) for (let k = Math.max(1, f0); k <= f1; k += p.every) if (k > f.f0 && k <= f.f1) bar(ctx.t, f, 0, f.L, beltY(ctx, k, p), beltY(ctx, k, p) + p.h, p.out, rgb(p.color));
    return;
  }
  for (const body of [0, 1]) {
    if (body && !ctx.b.tiers?.some((q) => q.body === 1)) continue;
    for (let k = Math.max(1, f0); k <= f1; k += p.every) {
      const y = beltY(ctx, k, p);
      if (body && k > ctx.b.tiers.find((q) => q.body === 1).f1) break;
      belt(ctx.t, ctx.ring(Math.max(0, k - 0.02), body), [[-0.02, y], [p.out, y], [p.out, y + p.h], [-0.02, y + p.h]], p.color);
    }
  }
}
const beltY = (ctx, k, p) => Math.min(ctx.y(k), ctx.levels.top) - p.h * 0.6;

function cornice(ctx, p) {
  const { t } = ctx;
  const [, f1] = ctx.span({ ...p, from: 1 });
  for (const body of [0, 1]) {
    const last = ctx.b.tiers?.find((q) => q.body === body && q.last);
    if (body && !last) continue;
    const y = p.to || !last ? ctx.y(f1) : ctx.y(last.f1);
    const pts = p.to ? ctx.ring(f1 - 0.02, body) : last?.hi || ctx.b.points;
    const { out, h, color } = p;
    const y0 = y - h * 0.7;
    if (!belt(t, pts, [[-0.02, y0], [out * 0.3, y0], [out * 0.38, y0 + h * 0.45], [out, y0 + h * 0.62], [out, y0 + h], [-0.02, y0 + h]], color)) continue;
    if (!p.teeth || ctx.simple) continue;
    for (const F of walls({ points: pts })) {
      const n = Math.min(120, Math.floor(F.L / 0.9));
      for (const s of spread(n, F.L - 0.6)) box(t, F, s, out * 0.5 + 0.02, 0.36, out * 0.62, y0 + h * 0.3, y0 + h * 0.57, color);
    }
  }
}

/** Каменные ряды между окнами нижних этажей. */
function rust(ctx, p) {
  const [f0, f1] = ctx.span(p);
  const color = rgb(p.color);
  const row = ctx.simple ? 100 : 0.62;
  for (const f of ctx.along(p)) {
    if (f.skew) continue;
    const step = f.L / (f.bays || Math.max(1, Math.round(f.L / 3.3)));
    const w = step * 0.3;
    const [y0, y1] = [f0 === 0 && f.f0 === 0 ? ctx.levels.floor - 0.4 : Math.max(f.y0, ctx.y(f0)), Math.min(f.y1, ctx.y(f1))];
    for (const s of joints(f, 1, w)) {
      const near = blocked(ctx, f, s - w / 2, s + w / 2, p.out);
      for (let y = y0; y < y1 - 0.1; y += row) if (!near || y > ctx.levels.floor + DOOR.high) bar(ctx.t, f, s - w / 2, s + w / 2, y + 0.03, Math.min(y1, y + row - 0.05), p.out, color);
    }
  }
}

function archwin(ctx, p) {
  const [f0, f1] = ctx.span(p);
  const { floorH } = ctx.levels;
  const color = rgb(p.color);
  for (const f of ctx.along(p)) {
    if (!f.bays || f.skew) continue;
    const step = f.L / f.bays;
    const w = Math.min(2.4, step * 0.62);
    const F = facing(f);
    for (let k = Math.max(f0, f.f0); k < Math.min(f1, f.f1); k++) {
      const y0 = ctx.y(k) + floorH * 0.14;
      const h = floorH * 0.76;
      for (let i = 0; i < f.bays; i += p.every) {
        const s = (i + 0.5) * step;
        if (k === 0 && blocked(ctx, f, s - w / 2, s + w / 2, 0.3)) continue;
        const x = f.L / 2 - s; // у сетки фасада «вправо» — против обхода контура
        shiny(ctx.t, 0.9, 0.25, () => pane(ctx.t, F, x, 0.1, w, y0, h, '#4d626f', ctx.simple ? 3 : 7));
        if (ctx.simple) continue;
        hood(ctx.t, F, x, w, y0, h, color);
        box(ctx.t, F, x, 0.12, 0.07, 0.06, y0, y0 + h - 0.06, p.color);
        box(ctx.t, F, x, 0.14, w + 0.6, 0.28, y0 - 0.24, y0 - 0.02, p.color);
      }
    }
  }
}

const facing = (f) => {
  const [x, , y] = f.at(f.L / 2, 0, f.y0);
  return frame(x, y, deg(f), f.L, 0);
};

/** Наличник арочного окна: лента вокруг проёма. */
function hood(t, F, s, w, y0, h, color) {
  const seg = 8;
  const line = (r) => {
    const pts = [[-r, y0], ...Array.from({ length: seg + 1 }, (_, i) => [-r * Math.cos((i / seg) * Math.PI), y0 + h - w / 2 + r * Math.sin((i / seg) * Math.PI)]), [r, y0]];
    return pts;
  };
  const [a, b] = [line(w / 2), line(w / 2 + 0.24)];
  for (let i = 0; i + 1 < a.length; i++) {
    const P = (q, o) => F.p(s + q[0], o, q[1]);
    quad(t, P(a[i], 0.22), P(a[i + 1], 0.22), P(b[i + 1], 0.22), P(b[i], 0.22), F.v(0, 1, 0), color);
    const mid = [(b[i][0] + b[i + 1][0]) / 2, Math.max(0.01, (b[i][1] + b[i + 1][1]) / 2 - (y0 + h - w / 2))];
    quad(t, P(b[i], 0), P(b[i + 1], 0), P(b[i + 1], 0.22), P(b[i], 0.22), F.v(mid[0], 0, i && i + 2 < a.length ? mid[1] : 0), color);
  }
}

/** Места n одинаковых элементов на стене. */
const rowOf = (F, p) => (p.n === 1 ? [p.s] : spread(p.n, Math.max(0, F.L * (1 - 1 / p.n))).map((s) => s + p.s));

function bay(ctx, p) {
  const { t } = ctx;
  const [f0, f1] = ctx.span(p);
  for (const side of ctx.sides(p)) {
    const F = ctx.side({ ...p, side }, f0);
    const [y0, y1] = [ctx.y(f0), ctx.y(f1)];
    for (const s of rowOf(F, p)) {
      const poly = [[-p.w / 2, -0.05], [-p.w / 2 + p.out * 0.7, p.out], [p.w / 2 - p.out * 0.7, p.out], [p.w / 2, -0.05]].map(([x, o]) => F.at(s + x, o));
      if (f0 === 0 && !ctx.free(poly)) continue;
      prism(t, poly, y0 - 0.1, y1 - 0.25, p.color, true);
      if (f0 === 0) ctx.solid(poly, ctx.levels.low, y1);
      for (let k = f0; k < f1; k++) {
        const [a, c] = [ctx.y(k) + 0.85, ctx.y(k + 1) - 0.45];
        shiny(t, 0.9, 0.2, () => {
          for (const [q, r] of [[poly[0], poly[1]], [poly[1], poly[2]], [poly[2], poly[3]]]) glassOn(t, F, q, r, a, c);
        });
      }
      // кровелька
      const c = F.p(s, 0, y1 + 0.35);
      for (const [q, r] of [[poly[0], poly[1]], [poly[1], poly[2]], [poly[2], poly[3]]]) facet(t, [q.x, y1 - 0.25, q.y], [r.x, y1 - 0.25, r.y], c, [0, 1, 0], '#6b7680');
    }
  }
}

/** Стекло на грани q→r с полями по краям, чуть впереди стены. */
function glassOn(t, F, q, r, y0, y1) {
  const L = Math.hypot(r.x - q.x, r.y - q.y);
  if (L < 0.5) return;
  const n = { x: -(r.y - q.y) / L, y: (r.x - q.x) / L };
  const k = n.x * F.n[0] + n.y * F.n[1] >= 0 ? 1 : -1;
  const at = (d) => ({ x: q.x + ((r.x - q.x) * d) / L + n.x * k * 0.03, y: q.y + ((r.y - q.y) * d) / L + n.y * k * 0.03 });
  const [a, b] = [at(0.16), at(L - 0.16)];
  quad(t, [a.x, y0, a.y], [b.x, y0, b.y], [b.x, y1, b.y], [a.x, y1, a.y], [n.x * k, 0, n.y * k], GLASS);
}

function loggia(ctx, p) {
  const { t } = ctx;
  const [f0, f1] = ctx.span(p);
  for (const side of ctx.sides(p)) {
    const F = ctx.side({ ...p, side }, f0);
    for (const s of rowOf(F, p)) {
      if (f0 === 0 && !ctx.free(F.rect(s - p.w / 2, s + p.w / 2, 0, p.out))) continue;
      const [y0, y1] = [ctx.y(f0), ctx.y(f1)];
      for (const k of [-1, 1]) box(t, F, s + k * (p.w / 2 - 0.09), p.out / 2, 0.18, p.out, y0 - 0.12, y1 - 0.12, p.color);
      for (let k = f0; k <= f1; k++) box(t, F, s, p.out / 2 - 0.02, p.w - 0.36, p.out, ctx.y(k) - 0.24, ctx.y(k) - 0.1, p.color);
      for (let k = f0; k < f1; k++) {
        shiny(t, 0.8, 0.2, () => box(t, F, s, 0.05, p.w - 0.4, 0.06, ctx.y(k) - 0.09, ctx.y(k + 1) - 0.26, '#52646f'));
        box(t, F, s, p.out - 0.08, p.w - 0.37, 0.08, ctx.y(k) - 0.09, ctx.y(k) + 0.95, rgb(p.color, 0.86));
      }
    }
  }
}

/** Какой кусок грани f занимает ряд шириной p.w: место отмеряется по всей стороне F, поэтому у скруглённой стены ряд идёт и по углам. */
function stretch(f, F, p) {
  if (!F || !p.w) return p.w && p.w < f.L ? [(f.L - p.w) / 2, (f.L + p.w) / 2] : [0, f.L];
  const o = F.at(0, 0);
  const e = F.at(1, 0);
  const along = (s) => {
    const [x, , y] = f.at(s, 0, f.y0);
    return (x - o.x) * (e.x - o.x) + (y - o.y) * (e.y - o.y);
  };
  const [u0, u1] = [along(0), along(f.L)];
  const k = (u) => Math.min(f.L, Math.max(0, ((u - u0) / (u1 - u0 || 1)) * f.L));
  const [a, b] = [k(p.s - p.w / 2), k(p.s + p.w / 2)];
  return a < b ? [a, b] : [b, a];
}

function balconies(ctx, p) {
  const [f0, f1] = ctx.span(p);
  const F = p.side === 'all' ? null : ctx.side(p, f0);
  for (const f of ctx.along(p)) {
    if (f.skew && ctx.simple) continue;
    const [s0, s1] = stretch(f, F, p);
    if (s1 - s0 < 1) continue;
    for (let k = Math.max(1, f0, f.f0); k < Math.min(f1, f.f1); k++) {
      if ((k - Math.max(1, f0)) % p.every) continue;
      const y = ctx.y(k);
      bar(ctx.t, f, s0, s1, y - 0.18, y - 0.02, p.out, rgb(p.color));
      const rail = { o0: p.out - 0.06, top: true, bottom: false };
      if (p.glass) shiny(ctx.t, 0.9, 0, () => bar(ctx.t, f, s0 + 0.02, s1 - 0.02, y - 0.02, y + 0.98, p.out - 0.02, rgb('#9db4bf'), rail));
      else if (ctx.simple) sheet(ctx.t, f, s0, s1, y, y + 0.9, p.out - 0.03, rgb(p.color, 0.7));
      else {
        const n = Math.min(60, Math.round((s1 - s0) / 0.45));
        for (let i = 0; i <= n; i++) {
          const s = s0 + 0.05 + ((s1 - s0 - 0.1) * i) / n;
          bar(ctx.t, f, s - 0.03, s + 0.03, y - 0.02, y + 0.95, p.out - 0.03, rgb(p.color, 0.6), { o0: p.out - 0.08, top: false, bottom: false });
        }
      }
      bar(ctx.t, f, s0, s1, y + 0.95, y + 1.03, p.out, rgb(p.color, 0.6), { o0: p.out - 0.1 });
      // боковые стенки ограждения
      for (const s of [s0 + 0.03, s1 - 0.03]) bar(ctx.t, f, s - 0.03, s + 0.03, y - 0.02, y + 0.96, p.out - 0.1, rgb(p.color, 0.6), { top: false, bottom: false });
    }
  }
}

function portal(ctx, p) {
  for (const side of ctx.sides(p)) {
    const F = ctx.side({ ...p, side }).move(p.s, 0);
    const w = Math.min(p.w || F.L, F.L + 4);
    const y1 = ctx.y(ctx.span(p)[1]);
    for (const k of [-1, 1]) pier(ctx, F, k * (w / 2 - p.thick / 2), p.out / 2, p.thick, p.out, y1 - p.thick, p.color);
    box(ctx.t, F, 0, p.out / 2, w, p.out, y1 - p.thick, y1, p.color);
  }
}

/** Стеклянный тамбур: боковые стены, крыша и открытый проём посередине. */
function pavilion(ctx, p) {
  const { t, levels } = ctx;
  const F = ctx.side(p).move(p.s, 0);
  const w = Math.min(p.w || 9, F.L + 4);
  const y1 = levels.floor + p.h;
  const o = p.out;
  const y0 = foot(ctx, F, 0, o);
  const face = (s0, s1) => {
    if (s1 - s0 < 0.4) return;
    const G = F.move((s0 + s1) / 2, o);
    const from = ctx.free(G.rect(-(s1 - s0) / 2, (s1 - s0) / 2, -0.1, 0.1)) ? y0 : levels.floor + DOOR.high;
    if (from >= y1 - 0.2) return;
    shiny(t, 1, 0.45, () => box(t, G, 0, 0, s1 - s0, 0.08, from, y1 - 0.12, GLASS));
    if (from === y0) ctx.solid(G.rect(-(s1 - s0) / 2, (s1 - s0) / 2, -0.1, 0.1), y0, y1);
  };
  const n = Math.max(3, Math.round(w / 1.8));
  for (let i = 0; i < n; i++) face(-w / 2 + (i * w) / n + 0.04, -w / 2 + ((i + 1) * w) / n - 0.04);
  for (const k of [-1, 1]) {
    const G = F.move((k * w) / 2, 0);
    // у круглого здания дверь смотрит вбок: стекло на её пути начинается над проёмом
    const wall = G.rect(-0.1, 0.1, 0.1, o);
    const from = ctx.free(wall) ? y0 : levels.floor + DOOR.high;
    if (from < y1 - 0.3) shiny(t, 1, 0.45, () => box(t, G, 0, o / 2, 0.08, o - 0.1, from, y1 - 0.12, GLASS));
    if (from === y0) ctx.solid(wall, y0, y1);
    for (const q of [0.06, o / 2, o]) pier(ctx, G, 0, q, 0.16, 0.16, y1 - 0.12, p.color);
  }
  box(t, F, 0, o / 2 + 0.1, w + 0.5, o + 0.4, y1 - 0.12, y1 + 0.12, p.color);
  if (ctx.simple) return;
  shiny(t, 1, 0.3, () => box(t, F, 0, o / 2, w - 0.3, o - 0.5, y1 + 0.12, y1 + 0.17, GLASS));
}

function canopy(ctx, p) {
  for (const side of ctx.sides(p)) {
    const F = ctx.side({ ...p, side }).move(p.s, 0);
    const w = Math.min(p.w || F.L, F.L + 6);
    const y = ctx.levels.floor + p.h;
    const roof = () => box(ctx.t, F, 0, p.out / 2 + 0.02, w, p.out, y, y + (p.glass ? 0.08 : 0.3), p.glass ? GLASS : p.color);
    if (p.glass) {
      shiny(ctx.t, 1, 0, roof);
      for (const s of spread(Math.max(2, Math.round(w / 2.4) + 1), w - 0.1)) box(ctx.t, F, s, p.out / 2, 0.09, p.out + 0.1, y - 0.16, y - 0.01, p.color);
    } else roof();
    for (const s of p.n ? spread(p.n, w - 0.8) : []) pier(ctx, F, s, p.out - 0.4, 0.22, 0.22, y - (p.glass ? 0.16 : 0) - 0.005, p.color);
    if (p.n) continue;
    // без стоек — на тягах к стене
    for (const s of spread(Math.max(2, Math.round(w / 4)), w - 1)) rod(ctx.t, F.p(s, p.out - 0.3, y + 0.1), F.p(s, 0, y + p.out * 0.6), 0.04, p.color, 4);
  }
}

function dome(ctx, p) {
  const { t, b, levels } = ctx;
  const roof = b.tiers?.findLast((q) => q.last && q.body === 0)?.hi || b.points;
  const c = polygonCentroid(roof);
  const F = frame(c.x, c.y, ctx.main);
  const G = ctx.side({ side: 'front' });
  const at = p.o ? G.at(p.s, -p.o) : F.at(p.s, 0);
  const [r, y0] = [(p.w || 12) / 2, levels.top];
  const seg = ctx.simple ? 12 : 28;
  const y1 = y0 + p.drum;
  if (p.drum) {
    const wallC = rgb(b.color);
    lathe(t, at.x, at.y, [[r * 0.98, y0 - 0.02], [r * 0.98, y1]], wallC, seg);
    lathe(t, at.x, at.y, [[r * 0.98, y1 - 0.35], [r * 1.06, y1 - 0.3], [r * 1.06, y1], [r * 0.9, y1 + 0.02]], b.color, seg);
    const n = ctx.simple ? 0 : Math.max(8, Math.round(r * 2));
    for (let i = 0; i < n && p.drum > 1.4; i++) {
      const D = frame(at.x, at.y, (i * 360) / n + 360 / n / 2);
      shiny(t, 0.9, 0.5, () => pane(t, D, 0, r * 0.98 + 0.05, Math.min(1.4, (r * 3.6) / n), y0 + 0.4, p.drum - 0.9, '#3f5564', 4));
    }
  }
  const profile = domeProfile(r, y1, p.h, p.pointed ? 0.7 : 0, ctx.simple ? 6 : 12);
  lathe(t, at.x, at.y, profile, p.color, seg);
  if (p.ribs && !ctx.simple) {
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const q = profile.map(([k, y]) => [at.x + Math.cos(a) * (k + 0.03), y + 0.03, at.y + Math.sin(a) * (k + 0.03)]);
      for (let k = 0; k + 1 < q.length; k++) beam(t, q[k], q[k + 1], 0.22, 0.12, rgb(p.color, 0.75));
    }
  }
  const h = Math.max(1, p.h * 0.28);
  const tip = y1 + p.h;
  rod(t, [at.x, tip - 0.3, at.y], [at.x, tip + h, at.y], 0.09, GOLD, 6, 0.03);
  if (!ctx.simple) blob(t, [at.x, tip + h * 0.35, at.y], [[0.28, 0, 0], [0, 0.28, 0], [0, 0, 0.28]], GOLD, 8);
}

function turret(ctx, p) {
  const { t, b, levels } = ctx;
  const seen = [];
  for (const side of ctx.sides(p)) {
    const F = ctx.side({ ...p, side });
    const r = p.w / 2;
    for (const s of p.n === 1 ? [p.s] : [-F.L / 2, F.L / 2]) {
      const c = F.at(s, 0);
      const y0 = foot(ctx, F, s, 0);
      const y1 = levels.top + p.h;
      const body = p.round ? circle(c.x, c.y, r, 20) : F.rect(s - r, s + r, -r, r);
      if (!ctx.free(body) || seen.some((q) => Math.hypot(q.x - c.x, q.y - c.y) < p.w / 2)) continue; // общий угол двух сторон — одна башенка
      seen.push(c);
      if (p.round) lathe(t, c.x, c.y, [[r, y0], [r, y1]], p.color, ctx.simple ? 10 : 20);
      else prism(t, body, y0, y1, p.color);
      ctx.solid(body, y0, y1);
      const ledge = p.round ? (y) => lathe(t, c.x, c.y, [[r, y - 0.3], [r + 0.25, y - 0.2], [r + 0.25, y], [r * 0.9, y + 0.01]], p.color, ctx.simple ? 10 : 20) : (y) => box(t, F, s, 0, p.w + 0.5, p.w + 0.5, y - 0.3, y, p.color);
      ledge(y1 + 0.02);
      const top = b.look === 'glass' ? '#5f7a88' : '#5f6a70';
      if (p.cap) {
        if (p.dome) drumless(t, c, p.round ? r : r * 1.05, y1 + 0.02, p.cap, top, ctx.simple);
        else lathe(t, c.x, c.y, [[(p.round ? r : r * 1.38) + 0.2, y1 + 0.03], [0, y1 + p.cap]], top, p.round ? 16 : 4);
        rod(t, [c.x, y1 + p.cap - 0.2, c.y], [c.x, y1 + p.cap + 1.3, c.y], 0.05, GOLD, 5, 0.02);
      }
      if (ctx.simple) continue;
      // окна по этажам
      const n = b.floors + (p.h > 2.8 ? 1 : 0);
      for (let k = 0; k < n; k++) {
        const y = levels.floor + k * levels.floorH + levels.floorH * 0.28;
        for (const turn of [0, -90, 90]) {
          const G = F.move(s, 0, turn);
          shiny(t, 0.9, 0.35, () => pane(t, G, 0, r + 0.04, Math.min(1.3, r * 0.7), y, Math.min(levels.floorH * 0.56, 2.2), '#465a67', 5));
        }
      }
    }
  }
}

const drumless = (t, c, r, y, h, color, simple) => lathe(t, c.x, c.y, domeProfile(r, y, h, 0.4, simple ? 5 : 9), color, simple ? 10 : 20);

function truss(ctx, p) {
  const [f0, f1] = ctx.span(p);
  const { t } = ctx;
  const list = ctx.along(p);
  // у сужающейся башни ячеек на всех этажах поровну — столько, сколько внизу стены: раскосы не рвутся
  const cells = new Map();
  for (const f of list) if (f.skew && !cells.has(f.edge)) cells.set(f.edge, Math.max(1, Math.round(f.L / p.step)));
  for (const f of list) {
    if (f.L < 1) continue;
    const n = f.skew ? cells.get(f.edge) : Math.max(1, Math.round(f.L / p.step));
    const from = Math.max(f.f0, f0);
    const to = Math.min(f.f1, f1);
    const cell = f.skew ? 1 : p.every;
    for (let k = from; k < to; k += cell) {
      const kk = Math.min(to, k + cell);
      const row = Math.floor((k - f0) / p.every);
      const [y0, y1] = [ctx.y(k), ctx.y(kk)];
      // у наклонной стены клетка ложится кусками по этажам
      const [a, b] = f.skew ? [((k - f0) % p.every) / p.every, ((k - f0) % p.every) / p.every + 1 / p.every] : [0, 1];
      for (let i = 0; i < n; i++) {
        const s = (u) => ((i + u) * f.L) / n;
        for (const flip of [false, true]) {
          const [u0, u1] = flip ? [1 - a, 1 - b] : [a, b];
          if (k === 0 && blocked(ctx, f, s(Math.min(u0, u1)), s(Math.max(u0, u1)), p.r + 0.1)) continue;
          beam(t, f.at(s(u0), p.r * 0.5 + (flip ? 0.02 : 0), y0), f.at(s(u1), p.r * 0.5 + (flip ? 0.02 : 0), y1), p.r, p.r, p.color);
        }
      }
      if (row >= 0 && (!f.skew || (k - f0) % p.every === 0) && k > 0) bar(t, f, 0, f.L, y0 - p.r / 2, y0 + p.r / 2, p.r * 1.1, rgb(p.color));
    }
  }
}

function buttress(ctx, p) {
  const [, f1] = ctx.span({ ...p, from: 1 });
  const y1 = Math.min(ctx.y(f1), ctx.levels.top - 0.1);
  const h = y1 - ctx.levels.floor;
  for (const f of ctx.along({ ...p, from: 1 })) {
    if (f.f0 || f.skew) continue;
    const F = facing(f);
    for (const s of joints(f, p.every, p.w)) {
      const x = f.L / 2 - s;
      for (const [k, q] of [[1, 0.45], [0.68, 0.75], [0.38, 1]]) pier(ctx, F, x, (p.out * k) / 2, p.w * (0.8 + k * 0.2), p.out * k, ctx.levels.floor + h * q, p.color);
    }
  }
}

function sign(ctx, p) {
  const { t, levels } = ctx;
  const text = p.text || 'ВЫВЕСКА';
  for (const side of ctx.sides(p)) {
    const [f0] = ctx.span({ ...p, to: 0 });
    const F = ctx.side({ ...p, side }, p.roof ? ctx.b.floors - 0.01 : f0);
    // надпись не шире стены
    const h = Math.min(p.h, (F.L - 0.6) / textWidth(text, 1));
    if (!(h > 0.1)) continue;
    const w = textWidth(text, h);
    if (p.roof) {
      const y = levels.top + 1.3;
      for (const x of spread(Math.max(2, Math.round(w / 4) + 1), w)) box(t, F, p.s + x, -0.75, 0.14, 0.14, levels.top, y + h * 0.8, '#7b8186', false);
      shiny(t, 0, 1, () => letters(t, F, text, { s: p.s, o: -0.6, y, h, color: p.color, back: true }));
      continue;
    }
    const y = ctx.y(f0) + Math.max(0.15, (levels.floorH - h) / 2);
    if (p.plate) box(t, F, p.s, 0.2, w + h * 1.1, 0.4, y - h * 0.35, y + h * 1.35, '#33404a');
    shiny(t, 0, 1, () => letters(t, F, text, { s: p.s, o: p.plate ? 0.41 : 0.16, y, h, color: p.color }));
  }
}

function clock(ctx, p) {
  const { t } = ctx;
  const [f0] = ctx.span({ ...p, to: 0 });
  for (const side of ctx.sides(p)) {
    const F = ctx.side({ ...p, side }, f0).move(p.s, p.o);
    const r = (p.w || 3) / 2;
    const y = ctx.y(f0) + Math.max(r, ctx.levels.floorH / 2);
    const disc = (k, o, color) => {
      const n = ctx.simple ? 10 : 28;
      const at = (i, q) => F.p(r * k * Math.cos((i / n) * Math.PI * 2), q, y + r * k * Math.sin((i / n) * Math.PI * 2));
      for (let i = 0; i < n; i++) {
        facet(t, F.p(0, o, y), at(i, o), at(i + 1, o), F.v(0, 1, 0), color);
        if (k > 1) quad(t, at(i, 0), at(i + 1, 0), at(i + 1, o), at(i, o), F.v(Math.cos(((i + 0.5) / n) * Math.PI * 2), 0, Math.sin(((i + 0.5) / n) * Math.PI * 2)), color);
      }
    };
    disc(1.12, 0.2, '#3a3f45');
    shiny(t, 0, 0.8, () => disc(1, 0.23, p.color));
    const hand = (an, len, wide, o) => {
      const [c, s] = [Math.sin(an), Math.cos(an)];
      const q = (u, v) => F.p(c * u + s * v, o, y + s * u - c * v);
      quad(t, q(-len * 0.15, -wide), q(-len * 0.15, wide), q(len, wide * 0.6), q(len, -wide * 0.6), F.v(0, 1, 0), '#23272b');
    };
    hand(-0.95, r * 0.55, r * 0.05, 0.26); // десять минут одиннадцатого
    hand(1.05, r * 0.85, r * 0.035, 0.28);
    if (ctx.simple) continue;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const q = (u, v) => F.p(Math.sin(a) * u + Math.cos(a) * v, 0.25, y + Math.cos(a) * u - Math.sin(a) * v);
      quad(t, q(r * 0.82, -r * 0.03), q(r * 0.82, r * 0.03), q(r * 0.95, r * 0.03), q(r * 0.95, -r * 0.03), F.v(0, 1, 0), '#23272b');
    }
  }
}

function statues(ctx, p) {
  if (ctx.simple && p.n > 6) return;
  for (const side of ctx.sides(p)) {
    const F = ctx.side({ ...p, side }, ctx.b.floors - 0.01);
    const w = Math.min(p.w || F.L - 1.5, F.L - 0.8);
    const y = ctx.levels.top;
    for (const [i, s] of spread(p.n, w).entries()) {
      box(ctx.t, F, s, -0.55, 0.9, 0.9, y, y + 1.1, p.color, false);
      person(ctx.t, F.move(s, -0.55), y + 1.1, p.h, p.color, { arm: i % 3 === 1 ? 0.8 : 0 });
    }
  }
}

const DRAW = {
  portico, arcade, pilasters: (ctx, p) => uprights(ctx, p, { heads: true }), fins: uprights, belts, cornice, rust, archwin, bay, loggia, balconies,
  portal, pavilion, canopy, dome, turret, truss, buttress, sign, clock, statues,
};

/** На сколько метров элементы выходят за контур здания: ближе не ставить машин, фонарей и деревьев. */
export const partsReach = (b) => Math.max(0, ...(b.parts || []).map((p) => {
  const v = partValues(p);
  return ['portico', 'arcade', 'pavilion', 'canopy', 'portal', 'buttress'].includes(p.kind) ? v.out : p.kind === 'turret' ? v.w / 2 : 0;
}));
