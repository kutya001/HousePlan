/** Как закрывают шторки, меню и лотки: кнопка «назад» телефона и касание мимо. */

/** Открытые окна снизу вверх: что закрывать кнопкой «назад». */
const opened = [];

/**
 * Кнопка или жест «назад» на телефоне закрывает верхнее окно, а не уводит со страницы.
 * Очередь открытых окон ведёт сам браузер (CloseWatcher), историю адресов не трогаем;
 * где его нет (Safari — там и кнопки «назад» нет), ничего не происходит.
 * @returns {Function} снять слежение — вызвать, когда окно закрыли иначе
 */
export function onBack(app, close) {
  if (!app.state.compact) return () => {};
  const entry = { close };
  opened.push(entry);
  const drop = () => {
    const i = opened.indexOf(entry);
    if (i >= 0) opened.splice(i, 1);
  };
  let watcher = null;
  if (typeof CloseWatcher !== 'undefined') {
    watcher = new CloseWatcher();
    watcher.onclose = () => {
      drop();
      close();
    };
  }
  return () => {
    drop();
    watcher?.destroy();
  };
}

/** Закрыть верхнее окно, как это сделала бы кнопка «назад»; false — закрывать нечего. */
export function closeTop() {
  const top = opened.at(-1);
  top?.close();
  return !!top;
}

/**
 * Касание мимо закрывает окно — и только: мышь — сразу, палец — когда его отпустили, с погашенным
 * нажатием, иначе оно достанется кнопке или плану под затемнением.
 */
export function onTapAway(overlay, close) {
  overlay.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    if (e.pointerType !== 'touch') close();
  });
  overlay.addEventListener('touchend', (e) => {
    e.preventDefault();
    close();
  });
}
