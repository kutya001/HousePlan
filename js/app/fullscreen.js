/**
 * Телефон и планшет: приложение занимает весь экран, без строк браузера и системы.
 *  Установленное на главный экран открывается так сразу (manifest.webmanifest, display: fullscreen).
 *  Во вкладке браузер разрешает полный экран только в ответ на касание — берём его с первого же
 *  касания и возвращаем так же, если его сбросили (свернули браузер, выбирали файл).
 *  Safari на iPhone полного экрана сайтам не даёт — там ничего не происходит.
 */
import { TYPING } from '../ui/dom.js';
import { closeTop } from '../ui/dismiss.js';

/** Сколько ждать, чтобы отличить «назад» от ухода со страницы, мс. */
const SETTLE = 150;
/** Полный экран, сброшенный раньше чем через столько после возвращения на страницу, — не «назад», мс. */
const RETURNED = 1000;

export function setupFullscreen(app) {
  const { state, bus } = app;
  const launched = window.matchMedia('(display-mode: fullscreen)');
  const onTouch = () => state.coarse && state.compact;
  let leaving = false; // выходим сами
  let turned = -Infinity; // когда страницу последний раз сворачивали или возвращали

  const fs = {
    /** Уже на весь экран: по касанию или потому, что так открылось установленное приложение. */
    get on() {
      return !!document.fullscreenElement || launched.matches;
    },
    /** Можно ли включать и выключать: установленное приложение на весь экран всегда. */
    get canToggle() {
      return !!document.fullscreenEnabled && (!!document.fullscreenElement || !launched.matches);
    },
    /** Что выбрал человек: на телефоне — настройка, на компьютере — как сейчас. */
    get wanted() {
      return onTouch() ? state.settings.fullscreen : fs.on;
    },
    set(on) {
      if (onTouch()) state.setSetting('fullscreen', on); // дальше — settings:changed
      else apply(on);
    },
  };

  async function enter() {
    if (fs.on || !document.fullscreenEnabled || navigator.userActivation?.isActive === false) return fs.on;
    try {
      await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    } catch {
      /* не разрешил — попробуем при следующем касании */
    }
    return fs.on;
  }

  async function apply(on) {
    if (on) {
      if (!(await enter())) app.toast('Браузер не разрешил полный экран', 'warn');
    } else if (document.fullscreenElement) {
      leaving = true;
      await document.exitFullscreen().catch(() => (leaving = false));
    }
  }

  bus.on('settings:changed', ({ key, value }) => key === 'fullscreen' && onTouch() && apply(value));

  document.addEventListener(
    'touchend',
    (e) => {
      // не посреди жеста двумя пальцами и не когда открывается клавиатура
      if (e.touches.length || !onTouch() || !state.settings.fullscreen || fs.on) return;
      if (e.target.closest?.(TYPING) || document.activeElement?.matches(TYPING)) return;
      enter();
    },
    { capture: true, passive: true },
  );

  document.addEventListener('visibilitychange', () => (turned = performance.now()));
  document.addEventListener('fullscreenchange', () => {
    bus.emit('fullscreen:changed', { on: fs.on });
    if (document.fullscreenElement) return;
    if (leaving || !onTouch()) {
      leaving = false;
      return;
    }
    // «Назад» браузер тратит на выход из полного экрана. Открыто окно — человек закрывал его:
    // закрываем сами и, если браузер позволит, остаёмся на весь экран
    setTimeout(() => {
      if (document.visibilityState !== 'visible' || performance.now() - turned < RETURNED) return;
      if (closeTop()) enter();
    }, SETTLE);
  });
  return fs;
}
