/**
 * Подробные модели основной мебели: диваны и кресло, столы и стулья, шкаф, комод, тумбочка,
 * стеллаж, ТВ-тумба, ковёр, кровати. Подключаются к общему набору в buildItems.js.
 * Локальная система: X — ширина, Y — вверх, Z — глубина; «спинка» на −Z.
 * Высота сидений и лежанок согласована с character/seats.js.
 */
import { box as plainBox, cylinder } from '../meshUtils.js';
import {
  WOOD, DARK, WHITE, METAL, LINEN, fine, box, zcyl, xcyl, lathe, tube, rod, place, card, relief, slabFront, panelFront, pull, knob, puff, rim, sheet, marks, pillow, lighten, darken,
} from './itemParts.js';
import { MATTE, GLOSS, CLOTH, accent, bookRow, bookPile, vase, potPlant, fruitBowl, mug, photoFrame, tableLamp, alarmClock, basket, throwPillow, tray } from './itemsDecor.js';

const PAIR = [-1, 1];
const fabric = { kind: 'fabric' };
const SCREEN = '#0b0d10';
const FRAME = '#a88a6a'; // дерево кровати

const corners = (w, d, inset, fn) => {
  for (const sx of PAIR) for (const sz of PAIR) fn(sx * (w / 2 - inset), sz * (d / 2 - inset), sx, sz);
};

/** Точёная ножка: внизу уже, чуть отклонена к углу. */
const leg = (add, x, z, h, sx, sz, color = WOOD, r = 0.02) => add(rod([x + sx * 0.012, 0, z + sz * 0.012], [x, h, z], r * 0.62, fine() ? 10 : 6, r), color);

/**
 * Мягкая часть дивана: подушки сидений и спинок на участке шириной inner с центром cx.
 * zBack — передняя грань спинки, depth — глубина сиденья, y — верх основания.
 */
function cushions(add, cx, inner, zBack, depth, y, h, soft) {
  const n = Math.max(1, Math.round(inner / 0.75));
  const gap = 0.008;
  const cw = (inner - gap * (n - 1)) / n;
  const bh = Math.max(0.2, h * 0.42);
  for (let i = 0; i < n; i++) {
    const x = cx - inner / 2 + cw / 2 + i * (cw + gap);
    const sd = depth - 0.012;
    add(puff(cw, 0.155, sd, x, y, zBack + depth / 2, { r: 0.045, crown: 0.022 }), soft, fabric);
    // спинка чуть откинута и пухлая спереди
    add(place(puff(cw - 0.012, bh, 0.15, 0, 0, 0, { r: 0.055, crown: 0.03, axis: 2 }), x, y + 0.158, zBack + 0.072, { rx: -0.08 }), soft, fabric);
    if (!fine()) continue;
    // отстрочка по верхнему и нижнему краю сиденья
    for (const q of [0.03, 0.125]) add(rim(cw - 0.004, sd - 0.004, 0.045, 0.004, x, y + q, zBack + depth / 2, { seg: 2, radial: 4 }), soft, fabric);
  }
}

/** Кант по переднему ребру подлокотника: лежит на середине скругления. y — низ, z — передняя плоскость. */
function armPiping(aw, armH, x, y, z, r = 0.055) {
  const k = r * 0.293; // отступ точки под 45° на четверти круга
  return place(rim(aw - 2 * k, armH - 2 * k, r - k, 0.0045, 0, 0, 0, { radial: 4 }), x, y + armH / 2, z - k, { rx: Math.PI / 2 });
}

/** Диван или кресло: ножки, основание, подлокотники, спинка, отдельные подушки. */
function sofa(add, w, d, h, c, pillows) {
  const legH = 0.09;
  const aw = Math.min(0.17, w * 0.17);
  const back = Math.min(0.2, d * 0.24);
  const inner = w - 2 * aw;
  corners(w, d, 0.07, (x, z, sx, sz) => leg(add, x, z, legH + 0.01, sx, sz));
  add(puff(w - 0.012, 0.15, d - 0.012, 0, legH, 0, { r: 0.025, crown: 0, mid: 0 }), c);
  const armH = h * 0.66 - legH - 0.004;
  for (const s of PAIR) {
    const x = s * (w / 2 - aw / 2);
    add(puff(aw, armH, d, x, legH + 0.004, 0, { r: 0.055, crown: 0.01, mid: 1 }), c);
    // кант по передней стенке подлокотника
    if (fine()) add(armPiping(aw, armH, x, legH + 0.004, d / 2), c);
  }
  add(puff(inner + 0.05, h - legH, back, 0, legH, -d / 2 + back / 2, { r: 0.065, crown: 0.008 }), c);
  cushions(add, 0, inner - 0.006, -d / 2 + back, d - back, legH + 0.155, h, lighten(c, 0.08));
  pillows(legH + 0.155 + 0.16, inner / 2, -d / 2 + back + 0.17);
}

/** Плед, перекинутый через подлокотник: x — центр подлокотника, aw — его ширина, y — верх. */
function armThrow(add, x, y, aw, zc, color) {
  if (!fine()) return;
  const W = 0.36;
  const half = aw / 2 + 0.008;
  const R = 0.05;
  const fall = 0.3;
  // u — вдоль дивана (по Z), v — поперёк подлокотника: внутрь на сиденье и наружу вниз
  const g = sheet(marks(W / 2, -W / 2, 8), [-half - 0.14, -half - 0.03, -half + 0.03, 0, half - 0.04, half, half + 0.08, half + 0.18, half + fall], (u, v) => {
    const over = Math.max(0, Math.abs(v) - (half - R));
    const down = over < R ? (over * over) / (2 * R) : over - R / 2;
    const px = Math.sign(v) * Math.min(Math.abs(v), half);
    const wave = 0.006 * Math.sin(u * 34) * Math.min(1, down / 0.1);
    return [x + px + Math.sign(v) * wave, y + 0.014 - down, zc + u * (1 + down * 0.12)];
  });
  add(g, color, CLOTH);
  // бахрома по наружному краю
  const n = 22;
  for (let i = 0; i < n; i++) {
    const u = -W / 2 + (W * (i + 0.5)) / n;
    const q = Math.sin(u * 34) * 0.006;
    add(place(card(0.007, 0.045, 0, 0, 0), x + half + q, y + 0.014 - fall + R / 2 - R - 0.04 + 0.03, zc + u * 1.03, { ry: Math.PI / 2 }), lighten(color, 0.25), CLOTH);
  }
}

/** Ткань по матрасу: точка в u от середины и v от изголовья, свисает по бокам и в ногах. */
function overBed(half, len, z0, top, R = 0.05) {
  const fall = (q, edge) => {
    const over = q - (edge - R);
    if (over <= 0) return [q, 0];
    const a = Math.min(over / R, Math.PI / 2);
    return [edge - R + R * Math.sin(a), R * (1 - Math.cos(a)) + Math.max(0, over - (R * Math.PI) / 2)];
  };
  return (u, v, lift = 0) => {
    const [x, dx] = fall(Math.abs(u), half + lift);
    const [z, dz] = fall(v, len + lift);
    const hang = Math.max(dx, dz);
    const puffy = 0.009 * Math.sin(u * 7 + v * 3) + 0.007 * Math.sin(v * 9 - u * 4) + 0.004 * Math.sin(u * 17 + v * 11);
    const loose = Math.min(1, hang / 0.12);
    return [
      Math.sign(u) * (x + (dx > R ? 0.006 * (1 + Math.sin(v * 19)) * loose : 0)),
      top + lift - hang + puffy * (1 - loose),
      z0 + z + (dz > R ? 0.006 * (1 + Math.sin(u * 19)) * loose : 0),
    ];
  };
}

/** Кровать: рама, мягкое стёганое изголовье, матрас, одеяло с отворотом, плед и подушки. */
function bed(add, w, d, h, c, pillows) {
  const duvet = c === WHITE ? '#8fa3b8' : darken(c);
  const head = h + 0.5; // верх изголовья
  const rail = 0.3;
  const top = h + 0.012; // верх матраса
  corners(w, d, 0.06, (x, z) => add(box(0.06, 0.1, 0.06, x, 0, z), FRAME));
  add(box(w, rail - 0.1, d - 0.02, 0, 0.1, 0.01, 0.012), FRAME);
  add(box(w, head, 0.06, 0, 0, -d / 2 + 0.03, 0.012), FRAME);
  const half = w / 2 - 0.03;
  const zh = -d / 2 + 0.1; // от изголовья
  const md = d / 2 - 0.05 - zh;
  const pw = (w - 0.16 - (pillows - 1) * 0.06) / pillows;
  if (!fine()) {
    add(plainBox(w - 0.12, 0.5, 0.05, 0, h - 0.06, -d / 2 + 0.085), c);
    add(plainBox(2 * half, top - rail, md, 0, rail, zh + md / 2), LINEN);
    for (let i = 0; i < pillows; i++) add(plainBox(pw, 0.12, 0.38, -w / 2 + 0.08 + pw / 2 + i * (pw + 0.06), top, -d / 2 + 0.33), LINEN);
    add(plainBox(w + 0.02, 0.055, d * 0.68, 0, top, d * 0.15), duvet, fabric);
    add(plainBox(w + 0.02, 0.2, 0.03, 0, rail + 0.02, d / 2 - 0.02), duvet, fabric);
    return;
  }
  headboard(add, w - 0.1, head - (h - 0.08) - 0.05, 0.062, h - 0.08, -d / 2 + 0.058, c);
  add(puff(2 * half, top - rail, md, 0, rail, zh + md / 2, { r: 0.05, crown: 0.004 }), LINEN);
  add(rim(2 * half + 0.002, md + 0.002, 0.05, 0.005, 0, top - 0.03, zh + md / 2, { radial: 4 }), LINEN);

  // спальные подушки лежат внахлёст с изголовьем, перед ними — декоративные
  for (let i = 0; i < pillows; i++) {
    const x = -w / 2 + 0.08 + pw / 2 + i * (pw + 0.06);
    add(place(pillow(pw, 0.44, 0.17, { dent: 0.02 }), x, top + 0.115, zh + 0.23, { rx: -1.18, ry: (i - (pillows - 1) / 2) * 0.05 }), LINEN);
  }
  const tone = accent(c, 1);
  if (pillows > 1) {
    for (const s of PAIR) throwPillow(add, s * w * 0.21, top + 0.03, zh + 0.46, 0.42, s < 0 ? tone : lighten(tone, 0.45), { lean: 0.62, rz: s * 0.05, t: 0.14 });
  } else throwPillow(add, 0.04, top + 0.03, zh + 0.45, 0.38, tone, { lean: 0.62, rz: 0.06, t: 0.13 });

  // одеяло: от подушек до ног, свисает до рамы; край у подушек отвёрнут светлой стороной
  const z0 = zh + 0.56;
  const len = d / 2 - 0.035 - z0;
  const drop = top - rail - 0.045;
  const lay = overBed(half + 0.017, len, z0, top + 0.034);
  const S = half + drop;
  const us = [-S, -S + drop * 0.55, -half + 0.01, -half + 0.045, ...marks(-half + 0.13, half - 0.13, pillows > 1 ? 9 : 5), half - 0.045, half - 0.01, S - drop * 0.55, S];
  const vs = [0, 0.012, 0.05, ...marks(0.3, len - 0.14, 6), len - 0.045, len - 0.01, len + drop * 0.45, len + drop];
  add(sheet(us, vs, (u, v) => {
    const p = lay(u, v);
    if (v < 0.03) p[1] -= v < 0.006 ? 0.034 : 0.01;
    return p;
  }), duvet, fabric);
  add(sheet(us, [0.002, 0.014, 0.05, 0.13, 0.215, 0.235, 0.238], (u, v) => {
    const p = lay(u, v, v > 0.236 ? 0.001 : v > 0.22 ? 0.012 : 0.017);
    if (v < 0.03) p[1] -= v < 0.006 ? 0.044 : 0.012;
    return p;
  }), LINEN);

  // плед поперёк кровати в ногах
  const v0 = len * 0.62;
  const v1 = Math.min(len - 0.06, v0 + 0.42);
  const S2 = S - 0.045;
  const us2 = us.map((u) => (Math.abs(u) === S ? Math.sign(u) * S2 : u));
  const band = (a, b, lift, col) => add(sheet(us2, marks(a, b, b - a > 0.2 ? 4 : 1), (u, v) => lay(u, v, lift)), col, CLOTH);
  band(v0, v1, 0.011, tone);
  for (const q of [v0 + 0.045, v1 - 0.075]) band(q, q + 0.03, 0.0165, lighten(tone, 0.5));
}

/**
 * Мягкая панель изголовья со стяжкой: складки ромбами, в узлах — пуговицы.
 * Стоит низом на y, прилегает к плоскости z и выступает вперёд на t.
 */
function headboard(add, w, h, t, y, z, c) {
  const nx = Math.max(2, Math.round(w / 0.25));
  const ny = Math.max(1, Math.round(h / 0.24));
  const us = [0, 0.04, ...marks(0, nx, nx * 4).slice(1, -1), nx - 0.04, nx];
  const vs = [0, 0.05, ...marks(0, ny, ny * 4).slice(1, -1), ny - 0.05, ny].reverse();
  const edge = (q, n) => Math.min(1, Math.sqrt(Math.min(q, n - q) / 0.25));
  const tuft = (u, v) => 0.28 + 0.72 * (Math.abs(Math.sin(Math.PI * (u + v))) * Math.abs(Math.sin(Math.PI * (u - v)))) ** 0.4;
  add(sheet(us, vs, (u, v) => [(u / nx - 0.5) * w, y + (v / ny) * h, z + 0.004 + (t - 0.004) * edge(u, nx) * edge(v, ny) * tuft(u, v)]), c);
  for (let j = 1; j < 2 * ny; j++) {
    for (let i = 1; i < 2 * nx; i++) {
      if ((i + j) % 2) continue;
      add(zcyl(0.011, 0.01, (i / 2 / nx - 0.5) * w, y + (j / 2 / ny) * h, z + 0.004 + (t - 0.004) * 0.28 + 0.005, 7), c);
    }
  }
}

/** Экран телевизора на двух ножках; низ — на y, z — плоскость экрана. */
function tvSet(add, w, y, z) {
  const h = w * 0.56;
  const lift = 0.07;
  add(box(w, h, 0.03, 0, y + lift, z, 0.006), '#16181b');
  add(card(w - 0.014, h - 0.02, 0, y + lift + 0.013, z + 0.0185), SCREEN, { kind: 'screen' });
  if (!fine()) {
    add(plainBox(0.3, lift, 0.12, 0, y, z), DARK);
    return;
  }
  add(box(w * 0.5, h * 0.42, 0.028, 0, y + lift + 0.06, z - 0.026, 0.008), '#16181b');
  for (const s of PAIR) for (const q of PAIR) add(rod([s * w * 0.36, y + lift + 0.012, z], [s * w * 0.385, y + 0.005, z + q * 0.1], 0.007, 6), DARK);
  add(card(0.03, 0.004, 0, y + lift + 0.0045, z + 0.0185), '#9aa1a8');
}

export const FURNITURE = {
  // ── Гостиная ──
  sofa(add, w, d, h, c) {
    const tone = accent(c);
    sofa(add, w, d, h, c, (y, half, z) => {
      const s = Math.min(0.44, half * 0.7);
      throwPillow(add, -half + s * 0.52, y, z + 0.06, s, tone, { lean: 0.32, ry: 0.35, rz: 0.04 });
      if (half > 0.6) throwPillow(add, -half + s * 1.16, y, z + 0.1, s * 0.82, lighten(tone, 0.5), { lean: 0.42, ry: 0.12, rz: -0.07 });
      if (half > 0.6) throwPillow(add, half - s * 0.5, y, z + 0.05, s * 0.94, lighten(tone, 0.5), { lean: 0.32, ry: -0.32, rz: -0.05 });
    });
    if (w > 1.5) armThrow(add, w / 2 - Math.min(0.17, w * 0.17) / 2, h * 0.66, Math.min(0.17, w * 0.17), d * 0.16, tone);
  },
  armchair(add, w, d, h, c) {
    const tone = accent(c);
    sofa(add, w, d, h, c, (y, half, z) => throwPillow(add, half * 0.12, y, z + 0.06, Math.min(0.4, half * 1.5), tone, { lean: 0.34, ry: -0.1, rz: 0.06, h: Math.min(0.3, half * 1.2) }));
  },
  sofa_corner(add, w, d, h, c) {
    // длинная часть вдоль стены и оттоманка по −X: основание, спинки, подлокотник, отдельные подушки
    const dep = Math.min(0.95, d * 0.6, w * 0.45);
    const legH = 0.09;
    const back = 0.18;
    const arm = 0.16;
    const soft = lighten(c, 0.08);
    const zl = -d / 2 + dep / 2;
    const xl = -w / 2 + dep / 2;
    const lh = legH + 0.01;
    for (const [x, z, sx, sz] of [[w / 2 - 0.07, -d / 2 + 0.07, 1, -1], [w / 2 - 0.07, -d / 2 + dep - 0.07, 1, 1], [-w / 2 + 0.07, -d / 2 + 0.07, -1, -1], [-w / 2 + 0.07, d / 2 - 0.07, -1, 1], [-w / 2 + dep - 0.07, d / 2 - 0.07, 1, 1]])
      leg(add, x, z, lh, sx, sz);
    const flat = { r: 0.025, crown: 0, mid: 0 };
    add(puff(w - 0.012, 0.15, dep - 0.012, 0, legH, zl, flat), c);
    add(puff(dep - 0.012, 0.149, d - dep + 0.04, xl, legH + 0.0005, dep / 2 - 0.026, flat), c);
    const by = legH + 0.004;
    add(puff(w - 0.006, h - by, back, 0.003, by, -d / 2 + back / 2, { r: 0.06, crown: 0.008 }), c);
    add(puff(back, h - by - 0.002, d - 0.006, -w / 2 + back / 2, by, 0.003, { r: 0.06, crown: 0.008 }), c);
    const armH = h * 0.66 - by;
    add(puff(arm, armH, dep, w / 2 - arm / 2, by, zl, { r: 0.055, crown: 0.01 }), c);
    if (fine()) add(armPiping(arm, armH, w / 2 - arm / 2, by, -d / 2 + dep), c);
    const sy = legH + 0.155;
    const x0 = -w / 2 + dep + 0.008;
    const inner = w / 2 - arm - x0 - 0.004;
    cushions(add, x0 + inner / 2, inner, -d / 2 + back, dep - back, sy, h, soft);
    // оттоманка: одно длинное сиденье и подушки спинки вдоль боковой стены
    const cw = dep - back - 0.004;
    const cl = d - back - 0.012;
    const cx = -w / 2 + back + cw / 2;
    add(puff(cw, 0.155, cl, cx, sy, back / 2, { r: 0.045, crown: 0.02, mid: 2 }), soft, fabric);
    if (fine()) for (const q of [0.03, 0.125]) add(rim(cw - 0.004, cl - 0.004, 0.045, 0.004, cx, sy + q, back / 2, { seg: 2, radial: 4 }), soft, fabric);
    const bh = Math.max(0.2, h * 0.42);
    const n = Math.max(1, Math.round((d - back) / 0.72));
    const bl = (d - back - 0.02) / n;
    for (let i = 0; i < n; i++) add(place(puff(bl - 0.012, bh, 0.14, 0, 0, 0, { r: 0.05, crown: 0.028, axis: 2 }), -w / 2 + back + 0.068, sy + 0.158, -d / 2 + back + 0.01 + bl * (i + 0.5), { rx: -0.08, ry: Math.PI / 2 }), soft, fabric);
    const tone = accent(c);
    throwPillow(add, -w / 2 + back + 0.3, sy + 0.16, -d / 2 + back + 0.3, 0.44, tone, { lean: 0.34, ry: 0.75, rz: 0.04 });
    throwPillow(add, w / 2 - arm - 0.24, sy + 0.16, -d / 2 + back + 0.22, 0.4, lighten(tone, 0.5), { lean: 0.32, ry: -0.3, rz: -0.05 });
  },
  coffee_table(add, w, d, h, c) {
    add(box(w, 0.032, d, 0, h - 0.032, 0, 0.01), c);
    if (fine()) for (const s of PAIR) {
      // царга под столешницей
      add(plainBox(w - 0.14, 0.045, 0.018, 0, h - 0.078, s * (d / 2 - 0.05)), c);
      add(plainBox(0.018, 0.045, d - 0.14, s * (w / 2 - 0.05), h - 0.078, 0), c);
    }
    corners(w, d, 0.055, (x, z, sx, sz) => leg(add, x, z, h - 0.03, sx, sz, c, 0.022));
    const sy = h * 0.27;
    add(box(w - 0.13, 0.016, d - 0.13, 0, sy, 0, 0.005), c);
    if (!fine()) return;
    bookPile(add, -w * 0.2, h, -d * 0.02, 3, 4, { w: 0.27, d: 0.2, t: 0.014, turn: 0.15 });
    vase(add, w * 0.2, h, -d * 0.12, 0.14, '#dcd3c4', { stems: 'twigs', seed: 3, fat: 0.42 });
    mug(add, w * 0.06, h, d * 0.2, '#5c6f73', 0.036, 0.9);
    bookPile(add, w * 0.16, sy + 0.016, 0, 2, 9, { w: 0.3, d: 0.23, t: 0.022 });
    basket(add, -w * 0.22, sy + 0.016, 0, 0.3, Math.min(0.13, h - sy - 0.12), Math.min(0.24, d - 0.2));
  },
  tv_stand(add, w, d, h, c) {
    // корпус на низких ножках: по бокам ящики, посередине открытая ниша с приставкой и книгами
    const y0 = 0.07;
    const n = Math.max(2, Math.round(w / 0.6));
    const zf = d / 2 - 0.022;
    const bd = zf + d / 2;
    const zc = -d / 2 + bd / 2;
    const th = 0.022;
    const open = n > 2 && fine();
    const mid = open ? (n - 1) / 2 | 0 : -1;
    const fw = (w - 0.004) / n;
    corners(w, d, 0.06, (x, z, sx, sz) => leg(add, x, z, y0 + 0.004, sx, sz, DARK, 0.017));
    add(box(w, th, d, 0, h - th, 0, 0.006), c);
    add(plainBox(w - 0.004, 0.018, bd, 0, y0, zc), c);
    for (let i = 0; i < n; i++) {
      const x = -w / 2 + 0.002 + fw * (i + 0.5);
      if (i === mid) {
        add(plainBox(fw, h - th - y0 - 0.018, 0.01, x, y0 + 0.018, -d / 2 + 0.02), c);
        continue;
      }
      add(plainBox(fw - 0.001, h - th - y0 - 0.018, bd, x, y0 + 0.018, zc), c);
      add(slabFront(fw - 0.006, h - th - y0 - 0.008, x, y0 + 0.003, zf), c);
      pull(add, x, h - th - 0.045, zf + 0.02, Math.min(0.18, fw * 0.4));
    }
    tvSet(add, w * 0.8, h, -d / 2 + 0.13);
    if (!fine()) return;
    if (open) {
      const x = -w / 2 + 0.002 + fw * (mid + 0.5);
      const ym = y0 + 0.018 + (h - th - y0 - 0.018) * 0.52;
      add(plainBox(fw - 0.004, 0.016, bd - 0.04, x, ym, zc - 0.005), c);
      // приставка с огоньком, под ней — книги плашмя
      add(box(Math.min(0.36, fw * 0.7), 0.045, 0.22, x, ym + 0.017, 0.0, 0.004), '#16181b');
      add(card(0.004, 0.004, x + 0.12, ym + 0.04, 0.1125), '#7fd0b8', GLOSS);
      bookPile(add, x - fw * 0.12, y0 + 0.019, 0.02, 3, 6, { w: 0.25, d: 0.19 });
      bookPile(add, x + fw * 0.26, y0 + 0.019, 0.0, 2, 11, { w: 0.14, d: 0.2, t: 0.02 });
    }
    // звуковая панель, пульт, провод к розетке за тумбой
    add(box(Math.min(0.9, w * 0.48), 0.055, 0.075, 0, h, d * 0.12, 0.012), '#16181b');
    add(place(box(0.045, 0.014, 0.16, 0, 0, 0, 0.005), w * 0.34, h, d * 0.2, { ry: 0.5 }), DARK);
    add(tube([[w * 0.12, h + 0.2, -d / 2 + 0.1], [w * 0.15, h + 0.03, -d / 2 + 0.05], [w * 0.16, h * 0.6, -d / 2 + 0.008]], 0.004, 8, 4), DARK);
    vase(add, w / 2 - 0.09, h, -d * 0.12, 0.13, accent(c, 2), { stems: 'dry', seed: 5 });
  },
  bookshelf(add, w, d, h, c) {
    // боковины, полки, задняя стенка; книги вперемежку с коробами, вазой и рамкой
    const t = 0.022;
    const y0 = 0.06;
    const top = h - 0.028;
    for (const s of PAIR) add(plainBox(t, top, d - 0.006, s * (w / 2 - t / 2 - 0.004), 0, -0.003), c);
    add(box(w, 0.028, d, 0, top, 0, 0.006), c);
    add(plainBox(w - 2 * t - 0.01, h - y0 - 0.03, 0.008, 0, y0, -d / 2 + 0.008), darken(c), { kind: 'wood' });
    add(plainBox(w - 2 * t - 0.01, y0, 0.018, 0, 0, d / 2 - 0.05), c);
    const cols = Math.max(1, Math.round(w / 1.1));
    const cw = (w - 2 * t - 0.008) / cols;
    for (let i = 1; i < cols; i++) add(plainBox(t, top - y0, d - 0.02, -w / 2 + t + 0.004 + cw * i, y0, -0.004), c);
    const rows = Math.max(2, Math.round((top - y0) / 0.37));
    const sh = (top - y0) / rows;
    const zf = d / 2 - 0.035;
    const depth = Math.min(0.24, d - 0.06);
    const thick = Math.max(1, (cols * rows) / 9); // на огромном стеллаже книг не тысяча
    for (let r = 0; r < rows; r++) {
      const y = y0 + r * sh;
      add(plainBox(w - 2 * t - 0.01, t, d - 0.016, 0, y, 0.002), c);
      const by = y + t + 0.0005;
      const maxH = Math.min(0.3, sh - t - 0.035);
      for (let i = 0; i < cols; i++) {
        const a = -w / 2 + t + 0.012 + cw * i;
        const b = a + cw - 0.016 - (i < cols - 1 ? t / 2 : 0);
        const L = b - a;
        const seed = r * 5 + i * 13 + 2;
        const kind = (r + i * 2) % 5;
        if (!fine()) bookRow(add, a, a + L * (0.7 + 0.25 * (r % 2)), by, zf, depth, maxH, seed, thick);
        else if (kind === 0) {
          // внизу короба
          const n = Math.max(1, Math.round(L / 0.42));
          for (let k = 0; k < n; k++) basket(add, a + (L / n) * (k + 0.5), by, 0, L / n - 0.03, Math.min(0.22, maxH), depth);
        } else if (kind === 1) bookRow(add, a, b - 0.02, by, zf, depth, maxH, seed, thick);
        else if (kind === 2) {
          bookRow(add, a, a + L * 0.6, by, zf, depth, maxH, seed, thick);
          vase(add, a + L * 0.82, by, 0, maxH * 0.78, '#a2664a', { seed });
        } else if (kind === 3) {
          bookRow(add, a + L * 0.42, b, by, zf, depth, maxH, seed, thick);
          const y1 = bookPile(add, a + L * 0.19, by, 0.02, 3, seed, { w: Math.min(0.26, L * 0.34), d: depth * 0.8, t: 0.03 });
          potPlant(add, a + L * 0.19, y1, 0.02, Math.min(0.036, (sh - t - (y1 - by)) / 4), '#e4ded2', seed);
        } else {
          bookRow(add, a, a + L * 0.38, by, zf, depth, maxH, seed, thick);
          photoFrame(add, a + L * 0.55, by, 0.02, 0.15, Math.min(0.2, maxH * 0.8), -0.15);
          bookRow(add, a + L * 0.74, b, by, zf, depth, maxH * 0.9, seed + 3, thick);
        }
      }
    }
  },
  rug(add, w, d, h, c) {
    const H = Math.max(0.008, h);
    if (!fine()) {
      add(plainBox(w, H, d), c);
      return;
    }
    // ковёр собран встык из кусков разного цвета в одной плоскости: ничего не мерцает
    const fr = 0.045; // бахрома по коротким сторонам
    const W = w - 2 * fr;
    const dark = darken(c);
    const pale = lighten(c, 0.5);
    const flat = (g, col) => {
      g.rotateX(-Math.PI / 2);
      g.translate(0, H, 0);
      add(g, col, CLOTH);
    };
    add(relief(W, d, [[0, 0], [0, H - 0.003], [0.004, H]], 0, -d / 2, 0, false).rotateX(-Math.PI / 2), dark, CLOTH);
    const b = Math.min(0.2, Math.min(w, d) * 0.13);
    const bands = [[0.004, b * 0.32, dark], [b * 0.32, b * 0.4, pale], [b * 0.4, b * 0.9, c], [b * 0.9, b, pale]];
    for (const [i0, i1, col] of bands) flat(relief(W, d, [[i0, 0], [i1, 0]], 0, -d / 2, 0, false), col);
    // поле с сеткой ромбов
    const fw = W - 2 * b;
    const fd = d - 2 * b;
    const nx = Math.max(1, Math.round(fw / 0.24));
    const nz = Math.max(1, Math.round(fd / 0.24));
    const [sx, sz] = [fw / nx, fd / nz];
    const field = lighten(c, 0.12);
    const rhomb = (k, k2, col, x, z) => {
      const e = [[-1, 0], [0, 1], [1, 0], [0, -1]].map(([p, q]) => [(p * sx) / 2, (q * sz) / 2]);
      add(sheet([0, 1, 2, 3, 4], [k, k2], (i, q) => [x + e[i % 4][0] * q, H, z + e[i % 4][1] * q]), col, CLOTH);
    };
    for (let i = 0; i < nx; i++) {
      for (let j = 0; j < nz; j++) {
        const x = -fw / 2 + sx * (i + 0.5);
        const z = -fd / 2 + sz * (j + 0.5);
        // угловые треугольники поля вокруг ромба
        const P = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
        for (let q = 0; q < 4; q++) {
          const [ax, az] = P[q];
          add(sheet([0, 1], [0, 1], (u, v) => (v === 0 ? [x + (u === (ax * az > 0 ? 1 : 0) ? ax * sx : 0) / 2, H, z + (u === (ax * az > 0 ? 1 : 0) ? 0 : az * sz) / 2] : [x + (ax * sx) / 2, H, z + (az * sz) / 2])), field, CLOTH);
        }
        rhomb(0.86, 1, dark, x, z);
        rhomb(0.3, 0.86, field, x, z);
        rhomb(0, 0.3, (i + j) % 2 ? pale : dark, x, z);
      }
    }
    const n = Math.round(d / 0.026);
    for (let i = 0; i < n; i++) for (const s of PAIR) {
      const g = card(fr, 0.008, s * (W / 2 + fr / 2 - 0.002), 0, 0);
      g.rotateX(-Math.PI / 2);
      g.translate(0, 0.004, -d / 2 + (d / n) * (i + 0.5) + 0.004);
      add(g, pale, CLOTH);
    }
  },

  // ── Столовая ──
  dining_table(add, w, d, h, c) {
    // столешница с фаской, царга и ножки, сужающиеся книзу; посередине дорожка и ваза с фруктами
    add(box(w, 0.036, d, 0, h - 0.036, 0, 0.011), c);
    const i = 0.075;
    for (const s of PAIR) {
      add(plainBox(w - 2 * i, 0.085, 0.02, 0, h - 0.121, s * (d / 2 - i)), c);
      add(plainBox(0.02, 0.085, d - 2 * i, s * (w / 2 - i), h - 0.121, 0), c);
    }
    corners(w, d, i, (x, z) => {
      const g = cylinder(0.026, h - 0.037, 0, 0, 0, 4, 0.043);
      g.rotateY(Math.PI / 4);
      add(place(g, x, 0, z), c);
    });
    if (!fine()) return;
    const rw = Math.min(0.36, d * 0.36);
    const L = Math.min(w * 0.78, w - 0.3);
    add(relief(L, rw, [[0, 0], [0.002, 0.004]], 0, -rw / 2, 0).rotateX(-Math.PI / 2).translate(0, h, 0), '#cfc3ae', CLOTH);
    for (const s of PAIR) add(relief(0.014, rw - 0.012, [[0, 0], [0.001, 0.0065]], s * (L / 2 - 0.05), -(rw - 0.012) / 2, 0).rotateX(-Math.PI / 2).translate(0, h, 0), '#8f8168', CLOTH);
    fruitBowl(add, 0, h + 0.004, 0, Math.min(0.15, d * 0.17));
  },
  round_table(add, w, d, h, c) {
    const seg = fine() ? 44 : 24;
    const g = lathe([[0, 0], [0.485, 0], [0.5, 0.014], [0.5, 0.026], [0.488, 0.036], [0, 0.036]], 0, h - 0.036, 0, seg);
    g.scale(w, 1, d);
    add(g, c);
    const r = Math.min(w, d) / 2;
    if (!fine()) {
      add(cylinder(0.05, h - 0.036, 0, 0, 0, 10), c);
      add(cylinder(r * 0.5, 0.03, 0, 0, 0, 14), c);
      return;
    }
    const a = lathe([[0.94, 0], [0.94, 0.06], [0.88, 0.06]], 0, 0, 0, seg);
    a.scale((w / 2) * 0.86, 1, (d / 2) * 0.86);
    add(a.translate(0, h - 0.096, 0), c);
    // точёная нога и четыре гнутые лапы
    const top = h - 0.036;
    add(lathe([[0.05, 0.1], [0.062, 0.13], [0.062, 0.2], [0.044, 0.23], [0.034, 0.3], [0.05, 0.42], [0.052, 0.5], [0.036, top - 0.1], [0.05, top - 0.07], [0.12, top - 0.02], [0.12, top]], 0, 0, 0, 18), c);
    for (let i = 0; i < 4; i++) {
      const q = (i * Math.PI) / 2 + Math.PI / 4;
      const p = (k, y) => [Math.cos(q) * r * k, y, Math.sin(q) * r * k];
      add(tube([p(0.05, 0.19), p(0.24, 0.17), p(0.44, 0.07), p(0.6, 0.024)], 0.021, 10, 7), c);
    }
    add(lathe([[0, 0.003], [r * 0.34, 0.003], [r * 0.345, 0]], 0, h, 0, 28), '#cfc3ae', CLOTH);
    vase(add, 0, h + 0.003, 0, 0.15, '#dcd3c4', { stems: 'twigs', seed: 8, fat: 0.4 });
  },
  chair(add, w, d, h, c) {
    // задние ножки переходят в стойки спинки, проножки, гнутые перекладины, мягкое сиденье
    const sy = 0.425;
    const x = w / 2 - 0.028;
    const zf = d / 2 - 0.045;
    const zb = -d / 2 + 0.075;
    const zt = -d / 2 + 0.018; // верх спинки отклонён назад
    const seg = fine() ? 8 : 5;
    const at = (y) => zb + ((zt - zb) * Math.max(0, y - sy)) / (h - sy); // глубина стойки на высоте y
    for (const s of PAIR) {
      add(rod([s * (x + 0.004), 0, zf + 0.008], [s * (x - 0.008), sy - 0.01, zf - 0.004], 0.013, seg, 0.019), c);
      add(rod([s * x, 0, zb - 0.02], [s * (x - 0.004), sy, zb], 0.014, seg, 0.019), c);
      add(rod([s * (x - 0.004), sy, zb], [s * (x - 0.006), h, zt], 0.019, seg, 0.013), c);
    }
    add(box(w - 0.02, 0.034, zf - zb + 0.045, 0, sy - 0.034, (zf + zb) / 2 + 0.004, 0.008), c);
    const sw = w - 0.065;
    add(puff(sw, 0.045, zf - zb - 0.02, 0, sy - 0.004, (zf + zb) / 2 + 0.012, { r: 0.02, crown: 0.012, seg: 1 }), lighten(c, 0.3), fabric);
    // перекладины спинки выгнуты назад
    const bar = (y, bh) => {
      const z = at(y + bh / 2);
      if (!fine()) return add(plainBox(2 * x - 0.02, bh, 0.018, 0, y, z), c);
      const arc = (q) => -0.018 * (1 - q * q);
      const g = sheet(marks(-1, 1, 6), [0, 1, 2, 3, 4], (u, v) => {
        const front = v === 0 || v === 3 || v === 4;
        const up = v === 2 || v === 3;
        return [u * (x - 0.008), y + (up ? bh : 0), z + arc(u) + (front ? 0.008 : -0.008)];
      });
      add(g.toNonIndexed(), c);
    };
    const rise = h - sy;
    bar(h - 0.012 - rise * 0.2, rise * 0.2);
    bar(sy + rise * 0.48, rise * 0.13);
    bar(sy + rise * 0.24, rise * 0.1);
    if (!fine()) return;
    for (const s of PAIR) add(rod([s * (x - 0.002), 0.17, zf], [s * (x - 0.002), 0.17, zb - 0.012], 0.008, 6), c);
    add(xcyl(0.008, 2 * x - 0.01, 0, 0.17, (zf + zb) / 2, 6), c);
    add(xcyl(0.008, 2 * x - 0.01, 0, 0.26, zb - 0.008, 6), c);
  },

  // ── Спальня ──
  bed_double(add, w, d, h, c) {
    bed(add, w, d, h, c, 2);
  },
  bed_single(add, w, d, h, c) {
    bed(add, w, d, h, c, 1);
  },
  nightstand(add, w, d, h, c) {
    // корпус на ножках, два ящика с рамочным фасадом; лампа, книги, будильник
    const y0 = Math.min(0.12, h * 0.22);
    const t = 0.022;
    const zf = d / 2 - 0.022;
    const bd = zf + d / 2;
    corners(w, d, 0.045, (x, z, sx, sz) => leg(add, x, z, y0 + 0.004, sx, sz, c, 0.02));
    add(plainBox(w - 0.012, h - t - y0, bd, 0, y0, -d / 2 + bd / 2), c);
    add(box(w, t, d, 0, h - t, 0, 0.007), c);
    const fh = (h - t - y0 - 0.006) / 2;
    for (let i = 0; i < 2; i++) {
      const y = y0 + 0.003 + i * fh;
      add(panelFront(w - 0.018, fh - 0.005, 0, y, zf, { f: 0.03 }), c);
      add(knob(0, y + fh / 2, zf + 0.01), METAL, { kind: 'chrome' });
    }
    tableLamp(add, w * 0.14, h, -d * 0.12, 0.42, Math.min(0.115, w * 0.24));
    const y1 = bookPile(add, -w * 0.24, h, d * 0.02, 2, 5, { w: 0.13, d: 0.19, t: 0.024, turn: 0.1 });
    if (fine()) add(place(plainBox(0.012, 0.0015, 0.05), -w * 0.24, y1 - 0.02, d * 0.02 + 0.1, { ry: 0.1 }), '#b06a4f', MATTE);
    alarmClock(add, w * 0.32, h, d * 0.27, 0.35, accent(c, 3));
  },
  wardrobe(add, w, d, h, c) {
    // цоколь, корпус, карниз со свесом, двери с филёнками парами, ручки-скобы
    const base = 0.08;
    const crown = 0.055;
    const t = 0.02;
    const zf = d / 2 - t - 0.002;
    const bd = zf + d / 2;
    const zc = -d / 2 + bd / 2;
    add(plainBox(w - 0.05, base, bd - 0.05, 0, 0, zc - 0.005), DARK);
    add(plainBox(w - 0.006, h - base - 0.03, bd, 0, base, zc), c);
    add(box(w + 0.024, 0.026, d + 0.014, 0, h - 0.026, 0.007, 0.008), c);
    if (fine()) add(box(w + 0.008, crown - 0.026, d + 0.004, 0, h - crown, 0.002, 0.008), c);
    const n = Math.max(1, Math.round(w / 0.5));
    const dw = (w - 0.004) / n;
    const dh = h - base - crown - 0.008;
    for (let i = 0; i < n; i++) {
      const x = -w / 2 + 0.002 + dw * (i + 0.5);
      add(panelFront(dw - 0.005, dh, x, base + 0.004, zf, { t, f: 0.07, rows: [0.42, 0.58] }), c);
      // двери открываются парами: ручки у общего края
      const side = n % 2 && i === n - 1 ? -1 : i % 2 ? -1 : 1;
      pull(add, x + side * (dw / 2 - 0.036), h * 0.46, zf + t, 0.2, true);
    }
    if (fine()) for (const s of PAIR) {
      // боковины тоже с филёнкой
      const g = panelFront(bd - 0.02, dh, 0, base + 0.004, 0, { t: 0.006, f: 0.075, rec: 0.005, rows: [0.42, 0.58] });
      add(place(g, s * (w / 2 - 0.003), 0, zc, { ry: (s * Math.PI) / 2 }), c);
    }
  },
  dresser(add, w, d, h, c) {
    // сверху два малых ящика, ниже — широкие; на крышке ваза, рамка и книги
    const y0 = Math.min(0.12, h * 0.16);
    const t = 0.024;
    const zf = d / 2 - 0.022;
    const bd = zf + d / 2;
    corners(w, d, 0.055, (x, z, sx, sz) => leg(add, x, z, y0 + 0.004, sx, sz, c, 0.024));
    add(plainBox(w - 0.014, h - t - y0, bd, 0, y0, -d / 2 + bd / 2), c);
    add(box(w, t, d, 0, h - t, 0, 0.008), c);
    const rows = Math.max(2, Math.round((h - y0) / 0.24));
    const free = h - t - y0 - 0.006;
    // нижние ящики выше верхних
    const parts = Array.from({ length: rows }, (_, i) => (i === rows - 1 ? 0.72 : 1));
    const sum = parts.reduce((a, b) => a + b, 0);
    let y = y0 + 0.003;
    parts.forEach((k, i) => {
      const fh = (free * k) / sum;
      const cells = i === rows - 1 && w > 0.8 ? 2 : 1;
      const cw = (w - 0.018) / cells;
      for (let q = 0; q < cells; q++) {
        const x = -(w - 0.018) / 2 + cw * (q + 0.5);
        add(panelFront(cw - 0.005, fh - 0.005, x, y, zf, { f: 0.032 }), c);
        for (const s of cells > 1 || w < 0.7 ? [0] : [-0.27, 0.27]) add(knob(x + s * cw, y + fh / 2, zf + 0.011, 0.015), METAL, { kind: 'chrome' });
      }
      y += fh;
    });
    if (!fine()) return;
    vase(add, -w * 0.32, h, -d * 0.12, 0.15, accent(c, 2), { stems: 'dry', seed: 2 });
    photoFrame(add, w * 0.18, h, -d * 0.22, 0.16, 0.21, 0.12);
    photoFrame(add, w * 0.32, h, -d * 0.12, 0.12, 0.15, -0.2, '#c9b48f');
    bookPile(add, -w * 0.08, h, -d * 0.05, 2, 7, { w: 0.24, d: 0.17 });
  },
  console_table(add, w, d, h, c) {
    // столешница, два ящика, тонкие ножки и нижняя полка; ваза, поднос, стопка книг
    add(box(w, 0.03, d, 0, h - 0.03, 0, 0.009), c);
    const zf = d / 2 - 0.028;
    const bd = zf + d / 2 - 0.02;
    add(plainBox(w - 0.09, 0.105, bd, 0, h - 0.135, zf - bd / 2), c);
    const fw = (w - 0.094) / 2;
    for (const s of PAIR) {
      add(panelFront(fw - 0.004, 0.097, (s * fw) / 2, h - 0.131, zf, { f: 0.02, rec: 0.006 }), c);
      add(knob((s * fw) / 2, h - 0.083, zf + 0.013, 0.012), METAL, { kind: 'chrome' });
    }
    corners(w, d, 0.04, (x, z, sx, sz) => leg(add, x, z, h - 0.028, sx, sz, c, 0.022));
    add(box(w - 0.09, 0.018, d - 0.07, 0, 0.15, 0, 0.005), c);
    if (!fine()) return;
    vase(add, -w * 0.32, h, 0, 0.16, '#5d7c86', { stems: 'twigs', seed: 6 });
    bookPile(add, w * 0.3, h, 0, 3, 8, { w: 0.22, d: 0.16 });
    tray(add, 0, h, 0.01, 0.26, 0.17);
    basket(add, -w * 0.2, 0.169, 0, Math.min(0.36, w * 0.34), 0.2, d - 0.12);
    bookPile(add, w * 0.22, 0.169, 0, 3, 14, { w: 0.28, d: 0.2 });
  },
};
