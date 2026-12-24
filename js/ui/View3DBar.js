/**
 * Кнопки поверх 3D-вида: камера, прогулка, разрез по этажу, слои.
 * На телефоне полосы нет — те же действия и переключатели в нижней панели (Toolbar.js → BottomBar).
 */
import { h, icon } from './dom.js';
import { openMenu } from './ContextMenu.js';
import { SPAWN_MODES } from '../model/defaults.js';
import { SunPanel } from './SunPanel.js';

/** Переключатели вида: [настройка, значок, подпись, пояснение]. */
export const VIEW3D_TOGGLES = [
  ['cutaway', 'cut', 'Разрез', 'Скрыть этажи выше активного и его крышу'],
  ['roofs3d', 'roof', 'Крыши', 'Показывать крыши'],
  ['furniture3d', 'sofa', 'Мебель', 'Показывать мебель и объекты участка'],
  ['edges', 'edges', 'Контуры', 'Тонкие линии по рёбрам — вид макета'],
  ['shadows', 'sun', 'Тени', 'Тени от солнца'],
];

/** Действия 3D-вида — общие для полосы над 3D и нижней панели телефона. */
export const VIEW3D_ACTIONS = {
  frame: { icon: 'fit', label: 'Весь дом', tip: 'Показать весь дом (двойной клик — к выделенному)', run: (app) => app.view3d?.frame() },
  top: { icon: 'top', label: 'Сверху', run: (app) => app.view3d?.topView() },
  walk: {
    icon: 'person',
    label: 'Прогулка',
    tip: 'Пройтись манекеном 170 см: появится у входа на участке, можно войти в дом, подняться по лестнице, сесть, открыть двери',
    run: (app) => app.walk(),
  },
  furnish: { icon: 'sofa', label: 'Обставить', tip: 'Поставить мебель прямо в 3D: выберите в каталоге или перетащите в комнату', run: (app) => app.furnish3D() },
  mep: { icon: 'xray', label: 'Рентген', tip: 'Электрика, вода, отопление сквозь стены', run: (app, anchor) => app.ui.mep.menu(anchor), on: (app) => !!app.state.settings.mepView },
  sun: { icon: 'clock', label: 'Солнце', tip: 'Солнце по дате и времени, тени, север', run: (app) => app.ui.view3dBar.sun.toggle(), on: (app) => !!app.state.settings.sunReal },
  ruler: { icon: 'ruler', label: 'Рулетка', tip: 'Измерить расстояние между двумя точками', run: (app) => app.view3d?.ruler.toggle(), on: (app) => !!app.view3d?.ruler.active },
  shot: { icon: 'image', label: 'Снимок', tip: 'Сохранить картинку 3D-вида', run: (app) => app.file.export3DPNG() },
  spawn: { icon: 'pin', label: 'Где появиться', tip: 'Где появиться манекену', run: (app, anchor) => app.ui.view3dBar.spawnMenu(anchor) },
};

export class View3DBar {
  constructor(app, root) {
    this.app = app;
    const btn = (ic, label, fn, tip) => h('button', { class: 'v3-btn', 'data-tip': tip || label, 'aria-label': label, onclick: fn }, icon(ic, 18), h('span', {}, label));
    const act = (id) => {
      const a = VIEW3D_ACTIONS[id];
      return btn(a.icon, a.label, (e) => a.run(app, e.currentTarget), a.tip);
    };
    this.walkBtn = act('walk');
    this.spawnBtn = h(
      'button',
      { class: 'v3-btn v3-more', 'aria-label': 'Где появиться манекену', 'data-tip': 'Где появиться манекену', onclick: (e) => this.spawnMenu(e.currentTarget) },
      icon('chevronDown', 16),
    );
    this.toggles = VIEW3D_TOGGLES.map(([key, ic, label, tip]) => {
      const b = btn(ic, label, () => app.state.setSetting(key, !app.state.settings[key]), tip);
      b.classList.add('toggle');
      b.dataset.key = key;
      return b;
    });
    root.append(
      h(
        'div',
        { class: 'v3-group' },
        act('frame'),
        act('top'),
        h('div', { class: 'v3-split' }, this.walkBtn, this.spawnBtn),
      ),
      h(
        'div',
        { class: 'v3-group' },
        act('furnish'),
        (this.mepBtn = act('mep')),
      ),
      h('div', { class: 'v3-group' }, this.toggles),
      h(
        'div',
        { class: 'v3-group' },
        (this.sunBtn = act('sun')),
        (this.rulerBtn = act('ruler')),
        act('shot'),
      ),
    );
    this.sunBtn.dataset.sunToggle = '1';
    app.bus.on('ruler:changed', ({ active }) => {
      this.rulerBtn.classList.toggle('active', active);
      this.rulerBtn.setAttribute('aria-pressed', String(active));
    });
    this.sun = new SunPanel(app, root.parentElement);
    app.bus.on('settings:changed', () => this.sync());
    app.bus.on('sun:changed', () => this.sunBtn.classList.toggle('active', !!app.state.settings.sunReal));
    app.bus.on('walk:changed', ({ walking }) => {
      document.body.classList.toggle('walking', walking);
      this.walkBtn.classList.toggle('active', walking);
    });
    this.sync();
  }

  /** Выбор точки появления манекена. */
  spawnMenu(anchor) {
    const { app } = this;
    const cur = app.state.settings.walkSpawn || 'entrance';
    const hasPoint = !!app.project.site?.spawn;
    const icons = { entrance: 'home', inside: 'room', point: 'pin' };
    openMenu(app, {
      anchor,
      title: 'Где появиться манекену',
      sheet: app.state.isPhone,
      items: [
        ...SPAWN_MODES.map(([id, label]) => ({
          label: id === 'point' && !hasPoint ? `${label} — не отмечена` : label,
          icon: icons[id],
          active: cur === id,
          onClick: () => {
            if (id === 'point' && !hasPoint) {
              app.toast('На плане нажмите правой кнопкой (на телефоне — долгим нажатием) и выберите «Появляться здесь»', 'info');
              return;
            }
            app.state.setSetting('walkSpawn', id);
            if (app.view3d?.walking) app.view3d.character.respawn();
          },
        })),
        { separator: true },
        { label: 'Начать прогулку', icon: 'person', onClick: () => app.walk() },
      ],
    });
  }

  sync() {
    this.mepBtn.classList.toggle('active', !!this.app.state.settings.mepView);
    for (const b of this.toggles) b.setAttribute('aria-pressed', String(!!this.app.state.settings[b.dataset.key]));
  }
}
