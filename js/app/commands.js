/**
 * Команды уровня приложения: их вызывают кнопки, меню и горячие клавиши.
 * Каждая команда — один шаг истории.
 */
import { arrangeItems } from '../model/arrange.js';
import { unpackPhotos } from '../io/photoStore.js';
import { getEntity, removeEntity, removeLevel, renumberLevels, levelIndex, createEmptyProject, normalizeProject, SITE_LEVEL, groundLevel, levelAbove } from '../model/project.js';
import { duplicateEntities, collectMoveRefs, setAutoRoofs, splitRoomInHalf, addBasementLevel, addAtticLevel, addFloorLevel, addTypicalLevel, detachTopStorey, settleGround } from '../model/operations.js';
import { arcWall, columnGrid, outwardSign, setGlassFacade } from '../model/shapes.js';
import { combineOutline, lostText, massLevels, roundCorners, seatOnLean, transformFloors } from '../model/massing.js';
import { fmtLen } from '../core/format.js';
import { addBridge, twinLift, voidOverRoom } from '../model/atrium.js';
import { createRoom } from '../model/factories.js';
import { findFaces, levelYards } from '../geometry/roomDetect.js';
import { pointInPolygon, polygonLabelPoint, normalizeDeg, rotate, DEG, bboxOf } from '../core/geometry.js';
import { buildHousePreset, HOUSE_PRESETS } from '../model/presets.js';
import { DEFAULTS } from '../model/defaults.js';
import { unpackModels } from '../io/modelStore.js';

export class Commands {
  constructor(app) {
    this.app = app;
    this.clipboard = null;
  }

  get store() {
    return this.app.store;
  }
  get state() {
    return this.app.state;
  }
  get project() {
    return this.app.store.project;
  }

  undo() {
    this.app.editor.tool?.cancel?.();
    if (!this.store.undo()) this.app.toast('Отменять нечего');
  }

  redo() {
    this.app.editor.tool?.cancel?.();
    if (!this.store.redo()) this.app.toast('Повторять нечего');
  }

  deleteSelection() {
    const sel = this.state.selection.filter((s) => s.kind !== 'site');
    if (!sel.length) return;
    this.store.commit((p) => {
      for (const s of sel) removeEntity(p, s.kind, s.id);
    });
    this.state.clearSelection();
    this.app.toast(sel.length > 1 ? `Удалено объектов: ${sel.length}` : 'Удалено', 'info', this._undoAction());
  }

  /** Кнопка «Отменить» в уведомлении после необратимых на вид действий. */
  _undoAction() {
    return { action: { label: 'Отменить', onClick: () => this.undo() } };
  }

  _snapshotSelection() {
    const out = [];
    for (const s of this.state.selection) {
      const e = getEntity(this.project, s.kind, s.id);
      if (!e || s.kind === 'site') continue;
      out.push({ kind: s.kind, data: JSON.parse(JSON.stringify(e)) });
      if (s.kind === 'wall') {
        for (const o of this.project.openings.filter((x) => x.wallId === e.id)) out.push({ kind: 'opening', data: { ...o } });
      }
    }
    return out;
  }

  copy() {
    const snap = this._snapshotSelection();
    if (!snap.length) return;
    this.clipboard = snap;
    this.app.toast(`Скопировано: ${snap.filter((s) => s.kind !== 'opening').length}`);
  }

  paste() {
    if (!this.clipboard?.length) return this.app.toast('Буфер пуст — сначала скопируйте объекты (Ctrl+C)');
    let refs = [];
    this.store.commit((p) => {
      refs = duplicateEntities(p, this.clipboard, { x: 0.5, y: 0.5 }, this.state.activeLevelId);
    });
    this.state.setSelection(refs.filter((r) => r.kind !== 'opening'));
  }

  duplicate() {
    const snap = this._snapshotSelection();
    if (!snap.length) return;
    let refs = [];
    this.store.commit((p) => {
      refs = duplicateEntities(p, snap, { x: 0.5, y: 0.5 }, this.state.activeLevelId);
    });
    this.state.setSelection(refs.filter((r) => r.kind !== 'opening'));
  }

  selectAll() {
    const { project } = this;
    const lvl = this.state.activeLevelId;
    const refs = [];
    for (const w of project.walls) if (w.levelId === lvl) refs.push({ kind: 'wall', id: w.id });
    for (const k of ['rooms', 'stairs', 'items', 'roofs', 'voids']) {
      const kind = { rooms: 'room', stairs: 'stair', items: 'item', roofs: 'roof', voids: 'void' }[k];
      for (const e of project[k]) if (e.levelId === lvl) refs.push({ kind, id: e.id });
    }
    this.state.setSelection(refs);
  }

  /** Повернуть выделенное: одиночный объект — вокруг своего центра, группу — вокруг общего центра. */
  /** Выровнять выделенные предметы (model/arrange.js) одним шагом истории. */
  arrange(mode) {
    const ids = new Set(this.state.selection.filter((s) => s.kind === 'item').map((s) => s.id));
    // сначала проверяем на копии: пустой шаг в истории не нужен
    const copy = this.project.items.filter((i) => ids.has(i.id)).map((i) => ({ ...i }));
    if (!arrangeItems(copy, mode)) return void this.app.toast(copy.length < 3 && mode.startsWith('space') ? 'Для равных промежутков выделите три предмета или больше' : 'Предметы уже стоят ровно', 'info');
    this.store.commit((p) => arrangeItems(p.items.filter((i) => ids.has(i.id)), mode));
  }

  rotateSelection(deg) {
    const sel = this.state.selection;
    if (!sel.length) return;
    const pts = [];
    for (const s of sel) {
      const e = getEntity(this.project, s.kind, s.id);
      if (!e) continue;
      if ('x' in e && 'y' in e) pts.push({ x: e.x, y: e.y });
      if (s.kind === 'wall') pts.push({ x: e.x1, y: e.y1 }, { x: e.x2, y: e.y2 });
      if (e.points) pts.push(...e.points);
    }
    if (!pts.length) return;
    const bb = bboxOf(pts);
    const c = { x: (bb.minX + bb.maxX) / 2, y: (bb.minY + bb.maxY) / 2 };
    const rad = deg * DEG;
    this.store.commit((p) => {
      for (const s of sel) {
        const e = getEntity(p, s.kind, s.id);
        if (!e) continue;
        if (s.kind === 'wall') {
          const a = rotate({ x: e.x1, y: e.y1 }, rad, c);
          const b = rotate({ x: e.x2, y: e.y2 }, rad, c);
          Object.assign(e, { x1: a.x, y1: a.y, x2: b.x, y2: b.y });
        } else if (e.points) {
          e.points = e.points.map((q) => rotate(q, rad, c));
        } else if ('rotation' in e) {
          const q = rotate({ x: e.x, y: e.y }, rad, c);
          e.x = q.x;
          e.y = q.y;
          e.rotation = normalizeDeg((e.rotation || 0) + deg);
        }
      }
    });
  }

  /**
   * Сдвиг крестовиной под пальцем: вся серия нажатий — один шаг истории.
   * Двигается то, что было связано с объектом в начале серии (как при перетаскивании):
   * стена, проезжая мимо чужих углов, их не подхватывает.
   * Серию заканчивает endNudge() или любая другая правка: отмена, поворот, удаление.
   * @returns {{ dx, dy } | null} сдвиг с начала серии, м; null — двигать нечего
   */
  nudgeSeries(dx, dy) {
    if (!this._series) {
      const refs = collectMoveRefs(this.project, this.state.selection);
      if (!refs.length) return null;
      this.store.beginGesture();
      const off = this.app.bus.on('project:changed', ({ reason }) => reason !== 'gesture' && this.endNudge());
      this._series = { refs, off, dx: 0, dy: 0 };
    }
    const s = this._series;
    // без «хвостов» двоичной дроби: 0,05 + 0,05 + 0,05 — ровно 0,15
    s.dx = Math.round((s.dx + dx) * 1e4) / 1e4;
    s.dy = Math.round((s.dy + dy) * 1e4) / 1e4;
    this.store.gesture(() => {
      for (const r of s.refs) r.set({ x: r.orig.x + s.dx, y: r.orig.y + s.dy });
    });
    return { dx: s.dx, dy: s.dy };
  }

  endNudge() {
    if (!this._series) return;
    this._series.off();
    this._series = null;
    this.store.endGesture();
  }

  nudge(dx, dy) {
    const sel = this.state.selection;
    if (!sel.length) return false;
    this.store.commit((p) => {
      // как при перетаскивании мышью: соседние стены, Т-примыкания и вершины комнат
      // едут вместе со стеной, углы не рвутся
      const MOVABLE = ['wall', 'item', 'stair', 'roof', 'room', 'zone', 'void', 'site'];
      for (const r of collectMoveRefs(p, sel.filter((s) => MOVABLE.includes(s.kind)))) r.set({ x: r.orig.x + dx, y: r.orig.y + dy });
      for (const s of sel) {
        if (MOVABLE.includes(s.kind) || s.kind === 'opening') continue;
        const e = getEntity(p, s.kind, s.id);
        if (!e) continue;
        if (e.points) e.points.forEach((q) => ((q.x += dx), (q.y += dy)));
        else if ('x' in e) {
          e.x += dx;
          e.y += dy;
        }
      }
    });
    return true;
  }

  flipOpening(hinge = false) {
    const sel = this.state.selection.filter((s) => s.kind === 'opening');
    if (!sel.length) return false;
    this.store.commit((p) => {
      for (const s of sel) {
        const o = getEntity(p, 'opening', s.id);
        if (!o) continue;
        if (hinge) o.flipHinge = !o.flipHinge;
        else o.flipSide = !o.flipSide;
      }
    });
    return true;
  }

  // ── Этажи ──────────────────────────────────────────────────────────────

  /** mode: 'exterior' — копировать наружные стены, 'all' — всю планировку, 'empty' — пустой. */
  addLevel(mode = 'exterior') {
    let lvl;
    let lost = '';
    this.store.commit((p) => {
      lvl = addFloorLevel(p, mode);
      if (mode === 'all') lost = this._seat(p, lvl);
    });
    this.state.setLevel(lvl.id);
    this.app.toast((mode === 'empty' ? 'Добавлен пустой этаж' : 'Этаж добавлен, наружные стены скопированы') + lost, lost ? 'warn' : 'info');
  }

  /** Скопированный этаж — на верх наклонных стен под ним. @returns чем при этом пришлось поступиться, для сообщения */
  _seat(project, level) {
    const lost = seatOnLean(project, level.id);
    const text = lost ? lostText(lost) : '';
    return text ? `. На верх наклонных стен не поместилось — ${text}` : '';
  }

  /** Типовой этаж: рисуется один раз, а в доме повторяется. */
  addTypicalLevel() {
    let lvl;
    let lost = '';
    this.store.commit((p) => {
      lvl = addTypicalLevel(p);
      lost = this._seat(p, lvl);
    });
    this.state.setLevel(lvl.id);
    this.app.toast('Типовой этаж добавлен и повторён 5 раз. Сколько их — «Повторов по высоте» в свойствах этажа' + lost, lost ? 'warn' : 'info', this._undoAction());
  }

  /** Верхний из типовых — отдельным этажом. */
  detachTopStorey(levelId) {
    let lvl;
    this.store.commit((p) => (lvl = detachTopStorey(p, levelId)));
    if (!lvl) return;
    this.state.setLevel(lvl.id);
    this.app.toast(`«${lvl.name}» теперь сам по себе: правки на нём других этажей не меняют`, 'info', this._undoAction());
  }

  /** Подвал (semi = false) или цокольный этаж (semi = true). */
  addBasement(semi = false) {
    let lvl;
    const f0 = this.project.foundation;
    this.store.commit((p) => (lvl = addBasementLevel(p, { semi })));
    this.state.setLevel(lvl.id);
    const raised = semi && this.project.foundation > f0;
    this.app.toast(
      semi
        ? `Цокольный этаж добавлен${raised ? ', цоколь поднят до 1,2 м — окна над землёй' : ''}. Лестницу ставьте на нём`
        : 'Подвал добавлен под домом. Лестницу на первый этаж ставьте в подвале',
      'info',
      this._undoAction(),
    );
  }

  /** Мансарда: стены до скатов, крыша — на ней. */
  addAttic() {
    const existing = this.project.levels.find((l) => l.kind === 'attic');
    if (existing) {
      this.state.setLevel(existing.id);
      return this.app.toast('Мансарда уже есть — она выбрана');
    }
    let lvl;
    this.store.commit((p) => (lvl = addAtticLevel(p)));
    this.state.setLevel(lvl.id);
    this.app.toast('Мансарда добавлена: стены срезаны скатами. Высоту «колена» и уклон крыши меняйте в свойствах', 'info', this._undoAction());
  }

  removeLevel(levelId) {
    if (this.project.levels.length <= 1) return this.app.toast('Нельзя удалить единственный этаж', 'warn');
    const lvl = this.project.levels.find((l) => l.id === levelId);
    this.app.confirm(`Удалить «${lvl?.name}» со всеми стенами и мебелью?`, 'Удалить этаж').then((ok) => {
      if (!ok) return;
      this.store.commit((p) => {
        removeLevel(p, levelId);
        settleGround(p);
      });
      this.app.toast(`«${lvl?.name}» удалён`, 'info', this._undoAction());
    });
  }

  moveLevel(levelId, dir) {
    const i = levelIndex(this.project, levelId);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= this.project.levels.length) return;
    this.store.commit((p) => {
      const [l] = p.levels.splice(i, 1);
      p.levels.splice(j, 0, l);
      settleGround(p); // типовой, ставший первым, делится: первый не повторяется
      renumberLevels(p); // «1 этаж» после перестановки снова первый
    });
  }

  // ── Комнаты и крыши ────────────────────────────────────────────────────

  /** Найти все замкнутые контуры и создать/обновить комнаты, сохраняя названия. */
  /** Перегородка ровно посередине комнаты. */
  /** «Второй свет»: убрать перекрытие над комнатой. */
  voidOverRoom(roomId) {
    const room = getEntity(this.project, 'room', roomId);
    const above = room && levelAbove(this.project, room.levelId);
    if (!above) return this.app.toast('Над комнатой нет этажа — сначала добавьте этаж выше', 'warn');
    let v = null;
    this.store.commit((p) => (v = voidOverRoom(p, getEntity(p, 'room', roomId))));
    if (!v) return this.app.toast('Над этой комнатой уже второй свет', 'info');
    this.state.setLevel(above.id);
    this.state.select({ kind: 'void', id: v.id });
    this.app.toast(`Второй свет: перекрытие убрано, на этаже «${above.name}» по краю — ограждение`, 'info', this._undoAction());
  }

  /** Мостик через проём в точке at. */
  bridge(voidId, at) {
    let parts = null;
    this.store.commit((p) => (parts = addBridge(p, voidId, at)));
    if (!parts) return this.app.toast('Мостик здесь не помещается: щёлкните ближе к середине проёма', 'warn');
    this.state.setSelection(parts.map((v) => ({ kind: 'void', id: v.id })));
    this.app.toast('Мостик готов: проём разделён на части', 'info', this._undoAction());
  }

  /** Второй лифт рядом — сразу на всех этажах. */
  twinLift(itemId) {
    let made = null;
    this.store.commit((p) => (made = twinLift(p, getEntity(p, 'item', itemId))));
    if (!made) return this.app.toast('Рядом с лифтом нет места: мешают стены или другой лифт', 'warn');
    this.state.select({ kind: 'item', id: made.find((x) => x.levelId === this.state.activeLevelId)?.id ?? made[0].id });
    this.app.toast('Второй лифт поставлен рядом на всех этажах', 'info', this._undoAction());
  }

  splitRoom(roomId, orientation = 'auto') {
    let res = null;
    this.store.commit((p) => (res = splitRoomInHalf(p, roomId, orientation)));
    if (!res) return this.app.toast('Не получилось: комната должна быть окружена стенами', 'warn');
    this.state.select({ kind: 'wall', id: res.wall.id });
    this.app.toast(`Комната разделена пополам: по ${fmtLen(res.widths[0])} в чистоте`, 'info', this._undoAction());
  }

  autoRooms(levelId = this.state.activeLevelId) {
    // внутренний двор — не комната, а пол вокруг него уже разделён на куски без дыр: их не трогаем
    const yards = levelYards(this.project, levelId).map((y) => y.axis);
    const faces = findFaces(this.project.walls.filter((w) => w.levelId === levelId)).filter((f) => !yards.some((y) => pointInPolygon(polygonLabelPoint(y), f.poly)));
    if (!faces.length) return this.app.toast('Замкнутых контуров стен не найдено', 'warn');
    let created = 0;
    let updated = 0;
    this.store.commit((p) => {
      const used = new Set();
      for (const f of faces) {
        const room = p.rooms.find((r) => r.levelId === levelId && !used.has(r.id) && pointInPolygon(polygonLabelPoint(r.points), f.poly));
        if (room) {
          room.points = f.poly.map((q) => ({ x: q.x, y: q.y }));
          used.add(room.id);
          updated++;
        } else {
          const r = createRoom(levelId, f.poly, { name: 'Комната' });
          used.add(r.id);
          p.rooms.push(r);
          created++;
        }
      }
    });
    this.app.toast(`Комнаты: новых ${created}, обновлено ${updated}`);
  }

  /** Крыша по контуру верхнего этажа: у Г- и Т-образного дома — главный объём и крылья. */
  autoRoof(type = 'gable') {
    const levels = this.project.levels;
    const top = levels[levels.length - 1];
    const had = this.project.roofs.some((r) => r.levelId === top.id);
    let made = [];
    this.store.commit((p) => (made = setAutoRoofs(p, top.id, { type })));
    if (!made.length) return this.app.toast('Нет стен для крыши', 'warn');
    const msg = made.length > 1 ? `Крыша по контуру: ${made.length} ската-объёма сходятся ендовами` : 'Крыша по контуру этажа';
    this.app.toast(had ? `${msg} — прежняя заменена` : msg, 'info', this._undoAction());
  }

  // ── Необычная форма и каркас ───────────────────────────────────────────

  /** Стена дугой; inward — вогнуть в дом. */
  arcWall(wallId, sag, { sides = null, inward = false, stack = false } = {}) {
    let res = null;
    this.store.commit((p) => {
      const w = getEntity(p, 'wall', wallId);
      if (w) res = arcWall(p, wallId, sag * outwardSign(p, w) * (inward ? -1 : 1), { sides, stack });
    });
    if (!res) return this.app.toast('Эту стену дугой не сделать: она слишком короткая', 'warn');
    this.state.setSelection(res.ids.map((id) => ({ kind: 'wall', id })));
    const lost = res.dropped ? ` Не поместилось проёмов: ${res.dropped}` : '';
    this.app.toast(`Стена стала дугой из ${res.sides} граней.${lost}`, res.dropped ? 'warn' : 'info', this._undoAction());
  }

  /** Наружные стены этажа или всего дома — стеклянный фасад. */
  glassFacade(all = false) {
    let n = 0;
    this.store.commit((p) => (n = setGlassFacade(p, all ? null : [this.state.activeLevelId])));
    if (!n) return this.app.toast('Наружных стен для стеклянного фасада нет: их нет совсем или они уже стеклянные', 'warn');
    this.app.toast(all ? 'Фасад всего дома теперь стеклянный' : `Фасад этажа «${this.state.level.name}» теперь стеклянный`, 'info', this._undoAction());
  }

  /** Колонны с шагом по этажу и балки по осям. */
  columnGrid(opts = {}) {
    let res = null;
    this.store.commit((p) => (res = columnGrid(p, this.state.activeLevelId, opts)));
    if (!res.columns) return this.app.toast('Колонны поставить негде: нет наружных стен или мешают мебель и лестницы', 'warn');
    this.state.setSelection(res.ids.map((id) => ({ kind: 'item', id })));
    const lost = res.skipped ? `. Пропущено мест: ${res.skipped} — там мебель, лестница или проём` : '';
    this.app.toast(`Колонн: ${res.columns}, балок: ${res.beams}${lost}`, 'info', this._undoAction());
  }

  /** Этажи разной формы: уступы, расширение, сдвиг, поворот (opts — см. planFloors). */
  shapeFloors(opts) {
    let res = null;
    this.store.commit((p) => (res = transformFloors(p, opts)));
    if (!res) return this.app.toast('Форма не изменилась: задайте шаг, а типовых этажей пусть будет поменьше', 'warn');
    if (!this.project.levels.some((l) => l.id === this.state.activeLevelId)) this.state.setLevel(res.levels[0]);
    const lost = lostText(res.lost);
    const split = res.split ? ' Типовой этаж разобран на отдельные.' : '';
    this.app.toast(`Этажей с новой формой: ${res.levels.length}.${split}${lost ? ` Не поместилось — ${lost}` : ''}`, lost ? 'warn' : 'info', this._undoAction());
  }

  /** Скруглить или срезать углы контура на этажах levels. */
  softenCorners(corners, radius, { chamfer = false, levels = [this.state.activeLevelId] } = {}) {
    let res = null;
    this.store.commit((p) => (res = roundCorners(p, levels, corners, radius, { chamfer })));
    if (!res.done.length) return this.app.toast('Углы не изменились: рядом слишком короткие стены', 'warn');
    const lost = lostText(res.lost);
    const missed = res.missed ? ` Этажей без такого угла: ${res.missed}.` : '';
    this.app.toast(`${chamfer ? 'Срезано' : 'Скруглено'} углов: ${res.corners}, этажей: ${res.done.length}.${missed}${lost ? ` Не поместилось — ${lost}` : ''}`, lost ? 'warn' : 'info', this._undoAction());
  }

  /** Пристроить контур к зданию (mode 'add') или вырезать его ('cut'); all — на всех надземных этажах. */
  combineShape(points, mode, all = true) {
    const levels = all ? [groundLevel(this.project), ...massLevels(this.project)].map((l) => l.id) : [this.state.activeLevelId];
    let res = null;
    this.store.commit((p) => (res = combineOutline(p, levels, points, mode)));
    if (!res.done.length) {
      const why = mode === 'add' ? 'Пристроить не к чему: контур внутри дома или на этаже нет стен' : 'Вырезать нечего: контур мимо дома, или от этажа ничего не останется';
      return this.app.toast(why, 'warn');
    }
    const lost = lostText(res.lost);
    const what = mode === 'add' ? 'Пристроено' : res.yard ? 'Внутренний двор готов' : 'Вырезано';
    this.app.toast(`${what}, этажей: ${res.done.length}.${lost ? ` Не поместилось — ${lost}` : ''}`, lost ? 'warn' : 'info', this._undoAction());
  }

  // ── Проект ─────────────────────────────────────────────────────────────

  async newProject() {
    if (this._hasContent() && !(await this.app.confirm('Начать новый проект? Текущий можно сохранить в файл через меню «Файл».', 'Новый проект'))) return;
    this._load(createEmptyProject());
    this.app.toast('Новый проект');
  }

  async applyHousePreset(id, params) {
    const name = HOUSE_PRESETS.find((p) => p.id === id)?.name;
    return this._applyNewProject(() => buildHousePreset(id, params), name);
  }

  /** Дом из библиотеки houses/ (entry — строка houses/index.json). */
  async applyLibraryHouse(entry) {
    const { loadLibraryHouse } = await import('../io/houseLibrary.js');
    return this._applyNewProject(() => loadLibraryHouse(entry), entry.name);
  }

  /** Заменить проект готовым (после вопроса, если в текущем что-то есть). */
  async _applyNewProject(make, name) {
    this._hadContentBeforeLoad = this._hasContent();
    if (this._hadContentBeforeLoad && !(await this.app.confirm('Заменить текущий проект пресетом? Действие можно отменить (Ctrl+Z).', 'Заменить'))) return false;
    let project;
    try {
      project = await make();
    } catch (err) {
      this.app.toast(`Не получилось загрузить: ${err.message}`, 'warn');
      return false;
    }
    if (!project) return false;
    this._load(normalizeProject(project), true);
    this.app.toast(`Загружен пресет «${name}»`, 'info', this._hadContentBeforeLoad ? this._undoAction() : {});
    return true;
  }

  /** Точка появления манекена: здесь, на активном этаже (или на участке, если вне комнат первого этажа). */
  setSpawn(point) {
    if (!point) return;
    const p = this.project;
    const lvl = this.state.activeLevelId;
    const ground = groundLevel(p)?.id === lvl;
    const inRoom = p.rooms.some((r) => r.levelId === lvl && pointInPolygon(point, r.points));
    const levelId = ground && !inRoom ? SITE_LEVEL : lvl;
    this.store.commit((pr) => {
      pr.site.spawn = { x: point.x, y: point.y, levelId };
    });
    this.state.setSetting('walkSpawn', 'point');
    this.app.toast(levelId === SITE_LEVEL ? 'Манекен будет появляться здесь, на участке' : 'Манекен будет появляться здесь', 'info', this._undoAction());
  }

  clearSpawn() {
    if (!this.project.site?.spawn) return;
    this.store.commit((pr) => {
      delete pr.site.spawn;
    });
    if (this.state.settings.walkSpawn === 'point') this.state.setSetting('walkSpawn', 'entrance');
    this.app.toast('Своя точка появления убрана — манекен появится у входа', 'info', this._undoAction());
  }

  loadProject(raw) {
    // вложенные в файл 3D-модели — в хранилище браузера, в проекте остаются ссылки
    if (raw?.models && typeof raw.models === 'object') {
      const models = raw.models;
      raw = { ...raw };
      delete raw.models;
      unpackModels(models).then(() => this.app.view3d?.invalidate());
    }
    if (raw?.photos && typeof raw.photos === 'object') {
      const { photos, ...rest } = raw;
      raw = rest;
      unpackPhotos(photos)
        .then(() => this.app.view3d?.reloadPhotos())
        .catch((err) => console.warn('Фото материалов не сохранились', err));
    }
    this._load(normalizeProject(raw), true);
  }

  /**
   * Проект от ИИ-помощника — одним шагом истории.
   * Правки: остаёмся на том же этаже (по номеру) и не двигаем вид.
   * Новый дом (fit): первый этаж и весь дом в кадре.
   */
  /**
   * @param opts.fit — показать весь дом (новый проект)
   * @param opts.replace — продолжение предыдущего шага ИИ: без нового шага истории
   */
  applyAiProject(project, { fit = false, replace = false } = {}) {
    // тот же этаж — по названию (ИИ мог добавить подвал снизу), иначе по номеру
    const name = this.state.level?.name;
    const byName = project.levels.findIndex((l) => l.name === name);
    const i = byName >= 0 ? byName : levelIndex(this.project, this.state.activeLevelId);
    this._load(project, true, { fit, levelIndex: fit ? -1 : i, replace });
  }

  _load(project, keepHistory = false, { fit = true, levelIndex: li = -1, replace = false } = {}) {
    this.app.editor.tool?.cancel?.();
    if (replace) this.store.replace(project);
    else this.store.load(project, { keepHistory });
    this.state.selection = [];
    const keep = li >= 0 ? project.levels[Math.min(li, project.levels.length - 1)] : null;
    this.state.activeLevelId = (keep || groundLevel(project)).id;
    this.app.bus.emit('level:changed', { levelId: this.state.activeLevelId });
    this.app.bus.emit('selection:changed', { selection: [] });
    if (!fit) return;
    this.app.editor.fitToContent({ includeSite: !project.walls.length });
    this.app.view3d?.frame();
  }

  _hasContent() {
    const p = this.project;
    return p.walls.length + p.items.filter((i) => i.levelId !== SITE_LEVEL).length + p.rooms.length > 0;
  }
}

export { DEFAULTS };
