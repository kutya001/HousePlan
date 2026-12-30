/**
 * Надписи на вывесках: материал с текстом, нарисованным на холсте. Одинаковые вывески (надпись,
 * цвет и пропорции) делят один материал, давно не нужные освобождаются.
 * В node (тесты) холста нет — вывеска остаётся просто цветной плашкой.
 */
import * as THREE from 'three';
import { mat } from './materials.js';

/** Разных вывесок больше этого в памяти не держим. */
const KEEP = 64;
/** Высота холста и самая большая ширина, точек. */
const PX = 96;
const MAX_W = 768;
const signs = new Map(); // надпись|цвет|пропорции → материал

/** Цвет букв, который читается на этой плашке. */
export function inkFor(color) {
  const c = new THREE.Color(color).getRGB({}, THREE.SRGBColorSpace);
  return c.r * 0.299 + c.g * 0.587 + c.b * 0.114 > 0.6 ? '#20262b' : '#ffffff';
}

/** Материал плашки с надписью. @param ratio — ширина плашки к высоте */
export function signMaterial(text, color, ratio) {
  if (typeof document === 'undefined') return mat(color, { roughness: 0.5 });
  const wide = Math.max(0.5, Math.round(ratio * 10) / 10);
  const key = `${color}|${wide}|${text}`;
  let m = signs.get(key);
  if (m) {
    // нужное недавно — в конец очереди
    signs.delete(key);
    signs.set(key, m);
    return m;
  }
  if (signs.size >= KEEP) {
    // если старая вывеска ещё в сцене, видеокарта получит её холст заново
    const [old, was] = signs.entries().next().value;
    was.map.dispose();
    was.dispose();
    signs.delete(old);
  }
  const map = new THREE.CanvasTexture(drawSign(text, color, wide));
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  // светится мягко: своя картинка чуть подсвечивает сама себя
  m = new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: new THREE.Color('#ffffff'), emissiveIntensity: 0.45, roughness: 0.45 });
  m.userData.shared = true;
  m.userData.sign = key;
  signs.set(key, m);
  return m;
}

/** Здание закрыли: вывески, которых уже нет в запасе, больше никому не нужны. @param shared — чей ещё список их держит */
export function freeSigns(root, shared) {
  root.traverse((o) => {
    for (const m of [o.material].flat()) {
      if (!m?.userData.sign || signs.get(m.userData.sign) === m) continue;
      m.map.dispose();
      m.dispose();
      shared?.delete(m);
    }
  });
}

function drawSign(text, color, ratio) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.min(MAX_W, Math.round(PX * ratio));
  canvas.height = PX;
  const g = canvas.getContext('2d');
  // очень длинная плашка: точки холста неквадратные, поэтому рисуем в её пропорциях
  const W = PX * ratio;
  g.scale(canvas.width / W, 1);
  g.fillStyle = color;
  g.fillRect(0, 0, W, PX);
  const font = (px) => `700 ${px}px "Golos Text", system-ui, sans-serif`;
  let size = PX * 0.6;
  g.font = font(size);
  const room = W - PX * 0.4;
  const len = g.measureText(text).width;
  if (len > room) size = Math.max(PX * 0.2, (size * room) / len);
  g.font = font(size);
  g.fillStyle = inkFor(color);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, W / 2, PX * 0.53, room);
  return canvas;
}

/**
 * Лицевые стороны вывески одной сеткой: faces = [{ x, y, z, w, h, ry }], y — низ, ry — куда смотрит
 * (0 — на +Z). У каждой стороны вся надпись целиком.
 */
export function signFaces(faces) {
  const pos = [];
  const nor = [];
  const uv = [];
  for (const { x = 0, y, z, w, h, ry = 0 } of faces) {
    const [c, s] = [Math.cos(ry), Math.sin(ry)];
    for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) {
      pos.push(x + (u - 0.5) * w * c, y + v * h, z - (u - 0.5) * w * s);
      nor.push(s, 0, c);
      uv.push(u, v);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}
