/**
 * Небо и отражения. Небо — купол с плавным переходом от горизонта к зениту;
 * из него же собирается карта окружения: стекло, металл и глянец отражают небо
 * и землю, а тени получают мягкую подсветку. Цвета задаёт View3D по положению солнца.
 */
import * as THREE from 'three';

const VERT = `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  // купол «на бесконечности»: всегда на дальней плоскости, его не срезает far камеры
  // (раньше купол радиусом 900 м отсекался при far = 400 и неба с ореолом не было видно)
  gl_Position.z = gl_Position.w;
}`;

const FRAG = `
uniform vec3 zenith;
uniform vec3 horizon;
uniform vec3 ground;
uniform vec3 sunDir;
uniform float sunGlow;
uniform float clouds;
uniform float deep;
varying vec3 vDir;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 5; i++) {
    v += a * vnoise(p);
    p = p * 2.03 + vec2(1.7, 9.2);
    a *= 0.5;
  }
  return v;
}

void main() {
  vec3 d = normalize(vDir);
  float h = d.y;
  // горизонт светлее, к зениту — глубже; ниже горизонта — земля
  vec3 c = h > 0.0 ? mix(horizon, zenith, pow(clamp(h, 0.0, 1.0), 0.55)) : mix(horizon, ground, clamp(-h * 6.0, 0.0, 1.0));
  // ореол вокруг солнца
  float s = max(dot(d, normalize(sunDir)), 0.0);
  c += vec3(1.0, 0.9, 0.7) * (pow(s, 64.0) * 0.6 + pow(s, 8.0) * 0.12) * sunGlow;
  // сам диск солнца: ярче белого — его подхватывает свечение обработки кадра
  c += vec3(1.0, 0.96, 0.88) * smoothstep(0.99955, 0.99985, s) * 2.5 * sunGlow * step(0.0, h);
  // редкие кучевые облака: проекция на «потолок» неба, у горизонта тают в дымке
  if (h > 0.0 && clouds > 0.0) {
    vec2 uv = d.xz / (h + 0.12) * 1.6;
    float n = fbm(uv + vec2(3.0, 1.0));
    float cover = smoothstep(0.52, 0.78, n) * smoothstep(0.0, 0.25, h) * clouds;
    // освещённая сторона светлее, низ облака — серее
    vec3 cloudCol = mix(horizon * 0.82, vec3(1.0), 0.55 + 0.45 * sunGlow);
    cloudCol += vec3(1.0, 0.92, 0.8) * pow(s, 6.0) * 0.25 * sunGlow;
    c = mix(c, cloudCol, cover * 0.85);
  }
  // с обработкой кадра небо кодируется в экранные цвета и бледнеет — возвращаем глубину к зениту
  c = mix(c, pow(max(c, vec3(0.0)), vec3(1.75)), deep * smoothstep(0.0, 0.4, h));
  gl_FragColor = vec4(c, 1.0);
}`;

export class Sky {
  constructor(renderer, scene) {
    this.renderer = renderer;
    this.scene = scene;
    this.uniforms = {
      zenith: { value: new THREE.Color('#6fa3dc') },
      horizon: { value: new THREE.Color('#dde7ee') },
      ground: { value: new THREE.Color('#b9c2ae') },
      sunDir: { value: new THREE.Vector3(0.5, 0.8, 0.3) },
      sunGlow: { value: 1 },
      clouds: { value: 1 },
      deep: { value: 0 },
    };
    // depthTest выключен: купол рисуется первым (renderOrder) на дальней плоскости
    const material = new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: VERT, fragmentShader: FRAG, side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false, toneMapped: false });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), material);
    this.dome.renderOrder = -10;
    this.dome.frustumCulled = false;
    this.dome.raycast = () => {};
    this.dome.userData.noAO = true; // небо не затеняется
    scene.add(this.dome);
    this.pmrem = null;
    this.envKey = '';
    this.envOn = true;
  }

  /** Купол всегда вокруг камеры. */
  follow(camera) {
    this.dome.position.copy(camera.position);
  }

  /**
   * @param c { zenith, horizon, ground: THREE.Color, sunDir: Vector3, day: 0…1 }
   */
  set(c) {
    this.uniforms.zenith.value.copy(c.zenith);
    this.uniforms.horizon.value.copy(c.horizon);
    this.uniforms.ground.value.copy(c.ground);
    this.uniforms.sunDir.value.copy(c.sunDir);
    this.uniforms.sunGlow.value = c.day;
    // ночью облака не видны
    this.uniforms.clouds.value = Math.max(0, Math.min(1, c.day * 1.2 - 0.1));
    this.day = c.day;
    this._env();
  }

  /** Кадр идёт через обработку (post) — небо рисуется глубже. */
  setPost(on) {
    this.uniforms.deep.value = on ? 1 : 0;
  }

  /** Включить или выключить отражения (качество графики). */
  setEnv(on) {
    this.envOn = on;
    this.envKey = '';
    this._env();
  }

  /** Карта окружения из купола: пересобирается, только когда небо заметно изменилось. */
  _env() {
    const scene = this.scene;
    if (!this.envOn) {
      if (scene.environment) {
        scene.environment.dispose?.();
        scene.environment = null;
      }
      return;
    }
    const u = this.uniforms;
    const key = [u.zenith.value.getHexString(), u.horizon.value.getHexString(), u.ground.value.getHexString(), u.sunDir.value.toArray().map((v) => v.toFixed(1)).join(',')].join('|');
    if (key === this.envKey) return;
    this.envKey = key;
    try {
      this.pmrem ||= new THREE.PMREMGenerator(this.renderer);
      const envScene = new THREE.Scene();
      const dome = new THREE.Mesh(new THREE.SphereGeometry(50, 24, 12), this.dome.material);
      envScene.add(dome);
      const deep = u.deep.value;
      u.deep.value = 0; // отражения — от неба без поправки
      const rt = this.pmrem.fromScene(envScene, 0.04);
      u.deep.value = deep;
      dome.geometry.dispose();
      scene.environment?.dispose?.();
      scene.environment = rt.texture;
      // ночью отражать нечего
      // отражения неба в стекле, металле, плитке и глянце — заметнее днём
      scene.environmentIntensity = 0.2 + 0.55 * (this.day ?? 1);
    } catch (err) {
      console.warn('Карта окружения не собралась', err);
      this.envOn = false;
    }
  }
}
