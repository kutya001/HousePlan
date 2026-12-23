/**
 * Свои материалы: загрузить фото плитки, ламината, обоев, задать размер в метрах
 * и назначить на пол или стены комнаты.
 */
import { h, icon, clear } from './dom.js';
import { openModal } from './feedback.js';
import { uid } from '../core/ids.js';
import { getEntity } from '../model/project.js';
import { MAX_MATERIALS, removeMaterial } from '../model/ownMaterials.js';
import { getPhoto, putPhoto, readPhoto } from '../io/photoStore.js';

const WHAT = { floorPhoto: 'пол', wallPhoto: 'стены' };

function pickImage() {
  return new Promise((resolve) => {
    const input = h('input', { type: 'file', accept: 'image/*' });
    input.addEventListener('change', () => resolve(input.files?.[0] || null));
    input.click();
  });
}

/** Загрузить фото и добавить материал в проект. @returns {Promise<string|null>} id */
async function addMaterial(app, room = null, what = null) {
  if ((app.project.materials || []).length >= MAX_MATERIALS) {
    app.toast(`Материалов уже ${MAX_MATERIALS} — удалите ненужные`, 'warn');
    return null;
  }
  const file = await pickImage();
  if (!file) return null;
  try {
    const photo = await readPhoto(file);
    const id = uid('mat');
    await putPhoto(id, photo.url);
    const name = file.name.replace(/\.[^.]+$/, '').slice(0, 40) || 'Материал';
    app.store.commit((p) => {
      (p.materials ||= []).push({ id, name, w: 1, h: Math.round(Math.max(0.05, photo.ratio) * 100) / 100, color: photo.color });
      const r = room && getEntity(p, 'room', room);
      if (r && what) r[what] = id;
    });
    return id;
  } catch (err) {
    app.toast(err.message, 'warn');
    return null;
  }
}

/** @param roomId — комната, которой назначаем; без неё — просто список материалов */
export function openMaterials(app, roomId = null) {
  const body = h('div', { class: 'own-mats' });
  const room = () => roomId && getEntity(app.project, 'room', roomId);
  const edit = (id, fn) =>
    app.store.commit((p) => {
      const m = p.materials.find((x) => x.id === id);
      if (m) fn(m);
    });

  const card = (m) => {
    const img = h('div', { class: 'own-mat-img', style: `background-color:${m.color}` });
    getPhoto(m.id).then((url) => {
      if (url) img.style.backgroundImage = `url("${url}")`;
      else img.append(h('span', { class: 'small' }, 'Фото нет в этом браузере'));
    });
    const size = (key, label) =>
      h(
        'label',
        { class: 'own-mat-size' },
        label,
        h('input', {
          type: 'number',
          min: 0.05,
          max: 20,
          step: 0.05,
          value: m[key],
          onchange: (e) => {
            const v = Number(e.target.value);
            if (v >= 0.05 && v <= 20) edit(m.id, (x) => (x[key] = v));
            else e.target.value = m[key];
          },
        }),
        'м',
      );
    const r = room();
    return h(
      'div',
      { class: 'own-mat' },
      img,
      h('input', { type: 'text', class: 'input', value: m.name, maxlength: 60, 'aria-label': 'Название материала', onchange: (e) => edit(m.id, (x) => (x.name = e.target.value.trim() || 'Материал')) }),
      h('div', { class: 'own-mat-sizes' }, size('w', 'Ширина'), size('h', 'Высота')),
      h(
        'div',
        { class: 'panel-actions' },
        r
          ? Object.entries(WHAT).map(([k, label]) =>
              h(
                'button',
                {
                  class: `btn btn-small ${r[k] === m.id ? 'btn-primary' : ''}`,
                  'aria-pressed': String(r[k] === m.id),
                  onclick: () => {
                    app.store.commit((p) => {
                      const x = getEntity(p, 'room', roomId);
                      if (x[k] === m.id) delete x[k];
                      else x[k] = m.id;
                    });
                    render();
                  },
                },
                r[k] === m.id ? icon('check', 16) : null,
                `На ${label}`,
              ),
            )
          : null,
        h('button', { class: 'btn btn-small btn-danger-ghost', 'aria-label': `Удалить «${m.name}»`, onclick: () => (app.store.commit((p) => removeMaterial(p, m.id)), render()) }, icon('trash', 16)),
      ),
    );
  };

  const render = () => {
    clear(body);
    const list = app.project.materials || [];
    body.append(
      h(
        'p',
        { class: 'muted' },
        'Снимите плитку, ламинат или обои прямо сверху, без теней и перспективы. Ширина и высота — сколько метров на полу или стене занимает всё фото: одна плитка 60 × 60 см — это 0,6 × 0,6.',
      ),
      h('button', { class: 'btn btn-primary', onclick: async () => (await addMaterial(app, roomId, null)) && render() }, icon('image', 18), 'Загрузить фото'),
      list.length ? h('div', { class: 'own-mat-grid' }, list.map(card)) : h('p', { class: 'muted' }, 'Своих материалов пока нет.'),
    );
    if (!roomId && list.length) body.append(h('p', { class: 'muted small' }, 'Назначить материал: выберите комнату на плане → «Свойства» → «Своё фото: пол и стены».'));
  };
  render();
  const r = room();
  openModal(app, { title: r ? `Свои материалы: ${r.name || 'комната'}` : 'Свои материалы', content: body, wide: true, actions: [{ label: 'Готово', primary: true }] });
}
