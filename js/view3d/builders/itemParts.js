/**
 * Детали, из которых собираются модели мебели: бруски со скруглением, подушки,
 * цилиндры, тела вращения, оттенки цвета. Общие для buildItems.js и itemsInterior.js.
 */
import * as THREE from 'three';
import { box as plainBox, roundedBox, toGeometry } from '../meshUtils.js';

export const WOOD = '#9a6b47';
export const DARK = '#2f3236';
export const WHITE = '#f3f3f1';
export const METAL = '#b9bec4';
export const LINEN = '#f6f4ef';
export const STONE = '#58524b';

/** Скруглять ли рёбра (на «быстрой» графике — простые бруски). Выставляет buildItem через setSoft. */
let SOFT = true;

export function setSoft(on) {
  SOFT = on;
}

/** Строить ли мелкие детали и декор: на «быстрой» графике — нет. */
export const fine = () => SOFT;

/**
 * Брусок мебели. У настоящей мебели рёбра не острые: скругление в 1–2 см ловит свет,
 * и предмет перестаёт выглядеть «картонным». Тонкие детали остаются простыми брусками.
 */
export function box(w, h, d, x = 0, y = 0, z = 0, r = null) {
  const m = Math.min(w, h, d);
  if (!SOFT || m < 0.015) return plainBox(w, h, d, x, y, z);
  const rr = r ?? Math.min(0.018, m * 0.22);
  return roundedBox(w, h, d, x, y, z, rr, rr > 0.008 ? 2 : 1);
}

/** Подушка или матрас: сильно скруглённый брусок. */
export function cushion(w, h, d, x = 0, y = 0, z = 0) {
  return box(w, h, d, x, y, z, Math.min(h * 0.45, 0.07));
}

export function sphere(r, x, y, z, sy = 1, detail = 1) {
  const g = new THREE.IcosahedronGeometry(r, detail);
  g.scale(1, sy, 1);
  g.translate(x, y, z);
  return g;
}

export function cone(r, h, x, y, z, seg = 10) {
  const g = new THREE.ConeGeometry(r, h, seg);
  g.translate(x, y + h / 2, z);
  return g;
}

/** Цилиндр вдоль оси Z (к стене) или X, с центром в точке. */
export function zcyl(r, len, x, y, z, seg = 12) {
  const g = new THREE.CylinderGeometry(r, r, len, seg);
  g.rotateX(Math.PI / 2);
  g.translate(x, y, z);
  return g;
}
export function xcyl(r, len, x, y, z, seg = 10) {
  const g = new THREE.CylinderGeometry(r, r, len, seg);
  g.rotateZ(Math.PI / 2);
  g.translate(x, y, z);
  return g;
}

export function lighten(hex, k = 0.25) {
  const c = new THREE.Color(hex);
  c.lerp(new THREE.Color('#ffffff'), k);
  return `#${c.getHexString()}`;
}

export function darken(hex) {
  const c = new THREE.Color(hex);
  c.multiplyScalar(0.75);
  return `#${c.getHexString()}`;
}

/** Тело вращения вокруг Y: профиль [[радиус, высота], …] снизу вверх. */
export function lathe(profile, x = 0, y = 0, z = 0, seg = 20) {
  const g = new THREE.LatheGeometry(
    profile.map(([r, h]) => new THREE.Vector2(Math.max(0, r), h)),
    seg,
  );
  g.translate(x, y, z);
  return g;
}

/** Трубка по точкам [[x, y, z], …] — излив смесителя, дуга торшера, провод. */
export function tube(points, r, seg = 12, radial = 8) {
  const curve = new THREE.CatmullRomCurve3(points.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
  return new THREE.TubeGeometry(curve, seg, r, radial, false);
}

/** Плоский овал или круг-диск толщиной t лицом вверх. */
export function disc(rx, rz, t, x = 0, y = 0, z = 0, seg = 28) {
  const g = new THREE.CylinderGeometry(1, 1, t, seg);
  g.scale(rx, 1, rz);
  g.translate(x, y + t / 2, z);
  return g;
}

// ── заготовки со своей сеткой: лицо фасада, мягкие подушки, ткань, чаши ──

const UP = new THREE.Vector3(0, 1, 0);

/** Круглый стержень между точками [x, y, z]; r2 — радиус у второй точки. */
export function rod(a, b, r, seg = 8, r2 = r) {
  const A = new THREE.Vector3(...a);
  const dir = new THREE.Vector3(...b).sub(A);
  const len = Math.max(dir.length(), 0.001);
  const g = new THREE.CylinderGeometry(r2, r, len, seg);
  g.translate(0, len / 2, 0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, dir.normalize()));
  g.translate(A.x, A.y, A.z);
  return g;
}

/** Повернуть деталь, собранную у начала координат, и поставить в точку. */
export function place(g, x, y, z, { rx = 0, ry = 0, rz = 0 } = {}) {
  if (rx) g.rotateX(rx);
  if (rz) g.rotateZ(rz);
  if (ry) g.rotateY(ry);
  g.translate(x, y, z);
  return g;
}

/** Кольцо: axis — ось, вокруг которой оно лежит. */
export function ring(R, r, x, y, z, axis = 'y', seg = 20, radial = 6) {
  const g = new THREE.TorusGeometry(R, r, radial, seg);
  if (axis === 'y') g.rotateX(Math.PI / 2);
  if (axis === 'x') g.rotateY(Math.PI / 2);
  g.translate(x, y, z);
  return g;
}

/** Плоская накладка лицом на +Z (этикетка, экран, снимок): всего два треугольника. */
export function card(w, h, x, y, z) {
  const g = new THREE.PlaneGeometry(w, h);
  g.translate(x, y + h / 2, z);
  return g;
}

/** Прямоугольник рельефа: четыре угла с отступом i от края на глубине q. */
const corner4 = (w, h, i, q) => [[-w / 2 + i, i, q], [w / 2 - i, i, q], [w / 2 - i, h - i, q], [-w / 2 + i, h - i, q]];

function reliefInto(pos, w, h, steps, x, y, cap) {
  const at = ([px, py, pz]) => [px + x, py + y, pz];
  for (let k = 0; k + 1 < steps.length; k++) {
    const a = corner4(w, h, ...steps[k]).map(at);
    const b = corner4(w, h, ...steps[k + 1]).map(at);
    for (let s = 0; s < 4; s++) {
      const n = (s + 1) % 4;
      pos.push(...a[s], ...a[n], ...b[n], ...a[s], ...b[n], ...b[s]);
    }
  }
  if (!cap) return;
  const [a, b, c, d] = corner4(w, h, ...steps.at(-1)).map(at);
  pos.push(...a, ...b, ...c, ...a, ...c, ...d);
}

/**
 * Рельефная плашка лицом на +Z: прямоугольник w × h, края которого идут по ступеням
 * steps = [[отступ от края, глубина], …]. Фаска или филёнка стоит десяток треугольников,
 * а ловит свет, как настоящая. x — центр, y — низ, z — задняя плоскость.
 */
export function relief(w, h, steps, x = 0, y = 0, z = 0, cap = true) {
  const pos = [];
  reliefInto(pos, w, h, steps, x, y, cap);
  const g = toGeometry(pos);
  g.translate(0, 0, z);
  return g;
}

/** Гладкий фасад с фаской по краю: x — центр, y — низ, z — плоскость корпуса, наружу на t. */
export function slabFront(w, h, x, y, z, t = 0.02) {
  if (!SOFT) return plainBox(w, h, t, x, y, z + t / 2);
  const e = Math.min(0.003, w * 0.05);
  return relief(w, h, [[0, 0], [0, t - e], [e, t]], x, y, z);
}

/**
 * Рамочный фасад: обвязка шириной f и утопленные филёнки. rows — доли высоты филёнок снизу вверх.
 * x — центр, y — низ, z — плоскость корпуса, фасад выступает вперёд на t.
 */
export function panelFront(w, h, x, y, z, { t = 0.02, f = 0.06, rec = 0.012, rows = [1] } = {}) {
  if (!SOFT) return plainBox(w, h, t, x, y, z + t / 2);
  const pos = [];
  const e = Math.min(0.003, w * 0.05);
  const ff = Math.min(f, w * 0.24, (h * 0.5) / (rows.length + 1));
  const bev = Math.min(0.006, ff * 0.3); // крутой скос даёт чёткую тень вокруг филёнки
  reliefInto(pos, w, h, [[0, 0], [0, t - e], [e, t]], x, y, false);
  const quad = (x0, y0, x1, y1) => pos.push(x + x0, y + y0, t, x + x1, y + y0, t, x + x1, y + y1, t, x + x0, y + y0, t, x + x1, y + y1, t, x + x0, y + y1, t);
  quad(-w / 2 + e, e, -w / 2 + ff, h - e);
  quad(w / 2 - ff, e, w / 2 - e, h - e);
  const sum = rows.reduce((a, b) => a + b, 0);
  const free = h - ff * (rows.length + 1);
  const iw = w - 2 * ff;
  let q = 0;
  quad(-iw / 2, e, iw / 2, ff);
  rows.forEach((k, i) => {
    q += ff;
    const hh = (free * k) / sum;
    reliefInto(pos, iw, hh, [[0, t], [bev, t - rec]], x, y + q, true);
    q += hh;
    quad(-iw / 2, q, iw / 2, i === rows.length - 1 ? h - e : q + ff);
  });
  const g = toGeometry(pos);
  g.translate(0, 0, z);
  return g;
}

/** Ручка-скоба на двух стойках; z — плоскость фасада, выступает на 24 мм. */
export function pull(add, x, y, z, len = 0.16, vertical = false) {
  const chrome = { kind: 'chrome' };
  add(vertical ? plainBox(0.011, len, 0.009, x, y - len / 2, z + 0.0195) : plainBox(len, 0.011, 0.009, x, y - 0.0055, z + 0.0195), METAL, chrome);
  if (!SOFT) return;
  for (const s of [-1, 1]) {
    const k = s * (len / 2 - 0.018);
    add(plainBox(0.008, 0.008, 0.016, x + (vertical ? 0 : k), y - 0.004 + (vertical ? k : 0), z + 0.0075), METAL, chrome);
  }
}

/** Ручка-кнопка на фасаде, смотрит на +Z. */
export function knob(x, y, z, r = 0.013) {
  const g = lathe([[r * 0.45, 0], [r * 0.4, r * 0.8], [r, r * 1.1], [r * 0.92, r * 1.7], [0, r * 1.9]], 0, 0, 0, 10);
  g.rotateX(Math.PI / 2);
  g.translate(x, y, z);
  return g;
}

/**
 * Мягкая подушка сиденья или спинки: скруглённый брусок с выпуклой стороной.
 * crown — на сколько выпукла середина, axis — куда выпукла: 1 — вверх, 2 — вперёд (+Z).
 * Сторона, которой подушка лежит на основании, не строится: её не видно.
 */
export function puff(w, h, d, x = 0, y = 0, z = 0, { r = null, crown = 0.012, axis = 1, mid = 1, seg = 2 } = {}) {
  if (!SOFT) return plainBox(w, h, d, x, y, z);
  const half = [w / 2, h / 2, d / 2];
  const rr = Math.min(r ?? Math.min(Math.min(w, h, d) * 0.42, 0.06), ...half);
  const ticks = half.map((q) => {
    const inn = q - rr;
    const side = seg > 1 ? [-q, -inn - rr * 0.414, -inn] : [-q, -inn];
    const out = [...side];
    for (let i = 1; i <= mid; i++) out.push(-inn + (2 * inn * i) / (mid + 1));
    return [...out, ...side.map((v) => -v).reverse()];
  });
  const pos = [];
  const nor = [];
  const idx = [];
  const [a1, a2] = axis === 1 ? [0, 2] : [0, 1];
  for (let k = 0; k < 3; k++) {
    for (const s of [-1, 1]) {
      if (k === axis && s < 0) continue;
      const u = (k + 1) % 3;
      const v = (k + 2) % 3;
      const base = pos.length / 3;
      const nu = ticks[u].length;
      const nv = ticks[v].length;
      for (let j = 0; j < nv; j++) {
        for (let i = 0; i < nu; i++) {
          const p = [0, 0, 0];
          p[k] = s * half[k];
          p[u] = ticks[u][i];
          p[v] = ticks[v][j];
          const q = p.map((val, n) => Math.max(-(half[n] - rr), Math.min(half[n] - rr, val)));
          const n = p.map((val, m) => val - q[m]);
          const len = Math.hypot(...n) || 1;
          const o = q.map((val, m) => val + (n[m] / len) * rr);
          for (let m = 0; m < 3; m++) n[m] /= len;
          if (p[axis] > 0 && crown) {
            const A = o[a1] / half[a1];
            const B = o[a2] / half[a2];
            o[axis] += crown * (1 - A * A) * (1 - B * B);
            n[a1] += (n[axis] * 2 * crown * A * (1 - B * B)) / half[a1];
            n[a2] += (n[axis] * 2 * crown * B * (1 - A * A)) / half[a2];
          }
          const l2 = Math.hypot(...n) || 1;
          pos.push(...o);
          nor.push(n[0] / l2, n[1] / l2, n[2] / l2);
        }
      }
      for (let j = 0; j + 1 < nv; j++) {
        for (let i = 0; i + 1 < nu; i++) {
          const a = base + j * nu + i;
          const b = a + 1;
          const c = a + nu + 1;
          const e = a + nu;
          if (s > 0) idx.push(a, b, c, a, c, e);
          else idx.push(a, c, b, a, e, c);
        }
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  g.translate(x, y + h / 2, z);
  return g;
}

/** Точки скруглённого прямоугольника w × d в плоскости XZ с нормалями наружу: [x, z, nx, nz]. */
function roundRect(w, d, r, seg) {
  const rr = Math.max(0.0005, Math.min(r, w / 2 - 0.0005, d / 2 - 0.0005));
  const out = [];
  for (const [sx, sz, a0] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]]) {
    for (let i = 0; i <= seg; i++) {
      const a = ((a0 + i / seg) * Math.PI) / 2;
      const [nx, nz] = [Math.cos(a), Math.sin(a)];
      out.push([sx * (w / 2 - rr) + nx * rr, sz * (d / 2 - rr) + nz * rr, nx, nz]);
    }
  }
  return out;
}

/** Кант по скруглённому прямоугольнику w × d, лежит горизонтально; q — радиус шнура, y — его ось. */
export function rim(w, d, r, q, x = 0, y = 0, z = 0, { seg = 3, radial = 5 } = {}) {
  const pts = roundRect(w, d, r, seg);
  const pos = [];
  const nor = [];
  const idx = [];
  for (const [px, pz, nx, nz] of pts) {
    for (let k = 0; k < radial; k++) {
      const a = (k / radial) * Math.PI * 2;
      pos.push(px + nx * Math.cos(a) * q, Math.sin(a) * q, pz + nz * Math.cos(a) * q);
      nor.push(nx * Math.cos(a), Math.sin(a), nz * Math.cos(a));
    }
  }
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < radial; k++) {
      const a = i * radial + k;
      const b = i * radial + ((k + 1) % radial);
      const c = ((i + 1) % n) * radial + ((k + 1) % radial);
      const e = ((i + 1) % n) * radial + k;
      idx.push(a, b, c, a, c, e);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  g.translate(x, y, z);
  return g;
}

/**
 * Чаша, поддон или корпус со скруглёнными углами: прямоугольники w × d, натянутые друг за другом
 * по steps = [[отступ внутрь, высота, радиус угла, сдвиг по Z, отступ по глубине], …] — два последних
 * нужны, если чаша не по центру. Последний прямоугольник закрывается дном (или крышкой).
 * На изломах круче 35° грань остаётся чёткой, остальное — гладкое.
 */
export function shell(w, d, steps, x = 0, y = 0, z = 0, { seg = 4, close = true } = {}) {
  const loops = steps.map(([i, h, r, dz = 0, iz = i]) => roundRect(w - 2 * i, d - 2 * iz, r, SOFT ? seg : 1).map(([px, pz]) => [px, h, pz + dz]));
  const n = loops[0].length;
  const pos = [];
  const idx = [];
  const put = (loop) => {
    const at = pos.length / 3;
    for (const p of loop) pos.push(...p);
    return at;
  };
  const dir = (k) => Math.atan2(steps[k + 1][1] - steps[k][1], steps[k + 1][0] - steps[k][0]);
  let a = put(loops[0]);
  for (let k = 0; k + 1 < loops.length; k++) {
    if (k > 0) {
      let turn = Math.abs(dir(k) - dir(k - 1));
      if (turn > Math.PI) turn = 2 * Math.PI - turn;
      if (turn > 0.61) a = put(loops[k]);
    }
    const b = put(loops[k + 1]);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      idx.push(a + i, b + j, a + j, a + i, b + i, b + j);
    }
    a = b;
  }
  if (close) {
    const last = loops.at(-1);
    const c = put(last);
    const o = pos.length / 3;
    pos.push(0, last[0][1], steps.at(-1)[3] ?? 0);
    for (let i = 0; i < n; i++) idx.push(c + i, o, c + ((i + 1) % n));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.translate(x, y, z);
  return g;
}

/** Лист ткани: сетка по отметкам us × vs, место каждой точки — fn(u, v) → [x, y, z]. */
export function sheet(us, vs, fn) {
  const pos = [];
  const idx = [];
  for (const v of vs) for (const u of us) pos.push(...fn(u, v));
  const n = us.length;
  for (let j = 0; j + 1 < vs.length; j++) {
    for (let i = 0; i + 1 < n; i++) {
      const a = j * n + i;
      idx.push(a, a + n, a + n + 1, a, a + n + 1, a + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Отметки от a до b с n промежутками. */
export const marks = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);

/**
 * Подушка-наволочка: пухлая середина, поджатые края, заломы у углов. Стоит в плоскости XY лицом
 * на +Z, центр — в начале координат; dent — примятость верха («уголки вверх»), доля высоты.
 */
export function pillow(w, h, t, { nx = 8, ny = 6, dent = 0 } = {}) {
  if (!SOFT) return plainBox(w * 0.94, h * 0.94, t * 0.7, 0, -h * 0.47, 0);
  // отметки сгущены к краям: там поверхность круто уходит в шов
  const ease = (n) => marks(-1, 1, n).map((q) => Math.sin((q * Math.PI) / 2));
  const side = (s) =>
    sheet(ease(nx), s > 0 ? ease(ny).reverse() : ease(ny), (u, v) => {
      const full = ((1 - u ** 4) * (1 - v ** 4)) ** 0.42;
      const fold = 1 + 0.07 * Math.sin(u * 7 + v * 5) * (1 - full * 0.7);
      const mid = Math.exp(-((u / 0.34) ** 2)) * Math.max(0, v + 0.2);
      return [(w / 2) * u * (1 - 0.06 * (1 - v * v) * u * u), (h / 2) * v * (1 - 0.06 * (1 - u * u) * v * v) - dent * h * mid, (s * t * full * fold * (1 - dent * mid)) / 2];
    });
  const a = side(1).toNonIndexed();
  const b = side(-1).toNonIndexed();
  const g = new THREE.BufferGeometry();
  for (const k of ['position', 'normal']) g.setAttribute(k, new THREE.Float32BufferAttribute([...a.attributes[k].array, ...b.attributes[k].array], 3));
  return g;
}
