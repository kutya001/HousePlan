/**
 * Деревья города. Дальние — гладкие неровные кроны, по одной сетке копий на форму в каждом куске квадрата;
 * рядом с глазом — настоящие: ветви и карточки листвы, один общий набор на весь город. Каждое дерево плавно
 * переходит из одного вида в другое по расстоянию до глаза, поэтому подмены не видно. Породы — geometry/cityFlora.js,
 * формы — treeModels.js.
 */
import * as THREE from 'three';
import { SPECIES, VARIANTS, cityFlora } from '../../geometry/cityFlora.js';
import { LEAF_NORMAL } from '../leaves.js';
import { SAMPLE_H, farTree, leafSheet, nearTree } from './treeModels.js';

/** reach — до скольких метров дерево настоящее, near — сколько таких самое большее, limit — деревьев на кусок 500 м. */
const LEVELS = {
  low: { reach: 0, near: 0, limit: 150 },
  coarse: { reach: 0, near: 0, limit: 400 },
  medium: { reach: 130, near: 230, limit: 900 },
  high: { reach: 170, near: 420, limit: 900 },
};
const FADE = 0.84; // с этой доли дальности дерево начинает меняться
const STEP = 8; // м: глаз сдвинулся на столько — набор ближних собираем заново
const CALM = 15000; // мс: столько после последнего движения взгляда листва ещё качается, потом экран отдыхает
const HEAVY = 45; // мс на кадр: такому компьютеру рисовать ветер стоя на месте незачем

/** Доля перехода дерева vFar: 0 — рядом, 1 — далеко. Сначала проступает дальняя крона, потом по одной исчезают карточки. */
const VERTEX_HEAD = `
attribute float leaf;
uniform vec4 uEye;
varying float vFar;
`;
const FAR_OF = `
vec3 treeAt = instanceMatrix[3].xyz;
vFar = uEye.w > 0.0 ? smoothstep(uEye.w * ${FADE}, uEye.w, distance(treeAt, uEye.xyz)) : 1.0;
`;
const GONE = 'vFar >= (leaf > 0.1 ? leaf : 1.0)';
/** Оттенок дерева берёт только листва, кора — своего цвета. */
const tint = (k) =>
  THREE.ShaderChunk.color_vertex.replace(
    'vColor.rgb *= instanceColor.rgb;',
    `vColor.rgb *= mix(vec3(1.0), instanceColor.rgb * ${k.toFixed(2)}, step(0.1, leaf));`,
  );
const BRIGHT = { near: 2.1, far: 1.12 }; // рисунок листьев темнее гладкой кроны: выравниваем

export class CityTrees {
  /**
   * @param group — куда класть ближние деревья
   * @param standAt(x, y) — высота, на которой стоит дерево
   */
  constructor(group, standAt, quality) {
    this.group = group;
    this.standAt = standAt;
    this.level = LEVELS[quality] || LEVELS.medium;
    this.eye = { value: new THREE.Vector4() };
    this.wind = { value: new THREE.Vector2() }; // время и сила
    this.parts = new Map(); // кусок квадрата → { list, meshes, sets }
    this.pools = new Map(); // порода и форма → копии ближних
    this.far = {};
    this.near = 0;
    this._still = 0;
    this._at = null;
    this._farMat = this._material(false);
    this._farShade = this._shade(false);
    if (this.level.near) {
      this._nearMat = this._material(true);
      this._nearShade = this._shade(true);
    }
  }

  get limit() {
    return this.level.limit;
  }

  _material(near) {
    const map = near ? leafSheet() : null;
    const m = new THREE.MeshStandardMaterial({
      map,
      vertexColors: true,
      roughness: 0.9,
      side: near ? THREE.DoubleSide : THREE.FrontSide,
      alphaTest: map ? 0.4 : 0,
      envMapIntensity: near ? 0.6 : 0.8,
    });
    m.shadowSide = THREE.DoubleSide;
    m.customProgramCacheKey = () => (near ? 'city-tree-near' : `city-tree-far-${this.level.near ? 1 : 0}`);
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { uEye: this.eye, uWind: this.wind });
      s.vertexShader = `${VERTEX_HEAD}uniform vec2 uWind;\nvarying vec3 vTree;\n${s.vertexShader}`
        .replace('#include <color_vertex>', tint(BRIGHT[near ? 'near' : 'far']))
        .replace('#include <begin_vertex>', `#include <begin_vertex>\n${FAR_OF}${near ? SWAY : ''}`)
        .replace(
          '#include <project_vertex>',
          `#include <project_vertex>\nvTree = (instanceMatrix * vec4(transformed, 1.0)).xyz;\nif (${near ? GONE : 'vFar <= 0.0'}) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);`,
        );
      s.fragmentShader = `varying float vFar;\nvarying vec3 vTree;\n${NOISE}${s.fragmentShader}`;
      if (near) {
        s.fragmentShader = s.fragmentShader
          .replace('#include <map_fragment>', `#include <map_fragment>\n${KEEP}`)
          .replace('#include <normal_fragment_begin>', LEAF_NORMAL);
      } else {
        s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>\n${RAGGED}`);
      }
    };
    return m;
  }

  /** Материал тени: дальняя крона не бросает её там, где стоит настоящее дерево. */
  _shade(near) {
    const m = new THREE.MeshDepthMaterial({ map: near ? leafSheet() : null, alphaTest: near && leafSheet() ? 0.4 : 0, side: THREE.DoubleSide });
    m.customProgramCacheKey = () => (near ? 'city-tree-shade-near' : 'city-tree-shade-far');
    m.onBeforeCompile = (s) => {
      s.uniforms.uEye = this.eye;
      s.vertexShader = `${VERTEX_HEAD}${s.vertexShader}`
        .replace('#include <begin_vertex>', `#include <begin_vertex>\n${FAR_OF}`)
        .replace('#include <project_vertex>', `#include <project_vertex>\nif (${near ? 'vFar >= 0.6' : 'vFar < 0.6'}) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);`);
    };
    return m;
  }

  /** Посадить деревья куска: дальние формы сразу, ближние — при следующем кадре. @returns сетки куска */
  plant(q, places, areas) {
    const steps = this.plantSteps(q, places, areas);
    for (;;) {
      const s = steps.next();
      if (s.done) return s.value;
    }
  }

  /** То же понемногу: деревьев на кусок сотни, одним шагом картинка дёргалась бы. */
  *plantSteps(q, places, areas) {
    this.drop(q);
    const list = cityFlora(places, areas);
    yield;
    let n = 0;
    const by = new Map();
    const at = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    const turn = new THREE.Quaternion();
    const c = new THREE.Color();
    for (const p of list) {
      const s = SPECIES[p.kind];
      p.z = this.standAt(p.x, p.y);
      turn.setFromAxisAngle(up, (p.turn * Math.PI) / 180);
      p.farAt = new THREE.Matrix4().compose(at.set(p.x, p.z, p.y), turn, new THREE.Vector3(p.r, p.h, p.r));
      const H = SAMPLE_H[p.kind];
      p.nearAt = new THREE.Matrix4().compose(at, turn, new THREE.Vector3(p.r / (H * s.wide), p.h / H, p.r / (H * s.wide)));
      // у соседей — свой оттенок: теплее или холоднее, темнее или светлее
      p.color = c
        .set(s.color)
        .offsetHSL((p.tone - 0.5) * 0.035, (p.shade - 0.5) * 0.12, (p.shade - 0.5) * 0.07)
        .clone();
      if (!by.has(s.far)) by.set(s.far, []);
      by.get(s.far).push(p);
      if (++n % 60 === 0) yield;
    }
    const meshes = [];
    for (const [shape, set] of by) {
      this.far[shape] ||= farTree(shape);
      const m = new THREE.InstancedMesh(this.far[shape], this._farMat, set.length);
      set.forEach((p, i) => {
        m.setMatrixAt(i, p.farAt);
        m.setColorAt(i, p.color);
      });
      m.customDepthMaterial = this._farShade;
      m.castShadow = true;
      m.receiveShadow = true;
      m.computeBoundingSphere();
      m.raycast = () => {}; // клик — по зданию за деревом
      meshes.push(m);
      yield;
    }
    this.parts.set(q, { list, meshes, sets: [...by.values()] });
    this._at = null;
    return meshes;
  }

  /** Под кусок c легли дороги: деревья на тротуаре поднять. */
  settle(c) {
    for (const [q, { meshes, sets }] of this.parts) {
      if (c.x >= q.x + q.size || c.y >= q.y + q.size || c.x + c.size <= q.x || c.y + c.size <= q.y) continue;
      sets.forEach((set, n) => {
        set.forEach((p, i) => {
          if (p.x < c.x || p.y < c.y || p.x >= c.x + c.size || p.y >= c.y + c.size) return;
          p.z = this.standAt(p.x, p.y);
          p.farAt.elements[13] = p.nearAt.elements[13] = p.z;
          meshes[n].setMatrixAt(i, p.farAt);
        });
        meshes[n].instanceMatrix.needsUpdate = true;
      });
      this._at = null;
    }
  }

  drop(q) {
    const now = this.parts.get(q);
    if (!now) return;
    for (const m of now.meshes) m.dispose(); // форма общая — остаётся
    this.parts.delete(q);
    this._at = null;
  }

  /** Кто сейчас рядом с глазом: ближайшие, не больше предела; дальность — по последнему из них. */
  _gather(eye) {
    this._at = eye.clone();
    const { reach, near } = this.level;
    const r = reach + STEP + 2;
    const found = [];
    for (const [q, { list }] of this.parts) {
      if (eye.x < q.x - r || eye.z < q.y - r || eye.x > q.x + q.size + r || eye.z > q.y + q.size + r) continue;
      for (const p of list) {
        const d = Math.hypot(p.x - eye.x, p.z - eye.y, p.y - eye.z);
        if (d < r) found.push({ p, d });
      }
    }
    found.sort((a, b) => a.d - b.d);
    this.eye.value.w = Math.max(1, Math.min(reach, found.length > near ? found[near].d - STEP - 2 : reach));
    found.length = Math.min(found.length, near);
    const by = new Map();
    for (const { p } of found) {
      const key = `${p.kind}${p.form}`;
      if (!by.has(key)) by.set(key, []);
      by.get(key).push(p);
    }
    for (const [key, m] of this.pools) if (!by.has(key)) m.count = 0;
    for (const [key, set] of by) {
      const m = this._pool(key, set[0], set.length);
      m.count = set.length;
      set.forEach((p, i) => {
        m.setMatrixAt(i, p.nearAt);
        m.setColorAt(i, p.color);
      });
      m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = true;
    }
    for (const m of this.pools.values()) m.visible = m.count > 0;
    this.near = found.length;
  }

  _pool(key, p, n) {
    const old = this.pools.get(key);
    if (old && old.instanceMatrix.count >= n) return old;
    const m = new THREE.InstancedMesh(old?.geometry || nearTree(p.kind, p.form), this._nearMat, Math.min(this.level.near, Math.ceil(n * 1.5) + 4));
    if (old) {
      this.group.remove(old);
      old.dispose();
    }
    m.setColorAt(0, p.color);
    m.customDepthMaterial = this._nearShade;
    m.castShadow = m.receiveShadow = true;
    m.frustumCulled = false; // набор всегда вокруг глаза
    m.raycast = () => {};
    this.pools.set(key, m);
    this.group.add(m);
    return m;
  }

  /**
   * Кадр: набор ближних деревьев — за глазом, листва качается.
   * @returns {{ gathered: boolean, sway: boolean }} gathered — набор новый (нужна новая тень), sway — рисовать и следующий кадр
   */
  update(eye, now) {
    const quiet = { gathered: false, sway: false };
    if (!this.level.near) return quiet;
    const ms = now - (this._now ?? now);
    this._now = now;
    if (!this._seen || this._seen.distanceToSquared(eye) > 1e-6) {
      this._seen = (this._seen || new THREE.Vector3()).copy(eye);
      this._still = now;
    }
    this._pace = (this._pace || 16) * 0.9 + Math.min(200, ms) * 0.1;
    const gathered = !this._at || this._at.distanceTo(eye) > STEP;
    if (gathered) this._gather(eye);
    this.eye.value.set(eye.x, eye.y, eye.z, this.eye.value.w);
    const left = CALM - (now - this._still);
    const sway = this.near > 0 && left > 0 && (now === this._still || this._pace < HEAVY);
    if (sway) {
      this.wind.value.x += Math.min(0.1, ms / 1000);
      this.wind.value.y = Math.min(1, left / 3000); // затихает плавно
    }
    return { gathered, sway };
  }

  /** Сколько ближних деревьев и треугольников листвы — для проверок. */
  stats() {
    const tris = (m) => (m.geometry.attributes.position.count / 3) * m.count;
    const near = [...this.pools.values()].filter((m) => m.count);
    const far = [...this.parts.values()].flatMap((p) => p.meshes);
    return {
      near: this.near,
      reach: this.eye.value.w,
      nearCalls: near.length,
      nearTris: near.reduce((n, m) => n + tris(m), 0),
      farCalls: far.length,
      farTris: far.reduce((n, m) => n + tris(m), 0),
    };
  }

  dispose() {
    for (const q of [...this.parts.keys()]) this.drop(q);
    for (const m of this.pools.values()) {
      this.group.remove(m);
      m.geometry.dispose();
      m.dispose();
    }
    this.pools.clear();
    for (const g of Object.values(this.far)) g.dispose();
    this.far = {};
    for (const m of [this._farMat, this._farShade, this._nearMat, this._nearShade]) m?.dispose();
    leafSheet()?.dispose(); // рисунок общий; следующий город загрузит его себе снова
  }
}

/** Всего форм ближних деревьев — столько самое большее вызовов отрисовки. */
export const TREE_FORMS = Object.keys(SPECIES).length * VARIANTS;

/** Ветер: всё дерево чуть клонится, веточки дрожат каждая по-своему. */
const SWAY = `
float gust = sin(uWind.x * 0.9 + dot(treeAt.xz, vec2(0.045, 0.031))) + 0.5 * sin(uWind.x * 2.1 + treeAt.x * 0.2);
float tall = max(0.0, position.y);
transformed.xz += vec2(0.8, 0.6) * gust * tall * tall * 0.0009 * uWind.y;
float twig = dot(floor(position * 0.9), vec3(1.7, 2.3, 1.1));
transformed += leaf * uWind.y * 0.035 * vec3(sin(uWind.x * 3.1 + twig), sin(uWind.x * 4.3 + twig * 1.3), cos(uWind.x * 3.7 + twig * 0.7));
`;

const NOISE = `
float treeHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float treeNoise(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(treeHash(i), treeHash(i + vec3(1,0,0)), f.x), mix(treeHash(i + vec3(0,1,0)), treeHash(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(treeHash(i + vec3(0,0,1)), treeHash(i + vec3(1,0,1)), f.x), mix(treeHash(i + vec3(0,1,1)), treeHash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
`;

/** Вдали мелкие просветы сливаются и крона редеет — добавляем плотности по тому, насколько мелко видна карточка. */
const KEEP = `
#ifdef USE_MAP
vec2 texel = fwidth(vMapUv) * vec2(2048.0, 1024.0);
diffuseColor.a *= 1.0 + clamp(log2(max(texel.x, texel.y)), 0.0, 5.0) * 0.22;
#endif
`;

/** Дальняя крона: пятна света и тени вместо гладкой заливки, рваный край. */
const RAGGED = `
float clump = treeNoise(vTree * 0.8);
float fine = treeNoise(vTree * 2.2);
if (vFar < 1.0 && vFar * 2.0 <= clump * 0.5 + fine * 0.5) discard;
float crisp = 1.0 - smoothstep(200.0, 900.0, length(vViewPosition));
diffuseColor.rgb *= 1.0 + (clump * 0.7 + fine * 0.5 - 0.6) * mix(0.35, 0.75, crisp);
float rim = abs(dot(normalize(vNormal), normalize(vViewPosition)));
if (vColor.g > 0.0 && rim < (fine * 0.6 + clump * 0.4 - 0.2) * 0.95 * crisp) discard;
`;
