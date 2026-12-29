/**
 * «Квартал по описанию»: окно, где человек пишет словами, что построить на обведённом месте
 * (или что поменять в готовом квартале), а Claude возвращает план. Сам разговор — ai/cityQuarter.js.
 */
import { h, icon, clear } from './dom.js';
import { openModal } from './feedback.js';
import { openAiSettings } from './AiKeyDialog.js';
import { readImage } from './AiPanel.js';
import { getEffort, getKey, getModel, getWorkspace } from '../ai/aiStore.js';
import { describeError } from '../ai/claudeClient.js';
import { quarterTooBig, roadsAround, runQuarter } from '../ai/cityQuarter.js';
import { placeQuarter, quarterProblem } from '../model/cityPlan.js';
import { pointInPolygon, polygonArea } from '../core/geometry.js';
import { uid } from '../core/ids.js';

const EXAMPLES = {
  new: ['Четыре девятиэтажки вокруг двора с детской площадкой и парковкой', 'Посёлок из двухэтажных домов, посередине парк с прудом', 'Бизнес-квартал: две башни по 20 этажей, торговый центр и площадь'],
  edit: ['Убери один дом и сделай на его месте сквер', 'Сделай дома выше на два этажа', 'Добавь детский сад и спортплощадку'],
};

/**
 * @param build — CityBuild
 * @param place { id?, points, about? } — новый контур или квартал, который уже стоит
 * @param cancelled() — окно закрыли, ничего не построив
 */
export function openQuarterDialog(build, { id = null, points, about = '', cancelled }, text = '') {
  const { app, doc, screen } = build;
  if (!getKey()) {
    openAiSettings(app, { onDone: () => !screen.disposed && (getKey() ? openQuarterDialog(build, { id, points, about, cancelled }, text) : cancelled?.()) });
    return;
  }
  let run = null; // AbortController идущего запроса
  let photo = null;
  let built = false;
  const input = h('textarea', { class: 'ai-input', autofocus: true, rows: 4, maxlength: 2000, 'aria-label': 'Что построить', placeholder: id ? 'Что поменять в квартале' : 'Какой квартал построить' });
  input.value = text;
  const status = h('div', { class: 'ai-status', role: 'status', hidden: true }, h('span', { class: 'ai-dots', 'aria-hidden': 'true' }, h('i'), h('i'), h('i')), h('span', {}));
  const note = h('div', { class: 'ai-text', role: 'status' });
  const say = (t) => {
    status.hidden = !t;
    status.lastChild.textContent = t || '';
  };
  const file = h('input', {
    type: 'file',
    accept: 'image/*',
    hidden: true,
    onchange: async () => {
      if (!file.files[0]) return;
      try {
        photo = await readImage(file.files[0]);
      } catch (err) {
        app.toast(err.message, 'warn');
      }
      file.value = '';
      render();
    },
  });
  const buttons = h('div', { class: 'city-tool-row' });
  const render = () => {
    input.disabled = !!run;
    clear(buttons).append(
      run
        ? h('button', { class: 'btn', dataset: { key: 'stop' }, onclick: () => run.abort() }, icon('close', 18), 'Остановить')
        : h('button', { class: 'btn btn-primary', dataset: { key: 'make' }, onclick: make }, icon('spark', 18), id ? 'Изменить' : 'Построить'),
      h('button', { class: 'btn', disabled: !!run, onclick: () => (photo ? ((photo = null), render()) : file.click()) }, icon(photo ? 'close' : 'image', 18), photo ? 'Убрать фото' : 'Фото или эскиз'),
    );
  };

  async function make() {
    const want = input.value.trim() || (photo ? 'Построй так, как на картинке.' : '');
    if (!want) return input.focus();
    run = new AbortController();
    clear(note);
    say('Обдумываю…');
    render();
    const model = getModel();
    try {
      const fixed = doc.plan.buildings.filter((b) => (!b.q || b.q !== id) && pointInPolygon(b, points));
      const roads = [...doc.tiles.values()].flatMap((t) => t.roads).filter((r) => !id || r.q !== id);
      const res = await runQuarter({
        key: getKey(),
        workspace: getWorkspace(),
        model,
        effort: getEffort(),
        points,
        roads: roadsAround([...new Map(roads.map((r) => [r.id || r, r])).values()], points),
        current: standing(),
        fixed,
        text: want,
        images: photo ? [photo] : [],
        signal: run.signal,
        onProgress: (p) => {
          if (p.type === 'tool') say(`Черчу план… ${Math.round(p.chars / 100) / 10} тыс. знаков`);
          else if (p.type === 'fix') say('Программа нашла ошибки в плане — Claude исправляет…');
          else if (p.type === 'wait') say(`Сервер занят — повторю через ${p.seconds} с…`);
        },
      });
      run = null;
      if (screen.disposed) return;
      if (!res.plan) {
        say('');
        note.append(h('p', {}, res.text || 'Claude ничего не построил — опишите квартал подробнее.'));
        return;
      }
      apply(res.plan, want);
    } catch (err) {
      say('');
      note.append(h('p', {}, describeError(err, model)));
      if ([401, 403, 404].includes(err.status) || err.needsWorkspace) note.append(h('button', { class: 'btn btn-small', onclick: () => openAiSettings(app) }, icon('key', 16), 'Настройки ИИ'));
    } finally {
      run = null;
      render();
    }
  }

  /** Что квартал построил сам. */
  function standing() {
    const mine = (r) => r.q === id;
    const { plan } = doc;
    return id && { buildings: plan.buildings.filter(mine), roads: plan.roads.filter(mine), areas: plan.areas.filter(mine) };
  }

  function apply({ made, problems, summary }, want) {
    const area = id || uid('area');
    const words = [id && about, want].filter(Boolean).join('\n').slice(-2000);
    const ok = doc.changePlan((p) => {
      let rec = p.areas.find((a) => a.id === area);
      if (!rec) p.areas.push((rec = { id: area, kind: 'quarter', points }));
      delete rec.fill;
      rec.about = words;
      placeQuarter(p, rec, made);
    });
    if (!ok) {
      say('');
      note.append(h('p', {}, 'Квартал не построен: в городе уже слишком много своего. Попросите меньше домов или удалите лишнее на карте.'));
      return;
    }
    built = true;
    modal.close();
    screen.select(area);
    app.toast([summary || 'Квартал построен', problems.length ? `Не поместилось: ${problems.length}` : ''].filter(Boolean).join('. '), problems.length ? 'warn' : 'success');
  }

  const ha = `${(polygonArea(points) / 10000).toFixed(1).replace('.', ',')} га`;
  const modal = openModal(app, {
    title: id ? 'Изменить квартал словами' : 'Квартал по описанию',
    content: h(
      'div',
      { class: 'city-words' },
      h('p', { class: 'small muted' }, `Место: ${ha}. ${id ? 'Claude видит, что здесь стоит, и поменяет только то, о чём просите. Дома, которые вы поправили вручную, останутся как есть.' : 'Опишите обычными словами: сколько домов, каких этажей, что во дворе.'}`),
      input,
      h('div', { class: 'ai-suggest' }, EXAMPLES[id ? 'edit' : 'new'].map((t) => h('button', { class: 'chip', type: 'button', onclick: () => !run && ((input.value = t), input.focus()) }, t))),
      file,
      buttons,
      status,
      note,
      h('p', { class: 'small muted' }, 'Запрос идёт напрямую в API Claude и оплачивается с вашего счёта.'),
    ),
    keep: () => !!run, // щелчок мимо окна не обрывает запрос
    onClose: () => {
      run?.abort();
      if (!built) cancelled?.();
    },
  });
  render();
  const problem = quarterProblem(points) || quarterTooBig(standing());
  if (problem) note.append(h('p', {}, problem));
}
