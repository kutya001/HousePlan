/**
 * Базовый инструмент. Все обработчики необязательны.
 *
 * options — описание полей панели параметров инструмента (над холстом):
 *   [{ key, label, type: 'segmented'|'number'|'select'|'checkbox'|'button', options, min, max, step, unit, action }]
 *   main (у кнопки) — на телефоне стоит в первой строке, а не среди параметров; short — её короткая подпись
 * Значения хранятся в this.settings, панель вызывает onOptionChange(key, value).
 */
export class Tool {
  constructor(editor) {
    this.editor = editor;
    this.app = editor.app;
    this.id = 'tool';
    this.name = 'Инструмент';
    this.hint = '';
    this.cursor = 'default';
    this.settings = {};
    this.options = [];
    this.optionsLabel = 'Параметры'; // кнопка на телефоне, которая их раскрывает
  }

  get project() {
    return this.app.store.project;
  }

  get store() {
    return this.app.store;
  }

  get state() {
    return this.app.state;
  }

  get levelId() {
    return this.app.state.activeLevelId;
  }

  /** Пиксели экрана в метры. */
  px(n) {
    return this.editor.viewport.px(n);
  }

  render() {
    this.editor.requestRender();
  }

  setHint(text) {
    this.editor.setHint(text);
  }

  toast(text, kind) {
    this.app.toast?.(text, kind);
  }

  onOptionChange(key, value) {
    this.settings[key] = value;
    this.render();
  }

  activate() {}
  deactivate() {
    this.cancel();
  }
  cancel() {}
  pointerDown() {}
  pointerMove() {}
  pointerUp() {}
  doubleClick() {}
  contextClick() {
    this.cancel();
  }
  /** Долгое нажатие пальцем; по умолчанию — как правый клик. */
  longPress(e) {
    this.contextClick(e);
  }
  /** Текущее касание прервано (второй палец, системный жест) — без потери начатого. */
  pointerCancel() {
    this.cancel();
  }
  /** Палец сейчас ставит точку или тянет что-то: рядом с ним нужна лупа, а долгое нажатие — не меню. */
  get precise() {
    return false;
  }
  /** Точка плана, куда всё встанет с учётом привязок (перекрестие лупы); null — прямо под пальцем. */
  get aim() {
    return this.snap?.point || null;
  }
  /** Касание двумя пальцами: отменить последний шаг начатого рисования. true — отменять в проекте уже нечего. */
  undoStep() {
    return false;
  }
  /** Двойное касание пальцем; true — обработано, обычное касание не нужно. */
  doubleTap() {
    return false;
  }
  /**
   * Кнопки действий для панели параметров (например, «Готово», «Убрать точку»).
   * short — подпись покороче для телефона.
   */
  actions() {
    return [];
  }
  /** Главное о параметрах в двух словах — под названием инструмента на телефоне. */
  get summary() {
    return '';
  }
  /** Сообщить панели, что действия/параметры поменялись. */
  refreshOptions() {
    this.app.bus.emit('tool:options-refresh');
  }
  keyDown() {
    return false;
  }
  drawOverlay() {}
}
