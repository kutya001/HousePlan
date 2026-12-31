/**
 * Управление манекеном: ходьба и бег с ускорением, прыжок и падение,
 * подъём по ступеням, залезание на уступ (до 1,4 м), сидение и лежание.
 * В полёте (flying) тяжести и столкновений нет: манекен проходит сквозь стены, крыши и перекрытия.
 * Физика — кинематическая: тело — вертикальная капсула, мир — CollisionWorld.
 * Координаты: x, z — план, y — высота ступней.
 */
import { PELVIS_Y } from './Mannequin.js';

const G = 9.81;
const RADIUS = 0.24;
const HEIGHT = 1.7;
const STEP_UP = 0.36;
const STEP_DOWN = 0.42;
const WALK = 1.45;
const RUN = 4.3;
const JUMP_V = 3.9; // ≈ 0,78 м над полом
const MANTLE_MAX = 1.4;
/** Быстрее этого тело из препятствия не выталкивает, м/с: иначе сход со стола или крыльца — рывок. */
const PUSH_SPEED = 3;
/** Пробел, нажатый чуть раньше приземления, срабатывает сразу после него, с. */
const JUMP_BUFFER = 0.14;
/** Ниже самого глубокого места на столько метров — провалился мимо пола, возвращаем. */
const FALL_LIMIT = 3;
/** Падение не разгоняется бесконечно, м/с. */
const FALL_MAX = 50;
/** Скорость полёта в доме, м/с; «бегом» — быстрее втрое. В городе её задаёт flySpeed. */
const FLY = 3;
const FLY_RUN = 3;

const NO_BELT = { x: 0, z: 0 };

function lerpAngle(a, b, k) {
  let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * k;
}

export class CharacterController {
  constructor(world) {
    this.world = world;
    this.pos = { x: 0, y: 0, z: 0 };
    this.vel = { x: 0, z: 0 };
    this.vy = 0;
    this.yaw = 0;
    this.grounded = true;
    this.mode = 'move'; // move | mantle | transition | sit | lie
    this.pose = 'stand'; // режим анимации
    this.support = null;
    this.visualY = 0;
    this.airTime = 0;
    this.stairTime = 0;
    this.anchor = null; // где сидит / лежит: { x, y, z, yaw, pelvisY, kind, floor }
    this.safe = null; // где последний раз твёрдо стоял — сюда возвращаем при провале
    this.jumpWait = 0;
    this.restHold = false; // сел с зажатой клавишей «вперёд»: встаём только после нового нажатия
    this.radius = RADIUS;
    this.height = HEIGHT;
    this.flying = false;
    this.flySpeed = () => FLY;
    this.carried = null; // высота пола кабины, пока манекен едет в панорамном лифте
  }

  /** Включить полёт сквозь стены или вернуться на ноги: дальше — обычное падение на то, что внизу. */
  setFlying(on) {
    if (on === this.flying) return;
    if (this.mode !== 'move') {
      // сидел или лежал — сначала на ноги, без анимации
      const back = (this.anchor && this.standPos) || this.pos;
      this.tween = null;
      this.anchor = null;
      this.mode = 'move';
      this.pos = { ...back };
    }
    this.flying = on;
    this.vy = 0;
    this.airTime = 0;
    this.jumpWait = 0;
    this.grounded = false;
    this.support = null;
    if (!on) this._settle(); // внутри стены не остаёмся
  }

  /**
   * План изменился — новый физический мир.
   * @param restOk — предмет, на котором манекен сидит или лежит, остался на месте
   */
  setWorld(world, restOk = true) {
    this.world = world;
    if (this.anchor && !restOk) return this._dropRest();
    // после правки плана: если оказались внутри предмета или стены — подвинуться
    if (this.mode === 'move' && !this.flying) this._settle();
  }

  /** Мебель из-под манекена убрали или сдвинули: встаёт на пол рядом, а не висит в воздухе. */
  _dropRest() {
    const back = this.standPos || this.pos;
    this.tween = null;
    this.place(this.pos.x, this.pos.z, back.y + STEP_UP);
  }

  /** Поставить манекена в точку плана на самую высокую опору не выше maxY. */
  place(x, z, maxY = 100) {
    let sup = this.world.supportAt(x, z, maxY);
    // под точкой ничего нет (снаружи дома при активном подвале, земля на рельефе выше) — на саму поверхность
    if (sup.y < this.world.minY - 1) sup = this.world.supportAt(x, z, Math.max(maxY, this.world.groundAt(x, z) + 0.05));
    if (sup.y < this.world.minY - 1) sup = this.world.supportAt(x, z, Infinity);
    this.pos = { x, y: sup.y, z };
    this.tween = null;
    this.restHold = false;
    this.jumpWait = 0;
    this.vel = { x: 0, z: 0 };
    this.vy = 0;
    this.grounded = true;
    this.mode = 'move';
    this.anchor = null;
    this.airTime = 0;
    this._settle();
    // пока отодвигались от мебели, пол под ногами мог смениться
    const under = this.world.supportAt(this.pos.x, this.pos.z, this.pos.y + STEP_UP);
    if (under.y >= this.pos.y - STEP_DOWN) this.pos.y = under.y;
    this.support = under.solid;
    this.visualY = this.pos.y;
    this.safe = { ...this.pos };
  }

  _settle() {
    const r = this.world.resolve(this.pos.x, this.pos.z, this.radius, this.pos.y + STEP_UP, this.pos.y + this.height - 0.05, 6);
    this.pos.x = r.x;
    this.pos.z = r.z;
  }

  get forward() {
    return { x: Math.sin(this.yaw), z: Math.cos(this.yaw) };
  }

  get speed() {
    return Math.hypot(this.vel.x, this.vel.z);
  }

  /**
   * @param input { x, z — желаемое направление в мире (длина 0..1), run, jump (нажатие), faceYaw }
   * @returns события шага: { doorBump, landed, mantled, fell }
   */
  update(dt, input) {
    const ev = {};
    if (this.flying) {
      this._fly(dt, input);
      return ev;
    }
    // кабина панорамного лифта едет вместе с манекеном
    if (this.carried != null) {
      this.pos.y = this.visualY = this.carried;
      this.vel = { x: 0, z: 0 };
      this.vy = 0;
      this.pose = 'stand';
      return ev;
    }
    if (this.mode === 'transition' || this.mode === 'mantle') this._updateTween(dt);
    else if (this.mode === 'move') {
      const steps = Math.max(1, Math.ceil(dt / 0.016));
      const h = dt / steps;
      for (let i = 0; i < steps; i++) this._step(h, input, ev, i === 0);
    } else if (this.mode === 'sit' || this.mode === 'lie') {
      const pushing = Math.hypot(input.x, input.z) > 0.3;
      if (!pushing) this.restHold = false;
      if ((pushing && !this.restHold) || input.jump) this.standUp();
    }
    // плавная высота модели: ступени не дёргают картинку
    const dy = this.pos.y - this.visualY;
    this.visualY = Math.abs(dy) > 0.7 || this.mode !== 'move' ? this.pos.y : this.visualY + dy * Math.min(1, dt * 16);
    this._pickPose(dt);
    return ev;
  }

  /** Кадр полёта: input.y — вверх и вниз; ниже земли города и самого глубокого пола не опускаемся. */
  _fly(dt, input) {
    const speed = this.flySpeed() * (input.run ? FLY_RUN : 1);
    const k = 1 - Math.exp(-dt * 5);
    this.vel.x += (input.x * speed - this.vel.x) * k;
    this.vel.z += (input.z * speed - this.vel.z) * k;
    this.vy += ((input.y || 0) * speed * 0.7 - this.vy) * k;
    const p = this.pos;
    p.x += this.vel.x * dt;
    p.z += this.vel.z * dt;
    const floor = this.world.flyFloor?.(p.x, p.z, p.y) ?? this.world.minY;
    p.y = Math.max(p.y + this.vy * dt, floor);
    this.landed = p.y <= floor + 0.02;
    if (input.faceYaw != null) this.yaw = lerpAngle(this.yaw, input.faceYaw, Math.min(1, dt * 14));
    else if (Math.hypot(input.x, input.z) > 0.05) this.yaw = lerpAngle(this.yaw, Math.atan2(input.x, input.z), Math.min(1, dt * 8));
    this.visualY = p.y;
    this.pose = 'fly';
  }

  _step(h, input, ev, first) {
    const mag = Math.min(1, Math.hypot(input.x, input.z));
    // в бассейне выше колена — медленно, бегом не получится
    const wading = this.world.waterAt(this.pos.x, this.pos.z) - this.pos.y > 0.45;
    const speed = (wading ? WALK * 0.6 : input.run ? RUN : WALK) * mag;
    const dir = mag > 1e-3 ? { x: input.x / Math.max(mag, 1e-6), z: input.z / Math.max(mag, 1e-6) } : { x: 0, z: 0 };
    const accel = this.grounded ? 12 : 2.5;
    const k = Math.min(1, accel * h);
    this.vel.x += (dir.x * speed - this.vel.x) * k;
    this.vel.z += (dir.z * speed - this.vel.z) * k;
    if (input.faceYaw != null) this.yaw = lerpAngle(this.yaw, input.faceYaw, Math.min(1, h * 14));
    else if (mag > 0.05) this.yaw = lerpAngle(this.yaw, Math.atan2(dir.x, dir.z), Math.min(1, h * 11));

    if (first && input.jump) this.jumpWait = JUMP_BUFFER;
    else this.jumpWait = Math.max(0, this.jumpWait - h);
    if (this.jumpWait > 0 && this.grounded) {
      this.jumpWait = 0;
      if (!this.tryMantle()) {
        this.vy = JUMP_V;
        this.grounded = false;
        this.airTime = 0;
      }
      if (this.mode !== 'move') return;
    }

    const p = this.pos;
    const lo = p.y + (this.grounded ? STEP_UP : 0.12);
    const hi = p.y + this.height - 0.05;
    const res = this._slide(h, lo, hi);
    let { x, z } = res;
    if (this.grounded) ({ x, z } = this._underSlope(x, z));
    for (const c of res.contacts) {
      if (c.kind === 'door' && mag > 0.2) ev.doorBump = c.doorId;
    }
    // над землёй ли был: на подъёме участка в прыжке земля успевает подняться выше ступней
    const overGround = p.y >= this.world.groundAt(p.x, p.z) - 0.05;
    p.x = x;
    p.z = z;

    if (this.grounded) {
      const sup = this.world.supportAt(x, z, p.y + STEP_UP);
      if (sup.y >= p.y - STEP_DOWN) {
        if (sup.y > p.y + 0.05 || sup.solid?.kind === 'stair' || sup.solid?.kind === 'porch') this.stairTime = 0.35;
        p.y = sup.y;
        this.support = sup.solid;
        this.vy = 0;
        this.safe = { x, y: sup.y, z };
      } else {
        this.grounded = false;
        this.vy = 0;
        this.airTime = 0;
      }
    }
    if (!this.grounded) {
      this.airTime += h;
      this.vy = Math.max(-FALL_MAX, this.vy - G * h);
      let ny = p.y + this.vy * h;
      if (this.vy > 0) {
        const ceil = this.world.ceilingAt(x, z, p.y + this.height - 0.02);
        if (ny + this.height > ceil) {
          ny = ceil - this.height;
          this.vy = 0;
        }
      }
      const top = Math.max(p.y, ny) + 0.02;
      const sup = this.world.supportAt(x, z, overGround ? Math.max(top, this.world.landAt(x, z, p.y)) : top);
      if (ny <= sup.y) {
        ny = sup.y;
        this.vy = 0;
        this.grounded = true;
        this.support = sup.solid;
        ev.landed = this.airTime > 0.35;
      }
      p.y = ny;
      if (p.y < this.world.minY - FALL_LIMIT) {
        const s = this.safe || { x: 0, y: 0, z: 0 };
        this.place(s.x, s.z, s.y + 0.05);
        ev.fell = true;
        return;
      }
      // в прыжке ударились о край невысокого уступа — залезть
      if (!this.grounded && mag > 0.4 && res.contacts.some((c) => c.y1 > p.y + STEP_UP * 0.5 && c.y1 <= p.y + 0.8)) {
        if (this.tryMantle()) ev.mantled = true;
      }
    }
  }

  /**
   * Шаг в плане со скольжением вдоль препятствий. Гасится только та часть скорости,
   * что направлена в препятствие: само выталкивание разгона не даёт.
   */
  _slide(h, lo, hi) {
    const p = this.pos;
    const v = this.vel;
    // эскалатор везёт и стоящего, и идущего
    const belt = (this.grounded && this.support?.belt) || NO_BELT;
    const tx = p.x + (v.x + belt.x) * h;
    const tz = p.z + (v.z + belt.z) * h;
    const res = this.world.resolve(tx, tz, this.radius, lo, hi, 6);
    if (!res.contacts.length) return res;
    let { x, z } = res;
    const limit = (Math.hypot(v.x, v.z) + PUSH_SPEED) * h;
    const dist = Math.hypot(x - p.x, z - p.z);
    if (dist > limit) {
      x = p.x + ((x - p.x) * limit) / dist;
      z = p.z + ((z - p.z) * limit) / dist;
    }
    // щель уже плеч: выталкивает то в одну, то в другую сторону — не протискиваемся
    const depth = this.world.depthAt(x, z, this.radius, lo, hi);
    if (depth > 0.01 && depth > this.world.depthAt(p.x, p.z, this.radius, lo, hi) + 1e-4) {
      v.x = 0;
      v.z = 0;
      return { x: p.x, z: p.z, contacts: res.contacts };
    }
    const nx = res.x - tx;
    const nz = res.z - tz;
    const n = Math.hypot(nx, nz);
    if (n > 1e-9) {
      const into = (v.x * nx + v.z * nz) / n;
      if (into < 0) {
        v.x -= (into * nx) / n;
        v.z -= (into * nz) / n;
      }
    }
    return { x, z, contacts: res.contacts };
  }

  /** Под скатом мансарды, где не выпрямиться, не пройти — скользим вдоль ската (выйти наружу можно). */
  _underSlope(x, z) {
    const p = this.pos;
    const w = this.world;
    const need = this.height - 0.08;
    const here = w.headroom(p.x, p.z, p.y);
    const ok = (qx, qz) => {
      const room = w.headroom(qx, qz, p.y);
      return room >= need || room >= here - 1e-3;
    };
    if (ok(x, z)) return { x, z };
    const e = 0.02;
    let gx = w.headroom(p.x + e, p.z, p.y) - w.headroom(p.x - e, p.z, p.y);
    let gz = w.headroom(p.x, p.z + e, p.y) - w.headroom(p.x, p.z - e, p.y);
    const g = Math.hypot(gx, gz);
    if (g > 1e-6 && Number.isFinite(g)) {
      gx /= g;
      gz /= g;
      const into = Math.min(0, (x - p.x) * gx + (z - p.z) * gz);
      const qx = x - into * gx;
      const qz = z - into * gz;
      const vin = Math.min(0, this.vel.x * gx + this.vel.z * gz);
      this.vel.x -= vin * gx;
      this.vel.z -= vin * gz;
      if (ok(qx, qz)) return { x: qx, z: qz };
    }
    this.vel.x = 0;
    this.vel.z = 0;
    return { x: p.x, z: p.z };
  }

  /** Залезть на уступ впереди (стол, кровать, подоконник, высокая ступень). */
  tryMantle() {
    const f = this.forward;
    const p = this.pos;
    for (const d of [0.42, 0.55, 0.7]) {
      const qx = p.x + f.x * d;
      const qz = p.z + f.z * d;
      const sup = this.world.supportAt(qx, qz, p.y + MANTLE_MAX);
      const h = sup.y - p.y;
      if (h <= STEP_UP || h > MANTLE_MAX || !sup.solid) continue;
      if (!this.world.freeAt(qx, qz, this.radius * 0.85, sup.y + 0.05, sup.y + this.height - 0.1)) continue;
      // стена между манекеном и столом — сквозь неё не лезем; и чтобы наверху было где выпрямиться
      if (this.world.wallBetween(p, { x: qx, z: qz }, sup.y + 0.05, sup.y + this.height - 0.1)) continue;
      if (this.world.ceilingAt(qx, qz, sup.y + 0.3) < sup.y + this.height) continue;
      this._tween({ x: qx, y: sup.y, z: qz }, this.yaw, 0.35 + h * 0.35, 'mantle', 'move');
      return true;
    }
    return false;
  }

  _tween(to, yaw, duration, kind, after) {
    this.tween = { from: { ...this.pos }, fromYaw: this.yaw, to, yaw, t: 0, duration, after };
    this.mode = kind;
    this.vel = { x: 0, z: 0 };
    this.vy = 0;
  }

  _updateTween(dt) {
    const tw = this.tween;
    tw.t = Math.min(1, tw.t + dt / tw.duration);
    const k = tw.t * tw.t * (3 - 2 * tw.t);
    const f = tw.from;
    const to = tw.to;
    if (this.mode === 'mantle') {
      // сначала вверх, потом вперёд
      const up = Math.min(1, k * 1.6);
      const fw = Math.max(0, (k - 0.35) / 0.65);
      this.pos.y = f.y + (to.y - f.y) * up;
      this.pos.x = f.x + (to.x - f.x) * fw;
      this.pos.z = f.z + (to.z - f.z) * fw;
    } else {
      this.pos.x = f.x + (to.x - f.x) * k;
      this.pos.y = f.y + (to.y - f.y) * k;
      this.pos.z = f.z + (to.z - f.z) * k;
    }
    this.yaw = lerpAngle(tw.fromYaw, tw.yaw, k);
    if (tw.t >= 1) {
      this.mode = tw.after;
      this.tween = null;
      if (this.mode === 'move') {
        this.grounded = true;
        this.support = this.world.supportAt(this.pos.x, this.pos.z, this.pos.y + 0.05).solid;
      }
    }
  }

  /**
   * Сесть / лечь.
   * @param spot { point:{x,y}, yaw, height, floorY } — из seats.js; null — на пол
   */
  sitDown(spot) {
    this._rest('sit', spot);
  }

  lieDown(spot) {
    this._rest('lie', spot);
  }

  _rest(kind, spot) {
    if (this.mode !== 'move' || !this.grounded) return;
    this.standPos = { ...this.pos };
    const floor = !spot;
    let to;
    let yaw = this.yaw;
    let pelvisY;
    if (floor) {
      to = { ...this.pos };
      pelvisY = kind === 'lie' ? 0.11 - PELVIS_Y : null;
    } else {
      yaw = spot.yaw;
      const base = spot.floorY ?? this.pos.y;
      if (kind === 'sit') {
        to = { x: spot.point.x, y: base, z: spot.point.y };
        pelvisY = spot.height + 0.12 - PELVIS_Y;
      } else {
        to = { x: spot.point.x, y: base + spot.height, z: spot.point.y };
        pelvisY = 0.11 - PELVIS_Y;
      }
    }
    this.anchor = { kind, floor, pelvisY, spot };
    this.restHold = true;
    this._tween(to, yaw, floor ? 0.25 : 0.55, 'transition', kind);
  }

  standUp() {
    if (this.mode !== 'sit' && this.mode !== 'lie') return;
    const back = this.standPos || this.pos;
    let to = { ...back };
    if (!this.anchor?.floor) {
      // встать перед сиденьем, если там свободно, иначе — вернуться, откуда сели
      const f = this.forward;
      const qx = this.pos.x + f.x * 0.55;
      const qz = this.pos.z + f.z * 0.55;
      const sup = this.world.supportAt(qx, qz, back.y + STEP_UP);
      if (this.anchor?.kind === 'sit' && Math.abs(sup.y - back.y) < STEP_UP && this.world.freeAt(qx, qz, this.radius, sup.y + STEP_UP, sup.y + this.height)) {
        to = { x: qx, y: sup.y, z: qz };
      }
    }
    this.anchor = null;
    this._tween(to, this.yaw, 0.45, 'transition', 'move');
  }

  _pickPose(dt) {
    this.stairTime = Math.max(0, this.stairTime - dt);
    if (this.mode === 'mantle') return void (this.pose = 'mantle');
    const rest = this.mode === 'sit' || this.mode === 'lie' || (this.mode === 'transition' && this.anchor);
    if (rest) {
      const a = this.anchor;
      this.pose = a.kind === 'sit' ? (a.floor ? 'sitFloor' : 'sit') : a.floor ? 'lieFloor' : 'lie';
      this.pelvisY = a.pelvisY;
      return;
    }
    if (this.mode === 'transition') return void (this.pose = 'stand');
    if (!this.grounded && (this.airTime > 0.12 || this.vy > 0)) return void (this.pose = 'air');
    const v = this.speed;
    if (v < 0.18) this.pose = 'stand';
    else if (v > 2.6) this.pose = 'run';
    else this.pose = this.stairTime > 0 ? 'climb' : 'walk';
  }

  /** Состояние для анимации. */
  animState() {
    return {
      mode: this.pose,
      speed: this.speed,
      vy: this.vy,
      progress: this.tween?.t ?? 0,
      thrust: this.flying ? Math.min(1, this.speed / this.flySpeed()) : 0,
      pelvisY: this.pelvisY,
    };
  }
}
