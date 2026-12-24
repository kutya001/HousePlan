/**
 * Панель «Свойства / Каталог / Этажи».
 *  ПК — всегда справа; планшет — выезжает справа поверх плана;
 *  телефон — шторка снизу в двух высотах (половина и весь экран): её тянут за шапку,
 *  смахивание вниз закрывает, вверх — раскрывает; под клавиатурой активное поле остаётся на виду.
 */
import { h, icon } from './dom.js';
import { onBack } from './dismiss.js';
import { LevelsPanel } from './LevelsPanel.js';
import { PropertiesPanel } from './PropertiesPanel.js';
import { CatalogPanel } from './CatalogPanel.js';
import { ChecksPanel } from './ChecksPanel.js';
import { AiPanel } from './AiPanel.js';

// значки видны на телефоне: там вкладка — значок и подпись под ним
const TABS = [
  ['properties', 'Свойства', 'settings'],
  ['catalog', 'Каталог', 'sofa'],
  ['checks', 'Проверка', 'shield'],
  ['ai', 'ИИ', 'spark'],
  ['levels', 'Этажи', 'layers'],
];

/** Шторка телефона: сдвиг, после которого палец «тянет», а не нажимает вкладку, и сдвиги для смены высоты, px. */
const DRAG = { start: 8, step: 48, flick: 0.45 };
/** Поля, для которых телефон показывает клавиатуру. */
const TYPING = 'textarea, input:not([type=checkbox]):not([type=color]):not([type=range]):not([type=file])';

export class SidePanel {
  constructor(app, root) {
    this.app = app;
    this.root = root;
    this.tab = 'properties';
    const levels = h('section', { class: 'side-levels', id: 'tab-levels', role: 'tabpanel' });
    const tabs = h('div', { class: 'side-tabs', role: 'tablist' });
    const props = h('section', { class: 'side-body', role: 'tabpanel', id: 'tab-properties' });
    const catalog = h('section', { class: 'side-body', role: 'tabpanel', id: 'tab-catalog', hidden: true });
    const checks = h('section', { class: 'side-body', role: 'tabpanel', id: 'tab-checks', hidden: true });
    const ai = h('section', { class: 'side-body', role: 'tabpanel', id: 'tab-ai', hidden: true });
    this.panels = { properties: props, catalog, checks, ai };
    this.tabBtns = {};
    for (const [id, label, ic] of TABS) {
      const b = h(
        'button',
        { class: 'side-tab', role: 'tab', dataset: { tab: id }, 'aria-controls': `tab-${id}`, onclick: () => this.showTab(id) },
        id === 'ai' ? icon(ic, 15) : h('span', { class: 'tab-icon' }, icon(ic, 20)),
        label,
        id === 'checks' ? (this.badge = h('span', { class: 'tab-badge', hidden: true })) : null,
      );
      this.tabBtns[id] = b;
      tabs.append(b);
    }
    this.head = h(
      'div',
      { class: 'sheet-head' },
      h('span', { class: 'sheet-handle', 'aria-hidden': 'true' }),
      tabs,
      h('button', { class: 'icon-btn sheet-close', 'aria-label': 'Закрыть панель', onclick: () => this.close() }, icon('close')),
    );
    root.append(levels, this.head, props, catalog, checks, ai);
    // затемнение под выезжающей панелью (планшет)
    this.backdrop = h('div', { class: 'side-backdrop', onclick: () => this.close() });
    document.body.append(this.backdrop);

    this.levels = new LevelsPanel(app, levels);
    this.properties = new PropertiesPanel(app, props);
    this.catalog = new CatalogPanel(app, catalog);
    this.checks = new ChecksPanel(app, checks);
    this.ai = new AiPanel(app, ai);
    this.showTab('properties');
    app.bus.on('checks:changed', ({ issues }) => {
      const e = issues.filter((i) => i.level === 'error').length;
      this.badge.hidden = !issues.length;
      this.badge.textContent = String(issues.length);
      this.badge.classList.toggle('warn', !e);
      this.tabBtns.checks.setAttribute('aria-label', issues.length ? `Проверка: ${app.checks.summary}` : 'Проверка: ошибок нет');
    });
    app.bus.on('selection:changed', ({ selection }) => {
      if (selection.length && app.state.toolId !== 'item' && !app.keepCatalog && this.tab === 'catalog') this.showTab('properties');
    });
    app.bus.on('layout:changed', () => this.close());
    // пошли гулять — шторка не должна закрывать экран
    app.bus.on('walk:changed', ({ walking }) => walking && app.state.compact && this.isOpen && this.close());
    this._bindDrag();
    this._bindKeyboard();
  }

  get isOpen() {
    const st = this.app.state;
    // на компьютере панель на экране, пока пользователь её не скрыл
    if (st.layout === 'desktop') return !this.app.layout?.sideHidden;
    return document.body.classList.contains(st.isPhone ? 'sheet-open' : 'side-open');
  }

  showTab(id) {
    if (id === 'levels' && !this.app.state.isPhone) id = 'properties';
    this.tab = id;
    this.root.dataset.tab = id;
    for (const [k, el] of Object.entries(this.panels)) el.hidden = k !== id;
    for (const [k, b] of Object.entries(this.tabBtns)) {
      b.classList.toggle('active', k === id);
      b.setAttribute('aria-selected', String(k === id));
    }
  }

  /** Открыть панель на вкладке. size — для шторки телефона: 'half' | 'full'. */
  open(tab = this.tab, size = 'half') {
    const state = this.app.state;
    // скрытая на компьютере панель показывается, когда её зовут (ИИ, проверка, свойства)
    if (state.layout === 'desktop' && this.app.layout?.sideHidden) this.app.layout.setSideHidden(false);
    if (tab === 'levels' && !state.isPhone) {
      this.showTab('properties');
      if (state.compact) document.body.classList.add('side-open');
      this.root.querySelector('.side-levels')?.scrollIntoView({ block: 'nearest' });
      this._emit();
      return;
    }
    this.showTab(tab);
    if (state.isPhone) {
      document.body.classList.add('sheet-open');
      document.body.classList.toggle('sheet-full', size === 'full');
      this.root.style.removeProperty('--sheet-h');
    } else if (state.compact) document.body.classList.add('side-open');
    this._forget ||= onBack(this.app, () => this.close());
    this._emit();
  }

  close() {
    if (this.app.state.isPhone && this.root.contains(document.activeElement)) document.activeElement.blur(); // убрать клавиатуру
    document.body.classList.remove('sheet-open', 'sheet-full', 'side-open');
    this.root.style.removeProperty('--sheet-h');
    this._forget?.();
    this._forget = null;
    this._emit();
  }

  toggle(tab) {
    if (this.app.state.layout === 'desktop' && this.app.layout) {
      if (this.isOpen && (!tab || tab === this.tab)) this.app.layout.toggleSide();
      else this.open(tab || this.tab);
      return;
    }
    if (this.isOpen && (!tab || tab === this.tab)) this.close();
    else this.open(tab || this.tab);
  }

  _emit() {
    this.app.bus.emit('sheet:changed', { open: this.isOpen });
  }

  /**
   * Перетаскивание шторки за шапку (телефон) — и за вкладки тоже: пока палец не сдвинулся, это нажатие.
   * Содержимое шторку не тянет — оно прокручивается.
   */
  _bindDrag() {
    const { head, root } = this;
    const body = document.body;
    let drag = null;
    head.addEventListener('pointerdown', (e) => {
      if (!this.app.state.isPhone || e.target.closest('.sheet-close')) return;
      drag = { y: e.clientY, t: e.timeStamp, h: root.getBoundingClientRect().height, full: body.classList.contains('sheet-full'), tab: !!e.target.closest('button'), moved: false };
    });
    head.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const dy = e.clientY - drag.y;
      if (!drag.moved) {
        if (Math.abs(dy) < DRAG.start) return;
        drag.moved = true;
        // дальше палец ведёт шапка: вкладка под ним не нажмётся
        head.setPointerCapture(e.pointerId);
        root.classList.add('dragging');
        body.classList.remove('sheet-full');
      }
      root.style.setProperty('--sheet-h', `${Math.max(60, Math.min(window.innerHeight, drag.h - dy))}px`);
    });
    const end = (e) => {
      if (!drag) return;
      const d = drag;
      drag = null;
      root.classList.remove('dragging');
      if (!d.moved) {
        // касание ручки: половина ↔ весь экран
        if (!d.tab && e.type === 'pointerup') this.open(this.tab, d.full ? 'half' : 'full');
        return;
      }
      const dy = e.clientY - d.y;
      const fast = Math.abs(dy) / Math.max(1, e.timeStamp - d.t) > DRAG.flick;
      if (dy < -DRAG.step || (fast && dy < 0)) this.open(this.tab, 'full');
      // со всего экрана — сначала до половины, дальним движением — сразу закрыть
      else if (dy > d.h * (d.full ? 0.55 : 0.3) || (fast && dy > 0 && !d.full)) this.close();
      else this.open(this.tab, d.full && dy < DRAG.step ? 'full' : 'half');
    };
    head.addEventListener('pointerup', end);
    head.addEventListener('pointercancel', end);
    // без этого браузер считает движение своим жестом и глотает первое касание после него
    head.addEventListener('touchmove', (e) => drag?.moved && e.preventDefault(), { passive: false });
  }

  /** Клавиатура открыта: шторка встаёт над ней (поверх нижней панели), активное поле — на виду. */
  _bindKeyboard() {
    const { root } = this;
    const vv = window.visualViewport;
    const sync = () => {
      const el = document.activeElement;
      const typing = this.app.state.isPhone && document.body.classList.contains('sheet-open') && root.contains(el) && el.matches(TYPING);
      document.body.classList.toggle('sheet-typing', typing);
      // iPhone накрывает страницу клавиатурой, не меняя её высоту, — поднимаем шторку сами
      root.style.setProperty('--keyboard', `${typing && vv ? Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)) : 0}px`);
      if (typing) requestAnimationFrame(() => el.scrollIntoView({ block: el.matches('.form input') ? 'center' : 'nearest' }));
    };
    root.addEventListener('focusin', sync);
    root.addEventListener('focusout', () => setTimeout(sync, 0));
    vv?.addEventListener('resize', sync);
  }
}
