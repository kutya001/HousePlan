/**
 * Свободное место в городе: что где стоит и сколько до него метров. Сетка ячеек хранит дороги, здания,
 * участки и уже поставленные предметы; каждый новый предмет спрашивает, не мешает ли он им. Без DOM и без three.
 */
import { pointInPolygon } from '../core/geometry.js';

const CELL = 12; // м: ячейка сетки
const OWN = 0.02; // м: до своей дороги — вплотную
const FAR = 4; // м: дальше этого расстояния ни один предмет ничего не спрашивает

const segPoint = (p, a, b) => {
  const [ex, ey] = [b.x - a.x, b.y - a.y];
  const l2 = ex * ex + ey * ey;
  const t = l2 ? Math.max(0, Math.min(1, ((p.x - a.x) * ex + (p.y - a.y) * ey) / l2)) : 0;
  const [dx, dy] = [a.x + ex * t - p.x, a.y + ey * t - p.y];
  return dx * dx + dy * dy;
};
const turn = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
const crosses = (a, b, c, d) => turn(a, b, c) * turn(a, b, d) < 0 && turn(c, d, a) * turn(c, d, b) < 0;

/** Расстояние между двумя фигурами: точка, отрезок или замкнутый контур (от трёх точек); 0 — задевают друг друга. */
export function shapeGap(p, q) {
  if (q.length > 2 && pointInPolygon(p[0], q)) return 0;
  if (p.length > 2 && pointInPolygon(q[0], p)) return 0;
  let best = Infinity;
  const [np, nq] = [p, q].map((s) => (s.length > 2 ? s.length : Math.max(1, s.length - 1)));
  for (let i = 0; i < np; i++) {
    const a = p[i];
    const b = p[(i + 1) % p.length];
    for (let j = 0; j < nq; j++) {
      const c = q[j];
      const d = q[(j + 1) % q.length];
      if (crosses(a, b, c, d)) return 0;
      best = Math.min(best, segPoint(a, c, d), segPoint(c, a, b), segPoint(b, c, d), segPoint(d, a, b));
    }
  }
  return Math.sqrt(best);
}

function boxOf(points) {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const p of points) {
    x0 = Math.min(x0, p.x);
    y0 = Math.min(y0, p.y);
    x1 = Math.max(x1, p.x);
    y1 = Math.max(y1, p.y);
  }
  return { x0, y0, x1, y1 };
}

export class StreetSpace {
  /** @param part { x, y, size } — кусок земли, вокруг которого всё считаем */
  constructor(part) {
    this.x = part.x - 60;
    this.y = part.y - 60;
    this.n = Math.ceil((part.size + 120) / CELL);
    this.cells = new Array(this.n * this.n);
    this._ask = 0;
  }

  _span(b, pad) {
    const at = (v, o) => Math.max(0, Math.min(this.n - 1, Math.floor((v - o) / CELL)));
    return [at(b.x0 - pad, this.x), at(b.x1 + pad, this.x), at(b.y0 - pad, this.y), at(b.y1 + pad, this.y)];
  }

  /**
   * Занять место. layer — что это (drive, walk, build, ban, own, door, gate, cross, item, tree),
   * pts — точка, отрезок или контур, r — запас вокруг, ref — чьё (дорога).
   */
  add(layer, pts, r = 0, ref = null) {
    const b = boxOf(pts);
    const o = { layer, pts, r, ref, b, seen: 0 };
    const end = this.n * CELL;
    if (b.x1 + r < this.x || b.y1 + r < this.y || b.x0 - r > this.x + end || b.y0 - r > this.y + end) return;
    const [i0, i1, j0, j1] = this._span(b, r + FAR);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) (this.cells[j * this.n + i] ||= []).push(o);
  }

  /**
   * Мешает ли что-нибудь фигуре: need — { слой: сколько метров до него нужно }, до 4 м.
   * Слои, которых в need нет, не мешают; skip — своя дорога: к ней можно вплотную, но не на неё.
   */
  busy(pts, need, skip = null) {
    const b = boxOf(pts);
    const [i0, i1, j0, j1] = this._span(b, 0);
    const ask = ++this._ask;
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        for (const o of this.cells[j * this.n + i] || []) {
          let want = need[o.layer];
          if (want === undefined || o.seen === ask) continue;
          o.seen = ask;
          if (skip && o.ref === skip) want = OWN;
          const pad = want + o.r;
          if (o.b.x0 - pad > b.x1 || o.b.x1 + pad < b.x0 || o.b.y0 - pad > b.y1 || o.b.y1 + pad < b.y0) continue;
          if (shapeGap(pts, o.pts) < pad + 1e-3) return true;
        }
      }
    }
    return false;
  }
}

/** Ломаная с длиной вдоль: точка на расстоянии s от начала и ближайшее место к точке. */
export class StreetPath {
  constructor(points) {
    this.pts = points.filter((p, i) => !i || Math.hypot(p.x - points[i - 1].x, p.y - points[i - 1].y) > 1e-3);
    this.cum = [0];
    for (let i = 1; i < this.pts.length; i++) this.cum.push(this.cum[i - 1] + Math.hypot(this.pts[i].x - this.pts[i - 1].x, this.pts[i].y - this.pts[i - 1].y));
    this.L = this.cum.at(-1);
    this.b = boxOf(this.pts);
  }

  _seg(i, s) {
    const [a, b] = [this.pts[i - 1], this.pts[i]];
    const l = this.cum[i] - this.cum[i - 1];
    const [ux, uy] = [(b.x - a.x) / l, (b.y - a.y) / l];
    const t = s - this.cum[i - 1];
    return { s, x: a.x + ux * t, y: a.y + uy * t, ux, uy };
  }

  at(s) {
    let i = 1;
    while (i < this.pts.length - 1 && this.cum[i] < s) i++;
    return this._seg(i, s);
  }

  /** Ближайшее место: { s, x, y, ux, uy, d, side } — side 1, если точка справа по ходу. */
  near(p) {
    let best = null;
    for (let i = 1; i < this.pts.length; i++) {
      const [a, b] = [this.pts[i - 1], this.pts[i]];
      const l = this.cum[i] - this.cum[i - 1];
      const t = Math.max(0, Math.min(l, ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / l));
      const [x, y] = [a.x + ((b.x - a.x) * t) / l, a.y + ((b.y - a.y) * t) / l];
      const d = Math.hypot(p.x - x, p.y - y);
      if (!best || d < best.d) best = { i, d, s: this.cum[i - 1] + t };
    }
    const q = this._seg(best.i, best.s);
    return { ...q, d: best.d, side: (p.x - q.x) * -q.uy + (p.y - q.y) * q.ux >= 0 ? 1 : -1 };
  }

  /** Далеко ли точка от коробки ломаной больше r. */
  beyond(p, r) {
    return p.x < this.b.x0 - r || p.x > this.b.x1 + r || p.y < this.b.y0 - r || p.y > this.b.y1 + r;
  }

  /** Та же ломаная, сдвинутая вбок на o (o > 0 — вправо по ходу); на поворотах — со скосом. */
  shifted(o) {
    const n = this.pts.length;
    return new StreetPath(this.pts.map((p, i) => {
      const a = this._seg(Math.max(1, i), 0);
      const b = this._seg(Math.min(n - 1, i + 1), 0);
      let [nx, ny] = [-a.uy - b.uy, a.ux + b.ux];
      const l = Math.hypot(nx, ny) || 1;
      nx /= l;
      ny /= l;
      const k = o / Math.max(0.5, nx * -a.uy + ny * a.ux);
      return { x: p.x + nx * k, y: p.y + ny * k };
    }));
  }
}
