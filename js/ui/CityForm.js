/**
 * Раздел «Форма и фасад» в карточке здания города: готовые стили, план, корпус и завершение значками, ползунки,
 * стеклянный фасад и список архитектурных элементов. Правит запись здания, 3D и карта обновляются сразу.
 */
import { h, icon } from './dom.js';
import { openMenu } from './ContextMenu.js';
import { FORM_BODIES, FORM_FIELDS, FORM_PLANS, FORM_TOPS, GLASS, GLASS_STEP, MAX_STEPS, defaultSteps, formTiers, formValue } from '../geometry/cityForms.js';
import { MAX_PARTS, PART_KINDS, SIDES, partSide, partValues } from '../geometry/cityPartKinds.js';
import { CITY_STYLES, frontSide, styleEdit } from '../model/cityStyles.js';

const nf = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 });

/** Значки корпусов, завершений и стилей: рисунок в квадрате 32×32. */
const BODY_ART = {
  straight: '<path d="M10 28V5h12v23z"/>',
  steps: '<path d="M7 28V17h3V10h3V4h6v6h3v7h3v11z"/>',
  taper: '<path d="M8 28 13 4h6l5 24z"/>',
  twist: '<path d="M9 28C9 20 14 18 14 12S11 6 11 4h11c0 4-2 6-2 10s3 7 3 14zM9.5 24c5 1 9-2 13-3M12 17c4 1 6-2 8.5-3M12.5 9.500c4 1 6-1 8.5-2"/>',
  wave: '<path d="M9 28c3-3 3-5 0-8s-3-5 0-8 3-5 0-8h14c-3 3-3 5 0 8s3 5 0 8-3 5 0 8z"/>',
  twins: '<path d="M4 28V24h24v4zM6 24V5h7v19M19 24V9h7v15M13 14h6"/>',
};
const BASE = 'M7 28V16h18v12z';
const TOP_ART = {
  flat: `<path d="${BASE}"/>`,
  crown: `<path d="${BASE}M7 16V8h18v8M11.5 8v8M16 8v8M20.5 8v8"/>`,
  pyramid: `<path d="${BASE}M7 16 16 4l9 12"/>`,
  dome: `<path d="${BASE}M7 16a9 9 0 0 1 18 0M16 7V4"/>`,
  gable: `<path d="${BASE}M5 16 16 8l11 8z"/>`,
  slant: `<path d="${BASE}M7 16v-2l18-7v9"/>`,
  shed: `<path d="${BASE}M7 16l6-6v6l6-6v6l6-6v6"/>`,
  vault: `<path d="${BASE}M7 16c2-8 16-8 18 0"/>`,
  sail: `<path d="${BASE}M7 16C17 15 23 12 25 4v12"/>`,
  mansard: `<path d="${BASE}M7 16l3-7h12l3 7"/>`,
};
const STYLE_ART = {
  glass: '<path d="M5 28v-5h22v5M9 23V6h14v17M12.5 6v17M16 6v17M19.5 6v17M9 11.500h14M9 17h14"/>',
  stalin: '<path d="M4 28V13h24v15M10 13l6-4 6 4M12 13v15M15 13v15M18 13v15M21 13v15M4 11h24M7 8v3M25 8v3"/>',
  modern: '<path d="M4 28V8h24v20M4 11h24M8 11v13M12 11v13M16 11v13M20 11v13M24 11v13M4 24h24"/>',
  panel: '<path d="M4 28V8h24v20zM4 13h24M4 18h24M4 23h24M10 8v20M16 8v20M22 8v20"/>',
  living: '<path d="M8 28V4h16v24M5 28h22M8 9h9M8 14h9M8 19h9M8 24h9M20 4v24"/>',
  east: '<path d="M4 28V16h24v12M7 28v-5a3 3 0 0 1 6 0v5M13 28v-5a3 3 0 0 1 6 0v5M19 28v-5a3 3 0 0 1 6 0v5M11 16c-2-5 4-5 5-10 1 5 7 5 5 10"/>',
  neo: '<path d="M4 28V17h24v11M8 17v11M12 17v11M20 17v11M24 17v11M10 17a6 6 0 0 1 12 0M16 11V7M3 28h26"/>',
  twist: BODY_ART.twist,
};
const DIRS = ['на восток', 'на юго-восток', 'на юг', 'на юго-запад', 'на запад', 'на северо-запад', 'на север', 'на северо-восток'];

/** План — по настоящему контуру: что нарисовано, то и построится. */
const LOT = [[-14, -9], [14, -9], [14, 9], [-14, 9]].map(([x, y]) => ({ x, y }));
const planArt = (plan, points = LOT) => {
  const pts = plan === 'lot' ? points : formTiers({ plan, radius: 6 }, LOT, { x: 0, y: 0, w: 28, d: 18, angle: 0 }, 1)[0].lo;
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const k = 26 / Math.max(x1 - x0, y1 - y0);
  return `<path d="M${pts.map((p) => `${(16 + (p.x - (x0 + x1) / 2) * k).toFixed(1)} ${(16 + (p.y - (y0 + y1) / 2) * k).toFixed(1)}`).join('L')}z"/>`;
};
const svg = (art) => h('span', { class: 'city-art', 'aria-hidden': 'true', html: `<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round">${art}</svg>` });

export class CityForm {
  /** doc() → CityDoc, ground(x, y) → высота земли */
  constructor({ app, doc, ground }) {
    Object.assign(this, { app, doc, ground });
    this.open = new Set(); // раскрытые части: карточка строится заново после каждой правки
    this.id = null;
  }

  /** Раздел для карточки здания b. */
  section(b) {
    if (this.id !== b.id) for (const k of [...this.open]) if (k.startsWith('part')) this.open.delete(k);
    this.id = b.id;
    this.b = b;
    const form = b.form || {};
    return this._fold('form', 'Форма и фасад', 'city-form', [
      h('p', { class: 'city-form-title' }, 'Готовые стили'),
      h('div', { class: 'city-styles' }, Object.entries(CITY_STYLES).map(([k, s]) => h('button', { type: 'button', class: 'city-style', dataset: { style: k, field: `style-${k}` }, onclick: () => this._style(k) }, svg(STYLE_ART[k]), h('span', {}, s.name)))),
      b.look === 'canopy' ? null : [
        this._cards('План', 'plan', FORM_PLANS, form.plan || 'lot', (k) => planArt(k, (b.own ? null : this.doc().byId.get(b.id)?.points) || LOT)),
        this._cards('Корпус', 'body', FORM_BODIES, form.body || 'straight', (k) => BODY_ART[k]),
        this._cards('Завершение', 'top', FORM_TOPS, form.top || 'flat', (k) => TOP_ART[k]),
        this._sliders(form),
        form.body === 'steps' ? this._steps(form) : null,
        form.top ? this._top(form) : null,
        this._front(),
        this._glass(),
        this._parts(),
      ],
      b.form || b.parts || b.glass ? h('button', { type: 'button', class: 'btn btn-ghost btn-small', onclick: () => this._edit({ form: null, parts: null, glass: null, front: null }) }, 'Убрать форму и элементы') : null,
    ]);
  }

  _edit(patch) {
    this.doc().edit(this.b.id, patch);
  }

  /** Первая правка фасада закрепляет главную сторону там, где сейчас вход. */
  _shape(patch) {
    this._edit({ ...(this.b.frontDeg == null && { front: frontSide(this.doc(), this.b, this.ground) }), ...patch });
  }

  _set(patch) {
    this._shape({ form: { ...this.b.form, ...patch } });
  }

  /** Стиль считается по участку, а не по прежней форме. */
  _style(id) {
    const doc = this.doc();
    this._shape(styleEdit(id, { ...doc.byId.get(this.b.id), floors: this.b.floors }));
  }

  _fold(key, title, cls, body, extra = null) {
    const el = h('details', { class: cls, dataset: { fold: key }, open: this.open.has(key) }, h('summary', {}, title, extra), h('div', { class: 'city-fold' }, body.flat(3)));
    el.addEventListener('toggle', () => (el.open ? this.open.add(key) : this.open.delete(key)));
    return el;
  }

  _cards(title, key, names, now, art) {
    return [
      h('p', { class: 'city-form-title' }, `${title} — ${names[now].toLowerCase()}`),
      h(
        'div',
        { class: 'city-shapes', role: 'group', 'aria-label': title },
        Object.entries(names).map(([k, name]) => h('button', { type: 'button', class: 'city-shape', title: name, 'aria-label': name, 'aria-pressed': String(k === now), dataset: { [key]: k, field: `${key}-${k}` }, onclick: () => k !== now && this._set({ [key]: k }) }, svg(art(k)))),
      ),
    ];
  }

  /** Ползунок: пока тянут — меняется только число, отпустили — здание. */
  _range(label, field, value, { min, max, step, unit = '' }, set) {
    const show = (v) => (unit === '%' ? `${Math.round(v * 100)} %` : `${nf.format(v)}${unit === '°' ? '°' : unit ? ` ${unit}` : ''}`);
    const out = h('output', {}, show(value));
    return h(
      'label',
      { class: 'form-row city-range' },
      h('span', { class: 'form-label' }, label, out),
      h('input', { type: 'range', min, max, step, value, dataset: { field }, oninput: (e) => (out.textContent = show(Number(e.target.value))), onchange: (e) => set(Number(e.target.value)) }),
    );
  }

  _color(label, field, value, set) {
    return h('label', { class: 'form-row' }, h('span', { class: 'form-label' }, label), h('input', { type: 'color', value, dataset: { field }, onchange: (e) => set(e.target.value) }));
  }

  _check(label, field, on, set) {
    return h('label', { class: 'form-row form-check' }, h('input', { type: 'checkbox', checked: on, dataset: { field }, onchange: (e) => set(e.target.checked) }), h('span', { class: 'form-label' }, label));
  }

  _sliders(form) {
    // больше этажей или метров, чем у здания, ползунку ни к чему
    const { rect, floors } = this.b;
    const cap = { podium: Math.max(1, floors - 1), bridge: floors, drop: Math.max(1, floors - 2), period: Math.max(3, floors), gap: Math.max(4, Math.round(rect.w * 0.6)), inset: Math.max(1, Math.round(rect.d * 0.4)), radius: Math.max(2, Math.round(rect.d / 2)) };
    return Object.entries(FORM_FIELDS).filter(([, f]) => f.when(form)).map(([k, f]) => {
      const now = formValue(form, k);
      const max = Math.max(now, Math.min(f.max, cap[k] ?? f.max));
      return this._range(f.name, `form-${k}`, now, { ...f, max }, (v) => this._set({ [k]: v }));
    });
  }

  _steps(form) {
    const { rect, floors } = this.b;
    const rows = form.steps || defaultSteps(floors, Math.min(rect.w, rect.d));
    const put = (next) => this._set({ steps: next });
    const input = (i, k, label, min, max, step) =>
      h('input', { type: 'number', 'aria-label': label, title: label, min, max, step, value: rows[i][k], dataset: { field: `step-${i}-${k}` }, onchange: (e) => put(rows.map((r, j) => (j === i ? r.map((v, q) => (q === k ? Number(e.target.value) || v : v)) : r))) });
    return h(
      'div',
      { class: 'city-steps' },
      h('p', { class: 'city-form-title' }, 'Уступы: после какого этажа и на сколько метров'),
      rows.map((r, i) => h('div', { class: 'city-step' }, input(i, 0, 'После этажа', 1, floors - 1, 1), input(i, 1, 'Отступ, м', 0.3, 30, 0.5), h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Убрать уступ', disabled: rows.length < 2, onclick: () => put(rows.filter((_, j) => j !== i)) }, icon('close', 18)))),
      rows.length < MAX_STEPS && (rows.at(-1)?.[0] ?? 0) + 1 < floors
        ? h('button', { type: 'button', class: 'btn btn-ghost btn-small', onclick: () => put([...rows, [Math.min(floors - 1, (rows.at(-1)?.[0] ?? 0) + Math.max(1, Math.round(floors * 0.15))), rows.at(-1)?.[1] ?? 2]]) }, icon('plus', 18), 'Уступ')
        : null,
    );
  }

  _top(form) {
    return [
      this.b.glass ? this._check('Завершение из стекла', 'form-topGlass', !!form.topGlass, (v) => this._set({ topGlass: v })) : null,
      form.topGlass && this.b.glass ? null : this._color('Цвет завершения', 'form-topColor', form.topColor || '#6b7680', (v) => this._set({ topColor: v })),
    ];
  }

  /** Какой стороной стоит главный фасад: колонны, портал и вход — там. */
  _front() {
    const doc = this.doc();
    const b = this.b;
    const base = b.own ? b.rec.a : doc.byId.get(b.id).rect.angle;
    const now = frontSide(doc, b, this.ground);
    const name = (k) => DIRS[((Math.round((base + k * 90) / 45) % 8) + 8) % 8];
    return h('label', { class: 'form-row' }, h('span', { class: 'form-label' }, 'Главный фасад'), h('select', { dataset: { field: 'front' }, onchange: (e) => this._edit({ front: Number(e.target.value) }) }, [0, 1, 2, 3].map((k) => h('option', { value: k, selected: k === now }, name(k)))));
  }

  _glass() {
    const { glass } = this.b;
    const put = (patch) => this._edit({ glass: { ...GLASS, ...glass, ...patch } });
    return [
      this._check('Стеклянный фасад целиком', 'glass', !!glass, (on) => this._edit(on ? { look: 'glass', glass: { ...GLASS } } : { glass: null, color: null })),
      ...(glass
        ? [
            this._color('Цвет стекла', 'glass-tint', glass.tint, (tint) => put({ tint })),
            this._color('Цвет стоек', 'glass-frame', glass.frame, (frame) => put({ frame })),
            this._range('Шаг стоек', 'glass-step', glass.step, { ...GLASS_STEP, unit: 'м' }, (step) => put({ step })),
          ]
        : []),
    ];
  }

  _parts() {
    const parts = this.b.parts || [];
    const put = (next) => this._shape({ parts: next.length ? next : null });
    const add = (e) => {
      if (parts.length >= MAX_PARTS) return this.app.toast(`Элементов у здания — не больше ${MAX_PARTS}`, 'warn');
      const items = Object.entries(PART_KINDS).map(([kind, k]) => ({
        label: k.name,
        onClick: () => {
          this.open.add(`part${parts.length}`);
          put([...parts, { kind, ...(kind === 'sign' && { text: this.b.name || 'ВЫВЕСКА' }) }]);
        },
      }));
      return openMenu(this.app, { anchor: e.currentTarget, align: 'right', sheet: this.app.state.isPhone, title: 'Элемент фасада', items });
    };
    return [
      h('p', { class: 'city-form-title' }, `Элементы${parts.length ? ` — ${parts.length}` : ''}`),
      ...parts.map((p, i) => this._part(p, i, (next) => {
        // удалили или добавили посередине — номера раскрытых сдвигаются
        if (next.length !== parts.length) for (const k of [...this.open]) if (k.startsWith('part')) this.open.delete(k);
        put(next);
      }, parts)),
      h('button', { type: 'button', class: 'btn btn-small city-add-part', dataset: { field: 'add-part' }, onclick: add }, icon('plus', 18), 'Элемент'),
    ];
  }

  _part(p, i, put, parts) {
    const def = PART_KINDS[p.kind];
    const v = partValues(p);
    const set = (patch) => put(parts.map((q, j) => (j === i ? { ...q, ...patch } : q)));
    const id = `part-${i}`;
    const tall = (k) => ['from', 'to'].includes(k);
    const { rect, floors } = this.b;
    const reach = Math.ceil(rect.w);
    // пределы ползунков — по зданию: сдвинуть колонны на соседнюю улицу незачем
    const limit = (k, f) => {
      if (tall(k)) return { max: Math.max(f.min, floors) };
      if (k === 's') return { min: -Math.ceil(reach / 2), max: Math.ceil(reach / 2) };
      return k === 'w' && f.max > 100 ? { max: Math.max(10, reach) } : k === 'o' && f.max > 100 ? { max: Math.max(10, Math.ceil(rect.d)) } : {};
    };
    return this._fold(`part${i}`, def.name, 'city-part', [
      def.text ? h('label', { class: 'form-row' }, h('span', { class: 'form-label' }, 'Надпись'), h('input', { type: 'text', maxlength: 40, value: p.text, dataset: { field: `${id}-text` }, onchange: (e) => set({ text: e.target.value }) })) : null,
      def.ring || def.single
        ? null
        : h('label', { class: 'form-row' }, h('span', { class: 'form-label' }, 'Где'), h('select', { dataset: { field: `${id}-side` }, onchange: (e) => set({ side: e.target.value }) }, Object.entries(SIDES).map(([k, name]) => h('option', { value: k, selected: k === partSide(p) }, name)))),
      Object.entries(def.fields).map(([k, f]) => {
        const r = { ...f, ...limit(k, f) };
        return this._range(f.name, `${id}-${k}`, v[k], { ...r, min: Math.min(r.min, v[k]), max: Math.max(r.max, v[k]) }, (n) => set({ [k]: n }));
      }),
      Object.entries(def.flags).map(([k, name]) => this._check(name, `${id}-${k}`, !!p[k], (on) => set({ [k]: on }))),
      this._color('Цвет', `${id}-color`, v.color, (color) => set({ color })),
      h(
        'div',
        { class: 'city-tool-row' },
        parts.length < MAX_PARTS ? h('button', { type: 'button', class: 'btn btn-ghost btn-small', onclick: () => put([...parts.slice(0, i + 1), { ...p }, ...parts.slice(i + 1)]) }, icon('copy', 18), 'Ещё такой') : null,
        h('button', { type: 'button', class: 'btn btn-ghost btn-small', 'aria-label': `Убрать: ${def.name}`, onclick: () => put(parts.filter((_, j) => j !== i)) }, icon('trash', 18), 'Убрать'),
      ),
    ], h('em', {}, def.ring || def.single ? '' : SIDES[v.side].toLowerCase()));
  }
}
