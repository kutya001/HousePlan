/**
 * Объёмные картинки предметов для каталога: та же модель, что и в 3D, на прозрачном фоне.
 * Один маленький рендер на всё приложение; готовые картинки хранятся в памяти, рисуются
 * по одной за кадр, чтобы прокрутка каталога не дёргалась.
 */
import * as THREE from 'three';
import { buildItem } from './builders/buildItems.js';
import { propsKey } from '../model/itemProps.js';
import { Sky } from './sky.js';

const W = 288;
const H = 216;
/** Через столько без работы видеопамять рендера освобождается, мс. */
const IDLE = 15000;

const cache = new Map(); // ключ → адрес картинки
const queue = new Map(); // ключ → { item, done: [] }
let rig = null;
let running = false;
let idleTimer = 0;

const keyOf = (c) => [c.type, c.w, c.d, c.h, c.color, propsKey(c)].join('|');

/** Уже готовая картинка или null. */
export const thumbReady = (c) => cache.get(keyOf(c)) || null;

/** Картинка предмета (строка каталога или предмет проекта): Promise с адресом. */
export function itemThumb(c) {
  const key = keyOf(c);
  if (cache.has(key)) return Promise.resolve(cache.get(key));
  return new Promise((resolve, reject) => {
    if (!queue.has(key)) queue.set(key, { item: c, done: [] });
    queue.get(key).done.push({ resolve, reject });
    if (!running) {
      running = true;
      requestAnimationFrame(step);
    }
  });
}

function step() {
  const next = queue.entries().next();
  if (next.done) {
    running = false;
    clearTimeout(idleTimer);
    idleTimer = setTimeout(release, IDLE);
    return;
  }
  const [key, job] = next.value;
  queue.delete(key);
  try {
    const url = render(job.item);
    cache.set(key, url);
    for (const d of job.done) d.resolve(url);
  } catch (err) {
    for (const d of job.done) d.reject(err);
  }
  requestAnimationFrame(step);
}

function setup() {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setSize(W, H, false);
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 0.8;
  const scene = new THREE.Scene();
  const sky = new Sky(renderer, scene);
  sky.set({
    zenith: new THREE.Color('#8fb2d8'),
    horizon: new THREE.Color('#e6ebef'),
    ground: new THREE.Color('#b9b5ab'),
    sunDir: new THREE.Vector3(0.4, 0.7, 0.5).normalize(),
    day: 1,
  });
  sky.dome.visible = false; // нужны только отражения, фон — цвет карточки
  scene.add(new THREE.HemisphereLight('#ffffff', '#a8a49a', 1.3));
  const sun = new THREE.DirectionalLight('#fff3e0', 2.4);
  sun.position.set(3, 5, 4);
  scene.add(sun);
  return { renderer, scene, sky, camera: new THREE.PerspectiveCamera(28, W / H, 0.01, 500) };
}

function render(c) {
  rig ||= setup();
  const { renderer, scene, camera } = rig;
  const node = buildItem({ ...c, id: 'thumb', x: 0, y: 0, rotation: 0, elevation: 0 }, 0, 0);
  scene.add(node);
  try {
    frameCamera(camera, node);
    renderer.render(scene, camera);
    return renderer.domElement.toDataURL('image/png');
  } finally {
    scene.remove(node);
    // материалы общие со сценой дома — удаляем только геометрию
    node.traverse((o) => o.geometry?.dispose());
  }
}

/** Вид спереди-сбоку-сверху; модель целиком в кадре: по углам её рамки. */
export function frameCamera(camera, node) {
  const box = new THREE.Box3().setFromObject(node);
  const center = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());
  // плоское на полу (ковёр, люк) — смотрим сильнее сверху, на стене (картина) — почти прямо
  const flat = size.y < 0.25 * Math.max(size.x, size.z);
  const onWall = size.z < 0.15 * Math.max(size.x, size.y);
  const dir = (flat ? new THREE.Vector3(0.4, 1, 0.8) : onWall ? new THREE.Vector3(0.45, 0.2, 1) : new THREE.Vector3(0.65, 0.55, 1)).normalize();
  camera.position.copy(center).add(dir);
  camera.lookAt(center);
  camera.updateMatrixWorld();
  const inv = camera.matrixWorldInverse;
  const tanY = Math.tan((camera.fov * Math.PI) / 360) * 0.9; // поля 10 %
  const tanX = tanY * camera.aspect;
  let dist = 0.05;
  for (let i = 0; i < 8; i++) {
    const p = new THREE.Vector3(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).applyMatrix4(inv);
    const depth = p.z + 1; // смещение угла к камере от центра модели
    dist = Math.max(dist, Math.abs(p.x) / tanX + depth, Math.abs(p.y) / tanY + depth);
  }
  camera.position.copy(center).addScaledVector(dir, dist);
  camera.near = dist / 100;
  camera.far = dist * 10;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}

function release() {
  if (!rig || running) return;
  rig.sky.setEnv(false);
  rig.sky.pmrem?.dispose();
  rig.renderer.dispose();
  rig.renderer.forceContextLoss();
  rig = null;
}
