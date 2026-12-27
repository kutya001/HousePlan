/** Диалог пресетов: готовые дома и коробки, размеры участка. */
import { h, icon } from './dom.js';
import { openModal } from './feedback.js';
import { HOUSE_PRESETS, SITE_PRESETS, buildHousePreset } from '../model/presets.js';
import { drawPlanPreview } from './planPreview.js';

export class PresetsDialog {
  constructor(app) {
    this.app = app;
  }

  open(tab = 'houses') {
    const app = this.app;
    let modal;
    const housesPane = h('div', { class: 'preset-grid' });
    const tallPane = h('div', { class: 'preset-grid' });
    for (const p of HOUSE_PRESETS) {
      const canvas = h('canvas', { class: 'preset-thumb', 'aria-hidden': 'true' });
      const values = {};
      const params = (p.params || []).map((prm) => {
        values[prm.key] = prm.value;
        return h(
          'label',
          { class: 'preset-param' },
          h('span', {}, prm.label),
          h('input', {
            type: 'number',
            value: prm.value,
            min: prm.min,
            max: prm.max,
            step: prm.step,
            oninput: (e) => {
              const v = parseFloat(e.target.value);
              if (Number.isFinite(v)) {
                values[prm.key] = Math.min(prm.max, Math.max(prm.min, v));
                drawPlanPreview(canvas, buildHousePreset(p.id, values));
              }
            },
          }),
        );
      });
      const card = h(
        'article',
        { class: 'preset-card' },
        canvas,
        h('div', { class: 'preset-info' }, h('h3', {}, p.name), h('p', {}, p.description), params.length ? h('div', { class: 'preset-params' }, params) : null),
        h(
          'button',
          {
            class: 'btn btn-primary btn-block',
            onclick: async () => {
              modal.close();
              await app.commands.applyHousePreset(p.id, values);
            },
          },
          'Создать',
        ),
      );
      (p.group === 'tall' ? tallPane : housesPane).append(card);
      requestAnimationFrame(() => drawPlanPreview(canvas, buildHousePreset(p.id, values)));
    }

    const sitePane = h(
      'div',
      { class: 'site-presets' },
      h('p', { class: 'muted' }, 'Участок встанет по центру дома. Форму можно потом поправить инструментом «Участок» или ручками по углам.'),
      h(
        'div',
        { class: 'site-grid' },
        SITE_PRESETS.map((s) =>
          h(
            'button',
            {
              class: 'site-card',
              onclick: () => {
                modal.close();
                app.editor.tools.site.applyPreset(s);
              },
            },
            h('span', { class: 'site-name' }, s.name),
            h('span', { class: 'site-dims' }, `${s.w} × ${s.d} м`),
          ),
        ),
      ),
    );

    // готовые дома из папки houses/ — грузятся при первом открытии вкладки
    const libraryPane = h('div', { class: 'preset-grid', dataset: { library: '' } }, h('p', { class: 'muted' }, 'Загружаю готовые дома…'));
    let libraryLoaded = false;
    const loadLibrary = async () => {
      if (libraryLoaded) return;
      libraryLoaded = true;
      try {
        const { loadHouseIndex, loadLibraryHouse } = await import('../io/houseLibrary.js');
        const list = await loadHouseIndex();
        libraryPane.replaceChildren();
        for (const entry of list) {
          const canvas = h('canvas', { class: 'preset-thumb', 'aria-hidden': 'true' });
          libraryPane.append(
            h(
              'article',
              { class: 'preset-card', dataset: { house: entry.id } },
              canvas,
              h('div', { class: 'preset-info' }, h('h3', {}, entry.name), h('p', {}, entry.description || '')),
              h(
                'button',
                {
                  class: 'btn btn-primary btn-block',
                  onclick: async () => {
                    modal.close();
                    await app.commands.applyLibraryHouse(entry);
                  },
                },
                'Создать',
              ),
            ),
          );
          loadLibraryHouse(entry)
            .then((p) => drawPlanPreview(canvas, p))
            .catch(() => {});
        }
        if (!list.length) libraryPane.replaceChildren(h('p', { class: 'muted' }, 'В папке houses пока нет домов.'));
      } catch (err) {
        libraryLoaded = false;
        libraryPane.replaceChildren(h('p', { class: 'muted' }, `Готовые дома не загрузились: ${err.message}. Нужен интернет или открытие через сервер.`));
      }
    };

    const tabs = h('div', { class: 'seg modal-tabs', role: 'tablist' });
    const panes = { houses: housesPane, tall: tallPane, library: libraryPane, site: sitePane };
    const show = (id) => {
      if (id === 'library') loadLibrary();
      for (const [k, el] of Object.entries(panes)) el.hidden = k !== id;
      for (const b of tabs.children) b.classList.toggle('active', b.dataset.tab === id);
    };
    for (const [id, label, ic] of [
      ['houses', 'Дома и коробки', 'box'],
      ['tall', 'Высотные здания', 'city'],
      ['library', 'Готовые дома', 'presets'],
      ['site', 'Размер участка', 'site'],
    ]) {
      tabs.append(h('button', { class: 'seg-btn', dataset: { tab: id }, onclick: () => show(id) }, icon(ic, 18), label));
    }
    const content = h('div', {}, tabs, housesPane, tallPane, libraryPane, sitePane);
    show(tab);
    modal = openModal(app, { title: 'Пресеты', content, wide: true });
  }
}
