/**
 * 2D-редактор плана: холст, камера, ввод мыши/тача и инструменты.
 *
 * Управление камерой:
 *  колесо — масштаб к курсору; средняя кнопка, правая кнопка с перетаскиванием,
 *  пробел + левая кнопка, два пальца — перемещение; щипок — масштаб.
 * Пальцем: двойное касание — свойства объекта (по пустому месту — приблизить),
 *  короткое касание двумя пальцами — отменить. Пока палец ставит точку, рядом с ним лупа.
 */
import { levelLean } from '../geometry/lean.js';
import { openSlabs } from '../geometry/openSlabs.js';
import { Viewport } from './Viewport.js';
import { Renderer2D } from './render/Renderer2D.js';
import { Snapper } from './Snapper.js';
import { hitTest, hitTestTouch } from './hitTest.js';
import { outlineBox } from './handles.js';
import { Loupe } from './Loupe.js';
import { freeRect, shiftIntoFree, isDoubleTap, isTwoFingerTap, PINCH_SLOP } from './touch.js';
import { createTools } from './tools/index.js';
import { computeWallGeometry } from '../geometry/wallGeometry.js';
import { bboxOf } from '../core/geometry.js';
import { SITE_LEVEL } from '../model/project.js';
import { haptic } from '../app/responsive.js';

/** Поля вокруг выделенного, чтобы рядом поместились и его ручки, px. */
const REVEAL_PAD = 44;
/** Место стрелки севера: справа сверху (drawCompass), px. */
const COMPASS_W = 62;

export class Editor2D {
  constructor(app, container) {
    this.app = app;
    this.container = container;
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'plan-canvas';
    this.canvas.setAttribute('aria-label', 'План дома');
    this.canvas.tabIndex = 0;
    container.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d');
    this.viewport = new Viewport();
    this.renderer = new Renderer2D(this);
    this.snapper = new Snapper(this);
    this._geomCache = new Map();
    this._frame = 0;
    this._pan = null;
    this._touches = new Map();
    this._pinch = null;
    this.spaceDown = false;
    this.lastPointer = null;
    this.compassTop = 0; // отступ стрелки севера от верха, px; null — не рисовать (её место занято)
    this.loupe = new Loupe(this);

    this.tools = createTools(this);
    this.tool = this.tools.select;

    this._bindEvents();
    const bus = app.bus;
    bus.on('project:changed', () => {
      this._geomCache.clear();
      this.requestRender();
    });
    for (const evt of ['selection:changed', 'level:changed', 'settings:changed', 'checks:changed']) bus.on(evt, () => this.requestRender());
    // выделенное не должно оказаться под шторкой или панелью действий
    bus.on('sheet:changed', ({ open }) => open && this.revealSelection(60));
    bus.on('selection:changed', () => app.state.coarse && app.state.toolId === 'select' && this.revealSelection(380));
    // манекен на плане во время прогулки
    this.character = null;
    bus.on('character:moved', (ch) => {
      this.character = ch.active ? ch : null;
      this.requestRender();
    });

    this._resizeObserver = new ResizeObserver(() => this.resize());
    this._resizeObserver.observe(container);
    this.resize();
  }

  get project() {
    return this.app.store.project;
  }

  get levelId() {
    return this.app.state.activeLevelId;
  }

  /** Шаг привязки к сетке из настроек, м. */
  get gridStep() {
    return this.app.state.settings.gridStep || 0.05;
  }

  /** Геометрия стен этажа (кэш сбрасывается при любом изменении проекта). */
  geomsFor(levelId) {
    if (!this._geomCache.has(levelId)) {
      this._geomCache.set(levelId, computeWallGeometry(this.project.walls.filter((w) => w.levelId === levelId)));
    }
    return this._geomCache.get(levelId);
  }

  /** Открытые террасы и нависание этажа — с тем же сбросом, что и стены. */
  slabsFor(levelId) {
    const key = `slabs|${levelId}`;
    if (!this._geomCache.has(key)) this._geomCache.set(key, openSlabs(this.project, levelId));
    return this._geomCache.get(key);
  }

  /** Верх наклонных стен этажа: контуры по осям или null. */
  leanFor(levelId) {
    const key = `lean|${levelId}`;
    if (!this._geomCache.has(key)) this._geomCache.set(key, levelLean(this.project, levelId)?.tops || null);
    return this._geomCache.get(key);
  }

  setTool(id, options) {
    const next = this.tools[id];
    if (!next) return;
    if (this.tool !== next) {
      this.tool?.deactivate?.();
      this.tool = next;
    }
    next.activate?.(options);
    this.canvas.style.cursor = next.cursor || 'default';
    this.app.state.setTool(id);
    this.setHint(next.hint);
    this.requestRender();
  }

  setHint(text) {
    this.app.bus.emit('hint:changed', { text: text || '' });
  }

  /** Сначала точное попадание, затем — с допуском. touch — правила для пальца. */
  hitTest(p, opts = {}) {
    if (opts.touch) return hitTestTouch(this, p, opts);
    return hitTest(this, p, { ...opts, tolPx: 0 }) || hitTest(this, p, opts);
  }

  requestRender() {
    if (this._frame) return;
    this._frame = requestAnimationFrame(() => {
      this._frame = 0;
      this.render();
    });
  }

  render() {
    if (!this.container.offsetParent && this.container.offsetWidth === 0) return;
    const dpr = window.devicePixelRatio || 1;
    this.renderer.render(this.ctx, { dpr });
    this.loupe.draw();
  }

  resize() {
    const rect = this.container.getBoundingClientRect();
    // план скрыт (режим «3D») — размер не трогаем, иначе при возврате масштаб сбрасывается
    if (rect.width < 2 || rect.height < 2) return;
    const dpr = window.devicePixelRatio || 1;
    const w = Math.max(1, Math.round(rect.width));
    const h = Math.max(1, Math.round(rect.height));
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    const first = this.viewport.width <= 1;
    this.viewport.resize(w, h);
    if (first && w > 10) this.fitToContent();
    this.render();
  }

  /** Вписать в экран дом (или участок, если дома нет). */
  fitToContent({ includeSite = false } = {}) {
    const pts = [];
    const p = this.project;
    for (const w of p.walls) pts.push({ x: w.x1, y: w.y1 }, { x: w.x2, y: w.y2 });
    if (includeSite || pts.length === 0) {
      pts.push(...p.site.boundary);
      for (const it of p.items) if (it.levelId === SITE_LEVEL) pts.push(it);
    }
    if (!pts.length) return;
    const bb = bboxOf(pts);
    const pad = 2;
    this.viewport.fit({ minX: bb.minX - pad, minY: bb.minY - pad, maxX: bb.maxX + pad, maxY: bb.maxY + pad }, 48);
    this.requestRender();
  }

  /** Показать точку плана по центру и приблизить, если план слишком мелкий. */
  centerOn(p, minScale = 45) {
    const vp = this.viewport;
    vp.cx = p.x;
    vp.cy = p.y;
    if (vp.scale < minScale) vp.scale = minScale;
    this.requestRender();
    this.app.bus.emit('zoom:changed', { scale: vp.scale });
  }

  zoomBy(factor) {
    this.viewport.zoomAt({ x: this.viewport.width / 2, y: this.viewport.height / 2 }, factor);
    this.requestRender();
    this.app.bus.emit('zoom:changed', { scale: this.viewport.scale });
  }

  /** Приблизить к точке экрана плавно (двойное касание). */
  zoomTo(screen, factor) {
    const s0 = this.viewport.scale;
    this._animate((k) => this.viewport.zoomAt(screen, (s0 * factor ** k) / this.viewport.scale));
  }

  /** Плавное движение вида: step(k), k растёт от 0 до 1. Новое касание его прерывает. */
  _animate(step, ms = 260) {
    cancelAnimationFrame(this._anim);
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) ms = 0;
    const t0 = performance.now();
    const tick = (now) => {
      const x = ms ? Math.min(1, Math.max(0, now - t0) / ms) : 1;
      step(1 - (1 - x) ** 3);
      this.requestRender();
      if (x < 1) this._anim = requestAnimationFrame(tick);
      else this.app.bus.emit('zoom:changed', { scale: this.viewport.scale });
    };
    tick(t0);
  }

  /** Часть плана, не закрытая панелями: { left, top, right, bottom } в пикселях холста. */
  freeArea() {
    const host = this.container.getBoundingClientRect();
    const shown = (id) => document.getElementById(id)?.getBoundingClientRect();
    const obstacles = [shown('tool-options'), shown('selection-bar')].filter((r) => r?.width);
    if (this.app.state.compact && this.app.ui.side?.isOpen) {
      // шторка ещё выезжает (transform), а место под неё нужно окончательное — берём раскладку
      const el = document.getElementById('side');
      obstacles.push({ left: el.offsetLeft, top: el.offsetTop, right: el.offsetLeft + el.offsetWidth, bottom: el.offsetTop + el.offsetHeight });
    }
    const f = freeRect(host, obstacles);
    return { left: f.left - host.left, top: f.top - host.top, right: f.right - host.left, bottom: f.bottom - host.top };
  }

  /**
   * Показать выделенное, если его закрыла панель: план плавно сдвигается.
   * @param delay — пауза, мс: второе касание двойного не должно промахнуться по уехавшему объекту
   */
  revealSelection(delay = 0) {
    clearTimeout(this._reveal);
    this._reveal = setTimeout(() => {
      const { state } = this.app;
      if (!state.compact || !state.selection.length || state.viewMode === '3d' || this._touches.size || this._pan) return;
      const b = outlineBox(this, state.selection);
      const free = this.freeArea();
      if (!b || free.bottom - free.top < 90 || free.right - free.left < 90) return;
      const a = this.viewport.toScreen({ x: b.minX, y: b.minY });
      const c = this.viewport.toScreen({ x: b.maxX, y: b.maxY });
      const { dx, dy } = shiftIntoFree({ left: a.x, top: a.y, right: c.x, bottom: c.y }, free, REVEAL_PAD);
      if (Math.hypot(dx, dy) < 2) return;
      let done = 0;
      this._animate((k) => {
        this.viewport.pan(dx * (k - done), dy * (k - done));
        done = k;
      });
    }, delay);
  }

  /** Стрелка севера уступает место панели инструмента и подсказке. */
  placeCompass() {
    const { state } = this.app;
    const panel = document.getElementById('tool-options');
    let top = 0;
    if (state.isPhone) top = panel.hidden && document.getElementById('hint-pill').hidden ? 0 : null;
    else if (state.compact && !panel.hidden) {
      const host = this.container.getBoundingClientRect();
      const r = panel.getBoundingClientRect();
      if (r.width && r.right > host.right - COMPASS_W) top = r.bottom - host.top;
    }
    if (top === this.compassTop) return;
    this.compassTop = top;
    this.requestRender();
  }

  // ── Ввод ───────────────────────────────────────────────────────────────

  _event(ev) {
    const rect = this.canvas.getBoundingClientRect();
    const screen = { x: ev.clientX - rect.left, y: ev.clientY - rect.top };
    return {
      screen,
      world: this.viewport.toWorld(screen),
      client: { x: ev.clientX, y: ev.clientY },
      button: ev.button,
      shift: ev.shiftKey,
      alt: ev.altKey,
      ctrl: ev.ctrlKey || ev.metaKey,
      touch: ev.pointerType === 'touch' || ev.pointerType === 'pen',
      original: ev,
    };
  }

  _bindEvents() {
    const c = this.canvas;
    c.addEventListener('pointerdown', (ev) => this._onDown(ev));
    c.addEventListener('pointermove', (ev) => this._onMove(ev));
    c.addEventListener('pointerup', (ev) => this._onUp(ev));
    c.addEventListener('pointercancel', (ev) => this._onUp(ev, true));
    c.addEventListener('pointerleave', (ev) => {
      if (ev.pointerType !== 'mouse') return;
      if (!this._pan && this.app.state.setHover(null)) this.requestRender();
      this.tool?.pointerLeave?.();
    });
    c.addEventListener('dblclick', (ev) => {
      // двойное касание пальцем разбираем сами (_tapped): браузеры присылают dblclick не всегда
      if (performance.now() - (this._touchAt || -1e4) > 700) this.tool?.doubleClick?.(this._event(ev));
    });
    c.addEventListener('contextmenu', (ev) => ev.preventDefault());
    c.addEventListener('wheel', (ev) => this._onWheel(ev), { passive: false });
    // Safari: свои жесты масштабирования страницы не нужны
    for (const g of ['gesturestart', 'gesturechange']) c.addEventListener(g, (ev) => ev.preventDefault());

    // Перетаскивание из каталога
    c.addEventListener('dragover', (ev) => {
      if (ev.dataTransfer?.types?.includes('text/x-houseplan-item')) {
        ev.preventDefault();
        ev.dataTransfer.dropEffect = 'copy';
      }
    });
    c.addEventListener('drop', (ev) => {
      const type = ev.dataTransfer?.getData('text/x-houseplan-item');
      if (!type) return;
      ev.preventDefault();
      this.setTool('item', { type });
      this.tools.item.placeAt(this._event(ev));
    });
  }

  _onDown(ev) {
    this.canvas.focus({ preventScroll: true });
    cancelAnimationFrame(this._anim);
    if (ev.pointerType === 'touch') {
      const now = performance.now();
      this._touchAt = now;
      if (!this._touches.size) this._gesture = { t0: now, t1: Infinity, moved: 0 };
      this._touches.set(ev.pointerId, { x: ev.clientX, y: ev.clientY, x0: ev.clientX, y0: ev.clientY });
      if (this._touches.size >= 2) {
        // второй палец — масштаб и сдвиг; начатое действие отменяем, но цепочку стен не теряем
        this._gesture.t1 = this._touches.size === 2 ? now : Infinity; // три пальца — уже не «отменить»
        this._clearLongPress();
        this.loupe.release();
        if (!this._suppressTouch) this.tool?.pointerCancel?.();
        this._suppressTouch = true;
        if (this._touches.size === 2) this._startPinch();
        return;
      }
    }
    const e = this._event(ev);
    this.lastPointer = e;
    if (ev.button === 1 || (ev.button === 0 && this.spaceDown)) {
      this._startPan(ev, true);
      return;
    }
    if (ev.button === 2) {
      this._startPan(ev, false);
      return;
    }
    if (ev.button !== 0) return;
    this.canvas.setPointerCapture(ev.pointerId);
    this.tool?.pointerDown?.(e);
    if (!e.touch) return;
    this.loupe.press(e);
    // палец ставит точку — он может и замереть, прицеливаясь: меню тут не нужно
    if (!this.tool?.precise) this._armLongPress(ev, e);
  }

  /** Долгое нажатие пальцем — контекстное меню (или действие инструмента). */
  _armLongPress(ev, e) {
    this._clearLongPress();
    this._longPress = {
      id: ev.pointerId,
      x: ev.clientX,
      y: ev.clientY,
      timer: setTimeout(() => {
        this._longPress = null;
        this._longPressFired = true;
        this.loupe.release();
        this.tool?.pointerCancel?.();
        haptic(15);
        this.tool?.longPress?.(e);
        this.requestRender();
      }, 480),
    };
  }

  _clearLongPress() {
    if (this._longPress) clearTimeout(this._longPress.timer);
    this._longPress = null;
  }

  _onMove(ev) {
    if (ev.pointerType === 'touch' && this._touches.has(ev.pointerId)) {
      const t = this._touches.get(ev.pointerId);
      t.x = ev.clientX;
      t.y = ev.clientY;
      const g = this._gesture;
      const still = g.moved <= PINCH_SLOP;
      g.moved = Math.max(g.moved, Math.hypot(t.x - t.x0, t.y - t.y0));
      if (this._pinch) {
        // два пальца только легли: пока они почти на месте, это может быть касание «отменить»
        if (still && g.moved > PINCH_SLOP) this._startPinch();
        else if (!still) this._updatePinch();
        return;
      }
      if (this._suppressTouch || this._longPressFired) return;
    }
    if (this._longPress && Math.hypot(ev.clientX - this._longPress.x, ev.clientY - this._longPress.y) > 9) this._clearLongPress();
    const e = this._event(ev);
    this.lastPointer = e;
    this.app.bus.emit('cursor:moved', e.world);
    if (this._pan) {
      const dx = ev.clientX - this._pan.x;
      const dy = ev.clientY - this._pan.y;
      if (!this._pan.active && Math.hypot(dx, dy) > 4) this._pan.active = true;
      if (this._pan.active) {
        this.viewport.pan(dx, dy);
        this._pan.x = ev.clientX;
        this._pan.y = ev.clientY;
        this.canvas.style.cursor = 'grabbing';
        this.requestRender();
      }
      return;
    }
    this.loupe.move(e);
    this.tool?.pointerMove?.(e);
  }

  _onUp(ev, cancelled = false) {
    this._clearLongPress();
    if (ev.pointerType === 'touch') {
      this._touchAt = performance.now();
      this.loupe.release();
      this._touches.delete(ev.pointerId);
      if (this._pinch && this._touches.size < 2) {
        this._pinch = null;
        this.app.bus.emit('zoom:changed', { scale: this.viewport.scale });
      }
      if (this._suppressTouch || this._longPressFired) {
        if (this._touches.size === 0) {
          const undo = this._suppressTouch && !cancelled && isTwoFingerTap(this._gesture, this._touchAt);
          this._suppressTouch = false;
          this._longPressFired = false;
          this._tap = null;
          if (undo) this._undoTap();
        }
        return;
      }
    }
    if (this._pan) {
      const wasActive = this._pan.active;
      const button = this._pan.button;
      this._pan = null;
      this.canvas.style.cursor = this.spaceDown ? 'grab' : this.tool?.cursor || 'default';
      if (!wasActive && button === 2 && !cancelled) this.tool?.contextClick?.(this._event(ev));
      return;
    }
    if (this.canvas.hasPointerCapture?.(ev.pointerId)) this.canvas.releasePointerCapture(ev.pointerId);
    if (cancelled) {
      this.tool?.pointerCancel?.();
      return;
    }
    if (ev.button !== 0) return;
    const e = this._event(ev);
    if (ev.pointerType === 'touch' && this._tapped(e)) return;
    this.tool?.pointerUp?.(e);
  }

  /** Второе касание подряд в том же месте. true — инструмент его обработал. */
  _tapped(e) {
    const tap = this._gesture.moved <= PINCH_SLOP ? { ...e.screen, t: this._touchAt } : null;
    const double = tap && isDoubleTap(this._tap, tap);
    this._tap = double ? null : tap;
    if (!double || !this.tool?.doubleTap(e)) return false;
    this.tool.pointerCancel();
    return true;
  }

  /** Касание двумя пальцами — отменить: сначала последнюю точку рисования, затем шаг проекта. */
  _undoTap() {
    const { app } = this;
    haptic(12);
    app.bus.emit('hint:show', { text: '' });
    if (this.tool?.undoStep()) return;
    const can = app.store.canUndo;
    app.commands.undo();
    if (can) app.toast('Отменено двумя пальцами', 'info', { action: { label: 'Вернуть', onClick: () => app.commands.redo() } });
  }

  _startPan(ev, immediate) {
    this._pan = { x: ev.clientX, y: ev.clientY, active: immediate, button: ev.button };
    this.canvas.setPointerCapture(ev.pointerId);
    if (immediate) this.canvas.style.cursor = 'grabbing';
  }

  /** Сдвиг плана из инструмента (палец по пустому месту). */
  panBy(dxPx, dyPx) {
    this.viewport.pan(dxPx, dyPx);
    this.requestRender();
  }

  _startPinch() {
    const [a, b] = [...this._touches.values()];
    this._pinch = { dist: Math.hypot(a.x - b.x, a.y - b.y), cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 };
  }

  _updatePinch() {
    const [a, b] = [...this._touches.values()];
    if (!a || !b) return;
    const rect = this.canvas.getBoundingClientRect();
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    const cx = (a.x + b.x) / 2;
    const cy = (a.y + b.y) / 2;
    this.viewport.pan(cx - this._pinch.cx, cy - this._pinch.cy);
    if (this._pinch.dist > 0) this.viewport.zoomAt({ x: cx - rect.left, y: cy - rect.top }, d / this._pinch.dist);
    this._pinch = { dist: d, cx, cy };
    this.requestRender();
  }

  _onWheel(ev) {
    ev.preventDefault();
    const e = this._event(ev);
    if (!ev.ctrlKey && Math.abs(ev.deltaX) > Math.abs(ev.deltaY) * 0.8 && Math.abs(ev.deltaX) > 0) {
      this.viewport.pan(-ev.deltaX, -ev.deltaY);
    } else {
      const k = ev.deltaMode === 1 ? 0.05 : 0.0018;
      const factor = Math.exp(-ev.deltaY * k * (ev.ctrlKey ? 2.5 : 1));
      this.viewport.zoomAt(e.screen, factor);
      this.app.bus.emit('zoom:changed', { scale: this.viewport.scale });
    }
    this.requestRender();
    if (this.lastPointer) this.tool?.pointerMove?.(e);
  }

  /** Клавиатура: сначала инструмент, потом общие сочетания. */
  keyDown(ev) {
    if (ev.code === 'Space' && !this.spaceDown) {
      this.spaceDown = true;
      this.canvas.style.cursor = 'grab';
      return true;
    }
    return !!this.tool?.keyDown?.(ev);
  }

  keyUp(ev) {
    if (ev.code === 'Space') {
      this.spaceDown = false;
      this.canvas.style.cursor = this.tool?.cursor || 'default';
    }
    this.tool?.keyUp?.(ev);
  }

  /** PNG плана активного этажа без служебных элементов. */
  exportPNG(scale = 2) {
    const vp = this.viewport;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(vp.width * scale);
    canvas.height = Math.round(vp.height * scale);
    const ctx = canvas.getContext('2d');
    this.renderer.render(ctx, { dpr: scale, overlay: false, exportMode: true });
    return canvas.toDataURL('image/png');
  }
}
