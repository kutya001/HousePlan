/**
 * Дополнительные процедурные текстуры: отделка стен (брус, бревно, вагонка, плитка,
 * обои, панели), кровля (фальц, профнастил, шифер, ондулин, мембрана, зелёная),
 * заборы, мебель (дерево, ткань) и грунт.
 * Правила те же, что в textures.js: оттенки серого, цвет даёт материал; высота — в миллиметрах.
 */
import { registerPatterns, glazed } from './textures.js';

/** Брус и бревно: длинные венцы, у каждого свои волокна. */
function beams(s, rows, wood, look) {
  const g = s.wood(wood);
  const list = s.courses(rows, () => s.W, (r) => ({ tone: 1 - r() * 0.09, k: 0.8 + r() * 0.4 }));
  for (const b of list) b.x = s.r() * s.W;
  s.cells(list, { fa: g.a, fz: g.z, ends: false, ...look });
  // продольные трещины усушки
  const { w, h, mx, a, z, r } = s;
  for (let i = 0; i < rows * 5; i++) {
    const len = (120 + r() * 500) / mx;
    const x = (r() * w) | 0;
    let y = r() * h;
    for (let j = 0; j < len; j++) {
      const k = ((y | 0) % h) * w + ((x + j) % w);
      const t = Math.sin((j / len) * Math.PI);
      a[k] -= 0.2 * t;
      z[k] -= 1.6 * t;
      y += (r() - 0.5) * 0.35;
      if (y < 0) y += h;
    }
  }
}

/** Волны вдоль ската: профиль wave(0…1) → 0…1, шаг pitch мм, высота high мм. */
function waves(s, pitch, high, wave, dip) {
  const { a, z } = s;
  s.each((x, y, i) => {
    const v = wave((x / pitch) % 1);
    z[i] += v * high;
    a[i] *= 1 - dip * (1 - v);
  });
}

/** Нахлёст листов: кромка верхнего листа и тень под ней. */
function lap(s, thick, dark) {
  const { a, z, H } = s;
  s.each((x, y, i) => {
    z[i] += (y / H) * thick;
    a[i] *= 1 - dark * Math.exp(-y / 14) - (y > H - 6 ? dark * 0.5 : 0);
  });
}

const cosine = (u) => 0.5 - 0.5 * Math.cos(u * Math.PI * 2);

registerPatterns({
  // ── стены ──
  timber: {
    period: [3.6, 1.2],
    px: [1024, 448],
    tone: 0.91,
    warm: 0.28,
    paint(s) {
      beams(s, 8, { rings: 26, warp: 3, knots: 12, knot: 15, ring: 0.1, fibre: 0.035, relief: 0.3 }, { gap: 3, bevel: 14, depth: 11, joint: 0.5 });
    },
  },
  log: {
    period: [3.6, 0.96],
    px: [1024, 384],
    tone: 0.849,
    warm: 0.28,
    paint(s) {
      beams(s, 4, { rings: 18, warp: 2.6, knots: 9, knot: 17, ring: 0.09, fibre: 0.04, relief: 0.3 }, { gap: 0, bevel: 1, depth: 0 });
      const { a, z } = s;
      s.each((x, y, i) => {
        const t = ((y % 240) / 240) * 2 - 1;
        const c = Math.sqrt(Math.max(0, 1 - t * t * 0.94));
        z[i] += c * 78;
        // в пазу между венцами темно
        a[i] *= 0.52 + 0.48 * Math.min(1, c * 1.9) ** 1.5;
      });
    },
  },
  // вагонка: доски 10 см стоя, канавка между ними
  wood: {
    period: [0.8, 2.4],
    px: [512, 512],
    tone: 0.923,
    warm: 0.28,
    paint(s) {
      // волокна вдоль доски, то есть вверх: узор считается лёжа на квадратном холсте
      const g = s.wood({ rings: 22, warp: 2.6, knots: 9, knot: 9, ring: 0.1, fibre: 0.035, relief: 0.16 });
      const list = [];
      for (let x = 0; x < 8; x++) list.push({ x: x * 100, y: s.r() * s.H, w: 100, h: s.H, turn: true, tone: 1 - s.r() * 0.1, k: 0.8 + s.r() * 0.4, ox: (s.r() * s.w) | 0, oy: (s.r() * s.h) | 0 });
      s.cells(list, { gap: 4, bevel: 5, depth: 5, joint: 0.55, ends: false, fa: g.a, fz: g.z });
    },
  },
  walltile: {
    period: [1.2, 1.2],
    px: [512, 512],
    tone: 0.96,
    shine: true,
    paint(s) {
      glazed(s, 300, 0.03);
    },
  },
  // обои: тиснёный медальон в шахматном порядке по мелкому рубчику
  wallpaper: {
    period: [0.53, 0.53],
    px: [384, 384],
    tone: 0.95,
    paint(s) {
      const { a, z } = s;
      const n = 4;
      const cw = s.W / n;
      s.noise(z, s.w / 2, s.h / 2, 0.05);
      s.each((x, y, i) => {
        const row = Math.floor(y / cw);
        const u = ((x / cw + (row % 2) * 0.5) % 1) - 0.5;
        const v = (y / cw) % 1 - 0.5;
        const d = Math.hypot(u / 0.21, v / 0.36);
        // лепестковый контур: ободок, внутри — сердцевина
        const ang = Math.atan2(v, u);
        const rim = d - 0.08 * Math.cos(ang * 6);
        const k = Math.max(0, 1 - Math.abs(rim - 0.85) * 7) + Math.max(0, 1 - rim * 2.4);
        const m = Math.min(1, k);
        a[i] = 1 - 0.055 * m;
        z[i] += 0.28 * m + 0.04 * Math.sin((y / 2.76) * Math.PI);
      });
    },
  },
  panels: {
    period: [2.4, 1.2],
    px: [1024, 512],
    tone: 0.937,
    paint(s) {
      const fa = s.clouds(s.field(), 260, 0.012, 3);
      s.noise(fa, s.w, s.h, 0.012);
      const list = [];
      for (let y = 0; y < 2; y++)
        for (let x = 0; x < 4; x++) list.push({ x: x * 600, y: y * 600, w: 600, h: 600, tone: 1 - s.r() * 0.05, tx: (s.r() - 0.5) * 3, ty: (s.r() - 0.5) * 3 });
      s.cells(list, { gap: 9, bevel: 3, depth: 14, joint: 0.42, fa });
    },
  },
  blockwork: {
    period: [2.5, 1],
    px: [768, 320],
    tone: 0.957,
    paint(s) {
      const fa = s.clouds(s.field(), 120, 0.02, 4);
      s.noise(fa, s.w, s.h, 0.035);
      const fz = s.clouds(s.field(), 30, 0.5, 3);
      const list = s.courses(4, () => 625, (r) => ({ tone: 1 - r() * 0.08, lift: r() * 1.2, tx: (r() - 0.5) * 2 }));
      list.forEach((c, i) => (c.x = (i % 4) * 625 + (Math.floor(i / 4) % 2) * 312));
      s.cells(list, { gap: 5, bevel: 3, depth: 3, joint: 0.8, fa, fz });
    },
  },
  // ── кровля ──
  // фальц: картины 55 см, стоячий гребень, металл чуть «играет»
  seam: {
    period: [1.1, 2.4],
    px: [512, 256],
    tone: 0.932,
    shine: true,
    paint(s) {
      const { a, z } = s;
      s.noise(z, 4, 6, 1.4);
      s.noise(a, 4, 5, 0.012);
      const g = s.gloss(0.8);
      s.noise(g, 9, 9, 0.06);
      s.each((x, y, i) => {
        const d = Math.abs((x % 550) - 275);
        const rib = d < 5 ? 1 : d < 13 ? 1 - ((d - 5) / 8) ** 2 : 0;
        z[i] += rib * 16;
        a[i] *= d < 5 ? 1.05 : d < 24 ? 0.8 + 0.2 * ((d - 5) / 19) : 1;
      });
    },
  },
  // профнастил: трапеция 20 мм
  profsheet: {
    period: [0.4, 2],
    px: [128, 128],
    tone: 0.858,
    shine: true,
    paint(s) {
      const g = s.gloss(0.85);
      s.noise(s.a, 2, 5, 0.015);
      s.noise(g, 4, 8, 0.06);
      waves(s, 200, 20, (u) => (u < 0.36 ? 1 : u < 0.5 ? 1 - (u - 0.36) / 0.14 : u < 0.86 ? 0 : (u - 0.86) / 0.14), 0.24);
    },
  },
  slate: {
    period: [1.2, 1.75],
    px: [384, 384],
    tone: 0.86,
    paint(s) {
      s.clouds(s.a, 500, 0.06, 5);
      s.noise(s.a, s.w, s.h, 0.03);
      s.noise(s.z, s.w / 2, s.h / 2, 0.3);
      waves(s, 150, 38, cosine, 0.24);
      lap(s, 8, 0.4);
    },
  },
  ondulin: {
    period: [0.95, 2],
    px: [384, 256],
    tone: 0.835,
    paint(s) {
      s.clouds(s.a, 300, 0.03, 3);
      s.noise(s.a, s.w, s.h, 0.03);
      s.noise(s.z, s.w / 2, s.h, 0.4);
      waves(s, 95, 30, cosine, 0.28);
      lap(s, 6, 0.35);
    },
  },
  // мембрана: сварные швы полотен, лёгкие складки
  membrane: {
    period: [4, 2],
    px: [512, 256],
    tone: 0.944,
    paint(s) {
      const { a, z } = s;
      s.clouds(a, 900, 0.02, 4);
      s.noise(z, 9, 5, 1.6);
      s.noise(z, 256, 128, 0.25);
      s.each((x, y, i) => {
        if (y < 60) z[i] += 3;
        a[i] *= 1 - 0.12 * Math.exp(-Math.abs(y - 60) / 8) - 0.05 * Math.exp(-y / 8);
      });
    },
  },
  // зелёная кровля: подушки седума
  sedum: {
    period: [1.6, 1.6],
    px: [512, 512],
    tone: 0.846,
    relief: 0.7,
    paint(s) {
      const patch = s.clouds(s.field(), 500, 0.1, 3);
      s.a.fill(0.62);
      s.pebbles(
        2600,
        (r) => 14 + r() * 30,
        (r) => 0.96 - r() * 0.22,
        { high: 0.6, edge: 0.24, squeeze: 0.3 },
      );
      s.pebbles(
        11000,
        (r) => 4 + r() * 7,
        (r) => 1 - r() * 0.3,
        { high: 2.6, edge: 0.16, squeeze: 0.6 },
      );
      s.add(s.a, patch);
    },
  },
  // ── заборы ──
  picket: {
    period: [0.3, 2],
    px: [96, 128],
    tone: 0,
    paint(s) {
      const { a, z } = s;
      s.each((x, y, i) => {
        const u = x / 200;
        const k = u < 1 ? Math.min(1, Math.min(u, 1 - u) * 8) : -1;
        a[i] = k < 0 ? 0.05 : 0.78 + 0.18 * k;
        z[i] = k < 0 ? 0 : 8 + 8 * k;
      });
      s.noise(a, 24, 3, 0.03);
    },
  },
  // ── мебель ──
  // древесина без швов досок: кольца, волокна, изредка сучок
  woodgrain: {
    period: [2, 1],
    px: [1024, 512],
    tone: 0.886,
    warm: 0.26,
    paint(s) {
      const g = s.wood({ rings: 22, warp: 3, knots: 3, knot: 8, ring: 0.14, fibre: 0.045, relief: 0.08 });
      s.add(s.a, g.a);
      s.add(s.z, g.z);
      s.noise(s.a, 3, 8, 0.03);
    },
  },
  // ткань обивки: полотняное переплетение, нити разной толщины
  fabric: {
    period: [0.4, 0.4],
    px: [512, 512],
    tone: 0.872,
    paint(s) {
      const { a, z, w, h, r } = s;
      const n = 80; // нитей на фрагмент — шаг 5 мм
      const warp = Float32Array.from({ length: n }, () => 1 - r() * 0.12);
      const weft = Float32Array.from({ length: n }, () => 1 - r() * 0.12);
      const slub = s.noise(s.field(), 10, h / 3, 0.035);
      for (let y = 0, i = 0; y < h; y++) {
        const v = (y / h) * n;
        const j = v | 0;
        const fv = v - j - 0.5;
        for (let x = 0; x < w; x++, i++) {
          const u = (x / w) * n;
          const k = u | 0;
          const fu = u - k - 0.5;
          // где основа поверх утка — нить круглится поперёк и ныряет по длине
          const over = (k + j) & 1;
          const across = over ? fu : fv;
          const along = over ? fv : fu;
          const top = (1 - across * across * 3.2) * (1 - along * along * 1.6);
          a[i] = (over ? warp[k] : weft[j]) * (0.74 + 0.26 * top) + slub[i];
          z[i] = top * 0.7;
        }
      }
      s.noise(a, w, h, 0.03);
      s.noise(a, 6, 6, 0.012);
    },
  },
  soil: {
    period: [2, 2],
    px: [512, 512],
    tone: 0.864,
    relief: 0.8,
    paint(s) {
      s.a.fill(0.84);
      s.clouds(s.z, 200, 5, 4);
      // комочки: мелочь сплошь, крупные изредка
      s.pebbles(
        5200,
        (r) => 5 + r() ** 4 * 15,
        (r) => 0.96 - r() * 0.16,
        { high: 0.7, edge: 0.12, squeeze: 0.5 },
      );
      s.clouds(s.a, 500, 0.06, 6);
      s.noise(s.a, s.w, s.h, 0.05);
    },
  },
});
