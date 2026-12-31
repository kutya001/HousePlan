/** Этажи: переключение, добавление (этаж, мансарда, цокольный, подвал), удаление. */
import { openFloorsDialog } from './MassingDialogs.js';
import { h, icon, clear } from './dom.js';
import { levelElevation, kneeWall, repeatOf, storeyNumber } from '../model/project.js';
import { fmtLenShort, fmtElev } from '../core/format.js';

/** Пункты меню «+ Этаж»: [подпись, пояснение, действие] */
export function levelAddItems(app) {
  const c = app.commands;
  return [
    ['Этаж сверху', 'наружные стены копируются', () => c.addLevel('exterior')],
    ['Этаж с планировкой', 'копия всех стен и комнат', () => c.addLevel('all')],
    ['Типовой этаж', 'рисуете один раз — повторяется по высоте', () => c.addTypicalLevel()],
    ...(repeatOf(app.project, app.state.level) > 1 ? [['Отделить верхний из типовых', 'чтобы изменить только его', () => c.detachTopStorey(app.state.activeLevelId)]] : []),
    ['Пустой этаж', '', () => c.addLevel('empty')],
    ['Форма этажей', 'уступы, нависание, поворот, наклонные стены', () => openFloorsDialog(app)],
    null,
    ['Мансарда', 'стены до скатов крыши', () => c.addAttic()],
    ['Цокольный этаж', 'наполовину в земле, с окнами', () => c.addBasement(true)],
    ['Подвал', 'целиком под землёй', () => c.addBasement(false)],
  ];
}

const KIND_BADGE = { basement: 'под землёй', attic: 'мансарда' };

export class LevelsPanel {
  constructor(app, root) {
    this.app = app;
    this.root = root;
    document.addEventListener('click', () => {
      if (this.menu) this.menu.hidden = true;
    });
    for (const e of ['project:changed', 'level:changed']) app.bus.on(e, ({ reason } = {}) => reason !== 'gesture' && this.render());
    app.bus.on('storey:changed', () => this.render());
    this.render();
  }

  /** Какой из повторов типового этажа сейчас перед глазами в 3D: с мебелью, дверями и разрезом по нему. */
  _storeys(level) {
    const { app } = this;
    const n = repeatOf(app.project, level);
    const k = app.view3d?.storeyOf(level.id) ?? 0;
    const step = (d, ic, label) =>
      h('button', { class: 'icon-btn icon-btn-small', 'aria-label': label, 'data-tip': label, disabled: k + d < 0 || k + d >= n, onclick: () => app.view3d?.setStorey(level.id, k + d) }, icon(ic, 16));
    return h('li', { class: 'level-storey' }, h('span', {}, `В 3D: ${storeyNumber(app.project, level.id, k)} этаж`), step(-1, 'chevronDown', 'Этажом ниже'), step(1, 'chevronUp', 'Этажом выше'));
  }

  render() {
    const { app } = this;
    const project = app.project;
    clear(this.root);
    const menu = h(
      'div',
      { class: 'menu menu-right', role: 'menu', hidden: true },
      levelAddItems(app).map((it) =>
        it
          ? h(
              'button',
              {
                class: 'menu-item menu-item-2',
                role: 'menuitem',
                onclick: () => {
                  menu.hidden = true;
                  it[2]();
                },
              },
              h('span', {}, it[0]),
              it[1] ? h('small', { class: 'muted' }, it[1]) : null,
            )
          : h('div', { class: 'menu-sep', role: 'separator' }),
      ),
    );
    const addBtn = h(
      'button',
      {
        class: 'btn btn-small btn-ghost',
        'aria-haspopup': 'menu',
        onclick: (e) => {
          e.stopPropagation();
          menu.hidden = !menu.hidden;
        },
      },
      icon('plus', 16),
      'Этаж',
    );
    this.menu = menu;

    const head = h('div', { class: 'panel-head' }, h('h3', {}, 'Этажи'), h('div', { class: 'menu-wrap' }, addBtn, menu));
    const list = h('ol', { class: 'levels-list', reversed: true });
    [...project.levels].reverse().forEach((l) => {
      const active = l.id === app.state.activeLevelId;
      const walls = project.walls.filter((w) => w.levelId === l.id).length;
      const item = h(
        'li',
        { class: `level-row ${active ? 'active' : ''}` },
        h(
          'button',
          { class: 'level-pick', onclick: () => app.state.setLevel(l.id), 'aria-current': active ? 'true' : null },
          h('span', { class: 'level-name' }, l.name, KIND_BADGE[l.kind] ? h('span', { class: `level-badge level-badge-${l.kind}` }, KIND_BADGE[l.kind]) : null, repeatOf(project, l) > 1 ? h('span', { class: 'level-badge level-badge-repeat' }, `× ${l.repeat}`) : null),
          h(
            'span',
            { class: 'level-meta' },
            `отм. ${fmtElev(levelElevation(project, l.id))} · ${l.kind === 'attic' ? `колено ${fmtLenShort(kneeWall(l))}` : `h ${fmtLenShort(l.height)}`}${walls ? '' : ' · пусто'}`,
          ),
        ),
        walls
          ? h('button', { class: 'icon-btn icon-btn-small', 'data-tip': 'Запрос ИИ по этому этажу', 'aria-label': `Запрос ИИ по этажу ${l.name}`, onclick: () => app.ui.side.ai.ask({ levelId: l.id }) }, icon('spark', 16))
          : null,
        project.levels.length > 1
          ? h('button', { class: 'icon-btn icon-btn-small', 'data-tip': 'Удалить этаж', 'aria-label': `Удалить ${l.name}`, onclick: () => app.commands.removeLevel(l.id) }, icon('trash', 16))
          : null,
      );
      list.append(item);
      if (active && repeatOf(project, l) > 1) list.append(this._storeys(l));
    });
    this.root.append(head, list);
  }
}
