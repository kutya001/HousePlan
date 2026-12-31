/** Перекрытия (полы комнат с проёмами под лестницы) и лестницы. Крыши — в buildRoof.js. */
import { roomMaterial } from '../../model/ownMaterials.js';
import { photoMat } from '../photoMaterial.js';
import * as THREE from 'three';
import { extrudePolygon, prism3D, mergeGeometries, mesh, cylinder, box, planarUV } from '../meshUtils.js';
import { mat, TEX } from '../materials.js';
import { FLOOR_TEXTURE } from '../textures.js';
import { COLORS, FLOOR_MATERIALS, TREAD, stairStyle } from '../../model/defaults.js';
import { stairLayout } from '../../geometry/stairGeometry.js';
import { pointInPolygon } from '../../core/geometry.js';
import { levelBelow, getLevel, levelWallHeight, isBasement, isAttic, levelElevation, kneeWall, repeatOf, voidsOf } from '../../model/project.js';

const levelElevationOf = (project, level) => levelElevation(project, level.id);
import { roomUnderRoof } from '../../geometry/ceilings.js';
import { basementShapes } from '../../geometry/excavation.js';
import { computeWallGeometry } from '../../geometry/wallGeometry.js';
import { projectOnSegment, polygonSignedArea, polygonLabelPoint } from '../../core/geometry.js';
import { stairsUnder } from '../../geometry/stairHoles.js';
import { cutPolygon } from '../../geometry/polygonCut.js';
import { deckAt, openSlabs } from '../../geometry/openSlabs.js';
import { floorAt, floorCutter, floorGuards, skylightHoles } from '../../geometry/floorHoles.js';
import { isEscalator } from '../../geometry/escalator.js';
import { buildEscalator } from './buildEscalator.js';
import { stairRails, GUARD_HEIGHT, STRINGER_D, stairFootprintsAbove, stairFootprintsOverOpening } from '../../geometry/stairRails.js';
import { railingMesh } from './railing.js';
import { railLook, VOID_RAIL } from '../../model/railings.js';
import { foundationOf } from '../../model/foundation.js';
import { wallType } from '../../model/wallTypes.js';
import { levelLean } from '../../geometry/lean.js';
import { geometrySolid, moveGeometry, solidsGeometry } from '../leanMesh.js';

/** Подъём чистого пола над отметкой этажа в 3D — против мерцания совпадающих граней. */
export const FLOOR_LIFT = 0.006;

/**
 * Насколько проём в перекрытии над лестницей шире самой лестницы (м). Лестница,
 * поставленная вплотную к стене, давала торец перекрытия в одной плоскости со стеной
 * этажа ниже — полоса у потолка «мерцала» деревом и штукатуркой.
 */
export const STAIR_HOLE_PAD = 0.012;

/** Потолок — слой штукатурки снизу перекрытия (м). Без него снизу видна текстура пола этажа выше. */
export const CEILING_T = 0.012;
const CEILING_COLOR = '#f4f2ee';

export function stairRise3D(project, stair) {
  const lvl = getLevel(project, stair.levelId);
  return lvl ? levelWallHeight(lvl) : 3;
}

/**
 * Край перекрытия над наклонными стенами: плита лежит в их толще, и ниже пола её торец отступает вместе с ними.
 * @returns функция для moveGeometry или null — стены нижнего этажа вертикальны
 */
export function underLean(project, below) {
  const lean = below && levelLean(project, below.id);
  return lean && ((q) => (q[1] < lean.base + lean.H - 1e-4 ? lean.along(q, 1, lean.part(q[1])) : q));
}

/** Полы комнат. На этажах выше первого — с вырезами под лестницы снизу. */
export function buildFloors(project, level, base, index) {
  const group = new THREE.Group();
  const below = levelBelow(project, level.id);
  const cut = floorCutter(project, level.id, STAIR_HOLE_PAD);
  // нижний этаж над землёй — пол на засыпке до земли; подвал — на бетонной плите
  // на сваях под домом просвет: пол первого этажа — плита, а не засыпка
  const open = index === 0 && foundationOf(project).info.open && !isBasement(level);
  const y0 = index === 0 ? (base > 0.01 ? (open ? Math.max(0, base - 0.25) : 0) : base - 0.1) : base - ((repeatOf(project, level) > 1 ? level : below)?.slab ?? 0.25);
  const lean = index > 0 && underLean(project, below);
  for (const room of project.rooms.filter((r) => r.levelId === level.id)) {
    // проёмы, лестницы и шахты могут разрезать пол комнаты на несколько кусков или убрать его совсем
    const parts = cut(room.points);
    const slab = (from, to) => ((g) => (lean ? moveGeometry(g, lean) : g))(mergeGeometries(parts.map((p) => extrudePolygon(p.outer, from, to, p.holes)).filter(Boolean)));
    // чистый пол на несколько миллиметров выше верха стен этажа ниже и цоколя: иначе
    // их верхние грани лежат в одной плоскости с полом и «моргают» (z-fighting)
    // перекрытие над этажом ниже: снизу — белый потолок, а не пол этого этажа
    const ceiling = index > 0;
    let geo = slab(ceiling ? y0 + CEILING_T : y0, base + FLOOR_LIFT);
    if (!geo) continue;
    const color = (FLOOR_MATERIALS[room.floor] || FLOOR_MATERIALS.laminate).color;
    if (TEX.on) geo = planarUV(geo);
    const own = TEX.on && roomMaterial(project, room, 'floorPhoto');
    group.add(mesh(geo, own ? photoMat(own, 0.55) : mat(color, { roughness: 0.7, map: FLOOR_TEXTURE[room.floor] || 'laminate' }), { kind: 'room', id: room.id }, { cast: index > 0 }));
    if (ceiling) {
      const ceil = slab(y0, y0 + CEILING_T);
      if (ceil) group.add(mesh(ceil, mat(CEILING_COLOR, { roughness: 0.92 }), { kind: 'room', id: room.id }, { cast: true }));
    }
  }
  // дно котлована под подвалом — бетонная плита по пятну стен
  if (isBasement(level)) {
    // по всем пятнам подвала, в том числе пока стены не замкнуты (см. excavation.js)
    const slabs = basementShapes(project, level).map((fp) => extrudePolygon(fp, base - 0.35, base - 0.015));
    const geo = mergeGeometries(slabs);
    if (geo) group.add(mesh(geo, mat('#a29d95', { roughness: 0.95 }), null, { cast: false }));
  }
  return group;
}

/**
 * Потолки верхних этажей под крышей: плита на высоте этажа над комнатами, над которыми
 * нет этажа выше. Прячется вместе с крышей (разрез, кнопка «Крыши»). У мансарды
 * потолок — сами скаты, у террасы на крыше крыши нет — им потолок не нужен.
 * @returns {Array<{ group: THREE.Group, levelIndex: number }>}
 */
export function buildTopCeilings(project) {
  const out = [];
  project.levels.forEach((level, i) => {
    if (isAttic(level) || !project.roofs.some((r) => r.levelId === level.id)) return;
    const base = levelElevation(project, level.id, repeatOf(project, level) - 1);
    const above = project.levels[i + 1];
    const upperRooms = above ? project.rooms.filter((r) => r.levelId === above.id) : [];
    const y0 = base + level.height;
    const geos = [];
    const lean = levelLean(project, level.id);
    const lights = skylightHoles(project, level.id);
    for (const room of project.rooms.filter((r) => r.levelId === level.id)) {
      // открытая часть крыши-террасы — под небом: потолок только там, где над ней крыша
      for (const part of roomUnderRoof(project, room).parts) {
        // под полом этажа выше его перекрытие и есть потолок
        const cuts = [...lights, ...upperRooms.map((u) => u.points)];
        for (const p of cuts.length ? cutPolygon(part, cuts) : [{ outer: part, holes: [] }]) {
          const g = extrudePolygon(p.outer, y0, y0 + Math.max(0.05, level.slab ?? 0.25) - 0.01, p.holes);
          // верх плиты — на стенах, которые за её толщину ушли дальше
          if (g) geos.push(lean ? moveGeometry(g, (q) => (q[1] > y0 + 1e-4 ? lean.along(q, lean.part(y0), lean.part(q[1])) : q)) : g);
        }
      }
    }
    const geo = mergeGeometries(geos);
    if (!geo) return;
    const group = new THREE.Group();
    group.add(mesh(geo, mat(CEILING_COLOR, { roughness: 0.92 }), null, { cast: true }));
    out.push({ group, levelIndex: i });
  });
  return out;
}

export const BASEBOARD_H = 0.07;
export const BASEBOARD_T = 0.014;

/**
 * Плинтусы по низу стен в комнатах: полоса 7 × 1,4 см вдоль внутренних граней стен,
 * с разрывами под двери и проёмы без порога. Без плинтусов комната выглядит «нарисованной».
 */
export function buildBaseboards(project, level, base) {
  const walls = project.walls.filter((w) => w.levelId === level.id && !wallType(w).glass);
  const geos = alongRoomWalls(project, level, walls, (o) => (o.sill ?? 0) <= 0.05, BASEBOARD_T, (len) => new THREE.BoxGeometry(len, BASEBOARD_H, BASEBOARD_T), base + FLOOR_LIFT + BASEBOARD_H / 2, undefined, undefined, voidCut(project, level));
  const geo = mergeGeometries(geos);
  if (!geo) return null;
  return mesh(geo, mat('#f1eee8', { roughness: 0.45 }), null, { cast: false });
}

/** Толщина слоя обоев и плитки на стене, м. */
const PAPER_T = 0.004;

/**
 * Свои обои или плитка на стенах комнаты: тонкий слой поверх стен. Стена режется по
 * высотам проёмов на полосы — у каждой свои разрывы у окон и дверей.
 */
export function buildRoomPapers(project, level, base) {
  if (!TEX.on) return null;
  const walls = project.walls.filter((w) => w.levelId === level.id && !wallType(w).glass);
  const ids = new Set(walls.map((w) => w.id));
  const top = isAttic(level) ? kneeWall(level) : level.height;
  const ops = project.openings.filter((o) => ids.has(o.wallId)).map((o) => ({ o, y0: o.kind === 'window' ? o.sill || 0 : 0, y1: (o.kind === 'window' ? o.sill || 0 : 0) + o.height }));
  const ys = [...new Set([0, top, ...ops.flatMap((e) => [e.y0, e.y1])].map((y) => Math.round(y * 1e4) / 1e4))].filter((y) => y >= 0 && y <= top).sort((a, b) => a - b);
  const group = new THREE.Group();
  for (const room of project.rooms.filter((r) => r.levelId === level.id)) {
    const own = roomMaterial(project, room, 'wallPhoto');
    if (!own) continue;
    const geos = [];
    for (let i = 0; i + 1 < ys.length; i++) {
      const [y0, y1] = [ys[i], ys[i + 1]];
      const cuts = new Set(ops.filter((e) => e.y0 < y1 - 1e-3 && e.y1 > y0 + 1e-3).map((e) => e.o));
      geos.push(...alongRoomWalls(project, level, walls, (o) => cuts.has(o), PAPER_T, (len) => new THREE.BoxGeometry(len, y1 - y0, PAPER_T), base + (y0 + y1) / 2, [room], 0));
    }
    const geo = planarUV(mergeGeometries(geos));
    if (geo) group.add(mesh(geo, photoMat(own, 0.8), { kind: 'room', id: room.id }, { cast: false }));
  }
  return group.children.length ? group : null;
}

/** Потолочный плинтус: полоса со скосом 6 × 6 см. */
const CORNICE = 0.06;
/** Зазор до потолка: грани не должны совпадать (мерцание). */
const CORNICE_GAP = 0.004;

/**
 * Потолочные плинтусы — там, где потолок ровный: над этажом есть перекрытие или крыша
 * с потолком. У мансарды потолок — скаты, у террасы на крыше его нет.
 */
export function buildCornices(project, level, base) {
  const holes = voidCut(project, project.levels[project.levels.indexOf(level) + 1]);
  const next = project.levels[project.levels.indexOf(level) + 1];
  const upper = next ? project.rooms.filter((r) => r.levelId === next.id) : [];
  const slabs = next ? openSlabs(project, next.id) : null;
  const covered = (room) => deckAt(slabs, polygonLabelPoint(room.points)) || roomUnderRoof(project, room).share === 1 || upper.some((u) => pointInPolygon(polygonLabelPoint(room.points), u.points));
  const rooms = project.rooms.filter((r) => r.levelId === level.id && covered(r));
  if (isAttic(level) || !rooms.length) return null;
  const top = level.height; // до низа перекрытия
  const walls = project.walls.filter((w) => w.levelId === level.id && !wallType(w).glass && (w.height ?? top) >= top - 0.01);
  const shape = (len, sign) => {
    const g = new THREE.BoxGeometry(len, CORNICE, CORNICE);
    const pos = g.attributes.position;
    // нижнее ребро со стороны комнаты уводим к стене — получается скос
    for (let i = 0; i < pos.count; i++) if (pos.getY(i) < 0 && pos.getZ(i) * sign > 0) pos.setZ(i, -sign * (CORNICE / 2 - 0.012));
    const flat = g.toNonIndexed();
    flat.computeVertexNormals();
    return flat;
  };
  const reaches = (o) => (o.sill ?? 0) + o.height > top - CORNICE - 0.02;
  const geo = mergeGeometries(alongRoomWalls(project, level, walls, reaches, CORNICE, shape, base + top - CORNICE / 2 - CORNICE_GAP, rooms, 0.02, holes));
  if (!geo) return null;
  return mesh(geo, mat('#f6f4f0', { roughness: 0.7 }), null, { cast: false });
}

/**
 * Полосы вдоль внутренних граней стен каждой комнаты, с разрывами у проёмов.
 * @param cutsAt — (проём) => рвётся ли полоса на нём
 * @param make — (длина, сторона) => геометрия полосы вдоль X; сторона +1 / −1 — куда по Z комната
 */
/** Где над проёмом нет перекрытия: (точка) => пусто ли там. null — проёмов у этажа нет. */
function voidCut(project, level) {
  const list = level ? voidsOf(project, level.id) : [];
  return list.length ? (p) => list.some((v) => pointInPolygon(p, v.points)) : null;
}

/** Отрезок [a, b] без мест, где skip(s) истинно. */
function without([a, b], skip) {
  const n = Math.max(1, Math.ceil((b - a) / 0.1));
  const out = [];
  let from = null;
  for (let i = 0; i <= n; i++) {
    const on = i < n && !skip(a + ((i + 0.5) * (b - a)) / n);
    if (on && from === null) from = a + (i * (b - a)) / n;
    if (!on && from !== null) {
      out.push([from, a + (i * (b - a)) / n]);
      from = null;
    }
  }
  return out;
}

function alongRoomWalls(project, level, walls, cutsAt, thickness, make, y, rooms = project.rooms.filter((r) => r.levelId === level.id), pad = 0.02, hole = null) {
  if (!walls.length) return [];
  const doorsOf = new Map();
  for (const o of project.openings) {
    if (!cutsAt(o)) continue;
    if (!doorsOf.has(o.wallId)) doorsOf.set(o.wallId, []);
    doorsOf.get(o.wallId).push(o);
  }
  const lean = levelLean(project, level.id);
  const geos = [];
  const TOL = 0.015;
  for (const room of rooms) {
    const pts = room.points;
    if (pts.length < 3) continue;
    const ccw = polygonSignedArea(pts) > 0;
    const hosts = pts.map((a, i) => {
      const b = pts[(i + 1) % pts.length];
      return walls.filter((w) => projectOnSegment(a, { x: w.x1, y: w.y1 }, { x: w.x2, y: w.y2 }).dist < TOL && projectOnSegment(b, { x: w.x1, y: w.y1 }, { x: w.x2, y: w.y2 }).dist < TOL);
    });
    const halfOf = (i) => Math.max(...hosts[(i + pts.length) % pts.length].map((w) => w.thickness / 2), 0);
    // угол комнаты: внутренний — полоса короче на полтолщины соседней стены, внешний — длиннее
    const corner = (i) => {
      const [p, q, r] = [pts[(i - 1 + pts.length) % pts.length], pts[i % pts.length], pts[(i + 1) % pts.length]];
      const turn = ((q.x - p.x) * (r.y - q.y) - (q.y - p.y) * (r.x - q.x)) * (ccw ? 1 : -1);
      const len = Math.hypot(q.x - p.x, q.y - p.y) * Math.hypot(r.x - q.x, r.y - q.y) || 1;
      return Math.abs(turn / len) < 0.05 ? 0 : Math.sign(turn);
    };
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      const L = Math.hypot(b.x - a.x, b.y - a.y);
      if (L < 0.2) continue;
      const host = hosts[i];
      if (!host.length) continue;
      const half = Math.max(...host.map((w) => w.thickness / 2));
      const dx = (b.x - a.x) / L;
      const dy = (b.y - a.y) / L;
      // внутренняя нормаль ребра комнаты
      const nx = ccw ? -dy : dy;
      const ny = ccw ? dx : -dx;
      // разрывы под двери: интервалы вдоль ребра
      const cuts = [];
      for (const w of host) {
        const wl = Math.hypot(w.x2 - w.x1, w.y2 - w.y1) || 1;
        const wdx = (w.x2 - w.x1) / wl;
        const wdy = (w.y2 - w.y1) / wl;
        for (const o of doorsOf.get(w.id) || []) {
          const s0 = (w.x1 + wdx * (o.t - o.width / 2) - a.x) * dx + (w.y1 + wdy * (o.t - o.width / 2) - a.y) * dy;
          const s1 = (w.x1 + wdx * (o.t + o.width / 2) - a.x) * dx + (w.y1 + wdy * (o.t + o.width / 2) - a.y) * dy;
          cuts.push([Math.min(s0, s1) - pad, Math.max(s0, s1) + pad]);
        }
      }
      cuts.sort((p, q) => p[0] - q[0]);
      // ребро идёт по осям стен — концы подгоняем под грани соседних стен
      const shell = lean && host.map((w) => lean.edgeOf(w.id)).find(Boolean);
      // полоса вдоль перегородки дотягивается до стены, уходящей наружу; лишнее срежет сама стена
      const more = (p, k) => (lean && !shell ? lean.extension(p, { x: dx * k, y: dy * k }) : 0);
      let from = corner(i) * halfOf(i - 1) - more(a, -1);
      const to = L - corner(i + 1) * halfOf(i + 1) + more(b, 1);
      const runs = [];
      for (const [c0, c1] of cuts) {
        if (c1 <= from) continue;
        if (c0 >= to) break;
        if (c0 > from) runs.push([from, c0]);
        from = Math.max(from, c1);
      }
      if (to > from) runs.push([from, to]);
      const off = half + thickness / 2 + 0.001;
      // над проёмом в перекрытии полосе не к чему прилегать
      const solid = hole ? runs.flatMap((r) => without(r, (s) => hole({ x: a.x + dx * s + nx * (off + 0.1), y: a.y + dy * s + ny * (off + 0.1) }))) : runs;
      for (const [r0, r1] of solid) {
        if (r1 - r0 < 0.05) continue;
        const len = r1 - r0;
        const g = make(len, ccw ? 1 : -1);
        g.rotateY(-Math.atan2(dy, dx));
        const mid = (r0 + r1) / 2;
        g.translate(a.x + dx * mid + nx * off, y, a.y + dy * mid + ny * off);
        if (!lean) geos.push(g);
        else if (shell) geos.push(moveGeometry(g, (q) => lean.move(shell, q)));
        else {
          const cut = solidsGeometry(lean.trim(geometrySolid(g), [r0, r1].map((s) => ({ x: a.x + dx * s + nx * off, y: a.y + dy * s + ny * off }))));
          if (cut) geos.push(cut);
        }
      }
    }
  }
  return geos;
}

/**
 * Лестницы трёх конструкций:
 *  solid    — монолитный марш: каждая ступень — сплошной блок до пола;
 *  stringer — открытые проступи на двух наклонных косоурах, площадки на стойках;
 *  floating — консольные «парящие» проступи без опор (крепятся к стене).
 * Винтовая — тонкие проступи вокруг стойки.
 */
export function buildStairs(project, levelId, base) {
  const group = new THREE.Group();
  for (const s of project.stairs.filter((x) => x.levelId === levelId)) {
    if (isEscalator(s)) {
      group.add(buildEscalator(s, stairRise3D(project, s), base, { kind: 'stair', id: s.id }));
      continue;
    }
    const lay = stairLayout(s, stairRise3D(project, s));
    const style = stairStyle(s);
    const geos = [];
    if (s.shape === 'spiral') {
      for (const st of lay.steps) geos.push(extrudePolygon(st.poly, base + st.top - 0.05, base + st.top));
      geos.push(cylinder(0.06, lay.risers * lay.riser + 0.9, s.x, base, s.y, 12));
    } else if (style === 'solid') {
      for (const st of lay.steps) geos.push(extrudePolygon(st.poly, base, base + st.top));
    } else {
      for (const st of lay.steps) {
        const th = st.landing ? TREAD.landing : TREAD[style];
        geos.push(extrudePolygon(st.poly, base + st.top - th, base + st.top));
        // площадка на косоурах стоит на четырёх тонких стойках
        if (st.landing && style === 'stringer') geos.push(...landingPosts(st.poly, base, base + st.top - th));
      }
      if (style === 'stringer') geos.push(...stringers(lay.steps, base));
    }
    const geo = mergeGeometries(geos.filter(Boolean));
    if (!geo) continue;
    const m = mesh(geo, mat(s.color || COLORS.stair, { roughness: 0.6 }), { kind: 'stair', id: s.id });
    m.userData.edges = true;
    group.add(m);
    // перила со свободных сторон маршей и площадок; лестница, стоящая прямо
    // над этой (марш в марш), не должна оставлять свои перила внутри неё
    const rails = stairRails(s, lay, wallPolys(project, levelId), null, { blocked: stairFootprintsAbove(project, s) });
    if (rails.sides.length) {
      const look = railLook(s);
      group.add(railingMesh(rails.sides.map((l) => l.map((p) => ({ ...p, h: base + p.h }))), look.height, { kind: 'stair', id: s.id }, look));
    }
  }
  return group;
}

/** Ограждение проёмов в перекрытии этого этажа над лестницами с этажа ниже. */
export function buildStairGuards(project, levelId, base) {
  const group = new THREE.Group();
  const upper = wallPolys(project, levelId);
  // края проёмов в перекрытии и эскалаторов: стекло, если не выбрано другое
  for (const g of floorGuards(project, levelId, upper)) {
    const look = railLook(g.void || {}, { style: 'glass', height: VOID_RAIL });
    const ref = g.void ? { kind: 'void', id: g.void.id } : { kind: 'stair', id: g.stair.id };
    group.add(railingMesh(g.lines.map((l) => l.map((p) => ({ ...p, h: base + FLOOR_LIFT }))), Math.max(GUARD_HEIGHT, look.height), ref, look));
  }
  const under = stairsUnder(project, levelId);
  if (!under.length) return group;
  const floor = floorAt(project, levelId);
  for (const { stair: s, lay } of under) {
    // лестница этого этажа может стоять прямо над проёмом — забор сквозь неё не ставим
    const { guards } = stairRails(s, lay, [], upper, { blocked: stairFootprintsOverOpening(project, levelId, lay.outline), floorAt: floor });
    // ограждение проёма — в стиле перил своей лестницы, не ниже 0,95 м
    const look = railLook(s);
    if (guards.length) group.add(railingMesh(guards.map((l) => l.map((p) => ({ ...p, h: base + FLOOR_LIFT }))), Math.max(GUARD_HEIGHT, look.height), { kind: 'stair', id: s.id }, look));
  }
  return group;
}

/** Многоугольники стен этажа (для поиска свободных сторон лестницы). */
export function wallPolys(project, levelId) {
  return [...computeWallGeometry(project.walls.filter((w) => w.levelId === levelId)).values()].map((g) => g.poly);
}

const STRINGER_T = 0.05; // толщина косоура

/** Косоуры каждого марша: две наклонные доски под краями проступей. */
function stringers(steps, base) {
  const out = [];
  let prevTop = 0;
  let run = [];
  const flush = () => {
    if (run.length >= 2) out.push(...runStringers(run, base, prevTop));
    if (run.length) prevTop = run[run.length - 1].top;
    run = [];
  };
  for (const st of steps) {
    if (st.landing) {
      flush();
      prevTop = st.top;
    } else run.push(st);
  }
  flush();
  return out;
}

function runStringers(run, base, yStart) {
  const c0 = centroid(run[0].poly);
  const c1 = centroid(run[run.length - 1].poly);
  let dx = c1.x - c0.x;
  let dy = c1.y - c0.y;
  const L = Math.hypot(dx, dy);
  if (L < 1e-3) return [];
  dx /= L;
  dy /= L;
  const vx = -dy;
  const vy = dx;
  let u0 = Infinity;
  let u1 = -Infinity;
  let w0 = Infinity;
  let w1 = -Infinity;
  for (const st of run) {
    for (const p of st.poly) {
      const u = p.x * dx + p.y * dy;
      const w = p.x * vx + p.y * vy;
      u0 = Math.min(u0, u);
      u1 = Math.max(u1, u);
      w0 = Math.min(w0, w);
      w1 = Math.max(w1, w);
    }
  }
  const depth = (u1 - u0) / run.length;
  const th = TREAD.stringer;
  const t1 = run[0].top;
  const tN = run[run.length - 1].top;
  const slope = (tN - t1) / Math.max(0.05, u1 - u0 - depth);
  const yA = Math.max(yStart, t1 - th - (slope * depth) / 2);
  const yB = tN - th;
  const k = (yB - yA) / Math.max(0.05, u1 - u0);
  // сечение в плоскости (u, высота): низ упирается в пол или площадку
  let shape;
  if (yA - STRINGER_D < yStart) {
    const uC = Math.min(u1, u0 + (yStart - (yA - STRINGER_D)) / Math.max(1e-3, k));
    shape = [
      [u0, yStart],
      [u0, yA],
      [u1, yB],
      [u1, Math.max(yStart, yB - STRINGER_D)],
      [uC, yStart],
    ];
  } else {
    shape = [
      [u0, yA - STRINGER_D],
      [u0, yA],
      [u1, yB],
      [u1, yB - STRINGER_D],
    ];
  }
  const out = [];
  for (const w of [w0, w1 - STRINGER_T]) {
    const poly = shape.map(([u, y]) => ({ x: dx * u + vx * w, y: base + y, z: dy * u + vy * w }));
    out.push(prism3D(poly, { x: vx * STRINGER_T, y: 0, z: vy * STRINGER_T }));
  }
  return out;
}

function landingPosts(poly, y0, y1) {
  if (y1 - y0 < 0.1) return [];
  const c = centroid(poly);
  return poly.map((p) => {
    const L = Math.hypot(c.x - p.x, c.y - p.y) || 1;
    const k = Math.min(0.06, L / 2) / L;
    return box(0.06, y1 - y0, 0.06, p.x + (c.x - p.x) * k, y0, p.y + (c.y - p.y) * k);
  });
}

function centroid(poly) {
  let x = 0;
  let y = 0;
  for (const p of poly) {
    x += p.x;
    y += p.y;
  }
  return { x: x / poly.length, y: y / poly.length };
}
