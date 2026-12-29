/**
 * Архитектурные элементы, которыми собирают здание города: какие бывают и какие у них поля. Рисует их cityParts.js.
 * Без DOM и без three.
 *
 * Элемент: { kind, side, … } — side: сторона относительно главного фасада ('front', 'right', 'back', 'left', 'all');
 * s — сдвиг вдоль фасада от его середины, м (вправо, если смотреть на здание); w — ширина, м (0 — вся стена);
 * from и to — первый и последний этаж, считая с 1 (to: 0 — до верха). В записи хранятся только отличия от обычных значений.
 */
import { inRange } from './cityForms.js';

export const SIDES = { front: 'Главный фасад', right: 'Правая сторона', back: 'Сзади', left: 'Левая сторона', all: 'Со всех сторон' };
export const MAX_PARTS = 30;

const F = (name, min, max, step, def) => ({ name, min, max, step, def });
const S = F('Сдвиг вдоль стены, м', -150, 150, 0.5, 0);
const W = (def = 0, name = 'Ширина, м (0 — вся стена)') => F(name, 0, 200, 0.5, def);
const FROM = (def = 1) => F('С этажа', 1, 60, 1, def);
const TO = (def = 0) => F('По этаж (0 — до верха)', 0, 60, 1, def);
const OUT = (def, max = 15) => F('Вынос, м', 0.05, max, 0.05, def);
const EVERY = (def, name) => F(name, 1, 12, 1, def);

/** fields — числа с пределами; flags — да/нет; sides — какие стороны доступны (all — первой, если обычная). */
export const PART_KINDS = {
  portico: { name: 'Портик с колоннами', color: '#efece4', fields: { w: W(18, 'Ширина, м'), s: S, n: F('Колонн', 2, 24, 1, 6), out: OUT(4, 20), r: F('Толщина колонны, м', 0.2, 2, 0.05, 0.55), to: TO(), gable: F('Фронтон, м (0 — без него)', 0, 12, 0.5, 3) }, flags: { square: 'Квадратные столбы' } },
  arcade: { name: 'Аркада', color: '#e8dcc4', fields: { w: W(), s: S, step: F('Шаг арок, м', 2.4, 12, 0.2, 4), out: OUT(3), to: TO(1) }, flags: { pointed: 'Стрельчатые арки' } },
  pilasters: { name: 'Пилястры', color: '#efece4', all: true, fields: { every: EVERY(1, 'Через сколько окон'), w: F('Ширина, м', 0.2, 3, 0.05, 0.7), out: OUT(0.25, 2), from: FROM(), to: TO() }, flags: {} },
  fins: { name: 'Рёбра', color: '#d9dde0', all: true, fields: { every: EVERY(1, 'Через сколько окон'), w: F('Толщина, м', 0.08, 2, 0.02, 0.25), out: OUT(0.7, 4), from: FROM(), to: TO() }, flags: {} },
  belts: { name: 'Межэтажные пояса', color: '#efece4', all: true, fields: { every: EVERY(1, 'Через сколько этажей'), h: F('Высота, м', 0.1, 3, 0.05, 0.4), out: OUT(0.25, 4), from: FROM(), to: TO() }, flags: {} },
  cornice: { name: 'Карниз', color: '#efece4', all: true, ring: true, fields: { out: OUT(0.9, 4), h: F('Высота, м', 0.3, 5, 0.1, 1.1), to: TO() }, flags: { teeth: 'С зубчиками' } },
  rust: { name: 'Руст — каменный низ', color: '#cfc4b0', all: true, fields: { from: FROM(), to: TO(1), out: OUT(0.18, 1) }, flags: {} },
  archwin: { name: 'Арочные окна', color: '#efece4', all: true, fields: { every: EVERY(1, 'Через сколько окон'), from: FROM(), to: TO(1) }, flags: {} },
  bay: { name: 'Эркеры', color: '#e6dccb', fields: { n: F('Сколько', 1, 20, 1, 2), w: F('Ширина, м', 1.5, 12, 0.1, 3.6), s: S, out: OUT(1.2, 4), from: FROM(2), to: TO() }, flags: {} },
  loggia: { name: 'Лоджии', color: '#e6dccb', fields: { n: F('Сколько', 1, 20, 1, 2), w: F('Ширина, м', 1.5, 12, 0.1, 3.4), s: S, out: OUT(0.9, 3), from: FROM(2), to: TO() }, flags: {} },
  balconies: { name: 'Ряд балконов', color: '#e9e7e1', fields: { w: W(), s: S, out: OUT(1.4, 4), every: EVERY(1, 'Через сколько этажей'), from: FROM(2), to: TO() }, flags: { glass: 'Стеклянное ограждение' } },
  portal: { name: 'Рама-портал', color: '#e4e2dc', fields: { w: W(16, 'Ширина, м'), s: S, out: OUT(1.6, 12), thick: F('Толщина рамы, м', 0.3, 5, 0.1, 1.2), to: TO(3) }, flags: {} },
  pavilion: { name: 'Стеклянный вход', color: '#39434b', fields: { w: W(9, 'Ширина, м'), s: S, out: OUT(4.5, 15), h: F('Высота, м', 2.8, 15, 0.1, 4.2) }, flags: {} },
  canopy: { name: 'Козырёк на стойках', color: '#dfe2e3', fields: { w: W(9, 'Ширина, м'), s: S, out: OUT(3.4, 12), h: F('Высота, м', 2.6, 12, 0.1, 3.6), n: F('Стоек', 0, 12, 1, 2) }, flags: { glass: 'Стеклянный' } },
  dome: { name: 'Купол', color: '#3f7f86', fields: { w: W(12, 'Диаметр, м'), s: S, o: F('Вглубь от фасада, м (0 — в середине)', 0, 150, 0.5, 0), h: F('Высота купола, м', 1, 50, 0.5, 6), drum: F('Барабан, м', 0, 20, 0.5, 2.5) }, flags: { pointed: 'Восточный, с луковкой', ribs: 'С рёбрами' }, single: true },
  turret: { name: 'Башенка', color: '#e6dccb', fields: { n: F('1 — одна, 2 — по краям', 1, 2, 1, 2), w: F('Ширина, м', 1.5, 20, 0.5, 5), s: S, h: F('Выше крыши, м', 0, 40, 0.5, 4), cap: F('Высота верха, м', 0, 40, 0.5, 5) }, flags: { round: 'Круглая', dome: 'Купол вместо шатра' } },
  truss: { name: 'Раскосы — каркас снаружи', color: '#f0f1f1', all: true, fields: { every: EVERY(3, 'Высота ячейки, этажей'), step: F('Ширина ячейки, м', 3, 40, 0.5, 9), r: F('Толщина балки, м', 0.15, 2, 0.05, 0.45), from: FROM(), to: TO() }, flags: {} },
  buttress: { name: 'Контрфорсы', color: '#cfc4b0', all: true, fields: { every: EVERY(2, 'Через сколько окон'), w: F('Ширина, м', 0.4, 4, 0.1, 1), out: OUT(1.4, 6), to: TO() }, flags: {} },
  sign: { name: 'Вывеска', color: '#f4f4f1', text: true, fields: { h: F('Высота букв, м', 0.4, 8, 0.1, 1.4), s: S, from: FROM(2) }, flags: { roof: 'На крыше', plate: 'На щите' } },
  clock: { name: 'Часы', color: '#f4f1e6', fields: { w: W(3, 'Диаметр, м'), s: S, o: F('Вынос от стены, м', 0, 15, 0.1, 0), from: FROM(3) }, flags: {} },
  statues: { name: 'Статуи на парапете', color: '#d8d2c4', fields: { n: F('Сколько', 1, 16, 1, 4), h: F('Рост, м', 1, 8, 0.1, 2.6), w: W() }, flags: {} },
};

const isHex = (v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);

/** Обычная сторона элемента. */
export const partSide = (p) => p.side || (PART_KINDS[p.kind].all ? 'all' : 'front');
/** Все значения элемента: записанные и обычные. */
export function partValues(p) {
  const k = PART_KINDS[p.kind];
  return { ...Object.fromEntries(Object.entries(k.fields).map(([n, f]) => [n, f.def])), color: k.color, ...p, side: partSide(p) };
}

/** Список элементов из файла, карточки или ответа Claude: только известное и допустимое; пустой — null. */
export function cleanParts(raw) {
  if (!Array.isArray(raw)) return null;
  const out = [];
  for (const p of raw) {
    if (out.length >= MAX_PARTS) break;
    if (!p || typeof p !== 'object' || !Object.hasOwn(PART_KINDS, p.kind)) continue;
    const def = PART_KINDS[p.kind];
    const v = { kind: p.kind };
    if (!def.ring && !def.single && Object.hasOwn(SIDES, p.side) && p.side !== partSide({ kind: p.kind })) v.side = p.side;
    for (const [k, f] of Object.entries(def.fields)) {
      const n = inRange(p[k], f);
      if (n === null || n === f.def) continue;
      v[k] = f.step === 1 ? Math.round(n) : n;
    }
    for (const k of Object.keys(def.flags)) if (p[k] === true) v[k] = true;
    if (isHex(p.color) && p.color !== def.color) v.color = p.color;
    if (def.text) {
      const text = typeof p.text === 'string' ? p.text.trim().slice(0, 40) : '';
      v.text = text || 'ВЫВЕСКА';
    }
    out.push(v);
  }
  return out.length ? out : null;
}
