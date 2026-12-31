/**
 * Составные операции над проектом: коробка, проёмы, этажи, автокрыша, копирование.
 * Функции меняют переданный project и не знают об интерфейсе — их вызывают
 * инструменты, команды и пресеты (внутри store.commit).
 */
import { topWalls } from '../geometry/lean.js';
import { autoRoofRects } from '../geometry/roofAuto.js';
import { uid } from '../core/ids.js';
import { dist, projectOnSegment, polygonArea, pointInPolygon, polygonLabelPoint } from '../core/geometry.js';
import { findFaces, floorFaces, levelYards } from '../geometry/roomDetect.js';
import { createWall, createRoom, createOpening, createRoof } from './factories.js';
import { createLevel, getLevel, levelIndex, COLLECTION, getEntity, SITE_LEVEL, isBasement, isAttic, renumberLevels, repeatOf, groundLevel, stretchVoids, voidsOf } from './project.js';
import { DEFAULTS } from './defaults.js';
import { catalogItem, isBuildingPart } from './catalog.js';
import { JOIN_EPS, computeWallGeometry } from '../geometry/wallGeometry.js';
import { rayToWalls, rayToWallAxes } from '../geometry/alignment.js';

/** Гарантирует, что существует этаж с индексом index; возвращает его. */
export function ensureLevel(project, index, template = null) {
  while (project.levels.length <= index) {
    const prev = project.levels[project.levels.length - 1];
    project.levels.push(
      createLevel(project.levels.length, {
        height: template?.height ?? prev?.height ?? DEFAULTS.levelHeight,
        slab: template?.slab ?? prev?.slab ?? DEFAULTS.slab,
      }),
    );
  }
  return project.levels[index];
}

/**
 * Коробка: 4 стены по осям прямоугольника + комната (пол).
 * x, y — левый верхний угол по осям стен.
 */
export function addBox(project, levelId, x, y, w, d, opts = {}) {
  const pts = [
    { x, y },
    { x: x + w, y },
    { x: x + w, y: y + d },
    { x, y: y + d },
  ];
  const walls = [];
  for (let i = 0; i < 4; i++) {
    const wall = createWall(levelId, pts[i], pts[(i + 1) % 4], {
      kind: opts.kind || 'exterior',
      type: opts.type,
      thickness: opts.thickness,
    });
    project.walls.push(wall);
    walls.push(wall);
  }
  let room = null;
  if (opts.room !== false) {
    room = createRoom(levelId, pts, { name: opts.roomName || 'Комната', floor: opts.floor });
    project.rooms.push(room);
  }
  return { walls, room };
}

/**
 * Многоэтажная коробка, при желании с крышей.
 * @returns {{ levels: string[] }}
 */
export function addStackedBox(project, startLevelId, x, y, w, d, opts = {}) {
  const floors = Math.max(1, opts.floors || 1);
  const start = Math.max(0, levelIndex(project, startLevelId));
  const levels = [];
  for (let i = 0; i < floors; i++) {
    const lvl = ensureLevel(project, start + i);
    addBox(project, lvl.id, x, y, w, d, { ...opts, roomName: opts.roomName || 'Комната' });
    levels.push(lvl.id);
  }
  if (opts.roof && opts.roof !== 'none') {
    const top = levels[levels.length - 1];
    const t = opts.thickness ?? DEFAULTS.wall.exterior.thickness;
    const longX = w >= d;
    project.roofs.push(
      createRoof(top, x + w / 2, y + d / 2, (longX ? w : d) + t, (longX ? d : w) + t, {
        type: opts.roof,
        rotation: longX ? 0 : 90,
      }),
    );
  }
  return { levels };
}

/** Проём на стене в точке плана (проецируется на ось стены). */
export function addOpeningAt(project, wall, point, kind, opts = {}) {
  const a = { x: wall.x1, y: wall.y1 };
  const b = { x: wall.x2, y: wall.y2 };
  const pr = projectOnSegment(point, a, b);
  const op = createOpening(wall.id, kind, { ...opts, t: pr.along });
  project.openings.push(op);
  return op;
}

/**
 * Наружные стены этажа — на другой этаж, высота «как у этажа»; пол по контуру.
 * @param walls — откуда взять контур: стены этажа по полу или по их верху (topWalls); наклон — дело самого этажа, он не копируется
 */
function copyShell(project, fromId, toId, roomName, walls = project.walls.filter((w) => w.levelId === fromId)) {
  for (const { lean, ...w } of walls.filter((x) => x.kind === 'exterior')) {
    project.walls.push({ ...w, id: uid('wall'), levelId: toId, height: null });
  }
  for (const f of floorFaces(project.walls.filter((x) => x.levelId === toId), levelYards(project, fromId).map((y) => y.axis))) project.rooms.push(createRoom(toId, f, { name: roomName }));
}

/**
 * Подвал или цокольный этаж под домом. Наружные стены повторяют этаж над ним.
 * @param semi — цокольный: наполовину над землёй, цоколь поднимается до 1,2 м
 * @returns новый этаж
 */
export function addBasementLevel(project, { semi = false } = {}) {
  const above = project.levels[0];
  const count = project.levels.filter(isBasement).length;
  const name = semi ? 'Цокольный этаж' : count ? `Подвал ${count + 1}` : 'Подвал';
  const lvl = createLevel(0, { name, kind: 'basement', height: semi ? 2.6 : 2.4, slab: DEFAULTS.slab });
  project.levels.unshift(lvl);
  copyShell(project, above.id, lvl.id, semi ? 'Цокольный этаж' : 'Подвал');
  // стены в грунте — монолит, отделка этажа над ними сюда не переносится
  for (const w of project.walls) {
    if (w.levelId !== lvl.id) continue;
    w.type = 'concrete';
    for (const k of ['finishA', 'finishB', 'colorA', 'colorB']) delete w[k];
    w.color = null;
  }
  if (semi) project.foundation = Math.max(project.foundation ?? DEFAULTS.foundation, 1.2);
  return lvl;
}

/**
 * Мансарда на самом верху: стены до скатов, крыша верхнего этажа переезжает на неё;
 * если крыши не было — ставится двускатная.
 * @returns новый этаж или null, если мансарда уже есть
 */
export function addAtticLevel(project, { pitch = 40, knee = 1.2 } = {}) {
  if (project.levels.some(isAttic)) return null;
  const top = project.levels[project.levels.length - 1];
  const lvl = createLevel(project.levels.length, { name: 'Мансарда', kind: 'attic', height: 2.5, slab: DEFAULTS.slab, kneeWall: knee });
  project.levels.push(lvl);
  copyShell(project, top.id, lvl.id, 'Мансарда', topWalls(project, top.id));
  let moved = 0;
  for (const r of project.roofs) {
    if (r.levelId !== top.id) continue;
    r.levelId = lvl.id;
    if (r.type === 'flat') r.type = 'gable';
    moved++;
  }
  if (!moved) {
    setAutoRoofs(project, lvl.id, { type: 'gable', pitch });
  }
  return lvl;
}

/**
 * Обычный этаж: сверху, а если есть мансарда — под ней.
 * @param mode 'exterior' | 'all' | 'empty'
 */
export function addFloorLevel(project, mode = 'exterior') {
  const atticIdx = project.levels.findIndex(isAttic);
  const at = atticIdx >= 0 ? atticIdx : project.levels.length;
  const from = project.levels[Math.max(0, at - 1)];
  const lvl = createLevel(at, { height: isBasement(from) || isAttic(from) ? DEFAULTS.levelHeight : from.height, slab: from.slab });
  stretchVoids(project, at);
  project.levels.splice(at, 0, lvl);
  if (mode !== 'empty') copyLevelLayout(project, from.id, lvl.id, { exteriorOnly: mode === 'exterior', rooms: mode === 'all' });
  // над наклонными стенами новый этаж стоит на их верхнем контуре
  if (mode === 'exterior') for (const f of floorFaces(project.walls.filter((w) => w.levelId === lvl.id), levelYards(project, from.id).map((y) => y.axis))) project.rooms.push(createRoom(lvl.id, f, { name: 'Комната' }));
  // крыша переезжает на новый верхний этаж (у мансарды она остаётся своей)
  if (atticIdx < 0) {
    for (const r of project.roofs) if (r.levelId === from.id) r.levelId = lvl.id;
    for (const it of project.items) if (it.levelId === from.id && (catalogItem(it.type)?.onTop || catalogItem(it.type)?.skylight)) it.levelId = lvl.id;
  }
  renumberLevels(project);
  return lvl;
}

/**
 * Типовой этаж над последним: стены, комнаты, окна, внутренние двери, лестницы, лифты и балконы —
 * как на этаже под ним, повторяется times раз. Входных дверей и мебели на нём нет.
 */
export function addTypicalLevel(project, times = 5) {
  const lvl = addFloorLevel(project, 'empty');
  const from = project.levels[project.levels.indexOf(lvl) - 1];
  // у первого этажа магазинов и подвала высота своя — типовому нужна обычная
  if (from.height > 3.2 || isBasement(from)) lvl.height = DEFAULTS.levelHeight;
  copyLevelAll(project, from.id, lvl.id, {
    opening: (o, w) => !(w.kind === 'exterior' && o.kind !== 'window'),
    item: (it) => {
      const c = catalogItem(it.type);
      return isBuildingPart(it.type) && !onlyOnce(c) && c.family !== 'canopy';
    },
  });
  if (groundLevel(project)?.id !== lvl.id) lvl.repeat = times;
  renumberLevels(project);
  return lvl;
}

/** Дымоход сам идёт до кровли, мансардное окно и купол — на крыше, портик и крыльцо — у земли: копии на других этажах не нужны. */
const onlyOnce = (c) => !!(c?.chimney || c?.roofMount || c?.onTop || c?.skylight || (c?.category === 'arch' && c.toGround) || c?.type === 'arch_steps');
/** Стоит на крыше — переезжает вместе с ней на новый верхний этаж. */
const onRoof = (it) => !!(catalogItem(it.type)?.roofMount || catalogItem(it.type)?.onTop || catalogItem(it.type)?.skylight);

/**
 * Типовой этаж оказался первым (удалили или переставили этаж под ним): первый не повторяется,
 * поэтому нижний из повторов становится обычным первым этажом, а остальные — типовым над ним.
 */
export function settleGround(project) {
  const first = groundLevel(project);
  const n = Math.round(Number(first?.repeat)) || 1;
  if (n < 2) return;
  delete first.repeat;
  const upper = createLevel(1, { height: first.height, slab: first.slab });
  if (first.terraceRail) upper.terraceRail = first.terraceRail;
  // у первого этажа проёма в полу не бывает: свои проёмы типового переходят на новый этаж
  const own = (project.voids || []).filter((v) => v.levelId === first.id).map((v) => [v, v.through]);
  stretchVoids(project, project.levels.indexOf(first) + 1);
  project.levels.splice(project.levels.indexOf(first) + 1, 0, upper);
  for (const [v, through] of own) Object.assign(v, { levelId: upper.id, through });
  if (n > 2) upper.repeat = n - 1;
  copyLevelAll(project, first.id, upper.id, { item: (it) => !onlyOnce(catalogItem(it.type)) });
  for (const it of project.items) if (it.levelId === first.id && onRoof(it)) it.levelId = upper.id;
  for (const r of project.roofs) if (r.levelId === first.id) r.levelId = upper.id;
  renumberLevels(project);
}

/** Верхний из повторов типового этажа — отдельным этажом: сделать пентхаус или техэтаж. */
export function detachTopStorey(project, levelId) {
  const level = project.levels.find((l) => l.id === levelId);
  const n = repeatOf(project, level);
  if (n < 2) return null;
  const top = createLevel(0, { height: level.height, slab: level.slab });
  if (level.terraceRail) top.terraceRail = level.terraceRail;
  stretchVoids(project, project.levels.indexOf(level) + 1);
  project.levels.splice(project.levels.indexOf(level) + 1, 0, top);
  if (n > 2) level.repeat = n - 1;
  else delete level.repeat;
  copyLevelAll(project, level.id, top.id, { item: (it) => !onlyOnce(catalogItem(it.type)) });
  // мансардные окна и фонари стоят на крыше — и переезжают вместе с ней
  for (const it of project.items) if (it.levelId === level.id && onRoof(it)) it.levelId = top.id;
  for (const r of project.roofs) if (r.levelId === level.id) r.levelId = top.id;
  renumberLevels(project);
  return top;
}

/** Всё с одного этажа на другой: стены с проёмами, комнаты, лестницы и предметы (фильтры — что из них брать). */
function copyLevelAll(project, fromId, toId, { opening = () => true, item = () => true } = {}) {
  const walls = new Map(project.walls.map((w) => [w.id, w]));
  const map = copyLevelLayout(project, fromId, toId, { exteriorOnly: false, rooms: true });
  for (const o of [...project.openings]) if (map.has(o.wallId) && opening(o, walls.get(o.wallId))) project.openings.push({ ...o, id: uid('open'), wallId: map.get(o.wallId) });
  for (const s of project.stairs.filter((x) => x.levelId === fromId)) project.stairs.push({ ...s, id: uid('stair'), levelId: toId });
  for (const it of project.items.filter((x) => x.levelId === fromId && item(x))) project.items.push({ ...it, id: uid('item'), levelId: toId });
  const through = voidsOf(project, toId);
  for (const v of voidsOf(project, fromId)) if (!through.includes(v)) project.voids.push({ ...v, id: uid('void'), levelId: toId, through: 1, points: v.points.map((p) => ({ ...p })) });
}

/** Копия стен (и при желании комнат) одного этажа на другой. */
export function copyLevelLayout(project, fromLevelId, toLevelId, { exteriorOnly = true, rooms = false } = {}) {
  const map = new Map();
  for (const w of exteriorOnly ? topWalls(project, fromLevelId) : project.walls.filter((x) => x.levelId === fromLevelId)) {
    if (exteriorOnly && w.kind !== 'exterior') continue;
    const { lean, ...copy } = { ...w, id: uid('wall'), levelId: toLevelId }; // наклон у каждого этажа свой
    map.set(w.id, copy.id);
    project.walls.push(copy);
  }
  if (rooms) {
    for (const r of project.rooms.filter((x) => x.levelId === fromLevelId)) {
      project.rooms.push({ ...r, id: uid('room'), levelId: toLevelId, points: r.points.map((p) => ({ ...p })) });
    }
  }
  return map;
}

/**
 * Крыши по контуру этажа (Г-, Т-, П-образный дом — несколько пересекающихся).
 * Старые крыши этажа заменяются.
 * @returns созданные крыши
 */
export function setAutoRoofs(project, levelId, opts = {}) {
  const rects = autoRoofRects(project, levelId, { flat: opts.type === 'flat' });
  if (!rects.length) return [];
  project.roofs = project.roofs.filter((r) => r.levelId !== levelId);
  const out = rects.map((r) => createRoof(levelId, r.x, r.y, r.w, r.d, { ...opts, ...(r.flat && { type: 'flat' }), rotation: r.rotation, contour: r.contour }));
  project.roofs.push(...out);
  return out;
}

export function wallLength(w) {
  return Math.hypot(w.x2 - w.x1, w.y2 - w.y1);
}

/**
 * Точки, которые нужно двигать вместе с перемещаемыми объектами.
 * Возвращает список ссылок { key, get(), set(p) }; дубликаты убраны.
 * Для стен подтягиваются: концы соседних стен в тех же точках,
 * концы стен, примыкающих к стене «буквой Т», и вершины комнат.
 */
export function collectMoveRefs(project, selection, { attach = true } = {}) {
  const refs = new Map();
  const addRef = (key, get, set) => {
    if (!refs.has(key)) refs.set(key, { key, get, set, orig: { ...get() } });
  };
  const wallEnd = (w, end) => {
    const k1 = end === 1 ? 'x1' : 'x2';
    const k2 = end === 1 ? 'y1' : 'y2';
    addRef(
      `w:${w.id}:${end}`,
      () => ({ x: w[k1], y: w[k2] }),
      (p) => {
        w[k1] = p.x;
        w[k2] = p.y;
      },
    );
  };
  const movedPoints = [];
  const movedWalls = new Set();

  for (const ref of selection) {
    const e = getEntity(project, ref.kind, ref.id);
    if (!e) continue;
    if (ref.kind === 'wall') {
      wallEnd(e, 1);
      wallEnd(e, 2);
      movedWalls.add(e.id);
      movedPoints.push({ p: { x: e.x1, y: e.y1 }, levelId: e.levelId }, { p: { x: e.x2, y: e.y2 }, levelId: e.levelId });
    } else if (['item', 'stair', 'roof'].includes(ref.kind)) {
      addRef(
        `${ref.kind}:${e.id}`,
        () => ({ x: e.x, y: e.y }),
        (p) => {
          e.x = p.x;
          e.y = p.y;
        },
      );
    } else if (ref.kind === 'room' || ref.kind === 'zone' || ref.kind === 'void') {
      e.points.forEach((pt, i) =>
        addRef(
          `${ref.kind}:${e.id}:${i}`,
          () => ({ x: pt.x, y: pt.y }),
          (p) => {
            pt.x = p.x;
            pt.y = p.y;
          },
        ),
      );
    } else if (ref.kind === 'site') {
      project.site.boundary.forEach((pt, i) =>
        addRef(
          `site:${i}`,
          () => ({ x: pt.x, y: pt.y }),
          (p) => {
            pt.x = p.x;
            pt.y = p.y;
          },
        ),
      );
    }
  }

  if (attach && movedPoints.length) {
    for (const w of project.walls) {
      if (movedWalls.has(w.id)) continue;
      for (const end of [1, 2]) {
        const p = end === 1 ? { x: w.x1, y: w.y1 } : { x: w.x2, y: w.y2 };
        if (movedPoints.some((m) => m.levelId === w.levelId && dist(m.p, p) < JOIN_EPS)) wallEnd(w, end);
        else {
          // Т-примыкание к перемещаемой стене
          for (const id of movedWalls) {
            const mw = project.walls.find((x) => x.id === id);
            if (!mw || mw.levelId !== w.levelId) continue;
            const pr = projectOnSegment(p, { x: mw.x1, y: mw.y1 }, { x: mw.x2, y: mw.y2 });
            if (pr.dist < JOIN_EPS * 2 && pr.rawT > 0.001 && pr.rawT < 0.999) wallEnd(w, end);
          }
        }
      }
    }
    for (const r of project.rooms) {
      if (selection.some((s) => s.kind === 'room' && s.id === r.id)) continue;
      r.points.forEach((pt, i) => {
        if (movedPoints.some((m) => m.levelId === r.levelId && dist(m.p, pt) < JOIN_EPS)) {
          addRef(
            `room:${r.id}:${i}`,
            () => ({ x: pt.x, y: pt.y }),
            (p) => {
              pt.x = p.x;
              pt.y = p.y;
            },
          );
        }
      });
    }
  }
  return [...refs.values()];
}

/** Ссылки на одну точку (конец стены) вместе со всеми совпадающими точками. */
export function collectPointRefs(project, levelId, point, { excludeWallIds = [] } = {}) {
  const refs = [];
  for (const w of project.walls) {
    if (w.levelId !== levelId || excludeWallIds.includes(w.id)) continue;
    if (dist({ x: w.x1, y: w.y1 }, point) < JOIN_EPS)
      refs.push({
        key: `w:${w.id}:1`,
        wall: w,
        end: 1,
        set: (p) => {
          w.x1 = p.x;
          w.y1 = p.y;
        },
      });
    if (dist({ x: w.x2, y: w.y2 }, point) < JOIN_EPS)
      refs.push({
        key: `w:${w.id}:2`,
        wall: w,
        end: 2,
        set: (p) => {
          w.x2 = p.x;
          w.y2 = p.y;
        },
      });
  }
  for (const r of project.rooms) {
    if (r.levelId !== levelId) continue;
    r.points.forEach((pt, i) => {
      if (dist(pt, point) < JOIN_EPS)
        refs.push({
          key: `room:${r.id}:${i}`,
          set: (p) => {
            pt.x = p.x;
            pt.y = p.y;
          },
        });
    });
  }
  return refs;
}

/**
 * Копирует объекты (со связанными проёмами) со сдвигом.
 * @returns {Array<{kind,id}>} ссылки на новые объекты
 */
export function duplicateEntities(project, entities, offset, targetLevelId) {
  const out = [];
  const wallMap = new Map();
  for (const { kind, data } of entities) {
    if (kind === 'opening' || kind === 'site') continue;
    const copy = JSON.parse(JSON.stringify(data));
    copy.id = uid(kind);
    if (kind === 'wall') {
      copy.x1 += offset.x;
      copy.y1 += offset.y;
      copy.x2 += offset.x;
      copy.y2 += offset.y;
      copy.levelId = targetLevelId;
      wallMap.set(data.id, copy.id);
    } else if (kind === 'room' || kind === 'zone' || kind === 'void') {
      copy.points = copy.points.map((p) => ({ x: p.x + offset.x, y: p.y + offset.y }));
      if (kind !== 'zone') copy.levelId = targetLevelId;
    } else {
      copy.x += offset.x;
      copy.y += offset.y;
      if (copy.levelId !== SITE_LEVEL) copy.levelId = targetLevelId;
    }
    project[COLLECTION[kind]].push(copy);
    out.push({ kind, id: copy.id });
  }
  for (const { kind, data } of entities) {
    if (kind !== 'opening') continue;
    const wallId = wallMap.get(data.wallId);
    if (!wallId) continue;
    const copy = { ...data, id: uid('open'), wallId };
    project.openings.push(copy);
    out.push({ kind: 'opening', id: copy.id });
  }
  return out;
}

/**
 * Разделить стену в точке на две (проёмы переходят в ту часть, где их центр).
 * @returns {[string, string] | null} id новых стен
 */
export function splitWall(project, wallId, point) {
  const w = project.walls.find((x) => x.id === wallId);
  if (!w) return null;
  const a = { x: w.x1, y: w.y1 };
  const b = { x: w.x2, y: w.y2 };
  const pr = projectOnSegment(point, a, b);
  const L = dist(a, b);
  if (pr.along < 0.1 || pr.along > L - 0.1) return null;
  const p = pr.point;
  const first = { ...w, id: uid('wall'), x2: p.x, y2: p.y };
  const second = { ...w, id: uid('wall'), x1: p.x, y1: p.y };
  const idx = project.walls.indexOf(w);
  project.walls.splice(idx, 1, first, second);
  for (const o of project.openings) {
    if (o.wallId !== w.id) continue;
    if (o.t <= pr.along) o.wallId = first.id;
    else {
      o.wallId = second.id;
      o.t -= pr.along;
    }
  }
  return [first.id, second.id];
}

/**
 * Если новая стена разрезала комнату на части, комната делится:
 * часть с исходной подписью сохраняет название, остальные становятся новыми комнатами
 * с тем же покрытием пола. Комнаты, нарисованные вручную вне стен, не трогаются.
 * @returns {number} сколько комнат добавлено
 */
export function syncRoomsWithWalls(project, levelId) {
  const rooms = project.rooms.filter((r) => r.levelId === levelId);
  if (!rooms.length) return 0;
  const faces = findFaces(project.walls.filter((w) => w.levelId === levelId));
  if (faces.length < 2) return 0;
  let added = 0;
  for (const room of rooms) {
    const inside = faces.filter((f) => pointInPolygon(polygonLabelPoint(f.poly), room.points) && polygonArea(f.poly) < polygonArea(room.points) + 0.01);
    if (inside.length < 2) continue;
    const label = polygonLabelPoint(room.points);
    let keep = inside.find((f) => pointInPolygon(label, f.poly));
    if (!keep) keep = inside.reduce((a, b) => (polygonArea(a.poly) >= polygonArea(b.poly) ? a : b));
    room.points = keep.poly.map((q) => ({ x: q.x, y: q.y }));
    for (const f of inside) {
      if (f === keep) continue;
      project.rooms.push(createRoom(levelId, f.poly, { name: 'Комната', floor: room.floor }));
      added++;
    }
  }
  return added;
}

/**
 * Делит комнату перегородкой ровно пополам — по середине между гранями стен.
 * @param orientation 'auto' | 'vertical' (стена вдоль Y) | 'horizontal' (вдоль X)
 * @returns {{ wall, widths:[number, number] } | null}
 */
export function splitRoomInHalf(project, roomId, orientation = 'auto') {
  const room = project.rooms.find((r) => r.id === roomId);
  if (!room) return null;
  const geoms = computeWallGeometry(project.walls.filter((w) => w.levelId === room.levelId));
  const p = polygonLabelPoint(room.points);
  const L = rayToWalls(geoms, p, { x: -1, y: 0 });
  const R = rayToWalls(geoms, p, { x: 1, y: 0 });
  const U = rayToWalls(geoms, p, { x: 0, y: -1 });
  const D = rayToWalls(geoms, p, { x: 0, y: 1 });
  let vertical = orientation === 'vertical';
  if (orientation === 'auto') vertical = L && R && U && D ? L.t + R.t >= U.t + D.t : !!(L && R);
  const th = DEFAULTS.wall.interior.thickness;
  let a;
  let b;
  let widths;
  if (vertical) {
    if (!L || !R) return null;
    const c = { x: p.x + (R.t - L.t) / 2, y: p.y };
    const up = rayToWallAxes(geoms, c, { x: 0, y: -1 });
    const down = rayToWallAxes(geoms, c, { x: 0, y: 1 });
    if (!up || !down) return null;
    a = up.point;
    b = down.point;
    const half = (L.t + R.t - th) / 2;
    widths = [half, half];
  } else {
    if (!U || !D) return null;
    const c = { x: p.x, y: p.y + (D.t - U.t) / 2 };
    const left = rayToWallAxes(geoms, c, { x: -1, y: 0 });
    const right = rayToWallAxes(geoms, c, { x: 1, y: 0 });
    if (!left || !right) return null;
    a = left.point;
    b = right.point;
    const half = (U.t + D.t - th) / 2;
    widths = [half, half];
  }
  const wall = createWall(room.levelId, a, b, { kind: 'interior', thickness: th });
  project.walls.push(wall);
  syncRoomsWithWalls(project, room.levelId);
  return { wall, widths, vertical };
}

export { getLevel };
