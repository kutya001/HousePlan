/** Земля, газон участка, зоны ландшафта; забор — в buildFence.js. */
import * as THREE from 'three';
import { extrudePolygon, mergeGeometries, mesh, box, planarUV } from '../meshUtils.js';
import { mat, TEX } from '../materials.js';
import { ZONE_TEXTURE } from '../textures.js';
import { COLORS, ZONE_MATERIALS } from '../../model/defaults.js';
import { bboxOf, dist, pointInPolygon, polygonsOverlap, subtractPolygons, segmentIntersect, insetPolygon } from '../../core/geometry.js';
import { excavationPits } from '../../geometry/excavation.js';
import { cellarEntries, RAIL_H, PIT_CURB } from '../../geometry/cellarEntry.js';
import { buildFence } from './buildFence.js';
import { terrainOf } from '../../geometry/terrain.js';
import { drapeGeometry } from '../terrainDrape.js';

export function buildSite(project) {
  const group = new THREE.Group();
  group.name = 'site';
  const b = project.site.boundary;
  const bb = bboxOf(b);
  const size = Math.max(160, Math.max(bb.w, bb.h) * 4);

  // над подвалом в земле вырезан котлован — его видно при разрезе по этажу
  const pitList = excavationPits(project);
  // котлован под домом вырезаем чуть шире наружных стен подвала: иначе срез газона и
  // откосы лежат в одной плоскости со стенами и в разрезе «мерцают» (z-fighting)
  const pits = pitList.map((p) => (p.kind === 'house' ? padPolygon(p.poly, PIT_PAD) : p.poly));
  // покрытия участка у котлована — ещё на 4 мм дальше: срезы газона и дорожки иначе
  // в одной плоскости и тоже «мерцают» (у приямков края прячутся в подпорных стенках)
  const zonePits = pitList.map((p) => (p.kind === 'house' ? padPolygon(p.poly, PIT_PAD + 0.004) : p.poly));
  const cx = (bb.minX + bb.maxX) / 2;
  const cy = (bb.minY + bb.maxY) / 2;
  const half = size / 2;
  // рельеф по отметкам высот: плоские слои мельчатся и ложатся на землю
  const terrain = terrainOf(project);
  // шаг сетки: 1 м на участке и рядом, дальше крупнее — там земля почти ровная и в дымке
  const fine = (x, z) => {
    const out = Math.hypot(Math.max(bb.minX - x, 0, x - bb.maxX), Math.max(bb.minY - z, 0, z - bb.maxY));
    return out < 4 ? 1 : Math.min(12, 1 + (out - 4) * 0.4);
  };
  const drape = (geo, limit = fine) => (terrain && geo ? drapeGeometry(geo, terrain.at, limit) : geo);
  const square = [
    { x: cx - half, y: cy - half },
    { x: cx + half, y: cy - half },
    { x: cx + half, y: cy + half },
    { x: cx - half, y: cy + half },
  ];
  // земля за участком — луговая трава, чуть суше и темнее газона; дальше тает в дымке
  // на рельефе луг под участком не нужен (его закрывает газон) — вырезаем, чтобы не мельчить зря
  let ground = groundLayer(square, -0.03, -0.01, terrain ? [b, ...pits] : pits);
  if (ground && TEX.on) ground = planarUV(ground);
  ground = drape(ground);
  if (ground) group.add(mesh(ground, mat('#94a873', { roughness: 1, map: 'grass' }), null, { cast: false }));
  buildPitSoil(pitList, group);

  let lawn = groundLayer(b, -0.01, 0.01, pits);
  if (lawn && TEX.on) lawn = planarUV(lawn);
  lawn = drape(lawn);
  if (lawn) group.add(mesh(lawn, mat(COLORS.lawn, { roughness: 1, map: 'grass' }), { kind: 'site', id: 'site' }, { cast: false }));

  for (const z of project.zones) {
    const m = ZONE_MATERIALS[z.material] || ZONE_MATERIALS.lawn;
    const top = z.material === 'water' ? 0.015 : z.material === 'deck' ? 0.12 : 0.03;
    // ямы вырезаем и из дорожек, террас, грядок: покрытие не висит над подвалом и ступенями приямка
    let geo = groundLayer(z.points, 0, top, zonePits);
    if (!geo) continue;
    if (TEX.on && ZONE_TEXTURE[z.material]) geo = planarUV(geo);
    geo = drape(geo);
    const material = z.material === 'water' ? mat(m.color, { roughness: 0.1, metalness: 0.1 }) : mat(m.color, { roughness: 0.95, map: ZONE_TEXTURE[z.material] });
    group.add(mesh(geo, material, { kind: 'zone', id: z.id }, { cast: false }));
  }

  buildCellarEntries(project, group);

  const fence = buildFence(project);
  if (terrain) {
    fence.traverse((m) => {
      if (m.isMesh) m.geometry = drape(m.geometry, () => 1);
    });
  }
  group.add(fence);
  return group;
}

/** Яма целиком внутри контура и не задевает его край. */
function contains(outer, inner) {
  if (!inner.every((p) => pointInPolygon(p, outer))) return false;
  for (let i = 0; i < inner.length; i++) {
    for (let j = 0; j < outer.length; j++) {
      if (segmentIntersect(inner[i], inner[(i + 1) % inner.length], outer[j], outer[(j + 1) % outer.length], 1e-9)) return false;
    }
  }
  return true;
}

/**
 * Плоский слой земли (газон, дорожка) с вырезами под ямы.
 * Обычный случай — ямы целиком внутри и не задевают друг друга: отверстия в одном
 * многоугольнике. Иначе (ямы пересекаются или выходят за край) — вычитание по кускам.
 */
export function groundLayer(poly, y0, y1, pits) {
  const hit = pits.filter((h) => h.length >= 3 && polygonsOverlap(h, poly));
  if (!hit.length) return extrudePolygon(poly, y0, y1);
  const apart = hit.every((h, i) => contains(poly, h) && hit.every((g, j) => j <= i || !polygonsOverlap(h, g)));
  if (apart) return extrudePolygon(poly, y0, y1, hit);
  return mergeGeometries(subtractPolygons(poly, hit).map((p) => extrudePolygon(p, y0, y1)).filter(Boolean));
}

const SOIL = '#8a7560';

/** Зазор между стенами подвала и грунтом котлована (м) — против мерцания совпадающих граней. */
export const PIT_PAD = 0.012;

/** Многоугольник, расширенный наружу на d (рёбра сдвигаются параллельно). */
export function padPolygon(poly, d) {
  return insetPolygon(poly, poly.map(() => -d));
}

/**
 * Грунт котлована: дно и откосы. Нужны, пока подвал не достроен (стены не замкнуты,
 * пола нет) — иначе сквозь яму видно пустоту. Откос не ставим там, где к яме
 * примыкает другая (приямок входа, соседняя часть подвала).
 */
function buildPitSoil(pitList, group) {
  const parts = [];
  const house = pitList.filter((p) => p.kind === 'house');
  for (const pit of house) {
    const bottom = pit.floor - 0.5;
    parts.push(extrudePolygon(pit.poly, bottom, pit.floor - 0.36));
    const others = pitList.filter((q) => q !== pit).map((q) => q.poly);
    const n = pit.poly.length;
    const ccw = signedArea(pit.poly) > 0;
    for (let i = 0; i < n; i++) {
      const a = pit.poly[i];
      const c = pit.poly[(i + 1) % n];
      const L = dist(a, c);
      if (L < 0.02) continue;
      const k = Math.max(1, Math.ceil(L / 0.6));
      // наружная нормаль ребра
      const nx = ((c.y - a.y) / L) * (ccw ? 1 : -1);
      const ny = (-(c.x - a.x) / L) * (ccw ? 1 : -1);
      for (let s = 0; s < k; s++) {
        const p = { x: a.x + ((c.x - a.x) * s) / k, y: a.y + ((c.y - a.y) * s) / k };
        const q = { x: a.x + ((c.x - a.x) * (s + 1)) / k, y: a.y + ((c.y - a.y) * (s + 1)) / k };
        // откос — в зазоре между стеной и срезом газона (не в плоскости ни того, ни другого)
        const o0 = PIT_PAD / 2;
        const o1 = PIT_PAD / 2 + 0.06;
        const quad = [{ x: p.x + nx * o0, y: p.y + ny * o0 }, { x: q.x + nx * o0, y: q.y + ny * o0 }, { x: q.x + nx * o1, y: q.y + ny * o1 }, { x: p.x + nx * o1, y: p.y + ny * o1 }];
        // там, где примыкает приямок или другая яма, откос вырезаем точно по её контуру:
        // раньше кусок длиной до 0,6 м мог торчать в приямок у двери
        const hit = others.filter((o) => polygonsOverlap(o, quad));
        const pieces = hit.length ? subtractPolygons(quad, hit) : [quad];
        for (const piece of pieces) if (piece.length >= 3) parts.push(extrudePolygon(piece, bottom, -0.012));
      }
    }
  }
  const geo = mergeGeometries(parts.filter(Boolean));
  if (geo) group.add(mesh(geo, mat(SOIL, { roughness: 1 }), null, { cast: false }));
}

function signedArea(poly) {
  let s = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    s += a.x * b.y - b.x * a.y;
  }
  return s / 2;
}

/** Приямки входов в подвал: площадка, ступени, подпорные стенки и ограждение. */
function buildCellarEntries(project, group) {
  const steps = [];
  const walls = [];
  const rails = [];
  for (const e of cellarEntries(project)) {
    steps.push(extrudePolygon(e.landing.poly, e.base - 0.12, e.base));
    for (const st of e.steps) steps.push(extrudePolygon(st.poly, e.base - 0.12, st.top));
    for (const w of e.walls) {
      walls.push(extrudePolygon(w.poly, w.y0, w.y1));
      if (w.rail) rails.push(...railing(w.rail[0], w.rail[1]));
    }
  }
  const sg = mergeGeometries(steps.filter(Boolean));
  if (sg) {
    const m = mesh(sg, mat('#b7b1a7', { roughness: 0.9 }));
    m.userData.edges = true;
    group.add(m);
  }
  const wg = mergeGeometries(walls.filter(Boolean));
  if (wg) {
    const m = mesh(wg, mat(COLORS.plinth, { roughness: 0.95 }));
    m.userData.edges = true;
    group.add(m);
  }
  const rg = mergeGeometries(rails);
  if (rg) group.add(mesh(rg, mat('#3d4146', { roughness: 0.4, metalness: 0.5 })));
}

/** Ограждение: стойки и поручень вдоль отрезка ab на бортике. */
function railing(a, b) {
  const L = dist(a, b);
  if (L < 0.2) return [];
  const out = [];
  const n = Math.max(1, Math.round(L / 1.2));
  for (let k = 0; k <= n; k++) {
    const t = k / n;
    out.push(box(0.04, RAIL_H - PIT_CURB, 0.04, a.x + (b.x - a.x) * t, PIT_CURB, a.y + (b.y - a.y) * t));
  }
  const ang = Math.atan2(b.y - a.y, b.x - a.x);
  for (const y of [RAIL_H - 0.04, (RAIL_H + PIT_CURB) / 2]) {
    const r = box(L + 0.04, 0.04, 0.04, 0, 0, 0);
    r.rotateY(-ang);
    r.translate((a.x + b.x) / 2, y, (a.y + b.y) / 2);
    out.push(r);
  }
  return out;
}
