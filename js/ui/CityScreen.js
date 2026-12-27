/**
 * Режим «Город» поверх редактора дома: карта и 3D района, карточка выбранного здания,
 * подгрузка квадратов вокруг того места, куда смотрят.
 */
import { h, icon, clear } from './dom.js';
import { openMenu } from './ContextMenu.js';
import { openModal } from './feedback.js';
import { onBack } from './dismiss.js';
import { CityDoc, CITY_KINDS, CITY_LOOKS, MAX_FLOORS, wantedTiles } from '../model/city.js';
import { buildingProject, MAX_PROJECT_FLOORS } from '../model/cityHouse.js';
import { cityEditsFile, loadCityEdits, loadCityHouse, loadCityIndex, loadCityMeta, loadCityTile, readCityEdits, saveCityEdits, saveCityHouse } from '../io/cityStore.js';
import { CityMap2D, FLOOR_SCALE } from '../editor/CityMap2D.js';

const KEEP = 1.6; // квадрат забываем, когда он дальше радиуса показа во столько раз
const nf = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 });
const floorsWord = (n) => {
  const t = n % 100;
  const o = n % 10;
  if (t > 10 && t < 20) return 'этажей';
  return o === 1 ? 'этаж' : o > 1 && o < 5 ? 'этажа' : 'этажей';
};

export class CityScreen {
  constructor(app) {
    this.app = app;
    this.mode = 'map';
    this.selected = null;
    this.loading = new Map();
    this.failed = new Set();
    this._render();
  }

  _render() {
    const btn = (ic, label, onclick, attrs = {}) => h('button', { class: 'icon-btn', 'aria-label': label, 'data-tip': label, onclick, ...attrs }, icon(ic));
    this.titleEl = h('strong', { class: 'city-title' }, 'Город');
    this.undoBtn = btn('undo', 'Отменить правку города', () => this.doc?.undo(), { disabled: true });
    this.nightBtn = btn('moon', 'Вечер', () => this._night(), { 'aria-pressed': 'false', hidden: true });
    this.modeBtns = [['map', 'plan', 'Карта'], ['3d', 'cube', '3D']].map(([id, ic, label]) =>
      h('button', { class: 'seg-btn', dataset: { cityMode: id }, onclick: () => this.setMode(id) }, icon(ic, 18), h('span', { class: 'seg-label' }, label)),
    );
    this.mapHost = h('div', { class: 'city-host' });
    this.host3d = h('div', { class: 'city-host', hidden: true });
    this.status = h('div', { class: 'city-status', role: 'status' }, 'Загружаю карту…');
    this.source = h('div', { class: 'city-source' });
    this.legend = h(
      'div',
      { class: 'city-legend', 'aria-label': 'Этажность' },
      FLOOR_SCALE.map(([max, color], i) => h('span', {}, h('i', { style: { background: color } }), max === Infinity ? `${FLOOR_SCALE[i - 1][0] + 1}+` : `до ${max}`)),
      h('span', {}, 'этажей'),
    );
    this.card = h('aside', { class: 'city-card', 'aria-label': 'Здание', hidden: true });
    this.root = h(
      'div',
      { class: 'city-screen', id: 'city-screen', role: 'dialog', 'aria-label': 'Город' },
      h(
        'header',
        { class: 'city-bar' },
        h('button', { class: 'btn btn-ghost', 'aria-label': 'Вернуться к дому', onclick: () => this.app.closeCity() }, icon('home', 18), h('span', { class: 'city-back' }, 'К дому')),
        this.titleEl,
        h('div', { class: 'city-gap' }),
        this.undoBtn,
        this.nightBtn,
        btn('fit', 'Показать весь район', () => (this.mode === '3d' ? this.view?.frame() : this.map?.fit())),
        h('div', { class: 'seg', role: 'group', 'aria-label': 'Карта или 3D' }, this.modeBtns),
        btn('menu', 'Меню города', (e) => this._menu(e.currentTarget)),
      ),
      h('div', { class: 'city-stage' }, this.mapHost, this.host3d, this.legend, this.status, this.source, this.card),
    );
    this.card.addEventListener('pointerdown', () => (this._pressed = true));
    this._onUp = () => {
      this._pressed = false;
      // click приходит следом за pointerup
      setTimeout(() => {
        if (!this._cardLater || this.disposed) return;
        this._cardLater = false;
        this._card();
      }, 50);
    };
    for (const ev of ['pointerup', 'pointercancel']) window.addEventListener(ev, this._onUp);
    this._onKey = (e) => {
      if (this.app.modalOpen || e.defaultPrevented || document.querySelector('.ctx-menu')) return;
      const typing = e.target.closest?.('input, select, textarea');
      if (e.key === 'Escape') {
        e.preventDefault(); // иначе тот же Escape закроет и город
        if (typing) typing.blur();
        else if (this.selected) this.select(null);
        else this.app.closeCity();
      } else if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ' && !typing) {
        e.preventDefault();
        this.doc?.undo();
      }
    };
  }

  async open() {
    document.body.append(this.root);
    document.getElementById('app').inert = true; // под городом ничего не нажать и не сфокусировать
    document.addEventListener('keydown', this._onKey);
    this._forgetBack = onBack(this.app, () => this.app.closeCity());
    const entry = (await loadCityIndex())[0];
    if (!entry) throw new Error('в папке cities нет карт');
    const [meta, edits] = await Promise.all([loadCityMeta(entry.id), loadCityEdits(entry.id)]);
    // правки не прочитались — город не открываем: иначе новые легли бы поверх сохранённых
    if (this.disposed) return;
    this.doc = new CityDoc(meta, edits);
    this.doc.onChange = (ids) => this._changed(ids);
    this.titleEl.textContent = meta.name;
    this.source.textContent = meta.source.text;
    this.map = new CityMap2D(this.mapHost, this.doc, { select: (id) => this.select(id), moved: (v) => this._stream(v) });
    this.map.resize();
    await this.setMode('map');
  }

  async setMode(mode) {
    if (!this.doc) return;
    this.mode = mode;
    const three = mode === '3d';
    for (const b of this.modeBtns) {
      b.classList.toggle('active', b.dataset.cityMode === mode);
      b.setAttribute('aria-pressed', String(b.dataset.cityMode === mode));
    }
    this.mapHost.hidden = three;
    this.legend.hidden = three;
    this.host3d.hidden = !three;
    this.nightBtn.hidden = !three;
    if (!three) {
      this.view?.setVisible(false);
      this.map.resize();
      return;
    }
    if (!this.view && !this._viewLoading) {
      this.status.hidden = false;
      this.status.textContent = 'Собираю 3D…';
      this._viewLoading = import('../view3d/city/CityView3D.js')
        .then(({ CityView3D }) => {
          if (this.disposed) return;
          const s = this.app.state;
          this.view = new CityView3D(this.host3d, this.doc, {
            quality: s.settings.quality || 'medium',
            coarse: s.coarse,
            loadHouse: loadCityHouse,
            on: {
              select: (id) => this.select(id),
              moved: (v) => this._stream(v),
              houseFailed: (id, err) => this.app.toast(`Дом не встал на место: ${err.message}`, 'warn'),
            },
          });
          this.view.sync();
          this.view.select(this.selected);
        })
        .catch((err) => {
          if (this.disposed) return;
          console.warn('3D города не запустилось', err);
          this.app.toast(`3D не запустилось: ${err.message}`, 'warn');
          this.setMode('map');
        })
        .finally(() => {
          this._viewLoading = null;
          this._syncStatus();
        });
    }
    await this._viewLoading;
    if (!this.view || this.mode !== '3d') return;
    const b = this.selected && this.doc.view(this.selected);
    if (b) this.view.lookAt(b.x, b.y, Math.max(90, b.rect.w * 1.6 + b.floors * 4));
    this.view.setVisible(true);
  }

  /** Подгрузить квадраты вокруг взгляда и забыть далёкие. */
  _stream({ x, y, radius }) {
    if (this.disposed) return;
    const { meta, tiles } = this.doc;
    this._look = { x, y, radius };
    const far = new Set(wantedTiles(meta, x, y, radius * KEEP + meta.tile));
    let dropped = false;
    for (const key of [...tiles.keys()]) {
      if (far.has(key) || this.doc.view(this.selected)?.tile === key) continue;
      this.doc.dropTile(key);
      dropped = true;
    }
    if (dropped) this.view?.sync();
    for (const key of wantedTiles(meta, x, y, radius)) {
      if (tiles.has(key) || this.loading.has(key) || this.failed.has(key)) continue;
      this.loading.set(
        key,
        loadCityTile(meta.id, key)
          .then((raw) => {
            if (this.disposed) return;
            this.doc.addTile(key, raw);
            this.map.draw();
            this.view?.sync();
          })
          .catch((err) => {
            this.failed.add(key);
            if (!this.disposed) this.app.toast(`Часть карты не загрузилась: ${err.message}`, 'warn', { action: { label: 'Повторить', onClick: () => this._retry() } });
          })
          .finally(() => {
            this.loading.delete(key);
            this._syncStatus();
          }),
      );
    }
    this._syncStatus();
  }

  _retry() {
    this.failed.clear();
    if (this._look) this._stream(this._look);
  }

  _syncStatus() {
    this.status.hidden = !this.loading.size && !this._viewLoading;
    this.status.textContent = this.loading.size ? 'Загружаю карту…' : 'Собираю 3D…';
  }

  _changed(ids) {
    // сначала запись: она не должна зависеть от того, нарисуется ли правка
    this._saving = Promise.all([this._saving, saveCityEdits(this.doc.meta.id, ids, this.doc.edits)])
      .catch((err) => {
        console.warn('Правки города не сохранились', err);
        this.app.toast('Правки города не сохранились: нет места в хранилище браузера', 'warn');
      });
    if (this.disposed) return;
    this.undoBtn.disabled = !this.doc.canUndo;
    this.map.draw();
    this.view?.update(ids);
    // правка пришла от нажатия на кнопку этой же карточки — перерисуем её, когда кнопка сработает
    if (this._pressed) this._cardLater = true;
    else this._card();
  }

  select(id) {
    if (this.card.contains(document.activeElement)) document.activeElement.blur(); // дописать начатое поле
    this.selected = id;
    if (this.map) this.map.selected = id;
    this.map?.draw();
    this.view?.select(id);
    this._card();
    // «назад» на телефоне сначала закрывает карточку
    this._forgetCard?.();
    this._forgetCard = id ? onBack(this.app, () => this.select(null)) : null;
    const b = id && this.doc.view(id);
    if (!b || this.mode !== 'map') return;
    this.map.resize(); // на телефоне карточка сужает карту
    this.map.reveal(b.x, b.y);
  }

  /** Карточка здания. */
  _card() {
    const b = this.selected && this.doc.view(this.selected);
    const keep = this.card.contains(document.activeElement) ? document.activeElement.dataset.field : null;
    clear(this.card);
    this.card.hidden = !b;
    this.root.classList.toggle('has-card', !!b);
    if (!b) return;
    const edit = (patch) => this.doc.edit(b.id, patch);
    const now = () => this.doc.view(b.id); // с правкой, которую поле записало этим же нажатием
    const row = (label, control, note) => h('label', { class: 'form-row' }, h('span', { class: 'form-label' }, label, note ? h('em', { class: 'city-guess' }, note) : null), control);
    const list = (field, options, value, set) =>
      h(
        'select',
        { dataset: { field }, onchange: (e) => set(e.target.value) },
        options.map(([v, name]) => h('option', { value: v, selected: v === value }, name)),
      );
    const own = b.house?.startsWith('own:');
    this.card.append(
      h('div', { class: 'city-card-head' }, h('h3', {}, b.name || CITY_KINDS[b.kind].name), h('button', { class: 'icon-btn', 'aria-label': 'Закрыть карточку', onclick: () => this.select(null) }, icon('close'))),
      h('p', { class: 'muted small' }, `${b.house ? 'Место' : `${b.floors} ${floorsWord(b.floors)}`} · ${nf.format(b.area)} м² по земле · ${nf.format(b.rect.w)}×${nf.format(b.rect.d)} м`),
      h(
        'div',
        { class: 'form' },
        row('Название', h('input', { type: 'text', value: b.name, dataset: { field: 'name' }, maxlength: 120, onchange: (e) => edit({ name: e.target.value.trim() }) })),
        b.house ? null : row(
          'Этажей',
          h('input', {
            type: 'number',
            min: 1,
            max: MAX_FLOORS,
            value: b.floors,
            dataset: { field: 'floors' },
            onchange: (e) => {
              const v = Math.round(Number(e.target.value));
              if (v >= 1 && v <= MAX_FLOORS) edit({ floors: v });
              else {
                e.target.value = b.floors;
                this.app.toast(`Этажей может быть от 1 до ${MAX_FLOORS}`, 'warn');
              }
            },
          }),
          b.floorsGuess ? 'предположение' : null,
        ),
        b.house ? null : row('Что это', list('kind', Object.entries(CITY_KINDS).map(([k, v]) => [k, v.name]), b.kind, (kind) => edit({ kind })), b.kindGuess ? 'предположение' : null),
        b.house ? null : row('Облик', list('look', Object.entries(CITY_LOOKS).map(([k, v]) => [k, v.name]), b.look, (look) => edit({ look, color: null }))),
        b.house ? null : row('Цвет', h('input', { type: 'color', value: b.color, dataset: { field: 'color' }, onchange: (e) => edit({ color: e.target.value }) })),
      ),
      b.house
        ? h(
            'div',
            { class: 'city-actions' },
            h('p', { class: 'small' }, own ? 'Здесь стоит ваш дом.' : 'Здесь стоит готовый дом из библиотеки.'),
            h('button', { class: 'btn btn-primary', onclick: () => this._openHouse(now()) }, icon('edit', 18), 'Открыть в редакторе'),
            h('button', { class: 'btn', onclick: () => edit({ turn: (b.turn + 90) % 360 || null }) }, icon('redo', 18), 'Повернуть на 90°'),
            own ? h('button', { class: 'btn', onclick: () => this._putCurrent(b) }, icon('home', 18), 'Обновить текущим проектом') : null,
            h('button', { class: 'btn btn-ghost', onclick: () => edit({ house: null, turn: null }) }, 'Вернуть здание с карты'),
          )
        : h(
            'div',
            { class: 'city-actions' },
            h('button', { class: 'btn btn-primary', onclick: () => this._toProject(now()) }, icon('edit', 18), 'Сделать проект дома'),
            h('button', { class: 'btn', onclick: () => this._pickHouse(b) }, icon('presets', 18), 'Поставить готовый дом…'),
            h('button', { class: 'btn', onclick: () => this._putCurrent(b) }, icon('home', 18), 'Поставить мой текущий проект'),
          ),
      b.edited ? h('button', { class: 'btn btn-ghost btn-small', onclick: () => edit(Object.fromEntries(Object.keys(this.doc.edits[b.id]).map((k) => [k, null]))) }, 'Сбросить правки здания') : null,
    );
    if (keep) this.card.querySelector(`[data-field="${keep}"]`)?.focus();
  }

  /** Здание → проект в редакторе (текущий проект заменяется после вопроса). */
  async _toProject(b) {
    const { lat, lon } = this.doc.meta;
    if (b.floors > MAX_PROJECT_FLOORS) this.app.toast(`В проект войдут первые ${MAX_PROJECT_FLOORS} этажей`, 'warn');
    await this._toEditor(async () => buildingProject(b, { lat, lon }), b.name || 'Здание из города');
  }

  _openHouse(b) {
    return this._toEditor(() => loadCityHouse(b.house), b.name || 'Дом из города');
  }

  async _toEditor(make, name) {
    if (await this.app.commands._applyNewProject(make, name)) {
      this.app.closeCity();
      this.app.toast('Готово: правьте дом, потом верните его в «Город» кнопкой «Поставить мой текущий проект»', 'info', { duration: 6000 });
    }
  }

  async _putCurrent(b) {
    const { project } = this.app;
    if (!project.walls.length) return this.app.toast('В редакторе пока нет дома: сначала нарисуйте его', 'warn');
    try {
      this.doc.edit(b.id, { house: await saveCityHouse(project) });
      this.app.toast(`«${project.name}» стоит в городе`);
    } catch (err) {
      this.app.toast(`Не получилось: ${err.message}`, 'warn');
    }
  }

  async _pickHouse(b) {
    try {
      const { loadHouseIndex } = await import('../io/houseLibrary.js');
      const houses = await loadHouseIndex();
      const modal = openModal(this.app, {
        title: 'Готовый дом на это место',
        content: h(
          'div',
          { class: 'city-houses' },
          houses.map((x) =>
            h(
              'button',
              {
                class: 'city-house',
                dataset: { house: x.id },
                onclick: () => {
                  modal.close();
                  this.doc.edit(b.id, { house: `library:${x.id}` });
                },
              },
              h('strong', {}, x.name),
              h('span', { class: 'muted small' }, x.description || ''),
            ),
          ),
        ),
      });
    } catch (err) {
      this.app.toast(`Готовые дома не загрузились: ${err.message}`, 'warn');
    }
  }

  _night() {
    const on = !this.view?.night;
    this.view?.setNight(on);
    this.nightBtn.setAttribute('aria-pressed', String(on));
  }

  _menu(anchor) {
    if (!this.doc) return;
    const n = Object.keys(this.doc.edits).length;
    openMenu(this.app, {
      anchor,
      align: 'right',
      sheet: this.app.state.isPhone,
      title: 'Город',
      items: [
        { label: 'Сохранить правки в файл', icon: 'save', onClick: () => this._save() },
        { label: 'Открыть файл правок…', icon: 'open', onClick: () => this._load() },
        { separator: true },
        { label: `Убрать все правки (${n})`, icon: 'undo', onClick: () => n && this.doc.replaceEdits({}) },
        { label: 'Откуда карта', icon: 'info', onClick: () => this._about() },
      ],
    });
  }

  async _save() {
    const { meta, edits } = this.doc;
    const url = URL.createObjectURL(new Blob([await cityEditsFile(meta.id, edits)], { type: 'application/json' }));
    h('a', { href: url, download: `${meta.id}.city-edits.json` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  _load() {
    const input = h('input', {
      type: 'file',
      accept: '.json,application/json',
      onchange: async () => {
        try {
          this.doc.replaceEdits(await readCityEdits(this.doc.meta.id, await input.files[0].text()));
          this.app.toast('Правки города загружены');
        } catch (err) {
          this.app.toast(`Файл не подошёл: ${err.message}`, 'warn');
        }
      },
    });
    input.click();
  }

  _about() {
    openModal(this.app, {
      title: 'Откуда карта',
      content: h(
        'div',
        {},
        h('p', {}, 'Контуры зданий, улицы и зелень — из открытой карты Overture Maps: участники OpenStreetMap и Microsoft. Лицензия данных — ODbL. Рельеф — открытая съёмка Terrain Tiles.'),
        h('p', {}, 'Фасадов и цветов в карте нет, поэтому они типовые. Этажность со знаком «?» подобрана по соседним домам: поправьте её в карточке здания.'),
        h('p', { class: 'muted small' }, `Выпуск карты: ${this.doc.meta.source.release}`),
      ),
    });
  }

  dispose() {
    if (this.card.contains(document.activeElement)) document.activeElement.blur();
    this.disposed = true;
    document.getElementById('app').inert = false;
    document.removeEventListener('keydown', this._onKey);
    for (const ev of ['pointerup', 'pointercancel']) window.removeEventListener(ev, this._onUp);
    this._forgetCard?.();
    this._forgetBack?.();
    this.map?.dispose();
    this.view?.dispose();
    this.root.remove();
  }
}
