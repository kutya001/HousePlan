/**
 * Города: карта из папки cities/ и то, что человек в ней поменял, — в IndexedDB этого браузера
 * (в localStorage город не поместится). Свои дома, поставленные в город, хранятся целиком.
 */
import { createIdb } from './idb.js';
import { CITY_VERSION, normalizeEdits, unpackFar, unpackHeights } from '../model/city.js';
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
  const [meta, heights] = await Promise.all([json(new URL(`${id}/city.json`, BASE)), json(new URL(`${id}/heights.json`, BASE))]);
  meta.heights = unpackHeights(heights);
  if (meta.version > CITY_VERSION) throw new Error('карта сделана для новой версии — обновите страницу');
  return meta;
}

export const loadCityTile = (id, key) => json(new URL(`${id}/${key}.json`, BASE));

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
export async function cityEditsFile(id, edits) {
  const houses = {};
  for (const e of Object.values(edits)) {
    if (!e.house?.startsWith('own:')) continue;
    const key = e.house.slice(4);
    const h = await db.get('houses', key);
    if (!h) continue;
    // фото отделки и свои модели едут вместе с домом, как в обычном файле проекта
    const models = h.project.items.some((i) => i.model) ? await packModels(h.project) : {};
    const photos = h.project.materials?.length ? await packPhotos(h.project) : {};
    houses[key] = { ...h, models, photos };
  }
  return JSON.stringify({ format: EDITS_FORMAT, version: 1, city: id, edits, houses }, null, 1);
}

/** Прочитать файл правок; свои дома кладутся в хранилище. ids — эта карта и те, что она заменила. @returns правки */
export async function readCityEdits(ids, text) {
  const data = JSON.parse(text);
  if (data?.format !== EDITS_FORMAT) throw new Error('это не файл правок города');
  if (!ids.includes(data.city)) throw new Error('этот файл — от другого города');
  for (const [key, h] of Object.entries(data.houses || {})) {
    if (!/^[\w-]{1,80}$/.test(key) || !h?.project) continue;
    if (h.models) await unpackModels(h.models);
    if (h.photos) await unpackPhotos(h.photos);
    await db.set('houses', key, { name: String(h.name || 'Дом'), project: normalizeProject(h.project) });
  }
  return normalizeEdits(data.edits);
}
