/**
 * Сдвигаемые и раздвигаемые панели (компьютер):
 *  — панель справа: тянуть за левую границу — шире / уже, утянуть к краю — свернуть;
 *    кнопка в шапке и Ctrl+\ — скрыть / показать;
 *  — «План и 3D»: граница между планом и 3D тянется мышью или пальцем.
 * Двойной клик по границе возвращает размер по умолчанию, стрелки на границе в фокусе
 * двигают её с клавиатуры. Размеры запоминаются в браузере.
 * На телефоне панель — шторка, а «План и 3D» не используется: там ничего не меняется.
 */
import { DEFAULT_LAYOUT, SIDE_DEFAULT, SIDE_MIN, SPLIT_DEFAULT, clampSide, clampSplit, parseLayout, sideFromPointer, splitFromPointer, splitTracks } from '../core/layoutMath.js';

const KEY = 'houseplan.layout.v1';
const STACKED = '(min-width: 761px) and (max-width: 960px)';

function separator(className, label) {
  const el = document.createElement('div');
  el.className = className;
  el.setAttribute('role', 'separator');
  el.setAttribute('tabindex', '0');
  el.setAttribute('aria-label', label);
  el.title = `${label}. Двойной клик — как было`;
  const grip = document.createElement('span');
  grip.className = 'resizer-grip';
  grip.setAttribute('aria-hidden', 'true');
  el.append(grip);
  return el;
}

export class PaneLayout {
  constructor(app, { side, stage }) {
    this.app = app;
    this.side = side;
    this.stage = stage;
    let saved = null;
    try {
      saved = localStorage.getItem(KEY);
    } catch {
      /* хранилище недоступно — размеры по умолчанию */
    }
    this.s = parseLayout(saved);

    this.sideHandle = separator('side-resizer', 'Ширина панели справа');
    this.sideHandle.setAttribute('aria-orientation', 'vertical');
    // граница живёт в сетке приложения (область панели), а не внутри панели:
    // у островка-панели скруглённые края обрезают содержимое
    side.parentElement.append(this.sideHandle);
    this.splitHandle = separator('split-divider', 'Граница между планом и 3D');
    stage.append(this.splitHandle);

    this._bindSide();
    this._bindSplit();
    window.matchMedia(STACKED).addEventListener('change', () => this.apply());
    app.bus.on('layout:changed', () => this.apply());
    app.bus.on('view:changed', () => this.apply());
    this.apply();
  }

  /** Панель справа на компьютере скрыта пользователем. */
  get sideHidden() {
    return this.app.state.layout === 'desktop' && this.s.sideHidden;
  }

  get stacked() {
    return window.matchMedia(STACKED).matches;
  }

  apply() {
    const root = document.documentElement;
    const desktop = this.app.state.layout === 'desktop';
    root.style.setProperty('--side-w', `${clampSide(this.s.sideW, window.innerWidth)}px`);
    document.body.classList.toggle('side-hidden', desktop && this.s.sideHidden);
    this.stage.style.setProperty('--split-tracks', splitTracks(this.s.split));
    this.stage.style.setProperty('--split-pos', `${(clampSplit(this.s.split) * 100).toFixed(2)}%`);
    this.stage.classList.toggle('split-stacked', this.stacked);
    this.splitHandle.setAttribute('aria-orientation', this.stacked ? 'horizontal' : 'vertical');
    this._aria();
    this.app.bus.emit('panes:changed', { sideHidden: this.sideHidden });
  }

  _aria() {
    const w = clampSide(this.s.sideW, window.innerWidth);
    this.sideHandle.setAttribute('aria-valuemin', String(SIDE_MIN));
    this.sideHandle.setAttribute('aria-valuemax', String(clampSide(Infinity, window.innerWidth)));
    this.sideHandle.setAttribute('aria-valuenow', String(w));
    const pct = Math.round(clampSplit(this.s.split) * 100);
    this.splitHandle.setAttribute('aria-valuemin', '20');
    this.splitHandle.setAttribute('aria-valuemax', '80');
    this.splitHandle.setAttribute('aria-valuenow', String(pct));
    this.splitHandle.setAttribute('aria-valuetext', `План ${pct}%, 3D ${100 - pct}%`);
  }

  _save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(this.s));
    } catch {
      /* не критично */
    }
  }

  set(patch, { save = true } = {}) {
    Object.assign(this.s, patch);
    this.apply();
    if (save) this._save();
  }

  setSideHidden(hidden) {
    this.set({ sideHidden: !!hidden });
  }

  toggleSide() {
    this.setSideHidden(!this.s.sideHidden);
    this.app.toast(this.s.sideHidden ? 'Панель скрыта · Ctrl+\\ — показать' : 'Панель показана', 'info');
  }

  /** Все размеры — как при первом запуске. */
  reset() {
    this.set({ ...DEFAULT_LAYOUT });
  }

  /** Перетаскивание с захватом указателя: мышь, перо, палец. */
  _drag(handle, onMove, onEnd, onStart, onDouble) {
    let last = null;
    handle.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      // второе нажатие подряд на том же месте — «как было» (двойной клик и двойное касание:
      // на сенсорных экранах dblclick не приходит)
      const now = performance.now();
      if (last && now - last.t < 400 && Math.hypot(e.clientX - last.x, e.clientY - last.y) < 8) {
        last = null;
        onDouble?.();
        return;
      }
      last = { t: now, x: e.clientX, y: e.clientY };
      onStart?.(e);
      handle.setPointerCapture?.(e.pointerId);
      document.body.classList.add('resizing', handle === this.splitHandle && this.stacked ? 'resizing-rows' : 'resizing-cols');
      handle.classList.add('dragging');
      const move = (ev) => onMove(ev);
      const up = () => {
        handle.removeEventListener('pointermove', move);
        handle.removeEventListener('pointerup', up);
        handle.removeEventListener('pointercancel', up);
        document.body.classList.remove('resizing', 'resizing-rows', 'resizing-cols');
        handle.classList.remove('dragging');
        onEnd?.();
        this._save();
      };
      handle.addEventListener('pointermove', move);
      handle.addEventListener('pointerup', up);
      handle.addEventListener('pointercancel', up);
    });
  }

  _bindSide() {
    const h = this.sideHandle;
    let collapse = false;
    let startW = SIDE_DEFAULT;
    let startX = 0;
    this._drag(
      h,
      (ev) => {
        const r = sideFromPointer(startW, startX, ev.clientX, window.innerWidth);
        collapse = r.collapse;
        h.classList.toggle('will-collapse', collapse);
        if (!collapse) this.set({ sideW: r.width }, { save: false });
      },
      () => {
        h.classList.remove('will-collapse');
        // свернули — при следующем показе панель той же ширины, что была до перетаскивания
        if (collapse) {
          this.s.sideW = startW;
          this.toggleSide();
        }
        collapse = false;
      },
      (e) => {
        startW = clampSide(this.s.sideW, window.innerWidth);
        startX = e.clientX;
      },
      () => this.set({ sideW: SIDE_DEFAULT }),
    );
    h.addEventListener('keydown', (e) => {
      const step = e.shiftKey ? 64 : 16;
      const w = clampSide(this.s.sideW, window.innerWidth);
      if (e.key === 'ArrowLeft') this.set({ sideW: clampSide(w + step, window.innerWidth) });
      else if (e.key === 'ArrowRight') this.set({ sideW: clampSide(w - step, window.innerWidth) });
      else if (e.key === 'Home') this.set({ sideW: SIDE_DEFAULT });
      else if (e.key === 'Enter') this.toggleSide();
      else return;
      e.preventDefault();
      e.stopPropagation();
    });
  }

  _bindSplit() {
    const h = this.splitHandle;
    this._drag(
      h,
      (ev) => {
        const r = this.stage.getBoundingClientRect();
        const f = this.stacked ? splitFromPointer(ev.clientY, r.top, r.height) : splitFromPointer(ev.clientX, r.left, r.width);
        this.set({ split: f }, { save: false });
      },
      null,
      null,
      () => this.set({ split: SPLIT_DEFAULT }),
    );
    h.addEventListener('keydown', (e) => {
      const step = e.shiftKey ? 0.1 : 0.05;
      const back = this.stacked ? 'ArrowUp' : 'ArrowLeft';
      const fwd = this.stacked ? 'ArrowDown' : 'ArrowRight';
      if (e.key === back) this.set({ split: clampSplit(this.s.split - step) });
      else if (e.key === fwd) this.set({ split: clampSplit(this.s.split + step) });
      else if (e.key === 'Home') this.set({ split: SPLIT_DEFAULT });
      else return;
      e.preventDefault();
      e.stopPropagation();
    });
  }
}
