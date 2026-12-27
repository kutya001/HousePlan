/**
 * Окна, двери, ворота и проёмы в 3D. Модель строится в локальной системе проёма:
 * X — вдоль стены, Y — вверх от пола, Z — по нормали стены (сторона A стены — +Z).
 * Створки дверей — отдельные узлы (петля, рельс, подъём, рулон), чтобы их можно было
 * открывать в режиме прогулки: описание движений — в group.userData.door.
 * Что именно строить (полотно, фрамуга, боковое остекление, арка) — model/openings.js.
 *
 * Здесь — сборка и простые модели для «быстрой» графики; подробные (филёнки, штапики,
 * ручки, наличники, складки штор) — в openingDetails.js.
 */
import * as THREE from 'three';
import { box, mergeGeometries, mesh, prism3D, planarUV } from '../meshUtils.js';
import { mat, windowGlassMat, TEX, getQuality } from '../materials.js';
import { pointOnWall } from '../../geometry/wallGeometry.js';
import { openingLook, archRise } from '../../model/openings.js';
import { wallType } from '../../model/wallTypes.js';
import { METAL } from './itemParts.js';
import { FW, LEAF_T, windowDetails, doorDetails, archDetails, gateDetails, gateTrack, dressingDetails, grainUV, doorLayout, foldChain, swingLeaves, swingMotion, threadMat, casement, hung } from './openingDetails.js';

const shade = (hex, k) => `#${new THREE.Color(hex).multiplyScalar(k).getHexString()}`;

/** Цвет дерева (от светлого дуба до венге) — на полотне видны волокна; крашеное — гладкое. */
function isWoody(hex) {
  const c = new THREE.Color(hex).getHSL({}, THREE.SRGBColorSpace);
  return c.h > 0.03 && c.h < 0.13 && c.s > 0.15 && c.l > 0.1 && c.l < 0.78;
}
/** Число из id проёма: у каждой двери свой рисунок дерева, у каждой шторы свои складки. */
const seedOf = (id) => [...String(id)].reduce((s, ch) => (s * 31 + ch.charCodeAt(0)) % 9973, 7);

/**
 * @param wallMats { a, b } — материалы сторон стены (+Z и −Z): ими закрыты углы над аркой
 * @param inside — сторона комнаты: +1 (сторона A, +Z) или −1; там висят шторы
 */
export function buildOpening(g, o, base, wallH, wallMats = null, { inside = 1 } = {}) {
  const group = new THREE.Group();
  const c = pointOnWall(g, o.t);
  group.position.set(c.x, base, c.y);
  group.rotation.y = Math.atan2(-g.d.y, g.d.x);
  const ref = { kind: 'opening', id: o.id };
  const look = openingLook(o);
  const size = { w: o.width, H: Math.min(o.height, wallH - o.sill), T: g.half * 2, y0: o.kind === 'window' ? o.sill : 0 };
  // статичные части по материалам и подвижные створки
  const parts = { frame: [], glass: [], leaf: [], trim: [], metal: [], seal: [], groove: [], wallA: [], wallB: [], moving: [] };
  const detailed = getQuality() !== 'low';
  const exterior = g.wall?.kind === 'exterior';
  const glassWall = !!(g.wall && wallType(g.wall).glass);
  // наличник на фасаде: не на стекле и не под землёй (окна подвала)
  const facade = exterior && !glassWall && (o.kind !== 'window' || base + size.y0 > 0.02);
  const ctx = { inside, exterior, glassWall, facade, wallH };
  const build = detailed ? { window: windowDetails, gate: gateDetails, door: doorDetails, arch: archDetails } : { window: windowParts, gate: gateParts, door: doorParts, arch: archParts };
  build[look.gate ? 'gate' : build[o.kind] ? o.kind : 'arch'](parts, o, look, size, ctx);

  const seed = seedOf(o.id);
  const grain = detailed && look.leaf !== 'metal' && isWoody(look.leafColor);
  const mats = {
    frame: mat(look.frameColor, { roughness: 0.5 }),
    leaf: mat(look.leafColor, { roughness: look.leaf === 'metal' || look.gate ? 0.45 : 0.6, metalness: look.leaf === 'metal' ? 0.3 : 0, map: grain ? 'woodgrain' : undefined }),
    trim: mat(shade(look.leafColor, 0.82), { roughness: 0.6 }),
    metal: detailed ? mat(METAL, { roughness: 0.32, metalness: 0.6 }) : mat('#9aa1a8', { roughness: 0.35, metalness: 0.6 }),
    seal: threadMat('#26282b', look.frameColor), // резиновый уплотнитель
    groove: threadMat(shade(look.leafColor, 0.55), shade(look.leafColor, grain ? 0.85 : 1)), // дно пазов полотна
    glass: windowGlassMat(),
  };
  const add = (host, list, material, cast = true) => {
    let geo = mergeGeometries(list.filter(Boolean));
    if (!geo) return;
    if (TEX.on && material.map) geo = grainUV(geo, seed);
    host.add(mesh(geo, material, ref, { cast }));
  };
  const fill = (host, p) => {
    add(host, p.frame || [], mats.frame);
    add(host, p.leaf || [], mats.leaf);
    add(host, p.trim || [], mats.trim);
    add(host, p.metal || [], mats.metal);
    add(host, p.seal || [], mats.seal, false);
    add(host, p.groove || [], mats.groove, false);
    add(host, p.glass || [], mats.glass, false);
  };
  if (o.kind === 'window' && look.dressing !== 'none') {
    if (detailed) {
      const d = dressingDetails(look, size, ctx, seed);
      parts.metal.push(...d.metal);
      group.add(mesh(d.geo, mat(look.dressingColor, d.fabric ? { roughness: 0.95, map: 'fabric' } : { roughness: 0.5 }), ref));
    } else {
      const d = windowDressing(look, size, inside);
      if (d) group.add(mesh(TEX.on ? planarUV(d.geo) : d.geo, d.material, ref, { cast: true }));
    }
  }
  fill(group, parts);
  // углы над аркой — продолжение стены: с каждой стороны своя отделка
  for (const [list, material] of [
    [parts.wallA, wallMats?.a || mats.frame],
    [parts.wallB, wallMats?.b || mats.frame],
  ]) {
    let geo = mergeGeometries(list.filter(Boolean));
    if (!geo) continue;
    if (TEX.on && material.map) geo = planarUV(geo);
    group.add(mesh(geo, material, ref));
  }

  if (parts.moving.length) {
    const moving = [];
    const make = (mv) => {
      const node = new THREE.Group();
      node.position.set(mv.pivot.x, mv.pivot.y, mv.pivot.z);
      if (mv.own) for (const k of ['frame', 'glass', 'metal', 'seal']) for (const geo of mv[k] || []) geo.translate(-mv.pivot.x, -mv.pivot.y, -mv.pivot.z);
      fill(node, mv);
      moving.push({ node, motion: mv.motion, base: node.position.clone() });
      for (const child of mv.children || []) node.add(make(child));
      return node;
    };
    for (const mv of parts.moving) group.add(make(mv));
    group.userData.door = { id: o.id, parts: moving };
  }
  group.userData.ref = ref;
  return group;
}

// ── Арка ─────────────────────────────────────────────────────────────────

/** Высота арки над полом проёма в точке x (x — от центра проёма). */
function archY(x, w, top, rise) {
  const R = (w * w) / 4 + rise * rise;
  const r = R / (2 * rise);
  return top - r + Math.sqrt(Math.max(0, r * r - x * x));
}

/**
 * Арочный верх: углы между прямоугольником проёма и дугой закрыты «стеной»
 * (две половины толщины — у каждой стороны своя отделка), по дуге — обрамление.
 */
function archTop(parts, { w, T }, top, rise, { casing = FW, depth = T + 0.02 } = {}) {
  const N = 12;
  const pts = [];
  for (let k = 0; k <= N; k++) {
    const x = -w / 2 + (w / 2) * (k / N);
    pts.push({ x, y: archY(x, w, top, rise) });
  }
  const gap = 0.008; // щель под стекло между половинами
  for (const side of [-1, 1]) {
    // угол проёма первым: от него видна вся дуга, веер треугольников не выходит за контур
    const poly = [{ x: side * (-w / 2), y: top }, ...pts.map((p) => ({ x: side * p.x, y: p.y }))];
    parts.wallA.push(prism3D(poly.map((p) => ({ ...p, z: gap })), { x: 0, y: 0, z: T / 2 - gap }));
    parts.wallB.push(prism3D(poly.map((p) => ({ ...p, z: -gap })), { x: 0, y: 0, z: -(T / 2 - gap) }));
    // обрамление по дуге — короткие бруски
    for (let k = 0; k < N; k++) {
      const a = pts[k];
      const b = pts[k + 1];
      const L = Math.hypot(b.x - a.x, b.y - a.y);
      const seg = new THREE.BoxGeometry(L + 0.01, casing, depth);
      seg.rotateZ(Math.atan2(b.y - a.y, b.x - a.x) * side);
      seg.translate((side * (a.x + b.x)) / 2, (a.y + b.y) / 2 - casing / 2, 0);
      parts.frame.push(seg);
    }
  }
}

// ── Окно ─────────────────────────────────────────────────────────────────

/**
 * Шторы со стороны комнаты (простые): шторы с волнистыми складками на карнизе (раздвинуты по
 * сторонам окна, до пола), жалюзи из ламелей в проёме или римская штора — сложенная
 * гармошкой ткань в верхней трети окна.
 */
function windowDressing(look, { w, H, T, y0 }, inside) {
  const top = y0 + H;
  const face = inside * (T / 2); // плоскость стены со стороны комнаты
  const geos = [];
  if (look.dressing === 'curtains') {
    const pw = Math.max(0.35, w * 0.32);
    const yTop = top + 0.12;
    const ph = yTop - 0.03;
    const rod = new THREE.CylinderGeometry(0.012, 0.012, w + 0.5, 10);
    rod.rotateZ(Math.PI / 2);
    rod.translate(0, yTop + 0.03, face + inside * 0.09);
    geos.push(rod);
    for (const sx of [-1, 1]) {
      const g = new THREE.PlaneGeometry(pw, ph, 18, 1);
      const pos = g.attributes.position;
      // складки: волна поперёк ширины, у карниза — чаще
      for (let i = 0; i < pos.count; i++) pos.setZ(i, Math.sin((pos.getX(i) / pw) * Math.PI * 7) * 0.03);
      g.computeVertexNormals();
      g.translate(sx * (w / 2 + 0.25 - pw / 2), ph / 2 + 0.03, face + inside * 0.09);
      geos.push(g.toNonIndexed());
    }
    return { geo: mergeGeometries(geos), material: mat(look.dressingColor, { roughness: 0.95, map: 'fabric' }) };
  }
  if (look.dressing === 'blinds') {
    const n = Math.max(4, Math.round((H - 0.06) / 0.05));
    const z = face + inside * 0.035;
    geos.push(box(w + 0.04, 0.035, 0.05, 0, top - 0.035, z));
    for (let i = 0; i < n; i++) {
      const slat = new THREE.BoxGeometry(w, 0.003, 0.045);
      slat.rotateX(0.45 * inside);
      slat.translate(0, y0 + 0.03 + ((H - 0.09) * i) / n, z);
      geos.push(slat);
    }
    return { geo: mergeGeometries(geos), material: mat(look.dressingColor, { roughness: 0.5 }) };
  }
  if (look.dressing === 'roman') {
    const z = face + inside * 0.04;
    const folds = 4;
    const fh = (H * 0.34) / folds;
    for (let i = 0; i < folds; i++) geos.push(box(w + 0.04, fh, 0.03 + (i === 0 ? 0.01 : 0), 0, top - fh * (i + 1), z));
    return { geo: mergeGeometries(geos), material: mat(look.dressingColor, { roughness: 0.95, map: 'fabric' }) };
  }
  return null;
}

function windowParts(parts, o, look, { w, H, T, y0 }, { inside }) {
  const fd = Math.min(0.09, T * 0.6);
  const top = y0 + H;
  const rise = look.arched ? archRise(w, H) : 0;
  const { frame, glass } = parts;
  // высота в свету в точке x: под аркой — до дуги
  const clear = (x) => (look.arched ? archY(Math.min(Math.abs(x), w / 2), w, top, rise) : top) - FW;
  frame.push(box(FW, H - rise, fd, -w / 2 + FW / 2, y0, 0));
  frame.push(box(FW, H - rise, fd, w / 2 - FW / 2, y0, 0));
  frame.push(box(w, FW, fd, 0, y0, 0));
  if (look.arched) archTop(parts, { w, T }, top, rise, { depth: fd });
  else frame.push(box(w, FW, fd, 0, top - FW, 0));
  const n = { single: 1, double: 2, triple: 3, panoramic: Math.max(2, Math.round(w / 1)) }[o.style] || 2;
  for (let i = 1; i < n; i++) {
    const x = -w / 2 + (w / n) * i;
    frame.push(box(0.05, Math.max(0.05, clear(x) - y0 - FW), fd * 0.9, x, y0 + FW, 0));
  }
  const opens = !look.arched && o.style !== 'panoramic' && H > 0.4;
  if (!opens) glass.push(box(w - 2 * FW, H - 2 * FW + (look.arched ? FW : 0), 0.012, 0, y0 + FW, 0));
  for (let i = 0; opens && i < n; i++) {
    const x0 = -w / 2 + (i ? (w / n) * i + 0.025 : FW);
    const x1 = -w / 2 + (i < n - 1 ? (w / n) * (i + 1) - 0.025 : w - FW);
    const pane = box(x1 - x0, H - 2 * FW, 0.012, (x0 + x1) / 2, y0 + FW, 0);
    if (o.style === 'triple' && i === 1) {
      glass.push(pane);
      continue;
    }
    // створка: стекло с обвязкой, распахивается в комнату
    const s = 0.035;
    const z = inside * 0.012;
    const bars = [box(s, H - 2 * FW, 0.04, x0 + s / 2, y0 + FW, z), box(s, H - 2 * FW, 0.04, x1 - s / 2, y0 + FW, z), box(x1 - x0 - 2 * s, s, 0.04, (x0 + x1) / 2, y0 + FW, z), box(x1 - x0 - 2 * s, s, 0.04, (x0 + x1) / 2, y0 + H - FW - s, z)];
    const right = o.style === 'single' ? !!o.flipHinge : i > 0;
    parts.moving.push(hung({ frame: bars, glass: [pane], metal: [], seal: [] }, { x: right ? x1 : x0, y: 0, z: (inside * fd) / 2 }, casement(inside, right ? -1 : 1)));
  }
  // раскладка: тонкие горбыльки делят каждую створку на клетки
  if (look.grid) {
    const bar = 0.022;
    const sash = w / n;
    for (let i = 0; i < n; i++) {
      const x = -w / 2 + sash * (i + 0.5);
      if (sash > 0.5) frame.push(box(bar, Math.max(0.05, clear(x) - y0 - FW), 0.03, x, y0 + FW, 0));
    }
    const rows = Math.max(2, Math.round((H - 2 * FW) / 0.45));
    for (let r = 1; r < rows; r++) {
      const y = y0 + FW + ((H - 2 * FW) / rows) * r;
      // под аркой горбылёк короче — до дуги
      let half = w / 2 - FW;
      if (look.arched && y > top - rise) {
        const R = ((w * w) / 4 + rise * rise) / (2 * rise);
        half = Math.min(half, Math.sqrt(Math.max(0, R * R - (y - (top - R)) ** 2)) - FW);
      }
      if (half > 0.1) frame.push(box(half * 2, bar, 0.03, 0, y - bar / 2, 0));
    }
  }
  // подоконник с двух сторон; у окна в пол — порожек: иначе под рамой виден срез стены (утеплитель, кладка)
  // верх доски на 4 мм выше низа проёма — иначе совпадает с верхом стены под окном и мерцает
  if (o.sill > 0.2) frame.push(box(w + 0.08, 0.034, T + 0.1, 0, y0 - 0.03, 0));
  else if (o.sill > 0.005) frame.push(box(w + 0.02, 0.018, T + 0.03, 0, y0 - 0.014, 0));
}

// ── Полотно двери ────────────────────────────────────────────────────────

/**
 * Полотно в осях створки: петля в x = 0, полотно — от неё на dir · lw, низ в y = 0.
 * @returns {{ leaf, trim, glass, metal }} списки геометрий по материалам
 */
function leafGeoms(kind, lw, lh, dir, { handle = 'lever' } = {}) {
  const cx = (dir * lw) / 2;
  const out = { leaf: [], trim: [], glass: [], metal: [] };
  const hx = dir * (lw - 0.08); // ручка — у свободного края
  if (kind === 'glass') {
    // стекло без рамы: фурнитура у петель и ручка-скоба
    out.glass.push(box(lw, lh - 0.01, 0.012, cx, 0, 0));
    for (const y of [0.02, lh - 0.09]) out.metal.push(box(0.14, 0.06, 0.03, dir * 0.07, y, 0));
    if (handle) out.metal.push(box(0.022, 0.42, 0.07, hx, 0.85, 0));
    return out;
  }
  if (kind === 'glazed') {
    // обвязка, глухая филёнка снизу и стекло сверху
    const st = Math.min(0.11, lw * 0.18);
    const rail = 0.95;
    out.leaf.push(box(st, lh, LEAF_T, dir * (st / 2), 0, 0), box(st, lh, LEAF_T, dir * (lw - st / 2), 0, 0));
    out.leaf.push(box(lw - 2 * st, 0.12, LEAF_T, cx, lh - 0.12, 0), box(lw - 2 * st, 0.13, LEAF_T, cx, rail - 0.13, 0), box(lw - 2 * st, 0.2, LEAF_T, cx, 0, 0));
    out.trim.push(box(lw - 2 * st, rail - 0.33, 0.028, cx, 0.2, 0));
    out.glass.push(box(lw - 2 * st, lh - 0.12 - rail, 0.012, cx, rail, 0));
  } else if (kind === 'panel') {
    // филёнки: две выступающие вставки
    out.leaf.push(box(lw, lh, LEAF_T, cx, 0, 0));
    const pw = lw - 0.24;
    if (pw > 0.15) {
      out.trim.push(box(pw, lh * 0.34, LEAF_T + 0.012, cx, 0.16, 0));
      out.trim.push(box(pw, lh * 0.44, LEAF_T + 0.012, cx, 0.16 + lh * 0.34 + 0.12, 0));
    }
  } else if (kind === 'metal') {
    // входная: толще, с горизонтальным тиснением и накладкой замка
    out.leaf.push(box(lw, lh, 0.06, cx, 0, 0));
    for (const k of [0.25, 0.5, 0.75]) out.trim.push(box(lw - 0.16, 0.012, 0.068, cx, lh * k, 0));
    if (handle) out.metal.push(box(0.05, 0.3, 0.075, hx, 0.9, 0));
  } else {
    out.leaf.push(box(lw, lh, LEAF_T, cx, 0, 0));
  }
  if (handle === 'lever') out.metal.push(box(0.12, 0.025, 0.075, hx - dir * 0.02, 1.0, 0));
  else if (handle === 'pull') out.metal.push(box(0.02, 0.2, 0.075, hx + dir * 0.02, 0.95, 0));
  return out;
}

// ── Дверь ────────────────────────────────────────────────────────────────

/** Порог наружной двери и ворот: закрывает срез фундамента от полотна до края стены. */
const threshold = (w, T, out) => box(w - 0.01, 0.008, T / 2 + 0.012, 0, 0.001, (out * (T / 2 + 0.012)) / 2);

function doorParts(parts, o, look, size, { inside, exterior }) {
  const { frame, glass, moving } = parts;
  const { w, H, T } = size;
  const lay = doorLayout(o, look, size);
  const { rise, side, transom, fd, sgn, dl, dr, cx, iw, ih } = lay;
  // коробка по всему проёму
  // арочный верх: полотно прямое, над ним — полукруглая фрамуга со стеклом
  frame.push(box(FW, H - rise, fd, -w / 2 + FW / 2, 0, 0));
  frame.push(box(FW, H - rise, fd, w / 2 - FW / 2, 0, 0));
  if (look.arched) archTop(parts, { w, T }, H, rise, { depth: fd });
  else frame.push(box(w, FW, fd, 0, H - FW, 0));
  if (transom > 0) {
    frame.push(box(w - 2 * FW, FW, fd, 0, ih, 0));
    if (transom > FW + 0.05) glass.push(box(w - 2 * FW, transom - FW + (rise ? FW / 2 : 0), 0.012, 0, ih + FW, 0));
  }
  for (const [sw, edge, dirX] of [
    [side.left, -w / 2 + FW, 1],
    [side.right, w / 2 - FW, -1],
  ]) {
    if (!sw) continue;
    frame.push(box(FW, ih, fd, edge + dirX * (sw - FW / 2), 0, 0)); // стойка между остеклением и дверью
    glass.push(box(sw - FW, ih - 0.12, 0.012, edge + (dirX * (sw - FW)) / 2, 0.12, 0));
    frame.push(box(sw - FW, 0.12, fd * 0.8, edge + (dirX * (sw - FW)) / 2, 0, 0)); // глухой низ
  }
  if (exterior) parts.metal.push(threshold(w, T, -inside));
  const zOff = sgn * (fd / 2 - 0.025);
  const leaf = look.leaf;

  if (o.style === 'sliding') {
    // одна половина стоит, вторая едет вдоль неё
    const pw = iw / 2 + 0.05;
    const fixed = leafGeoms(leaf, pw, ih - 0.02, 1, { handle: null });
    for (const k of ['leaf', 'trim', 'glass', 'metal']) for (const geo of fixed[k]) parts[k].push(geo.translate(cx - 0.025, 0, -0.02));
    moving.push({ ...leafGeoms(leaf, pw, ih - 0.02, 1, { handle: 'pull' }), pivot: { x: cx - iw / 2, y: 0, z: 0.02 }, motion: { type: 'slide', dx: iw / 2 - 0.02 } });
    frame.push(box(iw, 0.02, 0.08, cx, 0, 0)); // направляющая в полу
    return;
  }
  if (o.style === 'fold') {
    moving.push(foldChain(o, lay, zOff, (pw, dir, last) => leafGeoms(leaf, pw, ih - 0.01, dir, { handle: last ? 'pull' : null })));
    return;
  }
  for (const lf of swingLeaves(o, lay))
    moving.push({ ...leafGeoms(leaf, lf.width, ih - 0.01, lf.dir, { handle: o.style === 'double' ? 'pull' : 'lever' }), pivot: { x: lf.hinge, y: 0, z: zOff }, motion: swingMotion(sgn, lf.dir) });
}

// ── Ворота ───────────────────────────────────────────────────────────────

function gateParts(parts, o, look, { w, H, T }, { inside, exterior, wallH }) {
  const { moving, frame } = parts;
  const sgn = o.flipSide ? -1 : 1;
  if (exterior) parts.metal.push(threshold(w, T, -inside));
  if (o.style === 'garage_swing') {
    // две створки на петлях: обвязка, доски и накладные петли
    for (const dir of [1, -1]) {
      const lw = w / 2 - 0.01;
      const cx = (dir * lw) / 2;
      const leaf = [box(lw, H - 0.02, 0.05, cx, 0.01, 0)];
      const trim = [];
      for (const y of [0.12, H / 2 - 0.06, H - 0.26]) trim.push(box(lw - 0.04, 0.12, 0.07, cx, y, 0));
      for (const x of [0.06, lw - 0.06]) trim.push(box(0.1, H - 0.06, 0.066, dir * x, 0.03, 0));
      const metal = [box(0.03, 0.26, 0.085, dir * (lw - 0.1), H * 0.45, 0)];
      for (const y of [0.3, H - 0.4]) metal.push(box(0.5, 0.05, 0.075, dir * 0.25, y, 0));
      moving.push({ leaf, trim, metal, glass: [], pivot: { x: (-dir * w) / 2, y: 0, z: sgn * (T / 2 - 0.03) }, motion: { type: 'swing', angle: -sgn * dir * (Math.PI / 2) * 0.98 } });
    }
    return;
  }
  if (o.style === 'garage_roll') {
    // полотно из ламелей сматывается в короб над проёмом
    const leaf = [box(w - 0.04, H, 0.022, 0, -H, 0)];
    const trim = [];
    for (let y = 0.08; y < H; y += 0.09) trim.push(box(w - 0.04, 0.012, 0.03, 0, -y, 0));
    moving.push({ leaf, trim, metal: [box(w - 0.04, 0.05, 0.035, 0, -H, 0)], glass: [], pivot: { x: 0, y: H, z: 0 }, motion: { type: 'roll', amount: 0.93 } });
    frame.push(box(w + 0.1, 0.24, 0.24, 0, H - 0.02, -sgn * (T / 2 + 0.1))); // короб
    for (const x of [-w / 2 + 0.02, w / 2 - 0.02]) frame.push(box(0.04, H, 0.06, x, 0, 0)); // направляющие
    return;
  }
  // подъёмное полотно: вверх и под потолок гаража
  const part = { leaf: [box(w, H, 0.05, 0, -H / 2, 0)], trim: [], metal: [], glass: [], pivot: { x: 0, y: H / 2, z: 0 }, motion: { ...gateTrack(H, wallH, H / 2, exterior ? inside : -sgn), from: H / 2 } };
  for (let y = 0.45; y < H - 0.1; y += 0.5) part.metal.push(box(w - 0.02, 0.015, 0.06, 0, y - H / 2, 0));
  moving.push(part);
}

// ── Проём без двери ──────────────────────────────────────────────────────

function archParts(parts, o, look, { w, H, T }) {
  const { frame } = parts;
  const fd = T + 0.02;
  // наличник
  const rise = look.arched ? archRise(w, H) : 0;
  frame.push(box(0.04, H - rise, fd, -w / 2 + 0.02, 0, 0));
  frame.push(box(0.04, H - rise, fd, w / 2 - 0.02, 0, 0));
  if (look.arched) archTop(parts, { w, T }, H, rise, { casing: 0.04, depth: fd });
  else frame.push(box(w, 0.04, fd, 0, H - 0.04, 0));
}
