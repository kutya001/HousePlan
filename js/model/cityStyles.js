/**
 * Готовые стили зданий города: облик, форма и элементы одним нажатием. Стиль подстраивается под размеры здания:
 * колонн, башенок и уступов — сколько помещается. Без DOM и без three.
 */
import { GLASS, cleanForm } from '../geometry/cityForms.js';
import { buildingEdges } from '../geometry/cityFacade.js';
import { cleanParts } from '../geometry/cityPartKinds.js';
import { CityEntries } from './cityEntries.js';

const half = (v) => Math.round(v * 2) / 2;
const fit = (v, lo, hi) => half(Math.min(hi, Math.max(lo, v)));

/** floors — меньше этажей стилю не подходит; make({ w, d, floors }) — длина и глубина здания, м, и сколько этажей. */
export const CITY_STYLES = {
  glass: {
    name: 'Стеклянный бизнес-центр', kind: 'office', look: 'glass', floors: 9,
    make: ({ w, d, floors }) => ({
      glass: { ...GLASS },
      form: { plan: 'soft', radius: fit(d * 0.18, 2, 9), podium: 2, inset: fit(d * 0.1, 1, 5), body: 'steps', steps: [[Math.round(floors * 0.72), fit(d * 0.09, 1, 4)]], top: 'crown', topH: 4 },
      parts: [
        { kind: 'pavilion', w: fit(w * 0.25, 6, 14), h: 5, out: 4 },
        { kind: 'belts', from: 1, to: 2, every: 2, h: 0.8, out: 0.5, color: '#dfe5e8' },
        { kind: 'fins', every: 2, w: 0.2, out: 0.5, from: 3, color: '#dfe5e8' },
      ],
    }),
  },
  stalin: {
    name: 'Сталинский классицизм', kind: 'public', look: 'public', floors: 4, color: '#e6cfa3',
    make: ({ w, floors }) => ({
      form: { top: 'mansard', topH: 2.5, topColor: '#6f5a4c' },
      parts: [
        { kind: 'portico', w: fit(w * 0.36, 10, 26), n: w > 45 ? 8 : 6, out: 3.6, r: 0.55, to: Math.min(floors, 4), gable: 3 },
        { kind: 'rust', to: 1 },
        { kind: 'pilasters', every: 2, from: 2, w: 0.8, out: 0.25 },
        { kind: 'belts', from: 1, to: 1, h: 0.45, out: 0.35 },
        { kind: 'cornice', out: 1.1, h: 1.3, teeth: true },
        ...(w > 30 ? [{ kind: 'statues', n: 6, w: half(w * 0.8), h: 2.6 }] : []),
      ],
    }),
  },
  modern: {
    name: 'Советский модернизм', kind: 'public', look: 'public', floors: 3, color: '#d8d6cf',
    make: ({ w, floors }) => ({
      parts: [
        { kind: 'fins', every: 1, w: 0.35, out: 1.1, from: 2, color: '#e9e7e0' },
        { kind: 'belts', from: 1, to: 1, h: 1.2, out: 1.3, color: '#e9e7e0' },
        { kind: 'cornice', out: 1.4, h: 1.8, color: '#e9e7e0' },
        { kind: 'canopy', w: fit(w * 0.3, 7, 18), out: 4.5, n: 4, h: 3.2, color: '#c9c4b8' },
        ...(floors > 5 ? [{ kind: 'clock', side: 'right', w: 3, from: floors - 1 }] : []),
      ],
    }),
  },
  panel: {
    name: 'Панельный дом', kind: 'apartments', look: 'panel', floors: 5, color: '#dcd8cc',
    make: ({ w }) => {
      const n = Math.max(2, Math.min(8, Math.round(w / 12)));
      return {
        parts: [
          { kind: 'loggia', n, w: 3.2, color: '#8fb3bd' },
          { kind: 'loggia', side: 'back', n, w: 3.2, color: '#8fb3bd' },
        ],
      };
    },
  },
  living: {
    name: 'Современный ЖК', kind: 'apartments', look: 'plaster', floors: 9, color: '#ece9e2',
    make: ({ w, d }) => ({
      form: { plan: 'soft', radius: fit(d * 0.16, 1.5, 6), podium: 1, inset: 2 },
      parts: [
        { kind: 'balconies', glass: true, w: fit(w * 0.45, 6, 30), out: 1.5, from: 3 },
        { kind: 'balconies', side: 'back', glass: true, w: fit(w * 0.45, 6, 30), out: 1.5, from: 3 },
        { kind: 'fins', side: 'right', every: 2, w: 0.5, out: 0.35, from: 2, color: '#a9734e' },
        { kind: 'fins', side: 'left', every: 2, w: 0.5, out: 0.35, from: 2, color: '#a9734e' },
        { kind: 'canopy', w: 7, out: 2.6, h: 3.2, n: 0, color: '#a9734e' },
        { kind: 'cornice', out: 0.5, h: 0.8, color: '#a9734e' },
      ],
    }),
  },
  east: {
    name: 'Восточный с аркадой', kind: 'public', look: 'plaster', floors: 2, color: '#e9d9b8',
    make: ({ w, d, floors }) => ({
      parts: [
        { kind: 'arcade', pointed: true, step: 4, out: 3, color: '#f0e3c8' },
        { kind: 'archwin', from: 2, to: floors > 8 ? 8 : 0, color: '#f4ead4' },
        { kind: 'portal', w: fit(w * 0.2, 7, 14), out: 4, thick: 1.4, to: 0, color: '#3f8f9a' },
        { kind: 'cornice', out: 0.7, h: 1, teeth: true, color: '#3f8f9a' },
        { kind: 'dome', pointed: true, ribs: true, w: fit(Math.min(w, d) * 0.55, 5, 16), h: fit(d * 0.35, 4, 10), drum: 3 },
        ...(w > 24 ? [{ kind: 'turret', round: true, dome: true, w: 3.5, h: 3, cap: 3.5, color: '#f0e3c8' }] : []),
      ],
    }),
  },
  neo: {
    name: 'Неоклассика с куполом', kind: 'public', look: 'public', floors: 2, color: '#f0ece2',
    make: ({ w, d, floors }) => ({
      parts: [
        { kind: 'portico', w: fit(w * 0.4, 10, 24), n: 6, out: 4.5, r: 0.6, gable: 3.5, to: floors > 5 ? 4 : 0 },
        { kind: 'pilasters', every: 1, w: 0.6, out: 0.22 },
        { kind: 'cornice', out: 1, h: 1.2, teeth: true },
        { kind: 'dome', w: fit(Math.min(w, d) * 0.6, 6, 20), h: fit(d * 0.3, 4, 10), drum: 3.5, ribs: true, color: '#5c7f8c' },
        ...(w > 30 ? [{ kind: 'statues', n: 4, w: half(w * 0.85), h: 2.4 }] : []),
      ],
    }),
  },
  twist: {
    name: 'Скрученная башня', kind: 'office', look: 'glass', floors: 24,
    make: ({ w, d, floors }) => ({
      glass: { ...GLASS, tint: '#86b5c4', step: 1.8, frame: '#dfe5e8' },
      form: { plan: 'soft', radius: fit(d * 0.15, 1.5, 6), size: Math.min(1, Math.max(0.2, Math.round((d / w) * 24) / 20)), podium: 2, inset: fit(d * 0.12, 1, 6), body: 'twist', twist: Math.max(1.5, half(90 / floors)), top: 'crown', topH: 5 },
      parts: [{ kind: 'pavilion', w: 10, h: 5, out: 4 }, { kind: 'belts', from: 1, to: 2, every: 2, h: 0.7, out: 0.6, color: '#dfe5e8' }],
    }),
  },
};

/**
 * Правка здания готовым стилем.
 * @param b — здание, каким его видит карта: { points, rect, floors }; этажность остаётся своей, если стилю её хватает
 * @returns {{ kind, look, color?, floors, form, glass, parts }} — form, glass и parts могут быть null: прежние убрать
 */
export function styleEdit(style, b) {
  const s = CITY_STYLES[style];
  if (!s) return null;
  const floors = Math.max(s.floors, b.floors);
  const made = s.make({ w: b.rect.w, d: b.rect.d, floors });
  return { kind: s.kind, look: s.look, color: s.color ?? null, floors, form: cleanForm(made.form), glass: made.glass || null, parts: cleanParts(made.parts) };
}

/** Какой стороной здание стоит сейчас: 0…3 — четверти оборота от длинной стороны участка (поле front). */
export function frontSide(doc, b, ground) {
  const e = buildingEdges(b)[new CityEntries(doc, ground).of(b).front];
  const deg = b.frontDeg ?? (Math.atan2(-e.ux, e.uy) * 180) / Math.PI;
  return facingSide(deg, b.own ? b.rec.a : doc.byId.get(b.id).rect.angle);
}

/** Направление deg (0 — восток, 90 — юг) → номер стороны здания, повёрнутого на angle. */
export const facingSide = (deg, angle) => ((Math.round((deg - angle) / 90) % 4) + 4) % 4;
