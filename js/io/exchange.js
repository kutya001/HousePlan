/**
 * Обмен проектом с внешним миром и с ИИ.
 *
 * Два формата на входе:
 *  - «родной» проект HousePlan (как в файле *.houseplan.json);
 *  - упрощённый формат «houseplan-ai» — удобный для нейросетей: этажи содержат
 *    свои стены, проёмы привязаны к стене по id и расстоянию от её начала.
 * Текст может прийти прямо из чата: JSON ищется в блоке ```json, лишние
 * запятые и комментарии убираются, мелкие неточности геометрии чинятся.
 */
import { ITEM_PROP_KEYS, hasProp, ownProps, setItemProp } from '../model/itemProps.js';
import { roofSurfaceAt, slopeRotation } from '../geometry/roofSurface.js';
import { isMansardRoof, MANSARD, HALF_HIP } from '../geometry/roofGeometry.js';
import { cleanLean, createEmptyProject, createLevel, normalizeProject, renumberLevels, repeatOf, MAX_REPEAT, SITE_LEVEL, getLevel } from '../model/project.js';
import { createWall, createOpening, createRoom, createStair, createItem, createRoof, createVoid, createZone } from '../model/factories.js';
import { CATALOG, catalogItem } from '../model/catalog.js';
import { DESCENTS } from '../geometry/cellarEntry.js';
import { FACADE_DECORS, FACADE_FINISHES, ROOF_COVERS } from '../model/finishes.js';
import { RAILINGS } from '../geometry/stairRails.js';
import { DEFAULTS, COLORS, FLOOR_MATERIALS, ZONE_MATERIALS, ROOF_TYPES, STAIR_SHAPES, STAIR_STYLES, stairStyle, OPENING_STYLES } from '../model/defaults.js';
import { WALL_TYPES, WALL_FINISHES } from '../model/wallTypes.js';
import { foundationOf, FOUNDATION_TYPES, PLINTH_FINISHES, BLIND_AREA } from '../model/foundation.js';
import { DOOR_LEAVES, SIDELIGHTS, WINDOW_DRESSINGS, isGate, canArchDoor } from '../model/openings.js';
import { FENCE_TYPES } from '../model/fence.js';
import { RAIL_STYLES, TERRACE_RAILS, terraceRail } from '../model/railings.js';
import { ESCALATOR_DIRS, fitBelt, isEscalator, isMovingWalk } from '../geometry/escalator.js';
import { LIFT_KINDS, liftKind } from '../geometry/lift.js';
import { PODIUM_EDGES } from '../geometry/podium.js';
import { findFaces } from '../geometry/roomDetect.js';
import { computeWallGeometry, canPlaceOpening } from '../geometry/wallGeometry.js';
import { projectOnSegment, dist } from '../core/geometry.js';

export const AI_FORMAT = 'houseplan-ai';

const r3 = (v) => Math.round(v * 1000) / 1000;
const pt = (p) => [r3(p.x), r3(p.y)];
const isColor = (v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);

/** Отделка стороны стены: sideA / sideB — только если задана своя. */
function sideOut(w, side) {
  const finish = WALL_FINISHES[w[`finish${side}`]] ? w[`finish${side}`] : null;
  const color = isColor(w[`color${side}`]) ? w[`color${side}`] : null;
  return finish || color ? { [`side${side}`]: { ...(finish ? { finish } : {}), ...(color ? { color } : {}) } } : {};
}

// ── Экспорт ──────────────────────────────────────────────────────────────

/** id, который можно оставить элементу: не число (числа — номера в списке) и без знаков пути. */
const KEEP_ID = /^[A-Za-zА-Яа-яЁё_][\wА-Яа-яЁё-]{0,23}$/;

/**
 * Проект → формат «houseplan-ai» (его же понимает импорт).
 * @param opts.ids — дать id всем элементам (o1, r1, s1, f1, k1, g1, z1): по ним
 *                   ИИ-помощник адресует правки, не пересчитывая номера в списках.
 * @param opts.idMap — Map: id элемента проекта → { id, level } в этом JSON (level — номер этажа или 'site').
 * @param opts.keep — Map: id элемента проекта → id, под которым он уже известен ИИ (sourceIds импорта):
 *                    элементы сохраняют прежние id от шага к шагу, новые получают свободные номера.
 */
export function toExchange(project, { ids: withIds = false, idMap = null, keep = null } = {}) {
  const counters = {};
  const reserved = new Set(keep ? keep.values() : []);
  const used = new Set();
  /** Счётчик новых id: после наибольшего из прежних — id удалённого элемента не достанется новому. */
  const counter = (prefix) => {
    let n = 0;
    for (const id of reserved) {
      const m = id.startsWith(prefix) && /^\d+$/.test(id.slice(prefix.length)) ? Number(id.slice(prefix.length)) : 0;
      if (m > n) n = m;
    }
    return { n };
  };
  /** Прежний id элемента, если он годится для адреса правки и ещё не занят, иначе — следующий свободный. */
  const pick = (prefix, ent, taken, count) => {
    const old = ent && keep?.get(ent.id);
    if (old && KEEP_ID.test(old) && !taken.has(old)) {
      taken.add(old);
      return old;
    }
    let id;
    do id = `${prefix}${(count.n += 1)}`;
    while (taken.has(id) || reserved.has(id));
    taken.add(id);
    return id;
  };
  const tag = (prefix, obj, ent, level) => {
    if (!withIds) return obj;
    const id = pick(prefix, ent, used, (counters[prefix] ||= counter(prefix)));
    if (ent) idMap?.set(ent.id, { id, level });
    return { id, ...obj };
  };
  const out = {
    format: AI_FORMAT,
    version: 1,
    name: project.name,
    units: 'm',
    foundation: r3(project.foundation ?? DEFAULTS.foundation),
    ...foundationOut(project),
    ...(project.facade && project.facade !== 'plaster' ? { facade: project.facade } : {}),
    ...(project.facadeDecor === 'classic' ? { facadeDecor: 'classic' } : {}),
    site: {
      boundary: project.site.boundary.map(pt),
      fence: !!project.site.fence?.enabled,
      fenceHeight: r3(project.site.fence?.height ?? 1.8),
      ...(FENCE_TYPES[project.site.fence?.type] && project.site.fence.type !== 'profsheet' ? { fenceType: project.site.fence.type } : {}),
      ...(isColor(project.site.fence?.color) && project.site.fence.color.toLowerCase() !== COLORS.fence.toLowerCase() ? { fenceColor: project.site.fence.color } : {}),
      // стороны со своим забором: номер стороны (от угла i границы к следующему)
      ...(project.site.fence?.sides && Object.keys(project.site.fence.sides).length
        ? { fenceSides: Object.entries(project.site.fence.sides).map(([i, v]) => ({ side: Number(i), ...(v.off ? { off: true } : {}), ...(FENCE_TYPES[v.type] ? { type: v.type } : {}), ...(v.height ? { height: r3(v.height) } : {}) })) }
        : {}),
    },
    levels: [],
    outdoor: [],
    zones: [],
  };
  project.levels.forEach((level, li) => {
    const ids = new Map();
    const wallIds = new Set();
    const wallCount = counter('w');
    const walls = project.walls.filter((w) => w.levelId === level.id);
    const lv = {
      name: level.name,
      kind: level.kind || 'floor',
      height: r3(level.height),
      slab: r3(level.slab),
      ...(repeatOf(project, level) > 1 ? { repeat: repeatOf(project, level) } : {}),
      ...(terraceRail(level) !== 'glass' ? { terraceRail: terraceRail(level) } : {}),
      ...(level.lean ? { lean: r3(level.lean) } : {}),
      ...(level.kind === 'attic' ? { kneeWall: r3(level.kneeWall ?? 1.2) } : {}),
      walls: walls.map((w) => {
        const id = pick('w', w, wallIds, wallCount);
        ids.set(w.id, id);
        idMap?.set(w.id, { id, level: li });
        return { id, from: [r3(w.x1), r3(w.y1)], to: [r3(w.x2), r3(w.y2)], type: w.kind, thickness: r3(w.thickness), ...(w.height ? { height: r3(w.height) } : {}), ...(Number.isFinite(w.lean) ? { lean: r3(w.lean) } : {}), ...(isColor(w.color) ? { color: w.color } : {}), ...(WALL_TYPES[w.type] ? { material: w.type } : {}), ...sideOut(w, 'A'), ...sideOut(w, 'B') };
      }),
      openings: [],
      rooms: project.rooms
        .filter((r) => r.levelId === level.id)
        .map((r) => tag('r', { name: r.name, floor: r.floor, ...(r.heatedFloor ? { heatedFloor: true } : {}), ...(r.floorPhoto ? { floorPhoto: r.floorPhoto } : {}), ...(r.wallPhoto ? { wallPhoto: r.wallPhoto } : {}), points: r.points.map(pt) }, r, li)),
      stairs: project.stairs
        .filter((s) => s.levelId === level.id)
        .map((s) => tag('s', { shape: s.shape, x: r3(s.x), y: r3(s.y), rotation: r3(s.rotation || 0), width: r3(s.width), length: r3(s.length), ...beltOut(s), ...(s.shape === 'L' || s.shape === 'U' || Math.abs((s.flight ?? DEFAULTS.stair.flight) - DEFAULTS.stair.flight) > 1e-3 ? { flight: r3(s.flight ?? DEFAULTS.stair.flight) } : {}), ...(s.flip ? { flip: true } : {}), ...(isColor(s.color) && s.color.toLowerCase() !== (isEscalator(s) ? BELT_COLOR : COLORS.stair).toLowerCase() ? { color: s.color } : {}), ...(s.shape !== 'spiral' && !isEscalator(s) ? { style: stairStyle(s) } : {}), ...(s.railing && s.railing !== 'auto' ? { railing: s.railing } : {}), ...(RAIL_STYLES[s.railStyle] && s.railStyle !== 'bars' ? { railStyle: s.railStyle } : {}), ...(s.railHeight ? { railHeight: r3(s.railHeight) } : {}), ...(isColor(s.railColor) ? { railColor: s.railColor } : {}) }, s, li)),
      furniture: project.items.filter((it) => it.levelId === level.id).map((it) => tag('f', itemOut(it), it, li)),
      roofs: project.roofs
        .filter((r) => r.levelId === level.id)
        .map((r) => tag('k', roofOut(r), r, li)),
    };
    for (const o of project.openings) {
      if (!ids.has(o.wallId)) continue;
      lv.openings.push(tag('o', {
        wall: ids.get(o.wallId),
        type: o.kind,
        style: o.style,
        offset: r3(o.t),
        width: r3(o.width),
        height: r3(o.height),
        ...(o.kind === 'window' ? { sill: r3(o.sill) } : {}),
        ...(o.flipSide ? { flipSide: true } : {}),
        ...(o.flipHinge ? { flipHinge: true } : {}),
        ...(o.descent && o.descent !== 'out' ? { descent: o.descent } : {}),
        ...lookOut(o),
      }, o, li));
    }
    const voids = (project.voids || []).filter((v) => v.levelId === level.id);
    if (voids.length) lv.voids = voids.map((v) => tag('v', voidOut(v), v, li));
    out.levels.push(lv);
  });
  out.outdoor = project.items.filter((it) => it.levelId === SITE_LEVEL).map((it) => tag('g', itemOut(it), it, 'site'));
  out.zones = project.zones.map((z) => tag('z', { material: z.material, points: z.points.map(pt) }, z, 'site'));
  return out;
}

/** Обычный цвет щёк эскалатора — в обмене не пишется. */
const BELT_COLOR = '#b9c0c6';

/** Направление и парность эскалатора или траволатора — если отличаются от умолчаний. */
const beltOut = (o) => (isEscalator(o) || isMovingWalk(o) ? { ...(Object.hasOwn(ESCALATOR_DIRS, o.dir) && o.dir !== 'up' ? { dir: o.dir } : {}), ...(o.pair ? { pair: true } : {}) } : {});

/** Проём в перекрытии. */
function voidOut(v) {
  return {
    points: v.points.map(pt),
    ...(v.through > 1 ? { through: v.through } : {}),
    ...(v.railing === 'none' ? { railing: 'none' } : {}),
    ...(RAIL_STYLES[v.railStyle] && v.railStyle !== 'glass' ? { railStyle: v.railStyle } : {}),
    ...(v.railHeight ? { railHeight: r3(v.railHeight) } : {}),
    ...(isColor(v.railColor) ? { railColor: v.railColor } : {}),
  };
}

/** Внешний вид проёма (полотно, цвета, фрамуга, остекление, раскладка, арка) — только заданное. */
function lookOut(o) {
  const door = o.kind === 'door' && !isGate(o);
  return {
    ...(door && DOOR_LEAVES[o.leaf] ? { leaf: o.leaf } : {}),
    ...(o.kind === 'door' && isColor(o.color) ? { color: o.color } : {}),
    ...(isColor(o.frameColor) ? { frameColor: o.frameColor } : {}),
    ...(door && o.transom > 0 ? { transom: r3(o.transom) } : {}),
    ...(door && SIDELIGHTS[o.sidelight] && o.sidelight !== 'none' ? { sidelight: o.sidelight } : {}),
    ...(o.kind === 'window' && o.grid ? { grid: true } : {}),
    ...((o.kind === 'window' || canArchDoor(o)) && o.arched ? { arched: true } : {}),
    ...(o.kind === 'window' && WINDOW_DRESSINGS[o.dressing] && o.dressing !== 'none' ? { dressing: o.dressing } : {}),
    ...(o.kind === 'window' && isColor(o.dressingColor) ? { dressingColor: o.dressingColor } : {}),
  };
}

/** Вид фундамента, отделка цоколя и отмостка — только то, что отличается от умолчаний. */
function foundationOut(project) {
  const f = foundationOf(project);
  const plinth = { ...(f.finish !== 'stone' ? { finish: f.finish } : {}), ...(isColor(project.plinthColor) ? { color: project.plinthColor } : {}) };
  return {
    ...(f.type !== 'strip' ? { foundationType: f.type } : {}),
    ...(Object.keys(plinth).length ? { plinth } : {}),
    ...(Math.abs(f.blind - BLIND_AREA) > 1e-6 ? { blindArea: r3(f.blind) } : {}),
  };
}

/** Крыша: общие поля и то, что есть только у её вида (ломаная, полувальмовая, плоская). */
function roofOut(r) {
  const mansard = isMansardRoof(r);
  return {
    type: r.type,
    x: r3(r.x),
    y: r3(r.y),
    w: r3(r.w),
    d: r3(r.d),
    rotation: r3(r.rotation || 0),
    pitch: r3(r.pitch),
    ...(mansard ? { pitch2: r3(r.pitch2 ?? MANSARD.pitch2), breakHeight: r3(r.breakH ?? MANSARD.breakH) } : {}),
    ...(r.type === 'halfhip' ? { hipPart: r3(r.hipPart ?? HALF_HIP) } : {}),
    overhang: r3(r.overhang),
    ...(r.parapet > 0 ? { parapet: r3(r.parapet) } : {}),
    ...(r.contour ? { contour: r.contour } : {}),
    ...(r.cover ? { cover: r.cover } : {}),
    // водостоки есть по умолчанию — в JSON только их отсутствие
    ...(r.gutters || r.type === 'flat' ? {} : { gutters: false }),
    ...(isColor(r.color) && r.color.toLowerCase() !== COLORS.roof.toLowerCase() ? { color: r.color } : {}),
  };
}

function itemOut(it) {
  const c = catalogItem(it.type);
  const o = { type: it.type, x: r3(it.x), y: r3(it.y), rotation: r3(it.rotation || 0) };
  // размеры — только если отличаются от каталожных
  if (!c || Math.abs(c.w - it.w) > 1e-3) o.w = r3(it.w);
  if (!c || Math.abs(c.d - it.d) > 1e-3) o.d = r3(it.d);
  if (!c || Math.abs(c.h - it.h) > 1e-3) o.h = r3(it.h);
  if (Math.abs((c?.elevation ?? 0) - (it.elevation || 0)) > 1e-3) o.elevation = r3(it.elevation || 0);
  Object.assign(o, ownProps(it));
  if (isColor(it.color) && it.color.toLowerCase() !== String(c?.color || '').toLowerCase()) o.color = it.color;
  if (c?.heightMark) o.ground = r3(+it.ground || 0);
  Object.assign(o, beltOut(it), it.type === 'lift' && liftKind(it) !== 'passenger' ? { liftKind: it.liftKind } : {}, Object.hasOwn(PODIUM_EDGES, it.edge) && it.edge !== 'steps' ? { edge: it.edge } : {});
  // своя 3D-модель: ссылка на файл в хранилище браузера и её название
  if (it.model) {
    o.model = it.model;
    if (it.name) o.name = it.name;
  }
  return o;
}

// ── Разбор текста ────────────────────────────────────────────────────────

/** Убрать комментарии, «умные» кавычки и висячие запятые — частые огрехи ответов ИИ. */
function cleanJson(src) {
  let s = src.replace(/[“”„«»]/g, '"').replace(/^﻿/, '');
  let out = '';
  let inStr = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (inStr) {
      out += ch;
      if (ch === '\\') {
        out += s[++i] ?? '';
      } else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') {
      inStr = true;
      out += ch;
    } else if (ch === '/' && s[i + 1] === '/') {
      while (i < s.length && s[i] !== '\n') i++;
      out += '\n';
    } else if (ch === '/' && s[i + 1] === '*') {
      i += 2;
      while (i < s.length && !(s[i] === '*' && s[i + 1] === '/')) i++;
      i++;
    } else out += ch;
  }
  return out.replace(/,\s*([}\]])/g, '$1');
}

/** Найти JSON в тексте (блок ```json или первая «{» … последняя «}»). */
export function extractJson(text) {
  const src = String(text || '').trim();
  if (!src) throw new Error('Вставьте текст проекта или ответ ИИ');
  if (!src.includes('{')) throw new Error('В тексте нет JSON проекта — попросите ИИ ответить блоком ```json');
  const blocks = [...src.matchAll(/```[a-zA-Z0-9]*\s*\n?([\s\S]*?)```/g)].map((m) => m[1]).sort((a, b) => b.length - a.length);
  const candidates = [...blocks, src];
  let lastErr = null;
  for (const c of candidates) {
    const a = c.indexOf('{');
    const b = c.lastIndexOf('}');
    for (const piece of [c, a >= 0 && b > a ? c.slice(a, b + 1) : null]) {
      if (!piece) continue;
      try {
        return JSON.parse(piece);
      } catch (e1) {
        try {
          return JSON.parse(cleanJson(piece));
        } catch (e2) {
          lastErr = e2;
        }
      }
    }
  }
  throw new Error(`Не удалось прочитать JSON: ${lastErr?.message || 'нет фигурных скобок'}`);
}

/**
 * Текст или объект → проект.
 * @returns {{ project, warnings: string[], format: 'native'|'ai' }}
 */
export function importProject(input) {
  const obj = typeof input === 'string' ? extractJson(input) : input;
  if (!obj || typeof obj !== 'object') throw new Error('Это не проект: ожидается объект JSON');
  const data = obj.project && typeof obj.project === 'object' ? obj.project : obj;
  const native = Array.isArray(data.walls) && Array.isArray(data.levels) && data.levels.every((l) => l && l.id && !Array.isArray(l.walls));
  if (native) {
    const warnings = [];
    const project = normalizeProject(data);
    healProject(project, warnings);
    return { project, warnings, format: 'native' };
  }
  if (!Array.isArray(data.levels) || !data.levels.length) throw new Error('В проекте нет этажей (levels)');
  return fromExchange(data);
}

// ── Импорт формата для ИИ ─────────────────────────────────────────────────

const num = (v, def) => {
  const n = typeof v === 'string' ? parseFloat(v.replace(',', '.')) : v;
  return Number.isFinite(n) ? n : def;
};

function point(p, k = 1) {
  if (Array.isArray(p)) return { x: num(p[0], 0) * k, y: num(p[1], 0) * k };
  if (p && typeof p === 'object') return { x: num(p.x, 0) * k, y: num(p.y, 0) * k };
  return null;
}

const points = (list, k) => (Array.isArray(list) ? list.map((p) => point(p, k)).filter(Boolean) : []);

const KIND_ALIASES = {
  basement: 'basement',
  cellar: 'basement',
  plinth: 'basement',
  подвал: 'basement',
  цокольный: 'basement',
  attic: 'attic',
  mansard: 'attic',
  мансарда: 'attic',
  floor: 'floor',
};

function wallKind(v) {
  const s = String(v || '').toLowerCase();
  if (/inter|partition|перегор|внутр/.test(s)) return 'interior';
  return 'exterior';
}

function openingKind(v) {
  const s = String(v || '').toLowerCase();
  if (/win|окн/.test(s)) return 'window';
  if (/arch|open|проём|проем/.test(s)) return 'arch';
  return 'door';
}

/** Подобрать тип предмета каталога по типу или названию. */
function matchCatalog(type) {
  const s = String(type || '').toLowerCase().trim();
  if (!s) return null;
  const exact = CATALOG.find((c) => c.type === s);
  if (exact) return exact;
  return CATALOG.find((c) => c.name.toLowerCase() === s) || CATALOG.find((c) => c.name.toLowerCase().includes(s) || s.includes(c.type)) || null;
}

/** Масштаб единиц: метры по умолчанию; сантиметры и миллиметры распознаются. */
function unitScale(data) {
  const u = String(data.units || '').toLowerCase();
  if (u === 'mm' || u === 'мм') return 0.001;
  if (u === 'cm' || u === 'см') return 0.01;
  if (u === 'm' || u === 'м') return 1;
  let max = 0;
  for (const l of data.levels || []) for (const w of l.walls || []) for (const p of [point(w.from ?? [w.x1, w.y1]), point(w.to ?? [w.x2, w.y2])]) if (p) max = Math.max(max, Math.abs(p.x), Math.abs(p.y));
  if (max > 2000) return 0.001;
  if (max > 300) return 0.01;
  return 1;
}

/**
 * @returns {{ project, warnings, format, sourceIds }} sourceIds — Map: id элемента проекта → его id в JSON
 *          (для toExchange({ keep }): ИИ видит те же id на следующем шаге)
 */
export function fromExchange(data) {
  const warnings = [];
  const src = new Map();
  const mark = (ent, raw) => {
    if (ent && raw && raw.id != null) src.set(ent.id, String(raw.id));
    return ent;
  };
  const k = unitScale(data);
  if (k !== 1) warnings.push(`Размеры были в ${k === 0.01 ? 'сантиметрах' : 'миллиметрах'} — переведены в метры`);
  const project = createEmptyProject(String(data.name || 'Проект от ИИ'));
  project.levels = [];
  project.foundation = num(data.foundation, DEFAULTS.foundation / k) * k;
  if (FACADE_FINISHES[data.facade]) project.facade = data.facade;
  if (FACADE_DECORS[data.facadeDecor]) project.facadeDecor = data.facadeDecor;
  if (FOUNDATION_TYPES[data.foundationType]) project.foundationType = data.foundationType;
  const plinth = data.plinth && typeof data.plinth === 'object' ? data.plinth : {};
  if (PLINTH_FINISHES[plinth.finish]) project.plinthFinish = plinth.finish;
  if (isColor(plinth.color)) project.plinthColor = plinth.color;
  if (data.blindArea !== undefined) project.blindArea = clamp(num(data.blindArea, BLIND_AREA / k) * k, 0, 3);
  const site = data.site || {};
  const boundary = points(site.boundary, k);
  if (boundary.length >= 3) project.site.boundary = boundary;
  if (site.fence !== undefined) project.site.fence.enabled = typeof site.fence === 'object' ? site.fence.enabled !== false : !!site.fence;
  if (site.fenceHeight || site.fence?.height) project.site.fence.height = num(site.fenceHeight ?? site.fence?.height, 1.8 / k) * k;
  if (FENCE_TYPES[site.fenceType]) project.site.fence.type = site.fenceType;
  if (isColor(site.fenceColor)) project.site.fence.color = site.fenceColor;
  for (const fs of Array.isArray(site.fenceSides) ? site.fenceSides : []) {
    const i = Math.round(num(fs?.side, -1));
    if (i < 0 || i >= project.site.boundary.length) continue;
    const side = { ...(fs.off === true ? { off: true } : {}), ...(FENCE_TYPES[fs.type] ? { type: fs.type } : {}), ...(num(fs.height, 0) > 0 ? { height: clamp(num(fs.height, 0) * k, 0.3, 4) } : {}) };
    if (Object.keys(side).length) (project.site.fence.sides ||= {})[i] = side;
  }

  // этажи: подвалы — вниз, мансарда — наверх
  const raw = data.levels.map((l, i) => ({ l: l || {}, i, kind: KIND_ALIASES[String(l?.kind || l?.type || 'floor').toLowerCase()] || 'floor' }));
  raw.sort((a, b) => order(a.kind) - order(b.kind) || a.i - b.i);
  let floorNo = 0;
  for (const { l, kind } of raw) {
    if (kind === 'floor') floorNo++;
    const lvl = createLevel(project.levels.length, {
      name: String(l.name || (kind === 'basement' ? 'Подвал' : kind === 'attic' ? 'Мансарда' : `${floorNo} этаж`)),
      kind,
      height: clamp(num(l.height, kind === 'basement' ? 2.4 / k : DEFAULTS.levelHeight / k) * k, 1.8, 8),
      slab: clamp(num(l.slab, DEFAULTS.slab / k) * k, 0.1, 0.6),
      ...(kind === 'attic' ? { kneeWall: clamp(num(l.kneeWall, 1.2 / k) * k, 0.3, 2.5) } : {}),
    });
    if (Object.hasOwn(TERRACE_RAILS, l.terraceRail) && l.terraceRail !== 'glass') lvl.terraceRail = l.terraceRail;
    if (cleanLean(num(l.lean, 0) * k)) lvl.lean = cleanLean(num(l.lean, 0) * k); // где наклона не бывает, его уберёт normalizeProject
    const times = Math.round(num(l.repeat, 1));
    if (kind === 'floor' && times > 1) lvl.repeat = clamp(times, 2, MAX_REPEAT);
    project.levels.push(lvl);
    importLevel(project, lvl, l, k, warnings, mark);
  }
  if (project.levels.some((l) => l.repeat > 1)) renumberLevels(project); // «2 этаж» с повторами — «2–17 этажи»

  for (const it of [...(data.outdoor || []), ...(data.items || []).filter((x) => x?.outdoor)]) mark(addItem(project, SITE_LEVEL, it, k, warnings), it);
  for (const z of data.zones || []) {
    const pts = points(z.points, k);
    if (pts.length < 3) continue;
    const m = ZONE_MATERIALS[z.material] ? z.material : 'lawn';
    if (!ZONE_MATERIALS[z.material]) warnings.push(`Неизвестное покрытие участка «${z.material}» — стало газоном`);
    project.zones.push(mark(createZone(pts, m), z));
  }
  if (!project.roofs.length && project.walls.length) warnings.push('Крыши нет — её можно поставить инструментом «Крыша» → «По контуру этажа»');
  const p = normalizeProject(project);
  healProject(p, warnings);
  // мансардные окна — по скату, как бы их ни повернули
  for (const it of p.items) {
    if (!catalogItem(it.type)?.roofMount) continue;
    const s = roofSurfaceAt(p, it.levelId, it);
    const r = s && slopeRotation(s);
    if (r != null) it.rotation = Math.round(r * 10) / 10;
    else warnings.push('Мансардное окно стоит не над скатом крыши своего этажа');
  }
  return { project: p, warnings, format: 'ai', sourceIds: src };
}

function order(kind) {
  return kind === 'basement' ? 0 : kind === 'attic' ? 2 : 1;
}

function clamp(v, a, b) {
  return Math.max(a, Math.min(b, v));
}

function importLevel(project, lvl, l, k, warnings, mark = (e) => e) {
  const ids = new Map();
  const walls = [];
  (l.walls || []).forEach((w, i) => {
    const a = point(w.from ?? w.start ?? [w.x1, w.y1], k);
    const b = point(w.to ?? w.end ?? [w.x2, w.y2], k);
    if (!a || !b || dist(a, b) < 0.05) {
      warnings.push(`${lvl.name}: стена ${w.id ?? i + 1} слишком короткая — пропущена`);
      return;
    }
    // material — тип стены из каталога (задаёт и роль); type — только роль: наружная / внутренняя
    const type = WALL_TYPES[w.material] ? w.material : null;
    const kind = type ? WALL_TYPES[type].role : wallKind(w.type ?? w.kind);
    const wall = createWall(lvl.id, a, b, {
      kind,
      type,
      thickness: clamp(num(w.thickness, (type ? WALL_TYPES[type].thickness : DEFAULTS.wall[kind].thickness) / k) * k, 0.01, 1.5),
      height: w.height ? num(w.height, 0) * k || null : null,
      color: isColor(w.color) ? w.color : null,
    });
    if (w.lean != null && Number.isFinite(num(w.lean, NaN))) wall.lean = cleanLean(num(w.lean, 0) * k);
    for (const side of ['A', 'B']) {
      const sd = w[`side${side}`];
      if (!sd || typeof sd !== 'object') continue;
      if (WALL_FINISHES[sd.finish]) wall[`finish${side}`] = sd.finish;
      if (isColor(sd.color)) wall[`color${side}`] = sd.color;
    }
    walls.push(mark(wall, w));
    ids.set(String(w.id ?? i + 1), wall);
    ids.set(String(i), ids.get(String(i)) || wall);
  });
  project.walls.push(...walls);
  healWalls(walls);

  // проёмы: стена по id (или номеру), место — расстояние от начала стены или точка
  const geoms = computeWallGeometry(walls);
  for (const o of l.openings || []) {
    const kind = openingKind(o.type ?? o.kind);
    let wall = ids.get(String(o.wall ?? o.wallId ?? ''));
    const at = point(o.at ?? (o.x !== undefined ? [o.x, o.y] : null), k);
    if (!wall && at) wall = nearestWall(walls, at);
    if (!wall) {
      warnings.push(`${lvl.name}: ${kind === 'window' ? 'окно' : 'дверь'} без стены — пропущено`);
      continue;
    }
    const g = geoms.get(wall.id);
    if (!g) continue;
    const def = DEFAULTS[kind];
    const styles = OPENING_STYLES[kind];
    let style = o.style && styles[o.style] ? o.style : Object.keys(styles)[kind === 'window' ? 1 : 0];
    if (kind === 'door' && /garage|гараж/.test(String(o.type || '')) && !isGate({ kind, style })) style = 'garage';
    const width = clamp(num(o.width, def.width / k) * k, 0.3, Math.max(0.3, g.len - 0.1));
    let t = o.offset ?? o.t ?? o.position;
    t = t !== undefined ? num(t, g.len / 2 / k) * k : at ? projectOnSegment(at, g.a, g.b).along : g.len / 2;
    t = clamp(t, width / 2 + 0.05, g.len - width / 2 - 0.05);
    const existing = project.openings.filter((x) => x.wallId === wall.id);
    if (!canPlaceOpening(g, existing, t, width, null, 0.02)) {
      warnings.push(`${lvl.name}: проём на стене ${o.wall ?? ''} пересекается с другим — пропущен`);
      continue;
    }
    project.openings.push(
      mark(createOpening(wall.id, kind, {
        style,
        t,
        width,
        height: clamp(num(o.height, def.height / k) * k, 0.3, 5),
        sill: kind === 'window' ? clamp(num(o.sill, def.sill / k) * k, 0, 3) : 0,
        flipSide: !!o.flipSide,
        flipHinge: !!o.flipHinge,
        ...(DESCENTS[o.descent] ? { descent: o.descent } : {}),
        ...(kind === 'door' && DOOR_LEAVES[o.leaf] ? { leaf: o.leaf } : {}),
        ...(kind === 'door' && isColor(o.color) ? { color: o.color } : {}),
        ...(isColor(o.frameColor) ? { frameColor: o.frameColor } : {}),
        ...(kind === 'door' && num(o.transom, 0) > 0 ? { transom: clamp(num(o.transom, 0) * k, 0, 1.5) } : {}),
        ...(kind === 'door' && SIDELIGHTS[o.sidelight] && o.sidelight !== 'none' ? { sidelight: o.sidelight } : {}),
        ...(kind === 'window' && o.grid === true ? { grid: true } : {}),
        ...((kind === 'window' || canArchDoor({ kind, style })) && o.arched === true ? { arched: true } : {}),
        ...(kind === 'window' && WINDOW_DRESSINGS[o.dressing] && o.dressing !== 'none' ? { dressing: o.dressing } : {}),
        ...(kind === 'window' && isColor(o.dressingColor) ? { dressingColor: o.dressingColor } : {}),
      }), o),
    );
  }

  // комнаты; если ИИ их не дал — найти по стенам
  const rooms = (l.rooms || []).map((r) => ({ r, pts: points(r.points ?? r.polygon, k) })).filter((x) => x.pts.length >= 3);
  for (const { r, pts } of rooms) {
    const floor = FLOOR_MATERIALS[r.floor] ? r.floor : 'laminate';
    const room = createRoom(lvl.id, pts, { name: String(r.name || 'Комната'), floor });
    if (r.heatedFloor === true) room.heatedFloor = true;
    for (const key of ['floorPhoto', 'wallPhoto']) if (typeof r[key] === 'string' && r[key]) room[key] = r[key].slice(0, 60);
    project.rooms.push(mark(room, r));
  }
  if (!rooms.length && walls.length) {
    const faces = findFaces(walls);
    for (const f of faces) project.rooms.push(createRoom(lvl.id, f.poly, { name: 'Комната' }));
    if (faces.length) warnings.push(`${lvl.name}: комнаты найдены по стенам (${faces.length})`);
  }

  for (const s of l.stairs || []) {
    const shape = STAIR_SHAPES[s.shape] ? s.shape : 'straight';
    const st = createStair(lvl.id, num(s.x, 0) * k, num(s.y, 0) * k, { shape, rotation: num(s.rotation, 0), rise: lvl.height + lvl.slab, pair: s.pair === true, dir: Object.hasOwn(ESCALATOR_DIRS, s.dir) ? s.dir : 'up' });
    if (s.width) st.width = clamp(num(s.width, 1) * k, 0.5, 6);
    if (s.length) st.length = clamp(num(s.length, 3.6) * k, 0.5, isEscalator(st) ? 60 : 10);
    if (isEscalator(st)) fitBelt(st);
    if (s.flight) st.flight = clamp(num(s.flight, 1) * k, 0.5, 2);
    st.flip = !!s.flip;
    if (STAIR_STYLES[s.style]) st.style = s.style;
    if (RAILINGS[s.railing]) st.railing = s.railing;
    if (RAIL_STYLES[s.railStyle]) st.railStyle = s.railStyle;
    if (num(s.railHeight, 0) > 0) st.railHeight = clamp(num(s.railHeight, 0.9) * k, 0.5, 1.5);
    if (isColor(s.railColor)) st.railColor = s.railColor;
    if (isColor(s.color)) st.color = s.color;
    project.stairs.push(mark(st, s));
  }
  for (const v of l.voids || []) {
    const pts = points(v?.points, k);
    if (pts.length < 3) continue;
    const e = createVoid(lvl.id, pts, { through: clamp(num(v.through, 1), 1, 60), railing: v.railing, ...(RAIL_STYLES[v.railStyle] ? { railStyle: v.railStyle } : {}) });
    if (num(v.railHeight, 0) > 0) e.railHeight = clamp(num(v.railHeight, 1.05) * k, 0.8, 1.5);
    if (isColor(v.railColor)) e.railColor = v.railColor;
    project.voids.push(mark(e, v));
  }
  for (const it of l.furniture || l.items || []) mark(addItem(project, it?.outdoor ? SITE_LEVEL : lvl.id, it, k, warnings), it);
  for (const r of l.roofs || (l.roof ? [l.roof] : [])) {
    const type = ROOF_TYPES[r.type] ? r.type : 'gable';
    const lim = (v, lo, hi, scale = 1) => clamp(num(v, lo / scale) * scale, lo, hi);
    const roof = createRoof(lvl.id, num(r.x, 0) * k, num(r.y, 0) * k, Math.max(0.5, num(r.w, 8) * k), Math.max(0.5, num(r.d, 8) * k), {
      type,
      rotation: num(r.rotation, 0),
      gutters: r.gutters !== false,
      contour: r.contour,
      ...(ROOF_COVERS[r.cover] ? { cover: r.cover } : {}),
      ...(isColor(r.color) ? { color: r.color } : {}),
    });
    // заданные значения — как есть (createRoof подставляет лишь то, чего не дали)
    if (r.pitch !== undefined) roof.pitch = clamp(num(r.pitch, roof.pitch), 0, 85);
    if (r.overhang !== undefined) roof.overhang = clamp(num(r.overhang, roof.overhang / k) * k, 0, 2);
    if (isMansardRoof(roof)) {
      if (r.pitch2 !== undefined) roof.pitch2 = lim(r.pitch2, 5, 60);
      const bh = r.breakHeight ?? r.breakH;
      if (bh !== undefined) roof.breakH = lim(bh, 0.3, 8, k);
    }
    if (type === 'halfhip' && r.hipPart !== undefined) roof.hipPart = lim(r.hipPart, 0.1, 0.9);
    if (r.parapet !== undefined) roof.parapet = lim(r.parapet, 0, 1.5, k);
    project.roofs.push(mark(roof, r));
  }
}

function addItem(project, levelId, it, k, warnings) {
  if (!it) return null;
  const c = matchCatalog(it.type ?? it.name);
  const x = num(it.x, 0) * k;
  const y = num(it.y, 0) * k;
  if (!c) warnings.push(`Предмета «${it.type ?? it.name}» нет в каталоге — поставлен блок`);
  // в furniture этажа предмет остаётся на этаже (беседка на крыше-террасе), в outdoor — на участке
  const item = createItem(levelId, c ? c.type : 'box', x, y, { rotation: num(it.rotation, 0), onLevel: levelId !== SITE_LEVEL });
  if (it.w) item.w = clamp(num(it.w, item.w) * k, 0.05, 30);
  if (it.d) item.d = clamp(num(it.d, item.d) * k, 0.05, 60);
  if (it.h) item.h = clamp(num(it.h, item.h) * k, 0.01, 20);
  if (it.elevation !== undefined) item.elevation = num(it.elevation, item.elevation / k) * k;
  // материал сначала: он даёт цвет, а свой цвет — поверх
  for (const key of ITEM_PROP_KEYS) if (it[key] !== undefined && hasProp(item.type, key)) setItemProp(item, key, it[key]);
  if (isColor(it.color)) item.color = it.color;
  if (item.type === 'lift' && Object.hasOwn(LIFT_KINDS, it.liftKind)) item.liftKind = it.liftKind;
  if (isMovingWalk(item)) {
    if (Object.hasOwn(ESCALATOR_DIRS, it.dir)) item.dir = it.dir;
    if (it.pair === true) item.pair = true;
    if (item.pair && !it.w) item.w = 3.2;
  }
  if (item.type === 'podium' && Object.hasOwn(PODIUM_EDGES, it.edge)) item.edge = it.edge;
  if (c?.heightMark) item.ground = clamp(num(it.ground, 0) * k, -20, 20);
  if (it.model && typeof it.model === 'string') {
    item.model = it.model;
    if (it.name) item.name = String(it.name);
  }
  project.items.push(item);
  return item;
}

function nearestWall(walls, p) {
  let best = null;
  for (const w of walls) {
    const d = projectOnSegment(p, { x: w.x1, y: w.y1 }, { x: w.x2, y: w.y2 }).dist;
    if (d < 0.6 && (!best || d < best.d)) best = { w, d };
  }
  return best?.w || null;
}

// ── Починка геометрии ────────────────────────────────────────────────────

/**
 * Сводит почти совпадающие концы стен в одну точку и ставит концы,
 * почти лежащие на оси другой стены, точно на ось — иначе углы и Т-примыкания
 * не соединятся, а комнаты не найдутся.
 */
export function healWalls(walls, tol = 0.04) {
  let fixed = 0;
  const ends = [];
  for (const w of walls) ends.push({ w, i: 1 }, { w, i: 2 });
  const get = (e) => ({ x: e.w[`x${e.i}`], y: e.w[`y${e.i}`] });
  const set = (e, p) => {
    e.w[`x${e.i}`] = p.x;
    e.w[`y${e.i}`] = p.y;
  };
  // 1) кластеры концов
  const used = new Set();
  for (let a = 0; a < ends.length; a++) {
    if (used.has(a)) continue;
    const group = [a];
    for (let b = a + 1; b < ends.length; b++) if (!used.has(b) && dist(get(ends[a]), get(ends[b])) < tol) group.push(b);
    if (group.length < 2) continue;
    const c = group.reduce((s, i) => ({ x: s.x + get(ends[i]).x / group.length, y: s.y + get(ends[i]).y / group.length }), { x: 0, y: 0 });
    for (const i of group) {
      if (dist(get(ends[i]), c) > 1e-6) fixed++;
      set(ends[i], { x: r3(c.x), y: r3(c.y) });
      used.add(i);
    }
  }
  // 2) Т-примыкания: конец рядом с осью другой стены
  for (const e of ends) {
    const p = get(e);
    for (const w of walls) {
      if (w === e.w) continue;
      const pr = projectOnSegment(p, { x: w.x1, y: w.y1 }, { x: w.x2, y: w.y2 });
      if (pr.dist > 1e-4 && pr.dist < Math.max(tol, w.thickness / 2 + 0.01) && pr.rawT > 0.01 && pr.rawT < 0.99) {
        set(e, { x: r3(pr.point.x), y: r3(pr.point.y) });
        fixed++;
        break;
      }
    }
  }
  return fixed;
}

function healProject(project, warnings) {
  let fixed = 0;
  for (const l of project.levels) fixed += healWalls(project.walls.filter((w) => w.levelId === l.id));
  if (fixed) warnings.push(`Подправлены стыки стен: ${fixed}`);
}

/** Сводка для показа перед импортом. */
export function summarize(project) {
  const by = (coll, levelId) => project[coll].filter((e) => e.levelId === levelId).length;
  const ops = (levelId) => {
    const ids = new Set(project.walls.filter((w) => w.levelId === levelId).map((w) => w.id));
    return project.openings.filter((o) => ids.has(o.wallId));
  };
  return {
    name: project.name,
    levels: project.levels.map((l) => {
      const o = ops(l.id);
      return {
        name: l.name,
        repeat: repeatOf(project, l),
        kind: getLevel(project, l.id)?.kind || 'floor',
        walls: by('walls', l.id),
        rooms: by('rooms', l.id),
        doors: o.filter((x) => x.kind !== 'window').length,
        windows: o.filter((x) => x.kind === 'window').length,
        stairs: by('stairs', l.id),
        items: by('items', l.id),
        roofs: by('roofs', l.id),
        voids: by('voids', l.id),
      };
    }),
    outdoor: project.items.filter((i) => i.levelId === SITE_LEVEL).length,
    zones: project.zones.length,
  };
}

