/**
 * Настоящие отражения в зеркалах: ближайшие зеркала в кадре показывают комнату и самого
 * манекена. Сцена рисуется ещё раз «из-за зеркала», поэтому отражают только два самых
 * заметных; остальные, как раньше, блестят отражением неба. На телефоне и «Быстро» выключено.
 */
import * as THREE from 'three';
import { isShown } from './SceneBuilder.js';

const REACH = 9; // дальше отражение не разглядеть, м
const MAX_SIDE = 1280;
const COUNT = 2; // сколько зеркал отражает сразу

/** Зеркальная деталь мебели — по материалу (KINDS.mirror в buildItems.js). */
export const isMirror = (o) => o.isMesh && o.material?.isMeshStandardMaterial && o.material.roughness === 0.05 && o.material.metalness === 0.4;

export class Mirrors {
  constructor(view) {
    this.view = view;
    this.list = [];
    this.active = []; // { m, slot } — зеркала, которые сейчас отражают
    this._next = [];
    this.slots = [];
    this.camera = new THREE.PerspectiveCamera();
    this._ray = new THREE.Raycaster();
    this._ray.layers.enableAll();
    this._picked = 0; // когда выбирали зеркала, мс
  }

  /** Буфер отражения и материал, который его показывает. */
  _slot() {
    const matrix = new THREE.Matrix4();
    const target = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType, samples: 4 });
    const material = new THREE.ShaderMaterial({
      uniforms: { tMirror: { value: target.texture }, uvMatrix: { value: matrix } },
      vertexShader: 'uniform mat4 uvMatrix; varying vec4 vMirror;\nvoid main() { vMirror = uvMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform sampler2D tMirror;
varying vec4 vMirror;
void main() {
  // стекло чуть темнит и холодит отражение
  gl_FragColor = vec4(texture2DProj(tMirror, vMirror).rgb * vec3(0.9, 0.93, 0.92), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
      polygonOffset: true,
      polygonOffsetUnits: 1,
    });
    return { target, material, matrix };
  }

  /** После пересборки сцены: где зеркала. */
  collect(root) {
    this.list = [];
    this.active = [];
    this._next = [];
    root.updateMatrixWorld(true);
    root.traverse((o) => {
      if (!isMirror(o) || o.userData.batch) return;
      o.geometry.computeBoundingBox();
      const b = o.geometry.boundingBox;
      const w = b.max.x - b.min.x;
      const h = b.max.y - b.min.y;
      if (w * h < 0.08) return;
      const center = new THREE.Vector3((b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2, b.max.z).applyMatrix4(o.matrixWorld);
      const normal = new THREE.Vector3(0, 0, 1).transformDirection(o.matrixWorld);
      this.list.push({ mesh: o, base: o.material, center, normal, area: w * h, sphere: new THREE.Sphere(center, Math.hypot(w, h) / 2) });
    });
  }

  _pick() {
    const { view } = this;
    const cam = view.camera;
    const frustum = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    const near = [];
    for (const m of this.list) {
      const to = m.center.clone().sub(cam.position);
      const d = to.length();
      const facing = -to.dot(m.normal) / (d || 1);
      if (d > REACH || facing < 0.05 || !frustum.intersectsSphere(m.sphere) || !isShown(m.mesh)) continue;
      near.push({ m, d, dir: to.divideScalar(d || 1), score: (m.area * facing) / (d * d + 0.2) });
    }
    near.sort((a, b) => b.score - a.score);
    // зеркало соседней ванной может быть ближе, но за стеной — берём первое, которое видно
    return near.slice(0, 6).filter((n) => !this._behindWall(n)).slice(0, COUNT).map((n) => n.m);
  }

  _behindWall({ d, dir }) {
    this._ray.set(this.view.camera.position, dir);
    this._ray.far = d - 0.1;
    return this._ray.intersectObject(this.view.root, true).some((h) => {
      let ref = null;
      for (let o = h.object; o && !ref; o = o.parent) ref = o.userData.ref || null;
      return ref?.kind === 'wall' && isShown(h.object) && !h.object.material.transparent;
    });
  }

  /** Нарисовать отражение перед кадром. */
  render() {
    const { view } = this;
    if (!this.list.length || !view.root) return;
    const now = performance.now();
    if (now - this._picked > 100) {
      this._picked = now;
      this._next = this._pick();
    }
    this._assign();
    for (const { m, slot } of this.active) {
      // зеркало выделено или прозрачно — не мешаем
      if (m.mesh.material === m.base || m.mesh.material === slot.material) this._reflect(m, slot);
    }
  }

  /** Зеркало, которое уже отражает, остаётся при своём буфере: картинка не мигает. */
  _assign() {
    for (const a of this.active) if (!this._next.includes(a.m) && a.m.mesh.material === a.slot.material) a.m.mesh.material = a.m.base;
    this.active = this.active.filter((a) => this._next.includes(a.m));
    for (const m of this._next) {
      if (this.active.some((a) => a.m === m)) continue;
      let slot = this.slots.find((s) => !this.active.some((a) => a.slot === s));
      if (!slot) this.slots.push((slot = this._slot()));
      this.active.push({ m, slot });
    }
  }

  _reflect(m, { target, material, matrix }) {
    const { view } = this;
    const { renderer, scene, camera: main } = view;
    const size = renderer.getSize(new THREE.Vector2()).multiplyScalar(renderer.getPixelRatio());
    const k = Math.min(1, MAX_SIDE / Math.max(size.x, size.y));
    const w = Math.max(16, Math.round(size.x * k));
    const h = Math.max(16, Math.round(size.y * k));
    if (target.width !== w || target.height !== h) target.setSize(w, h);

    // камера за зеркалом: положение, точка взгляда и «верх» отражены в его плоскости
    const cam = this.camera;
    const mirror = (p) => p.addScaledVector(m.normal, -2 * p.clone().sub(m.center).dot(m.normal));
    const eye = main.getWorldPosition(new THREE.Vector3());
    if (eye.clone().sub(m.center).dot(m.normal) < 0.02) return;
    const look = eye.clone().add(main.getWorldDirection(new THREE.Vector3()));
    const up = new THREE.Vector3(0, 1, 0).transformDirection(main.matrixWorld);
    cam.up.copy(up).addScaledVector(m.normal, -2 * up.dot(m.normal));
    cam.position.copy(mirror(eye));
    cam.lookAt(mirror(look));
    cam.near = main.near;
    cam.far = main.far;
    cam.updateMatrixWorld();
    cam.projectionMatrix.copy(main.projectionMatrix);
    matrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    matrix.multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse).multiply(m.mesh.matrixWorld);
    // ближняя плоскость — само зеркало: стена, на которой оно висит, в отражение не попадает
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(m.normal, m.center).applyMatrix4(cam.matrixWorldInverse);
    const clip = new THREE.Vector4(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    const p = cam.projectionMatrix.elements;
    const q = new THREE.Vector4((Math.sign(clip.x) + p[8]) / p[0], (Math.sign(clip.y) + p[9]) / p[5], -1, (1 + p[10]) / p[14]);
    clip.multiplyScalar(2 / clip.dot(q));
    p[2] = clip.x;
    p[6] = clip.y;
    p[10] = clip.z + 1 - 0.003;
    p[14] = clip.w;
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();

    // в виде из глаз голова манекена спрятана — в зеркале она нужна
    const ch = view.character;
    const fp = ch.active && ch.firstPerson;
    if (fp) ch.model.setFirstPerson(false);
    // второе зеркало в этот момент показало бы само себя из прошлого кадра — пусть блестит небом
    const swapped = this.active.filter((a) => a.m.mesh.material === a.slot.material);
    for (const a of swapped) a.m.mesh.material = a.m.base;
    m.mesh.visible = false;
    const was = renderer.getRenderTarget();
    renderer.setRenderTarget(target);
    renderer.clear();
    renderer.render(scene, cam);
    renderer.setRenderTarget(was);
    m.mesh.visible = true;
    if (fp) ch.model.setFirstPerson(true);
    for (const a of swapped) a.m.mesh.material = a.slot.material;
    m.mesh.material = material;
  }

  /** Выключить: зеркала снова обычные. */
  off() {
    this._next = [];
    this._assign();
  }
}
