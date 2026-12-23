/**
 * Свои материалы: фото плитки, ламината, обоев. В проекте — только описание
 * { id, name, w, h, color }: w и h — сколько метров занимает фото на полу или стене,
 * color — средний цвет (для плана и пока фото грузится). Сами фото — в io/photoStore.js.
 * Комната ссылается на материал: floorPhoto — пол, wallPhoto — стены.
 */
export const MAX_MATERIALS = 24;

export function normalizeMaterials(list) {
  if (!Array.isArray(list)) return [];
  const size = (v) => Math.min(20, Math.max(0.05, Number(v) || 1));
  return list
    .filter((m) => m && typeof m.id === 'string' && m.id)
    .slice(0, MAX_MATERIALS)
    .map((m) => ({ id: m.id, name: String(m.name || 'Материал').slice(0, 60), w: size(m.w), h: size(m.h), color: /^#[0-9a-f]{6}$/i.test(m.color || '') ? m.color : '#c9c3b8' }));
}

/** Материал комнаты: what — 'floorPhoto' или 'wallPhoto'; null, если не задан или удалён. */
export function roomMaterial(project, room, what) {
  const id = room?.[what];
  return (id && project.materials?.find((m) => m.id === id)) || null;
}

/** Удалить материал и убрать его из комнат. */
export function removeMaterial(project, id) {
  project.materials = (project.materials || []).filter((m) => m.id !== id);
  for (const r of project.rooms) for (const k of ['floorPhoto', 'wallPhoto']) if (r[k] === id) delete r[k];
}
