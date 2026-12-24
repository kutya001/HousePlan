/**
 * Материал three из своего фото. Пока фото достаётся из хранилища — ровный средний
 * цвет; потом рисунок появляется сам, без пересборки сцены.
 */
import * as THREE from 'three';
import { getPhoto } from '../io/photoStore.js';

const cache = new Map(); // id|размер → материал
const listeners = new Set();
let aniso = 8;

/** Фото загрузилось — пора перерисовать кадр. */
export function onPhotoLoaded(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
export const setPhotoAnisotropy = (n) => (aniso = n);

/** @param m — { id, w, h, color } из project.materials */
export function photoMat(m, roughness = 0.6) {
  const key = `${m.id}|${m.w}|${m.h}|${roughness}`;
  if (cache.has(key)) return cache.get(key);
  const material = new THREE.MeshStandardMaterial({ color: m.color, roughness, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetUnits: 1 });
  material.userData.photo = true;
  cache.set(key, material);
  load(m, material).catch((err) => console.warn('Фото материала не загрузилось', m.name, err));
  return material;
}

/** Фото появилось позже материала (открыли файл) — попробовать ещё раз. */
export const forgetPhotos = () => cache.clear();

async function load(m, material) {
  const url = await getPhoto(m.id);
  if (!url) return;
  const img = new Image();
  img.src = url;
  await img.decode();
  const tex = new THREE.Texture(img);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1 / m.w, 1 / m.h);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = aniso;
  tex.needsUpdate = true;
  material.map = tex;
  material.color.set('#ffffff');
  material.needsUpdate = true;
  for (const fn of listeners) fn();
}
