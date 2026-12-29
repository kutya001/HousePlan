/**
 * Города: карта из папки cities/ и то, что человек в ней поменял, — в IndexedDB этого браузера
 * (в localStorage город не поместится). Свои дома, поставленные в город, хранятся целиком.
 */
import { createIdb } from './idb.js';
import { CITY_VERSION, cleanPlan, normalizeEdits, townMeta, unpackFar, unpackHeights } from '../model/city.js';
import { normalizeProject } from '../model/project.js';
import { packModels, unpackModels } from './modelStore.js';
import { packPhotos, unpackPhotos } from './photoStore.js';
import { uid } from '../core/ids.js';

const BASE = new URL('../../cities/', import.meta.url);
const db = createIdb('houseplan-city', ['edits', 'houses']);
export const EDITS_FORMAT = 'houseplan-city';

async function json(url) {
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`карта не загрузилась (${res.status})`);
  return res.json();
}

/** Список городов: cities/index.json. */
export const loadCityIndex = async () => (await json(new URL('index.json', BASE))).cities;

export async function loadCityMeta(id) {
  if (isTown(id)) {
    const town = await db.get('edits', `${TOWN}${id}`);
    if (!town) throw new Error('этот городок сохранён в другом браузере');
    return townMeta(town);
  }
  const [meta, heights] = await Promise.all([json(new URL(`${id}/city.json`, BASE)), json(new URL(`${id}/heights.json`, BASE))]);
  meta.heights = unpackHeights(heights);
  if (meta.version > CITY_VERSION) throw new Error('карта сделана для новой версии — обновите страницу');
  return meta;
}

export const loadCityTile = async (id, key) => (isTown(id) ? {} : json(new URL(`${id}/${key}.json`, BASE)));

/** Адреса и организации города — для поиска (citySearch.js). */
export function loadCitySearch(id) {
  if (!found.has(id)) {
    const job = json(new URL(`${id}/search.json`, BASE));
    found.set(id, job);
    job.catch(() => found.delete(id)); // сети не было — в следующий раз ещё раз
  }
  return found.get(id);
}
const found = new Map();

/** Общий вид города сверху — картинка на всю карту. */
export async function loadCityOverview(id) {
  const img = new Image();
  img.src = new URL(`${id}/overview.webp`, BASE);
  await img.decode();
  return img;
}

/** Крупные здания всего города для вида издалека. */
export async function loadCityFar(meta) {
  const res = await fetch(new URL(`${meta.id}/far.bin`, BASE), { cache: 'no-cache' });
  if (!res.ok) throw new Error(`карта не загрузилась (${res.status})`);
  return unpackFar(new Uint8Array(await res.arrayBuffer()), meta);
}

/** Правки города. replaces — прежние карты этого же места: при первом открытии их правки переходят сюда. */
export async function loadCityEdits(id, replaces = []) {
  const saved = await db.get('edits', id);
  if (saved) return normalizeEdits(saved);
  const old = {};
  for (const was of replaces) Object.assign(old, await db.get('edits', was));
  if (!Object.keys(old).length) return {};
  await db.patch('edits', id, (now) => ({ ...old, ...now }));
  return normalizeEdits(await db.get('edits', id));
}

/** Записать только изменённые здания: правки из соседней вкладки остаются на месте. */
export function saveCityEdits(id, ids, edits) {
  const changed = structuredClone(ids.map((b) => [b, edits[b]]));
  return db.patch('edits', id, (saved) => {
    const out = { ...saved };
    for (const [b, e] of changed) {
      if (e) out[b] = e;
      else delete out[b];
    }
    return out;
  });
}

/**
 * Своё в городе и свои городки лежат там же, где правки, под ключами с приставкой: новое хранилище
 * потребовало бы новой версии базы, а её не открыть, пока город открыт в соседней вкладке.
 */
const PLAN = 'plan:';
const TOWN = 'town:';
const LAST = 'last';
export const isTown = (id) => id.startsWith('town_');

export const loadCityPlan = async (id) => cleanPlan(await db.get('edits', PLAN + id));

/** Записать только изменившееся своё; порядок — как в открытом городе. */
export function saveCityPlan(id, ids, plan) {
  const now = structuredClone(plan);
  const changed = new Set(ids);
  return db.patch('edits', PLAN + id, (saved) => {
    const out = {};
    for (const [key, list] of Object.entries(now)) {
      const here = new Map(list.map((r, i) => [r.id, i]));
      // квартал записываем целиком: другая вкладка могла построить его по-своему
      const mine = (r) => changed.has(r.id) || changed.has(r.q);
      const old = (saved?.[key] || []).filter((r) => !mine(r));
      out[key] = [...old, ...list.filter(mine)].sort((a, b) => (here.get(a.id) ?? Infinity) - (here.get(b.id) ?? Infinity) || 0);
    }
    return out;
  });
}

export async function listTowns() {
  const all = await db.all('edits');
  return all.filter((r) => String(r.key).startsWith(TOWN)).map((r) => r.value).sort((a, b) => a.created - b.created);
}

export async function createTown(name) {
  const town = { id: uid('town'), name: String(name).trim().slice(0, 60) || 'Мой городок', created: Date.now() };
  await db.set('edits', TOWN + town.id, town);
  return town;
}

export async function removeTown(id) {
  const houses = (v) => new Set(JSON.stringify(v ?? null).match(/own:[\w-]+/g));
  const was = houses([await db.get('edits', id), await db.get('edits', PLAN + id)]);
  for (const key of [id, PLAN + id, TOWN + id]) await db.del('edits', key);
  // дома-проекты городка больше не нужны, если их нет в других городах
  const left = houses((await db.all('edits')).map((r) => r.value));
  for (const ref of was) if (!left.has(ref)) await db.del('houses', ref.slice(4));
}

/** Какой город открывали последним. */
export const lastCity = () => db.get('edits', LAST);
export const rememberCity = (id) => db.set('edits', LAST, id);

/** Поставленный в город свой дом: копия проекта, дальше живёт отдельно от редактора. */
export async function saveCityHouse(project) {
  const id = uid('house');
  await db.set('houses', id, { name: project.name, project: structuredClone(project) });
  return `own:${id}`;
}

/** Проект по ссылке здания: library:<id> — готовый дом, own:<id> — свой. */
export async function loadCityHouse(ref) {
  const [kind, id] = ref.split(':');
  if (kind === 'own') {
    const h = await db.get('houses', id);
    if (!h) throw new Error('этот дом сохранён в другом браузере');
    return normalizeProject(structuredClone(h.project));
  }
  if (kind === 'preset') {
    const { HOUSE_PRESETS, buildHousePreset } = await import('../model/presets.js');
    if (!HOUSE_PRESETS.some((p) => p.id === id)) throw new Error('такого здания нет среди пресетов');
    return normalizeProject(buildHousePreset(id));
  }
  const { loadHouseIndex, loadLibraryHouse } = await import('./houseLibrary.js');
  const entry = (await loadHouseIndex()).find((h) => h.id === id);
  if (!entry) throw new Error('такого дома нет в библиотеке');
  return loadLibraryHouse(entry);
}

/** Файл с правками города и своими домами. */
export async function cityEditsFile(meta, edits, plan) {
  const houses = {};
  for (const e of [...Object.values(edits), ...plan.buildings]) {
    if (!e.house?.startsWith('own:')) continue;
    const key = e.house.slice(4);
    const h = await db.get('houses', key);
    if (!h) continue;
    // фото отделки и свои модели едут вместе с домом, как в обычном файле проекта
    const models = h.project.items.some((i) => i.model) ? await packModels(h.project) : {};
    const photos = h.project.materials?.length ? await packPhotos(h.project) : {};
    houses[key] = { ...h, models, photos };
  }
  return JSON.stringify({ format: EDITS_FORMAT, version: 2, city: meta.id, town: meta.own ? { name: meta.name } : undefined, edits, plan, houses }, null, 1);
}

/** Прочитать файл правок; свои дома кладутся в хранилище. ids — эта карта и те, что она заменила. @returns {{ edits, plan, town }} town — файл своего городка */
export async function readCityEdits(ids, text) {
  const data = JSON.parse(text);
  if (data?.format !== EDITS_FORMAT) throw new Error('это не файл правок города');
  if (!data.town && !ids.includes(data.city)) throw new Error('этот файл — от другого города');
  for (const [key, h] of Object.entries(data.houses || {})) {
    if (!/^[\w-]{1,80}$/.test(key) || !h?.project) continue;
    if (h.models) await unpackModels(h.models);
    if (h.photos) await unpackPhotos(h.photos);
    await db.set('houses', key, { name: String(h.name || 'Дом'), project: normalizeProject(h.project) });
  }
  return { edits: normalizeEdits(data.edits), plan: data.plan ? cleanPlan(data.plan) : null, town: data.town ? { name: String(data.town.name || 'Мой городок') } : null };
}
