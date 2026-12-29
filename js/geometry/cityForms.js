/**
 * Форма здания города: какой контур у каждого этажа и чем здание кончается сверху. Без DOM и без three.
 *
 * form — простые данные, все поля необязательны (чего нет — обычная коробка по контуру участка):
 * - plan — план: 'lot' (как контур на карте), 'rect', 'soft' (radius — скругление), 'round', 'octagon', 'triangle', 'l', 'u', 'cross';
 * - size — длина корпуса, доля длины участка;
 * - podium, inset — стилобат: сколько нижних этажей во весь участок и на сколько метров от его края отступает корпус;
 * - body — как корпус меняется с высотой: 'straight', 'steps' (steps: [[после какого этажа, отступ, м], …]), 'taper' (taper — на какую долю
 *   сужается к верху), 'twist' (twist — градусов на этаж), 'wave' (wave — вынос этажей, м; period — этажей в волне),
 *   'twins' (две башни: gap — между ними, drop — на сколько этажей вторая ниже, bridge — этаж перехода);
 * - top, topH, topGlass, topColor — завершение, его высота, стеклянное ли, цвет; spire — шпиль, м.
 *
 * Здание — это ярусы (formTiers): { body, f0, f1, lo, hi } — этажи f0…f1, контур внизу и вверху. Их берут и рисунок, и тела прогулки.
 */
import { bboxOf, insetPolygon, isSimplePolygon, polygonArea, polygonCentroid, polygonSignedArea, toLocal, toWorld } from '../core/geometry.js';

export const FORM_PLANS = {
  lot: 'Как на карте', rect: 'Прямоугольник', soft: 'Скруглённые углы', round: 'Круг, овал', octagon: 'Восьмиугольник',
  triangle: 'Треугольник', l: 'Буквой Г', u: 'Буквой П', cross: 'Крестом',
};
export const FORM_BODIES = {
  straight: 'Прямой', steps: 'Уступами', taper: 'Сужается', twist: 'Скручен', wave: 'Волной', twins: 'Две башни',
};
export const FORM_TOPS = {
  flat: 'Плоская крыша', crown: 'Стеклянная корона', pyramid: 'Пирамида', dome: 'Купол', gable: 'Два ската', slant: 'Один скат',
  shed: 'Пила (шед)', vault: 'Свод', sail: 'Парус', mansard: 'Мансарда',
};
/** Числовые поля формы: подпись, пределы, шаг и обычное значение; when — при каком виде поле есть. */
export const FORM_FIELDS = {
  size: { name: 'Длина корпуса', unit: '%', min: 0.2, max: 1, step: 0.05, def: 1, when: () => true },
  radius: { name: 'Радиус углов', unit: 'м', min: 1, max: 40, step: 0.5, def: 5, when: (f) => f.plan === 'soft' },
  podium: { name: 'Стилобат, этажей', unit: '', min: 0, max: 12, step: 1, def: 0, when: () => true },
  inset: { name: 'Отступ корпуса', unit: 'м', min: 0, max: 40, step: 0.5, def: 4, when: (f) => f.podium > 0 },
  taper: { name: 'Сужение к верху', unit: '%', min: 0.05, max: 0.95, step: 0.05, def: 0.4, when: (f) => f.body === 'taper' },
  twist: { name: 'Поворот на этаж', unit: '°', min: -8, max: 8, step: 0.5, def: 3, when: (f) => f.body === 'twist' },
  wave: { name: 'Вынос этажей', unit: 'м', min: 0.3, max: 5, step: 0.1, def: 1.8, when: (f) => f.body === 'wave' },
  period: { name: 'Этажей в волне', unit: '', min: 2, max: 30, step: 1, def: 8, when: (f) => f.body === 'wave' },
  gap: { name: 'Между башнями', unit: 'м', min: 3, max: 80, step: 1, def: 14, when: (f) => f.body === 'twins' },
  drop: { name: 'Вторая ниже, этажей', unit: '', min: 0, max: 30, step: 1, def: 0, when: (f) => f.body === 'twins' },
  bridge: { name: 'Переход на этаже', unit: '', min: 0, max: 60, step: 1, def: 0, when: (f) => f.body === 'twins' },
  topH: { name: 'Высота завершения', unit: 'м', min: 1, max: 60, step: 0.5, def: 6, when: (f) => f.top && f.top !== 'flat' },
  spire: { name: 'Шпиль', unit: 'м', min: 0, max: 80, step: 1, def: 0, when: () => true },
};
export const MAX_STEPS = 8;
/** Навесной витраж: tint — цвет стекла, step — шаг стоек, frame — цвет стоек. */
export const GLASS = { tint: '#93bccf', step: 1.5, frame: '#39434b' };
export const GLASS_STEP = { min: 0.8, max: 6, step: 0.1 };

const isHex = (v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
const r2 = (v) => Math.round(v * 100) / 100;
export const inRange = (v, { min, max }) => (Number.isFinite(v) ? r2(Math.min(max, Math.max(min, v))) : null);

/** Форма из файла, карточки или ответа Claude: только известные поля и допустимые значения; обычная коробка — null. */
export function cleanForm(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const v = {};
  if (Object.hasOwn(FORM_PLANS, raw.plan) && raw.plan !== 'lot') v.plan = raw.plan;
  if (Object.hasOwn(FORM_BODIES, raw.body) && raw.body !== 'straight') v.body = raw.body;
  if (Object.hasOwn(FORM_TOPS, raw.top) && raw.top !== 'flat') v.top = raw.top;
  const whole = (k) => ['podium', 'period', 'drop', 'bridge'].includes(k);
  for (const [k, def] of Object.entries(FORM_FIELDS)) {
    // от стилобата зависит отступ, поэтому podium в списке раньше
    if (!def.when(v)) continue;
    const n = inRange(raw[k], def);
    if (n !== null && n !== def.def) v[k] = whole(k) ? Math.round(n) : n;
  }
  if (v.body === 'steps') {
    const seen = new Set();
    const rows = (Array.isArray(raw.steps) ? raw.steps : [])
      .filter((s) => Array.isArray(s) && Number.isFinite(s[0]) && Number.isFinite(s[1]) && s[0] >= 1 && s[1] > 0)
      .map(([at, by]) => [Math.min(200, Math.round(at)), r2(Math.min(30, Math.max(0.3, by)))])
      .filter(([at]) => !seen.has(at) && seen.add(at))
      .sort((p, q) => p[0] - q[0])
      .slice(0, MAX_STEPS);
    if (rows.length) v.steps = rows;
  }
  if (v.top) {
    if (raw.topGlass === true) v.topGlass = true;
    if (isHex(raw.topColor)) v.topColor = raw.topColor;
  }
  return Object.keys(v).length ? v : null;
}

/** Настройки витража. */
export function cleanGlass(raw) {
  if (!raw || typeof raw !== 'object') return null;
  return {
    tint: isHex(raw.tint) ? raw.tint : GLASS.tint,
    step: inRange(raw.step, GLASS_STEP) ?? GLASS.step,
    frame: isHex(raw.frame) ? raw.frame : GLASS.frame,
  };
}

/** Значение поля с учётом обычного. */
export const formValue = (form, key) => form?.[key] ?? FORM_FIELDS[key].def;

const TAU = Math.PI * 2;
const BAY = 3.2; // м: сторона многоугольника у круглой стены — одно окно

/** Точки овала w×d на равном расстоянии друг от друга; середины сторон смотрят точно на север, юг, восток и запад. */
function oval(w, d) {
  const [a, b] = [w / 2, d / 2];
  const N = 720;
  const len = [0];
  for (let i = 1; i <= N; i++) {
    const [p, q] = [((i - 1) / N) * TAU, (i / N) * TAU];
    len.push(len[i - 1] + Math.hypot(a * (Math.cos(q) - Math.cos(p)), b * (Math.sin(q) - Math.sin(p))));
  }
  const n = 4 * Math.max(3, Math.min(12, Math.round(len[N] / BAY / 4)));
  const out = [];
  for (let i = 0, k = 0; i < n; i++) {
    const want = ((i + 0.5) / n) * len[N];
    while (len[k + 1] < want) k++;
    const an = ((k + (want - len[k]) / (len[k + 1] - len[k])) / N) * TAU;
    out.push({ x: a * Math.cos(an), y: b * Math.sin(an) });
  }
  return out;
}

/** Прямоугольник со скруглёнными углами. */
function softRect(w, d, radius) {
  const r = Math.min(radius, w / 2 - 0.1, d / 2 - 0.1);
  if (r < 0.3) return box(w, d);
  const k = Math.max(2, Math.min(9, Math.round((r * Math.PI) / 2 / BAY)));
  const out = [];
  for (const [sx, sy, a0] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]]) {
    for (let i = 0; i <= k; i++) {
      const a = (a0 + i / k) * (Math.PI / 2);
      out.push({ x: sx * (w / 2 - r) + r * Math.cos(a), y: sy * (d / 2 - r) + r * Math.sin(a) });
    }
  }
  return out;
}

const poly = (...p) => p.map(([x, y]) => ({ x, y }));
const box = (w, d) => poly([-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]);

/** Контур плана в осях участка: x — вдоль длинной стороны, середина — в нуле. */
function planShape(kind, w, d, radius) {
  const [x, y] = [w / 2, d / 2];
  const wing = Math.max(4, Math.min(w, d) * 0.42); // ширина крыла
  if (kind === 'round') return oval(w, d);
  if (kind === 'soft') return softRect(w, d, radius);
  if (kind === 'octagon') {
    const c = Math.min(w, d) * 0.29;
    return poly([-x + c, -y], [x - c, -y], [x, -y + c], [x, y - c], [x - c, y], [-x + c, y], [-x, y - c], [-x, -y + c]);
  }
  if (kind === 'triangle') return poly([-x, y], [0, -y], [x, y]);
  if (kind === 'l' && w > wing + 2 && d > wing + 2) return poly([-x, -y], [-x + wing, -y], [-x + wing, y - wing], [x, y - wing], [x, y], [-x, y]);
  if (kind === 'u' && w > wing * 2 + 3 && d > wing + 2) return poly([-x, -y], [-x + wing, -y], [-x + wing, y - wing], [x - wing, y - wing], [x - wing, -y], [x, -y], [x, y], [-x, y]);
  if (kind === 'cross' && w > wing + 3 && d > wing + 3) {
    const [a, b] = [Math.max(wing, w * 0.36) / 2, Math.max(wing, d * 0.36) / 2];
    return poly([-a, -y], [a, -y], [a, -b], [x, -b], [x, b], [a, b], [a, y], [-a, y], [-a, b], [-x, b], [-x, -b], [-a, -b]);
  }
  return box(w, d);
}

const turned = (pts) => (polygonSignedArea(pts) < 0 ? [...pts].reverse() : pts);

/** Контур, сдвинутый внутрь на d; null — от него ничего не осталось. */
export function shrink(pts, d) {
  if (d <= 0) return pts;
  const out = insetPolygon(pts, pts.map(() => d));
  const same = out.every((p, i) => {
    const [q, a, c] = [out[(i + 1) % out.length], pts[i], pts[(i + 1) % pts.length]];
    return (q.x - p.x) * (c.x - a.x) + (q.y - p.y) * (c.y - a.y) > 0;
  });
  return same && polygonSignedArea(out) > 12 && isSimplePolygon(out) ? out : null;
}

/** Контур, сжатый к точке в k раз и повёрнутый на deg градусов. */
export function around(pts, c, k, deg = 0) {
  const a = (deg * Math.PI) / 180;
  const [cs, sn] = [Math.cos(a) * k, Math.sin(a) * k];
  return pts.map((p) => ({ x: c.x + (p.x - c.x) * cs - (p.y - c.y) * sn, y: c.y + (p.x - c.x) * sn + (p.y - c.y) * cs }));
}

/** Промежуточный контур яруса: k — доля высоты. */
export const between = (t, k) => (t.lo === t.hi ? t.lo : t.lo.map((p, i) => ({ x: p.x + (t.hi[i].x - p.x) * k, y: p.y + (t.hi[i].y - p.y) * k })));

/**
 * Ярусы здания снизу вверх.
 * @param lot контур участка (обход — как у зданий карты); rect — прямоугольник вокруг него { x, y, w, d, angle }
 * @returns [{ body, f0, f1, lo, hi }] — body: 0 — основной корпус, 1 — вторая башня, 2 — переход между ними; последний ярус корпуса
 *   помечен last: на нём стоит завершение
 */
export function formTiers(form, lot, rect, floors) {
  const val = (k) => formValue(form, k);
  const plan = form?.plan || 'lot';
  const body = form?.body || 'straight';
  // у двух башен общий вход: без стилобата первый этаж всё равно один
  const base = Math.min(body === 'twins' && val('podium') < 1 ? 1 : val('podium'), floors - 1);
  const size = val('size');
  const place = (pts, w, d, x = 0) => turned(pts.map((p) => toWorld({ x: p.x + x, y: p.y }, rect.x, rect.y, rect.angle)));
  const shaped = (w, d, x = 0) => place(planShape(plan === 'lot' ? 'rect' : plan, w, d, val('radius')), w, d, x);
  const out = [];
  if (base > 0) out.push({ body: 0, f0: 0, f1: base, lo: lot, hi: lot });
  const inset = base > 0 ? Math.min(val('inset'), Math.min(rect.w, rect.d) * 0.4) : 0;
  const w = Math.max(3, (rect.w - inset * 2) * size);
  const d = Math.max(3, rect.d - inset * 2);
  const main = plan === 'lot' && size === 1 ? shrink(lot, inset) || shaped(w, d) : shaped(w, d);
  if (body === 'twins') return [...out, ...twins(form, { shaped, place, main, w, d, base, floors })];
  const c = plan === 'lot' && size === 1 ? polygonCentroid(main) : { x: rect.x, y: rect.y };
  if (body === 'steps') {
    let at = base;
    let lo = main;
    let off = 0;
    for (const [after, by] of form.steps || defaultSteps(floors, Math.min(w, d))) {
      if (after <= at || after >= floors) continue;
      const next = shrink(main, off + by);
      if (!next) break;
      out.push({ body: 0, f0: at, f1: after, lo, hi: lo });
      [at, lo, off] = [after, next, off + by];
    }
    out.push({ body: 0, f0: at, f1: floors, lo, hi: lo });
  } else if (body === 'taper' || body === 'twist') {
    // первый этаж прямой: в нём двери
    const from = Math.max(base, 1);
    if (!base) out.push({ body: 0, f0: 0, f1: 1, lo: main, hi: main });
    const at = (f) => {
      if (f <= from) return main;
      return body === 'taper' ? around(main, c, 1 - (val('taper') * (f - from)) / (floors - from)) : around(main, c, 1, val('twist') * (f - from));
    };
    let lo = at(from);
    for (let f = from; f < floors; f++) {
      const hi = at(f + 1);
      out.push({ body: 0, f0: f, f1: f + 1, lo, hi });
      lo = hi;
    }
  } else if (body === 'wave') {
    const deep = Math.min(val('wave'), Math.min(w, d) * 0.3);
    for (let f = base; f < floors; f++) {
      const lo = f === base ? main : shrink(main, deep * (0.5 - 0.5 * Math.cos((TAU * (f - base)) / val('period')))) || main;
      out.push({ body: 0, f0: f, f1: f + 1, lo, hi: lo });
    }
  } else if (floors > base) out.push({ body: 0, f0: base, f1: floors, lo: main, hi: main });
  out.at(-1).last = true;
  return out;
}

/** Обычные уступы: на трети и двух третях высоты. */
export function defaultSteps(floors, narrow) {
  const by = Math.round(Math.max(0.5, Math.min(4, narrow * 0.1)) * 2) / 2;
  return [0.4, 0.7].map((k) => [Math.max(1, Math.round(floors * k)), by]).filter(([f], i, a) => f < floors && (!i || f > a[i - 1][0]));
}

/** Две башни над общим низом и переход между ними. */
function twins(form, { shaped, place, main, w, d, base, floors }) {
  const val = (k) => formValue(form, k);
  const gap = Math.min(val('gap'), w * 0.6);
  const one = (w - gap) / 2;
  const low = Math.max(base + 1, floors - val('drop'));
  // башням не хватает места — обычный корпус
  if (one < 3) return [{ body: 0, f0: base, f1: floors, lo: main, hi: main, last: true }];
  const [a, b] = [-1, 1].map((k) => shaped(one, d, (k * (gap + one)) / 2));
  const out = [
    { body: 0, f0: base, f1: floors, lo: a, hi: a, last: true },
    { body: 1, f0: base, f1: low, lo: b, hi: b, last: true },
  ];
  const at = Math.min(val('bridge'), low) - 1;
  if (at > base) {
    const deck = place(box(gap + one * 0.6, d * 0.34), gap, d);
    out.push({ body: 2, f0: at, f1: Math.min(low, at + 1), lo: deck, hi: deck });
  }
  return out;
}

/** На сколько нижних этажей контур не меняется: столько этажей открывается внутри. */
export function uprightFloors(b) {
  if (!b.tiers) return b.floors;
  let n = 0;
  for (const t of b.tiers) {
    if (t.body || t.f0 !== n || t.lo !== b.tiers[0].lo || t.hi !== t.lo) break;
    n = t.f1;
  }
  return Math.max(1, n);
}

/** Прямоугольник вокруг контура в осях участка: стороны света у здания не пляшут, даже если оно круглое. */
export function rectAlong(pts, angle) {
  const own = pts.map((p) => toLocal(p, 0, 0, angle));
  const o = bboxOf(own);
  const c = toWorld({ x: (o.minX + o.maxX) / 2, y: (o.minY + o.maxY) / 2 }, 0, 0, angle);
  const [w, d] = [o.maxX - o.minX, o.maxY - o.minY];
  const fill = polygonArea(pts) / (w * d || 1);
  return w >= d ? { x: c.x, y: c.y, w, d, angle, fill } : { x: c.x, y: c.y, w: d, d: w, angle: angle + 90, fill };
}
