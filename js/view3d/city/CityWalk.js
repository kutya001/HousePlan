/**
 * Прогулка и полёт по городу: тот же манекен, что в доме (клавиши, джойстик, камера, панель «Вид»),
 * но мир — рельеф и здания вокруг, а вместо этажей и дверей — улицы.
 */
import { CharacterMode } from '../character/CharacterMode.js';
import { CityWorld } from './CityWorld.js';
import { cityBounds } from '../../model/city.js';
import * as THREE from 'three';

const EDGE = 5; // м: ближе к краю карты не подпускаем
const FAR_CAMERA = 30; // м: в городе камеру можно отвести дальше, чем в доме

export class CityWalk extends CharacterMode {
  constructor(city, app) {
    super({
      app,
      renderer: city.renderer,
      scene: city.scene,
      camera: city.camera,
      container: { parentElement: city.host },
      // в городе нечего прятать, ставить и мерить
      hidden: { count: 0, groups: new Set(), has: () => false },
      placer: { active: false },
      edit: { move: null },
      ruler: { active: false },
      near: () => true,
      pickRef: () => null,
      applyCutaway: () => {},
      _pick: (e) => city.on.select(city.pick(e.clientX, e.clientY)?.id || null),
      onWalkEnd: () => city._walkEnded(this.ctrl.pos),
    });
    this.city = city;
    this.inCity = true;
  }

  start(opts) {
    super.start(opts);
    this.cam.maxDist = FAR_CAMERA;
    // над улицей — как велосипед, с высоты — как самолёт: иначе город не облететь
    this.ctrl.flySpeed = () => 9 + Math.min(140, this.height * 0.45);
  }

  /** Высота над землёй, м. */
  get height() {
    const p = this.ctrl.pos;
    return Math.max(0, p.y - this.city.ground(p.x, p.z));
  }

  _buildWorld() {
    const { city } = this;
    return new CityWorld(city.doc, city.ground, (id) => {
      const { mesh } = city.houses.get(id) || {};
      if (!mesh) return null;
      mesh.userData.top ??= new THREE.Box3().setFromObject(mesh).max.y;
      return { outline: mesh.userData.outline, top: mesh.userData.top };
    });
  }

  spawnPoint() {
    return this.home;
  }

  teleport(at) {
    if (this.active) this._placeAt(at);
  }

  /** Встать на землю в точке; в полёте — остаться на той же высоте. */
  _placeAt(sp) {
    this.home ||= sp;
    const b = cityBounds(this.city.doc.meta);
    const x = Math.min(b.maxX - EDGE, Math.max(b.minX + EDGE, sp.x));
    const y = Math.min(b.maxY - EDGE, Math.max(b.minY + EDGE, sp.y));
    const up = this.flying ? this.height : 0;
    this.world.reset();
    this.world.focus(x, y);
    this.ctrl.place(x, y, this.city.ground(x, y) + 0.4);
    this.ctrl.pos.y += up;
    this.ctrl.visualY = this.ctrl.pos.y;
    if (sp.yaw != null) this.cam.yaw = sp.yaw;
    this.ctrl.yaw = this.cam.yaw;
    this.cam.pivot.set(0, 0, 0);
    this.cam.curDist = this.cam.dist;
    this._street = null;
  }

  stop(silent) {
    super.stop(silent);
    this.home = null;
  }

  update(dt) {
    const c = this.ctrl;
    const b = cityBounds(this.city.doc.meta);
    c.pos.x = Math.min(b.maxX - EDGE, Math.max(b.minX + EDGE, c.pos.x));
    c.pos.z = Math.min(b.maxY - EDGE, Math.max(b.minY + EDGE, c.pos.z));
    if (this.world.focus(c.pos.x, c.pos.z)) c.setWorld(this.world);
    super.update(dt);
  }

  _tileKey() {
    const { tile } = this.city.doc.meta;
    const p = this.ctrl.pos;
    return `${Math.floor(p.x / tile)}_${Math.floor(p.z / tile)}`;
  }

  _obstacles() {
    // в полёте стены камеру не держат, пока манекен сам не внутри дома: тогда город виден изнутри, а не стена снаружи
    return (from, dir, far) => this.world.clear(from, dir, far, { groundOnly: this.flying && !this.world.inside(from) });
  }

  _emitPosition() {}

  _itemsHere() {
    return [];
  }

  _nearby() {
    return ['sit', 'lie'].includes(this.ctrl.mode) ? { type: 'stand', key: 'E', text: 'Встать', short: 'Встать' } : null;
  }

  keyDown(ev) {
    // каталог и перенос предметов — только в доме; выделенное там поворачивать отсюда нельзя
    if (this.active && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
      if (['KeyB', 'KeyG'].includes(ev.code) || (ev.code === 'KeyE' && !this._nearby())) return true;
      if (ev.code === 'KeyR') {
        if (!ev.repeat) this.respawn();
        return true;
      }
    }
    return super.keyDown(ev);
  }

  /** Строка «где я»: улица, высота и что делает. */
  _whereAmI(dt, st) {
    this.hud.setPrompt(this._nearby());
    const now = performance.now();
    if (!this._street || now - this._street.at > 700) this._street = { at: now, name: this._streetName() };
    const what = { stand: 'стоит', walk: 'идёт', run: 'бежит', climb: 'идёт', air: 'в прыжке', mantle: 'залезает', sitFloor: 'сидит', lieFloor: 'лежит' }[st.mode];
    const place = this._street.name || this.city.doc.meta.name;
    const kmh = Math.round(this.ctrl.speed * 3.6);
    this.hud.setStatus(this.flying ? `${place} · ${Math.round(this.height)} м над землёй · ${kmh} км/ч` : `${place} · ${what || 'идёт'}`);
  }

  /** Ближайшая улица с названием, иначе — населённый пункт. */
  _streetName() {
    const { doc } = this.city;
    const p = this.ctrl.pos;
    let best = { d: 60, name: '' };
    for (const r of doc.tiles.get(this._tileKey())?.roads || []) {
      if (!r.name) continue;
      for (let i = 1; i < r.points.length; i++) {
        const [a, b] = [r.points[i - 1], r.points[i]];
        const l2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2 || 1;
        const t = Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.z - a.y) * (b.y - a.y)) / l2));
        const d = Math.hypot(a.x + (b.x - a.x) * t - p.x, a.y + (b.y - a.y) * t - p.z);
        if (d < best.d) best = { d, name: r.name };
      }
    }
    if (best.name) return best.name;
    let near = { d: 5000, name: '' };
    for (const q of doc.meta.places || []) {
      const d = Math.hypot(q.x - p.x, q.y - p.z);
      if (d < near.d) near = { d, name: q.n };
    }
    return near.name;
  }

  _startTip(touch) {
    return touch ? 'Джойстик — идти, палец по экрану — смотреть. «Полёт» — лететь сквозь стены' : 'W A S D — идти, Shift — бегом, мышь — смотреть. F — полёт сквозь стены, Esc — закончить';
  }

  _panel() {
    const [screen, , act] = super._panel();
    const pick = screen.items.find((i) => i?.id === 'pick');
    pick.label = 'Выбор зданий';
    return [screen, act];
  }
}
