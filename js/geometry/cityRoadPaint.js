/**
 * Разметка и мелочи на дорогах города: осевая и полосы, сплошные у перекрёстков, стоп-линии, зебры, стрелки,
 * люки, ливнёвки, места на стоянках и лежачие полицейские во дворах. Где что — решает planMarks (до тротуаров:
 * у зебры бордюр понижают), рисует roadPaint. Без DOM и без three.
 */
import { bboxOf, pointInPolygon, polygonArea, toWorld } from '../core/geometry.js';
import { cityHash, minRect } from '../model/city.js';
import { rgb } from './cityTris.js';
import { carve, inConvex, positive } from './cityRoadNet.js';
import { COLORS, KIND, LIFT, laneWidth, lanesOf } from './cityRoads.js';

const WHITE = rgb('#e9e8e2');
const IRON = rgb('#4b4a48');
const RIM = rgb('#5d5b58');
const ZEBRA = { long: 4, stripe: 0.45 }; // м: полосы — как у переходов с карты (cityStreetModels)
const SOLID = 18; // м: перед стоп-линией полосы сплошные
const DASH = [3, 6]; // м: штрих и промежуток
const LINE = 0.13;
const SHORT = 22; // м: на более коротком отрезке между перекрёстками стоп-линиям не место
const BUMP = [
  [-0.3, 0.005],
  [-0.1, 0.055],
  [0.1, 0.055],
  [0.3, 0.005],
]; // профиль лежачего полицейского

/** Чья дорога мешает разметке r: другая улица не младше, но не её же продолжение. */
const strongFor = (r) => {
  const same = new Set([r]);
  for (const n of r.ends) {
    const arms = n?.arms.filter((a) => a.r.type === 'street') || [];
    if (arms.length === 2) for (const a of arms) if (Math.abs(a.r.half - r.half) < 0.8) same.add(a.r);
  }
  return (q) => q.type === 'street' && (q.big || !r.big) && !same.has(q);
};

/** Для каждой улицы — чистые отрезки между перекрёстками, зебры, стоп-линии: r.runs = [{ a, b, stopA, stopB }], r.zebras;
 * walk: false — внизу, в тоннеле: пешеходы улицу там не переходят, зебр и стоп-линий нет. */
export function* planMarks(net, drives, walk = true) {
  const marked = net.roads.flatMap((r) => r.crosses.map((c) => r.path.at(c))); // переходы с карты: их рисует CityStreets
  for (const r of net.roads) {
    r.runs = [];
    r.zebras = [];
    if (r.type !== 'street') continue;
    const strong = strongFor(r);
    const { path } = r;
    const busy = (s) => {
      const p = path.at(s);
      return [-0.95, -0.5, 0, 0.5, 0.95].some((k) => {
        const at = { x: p.x - p.uy * r.half * k, y: p.y + p.ux * r.half * k };
        return drives
          .near({ minX: at.x, maxX: at.x + 1e-3, minY: at.y, maxY: at.y + 1e-3 })
          .some((d) => (d.turn ? d.turn.some(strong) : strong(d.r)) && inConvex(d.poly, at.x, at.y));
      });
    };
    let from = null;
    let was = false; // слева от начала отрезка — перекрёсток
    const step = Math.min(0.5, path.L / 4);
    const n = Math.floor(path.L / step);
    for (let i = 0; i <= n + 1; i++) {
      const s = Math.min(path.L, i * step);
      const stop = i > n || busy(s);
      if (!stop && from === null) from = { a: s, junctionA: was };
      if (stop && from) {
        r.runs.push({ ...from, b: Math.min(path.L, Math.max(from.a, s - (i > n ? 0 : step))), junctionB: i <= n });
        from = null;
      }
      was = i <= n && stop;
    }
    yield;
    for (const run of r.runs) {
      const long = run.b - run.a + (r.open[0] && run.a < 1 ? 100 : 0) + (r.open[1] && run.b > path.L - 1 ? 100 : 0);
      for (const [end, dir, key, on] of [
        [run.b, 1, 'stopB', run.junctionB],
        [run.a, -1, 'stopA', run.junctionA],
      ]) {
        if (!walk || !on || long < SHORT) continue;
        const near = nodeAt(r, end, dir);
        // выезд с жилой улицы на жилую — без разметки
        if (!near || (!r.big && !near.arms.some((a) => a.r.big))) continue;
        const mapped = r.crosses.filter((c) => (end - c) * dir > -14 && (end - c) * dir < 26).sort((p, q) => (end - p) * dir - (end - q) * dir)[0];
        const z = mapped ?? end - dir * (ZEBRA.long / 2 + 0.9);
        if (z < 0 || z > path.L) continue;
        if (mapped === undefined) {
          const at = path.at(z);
          // переход отмечен на продолжении этой улицы, сразу за её концом — второй рядом не нужен
          if (!marked.some((m) => Math.hypot(m.x - at.x, m.y - at.y) < 6)) r.zebras.push(z);
          r.drops.push(z);
        }
        const last = end - dir * 0.6;
        const stop = z - dir * (ZEBRA.long / 2 + 1.1);
        run[key] = dir > 0 ? Math.min(last, stop) : Math.max(last, stop);
        if (dir > 0) run.nodeB = near;
        else run.nodeA = near;
      }
    }
  }
}

/** Перекрёсток за концом отрезка. */
function nodeAt(r, end, dir) {
  let best = null;
  for (const n of r.stops) {
    if (n.arms.filter((a) => a.r.type === 'street').length < 3) continue;
    const s = r.path.near(n).s;
    const d = (s - end) * dir;
    if (d > -2 && d < 40 && (!best || d < best.d)) best = { d, n };
  }
  return best?.n;
}

/** Разложить разметку по кускам земли: out.paint — краска и люки, out.base — лежачие полицейские. */
export function* roadPaint({ out, roads, drives, slabs, paths, drape, tile, doc, detail, clipBox, pits }) {
  const put = (poly, color = WHITE, kind = KIND.paint, uv = null, lift = LIFT.paint) => {
    const p = clipBox(positive(poly));
    if (!p.length) return;
    const left = pits?.list.length ? carve(p, pits.near(bboxOf(p))) : [p];
    for (const q of left.flatMap((v) => drape.split(v))) {
      const pts = [...q].reverse();
      out.paint.fan(
        pts.map((v) => [v.x, drape.at(v.x, v.y) + lift, v.y]),
        drape.normal(q),
        color,
        pts.map(uv || ((v) => [v.x, v.y])),
        [kind, 0, 0],
      );
    }
  };
  /** Линия вдоль дороги на отступе u от s0 до s1. */
  const along = (r, u, w, s0, s1) => {
    const { path } = r;
    for (let i = 1; i < path.pts.length; i++) {
      const [f, e] = [Math.max(s0, path.cum[i - 1]), Math.min(s1, path.cum[i])];
      if (e - f < 0.05) continue;
      const g = path._seg(i, f);
      const p = (s, o) => ({ x: g.x + g.ux * s - g.uy * o, y: g.y + g.uy * s + g.ux * o });
      put([p(0, u - w / 2), p(e - f, u - w / 2), p(e - f, u + w / 2), p(0, u + w / 2)]);
    }
  };
  const line = (r, u, w, s0, s1, gaps, dash = null) => {
    let spans = [[s0, s1]];
    for (const [g0, g1] of gaps)
      spans = spans.flatMap(([a, b]) =>
        g1 <= a || g0 >= b
          ? [[a, b]]
          : [
              [a, g0],
              [g1, b],
            ].filter(([p, q]) => q - p > 0.3),
      );
    for (const [a, b] of spans) {
      if (!dash) along(r, u, w, a, b);
      // штрихи — от начала дороги, а не отрезка: на стыке кусков они сходятся
      else
        for (let s = Math.floor(a / (dash[0] + dash[1])) * (dash[0] + dash[1]); s < b; s += dash[0] + dash[1])
          if (Math.min(b, s + dash[0]) - Math.max(a, s) > 0.4) along(r, u, w, Math.max(a, s), Math.min(b, s + dash[0]));
    }
  };

  for (const r of roads) {
    if (r.type !== 'street') continue;
    for (const z of r.zebras) zebra(r, z, put);
    if (!r.big) continue;
    const cross = r.crosses.map((c) => [c - 2.6, c + 2.6]);
    const mouths = sideMouths(r);
    for (const run of r.runs) lanes(r, run, { line, put, cross, mouths, detail });
    yield;
  }
  if (!detail) return;
  for (const r of roads) {
    if (r.type !== 'walk') hatches(r, { put, drives, slabs });
  }
  yield;
  bays(tile, { put, paths });
  bumps(roads, { out, drives, slabs, drape, tile, doc, clipBox });
}

function zebra(r, s, put) {
  const g = r.path.at(s);
  const p = (u, v) => ({ x: g.x + g.ux * u - g.uy * v, y: g.y + g.uy * u + g.ux * v });
  const { stripe, long } = ZEBRA;
  const n = Math.max(2, Math.floor((r.half * 2 - 0.4) / (stripe * 2)));
  for (let k = 0; k < n; k++) {
    const v = (k - (n - 1) / 2) * stripe * 2;
    put([p(-long / 2, v - stripe / 2), p(long / 2, v - stripe / 2), p(long / 2, v + stripe / 2), p(-long / 2, v + stripe / 2)]);
  }
}

/** Въезды и малые улицы сбоку: сплошные линии там прерываются. */
function sideMouths(r) {
  const out = [];
  for (const n of r.stops) {
    const { s } = r.path.near(n);
    const q = r.path.at(s);
    for (const a of n.arms)
      if (a.r !== r && Math.abs(a.ux * q.ux + a.uy * q.uy) < 0.9)
        out.push({ span: [s - a.r.half - 3, s + a.r.half + 3], side: Math.sign(-a.ux * q.uy + a.uy * q.ux), drive: a.r.type === 'drive' });
  }
  return out;
}

/** Полосы одного отрезка между перекрёстками. */
function lanes(r, run, { line, put, cross, mouths, detail }) {
  const n = lanesOf(r);
  const w = laneWidth(r);
  const m = r.median / 2;
  const [a, b] = [run.stopA ?? run.a, run.stopB ?? run.b];
  if (b - a < 2) return;
  const all = [...cross, ...r.zebras.map((z) => [z - 2.6, z + 2.6])];
  /** Полосы попутного движения: ближе к перекрёстку — сплошная. */
  const lane = (u, ahead) => {
    const s1 = ahead && run.stopB !== undefined ? Math.max(a, b - SOLID) : b;
    const s0 = !ahead && run.stopA !== undefined ? Math.min(b, a + SOLID) : a;
    line(r, u, LINE, s0, s1, all, DASH);
    if (s1 < b) line(r, u, LINE, s1, b, all);
    if (s0 > a) line(r, u, LINE, a, s0, all);
  };
  if (r.oneWay) for (let k = 1; k < n; k++) lane(-r.half + k * w, true);
  else {
    for (const side of [1, -1]) for (let k = 1; k < n; k++) lane(side * (m + k * w), side > 0);
    const gaps = [...all, ...mouths.filter((q) => !q.drive).map((q) => q.span)];
    if (!m && n > 1) for (const o of [-0.13, 0.13]) line(r, o, 0.11, a, b, gaps);
    else if (!m) {
      const [s0, s1] = [run.stopA === undefined ? a : Math.min(b, a + SOLID), run.stopB === undefined ? b : Math.max(a, b - SOLID)];
      if (s0 > a) line(r, 0, LINE, a, s0, all);
      if (s1 < b) line(r, 0, LINE, Math.max(s0, s1), b, all);
      if (s1 > s0) line(r, 0, LINE, s0, s1, all, DASH);
    }
  }
  if (detail)
    for (const side of [1, -1])
      line(r, side * (r.half - 0.32), 0.1, run.a + 0.5, run.b - 0.5, [...all, ...mouths.filter((q) => q.side === side).map((q) => q.span)]);

  for (const [s, dir, node] of [
    [run.stopB, 1, run.nodeB],
    [run.stopA, -1, run.nodeA],
  ]) {
    if (s === undefined || (r.oneWay && dir < 0)) continue;
    const g = r.path.at(s);
    // «вперёд» — по ходу подъезжающих: их полосы справа от оси
    const [fx, fy] = [g.ux * dir, g.uy * dir];
    const at = (v, u) => ({ x: g.x + fx * v - fy * u, y: g.y + fy * v + fx * u });
    const [u0, u1] = [r.oneWay ? -r.half + 0.35 : m + 0.2, r.half - 0.35];
    put([at(-0.4, u0), at(0, u0), at(0, u1), at(-0.4, u1)]);
    if (!detail || n < 2 || !node) continue;
    const turns = turnsAt(node, fx, fy);
    for (const back of [9, 32]) {
      const [v0, v1] = [s - dir * back, s - dir * (back - 5)].sort((p, q) => p - q);
      if (b - a < back + 14 || all.some(([q0, q1]) => q0 < v1 && q1 > v0)) continue;
      const p = r.path.at(s - dir * back);
      const f = { x: p.x, y: p.y, fx: p.ux * dir, fy: p.uy * dir };
      for (let k = 0; k < n; k++) {
        const u = r.oneWay ? -r.half + (k + 0.5) * w : m + (k + 0.5) * w;
        const marks = [turns.ahead && 'S', k === 0 && turns.left && 'L', k === n - 1 && turns.right && 'R'].filter(Boolean);
        for (const poly of arrow(marks.length ? marks : ['S']))
          put(poly.map(([x, y]) => ({ x: f.x + f.fx * y - f.fy * (u + x), y: f.y + f.fy * y + f.fx * (u + x) })));
      }
    }
  }
}

/** Куда можно ехать с перекрёстка тому, кто движется в сторону (fx, fy). */
function turnsAt(node, fx, fy) {
  const out = { left: false, right: false, ahead: false };
  for (const a of node.arms) {
    if (a.r.type !== 'street') continue;
    const [c, s] = [a.ux * fx + a.uy * fy, fx * a.uy - fy * a.ux];
    if (c > 0.75) out.ahead = true;
    else if (c > -0.8) out[s > 0 ? 'right' : 'left'] = true;
  }
  return out;
}

/** Стрелка на полосе: x — вправо, y — вперёд, м. */
function arrow(marks) {
  const out = [];
  const straight = marks.includes('S');
  out.push([
    [-0.08, 0],
    [0.08, 0],
    [0.08, straight ? 3.2 : 2.3],
    [-0.08, straight ? 3.2 : 2.3],
  ]);
  if (straight)
    out.push([
      [-0.36, 3.2],
      [0.36, 3.2],
      [0, 4.8],
    ]);
  for (const [name, k] of [
    ['R', 1],
    ['L', -1],
  ]) {
    if (!marks.includes(name)) continue;
    out.push(
      [
        [-0.08 * k, 1.9],
        [0.08 * k, 1.75],
        [0.66 * k, 2.45],
        [0.52 * k, 2.65],
      ],
      [
        [0.36 * k, 2.95],
        [0.8 * k, 2.2],
        [1.12 * k, 3.2],
      ],
    );
  }
  return out;
}

/** Люки на полосах и решётки ливнёвок у бордюра. */
function hatches(r, { put, drives, slabs }) {
  const { path } = r;
  const mine = (p) => drives.at(p.x, p.y)?.r === r;
  for (let k = 0, s = 9; s < path.L - 5; k++, s += 38 + cityHash(`h${r.i}:${k}`) * 16) {
    const g = path.at(s);
    const u = (cityHash(`u${r.i}:${k}`) < 0.5 ? -1 : 1) * r.half * (0.35 + cityHash(`v${r.i}:${k}`) * 0.25);
    const c = { x: g.x - g.uy * u, y: g.y + g.ux * u };
    if (!mine(c)) continue;
    const ring = (R) => Array.from({ length: 10 }, (_, i) => ({ x: c.x + Math.cos((i * Math.PI) / 5) * R, y: c.y + Math.sin((i * Math.PI) / 5) * R }));
    put(ring(0.42), RIM, KIND.asphalt);
    put(ring(0.32), IRON, KIND.iron, (v) => [v.x - c.x, v.y - c.y], LIFT.paint + 0.006);
  }
  if (r.type !== 'street') return;
  for (let k = 0, s = 14; s < path.L - 5; k++, s += 17) {
    const side = k % 2 ? 1 : -1;
    const g = path.at(s);
    const p = (a, o) => ({ x: g.x + g.ux * a - g.uy * side * o, y: g.y + g.uy * a + g.ux * side * o });
    if (!mine(p(0, r.half - 0.3)) || slabs.at(p(0, r.half + 0.08).x, p(0, r.half + 0.08).y)?.kind !== 'kerb') continue;
    if (r.drops.some((d) => Math.abs(d - s) < 3)) continue;
    const [i, o] = [r.half - 0.46, r.half - 0.04];
    put([p(-0.32, i), p(0.32, i), p(0.32, o), p(-0.32, o)], RIM, KIND.iron, () => [9, 9]);
    for (const a of [-0.21, -0.07, 0.07, 0.21])
      put(
        [p(a - 0.035, i + 0.05), p(a + 0.035, i + 0.05), p(a + 0.035, o - 0.05), p(a - 0.035, o - 0.05)],
        rgb('#161616'),
        KIND.iron,
        () => [9, 9],
        LIFT.paint + 0.006,
      );
  }
}

/** Места на стоянках: 2,5×5 м рядами вдоль длинной стороны — как стоят машины (cityStreets). */
function bays(tile, { put, paths }) {
  for (const a of tile.areas) {
    if (a.kind !== 'parking') continue;
    const r = minRect(a.points);
    if (r.d < 4.8 || r.w < 5) continue;
    for (let v = -r.d / 2, k = 0; v + 5 <= r.d / 2 + 0.5; v += k++ % 2 ? 5 : 11) {
      for (let u = -r.w / 2; u <= r.w / 2 + 0.01; u += 2.5) {
        const at = (x, y) => toWorld({ x, y }, r.x, r.y, r.angle);
        const ends = [at(u, v + 0.15), at(u, v + 2.5), at(u, v + 4.9)];
        if (!ends.every((p) => pointInPolygon(p, a.points) && paths.at(p.x, p.y)?.kind === 'lot')) continue;
        put([at(u - 0.05, v + 0.1), at(u + 0.05, v + 0.1), at(u + 0.05, v + 5), at(u - 0.05, v + 5)]);
      }
    }
  }
}

/** Лежачие полицейские на длинных проездах у многоэтажек. */
function bumps(roads, { out, drives, slabs, drape, tile, doc, clipBox }) {
  const flats = doc.views(tile.key).filter((b) => b.kind === 'apartments' && b.floors >= 4);
  for (const r of roads) {
    if (r.type !== 'drive' || r.path.L < 55 || r.half < 1.4) continue;
    for (const share of [0.5, 0.35, 0.65]) {
      const g = r.path.at(r.path.L * share);
      if (!flats.some((b) => Math.hypot(b.x - g.x, b.y - g.y) < 40)) continue;
      const near = drives.near({ minX: g.x - 4, maxX: g.x + 4, minY: g.y - 4, maxY: g.y + 4 });
      if (near.some((d) => d.r !== r) || slabs.near({ minX: g.x - 2, maxX: g.x + 2, minY: g.y - 2, maxY: g.y + 2 }).length) continue;
      const n = Math.max(3, Math.round((r.half * 2 - 0.3) / 0.5));
      const w = (r.half * 2 - 0.3) / n;
      const p = (a, o) => ({ x: g.x + g.ux * a - g.uy * o, y: g.y + g.uy * a + g.ux * o });
      for (let k = 0; k < n; k++) {
        const [o0, o1] = [-r.half + 0.15 + k * w, -r.half + 0.15 + (k + 1) * w];
        for (let i = 1; i < BUMP.length; i++) {
          const [[a0, h0], [a1, h1]] = [BUMP[i - 1], BUMP[i]];
          const poly = [p(a0, o0), p(a1, o0), p(a1, o1), p(a0, o1)];
          const clipped = clipBox(positive(poly));
          if (polygonArea(poly) - (clipped.length ? polygonArea(clipped) : 0) > 1e-4) continue; // на стыке кусков — рисует тот, где он целиком
          const lift = (v) => h0 + ((h1 - h0) * ((v.x - g.x) * g.ux + (v.y - g.y) * g.uy - a0)) / (a1 - a0);
          const slope = (h1 - h0) / (a1 - a0);
          const l = Math.hypot(slope, 1);
          const pts = [...positive(poly)].reverse();
          out.base.fan(
            pts.map((v) => [v.x, drape.at(v.x, v.y) + LIFT.asphalt + lift(v), v.y]),
            [(-slope * g.ux) / l, 1 / l, (-slope * g.uy) / l],
            COLORS.bump[k % 2],
            pts.map((v) => [v.x, v.y]),
            [KIND.paint, 0, 0],
          );
        }
      }
      break;
    }
  }
}
