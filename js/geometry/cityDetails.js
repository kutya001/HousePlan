/**
 * Объём фасада вблизи: рамы, наличники и отливы, пояса и карнизы, трубы, кондиционеры, витрины с вывесками, мелочи на крыше.
 * Что именно — зависит от облика здания. Рисунок фасада остаётся под этим прежним, поэтому на границе дальности скачка нет.
 *
 * lite — то, что заметно издалека (пояса, карниз, крыша); full — ещё и каждое окно. Без DOM и без three.
 * У вершин без рисунка в uv лежит блеск и свечение (shiny): стекло витрин отражает небо, вывески ночью горят.
 */
import { insetPolygon } from '../core/geometry.js';
import { block, rgb } from './cityTris.js';
import { WINDOW_CELLS, buildingFaces, glassBays } from './cityFacade.js';
import { between } from './cityForms.js';
import { loft } from './landmark/kit.js';
import { frame, quad } from './landmark/shapes.js';
import { canWrite, letters, textWidth } from './landmark/letters.js';
import { cityHash } from '../model/city.js';

const MAX_WINDOWS = 640; // окон с рамами у одного здания: у огромных корпусов остальные — рисунком
const GLASS = rgb('#6f8b9c');
const DARK = rgb('#2f383e');
const PALE = rgb('#eceae4');
const PIPE = rgb('#b9b7b0');
const SIGNS = ['#b8433a', '#2f6a9a', '#3f8a5a', '#d08a2e', '#5a4a8a', '#2f8f95', '#33393f', '#c2527a'];
const AWNINGS = ['#b5483d', '#3d6f57', '#c9a24a', '#456a92'];

/** Карниз по облику: вынос и высота, м. */
const CORNICES = { public: [0.55, 0.8], brick: [0.34, 0.5], plaster: [0.28, 0.36], panel: [0.12, 0.3], glass: [0.2, 0.45] };

/** Всё, что нарисует fn, блестит (gloss) и светится ночью (glow), 0…1. */
export function shiny(t, gloss, glow, fn) {
  const from = t.uv.length;
  fn();
  for (let i = from; i < t.uv.length; i += 2) {
    t.uv[i] = gloss;
    t.uv[i + 1] = glow;
  }
}

/** Накладка на грани стены: от s0 до s1 вдоль, вынос от o0 до o1. ends, top, bottom — какие бока рисовать. */
export function bar(t, f, s0, s1, y0, y1, o1, color, { o0 = 0, ends = true, top = true, bottom = true } = {}) {
  const out = [f.n[0], 0, f.n[1]];
  const P = f.at;
  quad(t, P(s0, o1, y0), P(s1, o1, y0), P(s1, o1, y1), P(s0, o1, y1), out, color);
  if (ends) {
    // вдоль стены: (−ny, nx) — от начала к концу
    quad(t, P(s0, o0, y0), P(s0, o1, y0), P(s0, o1, y1), P(s0, o0, y1), [f.n[1], 0, -f.n[0]], color);
    quad(t, P(s1, o0, y0), P(s1, o1, y0), P(s1, o1, y1), P(s1, o0, y1), [-f.n[1], 0, f.n[0]], color);
  }
  if (top) quad(t, P(s0, o0, y1), P(s1, o0, y1), P(s1, o1, y1), P(s0, o1, y1), [0, 1, 0], color);
  if (bottom) quad(t, P(s0, o0, y0), P(s1, o0, y0), P(s1, o1, y0), P(s0, o1, y0), [0, -1, 0], color);
}

/** Плоская накладка: одна грань. */
export function sheet(t, f, s0, s1, y0, y1, o, color) {
  quad(t, f.at(s0, o, y0), f.at(s1, o, y0), f.at(s1, o, y1), f.at(s0, o, y1), [f.n[0], 0, f.n[1]], color);
}

/** Рама вокруг окна: лицо и внутренние откосы — окно кажется утопленным. */
function casing(t, f, s0, s1, y0, y1, w, o, color) {
  const out = [f.n[0], 0, f.n[1]];
  const along = [-f.n[1], 0, f.n[0]];
  const P = f.at;
  const [a, b, c, d] = [[s0, y0], [s1, y0], [s1, y1], [s0, y1]];
  const wide = [[s0 - w, y0 - w], [s1 + w, y0 - w], [s1 + w, y1 + w], [s0 - w, y1 + w]];
  const dirs = [[0, 1, 0], along.map((k) => -k), [0, -1, 0], along];
  [a, b, c, d].forEach((p, i) => {
    const j = (i + 1) % 4;
    const q = [a, b, c, d][j];
    quad(t, P(wide[i][0], o, wide[i][1]), P(wide[j][0], o, wide[j][1]), P(q[0], o, q[1]), P(p[0], o, p[1]), out, color);
    quad(t, P(p[0], o, p[1]), P(q[0], o, q[1]), P(q[0], 0, q[1]), P(p[0], 0, p[1]), dirs[i], color);
  });
}

/** Пояс по контуру; у контура с острыми или почти прямыми углами угол пояса улетел бы далеко — такой пропускаем. */
export function belt(t, pts, profile, color) {
  const far = Math.max(...profile.map(([o]) => Math.abs(o)));
  const wide = insetPolygon(pts, pts.map(() => -far));
  if (wide.some((p, i) => Math.hypot(p.x - pts[i].x, p.y - pts[i].y) > far * 2.4 + 0.02)) return false;
  loft(t, pts, profile, color);
  return true;
}

const slab = (out, y0, y1) => [[-0.02, y0], [out, y0], [out, y1], [-0.02, y1]];

/**
 * @param o { front — стена со входом, doors — входы (buildingEntries), balconies — столбцы балконов, full, live — внутри гуляют }
 */
export function facadeDetails(t, b, lv, { front, doors, balconies, full, live }) {
  const faces = buildingFaces(b, lv);
  const { floorH } = lv;
  if (b.glass) {
    curtain(t, b, faces, floorH, full, live);
    return;
  }
  const cell = WINDOW_CELLS[b.look] || WINDOW_CELLS.plaster;
  const old = b.look === 'public' || (b.look === 'brick' && b.floors <= 3);
  const trim = b.look === 'private' || old ? PALE : rgb(b.color, 1.12);
  const pale = rgb(b.color, 1.18).map((v) => Math.min(0.9, v));
  belts(t, b, lv, faces, pale);
  if (!live) shops(t, b, lv, faces, front, doors, full);
  if (!full) return;
  const shopped = !live && hasShops(b);
  let left = Math.max(60, MAX_WINDOWS - balconies.length * b.floors); // балконы тоже стоят недёшево
  for (const f of faces) {
    const onFront = f.edge === front && f.f0 === 0;
    const door = (s, w) => onFront && doors.some((d) => Math.abs(d.s - s) < (d.wide + w) / 2 + 0.15);
    pipes(t, b, lv, f, door);
    if (!f.bays || live) continue;
    const step = f.L / f.bays;
    if (b.look === 'glass') {
      // стойки между витринами и перекрытия
      for (let i = 0; i <= f.bays; i++) {
        const s = Math.min(f.L - 0.07, Math.max(0.07, i * step));
        bar(t, f, s - 0.07, s + 0.07, onFront && shopped ? lv.floor + floorH : f.y0, f.y1, 0.16, rgb('#7d8a92'), { top: false, bottom: false });
      }
      for (let k = Math.max(1, f.f0); k < f.f1; k++) bar(t, f, 0, f.L, lv.floor + k * floorH - 0.16, lv.floor + k * floorH + 0.2, 0.09, rgb(b.color, 0.9), { ends: false });
      continue;
    }
    for (let k = f.f0; k < f.f1 && left > 0; k++) {
      const y1 = lv.floor + k * floorH + (1 - cell.y) * floorH;
      const y0 = y1 - cell.h * floorH;
      for (let i = 0; i < f.bays; i++) {
        const [s0, s1] = [(i + cell.x) * step, (i + cell.x + cell.w) * step];
        if (k === 0 && (door((s0 + s1) / 2, s1 - s0) || (onFront && shopped))) continue;
        if (k > 0 && balconies.some((q) => q.edge === f.edge && q.bay === i)) continue;
        left--;
        const wide = old || b.look === 'private';
        casing(t, f, s0, s1, y0, y1, wide ? 0.16 : 0.07, wide ? 0.09 : 0.05, trim);
        bar(t, f, s0 - 0.14, s1 + 0.14, y0 - (wide ? 0.24 : 0.14), y0 - 0.075, 0.17, wide ? PALE : PIPE, { bottom: false });
        if (old && b.look === 'public') bar(t, f, s0 - 0.26, s1 + 0.26, y1 + 0.18, y1 + 0.32, 0.24, PALE); // сандрик
        const roll = cityHash(`${b.id}${f.edge}${i}${k}ac`);
        if (roll < 0.13 && ['apartments', 'office', 'public'].includes(b.kind) && (k > 0 || !onFront)) aircon(t, f, s1 - 0.8, y0 - 0.95);
      }
    }
  }
}

/** Наружный блок кондиционера под окном. */
function aircon(t, f, s, y) {
  bar(t, f, s, s + 0.8, y, y + 0.56, 0.34, rgb('#e4e5e3'));
  sheet(t, f, s + 0.08, s + 0.52, y + 0.07, y + 0.49, 0.345, rgb('#6c7276'));
}

/** Межэтажные пояса и карниз. */
function belts(t, b, lv, faces, pale) {
  const tiers = b.tiers || [faces[0].tier];
  const at = (tier, y) => between(tier, Math.min(1, Math.max(0, ((y - lv.floor) / lv.floorH - tier.f0) / (tier.f1 - tier.f0))));
  const every = { plaster: 1, public: b.floors > 2 ? 9 : 0, brick: b.floors > 5 ? 3 : 0 }[b.look] || 0;
  for (const tier of tiers) {
    for (let k = Math.max(1, tier.f0 + (tier.f0 ? 1 : 0)); every && k < tier.f1; k += every) {
      const y = lv.floor + k * lv.floorH;
      if (b.look === 'plaster' && b.floors > 30 && k % 2) continue;
      belt(t, at(tier, y), slab(b.look === 'public' ? 0.2 : 0.07, y - 0.16, y + 0.12), pale);
    }
    const c = CORNICES[b.look];
    if (!c || !tier.last || b.parts?.some((p) => p.kind === 'cornice')) continue;
    const [out, h] = c;
    const y = Math.min(lv.top, lv.floor + tier.f1 * lv.floorH);
    const profile = b.look === 'public' ? [[-0.02, y - h], [out * 0.35, y - h], [out * 0.45, y - h * 0.5], [out, y - h * 0.2], [out, y + 0.1], [-0.02, y + 0.1]] : slab(out, y - h, y + 0.06);
    belt(t, tier.hi, profile, pale);
  }
}

/** Водосточные трубы у углов длинных стен. */
function pipes(t, b, lv, f, door) {
  if (!['brick', 'public', 'private', 'panel'].includes(b.look) || f.f0 || f.L < 7) return;
  const top = f.tier.last ? f.y1 - 0.5 : f.y1;
  for (const s of f.L > 40 ? [0.4, f.L / 2, f.L - 0.4] : [0.4]) {
    // посередине длинной стены — между окнами
    const at = s === f.L / 2 && f.bays ? (Math.round(f.bays / 2) * f.L) / f.bays : s;
    if (door(at, 0.2)) continue;
    bar(t, f, at - 0.06, at + 0.06, lv.floor - 0.4, top, 0.17, PIPE, { o0: 0.05, top: false, bottom: false });
    bar(t, f, at - 0.13, at + 0.13, top, top + 0.24, 0.26, PIPE);
  }
}

const hasShops = (b) => !b.parts && !b.mark && b.look !== 'industrial' && (b.kind === 'retail' || (!!b.orgs?.length && ['apartments', 'office', 'public'].includes(b.kind)));

/** Первый этаж с витринами: стекло, маркизы, вывески; названия — настоящие, с карты. */
function shops(t, b, lv, faces, front, doors, full) {
  if (!hasShops(b)) return;
  const f = faces.find((q) => q.edge === front && !q.f0);
  if (!f?.bays || lv.floorH < 2.7) return;
  const step = f.L / f.bays;
  const [y0, y1] = [lv.floor + 0.3, lv.floor + Math.min(3, lv.floorH * 0.74)];
  const [z0, z1] = [y1, lv.floor + Math.min(lv.floorH * 0.98, y1 - lv.floor + 0.85)];
  const free = (a, c) => !doors.some((d) => d.s + d.wide / 2 + 0.7 > a && d.s - d.wide / 2 - 0.7 < c);
  // секции: до четырёх окон подряд между дверями
  const runs = [];
  for (let i = 0; i < f.bays; i++) {
    if (!free(i * step, (i + 1) * step)) continue;
    const run = runs.at(-1);
    if (run && run.to === i && run.to - run.from < 4) run.to++;
    else runs.push({ from: i, to: i + 1 });
  }
  const names = [...new Set([...(b.kind === 'retail' && b.name ? [b.name] : []), ...(b.orgs || [])])].map((s) => s.replace(/["«»]/g, '').trim()).filter((s) => s.length > 1 && s.length < 24 && canWrite(s.toUpperCase()));
  const F = frame(...faceMid(f), (Math.atan2(f.n[1], f.n[0]) * 180) / Math.PI);
  runs.forEach((run, r) => {
    const [a, c] = [run.from * step + 0.15, run.to * step - 0.15];
    const pick = (list, key) => list[Math.floor(cityHash(`${b.id}${r}${key}`) * list.length)];
    shiny(t, 1, 0.55, () => sheet(t, f, a, c, y0, y1, 0.07, GLASS));
    for (let i = run.from; i <= run.to; i++) {
      const s = Math.min(c - 0.04, Math.max(a + 0.04, i * step));
      bar(t, f, s - 0.05, s + 0.05, y0, y1, 0.13, DARK, { top: false, bottom: false });
    }
    bar(t, f, a, c, y0 - 0.1, y0, 0.15, DARK);
    const color = rgb(pick(SIGNS, 's'));
    const name = names[r];
    if (name || cityHash(`${b.id}${r}n`) < 0.75) shiny(t, 0.3, 0.25, () => bar(t, f, a, c, z0, z1, 0.24, color));
    if (name && full) {
      const h = Math.min(0.5, (z1 - z0) * 0.62, (c - a - 0.4) / textWidth(name, 1));
      if (h > 0.14) shiny(t, 0, 1, () => letters(t, F, name, { s: f.L / 2 - (a + c) / 2, o: 0.25, y: (z0 + z1 - h) / 2, h, deep: 0.05 }));
    }
    if (cityHash(`${b.id}${r}w`) > 0.3 || !full) return;
    // маркиза
    const cloth = rgb(pick(AWNINGS, 'a'));
    const P = f.at;
    quad(t, P(a, 0.1, y1 + 0.05), P(c, 0.1, y1 + 0.05), P(c, 1.15, y1 - 0.45), P(a, 1.15, y1 - 0.45), [f.n[0], 1.5, f.n[1]], cloth);
    quad(t, P(a, 0.1, y1 + 0.04), P(c, 0.1, y1 + 0.04), P(c, 1.15, y1 - 0.46), P(a, 1.15, y1 - 0.46), [-f.n[0], -1.5, -f.n[1]], cloth);
    sheet(t, f, a, c, y1 - 0.68, y1 - 0.45, 1.15, cloth);
  });
}

const faceMid = (f) => {
  const [x, , y] = f.at(f.L / 2, 0, f.y0);
  return [x, y];
};

/** Навесной витраж: стойки и ригели поверх стекла. */
function curtain(t, b, faces, floorH, full, live) {
  if (!full) return;
  const color = rgb(b.glass.frame);
  const bars = faces.reduce((n, f) => n + glassBays(b, f.L), 0);
  const every = Math.max(1, Math.ceil(bars / 2200));
  for (const f of faces) {
    if (live && !f.f0) continue;
    const n = glassBays(b, f.L);
    for (let i = 0; i < n; i += every) {
      const s = Math.max(0.035, (i * f.L) / n);
      bar(t, f, s - 0.035, s + 0.035, f.y0, f.y1, 0.12, color, { top: false, bottom: false });
    }
    for (let k = Math.max(1, f.f0); k < f.f1; k++) {
      const y = f.y0 + (k - f.f0) * floorH;
      bar(t, f, 0, f.L, y - 0.05, y + 0.07, 0.07, color, { ends: false });
    }
  }
}

/** Мелочи на плоской крыше: антенны, ограждение, вентиляция. top — отметка крыши. */
export function roofDetails(t, b, top, full, clear) {
  const r = b.rect;
  const a = (r.angle * Math.PI) / 180;
  const at = (u, v) => [r.x + u * Math.cos(a) - v * Math.sin(a), r.y + u * Math.sin(a) + v * Math.cos(a)];
  const metal = rgb('#8a9094');
  if (b.look === 'industrial') {
    for (let i = 0; i < Math.min(8, Math.floor(r.w / 12)); i++) {
      const [x, y] = at((i + 0.5) * 12 - Math.min(8, Math.floor(r.w / 12)) * 6, 0);
      if (!clear(x, y, 1.5)) continue;
      block(t, x, y, 1.1, 1.1, r.angle, top, top + 0.9, metal);
      block(t, x, y, 1.5, 1.5, r.angle, top + 1.05, top + 1.25, metal, true);
      block(t, x, y, 0.8, 0.8, r.angle, top + 0.9, top + 1.05, DARK);
    }
    return;
  }
  if (['glass', 'public'].includes(b.look) && b.area > 400) {
    // чиллеры и короб вентиляции
    for (const [u, v, w, d, h] of [[-0.22, 0.16, 4.4, 2.2, 1.9], [-0.05, 0.16, 3.2, 2.2, 1.6], [0.2, -0.14, 6, 0.9, 0.8]]) {
      const [x, y] = at(u * r.w, v * r.d);
      if (!clear(x, y, Math.max(w, d) / 2 + 0.6)) continue;
      block(t, x, y, w, d, r.angle, top + 0.15, top + h, rgb('#c3c7c8'), true);
      if (d > 2) block(t, x, y, w * 0.7, d * 0.6, r.angle, top + h, top + h + 0.12, DARK);
    }
    return;
  }
  if (b.kind !== 'apartments' || b.floors < 4) return;
  for (let i = 0; i < Math.min(4, Math.ceil(r.w / 28)); i++) {
    const [x, y] = at(((i + 0.27) / Math.min(4, Math.ceil(r.w / 28)) - 0.5) * r.w, r.d * 0.12);
    if (!clear(x, y, 0.8)) continue;
    const h = 2.4 + cityHash(`${b.id}${i}m`) * 1.2;
    block(t, x, y, 0.06, 0.06, r.angle, top, top + h, metal);
    for (const k of full ? [0.72, 0.84, 0.96] : [0.9]) block(t, x, y, 1.3 - k * 0.7, 0.04, r.angle + 40 * i, top + h * k, top + h * k + 0.04, metal);
  }
  if (!full || b.floors < 5) return;
  // ограждение по краю крыши
  const inner = insetPolygon(b.points, b.points.map(() => 0.16));
  inner.forEach((p, i) => {
    const q = inner[(i + 1) % inner.length];
    const L = Math.hypot(q.x - p.x, q.y - p.y);
    if (L < 1.5) return;
    const an = (Math.atan2(q.y - p.y, q.x - p.x) * 180) / Math.PI;
    block(t, (p.x + q.x) / 2, (p.y + q.y) / 2, L, 0.04, an, top + 1.24, top + 1.28, metal);
    const n = Math.max(1, Math.round(L / 3));
    for (let k = 0; k < n; k++) block(t, p.x + ((q.x - p.x) * (k + 0.5)) / n, p.y + ((q.y - p.y) * (k + 0.5)) / n, 0.04, 0.04, an, top + 0.7, top + 1.24, metal);
  });
}

/** Кирпичная труба частного дома: у конька, выше него. */
export function chimney(t, b, top) {
  const r = b.rect;
  const a = (r.angle * Math.PI) / 180;
  const u = r.w * (cityHash(`${b.id}k`) < 0.5 ? 0.18 : -0.2);
  const v = r.d * 0.12;
  const rise = Math.min(3.2, r.d * 0.3);
  const [x, y] = [r.x + u * Math.cos(a) - v * Math.sin(a), r.y + u * Math.sin(a) + v * Math.cos(a)];
  block(t, x, y, 0.6, 0.6, r.angle, top + rise * 0.4, top + rise + 0.45, rgb('#8d5b4a'));
  block(t, x, y, 0.76, 0.76, r.angle, top + rise + 0.45, top + rise + 0.56, rgb('#a9a49a'), true);
}
