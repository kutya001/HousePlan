/** «Ссылка на дом»: весь проект внутри адреса — открыть на телефоне, показать семье или строителям. */
import { h, icon } from './dom.js';
import { openModal } from './feedback.js';
import { projectToHash, projectFromHash, isShareHash, shareLosses } from '../io/shareLink.js';

/** Telegram режет сообщения длиннее 4096 знаков — ссылка в них сломается. */
const MESSENGER_LIMIT = 4000;

export async function openShare(app) {
  let url;
  try {
    url = `${location.origin}${location.pathname}${await projectToHash(app.project)}`;
  } catch (err) {
    app.toast(err.message, 'warn');
    return;
  }
  const field = h('textarea', { class: 'input share-url', readonly: true, rows: 4, 'aria-label': 'Ссылка на дом', onfocus: (e) => e.target.select() });
  field.value = url;
  const losses = shareLosses(app.project);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      field.focus();
      field.select();
      if (!document.execCommand('copy')) return app.toast('Не получилось скопировать — выделите ссылку и скопируйте вручную', 'warn');
    }
    app.toast('Ссылка скопирована');
  };
  const content = h(
    'div',
    { class: 'share' },
    h('p', {}, 'Кто откроет ссылку, увидит ваш дом у себя и сможет его менять. Ваш проект при этом не изменится: это копия на сейчас.'),
    field,
    h(
      'div',
      { class: 'panel-actions' },
      h('button', { class: 'btn btn-primary', onclick: copy }, icon('copy', 18), 'Скопировать ссылку'),
      navigator.share ? h('button', { class: 'btn', onclick: () => navigator.share({ title: app.project.name, url }).catch(() => {}) }, icon('send', 18), 'Отправить…') : null,
    ),
    h('p', { class: 'muted small' }, `Длина: ${url.length.toLocaleString('ru-RU')} знаков.`),
    url.length > MESSENGER_LIMIT
      ? h('p', { class: 'share-warn' }, icon('warn', 18), 'Ссылка длинная: Telegram обрежет её в сообщении. Отправьте её почтой или WhatsApp, а в Telegram — файл проекта («Файл» → «Сохранить в файл»).')
      : null,
    losses.length ? h('p', { class: 'share-warn' }, icon('warn', 18), `В ссылку не входят ${losses.join(' и ')}: чтобы передать их, отправьте файл проекта.`) : null,
  );
  openModal(app, { title: 'Ссылка на дом', content, actions: [{ label: 'Закрыть' }] });
}

/** Приложение открыли по ссылке с домом. Свой проект не теряется: он уходит в «Варианты». */
export async function openFromLink(app) {
  if (!isShareHash(location.hash)) return;
  const hash = location.hash;
  // убираем дом из адреса: иначе обновление страницы вернёт его поверх правок
  history.replaceState(null, '', location.pathname + location.search);
  let project;
  try {
    project = await projectFromHash(hash);
  } catch (err) {
    app.toast(err.message, 'warn');
    return;
  }
  const mine = app.project;
  if (mine.walls.length) {
    const v = await app.ui.variants.saveCurrent(`${mine.name} — до открытия ссылки`);
    if (!v && !(await app.confirm('Сохранить ваш текущий проект в «Варианты» не получилось. Открыть дом по ссылке вместо него?', 'Открыть'))) return;
  }
  app.commands.loadProject(project);
  app.toast(mine.walls.length ? `Открыт дом «${project.name}». Ваш прежний проект — в «Файл» → «Варианты»` : `Открыт дом «${project.name}»`);
}
