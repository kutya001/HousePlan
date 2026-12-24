/**
 * Поверхность материала в числах: светлота, высота (мм) и матовость каждой точки.
 * Рисунки textures.js и texturePack.js пишут сюда кирпичи, доски, волну кровли, а отсюда
 * получаются три картинки: цвет, рельеф (карта нормалей — считается по настоящей высоте,
 * а не по светлоте) и блеск. Всё бесшовно: правый край продолжает левый, низ — верх.
 * Без DOM и без three — модуль проверяют тесты в node.
 */
import { rng } from './random.js';

const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const mod = (n, m) => ((n % m) + m) % m;

export class Surface {
  /** @param period — размер фрагмента в метрах [по u, по v]; строка 0 — верх. */
  constructor(w, h, period, seed = 1) {
    this.w = w;
    this.h = h;
    /** миллиметров в точке по ширине и высоте */
    this.mx = (period[0] * 1000) / w;
    this.my = (period[1] * 1000) / h;
    this.W = period[0] * 1000;
    this.H = period[1] * 1000;
    this.r = rng(seed);
    this.a = new Float32Array(w * h).fill(1);
    this.z = new Float32Array(w * h);
    this.g = null;
  }

  /** Матовость точек (1 — как у материала, меньше — глаже): нужна не всем рисункам. */
  gloss(v = 1) {
    this.g ||= new Float32Array(this.w * this.h).fill(v);
    return this.g;
  }

  field() {
    return new Float32Array(this.w * this.h);
  }

  /**
   * Плавный шум от −amp до amp: cx × cy пятен на весь фрагмент. Прибавляется к out.
   * Разное число пятен по осям даёт вытянутые волокна.
   */
  noise(out, cx, cy, amp) {
    const { w, h, r } = this;
    cx = clamp(Math.round(cx), 1, w);
    cy = clamp(Math.round(cy), 1, h);
    const g = new Float32Array(cx * cy);
    for (let i = 0; i < g.length; i++) g[i] = (r() * 2 - 1) * amp;
    const x0 = new Uint16Array(w);
    const x1 = new Uint16Array(w);
    const fx = new Float32Array(w);
    for (let x = 0; x < w; x++) {
      const p = (x / w) * cx;
      const i = Math.floor(p);
      x0[x] = i;
      x1[x] = (i + 1) % cx;
      fx[x] = smooth(p - i);
    }
    const row = new Float32Array(cx);
    for (let y = 0, k = 0; y < h; y++) {
      const p = (y / h) * cy;
      const j = Math.floor(p);
      const t = smooth(p - j);
      const a = j * cx;
      const b = ((j + 1) % cy) * cx;
      for (let i = 0; i < cx; i++) row[i] = g[a + i] + (g[b + i] - g[a + i]) * t;
      if (cx === w) for (let x = 0; x < w; x++, k++) out[k] += row[x];
      else
        for (let x = 0; x < w; x++, k++) {
          const v = row[x0[x]];
          out[k] += v + (row[x1[x]] - v) * fx[x];
        }
    }
    return out;
  }

  /** Облачный шум: пятна size мм, внутри них всё мельче и слабее. */
  clouds(out, size, amp, octaves = 4) {
    for (let i = 0; i < octaves; i++) {
      const s = size / 2 ** i;
      if (s < Math.min(this.mx, this.my) * 0.9) break;
      this.noise(out, this.W / s, this.H / s, amp / 1.9 ** i);
    }
    return out;
  }

  /** Прибавить к светлоте, высоте. */
  add(out, field, k = 1) {
    for (let i = 0; i < out.length; i++) out[i] += field[i] * k;
  }

  /** Обойти точки: fn(x мм, y мм, номер). */
  each(fn) {
    const { w, h, mx, my } = this;
    for (let y = 0, i = 0; y < h; y++) {
      const ym = (y + 0.5) * my;
      for (let x = 0; x < w; x++, i++) fn((x + 0.5) * mx, ym, i);
    }
  }

  /**
   * Раскладка кирпичей, плиток, досок. Каждая — { x, y, w, h (мм), tone, … }:
   *  lift — выше соседей, мм; tx, ty — перекос, мм от края до края;
   *  ox, oy — сдвиг узора (у каждой доски свои волокна); turn — волокна поперёк; k — сила узора.
   * o: { gap — шов; bevel — ширина фаски; depth — глубина шва; joint — светлота шва;
   *      radius — скругление углов; ends: false — без торцов (доска без стыков по длине); fa, fz — узор светлоты и высоты; edge, edgeAmp — неровный край;
   *      face, seam — матовость лица и шва }. Размеры — мм.
   */
  cells(list, o) {
    const { w, h, mx, my, a, z } = this;
    const { gap = 0, bevel = 2, depth = 2, joint = 0.7, radius = 0, ends = true, fa, fz, edge, edgeAmp = 0, face, seam = 1 } = o;
    const g = face == null ? this.g : this.gloss();
    const aa = (mx + my) / 2;
    const slope = Math.max(bevel, aa);
    for (const c of list) {
      const x0 = Math.round(c.x / mx);
      const x1 = Math.round((c.x + c.w) / mx);
      const y0 = Math.round(c.y / my);
      const y1 = Math.round((c.y + c.h) / my);
      const { tone = 1, lift = 0, tx = 0, ty = 0, ox = 0, oy = 0, turn = false, k: force = 1 } = c;
      for (let yy = y0; yy < y1; yy++) {
        const row = mod(yy, h) * w;
        const py = (yy + 0.5) * my - c.y;
        const dy = !ends && c.h > c.w ? Infinity : Math.min(py, c.h - py);
        const tiltY = (py / c.h - 0.5) * ty + lift;
        const fy = mod(yy + oy, h) * w;
        const gx = turn ? mod(yy + ox, w) : 0;
        for (let xx = x0; xx < x1; xx++) {
          const i = row + (xx < 0 ? xx + w : xx >= w ? xx - w : xx);
          const px = (xx + 0.5) * mx - c.x;
          const dx = !ends && c.w > c.h ? Infinity : Math.min(px, c.w - px);
          let d = dx < dy ? dx : dy;
          if (radius && dx < radius && dy < radius) d = radius - Math.hypot(radius - dx, radius - dy);
          if (edge) d += edge[i] * edgeAmp;
          d -= gap / 2;
          const s = turn ? mod(xx + oy, h) * w + gx : fy + mod(xx + ox, w);
          const face1 = tone + (fa ? fa[s] * force : 0);
          const ka = d >= aa / 2 ? 1 : d <= -aa / 2 ? 0 : d / aa + 0.5;
          a[i] = joint + (face1 - joint) * ka;
          const kz = d >= slope ? 1 : d <= 0 ? 0 : smooth(d / slope);
          z[i] = (kz - 1) * depth + kz * (tiltY + (px / c.w - 0.5) * tx + (fz ? fz[s] * force : 0));
          if (g && face != null) g[i] = seam + (face - seam) * ka;
        }
      }
    }
  }

  /**
   * Ряды кусков разной длины (доски, камни, брусчатка): заполняют весь фрагмент.
   * rows — число рядов; sizes(r) — длина очередного куска, мм; make(r, ряд) — свойства куска.
   */
  courses(rows, sizes, make) {
    const { W, H, w, h, r } = this;
    const out = [];
    const rh = H / rows;
    for (let j = 0; j < rows; j++) {
      const lens = [];
      let sum = 0;
      while (sum < W) {
        const l = sizes(r, j);
        lens.push(l);
        sum += l;
      }
      const k = W / sum;
      let x = r() * W * 0.5;
      for (const l of lens) {
        out.push({ x: x >= W ? x - W : x, y: j * rh, w: l * k, h: rh, ox: (r() * w) | 0, oy: (r() * h) | 0, ...make(r, j) });
        x += l * k;
      }
    }
    return out;
  }

  /**
   * Древесина, волокна вдоль X: годичные кольца (стрелы и овалы, а не ровные полосы),
   * тонкие волокна, поры и сучки. Возвращает { a — добавка к светлоте, z — мм }.
   * rings — колец на весь фрагмент; warp — насколько узор гуляет (в кольцах); ring, fibre — их сила.
   * Узор брать со сдвигом для каждой доски — тогда одинаковых досок нет.
   */
  wood({ rings = 26, warp = 3.2, knots = 5, knot = 11, ring = 0.13, fibre = 0.035, pores = 1, relief = 0.12 } = {}) {
    const { w, h, mx, my, r } = this;
    const a = this.field();
    const z = this.field();
    const flow = this.field();
    // рисунок колец: линии уровня вытянутых пятен
    this.noise(flow, this.W / 900, this.H / 110, warp);
    this.noise(flow, this.W / 380, this.H / 45, warp * 0.3);
    const force = this.field();
    this.noise(force, this.W / 500, this.H / 60, 0.5);
    const strands = this.field();
    this.noise(strands, this.W / 420, h, fibre * 0.75);
    this.noise(strands, this.W / 110, h, fibre * 0.6);
    this.noise(strands, this.W / 700, this.H / 14, fibre * 0.6);
    const list = [];
    for (let i = 0; i < knots; i++) list.push({ x: r() * this.W, y: r() * this.H, s: knot * (0.45 + r() * 0.75) });
    const shift = this.field(); // насколько волокна раздвинуты сучком, мм
    const dark = this.field();
    for (const k of list) {
      const rx = Math.ceil((k.s * 9) / mx);
      const ry = Math.ceil((k.s * 7) / my);
      const cx = Math.round(k.x / mx);
      const cy = Math.round(k.y / my);
      for (let y = -ry; y <= ry; y++)
        for (let x = -rx; x <= rx; x++) {
          const i = mod(cy + y, h) * w + mod(cx + x, w);
          const dx = (x * mx) / k.s;
          const dy = (y * my) / k.s;
          const push = Math.exp(-(dx * dx) / 9 - (dy * dy) / 7) * 1.5;
          const ady = Math.abs(dy);
          shift[i] = -Math.sign(dy) * Math.min(ady, push) * k.s;
          const d = Math.hypot(dx / 1.25, dy);
          if (d < 1.5) dark[i] = smooth((1.5 - d) / 0.75) * (0.75 + 0.25 * Math.sin(d * 11));
        }
    }
    const perMm = rings / this.H;
    for (let y = 0, i = 0; y < h; y++) {
      const ym = (y + 0.5) * my;
      for (let x = 0; x < w; x++, i++) {
        const v = (ym + shift[i]) * perMm + flow[i];
        const p = v - Math.floor(v);
        // весенняя древесина светлая, к осени темнеет и обрывается
        const late = p < 0.88 ? (p / 0.88) ** 3 : (1 - p) / 0.12;
        const f = 0.55 + force[i];
        a[i] = ring * 0.3 - late * ring * f + strands[i] - dark[i] * 0.3;
        z[i] = (-late * f - dark[i] * 1.5) * relief + strands[i] * relief * 6;
      }
    }
    if (pores) {
      const n = (this.W * this.H * pores) / 700;
      for (let i = 0; i < n; i++) {
        const y = ((r() * h) | 0) * w;
        const x = (r() * w) | 0;
        const len = Math.max(1, Math.round((8 + r() * 26) / mx));
        const d = 0.02 + r() * 0.05;
        for (let j = 0; j < len; j++) {
          const k = y + ((x + j) % w);
          a[k] -= d;
          z[k] -= d * relief * 14;
        }
      }
    }
    return { a, z };
  }

  /**
   * Россыпь камешков, кочек, ворсинок: n штук радиусом size(r) мм, верхние закрывают нижние.
   * tone(r) — светлота; high — высота в долях радиуса.
   */
  pebbles(n, size, tone, { high = 0.7, edge = 0.22, squeeze = 0.35 } = {}) {
    const { w, h, mx, my, a, z, r } = this;
    for (let i = 0; i < n; i++) {
      const s = size(r);
      const t = tone(r);
      const q = 1 - r() * squeeze;
      const ang = r() * Math.PI;
      const c = Math.cos(ang);
      const sn = Math.sin(ang);
      const X = r() * w;
      const Y = r() * h;
      const base = s * high * (0.3 + r() * 0.5);
      const rx = Math.ceil(s / mx);
      const ry = Math.ceil(s / my);
      for (let y = Math.floor(Y - ry); y <= Y + ry; y++)
        for (let x = Math.floor(X - rx); x <= X + rx; x++) {
          const dx = (x + 0.5 - X) * mx;
          const dy = (y + 0.5 - Y) * my;
          const u = (dx * c + dy * sn) / s;
          const v = (dy * c - dx * sn) / (s * q);
          const d = u * u + v * v;
          if (d >= 1) continue;
          const top = Math.sqrt(1 - d) * s * high * 0.7 + base;
          const k = mod(y, h) * w + mod(x, w);
          if (top <= z[k]) continue;
          z[k] = top;
          a[k] = t - edge * d * d;
        }
    }
  }
}

const srgb = (v) => clamp(Math.round(v * 255), 0, 255);

/**
 * Картинка цвета: оттенки серого со средней светлотой tone (цвет даёт материал).
 * warm — тёмные места теплее светлых: волокна дерева коричневые, а не грязно-серые.
 * @returns {Uint8ClampedArray} RGBA
 */
export function colorPixels(s, tone, warm = 0) {
  const { a } = s;
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += a[i];
  const k = tone ? (tone * a.length) / sum : 1;
  const lut = new Uint32Array(1025);
  for (let i = 0; i <= 1024; i++) {
    const v = i / 1024;
    lut[i] = (255 << 24) | (srgb(v ** (1 + warm)) << 16) | (srgb(v) << 8) | srgb(v ** (1 - warm));
  }
  const out = new Uint32Array(a.length);
  for (let i = 0; i < a.length; i++) {
    const v = a[i] * k * 1024;
    out[i] = lut[v < 0 ? 0 : v > 1024 ? 1024 : v | 0];
  }
  return new Uint8ClampedArray(out.buffer);
}

/** Карта нормалей по высоте: наклон настоящий — высота и шаг точек в миллиметрах. */
export function normalPixels(s, strength = 1) {
  const { w, h, z, mx, my } = s;
  const out = new Uint32Array(w * h);
  const kx = strength / (2 * mx);
  const ky = strength / (2 * my);
  for (let y = 0, i = 0; y < h; y++) {
    const up = (y ? y - 1 : h - 1) * w;
    const down = (y < h - 1 ? y + 1 : 0) * w;
    for (let x = 0; x < w; x++, i++) {
      const l = y * w + (x ? x - 1 : w - 1);
      const r = y * w + (x < w - 1 ? x + 1 : 0);
      // строка 0 — верх, поэтому по высоте знак обратный
      const nx = (z[l] - z[r]) * kx;
      const ny = (z[down + x] - z[up + x]) * ky;
      const k = 127 / Math.sqrt(nx * nx + ny * ny + 1);
      out[i] = (255 << 24) | ((k + 128) << 16) | ((ny * k + 128.5) << 8) | (nx * k + 128.5);
    }
  }
  return new Uint8ClampedArray(out.buffer);
}

/** Карта блеска: зелёный канал — множитель к шероховатости материала. */
export function roughPixels(s) {
  const g = s.gloss();
  const out = new Uint32Array(g.length);
  for (let i = 0; i < g.length; i++) {
    const v = srgb(g[i]);
    out[i] = (255 << 24) | (v << 16) | (v << 8) | v;
  }
  return new Uint8ClampedArray(out.buffer);
}
