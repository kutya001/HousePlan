/**
 * Забор участка в 3D: пролёты между воротами по видам (model/fence.js) —
 * профнастил, дерево, штакетник, сетка, ковка, кирпичные столбы, кирпичная стена, бетонные панели.
 * У сплошных заборов и штакетника полотно — снаружи, а столбы и лаги — со стороны участка.
 */
import * as THREE from 'three';
import { box, mergeGeometries, mesh, planarUV } from '../meshUtils.js';
import { mat, TEX, getQuality } from '../materials.js';
import { fenceRuns } from '../../geometry/fence.js';
import { FENCE_TYPES } from '../../model/fence.js';
import { polygonSignedArea } from '../../core/geometry.js';

const POST = '#55504a';
const GAP = 0.06; // просвет под полотном: вода и снег не держатся у забора
const SHEET_Z = -0.02; // полотно — наружу от линии забора
const POST_Z = 0.05; // столб — внутрь участка, лага между ними

/** Колпак столба: пластина и пирамидка — вода стекает, труба закрыта. */
export function postCap(w, x, y, z = 0) {
  const top = new THREE.CylinderGeometry(0.004, (w / 2) * Math.SQRT2, w * 0.32, 4).rotateY(Math.PI / 4);
  return [box(w, 0.012, w, x, y, z), top.translate(x, y + 0.012 + w * 0.16, z)];
}

/**
 * Кирпичная стена: каменный цоколь, кладка с карнизом под крышкой, столбы в два кирпича
 * с шатровыми колпаками и кованая решётка поверху. h — высота с решёткой и колпаками.
 */
function masonry({ height: h, color }, { L, inward, fine, bin, place }) {
  const brick = bin(`masonry|${color}`, () => mat(color, { roughness: 0.9, map: 'brick' }), true);
  const stone = bin('masonry-stone', () => mat('#8b8078', { roughness: 0.95, map: 'stone' }), true);
  const cap = bin('masonry-cap', () => mat('#7d3a33', { roughness: 0.7 }));
  const iron = bin('masonry-iron', () => mat('#232527', { roughness: 0.5, metalness: 0.5 }));
  const grille = Math.min(0.55, h * 0.16);
  const wall = h - grille - 0.1;
  const n = Math.max(1, Math.round(L / 3.3));
  const out = -inward * 0.04; // столбы выступают на улицу
  stone.push(place(box(L, 0.4, 0.36, 0, 0, 0)));
  brick.push(place(box(L, wall - 0.4, 0.25, 0, 0.4, 0)));
  // карниз: два напуска и крышка
  brick.push(place(box(L, 0.16, 0.31, 0, wall - 0.3, 0)));
  cap.push(place(box(L, 0.03, 0.4, 0, wall - 0.03, 0)));
  for (let k = 0; k <= n; k++) {
    const x = -L / 2 + (L * k) / n;
    brick.push(place(box(0.51, h - 0.02, 0.51, x, 0, out)));
    cap.push(place(box(0.6, 0.06, 0.6, x, h - 0.02, out)));
    cap.push(place(new THREE.CylinderGeometry(0.01, 0.31 * Math.SQRT2, 0.26, 4).rotateY(Math.PI / 4).translate(x, h + 0.17, out)));
    if (k === n) continue;
    const span = L / n - 0.51;
    const x0 = x + 0.255;
    for (const y of [wall + 0.08, wall + grille * 0.72]) iron.push(place(box(span, 0.02, 0.02, x0 + span / 2, y, 0)));
    const m = Math.max(2, Math.round(span / (fine ? 0.13 : 0.26)));
    for (let i = 0; i < m; i++) {
      const xi = x0 + (span * (i + 0.5)) / m;
      const top = grille * (i % 2 ? 1 : 0.86);
      iron.push(place(box(0.016, top, 0.016, xi, wall, 0)));
      // пика и завиток
      if (fine) iron.push(place(new THREE.CylinderGeometry(0.001, 0.02, 0.07, 4).translate(xi, wall + top + 0.03, 0)));
      if (fine && i % 2) iron.push(place(new THREE.TorusGeometry(0.045, 0.007, 4, 8).translate(xi, wall + grille * 0.4, 0)));
    }
  }
}

export function buildFence(project) {
  const group = new THREE.Group();
  const fine = getQuality() !== 'low';
  const corners = project.site?.boundary || [];
  // куда смотрит участок: в осях пролёта (z) — в плюс или в минус
  const inward = corners.length > 2 && polygonSignedArea(corners) < 0 ? -1 : 1;
  // геометрии по материалам: ключ → { geoms, material, uv }
  const bins = new Map();
  const bin = (key, make, uv = false) => {
    if (!bins.has(key)) bins.set(key, { geoms: [], material: make(), uv });
    return bins.get(key).geoms;
  };
  for (const run of fenceRuns(project)) {
    const { a, b, height: h, color, type } = run;
    const L = run.length;
    const ang = Math.atan2(b.y - a.y, b.x - a.x);
    const mx = (a.x + b.x) / 2;
    const mz = (a.y + b.y) / 2;
    // деталь в осях пролёта (x — вдоль, от −L/2 до L/2) → на место
    const place = (g) => {
      g.rotateY(-ang);
      g.translate(mx, 0, mz);
      return g;
    };
    const t = FENCE_TYPES[type];
    const posts = bin('post', () => mat(POST, { roughness: 0.7 }));
    const panel = (tex, opts = {}) => bin(`panel|${color}|${tex}|${opts.opacity ?? 1}`, () => mat(color, { roughness: 0.6, map: tex || undefined, opacity: opts.opacity }), !!tex);
    if (type === 'masonry') {
      masonry(run, { L, inward, fine, bin, place });
      continue;
    }
    const n = Math.max(1, Math.round(L / (type === 'brick' ? 3 : 2.5)));
    const postAt = (k) => -L / 2 + (L * k) / n;
    if (type === 'brick') {
      const brick = bin('brick', () => mat('#9a5a45', { roughness: 0.9, map: 'brick' }), true);
      const base = bin('concrete', () => mat('#b5b2ab', { roughness: 0.95, map: 'concrete' }), true);
      for (let k = 0; k <= n; k++) {
        brick.push(place(box(0.38, h + 0.12, 0.38, postAt(k), 0, 0)));
        base.push(place(box(0.46, 0.05, 0.46, postAt(k), h + 0.12, 0)));
        // скат крышки столба
        if (fine) base.push(place(new THREE.CylinderGeometry(0.02, 0.21 * Math.SQRT2, 0.07, 4).rotateY(Math.PI / 4).translate(postAt(k), h + 0.204, 0)));
      }
      base.push(place(box(L, 0.3, 0.2, 0, 0, 0)));
      panel(t.tex).push(place(box(L - 0.38, h - 0.4, 0.025, 0, 0.3, 0)));
      continue;
    }
    const ps = type === 'concrete' ? 0.14 : 0.07;
    // полотно на лагах: столбы отступают внутрь участка, у ворот столб — сам столб ворот
    const hung = type === 'profsheet' || type === 'wood' || type === 'picket';
    const isCorner = (p) => corners.some((c) => Math.hypot(c.x - p.x, c.y - p.y) < 0.02);
    const ends = [isCorner(a), isCorner(b)];
    const pz = hung ? inward * POST_Z : 0;
    for (let k = 0; k <= n; k++) {
      let x = postAt(k);
      if (hung && (k === 0 || k === n)) {
        if (!ends[k ? 1 : 0]) continue;
        // на углу участка столб один на две стороны
        x += (k ? -1 : 1) * POST_Z;
      }
      posts.push(place(box(ps, h + 0.05, ps, x, 0, pz)));
      if (fine) posts.push(...postCap(ps + 0.02, x, h + 0.05, pz).map(place));
      else posts.push(place(box(ps + 0.03, 0.025, ps + 0.03, x, h + 0.05, pz)));
    }
    // полотно закрывает угол снаружи
    const e0 = hung && ends[0] ? 0.026 : 0;
    const e1 = hung && ends[1] ? 0.026 : 0;
    const wide = L + e0 + e1;
    const mid = (e1 - e0) / 2;
    /** Лаги — прямоугольная труба 40×20 между столбами и полотном. */
    const lags = (list, ys, t = 0.022) => {
      for (const y of ys) list.push(place(box(L, 0.04, t, 0, y, inward * 0.0015)));
    };
    if (type === 'picket' || type === 'forged') {
      const rails = type === 'forged' ? bin(`rail|${color}`, () => mat(color, { roughness: 0.5, metalness: 0.5 })) : panel('');
      const bars = rails;
      if (type === 'forged') for (const y of [0.15, h - 0.14]) rails.push(place(box(L, 0.025, 0.025, 0, y, 0)));
      else lags(posts, [0.28, h - 0.35]);
      const step = type === 'forged' ? 0.13 : 0.15;
      const bw = type === 'forged' ? 0.016 : 0.095;
      const count = Math.max(1, Math.floor(L / step));
      for (let k = 0; k < count; k++) {
        const x = -L / 2 + (L * (k + 0.5)) / count;
        // у кованого каждая вторая пика выше, у штакетника доски ровные
        const top = type === 'forged' ? h - 0.05 + (k % 2 ? 0.1 : 0) : h - 0.05;
        if (type === 'forged') bars.push(place(box(bw, top - 0.08, 0.016, x, 0.08, 0)));
        else bars.push(place(box(bw, top - GAP, 0.018, x, GAP, inward * SHEET_Z)));
      }
    } else if (type === 'mesh') {
      const wire = bin(`rail|${color}`, () => mat(color, { roughness: 0.5, metalness: 0.4 }));
      for (const y of [0.08, h - 0.04, h * 0.5]) wire.push(place(box(L, 0.02, 0.02, 0, y, 0)));
      panel('', { opacity: 0.28 }).push(place(box(L, h - 0.1, 0.006, 0, 0.08, 0)));
    } else {
      // сплошные: бетонные плиты между столбами; профнастил и доска — на лагах, сверху планка
      if (type === 'concrete') {
        panel(t.tex).push(place(box(L, h - 0.06, 0.06, 0, 0.03, 0)));
        continue;
      }
      panel(t.tex).push(place(box(wide, h - GAP, 0.012, mid, GAP, inward * SHEET_Z)));
      lags(posts, h > 2.2 ? [0.28, h * 0.5, h - 0.32] : [0.28, h - 0.32]);
      if (fine) posts.push(place(box(wide, 0.03, 0.024, mid, h - 0.02, inward * SHEET_Z)));
    }
  }
  for (const { geoms, material, uv } of bins.values()) {
    let g = mergeGeometries(geoms);
    if (!g) continue;
    if (uv && TEX.on) g = planarUV(g);
    group.add(mesh(g, material, { kind: 'site', id: 'site' }, { cast: material.opacity >= 1 }));
  }
  return group;
}
