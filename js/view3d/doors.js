/**
 * Открывание дверей и окон в 3D. Состояние (открыта / закрыта) живёт здесь,
 * а не в проекте: это действие «жильца», а не правка плана. Сцена
 * пересобирается целиком — после пересборки створки возвращаются в своё положение.
 */
import { Motion } from './motion.js';

const SPEED = 2.2; // доля полного хода в секунду

export class DoorAnimator {
  constructor() {
    this.state = new Map(); // id → { target: 0|1, amount }
    this.nodes = new Map(); // id → parts[]
    this.place = new Map(); // дверь типового этажа → на каком повторе она сейчас
    this.saved = new Map(); // «дверь@повтор» → её состояние там
    this.motion = new Motion(); // эскалаторы и кабины панорамных лифтов
    this.onStir = () => {}; // (узлы, открыто ли) — створку окна пора вынуть из общей сетки или вернуть
  }

  /** Найти двери в новой сцене и поставить створки в текущее положение. */
  attach(root) {
    this.nodes.clear();
    root?.traverse((o) => {
      const d = o.userData.door;
      if (d) this.nodes.set(d.id, d.parts);
    });
    this.motion.attach(root);
    for (const id of this.nodes.keys()) this._apply(id);
  }

  /**
   * Двери типового этажа: у каждого повтора они открыты по-своему.
   * @param storeys — Map: дверь → который повтор её этажа сейчас настоящий; остальных дверей в нём нет
   */
  at(storeys) {
    for (const id of new Set([...this.place.keys(), ...storeys.keys()])) {
      const was = this.place.get(id) || 0;
      const now = storeys.get(id) || 0;
      if (now === was) continue;
      if (this.state.has(id)) this.saved.set(`${id}@${was}`, this.state.get(id));
      const s = this.saved.get(`${id}@${now}`);
      if (s) this.state.set(id, s);
      else this.state.delete(id);
      this.place.set(id, now);
      this._apply(id);
    }
  }

  /** Прикрыть все створки на время снятия копий этажа: на других повторах двери закрыты. */
  shut(run) {
    const { state } = this;
    this.state = new Map();
    for (const id of state.keys()) this._apply(id);
    run();
    this.state = state;
    for (const id of state.keys()) this._apply(id);
  }

  /** Узлы, которым нельзя в общую сетку: двери. Окна обычно закрыты — рисуются вместе с домом. */
  loose() {
    const out = new Set();
    for (const parts of this.nodes.values()) for (const p of parts) if (!p.motion.calm) out.add(p.node);
    return out;
  }

  amount(id) {
    return this.state.get(id)?.amount ?? 0;
  }

  isOpen(id) {
    return (this.state.get(id)?.target ?? 0) > 0.5;
  }

  /** Проходима ли дверь сейчас (открыта больше чем наполовину). */
  passable(id) {
    return this.amount(id) > 0.55;
  }

  set(id, open) {
    const s = this.state.get(id) || { target: 0, amount: 0 };
    s.target = open ? 1 : 0;
    this.state.set(id, s);
  }

  toggle(id) {
    this.set(id, !this.isOpen(id));
    return this.isOpen(id);
  }

  closeAll() {
    for (const s of this.state.values()) s.target = 0;
  }

  /** @returns {boolean} что-то двигалось (нужна перерисовка) */
  update(dt) {
    let moved = false;
    for (const car of this.motion.cars.values()) car.busy = car.ridden;
    for (const [id, s] of this.state) {
      const target = this._target(id, s);
      if (Math.abs(s.amount - target) < 1e-4) continue;
      const step = SPEED * dt;
      s.amount = s.amount < target ? Math.min(target, s.amount + step) : Math.max(target, s.amount - step);
      this._apply(id);
      moved = true;
    }
    return this.motion.update(dt) || moved;
  }

  /** Куда идёт створка. Дверь панорамного лифта ждёт кабину: сначала она приедет, потом откроется. */
  _target(id, s) {
    if (!this.motion.cars.size || !(s.target || s.amount)) return s.target;
    const lift = this.motion.stop(id, this.place.get(id) || 0);
    if (!lift) return s.target;
    const { car, y } = lift;
    car.busy = true;
    if (!s.target || this.motion.at(car, y)) return s.target;
    // двери на других этажах — закрыть: с открытой кабина не поедет
    let shut = s.amount < 1e-3;
    for (const stop of car.stops) {
      const o = stop.id !== id && this.state.get(stop.id);
      if (!o || !(o.amount || o.target)) continue;
      o.target = 0;
      if (o.amount > 1e-3) shut = false;
    }
    if (shut) this.motion.send(car, y);
    return 0;
  }

  _apply(id) {
    const parts = this.nodes.get(id);
    if (!parts) return;
    const a = this.amount(id);
    // плавный разгон и торможение створки
    const e = a * a * (3 - 2 * a);
    if (parts[0]?.motion.calm) this.onStir(parts.map((p) => p.node), a > 0);
    for (const p of parts) {
      const m = p.motion;
      if (m.type === 'swing') p.node.rotation.y = m.angle * e;
      else if (m.type === 'slide') p.node.position.x = p.base.x + m.dx * e;
      else if (m.type === 'roll') p.node.scale.y = 1 - m.amount * e; // рулонные ворота сматываются к коробу
      else if (m.type === 'track') this._ride(p.node, m, e);
    }
  }

  /** Секция подъёмных ворот: вверх до h0, по дуге радиуса r и дальше под потолком. */
  _ride(node, { from, h0, r, dir, run }, e) {
    const way = from + run * e; // все секции проходят один путь
    const arc = Math.max(0, way - h0) / r;
    const a = Math.min(Math.PI / 2, arc);
    node.position.y = Math.min(way, h0) + r * Math.sin(a);
    node.position.z = dir * (r * (1 - Math.cos(a)) + r * Math.max(0, arc - Math.PI / 2));
    node.rotation.x = dir * a;
  }
}
