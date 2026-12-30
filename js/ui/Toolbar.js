/**
 * Инструменты: вертикальная панель слева (ПК, планшет)
 * и нижняя панель телефона: на плане — группы инструментов, в 3D — действия и вид.
 */
import { h, icon, clear } from './dom.js';
import { onBack, onTapAway } from './dismiss.js';
import { VIEW3D_ACTIONS, VIEW3D_TOGGLES } from './View3DBar.js';

/** Описание инструментов — общее для панелей, палитры команд и справки. */
export const TOOL_META = {
  select: { icon: 'select', label: 'Выбор', key: 'V', desc: 'Выбрать и двигать' },
  wall: { icon: 'wall', label: 'Стена', key: 'W', desc: 'Цепочкой по точкам' },
  box: { icon: 'box', label: 'Коробка', key: 'B', desc: '4 стены и пол, 1–3 этажа' },
  outline: { icon: 'outline', label: 'Контур', key: 'C', desc: 'Форма точками, дуги, двор' },
  room: { icon: 'room', label: 'Комната', key: 'P', desc: 'Пол и площадь' },
  void: { icon: 'void', label: 'Атриум', key: 'H', desc: 'Проём в полу, второй свет' },
  door: { icon: 'door', label: 'Дверь', key: 'D', desc: 'В любую стену' },
  window: { icon: 'window', label: 'Окно', key: 'O', desc: 'С подоконником' },
  arch: { icon: 'arch', label: 'Проём', key: 'A', desc: 'Без двери' },
  item: { icon: 'item', label: 'Мебель', key: 'F', desc: 'Каталог предметов' },
  stair: { icon: 'stair', label: 'Лестница', key: 'L', desc: 'На этаж выше' },
  roof: { icon: 'roof', label: 'Крыша', key: 'K', desc: '4 типа' },
  site: { icon: 'site', label: 'Участок', key: 'U', desc: 'Граница и размер' },
  zone: { icon: 'zone', label: 'Ландшафт', key: 'G', desc: 'Газон, дорожки, вода' },
  measure: { icon: 'measure', label: 'Рулетка', key: 'M', desc: 'Измерить расстояние' },
};

const RAIL_GROUPS = [['select'], ['wall', 'box', 'outline', 'room', 'void'], ['door', 'window', 'arch'], ['stair', 'roof', 'item'], ['site', 'zone'], ['measure']];

function activateTool(app, id) {
  if (id === 'item') {
    app.ui.side.open('catalog');
    // пальцем сначала выбирают карточку — инструмент включит она (CatalogPanel): пока ничего не выбрано,
    // касание плана не должно ставить случайный предмет
    if (app.state.compact && app.state.coarse) return app.editor.setTool('select');
  }
  app.editor.setTool(id);
  if (app.state.viewMode === '3d') app.setViewMode(app.state.isPhone ? 'plan' : 'split');
}

export class Toolbar {
  constructor(app, root) {
    this.app = app;
    this.buttons = new Map();
    for (const group of RAIL_GROUPS) {
      const g = h('div', { class: 'rail-group' });
      for (const id of group) {
        const m = TOOL_META[id];
        const b = h(
          'button',
          {
            class: 'rail-btn',
            'data-tip': `${m.label} · ${m.key}`,
            'data-tip-side': 'right',
            'aria-label': m.label,
            'aria-pressed': 'false',
            onclick: () => activateTool(app, id),
          },
          icon(m.icon, 22),
          h('span', { class: 'rail-label' }, m.label),
        );
        this.buttons.set(id, b);
        g.append(b);
      }
      root.append(g);
    }
    app.bus.on('tool:changed', () => this.sync());
    this.sync();
  }

  sync() {
    for (const [id, b] of this.buttons) {
      const active = id === this.app.state.toolId;
      b.classList.toggle('active', active);
      b.setAttribute('aria-pressed', String(active));
    }
  }
}

/** Нижняя панель телефона на плане: группы инструментов с лотком выбора. */
const BOTTOM_GROUPS = [
  { id: 'select', label: 'Выбор', tools: ['select'] },
  { id: 'walls', label: 'Стены', tools: ['wall', 'box', 'outline', 'room', 'void'] },
  { id: 'openings', label: 'Проёмы', tools: ['door', 'window', 'arch'] },
  { id: 'objects', label: 'Объекты', tools: ['item', 'stair', 'roof'] },
  { id: 'site', label: 'Участок', tools: ['site', 'zone', 'measure'] },
];

/** …и в 3D: рисовать там нечем, зато нужны камера, прогулка и мебель; остальное — в лотке «Вид». */
const BOTTOM_3D = [
  { id: 'frame', ...VIEW3D_ACTIONS.frame },
  { id: 'walk', ...VIEW3D_ACTIONS.walk },
  { id: 'furnish', ...VIEW3D_ACTIONS.furnish, label: 'Мебель' },
  { id: 'view', icon: 'eye', label: 'Вид', tray: true },
];
const TRAY_3D = ['top', 'mep', 'sun', 'ruler', 'shot', 'spawn'];

/** Что закрывает открытый лоток: он про то, что сейчас на экране. */
const TRAY_CLOSERS = ['view:changed', 'selection:changed', 'sheet:changed', 'walk:changed', 'layout:changed', 'tool:changed'];

export class BottomBar {
  constructor(app, root) {
    this.app = app;
    this.root = root;
    this.last = Object.fromEntries(BOTTOM_GROUPS.map((g) => [g.id, g.tools[0]]));
    this.panelBtn = this._button({ label: 'Панель', aria: 'Панель: свойства, каталог, этажи', icon: 'panel' }, () => app.ui.side.toggle());
    this._build();
    for (const e of TRAY_CLOSERS) app.bus.on(e, () => this._closeTray());
    app.bus.on('view:changed', () => this._build());
    app.bus.on('tool:changed', () => this.sync());
    app.bus.on('sheet:changed', () => this.sync());
  }

  _button({ label, aria = label, icon: ic, group = false }, onclick) {
    return h(
      'button',
      { class: `bb-btn ${group ? 'has-group' : ''}`, 'aria-label': aria, 'aria-haspopup': group ? 'menu' : null, onclick },
      h('span', { class: 'bb-icon' }, ic ? icon(ic, 22) : null),
      h('span', { class: 'bb-label' }, label),
    );
  }

  /** Кнопки по режиму: на плане — инструменты, в 3D — действия. */
  _build() {
    const { app } = this;
    this.is3D = app.state.viewMode === '3d';
    this.buttons = new Map(
      this.is3D
        ? BOTTOM_3D.map((a) => [a.id, this._button({ ...a, group: a.tray }, () => (a.tray ? this._toggleTray(a.id, a.label, () => this._viewTiles()) : a.run(app)))])
        : BOTTOM_GROUPS.map((g) => [g.id, this._button({ label: g.label, group: g.tools.length > 1 }, () => this._tap(g))]),
    );
    this.root.setAttribute('aria-label', this.is3D ? 'Действия в 3D' : 'Инструменты');
    this.root.replaceChildren(...this.buttons.values(), this.panelBtn);
    this.sync();
  }

  _tap(g) {
    if (g.tools.length > 1) return this._toggleTray(g.id, g.label, () => this._toolTiles(g));
    this._closeTray();
    activateTool(this.app, g.tools[0]);
  }

  /** Плитки инструментов группы. */
  _toolTiles(g) {
    const { app } = this;
    const tile = (id) => {
      const m = TOOL_META[id];
      return h(
        'button',
        {
          class: `tray-btn ${app.state.toolId === id ? 'active' : ''}`,
          role: 'menuitem',
          onclick: () => {
            this.last[g.id] = id;
            this._closeTray();
            activateTool(app, id);
          },
        },
        icon(m.icon, 26),
        h('span', {}, m.label),
        h('span', { class: 'tray-desc' }, m.desc),
      );
    };
    return [h('p', { class: 'tray-title' }, g.label), h('div', { class: 'tray-grid' }, g.tools.map(tile))];
  }

  /** Лоток «Вид» в 3D: переключатели (лоток остаётся открытым — видно, что меняется) и действия. */
  _viewTiles() {
    const { app } = this;
    const toggle = ([key, ic, label, tip]) => {
      const state = h('span', { class: 'tray-state' });
      const b = h('button', { class: 'tray-btn tray-switch', role: 'menuitemcheckbox', title: tip, onclick: () => (app.state.setSetting(key, !app.state.settings[key]), sync()) }, icon(ic, 24), h('span', {}, label), state);
      const sync = () => {
        const on = !!app.state.settings[key];
        b.classList.toggle('active', on);
        b.setAttribute('aria-checked', String(on));
        state.textContent = on ? 'вкл.' : 'выкл.';
      };
      sync();
      return b;
    };
    const action = (id) => {
      const a = VIEW3D_ACTIONS[id];
      const run = () => {
        this._closeTray();
        a.run(app);
      };
      return h('button', { class: `tray-btn ${a.on?.(app) ? 'active' : ''}`, role: 'menuitem', onclick: run }, icon(a.icon, 24), h('span', {}, a.label));
    };
    return [
      h('p', { class: 'tray-title' }, 'Показывать'),
      h('div', { class: 'tray-grid tray-grid-5' }, VIEW3D_TOGGLES.map(toggle)),
      h('p', { class: 'tray-title' }, 'Действия'),
      h('div', { class: 'tray-grid tray-grid-short' }, TRAY_3D.map(action)),
    ];
  }

  _toggleTray(id, label, content) {
    if (this.tray?.id === id) return this._closeTray();
    this._closeTray();
    const close = () => this._closeTray();
    const overlay = h('div', { class: 'tray-overlay' });
    onTapAway(overlay, close);
    const tray = h('div', { class: 'tool-tray', role: 'menu', 'aria-label': label }, content());
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      close();
    };
    document.addEventListener('keydown', onKey, true);
    // поворот маленького телефона раскладку не меняет — следим за шириной сами
    const width = window.innerWidth;
    const onResize = () => window.innerWidth !== width && close();
    window.addEventListener('resize', onResize);
    document.getElementById('popover-root').append(overlay, tray);
    const forget = onBack(this.app, close);
    this.tray = {
      id,
      close: () => {
        overlay.remove();
        tray.remove();
        forget();
        document.removeEventListener('keydown', onKey, true);
        window.removeEventListener('resize', onResize);
      },
    };
    this.buttons.get(id)?.classList.add('open');
    tray.querySelector('button')?.focus({ preventScroll: true });
  }

  _closeTray() {
    const { tray } = this;
    if (!tray) return;
    this.tray = null;
    this.buttons.get(tray.id)?.classList.remove('open');
    tray.close();
  }

  sync() {
    this.panelBtn.classList.toggle('active', document.body.classList.contains('sheet-open'));
    if (this.is3D) return;
    const toolId = this.app.state.toolId;
    for (const g of BOTTOM_GROUPS) {
      const b = this.buttons.get(g.id);
      const inGroup = g.tools.includes(toolId);
      if (inGroup) this.last[g.id] = toolId;
      const holder = b.querySelector('.bb-icon');
      clear(holder);
      holder.append(icon(TOOL_META[inGroup ? toolId : this.last[g.id]].icon, 22));
      b.classList.toggle('active', inGroup);
      b.querySelector('.bb-label').textContent = inGroup && g.tools.length > 1 ? TOOL_META[toolId].label : g.label;
    }
  }
}
