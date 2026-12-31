/**
 * Наклонные наружные стены.
 *
 * Наклон — свойство этажа: level.lean — на сколько метров верх наружных стен уходит наружу (плюс) или внутрь (минус)
 * за высоту этажа; у отдельной стороны может быть свой — wall.lean. План этажа — это его контур внизу.
 *
 * Всё, что держится за наружную стену (сама стена, окна, витраж, плинтус, карниз, обои, мелочи фасада), строится
 * вертикально, как у обычного дома, и потом сдвигается одной непрерывной функцией высоты: точка у стороны контура
 * уезжает поперёк неё ровно на наклон, а вдоль — так, чтобы у углов соседние стороны сдвинулись одинаково. Поэтому
 * стыки, закрытые внизу, закрыты и на любой высоте. Вдоль стороны сдвиг меняется кусками: у углов всё едет вместе
 * с углом, каждое окно — целиком, без перекоса рамы по ширине, у перегородок сдвига нет: они вертикальны.
 *
 * Перегородки и полосы вдоль них не сдвигаются: их концы продлеваются и срезаются внутренней гранью наклонной стены.
 */
import {
  distToPolygonEdges, isSimplePolygon, pointInPolygon, polygonArea, polygonSignedArea, projectOnSegment, simplifyPolygon,
} from '../core/geometry.js';
import { MAX_LEAN, canLean, getLevel, levelElevation, levelWallHeight } from '../model/project.js';
import { carve, mapSolid, prism, solidVolume } from './convexSolid.js';
import { clipPolygon } from './polygonCut.js';
import { levelFootprints, levelYards } from './roomDetect.js';
import { wallPieces3D } from './wallGeometry.js';

/** Наклон меньше этого — вертикальная стена, м. */
const FLAT = 0.005;
/** Ось стены или конец перегородки лежит на стороне контура, м. */
const ON = 0.05;
/** Короче этого верх стороны не бывает: стене негде соединиться с соседней, м. */
const MIN_TOP = 0.3;
/** Торец перегородки заходит в наклонную стену на столько: грани не совпадают и волосяной щели нет, м. */
const SINK = 0.003;
/** Просвет между окнами, углом и перегородкой, который остаётся и наверху, м. */
const GAP = 0.04;
/** Проём уже этого в наклонной стене не построить, м. */
const MIN_OPENING = 0.2;
/** Насколько дальше стены от угла детали едут вместе с углом (угловые стойки, планки, отливы), м. */
const CORNER_PAD = 0.05;

const ownLean = (w) => (Number.isFinite(w.lean) ? w.lean : null);
const cross = (a, b) => a.x * b.y - a.y * b.x;

/** Сдвиг угла, при котором обе его стороны уходят поперёк себя на свой наклон; null — стороны почти на одной прямой. */
function cornerShift(n1, l1, n2, l2) {
  const det = cross(n1, n2);
  if (Math.abs(det) < 1e-3) return Math.abs(l1 - l2) < 1e-6 ? { x: n1.x * l1, y: n1.y * l1 } : null;
  return { x: (l1 * n2.y - l2 * n1.y) / det, y: (n1.x * l2 - n2.x * l1) / det };
}

/** Стороны наружного контура этажа (дом — слева по ходу) со стенами, которые на них стоят. */
function contourEdges(project, level) {
  const walls = project.walls.filter((w) => w.levelId === level.id);
  const rooms = project.rooms.filter((r) => r.levelId === level.id);
  const all = levelFootprints(walls, { rooms, axis: true }).map((p) => simplifyPolygon(p)).filter((p) => p.length >= 3 && polygonArea(p) > 0.5);
  const loops = all.filter((p, i) => !all.some((q, j) => j !== i && pointInPolygon(p[0], q))).map((p) => (polygonSignedArea(p) > 0 ? p : [...p].reverse()));
  return loops.map((pts) => pts.map((a, i) => {
    const b = pts[(i + 1) % pts.length];
    const L = Math.hypot(b.x - a.x, b.y - a.y);
    const d = { x: (b.x - a.x) / L, y: (b.y - a.y) / L };
    const e = { a, b, L, d, n: { x: d.y, y: -d.x }, walls: [] };
    for (const w of walls) {
      const [p, q] = [{ x: w.x1, y: w.y1 }, { x: w.x2, y: w.y2 }];
      const M = Math.hypot(q.x - p.x, q.y - p.y);
      if (M < 1e-4 || Math.abs(cross(d, { x: (q.x - p.x) / M, y: (q.y - p.y) / M })) > 0.05) continue;
      const m = projectOnSegment({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }, a, b);
      if (m.dist < ON && [p, q].every((c) => Math.abs((c.x - a.x) * e.n.x + (c.y - a.y) * e.n.y) < ON)) e.walls.push(w);
    }
    return e;
  }));
}

/** Стены той же стороны дома, что и эта (вместе с ней); пусто — она не на наружном контуре, наклона у неё нет. */
export function sideWalls(project, wall) {
  const level = getLevel(project, wall.levelId);
  if (!canLean(project, level)) return [];
  return contourEdges(project, level).flat().find((e) => e.walls.some((w) => w.id === wall.id))?.walls || [];
}

/** Просят ли у этажа наклон (получится ли — скажет leanProblem). */
export function wantsLean(project, level) {
  if (!canLean(project, level)) return false;
  const own = Math.abs(level.lean || 0) >= FLAT;
  return own || project.walls.some((w) => w.levelId === level.id && Math.abs(ownLean(w) || 0) >= FLAT);
}

/** Наклон стороны: свой у самой длинной её стены, у которой он задан, иначе — общий у этажа. */
function edgeLean(e, level, H) {
  const own = e.walls.filter((w) => ownLean(w) !== null).sort((p, q) => Math.hypot(q.x2 - q.x1, q.y2 - q.y1) - Math.hypot(p.x2 - p.x1, p.y2 - p.y1))[0];
  const v = own ? ownLean(own) : level.lean || 0;
  const most = Math.min(MAX_LEAN, H);
  return Math.abs(v) < FLAT ? 0 : Math.max(-most, Math.min(most, v));
}

/**
 * Верх контура при заданных наклонах сторон.
 * @returns {{ shifts: [{x,y}], top: [{x,y}] } | null} null — верх не получается: сторона сошлась бы в точку или контур пересёк сам себя
 */
function raise(edges) {
  const shifts = edges.map((e, i) => {
    const prev = edges[(i + edges.length - 1) % edges.length];
    return cornerShift(prev.n, prev.lean, e.n, e.lean);
  });
  if (shifts.some((s) => !s)) return null;
  const top = edges.map((e, i) => ({ x: e.a.x + shifts[i].x, y: e.a.y + shifts[i].y }));
  const ok = edges.every((e, i) => {
    const [p, q] = [top[i], top[(i + 1) % top.length]];
    return (q.x - p.x) * e.d.x + (q.y - p.y) * e.d.y >= Math.min(MIN_TOP, e.L * 0.6) - 1e-6;
  });
  return ok && isSimplePolygon(top) ? { shifts, top } : null;
}

/** Уже посчитанные этажи: одну и ту же сцену, план и прогулку спрашивают десятки раз. */
const memo = new Map();
const MEMO = 80;

function solve(project, level) {
  const walls = project.walls.filter((w) => w.levelId === level.id);
  const ids = new Set(walls.map((w) => w.id));
  const ops = project.openings.filter((o) => ids.has(o.wallId));
  const rooms = project.rooms.filter((r) => r.levelId === level.id);
  const key = JSON.stringify([
    level.id, levelWallHeight(level), levelElevation(project, level.id), level.lean,
    walls.map((w) => [w.id, w.x1, w.y1, w.x2, w.y2, w.thickness, w.kind, w.lean]), ops.map((o) => [o.id, o.wallId, o.t, o.width]), rooms.map((r) => r.points),
  ]);
  if (!memo.has(key)) {
    if (memo.size >= MEMO) memo.delete(memo.keys().next().value);
    memo.set(key, compute(project, level, walls, ops));
  }
  return memo.get(key);
}

/** Чем закончился расчёт: { lean } — наклон есть, { problem } — почему его нет. */
function compute(project, level, walls, ops) {
  const H = levelWallHeight(level);
  const loops = contourEdges(project, level);
  if (!loops.length) return { problem: 'Наружные стены не замкнуты: наклонить можно только целый контур.' };
  for (const e of loops.flat()) e.lean = edgeLean(e, level, H);
  if (loops.flat().every((e) => !e.lean)) return {};
  const raised = loops.map(raise);
  const narrow = { problem: 'Верх этажа сошёлся бы в точку или стены пересеклись бы: сделайте наклон меньше.' };
  if (raised.some((r) => !r)) return narrow;
  const tops = raised.map((r) => r.top);
  if (tops.some((p, i) => tops.some((q, j) => j !== i && p.some((c) => pointInPolygon(c, q))))) return narrow;
  const yards = levelYards(project, level.id).map((y) => y.axis);
  if (yards.some((y) => y.some((p) => ((i) => i >= 0 && (!pointInPolygon(p, tops[i]) || distToPolygonEdges(p, tops[i]) < 1))(loops.findIndex((l) => pointInPolygon(p, l.map((e) => e.a))))))) {
    return { problem: 'Наклонная стена упёрлась бы во внутренний двор: сделайте наклон меньше.' };
  }
  loops.forEach((edges, k) => edges.forEach((e, i) => {
    const j = (i + 1) % edges.length;
    const [prev, next] = [edges[(i + edges.length - 1) % edges.length], edges[j]];
    [e.da, e.db] = [raised[k].shifts[i], raised[k].shifts[j]];
    [e.ta, e.tb] = [e.da, e.db].map((s) => s.x * e.d.x + s.y * e.d.y);
    e.topA = tops[k][i];
    e.topB = tops[k][j];
    e.half = Math.max(0.05, ...e.walls.map((w) => w.thickness / 2));
    e.thin = Math.min(...e.walls.map((w) => w.thickness / 2), e.half);
    e.sharpA = cross(prev.d, e.d);
    e.sharpB = cross(e.d, next.d);
    e.bisA = { x: prev.n.x + e.n.x, y: prev.n.y + e.n.y };
    e.bisB = { x: e.n.x + next.n.x, y: e.n.y + next.n.y };
    // у угла всё, что стоит в толще обеих стен, едет вместе с ним
    const zone = (turn, other) => {
      const cos = Math.max(-0.95, e.d.x * other.d.x + e.d.y * other.d.y);
      return Math.max(e.half, other.half || Math.max(0.05, ...other.walls.map((w) => w.thickness / 2))) * Math.sqrt((1 - cos) / (1 + cos)) + CORNER_PAD;
    };
    e.za = zone(e.sharpA, prev);
    e.zb = zone(e.sharpB, next);
    const most = e.L * 0.42;
    e.za = Math.min(e.za, most);
    e.zb = Math.min(e.zb, most);
  }));
  const on = new Map();
  for (const e of loops.flat()) for (const w of e.walls) if (!on.has(w.id)) on.set(w.id, e);
  const fitted = new Map();
  for (const e of loops.flat()) layOut(e, walls, ops, on, fitted);
  return { lean: new Lean(project, level, H, loops, tops, on, fitted) };
}

/**
 * Сдвиги вдоль стороны: углы — на свои, окна — целиком, у перегородок — ноль. Чего не помещается наверху, становится уже.
 * e.knots — [[место вдоль стороны, сдвиг верха]], между ними сдвиг меняется плавно.
 */
function layOut(e, walls, ops, on, fitted) {
  const along = (p) => (p.x - e.a.x) * e.d.x + (p.y - e.a.y) * e.d.y;
  // окна и двери стороны; те, что перекрываются вдоль стены (фрамуга над дверью), едут вместе
  const spans = [];
  for (const w of e.walls) {
    if (on.get(w.id) !== e) continue;
    const s0 = along({ x: w.x1, y: w.y1 });
    const dir = along({ x: w.x2, y: w.y2 }) > s0 ? 1 : -1;
    for (const o of ops) {
      if (o.wallId !== w.id) continue;
      const c = s0 + dir * o.t;
      const [a, b] = [Math.max(e.za, c - o.width / 2), Math.min(e.L - e.zb, c + o.width / 2)];
      spans.push({ a, b, o, s0, dir });
    }
  }
  spans.sort((p, q) => p.a - q.a);
  const groups = [];
  for (const s of spans) {
    if (s.b - s.a < MIN_OPENING) {
      fitted.set(s.o.id, null);
      continue;
    }
    const last = groups.at(-1);
    if (last && s.a < last.b - 1e-6) {
      last.b = Math.max(last.b, s.b);
      last.list.push(s);
    } else groups.push({ a: s.a, b: s.b, list: [s] });
  }
  // перегородки, упёртые в сторону: на их месте верх не сдвигается
  const from = { s: e.za, p: e.za + e.ta };
  const to = { s: e.L - e.zb, p: e.L - e.zb + e.tb };
  const fixed = [];
  for (const w of walls) {
    if (on.has(w.id)) continue;
    const M = Math.hypot(w.x2 - w.x1, w.y2 - w.y1) || 1;
    const sin = Math.abs(cross(e.d, { x: (w.x2 - w.x1) / M, y: (w.y2 - w.y1) / M }));
    if (sin < 0.2) continue;
    for (const p of [{ x: w.x1, y: w.y1 }, { x: w.x2, y: w.y2 }]) {
      const s = along(p);
      if (Math.abs((p.x - e.a.x) * e.n.x + (p.y - e.a.y) * e.n.y) > ON || s < 0 || s > e.L) continue;
      const h = w.thickness / 2 / sin + 0.02;
      if (s - h < Math.max(from.s, from.p) || s + h > Math.min(to.s, to.p) || groups.some((g) => g.a < s + h && g.b > s - h)) continue;
      fixed.push({ a: s - h, b: s + h });
    }
  }
  fixed.sort((p, q) => p.a - q.a);
  const posts = [];
  for (const f of fixed) if (!posts.length || f.a > posts.at(-1).b) posts.push(f);
  e.knots = [[from.s, e.ta]];
  let left = from;
  for (const post of [...posts, null]) {
    const right = post ? { s: post.a, p: post.a } : to;
    fitRow(groups.filter((g) => (g.a + g.b) / 2 > left.s && (g.a + g.b) / 2 < right.s), left, right, e, fitted);
    if (post) e.knots.push([post.a, 0], [post.b, 0]);
    left = post ? { s: post.b, p: post.b } : right;
  }
  e.knots.push([to.s, e.tb]);
}

/** Окна между двумя неподвижными местами: на своём месте, если наверху хватает длины, иначе ближе друг к другу и уже. */
function fitRow(row, left, right, e, fitted) {
  if (!row.length) return;
  const room = right.p - left.p;
  const gaps = [...row, null].map((g, i) => Math.max(0, Math.min(GAP, (g ? g.a : right.s) - (i ? row[i - 1].b : left.s))));
  const sum = row.reduce((s, g) => s + g.b - g.a, 0);
  const free = room - gaps.reduce((s, g) => s + g, 0);
  const k = Math.max(0.02, Math.min(1, free / sum));
  const widths = row.map((g) => (g.b - g.a) * k);
  // самое позднее место каждого, при котором остальные ещё помещаются
  const late = [];
  let at = right.p;
  for (let i = row.length - 1; i >= 0; i--) {
    at -= gaps[i + 1] + widths[i];
    late[i] = at;
  }
  at = left.p;
  row.forEach((g, i) => {
    const mid = (g.a + g.b) / 2;
    const a = mid - widths[i] / 2;
    const p = Math.min(Math.max(a, at + gaps[i]), late[i]);
    at = p + widths[i];
    const shift = p - a;
    e.knots.push([a, shift], [a + widths[i], shift]);
    for (const s of g.list) {
      const [q0, q1] = [mid + (s.a - mid) * k, mid + (s.b - mid) * k];
      fitted.set(s.o.id, q1 - q0 < MIN_OPENING ? null : { t: ((q0 + q1) / 2 - s.s0) * s.dir, width: q1 - q0, shift });
    }
  });
}

class Lean {
  constructor(project, level, H, loops, tops, on, fitted) {
    this.level = level;
    this.base = levelElevation(project, level.id);
    this.H = H;
    this.loops = loops;
    this.edges = loops.flat();
    /** Контуры верха по осям стен. */
    this.tops = tops;
    this._on = on;
    this._fitted = fitted;
  }

  /** Доля высоты этажа на отметке y (от земли): 0 — пол, 1 — верх стен. */
  part(y) {
    return (y - this.base) / this.H;
  }

  /** Сторона контура, на которой стоит стена; у перегородок — undefined. */
  edgeOf(wallId) {
    return this._on.get(wallId);
  }

  /** Сдвиг точки у стороны e на верхе этажа. */
  shiftAt(e, p) {
    const s = (p.x - e.a.x) * e.d.x + (p.y - e.a.y) * e.d.y;
    const k = e.knots;
    let t = k[0][1];
    if (s >= k.at(-1)[0]) t = k.at(-1)[1];
    else for (let i = 1; i < k.length; i++) {
      if (s > k[i][0]) continue;
      if (s > k[i - 1][0]) t = k[i - 1][1] + ((k[i][1] - k[i - 1][1]) * (s - k[i - 1][0])) / (k[i][0] - k[i - 1][0] || 1);
      else t = k[i - 1][1];
      break;
    }
    return { x: e.n.x * e.lean + e.d.x * t, y: e.n.y * e.lean + e.d.y * t };
  }

  /** Ближайшая к точке сторона контура внизу. */
  nearest(p) {
    let best = null;
    for (const e of this.edges) {
      const far = projectOnSegment(p, e.a, e.b).dist;
      if (!best || far < best.far - 1e-9) best = { e, far };
    }
    return best;
  }

  /** Точка [x, y, z] у стороны e — на своём месте в наклонной стене. */
  move(e, [x, y, z], { limit = false } = {}) {
    const d = this.shiftAt(e, { x, y: z });
    const k = limit ? Math.max(0, Math.min(1, this.part(y))) : this.part(y);
    return [x + d.x * k, y, z + d.y * k];
  }

  /** То же для деталей фасада, которые своей стены не знают. */
  moveNear(q) {
    return this.move(this.nearest({ x: q[0], y: q[2] }).e, q, { limit: true });
  }

  /** Проёмы стены, какими они помещаются в наклонную: место, ширина и сдвиг верха вдоль стороны. */
  fit(ops) {
    return ops.flatMap((o) => {
      const f = this._fitted.get(o.id);
      return f === undefined ? [o] : f ? [{ ...o, t: f.t, width: f.width }] : [];
    });
  }

  /** Помещается ли проём целиком. */
  fits(o) {
    const f = this._fitted.get(o.id);
    return f === undefined || (!!f && f.width > o.width - 0.01);
  }

  /** На сколько уезжает проём на метр высоты: { x, y } в плане. */
  skew(e, o) {
    const t = this._fitted.get(o.id)?.shift || 0;
    return { x: (e.n.x * e.lean + e.d.x * t) / this.H, y: (e.n.y * e.lean + e.d.y * t) / this.H };
  }

  /** Во сколько раз поверхность стороны больше её вертикальной проекции. */
  slope(e) {
    return Math.hypot(1, e.lean / this.H);
  }

  /** Область за внутренней гранью стороны — для среза перегородок: выпуклая, список плоскостей. */
  beyond(e) {
    const { n, d, lean } = e;
    const [v, H] = [lean / this.H, this.H];
    const flat = (m, p, dx) => ({ x: m.x, y: -dx / H, z: m.y, c: -(m.x * p.x + m.y * p.y) + (dx * this.base) / H });
    // у внутреннего угла дома область кончается на его биссектрисе, у наружного — за углом
    const side = (p, shift, bis, turn, dir) => {
      if (turn < -1e-3) {
        let m = { x: -bis.y, y: bis.x };
        if (m.x * d.x + m.y * d.y < 0) m = { x: -m.x, y: -m.y };
        m = { x: m.x * dir, y: m.y * dir };
        return flat(m, p, m.x * shift.x + m.y * shift.y);
      }
      const m = { x: d.x * dir, y: d.y * dir };
      const pad = Math.abs(lean) + 1;
      return flat(m, { x: p.x - m.x * pad, y: p.y - m.y * pad }, 0);
    };
    const deep = Math.max(0, lean) + Math.abs(lean) + e.half + 1;
    return [
      { x: n.x, y: -v, z: n.y, c: -(n.x * e.a.x + n.y * e.a.y) + e.thin - SINK + v * this.base },
      side(e.a, e.da, e.bisA, e.sharpA, 1),
      side(e.b, e.db, e.bisB, e.sharpB, -1),
      { x: -n.x, y: 0, z: -n.y, c: n.x * e.a.x + n.y * e.a.y + deep },
    ];
  }

  /** Стороны, до которых достаёт тело с контуром poly, стоящее внутри дома. */
  reach(poly) {
    const m = { x: poly.reduce((s, p) => s + p.x, 0) / poly.length, y: poly.reduce((s, p) => s + p.y, 0) / poly.length };
    return this.edges.filter((e) => {
      if ((m.x - e.a.x) * e.n.x + (m.y - e.a.y) * e.n.y > 0) return false;
      const far = Math.min(...poly.flatMap((p, i) => {
        const q = poly[(i + 1) % poly.length];
        return [projectOnSegment(p, e.a, e.b).dist, projectOnSegment(e.a, p, q).dist, projectOnSegment(e.b, p, q).dist, projectOnSegment({ x: (e.a.x + e.b.x) / 2, y: (e.a.y + e.b.y) / 2 }, p, q).dist];
      }));
      return far < Math.abs(e.lean) + e.half + 0.05;
    });
  }

  /** Вертикальное тело внутри дома без того, что вышло бы в наклонные стены и за них. */
  trim(solid, poly) {
    let parts = [solid];
    for (const e of this.reach(poly)) parts = parts.flatMap((s) => carve(s, this.beyond(e)));
    return parts;
  }

  /** На сколько продлить конец перегородки в точке p по ходу u (наружу), чтобы она достала до стены и наверху. */
  extension(p, u) {
    let far = 0;
    for (const e of this.edges) {
      if (e.lean <= 0 || projectOnSegment(p, e.a, e.b).dist > ON) continue;
      const k = u.x * e.n.x + u.y * e.n.y;
      if (k > 0.2) far = Math.max(far, e.lean / k + 0.02);
    }
    return far;
  }

  /** Контур стены-перегородки с продлёнными концами. */
  stretch(g) {
    const a = this.extension(g.a, { x: -g.d.x, y: -g.d.y });
    const b = this.extension(g.b, g.d);
    if (!a && !b) return g;
    const poly = g.poly.map((p) => {
      const s = (p.x - g.a.x) * g.d.x + (p.y - g.a.y) * g.d.y;
      const k = a && s < g.len / 2 ? -a : b && s > g.len / 2 ? b : 0;
      return { x: p.x + g.d.x * k, y: p.y + g.d.y * k };
    });
    return { ...g, poly };
  }

  /** Стена снаружи дома, примкнувшая к контуру (ограда, пилон): едет за ним только концом. */
  fin(g) {
    const inside = (p) => this.loops.some((l) => pointInPolygon(p, l.map((e) => e.a)));
    if (inside({ x: (g.a.x + g.b.x) / 2, y: (g.a.y + g.b.y) / 2 })) return null;
    const touch = [g.a, g.b].map((p) => this.nearest(p)).map((q) => (q.far < ON ? q.e : null));
    if (!touch[0] && !touch[1]) return [];
    return touch;
  }

  /**
   * Тела стены g высотой h (от пола): куски между проёмами, уже наклонённые или срезанные.
   * @returns [{ solid, piece }] piece — исходный кусок { poly, y0, y1 } от пола
   */
  wallSolids(g, ops, h, opts = {}) {
    const e = this.edgeOf(g.wall.id);
    const up = (p) => prism(p.poly, this.base + p.y0, this.base + p.y1);
    if (e) return wallPieces3D(g, this.fit(ops), h, opts).map((piece) => ({ piece, solid: mapSolid(up(piece), (q) => this.move(e, q)) }));
    const fin = this.fin(g);
    if (fin) {
      const pull = (q) => {
        const s = Math.max(0, Math.min(1, ((q[0] - g.a.x) * g.d.x + (q[2] - g.a.y) * g.d.y) / g.len));
        return [fin[0] && 1 - s, fin[1] && s].reduce((r, k, i) => {
          if (!k) return r;
          const to = this.move(fin[i], [[g.a, g.b][i].x, q[1], [g.a, g.b][i].y]);
          return [r[0] + (to[0] - [g.a, g.b][i].x) * k, r[1], r[2] + (to[2] - [g.a, g.b][i].y) * k];
        }, q);
      };
      return wallPieces3D(g, ops, h, opts).map((piece) => ({ piece, solid: mapSolid(up(piece), pull) }));
    }
    return wallPieces3D(this.stretch(g), ops, h, opts).flatMap((piece) => this.trim(up(piece), piece.poly).map((solid) => ({ piece, solid })));
  }

  /** Сдвиг точки, которая на доле высоты from стоит на контуре, к доле to; вдали от контура — на месте. */
  along([x, y, z], from, to) {
    for (const e of this.edges) {
      const [a, b] = [{ x: e.a.x + e.da.x * from, y: e.a.y + e.da.y * from }, { x: e.b.x + e.db.x * from, y: e.b.y + e.db.y * from }];
      const pr = projectOnSegment({ x, y: z }, a, b);
      if (pr.dist > ON) continue;
      const t = e.ta + (e.tb - e.ta) * Math.max(0, Math.min(1, pr.rawT));
      const k = to - from;
      return [x + (e.n.x * e.lean + e.d.x * t) * k, y, z + (e.n.y * e.lean + e.d.y * t) * k];
    }
    return [x, y, z];
  }

  /** Наружные контуры на доле высоты k. */
  contour(k) {
    return this.loops.map((l) => l.map((e) => ({ x: e.a.x + e.da.x * k, y: e.a.y + e.da.y * k })));
  }

  /** Комната на доле высоты k: у стен, уходящих наружу, шире, у завалившихся внутрь — срезана ими. Части с дырами. */
  room(points, k) {
    const wide = points.map((p) => {
      const near = this.edges.filter((e) => projectOnSegment(p, e.a, e.b).dist < ON);
      if (!near.length) return p;
      const out = near.map((e) => ({ n: e.n, l: Math.max(0, e.lean) }));
      const s = out.length > 1 ? cornerShift(out[0].n, out[0].l, out[1].n, out[1].l) : { x: out[0].n.x * out[0].l, y: out[0].n.y * out[0].l };
      return s ? { x: p.x + s.x * k, y: p.y + s.y * k } : p;
    });
    if (!this.edges.some((e) => e.lean < 0)) return [{ outer: wide, holes: [] }];
    return this.contour(k).flatMap((c) => clipPolygon(wide, c));
  }

  /**
   * Ближайшая к точке сторона на доле высоты k: { e, depth } — depth, насколько точка внутри от внутренней грани;
   * меньше нуля — она в стене или снаружи.
   */
  near(p, k) {
    const inside = this.contour(k).some((c) => pointInPolygon(p, c));
    let best = null;
    for (const e of this.edges) {
      const [a, b] = [{ x: e.a.x + e.da.x * k, y: e.a.y + e.da.y * k }, { x: e.b.x + e.db.x * k, y: e.b.y + e.db.y * k }];
      const far = projectOnSegment(p, a, b).dist;
      const depth = (inside ? far : -far) - e.half;
      if (!best || (inside ? depth < best.depth : depth > best.depth)) best = { e, depth };
    }
    return best;
  }
}

/** Наклон этажа: чем и как двигать его оболочку. null — стены вертикальны (или наклон не получается, см. leanProblem). */
export function levelLean(project, levelId) {
  const level = project.levels?.find((l) => l.id === levelId);
  return wantsLean(project, level) ? solve(project, level).lean || null : null;
}

/** Почему заданный наклон не построен; пусто — всё в порядке. */
export function leanProblem(project, level) {
  return wantsLean(project, level) ? solve(project, level).problem || '' : '';
}

/**
 * Стены этажа по верху: у наклонных ось уже на верхнем контуре, перегородок нет. На них садятся крыша, терраса и следующий этаж.
 * Без наклона — просто стены этажа.
 */
export function topWalls(project, levelId) {
  const walls = project.walls.filter((w) => w.levelId === levelId);
  const lean = levelLean(project, levelId);
  if (!lean) return walls;
  return walls.flatMap((w) => {
    const e = lean.edgeOf(w.id);
    if (!e) return w.kind === 'exterior' && !lean.fin({ a: { x: w.x1, y: w.y1 }, b: { x: w.x2, y: w.y2 } }) ? [w] : [];
    // концы на углах контура — точно в угол верха, между ними — вдоль стороны
    const top = (p) => {
      const [x, , z] = lean.along([p.x, 0, p.y], 0, 1);
      return { x, y: z };
    };
    const [a, b] = [top({ x: w.x1, y: w.y1 }), top({ x: w.x2, y: w.y2 })];
    return [{ ...w, x1: a.x, y1: a.y, x2: b.x, y2: b.y }];
  });
}

/** Верхний контур этажа по осям: [{ outer, holes }], как levelShape. Дворы вертикальны. */
export function topShape(project, levelId) {
  const lean = levelLean(project, levelId);
  if (!lean) return null;
  const yards = levelYards(project, levelId).map((y) => simplifyPolygon(y.axis)).map((y) => (polygonSignedArea(y) < 0 ? y : [...y].reverse()));
  return lean.tops.map((outer) => ({ outer, holes: yards.filter((y) => pointInPolygon(y[0], outer)) }));
}

/**
 * Настоящие размеры стены с наклоном для сметы: solid — площадь без проёмов «на просвет» (умножить на толщину — объём кладки),
 * slope — во сколько раз больше поверхность под отделку и сами окна.
 */
export function leanArea(lean, g, ops, h) {
  const e = lean.edgeOf(g.wall.id);
  const open = ops.reduce((s, o) => s + o.width * Math.max(0, Math.min(o.sill + o.height, h) - o.sill), 0);
  if (!e) {
    // перегородка: сколько прибавила или срезала наклонная стена
    const flat = wallPieces3D(g, ops, h).reduce((s, p) => s + polygonArea(p.poly) * (p.y1 - p.y0), 0);
    const real = lean.wallSolids(g, ops, h).reduce((s, p) => s + solidVolume(p.solid), 0);
    return { solid: Math.max(0, g.len * h - open + (real - flat) / g.wall.thickness), slope: 1 };
  }
  // длина стены меняется по высоте ровно, поэтому средняя — посередине
  const end = (p) => lean.along([p.x, 0, p.y], 0, 1);
  const [a, b] = [end(g.a), end(g.b)];
  return { solid: Math.max(0, ((g.len + Math.hypot(b[0] - a[0], b[2] - a[2])) / 2) * h - open), slope: lean.slope(e) };
}
