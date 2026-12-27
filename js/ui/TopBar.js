/**
 * Верхняя панель.
 *  ПК: марка, название проекта, отмена/повтор, режим вида, пресеты, файл, поиск команд, настройки, справка.
 *  Планшет: плюс выбор этажа и кнопка панели свойств.
 *  Телефон: меню ☰, отмена/повтор, выбор этажа, План/3D — остальное внутри меню:
 *  название проекта, плитки частого, короткие группы (_phoneMenu).
 */
import { openShare } from './ShareDialog.js';
import { openMaterials } from './MaterialsDialog.js';
import { openAbout } from './AboutDialog.js';
import { APP_VERSION } from '../version.js';
import { h, icon } from './dom.js';
import { openMenu } from './ContextMenu.js';
import { openLayersMenu } from './layersMenu.js';
import { levelElevation } from '../model/project.js';
import { fmtElev } from '../core/format.js';

export class TopBar {
  constructor(app, root) {
    this.app = app;
    this.root = root;
    this._render();
    app.bus.on('history:changed', () => this._syncHistory());
    app.bus.on('view:changed', () => this._syncView());
    app.bus.on('level:changed', () => this._syncLevel());
    app.bus.on('project:changed', ({ reason }) => {
      if (reason === 'gesture') return;
      if (document.activeElement !== this.nameInput) this.nameInput.value = app.project.name;
      this._syncLevel();
    });
  }

  _render() {
    const app = this.app;
    this.nameInput = h('input', {
      class: 'project-name',
      value: app.project.name,
      'aria-label': 'Название проекта',
      spellcheck: 'false',
      onchange: (e) => app.store.commit((p) => (p.name = e.target.value.trim() || 'Без названия')),
      onkeydown: (e) => e.key === 'Enter' && e.target.blur(),
    });
    this.undoBtn = h('button', { class: 'icon-btn', 'data-tip': 'Отменить · Ctrl+Z', 'aria-label': 'Отменить', onclick: () => app.commands.undo() }, icon('undo'));
    this.redoBtn = h('button', { class: 'icon-btn', 'data-tip': 'Повторить · Ctrl+Shift+Z', 'aria-label': 'Повторить', onclick: () => app.commands.redo() }, icon('redo'));

    const views = [
      ['plan', 'plan', 'План', '1'],
      ['split', 'split', 'План и 3D', '2'],
      ['3d', 'cube', '3D', '3'],
    ];
    this.viewBtns = views.map(([mode, ic, label, key]) =>
      h(
        'button',
        { class: 'seg-btn', dataset: { mode }, 'data-tip': `${label} · ${key}`, 'aria-label': label, onclick: () => app.setViewMode(mode) },
        icon(ic, 18),
        h('span', { class: 'seg-label' }, label),
      ),
    );

    this.levelChip = h(
      'button',
      { class: 'level-chip', 'aria-haspopup': 'menu', 'aria-label': 'Этаж', onclick: (e) => this._levelMenu(e.currentTarget) },
      h('span', { class: 'level-chip-name' }),
      icon('chevronDown', 16),
    );

    const fileBtn = h(
      'button',
      { class: 'btn btn-ghost', 'aria-haspopup': 'menu', onclick: (e) => openMenu(app, { anchor: e.currentTarget, align: 'right', items: this._fileItems() }) },
      icon('file', 18),
      h('span', {}, 'Файл'),
    );

    this.root.append(
      h('button', { class: 'icon-btn only-phone', 'aria-label': 'Меню', 'aria-haspopup': 'menu', onclick: () => this._phoneMenu() }, icon('menu')),
      h('div', { class: 'brand only-desktop' }, h('span', { class: 'brand-mark', 'aria-hidden': 'true' }), h('span', { class: 'brand-name' }, 'HousePlan')),
      h('div', { class: 'topbar-project only-desktop' }, this.nameInput),
      h('div', { class: 'topbar-history' }, this.undoBtn, this.redoBtn),
      h('div', { class: 'topbar-spacer only-phone' }),
      this.levelChip,
      h('div', { class: 'seg view-switch', role: 'group', 'aria-label': 'Режим просмотра' }, this.viewBtns),
      h(
        'div',
        { class: 'topbar-actions only-desktop' },
        h('button', { class: 'btn btn-accent', onclick: () => app.ui.presets.open() }, icon('presets', 18), h('span', {}, 'Пресеты')),
        h('button', { class: 'icon-btn', 'data-tip': 'Город: настоящий район с картой и 3D', 'aria-label': 'Город', onclick: () => app.openCity() }, icon('city')),
        h('button', { class: 'btn btn-ghost topbar-ai', 'aria-label': 'ИИ-помощник', 'data-tip': 'ИИ-помощник: построить или изменить дом словами', onclick: () => app.ui.side.ai.focus() }, icon('spark', 18), h('span', {}, 'ИИ')),
        fileBtn,
        h('button', { class: 'icon-btn', 'data-tip': 'Поиск команд · Ctrl+K', 'aria-label': 'Поиск команд', onclick: () => app.ui.palette.open() }, icon('search')),
        h('button', { class: 'icon-btn', 'data-tip': 'Настройки', 'aria-label': 'Настройки', onclick: () => app.ui.settings.open() }, icon('settings')),
        h('button', { class: 'icon-btn', 'data-tip': 'Справка · F1', 'aria-label': 'Справка', onclick: () => app.ui.help.open() }, icon('help')),
        (this.sideBtn = h('button', { class: 'icon-btn side-toggle', 'aria-label': 'Панель справа', 'aria-pressed': 'true', 'data-tip': 'Панель справа: этажи, свойства, каталог · Ctrl+\\', onclick: () => app.ui.side.toggle() }, icon('panel'))),
      ),
    );
    this._syncHistory();
    this._syncView();
    this._syncLevel();
    // кнопка показывает, видна ли панель справа
    const syncSide = () => this.sideBtn?.setAttribute('aria-pressed', String(!!app.ui.side?.isOpen));
    app.bus.on('panes:changed', syncSide);
    app.bus.on('sheet:changed', syncSide);
    syncSide();
  }

  _fileItems() {
    const app = this.app;
    return [
      { label: 'Новый проект', icon: 'plus', onClick: () => app.commands.newProject() },
      { label: 'Открыть файл…', icon: 'open', kbd: 'Ctrl+O', onClick: () => app.file.open() },
      { label: 'Сохранить в файл', icon: 'save', kbd: 'Ctrl+S', onClick: () => app.file.save() },
      { label: 'Ссылка на дом…', icon: 'send', onClick: () => openShare(app) },
      { label: 'Импорт и экспорт…', icon: 'swap', onClick: () => app.ui.exchange.open('import') },
      { label: 'ИИ-помощник (Claude)', icon: 'spark', onClick: () => app.ui.side.ai.focus() },
      { label: 'Промпт для другой нейросети…', icon: 'chat', onClick: () => app.ui.exchange.open('ai') },
      { separator: true },
      { label: 'Варианты проекта и сравнение…', icon: 'copyv', onClick: () => app.ui.variants.open() },
      { label: 'Свои материалы (фото)…', icon: 'image', onClick: () => openMaterials(app) },
      { label: 'Смета и спецификации…', icon: 'calc', onClick: () => app.ui.estimate.open() },
      { label: 'Чертежи для печати и PDF…', icon: 'print', onClick: () => app.ui.drawings.open() },
      { separator: true },
      { label: 'Картинка плана (PNG)', icon: 'image', onClick: () => app.file.exportPlanPNG() },
      { label: 'Картинка 3D-вида (PNG)', icon: 'image', onClick: () => app.file.export3DPNG() },
      { label: '3D-модель для Blender, SketchUp (glTF)', icon: 'cube', onClick: () => app.file.export3DModel('glb') },
      { label: '3D-модель, только геометрия (OBJ)', icon: 'cube', onClick: () => app.file.export3DModel('obj') },
    ];
  }

  /** Меню ☰ телефона: сверху название проекта и плитки частого, ниже — короткие группы. */
  _phoneMenu() {
    const app = this.app;
    const wide = app.fullscreen.wanted;
    const later = (fn) => () => setTimeout(fn, 0); // следующая шторка — после того, как закроется эта
    openMenu(app, {
      sheet: true,
      title: 'Меню проекта',
      header: this._nameField(),
      items: [
        {
          tiles: [
            { label: 'ИИ-помощник', icon: 'spark', onClick: () => app.ui.side.ai.focus() },
            { label: 'Готовые дома', icon: 'home', onClick: () => app.ui.presets.open('library') },
            { label: 'Сохранить', icon: 'save', onClick: () => app.file.save() },
            { label: 'Открыть', icon: 'open', onClick: () => app.file.open() },
            { label: 'Ссылка на дом', icon: 'send', onClick: () => openShare(app) },
            { label: 'Смета', icon: 'calc', onClick: () => app.ui.estimate.open() },
            { label: 'Чертежи', icon: 'print', onClick: () => app.ui.drawings.open() },
            { label: 'Настройки', icon: 'settings', onClick: () => app.ui.settings.open() },
            { label: 'Город', icon: 'city', onClick: () => app.openCity() },
          ],
        },
        { heading: 'Проект' },
        { label: 'Новый проект', icon: 'plus', onClick: () => app.commands.newProject() },
        { label: 'Варианты и сравнение', icon: 'copyv', onClick: () => app.ui.variants.open() },
        { label: 'Свои материалы (фото)', icon: 'image', onClick: () => openMaterials(app) },
        { heading: 'Вид' },
        { label: 'Слои: мебель, электрика, вода…', icon: 'layers', onClick: later(() => openLayersMenu(app)) },
        { label: 'Просмотр сетей: план и рентген 3D', icon: 'xray', onClick: later(() => app.ui.mep.menu()) },
        app.fullscreen.canToggle ? { label: wide ? 'Обычный экран' : 'Во весь экран', icon: 'fit', onClick: () => app.fullscreen.set(!wide) } : null,
        { heading: 'Выгрузить' },
        { label: 'Импорт и экспорт…', icon: 'swap', onClick: () => app.ui.exchange.open('import') },
        { label: 'Картинка плана (PNG)', icon: 'image', onClick: () => app.file.exportPlanPNG() },
        { label: 'Картинка 3D-вида (PNG)', icon: 'image', onClick: () => app.file.export3DPNG() },
        { label: '3D-модель для Blender (glTF)', icon: 'cube', onClick: () => app.file.export3DModel('glb') },
        { label: '3D-модель, только форма (OBJ)', icon: 'cube', onClick: () => app.file.export3DModel('obj') },
        { heading: 'Помощь' },
        { label: 'Как пользоваться', icon: 'help', onClick: () => app.ui.help.open() },
        { label: 'Промпт для другой нейросети', icon: 'chat', onClick: () => app.ui.exchange.open('ai') },
        app.pwa?.canInstall ? { label: 'Установить: открывается сразу во весь экран', icon: 'download', onClick: () => app.pwa.install() } : null,
        { label: `О программе · версия ${APP_VERSION}`, icon: 'info', onClick: () => openAbout(app) },
      ],
    });
  }

  /** Название проекта в шапке меню телефона: коснулись — переименовали. */
  _nameField() {
    const input = h('input', {
      class: 'ctx-name',
      value: this.app.project.name,
      'aria-label': 'Название проекта',
      autocomplete: 'off',
      spellcheck: 'false',
      enterkeyhint: 'done',
      onfocus: () => input.select(),
      onchange: () => this.app.store.commit((p) => (p.name = input.value.trim() || 'Без названия')),
      onkeydown: (e) => e.key === 'Enter' && input.blur(),
    });
    return h('label', { class: 'ctx-name-row' }, input, icon('edit', 18));
  }

  _levelMenu(anchor) {
    const app = this.app;
    const project = app.project;
    const items = [...project.levels].reverse().map((l) => ({
      label: `${l.name}  ·  ${fmtElev(levelElevation(project, l.id))} м`,
      icon: 'layers',
      active: l.id === app.state.activeLevelId,
      onClick: () => app.state.setLevel(l.id),
    }));
    openMenu(app, {
      anchor,
      align: 'right',
      sheet: app.state.isPhone,
      title: 'Этажи',
      items: [
        ...items,
        { separator: true },
        { label: 'Добавить этаж (наружные стены)', icon: 'plus', onClick: () => app.commands.addLevel('exterior') },
        { label: 'Добавить этаж (вся планировка)', icon: 'copy', onClick: () => app.commands.addLevel('all') },
        { label: 'Добавить мансарду', icon: 'roof', onClick: () => app.commands.addAttic() },
        { label: 'Добавить цокольный этаж', icon: 'layers', onClick: () => app.commands.addBasement(true) },
        { label: 'Добавить подвал', icon: 'layers', onClick: () => app.commands.addBasement(false) },
        { label: 'Настроить этажи…', icon: 'settings', onClick: () => app.ui.side.open('levels') },
      ],
    });
  }

  _syncHistory() {
    this.undoBtn.disabled = !this.app.store.canUndo;
    this.redoBtn.disabled = !this.app.store.canRedo;
  }

  _syncView() {
    for (const b of this.viewBtns) {
      const on = b.dataset.mode === this.app.state.viewMode;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', String(on));
    }
  }

  _syncLevel() {
    const l = this.app.state.level;
    this.levelChip.querySelector('.level-chip-name').textContent = l?.name || 'Этаж';
  }
}
