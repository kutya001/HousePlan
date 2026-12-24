/** Как закрывают шторки, меню и лотки: кнопка «назад» телефона и касание мимо. */

/**
 * Кнопка или жест «назад» на телефоне закрывает верхнее окно, а не уводит со страницы.
 * Очередь открытых окон ведёт сам браузер (CloseWatcher), историю адресов не трогаем;
 * где его нет (Safari — там и кнопки «назад» нет), ничего не происходит.
 * @returns {Function} снять слежение — вызвать, когда окно закрыли иначе
 */
export function onBack(app, close) {
  if (!app.state.compact || typeof CloseWatcher === 'undefined') return () => {};
  const watcher = new CloseWatcher();
  watcher.onclose = close;
  return () => watcher.destroy();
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
