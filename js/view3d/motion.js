/**
 * Что движется в доме само: ступени эскалаторов и кабины панорамных лифтов.
 * Сцена при этом не перестраивается — меняются только матрицы. Полотна едут всегда, но сами кадров
 * не просят: в прогулке картинка и так обновляется, а в обзоре — пока крутят камеру.
 * Кабина у шахты одна: вызвали — приезжает, и только потом открываются двери.
 */
import { SPEED } from '../geometry/escalator.js';
import { placeSteps } from './builders/buildEscalator.js';
import { placeCar } from './builders/buildLift.js';
import { setLiftSign } from './liftSign.js';

/** Скорость кабины, м/с, и дольше чего поездка не длится, с. */
const LIFT_SPEED = 1.7;
const LIFT_MAX = 9;
/** Свободный лифт в прогулке изредка ездит сам, будто его вызвали другие, с. */
const IDLE = 7;

const smooth = (k) => k * k * (3 - 2 * k);

export class Motion {
  constructor() {
    this.belts = [];
    this.cars = new Map(); // шахта → { group, stops, y, trip, idle }
    this.time = 0;
    this.live = false; // идёт прогулка: свободные лифты ездят
  }

  /** Новая сцена: полотна и кабины находим по меткам, кабины остаются там, где были. */
  attach(root) {
    const was = this.cars;
    this.belts = [];
    this.cars = new Map();
    root?.traverse((o) => {
      if (o.userData.belt) this.belts.push(o);
      const c = o.userData.liftCar;
      if (!c) return;
      const old = was.get(c.key);
      const y = old && old.y >= c.stops[0].y - 0.01 && old.y <= c.stops.at(-1).y + 0.01 ? old.y : c.stops[0].y;
      this.cars.set(c.key, { key: c.key, group: o, stops: c.stops, y, trip: null, idle: 0, next: 0, busy: false, ridden: false });
      placeCar(o, y);
    });
  }

  /** Кабина, которая обслуживает эту дверь, и высота остановки. null — лифт обычный. */
  stop(id, storey = 0) {
    for (const car of this.cars.values()) {
      const s = car.stops.find((x) => x.id === id && x.storey === storey) || car.stops.find((x) => x.id === id);
      if (s) return { car, y: s.y };
    }
    return null;
  }

  at(car, y) {
    return !car.trip && Math.abs(car.y - y) < 0.01;
  }

  /** Поехали на высоту y. Пока кабина в пути, новый вызов ждёт. */
  send(car, y) {
    if (car.trip || Math.abs(car.y - y) < 0.01) return;
    car.trip = { from: car.y, to: y, t: 0, time: Math.min(LIFT_MAX, 1.2 + Math.abs(y - car.y) / LIFT_SPEED) };
  }

  /** @returns {boolean} кабина, которую вызвали, едет — нужен новый кадр */
  update(dt) {
    this.time += dt;
    for (const b of this.belts) if (b.userData.belt.dir) placeSteps(b, this.time * SPEED * b.userData.belt.dir);
    let moving = false;
    for (const car of this.cars.values()) {
      if (car.trip) {
        const t = car.trip;
        t.t = Math.min(t.time, t.t + dt);
        car.y = t.from + (t.to - t.from) * smooth(t.t / t.time);
        if (t.t >= t.time) {
          car.y = t.to;
          car.trip = null;
          car.idle = 0;
        }
        placeCar(car.group, car.y);
        moving ||= car.busy;
      } else if (this.live && !car.busy && car.stops.length > 1) {
        car.idle += dt;
        if (car.idle > IDLE) {
          // по кругу через этаж: движение видно, а порядок всегда один
          car.next = (car.next + 2) % car.stops.length;
          this.send(car, car.stops[car.next].y);
          car.idle = 0;
        }
      }
      const near = car.stops.reduce((a, s) => (Math.abs(s.y - car.y) < Math.abs(a.y - car.y) ? s : a));
      setLiftSign(car.key, `${car.trip ? (car.trip.to > car.trip.from ? '▲ ' : '▼ ') : ''}${near.label}`);
    }
    return moving;
  }
}
