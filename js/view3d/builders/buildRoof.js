/**
 * Крыша в 3D: скаты с покрытием, карнизные и торцевые планки, подшивка свеса, коньки,
 * фронтоны, водостоки с воронками и хомутами, парапет плоской крыши с отливом.
 */
import * as THREE from 'three';
import { extrudePolygon, prism3D, mergeGeometries, mesh, planarUV, toGeometry } from '../meshUtils.js';
import { mat, TEX, getQuality } from '../materials.js';
import { registerPatterns } from '../textures.js';
import { COLORS } from '../../model/defaults.js';
import { roofGeometry, roofOutline, roofPlanes, roofHeightAt } from '../../geometry/roofGeometry.js';
import { roofGutters, GUTTER_R, PIPE_R } from '../../geometry/roofGutters.js';
import { computeWallGeometry } from '../../geometry/wallGeometry.js';
import { wallSides } from '../../geometry/wallSides.js';
import { wallSideFinish } from '../../model/wallTypes.js';
import { roofCover } from '../../model/finishes.js';
import { insetPolygon, distToPolygonEdges, subtractConvex, pointInPolygon } from '../../core/geometry.js';
import { buriedOverhang, storeysAbove, roofYards } from '../../geometry/roofClip.js';
import { skylightHoles } from '../../geometry/floorHoles.js';
import { levelTop, getLevel, isAttic } from '../../model/project.js';

export const ROOF_T = 0.2; // толщина кровли со стропилами
const GABLE_T = 0.3; // толщина стенки фронтона
const PARAPET_T = 0.15;
const FLAT_TRIM = '#5d6267'; // отливы плоской крыши — графитовый металл
const SEAM_STEP = 0.52; // ширина картины фальцевой кровли
const GUTTER_OUT = GUTTER_R + 0.02; // желоб висит перед карнизной планкой, а не в ней
/**
 * Кровля приподнята на пару сантиметров: её плоскость проходит ровно по верхней кромке
 * стен, и без зазора контур стены «просвечивает» сквозь скат пунктиром.
 */
export const ROOF_LIFT = 0.02;
/** Цвет лепнины классического фасада (classicDecor.js). */
export const STUCCO_COLOR = '#f5f2ea';

const shade = (hex, k) => `#${new THREE.Color(hex).multiplyScalar(k).getHexString()}`;

// подшивка свеса: ламели по 10 см поперёк карниза, каждая третья — с перфорацией
registerPatterns({
  soffit: {
    period: [0.3, 0.3],
    px: [192, 192],
    tone: 0.95,
    paint(s) {
      s.cells([0, 100, 200].map((x) => ({ x, y: -300, w: 100, h: 900 })), { gap: 3, bevel: 3, depth: 5, joint: 0.6 });
      for (let y = 5; y < s.h; y += 12) {
        for (let x = 80; x < 116; x += 12) {
          for (let k = 0; k < 9; k++) {
            const i = (y + ((k / 3) | 0)) * s.w + x + (k % 3);
            s.a[i] = 0.45;
            s.z[i] = -1.2;
          }
        }
      }
    },
  },
});

/** Цвет планок, коньков и снегозадержателей: темнее кровли, у плоской — графит. */
export const roofTrimColor = (roof) => (roof.type === 'flat' ? FLAT_TRIM : shade(roof.color || COLORS.roof, 0.72));

/** Тёмная ли кровля: у графитовой крыши и подшивка графитовая, у остальных — светлая. */
function soffitColor(color) {
  const c = new THREE.Color(color);
  return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b < 0.07 ? '#565b61' : '#e3ddd1';
}

/** Отделка наружных стен этажа (преобладающая) — ей же отделаны фронтон и парапет. */
export function facadeLook(project, levelId) {
  const geoms = computeWallGeometry(project.walls.filter((w) => w.levelId === levelId));
  const sides = wallSides(project, levelId, geoms);
  const sum = new Map();
  let best = null;
  for (const g of geoms.values()) {
    if (g.wall.kind !== 'exterior') continue;
    const side = sides.get(g.wall.id)?.A.outside ? 'A' : 'B';
    const f = wallSideFinish(g.wall, side, { outside: true, facade: project.facade || 'plaster', facadeColor: COLORS.facade });
    if (f.glass) continue;
    const key = `${f.finish}|${f.color}`;
    const e = sum.get(key) || { ...f, len: 0 };
    e.len += g.len;
    sum.set(key, e);
    if (!best || e.len > best.len) best = e;
  }
  return best || { finish: project.facade || 'plaster', color: COLORS.facade, tex: project.facade || 'plaster' };
}

export function buildRoof(project, roof) {
  const group = new THREE.Group();
  const H = levelTop(project, roof.levelId);
  const geo = roofGeometry(roof, H);
  const ref = { kind: 'roof', id: roof.id };
  const color = roof.color || COLORS.roof;
  const cover = roofCover(roof);
  const flat = roof.type === 'flat';
  const fine = getQuality() !== 'low';
  const trims = []; // планки, коньки, фальцы — один материал
  // у классического фасада карнизные планки, подшивка и водостоки светлые, под лепнину
  const eaveColor = project.facadeDecor === 'classic' ? STUCCO_COLOR : null;
  const fascia = eaveColor ? [] : trims;
  const add = (geos, material, { uv = false, edges = false, lift = 0, skipY = null } = {}) => {
    let g = mergeGeometries(geos.filter(Boolean));
    if (!g) return;
    if (uv && TEX.on) g = planarUV(g);
    // рисунок фасада продолжает рисунок стены, хотя крыша приподнята
    if (uv && lift && g.attributes.uv) for (let i = 0; i < g.attributes.uv.count; i++) g.attributes.uv.setY(i, g.attributes.uv.getY(i) + lift);
    const m = mesh(g, material, ref);
    if (edges) m.userData.edges = true;
    if (skipY != null) m.userData.edgesSkipY = [skipY];
    group.add(m);
  };

  // фальцы — настоящие рёбра: нарисованный шов с рельефом вдали рассыпался в белые точки
  const ribs = cover === 'seam' && fine;
  const steel = cover === 'seam' || cover === 'profsheet';
  const surfMat = mat(color, { roughness: steel || cover === 'metal' ? 0.55 : 0.8, metalness: steel ? 0.25 : 0, map: cover === 'plain' || ribs ? null : cover });
  const walls = [];
  const soffit = [];
  // этаж поуже (башенка, второй этаж над частью дома) проходит сквозь крышу нижнего
  const upper = [...storeysAbove(project, roof), ...buriedOverhang(project, roof)];
  if (flat) flatRoof({ yards: roofYards(project, roof), holes: skylightHoles(project, roof.levelId).filter((q) => q.every((p) => pointInPolygon(p, geo.plan.outline))), geo, H, roof, walls, trims, add, surfMat, uv: cover !== 'plain' });
  else {
    const outline = geo.plan.outline;
    const tops = [];
    for (const { poly } of geo.surfaces) {
      for (const part of cutRoof(poly, upper)) {
        tops.push(sheet(part, 0));
        soffit.push(sheet(part, -ROOF_T));
        if (ribs) trims.push(...seamRibs(part));
      }
      // карнизные и торцевые планки — только по краю крыши (коньки и рёбра — ниже)
      poly.forEach((a, i) => {
        const b = poly[(i + 1) % poly.length];
        const mid = { x: (a.x + b.x) / 2, y: (a.z + b.z) / 2 };
        if (distToPolygonEdges(mid, outline) > 1e-3) return;
        for (const [p, q] of cutEdge(a, b, upper)) fascia.push(...edgeTrim(p, q, roof));
      });
    }
    add(tops, surfMat, { uv: cover !== 'plain', edges: true });
  }

  // у мансарды фронтоны — это её стены (срезанные скатами), отдельные стенки не нужны
  const gables = isAttic(getLevel(project, roof.levelId)) ? [] : geo.gables;
  for (const src of gables) {
    // низ — ровно на стене: крыша приподнята, и под фронтоном оставалась щель
    const poly = src.map((p, i) => (i < 2 ? { ...p, y: p.y - ROOF_LIFT } : p));
    // стенка по линии стен дома, толщиной внутрь
    const dx = poly[1].x - poly[0].x;
    const dz = poly[1].z - poly[0].z;
    const L = Math.hypot(dx, dz) || 1;
    let nx = -dz / L;
    let nz = dx / L;
    const m = { x: (poly[0].x + poly[1].x) / 2, y: (poly[0].z + poly[1].z) / 2 };
    const inward = roof.contour ? pointInPolygon({ x: m.x + nx * 0.02, y: m.y + nz * 0.02 }, roofOutline({ ...roof, overhang: 0 })) : nx * (roof.x - poly[0].x) + nz * (roof.y - poly[0].z) >= 0;
    if (!inward) {
      nx = -nx;
      nz = -nz;
    }
    walls.push(prism3D(poly, { x: nx * GABLE_T, y: 0, z: nz * GABLE_T }));
    if (!fine) continue;
    // планка под скатом закрывает стык фронтона с подшивкой
    for (let i = 1; i < src.length; i++) {
      const a = src[i];
      const b = src[(i + 1) % src.length];
      if (Math.hypot(b.x - a.x, b.z - a.z) > 0.1) soffit.push(bar(a, b, { x: -nx, z: -nz }, [[-0.02, -0.03], [0.02, -0.03], [0.02, 0.045], [-0.02, 0.045]]));
    }
  }
  add(soffit, mat(eaveColor || soffitColor(color), { roughness: 0.75, map: fine ? 'soffit' : null }), { uv: true });
  const face = facadeLook(project, roof.levelId);
  add(walls, mat(face.color, { map: face.tex || undefined }), { uv: true, edges: true, lift: ROOF_LIFT, skipY: H - ROOF_LIFT }); // на стыке со стеной линии нет

  // коньки и рёбра: планка по стыку скатов (у перелома ломаной крыши стык без планки)
  if (!flat) {
    const rp = roofPlanes(roof, H);
    const folded = cover === 'seam' || cover === 'profsheet' || cover === 'plain';
    for (const [a, b] of geo.plan.lines.flatMap((l) => cutLine(l, upper))) {
      const ha = roofHeightAt(rp, a);
      const hb = roofHeightAt(rp, b);
      if (!Number.isFinite(ha) || !Number.isFinite(hb)) continue;
      // стык выпуклый (конёк, ребро), если кровля по обе стороны от него ниже
      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2;
      const L = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      const n = { x: -(b.y - a.y) / L, z: (b.x - a.x) / L };
      const mid = (ha + hb) / 2;
      const drop = (s) => (mid - roofHeightAt(rp, { x: mx + n.x * s, y: my + n.z * s })) / 0.3; // уклон в сторону s
      const dp = drop(0.3);
      const dm = drop(-0.3);
      if (!((dp + dm) * 0.15 > 0.02)) continue;
      const A = { x: a.x, y: ha, z: a.y };
      const B = { x: b.x, y: hb, z: b.y };
      // ребро вальмы не доходит до угла карниза — там желоба
      const cut = Math.min(0.2, 0.05 / L);
      if (hb < ha - 0.02) for (const k of ['x', 'y', 'z']) B[k] += (A[k] - B[k]) * cut;
      if (ha < hb - 0.02) for (const k of ['x', 'y', 'z']) A[k] += (B[k] - A[k]) * cut;
      if (fine && Number.isFinite(dp) && Number.isFinite(dm)) {
        // крылья планки лежат на скатах (под ними — щель вентиляции), сверху — гнутый верх или валик
        const w = 0.14;
        const up = folded ? 0.06 : 0.03;
        for (const [s, d] of [[1, dp], [-1, dm]]) trims.push(bar(A, B, n, [[0, up], [s * w, up - 0.012 - w * d], [s * w, up - 0.026 - w * d], [0, up - 0.014]]));
      }
      if (!folded || !fine) trims.push(rod({ ...A, y: A.y + 0.015 }, { ...B, y: B.y + 0.015 }, 0.06, 10));
    }
  }
  add(trims, mat(roofTrimColor(roof), { roughness: 0.55, metalness: 0.1 }));
  if (eaveColor) add(fascia, mat(eaveColor, { roughness: 0.8 }));

  const gut = buildGutters(project, roof, eaveColor ? mat(shade(eaveColor, 0.9), { roughness: 0.6 }) : mat(shade(color, 0.6), { roughness: 0.5, metalness: 0.3 }), fine);
  if (gut) group.add(gut);
  group.position.y = ROOF_LIFT;
  group.userData.ref = ref;
  return group;
}

/** Скат без того, что закрыто верхним этажом: плоские 3D-многоугольники. */
function cutRoof(poly, holes) {
  if (!holes.length) return [poly];
  const flat = poly.map((p) => ({ x: p.x, y: p.z }));
  let parts = [flat];
  for (const hole of holes) parts = parts.flatMap((p) => subtractConvex(p, hole));
  if (parts.length === 1 && parts[0] === flat) return [poly];
  // высота — по плоскости ската
  const [a, b, c] = [poly[0], ...farthest(poly)];
  const n = { x: (b.y - a.y) * (c.z - a.z) - (b.z - a.z) * (c.y - a.y), y: (b.z - a.z) * (c.x - a.x) - (b.x - a.x) * (c.z - a.z), z: (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x) };
  return parts.map((part) => part.map((p) => ({ x: p.x, z: p.y, y: a.y - (n.x * (p.x - a.x) + n.z * (p.y - a.z)) / n.y })));
}

/** Две вершины, с которыми первая образует самый большой треугольник: плоскость считается точнее. */
function farthest(poly) {
  let best = null;
  for (let i = 1; i < poly.length - 1; i++) {
    for (let j = i + 1; j < poly.length; j++) {
      const s = Math.abs((poly[i].x - poly[0].x) * (poly[j].z - poly[0].z) - (poly[i].z - poly[0].z) * (poly[j].x - poly[0].x));
      if (!best || s > best.s) best = { s, pair: [poly[i], poly[j]] };
    }
  }
  return best.pair;
}

/** Кромка ската (3D) без закрытых отрезков. */
function cutEdge(a, b, holes) {
  if (!holes.length) return [[a, b]];
  const L = Math.hypot(b.x - a.x, b.z - a.z) || 1;
  const up = (p) => ({ x: p.x, y: a.y + ((b.y - a.y) * Math.hypot(p.x - a.x, p.y - a.z)) / L, z: p.y });
  return cutLine([{ x: a.x, y: a.z }, { x: b.x, y: b.z }], holes).map(([p, q]) => [up(p), up(q)]);
}

/** Конёк или ребро без отрезков внутри верхнего этажа. */
function cutLine([a, b], holes) {
  if (!holes.length) return [[a, b]];
  const n = Math.max(2, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 0.05));
  const P = (i) => ({ x: a.x + ((b.x - a.x) * i) / n, y: a.y + ((b.y - a.y) * i) / n });
  const out = [];
  let from = null;
  for (let i = 0; i <= n; i++) {
    const free = !holes.some((h) => pointInPolygon(P(i), h));
    if (free && from === null) from = i;
    if ((!free || i === n) && from !== null) {
      const to = free ? i : i - 1;
      if (to > from) out.push([P(from), P(to)]);
      from = null;
    }
  }
  return out;
}

/** Плоская крыша: фасад без перерыва доходит до верха парапета, кровля внутри, по краям — отливы. */
function flatRoof({ yards, holes: lights, geo, H, roof, walls, trims, add, surfMat, uv }) {
  const outer = geo.plan.outline;
  const holes = [...lights, ...yards];
  const ring = (d) => insetPolygon(outer, outer.map(() => d));
  const top = H + geo.surfaces[0].thickness;
  const y0 = H - ROOF_LIFT; // вплотную к стене: группа крыши приподнята
  const hasParapet = roof.parapet > 0.02;
  if (hasParapet) {
    const crown = top + roof.parapet;
    walls.push(extrudePolygon(outer, y0, crown, [ring(PARAPET_T)]), extrudePolygon(ring(PARAPET_T), y0, top - 0.012, holes));
    // крышка парапета с загнутыми вниз кромками
    trims.push(extrudePolygon(ring(-0.03), crown - 0.002, crown + 0.022, [ring(PARAPET_T + 0.03)]));
    trims.push(extrudePolygon(ring(-0.03), crown - 0.055, crown, [ring(-0.02)]), extrudePolygon(ring(PARAPET_T + 0.02), crown - 0.055, crown, [ring(PARAPET_T + 0.03)]));
  } else {
    walls.push(extrudePolygon(outer, y0, top - 0.012, holes));
    // без парапета — капельник по краю кровли
    trims.push(extrudePolygon(ring(-0.015), top - 0.09, top + 0.012, [ring(0.1)]));
  }
  // край двора — такой же парапет или капельник, лицом во двор
  for (const y of yards) {
    const off = (d) => insetPolygon(y, y.map(() => -d));
    if (hasParapet) {
      const crown = top + roof.parapet;
      walls.push(extrudePolygon(off(PARAPET_T), top - 0.012, crown, [y]));
      trims.push(extrudePolygon(off(PARAPET_T + 0.03), crown - 0.002, crown + 0.022, [off(-0.03)]));
    } else trims.push(extrudePolygon(off(0.1), top - 0.09, top + 0.012, [off(-0.015)]));
  }
  // тонкий капельник по низу свеса: вода не затекает на стену
  trims.push(extrudePolygon(ring(-0.012), y0 - 0.006, y0 + 0.028, [ring(0.03)]));
  // край покрытия у светового фонаря — на 6 мм дальше края плиты: иначе их торцы мерцают
  const seen = holes.map((h) => insetPolygon(h, h.map(() => -0.006)));
  add([extrudePolygon(ring(hasParapet ? PARAPET_T - 0.01 : 0.05), top - 0.02, top, seen)], surfMat, { uv });
}

/** Лист по плоскому многоугольнику, сдвинутый по высоте на dy. */
function sheet(poly, dy) {
  const pos = [];
  const v = (p) => [p.x, p.y + dy, p.z];
  for (let i = 1; i < poly.length - 1; i++) {
    const [a, b, c] = [poly[0], poly[i], poly[i + 1]];
    // верх смотрит вверх, подшивка — вниз
    const up = (b.z - a.z) * (c.x - a.x) - (b.x - a.x) * (c.z - a.z) > 0;
    if (up === (dy >= 0)) pos.push(...v(a), ...v(b), ...v(c));
    else pos.push(...v(a), ...v(c), ...v(b));
  }
  return toGeometry(pos);
}

/**
 * Тело между двумя одинаковыми сечениями A и B (выпуклые 3D-многоугольники с равным числом
 * вершин): планка, отлив, пояс — в том числе со скошенными «на ус» торцами.
 */
export function loft(A, B) {
  const n = A.length;
  const all = [...A, ...B];
  const c = all.reduce((s, p) => ({ x: s.x + p.x / (2 * n), y: s.y + p.y / (2 * n), z: s.z + p.z / (2 * n) }), { x: 0, y: 0, z: 0 });
  const pos = [];
  const tri = (p, q, r) => {
    const ux = q.x - p.x, uy = q.y - p.y, uz = q.z - p.z;
    const vx = r.x - p.x, vy = r.y - p.y, vz = r.z - p.z;
    const out = (uy * vz - uz * vy) * ((p.x + q.x + r.x) / 3 - c.x) + (uz * vx - ux * vz) * ((p.y + q.y + r.y) / 3 - c.y) + (ux * vy - uy * vx) * ((p.z + q.z + r.z) / 3 - c.z);
    for (const t of out < 0 ? [p, r, q] : [p, q, r]) pos.push(t.x, t.y, t.z);
  };
  for (let i = 1; i < n - 1; i++) {
    tri(A[0], A[i], A[i + 1]);
    tri(B[0], B[i], B[i + 1]);
  }
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    tri(A[i], A[j], B[j]);
    tri(A[i], B[j], B[i]);
  }
  return toGeometry(pos);
}

/**
 * Планка от a до b: section — выпуклое сечение [[от линии наружу, вверх], …].
 * @param outA, outB — горизонтальные векторы «наружу» у концов (разные — скос «на ус»)
 */
export function bar(a, b, outA, section, outB = outA) {
  const at = (p, o) => section.map(([u, v]) => ({ x: p.x + o.x * u, y: p.y + v, z: p.z + o.z * u }));
  return loft(at(a, outA), at(b, outB));
}

/** Горизонтальная нормаль отрезка, смотрящая от середины крыши наружу. */
function outward(a, b, roof) {
  const L = Math.hypot(b.x - a.x, b.z - a.z) || 1;
  let n = { x: -(b.z - a.z) / L, z: (b.x - a.x) / L };
  const m = { x: (a.x + b.x) / 2, y: (a.z + b.z) / 2 };
  const inside = roof.contour ? pointInPolygon({ x: m.x + n.x * 0.02, y: m.y + n.z * 0.02 }, roofOutline(roof)) : n.x * (m.x - roof.x) + n.z * (m.y - roof.y) < 0;
  if (inside) n = { x: -n.x, z: -n.z };
  return n;
}

/** Край ската: лобовая доска, а на торце (наклонном) ещё и отгиб поверх кровли. */
function edgeTrim(a, b, roof) {
  const L = Math.hypot(b.x - a.x, b.z - a.z);
  if (L < 0.05) return [];
  const n = outward(a, b, roof);
  const sec = [[-0.02, -ROOF_T - 0.012], [0.012, -ROOF_T - 0.012], [0.012, 0.003], [-0.02, 0.003]];
  if (Math.abs(a.y - b.y) < 1e-3) {
    // карнизная доска чуть длиннее — закрывает торцы боковых на углах
    const e = { x: ((b.x - a.x) / L) * 0.012, z: ((b.z - a.z) / L) * 0.012 };
    return [bar({ ...a, x: a.x - e.x, z: a.z - e.z }, { ...b, x: b.x + e.x, z: b.z + e.z }, n, sec)];
  }
  return [bar(a, b, n, sec), bar(a, b, n, [[-0.1, -0.004], [0.012, -0.004], [0.012, 0.018], [-0.1, 0.012]])];
}

/** Стоячие фальцы: тонкие рёбра вверх по скату через равный шаг. */
function seamRibs(poly) {
  // оси ската: t — вдоль карниза (горизонталь), s — вверх по скату
  const o = poly[0];
  const u = new THREE.Vector3().subVectors(poly[1], o);
  const n = new THREE.Vector3().subVectors(poly[2], o).cross(u).normalize();
  if (n.y < 0) n.negate();
  if (n.y > 0.9999) return [];
  const t = new THREE.Vector3(0, 1, 0).cross(n).normalize();
  const s = new THREE.Vector3().crossVectors(n, t);
  if (s.y < 0) s.negate();
  const pts = poly.map((p) => {
    const v = new THREE.Vector3(p.x - o.x, p.y - o.y, p.z - o.z);
    return [v.dot(t), v.dot(s)];
  });
  const min = Math.min(...pts.map((p) => p[0]));
  const max = Math.max(...pts.map((p) => p[0]));
  const count = Math.max(2, Math.round((max - min) / SEAM_STEP));
  const out = [];
  for (let k = 1; k < count; k++) {
    const x = min + ((max - min) * k) / count;
    // где линия шва пересекает край ската
    const ys = [];
    pts.forEach((p, i) => {
      const q = pts[(i + 1) % pts.length];
      if (p[0] > x !== q[0] > x) ys.push(p[1] + ((q[1] - p[1]) * (x - p[0])) / (q[0] - p[0]));
    });
    if (ys.length < 2) continue;
    const y0 = Math.min(...ys) + 0.015;
    const y1 = Math.max(...ys) - 0.1; // верх шва — под коньковой планкой
    if (y1 - y0 < 0.1) continue;
    const at = (dx, y, h) => ({ x: o.x + t.x * (x + dx) + s.x * y + n.x * h, y: o.y + t.y * (x + dx) + s.y * y + n.y * h, z: o.z + t.z * (x + dx) + s.z * y + n.z * h });
    const cut = (y) => [at(-0.009, y, -0.004), at(0.009, y, -0.004), at(0.007, y, 0.027), at(-0.007, y, 0.027)];
    out.push(loft(cut(y0), cut(y1)));
  }
  return out;
}

/** Круглый пруток между двумя точками (водосточная труба, колено). */
export function rod(p, q, r, seg = 10) {
  const v = new THREE.Vector3(q.x - p.x, q.y - p.y, q.z - p.z);
  const L = v.length();
  if (L < 1e-3) return null;
  const g = new THREE.CylinderGeometry(r, r, L, seg);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.normalize()));
  g.translate((p.x + q.x) / 2, (p.y + q.y) / 2, (p.z + q.z) / 2);
  return g;
}

/**
 * Желоб: открытая сверху половина трубы вдоль карниза a → b; ось — в GUTTER_OUT от кромки.
 * joinA / joinB — на этом конце угол: желоба соседних карнизов сходятся «на ус»; число — тангенс
 * половины поворота (у прямого угла 1, у гранёной крыши меньше), 0 — желоб здесь кончается.
 */
function trough(a, b, n, fine, joinA, joinB) {
  const L = Math.hypot(b.x - a.x, b.z - a.z);
  if (L < 1e-3) return [];
  const t = { x: (b.x - a.x) / L, z: (b.z - a.z) / L };
  const y = a.y - 0.02;
  const N = 10;
  const pos = [];
  const nor = [];
  const pt = (end, k) => {
    const ang = Math.PI + (Math.PI * k) / N;
    const u = GUTTER_OUT + Math.cos(ang) * GUTTER_R;
    const [p, s] = end ? [b, u * joinB] : [a, -u * joinA];
    pos.push(p.x + n.x * u + t.x * s, y + Math.sin(ang) * GUTTER_R, p.z + n.z * u + t.z * s);
    nor.push(n.x * Math.cos(ang), Math.sin(ang), n.z * Math.cos(ang));
  };
  for (let k = 0; k < N; k++) for (const [end, q] of [[0, k], [1, k], [1, k + 1], [0, k], [1, k + 1], [0, k + 1]]) pt(end, q);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  const parts = [g];
  if (!fine) return parts;
  // торцы — там, где желоб кончается, и валик по наружному краю
  const lip = GUTTER_OUT + GUTTER_R;
  for (const [p, join, s] of [[a, joinA, -1], [b, joinB, 1]]) {
    if (join) continue;
    const cap = new THREE.CircleGeometry(GUTTER_R, 8, Math.PI, Math.PI).rotateY(-Math.atan2(n.z, n.x));
    parts.push(cap.translate(p.x + n.x * GUTTER_OUT - t.x * s * 0.002, y, p.z + n.z * GUTTER_OUT - t.z * s * 0.002));
  }
  const edge = (p, join, s) => ({ x: p.x + n.x * lip + t.x * s * lip * join, y, z: p.z + n.z * lip + t.z * s * lip * join });
  parts.push(rod(edge(a, joinA, -1), edge(b, joinB, 1), 0.008, 5));
  // крюки держат желоб через 70 см
  const count = Math.max(1, Math.round(L / 0.7));
  for (let k = 0; k <= count; k++) {
    const s = Math.min(L - 0.06, Math.max(0.06, (L * k) / count));
    const at = (d) => ({ x: a.x + t.x * (s + d), y, z: a.z + t.z * (s + d) });
    parts.push(bar(at(-0.011), at(0.011), n, [[0, 0.001], [lip + 0.012, 0.001], [lip + 0.012, 0.007], [0, 0.007]]));
  }
  return parts;
}

/** Водостоки крыши: желоба с крюками, воронки, трубы с хомутами — темнее кровли, чтобы читались на фасаде. */
function buildGutters(project, roof, material, fine) {
  const { gutters, pipes } = roofGutters(project, roof);
  if (!gutters.length) return null;
  const parts = [];
  // угол, где сходятся желоба двух карнизов
  const joined = (p, own) => {
    const near = (q) => Math.hypot(q.x - p.x, q.z - p.z) < 0.02 && Math.abs(q.y - p.y) < 0.02;
    const next = gutters.find((g) => g !== own && g.some(near));
    if (!next) return 0;
    if (!roof.contour) return 1;
    const far = (g) => (near(g[0]) ? g[1] : g[0]);
    const [u, v] = [far(own), far(next)].map((q) => ({ x: q.x - p.x, y: q.z - p.z }));
    const c = -(u.x * v.x + u.y * v.y) / (Math.hypot(u.x, u.y) * Math.hypot(v.x, v.y) || 1);
    return Math.sqrt(Math.max(0, 1 - c) / Math.max(0.05, 1 + c));
  };
  for (const g of gutters) parts.push(...trough(g[0], g[1], outward(g[0], g[1], roof), fine, joined(g[0], g), joined(g[1], g)));
  for (const p of pipes) {
    // от стены наружу: туда смотрит отвод внизу и сдвинут желоб
    const dx = p.from.x - p.top.x;
    const dz = p.from.z - p.top.z;
    const d = Math.hypot(dx, dz);
    const n = d > 0.05 ? { x: dx / d, z: dz / d } : outwardAt(gutters, p.from, roof);
    const out = (q, k) => ({ x: q.x + n.x * k, y: q.y, z: q.z + n.z * k });
    const from = out(p.from, GUTTER_OUT);
    from.y -= 0.02;
    // без свеса труба идёт прямо под желобом, а не по самой стене
    const gap = d > 0.05 ? 0 : GUTTER_OUT;
    const top = out(p.top, gap);
    if (gap) top.y = from.y - 0.1;
    const bottom = out(p.bottom, gap);
    if (fine) {
      // воронка под желобом
      const cone = new THREE.CylinderGeometry(GUTTER_R * 0.95, PIPE_R + 0.004, 0.1, 12, 1, true);
      cone.translate(from.x, from.y - 0.02, from.z);
      parts.push(cone);
      from.y -= 0.07;
    }
    parts.push(rod(from, top, PIPE_R), rod(top, bottom, PIPE_R));
    // отвод внизу — от стены
    parts.push(rod(bottom, { ...out(bottom, 0.18), y: bottom.y - 0.12 }, PIPE_R));
    if (!fine) continue;
    for (const q of [from, top, bottom]) parts.push(new THREE.SphereGeometry(PIPE_R * 1.03, 10, 6).translate(q.x, q.y, q.z));
    // хомуты: кольцо и упор в стену
    const run = top.y - bottom.y;
    const count = Math.max(2, Math.ceil(run / 1.8));
    for (let k = 0; k < count; k++) {
      const y = top.y - 0.15 - ((run - 0.35) * k) / (count - 1);
      const side = (e) => ({ x: top.x - n.z * e, y, z: top.z + n.x * e });
      parts.push(new THREE.CylinderGeometry(PIPE_R + 0.006, PIPE_R + 0.006, 0.03, 12).translate(top.x, y, top.z));
      parts.push(bar(side(-0.01), side(0.01), n, [[-0.095, -0.01], [0, -0.01], [0, 0.01], [-0.095, 0.01]]));
    }
  }
  const geo = mergeGeometries(parts.filter(Boolean).map((g) => (g.index ? g.toNonIndexed() : g)));
  if (!geo) return null;
  return mesh(geo, material, { kind: 'roof', id: roof.id });
}

/** Наружу от того желоба, на котором стоит труба (у крыши без свеса труба прямо под ним). */
function outwardAt(gutters, p, roof) {
  let best = null;
  let bd = Infinity;
  for (const [a, b] of gutters) {
    const d = distToPolygonEdges({ x: p.x, y: p.z }, [{ x: a.x, y: a.z }, { x: b.x, y: b.z }], false);
    if (d < bd) [bd, best] = [d, [a, b]];
  }
  return outward(best[0], best[1], roof);
}
