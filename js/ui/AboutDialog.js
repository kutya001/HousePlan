/** «О программе»: номер версии и что в ней изменилось. */
import { h } from './dom.js';
import { openModal } from './feedback.js';
import { APP_VERSION, CHANGELOG } from '../version.js';

const fmtDate = (iso) => iso.split('-').reverse().join('.');

export function openAbout(app) {
  openModal(app, {
    title: `HousePlan · версия ${APP_VERSION}`,
    content: h(
      'div',
      { class: 'about' },
      CHANGELOG.map((v) =>
        h('section', {}, h('h3', {}, `${v.version} — ${v.title}`), h('p', { class: 'muted small' }, fmtDate(v.date)), h('ul', {}, v.changes.map((c) => h('li', {}, c)))),
      ),
    ),
    actions: [{ label: 'Закрыть', primary: true }],
  });
}
