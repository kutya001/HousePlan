/**
 * Рулетка в 3D: две точки кликом — расстояние по прямой, по горизонтали и по высоте.
 * Точка прилипает к углу ближайшей грани. Работает в обзоре и в прогулке.
 */
import * as THREE from 'three';
import { h, icon } from '../ui/dom.js';

/** Прилипание к углу, точек экрана. */
const SNAP_PX = 14;
const MAX = 12;
const fmt = (v) => `${v.toFixed(2).replace('.', ',')} м`;

/** Расстояния между точками. */
export function measure(a, b) {
  const flat = Math.hypot(b.x - a.x, b.z - a.z);
  const rise = Math.abs(b.y - a.y);
  return { total: Math.hypot(flat, rise), flat, rise };
}

/** Подпись: у горизонтали и вертикали — одно число, у наклонной — ещё и разложение. */
export function measureText(a, b) {
  const m = measure(a, b);
  if (m.flat < 0.01 || m.rise < 0.01) return fmt(m.total);
  return `${fmt(m.total)} (вдоль ${fmt(m.flat)}, вверх ${fmt(m.rise)})`;
}

export class Ruler3D {
  constructor(app, view) {
    this.app = app;
    this.view = view;
    this.active = false;
    this.list = []; // { a, b, line, label }
    this.from = null;
    this.group = new THREE.Group();
    this.group.name = 'ruler';
    this.group.renderOrder = 999;
    view.scene.add(this.group);
    this.box = h('div', { class: 'ruler3d', 'aria-live': 'polite' });
    this.bar = h(
      'div',
      { class: 'ruler3d-bar', hidden: true },
      (this.hint = h('span', {})),
      h('button', { class: 'btn btn-small', onclick: () => this.clear() }, 'Стереть'),
      h('button', { class: 'btn btn-small btn-primary', onclick: () => this.toggle(false) }, icon('check', 16), 'Готово'),
    );
    view.container.append(this.box, this.bar);
    this.lineMat = new THREE.LineBasicMaterial({ color: '#e2571e', depthTest: false, transparent: true });
    this.dotMat = new THREE.MeshBasicMaterial({ color: '#e2571e', depthTest: false, transparent: true });
    this.dotGeo = new THREE.SphereGeometry(1, 12, 8);
    view.renderer.domElement.addEventListener('pointermove', (e) => {
      if (this.active && this.from && e.pointerType !== 'touch') this._hover = e;
    });
  }

  toggle(on = !this.active) {
    if (on === this.active) return;
    this.active = on;
    this.clear();
    this.bar.hidden = !on;
    this.app.bus.emit('ruler:changed', { active: on });
    this.view._forceDraw = true;
  }

  clear() {
    for (const m of this.list) this._drop(m);
    this.list = [];
    this._drop(this.live);
    this.live = null;
    this.from = null;
    this._hover = null;
    if (this.first) this.group.remove(this.first);
    this.first = null;
    this.view._forceDraw = true;
    this._say();
  }

  _say() {
    this.hint.textContent = this.from ? 'Вторая точка' : 'Первая точка';
  }

  _drop(m) {
    if (!m) return;
    this.group.remove(m.line, ...m.dots);
    m.line.geometry.dispose();
    m.label.remove();
  }

  /** Клик: первая точка, вторая точка, дальше — новое измерение. */
  click(ev) {
    const p = this.pointAt(ev);
    if (!p) return;
    if (!this.from) {
      this.from = p;
      this.first = this._dot(p);
      this._say();
      return;
    }
    const m = this._line(this.from, p);
    this.list.push(m);
    if (this.list.length > MAX) this._drop(this.list.shift());
    this._drop(this.live);
    this.live = null;
    this.group.remove(this.first);
    this.first = null;
    this.from = null;
    this._hover = null;
    this._say();
  }

  pointAt(ev) {
    const hit = this.view.pickHit(ev);
    if (!hit) return null;
    return this._corner(hit, ev) || hit.point.clone();
  }

  /** Угол грани под указателем, если он близко на экране. */
  _corner(hit, ev) {
    if (!hit.face) return null;
    const pos = hit.object.geometry.attributes.position;
    const rect = this.view.renderer.domElement.getBoundingClientRect();
    let best = null;
    let bestD = SNAP_PX;
    for (const i of [hit.face.a, hit.face.b, hit.face.c]) {
      const v = new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(hit.object.matrixWorld);
      const s = v.clone().project(this.view.camera);
      const d = Math.hypot(((s.x + 1) / 2) * rect.width + rect.left - ev.clientX, ((1 - s.y) / 2) * rect.height + rect.top - ev.clientY);
      if (d < bestD) {
        bestD = d;
        best = v;
      }
    }
    return best;
  }

  _dot(p) {
    const m = new THREE.Mesh(this.dotGeo, this.dotMat);
    m.position.copy(p);
    m.renderOrder = 999;
    this.group.add(m);
    this.view._forceDraw = true;
    return m;
  }

  _line(a, b) {
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([a, b]), this.lineMat);
    line.renderOrder = 999;
    line.frustumCulled = false;
    this.group.add(line);
    const label = h('div', { class: 'ruler3d-label' }, measureText(a, b));
    this.box.append(label);
    this.view._forceDraw = true;
    return { a, b, line, dots: [this._dot(a), this._dot(b)], label };
  }

  /** Каждый кадр: линия за указателем, точки одного размера на экране, подписи над серединой. */
  tick() {
    if (!this.active) return;
    if (this._hover) {
      const p = this.from && this.pointAt(this._hover);
      this._hover = null;
      if (p) {
        this._drop(this.live);
        this.live = this._line(this.from, p);
      }
    }
    const cam = this.view.camera;
    const rect = this.view.container.getBoundingClientRect();
    const k = Math.tan((cam.fov * Math.PI) / 360) * 0.011;
    for (const o of this.group.children) if (o.isMesh) o.scale.setScalar(Math.max(0.004, o.position.distanceTo(cam.position) * k));
    for (const m of this.live ? [...this.list, this.live] : this.list) {
      const s = m.a.clone().add(m.b).multiplyScalar(0.5).project(cam);
      const off = s.z > 1 || Math.abs(s.x) > 1.1 || Math.abs(s.y) > 1.1;
      m.label.hidden = off;
      if (!off) m.label.style.transform = `translate(${(((s.x + 1) / 2) * rect.width).toFixed(1)}px, ${(((1 - s.y) / 2) * rect.height).toFixed(1)}px) translate(-50%, -140%)`;
    }
  }
}
