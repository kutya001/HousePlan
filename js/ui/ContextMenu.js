/**
 * Всплывающее меню: контекстное (ПКМ / долгое нажатие), меню шапки, выбор этажа.
 * На телефоне показывается шторкой снизу — крупные пункты под большой палец. Шторка — по высоте
 * содержимого, длинный список прокручивается внутри; закрывают её касание мимо, «назад»
 * и смахивание вниз.
 *
 * items: [{ label, icon, kbd, onClick, danger, disabled, active, toggle } | { separator: true }
 *         | { heading: 'Проект' } | { tiles: [{ label, icon, onClick }] }]
 * toggle — пункт-переключатель: меню остаётся открытым, галочка меняется на месте
 * tiles — крупные плитки со значком и подписью для частого
 */
import { h, icon } from './dom.js';
import { onBack, onTapAway } from './dismiss.js';

let current = null;

export function closeMenu() {
  current?.close();
}

/** Насколько смахнуть шторку, чтобы она закрылась, px: медленно или быстрым движением (px/мс). */
const SWIPE = { far: 90, flick: 24, speed: 0.45 };

/** Смахивание вниз: за ручку и заголовок — всегда, за список — пока он прокручен к началу. */
function bindSwipe(menu, list, close) {
  let from = null; // { y, t } — где и когда коснулись
  let dy = 0;
  menu.addEventListener(
    'touchstart',
    (e) => {
      const scrolled = list.contains(e.target) && list.scrollTop > 0;
      from = e.touches.length === 1 && !scrolled ? { y: e.touches[0].clientY, t: e.timeStamp } : null;
      dy = 0;
    },
    { passive: true },
  );
  menu.addEventListener(
    'touchmove',
    (e) => {
      if (!from) return;
      dy = e.touches[0].clientY - from.y;
      if (dy < 0 && list.contains(e.target)) from = null; // палец вверх — обычная прокрутка списка
      else if (e.cancelable) e.preventDefault();
      menu.style.transition = 'none'; // за пальцем — без запаздывания
      menu.style.transform = from && dy > 0 ? `translateY(${dy}px)` : '';
    },
    { passive: false },
  );
  const end = (e) => {
    if (!from) return;
    const fast = dy > SWIPE.flick && dy / Math.max(1, e.timeStamp - from.t) > SWIPE.speed;
    from = null;
    menu.style.transition = '';
    const away = e.type === 'touchend' && (dy > SWIPE.far || fast);
    menu.style.transform = away ? 'translateY(100%)' : '';
    if (away) setTimeout(close, 160);
  };
  menu.addEventListener('touchend', end);
  menu.addEventListener('touchcancel', end);
}

/**
 * @param app
 * @param opts { x, y } — точка (клиентские координаты) или anchor — элемент;
 *             title или header (свой элемент заголовка), items, sheet (шторкой), align: 'left' | 'right'
 */
export function openMenu(app, opts) {
  closeMenu();
  const root = document.getElementById('popover-root');
  const prevFocus = document.activeElement;
  const sheet = !!opts.sheet;
  const overlay = h('div', { class: `ctx-overlay ${sheet ? 'ctx-dim' : ''}` });
  const menu = h('div', { class: `ctx-menu ${sheet ? 'ctx-sheet' : ''}`, role: 'menu', 'aria-label': opts.title || 'Меню' });
  const list = sheet ? h('div', { class: 'ctx-scroll' }) : menu;
  if (sheet) menu.append(h('div', { class: 'ctx-grip', 'aria-hidden': 'true' }));
  if (opts.header || opts.title) menu.append(opts.header || h('div', { class: 'ctx-title' }, opts.title));
  if (sheet) menu.append(list);
  const buttons = [];
  // Палец, отпущенный после долгого нажатия, не должен «нажать» пункт, оказавшийся под ним:
  // пункт срабатывает, только если нажатие началось уже на меню (или с клавиатуры — detail 0).
  // Задержки по времени нет: быстрый клик мышью сразу после открытия проходит.
  let armed = false;
  menu.addEventListener('pointerdown', () => (armed = true), true);
  const stray = (e) => !armed && e?.detail !== 0;
  const button = (it, cls, content) => {
    const b = h(
      'button',
      {
        class: `${cls} ${it.danger ? 'danger' : ''} ${it.active ? 'active' : ''} ${it.toggle ? 'ctx-toggle' : ''}`,
        role: it.toggle ? 'menuitemcheckbox' : 'menuitem',
        'aria-checked': it.toggle ? String(!!it.active) : null,
        disabled: it.disabled,
        onclick: (e) => {
          if (stray(e)) return;
          if (it.toggle) {
            const on = !b.classList.contains('active');
            b.classList.toggle('active', on);
            b.setAttribute('aria-checked', String(on));
            it.onClick?.(on);
            return;
          }
          close();
          it.onClick?.();
        },
      },
      content,
    );
    buttons.push(b);
    return b;
  };
  const row = (it) =>
    button(it, 'ctx-item', [
      it.icon ? icon(it.icon, 18) : h('span', { class: 'icon', style: { width: '18px' } }),
      h('span', {}, it.label),
      it.kbd ? h('kbd', {}, it.kbd) : null,
      it.active || it.toggle ? h('span', { class: 'ctx-check' }, icon('check', 16)) : null,
    ]);
  const tile = (it) => button(it, 'ctx-tile', [icon(it.icon, 24), h('span', {}, it.label)]);
  for (const it of opts.items.filter(Boolean)) {
    if (it.separator) list.append(h('div', { class: 'ctx-sep', role: 'separator' }));
    else if (it.heading) list.append(h('div', { class: 'ctx-heading', role: 'presentation' }, it.heading));
    else if (it.tiles) list.append(h('div', { class: 'ctx-tiles', role: 'group' }, it.tiles.filter(Boolean).map(tile)));
    else list.append(row(it));
  }

  const onKey = (e) => {
    const idx = buttons.indexOf(document.activeElement);
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close();
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      e.stopPropagation();
      const enabled = buttons.filter((b) => !b.disabled);
      const i = enabled.indexOf(document.activeElement);
      const next = e.key === 'ArrowDown' ? (i + 1) % enabled.length : (i - 1 + enabled.length) % enabled.length;
      enabled[next]?.focus();
    } else if (e.key === 'Tab') {
      e.preventDefault();
      buttons[(idx + 1) % buttons.length]?.focus();
    }
  };

  let forget = () => {};
  function close() {
    if (!overlay.isConnected) return;
    // поле в заголовке (название проекта) сохраняет введённое, только когда теряет фокус
    if (menu.querySelector('input:focus')) document.activeElement.blur();
    overlay.remove();
    menu.remove();
    forget();
    document.removeEventListener('keydown', onKey, true);
    window.removeEventListener('resize', onResize);
    app.modalOpen = false;
    if (current?.menu === menu) current = null;
    if (prevFocus && document.contains(prevFocus)) prevFocus.focus?.({ preventScroll: true });
    opts.onClose?.();
  }

  // шторку закрывает поворот экрана, а не клавиатура: та меняет только высоту
  const width = window.innerWidth;
  const onResize = () => (!sheet || window.innerWidth !== width) && close();

  onTapAway(overlay, close);
  overlay.addEventListener('contextmenu', (e) => e.preventDefault());
  root.append(overlay, menu);
  app.modalOpen = true;
  forget = onBack(app, close);
  if (sheet) bindSwipe(menu, list, close);

  if (!sheet) {
    const r = menu.getBoundingClientRect();
    let x;
    let y;
    if (opts.anchor) {
      const a = opts.anchor.getBoundingClientRect();
      x = opts.align === 'right' ? a.right - r.width : a.left;
      y = a.bottom + 6;
      if (y + r.height > window.innerHeight - 8) y = a.top - r.height - 6;
    } else {
      x = opts.x;
      y = opts.y;
      if (x + r.width > window.innerWidth - 8) x = x - r.width;
      if (y + r.height > window.innerHeight - 8) y = Math.max(8, y - r.height);
    }
    menu.style.left = `${Math.max(8, Math.min(window.innerWidth - r.width - 8, x))}px`;
    menu.style.top = `${Math.max(8, y)}px`;
  }
  document.addEventListener('keydown', onKey, true);
  window.addEventListener('resize', onResize);
  requestAnimationFrame(() => (buttons.find((b) => !b.disabled) || menu).focus({ preventScroll: true }));
  current = { close, menu };
  return close;
}
