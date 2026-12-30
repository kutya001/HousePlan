/** Окна «Дуга» (изогнуть стену) и «Сетка колонн»: размеры, живой чертёжик и кнопка «Готово». */
import { h } from './dom.js';
import { openModal } from './feedback.js';
import { getEntity } from '../model/project.js';
import { catalogItem } from '../model/catalog.js';
import { GRID_COLUMNS } from '../model/shapes.js';
import { arcLength, arcPoints } from '../geometry/shapeOutline.js';
import { fmtLen } from '../core/format.js';

const SVG = 'http://www.w3.org/2000/svg';
export const svg = (tag, attrs) => {
  const el = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
};

export const num = (label, value, min, max, step, onInput) => {
  const out = h('output', {}, '');
  const input = h('input', { type: 'range', min, max, step, value, 'aria-label': label });
  const sync = () => {
    out.textContent = onInput(Number(input.value));
  };
  input.addEventListener('input', sync);
  return { el: h('label', { class: 'shape-row' }, h('span', {}, label), input, out), sync };
};

/** Прогиб и число граней для прямой стены; результат — commands.arcWall. */
export function openArcDialog(app, wallId) {
  const w = getEntity(app.project, 'wall', wallId);
  if (!w) return;
  const L = Math.hypot(w.x2 - w.x1, w.y2 - w.y1);
  if (L < 1.2) return app.toast('Стена слишком короткая для дуги: нужно хотя бы 1,2 м', 'warn');
  let sag = Math.round(L * 20) / 100;
  let sides = 0;
  let inward = false;
  const most = () => Math.max(2, Math.min(32, Math.floor(arcLength(L, sag) / 0.6)));
  const auto = () => Math.max(2, Math.min(most(), Math.round(arcLength(L, sag) / 0.9)));
  const line = svg('polyline', { fill: 'none', stroke: 'currentColor', 'stroke-width': L * 0.03, 'stroke-linejoin': 'round' });
  const chord = svg('line', { x1: 0, y1: 0, x2: L, y2: 0, stroke: 'currentColor', 'stroke-width': L * 0.006, 'stroke-dasharray': L * 0.02, opacity: 0.5 });
  const pic = svg('svg', { class: 'shape-pic', viewBox: `${-L * 0.05} ${-L * 0.56} ${L * 1.1} ${L * 1.12}`, 'aria-hidden': 'true' });
  pic.append(chord, line);
  const draw = () =>
    line.setAttribute(
      'points',
      arcPoints({ x: 0, y: 0 }, { x: L, y: 0 }, inward ? sag : -sag, Math.min(sides || auto(), most()))
        .map((p) => `${p.x},${p.y}`)
        .join(' '),
    );
  const rows = [
    num('Прогиб', sag, 0.1, Math.floor(L * 5) / 10, 0.05, (v) => {
      sag = v;
      draw();
      return fmtLen(v);
    }),
    num('Граней', 0, 0, 32, 1, (v) => {
      sides = v === 1 ? 2 : v;
      draw();
      return v ? String(Math.min(sides, most())) : `сами, до ${auto()}`;
    }),
  ];
  const way = h('div', { class: 'seg seg-small', role: 'group', 'aria-label': 'Куда выгнуть' });
  const paint = () => {
    way.replaceChildren(
      ...[
        [false, 'Наружу'],
        [true, 'Внутрь'],
      ].map(([v, label]) =>
        h(
          'button',
          {
            type: 'button',
            class: `seg-btn ${inward === v ? 'active' : ''}`,
            'aria-pressed': String(inward === v),
            onclick: () => ((inward = v), paint(), draw()),
          },
          label,
        ),
      ),
    );
  };
  paint();
  const stack = h('input', { type: 'checkbox', checked: true });
  const more = w.kind === 'exterior' && app.project.levels.length > 1;
  rows.forEach((r) => r.sync());
  openModal(app, {
    title: 'Стена дугой',
    content: h(
      'div',
      { class: 'shape-dialog' },
      h('p', { class: 'muted small' }, 'Дуга складывается из коротких прямых стен: двери и окна переедут на ближайшие грани, пол и крыша пойдут по дуге.'),
      pic,
      h('div', { class: 'shape-row' }, h('span', {}, 'Куда'), way),
      rows.map((r) => r.el),
      more ? h('label', { class: 'shape-check' }, stack, h('span', {}, 'Так же изогнуть эту стену на других этажах')) : null,
    ),
    actions: [
      { label: 'Отмена' },
      {
        label: 'Сделать дугой',
        primary: true,
        onClick: () => app.commands.arcWall(wallId, sag, { sides: sides || null, inward, stack: more && stack.checked }),
      },
    ],
  });
}

/** Шаг, тип и сечение колонн, балки по осям; результат — commands.columnGrid. */
export function openGridDialog(app) {
  if (!app.project.walls.some((w) => w.levelId === app.state.activeLevelId)) return app.toast('Сначала нарисуйте стены этажа', 'warn');
  let step = 6;
  let type = 'arch_rc_column';
  let size = GRID_COLUMNS[type];
  const sizeRow = num('Сечение', size, 0.15, 1, 0.05, (v) => fmtLen((size = v)));
  const sizeInput = sizeRow.el.querySelector('input');
  const pick = h(
    'select',
    {
      'aria-label': 'Тип колонн',
      onchange: () => {
        type = pick.value;
        sizeInput.max = type === 'arch_mushroom' ? 3 : 1;
        sizeInput.value = GRID_COLUMNS[type];
        sizeRow.sync();
      },
    },
    Object.keys(GRID_COLUMNS).map((t) => h('option', { value: t }, catalogItem(t).name)),
  );
  const stepRow = num('Шаг', step, 3, 9, 0.5, (v) => fmtLen((step = v)));
  const beams = h('input', { type: 'checkbox', checked: true });
  stepRow.sync();
  sizeRow.sync();
  openModal(app, {
    title: `Сетка колонн: ${app.state.level.name}`,
    content: h(
      'div',
      { class: 'shape-dialog' },
      h('p', { class: 'muted small' }, 'Колонны встанут вдоль наружных стен и на пересечениях осей. На окна, двери, лестницы и мебель они не ставятся.'),
      h('label', { class: 'shape-row' }, h('span', {}, 'Колонны'), pick),
      stepRow.el,
      sizeRow.el,
      h('label', { class: 'shape-check' }, beams, h('span', {}, 'Балки по осям под потолком')),
    ),
    actions: [{ label: 'Отмена' }, { label: 'Поставить', primary: true, onClick: () => app.commands.columnGrid({ step, type, size, beams: beams.checked }) }],
  });
}
