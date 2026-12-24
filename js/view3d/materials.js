/** Кэш материалов: один материал на цвет, отдельно — подсветка выделения. */
import * as THREE from 'three';
import { patternTexture } from './textures.js';
import './texturePack.js';
import { keepDaylight } from './daylight.js';

/** Текстуры в 3D (настройка «Текстуры»): выставляет сборка сцены. */
export const TEX = { on: true };

const cache = new Map();
const highlightCache = new Map();

/** Глубина рельефа по рисункам (bumpScale): кладка и камень — заметнее, доска и черепица — слабее. */
const RELIEF = { brick: 2.2, stone: 2.6, blockwork: 1.6, paving: 1.8, tiles: 2, metal: 1.6, shingle: 1.2, siding: 1.4, timber: 1.6, log: 2.4, wood: 1, profsheet: 2, seam: 1.6, slate: 1.6, ondulin: 2, walltile: 0.8, panels: 0.8, gravel: 1.4, soil: 1.2, woodgrain: 0.5, fabric: 0.8, plaster: 0.5, concrete: 0.5, picket: 1.2, deck: 1.2 };
/** Рисунки, у которых блеск меняется по поверхности (по светлоте рисунка). */
const GLOSSY = new Set(['tiles', 'walltile', 'paving', 'metal', 'seam', 'profsheet', 'slate']);
let quality = 'medium';

/** Качество графики: на «быстром» материалы без рельефа. Меняется вместе с пересборкой сцены. */
export function setQuality(q) {
  quality = q;
}

export function getQuality() {
  return quality;
}

/**
 * Трава без «клетки» повтора: рисунок смешивается со своей повёрнутой и растянутой копией,
 * а поверх — крупные пятна (гуще, темнее, местами выгоревшая) по мировым координатам.
 */
function naturalGrass(m) {
  m.customProgramCacheKey = () => 'natural-grass';
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGroundPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGroundPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vGroundPos;
float gHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float gNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(gHash(i), gHash(i + vec2(1.0, 0.0)), u.x), mix(gHash(i + vec2(0.0, 1.0)), gHash(i + vec2(1.0, 1.0)), u.x), u.y);
}`,
      )
      .replace(
        '#include <map_fragment>',
        `#ifdef USE_MAP
  vec4 gA = texture2D(map, vMapUv);
  vec4 gB = texture2D(map, mat2(0.8, -0.6, 0.6, 0.8) * vMapUv * 0.43 + vec2(0.31, 0.17));
  diffuseColor *= mix(gA, gB, 0.5);
  float gBig = gNoise(vGroundPos.xz * 0.035) * 0.6 + gNoise(vGroundPos.xz * 0.13) * 0.4;
  diffuseColor.rgb *= mix(0.84, 1.1, gBig);
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.16, 1.07, 0.74), smoothstep(0.6, 0.85, gBig) * 0.55);
#endif`,
      );
  };
}

export function mat(color, opts = {}) {
  const map = TEX.on && opts.map ? opts.map : '';
  const key = `${quality === 'low' ? 'L' : ''}${color}|${opts.roughness ?? 0.85}|${opts.metalness ?? 0}|${opts.opacity ?? 1}|${opts.emissive ?? ''}|${opts.emissiveIntensity ?? ''}|${map}`;
  if (!cache.has(key)) {
    const m = new THREE.MeshStandardMaterial({
      color: new THREE.Color(color),
      roughness: opts.roughness ?? 0.85,
      metalness: opts.metalness ?? 0,
      side: THREE.DoubleSide,
      transparent: (opts.opacity ?? 1) < 1,
      opacity: opts.opacity ?? 1,
      depthWrite: (opts.opacity ?? 1) >= 1,
      // грани чуть «отодвинуты» в буфере глубины — тонкие контуры рёбер (EdgesGeometry)
      // рисуются поверх стабильно и не мерцают на стыках стен
      polygonOffset: true,
      polygonOffsetFactor: 0,
      polygonOffsetUnits: 1,
    });
    if (map) {
      m.map = patternTexture(map);
      if (map === 'grass' && m.map) naturalGrass(m);
      // рельеф из того же рисунка: швы кладки и доски читаются под боковым светом
      if (RELIEF[map] && quality !== 'low' && m.map) {
        m.bumpMap = m.map;
        m.bumpScale = RELIEF[map];
      }
      // блеск неравномерный: швы и выщербины матовее, гладкие места отражают небо
      if (GLOSSY.has(map) && quality !== 'low' && m.map) m.roughnessMap = m.map;
    }
    if (opts.emissive) {
      m.emissive = new THREE.Color(opts.emissive);
      m.emissiveIntensity = opts.emissiveIntensity ?? 0.6;
    }
    cache.set(key, m);
  }
  return cache.get(key);
}

/**
 * Плафоны светильников: один общий материал, вечером «зажигается»
 * (setLampGlow из View3D по положению солнца).
 */
export const lampGlowMat = new THREE.MeshStandardMaterial({
  color: new THREE.Color('#fbf4e4'),
  roughness: 0.6,
  emissive: new THREE.Color('#ffcf86'),
  emissiveIntensity: 0,
  side: THREE.DoubleSide,
});

export function setLampGlow(k, windows = true) {
  lampGlowMat.emissiveIntensity = 1.6 * k;
  // светятся только окна: у стеклянных перил и мебели свой материал
  const g = windowGlassMat();
  g.emissive.set('#ffc477');
  g.emissiveIntensity = windows ? 0.85 * k : 0;
}

/** Собственный цвет стекла почти не виден. */
const GLASS = 0.07;

/**
 * Настоящее стекло: само прозрачное, а отражение неба ложится поверх в полную силу —
 * прямо почти незаметно, под острым углом сильнее. Обычная прозрачность гасила и отражение,
 * поэтому стекло приходилось красить голубым, и комната за ним выглядела как в тумане.
 */
function clearGlass(m, reflect) {
  if (m.userData.glass) return m;
  m.userData.glass = true;
  m.envMapIntensity = reflect;
  m.blending = THREE.CustomBlending;
  m.blendSrc = THREE.OneFactor;
  m.blendDst = THREE.OneMinusSrcAlphaFactor;
  m.customProgramCacheKey = () => 'clear-glass';
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace(
      '#include <opaque_fragment>',
      `float gF = pow(1.0 - abs(dot(normalize(vViewPosition), normal)), 4.0);
float gA = clamp(diffuseColor.a + gF * 0.55, 0.0, 0.8);
outgoingLight = totalDiffuse * diffuseColor.a + totalSpecular * (1.0 + gF) + totalEmissiveRadiance * 0.36;
gl_FragColor = vec4(outgoingLight, gA);`,
    ).replace(
      '#include <colorspace_fragment>',
      // без обработки кадра (телефон) цвета складываются уже после гамма-кодирования:
      // слабое отражение выглядело бы молочно-голубым, поэтому приглушаем его
      `#include <colorspace_fragment>
#ifdef TONE_MAPPING
  gl_FragColor.rgb *= 0.35;
#endif`,
    );
  };
  return m;
}

/** Стекло окон и дверей — отдельный материал: вечером светится тёплым светом. */
export function windowGlassMat() {
  return clearGlass(mat('#cfe0e4', { roughness: 0.03, opacity: GLASS, emissive: '#000000', emissiveIntensity: 0 }), 1.3);
}

export function glassMat() {
  return clearGlass(mat('#cfe0e4', { roughness: 0.03, opacity: GLASS }), 1);
}

/** Подсвеченная копия материала для выделенного объекта. */
export function highlighted(material) {
  if (!highlightCache.has(material.uuid)) {
    const m = material.clone();
    m.emissive = new THREE.Color('#2456d6');
    m.emissiveIntensity = 0.45;
    keepDaylight(m, material);
    highlightCache.set(material.uuid, m);
  }
  return highlightCache.get(material.uuid);
}

export const edgeMaterial = new THREE.LineBasicMaterial({ color: '#2b3036', transparent: true, opacity: 0.28 });
