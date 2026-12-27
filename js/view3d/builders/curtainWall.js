/**
 * Каркас стеклянного фасада (витража): стойки, ригели и глухая полоса у перекрытия.
 * Само стекло — обычная стена с прозрачной отделкой (buildWalls.js), каркас стоит поверх неё.
 */
import { box, mergeGeometries, mesh } from '../meshUtils.js';
import { mat } from '../materials.js';

const STEP = 1.5; // шаг стоек, м
const PROUD = 0.03; // стойка выступает из стекла в обе стороны
const BAND_PROUD = 0.012; // полоса — меньше стойки, чтобы грани не совпали
const END = 0.1; // у углов ригели прячутся в угловую стойку
const FRAME = '#3f474d';
const BAND = '#4c6372';

/** Отрезок [a, b] без отрезков cuts. */
function without(a, b, cuts) {
  let runs = [[a, b]];
  for (const [p, q] of cuts) runs = runs.flatMap(([s, e]) => (q <= s || p >= e ? [[s, e]] : [[s, p], [q, e]])).filter(([s, e]) => e - s > 0.05);
  return runs;
}

/**
 * @param g    геометрия стены (computeWallGeometry)
 * @param ops  её проёмы
 * @param opts { slab — толщина перекрытия, tall — стена во весь этаж (тогда полоса закрывает перекрытие), frame — цвет каркаса,
 *   topAt — высота ската над точкой стены (мансарда): стойки до него, ригелей наверху нет }
 * @returns {THREE.Mesh[]}
 */
export function curtainFrame(g, ops, h, base, { slab, tall, frame, topAt = null }) {
  const L = g.len;
  if (!(L > 0.2)) return [];
  const T = g.half * 2;
  const spans = ops.map((o) => ({ s0: o.t - o.width / 2, s1: o.t + o.width / 2, y0: o.kind === 'window' ? o.sill : 0, y1: (o.kind === 'window' ? o.sill : 0) + o.height }));
  const ang = Math.atan2(g.d.y, g.d.x);
  const place = (geo) => geo.rotateY(-ang).translate(g.a.x, base, g.a.y);
  /** Ригель на высоте y0…y1 вдоль стены — с разрывами на проёмах. */
  const rail = (y0, y1, proud) =>
    without(END, L - END, spans.filter((o) => o.y1 > y0 + 0.01 && o.y0 < y1 - 0.01).map((o) => [o.s0, o.s1])).map(([a, b]) => place(box(b - a, y1 - y0, T + proud * 2, (a + b) / 2, y0, 0)));
  const clear = tall ? h - slab - 0.15 : h - 0.08;
  const bars = [...rail(0, 0.08, PROUD - 0.006)];
  const up = (s) => (topAt ? Math.max(0.1, Math.min(h, topAt(s) - PROUD)) : h);
  if (!tall && !topAt) bars.push(...rail(clear, h, PROUD - 0.006));
  if (clear > 3.4 && !topAt) bars.push(...rail(2.5, 2.56, PROUD - 0.006));
  // угловые стойки; размеры чуть разные, чтобы у двух стен в одном углу грани не совпали
  bars.push(place(box(T + 0.06, up(0), T + 0.06, 0, 0, 0)), place(box(T + 0.05, up(L), T + 0.05, L, 0, 0)));
  const n = Math.max(1, Math.round(L / STEP));
  for (let k = 1; k < n; k++) {
    const s = (L * k) / n;
    const hit = spans.filter((o) => s > o.s0 - 0.03 && s < o.s1 + 0.03).map((o) => [o.y0, o.y1]);
    for (const [a, b] of without(0, up(s), hit)) bars.push(place(box(0.06, b - a, T + PROUD * 2, s, a, 0)));
  }
  const ref = { kind: 'wall', id: g.wall.id };
  const out = [mesh(mergeGeometries(bars), mat(frame || FRAME, { roughness: 0.4, metalness: 0.5 }), ref)];
  const band = tall && !topAt ? mergeGeometries(rail(clear, h, BAND_PROUD)) : null;
  if (band) out.push(mesh(band, mat(BAND, { roughness: 0.25, metalness: 0.3 }), ref));
  return out;
}
