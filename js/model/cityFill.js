/**
 * Застройка квартала по его контуру: частный сектор, микрорайон или центр. Без DOM и без three.
 * Один и тот же контур и seed дают один и тот же квартал.
 *
 * Всё считается в «своих» осях квартала: x — вдоль самой длинной его стороны.
 */
import { bboxOf, clipPolygonHalfPlane, distToPolygonEdges, pointInPolygon, polygonArea, polygonCentroid, polygonsOverlap, rectCorners, rotate } from '../core/geometry.js';
import { cityHash } from './city.js';
import { styleEdit } from './cityStyles.js';
import { ROAD_KINDS } from './cityPlan.js';

/** @returns {{ buildings, roads, areas }} — записи плана без id */
export function fillQuarter(points, { style, seed = 0, tall = 1 }) {
  const mid = polygonCentroid(points);
  let long = { L: 0, an: 0 };
  points.forEach((a, i) => {
    const b = points[(i + 1) % points.length];
    const L = Math.hypot(b.x - a.x, b.y - a.y);
    if (L > long.L) long = { L, an: Math.atan2(b.y - a.y, b.x - a.x) };
  });
  const site = new Site(points.map((p) => rotate(p, -long.an, mid)), seed);
  ({ private: privateSector, micro: microdistrict, center: downtown })[style](site, tall);
  const back = (p) => rotate(p, long.an, mid);
  const deg = (long.an * 180) / Math.PI;
  return {
    buildings: site.buildings.map((b) => ({ ...b, ...back(b), a: b.a + deg })),
    roads: site.roads.map((r) => ({ ...r, points: r.points.map(back) })),
    areas: site.areas.map((r) => ({ ...r, points: r.points.map(back) })),
  };
}

/** Участок застройки: что где стоит и куда ещё можно ставить. */
class Site {
  constructor(poly, seed) {
    this.poly = poly;
    this.box = bboxOf(poly);
    this.seed = seed;
    this.n = 0;
    this.taken = []; // занятые места: { points, x, y, r }
    this.buildings = [];
    this.roads = [];
    this.areas = [];
  }

  /** Очередное «случайное» число 0…1. */
  roll() {
    return cityHash(`${this.seed}:${this.n++}`);
  }

  between(a, b) {
    return a + (b - a) * this.roll();
  }

  /** Отрезки прямой y = v (или x = v) внутри контура. */
  spans(v, vertical = false) {
    const [s, t] = vertical ? ['y', 'x'] : ['x', 'y'];
    const cuts = [];
    this.poly.forEach((a, i) => {
      const b = this.poly[(i + 1) % this.poly.length];
      if (a[t] > v !== b[t] > v) cuts.push(a[s] + ((v - a[t]) / (b[t] - a[t])) * (b[s] - a[s]));
    });
    cuts.sort((p, q) => p - q);
    const out = [];
    for (let i = 0; i + 1 < cuts.length; i += 2) if (cuts[i + 1] - cuts[i] > 12) out.push([cuts[i], cuts[i + 1]]);
    return out;
  }

  /** Свободен ли прямоугольник: внутри контура с отступом pad и не ближе gap к занятому. */
  free(x, y, w, d, a, pad, gap) {
    const c = rectCorners(x, y, w, d, a);
    const probe = c.flatMap((p, i) => [p, { x: (p.x + c[(i + 1) % 4].x) / 2, y: (p.y + c[(i + 1) % 4].y) / 2 }]);
    if (!probe.every((p) => pointInPolygon(p, this.poly) && distToPolygonEdges(p, this.poly) >= pad - 1e-6)) return false;
    if (this.poly.some((p) => pointInPolygon(p, c))) return false;
    const wide = rectCorners(x, y, w + gap * 2, d + gap * 2, a);
    const r = Math.hypot(w, d) / 2 + gap;
    return !this.taken.some((t) => Math.hypot(t.x - x, t.y - y) < t.r + r && polygonsOverlap(t.points, wide));
  }

  take(x, y, w, d, a = 0) {
    this.taken.push({ points: rectCorners(x, y, w, d, a), x, y, r: Math.hypot(w, d) / 2 });
  }

  /** Поставить здание, если помещается. */
  put(b, { pad = 4, gap = 5 } = {}) {
    const a = b.a || 0;
    if (!this.free(b.x, b.y, b.w, b.d, a, pad, gap)) return false;
    this.take(b.x, b.y, b.w, b.d, a);
    this.buildings.push({ ...b, a });
    return true;
  }

  /** Площадка: парковка, двор, спортплощадка. */
  lay(kind, x, y, w, d, { pad = 3, gap = 2 } = {}) {
    if (!this.free(x, y, w, d, 0, pad, gap)) return false;
    this.take(x, y, w, d);
    this.areas.push({ kind, points: rectCorners(x, y, w, d) });
    return true;
  }

  /** Прямая дорога; домам место под ней занято. */
  road(cls, p, q) {
    const { width } = ROAD_KINDS[cls];
    const L = Math.hypot(q.x - p.x, q.y - p.y);
    if (L < 8) return;
    this.roads.push({ cls, width, name: '', points: [p, q] });
    this.take((p.x + q.x) / 2, (p.y + q.y) / 2, L, width, (Math.atan2(q.y - p.y, q.x - p.x) * 180) / Math.PI);
  }

  /** Дороги поперёк квартала: они связывают улицы между собой. */
  crossRoads(cls, step) {
    const { minX, maxX } = this.box;
    const n = Math.round((maxX - minX) / step);
    for (let i = 1; i < n; i++) {
      const x = minX + ((maxX - minX) * i) / n;
      for (const [a, b] of this.spans(x, true)) this.road(cls, { x, y: a }, { x, y: b });
    }
  }
}

/** Улицы, по обе стороны — участки: дом у улицы, сарай в глубине. */
function privateSector(s, tall) {
  const { minY, maxY } = s.box;
  const n = Math.max(1, Math.round((maxY - minY) / 62));
  const pitch = (maxY - minY) / n;
  const half = ROAD_KINDS.residential.width / 2;
  s.crossRoads('residential', 240);
  const streets = [];
  for (let i = 0; i < n; i++) {
    const y = minY + pitch * (i + 0.5);
    for (const [a, b] of s.spans(y)) {
      s.road('residential', { x: a, y }, { x: b, y });
      streets.push({ y, a, b });
    }
  }
  const depth = pitch / 2 - half; // глубина участка
  for (const { y, a, b } of streets) {
    for (const side of [-1, 1]) {
      let x = a + 2;
      while (x < b - 12) {
        const lot = s.between(16, 23);
        const w = Math.min(lot - 5, s.between(9, 13));
        const d = Math.min(depth - 8, s.between(8, 11));
        const floors = s.roll() < [0.1, 0.4, 0.75][tall] ? 2 : 1;
        if (d > 5) s.put({ x: x + lot / 2, y: y + side * (half + 4 + d / 2), w, d, floors, kind: 'house' }, { pad: 2.5, gap: 2 });
        if (depth > 22 && s.roll() < 0.6) s.put({ x: x + 4.5, y: y + side * (half + depth - 4), w: 6, d: 4, floors: 1, kind: 'shed' }, { pad: 1.5, gap: 1.5 });
        x += lot;
      }
    }
  }
}

/** Ряды многоэтажек, между ними по очереди проезд с парковками и зелёный двор; в большом квартале — школа. */
function microdistrict(s, tall) {
  const { minX, minY, maxX, maxY } = s.box;
  const area = polygonArea(s.poly);
  s.crossRoads('service', 190);
  const rows = [[4, 5, 5], [5, 9, 9], [9, 12, 16]][tall];
  const pitch = 13 + Math.max(32, rows[1] * 3.6);
  const n = Math.max(1, Math.floor((maxY - minY - 10) / pitch));
  const step = (maxY - minY) / n;
  // проезды — раньше домов: дома встают вокруг них
  for (let i = 0; i + 1 < n; i += 2) {
    const y = minY + step * (i + 1);
    for (const [a, b] of s.spans(y)) {
      s.road('service', { x: a, y }, { x: b, y });
      for (let x = a + 22; x < b - 22; x += 46) s.lay('parking', x, y + 2.25 + 2.7, 34, 5.2, { gap: 0.05 });
    }
  }
  if (area > 45000) {
    const c = polygonCentroid(s.poly);
    // школа со стадионом — ближе к середине, но не на проезде
    for (const [dx, dy] of [[0, 0], [60, 0], [-60, 0], [0, 30], [0, -30], [60, 30], [-60, 30], [60, -30], [-60, -30], [90, 45], [-90, -45]]) {
      if (!s.put({ x: c.x + dx, y: c.y + dy, w: 62, d: 17, floors: 3, kind: 'school' }, { pad: 10, gap: 14 })) continue;
      s.lay('pitch', c.x + dx, c.y + dy + 32, 52, 28);
      break;
    }
  }
  for (let i = 0; i < n; i++) {
    const y = minY + step * (i + 0.5);
    const floors = rows[Math.floor(s.roll() * rows.length)];
    const look = floors <= 5 ? 'brick' : floors <= 9 ? 'panel' : 'plaster';
    for (const [a, b] of s.spans(y)) {
      let x = a + 8;
      while (x < b - 20) {
        const tower = s.roll() < 0.2;
        const w = tower ? 26 : Math.min(b - 8 - x, s.between(52, 84));
        const b1 = tower ? { w, d: 20, floors: Math.min(25, rows[2] + 4), look: 'plaster' } : { w, d: 13, floors, look };
        // не встал (проезд, школа) — пробуем половину, потом чуть дальше
        const half = { ...b1, w: Math.max(24, w / 2) };
        if (s.put({ ...b1, x: x + w / 2, y, kind: 'apartments' }, { pad: 6, gap: 6 })) x += w + 16;
        else if (!tower && s.put({ ...half, x: x + half.w / 2, y, kind: 'apartments' }, { pad: 6, gap: 6 })) x += half.w + 16;
        else x += 8;
      }
    }
  }
  for (let i = 0; i + 1 < n; i++) {
    if (i % 2 === 0) continue;
    const y = minY + step * (i + 1);
    for (let x = minX + 40; x < maxX - 20; x += 70) s.lay(s.roll() < 0.6 ? 'playground' : 'pitch', x, y, 22, 14, { pad: 6, gap: 5 });
  }
  if (area > 25000) {
    for (let k = 0; k < 30; k++) {
      if (s.put({ x: s.between(minX, maxX), y: s.between(minY, maxY), w: 30, d: 16, floors: 2, kind: s.roll() < 0.5 ? 'kindergarten' : 'retail' }, { pad: 6, gap: 7 })) break;
    }
  }
}

/** Улицы сеткой; в каждой клетке дома стоят по краю, внутри — двор с парковкой. */
function downtown(s, tall) {
  const { minX, minY, maxX, maxY } = s.box;
  const nx = Math.max(1, Math.round((maxX - minX) / 130));
  const ny = Math.max(1, Math.round((maxY - minY) / 105));
  const xs = Array.from({ length: nx + 1 }, (_, i) => minX + ((maxX - minX) * i) / nx);
  const ys = Array.from({ length: ny + 1 }, (_, i) => minY + ((maxY - minY) * i) / ny);
  for (const x of xs.slice(1, -1)) for (const [a, b] of s.spans(x, true)) s.road('tertiary', { x, y: a }, { x, y: b });
  for (const y of ys.slice(1, -1)) for (const [a, b] of s.spans(y)) s.road('tertiary', { x: a, y }, { x: b, y });
  const [low, high] = [[3, 5], [4, 9], [7, 16]][tall];
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < ny; j++) {
      let cell = s.poly;
      for (const [o, n] of [[{ x: xs[i], y: 0 }, { x: 1, y: 0 }], [{ x: xs[i + 1], y: 0 }, { x: -1, y: 0 }], [{ x: 0, y: ys[j] }, { x: 0, y: 1 }], [{ x: 0, y: ys[j + 1] }, { x: 0, y: -1 }]]) cell = clipPolygonHalfPlane(cell, o, n);
      if (cell.length < 3 || polygonArea(cell) < 900) continue;
      const c = polygonCentroid(cell);
      // въезд во двор: под него в ряду домов остаётся разрыв
      const gate = s.spans(c.x, true).find(([a, b]) => c.y > a && c.y < b);
      if (gate && polygonArea(cell) > 5000) {
        s.road('service', { x: c.x, y: Math.max(gate[0], ys[j]) }, c);
        s.lay('parking', c.x, c.y + 6.3, 30, 12, { gap: 0 });
      }
      cell.forEach((a, k) => frontage(s, a, cell[(k + 1) % cell.length], c, low, high));
    }
  }
}

/** Каждому третьему высокому офису и жилому дому центра — готовый стиль; «случайность» своя, чтобы расстановка от неё не зависела. */
function dressed(s, spec, w, front) {
  const style = spec.floors < 9 ? null : { office: 'glass', apartments: 'living' }[spec.kind];
  if (!style || cityHash(`${s.seed}s${s.buildings.length}`) > 0.36) return spec;
  return { ...spec, ...styleEdit(style, { rect: { w, d: spec.d }, floors: spec.floors }), front };
}

/** Дома вплотную к улице вдоль стороны клетки a→b; inner — точка внутри клетки. */
function frontage(s, a, b, inner, low, high) {
  const L = Math.hypot(b.x - a.x, b.y - a.y);
  if (L < 24) return;
  const u = { x: (b.x - a.x) / L, y: (b.y - a.y) / L };
  const n = { x: -u.y, y: u.x };
  const k = (inner.x - a.x) * n.x + (inner.y - a.y) * n.y > 0 ? 1 : -1;
  const angle = (Math.atan2(u.y, u.x) * 180) / Math.PI;
  const front = k > 0 ? 3 : 1; // главным фасадом — к улице
  let t = 9;
  while (t < L - 22) {
    const w = Math.min(L - 9 - t, s.between(24, 46));
    const r = s.roll();
    const spec = r < 0.14 ? { kind: 'office', floors: Math.round(s.between(low + 2, high + 4)), d: 18 } : r < 0.26 ? { kind: 'retail', floors: 2, d: 18 } : { kind: 'apartments', floors: Math.round(s.between(low, high)), look: ['brick', 'plaster', 'plaster'][Math.floor(s.roll() * 3)], d: 14 };
    const off = k * (9 + spec.d / 2);
    const stood = s.put({ ...dressed(s, spec, w, front), x: a.x + u.x * (t + w / 2) + n.x * off, y: a.y + u.y * (t + w / 2) + n.y * off, w, a: angle }, { pad: 4, gap: 2.5 });
    t += stood ? w + (s.roll() < 0.25 ? 9 : 5.5) : 7;
  }
}
