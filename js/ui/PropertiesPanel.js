/**
 * Свойства выделенного объекта. Без выделения — параметры этажа и проекта.
 */
import { openCornersDialog, openFloorsDialog } from './MassingDialogs.js';
import { openMaterials } from './MaterialsDialog.js';
import { ARRANGE } from '../model/arrange.js';
import { itemThumb } from './itemThumb.js';
import { h, icon, clear } from './dom.js';
import { renderForm } from './Form.js';
import { SCHEMAS, LEVEL_SCHEMA, PROJECT_SCHEMA } from '../model/schemas.js';
import { getEntity, getLevel, KIND_LABEL, SITE_LEVEL } from '../model/project.js';
import { catalogItem } from '../model/catalog.js';
import { propsKey } from '../model/itemProps.js';
import { openArcDialog, openGridDialog } from './ShapeDialogs.js';
import { OPENING_KINDS } from '../model/defaults.js';
import { fmtLenShort } from '../core/format.js';

export class PropertiesPanel {
  constructor(app, root) {
    this.app = app;
    this.root = root;
    this.forms = [];
    this.key = '';
    app.bus.on('selection:changed', () => this.render());
    app.bus.on('level:changed', () => this.render());
    app.bus.on('project:changed', ({ reason }) => {
      if (reason === 'undo' || reason === 'redo' || reason === 'load') this.render();
      else this.refresh(reason);
    });
    app.bus.on('properties:focus', () => {
      this.app.ui.side.open('properties');
      // на телефоне не вызываем клавиатуру сразу — она закроет полшторки
      if (!this.app.state.coarse) requestAnimationFrame(() => this.root.querySelector('input[type=text], input')?.focus());
    });
    this.render();
  }

  refresh(reason) {
    const sel = this.app.state.selection;
    const key = this._key(sel);
    if (key !== this.key) return this.render();
    for (const f of this.forms) f.refresh();
    this._refreshTitle?.(reason);
  }

  _key(sel) {
    // поля формы зависят от вида объекта (форма лестницы, тип этажа) — при смене перестраиваем
    const p = this.app.project;
    const lvl = getLevel(p, this.app.state.activeLevelId);
    const one = sel.length === 1 ? getEntity(p, sel[0].kind, sel[0].id) : null;
    const shape = one ? `${one.shape ?? ''}${one.type ?? ''}${one.kind ?? ''}${one.style ?? ''}` : '';
    return `${this.app.state.activeLevelId}:${lvl?.kind}|${sel.map((s) => `${s.kind}:${s.id}`).join(',')}|${shape}`;
  }

  render() {
    const { app } = this;
    const sel = app.state.selection;
    this.key = this._key(sel);
    this.forms = [];
    this._refreshTitle = null;
    clear(this.root);
    this.root.classList.toggle('has-target', sel.length > 0);

    if (sel.length === 0) return this._renderLevel();
    if (sel.length > 1) return this._renderMulti(sel);

    const ref = sel[0];
    const getTarget = () => getEntity(app.project, ref.kind, ref.id);
    const target = getTarget();
    if (!target) return this._renderLevel();
    const titleEl = h('h3', {}, this._title(ref, target));
    this._refreshTitle = (reason) => {
      const t = getTarget();
      if (t) titleEl.textContent = this._title(ref, t);
      if (t && this.thumbBox) {
        if (reason !== 'gesture') this._syncThumb(t); // размер ещё меняют — картинку соберём в конце
        this._syncDims(t);
      }
    };
    // вид предмета с его размерами и цветом; своя .glb-модель грузится отдельно — без картинки
    this.thumbBox = ref.kind === 'item' && target.type !== 'custom' ? h('div', { class: 'item-look' }) : null;
    this.thumbKey = '';
    if (this.thumbBox) this._syncThumb(target);
    const schema = SCHEMAS[ref.kind] || [];
    const form = this._form(schema, getTarget, (field, value, p) => field.set(getEntity(p, ref.kind, ref.id), value, p));
    const head = h('div', { class: 'panel-head' }, titleEl);
    if (this.thumbBox) {
      // на телефоне — одной строкой: картинка слева, название и размеры справа
      this.lookDims = h('p', { class: 'look-dims' });
      this._syncDims(target);
      head.append(this.lookDims);
      form.el.classList.toggle('form-named', !target.name);
    }
    this.root.append(this.thumbBox ? h('div', { class: 'look-head' }, head, this.thumbBox) : head, form.el, this._actions(ref));
  }

  /**
   * Форма свойств: правка — один шаг истории; пока держат − или +, план меняется на глазах,
   * а шаг истории всё равно один.
   * @param set — (field, value, project) => void
   */
  _form(fields, getTarget, set) {
    const { store } = this.app;
    const after = (field) => field.rebuild && this.render();
    const form = renderForm(
      fields,
      getTarget,
      () => this.app.project,
      (field, value) => {
        store.commit((p) => set(field, value, p));
        after(field);
      },
      {
        change: (field, value) => store.gesture((p) => set(field, value, p)),
        end: (field) => {
          store.endGesture();
          after(field);
        },
      },
    );
    this.forms.push(form);
    return form;
  }

  _syncDims(it) {
    this.lookDims.textContent = `${[it.w, it.d, it.h].map(fmtLenShort).join(' × ')} м`;
  }

  /** Картинка в свойствах — заново, только если изменился вид предмета. */
  _syncThumb(it) {
    const key = [it.type, it.w, it.d, it.h, it.color, propsKey(it)].join('|');
    if (!this.thumbBox || key === this.thumbKey) return;
    this.thumbKey = key;
    this.thumbBox.replaceChildren(itemThumb(it, 'item-look-img'));
  }

  _title(ref, e) {
    if (ref.kind === 'item') return catalogItem(e.type)?.name || 'Объект';
    if (ref.kind === 'room') return e.name || 'Комната';
    if (ref.kind === 'opening') return OPENING_KINDS[e.kind] || 'Проём';
    return KIND_LABEL[ref.kind] || 'Объект';
  }

  _actions(ref) {
    const c = this.app.commands;
    const btn = (ic, label, fn, cls = '') => h('button', { class: `btn btn-small ${cls}`, onclick: fn }, icon(ic, 16), label);
    const list = [];
    if (ref.kind === 'opening') {
      list.push(btn('flip', 'Сторона', () => c.flipOpening(false)));
      list.push(btn('flip', 'Петли', () => c.flipOpening(true)));
    } else if (ref.kind === 'room') {
      list.push(btn('image', 'Своё фото: пол и стены', () => openMaterials(this.app, ref.id)));
      list.push(btn('wall', 'Разделить пополам', () => c.splitRoom(ref.id)));
    } else if (ref.kind !== 'site') {
      if (ref.kind === 'wall') list.push(btn('arch', 'Дугой…', () => openArcDialog(this.app, ref.id)));
      list.push(btn('copy', 'Копия', () => c.duplicate()));
      if (['item', 'stair', 'roof', 'wall', 'room', 'zone', 'void'].includes(ref.kind)) list.push(btn('rotate', '90°', () => c.rotateSelection(90)));
    }
    list.push(this._aiButton(ref.kind === 'site' ? { levelId: SITE_LEVEL } : { selection: [{ kind: ref.kind, id: ref.id }] }));
    if (ref.kind !== 'site') list.push(btn('trash', 'Удалить', () => c.deleteSelection(), 'btn-danger-ghost'));
    return h('div', { class: 'panel-actions' }, list);
  }

  /** «Запрос ИИ»: помощник изменит только эту область (объект, выделенное или этаж). */
  _aiButton(target, label = 'Запрос ИИ') {
    return h('button', { class: 'btn btn-small', 'data-tip': 'ИИ-помощник изменит только это', onclick: () => this.app.ui.side.ai.ask(target) }, icon('spark', 16), label);
  }

  /**
   * Несколько объектов одного вида — общие свойства (тип стены, отделка, материал пола…)
   * меняются у всех разом. Значения показаны по первому объекту.
   */
  _bulkForm(sel) {
    const { app } = this;
    const kind = sel[0].kind;
    if (!sel.every((s) => s.kind === kind)) return null;
    const fields = (SCHEMAS[kind] || []).filter((f) => f.bulk).map((f) => (f.bulkLabel ? { ...f, label: f.bulkLabel } : f));
    if (!fields.length) return null;
    const getTarget = () => getEntity(app.project, kind, sel[0].id);
    if (!getTarget()) return null;
    const form = this._form(fields, getTarget, (field, value, p) => {
      const first = getEntity(p, kind, sel[0].id);
      for (const s of sel) {
        const e = getEntity(p, kind, s.id);
        if (!e || (field.visible && !field.visible(e, p))) continue;
        if (field.bulkSet) field.bulkSet(e, value, p, first);
        else field.set(e, value, p);
      }
    });
    return h('div', {}, h('p', { class: 'muted small' }, 'Изменения применяются ко всем выделенным:'), form.el);
  }

  /** Кнопки выравнивания предметов: края, оси, равные промежутки. */
  _arrange() {
    const b = ([mode, label]) => h('button', { class: 'icon-btn', 'aria-label': label, 'data-tip': label, dataset: { arrange: mode }, onclick: () => this.app.commands.arrange(mode) }, icon(`al-${mode}`, 20));
    return h('div', { class: 'arrange' }, h('p', { class: 'muted small' }, 'Выровнять предметы'), h('div', { class: 'arrange-row' }, Object.entries(ARRANGE).map(b)));
  }

  _renderMulti(sel) {
    const c = this.app.commands;
    const counts = {};
    for (const s of sel) counts[s.kind] = (counts[s.kind] || 0) + 1;
    const summary = Object.entries(counts)
      .map(([k, n]) => `${KIND_LABEL[k] || k}: ${n}`)
      .join(', ');
    this.root.append(
      h('div', { class: 'panel-head' }, h('h3', {}, `Выделено: ${sel.length}`)),
      h('p', { class: 'muted' }, summary),
      this._bulkForm(sel),
      sel.filter((s) => s.kind === 'item').length > 1 ? this._arrange() : '',
      h(
        'div',
        { class: 'panel-actions' },
        h('button', { class: 'btn btn-small', onclick: () => c.duplicate() }, icon('copy', 16), 'Копия'),
        h('button', { class: 'btn btn-small', onclick: () => c.rotateSelection(90) }, icon('rotate', 16), '90°'),
        this._aiButton({ selection: sel.map((s) => ({ kind: s.kind, id: s.id })) }),
        h('button', { class: 'btn btn-small btn-danger-ghost', onclick: () => c.deleteSelection() }, icon('trash', 16), 'Удалить'),
      ),
    );
  }

  _renderLevel() {
    const { app } = this;
    const levelId = app.state.activeLevelId;
    const getLevelT = () => getLevel(app.project, levelId);
    const lf = this._form(LEVEL_SCHEMA, getLevelT, (field, value, p) => field.set(getLevel(p, levelId), value, p));
    const pf = this._form(PROJECT_SCHEMA, () => app.project, (field, value, p) => field.set(p, value, p));
    pf.el.classList.add('form-project');
    this.root.append(
      h('div', { class: 'panel-head' }, h('h3', {}, getLevelT()?.name || 'Этаж')),
      lf.el,
      h(
        'div',
        { class: 'panel-actions' },
        h('button', { class: 'btn btn-small', onclick: () => app.commands.autoRooms() }, icon('room', 16), 'Найти комнаты'),
        h('button', { class: 'btn btn-small', onclick: () => app.editor.setTool('roof') }, icon('roof', 16), 'Крыша'),
        h('button', { class: 'btn btn-small', 'data-tip': 'Колонны с шагом и балки по осям этажа', onclick: () => openGridDialog(app) }, icon('grid', 16), 'Колонны'),
        h('button', { class: 'btn btn-small', 'data-tip': 'Уступы, нависание, сдвиг, поворот и наклонные стены', onclick: () => openFloorsDialog(app) }, icon('layers', 16), 'Форма этажей'),
        h('button', { class: 'btn btn-small', 'data-tip': 'Скруглить или срезать углы здания', onclick: () => openCornersDialog(app) }, icon('arch', 16), 'Углы'),
        this._aiButton({ levelId }, 'Запрос ИИ по этажу'),
      ),
      h('div', { class: 'panel-head panel-head-sub' }, h('h3', {}, 'Проект')),
      pf.el,
      h(
        'div',
        { class: 'panel-actions' },
        h('button', { class: 'btn btn-small', onclick: () => app.state.select({ kind: 'site', id: 'site' }) }, icon('site', 16), 'Участок и забор'),
      ),
      h('p', { class: 'muted small' }, 'Кликните по объекту на плане или в 3D, чтобы изменить его размеры, тип и цвет.'),
    );
  }
}
