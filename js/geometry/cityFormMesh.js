/**
 * Здание необычной формы в треугольниках: стены ярусов, уступы, завершение и шпиль — и те же ярусы телами для прогулки.
 * Сами контуры считает cityForms.js. Без DOM и без three.
 */
import { clipPolygonHalfPlane, polygonCentroid, toLocal, triangulate } from '../core/geometry.js';
import { flat, rgb, slope, wall } from './cityTris.js';
import { around, between, formValue, shrink, uprightFloors } from './cityForms.js';
import { PARAPET, roofCap } from './cityRoof.js';
import { baysOf, glassBays } from './cityFacade.js';
import { lathe } from './landmark/shapes.js';
import { loft } from './landmark/kit.js';
import { cityHash } from '../model/city.js';

const CELLS = 8; // рисунок фасада — 8 шагов × 8 этажей (BAYS и FLOORS в cityBuilding.js)
const SMOOTH = Math.cos((40 * Math.PI) / 180); // соседние стены под меньшим углом — одна гладкая поверхность
const ROOF = '#77756f';
const TOP = '#6b7680';

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
const dot = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
const unit = (v) => {
  const l = Math.hypot(...v) || 1;
  return v.map((k) => k / l);
};
const p3 = (p, y) => [p.x, y, p.y];

/** Треугольник со своей нормалью у каждой вершины; порядок вершин — по нормалям, вырожденный пропускается. */
function tri(t, a, b, c, color) {
  const n = cross(sub(b.p, a.p), sub(c.p, a.p));
  if (Math.hypot(...n) < 1e-7) return;
  const list = dot(n, a.n) + dot(n, b.n) + dot(n, c.n) < 0 ? [a, c, b] : [a, b, c];
  for (const v of list) {
    t.pos.push(...v.p);
    t.nor.push(...v.n);
    t.uv.push(...v.uv);
    t.col.push(...color);
  }
}

/** Пояс между двумя контурами с одинаковым числом точек: rows — [{ pts, y, v }] снизу вверх; uOf(i) — рисунок стены i: [начало, длина]. */
function skin(t, lo, hi, color, uOf) {
  const n = lo.pts.length;
  const face = lo.pts.map((p, i) => {
    const j = (i + 1) % n;
    // стена могла выродиться вверху в точку — берём диагонали
    return unit(cross(sub(p3(hi.pts[j], hi.y), p3(p, lo.y)), sub(p3(hi.pts[i], hi.y), p3(lo.pts[j], lo.y)))).map((k) => -k);
  });
  // наружу: у обхода карты улица — справа по ходу
  face.forEach((f, i) => {
    const [p, q] = [lo.pts[i], lo.pts[(i + 1) % n]];
    if (f[0] * (q.y - p.y) - f[2] * (q.x - p.x) < -1e-9) face[i] = f.map((k) => -k);
  });
  const blend = (a, b) => (dot(a, b) > SMOOTH ? unit([a[0] + b[0], a[1] + b[1], a[2] + b[2]]) : null);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const [nl, nr] = [blend(face[i], face[(i + n - 1) % n]) || face[i], blend(face[i], face[j]) || face[i]];
    const [u0, u] = uOf(i);
    const [A0, B0] = [{ p: p3(lo.pts[i], lo.y), n: nl, uv: [u0 + u, lo.v] }, { p: p3(lo.pts[j], lo.y), n: nr, uv: [u0, lo.v] }];
    const [A1, B1] = [{ p: p3(hi.pts[i], hi.y), n: nl, uv: [u0 + u, hi.v] }, { p: p3(hi.pts[j], hi.y), n: nr, uv: [u0, hi.v] }];
    tri(t, A0, B1, B0, color);
    tri(t, A0, A1, B1, color);
  }
}

/**
 * Стены и крыши по ярусам.
 * @param out { wall, plain } — wall: с рисунком фасада, plain: цвет в вершинах; open — нижние этажи без стен: в них гуляют
 */
export function formShell(out, b, lv, { simple = false, open = false } = {}) {
  const tiers = b.tiers || [{ body: 0, f0: 0, f1: b.floors, lo: b.points, hi: b.points, last: true }];
  const { low, floor, top, floorH } = lv;
  const color = rgb(b.color);
  const inner = open ? uprightFloors(b) : 0;
  const lift = Math.floor(cityHash(`${b.id}v`) * CELLS) / CELLS;
  const y = (f) => (f === b.floors ? top : floor + f * floorH);
  const wave = b.form?.body === 'wave';
  const parapet = simple ? 0 : PARAPET;
  const trim = b.glass ? b.glass.frame : b.color;
  if (!simple) b.points.forEach((p, i) => wall(out.plain, p, b.points[(i + 1) % b.points.length], low, floor, rgb('#8b8882')));
  for (const tier of tiers) {
    const { lo, hi, f0, f1, body } = tier;
    const L = lo.map((p, i) => Math.hypot(lo[(i + 1) % lo.length].x - p.x, lo[(i + 1) % lo.length].y - p.y));
    const bays = L.map((l) => (b.glass ? glassBays(b, l) : baysOf(b, l)));
    if (f1 > inner) {
      const v = (f) => lift + f / CELLS;
      const a = { pts: lo, y: f0 === 0 && simple ? low : y(f0), v: v(f0) };
      const c = { pts: hi, y: y(f1), v: v(f1) };
      const from = (i) => (b.glass ? 0 : Math.floor(cityHash(`${b.id}${i}u`) * CELLS) / CELLS);
      if (bays.some(Boolean)) {
        // глухая короткая стена берёт полоску простенка у края окна
        skin(out.wall, a, c, color, (i) => (bays[i] ? [from(i), bays[i] / CELLS] : [0, 0]));
      } else skin(out.plain, a, c, color, () => [0, 0]);
    }
    const over = tiers.find((t) => t !== tier && t.f0 === f1 && (t.body === body || body === 0) && t.body !== 2);
    if (tier.last) crown(out, b, hi, y(f1), { parapet, trim, simple });
    else if (body === 2) roofCap(out.plain, hi, y(f1), 0, ROOF, trim);
    else if (over && over.lo !== hi) roofCap(out.plain, hi, y(f1), wave ? 0 : parapet, ROOF, trim);
    // низ этажа, который выехал над нижним
    const under = tiers.find((t) => t.f1 === f0 && t.body === body);
    if (f0 && (body === 2 || (wave && under && under.hi !== lo))) flat(out.plain, lo, y(f0), rgb('#d8d8d4'), false);
  }
}

/** Завершение корпуса по верхнему контуру: крыша нужного вида и шпиль. */
function crown(out, b, pts, y0, { parapet, trim, simple }) {
  const f = b.form || {};
  const kind = f.top || 'flat';
  const h = formValue(f, 'topH');
  const glass = f.topGlass && b.glass;
  const t = glass ? out.wall : out.plain;
  const color = rgb(f.topColor || (glass ? b.color : TOP));
  const c = polygonCentroid(pts);
  let peak = y0;
  const levels = Math.max(1, Math.round(h / 3.3));
  const len = pts.map((p, i) => Math.hypot(pts[(i + 1) % pts.length].x - p.x, pts[(i + 1) % pts.length].y - p.y));
  const uOf = (i) => (glass ? [0, glassBays(b, len[i]) / CELLS] : [0, 0]);
  const v = (k) => (glass ? (k * levels) / CELLS : 0);
  if (kind === 'flat') roofCap(out.plain, pts, y0, parapet, b.look === 'industrial' ? '#9aa3a6' : ROOF, trim);
  else if (kind === 'crown') {
    // стеклянный экран выше крыши: снаружи и изнутри
    roofCap(out.plain, pts, y0, 0, ROOF, trim);
    const g = b.glass ? out.wall : t;
    const tone = f.topColor ? color : rgb(b.color);
    const u = (i) => (b.glass ? [0, glassBays(b, len[i]) / CELLS] : [0, 0]);
    const k = b.glass ? levels / CELLS : 0;
    skin(g, { pts, y: y0, v: 0 }, { pts, y: y0 + h, v: k }, tone, u);
    const back = shrink(pts, 0.35);
    if (back) {
      const n = pts.length;
      for (let i = 0; i < n; i++) wall(out.plain, back[(i + 1) % n], back[i], y0, y0 + h, rgb(b.color, 0.7));
      loft(out.plain, pts, [[0, y0 + h], [-0.35, y0 + h]], trim);
    }
  } else if (kind === 'pyramid') {
    skin(t, { pts, y: y0, v: 0 }, { pts: pts.map(() => c), y: y0 + h, v: v(1) }, color, uOf);
    peak = y0 + h;
  } else if (kind === 'dome') {
    const n = simple ? 5 : 9;
    for (let i = 0; i < n; i++) {
      const at = (k) => ({ pts: around(pts, c, k === n ? 0 : Math.cos(((k / n) * Math.PI) / 2)), y: y0 + h * Math.sin(((k / n) * Math.PI) / 2), v: v(k / n) });
      skin(t, at(i), at(i + 1), color, uOf);
    }
    peak = y0 + h;
  } else if (kind === 'mansard') {
    const deep = Math.min(h * 0.45, 3);
    const up = shrink(pts, deep) || around(pts, c, 0.8);
    skin(t, { pts, y: y0, v: 0 }, { pts: up, y: y0 + h, v: v(1) }, color, uOf);
    flat(out.plain, up, y0 + h, rgb(ROOF));
    peak = y0 + h;
  } else {
    strips(t, b, pts, y0, STRIPS[kind](h), color, glass ? color : rgb(trim, 0.94), glass);
    peak = y0 + h * (kind === 'gable' || kind === 'vault' ? 1 : 0.45);
  }
  const s = formValue(f, 'spire');
  if (s > 0) {
    const r = Math.min(2.4, Math.max(0.3, s * 0.05));
    lathe(out.plain, c.x, c.y, [[r * 1.7, y0], [r * 1.7, peak + s * 0.04], [r, peak + s * 0.08], [r * 0.7, peak + s * 0.4], [0.05, peak + s]], f.topColor || '#c9ced2', simple ? 6 : 10);
  }
}

/** Крыши из полос вдоль оси: { across — поперёк здания, list: [[начало, конец, высота в начале, высота в конце], …] в долях }. */
const STRIPS = {
  gable: (h) => ({ across: true, list: [[0, 0.5, 0, h], [0.5, 1, h, 0]] }),
  slant: (h) => ({ list: [[0, 1, 0.6, h]] }),
  shed: (h) => ({ teeth: h * 2.2, list: [[0, 1, 0, h]] }),
  vault: (h) => ({ across: true, list: curve(10, (k) => h * Math.sqrt(Math.max(0, 1 - (2 * k - 1) ** 2))) }),
  sail: (h) => ({ list: curve(10, (k) => 0.4 + (h - 0.4) * k ** 1.9) }),
};
const curve = (n, y) => Array.from({ length: n }, (_, i) => [i / n, (i + 1) / n, y(i / n), y((i + 1) / n)]);

function strips(t, b, pts, y0, { across = false, teeth = 0, list }, color, side, glass) {
  const c = polygonCentroid(pts);
  const angle = b.rect.angle + turnOf(b, pts) + (across ? 90 : 0);
  const a = (angle * Math.PI) / 180;
  const axis = { x: Math.cos(a), y: Math.sin(a) };
  const uOf = (p) => toLocal(p, c.x, c.y, angle).x;
  const [pane, row] = [1 / (CELLS * (b.glass?.step || 1)), 1 / (CELLS * 3.3)]; // рисунок стекла: стойка и этаж
  const all = pts.map(uOf);
  const [u0, u1] = [Math.min(...all), Math.max(...all)];
  const rows = teeth ? sawtooth(Math.max(2, Math.round((u1 - u0) / teeth)), list[0][3]) : list;
  rows.forEach(([k0, k1, h0, h1], r) => {
    const [a0, a1] = [k0, k1].map((k) => u0 + (u1 - u0) * k);
    const on = (u) => ({ x: c.x + axis.x * u, y: c.y + axis.y * u });
    let cell = clipPolygonHalfPlane(pts, on(a0), axis);
    if (cell.length > 2) cell = clipPolygonHalfPlane(cell, on(a1), { x: -axis.x, y: -axis.y });
    if (cell.length < 3) return;
    const hAt = (p) => h0 + ((h1 - h0) * (uOf(p) - a0)) / (a1 - a0);
    const up = (p) => [p.x, y0 + hAt(p), p.y];
    for (const [p, q, s] of triangulate(cell)) {
      if (!glass) slope(t, up(p), up(q), up(s), color);
      else {
        const [P, Q, R] = [p, q, s].map(up);
        const c3 = unit(cross(sub(Q, P), sub(R, P)));
        const n = c3[1] < 0 ? c3.map((k) => -k) : c3;
        tri(t, ...[[p, P], [q, Q], [s, R]].map(([o, at]) => ({ p: at, n, uv: [uOf(o) * pane, toLocal(o, c.x, c.y, angle).y * row] })), color);
      }
    }
    cell.forEach((p, i) => {
      const q = cell[(i + 1) % cell.length];
      const cut = [[a0, r > 0, rows[r - 1]?.[3]], [a1, r + 1 < rows.length, rows[r + 1]?.[2]]].find(([u, inside]) => inside && Math.abs(uOf(p) - u) < 1e-3 && Math.abs(uOf(q) - u) < 1e-3);
      // на границе полос стенка нужна, только если соседняя полоса ниже
      const base = cut ? cut[2] : 0;
      const [hp, hq] = [hAt(p), hAt(q)];
      if (Math.max(hp, hq) <= base + 1e-3) return;
      const L = Math.hypot(q.x - p.x, q.y - p.y);
      if (L < 1e-4) return;
      const n = [(q.y - p.y) / L, 0, -(q.x - p.x) / L];
      const v = (at) => ({ p: at, n, uv: glass ? [((at[0] - p.x) * (q.x - p.x) + (at[2] - p.y) * (q.y - p.y)) / L * pane, (at[1] - y0) * row] : [0, 0] });
      tri(t, v([p.x, y0 + base, p.y]), v([q.x, y0 + hq, q.y]), v([q.x, y0 + base, q.y]), side);
      tri(t, v([p.x, y0 + base, p.y]), v([p.x, y0 + hp, p.y]), v([q.x, y0 + hq, q.y]), side);
    });
  });
}

const sawtooth = (n, h) => Array.from({ length: n }, (_, i) => [i / n, (i + 1) / n, 0.2, h]);

/** На сколько градусов верх скрученного корпуса повёрнут относительно низа. */
function turnOf(b, pts) {
  if (b.form?.body !== 'twist') return 0;
  const first = b.tiers.find((t) => t.lo.length === pts.length && t.lo !== t.hi);
  if (!first) return 0;
  const dir = (p) => Math.atan2(p[1].y - p[0].y, p[1].x - p[0].x);
  return ((dir(pts) - dir(first.lo)) * 180) / Math.PI;
}

/** Ярусы телами: наклонные — по этажам, завершение — уступами. from — с какого этажа (ниже гуляют внутри). */
export function formSolids(b, lv, from = 0) {
  const out = [];
  const y = (f) => (f === b.floors ? lv.top : lv.floor + f * lv.floorH);
  for (const t of b.tiers) {
    if (t.f1 <= from) continue;
    out.push({ poly: t.lo === t.hi ? t.lo : between(t, 0.5), y0: t.f0 ? y(t.f0) : lv.low, y1: y(t.f1) });
    const kind = b.form.top;
    if (!t.last || !['pyramid', 'dome', 'mansard', 'gable', 'vault'].includes(kind)) continue;
    const h = formValue(b.form, 'topH');
    const c = polygonCentroid(t.hi);
    for (let i = 0; i < 4; i++) {
      const k = { dome: Math.cos(((i + 0.5) / 4) * (Math.PI / 2)), mansard: 0.92 }[kind] ?? 1 - (i + 0.5) / 4;
      const step = { dome: (q) => Math.sin((q * Math.PI) / 2) }[kind] || ((q) => q);
      out.push({ poly: around(t.hi, c, k), y0: y(t.f1) + h * step(i / 4), y1: y(t.f1) + h * step((i + 1) / 4) });
    }
  }
  return out;
}
