/**
 * Режим прогулки манекеном: связывает модель, анимацию, физику, камеру,
 * двери и интерфейс. Во время прогулки дом можно править как обычно:
 * клик по объекту выделяет его (свойства, удаление, поворот — те же),
 * план рядом показывает, где стоит манекен.
 * Enter — полёт сквозь стены и обратно, как в играх: пробел — выше, Shift — ниже, W дважды — быстрее. Прогулка по городу (view3d/city/CityWalk.js) — этот же режим
 * со своим миром, точкой появления и панелью.
 */
import { propsKey } from '../../model/itemProps.js';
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
import { SITE_LEVEL, getLevel, groundLevel, repeatOf, storeyNumber } from '../../model/project.js';
import { inCabin, isGlassLift, isLift, liftStops, shaftKey } from '../../geometry/lift.js';
import { setLiftSign } from '../liftSign.js';
import { TOOL_KEYS } from '../../app/shortcuts.js';
import { HIDE_GROUPS } from '../HiddenObjects.js';
import { onBack } from '../../ui/dismiss.js';

const MOVE_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight']);

const FORWARD = new Set(['KeyW', 'ArrowUp']);
const TWICE = 320; // мс между нажатиями «вперёд»: побежал
const AGAIN = 450; // мс: второй Enter подряд взлёт не отменяет — кто-то жмёт один раз, кто-то дважды
/** Когда нажали, а не когда дошли руки: картинка подвисла — два быстрых нажатия всё равно быстрые. */
const pressedAt = (ev) => ev.timeStamp || performance.now();

export class CharacterMode {
  constructor(view) {
    this.view = view;
    this.app = view.app;
    this.active = false;
    this.keys = new Set();
    this.joy = { x: 0, y: 0 };
    this.lift = 0; // полёт кнопками телефона: 1 — вверх, −1 — вниз
    this.runToggle = false;
    this.sprint = false; // «вперёд» нажали дважды и держат
    this.jumpQueued = false;
    this.ceilingHidden = false; // потолок на месте, камера держится под ним; «Вид» → «Этажи выше» прячет
    this._head = new THREE.Vector3();
    this._eye = new THREE.Vector3();
    this._lastEmit = 0;
    this._bind();
  }

  /** Дом, по которому гуляем: двери, лифты, мебель. */
  get project() {
    return this.app.project;
  }

  /** Где манекен в плане этого дома (в городе дом стоит со сдвигом). */
  _local() {
    return this.ctrl.pos;
  }

  /** Манекен на другом этаже: он же — активный на плане. */
  _levelChanged() {
    if (this.levelId !== this.app.state.activeLevelId) this.app.state.setLevel(this.levelId);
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
    // пролетая снаружи, видим дом целиком — с крышей и всеми этажами
    return this.active && this.ceilingHidden && !this.firstPerson && !(this.flying && !this._indoors);
  }

  get flying() {
    return !!this.ctrl?.flying;
  }

  /** Полёт сквозь стены ↔ обычная прогулка. */
  toggleFly(on = !this.flying) {
    if (!this.active || on === this.flying) return;
    this.ctrl.setFlying(on);
    this.lift = 0;
    // бежал с Shift и взлетел — вниз не тянет, приземлился с Shift — не бежит
    for (const c of ['Space', 'KeyC', 'ShiftLeft', 'ShiftRight']) this.keys.delete(c);
    this.jumpQueued = false;
    if (on) this.ctrl.vy = 2.5; // чуть приподняться: видно, что режим сменился
    this.hud.setFlying(on);
    this.hud.renderPanel();
    this.hud.tip(on ? this._flyTip() : 'Обычная прогулка: стены снова настоящие', on ? 6000 : 2500);
    this._indoors = null;
    this.view.applyCutaway();
  }

  _flyTip() {
    return this.app.state.coarse ? 'Полёт: джойстик — лететь, кнопки справа — выше и ниже. Стены не мешают' : 'Полёт: W A S D — лететь, пробел — выше, Shift — ниже, W два раза — быстрее. Стены не мешают. Enter — обратно на ноги';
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
    this.sprint = false;
    this.jumpQueued = false;
    // смотрим туда же, куда смотрела камера (точка у входа повернёт лицом к дому)
    const dir = new THREE.Vector3();
    this.view.camera.getWorldDirection(dir);
    this.cam.yaw = Math.atan2(dir.x, dir.z);
    this._placeAt(at ? { ...at, levelId: app.state.activeLevelId } : this.spawnPoint());

    const touch = app.state.coarse;
    this.hud = new WalkHUD(this.view.container.parentElement, {
      touch,
      city: this.inCity,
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
        fly: () => this.toggleFly(),
        lift: (v) => (this.lift = v),
        move: (x, y) => (this.joy = { x, y }),
        lock: () => this.toggleLock(),
        catalog: () => this.openCatalog(),
        clean: (on) => this._onClean(on),
        panel: (on) => on && this.unlock(),
      },
    });
    this.hud.setCamera(false);
    this.hud.setHidden(this.view.hidden.count);
    this.hud.tip(this._startTip(touch), 7000);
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
    this._offFull = app.bus.on('fullscreen:changed', () => this.hud?.renderPanel());
    this.lock();
  }

  _startTip(touch) {
    const { app } = this;
    return touch
      ? app.state.settings.walkJoystick
        ? 'Джойстик — идти, до края — бегом. Палец по экрану — смотреть. Мешают кнопки или мебель — «Вид»'
        : 'Ведите пальцем слева — идти, справа — смотреть'
      : app.state.settings.walkLock
        ? 'Кликните по 3D — мышь станет взглядом. W два раза — бег, Enter — взлететь, H — скрыть кнопки, Esc или M — вернуть курсор'
        : 'Тяните мышью — осмотреться, W два раза — бег, Enter — взлететь, клик — выбрать объект и править его. Двери открываются сами, если в них упереться';
  }

  stop(silent = false) {
    if (!this.active) return;
    this.unlock();
    this._forget?.();
    this._offFull?.();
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
    this.lift = 0;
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
    const maxY = sp.onSite ? this.world.groundAt(sp.x, sp.y) + 0.4 : this.view.floorOf(sp.levelId || state.activeLevelId) + 0.3;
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
    this._ride = null;
    this._syncStorey();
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
    const { fullscreen } = this.app;
    const wide = fullscreen.wanted;
    return [
      {
        title: 'На экране',
        items: [
          touch && { id: 'joystick', label: 'Джойстик', icon: 'joystick', on: st.walkJoystick, run: set('walkJoystick') },
          touch && { id: 'buttons', label: 'Кнопки', icon: 'jump', on: st.walkButtons, run: set('walkButtons') },
          { id: 'hints', label: 'Подсказки', icon: 'chat', on: st.walkHints, run: set('walkHints') },
          { id: 'pick', label: 'Выбор предметов', icon: 'touch', on: st.walkPick, run: set('walkPick') },
          fullscreen.canToggle && { id: 'full', label: wide ? 'Обычный экран' : 'Весь экран', icon: 'fit', stay: true, run: () => fullscreen.set(!wide) },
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
          { id: 'fly', label: 'Полёт сквозь стены', icon: 'fly', on: this.flying, run: () => this.toggleFly() },
          touch && { id: 'sit', label: 'Сесть', icon: 'chair', run: () => this.sit() },
          touch && { id: 'lie', label: 'Лечь', icon: 'bed', run: () => this.lie() },
          { id: 'home', label: 'В начало', icon: 'pin', run: () => this.respawn() },
          { id: 'clean', label: 'Скрыть всё', icon: 'eyeOff', run: () => this.hud.setClean(true) },
        ],
      },
    ];
  }

  keyDown(ev) {
    if (!this.active || !this.keyFocus || ev.ctrlKey || ev.metaKey || ev.altKey) return false;
    const c = ev.code;
    if (MOVE_KEYS.has(c)) {
      if (FORWARD.has(c) && !ev.repeat && !this.keys.has(c)) {
        const now = pressedAt(ev);
        if (now - (this._forwardAt ?? -1e4) < TWICE) this.sprint = true;
        this._forwardAt = now;
      }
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
    if (c === 'Enter' || c === 'NumpadEnter') {
      if (this.hud?.floors) return false; // этаж лифта выбирают с клавиатуры
      const now = pressedAt(ev);
      if (!ev.repeat && now - (this._flyAt ?? -1e4) > AGAIN) {
        this._flyAt = now;
        this.toggleFly();
      }
      return true;
    }
    // в полёте пробел и C держат: выше и ниже
    if (this.flying && (c === 'Space' || c === 'KeyC')) {
      this.keys.add(c);
      return true;
    }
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
        if (this.hud?.floors) this.hud.closeFloors();
        else if (this.locked) this.unlock();
        else if (performance.now() - (this._unlockedAt ?? -1e4) > 250) this.stop();
        return true;
      default:
        // буквы инструментов плана (P, D, O…) в прогулке ничего не включают
        return c in TOOL_KEYS;
    }
  }

  keyUp(ev) {
    // на Mac, пока зажат Cmd, отпускание букв не приходит — отпускаем всё вместе с ним
    if (ev.code === 'MetaLeft' || ev.code === 'MetaRight') this.keys.clear();
    this.keys.delete(ev.code);
    if (!this.keys.has('KeyW') && !this.keys.has('ArrowUp')) this.sprint = false;
  }

  /** Каталог сбоку: курсор свободен, выбранный предмет окажется в руках. */
  openCatalog() {
    this.unlock();
    this.app.ui.side.open('catalog');
  }

  /** Окно потеряло фокус: отпустить клавиши и камеру — «отпускание» уже не придёт. */
  releaseInput() {
    this.keys.clear();
    this.sprint = false;
    this.jumpQueued = false;
    this.lift = 0;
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
    // Shift пешком — бег, в полёте — вниз
    const shift = k.has('ShiftLeft') || k.has('ShiftRight');
    const run = this.sprint || (shift && !this.flying) || this.runToggle || joyRun;
    const jump = this.jumpQueued;
    this.jumpQueued = false;
    // от первого лица тело поворачивается вслед за взглядом
    const y = this.lift + (k.has('Space') ? 1 : 0) - (k.has('KeyC') || (shift && this.flying) ? 1 : 0);
    return { x, y, z, run, jump, faceYaw: this.firstPerson ? this.cam.yaw : null };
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
    if (c.flying) return null;
    if (c.mode === 'sit' || c.mode === 'lie') return { type: 'stand', key: 'E', text: 'Встать', short: 'Встать' };
    if (c.mode !== 'move') return null;
    const lift = this._ride ? null : this._liftHere();
    if (this._ride || this.hud?.floors) return null;
    if (lift?.inside) return { type: 'floors', item: lift.item, key: 'E', text: 'Выбрать этаж', short: 'Этаж' };
    const door = this._nearestDoor();
    const items = this._itemsHere();
    const seat = this._spot(items, 'sit', 0.7);
    const bed = this._spot(items, 'lie', 0.7);
    // дверь за спиной не перебивает стул, к которому подошли
    if (door && !((seat || bed) && (door.window || (door.facing < 0.2 && door.d > 0.7)))) {
      const open = this.view.doors.isOpen(door.id);
      if (door.window) return { type: 'door', id: door.id, key: 'E', text: open ? 'Закрыть окно' : 'Открыть окно', short: open ? 'Закрыть' : 'Окно' };
      return { type: 'door', id: door.id, key: 'E', text: door.lift ? (open ? 'Закрыть лифт' : 'Вызвать лифт') : open ? 'Закрыть дверь' : 'Открыть дверь', short: door.lift && !open ? 'Лифт' : open ? 'Закрыть' : 'Открыть' };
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
    const { project } = this;
    const at = this._local();
    const lvl = this.levelId;
    const f = this.ctrl.forward;
    let best = null;
    // ворота и калитка участка — такие же двери
    for (const it of project.items) {
      if (it.levelId !== SITE_LEVEL || !isFenceGate(it) || this.view.hidden.has({ kind: 'item', id: it.id })) continue;
      const dx = it.x - at.x;
      const dz = it.y - at.z;
      const d = Math.hypot(dx, dz);
      if (d > Math.max(1.8, it.w / 2 + 1)) continue;
      const facing = (dx * f.x + dz * f.z) / (d || 1);
      const score = d - 0.4 * facing;
      if (!best || score < best.score) best = { id: it.id, score, d, facing };
    }
    for (const it of project.items) {
      if (it.levelId !== lvl || !isLift(it) || this.view.hidden.has({ kind: 'item', id: it.id })) continue;
      const r = ((it.rotation || 0) * Math.PI) / 180;
      const dx = it.x - (Math.sin(r) * it.d) / 2 - at.x;
      const dz = it.y + (Math.cos(r) * it.d) / 2 - at.z;
      const d = Math.hypot(dx, dz);
      const facing = (dx * f.x + dz * f.z) / (d || 1);
      const score = d - 0.4 * facing;
      if (d < 1.7 && (!best || score < best.score)) best = { id: it.id, score, d, facing, lift: true };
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
      const window = o.kind === 'window';
      if (o.kind !== 'door' && !(window && this.view.doors.nodes.has(o.id))) continue;
      if (this.view.hidden.has({ kind: 'opening', id: o.id })) continue;
      const g = geoms.get(o.wallId);
      if (!g) continue;
      const q = pointOnWall(g, o.t);
      const dx = q.x - at.x;
      const dz = q.y - at.z;
      const d = Math.hypot(dx, dz);
      if (d > (window ? 1.1 + o.width / 4 : 1.5)) continue;
      // впереди важнее, чем сзади
      const facing = (dx * f.x + dz * f.z) / (d || 1);
      if (window && facing < 0.6) continue; // окно открывают, глядя на него
      const score = d - 0.4 * facing + (window ? 0.5 : 0);
      if (!best || score < best.score) best = { id: o.id, score, d, facing, window };
    }
    return best;
  }

  // ── Лифт ───────────────────────────────────────────────────────────────

  /** Лифт этого этажа, в кабине которого стоит манекен. */
  _liftHere() {
    const at = this._local();
    const p = { x: at.x, y: at.z };
    const item = this.project.items.find((it) => isLift(it) && it.levelId === this.levelId && inCabin(it, p));
    return item ? { item, inside: true } : null;
  }

  /** Кнопки этажей на экране; одна остановка — ехать некуда. */
  chooseFloor(item) {
    const stops = liftStops(this.project, item);
    if (stops.length < 2) return void this.app.toast('Лифту некуда ехать: поставьте его на то же место на других этажах');
    const here = stops.findIndex((s) => s.levelId === this.levelId && s.storey === this.storey);
    this.unlock();
    this.hud.openFloors(stops.map((s) => s.label), here, (i) => i !== here && this.rideTo(item, stops[i]));
  }

  /** Поехали: двери закрываются, табло считает этажи, кабина открывается на нужном. */
  rideTo(item, stop) {
    const from = storeyNumber(this.project, this.levelId, this.storey);
    const to = storeyNumber(this.project, stop.levelId, stop.storey);
    this.view.doors.set(item.id, false);
    this.ctrl.vel = { x: 0, z: 0 };
    // до пятого этажа — пара секунд, до пятидесятого — не дольше семи
    this._ride = { item, stop, from, to, t: 0, time: Math.min(7, 1.2 + Math.abs(to - from) * 0.35) };
    // в прозрачной кабине едут по-настоящему: этажи проплывают мимо
    const lift = isGlassLift(item) && this.view.doors.motion.stop(item.id, this.storey);
    if (lift) Object.assign(this._ride, { car: lift.car, at: stop.y });
  }

  /** Поездка в панорамной кабине: манекен поднимается вместе с ней, а не переставляется в конце. */
  _glassRide(r) {
    const c = this.ctrl;
    const { motion } = this.view.doors;
    // план поправили на ходу — кабина в новой сцене другая, а едет туда же
    const car = motion.cars.get(r.car.key);
    if (!car) return void (this._ride = null);
    if (!r.started) r.dy = c.pos.y - car.y;
    r.started = true;
    r.car = car;
    car.ridden = true;
    motion.send(car, r.at);
    c.carried = r.car.y + r.dy;
    const here = storeyNumber(this.project, this.levelId, this.storey);
    this.hud.tip(`${r.to > r.from ? '▲' : '▼'} ${here} этаж`.replace('-', '−'), 900);
    if (!motion.at(r.car, r.at)) return;
    r.car.ridden = false;
    c.carried = null;
    c.pos.y = c.visualY = r.at + r.dy;
    c.safe = { ...c.pos };
    c.grounded = true;
    c.support = null;
    this._arrive(r);
  }

  /** Приехали: этаж под ногами, его двери — открыть. */
  _arrive(r) {
    this._ride = null;
    this.levelId = r.stop.levelId;
    this._lvlHold = null;
    this._near = null;
    this._syncStorey();
    this._levelChanged();
    this.view.doors.set(r.stop.item.id, true);
    setLiftSign(shaftKey(r.item), r.stop.label);
    this.hud.tip(`${this._floorName()} — приехали`, 1800);
    this._emitPosition(true);
  }

  _rideStep(dt) {
    const r = this._ride;
    if (!r.started && this.view.doors.amount(r.item.id) > 0.02) return;
    if (r.car) return this._glassRide(r);
    r.t += dt;
    const k = Math.min(1, r.t / r.time);
    const n = Math.round(r.from + (r.to - r.from) * k * k * (3 - 2 * k));
    this.hud.tip(`${r.to > r.from ? '▲' : '▼'} ${n || 1} этаж`.replace('-', '−'), 900);
    if (k < 1) return;
    // кабины на всех этажах одинаковые: переставляем манекена на то же место в другой
    const c = this.ctrl;
    const y = r.stop.y - this.view.floorOf(this.levelId);
    c.pos.x += r.stop.item.x - r.item.x;
    c.pos.z += r.stop.item.y - r.item.y;
    c.pos.y += y;
    c.visualY = c.pos.y;
    c.safe = { ...c.pos };
    c.vy = 0;
    this.cam.pivot.y += y;
    this.view.camera.position.y += y;
    this._arrive(r);
  }

  /** Повтор типового этажа, на котором стоит манекен, — настоящий: с дверями и мебелью. */
  _syncStorey() {
    this.storey = this.world.storeyAt?.(this.ctrl.pos.y, this.levelId) ?? 0;
    if (this.levelId) this.view.setStorey?.(this.levelId, this.storey);
  }

  /** Название этажа под ногами: у типового — номер. */
  _floorName() {
    const { project } = this;
    const lv = getLevel(project, this.levelId);
    if (!lv) return 'Дом';
    return repeatOf(project, lv) > 1 ? `${storeyNumber(project, lv.id, this.storey)} этаж` : lv.name;
  }

  _itemsHere() {
    const { project } = this;
    const lvl = this.levelId;
    const ground = groundLevel(project)?.id === lvl;
    return project.items.filter((it) => (it.levelId === lvl || (ground && it.levelId === SITE_LEVEL)) && !this.view.hidden.has({ kind: 'item', id: it.id }));
  }

  action() {
    if (!this.active || this.flying) return;
    const n = this._nearby();
    if (!n) {
      this.app.toast('Рядом нет двери, окна, сиденья или кровати');
      return;
    }
    if (n.type === 'stand') this.ctrl.standUp();
    else if (n.type === 'floors') this.chooseFloor(n.item);
    else if (n.type === 'door') this.view.doors.toggle(n.id);
    else if (n.type === 'sit') this._rest('sit', n.spot);
    else if (n.type === 'lie') this._rest('lie', n.spot);
  }

  sit() {
    const c = this.ctrl;
    if (c.flying) return;
    if (c.mode === 'sit' || c.mode === 'lie') return c.standUp();
    this._rest('sit', this._spot(this._itemsHere(), 'sit', 0.8));
  }

  lie() {
    const c = this.ctrl;
    if (c.flying) return;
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
    if (this._ride) this._rideStep(dt);
    if (!this._ride) c.carried = null;
    const input = this._input();
    const ev = c.update(dt, this._ride ? { ...input, x: 0, y: 0, z: 0, jump: false } : input);
    // опустился до земли — встал на ноги
    if (c.flying && c.landed && input.y < 0) {
      c.pos.y += 0.5; // пол дома чуть выше земли города
      this.toggleFly(false);
    }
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
    if (this.firstPerson) st.thrust = 0; // из глаз тело не наклоняется — взгляд не ныряет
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
    this.cam.through = c.flying; // камера, как и манекен, проходит сквозь перекрытия
    this.cam.floorAt = c.flying ? (x, z) => this.world.flyFloor?.(x, z, c.pos.y) ?? this.world.groundAt(x, z) : null;
    this.cam.update(dt, this._head, this._eye, this._near && this._obstacles());
    // стоит на месте — тень прежняя, пересчитывать её каждый кадр незачем (дыхание — дважды в секунду)
    this.stirring = c.speed > 0.02 || !c.grounded || c.yaw !== this._yaw0 || st.mode !== this._mode0 || now - (this._stirAt || 0) > 500;
    if (this.stirring) this._stirAt = now;
    this._yaw0 = c.yaw;
    this._mode0 = st.mode;
    // камера вплотную — манекен полупрозрачный, чтобы не загораживал вид (с запасом, без мигания)
    const ghost = !this.firstPerson && (this._ghost ? this.cam.curDist < 1.05 : this.cam.curDist < 0.85);
    if (ghost !== this._ghost) this.model.setGhost((this._ghost = ghost));

    this._whereAmI(dt, st);
    this._emitPosition();
  }

  /** Что мешает камере: соседние сетки дома. */
  _obstacles() {
    return this._near;
  }

  /** Этаж, подсказка действия рядом и строка «где я». */
  _whereAmI(dt, st) {
    const c = this.ctrl;
    this._trackLevel(dt);

    if (c.flying) {
      const under = Number.isFinite(this.world.ceilingAt(c.pos.x, c.pos.z, c.pos.y + 1));
      if (under !== this._indoors) {
        this._indoors = under;
        this.view.applyCutaway();
      }
    }

    // подсказки
    const n = this._nearby();
    this.hud.setPrompt(n);
    const name = this._floorName();
    const place = c.flying ? (this._indoors ? name : `Высота ${Math.max(0, c.pos.y).toFixed(1).replace('.', ',')} м`) : c.grounded && this.world.outsideAt(c.pos.x, c.pos.z, c.pos.y) ? 'Участок' : this.levelId ? name : 'Участок';
    const what = { stand: c.support?.belt ? 'едет' : 'стоит', walk: 'идёт', run: 'бежит', climb: 'шагает по ступеням', air: 'в прыжке', fly: 'летит', mantle: 'залезает', sit: 'сидит', sitFloor: 'сидит на полу', lie: 'лежит', lieFloor: 'лежит на полу' }[st.mode] || '';
    this.hud.setStatus(this.keyFocus || this.app.state.coarse ? `${place} · ${what}` : 'Клавиши у плана · клик по 3D — идти');
  }

  /**
   * Этаж под ногами — активный на плане; смена — только если держится ~0,15 с,
   * чтобы на границе (порог, верх лестницы) этажи не переключались туда-сюда.
   */
  _trackLevel(dt) {
    const c = this.ctrl;
    const lvl = this.world.levelAt(c.pos.y, c.pos.x, c.pos.z);
    if (lvl && lvl !== this.levelId && (c.grounded || c.flying)) {
      this._lvlHold = this._lvlHold?.id === lvl ? { id: lvl, t: this._lvlHold.t + dt } : { id: lvl, t: 0 };
      if (this._lvlHold.t >= 0.15) {
        this.levelId = lvl;
        this._lvlHold = null;
        this._syncStorey();
        this._near = null;
        this._levelChanged();
      }
    } else this._lvlHold = null;
    if (lvl === this.levelId && this.world.storeyAt && this.world.storeyAt(c.pos.y, lvl) !== this.storey && (c.grounded || c.flying)) {
      this._syncStorey();
      this._near = null;
    }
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
  return [it.type, it.levelId, it.x, it.y, it.w, it.d, it.h, it.rotation || 0, it.elevation || 0, propsKey(it)].join('|');
}
