/**
 * Панель действий с выделенным для телефона и планшета:
 * когда панель свойств скрыта, основные действия — под пальцем.
 * Телефон: сверху имя, ИИ и крестик, ниже ряд кнопок во всю ширину; планшет — всё в один ряд.
 * «Двигать» меняет панель на крестовину: точный сдвиг стрелками.
 * На экране с одним 3D панели нет — там своя карточка (view3d/EditCard.js).
 */
import { h, icon, clear } from './dom.js';
import { contextTitle } from '../app/contextActions.js';
import { haptic } from '../app/responsive.js';
import { repeatDelay } from '../editor/touch.js';
import { SITE_LEVEL } from '../model/project.js';

const MOVABLE = new Set(['item', 'stair', 'roof', 'wall', 'zone', 'void']);
/** Шаги крестовины, м. */
const STEPS = [0.01, 0.05, 0.25];
const cm = (m) => `${Math.round(m * 100)} см`;
const MOVE_ICON =
  '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v18M3 12h18M9.5 5.5L12 3l2.5 2.5M9.5 18.5L12 21l2.5-2.5M5.5 9.5L3 12l2.5 2.5M18.5 9.5L21 12l-2.5 2.5"/></svg>';

export class SelectionBar {
  constructor(app, root) {
    this.app = app;
    this.root = root;
    this.pad = false; // вместо действий — крестовина
    this.step = null;
    for (const e of ['selection:changed', 'tool:changed', 'view:changed']) app.bus.on(e, () => this.closePad());
    for (const e of ['layout:changed', 'sheet:changed']) app.bus.on(e, () => this.render());
    app.bus.on('project:changed', ({ reason }) => reason !== 'gesture' && this.render());
    // приложение свернули посреди сдвига — закончить шаг, чтобы он сохранился
    document.addEventListener('visibilitychange', () => document.hidden && app.commands.endNudge());
    this.render();
  }

  get shown() {
    const { state, ui } = this.app;
    return state.compact && state.viewMode !== '3d' && state.selection.length > 0 && !ui.side?.isOpen && state.toolId === 'select';
  }

  render() {
    const { shown, root } = this;
    this._release?.();
    if (!shown && this.pad) return this.closePad();
    root.hidden = !shown;
    root.classList.toggle('moving', this.pad);
    document.body.classList.toggle('has-selection', shown);
    if (shown) {
      clear(root);
      root.append(...(this.pad ? this._pad() : this._actions()));
    }
    // высота панели — чтобы кнопка «весь дом» и уведомления стояли над ней
    if (shown) document.body.style.setProperty('--sel-h', `${root.offsetHeight}px`);
    else document.body.style.removeProperty('--sel-h');
  }

  _actions() {
    const { app } = this;
    const sel = app.state.selection;
    const c = app.commands;
    const btn = (ic, label, fn, cls = '') => h('button', { class: `sel-btn ${cls}`, onclick: fn }, typeof ic === 'string' ? icon(ic, 20) : ic, h('span', {}, label));
    const one = sel.length === 1 ? sel[0] : null;
    const row = [btn('panel', 'Свойства', () => app.ui.side.open('properties'), 'primary')];
    if (one?.kind === 'opening') {
      row.push(btn('flip', 'Сторона', () => c.flipOpening(false)), btn('flip', 'Петли', () => c.flipOpening(true)));
    } else if (one?.kind === 'room') {
      row.push(btn('wall', 'Пополам', () => c.splitRoom(one.id)));
    } else if (one?.kind !== 'site') {
      if (sel.some((s) => MOVABLE.has(s.kind))) row.push(btn(h('span', { class: 'icon', 'aria-hidden': 'true', html: MOVE_ICON }), 'Двигать', () => this.openPad()));
      row.push(btn('copy', 'Копия', () => c.duplicate()), btn('rotate', '90°', () => c.rotateSelection(90)));
    }
    if (one?.kind !== 'site') row.push(btn('trash', 'Удалить', () => c.deleteSelection(), 'danger'));
    return [
      h(
        'div',
        { class: 'sel-head' },
        h('span', { class: 'sel-name' }, one ? contextTitle(app, one) : `Выделено: ${sel.length}`),
        // запрос ИИ по выделенному: помощник изменит только его
        btn('spark', 'ИИ', () => app.ui.side.ai.ask(one?.kind === 'site' ? { levelId: SITE_LEVEL } : app.ui.side.ai.currentTarget()), 'sel-ai'),
        h('button', { class: 'sel-btn sel-close', 'aria-label': 'Снять выделение', onclick: () => app.state.clearSelection() }, icon('close', 20), h('span', {}, 'Снять')),
      ),
      h('div', { class: 'sel-row' }, row),
    ];
  }

  // ── Крестовина ─────────────────────────────────────────────────────────

  openPad() {
    this.pad = true;
    // начинаем с шага привязки из настроек; его же добавляем к ряду, если там другой
    const grid = this.app.editor.gridStep;
    this.steps = [...new Set([...STEPS, grid])].sort((a, b) => a - b);
    this.step ??= grid;
    this.render();
    this.app.editor.revealSelection(60);
  }

  closePad() {
    this.pad = false;
    this.app.commands.endNudge();
    this.render();
  }

  _pad() {
    const { app } = this;
    const one = app.state.selection.length === 1 ? app.state.selection[0] : null;
    this.shift = h('div', { class: 'pad-shift', 'aria-live': 'polite' }, h('span', { class: 'muted' }, 'Нажатие — на шаг, удержание — быстрее'));
    const stepText = h('strong', {}, cm(this.step));
    const step = h(
      'button',
      {
        class: 'pad-step',
        'aria-label': 'Шаг сдвига: 1, 5 или 25 см',
        onclick: () => {
          this.step = this.steps[(this.steps.indexOf(this.step) + 1) % this.steps.length];
          stepText.textContent = cm(this.step);
        },
      },
      h('span', {}, 'шаг'),
      stepText,
    );
    return [
      h(
        'div',
        { class: 'pad-info' },
        h('span', { class: 'sel-name' }, one ? contextTitle(app, one) : `Выделено: ${app.state.selection.length}`),
        this.shift,
        h('button', { class: 'btn btn-primary pad-done', onclick: () => this.closePad() }, icon('check', 18), 'Готово'),
      ),
      h(
        'div',
        { class: 'pad-cross' },
        this._arrow('up', 'Вверх', 0, -1),
        this._arrow('left', 'Влево', -1, 0),
        step,
        this._arrow('right', 'Вправо', 1, 0),
        this._arrow('down', 'Вниз', 0, 1),
      ),
    ];
  }

  /** Стрелка: нажатие — один шаг, удержание — повтор, всё чаще. */
  _arrow(dir, label, kx, ky) {
    const move = () => {
      const d = this.app.commands.nudgeSeries(kx * this.step, ky * this.step);
      if (!d) return;
      const part = (v, minus, plus) => (v ? h('b', {}, `${v < 0 ? minus : plus} ${cm(Math.abs(v))}`) : null);
      this.shift.replaceChildren(...[part(d.dx, '←', '→'), part(d.dy, '↑', '↓')].filter(Boolean));
      if (!d.dx && !d.dy) this.shift.append(h('span', { class: 'muted' }, 'на прежнем месте'));
    };
    let timer = 0;
    const stop = () => {
      if (!timer) return;
      clearTimeout(timer);
      timer = 0;
      this.app.editor.revealSelection(250); // уехал под панель — сдвинуть план следом
    };
    const again = (n) => {
      timer = setTimeout(() => {
        move();
        again(n + 1);
      }, repeatDelay(n));
    };
    return h(
      'button',
      {
        class: `pad-arrow ${dir}`,
        'aria-label': label,
        onpointerdown: (e) => {
          if (e.button) return;
          e.currentTarget.setPointerCapture?.(e.pointerId);
          this._release?.();
          this._release = stop;
          haptic(6);
          move();
          again(0);
        },
        onpointerup: stop,
        onpointercancel: stop,
        onlostpointercapture: stop,
        oncontextmenu: (e) => e.preventDefault(),
        // с клавиатуры: у click без указателя detail = 0
        onclick: (e) => e.detail === 0 && move(),
      },
      icon('send', 22),
    );
  }
}
