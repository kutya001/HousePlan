/**
 * Дневной свет в комнатах на материалах: рассеянный свет неба умножается на карту
 * из geometry/daylight.js — у окон светло, в глубине темнее и теплее. Прямое солнце,
 * тени и лампы не трогает. Материалы дома меняются на копии: крыша, участок и картинки
 * каталога пользуются теми же исходными материалами, а им комнатный свет не нужен.
 */
import * as THREE from 'three';
import { daylightKey, daylightMap } from '../geometry/daylight.js';

const MAX_LEVELS = 8;
const uniforms = {
  dlMap: { value: null },
  dlBox: { value: new THREE.Vector4(0, 0, 1, 1) }, // minX, minZ, 1/ширина, 1/глубина
  dlY: { value: new Array(MAX_LEVELS + 1).fill(1e6) },
  dlLevels: { value: 1 },
  dlRows: { value: 1 },
  dlOn: { value: 0 },
};
let key = '';
let map = null;

const VERT = `#include <begin_vertex>
vec4 dlP = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
  dlP = instanceMatrix * dlP;
#endif
vDl = (modelMatrix * dlP).xyz;`;

const FRAG_HEAD = `#include <common>
varying vec3 vDl;
uniform sampler2D dlMap;
uniform vec4 dlBox;
uniform float dlY[${MAX_LEVELS + 1}];
uniform float dlLevels;
uniform float dlRows;
uniform float dlOn;
float daylightAt(vec3 p) {
  vec2 q = (p.xz - dlBox.xy) * dlBox.zw;
  if (q.x < 0.0 || q.y < 0.0 || q.x > 1.0 || q.y > 1.0 || p.y < dlY[0]) return 1.0;
  float level = -1.0;
  for (int i = 0; i < ${MAX_LEVELS}; i++) if (float(i) < dlLevels && p.y >= dlY[i]) level = float(i);
  if (p.y > dlY[int(dlLevels)]) return 1.0;
  float v = clamp(q.y, 0.5 / dlRows, 1.0 - 0.5 / dlRows);
  return texture2D(dlMap, vec2(q.x, (level + v) / dlLevels)).r;
}`;

const FRAG_AO = `#include <aomap_fragment>
if (dlOn > 0.0) {
  // точка чуть перед поверхностью: у стены каждая сторона берёт свет своей комнаты
  vec3 dlN = inverseTransformDirection(normal, viewMatrix);
  float dl = mix(1.0, daylightAt(vDl + dlN * 0.5), dlOn);
  vec3 dlK = mix(vec3(0.46, 0.41, 0.35), vec3(1.0), dl);
  reflectedLight.indirectDiffuse *= dlK;
  reflectedLight.indirectSpecular *= dlK * mix(0.35, 1.0, dl);
}`;

/** Добавить комнатный свет материалу (сам материал меняется). */
function patch(m) {
  if (m.userData.daylight) return m;
  m.userData.daylight = true;
  m.customProgramCacheKey = () => 'daylight';
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vDl;').replace('#include <begin_vertex>', VERT);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', FRAG_HEAD).replace('#include <aomap_fragment>', FRAG_AO);
  };
  return m;
}

/** Копия материала (подсветка, полупрозрачная стена) должна освещаться так же, как оригинал. */
export function keepDaylight(copy, from) {
  if (!from.userData.daylight) return copy;
  delete copy.userData.daylight;
  return patch(copy);
}

const copies = new WeakMap();
function indoor(m) {
  // стекло и плафоны меняются на лету (вечером светятся) — остаются общими
  if (!m.isMeshStandardMaterial || m.transparent || m.emissiveIntensity > 1 || m.userData.shared || m.userData.daylight) return m;
  // у фото картинка догружается в сам материал: копию делать нельзя
  if (m.userData.photo) return patch(m);
  if (!copies.has(m)) copies.set(m, patch(m.clone()));
  return copies.get(m);
}

/** Перевести этажи сцены на комнатный свет. Вызывать после сборки, до запоминания материалов. */
export function applyDaylight(root, project) {
  const k = daylightKey(project);
  if (k !== key) {
    key = k;
    map = daylightMap(project);
    uniforms.dlMap.value?.dispose();
    uniforms.dlMap.value = null;
    if (map && map.levels.length <= MAX_LEVELS) {
      const t = new THREE.DataTexture(map.data, map.nx, map.ny * map.levels.length, THREE.RedFormat);
      t.minFilter = t.magFilter = THREE.LinearFilter;
      t.unpackAlignment = 1;
      t.needsUpdate = true;
      uniforms.dlMap.value = t;
      uniforms.dlBox.value.set(map.minX, map.minY, 1 / (map.nx * map.cell), 1 / (map.ny * map.cell));
      uniforms.dlY.value = Array.from({ length: MAX_LEVELS + 1 }, (_, i) => (i < map.levels.length ? map.levels[i] - 0.12 : i === map.levels.length ? map.top : 1e6));
      uniforms.dlLevels.value = map.levels.length;
      uniforms.dlRows.value = map.ny;
    }
  }
  uniforms.dlOn.value = uniforms.dlMap.value ? 1 : 0;
  if (!uniforms.dlMap.value) return;
  for (const ch of root.children) {
    if (ch.userData.levelIndex == null || (ch.userData.isRoof && !ch.userData.indoor) || ch.userData.outdoor) continue;
    ch.traverse((o) => {
      if (o.isMesh && !Array.isArray(o.material)) o.material = indoor(o.material);
    });
  }
}

/** Насколько включён комнатный свет: в разрезе сверху комнаты открыты небу — вполсилы. */
export function setDaylight(k) {
  uniforms.dlOn.value = uniforms.dlMap.value ? k : 0;
}

/** Свет в точке (x, высота, z): 1 — улица. Нужен, чтобы «глаз» привыкал к комнате. */
export function daylightAtPoint(p) {
  if (!map || !uniforms.dlMap.value) return 1;
  const i = Math.floor((p.x - map.minX) / map.cell);
  const j = Math.floor((p.z - map.minY) / map.cell);
  if (i < 0 || j < 0 || i >= map.nx || j >= map.ny || p.y < map.levels[0] || p.y > map.top) return 1;
  let l = 0;
  map.levels.forEach((y, n) => p.y >= y && (l = n));
  return map.data[l * map.nx * map.ny + j * map.nx + i] / 255;
}
