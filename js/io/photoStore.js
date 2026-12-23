/**
 * Фото своих материалов: в хранилище браузера (IndexedDB), рядом с 3D-моделями.
 * При сохранении проекта в файл фото вкладываются в него и раскладываются обратно при открытии.
 */
import { idbGet, idbSet } from './idb.js';

/** Сторона фото после уменьшения, точек: для пола и стен хватает, а файл остаётся лёгким. */
const SIDE = 768;
const key = (id) => `photo:${id}`;
const DATA = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;

export const getPhoto = (id) => idbGet('models', key(id));
export const putPhoto = (id, url) => idbSet('models', key(id), url);

/** Фото из файла: уменьшить, посчитать средний цвет. @returns {{ url, color, ratio }} ratio — высота к ширине */
export async function readPhoto(file) {
  if (!/^image\//.test(file.type || '')) throw new Error('Это не картинка — выберите фото JPG, PNG или WebP');
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode().catch(() => {
      throw new Error('Браузер не смог открыть это фото — сохраните его как JPG или PNG');
    });
    const k = Math.min(1, SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.naturalWidth * k));
    c.height = Math.max(1, Math.round(img.naturalHeight * k));
    const g = c.getContext('2d', { willReadFrequently: true });
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(img, 0, 0, c.width, c.height);
    const px = g.getImageData(0, 0, c.width, c.height).data;
    const sum = [0, 0, 0];
    let n = 0;
    for (let i = 0; i < px.length; i += 64) {
      for (let j = 0; j < 3; j++) sum[j] += px[i + j];
      n++;
    }
    const color = `#${sum.map((v) => Math.round(v / n).toString(16).padStart(2, '0')).join('')}`;
    return { url: c.toDataURL('image/jpeg', 0.84), color, ratio: c.height / c.width };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Фото, на которые ссылается проект, — для вложения в файл. */
export async function packPhotos(project) {
  const out = {};
  for (const m of project.materials || []) {
    const url = await getPhoto(m.id);
    if (url) out[m.id] = url;
  }
  return out;
}

/** Фото из файла проекта — в хранилище браузера. */
export async function unpackPhotos(photos) {
  for (const [id, url] of Object.entries(photos || {})) {
    if (typeof url === 'string' && url.length < 4e6 && DATA.test(url)) await putPhoto(id, url);
  }
}
