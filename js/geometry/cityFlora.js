/**
 * Породы деревьев города: по высоте, ширине кроны и месту дерева (cityTrees) решает, что это — карагач, дуб,
 * пирамидальный тополь, берёза, каштан, ель, туя или куст. Одно и то же дерево всегда одной породы и формы.
 * Без DOM и без three: сами формы — view3d/city/CityTrees.js.
 */
import { bboxOf, pointInPolygon } from '../core/geometry.js';
import { cityHash } from '../model/city.js';

/**
 * wide — обычный радиус кроны в долях высоты, low — где начинается крона (доля высоты), far — дальняя форма,
 * color — листва, h — какой высоты бывает, share — как часто встречается, park — во сколько раз чаще в парках.
 */
export const SPECIES = {
  elm: { name: 'Карагач', wide: 0.3, low: 0.2, far: 'round', color: '#6a8547', h: [5, 40], share: 5, park: 1 },
  oak: { name: 'Дуб', wide: 0.33, low: 0.2, far: 'round', color: '#58753d', h: [7, 40], share: 1.6, park: 4 },
  poplar: { name: 'Пирамидальный тополь', wide: 0.12, low: 0.09, far: 'column', color: '#617f43', h: [11, 40], share: 2.2, park: 0.5 },
  birch: { name: 'Берёза', wide: 0.21, low: 0.2, far: 'round', color: '#86a056', h: [6, 20], share: 1.3, park: 1.4 },
  chestnut: { name: 'Каштан', wide: 0.32, low: 0.22, far: 'round', color: '#527039', h: [5, 18], share: 2, park: 1.5 },
  spruce: { name: 'Ель', wide: 0.23, low: 0.07, far: 'cone', color: '#4f6d4a', h: [5, 26], share: 1, park: 1.5 },
  thuja: { name: 'Туя', wide: 0.15, low: 0.03, far: 'column', color: '#4c6b3f', h: [2, 9], share: 0.7, park: 1.3 },
  bush: { name: 'Куст', wide: 0.62, low: 0.02, far: 'round', color: '#668841', h: [0, 5], share: 3, park: 1.3 },
};
export const VARIANTS = 3; // форм у каждой породы

const NAMES = Object.keys(SPECIES);
const ROW = 70; // м: в одном месте сажали одну породу — рядами и рощами
const SAME = 0.62; // доля деревьев этой породы среди соседей

/** Порода по случайному числу roll среди тех, что бывают такой высоты и ширины. */
function choose(roll, h, slim, park) {
  const share = (k) => {
    const s = SPECIES[k];
    if (h < s.h[0] || h > s.h[1]) return 0;
    // высокое и узкое — тополь, берёза или ель, а не дуб
    return s.share * (park ? s.park : 1) * (slim && s.wide > 0.25 ? 0.25 : 1);
  };
  const sum = NAMES.reduce((n, k) => n + share(k), 0);
  let left = roll * sum;
  for (const k of NAMES) {
    left -= share(k);
    if (left < 0) return k;
  }
  return 'elm';
}

/**
 * Каким растёт дерево p { x, y, r, h? }. r — предел радиуса кроны: дальше стена или соседи.
 * @returns {{ x, y, kind, form, h, r, turn, tone, shade }} form — номер формы, turn — поворот, градусы, tone и shade — 0…1
 */
export function treeKind(p, park = false) {
  const id = `${Math.round(p.x * 10)}:${Math.round(p.y * 10)}`;
  const roll = (s) => cityHash(id + s);
  // на снимке высота — с шагом 2 м: соседи не должны быть одного роста
  const tall = p.h ? p.h + (roll('h') - 0.5) * 1.8 : p.r * 2.4 + 2;
  const h = Math.max(1.6, tall);
  const slim = p.r < h * 0.17;
  const place = cityHash(`${Math.floor(p.x / ROW)}|${Math.floor(p.y / ROW)}роща`);
  const kind = choose(roll('s') < SAME ? place : roll('k'), h, slim, park);
  const s = SPECIES[kind];
  const wide = h * s.wide * (0.85 + roll('w') * 0.35);
  // стены рядом нет (радиус — обычный для высоты) — крона разрастается вольно
  const free = p.h && p.r > Math.min(4.8, 0.8 + p.h * 0.17) - 0.01 ? 1.3 : 1.03;
  const r = Math.max(h * s.wide * 0.45, Math.min(wide, p.r * free));
  return { x: p.x, y: p.y, kind, form: Math.floor(roll('f') * VARIANTS), h, r, turn: roll('t') * 360, tone: roll('c'), shade: roll('b') };
}

/** Деревья куска с породами. list — от cityTrees, areas — участки квадрата: в парках породы другие. */
export function cityFlora(list, areas = []) {
  const parks = areas.filter((a) => a.kind === 'park').map((a) => ({ a, b: bboxOf(a.points) }));
  return list.map((p) =>
    treeKind(
      p,
      parks.some(({ a, b }) => p.x > b.minX && p.x < b.maxX && p.y > b.minY && p.y < b.maxY && pointInPolygon(p, a.points)),
    ),
  );
}
