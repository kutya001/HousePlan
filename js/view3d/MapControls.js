/**
 * Камера 3D-вида — как на карте 2ГИС: левой кнопкой тащат землю (она держится под курсором), правой или средней —
 * вращают и наклоняют, колесо плавно приближает то, на что показывает курсор. Пальцем — тащить, двумя — ближе,
 * повернуть, наклонить. Стрелки, + и − — с клавиатуры. Общая для дома и города.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const WHEEL = 0.0016; // щелчок колеса (100) — примерно на шестую часть ближе или дальше
const FLAT = -0.15; // луч ближе к горизонту земли не достаёт: тащим по-старому, на расстоянии центра
const LOW = 1.25; // рад от вертикали: сбоку от дома тащим вдоль экрана — так добираются до верхних этажей
const EASE = 0.22; // доля оставшегося приближения за кадр
const KEYS = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right', KeyQ: 'turnLeft', KeyE: 'turnRight', Equal: 'in', NumpadAdd: 'in', Minus: 'out', NumpadSubtract: 'out' };

const turnBy = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

export class MapControls extends OrbitControls {
  /**
   * @param grabAt(clientX, clientY) → точка того, за что взялись, или null
   * @param facade — у низкой камеры тащить вверх и вниз вдоль фасада, а не по земле
   */
  constructor(camera, element, { grabAt = null, facade = false } = {}) {
    super(camera, element);
    this.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.ROTATE, RIGHT: THREE.MOUSE.ROTATE };
    this.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_ROTATE };
    this.enableDamping = true;
    this.dampingFactor = 0.25; // земля идёт за рукой, а не догоняет её
    this.rotateSpeed = 0.55;
    this.facade = this.screenSpacePanning = facade;
    this.grabAt = grabAt;
    this.held = new Set();
    this.wheel = { left: 0, x: 0, y: 0, at: null };
    this.flight = null;
    this.ready = true; // OrbitControls зовёт update() ещё из своего конструктора
    this.addEventListener('start', () => {
      this.flight = null;
      const { mouse } = this;
      this.mouse = '';
      if (mouse) element.style.cursor = mouse;
    });
    this.addEventListener('end', () => (element.style.cursor = ''));
  }

  /** Остановиться: камеру сейчас переставят. */
  halt() {
    this.flight = null;
    this.wheel.left = 0;
    this.held.clear();
    this._panOffset.set(0, 0, 0);
    this._sphericalDelta.set(0, 0, 0);
  }

  /** Плавно перейти к виду: { target, theta, phi, dist } — что не названо, остаётся. */
  glide({ target = this.target, theta = this.getAzimuthalAngle(), phi = this.getPolarAngle(), dist = this.getDistance() }, ms = 420) {
    this.halt();
    this.flight = {
      from: { target: this.target.clone(), theta: this.getAzimuthalAngle(), phi: this.getPolarAngle(), dist: this.getDistance() },
      to: { target: target.clone(), theta, phi, dist: Math.max(this.minDistance, Math.min(this.maxDistance, dist)) },
      at: performance.now(),
      ms,
    };
  }

  /** Ближе (k < 1) или дальше от центра экрана — кнопками. */
  zoomBy(k) {
    this.glide({ dist: (this.flight?.to.dist ?? this.getDistance()) * k }, 260);
  }

  /** Клавиша камеры. letters — можно ли занимать буквы. @returns {boolean} наша ли она */
  keyDown(ev, { letters = false } = {}) {
    if (!this.enabled || ev.ctrlKey || ev.metaKey || ev.altKey) return false;
    if (!KEYS[ev.code] || (!letters && ev.code.startsWith('Key'))) return false;
    this.held.add(ev.code);
    this.fast = ev.shiftKey;
    this.flight = null;
    return true;
  }

  keyUp(ev) {
    this.held.delete(ev.code);
    if (ev.key === 'Shift') this.fast = false;
  }

  update(delta = null) {
    if (this.ready) {
      const now = performance.now();
      const dt = Math.min(0.05, (now - (this._keyAt ?? now)) / 1000);
      this._keyAt = now;
      if (this.enabled) {
        this._fly(now);
        this._keys(dt);
        this._wheelStep();
      }
    }
    return super.update(delta);
  }

  _fly(now) {
    const f = this.flight;
    if (!f) return;
    const t = Math.min(1, (now - f.at) / f.ms);
    const k = 1 - (1 - t) ** 3;
    const { from, to } = f;
    this.target.lerpVectors(from.target, to.target, k);
    const dist = from.dist * (to.dist / from.dist) ** k;
    this.object.position
      .setFromSphericalCoords(dist, from.phi + (to.phi - from.phi) * k, from.theta + turnBy(from.theta, to.theta) * k)
      .add(this.target);
    if (t === 1) this.flight = null;
  }

  _keys(dt) {
    if (!this.held.size) return;
    const on = (what) => [...this.held].some((c) => KEYS[c] === what);
    const side = on('right') - on('left');
    const ahead = on('up') - on('down');
    const step = this.getDistance() * (this.fast ? 2.4 : 0.9) * dt;
    const a = this.getAzimuthalAngle();
    const move = new THREE.Vector3(Math.cos(a) * side - Math.sin(a) * ahead, 0, -Math.sin(a) * side - Math.cos(a) * ahead).multiplyScalar(step);
    this.target.add(move);
    this.object.position.add(move);
    const turn = on('turnRight') - on('turnLeft');
    if (turn) this._rotateLeft(turn * 1.6 * dt);
    const zoom = on('out') - on('in');
    if (zoom) this._zoomAt(null, Math.exp(zoom * 1.6 * dt));
  }

  /** Колесо копит путь, а кадры проходят его понемногу — без рывков. */
  _handleMouseWheel(event) {
    const w = this.wheel;
    const { clientX: x, clientY: y } = event;
    if (!w.left || Math.hypot(x - w.x, y - w.y) > 3) Object.assign(w, { x, y, at: this._anchor(x, y) });
    w.left = Math.max(-1.5, Math.min(1.5, w.left + Math.max(-0.5, Math.min(0.5, event.deltaY * WHEEL * this.zoomSpeed))));
  }

  _wheelStep() {
    const w = this.wheel;
    if (!w.left) return;
    const part = Math.abs(w.left) < 0.003 ? w.left : w.left * EASE;
    w.left -= part;
    this._zoomAt(w.at, Math.exp(part));
  }

  /** Точка, к которой приближаемся: то, что под курсором; на небе — центр экрана. */
  _anchor(x, y) {
    const hit = this.facade && this.grabAt?.(x, y);
    if (hit) {
      // вращать будем вокруг того, на что смотрим: центр — на высоту этой точки, взгляд прежний
      const eye = this.object.position;
      const down = (eye.y - hit.y) / (eye.y - this.target.y);
      if (this.getPolarAngle() < LOW && down > 0.2 && down < 4) this.target.sub(eye).multiplyScalar(down).add(eye);
      return hit.clone();
    }
    const ray = this._ray(x, y);
    const high = this.object.position.y - this.target.y;
    return ray.y < FLAT && high > 0 ? this.object.position.clone().addScaledVector(ray, high / -ray.y) : null;
  }

  /** Ближе (k < 1) или дальше: точка at остаётся на своём месте экрана, направление взгляда не меняется. */
  _zoomAt(at, k) {
    const { target, object } = this;
    const dist = this.getDistance();
    k = this._clampDistance(dist * k) / dist;
    const p = at || target.clone();
    target.sub(p).multiplyScalar(k).add(p);
    object.position.sub(p).multiplyScalar(k).add(p);
    // центр под землёй — вернуть его по лучу взгляда на землю
    if (this.facade && target.y < 0 && object.position.y > 1) target.sub(object.position).multiplyScalar(object.position.y / (object.position.y - target.y)).add(object.position);
  }

  /** Направление луча через точку экрана: по повороту камеры, без её места. */
  _ray(x, y) {
    const r = this.domElement.getBoundingClientRect();
    const cam = this.object;
    return new THREE.Vector3(((x - r.left) / r.width) * 2 - 1, 1 - ((y - r.top) / r.height) * 2, 0.5).applyMatrix4(cam.projectionMatrixInverse).applyQuaternion(cam.quaternion).normalize();
  }

  _grab(x, y) {
    this.grabY = this.grabAt?.(x, y)?.y ?? this.target.y;
  }

  _handleMouseDownPan(event) {
    super._handleMouseDownPan(event);
    this.mouse = 'grabbing';
    this._grab(event.clientX, event.clientY);
  }

  _handleTouchStartPan(event) {
    super._handleTouchStartPan(event);
    this._grab(this._panStart.x, this._panStart.y);
  }

  /** Сдвиг от _panStart к _panEnd: точка земли, за которую взялись, остаётся под курсором. */
  _pan(dx, dy) {
    if (this.facade && this.getPolarAngle() > LOW) return super._pan(dx, dy);
    const [a, b] = [this._ray(this._panStart.x, this._panStart.y), this._ray(this._panEnd.x, this._panEnd.y)];
    if (a.y > FLAT || b.y > FLAT) return super._pan(dx, dy);
    const high = Math.max(this.object.position.y - (this.grabY ?? this.target.y), this.getDistance() * 0.1);
    this._panOffset.x += (b.x / b.y - a.x / a.y) * high;
    this._panOffset.z += (b.z / b.y - a.z / a.y) * high;
  }

  /** Два пальца: угол между ними и их середина. */
  _pair() {
    const [a, b] = this._pointers.map((id) => this._pointerPositions[id]);
    return a && b ? { angle: Math.atan2(b.y - a.y, b.x - a.x), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } : null;
  }

  _handleTouchStartRotate(event) {
    super._handleTouchStartRotate(event);
    this.pair = this._pair();
    if (!this.pair) return;
    this._grab(this.pair.x, this.pair.y);
    this.pinchAt = this._anchor(this.pair.x, this.pair.y);
  }

  _handleTouchMoveDolly(event) {
    const p = this._getSecondPointerPosition(event);
    this._dollyEnd.set(0, Math.max(10, Math.hypot(event.pageX - p.x, event.pageY - p.y)));
    this._zoomAt(this.pinchAt, this._dollyStart.y / this._dollyEnd.y);
    this._dollyStart.copy(this._dollyEnd);
  }

  /** Поворот пальцев — поворот карты, вверх и вниз вместе — наклон, вбок — сдвиг. */
  _handleTouchMoveRotate(event) {
    const [was, now] = [this.pair, this._pair()];
    if (!was || !now) return super._handleTouchMoveRotate(event);
    this.pair = now;
    this._rotateLeft(-turnBy(was.angle, now.angle));
    this._rotateUp((Math.PI * (now.y - was.y)) / this.domElement.clientHeight);
    this._panStart.set(was.x, now.y);
    this._panEnd.set(now.x, now.y);
    this._pan(now.x - was.x, 0);
  }
}
