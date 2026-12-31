/** Кнопки камеры у правого края 3D, как на картах: ближе, дальше, наклон и компас — повернуть на север. */
import { h, icon } from '../ui/dom.js';

const TILT = 0.95; // рад от вертикали: обычный наклон
const FLAT = 0.25; // ближе к вертикали — вид сверху

export class CameraPad {
  /**
   * @param host — панель, поверх которой лежат кнопки
   * @param controls — MapControls
   * @param north() → на сколько градусов север повёрнут по часовой стрелке от верха плана
   */
  constructor(host, controls, north = () => 0) {
    this.controls = controls;
    this.north = north;
    const btn = (label, child, onclick) => h('button', { class: 'cam-btn', 'aria-label': label, 'data-tip': label, onclick }, child);
    this.needle = h('i', { class: 'cam-needle', 'aria-hidden': 'true' });
    this.tilt = h('b', {}, '2D');
    this.el = h(
      'div',
      { class: 'cam-pad', role: 'group', 'aria-label': 'Камера' },
      btn('Ближе (+)', icon('plus', 20), () => controls.zoomBy(0.6)),
      btn('Дальше (−)', icon('minus', 20), () => controls.zoomBy(1 / 0.6)),
      btn('Сверху или под наклоном', this.tilt, () => controls.glide({ phi: this.flat ? TILT : 0.02 })),
      btn('Повернуть на север', this.needle, () => controls.glide({ theta: this._zero() })),
    );
    host.append(this.el);
  }

  get flat() {
    return this.controls.getPolarAngle() < FLAT;
  }

  /** Поворот камеры, при котором север — вверху экрана. */
  _zero() {
    return (-this.north() * Math.PI) / 180;
  }

  /** Раз в кадр: стрелка показывает на север. */
  update() {
    const deg = Math.round(((this.controls.getAzimuthalAngle() - this._zero()) * 180) / Math.PI);
    if (deg !== this._deg) this.needle.style.transform = `rotate(${(this._deg = deg)}deg)`;
    if (this._flat !== this.flat) this.tilt.textContent = (this._flat = this.flat) ? '3D' : '2D';
  }
}
