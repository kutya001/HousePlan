/**
 * Подробные двери, окна, ворота и шторы — для обычной и высокой графики («быстрая» строит
 * простые бруски, см. buildOpenings.js). Почти всё — профили, протянутые вдоль контура
 * проёма с «усом» в углах, как настоящие рамы и наличники: рельеф получается дешевле,
 * чем из брусков. Координаты те же: X — вдоль стены, Y — вверх, Z — по нормали стены.
 */
import * as THREE from 'three';
import { box, cylinder, mergeGeometries, planarUV, prism3D, toGeometry } from '../meshUtils.js';
import { xcyl, zcyl } from './itemParts.js';
import { BASEBOARD_T } from './buildStructure.js';
import { archRise, doorArchRise } from '../../model/openings.js';
import { rng } from '../random.js';
import { keepDaylight } from '../daylight.js';

export const FW = 0.06; // ширина бруска коробки и рамы
export const LEAF_T = 0.045; // толщина полотна
const IMPOST = 0.03; // половина ширины импоста (стойки между створками)
const SASH = 0.05; // ширина бруска створки
const ARC_N = 14; // отрезков в дуге арки
const FACADE_W = 0.045; // наличник на фасаде: ширина
const FACADE_T = 0.018; // и выступ
const CASING_W = 0.06; // наличник двери в помещении
const CASING_T = BASEBOARD_T + 0.004; // толще плинтуса: он уходит под наличник

// ── Тёмные нитки ─────────────────────────────────────────────────────────

const threads = new Map();

/**
 * Материал тонких тёмных линий — уплотнителя у стекла, дна пазов и щелей. Вблизи он тёмный,
 * а с расстоянием принимает цвет рамы или полотна (far): линия тоньше точки экрана иначе
 * рисуется издали пунктиром. Комнатный свет — как у соседних деталей.
 */
export function threadMat(dark, far) {
  const key = `${dark}|${far}`;
  if (!threads.has(key)) {
    const m = keepDaylight(new THREE.MeshStandardMaterial({ color: dark, roughness: 0.7, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetUnits: 1 }), { userData: { daylight: true } });
    m.userData.shared = true; // свой шейдер: копировать и перекрашивать нельзя
    const tone = { value: new THREE.Color(far) };
    const base = m.onBeforeCompile;
    m.customProgramCacheKey = () => 'thread';
    m.onBeforeCompile = (sh, renderer) => {
      base(sh, renderer);
      sh.uniforms.farTone = tone;
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec3 farTone;')
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, farTone, smoothstep(3.0, 7.5, length(vViewPosition)));');
    };
    threads.set(key, m);
  }
  return threads.get(key);
}

// ── Построение ───────────────────────────────────────────────────────────

const quad = (pos, a, b, c, d) => pos.push(...a, ...b, ...c, ...a, ...c, ...d);

/** Профиль для другой стороны стены: Z меняет знак, обход — обратный. */
const facing = (profile, s) => (s > 0 ? profile : profile.map(([u, z]) => [u, -z]).reverse());

/**
 * Протянуть профиль вдоль ломаной в плоскости стены; в углах — «ус».
 * @param path — [{ x, y }], проём слева по ходу (против часовой стрелки)
 * @param profile — [[u, z], …]: u — от линии внутрь проёма, z — по нормали стены;
 *   от передней (+Z) грани к задней
 */
export function sweep(path, profile, closed = true) {
  const n = path.length;
  const dirs = path.map((p, i) => {
    const q = path[(i + 1) % n];
    const L = Math.hypot(q.x - p.x, q.y - p.y) || 1;
    return { x: (q.x - p.x) / L, y: (q.y - p.y) / L };
  });
  const miter = path.map((_, i) => {
    const a = closed || i > 0 ? dirs[(i - 1 + n) % n] : dirs[i];
    const b = closed || i < n - 1 ? dirs[i] : dirs[i - 1];
    const k = 1 / Math.max(0.2, 1 + a.x * b.x + a.y * b.y);
    return { x: -(a.y + b.y) * k, y: (a.x + b.x) * k };
  });
  const at = (i, [u, z]) => [path[i].x + miter[i].x * u, path[i].y + miter[i].y * u, z];
  const pos = [];
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const j = (i + 1) % n;
    for (let k = 0; k + 1 < profile.length; k++) quad(pos, at(i, profile[k]), at(j, profile[k]), at(j, profile[k + 1]), at(i, profile[k + 1]));
  }
  return toGeometry(pos);
}

/**
 * Брусок сечения poly вдоль оси от a до b. Сечение: для 'x' — [y, z], для 'y' — [x, z].
 * open — не замкнутое сечение (лист металла), caps — закрыть торцы.
 */
export function extrude(axis, poly, a, b, { caps = true, open = false } = {}) {
  let area = 0;
  poly.forEach(([p, q], i) => {
    const [p2, q2] = poly[(i + 1) % poly.length];
    area += p * q2 - p2 * q;
  });
  const list = area < 0 !== (axis === 'y') ? [...poly].reverse() : poly;
  const at = axis === 'x' ? (t, [p, q]) => [t, p, q] : (t, [p, q]) => [p, t, q];
  const pos = [];
  const n = list.length;
  for (let i = 0; i < (open ? n - 1 : n); i++) {
    const p = list[i];
    const q = list[(i + 1) % n];
    quad(pos, at(a, p), at(a, q), at(b, q), at(b, p));
  }
  if (caps && !open)
    for (let i = 1; i < n - 1; i++) {
      pos.push(...at(b, list[0]), ...at(b, list[i]), ...at(b, list[i + 1]));
      pos.push(...at(a, list[0]), ...at(a, list[i + 1]), ...at(a, list[i]));
    }
  return toGeometry(pos);
}

const rect = (x0, y0, x1, y1) => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
/** Проём без низа: вверх по правому краю, поперёк и вниз по левому. */
const portal = (x0, x1, y0, y1) => [{ x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }, { x: x0, y: y0 }];

/** Прямоугольник лицом к s·Z. */
function flat(pos, x0, y0, x1, y1, z, s) {
  if (s > 0) quad(pos, [x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]);
  else quad(pos, [x1, y0, z], [x0, y0, z], [x0, y1, z], [x1, y1, z]);
}

/** Накладка на плоскости z лицом к s: фаска по краю, задней стенки нет. x, y — центр. */
export function plate(w, h, t, x, y, z, s, bevel = Math.min(0.002, t / 2)) {
  const r = rect(x - w / 2, y - h / 2, x + w / 2, y + h / 2);
  const pos = [];
  flat(pos, x - w / 2 + bevel, y - h / 2 + bevel, x + w / 2 - bevel, y + h / 2 - bevel, z + s * t, s);
  const ring = facing([[0, s * z], [0, s * z + t - bevel], [bevel, s * z + t]], s);
  return mergeGeometries([sweep(r, ring), toGeometry(pos)]);
}

/** Брусок с фасками вдоль оси: стойка, импост, горбылёк. half — [по стене, по Z]. */
function bar(axis, half, depth, a, b, c = 0, z = 0, bevel = 0.005) {
  const e = Math.min(bevel, half * 0.6, depth * 0.6);
  const p = [[-half, -depth + e], [-half + e, -depth], [half - e, -depth], [half, -depth + e], [half, depth - e], [half - e, depth], [-half + e, depth], [-half, depth - e]];
  return extrude(axis, p.map(([u, v]) => [c + u, z + v]), a, b, { caps: false });
}

/**
 * Рисунок волокон вдоль полотна (вверх): у текстуры дерева они идут по горизонтали.
 * seed — сдвиг, чтобы соседние двери не были близнецами.
 */
export function grainUV(geo, seed = 0) {
  const g = planarUV(geo);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i) + seed * 0.37, uv.getX(i) + seed * 0.61);
  return g;
}

// ── Арка ─────────────────────────────────────────────────────────────────

/** Дуга арки: центр (0, cy) и радиус r по ширине проёма, верху и подъёму. */
function arcOf(w, top, rise) {
  const r = ((w * w) / 4 + rise * rise) / (2 * rise);
  return { r, cy: top - r };
}

/** Точки дуги справа налево между x1 и x0; inset — отступ от проёма внутрь. */
function arcPoints(arc, x1, x0, inset = 0, n = ARC_N) {
  const r = arc.r - inset;
  const angle = (x) => Math.acos(Math.max(-1, Math.min(1, x / r)));
  const [a, b] = [angle(x1), angle(x0)];
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = a + ((b - a) * i) / n;
    return { x: Math.cos(t) * r, y: arc.cy + Math.sin(t) * r };
  });
}

/** Высота дуги в точке x. */
const arcY = (arc, x, inset = 0) => arc.cy + Math.sqrt(Math.max(0, (arc.r - inset) ** 2 - x * x));

/** Углы над аркой закрыты «стеной»: две половины толщины, у каждой стороны своя отделка. */
function archFill(parts, { w, T }, top, arc) {
  const gap = 0.008; // щель под стекло между половинами
  const pts = arcPoints(arc, w / 2, 0, 0, ARC_N / 2);
  for (const side of [-1, 1]) {
    const poly = [{ x: (side * w) / 2, y: top }, ...pts.map((p) => ({ x: side * p.x, y: p.y }))];
    parts.wallA.push(prism3D(poly.map((p) => ({ ...p, z: gap })), { x: 0, y: 0, z: T / 2 - gap }));
    parts.wallB.push(prism3D(poly.map((p) => ({ ...p, z: -gap })), { x: 0, y: 0, z: -(T / 2 - gap) }));
  }
}

// ── Наличники, подоконник, отлив ─────────────────────────────────────────

/** Наличник окна или входной двери на фасаде: две ступени, снизу открыт (там отлив или порог). */
function facadeCasing(parts, path, T, out) {
  const f = T / 2;
  const p = [[-FACADE_W, f], [-FACADE_W, f + 0.012], [-0.02, f + 0.012], [-0.014, f + FACADE_T], [-0.004, f + FACADE_T], [-0.004, f]];
  parts.frame.push(sweep(path, facing(path.length > 4 ? p.filter((_, i) => i !== 3) : p, out), false));
}

/** Наличник двери в помещении вместе с добором — доской от стены до коробки (h — её половина). */
function roomCasing(parts, path, T, h, s) {
  const f = T / 2;
  const t = CASING_T;
  const p = [[-CASING_W, f], [-CASING_W, f + t], [-0.03, f + t], [-0.024, f + t + 0.006], [0.006, f + t + 0.006], [0.012, f + t], [0.012, Math.min(h, f) - 0.004]];
  parts.frame.push(sweep(path, facing(p, s), false));
}

/** Подоконник: доска от рамы за плоскость стены, передний край скруглён. s — сторона комнаты. */
function innerSill(w, y0, from, T, s, low) {
  const over = low ? 0.02 : 0.05;
  const t = low ? 0.018 : 0.032;
  const top = y0 + 0.004; // выше верха стены под окном: иначе совпали бы и мерцали
  const e = T / 2 + over;
  const p = [[top, from], [top, e - t * 0.45], [top - t * 0.14, e - t * 0.14], [top - t * 0.5, e], [top - t * 0.86, e - t * 0.14], [top - t, e - t * 0.45], [top - t, from]];
  const half = w / 2 + (low ? 0.012 : 0.045);
  return extrude('x', p.map(([y, z]) => [y, s * z]), -half, half);
}

/** Наружный отлив: лист с уклоном от рамы, капельник и загнутые вверх края. */
function flashing(list, w, y0, from, T, out) {
  const e = T / 2 + 0.04;
  const half = w / 2 + FACADE_W + 0.012;
  const y = (z) => y0 + 0.008 + (0.018 * (e - z)) / Math.max(0.03, e - from);
  const line = [[y(from), from], [y(e), e], [y(e) - 0.026, e], [y(e) - 0.032, e - 0.008]];
  list.push(extrude('x', line.map(([a, z]) => [a, out * z]), -half, half, { open: true }));
  const f = T / 2 - 0.004;
  const side = [[y(f) - 0.028, f], [y(f) + 0.012, f], [y(e) + 0.012, e], [y(e) - 0.026, e]];
  for (const x of [-half, half]) list.push(extrude('x', side.map(([a, z]) => [a, out * z]), x - 0.0015, x + 0.0015));
}

// ── Фурнитура ────────────────────────────────────────────────────────────

/** Шарнир: цилиндр с осью вверх. */
const hinge = (x, y, z, h = 0.1, r = 0.0075) => cylinder(r, h, x, y - h / 2, z, 6);

/** Нажимная ручка с накладкой на плоскости z; s — к кому смотрит, dir — к петле. */
function lever(list, x, y, z, s, dir, { lock = true } = {}) {
  list.push(plate(0.044, 0.2, 0.007, x, y - 0.045, z, s, 0.003));
  list.push(zcyl(0.0095, 0.046, x, y, z + s * 0.024, 8));
  const len = 0.125;
  const zc = z + s * 0.05;
  // рычаг: плоский, с фасками, к концу чуть тоньше
  const grip = extrude('x', [[y - 0.01, zc - 0.004], [y - 0.006, zc - 0.007], [y + 0.007, zc - 0.007], [y + 0.01, zc - 0.003], [y + 0.01, zc + 0.003], [y + 0.007, zc + 0.007], [y - 0.006, zc + 0.007], [y - 0.01, zc + 0.004]], x + dir * 0.012, x - dir * (len - 0.012));
  list.push(grip);
  if (lock) list.push(zcyl(0.009, 0.012, x, y - 0.1, z + s * 0.009, 8), box(0.006, 0.022, 0.014, x, y - 0.111, z + s * 0.02));
}

/** Ручка-скоба: вертикальный пруток на двух стойках. */
function pullBar(list, x, y, z, s, len = 0.32) {
  const zc = z + s * 0.045;
  list.push(cylinder(0.011, len, x, y - len / 2, zc, 10));
  for (const k of [-1, 1]) list.push(zcyl(0.007, 0.045, x, y + k * (len / 2 - 0.04), z + s * 0.0225, 6));
}

/** Оконная ручка в закрытом положении: накладка и рычаг вниз. */
function windowHandle(list, x, y, z, s) {
  list.push(plate(0.03, 0.075, 0.011, x, y, z, s, 0.004));
  list.push(zcyl(0.008, 0.026, x, y, z + s * 0.022, 8));
  list.push(bar('y', 0.0095, 0.006, y - 0.12, y + 0.012, x, z + s * 0.036, 0.003));
  list.push(box(0.018, 0.004, 0.011, x, y - 0.124, z + s * 0.036));
}

// ── Окно ─────────────────────────────────────────────────────────────────

/** Стекло в раме без створки: штапик с двух сторон и уплотнитель. */
function glazing(parts, path, z, out, { depth = 0.024 } = {}) {
  const w = 0.015;
  parts.frame.push(sweep(path, facing([[0, depth], [w, 0.0125], [w, -0.0125], [0, -depth]], out).map(([u, v]) => [u, v + z])));
  gasket(parts, path, w, z);
}

/** Уплотнитель: тёмная кромка у стекла с обеих сторон. */
function gasket(parts, path, u, z = 0) {
  for (const s of [1, -1]) parts.seal.push(sweep(path, facing([[u - 0.001, 0.0095], [u + 0.0045, 0.0095]], s).map(([a, v]) => [a, v + z])));
}

/** Створка: брусок с двумя ступенями, штапик, наплав на раму со стороны комнаты. a — полуглубина рамы. */
function sash(parts, path, a, st, out, z = 0) {
  const zo = Math.max(a - 0.016, 0.0165); // снаружи створка утоплена в раму
  const zr = a + 0.013; // из комнаты — выступает
  const p = [
    [0.005, zo], [st - 0.008, zo], [st, Math.max(zo - 0.009, 0.0125)], [st, -0.0125],
    [st - 0.012, -Math.max(a - 0.006, 0.016)], [st - 0.012, -zr], [-0.005, -zr], [-0.009, -zr + 0.004], [-0.009, -(a - 0.004)],
  ];
  const arched = path.length > 4; // у дуги отрезков много — мелкие фаски там не строим
  parts.frame.push(sweep(path, facing(arched ? p.filter((_, i) => i !== 7) : p, out).map(([u, v]) => [u, v + z])));
  gasket(parts, path, st, z);
  // щель между рамой и створкой снаружи: мелкая — в глубокой издали мелькают чёрные точки
  if (!arched) parts.seal.push(sweep(path, facing([[-0.001, zo - 0.0035], [0.012, zo - 0.0035]], out).map(([u, v]) => [u, v + z])));
}

/** Створка окна распахивается в комнату; calm — обычно закрыта: рисуется вместе с домом, пока её не тронули. */
export const casement = (inside, dir) => ({ type: 'swing', angle: -inside * dir * 1.4, calm: true });

/** Подвижная часть окна в осях петли. Списки ещё пополняются — сдвигает их buildOpening (own: координаты проёма). */
export const hung = (lists, pivot, motion) => ({ ...lists, pivot, motion, own: true });

/**
 * Окно: рама, импосты, створки со штапиком, ручки и петли из комнаты, раскладка,
 * подоконник, отлив и наличник на фасаде.
 * @param ctx { inside — сторона комнаты по Z, exterior — наружная стена, facade — ставить ли наличник }
 */
export function windowDetails(parts, o, look, { w, H, T, y0 }, { inside, exterior, facade }) {
  const { frame, metal } = parts;
  const out = -inside;
  const a = Math.max(0.05, Math.min(0.09, T * 0.6)) / 2;
  const top = y0 + H;
  const arc = look.arched ? arcOf(w, top, archRise(w, H)) : null;
  // контур части окна [x0, x1] от низа yb; inset — отступ верха от проёма
  const outline = (x0, x1, yb, inset) => {
    if (!arc) return rect(x0, yb, x1, top - inset);
    return [{ x: x0, y: yb }, { x: x1, y: yb }, ...arcPoints(arc, x1, x0, inset, Math.max(3, Math.round((ARC_N * (x1 - x0)) / w)))];
  };
  const topAt = (x, inset) => (arc ? arcY(arc, x, inset) : top - inset);

  frame.push(sweep(outline(-w / 2, w / 2, y0, 0), facing([[0, a], [FW - 0.012, a], [FW - 0.007, a - 0.007], [FW, a - 0.007], [FW, -a], [0, -a]], out)));
  if (arc) archFill(parts, { w, T }, top, arc);

  const n = { single: 1, double: 2, triple: 3, panoramic: Math.max(2, Math.round(w)) }[o.style] || 2;
  const tall = o.style === 'panoramic' && !arc && o.sill <= 0.25 && H > 1.9;
  const slideAt = tall ? Math.floor(n / 2) : -1; // какая часть отодвигается
  const Y0 = y0 + FW;
  const rows = look.grid ? Math.max(2, Math.round((H - 2 * FW) / 0.45)) : 0;
  if (arc) parts.glass.push(box(w - 2 * FW, H - FW, 0.012, 0, Y0, 0));
  for (let i = 0; i < n; i++) {
    const xl = -w / 2 + (w / n) * i;
    const x0 = i ? xl + IMPOST : -w / 2 + FW;
    const x1 = i < n - 1 ? xl + w / n - IMPOST : w / 2 - FW;
    if (i) frame.push(bar('y', IMPOST, a - 0.002, Y0, topAt(xl, FW) + (arc ? 0.02 : 0), xl, 0, 0.006));
    const cw = x1 - x0;
    const ch = topAt((x0 + x1) / 2, FW) - Y0;
    if (cw < 0.05 || ch < 0.05) continue;
    const path = outline(x0, x1, Y0, FW);
    const opens = Math.min(cw, ch) > 0.24 && (o.style === 'single' || o.style === 'double' || (o.style === 'triple' && i !== 1));
    const st = i === slideAt ? 0.055 : Math.min(SASH, Math.min(cw, ch) * 0.16);
    const z = i === slideAt ? inside * 0.016 : 0; // подвижная часть — ближе к комнате
    const face = inside * (a + 0.013) + z;
    // створка — отдельная деталь: в прогулке окно открывается. Под аркой верх створки в раму не войдёт — там окно глухое
    const leaf = !arc && (opens || i === slideAt) ? { frame: [], glass: [], metal: [], seal: [] } : parts;
    if (i === slideAt) {
      sash(leaf, path, a, st, out, z);
      pullBar(leaf.metal, x0 + st * 0.45, Math.max(Y0 + 0.3, 1.05), face, inside, 0.34);
    } else if (opens) {
      sash(leaf, path, a, st, out);
      // петли — у рамы, ручка — у импоста (у одностворчатого — напротив петель)
      const right = o.style === 'single' ? !!o.flipHinge : i > 0;
      const hx = right ? x1 + 0.004 : x0 - 0.004;
      if (o.style !== 'double' || i === 1) windowHandle(leaf.metal, right ? x0 + st * 0.4 : x1 - st * 0.4, Y0 + ch * 0.45, face, inside);
      for (const y of [Y0 + Math.min(0.14, ch * 0.2), (arc ? topAt(hx, FW) : Y0 + ch) - Math.min(0.14, ch * 0.2)]) frame.push(hinge(hx, y, inside * (a + 0.01), 0.07));
      if (leaf !== parts) parts.moving.push(hung(leaf, { x: hx, y: 0, z: inside * (a + 0.01) }, casement(inside, right ? -1 : 1)));
    } else glazing(parts, path, 0, out, { depth: a - 0.012 > 0.0135 ? a - 0.012 : 0.0135 });
    const inset = opens || i === slideAt ? st : 0.015;
    if (!arc) leaf.glass.push(box(cw - 2 * inset + 0.01, ch - 2 * inset + 0.01, 0.012, (x0 + x1) / 2, Y0 + inset - 0.005, z));
    if (i === slideAt) parts.moving.push(hung(leaf, { x: 0, y: 0, z: 0 }, { type: 'slide', dx: 0.06 - w / n, calm: true }));
    if (!look.grid) continue;
    // раскладка: объёмные горбыльки делят створку на клетки (в очень широком окне — попроще)
    const e = n > 4 ? 0 : 0.006;
    const mx = (x0 + x1) / 2;
    if (w / n > 0.5) leaf.frame.push(bar('y', 0.012, 0.02, Y0 + inset - 0.004, topAt(mx, FW + inset) + 0.004, mx, z, e));
    for (let r = 1; r < rows; r++) {
      const y = Y0 + ((H - 2 * FW) / rows) * r;
      const reach = arc && y > arc.cy ? Math.sqrt(Math.max(0, (arc.r - FW - inset) ** 2 - (y - arc.cy) ** 2)) : w;
      const [bx0, bx1] = [Math.max(x0 + inset - 0.004, -reach), Math.min(x1 - inset + 0.004, reach)];
      if (bx1 - bx0 > 0.08) leaf.frame.push(extrudeRow(bx0, bx1, y, z, e));
    }
  }
  // направляющая отодвигающейся части: два ребра на нижнем бруске
  if (slideAt >= 0) for (const k of [0.35, 0.8]) metal.push(box(w - 2 * FW, 0.006, 0.005, 0, Y0, inside * a * k));

  if (o.sill > 0.005) {
    const low = o.sill <= 0.25; // окно в пол: порожек без свеса
    const from = a - 0.005;
    frame.push(innerSill(w, y0, from, T, inside, low));
    if (exterior) flashing(metal, w, y0, from, T, out);
    else frame.push(innerSill(w, y0, from, T, out, low));
  }
  if (facade) {
    const foot = o.sill > 0.005 ? y0 + 0.006 : 0;
    facadeCasing(parts, arc ? [{ x: w / 2, y: foot }, ...arcPoints(arc, w / 2, -w / 2), { x: -w / 2, y: foot }] : portal(-w / 2, w / 2, foot, top), T, out);
  }
}

/** Горизонтальный горбылёк раскладки. */
const extrudeRow = (x0, x1, y, z, e) =>
  extrude('x', [[-0.012, -0.02 + e], [-0.012 + e, -0.02], [0.012 - e, -0.02], [0.012, -0.02 + e], [0.012, 0.02 - e], [0.012 - e, 0.02], [-0.012 + e, 0.02], [-0.012, 0.02 - e]].map(([u, v]) => [y + u, z + v]), x0, x1, { caps: false });

// ── Полотно двери ────────────────────────────────────────────────────────

/**
 * Рельеф полотна: p — профиль [u, z] от края филёнки и от лица полотна, dark — отрезки
 * профиля в глубине паза: они темнее — в комнате с ровным светом одного рельефа не видно.
 */
/** Филёнка: валик по краю, выемка и приподнятое поле. */
const RAISED = { p: [[0, 0], [0.005, 0.004], [0.014, 0.004], [0.022, -0.009], [0.036, -0.009], [0.066, -0.002]], dark: [2, 4] };
/** Вставка царговой двери: узкий паз вокруг плоской доски. */
const INSET = { p: [[0, 0], [0.004, -0.01], [0.014, -0.01], [0.022, -0.002]], dark: [0, 2] };
/** Штамповка металлического полотна: два валика и ложбина между ними. */
const STAMPED = { p: [[0, 0], [0.007, 0.005], [0.018, 0.005], [0.026, -0.002], [0.036, -0.002], [0.043, 0.0035], [0.052, 0.0035], [0.06, 0]], dark: [2, 5] };
/** Кассета секционных ворот. */
const CASSETTE = { p: [[0, 0], [0.01, -0.006], [0.03, -0.006], [0.05, 0.001]], dark: null };
/** Под стеклом — штапик до самого стекла (t — половина толщины полотна). */
const beadTo = (t) => ({ p: [[0, 0], [0.004, 0.004], [0.01, 0.004], [0.018, -(t - 0.007)]], dark: null });

/**
 * Лицо полотна: плоскость [x0, x1] × [y0, y1] на z лицом к s с филёнками.
 * @param cols — столбцы [{ x0, x1, cells: [[y0, y1, glass?], …] }] слева направо
 * @returns {{ leaf, groove }} лицо и тёмные пазы
 */
function panelFace(x0, y0, x1, y1, z, s, cols, relief) {
  const pos = [];
  const leaf = [];
  const groove = [];
  let left = x0;
  for (const c of cols) {
    flat(pos, left, y0, c.x0, y1, z, s);
    left = c.x1;
    let from = y0;
    for (const [a, b, hole] of c.cells) {
      flat(pos, c.x0, from, c.x1, a, z, s);
      from = b;
      const { p, dark } = hole ? beadTo(Math.abs(z)) : relief;
      const k = hole ? 1 : Math.min(1, Math.min(c.x1 - c.x0, b - a) / 0.16);
      const line = p.map(([u, v]) => [u * k, Math.abs(z) + v]);
      const path = rect(c.x0, a, c.x1, b);
      const cut = dark || [0, 0];
      for (const [list, from1, to] of [[leaf, 0, cut[0]], [groove, cut[0], cut[1]], [leaf, cut[1], line.length - 1]]) if (to > from1) list.push(sweep(path, facing(line.slice(from1, to + 1), s)));
      const [u, v] = line[line.length - 1];
      if (!hole) flat(pos, c.x0 + u, a + u, c.x1 - u, b - u, s * v, s);
    }
    flat(pos, c.x0, from, c.x1, y1, z, s);
  }
  flat(pos, left, y0, x1, y1, z, s);
  leaf.push(toGeometry(pos));
  return { leaf, groove };
}

/** Кромка полотна по периметру, со снятой фаской. */
const EDGE = 0.003;
const leafEdge = (x0, y0, x1, y1, t) => sweep(rect(x0, y0, x1, y1), [[EDGE, -t / 2], [0, -t / 2 + EDGE], [0, t / 2 - EDGE], [EDGE, t / 2]]);

/**
 * Полотно в осях створки: петля в x = 0, полотно — от неё на dir · lw, низ у пола.
 * @param opts {
 *   handle — 'lever' | 'pull' | 'none', side — в какую сторону открывается (там петли),
 *   t — толщина, foot — зазор снизу, lock — завёртка под ручкой, entrance — входная: глазок и второй замок,
 *   hinges — петли, gap — щель у петель, framed — стекло в алюминиевой обвязке }
 * @returns списки геометрий по материалам
 */
export function leafDetails(kind, lw, lh, dir, { handle = 'lever', side = 1, t = LEAF_T, foot = 0.01, lock = true, entrance = false, hinges = true, framed = false, gap = 0.004 } = {}) {
  const out = { leaf: [], groove: [], glass: [], metal: [], frame: [], seal: [] };
  const x0 = dir > 0 ? gap : -lw;
  const x1 = dir > 0 ? lw : -gap;
  const cx = (x0 + x1) / 2;
  const W = x1 - x0;
  const hx = dir * (lw - Math.min(0.065, lw * 0.14)); // ручка — у свободного края
  const hy = Math.min(1.0, lh * 0.5);
  let z = t / 2; // лицо полотна там, где ручка

  if (kind === 'glass' && framed) {
    // раздвижная стена: алюминиевый профиль вокруг стекла
    const st = Math.min(0.055, W * 0.12);
    const r = rect(x0, foot, x1, lh);
    out.frame.push(sweep(r, [[0, -t / 2], [0, t / 2 - 0.003], [0.003, t / 2], [st - 0.01, t / 2], [st, 0.0125], [st, -0.0125], [st - 0.01, -t / 2], [0, -t / 2]]));
    gasket(out, r, st);
    out.glass.push(box(W - 2 * st + 0.01, lh - foot - 2 * st + 0.01, 0.012, cx, foot + st - 0.005, 0));
  } else if (kind === 'glass') {
    // стекло без рамы: накладки петель и замок
    out.glass.push(box(W, lh - foot, 0.012, cx, foot, 0));
    z = 0.006;
    if (hinges) for (const y of [0.18, lh - 0.18]) for (const s of [1, -1]) out.metal.push(plate(0.09, 0.07, 0.012, dir * 0.05, y, s * z, s, 0.003));
    if (handle === 'lever') for (const s of [1, -1]) out.metal.push(plate(0.07, 0.16, 0.012, hx + dir * 0.02, hy - 0.03, s * z, s, 0.003));
  } else {
    out.leaf.push(leafEdge(x0, foot, x1, lh, t));
    const st = Math.min(kind === 'metal' ? 0.13 : 0.11, W * 0.2); // стойки обвязки
    const [cl, cr] = [x0 + st, x1 - st];
    const span = (a, b) => [foot + (lh - foot) * a, foot + (lh - foot) * b];
    let cells;
    let profile = RAISED;
    if (kind === 'glazed') cells = [[foot + 0.2, 0.83], [0.95, lh - 0.12, true]];
    else if (kind === 'panel') cells = [[foot + 0.2, 0.86], [0.99, lh - 0.12]];
    else if (kind === 'metal') {
      profile = STAMPED;
      cells = [span(0.06, 0.36), span(0.41, 0.94)];
    } else {
      // царговая: пять горизонтальных вставок
      profile = INSET;
      const n = lh > 1.7 && !(t < LEAF_T && W < 0.62) ? 5 : 3; // у узких панелей гармошки — три
      const [a, b] = [foot + 0.12, lh - 0.12];
      const step = (b - a + 0.03) / n;
      cells = Array.from({ length: n }, (_, i) => [a + step * i, a + step * (i + 1) - 0.03]);
    }
    const cols = cr - cl > 0.12 && lh > 1.2 ? [{ x0: cl, x1: cr, cells }] : [];
    for (const s of [1, -1]) {
      const face = panelFace(x0 + EDGE, foot + EDGE, x1 - EDGE, lh - EDGE, (s * t) / 2, s, cols, profile);
      out.leaf.push(...face.leaf);
      out.groove.push(...face.groove);
    }
    if (kind === 'glazed') {
      const [ga, gb] = [0.95, lh - 0.12];
      if (cols.length) {
        out.glass.push(box(cr - cl - 0.02, gb - ga - 0.02, 0.012, cx, ga + 0.01, 0));
        gasket(out, rect(cl, ga, cr, gb), 0.018);
      }
    }
  }

  if (handle === 'lever') {
    for (const s of [1, -1]) lever(out.metal, hx, hy, s * (kind === 'glass' && !framed ? z + 0.012 : z), s, dir, { lock });
    // торцевая планка замка и язычок
    if (kind !== 'glass') out.metal.push(box(0.003, 0.18, t * 0.5, dir * (lw + 0.0005), hy - 0.13, 0), box(0.01, 0.022, 0.013, dir * (lw + 0.004), hy - 0.01, 0));
  } else if (handle === 'pull') {
    if (kind === 'glass') for (const s of [1, -1]) pullBar(out.metal, framed ? dir * (lw - 0.028) : hx, 1.05, s * z, s, 0.34);
    else for (const s of [1, -1]) out.metal.push(plate(0.034, 0.15, 0.004, dir * (lw - 0.05), hy, s * z, s, 0.0015), plate(0.02, 0.12, 0.0055, dir * (lw - 0.05), hy, s * z, s, 0.0005));
  }
  if (entrance && handle === 'lever' && kind !== 'glass') {
    // второй замок над ручкой и глазок на уровне глаз
    for (const s of [1, -1]) {
      out.metal.push(plate(0.05, 0.085, 0.009, hx, hy + 0.3, s * z, s, 0.003), zcyl(0.011, 0.014, hx, hy + 0.3, s * (z + 0.012), 8));
      if (kind !== 'glazed' && lh > 1.7) {
        out.metal.push(zcyl(0.014, 0.01, cx, 1.52, s * (z + 0.004), 10));
        out.groove.push(zcyl(0.0075, 0.002, cx, 1.52, s * (z + 0.0105), 8));
      }
    }
  }
  if (hinges && kind !== 'glass') {
    const ys = [0.22, lh - 0.2];
    if (lh > 1.95 || kind === 'metal') ys.push(kind === 'metal' ? lh / 2 : lh - 0.5);
    for (const y of ys) out.metal.push(hinge(0, y, side * (t / 2 + 0.004), 0.1));
  }
  return out;
}

// ── Дверь ────────────────────────────────────────────────────────────────

/** Раскладка двери в проёме: коробка, фрамуга, боковое остекление и место под полотно. */
export function doorLayout(o, look, { w, H, T }) {
  const rise = look.arched ? doorArchRise(w, H) : 0;
  const { side } = look;
  const transom = Math.max(look.transom, rise);
  const fd = Math.min(0.12, T * 0.8);
  const sgn = o.flipSide ? -1 : 1; // куда открывается
  const dl = -w / 2 + FW + side.left;
  const dr = w / 2 - FW - side.right;
  return { rise, side, transom, fd, sgn, dl, dr, cx: (dl + dr) / 2, iw: dr - dl, ih: H - FW - transom };
}

/** Панели двери-гармошки: на петлях друг за другом, складываются к косяку. make — полотно панели. */
export function foldChain(o, { iw, cx, sgn }, zOff, make) {
  const n = iw > 1.5 ? 4 : 2;
  const pw = iw / n;
  const dir = o.flipHinge ? -1 : 1;
  const A = -sgn * dir * (Math.PI / 2) * 0.93;
  let chain = null;
  for (let i = n - 1; i >= 0; i--) {
    chain = {
      ...make(pw, dir, i === n - 1),
      pivot: i === 0 ? { x: cx - dir * (iw / 2), y: 0, z: zOff } : { x: dir * pw, y: 0, z: 0 },
      // соседние панели поворачиваются навстречу: первая на A, остальные — на ∓2A от предыдущей
      motion: { type: 'swing', angle: i === 0 ? A : (i % 2 ? -2 : 2) * A },
      children: chain ? [chain] : [],
    };
  }
  return chain;
}

/** Створки на петлях: где петля, куда от неё полотно и какой ширины. */
export function swingLeaves(o, { cx, iw }) {
  if (o.style === 'double')
    return [
      { hinge: cx - iw / 2, dir: 1, width: iw / 2 - 0.005 },
      { hinge: cx + iw / 2, dir: -1, width: iw / 2 - 0.005 },
    ];
  return [{ hinge: cx + (o.flipHinge ? 1 : -1) * (iw / 2), dir: o.flipHinge ? -1 : 1, width: iw - 0.006 }];
}

/** Полотно уходит в сторону открывания (как дуга на плане). */
export const swingMotion = (sgn, dir) => ({ type: 'swing', angle: -sgn * dir * (Math.PI / 2) * 0.96 });

/** Дверь: коробка с притвором, наличники с доборами, порог, фрамуга, остекление и полотна. */
export function doorDetails(parts, o, look, { w, H, T }, { inside, exterior, facade, glassWall }) {
  const { frame, glass, metal, seal, moving } = parts;
  const lay = doorLayout(o, look, { w, H, T });
  const { rise, side, transom, sgn, dl, dr, cx, iw, ih } = lay;
  const fd = Math.max(0.05, lay.fd);
  const h = fd / 2;
  const out = -inside;
  const arc = rise ? arcOf(w, H, rise) : null;
  const path = arc ? [{ x: w / 2, y: 0 }, ...arcPoints(arc, w / 2, -w / 2), { x: -w / 2, y: 0 }] : portal(-w / 2, w / 2, 0, H);
  frame.push(sweep(path, [[0, h], [FW - 0.005, h], [FW, h - 0.005], [FW, -h + 0.005], [FW - 0.005, -h], [0, -h]], false));
  if (arc) archFill(parts, { w, T }, H, arc);
  if (!glassWall)
    for (const s of [1, -1]) {
      if (exterior && s === out) {
        if (facade) facadeCasing(parts, path, T, s);
      } else roomCasing(parts, path, T, h, s);
    }

  if (transom > 0) {
    frame.push(extrude('x', [[ih, -h + 0.001], [ih, h - 0.001], [ih + FW, h - 0.001], [ih + FW, -h + 0.001]], -w / 2 + FW, w / 2 - FW, { caps: false }));
    if (transom > FW + 0.05) {
      const [x0, x1, yb] = [-w / 2 + FW, w / 2 - FW, ih + FW];
      // фрамуга во всю ширину; под аркой стекло уходит в паз стены
      if (arc) glass.push(box(x1 - x0, H - yb - FW / 2, 0.012, 0, yb, 0));
      else {
        glazing(parts, rect(x0, yb, x1, H - FW), 0, 1);
        glass.push(box(x1 - x0 - 0.02, H - FW - yb - 0.02, 0.012, 0, yb + 0.01, 0));
      }
    }
  }
  for (const [sw, edge, dirX] of [
    [side.left, -w / 2 + FW, 1],
    [side.right, w / 2 - FW, -1],
  ]) {
    if (!sw) continue;
    frame.push(bar('y', FW / 2, h - 0.001, 0, ih, edge + dirX * (sw - FW / 2), 0)); // стойка между остеклением и дверью
    const [x0, x1] = [edge, edge + dirX * (sw - FW)].sort((a, b) => a - b);
    frame.push(box(x1 - x0, 0.12, fd * 0.8, (x0 + x1) / 2, 0, 0)); // глухой низ
    glazing(parts, rect(x0, 0.12, x1, ih), 0, 1);
    glass.push(box(x1 - x0 - 0.02, ih - 0.14, 0.012, (x0 + x1) / 2, 0.13, 0));
  }

  // порог: плоская накладка от коробки за край стены и ребро под полотном
  const entrance = exterior && !look.gate;
  const foot = entrance ? 0.024 : 0.01;
  if (entrance) {
    const e = T / 2 + 0.025;
    metal.push(extrude('x', [[0.001, -h - 0.012], [0.012, -h - 0.008], [0.02, -h + 0.004], [0.02, h - 0.004], [0.011, h + 0.008], [0.009, e - 0.004], [0.003, e], [0.001, e]].map(([y, z]) => [y, out * z]), -w / 2 + 0.003, w / 2 - 0.003));
  }

  const leaf = look.leaf;
  const framed = leaf === 'glass' && exterior && (o.style === 'sliding' || o.style === 'fold');
  if (o.style === 'sliding') {
    // одна половина стоит, вторая едет вдоль неё
    const pw = iw / 2 + 0.05;
    const t = framed ? 0.034 : leaf === 'glass' ? 0.012 : 0.034;
    const off = t / 2 + 0.005;
    const opts = { t, hinges: false, framed, foot: foot + 0.008 };
    const fixed = leafDetails(leaf, pw, ih - 0.006, 1, { ...opts, handle: 'none' });
    for (const k of Object.keys(fixed)) for (const geo of fixed[k]) parts[k].push(geo.translate(cx - 0.052, 0, -off));
    moving.push({ ...leafDetails(leaf, pw, ih - 0.006, 1, { ...opts, handle: 'pull' }), pivot: { x: cx - iw / 2, y: 0, z: off }, motion: { type: 'slide', dx: iw / 2 - 0.05 } });
    // направляющие: в полу два ребра, сверху — короб рельса
    metal.push(box(iw, foot, 0.075, cx, 0.002, 0));
    for (const z of [-off, off]) metal.push(box(iw, 0.005, 0.006, cx, foot + 0.002, z));
    for (const s of [1, -1]) frame.push(box(iw, 0.03, 0.006, cx, ih - 0.03, s * (off + t / 2 + 0.008)));
    return;
  }
  if (o.style === 'fold') {
    const zOff = sgn * (h - 0.025);
    moving.push(foldChain(o, { ...lay, iw: iw - 0.006 }, zOff, (pw, dir, last) => leafDetails(leaf, pw, ih - 0.01, dir, { handle: last ? 'pull' : 'none', t: 0.034, side: sgn, foot, framed, gap: 0 })));
    metal.push(box(iw, 0.012, 0.03, cx, ih - 0.012, zOff)); // верхний рельс
    return;
  }
  // притвор: полотно закрывается к выступу с уплотнителем
  const t = leaf === 'metal' ? 0.06 : leaf === 'glass' ? 0.012 : LEAF_T;
  const zc = h - 0.025; // ось полотна со стороны открывания
  const zs = zc - t / 2 - 0.005;
  const hole = portal(dl, dr, 0, ih);
  frame.push(sweep(hole, facing([[-0.001, zs], [0.013, zs], [0.013, -h + 0.003], [-0.001, -h + 0.003]], sgn), false));
  seal.push(sweep(hole, facing([[0.001, zs + 0.0035], [0.01, zs + 0.0035]], sgn), false));
  const leaves = swingLeaves(o, lay);
  leaves.forEach((lf, i) => {
    const geo = leafDetails(leaf, lf.width, ih - 0.005, lf.dir, { side: sgn, t, foot, lock: i === 0, entrance: entrance && i === 0, handle: 'lever' });
    // нащельник: планка на первой створке закрывает щель посередине
    if (leaves.length > 1 && i === 0 && leaf !== 'glass') geo.leaf.push(plate(0.034, ih - foot - 0.03, 0.008, lf.dir * lf.width, (ih + foot) / 2, (-sgn * t) / 2, -sgn, 0.003));
    moving.push({ ...geo, pivot: { x: lf.hinge, y: 0, z: sgn * zc }, motion: swingMotion(sgn, lf.dir) });
  });
  // ответная планка замка на косяке
  if (leaves.length === 1 && leaf !== 'glass') metal.push(box(0.003, 0.2, 0.03, leaves[0].dir > 0 ? dr - 0.0005 : dl + 0.0005, Math.min(1, ih / 2) - 0.14, sgn * zc));
}

/** Проём без двери: облицовка с наличниками на обе стороны. */
export function archDetails(parts, o, look, { w, H, T }) {
  const arc = look.arched ? arcOf(w, H, archRise(w, H)) : null;
  const path = arc ? [{ x: w / 2, y: 0 }, ...arcPoints(arc, w / 2, -w / 2), { x: -w / 2, y: 0 }] : portal(-w / 2, w / 2, 0, H);
  if (arc) archFill(parts, { w, T }, H, arc);
  const f = T / 2;
  const t = CASING_T;
  const face = [[-CASING_W, f], [-CASING_W, f + t], [-0.03, f + t], [-0.024, f + t + 0.006], [0.012, f + t + 0.006], [0.018, f + t]];
  parts.frame.push(sweep(path, [...face, ...facing(face, -1)], false));
}

// ── Ворота гаража ────────────────────────────────────────────────────────

/** Доска ворот: вертикальные планки с фасками на обе стороны полотна. */
function planks(x0, x1, y0, y1, t, out) {
  const n = Math.max(2, Math.round((x1 - x0) / 0.125));
  const step = (x1 - x0) / n;
  const line = [];
  for (let i = 0; i < n; i++) {
    const x = x0 + step * i;
    line.push([x, t / 2 - 0.006], [x + 0.006, t / 2], [x + step - 0.006, t / 2]);
  }
  line.push([x1, t / 2 - 0.006]);
  for (const s of [1, -1]) out.push(extrude('y', line.map(([x, z]) => [x, s * z]), y0, y1, { open: true }));
  out.push(leafEdge(x0, y0, x1, y1, t - 0.012));
}

export function gateDetails(parts, o, look, { w, H, T }, { inside, exterior, facade, wallH }) {
  const { moving, frame, metal } = parts;
  const sgn = o.flipSide ? -1 : 1;
  const out = exterior ? -inside : sgn;
  if (facade) facadeCasing(parts, portal(-w / 2, w / 2, 0, H), T, out);
  // въезд: стальная накладка на срез фундамента — от полотна до края стены
  const from = o.style === 'garage_swing' ? Math.min(0, out * sgn * (T / 2 - 0.05)) : 0;
  if (exterior) metal.push(extrude('x', [[0.001, from], [0.009, from + 0.004], [0.009, T / 2 + 0.008], [0.003, T / 2 + 0.014], [0.001, T / 2 + 0.014]].map(([y, z]) => [y, out * z]), -w / 2 + 0.003, w / 2 - 0.003));
  if (o.style === 'garage_swing') {
    // две створки: доски в обвязке, накладные петли с болтами, засов
    for (const dir of [1, -1]) {
      const lw = w / 2 - 0.004;
      const [x0, x1] = dir > 0 ? [0.004, lw] : [-lw, -0.004];
      const leaf = [];
      const trim = [];
      const iron = [];
      planks(x0, x1, 0.012, H - 0.01, 0.045, leaf);
      for (const s of [1, -1]) {
        const z = s * 0.0225;
        for (const y of [0.12, H / 2, H - 0.14]) trim.push(plate(lw - 0.03, 0.12, 0.018, (x0 + x1) / 2, y, z, s, 0.004));
        for (const x of [x0 + 0.06, x1 - 0.06]) trim.push(plate(0.1, H - 0.04, 0.014, x, H / 2, z, s, 0.004));
        pullBar(iron, dir * (lw - 0.06), H * 0.48, z + s * 0.018, s, 0.26);
      }
      if (dir > 0) trim.push(plate(0.05, H - 0.05, 0.006, lw, H / 2, -sgn * 0.0365, -sgn, 0.002)); // нащельник
      for (const y of [0.12, H - 0.14]) {
        // накладная петля: полоса и три болта
        const z = sgn * 0.0405;
        iron.push(plate(Math.min(0.55, lw * 0.6), 0.045, 0.006, dir * Math.min(0.275, lw * 0.3), y, z, sgn, 0.002), hinge(0, y, z + sgn * 0.004, 0.09, 0.012));
        for (const k of [0.1, 0.27, 0.44]) if (k < lw * 0.55) iron.push(zcyl(0.009, 0.007, dir * k, y, z + sgn * 0.008, 6));
      }
      moving.push({ leaf, trim, metal: iron, glass: [], pivot: { x: (-dir * w) / 2, y: 0, z: sgn * (T / 2 - 0.05) }, motion: { type: 'swing', angle: -sgn * dir * (Math.PI / 2) * 0.98 } });
    }
    return;
  }
  // направляющие по бокам проёма — швеллеры, полотно ходит внутри
  const rail = (x, z, d) => {
    const s = Math.sign(x);
    metal.push(extrude('y', [[x, z - d], [x - s * 0.045, z - d], [x - s * 0.045, z - d + 0.006], [x - s * 0.004, z - d + 0.006], [x - s * 0.004, z + d - 0.006], [x - s * 0.045, z + d - 0.006], [x - s * 0.045, z + d], [x, z + d]], 0, H, { open: true }));
  };
  if (o.style === 'garage_roll') {
    // полотно из выпуклых ламелей сматывается в короб над проёмом
    const n = Math.max(6, Math.round(H / 0.09));
    const line = [];
    for (let i = 0; i < n; i++) {
      const y = -H + 0.05 + ((H - 0.05) * i) / n;
      const d = (H - 0.05) / n;
      line.push([y, 0.002], [y + d * 0.12, 0.009], [y + d * 0.5, 0.012], [y + d * 0.88, 0.009]);
    }
    line.push([0, 0.002]);
    const half = w / 2 - 0.02;
    const leaf = [extrude('x', line.map(([y, z]) => [y, out * z]), -half, half, { open: true })];
    const bottom = [extrude('x', [[-H + 0.012, -0.018], [-H + 0.012, 0.018], [-H + 0.05, 0.018], [-H + 0.062, 0.008], [-H + 0.062, -0.008], [-H + 0.05, -0.018]], -half, half), box(0.16, 0.02, 0.03, 0, -H + 0.025, out * 0.03)];
    moving.push({ leaf, trim: [], metal: bottom, glass: [], groove: [box(2 * half, 0.012, 0.02, 0, -H, 0)], pivot: { x: 0, y: H, z: 0 }, motion: { type: 'roll', amount: 0.93 } });
    // короб — на стороне комнаты, со скошенными углами
    const c = -sgn * (T / 2 + 0.1);
    const k = 0.12;
    const e = 0.05;
    frame.push(extrude('x', [[-k + e, -k], [k - e, -k], [k, -k + e], [k, k - e], [k - e, k], [-k + e, k], [-k, k - e], [-k, -k + e]].map(([y, z]) => [H + 0.1 + y, c + z]), -w / 2 - 0.05, w / 2 + 0.05));
    for (const x of [-w / 2 + 0.004, w / 2 - 0.004]) rail(x, 0, 0.022);
    return;
  }
  // секционные: сэндвич-панели с кассетами едут по направляющим под потолок
  const t = 0.045;
  const n = Math.max(3, Math.round(H / 0.5));
  const y0 = 0.02; // под полотном — резиновый уплотнитель
  const step = (H - y0) / n;
  const half = w / 2 - 0.012;
  const cassettes = Math.max(2, Math.round(w / 0.65));
  const cw = (2 * half - 0.08) / cassettes;
  const track = gateTrack(H, wallH, H - step / 2, -out);
  for (let i = 0; i < n; i++) {
    const part = { leaf: [], groove: [], metal: [], glass: [] };
    const [a, b] = [-step / 2 + 0.003, step / 2 - 0.003]; // секция — от своей середины
    const cols = Array.from({ length: cassettes }, (_, k) => ({ x0: -half + 0.08 + cw * k, x1: -half + cw * (k + 1), cells: [[a + 0.08, b - 0.08]] }));
    part.leaf.push(...panelFace(-half, a, half, b, (out * t) / 2, out, step > 0.3 ? cols : [], CASSETTE).leaf);
    // изнутри панель гладкая с двумя рёбрами; в стыке с верхней — гребень, чтобы не было просвета
    const back = [[a, t / 2], [a, -t / 2 + 0.004], [a + 0.01, -t / 2], [a + step * 0.33, -t / 2], [a + step * 0.35, -t / 2 + 0.006], [a + step * 0.37, -t / 2], [b - 0.01, -t / 2], [b, -t / 2 + 0.004], [b, t / 2]];
    part.leaf.push(extrude('x', back.map(([y, z]) => [y, out * z]), -half, half, { open: true }));
    if (i < n - 1) part.groove.push(box(2 * half, 0.012, t * 0.5, 0, b - 0.003, 0));
    // петли между секциями
    if (i) for (const x of [-half + 0.06, 0, half - 0.06]) part.metal.push(plate(0.05, 0.09, 0.004, x, a - 0.003, (-out * t) / 2, -out, 0.001));
    if (i === 0) {
      part.groove.push(box(2 * half, 0.02, 0.03, 0, a - 0.02, 0));
      pullBar(part.metal, 0, 0, (out * t) / 2, out, Math.min(0.2, step * 0.5));
    }
    if (i === 1) part.metal.push(plate(0.045, 0.09, 0.008, 0, 0, (out * t) / 2, out, 0.003), zcyl(0.01, 0.012, 0, 0, out * (t / 2 + 0.01), 8));
    const c = y0 + step * (i + 0.5);
    moving.push({ ...part, pivot: { x: 0, y: c, z: 0 }, motion: { ...track, from: c } });
  }
  // направляющие в комнате: швеллер вверх по стене, дуга и рельс под потолком
  for (const s of [1, -1]) {
    const x = s * (w / 2 - 0.004);
    metal.push(extrude('y', [[x, -out * 0.03], [x - s * 0.05, -out * 0.03], [x - s * 0.05, -out * 0.036], [x - s * 0.006, -out * 0.036], [x - s * 0.006, -out * 0.075], [x - s * 0.04, -out * 0.075], [x - s * 0.04, -out * 0.081], [x, -out * 0.081]], 0, track.h0, { open: true }));
    const off = 0.055; // рельс — со стороны роликов, внутри дуги полотна
    const line = Array.from({ length: 5 }, (_, k) => [track.h0 + (track.r - off) * Math.sin((k * Math.PI) / 8), off + (track.r - off) * (1 - Math.cos((k * Math.PI) / 8))]);
    line.push([track.h0 + track.r - off, H + 0.15]);
    for (let k = 0; k + 1 < line.length; k++) {
      const [[ya, za], [yb, zb]] = [line[k], line[k + 1]];
      const L = Math.hypot(yb - ya, zb - za);
      const seg = box(0.03, L + 0.006, 0.045, 0, -0.003, 0);
      seg.rotateX(-out * Math.atan2(zb - za, yb - ya));
      metal.push(seg.translate(x - s * 0.014, ya, -out * za));
    }
  }
}

/**
 * Путь полотна ворот: вверх до h0, дуга радиуса r и дальше под потолком в глубину гаража
 * (движение — в doors.js). dir — куда уходит полотно (сторона комнаты по Z), run — весь ход.
 */
export function gateTrack(H, wallH, h0, dir) {
  const r = Math.max(0.12, Math.min(H + 0.1, wallH - 0.07) - h0);
  return { type: 'track', h0, r, dir, run: h0 + (r * Math.PI) / 2 };
}

// ── Шторы ────────────────────────────────────────────────────────────────

/** Полотно ткани по сетке точек: at(i, j) → [x, y, z], uv — длина по ткани в метрах. */
function cloth(panels) {
  const pos = [];
  const uv = [];
  const index = [];
  for (const { nx, ny, at } of panels) {
    const base = pos.length / 3;
    for (let j = 0; j <= ny; j++) {
      let run = 0;
      let prev = null;
      for (let i = 0; i <= nx; i++) {
        const p = at(i / nx, j / ny);
        if (prev) run += Math.hypot(p[0] - prev[0], p[2] - prev[2]);
        prev = p;
        pos.push(...p);
        uv.push(run, p[1]);
      }
    }
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const a = base + j * (nx + 1) + i;
        index.push(a, a + 1, a + nx + 2, a, a + nx + 2, a + nx + 1);
      }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** Люверс на карнизе — короткая трубка вокруг оси X. */
function ring(r, len, x, y, z) {
  const g = new THREE.CylinderGeometry(r, r, len, 6, 1, true);
  g.rotateZ(Math.PI / 2);
  g.translate(x, y, z);
  return g;
}

/**
 * Шторы на карнизе с люверсами, жалюзи с лесенкой или римская штора.
 * @returns {{ geo, fabric, metal }} ткань (с UV), ткань ли это, и металл — карниз, кольца
 */
export function dressingDetails(look, { w, H, T, y0 }, { inside, wallH }, seed = 1) {
  const top = y0 + H;
  const face = inside * (T / 2); // плоскость стены со стороны комнаты
  const r = rng(seed);
  const metal = [];
  if (look.dressing === 'curtains') {
    const rod = Math.min(top + 0.14, Math.max(top + 0.03, wallH - 0.13));
    const zc = face + inside * 0.095;
    const pw = Math.max(0.35, w * 0.32);
    const folds = Math.max(3, Math.min(7, Math.round(pw / 0.1)));
    const edge = w / 2 + 0.25;
    metal.push(xcyl(0.012, 2 * edge, 0, rod, zc, 8));
    for (const s of [-1, 1]) {
      // наконечник и кронштейн карниза
      metal.push(xcyl(0.024, 0.035, s * (edge + 0.0175), rod, zc, 8));
      metal.push(box(0.014, 0.014, 0.095, s * (edge - 0.03), rod - 0.026, face + inside * 0.0475), plate(0.03, 0.06, 0.006, s * (edge - 0.03), rod - 0.02, face, inside));
    }
    const levels = [0, 0.05, 0.5, 0.955, 1];
    const panels = [-1, 1].map((s) => {
      const xc = s * (edge - 0.05 - pw / 2);
      const amp = Array.from({ length: folds + 1 }, () => 0.8 + r() * 0.35);
      const sag = Array.from({ length: folds + 1 }, () => r() * 0.012);
      for (let k = 0; k < folds; k++) metal.push(ring(0.021, 0.005, xc + pw * ((k + 0.5) / folds - 0.5), rod, zc));
      return {
        nx: folds * 5,
        ny: levels.length - 1,
        at: (u, v) => {
          const lv = levels[Math.round(v * (levels.length - 1))];
          const k = u * folds;
          const a = amp[Math.floor(k)] * (0.024 + 0.012 * (1 - lv)); // книзу складки свободнее
          const spread = 1 + 0.05 * (1 - lv);
          const low = 0.02 + sag[Math.min(folds, Math.round(k))] + 0.004 * Math.sin(k * 6.283);
          return [xc + pw * (u - 0.5) * spread, low + (rod + 0.03 - low) * lv, zc + a * Math.cos(k * Math.PI * 2) + 0.004 * Math.sin(lv * 5 + k)];
        },
      };
    });
    return { geo: cloth(panels), fabric: true, metal };
  }
  if (look.dressing === 'blinds') {
    const zc = face + inside * 0.036;
    const half = w / 2 + 0.01;
    const y1 = top + 0.01;
    const n = Math.max(4, Math.round((H - 0.05) / 0.042));
    const step = (H - 0.05) / n;
    const geos = [extrude('x', [[y1 - 0.045, -0.024], [y1 - 0.045, 0.024], [y1, 0.024], [y1, -0.024]].map(([y, z]) => [y, zc + z]), -half - 0.01, half + 0.01), box(2 * half, 0.014, 0.046, 0, y0 + 0.02, zc)];
    const slat = [[-0.021, 0.011], [0, 0.0025], [0.021, -0.009]]; // [z, y]: ламель выгнута и наклонена
    for (let i = 0; i < n; i++) {
      const y = y0 + 0.055 + step * i;
      if (y > y1 - 0.055) break;
      geos.push(extrude('x', slat.map(([z, dy]) => [y + dy, zc + inside * z]), -half, half, { open: true }));
    }
    // лесенка: тонкие шнуры с двух сторон ламелей
    const cords = w > 1.6 ? [-0.36, 0, 0.36] : [-0.32, 0.32];
    for (const k of cords) for (const s of [1, -1]) geos.push(plate(0.0035, y1 - 0.05 - (y0 + 0.03), 0.0015, k * w, (y1 - 0.05 + y0 + 0.03) / 2, zc + s * 0.024, s, 0));
    geos.push(cylinder(0.004, Math.min(0.7, H * 0.5), -half + 0.07, y1 - 0.05 - Math.min(0.7, H * 0.5), zc + inside * 0.032, 6)); // трость
    return { geo: mergeGeometries(geos), fabric: false, metal };
  }
  if (look.dressing === 'roman') {
    const z0 = face + inside * 0.012;
    const half = w / 2 + 0.02;
    const drop = H * 0.34;
    const folds = 4;
    // сечение: каждая складка выпукла и свисает на следующую
    const line = [];
    for (let i = 0; i < folds; i++) {
      const ya = top + 0.02 - (drop * i) / folds;
      const d = drop / folds;
      line.push([ya, 0.012], [ya - d * 0.55, 0.026], [ya - d * 1.0, 0.036 + i * 0.002], [ya - d * 1.12, 0.026], [ya - d * 1.0, 0.012]);
    }
    const skew = r() * 6;
    const panel = {
      nx: 10,
      ny: line.length - 1,
      at: (u, v) => {
        const k = Math.round((1 - v) * (line.length - 1));
        const [y, z] = line[k];
        const part = k / (line.length - 1);
        // к низу ткань чуть провисает посередине
        const sag = part * (0.014 * Math.sin(u * Math.PI) + 0.004 * Math.sin(u * 9 + skew + k));
        return [(u - 0.5) * 2 * half, y - sag, z0 + inside * (z + 0.004 * Math.sin(u * Math.PI) * part)];
      },
    };
    metal.push(box(2 * half, 0.024, 0.024, 0, top + 0.018, face + inside * 0.014));
    return { geo: cloth([panel]), fabric: true, metal };
  }
  return null;
}
