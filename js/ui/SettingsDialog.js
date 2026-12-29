/** Настройки: тема, шаг привязки, что показывать на плане и в 3D. */
import { openAbout } from './AboutDialog.js';
import { APP_VERSION } from '../version.js';
import { SPAWN_MODES } from '../model/defaults.js';
import { LAYERS } from '../model/layers.js';
import { h, icon } from './dom.js';
import { openModal } from './feedback.js';
import { openAiSettings } from './AiKeyDialog.js';
import { getKey, maskKey } from '../ai/aiStore.js';

const THEMES = [
  ['light', 'Светлая', 'sun'],
  ['dark', 'Тёмная', 'moon'],
  ['system', 'Как в системе', 'settings'],
];

const STEPS = [
  [0.01, '1 см'],
  [0.05, '5 см'],
  [0.1, '10 см'],
  [0.25, '25 см'],
];

const TOGGLES = [
  ['План', [
    ['snap', 'Привязки к стенам и углам'],
    ['dims', 'Размерные линии'],
    ['lowerLevel', 'Показывать этаж ниже'],
    ['roofs2d', 'Контуры крыш'],
    ['bearing', 'Выделять несущие стены и колонны'],
    ['touchLoupe', 'Лупа под пальцем (на телефоне и планшете)'],
    ['checks', 'Подсвечивать ошибки: предметы друг в друге, в стенах, загороженные двери'],
  ]],
  ['Слои плана и 3D', LAYERS.map(([k, l]) => [`layer_${k}`, l])],
  ['3D', [
    ['shadows', 'Тени (нагружает слабые телефоны)'],
    ['ao', 'Затенение в углах и у пола (на компьютере)'],
    ['fx', 'Обработка кадра: свечение, цвет, виньетка (на компьютере)'],
    ['edges', 'Контуры граней'],
    ['textures', 'Текстуры: кирпич, доска, плитка, черепица'],
    ['windowGlow', 'Вечером окна светятся'],
    ['furniture3d', 'Мебель'],
    ['roofs3d', 'Крыши'],
    ['walkLock', 'Прогулка: захватывать мышь (на компьютере)'],
  ]],
];

export class SettingsDialog {
  constructor(app) {
    this.app = app;
  }

  open() {
    const { app } = this;
    const st = app.state.settings;
    const seg = (items, current, onPick) => {
      const wrap = h('div', { class: 'seg', role: 'radiogroup' });
      for (const [value, label, ic] of items) {
        const b = h(
          'button',
          {
            class: `seg-btn ${String(current) === String(value) ? 'active' : ''}`,
            role: 'radio',
            'aria-checked': String(String(current) === String(value)),
            onclick: () => {
              for (const x of wrap.children) {
                x.classList.remove('active');
                x.setAttribute('aria-checked', 'false');
              }
              b.classList.add('active');
              b.setAttribute('aria-checked', 'true');
              onPick(value);
            },
          },
          ic ? icon(ic, 16) : null,
          label,
        );
        wrap.append(b);
      }
      return wrap;
    };
    const toggle = (key, label) => {
      const id = `set-${key}`;
      return h(
        'div',
        { class: 'settings-row' },
        h('label', { for: id }, label),
        h('input', {
          id,
          type: 'checkbox',
          class: 'switch',
          role: 'switch',
          checked: !!st[key],
          onchange: (e) => app.state.setSetting(key, e.target.checked),
        }),
      );
    };
    const content = h(
      'div',
      { class: 'settings' },
      h('section', {}, h('h3', {}, 'Оформление'), seg(THEMES, st.theme, (v) => app.state.setSetting('theme', v)), app.state.coarse && app.fullscreen.canToggle ? toggle('fullscreen', 'Во весь экран, без строк браузера и телефона') : null),
      h(
        'section',
        {},
        h('h3', {}, 'Шаг привязки к сетке'),
        seg(STEPS, st.gridStep, (v) => app.state.setSetting('gridStep', Number(v))),
      ),
      h(
        'section',
        {},
        h('h3', {}, 'Прогулка: где появляется манекен'),
        seg(
          SPAWN_MODES.map(([v, l]) => [v, l]),
          st.walkSpawn || 'entrance',
          (v) => app.state.setSetting('walkSpawn', v),
        ),
      ),
      h(
        'section',
        {},
        h('h3', {}, 'Графика 3D'),
        seg(
          [
            ['low', 'Быстрая'],
            ['medium', 'Обычная'],
            ['high', 'Высокая'],
          ],
          st.quality || 'medium',
          (v) => app.state.setSetting('quality', v),
        ),
        h('p', { class: 'muted small' }, '«Быстрая» — для слабых телефонов: без отражений и рельефа, простые тени. «Высокая» — чёткие мягкие тени и полное разрешение экрана.'),
      ),
      ...TOGGLES.map(([title, rows]) => h('section', {}, h('h3', {}, title), ...rows.map(([k, l]) => toggle(k, l)))),
      h(
        'section',
        {},
        h('h3', {}, 'ИИ-помощник'),
        h(
          'div',
          { class: 'settings-row' },
          h('span', {}, getKey() ? `Ключ API: ${maskKey(getKey())} — только в этом браузере` : 'Ключ API Claude не подключён'),
          h('button', { class: 'btn btn-small', onclick: () => openAiSettings(app) }, icon('key', 14), getKey() ? 'Изменить' : 'Подключить'),
        ),
      ),
      h(
        'section',
        {},
        h('h3', {}, 'Подсказки'),
        h(
          'button',
          {
            class: 'btn btn-small',
            onclick: () => {
              try {
                Object.keys(localStorage)
                  .filter((k) => k.startsWith('houseplan.hint.'))
                  .forEach((k) => localStorage.removeItem(k));
              } catch {
                /* не критично */
              }
              app.toast('Подсказки снова будут появляться');
            },
          },
          'Показать подсказки заново',
        ),
      ),
      h(
        'section',
        {},
        h('h3', {}, 'О программе'),
        h('div', { class: 'settings-row' }, h('span', {}, `HousePlan, версия ${APP_VERSION}`), h('button', { class: 'btn btn-small', onclick: () => openAbout(app) }, 'Что нового')),
      ),
    );
    openModal(app, { title: 'Настройки', content, actions: [{ label: 'Готово', primary: true }] });
  }
}
