/**
 * Библиотека готовых домов: папка houses/ рядом с index.html.
 * houses/index.json — список { id, file, name, description }, каждый дом — файл формата houseplan-ai.
 * Новый дом добавляется файлом и строкой в index.json, без правки кода.
 */
import { importProject } from './exchange.js';

const BASE = new URL('../../houses/', import.meta.url);

/** Список домов библиотеки. */
export async function loadHouseIndex() {
  const res = await fetch(new URL('index.json', BASE), { cache: 'no-cache' });
  if (!res.ok) throw new Error(`список домов не загрузился (${res.status})`);
  const data = await res.json();
  return (data.houses || []).filter((h) => h && h.id && h.file);
}

/** Проект дома из библиотеки (как при импорте файла). */
export async function loadLibraryHouse(entry) {
  const res = await fetch(new URL(entry.file, BASE));
  if (!res.ok) throw new Error(`дом «${entry.name}» не загрузился (${res.status})`);
  const { project } = importProject(await res.text());
  if (entry.name) project.name = entry.name;
  return project;
}
