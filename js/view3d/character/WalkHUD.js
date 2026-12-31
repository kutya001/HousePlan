/**
 * Интерфейс прогулки поверх 3D: выход, камера, подсказка действия рядом (дверь, диван, кровать);
 * на сенсорных экранах — джойстик и кнопки. Панель «Вид» убирает то, что мешает: кнопки и
 * подсказки с экрана, мебель, двери и верхние этажи — из дома. «Скрыть кнопки» — пустой экран:
 * остаётся только глазок в углу, который всё возвращает.
 */
import { h, icon, clear } from '../../ui/dom.js';

const R = 50; // ход джойстика, px

export class WalkHUD {
  /**
   * @param host — контейнер панели 3D
   * @param opts.handlers { exit, toggleCamera, action, jump, fly, lift(−1 | 0 | 1), sit, lie, run(on), move(x, y), respawn, lock, catalog, clean(on) }
   * @param opts.ui() → { joystick, buttons, hints } — что оставить на экране (из настроек)
   * @param opts.panel() → разделы панели «Вид»: [{ title, items: [{ id, label, icon, on?, run }] }]
   */
  constructor(host, { touch, handlers, ui, panel, city = false }) {
    this.touch = touch;
    this.city = city; // в городе предметы не ставят и не двигают
    this.handlers = handlers;
    this.ui = ui;
    this.panelItems = panel;
    this.clean = false;
    const hd = handlers;
    const btn = (cls, ic, label, tip, fn) => h('button', { class: `btn walk-btn ${cls}`, onclick: fn, 'aria-label': tip, 'data-tip': tip }, icon(ic, 18), h('span', {}, label));
    const exit = btn('walk-exit', 'close', 'Выйти', 'Выйти из прогулки (Esc)', () => hd.exit());
    this.camBtn = btn('walk-cam', 'eye', 'Из глаз', 'Вид из глаз / со спины (V)', () => hd.toggleCamera());
    const add = city ? null : btn('walk-add', 'sofa', 'Предмет', 'Поставить предмет из каталога (B)', () => hd.catalog());
    this.flyBtn = btn('walk-fly', 'fly', 'Полёт', 'Летать сквозь стены / ходить (Enter)', () => hd.fly());
    this.flyBtn.setAttribute('aria-pressed', 'false');
    this.lockBtn = touch ? null : btn('walk-lock', 'mouse', 'Мышь', 'Захват мыши: смотреть без зажатой кнопки (M)', () => hd.lock());
    this.viewBtn = btn('walk-view', 'settings', 'Вид', 'Убрать, что мешает: кнопки, мебель, двери', () => this.togglePanel());
    this.viewBtn.append((this.badge = h('i', { class: 'walk-badge', hidden: true })));
    const hide = btn('walk-hide', 'eyeOff', 'Скрыть', 'Скрыть все кнопки (H)', () => this.setClean(true));
    this.status = h('div', { class: 'walk-status' });
    this.prompt = h('button', { class: 'walk-prompt', hidden: true, onclick: () => hd.action() });
    this.panel = h('section', { class: 'walk-panel', hidden: true, 'aria-label': 'Что показывать в прогулке' });
    this.restore = h('button', { class: 'walk-restore', hidden: true, 'aria-label': 'Вернуть кнопки (H)', 'data-tip': 'Вернуть кнопки (H)', onclick: () => this.setClean(false) }, icon('eye', 20));
    this.hint = h('div', { class: 'walk-hint', hidden: true });
    const children = [h('div', { class: 'walk-top' }, h('div', { class: 'walk-left' }, touch ? exit : null, this.status), h('div', { class: 'walk-top-btns' }, add, this.flyBtn, this.lockBtn, this.camBtn, this.viewBtn, hide, touch ? null : exit)), this.prompt, this.hint];
    if (touch) children.push(...this._touchControls());
    else children.push(...this._desktopHelp());
    children.push(this.panel, this.restore);
    this.el = h('div', { class: `walk-overlay ${touch ? 'touch' : ''}` }, children);
    host.append(this.el);
    this.sync();
  }

  _touchControls() {
    const hd = this.handlers;
    const ab = (name, ic, label, fn, cls = '') => h('button', { class: `walk-act ${cls}`, 'data-act': name, 'aria-label': label, onpointerdown: (e) => (e.stopPropagation(), fn()) }, icon(ic, 22), h('span', {}, label));
    this.runBtn = ab('run', 'run', 'Бег', () => {
      this.running = !this.running;
      this.runBtn.classList.toggle('active', this.running);
      hd.run(this.running);
    });
    this.useBtn = ab('use', 'hand', 'Действие', () => hd.action(), 'primary');
    // в полёте держат: выше и ниже
    const lift = (name, ic, label, v) => {
      const b = ab(name, ic, label, () => hd.lift(v));
      for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(ev, () => hd.lift(0));
      return b;
    };
    this.actions = h('div', { class: 'walk-actions' }, this.useBtn, this.runBtn, ab('jump', 'jump', 'Прыжок', () => hd.jump()), lift('up', 'chevronUp', 'Выше', 1), lift('down', 'chevronDown', 'Ниже', -1));
    // кружок под пальцем, когда джойстик убран с экрана
    this.float = h('div', { class: 'joystick-float', hidden: true, 'aria-hidden': 'true' }, h('div', { class: 'joystick-knob' }));
    this.pad = this._joystick();
    return [this.pad, this.float, this.actions];
  }

  /** Подсказка по клавишам: через 12 секунд сворачивается в значок, наведение — раскрывает. */
  _desktopHelp() {
    const keys = [
      ['W A S D', 'идти'],
      ['W W', 'два раза — бег, в полёте быстрее'],
      ['Enter', 'взлететь / на ноги'],
      ['Пробел', 'прыжок / залезть; в полёте — выше'],
      ['Shift', 'бег; в полёте — ниже'],
      ['E', 'дверь, окно, лифт, сесть, лечь'],
      ['C', 'сесть'],
      ['Z', 'лечь'],
      ['V', 'вид из глаз'],
      ['R', 'в точку появления'],
      ['M', 'захват мыши'],
      ['клик', this.city ? 'выбрать здание' : 'выбрать предмет'],
      !this.city && ['G', 'взять выбранное'],
      !this.city && ['B', 'каталог'],
      ['H', 'скрыть кнопки'],
      ['колесо', 'ближе / дальше'],
      ['Esc', 'курсор, ещё раз — выйти'],
    ];
    this.keysEl = h('div', { class: 'walk-keys', title: 'Управление' }, ...keys.filter(Boolean).map(([k, t]) => h('span', { class: 'walk-key' }, h('kbd', {}, k), t)));
    this.cross = h('div', { class: 'walk-cross', hidden: true, 'aria-hidden': 'true' });
    this._keysTimer = setTimeout(() => this.keysEl.classList.add('collapsed'), 12000);
    return [this.keysEl, this.cross];
  }

  _joystick() {
    const pad = h('div', { class: 'joystick', 'aria-label': 'Джойстик: идти' });
    const knob = h('div', { class: 'joystick-knob' });
    pad.append(knob);
    let active = null;
    const update = (e) => {
      const r = pad.getBoundingClientRect();
      const p = this._stick(e.clientX - (r.left + r.width / 2), e.clientY - (r.top + r.height / 2));
      knob.style.transform = `translate(${p.x}px, ${p.y}px)`;
    };
    pad.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      active = e.pointerId;
      pad.setPointerCapture(e.pointerId);
      update(e);
    });
    pad.addEventListener('pointermove', (e) => e.pointerId === active && update(e));
    const end = (e) => {
      if (e.pointerId !== active) return;
      active = null;
      knob.style.transform = '';
      this.handlers.move(0, 0);
    };
    pad.addEventListener('pointerup', end);
    pad.addEventListener('pointercancel', end);
    return pad;
  }

  /** Отклонение пальца от центра, px → ход манекена. */
  _stick(dx, dy) {
    const k = Math.min(1, R / (Math.hypot(dx, dy) || 1));
    this.handlers.move((dx * k) / R, (-dy * k) / R);
    return { x: dx * k, y: dy * k };
  }

  /** Джойстика на экране нет: идти можно, ведя пальцем в левой части экрана. */
  get floating() {
    return this.touch && (this.clean || !this.ui().joystick);
  }

  /** Кружок под пальцем: (x, y) — где начали, (dx, dy) — куда увели; без аргументов — убрать. */
  moveFloat(x, y, dx, dy) {
    if (!this.float) return;
    if (x == null) {
      this.float.hidden = true;
      this.handlers.move(0, 0);
      return;
    }
    const r = this.el.getBoundingClientRect();
    this.float.hidden = false;
    this.float.style.left = `${x - r.left}px`;
    this.float.style.top = `${y - r.top}px`;
    const p = this._stick(dx, dy);
    this.float.firstChild.style.transform = `translate(${p.x}px, ${p.y}px)`;
  }

  // ── Что на экране ──

  /** Пустой экран: всё скрыто, кроме глазка в углу. */
  setClean(on) {
    if (this.clean === on) return;
    this.clean = on;
    this.togglePanel(false);
    this.sync();
    this.handlers.clean(on);
    // на компьютере фокус на спрятанной кнопке ловил бы пробел
    document.activeElement?.blur?.();
  }

  togglePanel(on = this.panel.hidden) {
    this.panel.hidden = !on;
    this.viewBtn.classList.toggle('active', on);
    this.viewBtn.setAttribute('aria-expanded', String(on));
    if (on) {
      this.tip('');
      this.renderPanel();
    }
    this.handlers.panel?.(on);
  }

  renderPanel() {
    if (this.panel.hidden) return;
    const top = this.panel.scrollTop;
    clear(this.panel);
    this.panel.append(h('div', { class: 'walk-panel-head' }, h('strong', {}, 'Что показывать'), h('button', { class: 'icon-btn', 'aria-label': 'Закрыть', onclick: () => this.togglePanel(false) }, icon('close', 18))));
    for (const s of this.panelItems()) {
      const tiles = s.items.filter(Boolean).map((it) => {
        const toggle = it.on !== undefined;
        return h(
          'button',
          {
            class: `walk-tile ${it.on ? 'on' : ''} ${toggle ? '' : 'plain'}`,
            dataset: { id: it.id },
            'aria-pressed': toggle ? String(!!it.on) : null,
            onclick: () => {
              it.run();
              if (toggle || it.stay) this.renderPanel();
              else this.togglePanel(false);
            },
          },
          icon(it.icon, 20),
          h('span', {}, it.label),
        );
      });
      if (tiles.length) this.panel.append(h('h3', {}, s.title), h('div', { class: 'walk-tiles' }, tiles));
    }
    this.panel.scrollTop = top;
  }

  /** Кнопки лифта: этажи снизу вверх, текущий отмечен. */
  openFloors(labels, here, pick) {
    this.closeFloors();
    const go = (i) => {
      this.closeFloors();
      pick(i);
    };
    this.floors = h(
      'section',
      { class: 'walk-floors', role: 'dialog', 'aria-label': 'Этажи' },
      h('div', { class: 'walk-panel-head' }, h('strong', {}, 'Какой этаж?'), h('button', { class: 'icon-btn', 'aria-label': 'Закрыть', onclick: () => this.closeFloors() }, icon('close', 18))),
      h('div', { class: 'walk-floor-keys' }, labels.map((t, i) => h('button', { class: `walk-floor ${i === here ? 'on' : ''}`, 'aria-current': i === here ? 'true' : null, onclick: () => go(i) }, t))),
    );
    this.el.append(this.floors);
    this.floors.querySelector('.on')?.scrollIntoView?.({ block: 'center' });
  }

  closeFloors() {
    this.floors?.remove();
    this.floors = null;
  }

  /** Привести экран в соответствие с настройками. */
  sync() {
    const ui = this.ui();
    const { el, clean } = this;
    el.classList.toggle('clean', clean);
    this.restore.hidden = !clean;
    if (this.pad) this.pad.hidden = clean || !ui.joystick;
    if (this.actions) this.actions.hidden = clean || !ui.buttons;
    this.status.hidden = clean || !ui.hints;
    if (this.keysEl) this.keysEl.hidden = clean || !ui.hints;
    if (clean || !ui.hints) this.tip('');
    this._showPrompt();
  }

  /** Сколько объектов спрятано — числом на кнопке «Вид». */
  setHidden(n) {
    this.badge.hidden = !n;
    this.badge.textContent = String(n || '');
    this.renderPanel();
  }

  /** Крупная подсказка на несколько секунд. */
  tip(text, ms = 6000) {
    clearTimeout(this._hintTimer);
    this.hint.textContent = text;
    this.hint.hidden = !text;
    this.el.classList.toggle('tip', !!text); // строка «где я» на это время уступает место
    if (text) this._hintTimer = setTimeout(() => this.tip(''), ms);
  }

  /** Подсказка действия рядом: { key, text } или null. */
  setPrompt(p) {
    const key = p ? `${p.key}|${p.text}` : '';
    if (key === this._promptKey) return;
    this._promptKey = key;
    this._near = !!p;
    if (p) this.prompt.replaceChildren(...(this.touch ? [icon('hand', 18)] : [h('kbd', {}, p.key)]), h('span', {}, p.text));
    this._showPrompt();
    if (this.useBtn) this.useBtn.querySelector('span:not(.icon)').textContent = p ? p.short || p.text : 'Действие';
    this.useBtn?.classList.toggle('ready', !!p);
  }

  _showPrompt() {
    // на телефоне то же самое пишет кнопка «Действие» — подпись нужна, только когда кнопок нет
    const dup = this.touch && !this.actions?.hidden;
    this.prompt.hidden = !this._near || dup || (this.clean && !this.touch);
  }

  setStatus(text) {
    if (text !== this._status) this.status.textContent = this._status = text;
  }

  setLocked(on) {
    if (this.cross) this.cross.hidden = !on;
    this.lockBtn?.classList.toggle('active', on);
    this.lockBtn?.setAttribute('aria-pressed', String(on));
  }

  setFlying(on) {
    this.el.classList.toggle('flying', on);
    this.flyBtn.classList.toggle('active', on);
    this.flyBtn.setAttribute('aria-pressed', String(on));
  }

  setCamera(firstPerson) {
    this.camBtn.querySelector('span:not(.icon)').textContent = firstPerson ? 'Со спины' : 'Из глаз';
  }

  destroy() {
    clearTimeout(this._keysTimer);
    clearTimeout(this._hintTimer);
    this.el.remove();
  }
}
