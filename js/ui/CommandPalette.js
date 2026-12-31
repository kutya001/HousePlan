/**
 * Палитра команд (Ctrl+K): быстрый поиск инструментов, действий, мебели и пресетов.
 */
import { openCornersDialog, openFloorsDialog, shapeWith } from './MassingDialogs.js';
import { openShare } from './ShareDialog.js';
import { openMaterials } from './MaterialsDialog.js';
import { ARRANGE } from '../model/arrange.js';
import { openAbout } from './AboutDialog.js';
import { APP_VERSION } from '../version.js';
import { LAYERS, MEP_VIEWS } from '../model/layers.js';
import { h, icon, clear } from './dom.js';
import { openModal } from './feedback.js';
import { TOOL_META } from './Toolbar.js';
import { CATALOG } from '../model/catalog.js';
import { HOUSE_PRESETS } from '../model/presets.js';
import { SITE_LEVEL } from '../model/project.js';

export class CommandPalette {
  constructor(app) {
    this.app = app;
  }

  _commands() {
    const app = this.app;
    const c = app.commands;
    const list = [];
    for (const [id, m] of Object.entries(TOOL_META)) {
      list.push({ label: m.label, hint: m.desc, icon: m.icon, group: `Инструмент · ${m.key}`, run: () => app.editor.setTool(id) });
    }
    const cmd = (label, ic, run, group = 'Действие') => list.push({ label, icon: ic, group, run });
    cmd('Отменить', 'undo', () => c.undo(), 'Ctrl+Z');
    cmd('Повторить', 'redo', () => c.redo(), 'Ctrl+Shift+Z');
    cmd('Добавить этаж (копировать наружные стены)', 'layers', () => c.addLevel('exterior'));
    cmd('Добавить пустой этаж', 'layers', () => c.addLevel('empty'));
    cmd('Добавить мансарду (стены под скатами крыши)', 'roof', () => c.addAttic());
    cmd('Добавить цокольный этаж', 'layers', () => c.addBasement(true));
    cmd('Добавить подвал', 'layers', () => c.addBasement(false));
    cmd('Найти все комнаты на этаже', 'room', () => c.autoRooms());
    cmd('Крыша по контуру верхнего этажа', 'roof', () => c.autoRoof());
    cmd('Сетка колонн и балок на этаже', 'grid', () => openGridDialog(app), 'Каркас');
    cmd('Форма этажей: уступы, нависание, поворот, пирамида, наклонные стены', 'layers', () => openFloorsDialog(app), 'Каркас');
    cmd('Скруглить или срезать углы здания', 'arch', () => openCornersDialog(app), 'Каркас');
    cmd('Пристроить крыло', 'plus', () => shapeWith(app, 'add'), 'Каркас');
    cmd('Вырезать часть здания или внутренний двор', 'cut', () => shapeWith(app, 'cut'), 'Каркас');
    cmd('Стеклянный фасад: этот этаж', 'window', () => c.glassFacade(false), 'Каркас');
    cmd('Стеклянный фасад: весь дом', 'window', () => c.glassFacade(true), 'Каркас');
    cmd(`${app.state.settings.bearing ? 'Не выделять' : 'Показать'} несущие стены на плане`, 'wall', () => app.state.setSetting('bearing', !app.state.settings.bearing), 'Каркас');
    const sel = app.state.selection;
    if (sel.length === 1 && sel[0].kind === 'wall') cmd('Сделать стену дугой', 'arch', () => openArcDialog(app, sel[0].id), 'Каркас');
    cmd('Выделить всё на этаже', 'select', () => c.selectAll(), 'Ctrl+A');
    cmd('Показать весь дом', 'fit', () => app.editor.fitToContent(), 'Home');
    cmd('Показать весь участок', 'fit', () => app.editor.fitToContent({ includeSite: true }));
    cmd('Готовые дома: библиотека проектов', 'presets', () => app.ui.presets.open('library'), 'Файл');
    cmd('Город: настоящий район Бишкека на карте и в 3D', 'city', () => app.openCity(), 'Файл');
    cmd('Вид: план', 'plan', () => app.setViewMode('plan'), 'Вид · 1');
    cmd('Вид: план и 3D', 'split', () => app.setViewMode('split'), 'Вид · 2');
    cmd('Вид: 3D', 'cube', () => app.setViewMode('3d'), 'Вид · 3');
    cmd('Панель справа: скрыть или показать', 'panel', () => app.ui.side.toggle(), 'Вид · Ctrl+\\');
    cmd('Размеры панелей — как было', 'panel', () => app.layout?.reset(), 'Вид');
    cmd('Прогулка манекеном 170 см', 'person', () => app.walk(), '3D');
    cmd('Прогулка: появляться у входа на участке', 'home', () => app.state.setSetting('walkSpawn', 'entrance'), '3D');
    cmd('Прогулка: появляться в доме, на активном этаже', 'room', () => app.state.setSetting('walkSpawn', 'inside'), '3D');
    cmd('Проверить проект: пересечения, предметы в стенах, двери', 'shield', () => app.checks.open(), 'Проверка');
    cmd('Исправить ошибки автоматически', 'wand', () => app.checks.fixAll(), 'Проверка');
    for (const [id, v] of Object.entries(MEP_VIEWS)) cmd(`Просмотр сетей: ${v.name.toLowerCase()}`, v.icon, () => app.ui.mep.set(id), 'Сети');
    if (app.ui.mep.view) cmd('Просмотр сетей: обычный вид', 'close', () => app.ui.mep.set(''), 'Сети');
    cmd('Поставить мебель прямо в 3D', 'sofa', () => app.furnish3D(), '3D');
    for (const [k, l, ic] of LAYERS) {
      const on = app.state.settings[`layer_${k}`] !== false;
      cmd(`${on ? 'Скрыть' : 'Показать'} слой: ${l}`, ic, () => app.state.setSetting(`layer_${k}`, !on), 'Слои');
    }
    cmd('Тёмная тема', 'moon', () => app.state.setSetting('theme', 'dark'), 'Оформление');
    cmd('Светлая тема', 'sun', () => app.state.setSetting('theme', 'light'), 'Оформление');
    cmd('Настройки', 'settings', () => app.ui.settings.open(), 'Приложение');
    cmd('Своя 3D-модель (.glb): загрузить и поставить', 'cube', () => app.file.importModel(), 'Каталог');
    cmd('Сохранить проект в файл', 'save', () => app.file.save(), 'Ctrl+S');
    cmd('ИИ-помощник: построить или изменить дом словами', 'spark', () => app.ui.side.ai.focus(), 'ИИ');
    cmd('ИИ: запрос по выделенному или по активному этажу (менять только его)', 'scope', () => app.ui.side.ai.ask(app.ui.side.ai.currentTarget()), 'ИИ');
    cmd('ИИ: запрос по участку', 'site', () => app.ui.side.ai.ask({ levelId: SITE_LEVEL }), 'ИИ');
    cmd('ИИ: ключ API и модель Claude', 'key', () => app.ui.side.ai.settings(), 'ИИ');
    cmd('ИИ: новый разговор', 'plus', () => app.ui.side.ai.newChat(), 'ИИ');
    cmd('Промпт для другой нейросети (скопировать в чат)', 'chat', () => app.ui.exchange.open('ai'), 'Файл');
    cmd('Импорт проекта: ответ ИИ или JSON', 'swap', () => app.ui.exchange.open('import'), 'Файл');
    cmd('Экспорт проекта в JSON', 'download', () => app.ui.exchange.open('export'), 'Файл');
    cmd('Ссылка на дом: отправить проект', 'send', () => openShare(app), 'Файл');
    cmd('Свои материалы: фото плитки, ламината, обоев', 'image', () => openMaterials(app), 'Файл');
    cmd('Рулетка в 3D', 'ruler', async () => { if (app.state.viewMode === 'plan') await app.setViewMode('3d'); (await app.ensure3D())?.ruler.toggle(true); }, '3D');
    if (app.state.selection.filter((s) => s.kind === 'item').length > 1) for (const [m, l] of Object.entries(ARRANGE)) cmd(`Выровнять: ${l.toLowerCase()}`, `al-${m}`, () => c.arrange(m), 'Предметы');
    cmd('Открыть файл проекта', 'open', () => app.file.open(), 'Ctrl+O');
    cmd('Новый проект', 'plus', () => c.newProject(), 'Файл');
    cmd('Смета и спецификации: объёмы, цены, Excel', 'calc', () => app.ui.estimate.open(), 'Файл');
    cmd('Варианты проекта: сохранить, открыть, сравнить', 'copyv', () => app.ui.variants.open(), 'Файл');
    cmd('Сохранить текущий проект как вариант', 'save', () => app.ui.variants.saveCurrent(), 'Варианты');
    cmd('Чертежи: планы, фасады, разрез — печать и PDF', 'print', () => app.ui.drawings.open(), 'Файл');
    cmd('Экспликация помещений', 'room', () => app.ui.estimate.open('rooms'), 'Смета');
    cmd('Ведомость окон и дверей', 'door', () => app.ui.estimate.open('ops'), 'Смета');
    cmd('Картинка плана (PNG)', 'image', () => app.file.exportPlanPNG(), 'Файл');
    cmd('Картинка 3D (PNG)', 'image', () => app.file.export3DPNG(), 'Файл');
    cmd('3D-модель дома (glTF, .glb)', 'cube', () => app.file.export3DModel('glb'), 'Файл');
    cmd('3D-модель дома (OBJ)', 'cube', () => app.file.export3DModel('obj'), 'Файл');
    cmd(`О программе: версия ${APP_VERSION}, что нового`, 'help', () => openAbout(app)),
    cmd('Справка и горячие клавиши', 'help', () => app.ui.help.open(), 'F1');
    for (const l of app.project.levels) cmd(`Перейти: ${l.name}`, 'layers', () => app.state.setLevel(l.id), 'Этаж');
    for (const p of HOUSE_PRESETS) cmd(`Пресет: ${p.name}`, 'presets', () => c.applyHousePreset(p.id, {}), 'Пресет');
    for (const it of CATALOG.filter((c) => !c.hidden)) {
      list.push({
        label: `Поставить: ${it.name}`,
        icon: it.outdoor ? 'tree' : 'sofa',
        group: 'Каталог',
        run: () => app.editor.setTool('item', { type: it.type }),
      });
    }
    return list;
  }

  open() {
    const all = this._commands();
    let filtered = all;
    let active = 0;
    let modal;
    const input = h('input', { type: 'search', class: 'palette-input', placeholder: 'Что сделать? Например: окно, этаж, диван…', 'aria-label': 'Поиск команды', autofocus: true });
    const list = h('ul', { class: 'palette-list', role: 'listbox' });

    const run = (item) => {
      modal.close();
      setTimeout(() => item.run(), 0);
    };
    const render = () => {
      clear(list);
      if (!filtered.length) {
        list.append(h('li', { class: 'palette-empty' }, 'Ничего не найдено'));
        return;
      }
      filtered.slice(0, 60).forEach((it, i) => {
        const li = h(
          'li',
          {
            class: `palette-item ${i === active ? 'active' : ''}`,
            role: 'option',
            'aria-selected': String(i === active),
            onclick: () => run(it),
            onmousemove: () => {
              if (active !== i) {
                active = i;
                render();
              }
            },
          },
          icon(it.icon || 'dots', 18),
          h('span', {}, it.label),
          h('span', { class: 'palette-group' }, it.group || ''),
        );
        list.append(li);
      });
      list.children[active]?.scrollIntoView({ block: 'nearest' });
    };
    input.addEventListener('input', () => {
      const words = input.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
      filtered = words.length ? all.filter((it) => words.every((w) => `${it.label} ${it.group || ''} ${it.hint || ''}`.toLowerCase().includes(w))) : all;
      active = 0;
      render();
    });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        active = Math.min(filtered.length - 1, active + 1);
        render();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        active = Math.max(0, active - 1);
        render();
      } else if (e.key === 'Enter' && filtered[active]) {
        e.preventDefault();
        run(filtered[active]);
      }
    });
    render();
    modal = openModal(this.app, { title: 'Поиск команд', content: h('div', { class: 'palette' }, input, list) });
    setTimeout(() => input.focus(), 30);
  }
}
