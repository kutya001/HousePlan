/**
 * Прогулка и полёт по городу: тот же манекен, что в доме (клавиши, джойстик, камера, панель «Вид»),
 * но мир — рельеф и здания вокруг. В любое здание можно войти: двери, лестницы, лифт, окна и мебель —
 * как в доме, только дом этот — открытое здание (CityInterior).
 */
import { CharacterMode } from '../character/CharacterMode.js';
import { CityWorld } from './CityWorld.js';
import { CITY_KINDS, cityBounds } from '../../model/city.js';
import * as THREE from 'three';

const EDGE = 5; // м: ближе к краю карты не подпускаем
const NO_DOORS = { nodes: new Map(), isOpen: () => false, passable: () => false, amount: () => 0, set() {}, toggle() {} };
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
      get doors() {
        return city.interior.doors || NO_DOORS;
      },
      near: (p) => (this.within ? city.interior.near(p) : []),
      pickRef: () => null,
      applyCutaway: () => city.interior.applyCutaway(),
      floorOf: (id) => city.interior.floorOf(id),
      setStorey: (id, k) => city.interior.setStorey(id, k),
      _pick: (e) => city._click(e),
      onWalkEnd: () => city._walkEnded(this.ctrl.pos),
    });
    this.city = city;
    this.inCity = true;
    this.within = false; // манекен внутри открытого здания
    this.levelId = null;
  }

  /** Здание, в которое вошли или к которому подошли. */
  get project() {
    return this.city.interior.project;
  }

  _local() {
    const a = this.city.interior.active;
    const p = this.ctrl.pos;
    return a ? { x: p.x - a.origin.x, z: p.z - a.origin.y } : p;
  }

  /** Этажи выше прячем, только когда манекен сам внутри. */
  get cutaway() {
    return this.active && this.within && this.ceilingHidden && !this.firstPerson;
  }

  _levelChanged() {
    this.city.interior.applyCutaway();
  }

  /** Здание открылось или закрылось: тела вокруг — новые, манекен на месте. */
  interiorChanged() {
    this._ride = null;
    this._near = null;
    this._lvlHold = null;
    this.hud?.closeFloors();
    if (!this.active) return;
    const was = this.ctrl.anchor?.spot && !this.city.interior.active;
    this.world.setInner(this.city.interior.active);
    const p = this.ctrl.pos;
    this.world.focus(p.x, p.z);
    this.ctrl.setWorld(this.world, !was);
    this.levelId = this.project ? this.world.levelAt(p.y, p.x, p.z) : null;
    this._syncStorey();
    this._within();
  }

  _syncStorey() {
    if (this.project) super._syncStorey();
    else this.storey = 0;
  }

  /** Вошёл или вышел. */
  _within() {
    const p = this.ctrl.pos;
    const now = this.city.interior.contains(p.x, p.z, p.y + 0.5);
    if (now === this.within) return;
    this.within = now;
    this._near = null;
    this.cam.maxDist = now ? 8 : FAR_CAMERA;
    if (now) this.cam.dist = Math.min(this.cam.dist, 3.5);
    this.city.interior.applyCutaway();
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
    return new CityWorld(city.doc, city.ground, city.entries, (id) => {
      const { mesh } = city.houses.get(id) || {};
      if (!mesh) return null;
      mesh.userData.top ??= new THREE.Box3().setFromObject(mesh).max.y;
      return { outline: mesh.userData.outline, top: mesh.userData.top };
    }, (x, z, r) => city.streets.solidsAround(x, z, r), (x, z) => city.roads.surface(x, z), city.bridges, city.tunnels);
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
    // перенесли посреди поездки — лифт дальше едет без нас
    this._ride = null;
    this._lvlHold = null;
    this._near = null;
    this.hud?.closeFloors();
    const b = cityBounds(this.city.doc.meta);
    const x = Math.min(b.maxX - EDGE, Math.max(b.minX + EDGE, sp.x));
    const y = Math.min(b.maxY - EDGE, Math.max(b.minY + EDGE, sp.y));
    const up = this.flying ? this.height : 0;
    this.world.reset();
    this.world.focus(x, y);
    this.ctrl.place(x, y, (sp.up ?? this.city.ground(x, y)) + 0.4);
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
    this.within = false;
    this.city.interior.close();
  }

  update(dt) {
    const c = this.ctrl;
    const b = cityBounds(this.city.doc.meta);
    c.pos.x = Math.min(b.maxX - EDGE, Math.max(b.minX + EDGE, c.pos.x));
    c.pos.z = Math.min(b.maxY - EDGE, Math.max(b.minY + EDGE, c.pos.z));
    if (this.world.focus(c.pos.x, c.pos.z)) c.setWorld(this.world);
    this.city.interior.watch(c.pos, { flying: c.flying, speed: Math.hypot(c.speed, c.vy || 0), vel: c.vel });
    this._within();
    super.update(dt);
  }

  _tileKey() {
    const { tile } = this.city.doc.meta;
    const p = this.ctrl.pos;
    return `${Math.floor(p.x / tile)}_${Math.floor(p.z / tile)}`;
  }

  _obstacles() {
    // внутри — стены и мебель комнаты, как в доме
    if (this.within) return this._near;
    // в полёте стены камеру не держат, пока манекен сам не внутри дома: тогда город виден изнутри, а не стена снаружи
    return (from, dir, far) => this.world.clear(from, dir, far, { groundOnly: this.flying && !this.world.inside(from) });
  }

  _emitPosition() {}

  /** Мебель этажа — на своём месте в городе. */
  _itemsHere() {
    const a = this.city.interior.active;
    return a && this.within ? super._itemsHere().map((it) => ({ ...it, x: it.x + a.origin.x, y: it.y + a.origin.y })) : [];
  }

  _nearby() {
    if (this.project) return super._nearby();
    return ['sit', 'lie'].includes(this.ctrl.mode) ? { type: 'stand', key: 'E', text: 'Встать', short: 'Встать' } : null;
  }

  /** С крыльца открывают входную дверь, а не окна. */
  _nearestDoor() {
    const door = super._nearestDoor();
    return door?.window && !this.within ? null : door;
  }

  keyDown(ev) {
    // каталог и перенос предметов — только в доме; выделенное там поворачивать отсюда нельзя
    if (this.active && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
      if (['KeyB', 'KeyG'].includes(ev.code) || (ev.code === 'KeyE' && !this.flying && !this._nearby())) return true;
      if (ev.code === 'KeyR') {
        if (!ev.repeat) this.respawn();
        return true;
      }
    }
    return super.keyDown(ev);
  }

  /** Строка «где я»: улица или здание с этажом, высота и что делает. */
  _whereAmI(dt, st) {
    if (this.project) this._trackLevel(dt);
    this.hud.setPrompt(this._nearby());
    const now = performance.now();
    if (!this._street || now - this._street.at > 700) this._street = { at: now, name: this._streetName() };
    const what = { stand: 'стоит', walk: 'идёт', run: 'бежит', climb: 'идёт', air: 'в прыжке', mantle: 'залезает', sitFloor: 'сидит', lieFloor: 'лежит', sit: 'сидит', lie: 'лежит' }[st.mode];
    const place = this._street.name || this.city.doc.meta.name;
    const kmh = Math.round(this.ctrl.speed * 3.6);
    if (this.within) {
      const b = this.city.interior.active.b;
      this.hud.setStatus(`${b.name || CITY_KINDS[b.kind].name} · ${this._floorName()}${this.flying ? '' : ` · ${what || 'идёт'}`}`);
      return;
    }
    this.hud.setStatus(this.flying ? `${place} · ${Math.round(this.height)} м над землёй · ${kmh} км/ч` : `${place} · ${what || 'идёт'}`);
  }

  /** Ближайшая улица с названием, иначе — населённый пункт. */
  _streetName() {
    const { doc } = this.city;
    const p = this.ctrl.pos;
    // на мосту — его улица, а не та, что под ним
    const on = this.world.decksAt(p.x, p.z).find((d) => Math.abs(d.y - p.y) < 1.2)?.bridge;
    if (on?.name) return on.name;
    const low = this.world.floorAt(p.x, p.z);
    if (low && Math.abs(low.y - p.y) < 1.2 && (low.tunnel?.name || low.roof < Infinity)) return low.tunnel?.name || 'Подземный переход';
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
    return touch ? 'Джойстик — идти, палец по экрану — смотреть. Подойдите к любой двери — внутрь можно войти' : 'W A S D — идти, W два раза — бегом, мышь — смотреть. Enter — взлететь. Подойдите к любой двери — внутрь можно войти. Esc — закончить';
  }

  _panel() {
    const [screen, , act] = super._panel();
    const pick = screen.items.find((i) => i?.id === 'pick');
    pick.label = 'Выбор зданий';
    const upper = this.within && !this.firstPerson && { title: 'В здании', items: [{ id: 'upper', label: 'Этажи выше', icon: 'cut', on: !this.ceilingHidden, run: () => this.toggleCeiling() }] };
    return [screen, upper, act].filter(Boolean);
  }
}
