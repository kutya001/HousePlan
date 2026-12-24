/** Каталог мебели и объектов участка: поиск, категории, перетаскивание на план. */
import { h, clear, icon } from './dom.js';
import { CATALOG, CATEGORIES } from '../model/catalog.js';
import { itemThumb } from './itemThumb.js';
import { fmtLenShort } from '../core/format.js';

const RECENT_KEY = 'houseplan.recent.v1';

function loadRecent() {
  try {
    return JSON.parse(localStorage.getItem(RECENT_KEY) || '[]').filter((t) => CATALOG.some((c) => c.type === t));
  } catch {
    return [];
  }
}

export class CatalogPanel {
  constructor(app, root) {
    this.app = app;
    this.root = root;
    this.recent = loadRecent();
    this.category = this.recent.length ? 'recent' : 'living';
    this.query = '';
    this._build();
    app.bus.on('tool:changed', () => this._syncActive());
    app.bus.on('theme:changed', () => this._renderGrid());
  }

  _build() {
    const search = h('input', {
      type: 'search',
      class: 'catalog-search',
      placeholder: 'Найти: диван, ванна, дерево…',
      'aria-label': 'Поиск по каталогу',
      oninput: (e) => {
        this.query = e.target.value.trim().toLowerCase();
        this._renderGrid();
      },
    });
    this.chips = h(
      'div',
      { class: 'chips', role: 'tablist' },
      [{ id: 'recent', name: 'Недавние' }, { id: 'all', name: 'Все' }, ...CATEGORIES].map((c) =>
        h(
          'button',
          {
            class: `chip ${c.id === this.category ? 'active' : ''}`,
            role: 'tab',
            dataset: { cat: c.id },
            onclick: () => {
              this.category = c.id;
              this.query = '';
              search.value = '';
              for (const b of this.chips.children) b.classList.toggle('active', b.dataset.cat === c.id);
              this._renderGrid();
              if (this.app.state.compact) this._toStart();
            },
          },
          c.name,
        ),
      ),
    );
    this._syncRecentChip();
    this.grid = h('div', { class: 'catalog-grid' });
    const own = h(
      'button',
      { class: 'btn btn-small catalog-own', 'data-tip': 'Свой файл .glb (glTF 2.0): мебель, техника, машина. Хранится в браузере и сохраняется в файл проекта', onclick: () => this.app.file.importModel() },
      icon('cube', 16),
      'Своя 3D-модель (.glb)',
    );
    const tip = this.app.state.coarse
      ? 'Коснитесь предмета, затем — места на плане или в 3D.'
      : 'Кликните предмет и поставьте на план, или перетащите мышью — и на план, и прямо в 3D. R — повернуть.';
    // на телефоне поиск и категории остаются сверху, пока список прокручивают
    this.root.append(h('div', { class: 'catalog-head' }, search, this.chips), this.grid, own, h('p', { class: 'muted small' }, tip));
    this._renderGrid();
  }

  /** Новая категория на телефоне и планшете: список — с начала, её кнопка — целиком на виду. */
  _toStart() {
    this.root.scrollTop = 0;
    this.chips.querySelector('.active')?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
  }

  _renderGrid() {
    clear(this.grid);
    const items = this.query
      ? CATALOG.filter((c) => !c.hidden && c.name.toLowerCase().includes(this.query))
      : this.category === 'recent'
        ? this.recent.map((t) => CATALOG.find((c) => c.type === t)).filter(Boolean)
        : CATALOG.filter((c) => !c.hidden && (this.category === 'all' || c.category === this.category));
    if (!items.length) {
      this.grid.append(h('p', { class: 'muted' }, 'Ничего не нашлось. Попробуйте другое слово.'));
      return;
    }
    for (const c of items) {
      const card = h(
        'button',
        {
          class: 'catalog-card',
          draggable: 'true',
          dataset: { type: c.type },
          title: `${c.name}: ширина ${fmtLenShort(c.w)}, глубина ${fmtLenShort(c.d)}, высота ${fmtLenShort(c.h)} м`,
          onclick: () => this._pick(c.type),
          ondragstart: (e) => {
            e.dataTransfer.setData('text/x-houseplan-item', c.type);
            this.app.dragType = c.type; // над 3D содержимое переноса ещё недоступно
            e.dataTransfer.effectAllowed = 'copy';
          },
          ondragend: () => (this.app.dragType = null),
        },
        itemThumb(c),
        h('span', { class: 'catalog-name' }, c.name),
        h('span', { class: 'catalog-dims' }, `${fmtLenShort(c.w)} × ${fmtLenShort(c.d)}`, h('span', { class: 'catalog-dim-h' }, ` × ${fmtLenShort(c.h)}`)),
      );
      this.grid.append(card);
    }
    this._syncActive();
  }

  _pick(type) {
    // в 3D на весь экран и в прогулке предмет ставится прямо в сцене — перед манекеном
    const v = this.app.view3d;
    if (v?.visible && (v.walking || this.app.state.viewMode === '3d')) {
      v.edit.place(type);
      if (this.app.state.compact) this.app.ui.side.close();
    } else this.app.editor.setTool('item', { type });
    this.recent = [type, ...this.recent.filter((t) => t !== type)].slice(0, 8);
    try {
      localStorage.setItem(RECENT_KEY, JSON.stringify(this.recent));
    } catch {
      /* не критично */
    }
    this._syncRecentChip();
    // на телефоне и планшете убираем панель, чтобы было видно, куда ставить
    if (this.app.state.compact) {
      this.app.ui.side.close();
      if (!v?.placer?.active) this.app.bus.emit('hint:show', { text: 'Коснитесь плана и отпустите — предмет встанет туда' });
    }
  }

  _syncRecentChip() {
    const chip = this.chips?.querySelector('[data-cat="recent"]');
    if (chip) chip.hidden = !this.recent.length;
  }

  _syncActive() {
    const tool = this.app.editor.tool;
    const type = tool?.id === 'item' ? tool.settings.type : null;
    for (const card of this.grid.querySelectorAll('.catalog-card')) card.classList.toggle('active', card.dataset.type === type);
  }
}
