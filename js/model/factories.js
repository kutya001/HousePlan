/** Создание объектов проекта с разумными значениями по умолчанию. */
import { ITEM_PROP_KEYS, setItemProp } from './itemProps.js';
import { uid } from '../core/ids.js';
import { DEFAULTS, COLORS } from './defaults.js';
import { catalogItem } from './catalog.js';
import { WALL_TYPES } from './wallTypes.js';
import { SITE_LEVEL } from './project.js';
import { escalatorLength } from '../geometry/escalator.js';
import { MANSARD, HALF_HIP, isMansardRoof, cleanContour } from '../geometry/roofGeometry.js';

/**
 * @param opts.type — тип стены из каталога (model/wallTypes.js): задаёт роль и толщину по умолчанию
 */
export function createWall(levelId, a, b, opts = {}) {
  const t = WALL_TYPES[opts.type];
  const kind = t ? t.role : opts.kind || 'exterior';
  return {
    id: uid('wall'),
    levelId,
    x1: a.x,
    y1: a.y,
    x2: b.x,
    y2: b.y,
    thickness: opts.thickness ?? t?.thickness ?? DEFAULTS.wall[kind]?.thickness ?? 0.3,
    height: opts.height ?? null,
    kind,
    color: opts.color ?? null,
    ...(t ? { type: opts.type } : {}),
  };
}

export function createOpening(wallId, kind = 'door', opts = {}) {
  const base = DEFAULTS[kind] || DEFAULTS.door;
  const style = opts.style || (kind === 'door' ? 'single' : kind === 'window' ? 'double' : 'open');
  return {
    id: uid('open'),
    wallId,
    kind,
    style,
    t: opts.t ?? 1,
    width: opts.width ?? base.width,
    height: opts.height ?? base.height,
    sill: opts.sill ?? base.sill,
    flipSide: !!opts.flipSide,
    flipHinge: !!opts.flipHinge,
    ...(opts.descent ? { descent: opts.descent } : {}),
    // внешний вид (model/openings.js) — только то, что задано
    ...Object.fromEntries(['leaf', 'color', 'frameColor', 'transom', 'sidelight', 'grid', 'arched', 'dressing', 'dressingColor'].filter((k) => opts[k] !== undefined && opts[k] !== null && opts[k] !== false && opts[k] !== '').map((k) => [k, opts[k]])),
  };
}

export function createRoom(levelId, points, opts = {}) {
  return {
    id: uid('room'),
    levelId,
    name: opts.name ?? 'Комната',
    points: points.map((p) => ({ x: p.x, y: p.y })),
    floor: opts.floor ?? 'laminate',
  };
}

/**
 * Проём в перекрытии: в этом месте на этаже нет пола («второй свет», атриум).
 * @param opts { through — сквозь сколько этажей списка вверх, railing: auto | none, railStyle, railHeight, railColor }
 */
export function createVoid(levelId, points, opts = {}) {
  return {
    id: uid('void'),
    levelId,
    points: points.map((p) => ({ x: p.x, y: p.y })),
    through: Math.max(1, Math.round(opts.through || 1)),
    railing: opts.railing === 'none' ? 'none' : 'auto',
    railStyle: opts.railStyle ?? 'glass',
    ...(opts.railHeight ? { railHeight: opts.railHeight } : {}),
    ...(opts.railColor ? { railColor: opts.railColor } : {}),
  };
}

/** @param opts.rise — высота подъёма до следующего этажа: по ней эскалатор получает нужную длину */
export function createStair(levelId, x, y, opts = {}) {
  const shape = opts.shape || 'straight';
  const presets = {
    // габариты под удобный шаг (ступень ~17 см, проступь ~27 см) при высоте этажа ~3 м
    straight: { width: 1.0, length: 4.8 },
    L: { width: 3.2, length: 3.4 },
    U: { width: 2.3, length: 3.3 },
    spiral: { width: 1.8, length: 1.8 },
    escalator: { width: opts.pair ? 3.2 : 1.6, length: escalatorLength('escalator', opts.rise || 3.05) },
    travelator: { width: opts.pair ? 3.2 : 1.6, length: escalatorLength('travelator', opts.rise || 3.05) },
  };
  const belt = shape === 'escalator' || shape === 'travelator';
  const p = presets[shape] || presets.straight;
  return {
    id: uid('stair'),
    levelId,
    shape,
    x,
    y,
    rotation: opts.rotation ?? 0,
    width: opts.width ?? p.width,
    length: opts.length ?? p.length,
    flight: opts.flight ?? DEFAULTS.stair.flight,
    flip: !!opts.flip,
    style: opts.style ?? 'stringer',
    color: opts.color ?? (belt ? '#b9c0c6' : COLORS.stair),
    ...(belt ? { dir: opts.dir ?? 'up', pair: !!opts.pair } : {}),
  };
}

export function createItem(levelId, type, x, y, opts = {}) {
  const c = catalogItem(type) || { w: 1, d: 1, h: 1, color: '#c9c3b8', name: type };
  const it = {
    id: uid('item'),
    // объекты сада — на землю участка, если их не ставят явно на этаж (терраса на крыше)
    levelId: c.outdoor && !opts.onLevel ? SITE_LEVEL : levelId,
    type,
    x,
    y,
    rotation: opts.rotation ?? 0,
    w: opts.w ?? c.w,
    d: opts.d ?? c.d,
    h: opts.h ?? c.h,
    elevation: opts.elevation ?? c.elevation ?? 0,
    color: opts.color ?? c.color,
    // вид лифта, ход траволатора, подъезд подиума — только заданные
    ...Object.fromEntries(['liftKind', 'dir', 'pair', 'edge'].filter((k) => opts[k]).map((k) => [k, opts[k]])),
    // отметка высоты земли: на сколько земля здесь выше (+) или ниже (−) земли у дома, м
    ...(c.heightMark ? { ground: opts.ground ?? 0.5 } : {}),
  };
  // свойства архитектуры: форма, ордер, число колонн, материал…
  for (const key of ITEM_PROP_KEYS) if (opts[key] !== undefined) setItemProp(it, key, opts[key]);
  if (opts.color) it.color = opts.color;
  return it;
}

/**
 * @param opts { type, rotation, pitch, overhang, color, cover, gutters,
 *               pitch2, breakH — ломаная крыша; hipPart — полувальмовая; parapet — плоская;
 *               contour — крыша по контуру: вершины в долях ширины и глубины }
 */
export function createRoof(levelId, x, y, w, d, opts = {}) {
  const roof = {
    id: uid('roof'),
    levelId,
    type: 'gable',
    x,
    y,
    w,
    d,
    rotation: opts.rotation ?? 0,
    pitch: opts.pitch ?? DEFAULTS.roof.pitch,
    overhang: opts.overhang ?? DEFAULTS.roof.overhang,
    color: opts.color ?? COLORS.roof,
    gutters: opts.gutters ?? true,
    ...(opts.cover ? { cover: opts.cover } : {}),
  };
  for (const k of ['pitch2', 'breakH', 'hipPart', 'parapet']) if (Number.isFinite(opts[k])) roof[k] = opts[k];
  const contour = cleanContour(opts.contour);
  if (contour) roof.contour = contour;
  setRoofType(roof, opts.type || 'gable');
  return roof;
}

/**
 * Сменить вид крыши и подставить то, без чего он не имеет смысла: ломаной — крутой
 * нижний скат, пологий верхний и высоту перелома; обычной после ломаной — обычный уклон.
 */
export function setRoofType(roof, type) {
  const was = isMansardRoof(roof);
  roof.type = type;
  if (isMansardRoof(roof)) {
    if (!was && (roof.pitch ?? 0) < 45) roof.pitch = MANSARD.pitch;
    // крутой скат с длинным свесом опускается на окна — у ломаной крыши свес короткий
    if (!was && (roof.overhang ?? 0) > MANSARD.overhang) roof.overhang = MANSARD.overhang;
    roof.pitch2 ??= MANSARD.pitch2;
    roof.breakH ??= MANSARD.breakH;
  } else if (was && roof.pitch > 45) roof.pitch = DEFAULTS.roof.pitch;
  if (type === 'halfhip') roof.hipPart ??= HALF_HIP;
  return roof;
}

export function createZone(points, material = 'lawn') {
  return {
    id: uid('zone'),
    material,
    points: points.map((p) => ({ x: p.x, y: p.y })),
  };
}
