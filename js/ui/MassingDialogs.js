/** Окна «Форма этажей» (уступы, нависание, сдвиг, поворот, наклонные стены) и «Углы здания»: числа и вид сверху до того, как применить. */
import { h } from './dom.js';
import { openModal } from './feedback.js';
import { num, svg } from './ShapeDialogs.js';
import { fmtArea, fmtLen } from '../core/format.js';
import { bboxOf } from '../core/geometry.js';
import { groundLevel, levelIndex } from '../model/project.js';
import { MAX_SPLIT, leanLevels, levelShape, lostText, massLevels, planFloors, previewLosses, shapeCorners, softenShape } from '../model/massing.js';

const deg = (v) => `${String(v).replace('.', ',')}°`;
const signed = (v) => (v ? `${v > 0 ? '+' : '−'}${fmtLen(Math.abs(v))}` : 'нет');
const pathOf = (parts) => parts.flatMap((p) => [p.outer, ...p.holes]).map((l) => `M${l.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join('L')}Z`).join('');

/** Чертёжик вида сверху; рамка — по всем контурам. */
function topView(pic, shapes) {
  const b = bboxOf(shapes.flat().flatMap((p) => p.outer));
  const pad = Math.max(b.w, b.h) * 0.06;
  pic.setAttribute('viewBox', `${b.minX - pad} ${b.minY - pad} ${b.w + pad * 2} ${b.h + pad * 2}`);
  return Math.max(b.w, b.h);
}

/** Ползунок остановился на столько мс — считаем, что не поместится: на каждый его шаг это было бы лишней работой. */
const LOSS_DELAY = 180;

const START = {
  terraces: { label: 'Уступы', set: { inset: 1.5 } },
  wider: { label: 'Шире кверху', set: { inset: -0.6 } },
  shift: { label: 'Сдвиг', set: { dx: 1 } },
  twist: { label: 'Поворот', set: { angle: 5 } },
  // стены наклонные: пол этажа — верх предыдущего, уступов нет
  pyramid: { label: 'Пирамида', lean: 'sides', set: { inset: 1 } },
  flare: { label: 'Раскрывается кверху', lean: 'sides', set: { inset: -0.6 } },
  facets: { label: 'Огранённая', lean: 'facets', set: { inset: 1 } },
};

/** Включить рисование формы: крыло или вырез. */
export function shapeWith(app, mode) {
  const tool = app.editor.tools.outline;
  tool.onOptionChange('mode', mode);
  if (app.state.viewMode === '3d') app.setViewMode(app.state.isPhone ? 'plan' : 'split');
  app.editor.setTool('outline');
}

export function openFloorsDialog(app) {
  const list = massLevels(app.project).filter((l) => levelShape(app.project, l.id).length);
  const slanted = leanLevels(app.project).filter((l) => levelShape(app.project, l.id).length);
  if (!slanted.length) return app.toast('На этажах нет замкнутых наружных стен — менять форму нечему', 'warn');
  // у одноэтажного дома уступов не бывает, а наклонить стены можно
  const single = !list.length;
  const active = single ? slanted[0] : list.find((l) => l.id === app.state.activeLevelId) || list[0];
  const opts = { from: active.id, to: (single ? slanted : list).at(-1).id, inset: single ? 1 : 1.5, dx: 0, dy: 0, angle: 0, every: 1, lean: single ? 'sides' : '' };
  // наклонить можно и первый этаж, уступ с него не сделать
  const choices = () => (opts.lean ? slanted : list);
  const pic = svg('svg', { class: 'shape-pic shape-pic-tall', 'aria-hidden': 'true' });
  const table = h('div', { class: 'mass-table', role: 'table', 'aria-label': 'Размеры этажей' });
  const note = h('p', { class: 'muted small', role: 'status' });
  const loss = h('p', { class: 'small mass-loss', role: 'status' });
  let apply = null;
  let stop = () => {};
  /** Сколько окон, предметов, лестниц и комнат пропадёт: ответ приходит чуть позже чертежа. */
  const count = (idle) => {
    stop();
    loss.classList.toggle('muted', true);
    loss.classList.toggle('mass-warn', false);
    loss.dataset.state = idle ? 'none' : 'wait';
    loss.textContent = idle ? '' : 'Считаю, что не поместится…';
    if (idle) return;
    let cancel = () => {};
    const timer = setTimeout(() => {
      cancel = previewLosses(app.project, { ...opts }, (lost) => {
        const text = lost ? lostText(lost) : '';
        loss.classList.toggle('muted', !text);
        loss.classList.toggle('mass-warn', !!text);
        loss.dataset.state = 'ready';
        loss.textContent = text ? `Не поместится — ${text}` : 'Всё поместится: окна, двери, мебель, лестницы и комнаты останутся.';
      });
    }, LOSS_DELAY);
    stop = () => (clearTimeout(timer), cancel());
  };
  const draw = () => {
    const plan = planFloors(app.project, opts);
    const all = [plan.base, ...plan.steps.map((s) => s.shape), plan.steps.at(-1)?.top || []].filter((s) => s.length);
    const size = topView(pic, all);
    pic.replaceChildren(...all.map((s, i) => svg('path', { d: pathOf(s), fill: 'currentColor', 'fill-opacity': i ? 0.1 : 0.04, 'fill-rule': 'evenodd', stroke: 'currentColor', 'stroke-width': size * (i ? 0.005 : 0.009), 'stroke-opacity': i ? 0.35 + (0.65 * i) / all.length : 0.5 })));
    const level = (id) => app.project.levels.find((l) => l.id === id);
    const rows = plan.steps.map((s) => [level(s.levelId).name + (s.n > 1 ? ` × ${s.n}` : ''), `${s.w.toFixed(1).replace('.', ',')} × ${s.h.toFixed(1).replace('.', ',')} м`, fmtArea(s.area)]);
    const show = rows.length > 7 ? [...rows.slice(0, 3), ['…', `ещё ${rows.length - 6}`, ''], ...rows.slice(-3)] : rows;
    table.replaceChildren(...show.flatMap((r) => r.map((c) => h('span', { role: 'cell' }, c))));
    const many = app.project.levels.length + plan.split > MAX_SPLIT;
    note.textContent = many
      ? `Получилось бы больше ${MAX_SPLIT} разных этажей — поставьте шаг раз в несколько этажей.`
      : [
          plan.stopped ? (opts.lean ? 'Верхним этажам сужаться некуда: их стены останутся отвесными.' : 'Части этажей меняться некуда: они остаются последнего годного размера.') : '',
          plan.above ? (plan.above.seat
            ? `«${level(plan.above.levelId).name}» пересядет на новый верх стен вместе с крышей; окна у скатов станут ниже.`
            : `«${level(plan.above.levelId).name}» останется прежнего размера: на стыке будет уступ или нависание.`) : '',
          plan.split ? `Типовой этаж разберётся на отдельные (+${plan.split}).` : '',
          opts.lean
            ? 'Наружные стены станут наклонными, верх каждого этажа — пол следующего. Перегородки и лифты остаются отвесными и на местах; мебель и лестница у наклонной стены отодвинутся.'
            : 'Лестницы, лифты и перегородки остаются на местах, меняется оболочка. Террасы, их ограда и низ нависающих этажей появятся сами.',
        ].filter(Boolean).join(' ');
    note.classList.toggle('mass-warn', many);
    const idle = many || plan.same || !plan.steps.length;
    if (apply) apply.disabled = idle;
    count(idle);
  };
  const rows = {
    inset: num('Меньше на', opts.inset, -3, 5, 0.1, (v) => ((opts.inset = v), draw(), opts.lean === 'facets' ? `срез ${fmtLen(Math.min(3, Math.abs(v)))}` : v < 0 ? `шире ${fmtLen(-v)}` : v ? fmtLen(opts.lean ? Math.min(3, v) : v) : 'нет')),
    dx: num('Вправо', 0, -5, 5, 0.1, (v) => ((opts.dx = v), draw(), signed(v))),
    dy: num('Вниз', 0, -5, 5, 0.1, (v) => ((opts.dy = v), draw(), signed(v))),
    angle: num('Поворот', 0, -15, 15, 0.5, (v) => ((opts.angle = v), draw(), v ? deg(v) : 'нет')),
    every: num('Шаг через', 1, 1, 10, 1, (v) => ((opts.every = v), draw(), v === 1 ? 'этаж' : `${v} эт.`)),
  };
  const pick = (key, label) => {
    const sel = h('select', {
      'aria-label': label,
      onchange: (e) => {
        opts[key] = e.target.value;
        draw();
      },
    });
    const fill = () => sel.replaceChildren(...choices().map((l) => h('option', { value: l.id, selected: l.id === opts[key] }, l.name)));
    fill();
    return { el: h('label', { class: 'shape-row' }, h('span', {}, label), sel), fill };
  };
  const picks = slanted.length > 1 ? [pick('from', 'С этажа'), pick('to', 'По этаж')] : [];
  const kinds = (slant) => h('div', { class: 'seg seg-small seg-wrap', role: 'group', 'aria-label': slant ? 'Наклонные стены' : 'Заготовка' }, Object.values(START).filter((s) => !!s.lean === slant).map((s) => h('button', {
    type: 'button',
    class: 'seg-btn',
    onclick: () => {
      if (opts.lean !== (s.lean || '')) {
        opts.lean = s.lean || '';
        // наклон обычно начинают от земли, уступы — со второго этажа
        opts.from = opts.lean ? choices()[0].id : active.id;
        if (!choices().some((l) => l.id === opts.to)) opts.to = choices().at(-1).id;
        for (const p of picks) p.fill();
        steep();
      }
      for (const k of ['inset', 'dx', 'dy', 'angle']) {
        rows[k].el.querySelector('input').value = s.set[k] || 0;
        rows[k].sync();
      }
    },
  }, s.label)));
  const steep = () => ['dx', 'dy', 'angle', 'every'].forEach((k) => (rows[k].el.hidden = !!opts.lean));
  steep();
  const root = h('div', { class: 'shape-dialog' }, single ? null : kinds(false), kinds(true), pic, table, loss, picks.map((p) => p.el), Object.values(rows).map((r) => r.el), note);
  Object.values(rows).forEach((r) => r.sync());
  openModal(app, {
    title: 'Форма этажей',
    content: root,
    onClose: () => stop(),
    actions: [{ label: 'Отмена' }, { label: 'Применить', primary: true, onClick: () => app.commands.shapeFloors({ ...opts }) }],
  });
  apply = root.closest('dialog, .modal')?.querySelector('.btn-primary') || null;
  draw();
}

export function openCornersDialog(app) {
  const id = app.state.activeLevelId;
  const own = levelShape(app.project, id);
  const corners = shapeCorners(app.project, id);
  if (!corners.length) return app.toast('На этаже нет углов здания: сначала замкните наружные стены', 'warn');
  const on = new Set(corners.length <= 4 ? corners.keys() : []);
  let radius = 3;
  let chamfer = false;
  const pic = svg('svg', { class: 'shape-pic shape-pic-tall', role: 'group', 'aria-label': 'Углы здания: нажмите нужные' });
  const size = topView(pic, [own]);
  const body = svg('path', { fill: 'currentColor', 'fill-opacity': 0.12, 'fill-rule': 'evenodd', stroke: 'currentColor', 'stroke-width': size * 0.008 });
  const dots = corners.map((c, i) => {
    const g = svg('g', { class: 'mass-corner', role: 'checkbox', tabindex: 0, 'aria-label': `Угол ${i + 1}` });
    g.append(svg('circle', { cx: c.x, cy: c.y, r: size * 0.075, fill: 'transparent' }), svg('circle', { cx: c.x, cy: c.y, r: size * 0.022, class: 'mass-dot', 'stroke-width': size * 0.007 }));
    const flip = () => {
      if (!on.delete(i)) on.add(i);
      draw();
    };
    g.addEventListener('click', flip);
    g.addEventListener('keydown', (e) => (e.key === ' ' || e.key === 'Enter') && (e.preventDefault(), flip()));
    return g;
  });
  pic.append(body, ...dots);
  let apply = null;
  const draw = () => {
    body.setAttribute('d', pathOf(softenShape(own, corners.filter((_, i) => on.has(i)), radius, chamfer).shape));
    dots.forEach((g, i) => g.setAttribute('aria-checked', String(on.has(i))));
    if (apply) apply.disabled = !on.size;
  };
  const row = num('Радиус', radius, 0.5, Math.max(3, Math.min(20, Math.round(size / 2))), 0.25, (v) => ((radius = v), draw(), fmtLen(v)));
  const way = h('div', { class: 'seg seg-small', role: 'group', 'aria-label': 'Что сделать с углом' });
  const paint = () => {
    way.replaceChildren(...[[false, 'Скруглить'], [true, 'Срезать']].map(([v, label]) =>
      h('button', { type: 'button', class: `seg-btn ${chamfer === v ? 'active' : ''}`, 'aria-pressed': String(chamfer === v), onclick: () => ((chamfer = v), paint(), draw()) }, label)));
  };
  paint();
  const upper = app.project.levels.length - levelIndex(app.project, groundLevel(app.project).id) > 1;
  const all = h('input', { type: 'checkbox', checked: true });
  const root = h('div', { class: 'shape-dialog' },
    h('p', { class: 'muted small' }, 'Отметьте углы на чертеже. Окна и двери у угла сдвинутся вдоль стены, пол и крыша пойдут по новому контуру.'),
    pic, h('div', { class: 'shape-row' }, h('span', {}, 'Угол'), way), row.el,
    upper ? h('label', { class: 'shape-check' }, all, h('span', {}, 'Такие же углы на всех надземных этажах')) : null);
  row.sync();
  openModal(app, {
    title: 'Углы здания',
    content: root,
    actions: [{ label: 'Отмена' }, {
      label: 'Применить',
      primary: true,
      onClick: () => app.commands.softenCorners(corners.filter((_, i) => on.has(i)), radius, {
        chamfer,
        levels: upper && all.checked ? [groundLevel(app.project), ...massLevels(app.project)].map((l) => l.id) : [id],
      }),
    }],
  });
  apply = root.closest('dialog, .modal')?.querySelector('.btn-primary') || null;
  draw();
}
