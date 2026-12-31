/**
 * Движение машин по большим улицам: сеть улиц из загруженных квадратов, машины на ней, шаг по времени.
 * Едут по правой стороне, у встречных половин проспекта — каждая в свою сторону, держат дистанцию и
 * притормаживают перед пешеходом. Без DOM и без three.
 */
import { StreetPath } from './streetSpace.js';

const BUSY = { motorway: 22, primary: 15, secondary: 13, tertiary: 11, trunk: 17 }; // м/с: с такой скоростью едут
const APART = 45; // м: половины объездной бывают дальше друг от друга, чем у проспекта
const NEAR = 40; // м: ближе к глазу машина не появляется из ниоткуда
const LAG = 3.2; // 1/с: как быстро машина догоняет свою точку на полосе — на поворотах выходит дуга
const TWIN = 26; // м: половины проспекта не дальше друг от друга
/** Кто едет: доля. */
const KINDS = [
  ['car', 0.4],
  ['suv', 0.66],
  ['hatch', 0.78],
  ['minibus', 0.88],
  ['van', 0.93],
  ['bus', 1],
];

const keyOf = (p) => `${Math.round(p.x)}:${Math.round(p.y)}`;

/** Сеть больших улиц: [{ path, width, speed, only, bridge — мост или тоннель }] и вершины, по которым с одной сворачивают на другую. */
export function trafficNet(tiles) {
  const ways = [];
  const seen = new Set(); // мост или тоннель записан в каждом квадрате, который задевает
  for (const t of tiles) {
    for (const b of [...(t.bridges || []), ...(t.tunnels || [])]) {
      if (!BUSY[b.cls] || seen.has(b.id)) continue;
      seen.add(b.id);
      ways.push({ path: b.path, width: b.width, speed: BUSY[b.cls], only: 0, cls: b.cls, name: b.name, bridge: b });
    }
    for (const road of t.roads) {
      if (!BUSY[road.cls] || road.cut?.length) continue;
      const path = new StreetPath(road.points);
      if (path.pts.length > 1 && path.L > 6) ways.push({ path, width: road.width, speed: BUSY[road.cls], only: 0, cls: road.cls, name: road.name });
    }
  }
  // соседняя полоса проспекта слева — значит, по этой едут только вперёд; справа — только назад
  for (const w of ways) {
    if (w.cls === 'motorway') {
      w.only = !w.name || halfOf(w, ways) ? 1 : 0;
      continue;
    }
    const q = w.path.at(w.path.L / 2);
    for (const o of ways) {
      if (o === w || o.path.beyond(q, TWIN)) continue;
      const n = o.path.near(q);
      if (n.d < 4 || n.d > TWIN || n.s < 1 || n.s > o.path.L - 1 || Math.abs(n.ux * q.ux + n.uy * q.uy) < 0.98) continue;
      w.only = (n.x - q.x) * -q.uy + (n.y - q.y) * q.ux > 0 ? -1 : 1;
      break;
    }
  }
  const nodes = new Map();
  for (const way of ways) {
    way.path.pts.forEach((p, i) => {
      const k = keyOf(p);
      if (!nodes.has(k)) nodes.set(k, []);
      nodes.get(k).push({ way, s: way.path.cum[i] });
    });
  }
  return { ways, nodes };
}

/**
 * Половина объездной: рядом слева идёт встречная. На карте и половины, и съезды (они без названия) нарисованы по ходу
 * движения. Там, где объездная нарисована одной линией, едут в обе стороны.
 */
function halfOf(w, ways) {
  return [0.25, 0.5, 0.75].some((k) => {
    const q = w.path.at(w.path.L * k);
    return ways.some((o) => {
      if (o === w || o.cls !== w.cls || o.path.beyond(q, APART)) return false;
      const n = o.path.near(q);
      return n.d > 4 && n.d < APART && n.ux * q.ux + n.uy * q.uy < -0.95 && (n.x - q.x) * -q.uy + (n.y - q.y) * q.ux < 0;
    });
  });
}

export class Traffic {
  /** @param random — () → 0…1; count — сколько машин, reach — в каком круге вокруг глаза, м */
  constructor({ count, reach, random = Math.random }) {
    this.count = count;
    this.reach = reach;
    this.random = random;
    this.cars = [];
    this.net = { ways: [], nodes: new Map() };
  }

  /** Другие улицы вокруг: машины с исчезнувших уезжают вместе с ними. */
  setNet(net) {
    this.net = net;
    this.cars = [];
  }

  _place(car) {
    const q = car.way.path.at(Math.max(0, Math.min(car.way.path.L, car.s)));
    const side = car.way.only ? 0.24 : 0.25; // доля ширины вправо от оси
    const [ux, uy] = [q.ux * car.dir, q.uy * car.dir];
    return { x: q.x - uy * car.way.width * side, y: q.y + ux * car.way.width * side, ux, uy };
  }

  /** Новая машина в круге вокруг глаза; first — можно и рядом. */
  _spawn(eye, first) {
    const { ways } = this.net;
    for (let i = 0; i < 12 && ways.length; i++) {
      const way = ways[Math.floor(this.random() * ways.length)];
      if (way.path.beyond(eye, this.reach)) continue;
      const s = this.random() * way.path.L;
      const dir = way.only || (this.random() < 0.5 ? 1 : -1);
      const roll = this.random();
      const car = { way, s, dir, kind: KINDS.find(([, k]) => roll <= k)[0], tone: this.random(), v: way.speed * 0.8, hurry: 0.85 + this.random() * 0.3 };
      Object.assign(car, this._place(car));
      const d = Math.hypot(car.x - eye.x, car.y - eye.y);
      if (d > this.reach || (!first && d < NEAR) || this.cars.some((o) => Math.hypot(o.x - car.x, o.y - car.y) < 16)) continue;
      return car;
    }
    return null;
  }

  /** Конец улицы: дальше — прямо или с поворотом; некуда — false. */
  _turn(car) {
    const end = car.dir > 0 ? car.way.path.pts.at(-1) : car.way.path.pts[0];
    const exits = [];
    for (const { way, s } of this.net.nodes.get(keyOf(end)) || []) {
      for (const dir of [1, -1]) {
        if ((way === car.way && dir === -car.dir) || (way.only && dir !== way.only) || (dir > 0 ? way.path.L - s : s) < 3) continue;
        const q = way.path.at(Math.max(0, Math.min(way.path.L, s + dir)));
        const along = (q.ux * car.ux + q.uy * car.uy) * dir;
        if (along > -0.6) exits.push({ way, s, dir, weight: along > 0.8 ? 4 : 1 });
      }
    }
    let left = this.random() * exits.reduce((n, e) => n + e.weight, 0);
    const go = exits.find((e) => (left -= e.weight) < 0);
    if (!go) return false;
    Object.assign(car, { way: go.way, s: go.s, dir: go.dir });
    return true;
  }

  /** Насколько свободна полоса впереди: 0…1. ahead — кто мешает: другие машины и пешеход. */
  _room(car, walker) {
    let room = 1;
    const look = (x, y, size) => {
      const [dx, dy] = [x - car.x, y - car.y];
      const along = dx * car.ux + dy * car.uy;
      if (along <= 0 || along > 26 + size || Math.abs(dx * -car.uy + dy * car.ux) > 1.7) return;
      room = Math.min(room, Math.max(0, (along - 6 - size) / 18));
    };
    for (const o of this.cars) if (o !== car && o.ux * car.ux + o.uy * car.uy > 0.3) look(o.x, o.y, o.kind === 'bus' ? 5 : 0);
    if (walker) look(walker.x, walker.y, -1);
    return room;
  }

  /** Шаг: dt — секунды, eye { x, y } — вокруг чего, walker { x, y } — пешеход или null. */
  step(dt, eye, walker = null) {
    this.cars = this.cars.filter((c) => !c.gone && Math.hypot(c.x - eye.x, c.y - eye.y) < this.reach * 1.15);
    const first = !this.cars.length;
    for (let i = 0; i < 4 || first; i++) {
      if (this.cars.length >= this.count || i > this.count * 2) break;
      const car = this._spawn(eye, first);
      if (car) this.cars.push(car);
    }
    for (const car of this.cars) {
      const want = car.way.speed * car.hurry * this._room(car, walker);
      car.v += Math.max(-7 * dt, Math.min(2.2 * dt, want - car.v)); // тормозят резче, чем разгоняются
      car.s += car.v * car.dir * dt;
      if ((car.dir > 0 ? car.s >= car.way.path.L : car.s <= 0) && !this._turn(car)) {
        car.gone = true;
        continue;
      }
      const to = this._place(car);
      const k = 1 - Math.exp(-LAG * dt);
      const [px, py] = [car.x, car.y];
      car.x += (to.x - car.x) * k + to.ux * car.v * dt * (1 - k);
      car.y += (to.y - car.y) * k + to.uy * car.v * dt * (1 - k);
      const [dx, dy] = [car.x - px, car.y - py];
      const l = Math.hypot(dx, dy);
      // нос — туда, куда едет; стоя машина не вертится
      if (l > 0.01) {
        const [ux, uy] = [car.ux + (dx / l - car.ux) * Math.min(1, k * 2.5), car.uy + (dy / l - car.uy) * Math.min(1, k * 2.5)];
        const n = Math.hypot(ux, uy) || 1;
        Object.assign(car, { ux: ux / n, uy: uy / n });
      }
    }
  }
}
