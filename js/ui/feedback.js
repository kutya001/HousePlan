/** Всплывающие уведомления и модальные окна. */
import { h, icon } from './dom.js';
import { onBack } from './dismiss.js';

/** Что занимает верх экрана телефона: шапка, параметры инструмента, подсказка, кнопки прогулки, шторка на весь экран. */
const TOP_BARS = ['#topbar', '#tool-options', '#hint-pill', '.walk-top', '.sheet-full .sheet-head'];

/** Телефон и планшет: уведомления — сверху, под всем, что там уже есть; внизу под пальцем кнопки. */
function placeToasts(root) {
  const bottoms = TOP_BARS.map((q) => document.querySelector(q)?.getBoundingClientRect())
    .filter((r) => r?.height && r.top < window.innerHeight * 0.35)
    .map((r) => r.bottom);
  root.style.setProperty('--toasts-top', `${Math.round(Math.max(0, ...bottoms)) + 8}px`);
}

export function createToaster(root) {
  /**
   * @param text
   * @param kind 'info' | 'warn'
   * @param opts { action: { label, onClick }, duration }
   */
  return (text, kind = 'info', opts = {}) => {
    const el = h('div', { class: `toast toast-${kind} ${opts.action ? 'toast-action' : ''}`, role: 'status' }, h('span', {}, text));
    let timer;
    const hide = () => {
      clearTimeout(timer);
      el.classList.remove('show');
      setTimeout(() => el.remove(), 250);
    };
    if (opts.action) {
      el.append(
        h(
          'button',
          {
            type: 'button',
            onclick: () => {
              hide();
              opts.action.onClick();
            },
          },
          opts.action.label,
        ),
      );
    }
    root.append(el);
    while (root.children.length > 3) root.firstChild.remove();
    requestAnimationFrame(() => {
      placeToasts(root);
      el.classList.add('show');
    });
    setTimeout(() => placeToasts(root), 160); // полоса инструмента и подсказка могли появиться следом
    timer = setTimeout(hide, opts.duration ?? (opts.action ? 5200 : kind === 'warn' ? 3800 : 2600));
  };
}

/**
 * Модальное окно.
 * @param app — для флага modalOpen (горячие клавиши отключаются)
 * @returns {{ close: Function, body: HTMLElement }}
 */
export function openModal(app, { title, content, actions = [], wide = false, onClose, keep }) {
  const root = document.getElementById('modal-root');
  const prevFocus = document.activeElement;
  const body = h('div', { class: 'modal-body' });
  if (content) body.append(content);
  const close = () => {
    overlay.remove();
    app.modalOpen = false;
    forget();
    document.removeEventListener('keydown', onKey, true);
    prevFocus?.focus?.();
    onClose?.();
  };
  const footer = actions.length
    ? h(
        'div',
        { class: 'modal-actions' },
        actions.map((a) =>
          h(
            'button',
            {
              class: `btn ${a.primary ? 'btn-primary' : a.danger ? 'btn-danger' : 'btn-ghost'}`,
              onclick: () => {
                if (a.onClick?.() !== false) close();
              },
            },
            a.label,
          ),
        ),
      )
    : null;
  const dialog = h(
    'div',
    { class: `modal ${wide ? 'modal-wide' : ''}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
    h('div', { class: 'modal-head' }, h('h2', {}, title), h('button', { class: 'icon-btn', 'aria-label': 'Закрыть', onclick: close }, icon('close'))),
    body,
    footer,
  );
  const overlay = h('div', { class: 'modal-overlay', onmousedown: (e) => e.target === overlay && !keep?.() && close() }, dialog);
  const onKey = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault(); // иначе браузер этим же Escape закроет и шторку под окном
      e.stopPropagation();
      close();
    } else if (e.key === 'Tab') {
      // Tab ходит по окну и не уходит на кнопки под ним: Enter нажал бы невидимую
      const all = [...dialog.querySelectorAll('button, input, select, textarea, a[href], [tabindex="0"]')].filter((el) => !el.disabled && el.offsetParent);
      const [first, last] = [all[0], all.at(-1)];
      const at = document.activeElement;
      if (!first || (dialog.contains(at) && at !== (e.shiftKey ? first : last))) return;
      e.preventDefault();
      (e.shiftKey ? last : first).focus();
    }
  };
  document.addEventListener('keydown', onKey, true);
  root.append(overlay);
  app.modalOpen = true;
  const forget = onBack(app, close);
  // окно само выбрало, где курсор (строка поиска), — не отбираем
  requestAnimationFrame(() => body.contains(document.activeElement) || (dialog.querySelector('[autofocus], .btn-primary, input, button') || dialog).focus());
  return { close, body };
}

export function confirmDialog(app, message, okLabel = 'Да') {
  return new Promise((resolve) => {
    let result = false;
    openModal(app, {
      title: 'Подтверждение',
      content: h('p', { class: 'modal-text' }, message),
      actions: [
        { label: 'Отмена', onClick: () => (result = false) },
        { label: okLabel, primary: true, onClick: () => (result = true) },
      ],
      onClose: () => resolve(result),
    });
  });
}
