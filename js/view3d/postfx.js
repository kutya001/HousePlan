/**
 * Обработка кадра (постобработка из three/addons), только на компьютере и не на графике «Быстро»:
 *  - затенение в углах (GTAO): мягкая тень в стыках стен и пола, под мебелью, под карнизом;
 *  - мягкое свечение ярких мест (bloom): блики солнца на стекле и металле, лампы вечером;
 *  - цветокоррекция: чуть контрастнее и сочнее, лёгкая виньетка по краям кадра.
 * Сцена рисуется в буфер с многовыборочным сглаживанием (MSAA) — края остаются ровными,
 * как и без обработки. Модуль грузится лениво.
 */
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

/** Порог свечения днём и ночью (линейная яркость до сведения тонов). */
export const BLOOM_DAY = 2.4;
const BLOOM_NIGHT = 0.6;

/**
 * GTAO без неба, гор, травы и прозрачного: стекло и окружение не дают затенения. Листва и сетка
 * (рисунок с дырками, alphaTest) — тоже без него: здесь они сплошные прямоугольники, и вокруг
 * комнатных растений на стене светились белые «осколки».
 */
class HouseGTAOPass extends GTAOPass {
  /** Тень в углах мягкая: считать её в каждой точке экрана ни к чему, а стоит она трети кадра. */
  setSize(w, h) {
    const k = this.detail ?? 1;
    super.setSize(Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k)));
  }

  _overrideVisibility() {
    super._overrideVisibility();
    const cache = this._visibilityCache;
    this.scene.traverse((o) => {
      if (o.visible && o.isMesh && (o.material?.transparent || o.material?.alphaTest > 0 || o.userData.noAO)) {
        o.visible = false;
        cache.push(o);
      }
    });
  }
}

/** Цветокоррекция в готовом (sRGB) кадре: насыщенность, контраст, тёплый сдвиг, виньетка. */
export const GradeShader = {
  name: 'HouseGradeShader',
  uniforms: {
    tDiffuse: { value: null },
    saturation: { value: 1.03 },
    contrast: { value: 1.05 },
    warmth: { value: 0.012 },
    vignette: { value: 0.1 },
  },
  vertexShader: /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
  fragmentShader: /* glsl */ `
uniform sampler2D tDiffuse;
uniform float saturation;
uniform float contrast;
uniform float warmth;
uniform float vignette;
varying vec2 vUv;
void main() {
  vec4 src = texture2D(tDiffuse, vUv);
  vec3 c = src.rgb;
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  // сочнее приглушённые цвета, а уже яркие почти не трогаем (vibrance)
  float sat = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b));
  c = mix(vec3(l), c, 1.0 + (saturation - 1.0) * (1.0 - sat));
  c = clamp((c - 0.5) * contrast + 0.5, 0.0, 1.0);
  c *= vec3(1.0 + warmth, 1.0, 1.0 - warmth);
  vec2 d = (vUv - 0.5) * vec2(1.15, 1.0);
  c *= mix(1.0 - vignette, 1.0, 1.0 - smoothstep(0.28, 0.82, length(d)));
  gl_FragColor = vec4(c, src.a);
}`,
};

export class PostFX {
  /**
   * @param opts { ao, fx } — затенение и «киношная» обработка; detail — доля точек для затенения
   */
  constructor(renderer, scene, camera, opts = {}) {
    this.renderer = renderer;
    const size = renderer.getSize(new THREE.Vector2());
    const dpr = renderer.getPixelRatio();
    // HalfFloat — яркость выше 1 доживает до свечения; samples — сглаживание краёв (WebGL2)
    const target = new THREE.WebGLRenderTarget(size.x * dpr, size.y * dpr, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(renderer, target);
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(size.x, size.y);
    this.composer.addPass(new RenderPass(scene, camera));
    this.opts = { ao: !!opts.ao, fx: !!opts.fx };
    if (this.opts.ao) {
      this.gtao = new HouseGTAOPass(scene, camera, size.x, size.y);
      this.gtao.detail = opts.detail ?? 1;
      this.gtao.output = GTAOPass.OUTPUT.Default;
      this.gtao.blendIntensity = 0.75;
      // радиус в метрах: углы комнат и стык мебели с полом, без «грязи» на больших плоскостях
      this.gtao.updateGtaoMaterial({ radius: 0.45, distanceExponent: 1.4, thickness: 1, scale: 1, samples: 16, distanceFallOff: 1, screenSpaceRadius: false });
      this.gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, radiusExponent: 1, rings: 2, samples: 16 });
      this.composer.addPass(this.gtao);
    }
    if (this.opts.fx) {
      // свечение только у по-настоящему ярких мест: блики и диск солнца. Яркость считается до
      // сведения тонов, белая стена на солнце там ≈ 1,5 — порог ниже заливал дом белой дымкой
      this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), 0.16, 0.45, BLOOM_DAY);
      this.composer.addPass(this.bloom);
    }
    this.composer.addPass(new OutputPass());
    if (this.opts.fx) {
      this.grade = new ShaderPass(GradeShader);
      this.composer.addPass(this.grade);
    }
  }

  /** Вечером лампы и окна светятся заметнее, а солнце уже не слепит. */
  setNight(night) {
    if (!this.bloom) return;
    this.bloom.strength = 0.16 + 0.3 * night;
    this.bloom.threshold = BLOOM_DAY + (BLOOM_NIGHT - BLOOM_DAY) * night;
  }

  /** Буфер, в который рисуется сцена. */
  get target() {
    return this.composer.renderTarget1;
  }

  setSize(w, h) {
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(w, h);
  }

  render() {
    this.composer.render();
  }

  dispose() {
    this.gtao?.dispose?.();
    this.bloom?.dispose?.();
    this.grade?.dispose?.();
    this.composer.renderTarget1?.dispose?.();
    this.composer.renderTarget2?.dispose?.();
    this.composer.dispose?.();
  }
}
