/**
 * Простой физический мир для манекена, собранный прямо из проекта (а не из 3D-сетки):
 * вертикальные призмы «многоугольник в плане × диапазон высот».
 *
 *  - стены (куски между проёмами), цоколь, стекло окон, закрытые двери;
 *  - полы этажей с вырезами под лестницы, ступени лестниц и крыльца;
 *  - наклонные стены — выпуклые тела: на высоте манекена берётся их тень на план (_shape);
 *  - мебель, стволы деревьев, стойки беседок, забор.
 *
 * Координаты: x, z — план (z = y плана), y — высота над землёй.
 */
import { isDugPool, poolDepth, poolHole, poolSteps, poolRims, poolWater } from '../../geometry/pool.js';
import { isPodium, podiumSolids } from '../../geometry/podium.js';
import { catalogItem } from '../../model/catalog.js';
import { computeWallGeometry, wallPieces3D, clipWallRange } from '../../geometry/wallGeometry.js';
import { stairLayout } from '../../geometry/stairGeometry.js';
import { stairsUnder } from '../../geometry/stairHoles.js';
import { floorAt, floorCutter, floorGuards } from '../../geometry/floorHoles.js';
import { balustradeLines, escalatorSolids, HANDRAIL, isEscalator, isMovingWalk, walkAsBelt } from '../../geometry/escalator.js';
import { railLook } from '../../model/railings.js';
import { levelLean } from '../../geometry/lean.js';
import { mapSolid, prism, solidRange, solidShadow } from '../../geometry/convexSolid.js';
import { porchSteps } from '../../geometry/porch.js';
import { pointInPolygon, projectOnSegment, rectCorners, circlePolygon, bboxOf, toWorld } from '../../core/geometry.js';
import { levelElevation, wallHeight, levelBelow, levelTop, groundLevel, isBasement, levelStep, repeatOf, SITE_LEVEL } from '../../model/project.js';
import { excavationOutlines, inExcavation, basementShapes } from '../../geometry/excavation.js';
import { itemFoot, itemSolids } from '../../geometry/itemSolids.js';
import { itemElevation } from '../../model/layers.js';
import { isLift, liftSolids } from '../../geometry/lift.js';
import { cellarEntries, RAIL_H } from '../../geometry/cellarEntry.js';
import { terrainOf, isHeightMark } from '../../geometry/terrain.js';
import { fenceRuns } from '../../geometry/fence.js';
import { isFenceGate } from '../../model/fence.js';
import { openingLook } from '../../model/openings.js';
import { roofPlanes, roofHeightAt } from '../../geometry/roofGeometry.js';
import { roofYards, storeysAbove } from '../../geometry/roofClip.js';
import { TERRACE_RAIL_H, openSlabs } from '../../geometry/openSlabs.js';
import { stairStyle, TREAD } from '../../model/defaults.js';
import { stairRails, RAIL_HEIGHT, GUARD_HEIGHT, stairFootprintsAbove, stairFootprintsOverOpening } from '../../geometry/stairRails.js';
import { stairRise3D, wallPolys } from '../builders/buildStructure.js';

/** Предметы, сквозь которые можно пройти, — только опора (ковёр) или вовсе ничего. */
const FLAT = new Set(['rug', 'round_rug', 'yoga_mat', 'parking_place']);
/** Полоса высот для поиска тел в высотке, м. */
const BAND = 8;
const POSTS = new Set(['gazebo', 'greenhouse', 'playground']);
const SOLID_MEP = new Set(['water_heater', 'el_panel', 'heat_pump', 'pump_station']);
const SIDES = new Set(['garden_arch', 'clothesline']);
/** Сквозь это нельзя ни сесть, ни залезть на предмет с другой стороны. */
const BARRIER = new Set(['wall', 'glass', 'door', 'fence']);
const TRUNK = new Set(['tree', 'conifer', 'fruit_tree', 'sun_umbrella']); // мешает только ствол или стойка


export class CollisionWorld {
  /** skip(ref) — объект спрятан: сквозь него можно пройти. */
  constructor(project, { doorPassable = () => false, skip = () => false } = {}) {
    this.solids = [];
    this.pools = [];
    this.pits = [];
    this.levels = [];
    this.roofs = [];
    this.terrain = null;
    this.groundId = null;
    this.minY = 0;
    this.doorPassable = doorPassable;
    this.skip = skip;
    if (project) this.build(project); // без проекта — мир города: тела собирает CityWorld
  }

  _add(poly, y0, y1, info = {}) {
    if (!poly || poly.length < 3 || y1 - y0 < 1e-4) return;
    if (info.ref && this.skip(info.ref)) return;
    const bb = bboxOf(poly);
    this.solids.push({ poly, holes: info.holes || null, y0, y1, bb, kind: info.kind || 'solid', ref: info.ref || null, doorId: info.doorId || null, noSide: !!info.noSide, drape: info.drape ?? null, tilt: info.tilt || null, belt: info.belt || null, levelId: info.levelId ?? this._lvl, site: !!this._site });
  }

  /** Выпуклое тело (наклонная стена, срезанная ею перегородка). */
  _addSolid(solid, info) {
    if (!solid.length) return;
    const [y0, y1] = solidRange(solid);
    const poly = solidShadow(solid, y0, y1);
    const before = this.solids.length;
    this._add(poly, y0, y1, info);
    if (this.solids.length > before) this.solids.at(-1).solid = solid;
  }

  /** Контур тела в плане между высотами: у отвесных — всегда один. */
  _shape(s, y0, y1) {
    return s.solid ? solidShadow(s.solid, y0, y1) : s.poly;
  }

  build(project) {
    for (const _ of this.buildSteps(project)); // eslint-disable-line no-unused-vars
  }

  /** То же понемногу: стен в большом здании сотни. */
  *buildSteps(project) {
    this._project = project;
    this.solids = [];
    this.bands = new Map(); // высота → тела рядом (_near)
    this._site = false;
    this.levels = project.levels.map((l) => ({ id: l.id, base: levelElevation(project, l.id), step: levelStep(l), repeat: repeatOf(project, l) }));
    // котлованы под подвалами: там нет грунта на отметке 0
    this.pits = excavationOutlines(project);
    // рельеф участка: земля и объекты участка — на своей высоте
    this.terrain = terrainOf(project);
    // самое низкое место, где можно стоять: ниже него манекен считается провалившимся
    this.minY = Math.min(0, this.terrain?.min ?? 0, ...this.levels.map((l) => l.base));
    // скаты крыш — «потолок» мансарды: под низким скатом не пройти во весь рост
    this.roofs = project.roofs.map((r) => ({ ...roofPlanes(r, levelTop(project, r.levelId)), above: [...storeysAbove(project, r), ...roofYards(project, r)] }));
    const ground = groundLevel(project);
    this.groundId = ground?.id ?? project.levels[0]?.id ?? null;
    let n = 0;
    for (const [i, level] of project.levels.entries()) {
      const base = levelElevation(project, level.id);
      const from = this.solids.length;
      this._lvl = level.id; // все тела этажа помнят свой этаж — по опоре под ногами видно, где манекен
      const walls = project.walls.filter((w) => w.levelId === level.id);
      const geoms = computeWallGeometry(walls);
      const lean = levelLean(project, level.id);
      const ops = new Map();
      for (const o of project.openings) {
        if (!ops.has(o.wallId)) ops.set(o.wallId, []);
        ops.get(o.wallId).push(o);
      }

      // стены и проёмы
      for (const g of geoms.values()) {
        if (++n % 25 === 0) yield;
        const h = wallHeight(project, g.wall);
        const side = lean?.edgeOf(g.wall.id);
        const list = side ? lean.fit(ops.get(g.wall.id) || []) : ops.get(g.wall.id) || [];
        const wall = { kind: 'wall', ref: { kind: 'wall', id: g.wall.id } };
        if (lean) for (const p of lean.wallSolids(g, list, h)) this._addSolid(p.solid, wall);
        else for (const p of wallPieces3D(g, list, h)) this._add(p.poly, base + p.y0, base + p.y1, wall);
        // стёкла и полотна кренятся вместе со стеной
        const fill = (poly, y0, y1, info) => (side ? this._addSolid(mapSolid(prism(poly, y0, y1), (q) => lean.move(side, q)), info) : this._add(poly, y0, y1, info));
        if (i === 0 && g.wall.kind === 'exterior' && base > 0.01) this._add(g.poly, 0, base, { kind: 'wall' });
        for (const o of list) {
          const poly = clipWallRange(g, o.t - o.width / 2, o.t + o.width / 2);
          const top = Math.min(o.sill + o.height, h);
          const ref = { kind: 'opening', id: o.id };
          if (o.kind === 'window') fill(poly, base + o.sill, base + top, { kind: 'glass', ref });
          else if (o.kind === 'door') {
            // открывается только сама дверь: боковое остекление и фрамуга — глухое стекло
            const look = openingLook(o);
            const s0 = o.t - o.width / 2;
            const s1 = o.t + o.width / 2;
            const doorTop = top - look.transom;
            fill(clipWallRange(g, s0 + look.side.left, s1 - look.side.right), base + o.sill, base + doorTop, { kind: 'door', doorId: o.id, ref });
            if (look.side.left) fill(clipWallRange(g, s0, s0 + look.side.left), base + o.sill, base + doorTop, { kind: 'glass', ref });
            if (look.side.right) fill(clipWallRange(g, s1 - look.side.right, s1), base + o.sill, base + doorTop, { kind: 'glass', ref });
            if (look.transom > 0) fill(poly, base + doorTop, base + top, { kind: 'glass', ref });
          }
          // порог под дверью: пол между комнатами не обрывается в толще стены
          if (o.kind !== 'window' && o.sill < 0.05) {
            if (i === 0 && g.wall.kind === 'exterior' && base > 0.01) this._add(poly, 0, base, { kind: 'floor', noSide: true });
            else this._add(poly, base - 0.06, base, { kind: 'floor', noSide: true });
          }
        }
      }
      if (level === ground) for (const st of porchSteps(project, level.id, geoms, base)) this._add(st.poly, 0, st.top, { kind: 'porch' });
      // дно котлована подвала
      if (isBasement(level)) for (const fp of basementShapes(project, level)) this._add(fp, base - 0.35, base - 0.015, { kind: 'floor', noSide: true });

      // полы с вырезами под лестницы с этажа ниже
      const below = levelBelow(project, level.id);
      const under = stairsUnder(project, level.id);
      const cut = floorCutter(project, level.id);
      const y0 = i === 0 ? (base > 0.01 ? 0 : base - 0.1) : base - ((repeatOf(project, level) > 1 ? level : below)?.slab ?? 0.25);
      for (const room of project.rooms.filter((r) => r.levelId === level.id)) {
        for (const part of cut(room.points)) this._add(part.outer, y0, base, { kind: 'floor', holes: part.holes, noSide: true, ref: { kind: 'room', id: room.id } });
      }

      // лестницы
      for (const s of project.stairs.filter((x) => x.levelId === level.id)) {
        if (isEscalator(s)) {
          this._addBelt(s, stairRise3D(project, s), base, { kind: 'stair', id: s.id });
          continue;
        }
        const lay = stairLayout(s, stairRise3D(project, s));
        const style = stairStyle(s);
        for (const st of lay.steps) {
          // открытая лестница — только проступи: под высокой частью марша можно пройти
          const th = style === 'solid' ? st.top : st.thin ? 0.05 : st.landing ? TREAD.landing : TREAD[style];
          this._add(st.poly, base + st.top - th, base + st.top, { kind: 'stair', ref: { kind: 'stair', id: s.id } });
        }
        // перила марша — не упасть с лестницы вбок (без перил лестницы, стоящей сверху)
        const rails = stairRails(s, lay, wallPolys(project, level.id), null, { blocked: stairFootprintsAbove(project, s) });
        for (const l of rails.sides) this._addRail(l, base, RAIL_HEIGHT + 0.1);
      }
      // ограждение проёмов над лестницами с этажа ниже
      if (under.length) {
        const upper = wallPolys(project, level.id);
        const floor = floorAt(project, level.id);
        for (const { stair: s, lay } of under) {
          const { guards } = stairRails(s, lay, [], upper, { blocked: stairFootprintsOverOpening(project, level.id, lay.outline), floorAt: floor });
          for (const l of guards) this._addRail(l.map((p) => ({ ...p, h: 0 })), base, GUARD_HEIGHT + 0.05);
        }
      }
      // ограда по краям проёмов в перекрытии и эскалаторов
      for (const g of floorGuards(project, level.id, wallPolys(project, level.id))) {
        for (const l of g.lines) this._addRail(l.map((p) => ({ ...p, h: 0 })), base, Math.max(GUARD_HEIGHT, railLook(g.void || {}, { height: 1.05 }).height) + 0.05);
      }

      // мебель этажа
      for (const it of project.items.filter((x) => x.levelId === level.id)) this._addItem(it, base, level);
      // повторы типового этажа — те же тела выше на шаг этажа
      const own = this.solids.slice(from);
      for (let k = 1; k < repeatOf(project, level); k++) for (const s of own) this.solids.push({ ...s, y0: s.y0 + k * levelStep(level), y1: s.y1 + k * levelStep(level) });
      // террасы на уступах с оградой и низ нависающей части — только у нижнего из повторов
      const slabs = openSlabs(project, level.id);
      if (slabs) {
        for (const p of slabs.decks) this._add(p.outer, y0, base, { kind: 'floor', holes: p.holes, noSide: true });
        for (const p of slabs.coping) this._add(p.outer, y0, base + 0.03, { kind: 'floor', holes: p.holes, noSide: true });
        for (const p of slabs.lips) this._add(p.outer, y0, base, { kind: 'floor', holes: p.holes, noSide: true });
        for (const l of slabs.rails) this._addRail(l.map((p) => ({ ...p, h: 0 })), base, TERRACE_RAIL_H + 0.05);
      }
      yield;
    }

    // зоны участка (терраса чуть выше газона) и объекты участка, забор — это земля первого этажа
    this._lvl = this.groundId;
    this._site = true;
    for (const z of project.zones) {
      const top = z.material === 'water' ? 0.015 : z.material === 'deck' ? 0.12 : 0.03;
      // на рельефе дорожка лежит на склоне: высота — от земли в каждой точке, а не от нуля
      this._add(z.points, 0, top, { kind: 'floor', noSide: true, drape: top, ref: { kind: 'zone', id: z.id } });
    }
    for (const it of project.items.filter((x) => x.levelId === SITE_LEVEL && !isFenceGate(x) && !isHeightMark(x))) this._addItem(it, this.groundAt(it.x, it.y));
    // приямки входов в подвал: площадка и ступени — опора, стенки с ограждением — препятствия
    for (const e of cellarEntries(project)) {
      this._add(e.landing.poly, e.base - 0.12, e.base, { kind: 'porch', noSide: true });
      for (const st of e.ramp?.slices || e.steps) this._add(st.poly, e.base - 0.12, st.top, { kind: 'porch' });
      for (const w of e.walls) this._add(w.poly, w.y0, w.rail ? RAIL_H : w.y1, { kind: 'wall' });
    }
    // забор — по пролётам (в воротах разрыв); сами ворота — «дверь»: открыты — можно пройти
    const slab = (a, c, t, h, info) => {
      const L = Math.hypot(c.x - a.x, c.y - a.y);
      if (L < 0.05) return;
      const nx = (-(c.y - a.y) / L) * t;
      const ny = ((c.x - a.x) / L) * t;
      this._add(
        [
          { x: a.x + nx, y: a.y + ny },
          { x: c.x + nx, y: c.y + ny },
          { x: c.x - nx, y: c.y - ny },
          { x: a.x - nx, y: a.y - ny },
        ],
        // на рельефе забор и ворота идут по земле: высота — от земли у середины пролёта
        this.groundAt((a.x + c.x) / 2, (a.y + c.y) / 2),
        this.groundAt((a.x + c.x) / 2, (a.y + c.y) / 2) + h,
        info,
      );
    };
    for (const run of fenceRuns(project)) slab(run.a, run.b, 0.05, run.height, { kind: 'fence' });
    for (const it of project.items) {
      if (it.levelId !== SITE_LEVEL || !isFenceGate(it)) continue;
      const r = ((it.rotation || 0) * Math.PI) / 180;
      const hx = (Math.cos(r) * it.w) / 2;
      const hy = (Math.sin(r) * it.w) / 2;
      slab({ x: it.x - hx, y: it.y - hy }, { x: it.x + hx, y: it.y + hy }, 0.06, it.h, { kind: 'door', doorId: it.id, ref: { kind: 'item', id: it.id } });
    }
  }

  /** Тонкая ограда вдоль ломаной: куски по ~0,3 м, низ — по высоте точек (h над base). */
  _addRail(line, base, height) {
    for (let i = 0; i < line.length - 1; i++) {
      const a = line[i];
      const b = line[i + 1];
      const L = Math.hypot(b.x - a.x, b.y - a.y);
      if (L < 0.02) continue;
      const nx = (-(b.y - a.y) / L) * 0.03;
      const ny = ((b.x - a.x) / L) * 0.03;
      const n = Math.max(1, Math.ceil(L / 0.3));
      for (let k = 0; k < n; k++) {
        const t0 = k / n;
        const t1 = (k + 1) / n;
        const p0 = { x: a.x + (b.x - a.x) * t0, y: a.y + (b.y - a.y) * t0 };
        const p1 = { x: a.x + (b.x - a.x) * t1, y: a.y + (b.y - a.y) * t1 };
        const h0 = Math.min(a.h + (b.h - a.h) * t0, a.h + (b.h - a.h) * t1);
        const poly = [
          { x: p0.x + nx, y: p0.y + ny },
          { x: p1.x + nx, y: p1.y + ny },
          { x: p1.x - nx, y: p1.y - ny },
          { x: p0.x - nx, y: p0.y - ny },
        ];
        this._add(poly, base + h0 + 0.02, base + h0 + height, { kind: 'rail' });
      }
    }
  }

  /** Эскалатор или траволатор: движущиеся полотна, ферма под ними и балюстрады. */
  _addBelt(o, rise, base, ref) {
    for (const s of escalatorSolids(o, rise)) this._add(s.poly, base + s.y0, base + s.y1, { kind: rise > 0.05 ? 'stair' : 'floor', ref, tilt: s.tilt, belt: s.belt });
    for (const l of balustradeLines(o, rise)) this._addRail(l, base, HANDRAIL + 0.1);
  }

  _addItem(it, base, level = null) {
    // розетки, светильники, выводы труб — сквозь них манекен проходит
    if (catalogItem(it.type)?.category === 'mep' && !SOLID_MEP.has(it.type)) return;
    if (catalogItem(it.type)?.decor) return; // картина, зеркало, вешалка — на стене, пройти не мешают
    if (catalogItem(it.type)?.roofMount) return; // мансардное окно — в кровле
    const y0 = base + (level ? itemElevation(this._project, it) : it.elevation || 0);
    const ref = { kind: 'item', id: it.id };
    const parts = itemSolids(it, itemFoot(it, base, !!level && level.id === this.groundId));
    if (parts) {
      for (const p of parts) this._add(p.poly, y0 + p.y0, y0 + p.y1, { kind: p.walk ? 'floor' : 'item', ref });
      return;
    }
    if (TRUNK.has(it.type)) {
      this._add(circlePolygon(it.x, it.y, Math.max(0.12, Math.min(it.w, it.d) * 0.06), 8), y0, y0 + it.h, { kind: 'item', ref });
      return;
    }
    if (catalogItem(it.type)?.skylight) return; // стеклянный фонарь — на кровле
    if (isMovingWalk(it)) return this._addBelt(walkAsBelt(it), 0, y0, ref);
    if (isLift(it)) {
      for (const s of liftSolids(it)) this._add(s.poly, y0 + s.y0, y0 + s.y1, s.floor ? { kind: 'floor', ref, noSide: true } : s.door ? { kind: 'door', doorId: it.id, ref } : { kind: 'wall', ref });
      return;
    }
    if (isPodium(it)) {
      for (const s of podiumSolids(it)) this._add(s.poly, y0 + s.y0, y0 + s.y1, { kind: 'floor', ref, tilt: s.tilt });
      return;
    }
    if (it.type === 'loggia') {
      // плита, крыша и три стороны до потолка: парапет и стекло
      const side = (x, y, w, d) => {
        const p = toWorld({ x, y }, it.x, it.y, it.rotation || 0);
        this._add(rectCorners(p.x, p.y, w, d, it.rotation || 0), y0, y0 + it.h, { kind: 'glass', ref });
      };
      const all = rectCorners(it.x, it.y, it.w, it.d, it.rotation || 0);
      this._add(all, y0 - 0.16, y0, { kind: 'floor', ref, noSide: true });
      this._add(all, y0 + it.h - 0.08, y0 + it.h, { kind: 'floor', ref, noSide: true });
      side(0, it.d / 2 - 0.05, it.w, 0.1);
      for (const s of [-1, 1]) side(s * (it.w / 2 - 0.05), 0, 0.1, it.d);
      return;
    }
    if (it.type === 'balcony') {
      // плита — пол, по трём сторонам — ограждение
      const pts = [
        [-it.w / 2 + 0.04, -it.d / 2 + 0.05],
        [-it.w / 2 + 0.04, it.d / 2 - 0.04],
        [it.w / 2 - 0.04, it.d / 2 - 0.04],
        [it.w / 2 - 0.04, -it.d / 2 + 0.05],
      ].map(([x, y]) => ({ ...toWorld({ x, y }, it.x, it.y, it.rotation || 0), h: 0 }));
      this._add(rectCorners(it.x, it.y, it.w, it.d, it.rotation || 0), y0 - 0.16, y0, { kind: 'floor', ref, noSide: true });
      this._addRail(pts, y0, (it.h || 1) + 0.05);
      return;
    }
    if (it.type === 'carport') {
      const corners = rectCorners(it.x, it.y, it.w - 0.2, it.d - 0.2, it.rotation || 0);
      for (const c of corners) this._add(circlePolygon(c.x, c.y, 0.08, 6), y0, y0 + it.h, { kind: 'item', ref });
      this._add(rectCorners(it.x, it.y, it.w, it.d, it.rotation || 0), y0 + it.h - 0.3, y0 + it.h, { kind: 'item', ref });
      return;
    }
    // арка, сушилка: две стойки по краям, между ними проход; у кольца — тумба сзади
    if (SIDES.has(it.type)) {
      for (const s of [-1, 1]) {
        const p = toWorld({ x: s * (it.w / 2 - 0.05), y: 0 }, it.x, it.y, it.rotation || 0);
        this._add(rectCorners(p.x, p.y, 0.1, it.type === 'garden_arch' ? it.d : 0.1, it.rotation || 0), y0, y0 + it.h, { kind: 'item', ref });
      }
      return;
    }
    if (it.type === 'basketball_hoop') {
      const p = toWorld({ x: 0, y: -it.d / 2 + 0.375 }, it.x, it.y, it.rotation || 0);
      this._add(rectCorners(p.x, p.y, 0.9, 0.75, it.rotation || 0), y0, y0 + it.h, { kind: 'item', ref });
      return;
    }
    if (POSTS.has(it.type)) {
      const corners = rectCorners(it.x, it.y, it.w - 0.2, it.d - 0.2, it.rotation || 0);
      for (const c of corners) this._add(circlePolygon(c.x, c.y, 0.08, 6), y0, y0 + it.h, { kind: 'item', ref });
      return;
    }
    if (isDugPool(it)) {
      // чаша: дно, ступени и борта — можно сойти в воду и выйти обратно
      const floor = -poolDepth(it);
      this._add(poolHole(it), floor - 0.1, floor, { kind: 'floor', ref, noSide: true });
      for (const st of poolSteps(it)) this._add(st.poly, floor, st.top, { kind: 'porch', ref });
      for (const r of poolRims(it)) this._add(r, floor, it.h, { kind: 'item', ref });
      this.pools.push({ poly: poolHole(it), y: poolWater(it) });
      this.minY = Math.min(this.minY, floor);
      return;
    }
    const poly = rectCorners(it.x, it.y, it.w, it.d, it.rotation || 0);
    const h = FLAT.has(it.type) ? 0.01 : it.h;
    this._add(poly, y0, y0 + h, { kind: FLAT.has(it.type) ? 'floor' : 'item', ref, noSide: FLAT.has(it.type) });
  }

  /**
   * Тела на высотах [y0, y1]. В высотке их десятки тысяч: перебираем только те, что рядом
   * по высоте, — списки по полосам, собираются по мере надобности.
   */
  _near(y0, y1) {
    if (this.solids.length < 2500 || !(y1 - y0 < BAND)) return this.solids;
    const k = Math.floor(y0 / BAND);
    if (!this.bands.has(k)) this.bands.set(k, this.solids.filter((s) => s.drape != null || (s.y1 >= k * BAND && s.y0 <= (k + 2) * BAND)));
    return this.bands.get(k);
  }

  _contains(s, x, z, y0 = null, y1 = y0) {
    if (x < s.bb.minX || x > s.bb.maxX || z < s.bb.minY || z > s.bb.maxY) return false;
    const p = { x, y: z };
    if (!pointInPolygon(p, s.solid && y0 != null ? this._shape(s, y0, y1) : s.poly)) return false;
    if (s.holes) for (const h of s.holes) if (pointInPolygon(p, h)) return false;
    return true;
  }

  _active(s) {
    return !(s.kind === 'door' && this.doorPassable(s.doorId));
  }

  /**
   * Опора под точкой: самая высокая поверхность не выше maxY.
   * @returns {{ y, solid }}
   */
  supportAt(x, z, maxY) {
    // земля — везде, кроме котлована подвала; ниже — «бездна», чтобы не падать вечно
    const g = this.groundAt(x, z);
    let best = maxY >= g - 1e-4 && !inExcavation(this.pits, { x, y: z }) ? { y: g, solid: null } : { y: -50, solid: null };
    const from = this._near(maxY - BAND * 0.9, maxY);
    const scan = (list) => {
      for (const s of list) {
        const top = s.tilt ? tiltTop(s, x, z) : s.drape == null ? s.y1 : g + s.drape;
        if (top > maxY + 1e-4 || top <= best.y || s.kind === 'rail' || !this._active(s)) continue;
        if (this._contains(s, x, z, s.y1 - 0.02, s.y1)) best = { y: top, solid: s };
      }
    };
    scan(from);
    // рядом опоры нет (летит вниз с крыши) — ищем до самой земли
    if (from !== this.solids && best.y < maxY - BAND * 0.9) scan(this.solids);
    return best;
  }

  /** Высота земли участка в точке (0 — ровный участок). */
  groundAt(x, z) {
    return this.terrain ? this.terrain.at(x, z) : 0;
  }

  /** Уровень воды бассейна в точке или −∞. */
  waterAt(x, z) {
    for (const p of this.pools) if (pointInPolygon({ x, y: z }, p.poly)) return p.y;
    return -Infinity;
  }

  /** Земля, на которую можно приземлиться: −∞ над котлованом подвала. */
  landAt(x, z) {
    return this.terrain && !inExcavation(this.pits, { x, y: z }) ? this.terrain.at(x, z) : -Infinity;
  }

  /** Самый низкий «потолок» над точкой выше fromY (для прыжка). */
  ceilingAt(x, z, fromY) {
    let best = Infinity;
    const near = this._near(fromY, fromY + BAND * 0.9);
    const scan = (list) => {
      for (const s of list) {
        if (s.y0 < fromY || s.y0 >= best || !this._active(s)) continue;
        if (this._contains(s, x, z, s.y0, s.y0 + 0.02)) best = s.y0;
      }
    };
    scan(near);
    if (near !== this.solids && best > fromY + BAND * 0.9) scan(this.solids);
    const r = this._roofAbove(x, z, fromY);
    return Math.min(best, r);
  }

  /** Низ ската крыши над точкой, если он выше fromY. */
  _roofAbove(x, z, fromY) {
    let best = Infinity;
    for (const rp of this.roofs) {
      if (rp.above.some((q) => pointInPolygon({ x, y: z }, q))) continue; // здесь стоит этаж выше
      const h = roofHeightAt(rp, { x, y: z }) - 0.25;
      if (h >= fromY && h < best) best = h;
    }
    return best;
  }

  /** Высота от ступней до ската крыши (Infinity — над головой нет крыши). */
  headroom(x, z, feetY) {
    return this._roofAbove(x, z, feetY + 0.3) - feetY;
  }

  /**
   * Выталкивание круга (капсулы в плане) из препятствий, перекрывающих диапазон высот [yLo, yHi].
   * @returns {{ x, z, contacts: Array<solid> }}
   */
  resolve(x, z, r, yLo, yHi, iterations = 3) {
    const contacts = [];
    for (let it = 0; it < iterations; it++) {
      let moved = false;
      for (const s of this._near(yLo, yHi)) {
        if (s.noSide || s.y1 <= yLo || s.y0 >= yHi) continue;
        if (x + r < s.bb.minX || x - r > s.bb.maxX || z + r < s.bb.minY || z - r > s.bb.maxY) continue;
        const isDoor = s.kind === 'door';
        if (isDoor && !this._active(s)) continue;
        const out = pushOut(x, z, r, this._shape(s, yLo, yHi));
        if (!out) continue;
        x = out.x;
        z = out.z;
        moved = true;
        if (!contacts.includes(s)) contacts.push(s);
      }
      if (!moved) break;
    }
    return { x, z, contacts };
  }

  /** Насколько глубоко круг сидит в препятствиях (0 — свободен). */
  depthAt(x, z, r, yLo, yHi) {
    let depth = 0;
    for (const s of this._near(yLo, yHi)) {
      if (s.noSide || s.y1 <= yLo || s.y0 >= yHi || !this._active(s)) continue;
      if (x + r < s.bb.minX || x - r > s.bb.maxX || z + r < s.bb.minY || z - r > s.bb.maxY) continue;
      const out = pushOut(x, z, r, this._shape(s, yLo, yHi));
      if (out) depth = Math.max(depth, Math.hypot(out.x - x, out.z - z));
    }
    return depth;
  }

  /** Есть ли между точками стена, стекло или закрытая дверь в диапазоне высот [yLo, yHi]. */
  wallBetween(a, b, yLo, yHi) {
    const n = Math.max(2, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.04));
    for (const s of this._near(yLo, yHi)) {
      if (!BARRIER.has(s.kind) || s.y1 <= yLo || s.y0 >= yHi || !this._active(s)) continue;
      for (let i = 0; i <= n; i++) if (this._contains(s, a.x + ((b.x - a.x) * i) / n, a.z + ((b.z - a.z) * i) / n, yLo, yHi)) return true;
    }
    return false;
  }

  /** Есть ли свободное место для тела в точке (для залезания наверх). */
  freeAt(x, z, r, yLo, yHi) {
    for (const s of this._near(yLo, yHi)) {
      if (s.noSide || s.y1 <= yLo || s.y0 >= yHi || !this._active(s)) continue;
      if (x + r < s.bb.minX || x - r > s.bb.maxX || z + r < s.bb.minY || z - r > s.bb.maxY) continue;
      if (pushOut(x, z, r, this._shape(s, yLo, yHi))) return false;
    }
    return true;
  }

  /** Стоит ли манекен снаружи: на земле, дорожке, крыльце или объекте участка. */
  outsideAt(x, z, y) {
    const sup = this.supportAt(x, z, y + 0.06);
    if (Math.abs(sup.y - y) > 0.25) return false;
    const s = sup.solid;
    return (!s && y > Math.min(-0.6, this.terrain?.min - 0.6 || 0)) || !!s?.site || s?.kind === 'porch';
  }

  /** Который из повторов типового этажа на этой высоте (0 — нижний или этаж не типовой). */
  storeyAt(y, levelId) {
    const l = this.levels.find((x) => x.id === levelId);
    return l?.repeat > 1 ? Math.max(0, Math.min(l.repeat - 1, Math.floor((y - l.base + 0.6) / l.step))) : 0;
  }

  /**
   * Этаж, на котором стоит манекен. Сначала — по опоре под ногами (пол комнаты,
   * мебель, порог), на земле участка и крыльце — первый этаж; на лестнице и в прыжке —
   * по высоте ступней.
   */
  levelAt(y, x = null, z = null) {
    if (x != null && z != null) {
      const sup = this.supportAt(x, z, y + 0.06);
      const s = sup.solid;
      if (s && s.kind !== 'stair' && Math.abs(sup.y - y) < 0.25 && s.levelId) return s.levelId;
      if (!s && Math.abs(sup.y - y) < 0.25 && y > Math.min(-0.6, this.terrain?.min - 0.6 || 0)) return this.groundId;
    }
    let id = this.levels[0]?.id;
    for (const l of this.levels) {
      const from = l.id === this.groundId ? Math.min(l.base - 0.6, -0.45) : l.base - 0.6;
      if (y >= from) id = l.id;
    }
    return id;
  }
}

/** Верх наклонного куска полотна в точке: от его верхнего края вниз по ходу. */
function tiltTop(s, x, z) {
  const t = s.tilt;
  return s.y1 - t.k * Math.max(0, (t.x - x) * t.dx + (t.z - z) * t.dz);
}

/** Выталкивает круг из многоугольника; null — если не пересекаются. */
function pushOut(x, z, r, poly) {
  if (poly.length < 3) return null;
  const p = { x, y: z };
  let best = Infinity;
  let bp = null;
  let edge = null;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const pr = projectOnSegment(p, a, b);
    if (pr.dist < best) {
      best = pr.dist;
      bp = pr.point;
      edge = [a, b];
    }
  }
  const inside = pointInPolygon(p, poly);
  if (!inside && best >= r) return null;
  let nx;
  let nz;
  if (best > 1e-6) {
    nx = (x - bp.x) / best;
    nz = (z - bp.y) / best;
    if (inside) {
      nx = -nx;
      nz = -nz;
    }
  } else {
    // точно на ребре — нормаль ребра наружу
    const ex = edge[1].x - edge[0].x;
    const ez = edge[1].y - edge[0].y;
    const L = Math.hypot(ex, ez) || 1;
    nx = ez / L;
    nz = -ex / L;
    if (pointInPolygon({ x: bp.x + nx * 0.01, y: bp.y + nz * 0.01 }, poly)) {
      nx = -nx;
      nz = -nz;
    }
  }
  const push = inside ? best + r : r - best;
  return { x: x + nx * (push + 1e-4), z: z + nz * (push + 1e-4) };
}

