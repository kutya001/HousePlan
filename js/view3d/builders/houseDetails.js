/**
 * Мелкие детали дома снаружи — только для вида: пояс между этажами, отлив над цоколем,
 * продухи, угловые планки у сайдинга, фонарь, звонок и коврик у входа, снегозадержатели
 * и вентиляционные выходы на крыше. Всё строится само по стенам, проёмам и крышам проекта;
 * не выделяется (клик проходит насквозь) и в смету не идёт. На быстрой графике деталей нет.
 */
import * as THREE from 'three';
import { cylinder, mergeGeometries, mesh, planarUV } from '../meshUtils.js';
import { mat, lampGlowMat, getQuality, TEX } from '../materials.js';
import { COLORS } from '../../model/defaults.js';
import { catalogItem } from '../../model/catalog.js';
import { foundationOf } from '../../model/foundation.js';
import { itemElevation } from '../../model/layers.js';
import { openingLook } from '../../model/openings.js';
import { wallSideFinish } from '../../model/wallTypes.js';
import { SITE_LEVEL, groundLevel, isAttic, isBasement, levelElevation, levelIndex, levelTop, levelWallHeight } from '../../model/project.js';
import { computeWallGeometry } from '../../geometry/wallGeometry.js';
import { wallSides } from '../../geometry/wallSides.js';
import { levelFootprints } from '../../geometry/roomDetect.js';
import { porchSteps } from '../../geometry/porch.js';
import { roofGeometry, roofPlanes, roofHeightAt } from '../../geometry/roofGeometry.js';
import { roofGutters } from '../../geometry/roofGutters.js';
import { insetPolygon, polygonSignedArea, pointInPolygon, distToPolygonEdges, rectCorners, bboxOf } from '../../core/geometry.js';
import { bar, loft, rod, roofTrimColor, facadeLook, ROOF_LIFT, ROOF_T } from './buildRoof.js';

const EPS = 0.012; // грани стен в одной плоскости
const PORCH_SIDE = 0.27; // крыльцо шире двери на столько с каждой стороны
const BOARDS = new Set(['siding', 'wood']); // обшивка, у которой углы закрывают планкой
const METAL = '#767b80'; // отливы и решётки
const PLANTS = new Set(['tree', 'conifer', 'fruit_tree', 'bush', 'height_mark']);

/**
 * @returns {Array<{ group: THREE.Group, levelIndex: number, isRoof: boolean }>}
 *   группы по этажам и по крышам — видимость в разрезе как у этажа или крыши
 */
export function buildHouseDetails(project) {
  if (getQuality() === 'low' || !project.walls.length) return [];
  const out = [];
  const facades = new Map(project.levels.map((l) => [l.id, facadeEdges(project, l)]));
  const ground = groundLevel(project);
  project.levels.forEach((level, i) => {
    if (isBasement(level) || !facades.get(level.id).length) return;
    const bins = newBins();
    if (level === ground) {
      plinth(project, level, facades, bins);
      entrance(project, level, facades.get(level.id), bins);
    } else interfloorBelt(project, level, facades, bins);
    cornerBoards(project, level, facades.get(level.id), bins);
    pushGroup(out, bins, i, false);
  });
  const rooms = new Set();
  for (const roof of project.roofs) {
    const i = levelIndex(project, roof.levelId);
    if (i < 0) continue;
    const bins = newBins();
    const metal = { color: roofTrimColor(roof), roughness: 0.55, metalness: 0.1 };
    // тень от тонких труб на карте теней рассыпается в точки — без неё чище
    if (roof.type !== 'flat') snowGuards(project, roof, bins, { ...metal, cast: false });
    roofVents(project, roof, bins, metal, rooms);
    pushGroup(out, bins, i, true);
  }
  return out;
}

// ── Сборка сеток ─────────────────────────────────────────────────────────

/** Геометрии по материалам: put({ color, … }, геометрии…). */
function newBins() {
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

function pushGroup(out, bins, index, isRoof) {
  const group = new THREE.Group();
  group.name = 'house-details';
  // детали снаружи: комнатный свет (daylight.js) им не нужен
  group.userData.outdoor = true;
  for (const { look, geos } of bins.map.values()) {
    let g = mergeGeometries(geos);
    if (!g) continue;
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
  const fps = levelFootprints(walls);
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
function onEdge(e, p) {
  const dx = p.x - e.a.x;
  const dy = p.y - e.a.y;
  return { s: dx * e.d.x + dy * e.d.z, u: dx * e.out.x + dy * e.out.z };
}

/** Точка мира на фасаде: s вдоль стороны, u наружу, отметка y. */
const at = (e, s, u, y) => ({ x: e.a.x + e.d.x * s + e.out.x * u, y, z: e.a.y + e.d.z * s + e.out.z * u });

/** Склеить отрезки, лежащие встык. */
function union(list) {
  const out = [];
  for (const [s0, s1] of [...list].sort((p, q) => p[0] - q[0])) {
    const last = out[out.length - 1];
    if (last && s0 < last[1] + 0.02) last[1] = Math.max(last[1], s1);
    else out.push([s0, s1]);
  }
  return out;
}

/** Вычесть отрезки. */
function subtract(list, holes) {
  let out = list;
  for (const [h0, h1] of holes) out = out.flatMap(([s0, s1]) => (h1 <= s0 || h0 >= s1 ? [[s0, s1]] : [[s0, h0], [h1, s1]].filter(([p, q]) => q - p > 1e-4)));
  return out;
}

/** Свободные отрезки стороны на высоте y0…y1: стены с отделкой want без проёмов. pad(b) — отступ от проёма. */
function freeRuns(e, y0, y1, { want = () => true, pad = () => 0.05, min = 0.12 } = {}) {
  const holes = e.blocks.filter((b) => b.y1 > y0 && b.y0 < y1).map((b) => [b.s0 - pad(b), b.s1 + pad(b)]);
  return subtract(union(e.cover.filter((c) => c.finish !== 'glass' && want(c)).map((c) => [c.s0, c.s1])), holes).filter(([p, q]) => q - p > min);
}

/** Планка вдоль стороны: у углов дома — со скосом, у проёмов — прямым торцом. */
function strip(e, [s0, s1], y, section) {
  const first = s0 < 0.02;
  const last = s1 > e.L - 0.02;
  return bar(at(e, first ? 0 : s0, 0, y), at(e, last ? e.L : s1, 0, y), first ? e.outA : e.out, section, last ? e.outB : e.out);
}

const rect = (u0, u1, v0, v1) => [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];

/** Отрезки другого этажа, лежащие в той же плоскости, — в осях стороны e. */
function samePlane(e, others, want = () => true) {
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

const intersect = (list, others) => list.flatMap(([s0, s1]) => others.map(([p, q]) => [Math.max(s0, p), Math.min(s1, q)])).filter(([p, q]) => q - p > 0.12);

// ── Пояс между этажами, углы ─────────────────────────────────────────────

/** Цвет накладных планок: светлые на цветном фасаде, чуть темнее — на почти белом. */
function trimLook(color) {
  const c = new THREE.Color(color || COLORS.facade);
  const light = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  return { color: light > 0.88 ? '#dcd6cb' : '#faf7f1', roughness: 0.85 };
}

/** Пояс на штукатурке в толще перекрытия: выступ 1,5 см и отлив сверху. */
function interfloorBelt(project, level, facades, bins) {
  const below = project.levels[levelIndex(project, level.id) - 1];
  if (!below || isBasement(below)) return;
  const upper = facades.get(level.id);
  const lower = facades.get(below.id);
  const plaster = (c) => c.finish === 'plaster' || c.finish === 'paint';
  const floor = levelElevation(project, level.id);
  const heads = lower.flatMap((e) => e.blocks.map((b) => b.y1));
  // между верхом нижних окон и полом этажа; мало места — пояса нет
  const y0 = Math.max(floor - 0.24, Math.max(-Infinity, ...heads.filter((h) => h < floor - 0.1)) + 0.05);
  const y1 = floor - 0.06;
  if (y1 - y0 < 0.07) return;
  const look = trimLook(facadeLook(project, level.id).color);
  for (const e of upper) {
    const runs = intersect(freeRuns(e, floor - 0.02, floor - 0.01, { want: plaster }), samePlane(e, lower, plaster));
    // высокие проёмы нижнего этажа (витраж на два света) пояс разрывают
    const holes = lower.flatMap((q) =>
      q.blocks
        .filter((b) => b.y1 > y0 - 0.02)
        .map((b) => [onEdge(e, { x: q.a.x + q.d.x * b.s0, y: q.a.y + q.d.z * b.s0 }), onEdge(e, { x: q.a.x + q.d.x * b.s1, y: q.a.y + q.d.z * b.s1 })])
        .filter(([p, r]) => Math.abs(p.u) < 0.05 && Math.abs(r.u) < 0.05)
        .map(([p, r]) => [Math.min(p.s, r.s) - 0.06, Math.max(p.s, r.s) + 0.06]),
    );
    for (const run of subtract(runs, holes)) {
      if (run[1] - run[0] < 0.15) continue;
      bins.put(look, strip(e, run, 0, rect(-0.01, 0.015, y0, y1 - 0.012)), strip(e, run, 0, [[-0.01, y1 - 0.012], [0.028, y1 - 0.012], [0.028, y1 - 0.004], [-0.01, y1 + 0.004]]));
    }
  }
}

/** Угловые планки обшивки: по 9 см на каждую сторону, на всю высоту этажа. */
function cornerBoards(project, level, edges, bins) {
  const base = levelElevation(project, level.id);
  const top = isAttic(level) ? levelTop(project, level.id) : base + levelWallHeight(level);
  const roofs = project.roofs.filter((r) => r.levelId === level.id && r.type !== 'flat').map((r) => roofPlanes(r, levelTop(project, level.id)));
  const W = 0.09;
  for (const e of edges) {
    const n = e.ring.length;
    for (const end of [0, 1]) {
      const near = end ? e.L : 0;
      const wall = e.cover.find((c) => BOARDS.has(c.finish) && (end ? c.s1 > e.L - 0.02 : c.s0 < 0.02));
      if (!wall || e.L < 0.3) continue;
      // планка — только если обшита и соседняя сторона
      const mate = edges.find((q) => q.ring === e.ring && q.index === (e.index + (end ? 1 : n - 1)) % n);
      if (!mate || !mate.cover.some((c) => BOARDS.has(c.finish) && (end ? c.s0 < 0.02 : c.s1 > mate.L - 0.02))) continue;
      const p = end ? e.b : e.a;
      // под кровлей — до подшивки свеса
      let y1 = top;
      for (const rp of roofs) {
        const h = roofHeightAt(rp, p);
        if (h < Infinity) y1 = Math.min(y1, h + ROOF_LIFT - ROOF_T + 0.01);
      }
      if (e.blocks.some((b) => (end ? b.s1 > e.L - W - 0.03 : b.s0 < W + 0.03) && b.y1 > base && b.y0 < y1)) continue;
      const run = end ? [near - W, near] : [0, W];
      bins.put(trimLook(wall.color), strip(e, run, 0, rect(-0.01, 0.018, base + 0.006, y1)));
    }
  }
}

// ── Цоколь ───────────────────────────────────────────────────────────────

/** Отлив над цоколем и продухи с решётками (ленточный фундамент без подвала). */
function plinth(project, level, facades, bins) {
  const base = levelElevation(project, level.id);
  if (base < 0.12) return;
  const edges = facades.get(level.id);
  const lowest = project.levels[0];
  const cellar = lowest !== level ? facades.get(project.levels[levelIndex(project, level.id) - 1].id) : null;
  const metal = { color: METAL, roughness: 0.55, metalness: 0.1 };
  const door = (b) => b.o.kind !== 'window' && b.y0 < base + 0.05;
  const pad = (b) => (door(b) ? PORCH_SIDE : 0);
  for (const e of edges) {
    let runs = freeRuns(e, base - 0.05, base + 0.02, { pad });
    if (cellar) runs = intersect(runs, samePlane(e, cellar));
    for (const run of runs) {
      bins.put(metal, strip(e, run, base, [[-0.012, -0.003], [0.042, -0.022], [0.042, -0.026], [-0.012, -0.009]]), strip(e, run, base, rect(0.038, 0.042, -0.042, -0.02)));
    }
  }
  if (foundationOf(project).type !== 'strip' || lowest !== level || base < 0.28) return;
  const steps = porchSteps(project, level.id, computeWallGeometry(project.walls.filter((w) => w.levelId === level.id)), base).map((s) => s.poly);
  const decks = project.zones.filter((z) => z.material === 'deck').map((z) => z.points);
  const dark = { color: '#1d1f21', roughness: 1 };
  for (const e of edges) {
    const n = Math.floor(e.L / 3);
    const near = itemBlocks(project, e, 0.25);
    for (let k = 0; k < n; k++) {
      const s = (e.L * (k + 0.5)) / n;
      const w = 0.22;
      const front = at(e, s, 0.12, 0);
      const spot = { x: front.x, y: front.z };
      // над настилом террасы и отмосткой, под отливом
      const y0 = Math.max(0.13, decks.some((d) => pointInPolygon(spot, d)) ? 0.17 : 0);
      const h = Math.min(0.14, base - 0.065 - y0);
      if (h < 0.07) continue;
      const free = freeRuns(e, base - 0.05, base + 0.02, { pad });
      if (!free.some(([p, q]) => s - w / 2 > p + 0.1 && s + w / 2 < q - 0.1)) continue;
      if (steps.some((p) => pointInPolygon(spot, p)) || near.some((b) => b.s1 > s - w / 2 && b.s0 < s + w / 2 && b.y0 < y0 + h)) continue;
      const y = base - 0.065 - h;
      const piece = (s0, s1, u1, v0, v1) => bar(at(e, s0, 0, 0), at(e, s1, 0, 0), e.out, rect(-0.01, u1, v0, v1));
      bins.put(dark, piece(s - w / 2 + 0.01, s + w / 2 - 0.01, 0.004, y + 0.01, y + h - 0.01));
      const f = 0.016;
      bins.put(metal, piece(s - w / 2, s + w / 2, 0.014, y, y + f), piece(s - w / 2, s + w / 2, 0.014, y + h - f, y + h));
      for (const x of [s - w / 2, s + w / 2 - f]) bins.put(metal, piece(x, x + f, 0.0135, y + f, y + h - f));
      const slats = Math.max(2, Math.floor((h - 2 * f) / 0.022));
      for (let i = 0; i < slats; i++) {
        const v = y + f + ((h - 2 * f) * (i + 0.5)) / slats;
        bins.put(metal, bar(at(e, s - w / 2 + f, 0, 0), at(e, s + w / 2 - f, 0, 0), e.out, [[0.003, v + 0.006], [0.012, v - 0.006], [0.012, v - 0.003], [0.003, v + 0.009]]));
      }
    }
  }
}

/** Предметы вплотную к стене снаружи (козырёк, балкон, кондиционер, поленница): что они занимают. */
function itemBlocks(project, e, reach) {
  const out = [];
  for (const it of project.items) {
    if (PLANTS.has(it.type)) continue;
    const pts = rectCorners(it.x, it.y, it.w, it.d, it.rotation || 0).map((p) => onEdge(e, p));
    const c = onEdge(e, it);
    if (c.u < -0.02 || Math.min(...pts.map((p) => p.u)) > reach) continue;
    const y = it.levelId === SITE_LEVEL ? it.elevation || 0 : levelElevation(project, it.levelId) + itemElevation(project, it);
    out.push({ s0: Math.min(...pts.map((p) => p.s)), s1: Math.max(...pts.map((p) => p.s)), y0: y, y1: y + it.h });
  }
  return out;
}

// ── Вход ─────────────────────────────────────────────────────────────────

const HALL = /прихож|холл|тамбур|коридор|вход/i;

/** Главная наружная дверь первого этажа: распашная, лучше глухая и из прихожей. */
export function mainDoor(project, level, edges) {
  let best = null;
  for (const e of edges) {
    for (const b of e.blocks) {
      const { o } = b;
      if (o.kind !== 'door' || (o.sill || 0) > 0.05 || (o.style !== 'single' && o.style !== 'double')) continue;
      const look = openingLook(o);
      const inside = at(e, (b.s0 + b.s1) / 2, -b.face.g.half * 2 - 0.4, 0);
      const room = project.rooms.find((r) => r.levelId === level.id && pointInPolygon({ x: inside.x, y: inside.z }, r.points));
      const score = (HALL.test(room?.name || '') ? 4 : 0) + (look.leaf === 'metal' ? 2 : 0) + (look.glass === 'full' ? 0 : 2) + (o.width >= 0.9 ? 1 : 0);
      if (!best || score > best.score) best = { score, e, b, o };
    }
  }
  return best;
}

/** Фонарь, звонок и коврик у главной двери. */
function entrance(project, level, edges, bins) {
  const door = mainDoor(project, level, edges);
  if (!door) return;
  const { e, b, o } = door;
  const base = levelElevation(project, level.id);
  const near = itemBlocks(project, e, 0.3);
  const pipes = project.roofs.flatMap((r) => roofGutters(project, r).pipes).map((p) => onEdge(e, { x: p.top.x, y: p.top.z })).filter((p) => p.u > -0.05 && p.u < 0.3);
  const steps = porchSteps(project, level.id, computeWallGeometry(project.walls.filter((w) => w.levelId === level.id)), base);
  // место на стене свободно: сплошная стена, не у угла, без окон, труб и предметов
  const free = (s, w, y0, y1, gap) =>
    s - w / 2 > 0.12 && s + w / 2 < e.L - 0.12 &&
    freeRuns(e, y0 - gap, y1 + gap, { pad: () => gap }).some(([p, q]) => s - w / 2 >= p && s + w / 2 <= q) &&
    !pipes.some((p) => Math.abs(p.s - s) < w / 2 + 0.09) &&
    !near.some((q) => q.s1 > s - w / 2 && q.s0 < s + w / 2 && q.y1 > y0 && q.y0 < y1);

  // ручка — у свободного края полотна, звонок и фонарь с той же стороны
  const g = b.face.g;
  const along = (g.d.x * e.d.x + g.d.y * e.d.z) * (o.flipHinge ? -1 : 1) > 0 ? 1 : -1;
  const beside = (dir, gap) => (dir > 0 ? b.s1 + gap : b.s0 - gap);
  const metal = { color: '#34373b', roughness: 0.45, metalness: 0.4 };

  // рядом уже стоит светильник из проекта — второй не нужен
  const front = at(e, (b.s0 + b.s1) / 2, 0.1, 0);
  const own = project.items.some((it) => {
    const c = catalogItem(it.type);
    return c?.lamp && !c.ceiling && Math.hypot(it.x - front.x, it.y - front.z) < 1.6 && onEdge(e, it).u > -0.05;
  });
  if (!own) {
    const y = base + Math.min(1.82, o.height - 0.25);
    const spot = [beside(along, 0.28), beside(-along, 0.28)].find((s) => free(s, 0.13, y - 0.03, y + 0.27, 0.05));
    if (spot != null) sconce(e, spot, y, bins, metal);
    else {
      // сбоку окна или угол — над дверью, если есть куда
      const s = (b.s0 + b.s1) / 2;
      const over = b.y1 + 0.14;
      if (over + 0.45 < base + levelWallHeight(level) - (isAttic(level) ? 1 : 0) && free(s, 0.13, over - 0.03, over + 0.27, 0.05)) sconce(e, s, over, bins, metal);
    }
  }
  const bell = [beside(along, 0.12), beside(-along, 0.12)].find((s) => free(s, 0.045, base + 1.22, base + 1.33, 0.03));
  if (bell != null) {
    const p = (s0, s1, u1, v0, v1) => bar(at(e, s0, 0, 0), at(e, s1, 0, 0), e.out, rect(-0.004, u1, base + v0, base + v1));
    bins.put(metal, p(bell - 0.022, bell + 0.022, 0.016, 1.22, 1.325));
    bins.put({ color: '#d9dcdf', roughness: 0.4 }, p(bell - 0.011, bell + 0.011, 0.021, 1.245, 1.267));
  }

  // коврик — на площадке крыльца, а без цоколя — на дорожке или отмостке у порога
  const s = (b.s0 + b.s1) / 2;
  const w = Math.max(0.5, Math.min(0.9, o.width * 0.8));
  let y = base;
  if (base >= 0.12) {
    if (!steps.some((st) => st.openingId === o.id)) return;
  } else {
    const c = at(e, s, 0.35, 0);
    const p = { x: c.x, y: c.z };
    const tops = project.zones.filter((z) => pointInPolygon(p, z.points)).map((z) => (z.material === 'deck' ? 0.12 : z.material === 'water' ? NaN : 0.03));
    if ((foundationOf(project).blind || 0) >= 0.65) tops.push(0.024);
    y = Math.max(...tops);
    if (!Number.isFinite(y) || y > base + 0.03) return;
  }
  const mid = (u0, u1, w1, v0, v1) => bar(at(e, s - w1 / 2, 0, y), at(e, s + w1 / 2, 0, y), e.out, rect(u0, u1, v0, v1));
  bins.put({ color: '#3b3733', roughness: 1, map: 'fabric' }, mid(0.09, 0.54, w, -0.002, 0.008), mid(0.12, 0.51, w - 0.06, 0.004, 0.014));
}

/** Фонарь-бра: пластина на стене, корпус с крышкой и светящийся плафон. y — низ корпуса. */
function sconce(e, s, y, bins, metal) {
  const plate = bar(at(e, s - 0.045, 0, 0), at(e, s + 0.045, 0, 0), e.out, rect(-0.004, 0.014, y + 0.02, y + 0.2));
  const arm = bar(at(e, s - 0.012, 0, 0), at(e, s + 0.012, 0, 0), e.out, rect(0.01, 0.08, y + 0.195, y + 0.213));
  const c = at(e, s, 0.085, y);
  const metalParts = [cylinder(0.05, 0.014, c.x, y, c.z, 16), cylinder(0.052, 0.035, c.x, y + 0.19, c.z, 16), cylinder(0.05, 0.016, c.x, y + 0.225, c.z, 16, 0.03)];
  // стойки между крышкой и поддоном
  for (let k = 0; k < 4; k++) {
    const a = Math.PI / 4 + (k * Math.PI) / 2;
    metalParts.push(cylinder(0.003, 0.18, c.x + Math.cos(a) * 0.046, y + 0.012, c.z + Math.sin(a) * 0.046, 5));
  }
  bins.put(metal, plate, arm, ...metalParts);
  bins.put({ glow: true }, cylinder(0.038, 0.176, c.x, y + 0.014, c.z, 16));
}

// ── Крыша ────────────────────────────────────────────────────────────────

/** Что стоит на крыше: дымоходы и мансардные окна (центр и радиус с запасом). */
function roofObstacles(project) {
  return project.items.filter((it) => catalogItem(it.type)?.chimney || catalogItem(it.type)?.roofMount).map((it) => ({ x: it.x, y: it.y, r: Math.hypot(it.w, it.d) / 2 }));
}

/** Видна ли кровля roof в точке p (не накрыта другой крышей); возвращает высоту или null. */
function openRoof(project, roof) {
  const rp = roofPlanes(roof, levelTop(project, roof.levelId));
  const others = project.roofs.filter((r) => r !== roof && levelIndex(project, r.levelId) >= 0).map((r) => roofPlanes(r, levelTop(project, r.levelId) + (r.type === 'flat' ? 0.25 + (r.parapet || 0) : 0)));
  return (p) => {
    const h = roofHeightAt(rp, p);
    if (!(h < Infinity)) return null;
    return others.some((q) => {
      const k = roofHeightAt(q, p);
      return k < Infinity && k > h - 0.05;
    })
      ? null
      : h;
  };
}

const MIN_SLOPE = Math.tan((15 * Math.PI) / 180);
const MAX_SLOPE = Math.tan((62 * Math.PI) / 180);

/** Трубчатые снегозадержатели вдоль карнизов: две трубы на кронштейнах, над стеной дома. */
function snowGuards(project, roof, bins, metal) {
  const H = levelTop(project, roof.levelId);
  const top = openRoof(project, roof);
  const obstacles = roofObstacles(project);
  for (const e of roofGeometry(roof, H).eaves) {
    const L = Math.hypot(e.b.x - e.a.x, e.b.z - e.a.z);
    if (L < 1.2) continue;
    const t = { x: (e.b.x - e.a.x) / L, z: (e.b.z - e.a.z) / L };
    // вверх по скату — от кромки к середине крыши
    let up = { x: -t.z, z: t.x };
    if (up.x * (roof.x - e.a.x) + up.z * (roof.y - e.a.z) < 0) up = { x: -up.x, z: -up.z };
    const reach = Math.hypot(e.inset.x, e.inset.z);
    const d = Math.min(0.9, Math.max(0.35, reach) + 0.12);
    const pt = (s, k) => ({ x: e.a.x + t.x * s + up.x * k, y: e.a.z + t.z * s + up.z * k });
    const h1 = top(pt(L / 2, d));
    const h2 = top(pt(L / 2, d - 0.1));
    if (h1 == null || h2 == null) continue;
    const slope = (h1 - h2) / 0.1;
    if (slope < MIN_SLOPE || slope > MAX_SLOPE) continue;
    const plane = e.a.y + slope * d;
    const ok = (s) => {
      if (s < 0 || s > L) return false;
      const p = pt(s, d);
      const h = top(p);
      return h != null && Math.abs(h - plane) < 0.01 && !obstacles.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < q.r + 0.3);
    };
    const step = 0.1;
    const n = Math.floor(L / step);
    let from = null;
    const runs = [];
    for (let i = 0; i <= n + 1; i++) {
      const s = i * step;
      // отступ 25 см от торцов, рёбер и другой крыши
      const good = i <= n && ok(s) && ok(s - 0.25) && ok(s + 0.25);
      if (good && from === null) from = s;
      if (!good && from !== null) {
        if (s - step - from > 0.9) runs.push([from, s - step]);
        from = null;
      }
    }
    // оси ската: v — вверх по скату, q — нормаль
    const c = 1 / Math.hypot(1, slope);
    const on = (s, v, q) => ({ x: e.a.x + t.x * s + up.x * (d + v * c - q * slope * c), y: plane + ROOF_LIFT + v * slope * c + q * c, z: e.a.z + t.z * s + up.z * (d + v * c - q * slope * c) });
    for (const [s0, s1] of runs) {
      for (const q of [0.06, 0.125]) bins.put(metal, rod(on(s0, 0, q), on(s1, 0, q), 0.013, 6));
      const count = Math.max(1, Math.round((s1 - s0 - 0.2) / 0.9));
      for (let k = 0; k <= count; k++) {
        const s = s0 + 0.1 + ((s1 - s0 - 0.2) * k) / count;
        // кронштейн: полоса по кровле и стойка с отгибом, сквозь которую проходят трубы
        const piece = (w, cut) => bins.put(metal, loft(cut(s - w), cut(s + w)));
        piece(0.0125, (x) => [on(x, -0.02, -0.004), on(x, 0.2, -0.004), on(x, 0.2, 0.004), on(x, -0.02, 0.004)]);
        piece(0.002, (x) => [on(x, -0.017, 0), on(x, 0.03, 0), on(x, 0.017, 0.148), on(x, -0.017, 0.148)]);
      }
    }
  }
}

const WET = /сануз|ванн|туал|душ|с\/у|парн|бан/i;
const COOK = /кухн/i;

/** Вентиляционные выходы Ø11 см с колпаком: над санузлом и кухней, в стороне от коньков и окон. */
function roofVents(project, roof, bins, metal, used) {
  const flat = roof.type === 'flat';
  const H = levelTop(project, roof.levelId);
  const geo = roofGeometry(roof, H);
  const top = openRoof(project, roof);
  const rp = roofPlanes(roof, H);
  const own = (x, y) => roofHeightAt(rp, { x, y });
  const obstacles = roofObstacles(project);
  const outline = geo.plan.outline;
  const placed = [];
  const ok = (p) => {
    if (top(p) == null || !pointInPolygon(p, outline) || distToPolygonEdges(p, outline) < 0.9) return false;
    if (geo.plan.lines.some((l) => distToPolygonEdges(p, l, false) < 0.45)) return false;
    // вокруг трубы кровля не уходит под соседнюю крышу
    for (let k = 0; k < 16; k++) {
      const a = (k * Math.PI) / 4;
      const r = k < 8 ? 0.15 : 0.35;
      if (top({ x: p.x + Math.cos(a) * r, y: p.y + Math.sin(a) * r }) == null) return false;
    }
    return ![...obstacles, ...placed].some((q) => Math.hypot(q.x - p.x, q.y - p.y) < q.r + 0.55);
  };
  /** Ближайшее к точке подходящее место — кругами по 25 см. */
  const search = (c, far) => {
    for (let r = 0; r <= far; r += 0.25) {
      const n = r ? 8 : 1;
      for (let k = 0; k < n; k++) {
        const p = { x: c.x + Math.cos((k * Math.PI) / 4) * r, y: c.y + Math.sin((k * Math.PI) / 4) * r };
        if (ok(p)) return p;
      }
    }
    return null;
  };
  const rooms = project.rooms.filter((r) => levelElevation(project, r.levelId) < H && r.points.length >= 3);
  for (const re of [WET, COOK]) {
    if (used.has(re)) continue;
    // комната ближе всего к крыше: с верхнего этажа
    const list = rooms.filter((r) => re.test(r.name || '')).sort((p, q) => levelIndex(project, q.levelId) - levelIndex(project, p.levelId));
    for (const r of list) {
      const bb = bboxOf(r.points);
      const p = search({ x: (bb.minX + bb.maxX) / 2, y: (bb.minY + bb.maxY) / 2 }, 1.6);
      if (!p) continue;
      placed.push({ ...p, r: 0.2 });
      used.add(re);
      break;
    }
  }
  const th = flat ? 0.25 : 0;
  for (const p of placed) {
    const h = own(p.x, p.y);
    const slope = flat ? 0 : Math.hypot(own(p.x + 0.05, p.y) - own(p.x - 0.05, p.y), own(p.x, p.y + 0.05) - own(p.x, p.y - 0.05)) / 0.1;
    const y = h + th + ROOF_LIFT;
    const drop = 0.115 * slope; // подошва трубы на скате ниже середины
    const rise = 0.5;
    bins.put(
      metal,
      cylinder(0.115, drop + 0.1, p.x, y - drop - 0.01, p.y, 14, 0.062),
      cylinder(0.055, rise + 0.02, p.x, y - 0.02, p.y, 14),
      cylinder(0.062, 0.03, p.x, y + rise - 0.03, p.y, 14),
      cylinder(0.03, 0.06, p.x, y + rise, p.y, 8),
      cylinder(0.095, 0.05, p.x, y + rise + 0.035, p.y, 14, 0.02),
    );
  }
  if (flat && placed.length) roofDrain(roof, outline, H + th + ROOF_LIFT, bins, metal);
}

/** Воронка внутреннего водостока на плоской крыше: решётка-колпак у угла. */
function roofDrain(roof, outline, y, bins, metal) {
  const inner = insetPolygon(outline, outline.map(() => 0.7));
  const p = inner[0];
  if (!pointInPolygon(p, outline)) return;
  bins.put(metal, cylinder(0.13, 0.012, p.x, y - 0.002, p.y, 16), cylinder(0.075, 0.07, p.x, y + 0.008, p.y, 12, 0.05));
}
