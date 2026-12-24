/**
 * Просмотр инженерных сетей: план с трассами и «рентген» в 3D. Панель поверх плана и 3D —
 * что показать, условные цвета, метраж и количество точек.
 */
import { h, icon, clear } from './dom.js';
import { MEP_VIEWS, itemLayer } from '../model/layers.js';
import { catalogItem } from '../model/catalog.js';
import { ROUTES, mepRoutes, isFixture } from '../geometry/mepRoutes.js';
import { openMenu } from './ContextMenu.js';

const plural = (n, one, few, many) => {
  const a = n % 100;
  const b = n % 10;
  return a > 10 && a < 20 ? many : b === 1 ? one : b > 1 && b < 5 ? few : many;
};

export class MepView {
  constructor(app, stage) {
    this.app = app;
    this._routes = null;
    this.el = h('section', { class: 'mep-view', hidden: true, 'aria-label': 'Просмотр инженерных сетей' });
    stage.append(this.el);
    // высота панели — чтобы кнопки у нижнего края телефона встали над ней
    new ResizeObserver(() => document.body.style.setProperty('--mep-h', `${this.el.offsetHeight}px`)).observe(this.el);
    const { bus } = app;
    bus.on('project:changed', ({ reason }) => {
      this._routes = null;
      if (reason !== 'gesture') this.render();
    });
    bus.on('settings:changed', ({ key }) => key === 'mepView' && this.render());
  }

  get view() {
    return this.app.state.settings.mepView || '';
  }

  /** Трассы проекта: считаются один раз до следующей правки. */
  routes() {
    return (this._routes ||= mepRoutes(this.app.project));
  }

  set(view) {
    this.app.state.setSetting('mepView', view);
  }

  toggle() {
    this.set(this.view ? '' : 'all');
  }

  menu(anchor) {
    openMenu(this.app, {
      anchor,
      title: 'Просмотр сетей: план и рентген в 3D',
      sheet: this.app.state.isPhone,
      items: [
        ...Object.entries(MEP_VIEWS).map(([id, v]) => ({ label: v.name, icon: v.icon, active: this.view === id, onClick: () => this.set(id) })),
        ...(this.view ? [{ separator: true }, { label: 'Обычный вид', icon: 'close', onClick: () => this.set('') }] : []),
      ],
    });
  }

  render() {
    const v = MEP_VIEWS[this.view];
    this.el.hidden = !v;
    document.body.classList.toggle('mep-on', !!v);
    if (!v) return;
    clear(this.el);
    const { project } = this.app;
    const { totals, hubs } = this.routes();
    const points = project.items.filter((i) => (catalogItem(i.type)?.category === 'mep' ? this.view === 'all' || itemLayer(i) === this.view : v.kinds.includes('cold') && isFixture(i.type))).length;
    const rows = v.kinds.filter((k) => totals[k] > 0.05);
    const assumed = hubs.some((x) => x.assumed && (this.view === 'all' || x.layer === this.view));
    this.el.append(
      h(
        'div',
        { class: 'mep-tabs', role: 'group' },
        Object.entries(MEP_VIEWS).map(([id, x]) => h('button', { class: `mep-tab ${id === this.view ? 'active' : ''}`, 'aria-pressed': String(id === this.view), 'aria-label': x.name, 'data-tip': x.name, dataset: { mep: id }, onclick: () => this.set(id) }, icon(x.icon, 17), h('span', {}, x.short))),
        h('button', { class: 'mep-tab mep-close', 'aria-label': 'Обычный вид', 'data-tip': 'Обычный вид', onclick: () => this.set('') }, icon('close', 17)),
      ),
      rows.length
        ? h('ul', { class: 'mep-legend' }, rows.map((k) => h('li', {}, h('i', { style: `background:${ROUTES[k].color}` }), h('span', {}, ROUTES[k].name), h('strong', {}, `≈ ${Math.round(totals[k])} м`))))
        : h('p', { class: 'mep-note' }, 'Здесь пока нечего показать. Поставьте приборы: «Каталог» → «Инженерия» и «Санузел».'),
      h('p', { class: 'mep-note' }, `${points} ${plural(points, 'прибор', 'прибора', 'приборов')}. Трассы программа провела по стенам сама — это схема, не рабочий проект.${assumed ? ' Щита, котла или ввода в проекте нет: место условное.' : ''}`),
    );
  }
}
