/**
 * Мебель прямо в 3D: новый предмет из каталога или уже стоящий едет за указателем
 * (в прогулке с захватом мыши — за перекрестьем). Прижимается к стене, встаёт на стол,
 * рамка зелёная — место свободно, красная — мешает стена или другой предмет.
 * Проект меняется один раз — когда предмет поставлен.
 */
import * as THREE from 'three';
import { DEG, pointInPolygon } from '../core/geometry.js';
import { catalogItem } from '../model/catalog.js';
import { createItem } from '../model/factories.js';
import { getEntity, groundLevel, isRoofTerrace, levelElevation, SITE_LEVEL } from '../model/project.js';
import { itemElevation, itemLayer, layerVisible } from '../model/layers.js';
import { solvePlace, placeBlocked } from '../geometry/placeItem.js';
import { roofSurfaceAt } from '../geometry/roofSurface.js';
import { terrainOf } from '../geometry/terrain.js';
import { buildItem } from './builders/buildItems.js';
import { isShown } from './SceneBuilder.js';

/** Дальше этого от камеры в прогулке не ставим, м. */
const REACH = 14;

export class Placer3D {
  constructor(app, view) {
    this.app = app;
    this.view = view;
    this.item = null; // предмет «в руке»
    this.pointer = null; // { x, y } на экране
    this.origin = null; // 'tool' — начато инструментом плана, 'drag' — перетаскиванием
    this.outline = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), new THREE.LineBasicMaterial({ color: '#19b37a', depthTest: false, transparent: true }));
    this.outline.renderOrder = 998;
    this.outline.visible = false;
    view.scene.add(this.outline);
  }

  get active() {
    return !!this.item;
  }

  /** Новый предмет из каталога. */
  start(type, { origin = null, rotation = 0 } = {}) {
    const c = catalogItem(type);
    if (!c) return false;
    this.cancel(true);
    const { app } = this;
    const layer = itemLayer({ type });
    if (!layerVisible(app.state.settings, layer) && layer !== 'structure') app.state.setSetting(`layer_${layer}`, true);
    if (!app.state.settings.furniture3d) app.state.setSetting('furniture3d', true);
    this.editing = null;
    this.origin = origin;
    this.free = false;
    const levelId = c.outdoor ? SITE_LEVEL : app.state.activeLevelId;
    this._take(createItem(levelId, type, 0, 0, { rotation, onLevel: !c.outdoor }));
    return true;
  }

  /** Взять в руку предмет, который уже стоит. */
  startMove(id, { origin = null, grab = null } = {}) {
    const e = getEntity(this.app.project, 'item', id);
    if (!e) return false;
    this.cancel(true);
    this.editing = id;
    this.origin = origin;
    this.grab = grab;
    this._take({ ...e });
    this._hideOriginal(true);
    return true;
  }

  _take(item) {
    this.item = item;
    this.homeElevation = item.elevation || 0;
    this._last = '';
    this._rebuildNode();
    this.view.edit.render();
    this.view._forceDraw = true;
    this.app.bus.emit('placer:changed', { active: true });
  }

  _rebuildNode() {
    if (this.node) this._dropNode();
    this.node = buildItem({ ...this.item, x: 0, y: 0, rotation: 0 }, 0, 0);
    this.node.visible = false;
    this._nodeKey = `${this.item.type}`;
    this.view.scene.add(this.node);
  }

  _dropNode() {
    this.view.scene.remove(this.node);
    this.node.traverse((o) => o.geometry?.dispose());
    this.node = null;
  }

  _hideOriginal(hide) {
    if (!hide) return this.showOriginal();
    this.hiddenMeshes = this.view.refMeshes.get(`item:${this.editing}`) || [];
    for (const m of this.hiddenMeshes) m.visible = false;
  }

  /** Вернуть модель, спрятанную на время перемещения (сцена может взять её и дальше). */
  showOriginal() {
    for (const m of this.hiddenMeshes || []) m.visible = true;
    this.hiddenMeshes = null;
  }

  /** Сцена пересобрана (чужая правка): предмет мог исчезнуть, а его модель — новая. */
  onRebuilt() {
    if (!this.editing) return;
    if (!getEntity(this.app.project, 'item', this.editing)) this.cancel();
    else this._hideOriginal(true);
  }

  rotate(deg) {
    if (!this.item) return;
    this.item.rotation = (((this.item.rotation || 0) + deg) % 360 + 360) % 360;
    // повернули сами — к стене больше не разворачиваем, пока предмет в руке
    this.free = true;
    this._last = '';
  }

  /** Куда смотрит указатель: { p, levelId, y?, onTop? }. */
  _aim() {
    const { view, app } = this;
    const rect = view.renderer.domElement.getBoundingClientRect();
    const center = view.character.locked || (!this.pointer && (view.walking || app.state.coarse));
    if (!center && !this.pointer) return null;
    const ndc = center ? new THREE.Vector2(0, view.character.locked ? 0 : -0.12) : new THREE.Vector2(((this.pointer.x - rect.left) / rect.width) * 2 - 1, -((this.pointer.y - rect.top) / rect.height) * 2 + 1);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, view.camera);
    ray.layers.enableAll();
    const { project } = app;
    const walking = view.walking;
    const active = project.levels.findIndex((l) => l.id === app.state.activeLevelId);
    if (view.root) {
      if (walking) ray.far = REACH;
      for (const h of ray.intersectObject(view.root, true)) {
        if (!h.object.isMesh || !isShown(h.object) || h.object.material?.userData?.fadedFrom) continue;
        let ref = null;
        let level = null;
        let roof = false;
        for (let o = h.object; o; o = o.parent) {
          ref ||= o.userData.ref || null;
          roof ||= !!o.userData.isRoof;
          if (o.userData.levelIndex != null) level = o.userData.levelIndex;
        }
        if (roof || (ref?.kind === 'item' && ref.id === this.editing)) continue;
        const n = h.face ? h.face.normal.clone().transformDirection(h.object.matrixWorld) : new THREE.Vector3(0, 1, 0);
        if (n.dot(ray.ray.direction) > 0) n.negate();
        const flat = n.y > 0.7;
        const side = Math.abs(n.y) < 0.4;
        // в обзоре смотрим сквозь стены: важен пол активного этажа или земля
        if (!walking && !(flat && (level == null || level === active))) continue;
        if (!flat && !side) continue;
        const target = ref?.kind === 'item' ? getEntity(project, 'item', ref.id) : null;
        const levelId = level == null ? SITE_LEVEL : project.levels[level].id;
        const out = { p: { x: h.point.x, y: h.point.z }, levelId, side: side ? n : null, y: h.point.y };
        // стол, тумба, столешница: мелкий предмет встаёт сверху
        if (flat && target && this._fitsOn(target)) out.top = h.point.y;
        return out;
      }
    }
    // мимо всего: плоскость пола активного этажа
    const y = levelElevation(project, app.state.activeLevelId);
    const hit = ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -y), new THREE.Vector3());
    if (!hit || hit.distanceTo(view.camera.position) > (walking ? REACH : 120)) return null;
    return { p: { x: hit.x, y: hit.z }, levelId: app.state.activeLevelId, side: null, y };
  }

  _fitsOn(target) {
    const it = this.item;
    const c = catalogItem(it.type);
    if (c?.ceiling || c?.decor || c?.outdoor || c?.fenceGate || c?.roofMount || c?.marker) return false;
    return target.h > 0.2 && it.w <= target.w + 0.02 && it.d <= Math.max(target.d, target.w) + 0.02 && Math.max(it.w, it.d) < 0.75 && it.h < 0.9;
  }

  /** Каждый кадр: предмет — туда, куда смотрит указатель. */
  tick() {
    const it = this.item;
    if (!it) return;
    const cam = this.view.camera.matrixWorld.elements;
    const key = `${this.pointer?.x},${this.pointer?.y},${cam[12].toFixed(3)},${cam[13].toFixed(3)},${cam[14].toFixed(3)},${cam[8].toFixed(4)},${cam[9].toFixed(4)},${cam[10].toFixed(4)}`;
    if (key === this._last) return;
    this._last = key;
    const a = this._aim();
    this.node.visible = this.outline.visible = !!a;
    this.view._forceDraw = true;
    if (!a) {
      this.ok = false;
      return;
    }
    const { project } = this.app;
    const c = catalogItem(it.type) || {};
    const inRoom = project.rooms.some((r) => r.levelId === a.levelId && pointInPolygon(a.p, r.points));
    let levelId = a.levelId;
    if (levelId !== SITE_LEVEL && !inRoom && !isRoofTerrace(project, levelId) && !a.side && levelId === groundLevel(project)?.id && !c.wallSnap) levelId = SITE_LEVEL;
    if (c.fenceGate) levelId = SITE_LEVEL;
    if (levelId === SITE_LEVEL && (c.wallSnap || c.ceiling || c.roofMount)) levelId = groundLevel(project).id;
    it.levelId = levelId;
    const p = { ...a.p };
    if (this.grab) {
      p.x -= this.grab.x;
      p.y -= this.grab.y;
    }
    // показали на стену: предмет встаёт перед ней, а не в неё
    if (a.side) {
      const k = c.wallSnap ? 0.05 : Math.max(it.w, it.d) / 2 + 0.01;
      p.x += a.side.x * k;
      p.y += a.side.z * k;
    }
    const s = solvePlace(project, it, p, { free: this.free && !c.fenceGate });
    Object.assign(it, { x: s.x, y: s.y, rotation: s.rotation });
    const base = levelId === SITE_LEVEL ? terrainOf(project)?.at(s.x, s.y) ?? 0 : levelElevation(project, levelId);
    if (a.top != null) it.elevation = Math.round((a.top - base) * 1000) / 1000;
    else if (c.decor && a.side && this.view.walking) it.elevation = Math.max(0, Math.round((a.y - base - it.h / 2) * 20) / 20); // картину вешаем на высоту взгляда
    else it.elevation = this._standing() ? c.elevation || 0 : this.homeElevation;
    this.ok = !placeBlocked(project, it, this.editing);
    let y = base + itemElevation(project, it);
    if (c.roofMount) y = roofSurfaceAt(project, levelId, it)?.h ?? y;
    this.node.position.set(it.x, y, it.y);
    this.node.rotation.y = this.outline.rotation.y = -(it.rotation || 0) * DEG;
    this.outline.position.set(it.x, y + Math.max(0.02, it.h) / 2, it.y);
    this.outline.scale.set(it.w + 0.02, Math.max(0.02, it.h) + 0.02, it.d + 0.02);
    this.outline.material.color.set(this.ok ? '#19b37a' : '#e5483a');
  }

  /** Предмет сняли со стола — на полу у него обычная высота из каталога. */
  _standing() {
    const c = catalogItem(this.item.type) || {};
    const orig = this.editing && getEntity(this.app.project, 'item', this.editing);
    return !orig || (orig.elevation !== (c.elevation || 0) && !c.wallSnap);
  }

  /** Поставить. again — сразу взять такой же. */
  confirm(again = false) {
    const it = this.item;
    if (!it) return false;
    this._last = '';
    this.tick();
    if (!this.node.visible) {
      this.app.toast('Наведите на пол, стену или землю', 'info');
      return false;
    }
    const { app } = this;
    const id = this.editing;
    const { origin, free } = this;
    const saved = { ...it };
    if (!this.ok) app.toast('Предмет задевает стену или соседа — при желании подвиньте', 'warn');
    this._end();
    app.store.commit((p) => {
      const e = id && getEntity(p, 'item', id);
      if (e) Object.assign(e, { x: saved.x, y: saved.y, rotation: saved.rotation, elevation: saved.elevation, levelId: saved.levelId });
      else if (!id) p.items.push(saved);
    });
    app.keepCatalog = !id; // обставляем дальше — каталог остаётся открытым
    app.state.select({ kind: 'item', id: saved.id });
    app.keepCatalog = false;
    if (again && !id) this.start(saved.type, { origin, rotation: free ? saved.rotation : 0 });
    return true;
  }

  cancel(silent = false) {
    if (!this.item) return;
    if (this.editing) this._hideOriginal(false);
    this._end(silent);
  }

  _end(silent = false) {
    this.item = null;
    this.editing = null;
    this.origin = null;
    this.grab = null;
    this.free = false;
    this.outline.visible = false;
    if (this.node) this._dropNode();
    this.view._forceDraw = true;
    if (!silent) this.view.edit.render();
    this.app.bus.emit('placer:changed', { active: false });
  }
}
