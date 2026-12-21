/**
 * Затенение в углах (ambient occlusion, GTAO): мягкая тень там, где стена встречается
 * с полом, мебель стоит на полу, в углах комнат и под карнизом. Постобработка из
 * three/addons: рендер сцены → GTAO → вывод с передачей яркости.
 * Подключается лениво и только на компьютере (Настройки → «Затенение в углах»).
 */
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

/** GTAO без неба и прозрачного: стекло и купол неба не дают затенения. */
class HouseGTAOPass extends GTAOPass {
  _overrideVisibility() {
    super._overrideVisibility();
    const cache = this._visibilityCache;
    this.scene.traverse((o) => {
      if (o.visible && o.isMesh && (o.material?.transparent || o.userData.noAO)) {
        o.visible = false;
        cache.push(o);
      }
    });
  }
}

export class AmbientOcclusion {
  constructor(renderer, scene, camera) {
    this.renderer = renderer;
    const size = renderer.getSize(new THREE.Vector2());
    this.composer = new EffectComposer(renderer);
    this.composer.setPixelRatio(renderer.getPixelRatio());
    this.composer.setSize(size.x, size.y);
    this.composer.addPass(new RenderPass(scene, camera));
    this.gtao = new HouseGTAOPass(scene, camera, size.x, size.y);
    this.gtao.output = GTAOPass.OUTPUT.Default;
    this.gtao.blendIntensity = 0.9;
    // радиус в метрах: углы комнат и стык мебели с полом, без «грязи» на больших плоскостях
    this.gtao.updateGtaoMaterial({ radius: 0.45, distanceExponent: 1.4, thickness: 1, scale: 1, samples: 16, distanceFallOff: 1, screenSpaceRadius: false });
    this.gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, radiusExponent: 1, rings: 2, samples: 16 });
    this.composer.addPass(this.gtao);
    this.composer.addPass(new OutputPass());
  }

  setSize(w, h) {
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(w, h);
  }

  render() {
    this.composer.render();
  }

  dispose() {
    this.gtao.dispose?.();
    this.composer.dispose?.();
  }
}
