/**
 * Состояние интерфейса (не попадает в файл проекта и в историю):
 * активный этаж, выделение, инструмент, режим вида, настройки отображения.
 */
import { getEntity, getLevel, groundLevel } from '../model/project.js';
import { currentLayout, isCoarse, watchLayout } from './responsive.js';

const SETTINGS_KEY = 'houseplan.settings.v1';

const DEFAULT_SETTINGS = {
  snap: true, // привязки
  gridStep: 0.05, // шаг привязки к сетке, м
  dims: true, // размеры на плане
  bearing: false, // выделять на плане несущие стены и колонны
  lowerLevel: true, // показывать этаж ниже полупрозрачным
  roofs2d: true, // контуры крыш на плане
  roofs3d: true, // крыши в 3D
  cutaway: false, // в 3D скрывать этажи выше активного
  edges: true, // контуры граней в 3D
  shadows: true,
  furniture3d: true,
  textures: true, // процедурные текстуры стен, полов, кровли
  quality: 'medium', // графика 3D: low — быстро, medium, high — чётче тени и разрешение
  theme: 'system', // light | dark | system
  fullscreen: true, // телефон и планшет: приложение на весь экран, без строк браузера и системы
  touchLoupe: true, // лупа у пальца, пока он ставит точку или тянет ручку на плане
  walkLock: true, // в прогулке мышь захвачена: взгляд без зажатой кнопки
  walkSpawn: 'entrance', // где появляется манекен: entrance | inside | point
  walkJoystick: true, // телефон: джойстик всегда на экране (иначе — под пальцем слева)
  walkButtons: true, // телефон: кнопки «Действие», «Прыжок», «Бег»
  walkHints: true, // подсказки, клавиши и «где я» в прогулке
  walkPick: true, // касание или клик в прогулке выбирает предмет
  walkHide: '', // что убрано в прогулке: furniture, doors, garden — через запятую
  sunReal: false, // солнце по дате и времени (иначе — удобный постоянный свет)
  sunMonth: 6,
  sunDay: 21,
  sunHour: 14,
  windowGlow: true, // вечером окна светятся
  ao: true, // затенение в углах (компьютер, графика «обычная» и «высокая»)
  fx: true, // обработка кадра: свечение ярких мест, цветокоррекция, виньетка
  cityTraffic: true, // в городе по большим улицам едут машины
  checks: true, // подсвечивать на плане пересечения и другие ошибки
  // слои плана и 3D (Слои в строке состояния)
  layer_furniture: true,
  layer_electric: true,
  layer_plumbing: true,
  layer_heating: true,
  mepView: '', // просмотр сетей: '' | all | electric | plumbing | heating
};

export class AppState {
  constructor(bus, store) {
    this.bus = bus;
    this.store = store;
    this.activeLevelId = groundLevel(store.project).id;
    this.selection = [];
    this.hover = null;
    this.toolId = 'select';
    this.viewMode = 'plan';
    this.layout = currentLayout();
    this.coarse = isCoarse();
    // на телефонах тени по умолчанию выключены — бережём батарею
    this.settings = { ...DEFAULT_SETTINGS, shadows: !this.coarse, ...loadSettings(), mepView: '' };
    bus.on('project:changed', () => this._validate());
    watchLayout((layout, coarse) => {
      const changed = layout !== this.layout || coarse !== this.coarse;
      this.layout = layout;
      this.coarse = coarse;
      if (changed) bus.emit('layout:changed', { layout, coarse });
    });
  }

  get isPhone() {
    return this.layout === 'phone';
  }

  /** Панель свойств не помещается на экран (телефон, планшет). */
  get compact() {
    return this.layout !== 'desktop';
  }

  get project() {
    return this.store.project;
  }

  get level() {
    return getLevel(this.project, this.activeLevelId) || groundLevel(this.project);
  }

  setLevel(levelId) {
    if (!getLevel(this.project, levelId) || levelId === this.activeLevelId) return;
    this.activeLevelId = levelId;
    this.selection = [];
    this.bus.emit('level:changed', { levelId });
    this.bus.emit('selection:changed', { selection: this.selection });
  }

  setSelection(list) {
    this.selection = list.filter(Boolean);
    this.bus.emit('selection:changed', { selection: this.selection });
  }

  select(ref, additive = false) {
    if (!ref) {
      if (!additive) this.setSelection([]);
      return;
    }
    if (additive) {
      const exists = this.isSelected(ref.kind, ref.id);
      this.setSelection(exists ? this.selection.filter((s) => !(s.kind === ref.kind && s.id === ref.id)) : [...this.selection, ref]);
    } else {
      this.setSelection([ref]);
    }
  }

  clearSelection() {
    if (this.selection.length) this.setSelection([]);
  }

  isSelected(kind, id) {
    return this.selection.some((s) => s.kind === kind && s.id === id);
  }

  get primary() {
    return this.selection.length === 1 ? this.selection[0] : null;
  }

  setHover(ref) {
    const same = ref?.kind === this.hover?.kind && ref?.id === this.hover?.id;
    if (same) return false;
    this.hover = ref;
    return true;
  }

  setTool(id) {
    if (this.toolId === id) return;
    this.toolId = id;
    this.bus.emit('tool:changed', { toolId: id });
  }

  setViewMode(mode) {
    if (this.viewMode === mode) return;
    this.viewMode = mode;
    this.bus.emit('view:changed', { viewMode: mode });
  }

  setSetting(key, value) {
    this.settings[key] = value;
    saveSettings(this.settings);
    this.bus.emit('settings:changed', { key, value });
  }

  _validate() {
    if (!getLevel(this.project, this.activeLevelId)) {
      this.activeLevelId = groundLevel(this.project).id;
      this.bus.emit('level:changed', { levelId: this.activeLevelId });
    }
    const before = this.selection.length;
    this.selection = this.selection.filter((s) => getEntity(this.project, s.kind, s.id));
    if (this.selection.length !== before) this.bus.emit('selection:changed', { selection: this.selection });
  }
}

function loadSettings() {
  try {
    return JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}');
  } catch {
    return {};
  }
}

function saveSettings(s) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch {
    /* хранилище недоступно — не критично */
  }
}
