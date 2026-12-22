/**
 * Детали, из которых собираются модели мебели: бруски со скруглением, подушки,
 * цилиндры, тела вращения, оттенки цвета. Общие для buildItems.js и itemsInterior.js.
 */
import * as THREE from 'three';
import { box as plainBox, roundedBox, cylinder } from '../meshUtils.js';

export const WOOD = '#9a6b47';
export const DARK = '#2f3236';
export const WHITE = '#f3f3f1';
export const METAL = '#b9bec4';
export const LINEN = '#f6f4ef';
export const STONE = '#58524b';

/** Скруглять ли рёбра (на «быстрой» графике — простые бруски). Выставляет buildItem через setSoft. */
let SOFT = true;

export function setSoft(on) {
  SOFT = on;
}

/**
 * Брусок мебели. У настоящей мебели рёбра не острые: скругление в 1–2 см ловит свет,
 * и предмет перестаёт выглядеть «картонным». Тонкие детали остаются простыми брусками.
 */
export function box(w, h, d, x = 0, y = 0, z = 0, r = null) {
  const m = Math.min(w, h, d);
  if (!SOFT || m < 0.015) return plainBox(w, h, d, x, y, z);
  const rr = r ?? Math.min(0.018, m * 0.22);
  return roundedBox(w, h, d, x, y, z, rr, rr > 0.008 ? 2 : 1);
}

/** Подушка или матрас: сильно скруглённый брусок. */
export function cushion(w, h, d, x = 0, y = 0, z = 0) {
  return box(w, h, d, x, y, z, Math.min(h * 0.45, 0.07));
}

export function sphere(r, x, y, z, sy = 1, detail = 1) {
  const g = new THREE.IcosahedronGeometry(r, detail);
  g.scale(1, sy, 1);
  g.translate(x, y, z);
  return g;
}

export function cone(r, h, x, y, z, seg = 10) {
  const g = new THREE.ConeGeometry(r, h, seg);
  g.translate(x, y + h / 2, z);
  return g;
}

export function legs(add, w, d, h, r = 0.025, inset = 0.06, color = WOOD) {
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) add(cylinder(r, h, sx * (w / 2 - inset), 0, sz * (d / 2 - inset), 8), color);
}

/** Цилиндр вдоль оси Z (к стене) или X, с центром в точке. */
export function zcyl(r, len, x, y, z, seg = 12) {
  const g = new THREE.CylinderGeometry(r, r, len, seg);
  g.rotateX(Math.PI / 2);
  g.translate(x, y, z);
  return g;
}
export function xcyl(r, len, x, y, z, seg = 10) {
  const g = new THREE.CylinderGeometry(r, r, len, seg);
  g.rotateZ(Math.PI / 2);
  g.translate(x, y, z);
  return g;
}

export function lighten(hex, k = 0.25) {
  const c = new THREE.Color(hex);
  c.lerp(new THREE.Color('#ffffff'), k);
  return `#${c.getHexString()}`;
}

export function darken(hex) {
  const c = new THREE.Color(hex);
  c.multiplyScalar(0.75);
  return `#${c.getHexString()}`;
}

/** Тело вращения вокруг Y: профиль [[радиус, высота], …] снизу вверх. */
export function lathe(profile, x = 0, y = 0, z = 0, seg = 20) {
  const g = new THREE.LatheGeometry(
    profile.map(([r, h]) => new THREE.Vector2(Math.max(0, r), h)),
    seg,
  );
  g.translate(x, y, z);
  return g;
}

/** Трубка по точкам [[x, y, z], …] — излив смесителя, дуга торшера, провод. */
export function tube(points, r, seg = 12, radial = 8) {
  const curve = new THREE.CatmullRomCurve3(points.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
  return new THREE.TubeGeometry(curve, seg, r, radial, false);
}

/** Плоский овал или круг-диск толщиной t лицом вверх. */
export function disc(rx, rz, t, x = 0, y = 0, z = 0, seg = 28) {
  const g = new THREE.CylinderGeometry(1, 1, t, seg);
  g.scale(rx, 1, rz);
  g.translate(x, y + t / 2, z);
  return g;
}
