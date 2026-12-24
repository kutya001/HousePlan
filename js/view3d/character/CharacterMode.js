/**
 * Режим прогулки манекеном: связывает модель, анимацию, физику, камеру,
 * двери и интерфейс. Во время прогулки дом можно править как обычно:
 * клик по объекту выделяет его (свойства, удаление, поворот — те же),
 * план рядом показывает, где стоит манекен.
 */
import { isFenceGate } from '../../model/fence.js';
import * as THREE from 'three';
import { Mannequin } from './Mannequin.js';
import { Animator } from './animation.js';
import { CharacterController } from './CharacterController.js';
import { CollisionWorld } from './CollisionWorld.js';
import { FollowCamera } from './FollowCamera.js';
import { WalkHUD } from './WalkHUD.js';
import { findSpot } from './seats.js';
import { entranceSpawn, insideSpawn, customSpawn } from './spawn.js';
import { computeWallGeometry, pointOnWall } from '../../geometry/wallGeometry.js';
import { levelElevation, SITE_LEVEL, getLevel, groundLevel } from '../../model/project.js';
import { TOOL_KEYS } from '../../app/shortcuts.js';
import { HIDE_GROUPS } from '../HiddenObjects.js';
import { onBack } from '../../ui/dismiss.js';

const MOVE_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight']);

export class CharacterMode {
  constructor(view) {
    this.view = view;
    this.app = view.app;
    this.active = false;
    this.keys = new Set();
    this.joy = { x: 0, y: 0 };
    this.runToggle = false;
    this.jumpQueued = false;
    this.ceilingHidden = true;
    this._head = new THREE.Vector3();
    this._eye = new THREE.Vector3();
    this._lastEmit = 0;
    this._bind();
  }

  /** Мышь захвачена: курсора нет, движение мыши — взгляд, выбирает перекрестье в центре. */
  get locked() {
    const el = this.view.renderer?.domElement;
    return this.active && !!el && document.pointerLockElement === el;
  }

  lock() {
    const { app } = this;
    if (!this.active || this.locked || app.state.coarse || !app.state.settings.walkLock || app.modalOpen) return;
    try {
      // сразу после Esc браузер откажет — не страшно, следующий клик захватит
      this.view.renderer.domElement.requestPointerLock()?.catch?.(() => {});
    } catch {
      /* браузер не умеет — взгляд остаётся на перетаскивании */
    }
  }

  unlock() {
    if (this.locked) document.exitPointerLock();
  }

  /** Кнопка «Мышь» и клавиша M: захвачена — отпустить, свободна — захватить. */
  toggleLock() {
    if (this.locked) return this.unlock();
    if (!this.app.state.settings.walkLock) this.app.state.setSetting('walkLock', true);
    this.lock();
  }

  /** Точка, на которую смотрит перекрестье, — для выбора и установки предметов. */
  _centerEvent(e = {}) {
    const r = this.view.renderer.domElement.getBoundingClientRect();
    return { clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, shiftKey: !!e.shiftKey, button: 0 };
  }

  get firstPerson() {
    return !!this.cam?.firstPerson;
  }

  /** Скрывать ли этажи выше манекена (только в виде со спины). */
  get cutaway() {
    return this.active && this.ceilingHidden && !this.firstPerson;
  }

  /**
   * @param at — точка плана на активном этаже («Пройтись отсюда»);
   *             без неё — точка появления из настроек (по умолчанию — у входа на участке)
   */
  start({ at = null } = {}) {
    if (this.active) this.stop(true);
    const { app } = this;
    this.world = this._buildWorld();
    this.ctrl = new CharacterController(this.world);
    this.model = new Mannequin();
    this.anim = new Animator();
    this.view.scene.add(this.model.root);
    this.cam = new FollowCamera(this.view.camera);
    // новая камера всегда «со спины»: сбрасываем запомненный режим прошлой прогулки
    this._fp = false;
    this._drag = null;
    this._joyTouch = null;
    this._pinch = null;
    this._ghost = false;
    this._near = null;
    this._bump = null;
    this.runToggle = false;
    this.jumpQueued = false;
    // смотрим туда же, куда смотрела камера (точка у входа повернёт лицом к дому)
    const dir = new THREE.Vector3();
    this.view.camera.getWorldDirection(dir);
    this.cam.yaw = Math.atan2(dir.x, dir.z);
    this._placeAt(at ? { ...at, levelId: app.state.activeLevelId } : this.spawnPoint());

    const touch = app.state.coarse;
    this.hud = new WalkHUD(this.view.container.parentElement, {
      touch,
      ui: () => ({ joystick: app.state.settings.walkJoystick, buttons: app.state.settings.walkButtons, hints: app.state.settings.walkHints }),
      panel: () => this._panel(),
      handlers: {
        exit: () => this.stop(),
        toggleCamera: () => this.toggleCamera(),
        action: () => this.action(),
        jump: () => (this.jumpQueued = true),
        sit: () => this.sit(),
        lie: () => this.lie(),
        respawn: () => this.respawn(),
        run: (on) => (this.runToggle = on),
        move: (x, y) => (this.joy = { x, y }),
        lock: () => this.toggleLock(),
        catalog: () => this.openCatalog(),
        clean: (on) => this._onClean(on),
        panel: (on) => on && this.unlock(),
      },
    });
    this.hud.setCamera(false);
    this.hud.setHidden(this.view.hidden.count);
    this.hud.tip(
      touch
        ? app.state.settings.walkJoystick
          ? 'Джойстик — идти, до края — бегом. Палец по экрану — смотреть. Мешают кнопки или мебель — «Вид»'
          : 'Ведите пальцем слева — идти, справа — смотреть'
        : app.state.settings.walkLock
          ? 'Кликните по 3D — мышь станет взглядом. Клик — выбрать предмет, B — каталог, H — скрыть кнопки, Esc или M — вернуть курсор'
          : 'Тяните мышью — осмотреться, клик — выбрать объект и править его. Двери открываются сами, если в них упереться',
      7000,
    );
    const el = this.view.renderer.domElement;
    el.addEventListener('pointerdown', this._onDown);
    el.addEventListener('pointermove', this._onMove);
    el.addEventListener('pointerup', this._onUp);
    el.addEventListener('pointercancel', this._onUp);
    el.addEventListener('wheel', this._onWheel, { passive: false });
    el.addEventListener('dblclick', this._onDbl);
    el.addEventListener('contextmenu', this._onMenu);
    document.addEventListener('pointerlockchange', this._onLock);
    el.classList.add('walking');
    // клавиши — у той панели, где последний раз кликнули: план рядом остаётся рабочим
    this.keyFocus = true;
    window.addEventListener('pointerdown', this._onFocus, true);
    this.active = true;
    this.view.applyCutaway();
    this._emitPosition(true);
    // «назад» на телефоне заканчивает прогулку, а не закрывает страницу
    this._forget = onBack(app, () => this.stop());
    this.lock();
  }

  stop(silent = false) {
    if (!this.active) return;
    this.unlock();
    this._forget?.();
    document.removeEventListener('pointerlockchange', this._onLock);
    this.active = false;
    const el = this.view.renderer.domElement;
    el.removeEventListener('pointerdown', this._onDown);
    el.removeEventListener('pointermove', this._onMove);
    el.removeEventListener('pointerup', this._onUp);
    el.removeEventListener('pointercancel', this._onUp);
    el.removeEventListener('wheel', this._onWheel);
    el.removeEventListener('dblclick', this._onDbl);
    el.removeEventListener('contextmenu', this._onMenu);
    el.classList.remove('walking');
    window.removeEventListener('pointerdown', this._onFocus, true);
    this.cam.resetFade();
    this.view.scene.remove(this.model.root);
    this.model.dispose();
    this.hud.destroy();
    document.body.classList.remove('walk-clean');
    this.keys.clear();
    this.joy = { x: 0, y: 0 };
    // палец, который ещё тащил камеру, иначе блокирует касания в следующей прогулке
    this._drag = null;
    this._joyTouch = null;
    this._pinch = null;
    this.app.bus.emit('character:moved', { active: false });
    if (!silent) this.view.onWalkEnd();
  }

  /** Переставить манекена (например, из меню плана «Пройтись отсюда»). */
  teleport(at) {
    if (!this.active || !at) return;
    this._placeAt({ ...at, levelId: this.app.state.activeLevelId });
  }

  /** Вернуться в точку появления (кнопка «В начало»). */
  respawn() {
    if (!this.active) return;
    this._placeAt(this.spawnPoint());
  }

  /** Где появиться: по настройке «Точка появления» — у входа, в доме или в своей точке. */
  spawnPoint() {
    const { project, state } = this.app;
    const mode = state.settings.walkSpawn || 'entrance';
    if (mode === 'point') {
      const s = customSpawn(project);
      if (s) return s.levelId === SITE_LEVEL ? { x: s.x, y: s.y, levelId: groundLevel(project).id, onSite: true } : { ...s };
    }
    if (mode !== 'inside') {
      const e = entranceSpawn(project, this.world);
      if (e) return { ...e, onSite: true };
    }
    const t = this.view.controls.target;
    return insideSpawn(project, state.activeLevelId, { x: t.x, y: t.z }, this.world);
  }

  _placeAt(sp) {
    const { project, state } = this.app;
    // на участке — от поверхности земли в этой точке: на рельефе она выше или ниже нуля
    const maxY = sp.onSite ? this.world.groundAt(sp.x, sp.y) + 0.4 : levelElevation(project, sp.levelId || state.activeLevelId) + 0.3;
    this.ctrl.place(sp.x, sp.y, maxY);
    if (sp.yaw != null) {
      this.cam.yaw = sp.yaw;
      this.cam.pitch = 0.32;
    }
    this.ctrl.yaw = this.cam.yaw;
    this.cam.pivot.set(0, 0, 0);
    this.cam.curDist = this.cam.dist;
    const c = this.ctrl.pos;
    this.levelId = this.world.levelAt(c.y, c.x, c.z);
    this._lvlHold = null;
    if (this.levelId && this.levelId !== state.activeLevelId) state.setLevel(this.levelId);
    if (this.active) this._emitPosition(true);
  }

  _buildWorld() {
    return new CollisionWorld(this.app.project, { doorPassable: (id) => this.view.doors.passable(id), skip: (ref) => this.view.hidden.has(ref) });
  }

  /** Что-то спрятали или вернули: стены и мебель под ногами — по-новому, манекен на месте. */
  refreshWorld() {
    if (!this.active) return;
    this.world = this._buildWorld();
    this.ctrl.setWorld(this.world, this._restStays());
    this.hud.setHidden(this.view.hidden.count);
  }

  /** План поменялся — пересобрать физический мир, манекен остаётся на месте. */
  onProjectChanged() {
    if (!this.active) return;
    this.cam.resetFade(false); // сцена новая — старые сетки уже не в ней
    this._near = null;
    this._doorGeomsFor = null; // стены и двери могли сдвинуться — геометрию дверей заново
    this.world = this._buildWorld();
    this.ctrl.setWorld(this.world, this._restStays());
  }

  /** Мебель, на которой сидит или лежит манекен, осталась на своём месте? */
  _restStays() {
    const was = this.ctrl.anchor?.spot;
    if (!was) return true;
    if (this.view.hidden.has({ kind: 'item', id: was.item.id })) return false;
    const now = this.app.project.items.find((i) => i.id === was.item.id);
    return !!now && was.place === placeKey(now);
  }

  // ── Ввод ───────────────────────────────────────────────────────────────

  _bind() {
    this._onFocus = (e) => {
      const t = e.target;
      if (t.closest?.('#pane-plan')) {
        if (this.keyFocus) this.keys.clear();
        this.keyFocus = false;
      } else if (t.closest?.('#pane-3d')) this.keyFocus = true;
    };
    this._onDown = (e) => {
      if (e.pointerType === 'touch' && this._touchDown(e)) return;
      if (this._drag && this._drag.id !== e.pointerId) return; // второй палец — не мешает
      this._drag = { id: e.pointerId, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, moved: false, button: e.button };
      try {
        e.target.setPointerCapture(e.pointerId);
      } catch {
        /* нет захвата — не страшно */
      }
    };
    this._onLock = () => {
      const on = this.locked;
      if (!on) {
        this._unlockedAt = performance.now();
        this.keys.clear();
      }
      this._drag = null;
      this.hud?.setLocked(on);
      this.view.placer.pointer = null;
      if (on) this.keyFocus = true;
    };
    this._onMove = (e) => {
      if (this.locked) {
        // редкие скачки на сотни пикселей — сбой драйвера, а не поворот головы
        if (Math.abs(e.movementX) < 300 && Math.abs(e.movementY) < 300) this.cam.rotate(e.movementX * 0.0024, e.movementY * 0.0024);
        return;
      }
      if (this._touchMove(e)) return;
      const d = this._drag;
      if (!d || d.id !== e.pointerId) return;
      const dx = e.clientX - d.x;
      const dy = e.clientY - d.y;
      d.x = e.clientX;
      d.y = e.clientY;
      if (!d.moved && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) > 5) d.moved = true;
      if (d.moved) {
        const k = e.pointerType === 'touch' ? 0.0065 : 0.0045;
        this.cam.rotate(dx * k, dy * k);
      }
    };
    this._onUp = (e) => {
      if (this._touchUp(e)) return;
      const d = this._drag;
      if (!d || d.id !== e.pointerId) return;
      this._drag = null;
      if (d.moved || d.button !== 0 || e.type !== 'pointerup') return;
      if (this.locked) return this._pick(this._centerEvent(e));
      const busy = this.view.placer.active || this.view.edit.move || this.view.ruler.active;
      // первый клик по 3D захватывает мышь, дальше клики выбирают то, что под перекрестьем
      if (!busy && e.pointerType === 'mouse' && this.app.state.settings.walkLock) this.lock();
      else this._pick(e);
    };
    this._onWheel = (e) => {
      e.preventDefault();
      this.cam.zoom(e.deltaY > 0 ? 1.15 : 1 / 1.15);
      this._afterCamera();
    };
    // правая кнопка тоже крутит камеру — меню браузера поверх 3D не нужно
    this._onMenu = (e) => e.preventDefault();
    this._onDbl = (e) => {
      const ref = this.view.pickRef(this.locked ? this._centerEvent() : e);
      if (ref?.kind === 'opening' && this.view.doors.nodes.has(ref.id)) this.view.doors.toggle(ref.id);
    };
  }

  /** Выбрать то, на что показали. Выключено в «Вид» или кнопки скрыты — случайное касание ничего не откроет. */
  _pick(e) {
    const busy = this.view.placer.active || this.view.edit.move || this.view.ruler.active;
    if (busy || (this.app.state.settings.walkPick && !this.hud.clean)) this.view._pick(e);
  }

  // Палец: слева — идти (когда джойстик убран), справа — смотреть, два пальца — ближе и дальше.

  _touchDown(e) {
    const r = this.view.renderer.domElement.getBoundingClientRect();
    const capture = () => {
      try {
        e.target.setPointerCapture(e.pointerId);
      } catch {
        /* нет захвата — не страшно */
      }
    };
    if (this.hud.floating && !this._joyTouch && e.clientX - r.left < r.width * 0.45 && e.clientY - r.top > r.height * 0.25) {
      this._joyTouch = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
      capture();
      return true;
    }
    const d = this._drag;
    if (d && d.id !== e.pointerId && !this._pinch) {
      this._pinch = { id: e.pointerId, x: e.clientX, y: e.clientY, dist: Math.hypot(e.clientX - d.x, e.clientY - d.y), out: 1 };
      d.moved = true; // после щипка отпущенный палец ничего не выбирает
      capture();
      return true;
    }
    return false;
  }

  _touchMove(e) {
    const j = this._joyTouch;
    if (j?.id === e.pointerId) {
      const dx = e.clientX - j.x;
      const dy = e.clientY - j.y;
      if (Math.hypot(dx, dy) > 6) j.moved = true;
      if (j.moved) this.hud.moveFloat(j.x, j.y, dx, dy);
      return true;
    }
    const p = this._pinch;
    const d = this._drag;
    if (!p || !d || (e.pointerId !== p.id && e.pointerId !== d.id)) return false;
    const pt = e.pointerId === p.id ? p : d;
    pt.x = e.clientX;
    pt.y = e.clientY;
    const dist = Math.max(20, Math.hypot(p.x - d.x, p.y - d.y));
    const k = p.dist / dist;
    p.dist = dist;
    // из глаз камера выходит за спину только от заметного щипка, а не от дрожи пальцев
    p.out *= k;
    if (!this.firstPerson || p.out > 1.25) this.cam.zoom(k);
    if (this.firstPerson && p.out < 1) p.out = 1;
    this._afterCamera();
    return true;
  }

  _touchUp(e) {
    const j = this._joyTouch;
    if (j?.id === e.pointerId) {
      this._joyTouch = null;
      this.hud.moveFloat();
      if (!j.moved && e.type === 'pointerup') this._pick(e);
      return true;
    }
    if (this._pinch && (e.pointerId === this._pinch.id || e.pointerId === this._drag?.id)) {
      this._pinch = null;
      this._drag = null;
      return true;
    }
    return false;
  }

  /** Кнопки скрыли: карточка предмета тоже ни к чему. */
  _onClean(on) {
    if (on) {
      this.app.state.clearSelection();
      if (this.app.state.compact) this.app.ui.side.close();
      this.hud.tip(''); // прежняя подсказка — про кнопки, которых уже нет
    }
    document.body.classList.toggle('walk-clean', on);
    if (!on) return;
    this.app.toast(this.app.state.coarse ? 'Слева ведите пальцем — идти, справа — смотреть. Глазок в углу вернёт кнопки' : 'Кнопки скрыты. H или глазок в углу — вернуть');
    if (!this.app.state.coarse) this.lock();
  }

  /** Панель «Вид»: что на экране, что в доме и редкие действия. */
  _panel() {
    const { state } = this.app;
    const st = state.settings;
    const { hidden } = this.view;
    const touch = state.coarse;
    const set = (key) => () => {
      state.setSetting(key, !st[key]);
      this.hud.sync();
    };
    const groups = hidden.groups;
    const full = document.fullscreenEnabled;
    return [
      {
        title: 'На экране',
        items: [
          touch && { id: 'joystick', label: 'Джойстик', icon: 'joystick', on: st.walkJoystick, run: set('walkJoystick') },
          touch && { id: 'buttons', label: 'Кнопки', icon: 'jump', on: st.walkButtons, run: set('walkButtons') },
          { id: 'hints', label: 'Подсказки', icon: 'chat', on: st.walkHints, run: set('walkHints') },
          { id: 'pick', label: 'Выбор предметов', icon: 'touch', on: st.walkPick, run: set('walkPick') },
          full && { id: 'full', label: document.fullscreenElement ? 'Обычный экран' : 'Весь экран', icon: 'fit', stay: true, run: () => this._fullscreen() },
        ],
      },
      {
        title: 'В доме',
        items: [
          ...Object.entries(HIDE_GROUPS).map(([id, g]) => ({ id, label: g.label, icon: g.icon, on: !groups.has(id), run: () => hidden.toggleGroup(id) })),
          !this.firstPerson && { id: 'upper', label: 'Этажи выше', icon: 'cut', on: !this.ceilingHidden, run: () => this.toggleCeiling() },
          hidden.count > 0 && { id: 'restore', label: `Вернуть скрытое: ${hidden.count}`, icon: 'undo', stay: true, run: () => hidden.showAll() },
        ],
      },
      {
        title: 'Сделать',
        items: [
          touch && { id: 'sit', label: 'Сесть', icon: 'chair', run: () => this.sit() },
          touch && { id: 'lie', label: 'Лечь', icon: 'bed', run: () => this.lie() },
          { id: 'home', label: 'В начало', icon: 'pin', run: () => this.respawn() },
          { id: 'clean', label: 'Скрыть всё', icon: 'eyeOff', run: () => this.hud.setClean(true) },
        ],
      },
    ];
  }

  async _fullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    } catch {
      this.app.toast('Браузер не разрешил полный экран', 'warn');
    }
    this.hud?.renderPanel();
  }

  keyDown(ev) {
    if (!this.active || !this.keyFocus || ev.ctrlKey || ev.metaKey || ev.altKey) return false;
    const c = ev.code;
    if (MOVE_KEYS.has(c)) {
      this.keys.add(c);
      return true;
    }
    // выделенный предмет: G — взять в руки
    if (c === 'KeyG' && !this.view.placer.active) {
      const sel = this.app.state.selection;
      if (sel.length === 1) this.view.edit.startMove(sel[0]);
      return true;
    }
    // выделен объект — R поворачивает его (как обещает справка), а не уносит в начало
    if (c === 'KeyR' && this.app.state.selection.length) return false;
    if (ev.repeat && ['Space', 'KeyE', 'KeyC', 'KeyZ', 'KeyV', 'KeyR', 'KeyM', 'KeyB', 'KeyH'].includes(c)) return true;
    switch (c) {
      case 'Space':
        this.jumpQueued = true;
        return true;
      case 'KeyE':
        this.action();
        return true;
      case 'KeyC':
        this.sit();
        return true;
      case 'KeyZ':
        this.lie();
        return true;
      case 'KeyV':
        this.toggleCamera();
        return true;
      case 'KeyR':
        this.respawn();
        return true;
      case 'KeyM':
        this.toggleLock();
        return true;
      case 'KeyB':
        this.openCatalog();
        return true;
      case 'KeyH':
        this.hud.setClean(!this.hud.clean);
        return true;
      case 'Escape':
        // первый Esc отдаёт курсор, второй — выходит из прогулки
        if (this.locked) this.unlock();
        else if (performance.now() - (this._unlockedAt ?? -1e4) > 250) this.stop();
        return true;
      default:
        // буквы инструментов плана (F, B, G…) в прогулке ничего не включают
        return c in TOOL_KEYS;
    }
  }

  keyUp(ev) {
    // на Mac, пока зажат Cmd, отпускание букв не приходит — отпускаем всё вместе с ним
    if (ev.code === 'MetaLeft' || ev.code === 'MetaRight') this.keys.clear();
    this.keys.delete(ev.code);
  }

  /** Каталог сбоку: курсор свободен, выбранный предмет окажется в руках. */
  openCatalog() {
    this.unlock();
    this.app.ui.side.open('catalog');
  }

  /** Окно потеряло фокус: отпустить клавиши и камеру — «отпускание» уже не придёт. */
  releaseInput() {
    this.keys.clear();
    this.jumpQueued = false;
    this._drag = null;
    this._joyTouch = null;
    this._pinch = null;
    this.hud?.moveFloat?.();
  }

  _input() {
    const k = this.keys;
    let f = this.joy.y;
    let s = this.joy.x;
    if (k.has('KeyW') || k.has('ArrowUp')) f += 1;
    if (k.has('KeyS') || k.has('ArrowDown')) f -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) s += 1;
    if (k.has('KeyA') || k.has('ArrowLeft')) s -= 1;
    const fw = this.cam.forward;
    const rt = this.cam.right;
    let x = fw.x * f + rt.x * s;
    let z = fw.z * f + rt.z * s;
    const m = Math.hypot(x, z);
    if (m > 1) {
      x /= m;
      z /= m;
    }
    const joyRun = Math.hypot(this.joy.x, this.joy.y) > 0.96 && this.app.state.coarse;
    const run = k.has('ShiftLeft') || k.has('ShiftRight') || this.runToggle || joyRun;
    const jump = this.jumpQueued;
    this.jumpQueued = false;
    // от первого лица тело поворачивается вслед за взглядом
    return { x, z, run, jump, faceYaw: this.firstPerson ? this.cam.yaw : null };
  }

  // ── Действия ───────────────────────────────────────────────────────────

  toggleCamera() {
    this.cam.firstPerson = !this.cam.firstPerson;
    if (this.cam.firstPerson) this.cam.pitch = 0.05;
    else this.cam.pitch = Math.max(0.25, this.cam.pitch);
    this._afterCamera();
  }

  _afterCamera() {
    const fp = this.cam.firstPerson;
    if (fp !== this._fp) {
      this._fp = fp;
      this.model.setFirstPerson(fp);
      this.hud.setCamera(fp);
      this.hud.renderPanel();
      if (this.ceilingHidden) this.view.applyCutaway();
    }
  }

  toggleCeiling() {
    this.ceilingHidden = !this.ceilingHidden;
    this.view.applyCutaway();
  }

  /** Что можно сделать рядом: дверь, сиденье, кровать. */
  _nearby() {
    const c = this.ctrl;
    if (c.mode === 'sit' || c.mode === 'lie') return { type: 'stand', key: 'E', text: 'Встать', short: 'Встать' };
    if (c.mode !== 'move') return null;
    const door = this._nearestDoor();
    const items = this._itemsHere();
    const seat = this._spot(items, 'sit', 0.7);
    const bed = this._spot(items, 'lie', 0.7);
    // дверь за спиной не перебивает стул, к которому подошли
    if (door && !((seat || bed) && door.facing < 0.2 && door.d > 0.7)) {
      const open = this.view.doors.isOpen(door.id);
      return { type: 'door', id: door.id, key: 'E', text: open ? 'Закрыть дверь' : 'Открыть дверь', short: open ? 'Закрыть' : 'Открыть' };
    }
    if (bed && (!seat || bed.item.type.startsWith('bed'))) return { type: 'lie', spot: bed, key: 'E', text: `Лечь: ${bed.name}`, short: 'Лечь' };
    if (seat) return { type: 'sit', spot: seat, key: 'E', text: `Сесть: ${seat.name}`, short: 'Сесть' };
    return null;
  }

  /** Ближайшее место сесть или лечь, до которого не мешает дотянуться стена. */
  _spot(items, kind, dist) {
    const c = this.ctrl;
    const ok = (s) => !this.world.wallBetween(c.pos, { x: s.point.x, z: s.point.y }, c.pos.y + 0.9, c.pos.y + 1.6);
    const spot = findSpot(items, { x: c.pos.x, y: c.pos.z }, kind, dist, ok);
    return spot && { ...spot, place: placeKey(spot.item), floorY: c.pos.y };
  }

  _nearestDoor() {
    const { project } = this.app;
    const c = this.ctrl;
    const lvl = this.levelId;
    const f = c.forward;
    let best = null;
    // ворота и калитка участка — такие же двери
    for (const it of project.items) {
      if (it.levelId !== SITE_LEVEL || !isFenceGate(it) || this.view.hidden.has({ kind: 'item', id: it.id })) continue;
      const dx = it.x - c.pos.x;
      const dz = it.y - c.pos.z;
      const d = Math.hypot(dx, dz);
      if (d > Math.max(1.8, it.w / 2 + 1)) continue;
      const facing = (dx * f.x + dz * f.z) / (d || 1);
      const score = d - 0.4 * facing;
      if (!best || score < best.score) best = { id: it.id, score, d, facing };
    }
    const walls = project.walls.filter((w) => w.levelId === lvl);
    if (!walls.length) return best;
    if (this._doorGeomsFor !== project) {
      this._doorGeomsFor = project;
      this._doorGeoms = new Map();
    }
    if (!this._doorGeoms.has(lvl)) this._doorGeoms.set(lvl, computeWallGeometry(walls));
    const geoms = this._doorGeoms.get(lvl);
    for (const o of project.openings) {
      if (o.kind !== 'door' || this.view.hidden.has({ kind: 'opening', id: o.id })) continue;
      const g = geoms.get(o.wallId);
      if (!g) continue;
      const q = pointOnWall(g, o.t);
      const dx = q.x - c.pos.x;
      const dz = q.y - c.pos.z;
      const d = Math.hypot(dx, dz);
      if (d > 1.5) continue;
      // впереди важнее, чем сзади
      const facing = (dx * f.x + dz * f.z) / (d || 1);
      const score = d - 0.4 * facing;
      if (!best || score < best.score) best = { id: o.id, score, d, facing };
    }
    return best;
  }

  _itemsHere() {
    const { project } = this.app;
    const lvl = this.levelId;
    const ground = groundLevel(project)?.id === lvl;
    return project.items.filter((it) => (it.levelId === lvl || (ground && it.levelId === SITE_LEVEL)) && !this.view.hidden.has({ kind: 'item', id: it.id }));
  }

  action() {
    if (!this.active) return;
    const n = this._nearby();
    if (!n) {
      this.app.toast('Рядом нет двери, сиденья или кровати');
      return;
    }
    if (n.type === 'stand') this.ctrl.standUp();
    else if (n.type === 'door') this.view.doors.toggle(n.id);
    else if (n.type === 'sit') this._rest('sit', n.spot);
    else if (n.type === 'lie') this._rest('lie', n.spot);
  }

  sit() {
    const c = this.ctrl;
    if (c.mode === 'sit' || c.mode === 'lie') return c.standUp();
    this._rest('sit', this._spot(this._itemsHere(), 'sit', 0.8));
  }

  lie() {
    const c = this.ctrl;
    if (c.mode === 'sit' || c.mode === 'lie') return c.standUp();
    this._rest('lie', this._spot(this._itemsHere(), 'lie', 0.8));
  }

  _rest(kind, spot) {
    if (kind === 'sit') this.ctrl.sitDown(spot);
    else this.ctrl.lieDown(spot);
    // из глаз — взгляд туда же, куда лицом сел, а не в спинку дивана
    if (spot && this.firstPerson && kind === 'sit') this.cam.yaw = spot.yaw;
  }

  // ── Кадр ───────────────────────────────────────────────────────────────

  update(dt) {
    if (!this.active) return;
    const c = this.ctrl;
    const ev = c.update(dt, this._input());
    if (ev.doorBump) {
      // упёрся в закрытую дверь — открыть её
      this._bump = this._bump?.id === ev.doorBump ? { id: ev.doorBump, t: this._bump.t + dt } : { id: ev.doorBump, t: 0 };
      if (this._bump.t > 0.25 && !this.view.doors.isOpen(ev.doorBump)) {
        this.view.doors.set(ev.doorBump, true);
        this._bump = null;
      }
    } else this._bump = null;

    // модель
    const root = this.model.root;
    root.position.set(c.pos.x, c.visualY, c.pos.z);
    root.rotation.y = c.yaw;
    const st = c.animState();
    this.model.apply(this.anim.update(dt, st));

    // камера
    this.model.eyeWorld(this._eye);
    this._head.set(c.pos.x, c.visualY + (st.mode === 'sit' || st.mode === 'sitFloor' ? 1.15 : st.mode.startsWith('lie') ? 0.6 : 1.55), c.pos.z);
    if (st.mode === 'sitFloor') this._head.y = c.visualY + 0.75;
    const fwd = c.forward;
    this._eye.x += fwd.x * 0.06;
    this._eye.z += fwd.z * 0.06;
    // соседние сетки обновляем, когда отошли на метр или прошло полсекунды (дом могли поменять)
    const now = performance.now();
    if (!this._near || now - this._nearAt > 500 || this._nearFrom.distanceTo(this._head) > 1) {
      this._near = this.view.near(this._head);
      this._nearAt = now;
      this._nearFrom = this._head.clone();
    }
    this.cam.update(dt, this._head, this._eye, this._near);
    // стоит на месте — тень прежняя, пересчитывать её каждый кадр незачем (дыхание — дважды в секунду)
    this.stirring = c.speed > 0.02 || !c.grounded || c.yaw !== this._yaw0 || st.mode !== this._mode0 || now - (this._stirAt || 0) > 500;
    if (this.stirring) this._stirAt = now;
    this._yaw0 = c.yaw;
    this._mode0 = st.mode;
    // камера вплотную — манекен полупрозрачный, чтобы не загораживал вид (с запасом, без мигания)
    const ghost = !this.firstPerson && (this._ghost ? this.cam.curDist < 1.05 : this.cam.curDist < 0.85);
    if (ghost !== this._ghost) this.model.setGhost((this._ghost = ghost));

    // этаж под ногами — активный на плане; смена — только если держится ~0,15 с,
    // чтобы на границе (порог, верх лестницы) этажи не переключались туда-сюда
    const lvl = this.world.levelAt(c.pos.y, c.pos.x, c.pos.z);
    if (lvl && lvl !== this.levelId && c.grounded) {
      this._lvlHold = this._lvlHold?.id === lvl ? { id: lvl, t: this._lvlHold.t + dt } : { id: lvl, t: 0 };
      if (this._lvlHold.t >= 0.15) {
        this.levelId = lvl;
        this._lvlHold = null;
        if (lvl !== this.app.state.activeLevelId) this.app.state.setLevel(lvl);
      }
    } else this._lvlHold = null;

    // подсказки
    const n = this._nearby();
    this.hud.setPrompt(n);
    const lv = getLevel(this.app.project, this.levelId);
    const place = c.grounded && this.world.outsideAt(c.pos.x, c.pos.z, c.pos.y) ? 'Участок' : lv?.name || 'Участок';
    const what = { stand: 'стоит', walk: 'идёт', run: 'бежит', climb: 'шагает по ступеням', air: 'в прыжке', mantle: 'залезает', sit: 'сидит', sitFloor: 'сидит на полу', lie: 'лежит', lieFloor: 'лежит на полу' }[st.mode] || '';
    this.hud.setStatus(this.keyFocus || this.app.state.coarse ? `${place} · ${what}` : 'Клавиши у плана · клик по 3D — идти');
    this._emitPosition();
  }

  _emitPosition(force = false) {
    const now = performance.now();
    if (!force && now - this._lastEmit < 90) return;
    this._lastEmit = now;
    const c = this.ctrl;
    this.app.bus.emit('character:moved', { active: true, x: c.pos.x, y: c.pos.z, yaw: c.yaw, levelId: this.levelId, viewYaw: this.cam.yaw, firstPerson: this.firstPerson });
  }
}

/** Место и размер предмета одной строкой: сдвинули или повернули — строка другая. */
function placeKey(it) {
  return [it.type, it.levelId, it.x, it.y, it.w, it.d, it.h, it.rotation || 0, it.elevation || 0].join('|');
}
