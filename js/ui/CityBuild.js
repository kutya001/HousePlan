/**
 * «Строить» в режиме «Город»: панель инструментов на карте, карточки своих дорог и участков,
 * готовые дома на любое место и свои городки. Само рисование — editor/CityDraw.js.
 */
import { h, icon, clear } from './dom.js';
import { confirmDialog, openModal } from './feedback.js';
import { CityDraw } from '../editor/CityDraw.js';
import { openQuarterDialog } from './CityQuarterDialog.js';
import { fillQuarter } from '../model/cityFill.js';
import { AREA_KINDS, BUILDING_PRESETS, QUARTER_STYLES, QUARTER_TALL, ROAD_KINDS, rebuildQuarter, removeFromPlan } from '../model/cityPlan.js';
import { OVERPASS, bridgeKind, overpassShape } from '../geometry/cityBridges.js';
import { TUNNEL, clashText, tunnelShape } from '../geometry/cityTunnels.js';
import { bboxOf, polygonArea } from '../core/geometry.js';
import { floorCount } from '../model/project.js';
import { uid } from '../core/ids.js';
import { createTown, listTowns, loadCityHouse, loadCityIndex, removeTown, saveCityHouse } from '../io/cityStore.js';

const nf = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 });
const names = (o) => Object.entries(o).map(([k, v]) => [k, v.name || v]);

/** Инструменты панели: что рисуем и что подсказать. */
const TOOLS = [
  { id: 'quarter', icon: 'grid', label: 'Квартал', hint: 'Обведите место точками — дома, улицы и дворы появятся сами' },
  { id: 'words', icon: 'spark', label: 'По описанию', hint: 'Обведите место точками и опишите словами, что построить' },
  { id: 'road', icon: 'road', label: 'Дорога', hint: 'Ставьте точки; у других дорог конец прилипает к ним' },
  { id: 'bridge', icon: 'bridge', label: 'Эстакада', hint: 'Ставьте точки от спуска до спуска: концы сойдутся с улицами, середина поднимется над ними', deep: 'Ставьте точки от спуска до спуска: концы сойдутся с улицами, середина пройдёт под ними' },
  { id: 'area', icon: 'tree', label: 'Участок', hint: 'Обведите место точками: парк, парковка, двор, пруд' },
  { id: 'building', icon: 'city', label: 'Здание', hint: 'Нажмите на карту — здание встанет вдоль ближайшей дороги' },
  { id: 'house', icon: 'presets', label: 'Готовый дом', hint: 'Нажмите на карту — туда встанет выбранный дом' },
  { id: 'mine', icon: 'home', label: 'Мой проект', hint: 'Нажмите на карту — туда встанет дом из редактора' },
];

export class CityBuild {
  /** @param screen — CityScreen с открытым городом */
  constructor(screen) {
    this.screen = screen;
    this.app = screen.app;
    this.doc = screen.doc;
    this.last = { road: 'residential', bridge: 'tertiary', width: ROAD_KINDS.tertiary.width, lift: OVERPASS.road, deep: TUNNEL.road, under: 0, area: 'park', building: 'nine', style: 'private', tall: 1 };
    this.tool = null;
    this.open = false;
    this.draw = new CityDraw(screen.map, this.doc, {
      change: () => this.render(),
      select: (id) => screen.select(id),
      warn: (text) => this.app.toast(text, 'warn'),
    });
    this.root = h('div', { class: 'city-build', role: 'group', 'aria-label': 'Строить' });
    screen.mapHost.append(this.root);
    this.render();
  }

  toggle(on = !this.open) {
    this.open = on;
    if (!on) this.stop();
    this.render();
  }

  stop() {
    this.tool = null;
    this.draw.use('select');
  }

  /** Клавиши рисования. @returns {boolean} клавиша наша */
  key(e) {
    const { draw, screen } = this;
    if (draw.mode !== 'select') {
      if (e.key === 'Escape') this.stop();
      else if (e.key === 'Enter') draw.finish();
      else if (e.key === 'Backspace' || ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ')) return draw.back();
      else return false;
      return true;
    }
    if (e.key === 'Delete' && this.doc.own(screen.selected)) {
      this.remove(screen.selected);
      return true;
    }
    return false;
  }

  /** Окно закрыли, ничего не построив: обведённое место остаётся на карте. */
  _again(points) {
    if (this.screen.disposed || !this.open || this.tool || this.screen.selected) return;
    this.pick('words');
    this.draw.points = points;
    this.draw.map.draw();
    this.render();
  }

  async pick(id) {
    const { last } = this;
    if (this.tool === id) return this.stop();
    this.screen.select(null);
    this.tool = id;
    if (id === 'road') this.draw.use('road', { cls: last.road });
    else if (id === 'bridge') this.draw.use('road', { cls: last.bridge, width: last.width, ...this._level() });
    else if (id === 'quarter') this.draw.use('area', { kind: 'quarter', fill: { style: last.style, tall: last.tall } });
    else if (id === 'words') this.draw.use('area', { kind: 'quarter', describe: (points) => openQuarterDialog(this, { points, cancelled: () => this._again(points) }) });
    else if (id === 'area') this.draw.use('area', { kind: last.area });
    else if (id === 'building') this.draw.use('building', { preset: last.building });
    else if (id === 'mine') {
      const { project } = this.app;
      if (!project.walls.length) {
        this.stop();
        return this.app.toast('В редакторе пока нет дома: сначала нарисуйте его', 'warn');
      }
      await this._house({ prepare: () => saveCityHouse(project) }, project, project.name);
    } else {
      this.stop();
      this.screen.pickHouse('Какой дом поставить', async (ref, name) => {
        this.tool = 'house';
        await this._house({ house: ref }, null, name);
      });
    }
  }

  /** Инструмент с готовым домом: пятно на карте — по его стенам. */
  async _house(ref, project, name) {
    const tool = this.tool;
    try {
      const p = project || (await loadCityHouse(ref.house));
      if (this.screen.disposed || this.tool !== tool) return;
      const ends = p.walls.flatMap((w) => [{ x: w.x1, y: w.y1 }, { x: w.x2, y: w.y2 }]);
      const box = bboxOf(ends.length ? ends : [{ x: 0, y: 0 }, { x: 10, y: 10 }]);
      const floors = Math.max(1, floorCount(p));
      this.draw.use('building', { ...ref, name, floors, kind: floors > 3 ? 'apartments' : 'house', w: Math.max(3, box.w + 0.5), d: Math.max(3, box.h + 0.5) });
    } catch (err) {
      this.stop();
      this.app.toast(`Дом не загрузился: ${err.message}`, 'warn');
    }
  }

  render() {
    const { draw, last } = this;
    if (draw.mode === 'select') this.tool = null;
    const focus = this.root.contains(document.activeElement) ? document.activeElement.dataset.key : null;
    clear(this.root);
    this.root.classList.toggle('open', this.open);
    const tool = TOOLS.find((t) => t.id === this.tool);
    const select = (key, options, set) =>
      h(
        'select',
        {
          'aria-label': 'Вид',
          dataset: { key },
          onchange: (e) => {
            last[key] = key === 'tall' ? Number(e.target.value) : e.target.value;
            set();
          },
        },
        options.map(([v, name]) => h('option', { value: v, selected: String(v) === String(last[key]) }, name)),
      );
    const number = (key, label, min, max) =>
      h('label', { class: 'city-tool-num' }, label, h('input', {
        type: 'number', min, max, step: 0.5, value: last[key], dataset: { key },
        onchange: (e) => {
          last[key] = Math.min(max, Math.max(min, Number(e.target.value) || min));
          e.target.value = draw.opts[key] = last[key];
          draw.map.draw();
        },
      }));
    this.root.append(h('button', { class: 'btn city-build-btn', 'aria-expanded': String(this.open), dataset: { key: 'open' }, onclick: () => this.toggle() }, icon(this.open ? 'close' : 'wand', 18), this.open ? 'Закончить' : 'Строить'));
    if (this.open) {
      this.root.append(
        h(
          'div',
          { class: 'city-tools' },
          TOOLS.map((t) => h('button', { class: 'city-tool', 'aria-pressed': String(t.id === this.tool), dataset: { tool: t.id, key: `tool-${t.id}` }, onclick: () => this.pick(t.id) }, icon(t.icon, 20), h('span', {}, t.label))),
        ),
      );
      const o = draw.opts;
      const opts = {
        road: () => [select('road', names(ROAD_KINDS), () => (o.cls = last.road))],
        bridge: () => [
          select('under', [[0, 'Мост'], [1, 'Тоннель']], () => {
            Object.assign(o, this._level());
            this.render();
          }),
          select('bridge', names(ROAD_KINDS), () => {
            const kind = bridgeKind(last.bridge) === 'foot' ? 'foot' : 'road';
            Object.assign(last, { width: ROAD_KINDS[last.bridge].width, lift: OVERPASS[kind], deep: TUNNEL[kind] });
            Object.assign(o, { cls: last.bridge, width: last.width, ...this._level() });
            this.render();
          }),
          number('width', 'Ширина, м', 1, 40),
          Number(last.under) ? number('deep', 'Глубина, м', TUNNEL.min, TUNNEL.max) : number('lift', 'Высота, м', OVERPASS.min, OVERPASS.max),
        ],
        area: () => [select('area', names(AREA_KINDS).filter(([k]) => k !== 'quarter'), () => (o.kind = last.area))],
        building: () => [select('building', names(BUILDING_PRESETS), () => (o.preset = last.building))],
        quarter: () => [select('style', names(QUARTER_STYLES), () => (o.fill.style = last.style)), select('tall', QUARTER_TALL.map((n, i) => [i, `Этажность: ${n.toLowerCase()}`]), () => (o.fill.tall = last.tall))],
      }[this.tool]?.();
      if (tool) {
        const points = draw.mode === 'road' || draw.mode === 'area';
        this.root.append(
          h(
            'div',
            { class: 'city-tool-opts' },
            h('div', { class: 'city-tool-row' }, opts),
            points && draw.ready ? null : h('p', { class: 'small', role: 'status' }, (Number(last.under) && tool.deep) || tool.hint),
            points && draw.points.length
              ? h(
                  'div',
                  { class: 'city-tool-row' },
                  h('button', { class: 'btn btn-primary', disabled: !draw.ready, dataset: { key: 'done' }, onclick: () => draw.finish() }, icon('check', 18), 'Готово'),
                  h('button', { class: 'btn', dataset: { key: 'back' }, onclick: () => draw.back() }, icon('undo', 18), 'Точку назад'),
                )
              : null,
          ),
        );
      }
    }
    if (focus) this.root.querySelector(`[data-key="${focus}"]`)?.focus();
  }

  /** Мост или тоннель: что из двух пойдёт в новую дорогу. */
  _level() {
    const { under, lift, deep } = this.last;
    return Number(under) ? { lift: null, deep } : { lift, deep: null };
  }

  remove(id) {
    this.screen.select(null);
    this.doc.changePlan((p) => removeFromPlan(p, id));
  }

  /** Второе такое же рядом. */
  copy(id) {
    const { rec } = this.doc.own(id);
    const a = (rec.a * Math.PI) / 180;
    const { q, ...own } = rec; // eslint-disable-line no-unused-vars
    const spots = [[rec.w + 8, 0], [-rec.w - 8, 0], [0, rec.d + 12], [0, -rec.d - 12]].map(([u, v]) => ({ x: rec.x + Math.cos(a) * u - Math.sin(a) * v, y: rec.y + Math.sin(a) * u + Math.cos(a) * v }));
    const at = spots.find((p) => this.doc.covers(p));
    if (!at) return this.app.toast('Рядом нет места: дальше край карты', 'warn');
    const next = { ...own, id: uid('own'), ...at };
    if (!this.doc.changePlan((p) => p.buildings.push(next))) return;
    this.screen.select(next.id);
  }

  /** Поля карточки своей дороги или участка. */
  card(id) {
    const { type, rec } = this.doc.own(id);
    const change = (fn) => this.doc.changePlan((p) => fn(p[type].find((r) => r.id === id), p));
    const row = (label, control) => h('label', { class: 'form-row' }, h('span', { class: 'form-label' }, label), control);
    const list = (field, options, value, set) => h('select', { dataset: { field }, onchange: (e) => set(e.target.value) }, options.map(([v, name]) => h('option', { value: v, selected: String(v) === String(value) }, name)));
    const head = (title) => h('div', { class: 'city-card-head' }, h('h3', {}, title), h('button', { class: 'icon-btn', 'aria-label': 'Закрыть карточку', onclick: () => this.screen.select(null) }, icon('close')));
    const del = (label) => h('button', { class: 'btn btn-ghost', onclick: () => this.remove(id) }, icon('trash', 18), label);
    if (type === 'roads') {
      const L = rec.points.slice(1).reduce((s, p, i) => s + Math.hypot(p.x - rec.points[i].x, p.y - rec.points[i].y), 0);
      const up = rec.lift ? overpassShape(L, rec.lift, rec.cls).height : 0;
      const down = rec.deep ? tunnelShape(L, rec.deep, rec.cls).depth : 0;
      const m = (v) => v.toFixed(1).replace('.', ',');
      const short = up && up < rec.lift - 0.05 && (up < 1 ? 'Слишком коротко: подняться негде, пока это обычная улица. Растяните эстакаду.' : `Для подъёма мало места: выйдет ${m(up)} м. Растяните эстакаду — станет выше.`);
      const tight = down && down < rec.deep - 0.05 && (down < 1 ? 'Слишком коротко: опуститься негде, пока это обычная улица. Растяните тоннель.' : `Для спуска мало места: выйдет ${m(down)} м. Растяните тоннель — станет глубже.`);
      const clash = down >= 1 ? this.doc.tunnelClash(rec) : null;
      const problem = (clash && `${clashText(clash)} Пока это обычная улица.`) || short || tight;
      // или высота, или глубина: одно обнуляет другое
      const level = (field, { min, max }, other) => h('input', { type: 'number', min: 0, max, step: 0.5, value: rec[field] || 0, dataset: { field }, onchange: (e) => {
        const v = Number(e.target.value);
        change((r) => {
          if (v > 0) r[field] = Math.min(max, Math.max(min, v));
          else delete r[field];
          if (v > 0) delete r[other];
        });
      } });
      return [
        head(rec.name || `${rec.lift ? 'Эстакада: ' : rec.deep ? 'Тоннель: ' : ''}${ROAD_KINDS[rec.cls].name}`),
        h('p', { class: 'muted small' }, `${nf.format(L)} м · узлы на карте можно тянуть`),
        problem ? h('p', { class: 'small', role: 'status' }, problem) : null,
        h(
          'div',
          { class: 'form' },
          row('Название', h('input', { type: 'text', value: rec.name, maxlength: 80, dataset: { field: 'name' }, onchange: (e) => change((r) => (r.name = e.target.value.trim())) })),
          row('Вид', list('cls', names(ROAD_KINDS), rec.cls, (v) => change((r) => Object.assign(r, { cls: v, width: ROAD_KINDS[v].width })))),
          row('Ширина, м', h('input', { type: 'number', min: 1, max: 40, step: 0.5, value: rec.width, dataset: { field: 'width' }, onchange: (e) => Number(e.target.value) >= 1 && change((r) => (r.width = Number(e.target.value))) })),
          row('Высота, м (0 — на земле)', level('lift', OVERPASS, 'deep')),
          row('Глубина, м (0 — на земле)', level('deep', TUNNEL, 'lift')),
        ),
        h('div', { class: 'city-actions' }, del(rec.lift ? 'Удалить эстакаду' : rec.deep ? 'Удалить тоннель' : 'Удалить дорогу')),
      ];
    }
    const area = polygonArea(rec.points);
    const size = area > 20000 ? `${(area / 10000).toFixed(1).replace('.', ',')} га` : `${nf.format(area)} м²`;
    if (rec.kind !== 'quarter') {
      return [
        head(AREA_KINDS[rec.kind].name),
        h('p', { class: 'muted small' }, `${size} · углы на карте можно тянуть`),
        h('div', { class: 'form' }, row('Что это', list('kind', names(AREA_KINDS).filter(([k]) => k !== 'quarter'), rec.kind, (v) => change((r) => (r.kind = v))))),
        h('div', { class: 'city-actions' }, del('Удалить участок')),
      ];
    }
    const built = this.doc.plan.buildings.filter((b) => b.q === id).length;
    const refill = (patch) => change((r, p) => {
      delete r.about;
      r.fill = { style: 'private', seed: 0, tall: 1, ...r.fill, ...patch };
      rebuildQuarter(p, id, fillQuarter);
    });
    return [
      head('Квартал'),
      h('p', { class: 'muted small' }, `${size} · построек: ${built} · углы на карте можно тянуть`),
      rec.about ? h('p', { class: 'small city-about' }, rec.about) : null,
      h(
        'div',
        { class: 'form' },
        row('Застройка', list('style', [...(rec.fill ? [] : [['', 'По описанию']]), ...names(QUARTER_STYLES)], rec.fill?.style || '', (style) => style && refill({ style }))),
        rec.fill && row('Этажность', list('tall', QUARTER_TALL.map((n, i) => [i, n]), rec.fill?.tall ?? 1, (tall) => refill({ tall: Number(tall) }))),
      ),
      h(
        'div',
        { class: 'city-actions' },
        h('button', { class: 'btn', dataset: { field: 'words' }, onclick: () => openQuarterDialog(this, { id, points: rec.points, about: rec.about }) }, icon('spark', 18), 'Изменить словами'),
        rec.fill && h('button', { class: 'btn btn-primary', dataset: { field: 'again' }, onclick: () => refill({ seed: Math.floor(Math.random() * 1e6) }) }, icon('swap', 18), 'Другой вариант'),
        h('p', { class: 'muted small' }, 'Любой дом квартала можно выбрать, сдвинуть и изменить. После этого он останется таким, даже если квартал построить заново или удалить.'),
        del('Удалить квартал'),
      ),
    ];
  }

  /** Список городов: настоящий и свои. */
  async towns() {
    const [cities, towns] = await Promise.all([loadCityIndex(), listTowns()]);
    const { app } = this;
    const go = (id) => {
      modal.close();
      if (id === this.doc.meta.id) return;
      app.closeCity();
      app.openCity(id);
    };
    const name = h('input', { type: 'text', placeholder: 'Название городка', maxlength: 60, 'aria-label': 'Название городка' });
    const make = async () => go((await createTown(name.value)).id);
    name.addEventListener('keydown', (e) => e.key === 'Enter' && make());
    const modal = openModal(app, {
      title: 'Города и городки',
      content: h(
        'div',
        { class: 'city-towns' },
        [...cities, ...towns].map((c) =>
          h(
            'div',
            { class: 'city-town' },
            h('button', { class: 'city-place', 'aria-current': String(c.id === this.doc.meta.id), dataset: { town: c.id }, onclick: () => go(c.id) }, h('strong', {}, c.name), h('span', { class: 'muted small' }, c.created ? 'свой городок' : 'настоящий город')),
            c.created
              ? h('button', { class: 'icon-btn', 'aria-label': `Удалить городок «${c.name}»`, onclick: async () => {
                  modal.close();
                  if (!(await confirmDialog(app, `Удалить городок «${c.name}» со всем, что в нём построено? Вернуть его будет нельзя.`, 'Удалить городок'))) return;
                  const here = c.id === this.doc.meta.id;
                  if (here) app.closeCity();
                  await removeTown(c.id);
                  if (here) app.openCity(cities[0].id);
                } }, icon('trash'))
              : null,
          ),
        ),
        h('p', { class: 'small' }, 'Новый городок — ровное поле 4×4 км: дороги, кварталы и дома вы рисуете сами.'),
        h('div', { class: 'city-tool-row' }, name, h('button', { class: 'btn btn-primary', onclick: make }, icon('plus', 18), 'Создать')),
      ),
    });
  }

  dispose() {
    this.root.remove();
  }
}
