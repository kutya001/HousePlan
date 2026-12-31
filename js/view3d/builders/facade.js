/**
 * Фасад для наружных деталей: стороны дома на этаже (линия грани, направление наружу, углы
 * «на ус», где какие стены и проёмы) и сборка сеток по материалам. Общее для мелочей дома
 * (houseDetails.js) и классического декора (classicDecor.js).
 */
import * as THREE from 'three';
import { mergeGeometries, mesh, planarUV } from '../meshUtils.js';
import { mat, lampGlowMat, TEX } from '../materials.js';
import { COLORS } from '../../model/defaults.js';
import { wallSideFinish } from '../../model/wallTypes.js';
import { levelElevation } from '../../model/project.js';
import { computeWallGeometry } from '../../geometry/wallGeometry.js';
import { wallSides } from '../../geometry/wallSides.js';
import { levelFootprints } from '../../geometry/roomDetect.js';
import { insetPolygon, polygonSignedArea } from '../../core/geometry.js';
import { bar } from './buildRoof.js';
import { moveGeometry } from '../leanMesh.js';

export const EPS = 0.012; // грани стен в одной плоскости

// ── Сборка сеток ─────────────────────────────────────────────────────────

/** Геометрии по материалам: put({ color, … }, геометрии…). */
export function newBins() {
  const map = new Map();
  return {
    map,
    put(look, ...geos) {
      const key = look.glow ? 'glow' : `${look.color}|${look.roughness}|${look.metalness ?? 0}|${look.map || ''}|${look.cast ?? true}`;
      if (!map.has(key)) map.set(key, { look, geos: [] });
      map.get(key).geos.push(...geos.filter(Boolean));
    },
  };
}

/** move — сдвиг вершин вслед за наклонной стеной (geometry/lean.js). */
export function pushGroup(out, bins, index, isRoof, move = null) {
  const group = new THREE.Group();
  group.name = 'house-details';
  // детали снаружи: комнатный свет (daylight.js) им не нужен
  group.userData.outdoor = true;
  for (const { look, geos } of bins.map.values()) {
    let g = mergeGeometries(geos);
    if (!g) continue;
    if (move) g = moveGeometry(g, move);
    if (look.map && TEX.on) g = planarUV(g);
    const m = mesh(g, look.glow ? lampGlowMat : mat(look.color, { roughness: look.roughness, metalness: look.metalness, map: look.map }), null, { cast: look.cast ?? true });
    // клик проходит сквозь детали — выделяется стена или крыша под ними
    m.raycast = () => {};
    group.add(m);
  }
  if (group.children.length) out.push({ group, levelIndex: index, isRoof });
}

// ── Фасад: стороны дома с отделкой и проёмами ────────────────────────────

/**
 * Стороны пятна дома на этаже. У каждой: a → b — линия наружной грани, out — наружу,
 * outA / outB — то же со скосом «на ус» у углов, cover — где на ней стоят стены и чем
 * отделаны, blocks — проёмы (s — вдоль стороны, y — отметки от земли).
 */
export function facadeEdges(project, level) {
  const walls = project.walls.filter((w) => w.levelId === level.id);
  const fps = levelFootprints(walls, { rooms: project.rooms.filter((r) => r.levelId === level.id) });
  if (!fps.length) return [];
  const geoms = computeWallGeometry(walls);
  const sides = wallSides(project, level.id, geoms);
  const base = levelElevation(project, level.id);
  const faces = [];
  for (const g of geoms.values()) {
    if (g.wall.kind !== 'exterior') continue;
    const side = sides.get(g.wall.id);
    const s = side?.A.outside ? 1 : side?.B.outside ? -1 : 0;
    if (!s) continue;
    const f = wallSideFinish(g.wall, s > 0 ? 'A' : 'B', { outside: true, facade: project.facade || 'plaster', facadeColor: COLORS.facade });
    faces.push({ g, s, a: s > 0 ? g.aPos : g.aNeg, b: s > 0 ? g.bPos : g.bNeg, finish: f.glass ? 'glass' : f.finish, color: f.color, ops: project.openings.filter((o) => o.wallId === g.wall.id) });
  }
  const out = [];
  for (const fp of fps) {
    const ccw = polygonSignedArea(fp) > 0;
    const far = insetPolygon(fp, fp.map(() => -0.1));
    const n = fp.length;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const a = fp[i];
      const b = fp[j];
      const L = Math.hypot(b.x - a.x, b.y - a.y);
      if (L < 0.05) continue;
      const d = { x: (b.x - a.x) / L, z: (b.y - a.y) / L };
      const e = {
        a,
        b,
        L,
        d,
        out: ccw ? { x: d.z, z: -d.x } : { x: -d.z, z: d.x },
        outA: { x: (far[i].x - a.x) * 10, z: (far[i].y - a.y) * 10 },
        outB: { x: (far[j].x - b.x) * 10, z: (far[j].y - b.y) * 10 },
        cover: [],
        blocks: [],
        ring: fp,
        index: i,
      };
      for (const f of faces) {
        const p = onEdge(e, f.a);
        const q = onEdge(e, f.b);
        const mid = onEdge(e, { x: (f.g.a.x + f.g.b.x) / 2 + f.g.n.x * f.s * f.g.half, y: (f.g.a.y + f.g.b.y) / 2 + f.g.n.y * f.s * f.g.half });
        if (Math.abs(p.u) > EPS || Math.abs(q.u) > EPS || Math.abs(mid.u) > EPS) continue;
        // стена другой стороны дома на той же линии сюда не относится
        if ((f.g.n.x * e.out.x + f.g.n.y * e.out.z) * f.s < 0.9) continue;
        const s0 = Math.max(0, Math.min(p.s, q.s));
        const s1 = Math.min(L, Math.max(p.s, q.s));
        if (s1 - s0 < 0.02) continue;
        e.cover.push({ s0, s1, finish: f.finish, color: f.color });
        for (const o of f.ops) {
          const c = onEdge(e, { x: f.g.a.x + f.g.d.x * o.t, y: f.g.a.y + f.g.d.y * o.t }).s;
          const sill = o.kind === 'window' ? o.sill : 0;
          e.blocks.push({ s0: c - o.width / 2, s1: c + o.width / 2, y0: base + sill, y1: base + sill + o.height, o, face: f });
        }
      }
      if (e.cover.length) out.push(e);
    }
  }
  return out;
}

/** Точка плана в осях стороны: s — вдоль, u — наружу. */
export function onEdge(e, p) {
  const dx = p.x - e.a.x;
  const dy = p.y - e.a.y;
  return { s: dx * e.d.x + dy * e.d.z, u: dx * e.out.x + dy * e.out.z };
}

/** Точка мира на фасаде: s вдоль стороны, u наружу, отметка y. */
export const at = (e, s, u, y) => ({ x: e.a.x + e.d.x * s + e.out.x * u, y, z: e.a.y + e.d.z * s + e.out.z * u });

/** Склеить отрезки, лежащие встык. */
export function union(list) {
  const out = [];
  for (const [s0, s1] of [...list].sort((p, q) => p[0] - q[0])) {
    const last = out[out.length - 1];
    if (last && s0 < last[1] + 0.02) last[1] = Math.max(last[1], s1);
    else out.push([s0, s1]);
  }
  return out;
}

/** Вычесть отрезки. */
export function subtract(list, holes) {
  let out = list;
  for (const [h0, h1] of holes) out = out.flatMap(([s0, s1]) => (h1 <= s0 || h0 >= s1 ? [[s0, s1]] : [[s0, h0], [h1, s1]].filter(([p, q]) => q - p > 1e-4)));
  return out;
}

/** Свободные отрезки стороны на высоте y0…y1: стены с отделкой want без проёмов. pad(b) — отступ от проёма. */
export function freeRuns(e, y0, y1, { want = () => true, pad = () => 0.05, min = 0.12 } = {}) {
  const holes = e.blocks.filter((b) => b.y1 > y0 && b.y0 < y1).map((b) => [b.s0 - pad(b), b.s1 + pad(b)]);
  return subtract(union(e.cover.filter((c) => c.finish !== 'glass' && want(c)).map((c) => [c.s0, c.s1])), holes).filter(([p, q]) => q - p > min);
}

/** Планка вдоль стороны: у углов дома — со скосом, у проёмов — прямым торцом. */
export function strip(e, [s0, s1], y, section) {
  const first = s0 < 0.02;
  const last = s1 > e.L - 0.02;
  return bar(at(e, first ? 0 : s0, 0, y), at(e, last ? e.L : s1, 0, y), first ? e.outA : e.out, section, last ? e.outB : e.out);
}

export const rect = (u0, u1, v0, v1) => [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];

/** Отрезки другого этажа, лежащие в той же плоскости, — в осях стороны e. */
export function samePlane(e, others, want = () => true) {
  const list = [];
  for (const q of others) {
    if (q.out.x * e.out.x + q.out.z * e.out.z < 0.999) continue;
    if (Math.abs(onEdge(e, q.a).u) > EPS || Math.abs(onEdge(e, q.b).u) > EPS) continue;
    for (const c of q.cover) {
      if (c.finish === 'glass' || !want(c)) continue;
      const p0 = onEdge(e, { x: q.a.x + q.d.x * c.s0, y: q.a.y + q.d.z * c.s0 }).s;
      const p1 = onEdge(e, { x: q.a.x + q.d.x * c.s1, y: q.a.y + q.d.z * c.s1 }).s;
      list.push([Math.min(p0, p1), Math.max(p0, p1)]);
    }
  }
  return union(list);
}

export const intersect = (list, others) => list.flatMap(([s0, s1]) => others.map(([p, q]) => [Math.max(s0, p), Math.min(s1, q)])).filter(([p, q]) => q - p > 0.12);

/** Цвет накладных планок: светлые на цветном фасаде, чуть темнее — на почти белом. */
export function trimLook(color) {
  const c = new THREE.Color(color || COLORS.facade);
  const light = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  return { color: light > 0.88 ? '#dcd6cb' : '#faf7f1', roughness: 0.85 };
}
