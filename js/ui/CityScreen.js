/**
 * Режим «Город» поверх редактора дома: карта, 3D или оба рядом, мини-карта, прогулка и полёт,
 * карточка выбранного здания, подгрузка квадратов вокруг того места, куда смотрят.
 */
import { h, icon, clear } from './dom.js';
import { openMenu } from './ContextMenu.js';
import { openModal } from './feedback.js';
import { onBack } from './dismiss.js';
import { CityDoc, CITY_KINDS, CITY_LOOKS, MAX_FLOORS, cityGround, wantedTiles } from '../model/city.js';
import { cityOffices } from '../model/cityCenters.js';
import { findPlaces } from '../model/citySearch.js';
import { planSize } from '../model/cityPlan.js';
import { CityBuild } from './CityBuild.js';
import { CityForm } from './CityForm.js';
import { buildingProject, furnishedProject, MAX_PROJECT_FLOORS } from '../model/cityHouse.js';
import { cityEditsFile, createTown, lastCity, loadCityEdits, loadCityFar, loadCityHouse, loadCityIndex, loadCityMeta, loadCityOverview, loadCityPlan, loadCitySearch, loadCityTile, readCityEdits, rememberCity, saveCityEdits, saveCityHouse, saveCityPlan } from '../io/cityStore.js';
import { pointInPolygon } from '../core/geometry.js';
import { CityMap2D, FLOOR_SCALE } from '../editor/CityMap2D.js';

const KEEP = 1.6; // квадрат забываем, когда он дальше радиуса показа во столько раз
const STREETS = ['primary', 'secondary', 'tertiary', 'residential']; // проезды и дорожки ведут во дворы и к стенам
const RETRY = 8000; // мс: не загрузился квадрат — пробуем снова сами
const AT_ONCE = 6; // квадратов грузим одновременно: ближние — первыми, а при полёте очередь меняется
const nf = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 });
const floorsWord = (n) => {
  const t = n % 100;
  const o = n % 10;
  if (t > 10 && t < 20) return 'этажей';
  return o === 1 ? 'этаж' : o > 1 && o < 5 ? 'этажа' : 'этажей';
};

export class CityScreen {
  constructor(app, cityId = null) {
    this.app = app;
    this.cityId = cityId;
    this.mode = 'map';
    this.selected = null;
    this.loading = new Map();
    this.failed = new Map(); // квадрат → когда не загрузился
    this.looks = {}; // откуда смотрят карта и 3D: { map, view } → { x, y, radius }
    this._render();
  }

  _render() {
    const btn = (ic, label, onclick, attrs = {}) => h('button', { class: 'icon-btn', 'aria-label': label, 'data-tip': label, onclick, ...attrs }, icon(ic));
    this.titleEl = h('strong', { class: 'city-title' }, 'Город');
    this.undoBtn = btn('undo', 'Отменить правку города', () => this.doc?.undo(), { disabled: true });
    this.nightBtn = btn('moon', 'Вечер', () => this._night(), { 'aria-pressed': 'false', hidden: true });
    this.modeBtns = [['map', 'plan', 'Карта'], ['split', 'split', 'Карта и 3D'], ['3d', 'cube', '3D']].map(([id, ic, label]) =>
      h('button', { class: 'seg-btn', 'aria-label': label, dataset: { cityMode: id }, onclick: () => this.setMode(id) }, icon(ic, 18), h('span', { class: 'seg-label' }, label)),
    );
    this.walkBtn = h('button', { class: 'btn city-walk', 'aria-pressed': 'false', onclick: () => this.toggleWalk() }, icon('person', 18), h('span', { class: 'seg-label' }, 'Прогулка'));
    this.miniHost = h('div', { class: 'city-mini', hidden: true });
    this.followBtn = h('button', { class: 'btn city-follow', hidden: true, onclick: () => this.map?.setFollow(true) }, icon('pin', 18), 'Где я');
    this.mapHost = h('div', { class: 'city-host city-map' }, this.followBtn);
    this.host3d = h('div', { class: 'city-host city-3d', hidden: true }, this.miniHost);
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
      { class: 'city-screen', id: 'city-screen', role: 'dialog', 'aria-label': 'Город', dataset: { mode: 'map' } },
      h(
        'header',
        { class: 'city-bar' },
        h('button', { class: 'btn btn-ghost', 'aria-label': 'Вернуться к дому', onclick: () => this.app.closeCity() }, icon('home', 18), h('span', { class: 'city-back' }, 'К дому')),
        this.titleEl,
        h('div', { class: 'city-gap' }),
        this.undoBtn,
        this.nightBtn,
        (this.searchBtn = btn('search', 'Найти место', () => this._places())),
        btn('fit', 'Показать весь город', () => this._fit(), { class: 'icon-btn city-fit' }),
        this.walkBtn,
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
        this._recard();
      }, 50);
    };
    for (const ev of ['pointerup', 'pointercancel']) window.addEventListener(ev, this._onUp);
    this._onKey = (e) => {
      if (this.app.modalOpen || e.defaultPrevented || document.querySelector('.ctx-menu')) return;
      const typing = e.target.closest?.('input, select, textarea');
      if (!typing && this.mode !== '3d' && this.build?.key(e)) return e.preventDefault();
      // в прогулке клавиши — манекену; Escape сначала закрывает карточку
      if (this.view?.walking && !typing && !(e.key === 'Escape' && this.selected && !this.view.walk.locked) && this.view.walk.keyDown(e)) {
        e.preventDefault();
        return;
      }
      if (this.view && this.mode !== 'map' && !typing && !this.view.walking && this.view.controls.keyDown(e, { letters: true })) return e.preventDefault();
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
    this._onKeyUp = (e) => {
      this.view?.walk.keyUp(e);
      this.view?.controls.keyUp(e);
    };
    this._onBlur = () => {
      this.view?.walk.releaseInput();
      this.view?.controls.held.clear();
    };
    this._onOnline = () => this.doc && this._retry();
  }

  async open() {
    document.body.append(this.root);
    document.getElementById('app').inert = true; // под городом ничего не нажать и не сфокусировать
    document.addEventListener('keydown', this._onKey);
    document.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', this._onBlur);
    window.addEventListener('online', this._onOnline);
    this._forgetBack = onBack(this.app, () => this.app.closeCity());
    const cities = await loadCityIndex();
    if (!cities.length) throw new Error('в папке cities нет карт');
    const id = this.cityId || (await lastCity()) || cities[0].id;
    // запомненный городок могли удалить; а выбранный явно — честно сказать, что не открылся
    const meta = await loadCityMeta(id).catch((err) => {
      if (this.cityId || id === cities[0].id) throw err;
      return loadCityMeta(cities[0].id);
    });
    const [edits, plan] = await Promise.all([loadCityEdits(meta.id, meta.replaces), loadCityPlan(meta.id)]);
    // правки не прочитались — город не открываем: иначе новые легли бы поверх сохранённых
    if (this.disposed) return;
    this.doc = new CityDoc(meta, edits, plan);
    this.doc.onChange = (ids, tiles, own) => this._changed(ids, tiles, own);
    this.doc.onFull = () => this.app.toast('Столько уже не поместится: в одном городе до 6000 своих зданий', 'warn');
    rememberCity(meta.id).catch(() => {}); // не запомнилось — откроется Бишкек
    this.searchBtn.hidden = !meta.places.length;
    this.titleEl.textContent = meta.name;
    this.source.textContent = meta.source.text;
    this.map = new CityMap2D(this.mapHost, this.doc, {
      select: (id) => this.select(id),
      moved: (v) => this.mode !== '3d' && this._stream('map', v),
      go: (p) => this._go(p),
      follow: (on) => this._syncFollow(on),
    });
    this.mini = new CityMap2D(this.miniHost, this.doc, { select: () => {}, moved: () => {}, go: (p) => this._go(p) }, { mini: true });
    this.build = new CityBuild(this);
    this.form = new CityForm({ app: this.app, doc: () => this.doc, ground: (x, y) => cityGround(this.doc.meta, x, y) });
    // у своего городка картинки сверху и дальних зданий нет
    this._overview = (meta.own ? Promise.resolve(null) : loadCityOverview(meta.id))
      .then((img) => {
        this.map.overview = this.mini.overview = img;
        this.map.draw();
        return img;
      })
      .catch((err) => console.warn('Общий вид города не загрузился', err));
    await this.setMode('map');
    if (!meta.own) return;
    this.map.fit();
    if (!planSize(this.doc.plan)) this.build.toggle(true);
  }

  /** Перелететь в точку карты: 3D — туда же; без 3D карта просто приближается. */
  _go({ x, y }) {
    if (this.mode === 'map') this.map.center(x, y);
    else this.view?.lookAt(x, y, Math.min(700, Math.max(160, this.view.focus.dist)));
  }

  _fit() {
    if (this.mode !== '3d') this.map?.fit();
    if (this.mode !== 'map') this.view?.frame();
  }

  _syncFollow(on = this.map?.follow) {
    this.followBtn.hidden = this.mode !== 'split' || !!on;
  }

  /** Пойти по городу манекеном или закончить прогулку. */
  async toggleWalk() {
    if (this.view?.walking) return this.view.walk.stop();
    if (!this.doc) return;
    const b = this.selected && this.doc.view(this.selected);
    // с карты — туда, что на ней в середине; из 3D — туда, куда смотрим
    const at = b ? { x: b.rect.x, y: b.rect.y } : this.mode === 'map' ? { x: this.map.cam.x, y: this.map.cam.y } : null;
    if (this.mode === 'map') await this.setMode(this.app.state.isPhone ? '3d' : 'split');
    await this._viewLoading;
    // пока 3D собиралось, могли вернуться на карту, закрыть город или нажать ещё раз
    if (!this.view || this.disposed || this.mode === 'map' || this.view.walking) return;
    this.select(null);
    this.build.toggle(false);
    this.view.startWalk(at && this._street(at));
  }

  /** Войти в здание: прогулка начинается у его двери. */
  async _enter(id) {
    if (this.mode === 'map') await this.setMode(this.app.state.isPhone ? '3d' : 'split');
    await this._viewLoading;
    if (!this.view || this.disposed || this.mode === 'map' || !this.doc.view(id)) return;
    this.select(null);
    this.build.toggle(false);
    if (!this.view.enter(id)) this.app.toast('У этого здания нет входа', 'warn');
  }

  /** Ближайшая улица к точке: выходить лучше на неё, а не в чужой двор, и смотреть вдоль неё (yaw). */
  _street(p) {
    let best = { d: 200, ...p };
    for (const key of wantedTiles(this.doc.meta, p.x, p.y, 200)) {
      for (const r of this.doc.tiles.get(key)?.roads || []) {
        if (!STREETS.includes(r.cls)) continue;
        r.points.forEach((q, i) => {
          if (r.cut?.some((a) => pointInPolygon(q, a.points))) return; // здесь уже свой квартал
          const d = Math.hypot(q.x - p.x, q.y - p.y);
          const n = r.points[i + 1] || r.points[i - 1];
          if (d < best.d) best = { d, x: q.x, y: q.y, yaw: Math.atan2(n.x - q.x, n.y - q.y) };
        });
      }
    }
    return best;
  }

  /** Поиск города, села или микрорайона. */
  _places() {
    if (!this.doc) return;
    const list = h('div', { class: 'city-places' });
    let index = null;
    const fill = (text) => {
      clear(list);
      const found = findPlaces(text, { places: this.doc.meta.places, marks: [...this.doc.landmarks.filter((m) => !m.part), ...cityOffices(this.doc.meta.id)], index, from: this.map.cam });
      list.append(
        ...found.map((p) =>
          h(
            'button',
            {
              class: 'city-place',
              onclick: () => {
                modal.close();
                this.map.setFollow(false);
                const [scale, far] = { town: [0.35, 900], mark: [2, 160], home: [3, 120], org: [3, 120], street: [1.5, 300] }[p.k] || [0.8, 450];
                this.map.center(p.x, p.y, scale);
                if (this.mode !== 'map') this.view?.lookAt(p.x, p.y, far);
              },
            },
            h('strong', {}, p.n),
            h('span', { class: 'muted small' }, p.p ? `${nf.format(p.p)} жителей` : { town: 'населённый пункт', mark: 'узнаваемое место', home: 'адрес', org: `организация · ${p.far < 950 ? `${nf.format(Math.round((p.far || 0) / 50) * 50)} м` : `${nf.format(Math.round((p.far || 0) / 100) / 10)} км`} отсюда`, street: `улица · адресов: ${p.count}` }[p.k] || 'район'),
          ),
        ),
      );
      if (!found.length) list.append(h('p', { class: 'muted' }, 'Такого места на карте нет'));
    };
    const input = h('input', { type: 'search', placeholder: this.doc.meta.places.length ? `${this.doc.meta.places.slice(0, 3).map((p) => p.n).join(', ')}…` : 'Название', 'aria-label': 'Название', oninput: (e) => fill(e.target.value), onkeydown: (e) => {
      if (e.key !== 'Enter' || !input.value.trim()) return;
      e.preventDefault();
      list.querySelector('.city-place')?.click(); // Enter — первое из найденного
    } });
    const modal = openModal(this.app, { title: 'Найти место', content: h('div', {}, input, list) });
    fill('');
    // адреса и организации — отдельный файл, без него поиск идёт по районам
    const { meta } = this.doc;
    if (!meta.own) {
      loadCitySearch(meta.id).then((x) => {
        index = x;
        if (input.value) fill(input.value);
        input.placeholder = 'Улица и дом, район, организация';
      }, () => {});
    }
    if (!this.app.state.coarse) input.focus();
  }

  async setMode(mode) {
    if (!this.doc) return;
    const was = this.mode;
    this.mode = mode;
    const three = mode !== 'map';
    this.root.dataset.mode = mode;
    for (const b of this.modeBtns) {
      b.classList.toggle('active', b.dataset.cityMode === mode);
      b.setAttribute('aria-pressed', String(b.dataset.cityMode === mode));
    }
    this.mapHost.hidden = mode === '3d';
    this.legend.hidden = mode !== 'map';
    this.host3d.hidden = !three;
    this.miniHost.hidden = mode !== '3d';
    this.nightBtn.hidden = !three;
    this.map.follow = true;
    this._syncFollow(true);
    delete this.looks[three ? (mode === '3d' ? 'map' : '') : 'view'];
    if (!three) {
      this.view?.walk.stop();
      this.view?.setVisible(false);
      this.map.setPose(null);
      if (was !== 'map' && this.view) {
        // карта — на том же месте, куда смотрели в 3D
        const f = this.view.focus;
        this.map.center(f.x, f.y, Math.min(3, 700 / f.dist));
      }
      this.map.resize();
      return;
    }
    const { cam } = this.map;
    if (!this.view && !this._viewLoading) {
      this.status.hidden = false;
      this.status.textContent = 'Собираю 3D…';
      this._viewLoading = import('../view3d/city/CityView3D.js')
        .then(({ CityView3D }) => {
          if (this.disposed) return;
          const s = this.app.state;
          this.view = new CityView3D(this.host3d, this.doc, {
            app: this.app,
            quality: s.settings.quality || 'medium',
            coarse: s.coarse,
            loadHouse: loadCityHouse,
            on: {
              select: (id) => this.select(id),
              mark: (m) => this.app.toast(`${m.name}. ${m.about}`, 'info'),
              moved: (v) => this._stream('view', v),
              pose: (p) => this._pose(p),
              walk: (on) => this._walkChanged(on),
              houseFailed: (id, err) => this.app.toast(`Дом не встал на место: ${err.message}`, 'warn'),
            },
          });
          this.view.sync();
          this.view.select(this.selected);
          this._overview.then((overview) => this.view?.setFar({ overview }));
          if (!this.doc.meta.own) {
            loadCityFar(this.doc.meta)
              .then((buildings) => this.view?.setFar({ buildings }))
              .catch((err) => console.warn('Дальние здания не загрузились', err));
          }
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
    if (!this.view || this.mode === 'map') return;
    const b = this.selected && this.doc.view(this.selected);
    if (was === 'map') {
      if (b) this.view.lookAt(b.x, b.y, Math.max(90, b.rect.w * 1.6 + b.floors * 4));
      else this.view.lookAt(cam.x, cam.y, Math.min(9000, Math.max(200, 600 / cam.k)));
    }
    this.view.setVisible(true);
    this.view.resize();
    if (this.mode === 'split') {
      const f = this.view.focus;
      this.map.resize();
      this.map.center(f.x, f.y, Math.max(cam.k, 0.3));
    } else this.mini.resize();
  }

  /** Камера или манекен сдвинулись: метка на карте и мини-карте. */
  _pose(p) {
    if (this.disposed) return;
    if (this.mode === 'split') this.map.setPose(p);
    else if (this.mode === '3d') this.mini.setPose(p);
  }

  _walkChanged(on) {
    if (this.disposed) return;
    this.walkBtn.setAttribute('aria-pressed', String(on));
    this.root.classList.toggle('walking', on);
  }

  /** Подгрузить квадраты вокруг взгляда карты или 3D и забыть далёкие от обоих. */
  _stream(who, look) {
    if (this.disposed) return;
    const { meta, tiles } = this.doc;
    this.looks[who] = look;
    const looks = Object.values(this.looks);
    const keep = new Set(looks.flatMap((l) => wantedTiles(meta, l.x, l.y, l.radius * KEEP + meta.tile)));
    const own = this.doc.view(this.selected)?.tile;
    let dropped = false;
    for (const key of [...tiles.keys()]) {
      if (keep.has(key) || key === own) continue;
      this.doc.dropTile(key);
      dropped = true;
    }
    if (dropped) this.view?.sync();
    this._wanted = looks.filter((l) => l.radius).flatMap((l) => wantedTiles(meta, l.x, l.y, l.radius));
    this._pump();
  }

  /** Загрузить следующие квадраты из нужных. */
  _pump() {
    const { meta, tiles } = this.doc;
    for (const key of this._wanted || []) {
      if (this.loading.size >= AT_ONCE) break;
      if (tiles.has(key) || this.loading.has(key) || performance.now() - this.failed.get(key) < RETRY) continue;
      this.loading.set(
        key,
        loadCityTile(meta.id, key)
          .then((raw) => {
            if (this.disposed) return;
            this.failed.delete(key);
            this.doc.addTile(key, raw);
            this.map.draw();
            this.view?.tileLoaded();
          })
          .catch((err) => {
            const now = performance.now();
            this.failed.set(key, now);
            clearTimeout(this._again);
            this._again = setTimeout(() => !this.disposed && this._pump(), RETRY + 100);
            const first = now - (this._told ?? -Infinity) > 60000;
            if (first) this._told = now;
            console.warn('Квадрат карты не загрузился', key, err);
            if (!this.disposed && first) this.app.toast(`Часть карты не загрузилась: ${err.message}`, 'warn', { action: { label: 'Повторить', onClick: () => this._retry() } });
          })
          .finally(() => {
            this.loading.delete(key);
            if (!this.disposed) this._pump();
          }),
      );
    }
    this._syncStatus();
  }

  _retry() {
    this.failed.clear();
    if (!this.disposed) this._pump();
  }

  _syncStatus() {
    // мелкая карта: подсказать, как увидеть дома
    const far = this.mode === 'map' && this.map && !this.map.detailed;
    this.status.hidden = !this.loading.size && !this._viewLoading && !far;
    this.status.textContent = this._viewLoading ? 'Собираю 3D…' : this.loading.size ? 'Загружаю карту…' : 'Приблизьте карту — появятся дома';
  }

  _changed(ids, tiles, own) {
    // сначала запись: она не должна зависеть от того, нарисуется ли правка
    this._saving = Promise.all([this._saving, ids.length && saveCityEdits(this.doc.meta.id, ids, this.doc.edits), own.length && saveCityPlan(this.doc.meta.id, own, this.doc.plan)])
      .catch((err) => {
        console.warn('Правки города не сохранились', err);
        this.app.toast('Правки города не сохранились: нет места в хранилище браузера', 'warn');
      });
    if (this.disposed) return;
    this.undoBtn.disabled = !this.doc.canUndo;
    this.map.draw();
    this.view?.update([...ids, ...own], tiles);
    // правка пришла от нажатия на кнопку этой же карточки — перерисуем её, когда кнопка сработает
    if (this._pressed) this._cardLater = true;
    else this._recard();
  }

  /** Карточка после правки: выбранное могло исчезнуть — тогда закрыть её совсем. */
  _recard() {
    const own = this.doc.own(this.selected);
    if (this.selected && !this.doc.view(this.selected) && (!own || own.type === 'buildings')) this.select(null);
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
    if (!b || this.mode === '3d') return;
    this.map.resize(); // на телефоне карточка сужает карту
    this.map.reveal(b.x, b.y);
  }

  /** Карточка здания. */
  _card() {
    const b = this.selected && this.doc.view(this.selected);
    const keep = this.card.contains(document.activeElement) ? document.activeElement.dataset.field : null;
    const scroll = this._cardOf === this.selected ? this.card.scrollTop : 0; // после правки остаёмся на том же месте карточки
    this._cardOf = this.selected;
    clear(this.card);
    const mine = this.selected && this.doc.own(this.selected);
    this.card.hidden = !b && (!mine || mine.type === 'buildings');
    this.root.classList.toggle('has-card', !this.card.hidden);
    if (!b) {
      if (mine && mine.type !== 'buildings') this.card.append(...this.build.card(this.selected).filter(Boolean));
      if (keep) this.card.querySelector(`[data-field="${keep}"]`)?.focus();
      return;
    }
    /** Число своего здания: размеры и поворот. */
    const size = (label, field, min, max) =>
      row(
        label,
        h('input', {
          type: 'number',
          min,
          max,
          step: field === 'a' ? 5 : 0.5,
          value: Math.round(b.rec[field] * 10) / 10,
          dataset: { field },
          onchange: (e) => {
            const v = Number(e.target.value);
            if (e.target.value !== '' && v >= min && v <= max) edit({ [field]: v });
            else e.target.value = b.rec[field];
          },
        }),
      );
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
    this.card.append(...[
      h('div', { class: 'city-card-head' }, h('h3', {}, b.name || CITY_KINDS[b.kind].name), h('button', { class: 'icon-btn', 'aria-label': 'Закрыть карточку', onclick: () => this.select(null) }, icon('close'))),
      b.address ? h('p', { class: 'small city-address' }, b.address) : null,
      b.mark?.about ? h('p', { class: 'small' }, b.mark.about) : null,
      h('p', { class: 'muted small' }, `${b.house ? 'Место' : `${b.floors} ${floorsWord(b.floors)}`} · ${nf.format(b.area)} м² по земле · ${nf.format(b.rect.w)}×${nf.format(b.rect.d)} м`),
      b.orgs?.length ? h('p', { class: 'small' }, `Здесь: ${b.orgs.join(', ')}`) : null,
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
          b.floorsGuess ? (b.est ? 'оценка по тени' : 'предположение') : null,
        ),
        b.house ? null : row('Что это', list('kind', Object.entries(CITY_KINDS).map(([k, v]) => [k, v.name]), b.kind, (kind) => edit({ kind })), b.kindGuess ? (b.zone ? 'оценка' : 'предположение') : null),
        b.house ? null : row('Облик', list('look', Object.entries(CITY_LOOKS).map(([k, v]) => [k, v.name]), b.look, (look) => edit({ look, color: null }))),
        b.house ? null : row('Цвет', h('input', { type: 'color', value: b.color, dataset: { field: 'color' }, onchange: (e) => edit(b.glass ? { glass: { ...b.glass, tint: e.target.value } } : { color: e.target.value }) })),
        b.own && !b.house ? [size('Длина, м', 'w', 2, 400), size('Ширина, м', 'd', 2, 400)] : null,
        b.own ? size('Поворот, °', 'a', 0, 360) : null,
      ),
      b.house ? null : this.form.section(b),
      b.look === 'canopy' && !b.house ? null : h('button', { class: 'btn btn-primary city-enter', onclick: () => this._enter(b.id) }, icon('person', 18), 'Зайти внутрь'),
      b.house
        ? h(
            'div',
            { class: 'city-actions' },
            h('p', { class: 'small' }, own ? 'Здесь стоит ваш дом.' : 'Здесь стоит готовый дом из библиотеки.'),
            h('button', { class: 'btn', onclick: () => this._openHouse(now()) }, icon('edit', 18), 'Открыть в редакторе'),
            b.own ? null : h('button', { class: 'btn', onclick: () => edit({ turn: (b.turn + 90) % 360 || null }) }, icon('redo', 18), 'Повернуть на 90°'),
            own ? h('button', { class: 'btn', onclick: () => this._putCurrent(b) }, icon('home', 18), 'Обновить текущим проектом') : null,
            h('button', { class: 'btn btn-ghost', onclick: () => edit({ house: null, turn: null }) }, b.own ? 'Простое здание вместо дома' : 'Вернуть здание с карты'),
          )
        : h(
            'div',
            { class: 'city-actions' },
            h('button', { class: 'btn', onclick: () => this._toProject(now()) }, icon('edit', 18), 'Сделать проект дома'),
            b.look === 'canopy' ? null : h('button', { class: 'btn', onclick: () => this._toProject(now(), true) }, icon('sofa', 18), 'Проект с комнатами и мебелью'),
            h('button', { class: 'btn', onclick: () => this._pickHouse(b) }, icon('presets', 18), 'Поставить готовый дом…'),
            h('button', { class: 'btn', onclick: () => this._putCurrent(b) }, icon('home', 18), 'Поставить мой текущий проект'),
          ),
      h(
        'div',
        { class: 'city-tool-row' },
        b.own ? h('button', { class: 'btn btn-ghost btn-small', onclick: () => this.build.copy(b.id) }, icon('copy', 18), 'Копия рядом') : null,
        b.q ? h('button', { class: 'btn btn-ghost btn-small', onclick: () => this.select(b.q) }, icon('grid', 18), 'Весь квартал') : null,
        h('button', { class: 'btn btn-ghost btn-small', onclick: () => (b.own ? this.build.remove(b.id) : this._raze(b.id)) }, icon('trash', 18), b.own ? 'Удалить' : 'Снести здание'),
      ),
      b.edited ? h('button', { class: 'btn btn-ghost btn-small', onclick: () => edit(Object.fromEntries(Object.keys(this.doc.edits[b.id]).map((k) => [k, null]))) }, 'Сбросить правки здания') : null,
    ].filter(Boolean));
    if (keep) this.card.querySelector(`[data-field="${keep}"]`)?.focus({ preventScroll: true });
    this.card.scrollTop = scroll;
  }

  /** Убрать здание карты: место освобождается, вернуть можно отменой или в меню. */
  _raze(id) {
    this.select(null);
    this.doc.edit(id, { gone: true });
    this.app.toast('Здание снесено', 'info', { action: { label: 'Вернуть', onClick: () => !this.disposed && this.doc.edit(id, { gone: null }) } });
  }

  /** Здание → проект в редакторе (текущий проект заменяется после вопроса); furnished — вместе с тем, что внутри. */
  async _toProject(b, furnished = false) {
    const { lat, lon } = this.doc.meta;
    if (b.floors > MAX_PROJECT_FLOORS) this.app.toast(`В проект войдут первые ${MAX_PROJECT_FLOORS} этажей`, 'warn');
    await this._toEditor(async () => (furnished ? furnishedProject(b, { lat, lon }) : buildingProject(b, { lat, lon })), b.name || 'Здание из города');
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

  _pickHouse(b) {
    return this.pickHouse('Готовый дом на это место', (house) => this.doc.edit(b.id, { house }));
  }

  /** Выбор готового дома: высотки и библиотека. done(ссылка, название) */
  async pickHouse(title, done) {
    try {
      const { loadHouseIndex } = await import('../io/houseLibrary.js');
      const { HIGHRISE_PRESETS } = await import('../model/highrise.js');
      const houses = [...HIGHRISE_PRESETS.map((x) => ({ ...x, ref: `preset:${x.id}` })), ...(await loadHouseIndex()).map((x) => ({ ...x, ref: `library:${x.id}` }))];
      const modal = openModal(this.app, {
        title,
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
                  done(x.ref, x.name);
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
    const n = Object.keys(this.doc.edits).length + planSize(this.doc.plan);
    openMenu(this.app, {
      anchor,
      align: 'right',
      sheet: this.app.state.isPhone,
      title: 'Город',
      items: [
        { label: 'Города и городки…', icon: 'city', onClick: () => this.build.towns() },
        { label: 'Показать весь город', icon: 'fit', onClick: () => this._fit() },
        {
          label: 'Машины едут',
          toggle: true,
          active: this.app.state.settings.cityTraffic !== false,
          onClick: (on) => {
            this.app.state.setSetting('cityTraffic', on);
            this.view?.traffic.set(on);
          },
        },
        { label: 'Сохранить правки в файл', icon: 'save', onClick: () => this._save() },
        { label: 'Открыть файл правок…', icon: 'open', onClick: () => this._load() },
        { separator: true },
        { label: `Убрать все правки (${n})`, icon: 'undo', onClick: () => n && this.doc.replaceEdits({}) },
        this.doc.meta.own ? null : { label: 'Откуда карта', icon: 'info', onClick: () => this._about() },
      ].filter(Boolean),
    });
  }

  async _save() {
    const { meta, edits, plan } = this.doc;
    const url = URL.createObjectURL(new Blob([await cityEditsFile(meta, edits, plan)], { type: 'application/json' }));
    h('a', { href: url, download: `${meta.id}.city-edits.json` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  _load() {
    const input = h('input', {
      type: 'file',
      accept: '.json,application/json',
      onchange: async () => {
        try {
          const { edits, plan, town } = await readCityEdits([this.doc.meta.id, ...(this.doc.meta.replaces || [])], await input.files[0].text());
          if (town) {
            // файл своего городка — это новый городок: открытый сейчас не трогаем
            const { id } = await createTown(town.name);
            await saveCityEdits(id, Object.keys(edits), edits);
            await saveCityPlan(id, Object.values(plan || {}).flatMap((l) => l.map((r) => r.id)), plan || {});
            this.app.closeCity();
            return this.app.openCity(id);
          }
          this.doc.replaceEdits(edits, plan || this.doc.plan);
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
        h('p', {}, 'Фасадов и цветов в карте нет, поэтому они типовые. Этажность со знаком «?» оценена по длине тени на снимках Sentinel-2 или подобрана по соседним домам, она может быть неточной: поправьте её в карточке здания.'),
        h('p', {}, 'Деревья — по карте высоты крон Meta и World Resources Institute (CC BY 4.0), снимки в основном 2017–2019 годов. Адреса и организации — OpenStreetMap и Overture Places. Дворы, машины, фонари и заборы программа расставляет сама.'),
        h('p', { class: 'muted small' }, `Выпуск карты: ${this.doc.meta.source.release}`),
      ),
    });
  }

  dispose() {
    if (this.card.contains(document.activeElement)) document.activeElement.blur();
    this.disposed = true;
    document.getElementById('app').inert = false;
    document.removeEventListener('keydown', this._onKey);
    document.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('blur', this._onBlur);
    window.removeEventListener('online', this._onOnline);
    clearTimeout(this._again);
    for (const ev of ['pointerup', 'pointercancel']) window.removeEventListener(ev, this._onUp);
    this._forgetCard?.();
    this._forgetBack?.();
    this.build?.dispose();
    this.map?.dispose();
    this.mini?.dispose();
    this.view?.dispose();
    this.root.remove();
  }
}
