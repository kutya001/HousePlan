/**
 * Подготовка программ видеокарты заранее. Первый показ нового вида материала (стена стала
 * прозрачной в прогулке, предмет подсветился) заставляет видеокарту собрать для него программу,
 * и картинка замирает на 0,1–0,2 с. Здесь это делается в фоне, пока человек осматривается.
 */
import * as THREE from 'three';
import { highlighted } from './materials.js';
import { faded, SEE_THROUGH } from './character/FollowCamera.js';
import { mannequinMaterials } from './character/Mannequin.js';

const CHUNK = 24; // сколько материалов готовить за один заход

/**
 * Приготовить материалы части сцены по нескольку за кадр и дождаться их. wait — что отдавать, пока ждём видеокарту.
 */
export function* prepareMaterials(renderer, root, camera, scene, wait) {
  const seen = new Map();
  root.traverse((o) => {
    if (o.material && !Array.isArray(o.material) && o.layers.test(camera.layers)) seen.set(`${o.material.uuid}|${!!o.isInstancedMesh}|${!!o.instanceColor}`, o);
  });
  let left = 0;
  const list = [...seen.values()];
  while (list.length) {
    const group = new THREE.Group();
    group.children = list.splice(0, 3); // сетки остаются на своём месте, у них только спрашивают материалы
    left++;
    renderer.compileAsync(group, camera, scene).catch(() => {}).finally(() => left--);
    yield;
  }
  const end = performance.now() + 4000; // видеокарта молчит — показываем как есть
  while (left && performance.now() < end) yield wait;
}

export class WarmUp {
  constructor(view) {
    this.view = view;
    this.done = new WeakSet();
    this.timer = null;
  }

  /** После сборки сцены: чуть погодя, когда человек не ждёт отклика на правку. */
  schedule(ms = 500) {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this._run(), ms);
  }

  _collect() {
    const { view } = this;
    const jobs = [];
    const want = (geometry, material) => {
      if (this.done.has(material)) return;
      this.done.add(material);
      jobs.push(new THREE.Mesh(geometry, material));
    };
    for (const [key, meshes] of view.refMeshes) {
      const kind = key.slice(0, key.indexOf(':'));
      for (const m of meshes) {
        const base = m.userData.baseMaterial;
        if (!base || Array.isArray(base) || base.userData.xray) continue;
        // сама деталь (вынутая из общей сетки), подсвеченная и прозрачная
        want(m.geometry, base);
        want(m.geometry, highlighted(base));
        if (SEE_THROUGH.has(kind) && !base.transparent) want(m.geometry, faded(base));
      }
    }
    const ball = new THREE.SphereGeometry(0.1, 8, 6);
    for (const m of mannequinMaterials) want(ball, m);
    return jobs;
  }

  _run() {
    const { view } = this;
    if (!view.visible || !view.root) return;
    this.jobs = this._collect();
    this._step();
  }

  /** Небольшими порциями: сама подготовка тоже не должна быть заметна. */
  _step() {
    const { view } = this;
    const { renderer } = view;
    const part = this.jobs.splice(0, CHUNK);
    if (!part.length || !view.visible) return;
    const group = new THREE.Group();
    group.add(...part);
    // программа зависит от того, куда рисуем: в буфер обработки кадра или сразу на экран
    const was = renderer.getRenderTarget();
    renderer.setRenderTarget(view.post?.target || null);
    renderer.compileAsync(group, view.camera, view.scene).catch(() => {});
    renderer.setRenderTarget(was);
    this.timer = setTimeout(() => this._step(), 60);
  }
}
