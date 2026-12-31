/**
 * Описание редактируемых свойств для панели «Свойства».
 * Панель строит форму автоматически: каждое поле знает, как прочитать и записать значение.
 */
import { roomSunText, SUN_DAYS } from '../geometry/roomSun.js';
import { polygonArea } from '../core/geometry.js';
import { fmtArea, fmtSotki, fmtElev } from '../core/format.js';
import { LEVEL_KINDS, MAX_LEAN, MAX_REPEAT, canLean, settleLean, getLevel, levelWallHeight, canRepeat, kneeWall, isBasement, levelElevation, levelTop, renumberLevels, repeatOf } from './project.js';
import {
  COLORS,
  FLOOR_MATERIALS,
  ZONE_MATERIALS,
  ROOF_TYPES,
  STAIR_SHAPES,
  STAIR_STYLES,
  stairStyle,
  OPENING_KINDS,
  OPENING_STYLES,
  DEFAULTS,
  ROOM_NAMES,
} from './defaults.js';
import { catalogItem, familyOptions } from './catalog.js';
import { LAYERS, itemLayer } from './layers.js';
import { FACADE_DECORS, FACADE_FINISHES, roofCover, roofCoverOptions, setRoofCover } from './finishes.js';
import { roofPeak, isMansardRoof, MANSARD, HALF_HIP } from '../geometry/roofGeometry.js';
import { setRoofType } from './factories.js';
import { foundationOf, FOUNDATION_TYPES, FOUNDATION_NAMES, PLINTH_NAMES } from './foundation.js';
import { DOOR_LEAF_NAMES, DOOR_SIZE, SIDELIGHTS, WINDOW_DRESSINGS, doorLeaf, isGate, openingLook, canArchDoor, setDoorArch } from './openings.js';
import { FENCE_NAMES, fenceOf, setFenceSide, setFenceType } from './fence.js';
import { floorShare } from '../geometry/floorHoles.js';
import { PODIUM_EDGES, isPodium, podiumEdge } from '../geometry/podium.js';
import { RAIL_STYLE_NAMES, TERRACE_RAILS, VOID_RAIL, railLook, terraceRail } from './railings.js';
import { openSlabs } from '../geometry/openSlabs.js';
import { ESCALATOR_DIRS, escalatorAngle, escalatorLength, fitBelt, isEscalator, isMovingWalk } from '../geometry/escalator.js';
import { LIFT_KINDS, isLift, liftKind } from '../geometry/lift.js';
import { roofSurfaceAt, slopeAngle } from '../geometry/roofSurface.js';
import { roomNetArea } from '../geometry/roomDetect.js';
import { DESCENTS, canHaveDescent } from '../geometry/cellarEntry.js';
import { RAILINGS } from '../geometry/stairRails.js';
import { roomWindowDirections } from '../geometry/orientation.js';
import { siteGeo } from '../geometry/sun.js';
import { wallLength } from './operations.js';
import { WALL_TYPES, isBearing, wallTypeGroups, wallTypeId, wallType, finishOptions, wallSideFinish } from './wallTypes.js';
import { computeWallGeometry } from '../geometry/wallGeometry.js';
import { sideWalls } from '../geometry/lean.js';
import { withRoofs } from './massing.js';
import { setLevelLean, setWallLean } from './leanFit.js';
import { propFields } from './itemProps.js';
import { wallSides, sideLabel } from '../geometry/wallSides.js';

const isMark = (i) => !!catalogItem(i.type)?.heightMark;
const notMark = (i) => !isMark(i);

const plainStair = (s) => !isEscalator(s);
/** Подъём лестницы — до пола этажа выше. */
const riseOf = (p, s) => {
  const lvl = p && getLevel(p, s.levelId);
  return lvl ? levelWallHeight(lvl) : 3.05;
};

/** Размер; у эскалатора и траволатора — не меньше возможного. */
const sized = (key) => (e, v) => {
  e[key] = v;
  if (isEscalator(e) || isMovingWalk(e)) fitBelt(e);
};

const num = (key, label, opts = {}) => ({
  type: 'number',
  label,
  unit: opts.unit ?? 'м',
  min: opts.min ?? 0,
  max: opts.max ?? 1000,
  step: opts.step ?? 0.01,
  get: (e) => e[key],
  set: (e, v) => {
    e[key] = v;
  },
  ...opts,
});

const select = (key, label, options, extra = {}) => ({
  type: 'select',
  label,
  options,
  get: (e) => e[key],
  set: (e, v) => {
    e[key] = v;
  },
  ...extra,
});

const color = (key, label, extra = {}) => ({
  type: 'color',
  label,
  get: (e) => e[key],
  set: (e, v) => {
    e[key] = v;
  },
  ...extra,
});

const check = (key, label) => ({
  type: 'checkbox',
  label,
  get: (e) => !!e[key],
  set: (e, v) => {
    e[key] = v;
  },
});

const rotation = num('rotation', 'Поворот', { unit: '°', min: -360, max: 360, step: 1 });
const posX = num('x', 'Положение X', { min: -1000, max: 1000, step: 0.05, hint: 'Центр объекта, м' });
const posY = num('y', 'Положение Y', { min: -1000, max: 1000, step: 0.05, hint: 'Центр объекта, м' });

const readonly = (label, get) => ({ type: 'readonly', label, get });

/** Сторона стены: смотрит ли на улицу и какая комната за ней. */
function wallSide(w, p, side) {
  const geoms = computeWallGeometry(p.walls.filter((x) => x.levelId === w.levelId));
  return wallSides(p, w.levelId, geoms).get(w.id)?.[side] || { outside: false, room: null };
}

const sideCtx = (w, p, side) => ({ outside: wallSide(w, p, side).outside, facade: p.facade || 'plaster', facadeColor: COLORS.facade, interiorColor: COLORS.interior, plinthColor: foundationOf(p).color, plinthFinish: foundationOf(p).finish });

/** Два поля отделки одной стороны стены: материал и цвет. */
function wallSideFields(side) {
  const fk = `finish${side}`;
  const ck = `color${side}`;
  const visible = (w) => !wallType(w).glass;
  const where = (w, p) => (wallSide(w, p, side).outside ? 'снаружи' : 'в помещениях');
  // несколько стен разом: правим «ту же» сторону по смыслу (наружную или внутреннюю), а не по букве
  const sameSide = (w, p, first) => {
    const want = wallSide(first, p, side).outside;
    const hit = ['A', 'B'].filter((k) => wallSide(w, p, k).outside === want);
    return hit.length === 1 ? hit[0] : side;
  };
  const setColor = (w, k, v) => {
    // старый общий цвет стены переезжает на обе стороны
    if (w.color) {
      w.colorA = w.colorA || w.color;
      w.colorB = w.colorB || w.color;
      w.color = null;
    }
    if (v) w[`color${k}`] = v;
    else delete w[`color${k}`];
  };
  const setFinish = (w, k, v) => {
    if (v) w[`finish${k}`] = v;
    else delete w[`finish${k}`];
  };
  return [
    {
      type: 'select',
      label: (w, p) => `Отделка ${sideLabel(wallSide(w, p, side))}`,
      hint: 'У стены две стороны — у каждой своя отделка. «По умолчанию» — как задано типом стены и отделкой фасада проекта',
      options: (w, p) => ({ '': 'По умолчанию', ...finishOptions(wallSide(w, p, side).outside) }),
      get: (w) => w[fk] || '',
      set: (w, v) => setFinish(w, side, v),
      bulkLabel: (w, p) => `Отделка ${where(w, p)}`,
      bulkSet: (w, v, p, first) => setFinish(w, sameSide(w, p, first), v),
      visible,
      bulk: true,
    },
    {
      type: 'color',
      label: (w, p) => `Цвет ${sideLabel(wallSide(w, p, side))}`,
      allowReset: true,
      get: (w, p) => w[ck] || wallSideFinish(w, side, sideCtx(w, p, side)).color,
      set: (w, v) => setColor(w, side, v),
      bulkLabel: (w, p) => `Цвет ${where(w, p)}`,
      bulkSet: (w, v, p, first) => setColor(w, sameSide(w, p, first), v),
      visible,
      bulk: true,
    },
  ];
}

export const SCHEMAS = {
  wall: [
    {
      type: 'number',
      label: 'Длина',
      unit: 'м',
      min: 0.1,
      max: 200,
      step: 0.01,
      get: (w) => wallLength(w),
      set: (w, v) => {
        const L = wallLength(w) || 1;
        const k = v / L;
        w.x2 = w.x1 + (w.x2 - w.x1) * k;
        w.y2 = w.y1 + (w.y2 - w.y1) * k;
      },
      hint: 'Конец стены сдвигается, начало остаётся на месте',
    },
    readonly('Роль', (w) => `${w.kind === 'exterior' ? 'наружная' : 'внутренняя'}, ${isBearing(w) ? 'несущая — держит перекрытие и крышу' : 'не несущая (перегородка)'}`),
    {
      type: 'select',
      label: 'Тип стены',
      hint: 'Из чего сложена стена: задаёт толщину, вид на срезе, штриховку на плане и строку сметы',
      groups: wallTypeGroups(),
      options: {},
      get: (w) => wallTypeId(w),
      set: (w, v) => {
        const t = WALL_TYPES[v];
        if (!t) return;
        w.type = v;
        w.kind = t.role;
        w.thickness = t.thickness;
      },
      rebuild: true,
      bulk: true,
    },
    num('thickness', 'Толщина', { min: 0.01, max: 1.5, bulk: true }),
    {
      ...num('height', 'Высота', { min: 0.3, max: 12, bulk: true }),
      placeholder: 'как у этажа',
      allowEmpty: true,
    },
    {
      ...num('lean', 'Наклон этой стороны', { min: -MAX_LEAN, max: MAX_LEAN, step: 0.1, hint: 'Верх стены уходит наружу на столько за этаж, с минусом — внутрь; 0 — отвесная. Меняется вся сторона дома, крыша — вслед за ней' }),
      placeholder: 'как у этажа',
      allowEmpty: true,
      get: (w) => (Number.isFinite(w.lean) ? w.lean : null),
      set: (w, v, p) => withRoofs(p, w.levelId, () => setWallLean(p, w, v)),
      visible: (w, p) => sideWalls(p, w).length > 0,
    },
    ...wallSideFields('A'),
    ...wallSideFields('B'),
  ],
  opening: [
    select('kind', 'Вид', OPENING_KINDS, {
      set: (o, v) => {
        o.kind = v;
        o.style = Object.keys(OPENING_STYLES[v])[0];
        const d = DEFAULTS[v];
        o.width = d.width;
        o.height = d.height;
        o.sill = d.sill;
      },
      rebuild: true,
    }),
    { type: 'select', label: 'Направление', hint: 'У парного направо идёт это полотно, налево — встречное', options: ESCALATOR_DIRS, get: (s) => s.dir || 'up', set: (s, v) => (s.dir = v), visible: isEscalator, bulk: true },
    { type: 'checkbox', label: 'Парный: вверх и вниз', get: (s) => !!s.pair, set: (s, v) => ((s.pair = v), (s.width = v ? 3.2 : 1.6)), visible: isEscalator, rebuild: true },
    { ...readonly('Наклон', (s, p) => `${Math.round(escalatorAngle(s, riseOf(p, s)))}°`), visible: isEscalator },
    {
      type: 'select',
      label: 'Конструкция',
      options: (o) => OPENING_STYLES[o.kind] || {},
      get: (o) => o.style,
      // ворота и гармошка шире обычной двери: при смене конструкции подставляем её размер
      set: (o, v) => {
        const was = isGate(o) || o.style === 'fold';
        o.style = v;
        const now = isGate(o) || v === 'fold';
        if (o.kind === 'door' && (was || now) && DOOR_SIZE[v]) [o.width, o.height] = DOOR_SIZE[v];
      },
      rebuild: true,
      bulk: true,
    },
    { type: 'select', label: 'Полотно', options: DOOR_LEAF_NAMES, get: (o) => doorLeaf(o), set: (o, v) => (o.leaf = v), visible: (o) => o.kind === 'door' && !isGate(o), bulk: true },
    num('width', 'Ширина', { min: 0.3, max: 8 }),
    num('height', 'Высота', { min: 0.3, max: 5 }),
    num('sill', 'От пола', { min: 0, max: 3, hint: 'Высота подоконника или порога' }),
    num('t', 'Центр от начала стены', { min: 0, max: 200 }),
    { ...check('flipSide', 'Открывание на другую сторону'), visible: (o) => o.kind === 'door' },
    { ...check('flipHinge', 'Петли с другой стороны'), visible: (o) => o.kind === 'door' && !isGate(o) && o.style !== 'double' && o.style !== 'sliding' },
    num('transom', 'Фрамуга над дверью', { min: 0, max: 1.5, step: 0.05, hint: 'Остеклённая часть над полотном; 0 — без фрамуги. Входит в высоту проёма', get: (o) => o.transom ?? 0, visible: (o) => o.kind === 'door' && !isGate(o), bulk: true }),
    { type: 'select', label: 'Остекление сбоку', options: SIDELIGHTS, get: (o) => (SIDELIGHTS[o.sidelight] ? o.sidelight : 'none'), set: (o, v) => (o.sidelight = v), visible: (o) => o.kind === 'door' && !isGate(o), bulk: true },
    { ...check('grid', 'Раскладка (шпросы)'), visible: (o) => o.kind === 'window', bulk: true },
    { ...check('arched', 'Арочный верх'), set: (o, v) => (o.kind === 'door' ? setDoorArch(o, v) : (o.arched = v)), visible: (o) => o.kind === 'window' || canArchDoor(o), bulk: true },
    { type: 'select', label: 'Шторы', options: WINDOW_DRESSINGS, get: (o) => openingLook(o).dressing, set: (o, v) => (o.dressing = v), visible: (o) => o.kind === 'window', bulk: true },
    color('dressingColor', 'Цвет штор', { get: (o) => openingLook(o).dressingColor, allowReset: true, visible: (o) => o.kind === 'window' && openingLook(o).dressing !== 'none', bulk: true }),
    color('color', (o) => (isGate(o) ? 'Цвет ворот' : 'Цвет полотна'), { get: (o) => openingLook(o).leafColor, allowReset: true, visible: (o) => o.kind === 'door' && openingLook(o).glass !== 'full', bulk: true }),
    color('frameColor', (o) => (o.kind === 'window' ? 'Цвет рамы' : o.kind === 'arch' ? 'Цвет наличника' : 'Цвет коробки'), { get: (o) => openingLook(o).frameColor, allowReset: true, bulk: true }),
    {
      type: 'select',
      label: 'Спуск с улицы',
      hint: 'Дверь в наружной стене подвала: приямок со ступенями от земли до пола подвала',
      options: DESCENTS,
      get: (o) => (DESCENTS[o.descent] ? o.descent : 'out'),
      set: (o, v) => (o.descent = v),
      visible: (o, p) => !!p && canHaveDescent(p, o),
    },
  ],
  room: [
    { type: 'text', label: 'Название', list: ROOM_NAMES, get: (r) => r.name, set: (r, v) => (r.name = v) },
    select('floor', 'Пол', Object.fromEntries(Object.entries(FLOOR_MATERIALS).map(([k, m]) => [k, m.name]))),
    check('heatedFloor', 'Тёплый пол'),
    readonly('Площадь (чистая)', (r, p) => fmtArea(roomNetArea(r, p.walls.filter((w) => w.levelId === r.levelId)) * floorShare(p, r))),
    readonly('Площадь по осям', (r) => fmtArea(polygonArea(r.points))),
    readonly('Окна выходят на', (r, p) => roomWindowDirections(p, r).join(', ') || 'окон нет'),
    readonly('Солнце зимой', (r, p) => roomSunText(p, r, SUN_DAYS.winter)),
    readonly('Солнце летом', (r, p) => roomSunText(p, r, SUN_DAYS.summer)),
  ],
  stair: [
    select('shape', 'Форма', STAIR_SHAPES, {
      set: (s, v, p) => {
        s.shape = v;
        const belt = isEscalator(s);
        const dims = belt ? [s.pair ? 3.2 : 1.6, escalatorLength(v, riseOf(p, s))] : { straight: [1.0, 4.8], L: [3.2, 3.4], U: [2.3, 3.3], spiral: [1.8, 1.8] }[v];
        [s.width, s.length] = dims;
        if (belt) s.dir ||= 'up';
      },
      rebuild: true,
    }),
    {
      type: 'select',
      label: 'Конструкция',
      options: STAIR_STYLES,
      get: (s) => stairStyle(s),
      set: (s, v) => (s.style = v),
      visible: (s) => s.shape !== 'spiral' && plainStair(s),
    },
    {
      type: 'select',
      label: 'Перила',
      options: RAILINGS,
      get: (s) => (RAILINGS[s.railing] ? s.railing : 'auto'),
      set: (s, v) => (s.railing = v),
      visible: plainStair,
      rebuild: true,
      bulk: true,
    },
    { type: 'select', label: 'Стиль перил', options: RAIL_STYLE_NAMES, get: (s) => railLook(s).style, set: (s, v) => (s.railStyle = v), visible: (s) => plainStair(s) && s.railing !== 'none', bulk: true },
    num('railHeight', 'Высота перил', { min: 0.5, max: 1.5, step: 0.05, get: (s) => railLook(s).height, visible: (s) => plainStair(s) && s.railing !== 'none', bulk: true }),
    color('railColor', 'Цвет перил', { get: (s) => railLook(s).rail, allowReset: true, visible: (s) => plainStair(s) && s.railing !== 'none', bulk: true }),
    num('width', 'Ширина', { min: 0.6, max: 6, set: sized('width') }),
    num('length', 'Длина', { min: 0.6, max: 60, visible: (s) => s.shape !== 'spiral', set: sized('length') }),
    num('flight', 'Ширина марша', { min: 0.6, max: 2, visible: (s) => s.shape === 'L' || s.shape === 'U' }),
    rotation,
    posX,
    posY,
    { ...check('flip', 'Зеркально'), visible: plainStair },
    color('color', 'Цвет'),
  ],
  item: [
    readonly('Объект', (i) => i.name || catalogItem(i.type)?.name || i.type),
    {
      type: 'select',
      label: 'Вид',
      options: (i) => familyOptions(i.type) || {},
      get: (i) => i.type,
      // другой вид того же предмета: место и размеры остаются, цвет — если его не меняли
      set: (i, v) => {
        const was = catalogItem(i.type);
        const now = catalogItem(v);
        if (!now) return;
        if (!i.color || i.color.toLowerCase() === String(was?.color).toLowerCase()) i.color = now.color;
        if (was && Math.abs(i.h - was.h) < 1e-6) i.h = now.h;
        i.type = v;
      },
      visible: (i) => !!familyOptions(i.type),
      rebuild: true,
      bulk: true,
    },
    { type: 'select', label: 'Вид лифта', options: LIFT_KINDS, get: (i) => liftKind(i), set: (i, v) => (i.liftKind = v), visible: isLift, rebuild: true, bulk: true },
    { type: 'select', label: 'Направление', options: ESCALATOR_DIRS, get: (i) => i.dir || 'up', set: (i, v) => (i.dir = v), visible: isMovingWalk, bulk: true },
    { type: 'checkbox', label: 'Парный: туда и обратно', get: (i) => !!i.pair, set: (i, v) => ((i.pair = v), (i.w = v ? 3.2 : 1.6)), visible: isMovingWalk, rebuild: true },
    { type: 'select', label: 'Подъём на подиум', options: PODIUM_EDGES, get: (i) => podiumEdge(i), set: (i, v) => (i.edge = v), visible: isPodium, bulk: true },
    ...propFields(),
    num('ground', 'Высота земли', {
      min: -10,
      max: 10,
      step: 0.05,
      hint: 'На сколько земля в этой точке выше (+) или ниже (−) земли у дома. По отметкам строится рельеф участка, у дома земля остаётся ровной.',
      get: (i) => +i.ground || 0,
      visible: isMark,
    }),
    num('w', 'Ширина', { min: 0.05, max: 30, visible: notMark, set: sized('w') }),
    num('d', 'Глубина', { min: 0.05, max: 60, visible: notMark, set: sized('d') }),
    num('h', 'Высота', { min: 0.01, max: 20, visible: notMark }),
    { ...rotation, visible: notMark },
    posX,
    posY,
    num('elevation', (i) => (catalogItem(i.type)?.onTop ? 'Над верхом стен' : 'Над полом'), { min: 0, max: 40, visible: (i) => notMark(i) && !catalogItem(i.type)?.ceiling && !catalogItem(i.type)?.roofMount }),
    { ...readonly('Высота', () => 'под потолком'), visible: (i) => !!catalogItem(i.type)?.ceiling },
    {
      ...readonly('Положение', (i, p) => {
        const s = roofSurfaceAt(p, i.levelId, i);
        return s ? `в скате крыши, уклон ${Math.round(slopeAngle(s))}°` : 'не на крыше — передвиньте на скат';
      }),
      visible: (i) => !!catalogItem(i.type)?.roofMount,
    },
    { ...readonly('Слой', (i) => LAYERS.find(([k]) => k === itemLayer(i))?.[1]), visible: (i) => catalogItem(i.type)?.category === 'mep' },
    { ...color('color', 'Цвет'), visible: notMark },
  ],
  roof: [
    select('type', 'Тип', ROOF_TYPES, { set: (r, v) => setRoofType(r, v), rebuild: true, bulk: true }),
    { type: 'select', label: 'Покрытие', options: (r) => roofCoverOptions(r), get: (r) => roofCover(r), set: (r, v) => setRoofCover(r, v), bulk: true },
    num('pitch', 'Уклон', { unit: '°', min: 0, max: 60, step: 1, visible: (r) => r.type !== 'flat' && !isMansardRoof(r), bulk: true }),
    num('pitch', 'Уклон нижнего ската', { unit: '°', min: 45, max: 85, step: 1, visible: isMansardRoof }),
    num('pitch2', 'Уклон верхнего ската', { unit: '°', min: 5, max: 60, step: 1, get: (r) => r.pitch2 ?? MANSARD.pitch2, visible: isMansardRoof }),
    num('breakH', 'Высота перелома', { min: 0.5, max: 6, step: 0.05, hint: 'От верха стен до перелома скатов — высота крутой части', get: (r) => r.breakH ?? MANSARD.breakH, visible: isMansardRoof }),
    num('hipPart', 'Вальма срезает', {
      unit: '%',
      min: 10,
      max: 90,
      step: 5,
      hint: 'Какую часть высоты фронтона занимает вальма',
      get: (r) => Math.round((r.hipPart ?? HALF_HIP) * 100),
      set: (r, v) => (r.hipPart = v / 100),
      visible: (r) => r.type === 'halfhip',
    }),
    num('overhang', 'Свес', { min: 0, max: 2, bulk: true }),
    num('parapet', 'Парапет', { min: 0, max: 1.5, step: 0.05, hint: 'Бортик по краю плоской крыши; 0 — без парапета', get: (r) => r.parapet ?? 0, visible: (r) => r.type === 'flat' }),
    { ...check('gutters', 'Водостоки'), visible: (r) => r.type !== 'flat', bulk: true },
    {
      type: 'select',
      label: 'Форма в плане',
      options: { contour: 'По контуру дома', rect: 'Прямоугольник' },
      hint: 'По контуру — скат от каждой стены круглого или гранёного дома. Вернуть её после прямоугольника можно кнопкой «Крыша по контуру»',
      get: (r) => (r.contour ? 'contour' : 'rect'),
      set: (r, v) => v === 'rect' && delete r.contour,
      visible: (r) => !!r.contour,
    },
    num('w', 'Ширина (вдоль конька)', { min: 1, max: 60 }),
    num('d', 'Глубина', { min: 1, max: 60 }),
    rotation,
    posX,
    posY,
    color('color', 'Цвет кровли', { bulk: true }),
    readonly('Высота конька', (r) => `${roofPeak(r).toFixed(2).replace('.', ',')} м`),
  ],
  void: [
    num('through', 'Сквозь этажи', { min: 1, max: 40, step: 1, unit: '', hint: 'Сколько этажей списка подряд без перекрытия, считая вверх от этого. Типовой этаж — один, проём есть на всех его повторах', set: (v, n) => (v.through = Math.max(1, Math.round(n))) }),
    { type: 'select', label: 'Ограждение', options: { auto: 'По свободному краю', none: 'Без ограждения' }, get: (v) => (v.railing === 'none' ? 'none' : 'auto'), set: (v, x) => (v.railing = x), rebuild: true, bulk: true },
    { type: 'select', label: 'Вид ограждения', options: RAIL_STYLE_NAMES, get: (v) => railLook({ railStyle: 'glass', ...v }).style, set: (v, x) => (v.railStyle = x), visible: (v) => v.railing !== 'none', bulk: true },
    num('railHeight', 'Высота ограждения', { min: 0.8, max: 1.5, step: 0.05, get: (v) => v.railHeight || VOID_RAIL, visible: (v) => v.railing !== 'none', bulk: true }),
    color('railColor', 'Цвет ограждения', { get: (v) => railLook({ railStyle: 'glass', ...v }).rail, allowReset: true, visible: (v) => v.railing !== 'none', bulk: true }),
    readonly('Площадь', (v) => fmtArea(polygonArea(v.points))),
  ],
  zone: [
    select('material', 'Покрытие', Object.fromEntries(Object.entries(ZONE_MATERIALS).map(([k, m]) => [k, m.name]))),
    readonly('Площадь', (z) => fmtArea(polygonArea(z.points))),
  ],
  site: [
    readonly('Площадь', (s) => `${fmtArea(polygonArea(s.boundary))} · ${fmtSotki(polygonArea(s.boundary))}`),
    { type: 'checkbox', label: 'Забор', get: (s) => !!s.fence.enabled, set: (s, v) => (s.fence.enabled = v), rebuild: true },
    { type: 'select', label: 'Вид забора', options: FENCE_NAMES, get: (s) => fenceOf(s).type, set: setFenceType, visible: (s) => s.fence.enabled },
    {
      ...num('height', 'Высота забора', { min: 0.3, max: 4 }),
      get: (s) => s.fence.height,
      set: (s, v) => (s.fence.height = v),
      visible: (s) => s.fence.enabled,
    },
    { type: 'color', label: 'Цвет забора', get: (s) => fenceOf(s).color, set: (s, v) => (s.fence.color = v), allowReset: true, visible: (s) => s.fence.enabled },
    // отдельная сторона: свой вид, высота или без забора
    {
      type: 'select',
      label: 'Сторона забора',
      hint: 'Выберите сторону участка, чтобы задать ей свой забор',
      options: (s) => Object.fromEntries(s.boundary.map((_, i) => [i, sideName(s, i)])),
      get: (s) => String(Math.min(fenceSideIndex, s.boundary.length - 1)),
      set: (s, v) => (fenceSideIndex = Number(v)),
      visible: (s) => s.fence.enabled,
      rebuild: true,
    },
    {
      type: 'select',
      label: 'На этой стороне',
      options: { same: 'Как у всего забора', ...FENCE_NAMES, off: 'Без забора' },
      get: (s) => {
        const side = s.fence.sides?.[sideIndex(s)] || {};
        return side.off ? 'off' : FENCE_NAMES[side.type] ? side.type : 'same';
      },
      set: (s, v) => setFenceSide(s, sideIndex(s), v === 'off' ? { off: true, type: null } : { off: false, type: v === 'same' ? null : v }),
      visible: (s) => s.fence.enabled,
      rebuild: true,
    },
    {
      ...num('sideHeight', 'Высота на этой стороне', { min: 0.3, max: 4 }),
      placeholder: 'как у всего',
      allowEmpty: true,
      get: (s) => s.fence.sides?.[sideIndex(s)]?.height ?? null,
      set: (s, v) => setFenceSide(s, sideIndex(s), { height: v }),
      visible: (s) => s.fence.enabled && !s.fence.sides?.[sideIndex(s)]?.off,
    },
    { ...readonly('Ворота и калитка', () => 'в каталоге → «Участок»: встают на линию забора'), visible: (s) => s.fence.enabled },
    {
      ...num('north', 'Север на плане', { min: -180, max: 180, step: 5, unit: '°', hint: '0 — север вверху плана, 90 — справа. Стрелка севера — в углу плана' }),
      get: (s) => siteGeo(s).north,
      set: (s, v) => (s.north = v),
    },
    { ...num('lat', 'Широта', { min: -66, max: 66, step: 0.01, unit: '°', hint: 'Для солнца по дате и времени. По умолчанию — Бишкек' }), get: (s) => siteGeo(s).lat, set: (s, v) => (s.lat = v) },
    { ...num('lon', 'Долгота', { min: -180, max: 180, step: 0.01, unit: '°' }), get: (s) => siteGeo(s).lon, set: (s, v) => (s.lon = v) },
    { ...num('tz', 'Часовой пояс (UTC+)', { min: -12, max: 14, step: 1, unit: 'ч' }), get: (s) => siteGeo(s).tz, set: (s, v) => (s.tz = v) },
    {
      ...num('setback', 'Отступ дома от границ', { min: 0, max: 20, step: 0.5, hint: 'Проверка предупредит, если дом стоит ближе к забору' }),
      get: (s) => (Number.isFinite(s.setback) ? s.setback : 3),
      set: (s, v) => (s.setback = v),
    },
  ],
};

export const LEVEL_SCHEMA = [
  { type: 'text', label: 'Название', get: (l) => l.name, set: (l, v) => (l.name = v) },
  select('kind', 'Тип этажа', LEVEL_KINDS, { get: (l) => l.kind || 'floor' }),
  num('repeat', 'Повторов по высоте', {
    min: 1,
    max: MAX_REPEAT,
    step: 1,
    unit: '',
    hint: 'Типовой этаж: рисуете один раз, а в доме он повторяется столько раз. Правка сразу видна на всех',
    visible: (l, p) => canRepeat(p, l),
    get: (l, p) => repeatOf(p, l),
    set: (l, v, p) => {
      if (v > 1) l.repeat = Math.round(v);
      else delete l.repeat;
      settleLean(p, l);
      renumberLevels(p);
    },
  }),
  num('height', 'Высота в чистоте', { min: 2, max: 8, step: 0.05, visible: (l) => l.kind !== 'attic' }),
  num('kneeWall', 'Высота «колена»', {
    min: 0.3,
    max: 2.5,
    step: 0.05,
    hint: 'От пола мансарды до начала скатов крыши у наружных стен',
    get: (l) => kneeWall(l),
    visible: (l) => l.kind === 'attic',
  }),
  num('foundation', 'Над землёй', {
    min: 0,
    max: 2.5,
    step: 0.05,
    hint: 'Насколько верх подвала (пол первого этажа) поднят над землёй — это высота цоколя',
    get: (l, p) => p.foundation,
    set: (l, v, p) => (p.foundation = v),
    visible: (l) => l.kind === 'basement',
  }),
  num('slab', 'Толщина перекрытия', { min: 0.1, max: 0.6 }),
  num('lean', 'Наклон наружных стен', {
    min: -MAX_LEAN,
    max: MAX_LEAN,
    step: 0.1,
    hint: 'На сколько верх стен уходит наружу за высоту этажа; с минусом — внутрь. План этажа — это его пол, верх показан тонким пунктиром. Своё число у стороны дома — в свойствах стены',
    get: (l) => l.lean || 0,
    set: (l, v, p) => withRoofs(p, l.id, () => setLevelLean(l, v)),
    visible: (l, p) => canLean(p, l),
  }),
  select('terraceRail', 'Ограда террасы на уступе', TERRACE_RAILS, {
    get: (l) => terraceRail(l),
    set: (l, v) => (v === 'glass' ? delete l.terraceRail : (l.terraceRail = v)),
    hint: 'Этаж меньше нижнего — вокруг него остаётся открытая терраса',
    visible: (l, p) => !!openSlabs(p, l.id)?.decks.length,
  }),
  { type: 'readonly', label: 'Отметка пола', get: (l, p) => `${fmtElev(levelElevation(p, l.id))} м` },
  { type: 'readonly', label: 'Верх последнего повтора', visible: (l, p) => repeatOf(p, l) > 1, get: (l, p) => `${fmtElev(levelTop(p, l.id))} м` },
];

/** Сторона забора, выбранная в свойствах участка (состояние панели, в проект не попадает). */
let fenceSideIndex = 0;
const sideIndex = (s) => Math.min(fenceSideIndex, s.boundary.length - 1);

/** «Сторона 2 — справа, 40,0 м»: где сторона на плане и её длина. */
function sideName(site, i) {
  const b = site.boundary;
  const a = b[i];
  const c = b[(i + 1) % b.length];
  const cx = b.reduce((sum, p) => sum + p.x, 0) / b.length;
  const cy = b.reduce((sum, p) => sum + p.y, 0) / b.length;
  const dx = (a.x + c.x) / 2 - cx;
  const dy = (a.y + c.y) / 2 - cy;
  const where = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'справа' : 'слева') : dy < 0 ? 'сверху' : 'снизу';
  return `Сторона ${i + 1} — ${where}, ${Math.hypot(c.x - a.x, c.y - a.y).toFixed(1).replace('.', ',')} м`;
}

/** Нижний этаж — подвал: фундаментом служат его стены и плита, вид фундамента не выбирают. */
const onBasement = (p) => isBasement(p.levels[0]);

export const PROJECT_SCHEMA = [
  { type: 'text', label: 'Название проекта', get: (p) => p.name, set: (p, v) => (p.name = v) },
  select('facade', 'Отделка фасада', FACADE_FINISHES, { get: (p) => p.facade || 'plaster' }),
  select('facadeDecor', 'Декор фасада', FACADE_DECORS, { get: (p) => p.facadeDecor || 'none', hint: 'Виден в 3D снаружи дома, в смету не входит' }),
  select('foundationType', 'Фундамент', FOUNDATION_NAMES, {
    get: (p) => foundationOf(p).type,
    hint: (p) => FOUNDATION_TYPES[foundationOf(p).type].hint,
    visible: (p) => !onBasement(p),
    rebuild: true,
  }),
  { type: 'readonly', label: 'Фундамент', get: () => 'стены и плита подвала', visible: onBasement },
  num('foundation', 'Высота цоколя', { min: 0, max: 2.5, step: 0.05, hint: 'На сколько пол первого этажа выше земли' }),
  select('plinthFinish', 'Отделка цоколя', PLINTH_NAMES, { get: (p) => foundationOf(p).finish }),
  color('plinthColor', 'Цвет цоколя', { get: (p) => foundationOf(p).color, allowReset: true }),
  num('blindArea', 'Отмостка', { min: 0, max: 2, step: 0.05, hint: 'Ширина бетонной полосы вокруг дома; 0 — без отмостки', get: (p) => foundationOf(p).blind }),
];
