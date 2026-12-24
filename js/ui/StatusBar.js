/** Строка состояния: подсказка инструмента, координаты, переключатели, автосохранение. Плюс кнопки масштаба на плане. */
import { h, icon } from './dom.js';
import { fmtLenShort } from '../core/format.js';
import { openLayersMenu } from './layersMenu.js';
import { openAbout } from './AboutDialog.js';
import { APP_VERSION } from '../version.js';
import { LAYERS, layerVisible } from '../model/layers.js';

const TOGGLES = [
  ['snap', 'magnet', 'Привязки', 'Прилипание к стенам, углам, сетке. Alt — временно выключить'],
  ['dims', 'ruler', 'Размеры', 'Размерные линии на плане'],
  ['lowerLevel', 'ghost', 'Этаж ниже', 'Показывать стены этажа ниже пунктиром'],
];

export class StatusBar {
  constructor(app, root, zoomRoot) {
    this.app = app;
    this.hint = h('div', { class: 'status-hint', 'aria-live': 'polite' });
    this.coords = h('div', { class: 'status-coords' }, 'x —  y —');
    this.saved = h('div', { class: 'status-saved' });
    this.checks = h('button', { class: 'status-checks', hidden: true, 'data-tip': 'Проверка проекта: что стоит друг в друге, в стенах, загораживает двери', onclick: () => app.checks.open() });
    this.toggles = TOGGLES.map(([key, ic, label, tip]) =>
      h(
        'button',
        {
          class: 'toggle',
          'data-tip': tip,
          'aria-pressed': String(!!app.state.settings[key]),
          dataset: { key },
          onclick: () => app.state.setSetting(key, !app.state.settings[key]),
        },
        icon(ic, 16),
        h('span', {}, label),
      ),
    );
    this.layersBtn = h(
      'button',
      { class: 'toggle', 'data-tip': 'Слои: мебель, электрика, сантехника, отопление', 'aria-haspopup': 'menu', onclick: (e) => openLayersMenu(app, e.currentTarget) },
      icon('layers', 16),
      h('span', {}, 'Слои'),
    );
    this.mepBtn = h(
      'button',
      { class: 'toggle', dataset: { mepToggle: '1' }, 'data-tip': 'Просмотр сетей: электрика, вода, отопление — схемой на плане и рентгеном в 3D', 'aria-haspopup': 'menu', onclick: (e) => app.ui.mep.menu(e.currentTarget) },
      icon('xray', 16),
      h('span', {}, 'Сети'),
    );
    const version = h('button', { class: 'toggle status-version', 'data-tip': 'О программе: что нового в этой версии', onclick: () => openAbout(app) }, `v${APP_VERSION}`);
    root.append(this.hint, h('div', { class: 'status-right' }, this.checks, this.coords, ...this.toggles, this.layersBtn, this.mepBtn, this.saved, version));

    this.zoomLabel = h('button', { class: 'zoom-label', 'data-tip': 'Показать весь дом · Home', onclick: () => app.editor.fitToContent() }, '100%');
    zoomRoot.append(
      h('button', { class: 'icon-btn', 'aria-label': 'Уменьшить', onclick: () => app.editor.zoomBy(0.8) }, icon('minus', 18)),
      this.zoomLabel,
      h('button', { class: 'icon-btn', 'aria-label': 'Увеличить', onclick: () => app.editor.zoomBy(1.25) }, icon('plus', 18)),
      h(
        'button',
        {
          class: 'icon-btn zoom-fit',
          'data-tip': 'Весь участок',
          'aria-label': 'Показать всё',
          onclick: () => app.editor.fitToContent({ includeSite: !app.state.isPhone }),
        },
        icon('fit', 18),
        h('span', { class: 'only-phone' }, 'Весь дом'),
      ),
    );

    app.bus.on('hint:changed', ({ text }) => (this.hint.textContent = text));
    app.bus.on('cursor:moved', (p) => (this.coords.textContent = `x ${fmtLenShort(p.x)}  y ${fmtLenShort(p.y)}`));
    app.bus.on('settings:changed', () => this._syncToggles());
    app.bus.on('zoom:changed', () => this._syncZoom());
    app.bus.on('autosave', ({ ok }) => {
      this.saved.textContent = ok ? 'Сохранено в браузере' : 'Не удалось сохранить';
      this.saved.classList.toggle('error', !ok);
      this.saved.classList.add('flash');
      setTimeout(() => this.saved.classList.remove('flash'), 900);
    });
    app.bus.on('checks:changed', ({ issues }) => {
      const e = issues.filter((i) => i.level === 'error').length;
      this.checks.hidden = !issues.length;
      this.checks.classList.toggle('bad', e > 0);
      this.checks.replaceChildren(icon('warn', 16), h('span', {}, app.checks.summary));
    });
    this._syncZoom();
    this._syncToggles();
  }

  _syncToggles() {
    const st = this.app.state.settings;
    for (const b of this.toggles) b.setAttribute('aria-pressed', String(!!st[b.dataset.key]));
    this.mepBtn.setAttribute('aria-pressed', String(!!st.mepView));
    // «Слои» подсвечены, если что-то скрыто
    this.layersBtn.setAttribute('aria-pressed', String(LAYERS.some(([k]) => !layerVisible({ ...st, mepView: '' }, k))));
  }

  _syncZoom() {
    // 100% ≈ 50 пикселей на метр
    this.zoomLabel.textContent = `${Math.round((this.app.editor.viewport.scale / 50) * 100)}%`;
  }
}
