/**
 * Стены этажа в 3D: куски между проёмами, перемычки, крыльцо.
 * В мансарде стены срезаются скатами крыши — фронтоны и «колено» получаются сами.
 * Наружные стены подвала — бетонные, как цоколь. Наклонные стены — geometry/lean.js.
 */
import * as THREE from 'three';
import { computeWallGeometry, wallPieces3D, pointOnWall } from '../../geometry/wallGeometry.js';
import { coveringPlanes, splitByLowestPlane, planeAt } from '../../geometry/roofClip.js';
import { porchSteps } from '../../geometry/porch.js';
import { polygonCentroid } from '../../core/geometry.js';
import { wallHeight, getLevel, isAttic, isBasement, levelTop, levelWallHeight, repeatOf } from '../../model/project.js';
import { COLORS } from '../../model/defaults.js';
import { extrudePolygon, prismVarTop, mergeGeometries, mesh, planarUV } from '../meshUtils.js';
import { glassMat, mat, TEX } from '../materials.js';
import { buildOpening } from './buildOpenings.js';
import { splitWallFaces } from './wallFaces.js';
import { wallSides } from '../../geometry/wallSides.js';
import { WALL_TYPES, wallType, wallSideFinish } from '../../model/wallTypes.js';
import { curtainFrame } from './curtainWall.js';
import { foundationOf } from '../../model/foundation.js';
import { levelLean } from '../../geometry/lean.js';
import { moveGeometry, skewed, solidsGeometry } from '../leanMesh.js';

/** Концы стены, где её продолжает другая по прямой: вертикальной линии на фасаде там быть не должно. */
function straightJoints(g, walls) {
  const w = g.wall;
  const L = Math.hypot(w.x2 - w.x1, w.y2 - w.y1) || 1;
  const ux = (w.x2 - w.x1) / L;
  const uy = (w.y2 - w.y1) / L;
  return [{ x: w.x1, y: w.y1 }, { x: w.x2, y: w.y2 }]
    .filter((p) =>
      walls.some((o) => {
        if (o === w || Math.abs(o.thickness - w.thickness) > 0.02) return false;
        const M = Math.hypot(o.x2 - o.x1, o.y2 - o.y1) || 1;
        if (Math.abs(((o.x2 - o.x1) * uy - (o.y2 - o.y1) * ux) / M) > 0.02) return false;
        return Math.min(Math.hypot(o.x1 - p.x, o.y1 - p.y), Math.hypot(o.x2 - p.x, o.y2 - p.y)) < 0.05;
      }),
    )
    .map((p) => ({ ...p, r: w.thickness / 2 + 0.03 }));
}

/** Точки, где стену мансарды делит конёк: куски — одна плоскость, вертикальной линии между ними нет. */
function ridgeCuts(g, planes, top) {
  if (!planes.length) return [];
  return splitByLowestPlane(g.poly, top, planes)
    .flatMap((pt) => pt.poly)
    .filter((p) => g.poly.every((q) => Math.hypot(p.x - q.x, p.y - q.y) > 0.02))
    .map((p) => ({ x: p.x, y: p.y, r: 0.015 }));
}

/**
 * @param opts { porch — крыльцо у наружных дверей (первый надземный этаж);
 *   part(ключ, build) — взять готовые сетки стены или проёма, если они не менялись (PartCache) }
 * Цоколь и фундамент под стенами — в buildFoundation.js.
 */
export function buildWalls(project, levelId, base, opts) {
  const steps = wallSteps(project, levelId, base, opts);
  for (;;) {
    const s = steps.next();
    if (s.done) return s.value;
  }
}

/** То же по одной стене: на большом этаже их сотни. */
export function* wallSteps(project, levelId, base, { porch = false, part = (key, build) => build() } = {}) {
  const group = new THREE.Group();
  const level = getLevel(project, levelId);
  const walls = project.walls.filter((w) => w.levelId === levelId);
  const geoms = computeWallGeometry(walls);
  const byWall = new Map();
  for (const o of project.openings) {
    if (!byWall.has(o.wallId)) byWall.set(o.wallId, []);
    byWall.get(o.wallId).push(o);
  }
  // мансарда: скаты крыш этого этажа срезают стены
  const roofs = isAttic(level) ? project.roofs.filter((r) => r.levelId === levelId) : [];
  const roofBase = roofs.length ? levelTop(project, levelId) : 0;
  const piece = (poly, y0, y1) => {
    if (!roofs.length) return extrudePolygon(poly, y0, y1);
    const planes = coveringPlanes(roofs, roofBase, polygonCentroid(poly));
    if (!planes.length) return extrudePolygon(poly, y0, y1);
    const parts = splitByLowestPlane(poly, y1, planes)
      .filter((pt) => pt.poly.some((p) => planeAt(pt.plane, p) > y0 + 0.02))
      .map((pt) => prismVarTop(pt.poly, y0, (p) => planeAt(pt.plane, p)));
    return mergeGeometries(parts);
  };

  const lean = levelLean(project, levelId);
  const sides = wallSides(project, levelId, geoms);
  const underground = isBasement(level);
  // стены подвала снаружи отделаны как цоколь
  const fnd = foundationOf(project);
  const ctx = { facade: project.facade || 'plaster', facadeColor: COLORS.facade, interiorColor: COLORS.interior, plinthColor: fnd.color, plinthFinish: fnd.finish };
  for (const g of geoms.values()) {
    const w = g.wall;
    const h = wallHeight(project, w);
    const own = byWall.get(w.id) || [];
    // в наклонной стене проёмы стоят так, как помещаются наверху
    const side3d = lean?.edgeOf(w.id);
    const ops = side3d ? lean.fit(own) : own;
    const lay = (geo) => (side3d ? moveGeometry(geo, (q) => lean.move(side3d, q)) : geo);
    // отделка сторон стены — и для самой стены, и для углов над арочными проёмами
    const type = wallType(w);
    const side = sides.get(w.id);
    const below = underground && w.kind === 'exterior';
    const fa = wallSideFinish(w, 'A', { ...ctx, outside: side.A.outside, underground: below });
    const fb = wallSideFinish(w, 'B', { ...ctx, outside: side.B.outside, underground: below });
    const surface = (f) =>
      f.glass && w.type === 'glass' ? glassMat() : f.glass ? mat(f.color, { roughness: 0.08, metalness: 0.1, opacity: f.glass }) : mat(f.color, { roughness: f.finish === 'concrete' ? 0.95 : 0.85, map: f.tex || undefined });
    const joints = straightJoints(g, walls);
    const hasNext = repeatOf(project, level) > 1 || !!project.levels[project.levels.indexOf(level) + 1];
    const buildWall = () => {
      const out = [];
      const cuts = { overlap: 0.004 };
      // наклонная стена режется на стороны ещё вертикальной; перегородка — уже срезанная ею
      const geo = lean && !side3d ? solidsGeometry(lean.wallSolids(g, ops, h, cuts).map((s) => s.solid)) : mergeGeometries(wallPieces3D(g, ops, h, cuts).map((p) => piece(p.poly, base + p.y0, base + p.y1)));
      if (!geo) return out;
      // стена — четыре поверхности: две стороны со своей отделкой, верхний срез (видно,
      // из чего сложена) и откосы проёмов с торцами
      if (type === WALL_TYPES.curtain) {
        // в мансарде стойки кончаются под скатом
        const planes = roofs.length ? coveringPlanes(roofs, roofBase, polygonCentroid(g.poly)) : [];
        const topAt = planes.length ? (s) => Math.min(...planes.map((pl) => planeAt(pl, pointOnWall(g, s)))) - base : null;
        const frame = curtainFrame(g, ops, h, base, { slab: level.slab, tall: h >= levelWallHeight(level) - 0.01, frame: w.color, topAt });
        for (const m of frame) m.geometry = lay(m.geometry);
        out.push(...frame);
      }
      const inner = side.A.outside ? fb : fa; // откосы — как сторона в помещении
      const faces = splitWallFaces(geo, g.n.x, g.n.y);
      const ref = { kind: 'wall', id: w.id };
      const add = (face, material, cast = true) => {
        if (!face) return null;
        lay(face);
        const m = mesh(TEX.on ? planarUV(face) : face, material, ref, { cast });
        out.push(m);
        return m;
      };
      const first = add(faces.A, surface(fa), !fa.glass) || add(faces.B, surface(fb), !fb.glass);
      if (first && faces.A) add(faces.B, surface(fb), !fb.glass);
      add(faces.top, type.glass ? surface(fa) : mat(below ? COLORS.plinth : type.body, { roughness: 0.95 }), !type.glass);
      add(faces.rest, type.glass ? surface(fa) : surface({ ...inner, tex: inner.tex === 'brick' || inner.tex === 'stone' ? 'plaster' : inner.tex }), !type.glass);
      // контур стены целиком, без «швов» между кусками у проёмов
      const host = first || out.at(-1);
      if (host) {
        host.userData.edgesFrom = lean && !side3d ? solidsGeometry(lean.wallSolids(g, [], h).map((s) => s.solid)) : piece(g.poly, base, base + h);
        if (side3d) host.userData.edgesMove = (q) => lean.move(side3d, q);
        host.userData.edgesSkipAt = [...joints, ...ridgeCuts(g, coveringPlanes(roofs, roofBase, polygonCentroid(g.poly)), base + h)];
        host.userData.edgesSkipY = [base, ...(hasNext ? [base + h] : [])];
      }
      return out;
    };
    // стена зависит от своих проёмов, стыков с соседями, отделки и скатов над ней — и больше ни от чего
    const key = JSON.stringify([g, h, base, fa, fb, below, side.A.outside, joints, hasNext, roofs, roofBase, level.slab, ...(lean ? [lean.edges] : [])]);
    group.add(...part(`wall|${key}|${JSON.stringify(ops)}`, buildWall));
    const wallMats = { a: surface(fa), b: surface(fb) };
    // шторы — со стороны комнаты: у наружной стены та, что не смотрит на улицу
    const inside = side?.A.outside ? -1 : 1;
    for (const o of ops) group.add(...part(`opening|${key}|${JSON.stringify(o)}`, () => {
      const node = buildOpening(g, o, base, h, wallMats, { inside });
      return [side3d ? skewed(node, lean.skew(side3d, o), base) : node];
    }));
    yield;
  }
  // крыльцо у наружных дверей, если пол поднят на цоколь
  if (porch) {
    const steps = porchSteps(project, levelId, geoms, base).map((st) => extrudePolygon(st.poly, 0, st.top));
    const sg = mergeGeometries(steps);
    if (sg) {
      const m = mesh(sg, mat('#b7b1a7', { roughness: 0.9 }));
      m.userData.edges = true;
      group.add(m);
    }
  }
  return group;
}
