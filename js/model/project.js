/**
 * Схема проекта и запросы к нему.
 *
 * Проект — один JSON-объект:
 * {
 *   version, name,
 *   foundation,                       // высота цоколя
 *   foundationType, plinthFinish, plinthColor, blindArea,  // вид фундамента, отделка цоколя, отмостка (model/foundation.js)
 *   facadeDecor,                      // декор фасада: none | classic (model/finishes.js)
 *   site:   { boundary:[{x,y}], fence:{ enabled, height } },
 *   levels: [{ id, name, kind, height, slab, kneeWall }], // kind: floor | basement | attic
 *   walls:    [{ id, levelId, x1,y1,x2,y2, thickness, height|null, kind, color|null }],
 *   openings: [{ id, wallId, kind, style, t, width, height, sill, flipSide, flipHinge }],
 *   rooms:    [{ id, levelId, name, points:[{x,y}], floor }],
 *   stairs:   [{ id, levelId, shape, x, y, rotation, width, length, flight, flip }],
 *   voids:    [{ id, levelId, points:[{x,y}], through, railing, railStyle, railHeight, railColor }], // проёмы в полу этажа
 *   items:    [{ id, levelId|'site', type, x, y, rotation, w, d, h, elevation, color }],
 *   roofs:    [{ id, levelId, type, x, y, w, d, rotation, pitch, overhang, color }],
 *   zones:    [{ id, material, points:[{x,y}] }]   // ландшафт участка
 * }
 */
import { FACADE_DECORS } from './finishes.js';
import { normalizeMaterials } from './ownMaterials.js';
import { uid } from '../core/ids.js';
import { polygonArea } from '../core/geometry.js';
import { ESCALATOR_DIRS, fitBelt, isEscalator, isMovingWalk } from '../geometry/escalator.js';
import { LIFT_KINDS } from '../geometry/lift.js';
import { PODIUM_EDGES } from '../geometry/podium.js';
import { RAIL_STYLES, TERRACE_RAILS } from './railings.js';
import { DEFAULTS, COLORS } from './defaults.js';
import { cleanItemProps } from './itemProps.js';
import { roofPeak, cleanContour } from '../geometry/roofGeometry.js';

export const SCHEMA_VERSION = 1;
export const SITE_LEVEL = 'site';

/** Тип выделения → имя коллекции в проекте. */
export const COLLECTION = {
  wall: 'walls',
  opening: 'openings',
  room: 'rooms',
  stair: 'stairs',
  item: 'items',
  roof: 'roofs',
  zone: 'zones',
  void: 'voids',
};

export const KIND_LABEL = {
  wall: 'Стена',
  opening: 'Проём',
  room: 'Комната',
  stair: 'Лестница',
  item: 'Объект',
  roof: 'Крыша',
  zone: 'Зона участка',
  void: 'Проём в перекрытии',
  site: 'Участок',
};

/** Виды этажей: обычный, подземный (подвал или цокольный), мансарда под скатами крыши. */
export const LEVEL_KINDS = { floor: 'Обычный', basement: 'Подвал / цокольный', attic: 'Мансарда' };

export function createLevel(index, overrides = {}) {
  return {
    id: uid('lvl'),
    name: `${index + 1} этаж`,
    kind: 'floor',
    height: DEFAULTS.levelHeight,
    slab: DEFAULTS.slab,
    ...overrides,
  };
}

export function rectPoints(x, y, w, d) {
  return [
    { x, y },
    { x: x + w, y },
    { x: x + w, y: y + d },
    { x, y: y + d },
  ];
}

export function createEmptyProject(name = 'Новый проект') {
  return {
    version: SCHEMA_VERSION,
    name,
    foundation: DEFAULTS.foundation,
    foundationType: 'strip',
    plinthFinish: 'stone',
    blindArea: 0.8,
    facadeDecor: 'none',
    site: {
      boundary: rectPoints(-12.5, -20, 25, 40), // 10 соток
      fence: { enabled: true, height: 1.8, color: COLORS.fence },
    },
    levels: [createLevel(0)],
    walls: [],
    openings: [],
    rooms: [],
    stairs: [],
    items: [],
    roofs: [],
    zones: [],
    voids: [],
  };
}

const isHex = (v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);

/** Проём из файла: без верных точек или без площади — null. */
function cleanVoid(v) {
  const points = Array.isArray(v?.points) ? v.points : [];
  if (points.length < 3 || !points.every((q) => Number.isFinite(q?.x) && Number.isFinite(q?.y)) || polygonArea(points) < 0.01) return null;
  const out = { ...v, through: Math.max(1, Math.round(Number(v.through) || 1)), railing: v.railing === 'none' ? 'none' : 'auto' };
  out.railStyle = Object.hasOwn(RAIL_STYLES, v.railStyle) ? v.railStyle : 'glass';
  if (!Number.isFinite(v.railHeight) || v.railHeight <= 0) delete out.railHeight;
  if (!isHex(v.railColor)) delete out.railColor;
  return out;
}

/** Эскалатор, траволатор, лифт и подиум из файла: незнакомые значения убираем, размеры — не меньше возможных. */
function cleanMoving(o) {
  if ('dir' in o && !Object.hasOwn(ESCALATOR_DIRS, o.dir)) delete o.dir;
  if ('pair' in o && o.pair !== true) delete o.pair;
  if ('liftKind' in o && !Object.hasOwn(LIFT_KINDS, o.liftKind)) delete o.liftKind;
  if ('edge' in o && !Object.hasOwn(PODIUM_EDGES, o.edge)) delete o.edge;
  if (isEscalator(o) || isMovingWalk(o)) fitBelt(o);
}

/** Приводит загруженный JSON к актуальной схеме, заполняет пропуски. */
export function normalizeProject(raw) {
  const base = createEmptyProject();
  if (!raw || typeof raw !== 'object') return base;
  const p = { ...base, ...raw };
  p.version = SCHEMA_VERSION;
  p.site = { ...base.site, ...(raw.site || {}) };
  p.site.fence = { ...base.site.fence, ...(raw.site?.fence || {}) };
  if (!Array.isArray(p.site.boundary) || p.site.boundary.length < 3) p.site.boundary = base.site.boundary;
  for (const key of Object.values(COLLECTION)) if (!Array.isArray(p[key])) p[key] = [];
  if (!Array.isArray(p.levels) || p.levels.length === 0) p.levels = [createLevel(0)];
  p.levels = p.levels.map((l, i) => ({ ...createLevel(i), ...l }));
  for (const l of p.levels) {
    const n = repeatOf(p, l);
    if (n > 1) l.repeat = n;
    else delete l.repeat;
    if ('terraceRail' in l && (!Object.hasOwn(TERRACE_RAILS, l.terraceRail) || l.terraceRail === 'glass')) delete l.terraceRail;
  }
  const levelIds = new Set(p.levels.map((l) => l.id));
  // Удаляем «висящие» объекты
  p.walls = p.walls.filter((w) => levelIds.has(w.levelId));
  p.levels.forEach((l) => settleLean(p, l));
  const wallIds = new Set(p.walls.map((w) => w.id));
  p.openings = p.openings.filter((o) => wallIds.has(o.wallId));
  p.voids = p.voids.map(cleanVoid).filter(Boolean);
  for (const key of ['rooms', 'stairs', 'roofs', 'voids']) p[key] = p[key].filter((e) => levelIds.has(e.levelId));
  p.items = p.items.filter((e) => e.levelId === SITE_LEVEL || levelIds.has(e.levelId));
  for (const r of p.roofs) {
    const contour = r.contour && cleanContour(r.contour);
    if (contour) r.contour = contour;
    else delete r.contour;
  }
  for (const it of p.items) {
    cleanItemProps(it);
    cleanMoving(it);
  }
  p.stairs.forEach(cleanMoving);
  if (!FACADE_DECORS[p.facadeDecor]) p.facadeDecor = 'none';
  p.materials = normalizeMaterials(p.materials);
  return p;
}

/** Больше этого верх наклонной стены за этаж не уходит, м. */
export const MAX_LEAN = 3;

/** Наклон из файла или поля: число в пределах; 0 — стена отвесная. */
export const cleanLean = (v) => (Number.isFinite(v) && Math.abs(v) >= 0.005 ? Math.max(-MAX_LEAN, Math.min(MAX_LEAN, v)) : 0);

/** Может ли этаж быть с наклонными стенами: обычный, один. Типовой стоял бы пилой, мансарду срезают скаты, подвал держит грунт. */
export const canLean = (project, level) => !!level && !isBasement(level) && !isAttic(level) && repeatOf(project, level) === 1;

/** Убрать наклон там, где его не бывает, и неверные числа. */
export function settleLean(project, level) {
  const can = canLean(project, level);
  if ('lean' in level && !(can && cleanLean(level.lean))) delete level.lean;
  else if ('lean' in level) level.lean = cleanLean(level.lean);
  for (const w of project.walls) {
    if (w.levelId !== level.id || !('lean' in w)) continue;
    if (can && Number.isFinite(w.lean)) w.lean = cleanLean(w.lean);
    else delete w.lean;
  }
}

// ── Этажи ────────────────────────────────────────────────────────────────

export function getLevel(project, levelId) {
  return project.levels.find((l) => l.id === levelId) || null;
}

export function levelIndex(project, levelId) {
  return project.levels.findIndex((l) => l.id === levelId);
}

export const isBasement = (level) => level?.kind === 'basement';
export const isAttic = (level) => level?.kind === 'attic';

/** Первый надземный этаж: на нём участок, крыльцо и объекты сада. */
export function groundLevel(project) {
  return project.levels.find((l) => !isBasement(l)) || project.levels[0];
}

/** Больше повторов типового этажа не бывает: выше в Бишкеке не строят, а 3D остаётся быстрым. */
export const MAX_REPEAT = 60;

/** Может ли этаж быть типовым: обычный надземный, не первый — у первого вход, крыльцо и пол по грунту. */
export function canRepeat(project, level) {
  return !!level && !isBasement(level) && !isAttic(level) && groundLevel(project)?.id !== level.id;
}

/** Сколько раз этаж повторяется по высоте: 1 — обычный, 16 — типовой на шестнадцать этажей. */
export function repeatOf(project, level) {
  const n = Math.round(Number(level?.repeat));
  return n > 1 && canRepeat(project, level) ? Math.min(MAX_REPEAT, n) : 1;
}

/** Шаг этажа по высоте: от пола до пола следующего. */
export const levelStep = (level) => level.height + level.slab;

/** Этажей над землёй с учётом типовых (мансарда тоже этаж). */
export function floorCount(project) {
  return project.levels.reduce((n, l) => n + (isBasement(l) ? 0 : repeatOf(project, l)), 0);
}

/** Номер этажа в доме: первый надземный — 1, подвал — −1. storey — который из повторов типового, с нуля. */
export function storeyNumber(project, levelId, storey = 0) {
  const i = levelIndex(project, levelId);
  const g = project.levels.indexOf(groundLevel(project));
  if (i < g) return i - g;
  let n = 1 + storey;
  for (let k = g; k < i; k++) n += repeatOf(project, project.levels[k]);
  return n;
}

/**
 * Проёмы в перекрытии («второй свет»), которые проходят через пол этажа: его собственные и сквозные снизу.
 * У нижнего этажа под полом земля — вырезать нечего.
 */
export function voidsOf(project, levelId) {
  const i = levelIndex(project, levelId);
  if (i < 1 || !project.voids?.length) return [];
  return project.voids.filter((v) => {
    const j = levelIndex(project, v.levelId);
    return j >= 0 && j <= i && j + (v.through || 1) > i;
  });
}

/** Перед вставкой этажа на место at: проёмы, идущие сквозь это место, пройдут и через новый этаж. */
export function stretchVoids(project, at) {
  for (const v of project.voids || []) {
    const j = levelIndex(project, v.levelId);
    if (j < at && j + (v.through || 1) > at) v.through += 1;
  }
}

/**
 * Проект, где каждый повтор типового этажа — отдельный этаж со своими стенами и мебелью.
 * Для разреза и проверок; обычная работа идёт с одним этажом.
 */
export function expandLevels(project) {
  if (!project.levels.some((l) => repeatOf(project, l) > 1)) return project;
  const out = { ...project, levels: [], walls: [], openings: [], rooms: [], stairs: [], items: project.items.filter((i) => i.levelId === SITE_LEVEL), roofs: [], voids: [] };
  for (const level of project.levels) {
    const n = repeatOf(project, level);
    const walls = new Set(project.walls.filter((w) => w.levelId === level.id).map((w) => w.id));
    for (let k = 0; k < n; k++) {
      // последний повтор — под своим id: на нём крыша, над ним следующий этаж
      const id = (x) => (k === n - 1 ? x : `${x}~${k}`);
      out.levels.push({ ...level, id: id(level.id), repeat: 1, name: n > 1 ? `${storeyNumber(project, level.id, k)} этаж` : level.name });
      for (const key of ['walls', 'rooms', 'stairs', 'items']) out[key].push(...project[key].filter((e) => e.levelId === level.id).map((e) => ({ ...e, id: id(e.id), levelId: id(level.id) })));
      out.voids.push(...voidsOf(project, level.id).map((v) => ({ ...v, id: `${v.id}~${out.levels.length}`, levelId: id(level.id), through: 1 })));
      out.openings.push(...project.openings.filter((o) => walls.has(o.wallId)).map((o) => ({ ...o, id: id(o.id), wallId: id(o.wallId) })));
    }
    out.roofs.push(...project.roofs.filter((r) => r.levelId === level.id));
  }
  return out;
}

/**
 * Отметка пола этажа относительно земли. Первый надземный этаж стоит на цоколе,
 * этажи выше — над ним, подвалы — ниже (отметка отрицательная). У типового — пол нижнего
 * из повторов, storey — который по счёту, с нуля.
 */
export function levelElevation(project, levelId, storey = 0) {
  if (levelId === SITE_LEVEL) return 0;
  const levels = project.levels;
  const g = Math.max(0, levels.indexOf(groundLevel(project)));
  let i = levels.findIndex((l) => l.id === levelId);
  if (i < 0) i = levels.length;
  let z = project.foundation ?? DEFAULTS.foundation;
  if (i >= g) for (let k = g; k < i; k++) z += levelStep(levels[k]) * repeatOf(project, levels[k]);
  else for (let k = i; k < g; k++) z -= levelStep(levels[k]);
  return storey && levels[i] ? z + storey * levelStep(levels[i]) : z;
}

/** Высота стен этажа по умолчанию (до низа следующего пола). */
export function levelWallHeight(level) {
  return level.height + level.slab;
}

/** Высота «колена» мансарды — от пола до низа скатов у наружных стен. */
export function kneeWall(level) {
  return level?.kneeWall ?? 1.2;
}

/**
 * Высота стен по умолчанию. В мансарде стены доходят до конька —
 * лишнее срезают скаты крыши (фронтоны получаются сами).
 */
export function wallHeight(project, wall) {
  if (wall.height) return wall.height;
  const level = getLevel(project, wall.levelId);
  if (!level) return DEFAULTS.levelHeight + DEFAULTS.slab;
  if (isAttic(level)) {
    let peak = 0;
    for (const r of project.roofs) if (r.levelId === level.id) peak = Math.max(peak, roofPeak(r));
    if (peak > 0) return kneeWall(level) + peak + 0.4;
  }
  return levelWallHeight(level);
}

/**
 * Открытая терраса на крыше: самый верхний надземный этаж без своей крыши, у которого
 * уже есть пол. Туда можно ставить беседку, грядки, мангал — они не «падают» на участок.
 */
export function isRoofTerrace(project, levelId) {
  const levels = project.levels;
  const top = levels[levels.length - 1];
  if (!top || top.id !== levelId || levels.length < 2 || isBasement(top) || isAttic(top)) return false;
  if (groundLevel(project)?.id === levelId) return false;
  return project.rooms.some((r) => r.levelId === levelId);
}

/** Отметка, на которой лежит крыша: верх стен этажа (у типового — последнего повтора), у мансарды — верх «колена». */
export function levelTop(project, levelId) {
  const level = getLevel(project, levelId);
  if (!level) return 0;
  return levelElevation(project, levelId, repeatOf(project, level) - 1) + (isAttic(level) ? kneeWall(level) : levelWallHeight(level));
}

export function levelAbove(project, levelId) {
  const i = levelIndex(project, levelId);
  return i >= 0 ? project.levels[i + 1] || null : null;
}

export function levelBelow(project, levelId) {
  const i = levelIndex(project, levelId);
  return i > 0 ? project.levels[i - 1] : null;
}

// ── Поиск объектов ───────────────────────────────────────────────────────

export function getEntity(project, kind, id) {
  if (kind === 'site') return project.site;
  const coll = COLLECTION[kind];
  return coll ? project[coll].find((e) => e.id === id) || null : null;
}

export function onLevel(project, kind, levelId) {
  return project[COLLECTION[kind]].filter((e) => e.levelId === levelId);
}

export function openingsOfWall(project, wallId) {
  return project.openings.filter((o) => o.wallId === wallId);
}

export function isGroundLevel(project, levelId) {
  return groundLevel(project)?.id === levelId;
}

/** Обычные этажи нумеруются от первого надземного: «1 этаж», «2–17 этажи», «18 этаж»… Свои названия не трогаем. */
export function renumberLevels(project) {
  for (const l of project.levels) {
    if (!/^\d+(–\d+)? этаж[аи]?$/.test(l.name) || isBasement(l) || isAttic(l)) continue;
    const from = storeyNumber(project, l.id);
    const n = repeatOf(project, l);
    l.name = n > 1 ? `${from}–${from + n - 1} этажи` : `${from} этаж`;
  }
}

/** Удаляет объект и всё, что от него зависит. */
export function removeEntity(project, kind, id) {
  const coll = COLLECTION[kind];
  if (!coll) return;
  project[coll] = project[coll].filter((e) => e.id !== id);
  if (kind === 'wall') project.openings = project.openings.filter((o) => o.wallId !== id);
}

export function removeLevel(project, levelId) {
  if (project.levels.length <= 1) return false;
  const wallIds = new Set(project.walls.filter((w) => w.levelId === levelId).map((w) => w.id));
  // сквозной проём становится на этаж короче, а начатый здесь — начинается этажом выше
  const at = levelIndex(project, levelId);
  for (const v of voidsOf(project, levelId)) {
    if (v.through > 1 && v.levelId === levelId && project.levels[at + 1]) v.levelId = project.levels[at + 1].id;
    if (v.through > 1) v.through -= 1;
  }
  project.levels = project.levels.filter((l) => l.id !== levelId);
  project.walls = project.walls.filter((w) => w.levelId !== levelId);
  project.openings = project.openings.filter((o) => !wallIds.has(o.wallId));
  for (const key of ['rooms', 'stairs', 'items', 'roofs', 'voids']) project[key] = project[key].filter((e) => e.levelId !== levelId);
  renumberLevels(project);
  return true;
}
