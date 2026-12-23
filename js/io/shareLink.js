/**
 * Проект внутри ссылки: …/#p=<данные>. Сервера нет — дом целиком лежит в самом адресе,
 * сжатый и записанный буквами, которые мессенджеры не портят. Часть после # браузер
 * на сервер не отправляет. Свои .glb-модели и фото материалов в ссылку не помещаются.
 */
import { normalizeProject, COLLECTION } from '../model/project.js';

const KEY = '#p=';
/** Распакованный проект больше этого — ссылка испорчена или это не дом. */
const MAX_JSON = 8e6;

/** Длинные id → короткие, числа — до 0,1 мм: ссылка вдвое короче, дом тот же. */
export function compactProject(project) {
  const ids = new Map();
  const add = (id) => id && !ids.has(id) && ids.set(id, ids.size.toString(36));
  for (const l of project.levels) add(l.id);
  for (const k of Object.values(COLLECTION)) for (const e of project[k] || []) add(e.id);
  const walk = (v, key) => {
    if (typeof v === 'number') return Math.round(v * 1e4) / 1e4;
    if (typeof v === 'string') return (key === 'id' || key === 'levelId' || key === 'wallId') && ids.has(v) ? ids.get(v) : v;
    if (Array.isArray(v)) return v.map((x) => walk(x));
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).map(([k, x]) => [k, walk(x, k)]));
    return v;
  };
  return walk(project);
}

async function pipe(bytes, stream) {
  const out = new Blob([bytes]).stream().pipeThrough(stream);
  const reader = out.getReader();
  const chunks = [];
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    n += value.length;
    if (n > MAX_JSON) throw new Error('слишком большой проект');
    chunks.push(value);
  }
  const all = new Uint8Array(n);
  let at = 0;
  for (const c of chunks) {
    all.set(c, at);
    at += c.length;
  }
  return all;
}

const toUrl = (bytes) => {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const fromUrl = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

/** @returns {Promise<string>} часть адреса «#p=…» */
export async function projectToHash(project) {
  if (typeof CompressionStream === 'undefined') throw new Error('Этот браузер не умеет собирать ссылки — обновите его или отправьте файл');
  const json = new TextEncoder().encode(JSON.stringify(compactProject(project)));
  return KEY + toUrl(await pipe(json, new CompressionStream('deflate-raw')));
}

export const isShareHash = (hash) => String(hash || '').startsWith(KEY);

/** Проект из ссылки; ошибка — если ссылка обрезана или испорчена. */
export async function projectFromHash(hash) {
  try {
    const bytes = await pipe(fromUrl(String(hash).slice(KEY.length).trim()), new DecompressionStream('deflate-raw'));
    const raw = JSON.parse(new TextDecoder().decode(bytes));
    if (!raw || !Array.isArray(raw.levels) || !Array.isArray(raw.walls)) throw new Error('не проект');
    return normalizeProject(raw);
  } catch {
    throw new Error('Ссылка на дом повреждена или обрезана — попросите прислать её ещё раз или отправить файл');
  }
}

/** Чего в ссылке не будет: свои 3D-модели и фото материалов. */
export function shareLosses(project) {
  const out = [];
  if (project.items.some((i) => i.model)) out.push('свои 3D-модели (.glb)');
  if (project.materials?.length) out.push('фото своих материалов');
  return out;
}
