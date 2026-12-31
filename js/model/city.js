/**
 * Город: настоящий район из открытой карты и правки пользователя поверх него. Без DOM и без three.
 *
 * Карта лежит в cities/<id>/: city.json (центр, границы, список квадратов, населённые пункты), heights.json
 * (рельеф города и гор вокруг), overview.webp (общий вид сверху), far.bin (крупные здания для вида издалека)
 * и по файлу на квадрат <i>_<j>.json. Квадрат: b — здания { i: id, p: контур, f: этажей, h: высота, k: вид, n: название },
 * r — дороги { c: класс, w: ширина, p, n }, a — участки земли { k, p }, t — деревья.
 * Дополнения (tools/city/enrich.py): у здания d — адрес, s — организации, e — этажность по длине тени, z — вид по участку
 * и снимкам (это оценки, а не факты); g — деревья со снимков, o — уличные предметы [вид, x, y, название].
 * Мосты (tools/city/bridges.py) — v: { i: id, c, w, n, l: уровень, p: ось, z: [м·10 вдоль оси, см над землёй, …], u: [от, до, …] — где
 * под мостом дорога }; запись целиком лежит в каждом квадрате, который задевает, и высота на границе сходится. Без z — мостик вровень
 * с дорогой, только перила; j — тропинка по краю чужого моста: с земли её убрать. Подробнее — geometry/cityBridges.js.
 * q у моста — его ось на карте, если сам он сдвинут в сторону, чтобы обойти дом.
 * Тоннели (tools/city/tunnels.py) — d: { i: id, c, w, n, p: ось, z: [м·10 вдоль оси, глубина в см, …], u: [от, до, …] — где сверху перекрытие }.
 * Там же: запись без z — дорога на земле, которую не нарисовали из-за тоннеля на ней; b — здание над самим съездом, это навес.
 * Подробнее — geometry/cityTunnels.js.
 * Контуры — дециметры от угла квадрата: первая точка целиком, дальше приращения.
 * Координаты города, как и плана: x — на восток, y — на юг, метры от центра города.
 *
 * Файлы карты не меняются. Правки — отдельно, { id здания: { floors, kind, look, color, name, house, turn, form, glass, parts, front } },
 * где form — форма здания (geometry/cityForms.js), glass — витраж { tint, step, frame }, parts — архитектурные элементы
 * (geometry/cityPartKinds.js), front — какой стороной стоит главный фасад: 0…3, четверти оборота от длинной стороны;
 * поэтому карту можно обновить, не потеряв сделанное. gone — здание снесено. Своё — дороги, кварталы,
 * дома — в плане (cityPlan.js); свой городок — та же карта, только пустая (townMeta).
 */
import { bboxOf, convexHull, polygonArea, polygonCentroid, polygonSignedArea, simplifyPolygon, toWorld } from '../core/geometry.js';
import { cleanForm, cleanGlass, formTiers, rectAlong } from '../geometry/cityForms.js';
import { cleanParts } from '../geometry/cityPartKinds.js';
import { cutRoads, makeBridge } from '../geometry/cityBridges.js';
import { makeTunnel, offPits } from '../geometry/cityTunnels.js';
import { StreetPath } from '../geometry/streetSpace.js';
import { cityFacts } from './cityCenters.js';
import { marketFacts } from './cityMarkets.js';
import { LANDMARKS } from './landmarks.js';
import { MARGIN, boxesMeet, composeTile, findInPlan, indexPlan, normalizePlan, ownTunnels, planDiff, planFits } from './cityPlan.js';

export const CITY_VERSION = 2;
export const MAX_FLOORS = 60;

/** Виды зданий: название, высота этажа, этажность по умолчанию и облик, когда о здании ничего не известно. */
export const CITY_KINDS = {
  apartments: { name: 'Многоквартирный дом', floorH: 2.9, floors: 5, look: 'plaster' },
  house: { name: 'Частный дом', floorH: 2.9, floors: 1, look: 'private' },
  office: { name: 'Офисы, гостиница', floorH: 3.4, floors: 4, look: 'glass' },
  retail: { name: 'Магазин, торговый центр', floorH: 4, floors: 2, look: 'glass' },
  school: { name: 'Школа, вуз', floorH: 3.4, floors: 3, look: 'public' },
  kindergarten: { name: 'Детский сад', floorH: 3.2, floors: 2, look: 'public' },
  public: { name: 'Общественное здание', floorH: 3.6, floors: 2, look: 'public' },
  industrial: { name: 'Производство, склад', floorH: 5, floors: 1, look: 'industrial' },
  garage: { name: 'Гаражи', floorH: 2.8, floors: 1, look: 'plain' },
  shed: { name: 'Хозпостройка, киоск', floorH: 2.7, floors: 1, look: 'plain' },
  roof: { name: 'Навес', floorH: 3.2, floors: 1, look: 'canopy' },
};

/** Облик фасада и его цвета на выбор. */
export const CITY_LOOKS = {
  panel: { name: 'Панельный', colors: ['#d9d4c8', '#cfd3d4', '#d8cdb8', '#c9d2cf'] },
  brick: { name: 'Кирпичный', colors: ['#b9785a', '#c49a72', '#a8694f', '#d0b089'] },
  plaster: { name: 'Штукатурка, новый ЖК', colors: ['#e6dccb', '#dcd6cf', '#e8d3b4', '#cfc6bb', '#d9c3a6'] },
  glass: { name: 'Стеклянный', colors: ['#c8d2d8', '#b9c6cf', '#d5d9da'] },
  public: { name: 'Общественное здание', colors: ['#e3d8c4', '#d9dcd9', '#e0cfae'] },
  private: { name: 'Частный дом', colors: ['#e6dfd2', '#d8c3a2', '#c98f6c', '#dfe0dc', '#ccb79a'] },
  industrial: { name: 'Производственный', colors: ['#b9c0c4', '#c6c2b8', '#a9b3b8'] },
  plain: { name: 'Без окон', colors: ['#c2bcb0', '#b3b3ae', '#a98f78'] },
  canopy: { name: 'Навес на столбах', colors: ['#9fa9ae', '#a78f7a'] },
};

/** Точки контура в метрах города. */
function unpack(p, ox, oy) {
  const out = [];
  let x = 0;
  let y = 0;
  for (let i = 0; i + 1 < p.length; i += 2) {
    x += p[i];
    y += p[i + 1];
    out.push({ x: ox + x / 10, y: oy + y / 10 });
  }
  return out;
}

/** Число 0…1 из строки: у каждого здания свой цвет и окна, но всегда одни и те же. */
export function cityHash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

/**
 * Прямоугольник наименьшей площади вокруг контура: w — длинная сторона, angle — её поворот, градусы;
 * fill — какую долю прямоугольника занимает контур.
 */
export function minRect(points) {
  const hull = convexHull(points);
  let best = null;
  for (let i = 0; i < hull.length; i++) {
    const a = hull[i];
    const b = hull[(i + 1) % hull.length];
    const an = Math.atan2(b.y - a.y, b.x - a.x);
    const c = Math.cos(an);
    const s = Math.sin(an);
    const box = bboxOf(hull.map((p) => ({ x: p.x * c + p.y * s, y: -p.x * s + p.y * c })));
    const w = box.maxX - box.minX;
    const d = box.maxY - box.minY;
    if (best && w * d >= best.w * best.d - 1e-9) continue;
    const u = (box.minX + box.maxX) / 2;
    const v = (box.minY + box.maxY) / 2;
    best = { x: u * c - v * s, y: u * s + v * c, w, d, angle: (an * 180) / Math.PI };
  }
  if (!best) return { x: points[0]?.x || 0, y: points[0]?.y || 0, w: 0, d: 0, angle: 0, fill: 0 };
  if (best.d > best.w) [best.w, best.d, best.angle] = [best.d, best.w, best.angle + 90];
  best.angle = ((best.angle % 180) + 180) % 180; // длинная сторона смотрит всегда в одну половину круга
  best.fill = polygonArea(points) / (best.w * best.d || 1);
  return best;
}

/** Деревья со снимков: по 3 байта — 10 бит x, 10 бит y (метры от угла квадрата) и 4 бита высоты (по 2 м). */
function unpackTrees(g, ox, oy) {
  const s = atob(g);
  const out = [];
  for (let i = 0; i + 2 < s.length; i += 3) {
    const v = (s.charCodeAt(i) << 16) | (s.charCodeAt(i + 1) << 8) | s.charCodeAt(i + 2);
    out.push({ x: ox + (v >> 14) + 0.5, y: oy + ((v >> 4) & 1023) + 0.5, h: (v & 15) * 2 });
  }
  return out;
}

/** Уличные предметы, которые есть на карте. */
const CITY_OBJECTS = new Set(['stop', 'light', 'cross', 'lamp', 'bench', 'fountain']);

/** Квадрат карты → объекты в метрах города. */
export function decodeTile(raw, key, size) {
  const [i, j] = key.split('_').map(Number);
  const ox = i * size;
  const oy = j * size;
  const buildings = [];
  for (const b of raw.b || []) {
    let points = simplifyPolygon(unpack(b.p, ox, oy), 0.02);
    if (points.length < 3 || polygonArea(points) < 4) continue;
    if (polygonSignedArea(points) < 0) points = points.reverse(); // обход один и тот же — наружная сторона известна
    const c = polygonCentroid(points);
    buildings.push({ id: b.i, tile: key, points, x: c.x, y: c.y, area: polygonArea(points), floors: b.f || 0, height: b.h || 0, kind: CITY_KINDS[b.k] ? b.k : '', name: b.n || '', address: b.d || '', orgs: b.s || [], est: b.e || 0, zone: CITY_KINDS[b.z] ? b.z : '', rect: minRect(points) });
  }
  const { bridges, rails, lines } = unpackBridges(raw.v || [], ox, oy);
  const { tunnels, roads, roofs } = unpackTunnels(raw.d || [], lines, ox, oy);
  for (const b of buildings) if (roofs.has(b.id)) Object.assign(b, { kind: 'roof', floors: 1, est: 0, height: ROOF_OVER, over: true });
  return {
    key,
    x: ox,
    y: oy,
    size,
    buildings,
    roads: cutRoads([...(raw.r || []).map((r) => ({ cls: r.c, width: r.w, name: r.n || '', points: unpack(r.p, ox, oy) })), ...roads], lines),
    bridges: bridges.map((b) => offPits(b, tunnels) || b),
    tunnels,
    rails,
    areas: (raw.a || []).map((a) => ({ kind: a.k, points: unpack(a.p, ox, oy) })),
    trees: raw.g != null ? unpackTrees(raw.g, ox, oy) : unpack(raw.t || [], ox, oy),
    grown: raw.g != null, // деревья настоящие: своих не досаживаем
    objects: (raw.o || []).filter((o) => CITY_OBJECTS.has(o[0])).map(([kind, x, y, name = '']) => ({ kind, x: ox + x / 10, y: oy + y / 10, name })),
  };
}

const ROOF_OVER = 5.5; // м: навес над съездом в тоннель — выше любой машины
const pairs = (a, k0, k1) => Array.from({ length: Math.floor((a?.length || 0) / 2) }, (_, i) => [a[i * 2] / k0, a[i * 2 + 1] / k1]);

/** Мосты квадрата: bridges — поднятые, rails — мостики с одними перилами, lines — что убрать с земли. */
function unpackBridges(list, ox, oy) {
  const [bridges, rails, lines] = [[], [], []];
  for (const v of list) {
    const points = unpack(v.p, ox, oy);
    if (v.z) {
      const b = makeBridge({ id: v.i, cls: v.c, width: v.w, name: v.n, points, z: pairs(v.z, 10, 100), under: pairs(v.u, 10, 10), level: v.l });
      if (!b) continue;
      bridges.push(b);
      lines.push({ cls: b.cls, path: v.q ? new StreetPath(unpack(v.q, ox, oy)) : b.path });
    } else if (v.j) lines.push({ cls: v.c, path: new StreetPath(points) });
    else rails.push({ cls: v.c, width: v.w, points });
  }
  return { bridges, rails, lines };
}

/** Подземное квадрата: tunnels — тоннели (их оси добавляются к lines), roads — дороги, которых без этого не было на карте, roofs — здания-навесы. */
function unpackTunnels(list, lines, ox, oy) {
  const [tunnels, roads, roofs] = [[], [], new Set()];
  for (const v of list) {
    if (v.b) {
      roofs.add(v.b);
      continue;
    }
    const points = unpack(v.p, ox, oy);
    if (!v.z) {
      roads.push({ cls: v.c, width: v.w, name: v.n || '', points });
      continue;
    }
    const b = makeTunnel({ id: v.i, cls: v.c, width: v.w, name: v.n, points, z: pairs(v.z, 10, 100), cover: pairs(v.u, 10, 10) });
    if (!b) continue;
    tunnels.push(b);
    lines.push({ cls: b.cls, path: b.path });
  }
  return { tunnels, roads, roofs };
}

/** Вид по названию: «Гостиница Каракол» — не жилой дом. */
const NAMED = [
  [/детский сад|детсад|ясли/i, 'kindergarten'],
  [/школа|гимназия|лицей|университет|институт|колледж|академия/i, 'school'],
  [/гостиница|(?:^|[^а-яё])отель|hotel|бизнес[- ]центр|банк/i, 'office'],
  [/базар|рынок|маркет|торговый|универмаг|цум(?![а-яё])/i, 'retail'],
  [/музей|театр|филармония|библиотека|мечеть|собор|церковь|администрация|мэрия|вокзал|аэропорт|больница|поликлиника|стадион|дворец/i, 'public'],
];

/** Подписано прямо — верим названию больше, чем метке карты: бизнес-центры там часто записаны магазинами. */
const PLAIN = [
  [/бизнес[- ]?центр|business cent(er|re)|(?:^|[^а-яё])бц(?![а-яё])/i, 'office'],
  [/торговый (центр|дом)|торгово-развлекательный|(?:^|[^а-яё])(тц|трц|цум|гум)(?![а-яё])|(?:^|[^a-z])mall(?![a-z])/i, 'retail'],
];
const plainKind = (b) => (b.name && PLAIN.find(([words]) => words.test(b.name))?.[1]) || '';
const namedKind = (b) => (b.name && NAMED.find(([words]) => words.test(b.name))?.[1]) || '';

/** Вид здания, если карта его не знает: по размеру, этажности и тому, есть ли рядом многоэтажки. */
function guessKind(b, urban, floors = b.floors) {
  const named = namedKind(b);
  if (named) return named;
  if (floors >= 4) return 'apartments';
  if (b.area < 35) return 'shed';
  if (b.area < 330) return 'house';
  // в селе и среди частных домов длинный корпус — ферма, склад или мастерская
  if (!urban && !b.floors) return b.area > 700 || b.rect.w / (b.rect.d || 1) > 2.4 ? 'industrial' : 'house';
  // длинный узкий корпус в микрорайоне — жилой дом, большой и широкий — магазин или склад
  if (b.rect.w / (b.rect.d || 1) > 2.4 && b.rect.d < 20) return 'apartments';
  return b.area > 2500 ? 'retail' : b.floors ? 'public' : 'apartments';
}

const NEAR = 260; // м: в микрорайоне дома одной серии стоят рядом
const URBAN = 400; // м: многоэтажка не дальше — значит, вокруг городская застройка

/**
 * Заполнить то, чего нет в карте: вид и этажность. Этажность — по длине тени на снимках (est), без неё — как у похожих
 * по размеру соседей, иначе обычная для вида. Догадка помечается (floorsGuess, kindGuess), чтобы её не приняли за факт.
 * flats — этажность жилых домов, когда похожих соседей нет: в маленьком городе она ниже (flats в city.json).
 */
export function completeBuildings(buildings, { flats = CITY_KINDS.apartments.floors } = {}) {
  const tall = buildings.filter((b) => (b.floors || b.est) >= 4 || (b.kind === 'apartments' && b.area > 330));
  const urban = (b) => b.area >= 330 && tall.some((t) => Math.abs(t.x - b.x) < URBAN && Math.abs(t.y - b.y) < URBAN);
  const known = buildings.filter((b) => b.floors > 0).map((b) => ({ b, kind: plainKind(b) || b.kind || guessKind(b, true) }));
  for (const b of buildings) {
    const plain = plainKind(b);
    b.kindGuess = !b.kind && !plain;
    b.kind = plain || b.kind || namedKind(b) || b.zone || guessKind(b, urban(b), b.floors || b.est);
    b.floorsGuess = !b.floors && !b.height;
    if (b.floors) continue;
    const def = CITY_KINDS[b.kind];
    if (b.height) {
      b.floors = Math.max(1, Math.round(b.height / def.floorH));
      continue;
    }
    if (b.est && !['roof', 'shed'].includes(b.kind)) b.floors = b.est;
    else if (b.kind === 'apartments') {
      const like = known
        .filter((k) => k.kind === 'apartments' && Math.hypot(k.b.x - b.x, k.b.y - b.y) < NEAR && Math.abs(Math.log(k.b.area / b.area)) < 0.6)
        .sort((p, q) => Math.hypot(p.b.x - b.x, p.b.y - b.y) - Math.hypot(q.b.x - b.x, q.b.y - b.y))
        .slice(0, 5)
        .map((k) => k.b.floors)
        .sort((p, q) => p - q);
      b.floors = like.length ? like[like.length >> 1] : flats;
    } else if (b.kind === 'house') b.floors = b.area > 110 && cityHash(b.id) > 0.45 ? 2 : 1;
    else b.floors = def.floors;
  }
  return buildings;
}

/**
 * Узнаваемые здания города (landmarks.js): название, этажность и облик — настоящие, а не догадка.
 * Дробные куски, из которых карта сложила такое здание, убираются: их рисует его модель.
 */
export function markBuildings(buildings, cityId) {
  const marks = LANDMARKS[cityId];
  if (!marks) return buildings;
  const by = new Map(marks.filter((m) => m.building).map((m) => [m.building, m]));
  const facts = new Map([...cityFacts(cityId), ...marketFacts(cityId)]);
  const hide = new Set(marks.flatMap((m) => m.hide || []));
  for (const b of buildings) {
    const mark = by.get(b.id);
    Object.assign(b, facts.get(b.id));
    if (mark) Object.assign(b, { height: 0, kindGuess: false }, mark.patch.floors && { floorsGuess: false, est: 0 }, mark.patch, { name: mark.name, mark });
  }
  return buildings.filter((b) => !hide.has(b.id));
}

/** Облик по умолчанию: панельные девятиэтажки, кирпичные пятиэтажки, новые дома — штукатурка. */
function defaultLook(b) {
  if (b.kind !== 'apartments') return CITY_KINDS[b.kind].look;
  if (b.floors === 9 || b.floors === 8) return 'panel';
  if (b.floors <= 5) return cityHash(`${b.id}l`) < 0.5 ? 'brick' : 'panel';
  return cityHash(`${b.id}l`) < 0.25 ? 'brick' : 'plaster';
}

/** Здание с правками пользователя — таким его рисуют карта и 3D. */
export function buildingView(b, edit = null) {
  // навес над съездом в тоннель: стен у него быть не может — от правок остаются название и цвет
  const e = b.over ? { name: edit?.name, color: edit?.color } : edit || {};
  const v = { ...b, edited: !!edit && Object.keys(edit).length > 0 };
  if (CITY_KINDS[e.kind]) Object.assign(v, { kind: e.kind, kindGuess: false, zone: '' });
  if (e.floors) Object.assign(v, { floors: e.floors, floorsGuess: false, est: 0, height: 0 });
  if (e.name != null) v.name = e.name;
  v.floorH = CITY_KINDS[v.kind].floorH;
  // высота и этажи на карте спорят (13 этажей в 8 метрах) — верим этажам: в таком этаже не выпрямиться
  if (v.floors > 1 && v.height > 2 && v.height / v.floors < 2.4) v.height = 0;
  v.look = CITY_LOOKS[e.look] ? e.look : b.look || defaultLook(v);
  const colors = CITY_LOOKS[v.look].colors;
  v.color = e.color || (v.look === b.look && b.color) || colors[Math.floor(cityHash(`${b.id}c`) * colors.length)];
  v.house = e.house || null;
  v.turn = e.turn || 0;
  v.mark = (!e.house && !e.form && b.mark) || null; // чужой дом или новая форма на этом месте — без прежних колонн и куполов
  if (!e.house) shape(v, b, e);
  if (b.own) v.edited = false; // у своего здания это не правки, а оно само
  return v;
}

/** Форма, витраж и элементы: у здания необычной формы и контур по земле свой — его видят вход, тела прогулки и карта. */
function shape(v, b, e) {
  if (e.glass && v.look === 'glass') Object.assign(v, { glass: e.glass, color: e.glass.tint });
  if (e.parts) v.parts = e.parts;
  if (e.front != null) v.frontDeg = ((b.own ? b.rec.a : b.rect.angle) + e.front * 90) % 360;
  if (!e.form || v.look === 'canopy') return;
  const tiers = formTiers(e.form, b.points, b.rect, v.floors);
  const { lo } = tiers[0];
  Object.assign(v, { form: e.form, tiers });
  if (lo !== b.points) Object.assign(v, { points: lo, area: polygonArea(lo), rect: rectAlong(lo, b.rect.angle) });
}

const HEX = /^#[0-9a-f]{6}$/i;
const REF = /^(library|own|preset):[\w-]{1,80}$/;

/** Поля здания, которые меняет человек: только известные и с допустимыми значениями. */
function cleanEdit(e) {
  const v = {};
  if (Number.isFinite(e.floors) && e.floors >= 1) v.floors = Math.min(MAX_FLOORS, Math.round(e.floors));
  if (Object.hasOwn(CITY_KINDS, e.kind)) v.kind = e.kind;
  if (Object.hasOwn(CITY_LOOKS, e.look)) v.look = e.look;
  if (typeof e.color === 'string' && HEX.test(e.color)) v.color = e.color;
  if (typeof e.name === 'string') v.name = e.name.slice(0, 120);
  if (typeof e.house === 'string' && REF.test(e.house)) v.house = e.house;
  if ([90, 180, 270].includes(e.turn)) v.turn = e.turn;
  if ([0, 1, 2, 3].includes(e.front)) v.front = e.front;
  for (const [k, clean] of [['form', cleanForm], ['glass', cleanGlass], ['parts', cleanParts]]) {
    const own = e[k] == null ? null : clean(e[k]);
    if (own) v[k] = own;
  }
  return v;
}

/** Правки из файла или хранилища. */
export function normalizeEdits(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [id, e] of Object.entries(raw)) {
    if (!/^[\w-]{1,60}$/.test(id) || id === '__proto__' || !e || typeof e !== 'object') continue;
    const v = cleanEdit(e);
    if (e.gone === true) v.gone = true;
    if (Object.keys(v).length) out[id] = v;
  }
  return out;
}

/** План из файла или хранилища. */
export const cleanPlan = (raw) => normalizePlan(raw, cleanEdit);

/** Здания, правка которых поменялась: только их записываем и перестраиваем — чужие правки из соседней вкладки целы. */
const differ = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((id) => JSON.stringify(a[id]) !== JSON.stringify(b[id]));

/** Поправить поля записи; null — убрать поле. */
function patchRecord(rec, patch) {
  for (const [k, v] of Object.entries(patch)) {
    if (v == null) delete rec[k];
    else rec[k] = v;
  }
}

const UNDO = 8e6; // знаков во всех шагах отмены
const TOWN = 2000; // м: от середины своего городка до края

/** Пустая карта под свой городок: ровное поле 4×4 км, на юге — холмы и горы. */
export function townMeta({ id, name }) {
  const tiles = [];
  for (let i = -2; i < 2; i++) for (let j = -2; j < 2; j++) tiles.push(`${i}_${j}`);
  const near = { x0: -TOWN, y0: -TOWN, step: 500, nx: 9, ny: 9, z: new Float32Array(81) };
  const far = { x0: -30000, y0: -30000, step: 1000, nx: 61, ny: 61, z: new Float32Array(61 * 61) };
  for (let j = 0, k = 0; j < 61; j++) {
    for (let i = 0; i < 61; i++, k++) {
      const [x, y] = [far.x0 + i * 1000, far.y0 + j * 1000];
      const rise = Math.max(0, (y - 6000) / 24000);
      far.z[k] = rise * (2600 + 700 * Math.sin(x / 2300) * Math.cos(y / 3100) + 500 * Math.sin(x / 5200 + y / 4100));
    }
  }
  return { version: CITY_VERSION, id, name, own: true, lat: 42.87, lon: 74.6, tile: 1000, box: [-TOWN, -TOWN, TOWN, TOWN], base: 760, tiles, places: [], heights: { near, far }, source: { text: 'Свой городок', release: '' } };
}

/** Габарит большого места вокруг его середины. */
const reaches = (t, bb, pad = 0) => boxesMeet(bb, { minX: t.x - pad, minY: t.y - pad, maxX: t.x + t.size + pad, maxY: t.y + t.size + pad });
const around = (m) => ({ minX: m.x - m.r, minY: m.y - m.r, maxX: m.x + m.r, maxY: m.y + m.r });

/** Открытый город: загруженные квадраты, правки и их отмена. */
export class CityDoc {
  /** onChange(ids правок, квадраты, ids своего) — после каждой правки */
  constructor(meta, edits = {}, plan = {}) {
    this.meta = meta;
    this.edits = normalizeEdits(edits);
    this.plan = cleanPlan(plan);
    this._own = indexPlan(this.plan, meta.tile);
    this.tiles = new Map();
    this.byId = new Map();
    this._views = new Map(); // квадрат → здания с правками: карта рисует их на каждый кадр
    this._undo = [];
    this.onChange = () => {};
    this.onFull = () => {}; // правка не поместилась в пределы плана
  }

  addTile(key, raw) {
    const tile = decodeTile(raw, key, this.meta.tile);
    tile.buildings = markBuildings(tile.buildings, this.meta.id);
    completeBuildings(tile.buildings, this.meta);
    tile.map = { buildings: tile.buildings, roads: tile.roads, bridges: tile.bridges, tunnels: tile.tunnels, areas: tile.areas, trees: tile.trees };
    // ряды рынка могут заходить и в соседние квадраты
    tile.markets = this.marks().filter((m) => m.parts === 'rows' && tileDistance(this.meta, key, m.x, m.y) < m.r + 10).map((m) => m.params);
    this.tiles.set(key, tile);
    this._compose(tile);
    // чужая своя эстакада на границе узнала о дорогах этого квадрата: пролёты у неё общие на всех
    // а свой тоннель — о тоннелях карты, с которыми он пересекается
    const wide = this._own.roads.filter((r) => (r.lift || (r.deep && tile.map.tunnels.length)) && reaches(tile, r.bb, 40));
    if (wide.length) for (const t of this.tiles.values()) if (t !== tile && wide.some((r) => reaches(t, r.bb, MARGIN))) this._compose(t);
    return tile;
  }

  /** Своё здание могло переехать в другой квадрат: его новую запись не трогаем. */
  _forget(buildings) {
    for (const b of buildings) if (this.byId.get(b.id) === b) this.byId.delete(b.id);
  }

  /** Памятники и другие узнаваемые места без своего здания; key — только в этом квадрате. */
  marks(key = null) {
    const { tile } = this.meta;
    return this._placed().filter((m) => !m.building && (!key || `${Math.floor(m.x / tile)}_${Math.floor(m.y / tile)}` === key));
  }

  /** Узнаваемые места с учётом своего плана: под своими участками и домами рядов рынка нет. */
  _placed() {
    if (this._places?.own !== this._own) {
      const mine = [...this._own.areas, ...this._own.buildings];
      const list = this.landmarks.map((m) => {
        if (m.parts !== 'rows') return m;
        const skip = mine.filter((a) => boxesMeet(a.bb, around(m))).map((a) => a.points);
        return skip.length ? { ...m, params: { ...m.params, skip } } : m;
      });
      this._places = { own: this._own, list };
    }
    return this._places.list;
  }

  /** Все узнаваемые места города — для поиска. */
  get landmarks() {
    return LANDMARKS[this.meta.id] || [];
  }

  /** Есть ли на карте место с такой серединой. */
  covers({ x, y }) {
    const b = cityBounds(this.meta);
    return x >= b.minX && y >= b.minY && x < b.maxX && y < b.maxY && this.meta.tiles.includes(`${Math.floor(x / this.meta.tile)}_${Math.floor(y / this.meta.tile)}`);
  }

  /** Сложить квадрат заново: карта, снос и своё. */
  _compose(tile) {
    this._forget(tile.buildings);
    composeTile(tile, this._own, (id) => !!this.edits[id]?.gone, [...this.tiles.values()]);
    for (const b of tile.buildings) this.byId.set(b.id, b);
    this._views.delete(tile.key);
  }

  dropTile(key) {
    this._forget(this.tiles.get(key)?.buildings || []);
    this.tiles.delete(key);
    this._views.delete(key);
  }

  view(id) {
    const b = this.byId.get(id);
    return b ? buildingView(b, b.own ? b.rec : this.edits[id]) : null;
  }

  views(key) {
    if (!this._views.has(key)) this._views.set(key, (this.tiles.get(key)?.buildings || []).map((b) => buildingView(b, b.own ? b.rec : this.edits[b.id])));
    return this._views.get(key);
  }

  /** Поменять здание. null у поля — вернуть, как на карте. */
  edit(id, patch) {
    // дом квартала, который поправили, живёт сам: перестройка квартала его не сотрёт
    if (this.own(id)) return this.changePlan((p) => patchRecord(findInPlan(p, id).rec, { q: null, ...patch }));
    const next = { ...this.edits[id] };
    for (const [k, v] of Object.entries(patch)) {
      if (v == null) delete next[k];
      else next[k] = v;
    }
    const clean = normalizeEdits({ [id]: next })[id];
    if (JSON.stringify(clean) === JSON.stringify(this.edits[id])) return;
    this._remember();
    if (clean) this.edits[id] = clean;
    else delete this.edits[id];
    this._changed([id]);
  }

  /** Своё по id: { type, rec } или null. */
  own(id) {
    return id ? findInPlan(this.plan, id) : null;
  }

  /** С каким тоннелем не разойтись своей дороге rec (новой или исправленной): { name, own, depth, portal } или null. */
  tunnelClash(rec) {
    const roads = this.plan.roads.some((r) => r.id === rec.id) ? this.plan.roads.map((r) => (r.id === rec.id ? rec : r)) : [...this.plan.roads, rec];
    const index = indexPlan({ buildings: [], areas: [], roads }, this.meta.tile);
    return ownTunnels(index, [...this.tiles.values()]).get(rec.id)?.clash || null;
  }

  /** Поменять своё: fn правит копию плана. @returns изменилось ли что-нибудь */
  changePlan(fn) {
    const next = structuredClone(this.plan);
    fn(next);
    if (!planFits(next)) {
      this.onFull();
      return false;
    }
    const plan = cleanPlan(next);
    if (JSON.stringify(plan) === JSON.stringify(this.plan)) return false;
    this._remember();
    this._setPlan(plan);
    return true;
  }

  _setPlan(plan, edits = []) {
    const { ids, boxes } = planDiff(this.plan, plan);
    // убрали или сдвинули тоннель — изменится и тот, что с ним пересекался, и дальше по цепочке
    const deep = [...this.plan.roads, ...plan.roads].filter((r) => r.deep).map((r) => bboxOf(r.points));
    for (let n = -1; n !== deep.length; ) {
      n = deep.length;
      for (const bb of deep.splice(0)) if (boxes.some((b) => boxesMeet(b, bb))) boxes.push(bb);
      else deep.push(bb);
    }
    this.plan = plan;
    this._own = indexPlan(plan, this.meta.tile);
    this._changed(edits, ids, boxes);
  }

  /** Все правки разом (файл). */
  replaceEdits(raw, plan = {}) {
    this._remember();
    this._restore(normalizeEdits(raw), cleanPlan(plan));
  }

  _restore(edits, plan) {
    const before = this.edits;
    this.edits = edits;
    this._setPlan(plan, differ(before, edits));
  }

  get canUndo() {
    return this._undo.length > 0;
  }

  undo() {
    if (!this.canUndo) return;
    const { edits, plan } = JSON.parse(this._undo.pop());
    this._restore(edits, plan);
  }

  _changed(ids, own = [], boxes = []) {
    // остальные квадраты прежние: их рисунок на карте остаётся в памяти
    const tiles = new Set();
    for (const id of ids) {
      if (this.byId.has(id)) this._views.delete(this.byId.get(id).tile);
      // снесли или вернули: здания в byId нет — ищем его квадрат на карте
      // с портиком или аркадой: деревья и машины у входа пора расставить заново
      if (!this.edits[id]?.gone && !this.edits[id]?.parts && this.byId.has(id)) continue;
      for (const t of this.tiles.values()) if (t.map.buildings.some((b) => b.id === id)) tiles.add(t);
    }
    for (const t of this.tiles.values()) {
      // с тем же запасом, с каким квадрат складывается: дом соседнего квадрата может выступать сюда
      const box = { minX: t.x - MARGIN, minY: t.y - MARGIN, maxX: t.x + t.size + MARGIN, maxY: t.y + t.size + MARGIN };
      if (boxes.some((b) => boxesMeet(b, box))) tiles.add(t);
    }
    // рынок рисует квадрат, где его середина, а ряды тянутся дальше
    for (const m of this.landmarks) {
      const t = m.r && this.tiles.get(`${Math.floor(m.x / this.meta.tile)}_${Math.floor(m.y / this.meta.tile)}`);
      if (t && boxes.some((b) => boxesMeet(b, around(m)))) tiles.add(t);
    }
    for (const t of tiles) this._compose(t);
    this.onChange(ids, [...tiles].map((t) => t.key), own);
  }

  _remember() {
    this._undo.push(JSON.stringify({ edits: this.edits, plan: this.plan }));
    // большой план весит сотни килобайт: держим меньше шагов, но не меньше десяти
    let size = this._undo.reduce((n, s) => n + s.length, 0);
    while (this._undo.length > 100 || (size > UNDO && this._undo.length > 10)) size -= this._undo.shift().length;
  }
}

/** heights.json → сетки высот в метрах: near — сам город, far — горы вокруг, крупнее. */
export function unpackHeights(raw) {
  const out = {};
  for (const [name, h] of Object.entries(raw)) {
    const z = new Float32Array(h.nx * h.ny);
    for (let j = 0, k = 0; j < h.ny; j++) for (let i = 0, v = 0; i < h.nx; i++, k++) z[k] = (v += h.d[k]) / h.k;
    out[name] = { x0: h.x0, y0: h.y0, step: h.step, nx: h.nx, ny: h.ny, z };
  }
  return out;
}

const BLEND = 3000; // м: на таком пути за краем карты рельеф переходит из подробного в грубый

/** Высота земли, м над самой низкой точкой города: сетка высот, между узлами — плавно, за краем — как на краю. */
export function cityGround(meta, x, y) {
  const { near, far } = meta.heights || {};
  if (!near) return 0;
  if (!far) return heightIn(near, x, y);
  // за краем карты подробный рельеф плавно переходит в грубый: ступеньки на границе нет
  const b = cityBounds(meta);
  const cx = Math.min(b.maxX, Math.max(b.minX, x));
  const cy = Math.min(b.maxY, Math.max(b.minY, y));
  const out = Math.hypot(x - cx, y - cy);
  if (!out) return heightIn(near, x, y);
  const h = heightIn(far, x, y);
  return out < BLEND ? h + (heightIn(near, cx, cy) - heightIn(far, cx, cy)) * (1 - out / BLEND) : h;
}

function heightIn(h, x, y) {
  const u = Math.min(h.nx - 1, Math.max(0, (x - h.x0) / h.step));
  const v = Math.min(h.ny - 1, Math.max(0, (y - h.y0) / h.step));
  const i = Math.min(h.nx - 2, Math.floor(u));
  const k = Math.min(h.ny - 2, Math.floor(v)) * h.nx + i;
  const top = h.z[k] + (h.z[k + 1] - h.z[k]) * (u - i);
  const low = h.z[k + h.nx] + (h.z[k + h.nx + 1] - h.z[k + h.nx]) * (u - i);
  return top + (low - top) * (v - Math.floor(k / h.nx));
}

const known = new WeakMap(); // карта → множество её квадратов: спрашивают при каждом сдвиге

/** Какие квадраты нужны вокруг точки, ближние — первыми. */
export function wantedTiles(meta, x, y, radius) {
  if (!known.has(meta)) known.set(meta, new Set(meta.tiles));
  const all = known.get(meta);
  const s = meta.tile;
  const out = [];
  const cell = (v) => Math.floor(v / s);
  for (let i = cell(x - radius); i <= cell(x + radius); i++) {
    for (let j = cell(y - radius); j <= cell(y + radius); j++) {
      const key = `${i}_${j}`;
      const d = tileDistance(meta, key, x, y);
      if (d <= radius && all.has(key)) out.push({ key, d });
    }
  }
  return out.sort((a, b) => a.d - b.d).map((t) => t.key);
}

/** Сколько метров от точки до квадрата; 0 — точка внутри. */
export function tileDistance(meta, key, x, y) {
  const s = meta.tile;
  const [i, j] = key.split('_').map(Number);
  return Math.hypot(Math.max(i * s - x, 0, x - (i + 1) * s), Math.max(j * s - y, 0, y - (j + 1) * s));
}

/** Границы города, м. */
export function cityBounds(meta) {
  const [minX, minY, maxX, maxY] = meta.box;
  return { minX, minY, maxX, maxY };
}

const FAR = 9; // байт на здание
const FAR_LOOKS = Object.keys(CITY_LOOKS);

/** Номер самого похожего цвета: у узнаваемых зданий он свой, не из набора облика. */
function nearest(colors, color) {
  const rgb = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
  const at = rgb(color);
  const off = (c) => rgb(c).reduce((n, v, i) => n + Math.abs(v - at[i]), 0);
  return colors.reduce((best, c, i) => (off(c) < off(colors[best]) ? i : best), 0);
}

/** Крупные здания всего города для вида издалека: место, размеры, поворот, этажи и облик — по 9 байт. */
export function packFar(list, meta) {
  const [x0, y0] = meta.box;
  const out = new Uint8Array(list.length * FAR);
  const v = new DataView(out.buffer);
  list.forEach((b, i) => {
    const k = i * FAR;
    v.setUint16(k, Math.round(b.rect.x - x0));
    v.setUint16(k + 2, Math.round(b.rect.y - y0));
    out[k + 4] = Math.min(255, Math.round(b.rect.w));
    out[k + 5] = Math.min(255, Math.max(1, Math.round(b.rect.d)));
    out[k + 6] = Math.floor((b.rect.angle / 180) * 256) % 256;
    out[k + 7] = Math.min(255, Math.round((b.height || b.floors * b.floorH) + 1));
    out[k + 8] = FAR_LOOKS.indexOf(b.look) * 16 + nearest(CITY_LOOKS[b.look].colors, b.color);
  });
  return out;
}

/** @returns [{ x, y, w, d, angle, h, color }] */
export function unpackFar(bytes, meta) {
  const [x0, y0] = meta.box;
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const out = [];
  for (let k = 0; k + FAR <= bytes.length; k += FAR) {
    const { colors } = CITY_LOOKS[FAR_LOOKS[bytes[k + 8] >> 4]];
    out.push({ x: x0 + v.getUint16(k), y: y0 + v.getUint16(k + 2), w: bytes[k + 4], d: bytes[k + 5], angle: (bytes[k + 6] / 256) * 180, h: bytes[k + 7], color: colors[bytes[k + 8] % 16] });
  }
  return out;
}

/**
 * Куда встаёт проект дома на место здания: середина коробки дома — в середину контура,
 * стены — вдоль длинной стороны.
 */
export function housePlacement(b, project) {
  const ends = project.walls.flatMap((w) => [{ x: w.x1, y: w.y1 }, { x: w.x2, y: w.y2 }]);
  const box = ends.length ? bboxOf(ends) : { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  const angle = b.rect.angle + (b.turn || 0);
  const mid = toWorld({ x: (box.minX + box.maxX) / 2, y: (box.minY + box.maxY) / 2 }, 0, 0, angle);
  return { x: b.rect.x - mid.x, y: b.rect.y - mid.y, angle };
}
