/**
 * Контуры домов необычной формы: круг, многоугольники, Г, П, Т, крест, капля, волна, скруглённые углы.
 * Дом — это по-прежнему прямые стены: дуга сложена из коротких, поэтому окна, двери и крыша работают как обычно.
 * Без DOM и без three.
 */
import { bboxOf, dist, polygonSignedArea } from '../core/geometry.js';

/** sides — число граней имеет смысл (у многоугольников и прямых форм оно своё). */
export const SHAPES = {
  rect: { name: 'Прямоугольник' },
  round: { name: 'Круг или овал', sides: true },
  semi: { name: 'Полукруг', sides: true },
  hex: { name: 'Шестиугольник' },
  oct: { name: 'Восьмиугольник' },
  rounded: { name: 'Скруглённые углы', sides: true },
  drop: { name: 'Капля', sides: true },
  wave: { name: 'Волна', sides: true },
  l: { name: 'Буква Г' },
  u: { name: 'Буква П' },
  t: { name: 'Буква Т' },
  cross: { name: 'Крест' },
};

export const SIDES = { min: 8, max: 48, def: 24 };
/** Короче этого стену не делаем: в углах мешала бы толщина, а окно не поместилось бы. */
export const MIN_SIDE = 0.45;

const TAU = Math.PI * 2;
/** Точки кривой f(t), t = 0…1, через равные расстояния; замкнутая — без повтора первой точки. */
function even(f, n, closed = true) {
  const m = 480;
  const pts = Array.from({ length: m + 1 }, (_, i) => f(i / m));
  const at = [0];
  for (let i = 1; i <= m; i++) at.push(at[i - 1] + dist(pts[i - 1], pts[i]));
  const out = [];
  let k = 0;
  for (let i = 0; i <= n - (closed ? 1 : 0); i++) {
    const s = (at[m] * i) / n;
    while (k < m - 1 && at[k + 1] < s) k++;
    const u = Math.min(1, (s - at[k]) / (at[k + 1] - at[k] || 1));
    out.push({ x: pts[k].x + (pts[k + 1].x - pts[k].x) * u, y: pts[k].y + (pts[k + 1].y - pts[k].y) * u });
  }
  return out;
}

const P = (list) => list.map(([x, y]) => ({ x, y }));

/** Форма в произвольном масштабе: к нужному размеру её приводит shapeOutline. */
function raw(shape, w, d, n) {
  const [a, b] = [w / 2, d / 2];
  switch (shape) {
    case 'round':
      return even((t) => ({ x: a * Math.cos(t * TAU), y: b * Math.sin(t * TAU) }), n - (n % 4));
    case 'semi': {
      // спинка сзади (y = −d/2), дуга — к улице
      const half = Math.max(4, Math.round(n / 2));
      return even((t) => ({ x: a * Math.cos(t * Math.PI), y: -b + d * Math.sin(t * Math.PI) }), half, false);
    }
    case 'hex':
    case 'oct': {
      const k = shape === 'hex' ? 6 : 8;
      return Array.from({ length: k }, (_, i) => ({
        x: a * Math.cos(((i + (k === 8 ? 0.5 : 0)) / k) * TAU),
        y: b * Math.sin(((i + (k === 8 ? 0.5 : 0)) / k) * TAU),
      }));
    }
    case 'rounded': {
      const r = Math.min(w, d) * 0.28;
      const q = Math.max(2, Math.round(n / 4));
      const out = [];
      for (const [sx, sy, from] of [
        [1, 1, 0],
        [-1, 1, 1],
        [-1, -1, 2],
        [1, -1, 3],
      ]) {
        for (let i = 0; i <= q; i++) {
          const t = ((from + i / q) * Math.PI) / 2;
          out.push({ x: sx * (a - r) + r * Math.cos(t), y: sy * (b - r) + r * Math.sin(t) });
        }
      }
      return out;
    }
    case 'drop':
      // острый конец — прямой угол, дальше плавное расширение
      return even((t) => ({ x: a * Math.sin(t * TAU) * Math.sin(t * Math.PI), y: -b * Math.cos(t * TAU) }), n);
    case 'wave': {
      const amp = d * 0.16;
      const m = Math.max(4, Math.round(n / 2) - 1);
      const f = (sign) => even((t) => ({ x: -a + w * t, y: sign * (b - amp) + amp * Math.sin(t * TAU) }), m, false);
      return [...f(-1), ...f(1).reverse()];
    }
    case 'l':
      return P([
        [-a, -b],
        [-a + w * 0.42, -b],
        [-a + w * 0.42, b - d * 0.42],
        [a, b - d * 0.42],
        [a, b],
        [-a, b],
      ]);
    case 'u':
      return P([
        [-a, -b],
        [a, -b],
        [a, b],
        [a - w * 0.3, b],
        [a - w * 0.3, -b + d * 0.42],
        [-a + w * 0.3, -b + d * 0.42],
        [-a + w * 0.3, b],
        [-a, b],
      ]);
    case 't':
      return P([
        [-a, -b],
        [a, -b],
        [a, -b + d * 0.42],
        [w * 0.21, -b + d * 0.42],
        [w * 0.21, b],
        [-w * 0.21, b],
        [-w * 0.21, -b + d * 0.42],
        [-a, -b + d * 0.42],
      ]);
    case 'cross': {
      const [p, q] = [w * 0.19, d * 0.19];
      return P([
        [-p, -b],
        [p, -b],
        [p, -q],
        [a, -q],
        [a, q],
        [p, q],
        [p, b],
        [-p, b],
        [-p, q],
        [-a, q],
        [-a, -q],
        [-p, -q],
      ]);
    }
    default:
      return P([
        [-a, -b],
        [a, -b],
        [a, b],
        [-a, b],
      ]);
  }
}

const shortest = (pts) => Math.min(...pts.map((p, i) => dist(p, pts[(i + 1) % pts.length])));

/**
 * Контур по осям стен, вписанный ровно в w × d с центром в нуле. Обход — как у «Коробки».
 * Если при заданном числе граней стены вышли бы слишком короткими, граней становится меньше.
 */
export function shapeOutline(shape, w, d, sides = SIDES.def) {
  let pts = [];
  for (let n = Math.max(SIDES.min, Math.min(SIDES.max, Math.round(sides) || SIDES.def)); n >= SIDES.min; n -= 2) {
    pts = fit(raw(shape, w, d, n), w, d);
    if (!SHAPES[shape]?.sides || shortest(pts) >= MIN_SIDE) break;
  }
  return polygonSignedArea(pts) < 0 ? pts.reverse() : pts;
}

function fit(pts, w, d) {
  const b = bboxOf(pts);
  const [kx, ky] = [w / (b.maxX - b.minX), d / (b.maxY - b.minY)];
  return pts.map((p) => ({ x: (p.x - (b.minX + b.maxX) / 2) * kx, y: (p.y - (b.minY + b.maxY) / 2) * ky }));
}

/**
 * Дуга вместо прямой: точки от a до b с прогибом sag (вправо по ходу — плюс), n хорд.
 * @returns точки вместе с концами
 */
export function arcPoints(a, b, sag, n) {
  const L = dist(a, b);
  const s = Math.max(-L / 2, Math.min(L / 2, sag));
  if (Math.abs(s) < 1e-4) return [a, b];
  const d = { x: (b.x - a.x) / L, y: (b.y - a.y) / L };
  const nrm = { x: -d.y, y: d.x };
  const R = (L * L) / (8 * Math.abs(s)) + Math.abs(s) / 2;
  const half = Math.abs(s) >= L / 2 - 1e-9 ? Math.PI / 2 : Math.asin(L / 2 / R);
  return Array.from({ length: n + 1 }, (_, i) => {
    if (i === 0) return { x: a.x, y: a.y };
    if (i === n) return { x: b.x, y: b.y };
    const t = -half + (2 * half * i) / n;
    const u = L / 2 + R * Math.sin(t);
    const v = Math.sign(s) * (R * Math.cos(t) - R * Math.cos(half));
    return { x: a.x + d.x * u + nrm.x * v, y: a.y + d.y * u + nrm.y * v };
  });
}

/** Длина дуги с хордой L и прогибом sag. */
export function arcLength(L, sag) {
  const s = Math.min(L / 2, Math.abs(sag));
  if (s < 1e-4) return L;
  const R = (L * L) / (8 * s) + s / 2;
  return 2 * R * Math.asin(Math.min(1, L / 2 / R));
}
