/**
 * Типовой этаж в 3D. В сцене он собран один раз — «настоящий» этаж, с кликом, дверями и
 * подсветкой; остальные повторы — его копии одним обращением к видеокарте (InstancedMesh).
 * Настоящий этаж стоит на месте активного повтора: поднялись на девятый — девятый и настоящий.
 *
 * copyStoreys() — другой путь: обычные сетки на каждый этаж для выгрузки, чертежей и проверок.
 */
import * as THREE from 'three';
import { levelElevation, levelIndex, levelStep, repeatOf } from '../model/project.js';

/** Мебель видно через окна только вблизи: рисуем её на этажах не дальше этого по высоте… */
const ROOM_REACH = 5;
/** …и когда камера не дальше этого от дома. */
const NEAR_HOUSE = 45;

/** Части сцены, которые повторяются вместе с этажом (крыша и потолок под ней — нет). */
export const isStoreyPart = (ch, index) => ch.userData.levelIndex === index && !ch.userData.isRoof && !ch.userData.once;

/** Повторы типовых этажей обычными сетками с общей геометрией. */
export function copyStoreys(root, project) {
  for (const level of project.levels) {
    const n = repeatOf(project, level);
    if (n < 2) continue;
    const i = levelIndex(project, level.id);
    const parts = root.children.filter((ch) => isStoreyPart(ch, i));
    for (let k = 1; k < n; k++) {
      for (const p of parts) {
        const c = copyNode(p);
        c.position.y += k * levelStep(level);
        c.userData.levelIndex = i;
        c.userData.storey = k;
        root.add(c);
      }
    }
  }
}

/** Object3D.clone() переводит userData в JSON и спотыкается о створки дверей — копируем сами. */
function copyNode(o) {
  let c;
  if (o.isInstancedMesh) {
    c = new THREE.InstancedMesh(o.geometry, o.material, o.count);
    c.instanceMatrix = o.instanceMatrix;
    c.instanceColor = o.instanceColor;
  } else if (o.isLineSegments) c = new THREE.LineSegments(o.geometry, o.material);
  else if (o.isMesh) c = new THREE.Mesh(o.geometry, o.material);
  else c = new THREE.Group();
  c.name = o.name;
  c.position.copy(o.position);
  c.quaternion.copy(o.quaternion);
  c.scale.copy(o.scale);
  c.castShadow = o.castShadow;
  c.receiveShadow = o.receiveShadow;
  c.renderOrder = o.renderOrder;
  c.visible = o.visible;
  const { ref, noAO, outdoor, indoor } = o.userData;
  Object.assign(c.userData, ref && { ref }, noAO && { noAO }, outdoor && { outdoor }, indoor && { indoor });
  for (const ch of o.children) c.add(copyNode(ch));
  return c;
}

export class StoreyCopies {
  constructor(view) {
    this.view = view;
    this.levels = []; // { level, index, n, step, base, box, group, list }
    this.current = new Map(); // этаж → который повтор «настоящий»
    this.made = new Map(); // сетка этажа → её копия: неизменившиеся берутся прежние
  }

  /** Который из повторов этажа сейчас настоящий. */
  of(levelId) {
    const l = this.view.app.project.levels.find((x) => x.id === levelId);
    return l ? Math.min(this.current.get(levelId) || 0, repeatOf(this.view.app.project, l) - 1) : 0;
  }

  /** Насколько настоящий этаж поднят над нижним повтором, м. */
  lift(levelId) {
    const l = this.view.app.project.levels.find((x) => x.id === levelId);
    return l ? this.of(levelId) * levelStep(l) : 0;
  }

  /** Перед пересборкой сцены: этажи — на место, копии — из старой сцены. */
  release() {
    for (const e of this.levels) {
      for (const p of e.parts) p.position.y = 0;
      e.group.removeFromParent();
      e.group.clear();
    }
    this.levels = [];
  }

  /** Копии для новой сцены. Звать после объединения сеток: копируются уже общие. */
  build(root) {
    const { project } = this.view.app;
    const old = this.made;
    this.made = new Map();
    this.view.app.project.levels.forEach((level, index) => {
      const n = repeatOf(project, level);
      if (n < 2) return;
      const parts = root.children.filter((ch) => isStoreyPart(ch, index));
      const group = new THREE.Group();
      group.name = 'storeys';
      group.userData.batch = true;
      const e = { level, index, n, step: levelStep(level), base: levelElevation(project, level.id), parts, group, list: [], belts: [] };
      for (const ch of root.children) if (ch.userData.once && ch.userData.levelIndex === index) ch.traverse((o) => o.userData.belt && e.belts.push(o));
      e.box = new THREE.Box3();
      for (const p of parts) if (!p.userData.batch) e.box.expandByObject(p);
      for (const { mesh, item, tile } of this.view.batcher.sources(parts)) {
        let c = old.get(mesh.key);
        if (c && c.count0 === n && c.material === mesh.material) old.delete(mesh.key);
        else c = instanced(mesh, n);
        this.made.set(mesh.key, c);
        c.userData.room = item;
        c.userData.tile = tile;
        e.list.push(c);
        group.add(c);
      }
      this.levels.push(e);
      root.add(group);
    });
    for (const c of old.values()) free(c);
    this.sync(true);
  }

  /**
   * Расставить этажи: настоящий — на свой повтор, копии — на остальные, кроме срезанных разрезом.
   * Мебель копий — только рядом с камерой. @returns {boolean} что-то изменилось
   */
  sync(force = false) {
    if (!this.levels.length) return false;
    const { app, camera, character } = this.view;
    const cut = app.state.settings.cutaway || character.cutaway;
    const active = levelIndex(app.project, app.state.activeLevelId);
    const roomless = character.active && this.view.hidden.groups.has('furniture');
    let changed = false;
    for (const e of this.levels) {
      const real = this.of(e.level.id);
      const shown = !cut || e.index < active ? e.n : e.index === active ? real : 0;
      const c = e.box.distanceToPoint(new THREE.Vector3(camera.position.x, Math.max(e.box.min.y, Math.min(e.box.max.y, camera.position.y)), camera.position.z));
      const close = c < NEAR_HOUSE && !roomless ? Math.round((camera.position.y - e.base) / e.step - 0.5) : null;
      const key = `${real}|${shown}|${close}`;
      if (!force && key === e.key) continue;
      e.key = key;
      changed = true;
      for (const p of e.parts) p.position.y = real * e.step;
      const all = [];
      for (let k = 0; k < shown; k++) if (k !== real) all.push(k);
      const rooms = close == null ? [] : all.filter((k) => Math.abs(k - close) * e.step < ROOM_REACH);
      // ступени эскалаторов лежат сразу на всех повторах: срезанные разрезом этажи — не рисовать
      for (const b of e.belts) for (const m of b.children) m.count = b.userData.belt.per * (shown === e.n ? e.n : shown + 1);
      for (const m of e.list) place(m, m.userData.room ? rooms : all, e.step);
    }
    if (changed) this.view.root?.updateMatrixWorld(true);
    return changed;
  }

  /**
   * Луч по копиям: ближайшая точка на этажах-повторах.
   * @returns {{ hit, levelId, storey } | null} точка — уже на своём этаже
   */
  hit(ray, pass) {
    let best = null;
    for (const e of this.levels) {
      const real = this.of(e.level.id);
      const cut = this.view.app.state.settings.cutaway || this.view.character.cutaway;
      const active = levelIndex(this.view.app.project, this.view.app.state.activeLevelId);
      const shown = !cut || e.index < active ? e.n : e.index === active ? real : 0;
      for (let k = 0; k < shown; k++) {
        if (k === real) continue;
        const dy = (k - real) * e.step;
        const box = e.box.clone().translate(new THREE.Vector3(0, k * e.step, 0));
        const at = ray.ray.intersectBox(box, new THREE.Vector3());
        if (!at || (best && at.distanceTo(ray.ray.origin) > best.hit.distance)) continue;
        const r = new THREE.Raycaster(ray.ray.origin.clone().setY(ray.ray.origin.y - dy), ray.ray.direction, ray.near, best ? best.hit.distance : ray.far);
        r.layers.mask = ray.layers.mask;
        const h = r.intersectObjects(e.parts, true).find(pass);
        if (h && (!best || h.distance < best.hit.distance)) {
          h.point.y += dy;
          best = { hit: h, levelId: e.level.id, storey: k };
        }
      }
    }
    return best;
  }

  /** Полы повторов сразу над и под настоящим этажом — чтобы камера прогулки не выходила сквозь потолок. */
  slabs() {
    const out = [];
    const { app, character } = this.view;
    const cut = app.state.settings.cutaway || character.cutaway;
    for (const e of this.levels) {
      const real = this.of(e.level.id);
      for (const k of [real + 1, real - 1]) {
        if (k < 0 || k >= e.n || (cut && k > real)) continue;
        for (const p of e.parts) {
          p.traverse((o) => {
            if (!o.isMesh || o.userData.ref?.kind !== 'room') return;
            const m = new THREE.Mesh(o.geometry, o.material);
            m.matrixAutoUpdate = false;
            m.matrixWorld.copy(o.matrixWorld);
            m.matrixWorld.elements[13] += (k - real) * e.step;
            m.userData.slab = k - real;
            out.push(m);
          });
        }
      }
    }
    return out;
  }
}

/** Копия сетки на n этажей: атрибуты общие с исходной, граней — свой полный список. */
function instanced(src, n) {
  const g = new THREE.BufferGeometry();
  for (const [k, a] of Object.entries(src.geometry.attributes)) g.setAttribute(k, a);
  if (src.index) g.setIndex(new THREE.BufferAttribute(src.index, 1));
  else if (src.geometry.index) g.setIndex(src.geometry.index);
  let m;
  if (src.line) {
    // линий-копий в three нет, но рисует он их так же — по признаку isInstancedMesh
    m = new THREE.LineSegments(g, src.material);
    m.isInstancedMesh = true;
    m.instanceMatrix = new THREE.InstancedBufferAttribute(new Float32Array(n * 16), 16);
    m.instanceColor = null;
    m.morphTexture = null;
    m.count = 0;
    m.setMatrixAt = THREE.InstancedMesh.prototype.setMatrixAt;
    m.dispose = THREE.InstancedMesh.prototype.dispose;
    m.frustumCulled = false;
  } else m = new THREE.InstancedMesh(g, src.material, n);
  m.count0 = n;
  m.castShadow = src.castShadow;
  m.receiveShadow = src.receiveShadow;
  m.renderOrder = src.renderOrder;
  if (src.noAO) m.userData.noAO = true;
  m.userData.batch = true;
  m.userData.owns = src.owns; // геометрию слили только ради копий — её и освобождать нам
  m.base = src.matrix;
  m.raycast = () => {};
  return m;
}

const M = new THREE.Matrix4();

function place(m, storeys, step) {
  storeys.forEach((k, i) => {
    M.makeTranslation(0, k * step, 0);
    if (m.base) M.multiply(m.base);
    m.setMatrixAt(i, M);
  });
  m.count = storeys.length;
  m.visible = storeys.length > 0;
  m.instanceMatrix.needsUpdate = true;
  if (m.isMesh) {
    m.boundingBox = null;
    m.boundingSphere = null;
  }
}

function free(m) {
  // общие атрибуты принадлежат исходной сетке: отцепить, чтобы их не стёрли из видеопамяти
  if (!m.userData.owns) for (const k of Object.keys(m.geometry.attributes)) m.geometry.deleteAttribute(k);
  m.geometry.dispose();
  m.dispose();
}

