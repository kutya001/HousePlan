/**
 * Форма по описанию полей (см. model/schemas.js).
 * renderForm возвращает { el, refresh } — refresh обновляет значения,
 * не трогая поле, в котором сейчас стоит курсор.
 */
import { h, icon } from './dom.js';

let uidCounter = 0;

/** Удержание − и +: пауза до повтора и между шагами (мс); после стольких шагов шаг растёт в 5 раз. */
const HOLD = { delay: 420, every: 80, boostAfter: 12, boost: 5 };

/**
 * Кнопки − и + по бокам числового поля (телефон и планшет, видимость — в css/components.css).
 * Нажатие — один шаг, удержание повторяет; прокрутка, начатая с кнопки, ничего не меняет.
 * @param step(n) — сдвинуть значение на n шагов поля, пока кнопку держат
 * @param done(n) — закончить: n шагов одним нажатием, 0 — кнопку отпустили после удержания
 */
function stepButton(ic, label, dir, { step, done }) {
  let timer = null;
  let count = 0;
  let button = null;
  const stop = () => {
    clearTimeout(timer);
    timer = null;
    if (count) done(0);
  };
  const repeat = () => {
    if (!button.isConnected) return stop(); // форму перестроили под пальцем
    count++;
    step(dir * (count > HOLD.boostAfter ? HOLD.boost : 1));
    timer = setTimeout(repeat, HOLD.every);
  };
  button = h(
    'button',
    {
      type: 'button',
      class: 'step-btn',
      'aria-label': label,
      onpointerdown: (e) => {
        if (e.button) return;
        count = 0;
        timer = setTimeout(repeat, HOLD.delay);
      },
      onpointerup: stop,
      onpointercancel: stop,
      onpointerleave: stop,
      oncontextmenu: (e) => e.preventDefault(),
      onclick: () => {
        if (!count) done(dir);
        count = 0;
      },
    },
    icon(ic, 18),
  );
  return button;
}

/**
 * @param fields — описание полей
 * @param getTarget — () => объект, который редактируем (актуальный)
 * @param getProject — () => проект
 * @param onChange — (field, value) => void
 * @param live — { change(field, value), end(field) }: значение меняется на глазах, пока держат − или +,
 *               а в историю попадает одним шагом; без него правка применяется, когда кнопку отпустили
 */
export function renderForm(fields, getTarget, getProject, onChange, live = null) {
  const el = h('div', { class: 'form' });
  const bindings = [];
  for (const f of fields) {
    const target = getTarget();
    if (!target) break;
    if (f.visible && !f.visible(target, getProject())) continue;
    const id = `f${++uidCounter}`;
    const row = h('div', { class: `form-row form-${f.type}` });
    const label = h('label', { for: id, class: 'form-label' }, typeof f.label === 'function' ? f.label(target, getProject()) : f.label);
    if (f.hint) label.title = typeof f.hint === 'function' ? f.hint(target, getProject()) : f.hint;
    let control;
    let read;
    let write;

    if (f.type === 'readonly') {
      control = h('output', { id, class: 'form-readonly' });
      write = (v) => (control.textContent = v);
      bindings.push({ control, write: () => write(f.get(getTarget(), getProject())) });
      write(f.get(target, getProject()));
      row.append(label, control);
      el.append(row);
      continue;
    }

    if (f.type === 'number') {
      const input = h('input', {
        id,
        type: 'number',
        inputmode: 'decimal',
        step: f.step ?? 0.01,
        min: f.min,
        max: f.max,
        placeholder: f.placeholder || '',
      });
      read = () => {
        if (input.value === '' && f.allowEmpty) return null;
        let v = parseFloat(String(input.value).replace(',', '.'));
        if (!Number.isFinite(v)) return undefined;
        if (f.min != null) v = Math.max(f.min, v);
        if (f.max != null) v = Math.min(f.max, v);
        return v;
      };
      write = (v) => {
        input.value = v == null || v === '' ? '' : String(Math.round(v * 1000) / 1000);
      };
      input.addEventListener('change', () => {
        const v = read();
        if (v !== undefined) onChange(f, v);
      });
      // пустое поле («как у этажа») считает от запасного значения base; без него кнопок нет
      const shift = (n) => {
        const from = read() ?? f.base?.(getTarget(), getProject());
        if (from == null) return undefined;
        const v = Math.round((from + n * (f.step ?? 0.01)) * 1000) / 1000;
        write(Math.min(f.max ?? v, Math.max(f.min ?? v, v)));
        return read();
      };
      const steps = {
        step: (n) => {
          const v = shift(n);
          if (v !== undefined) live?.change(f, v);
        },
        done: (n) => {
          const v = n ? shift(n) : read();
          if (n || !live) v !== undefined && onChange(f, v);
          else live.end(f);
        },
      };
      const canStep = !f.allowEmpty || !!f.base;
      control = h(
        'div',
        { class: `input-unit ${canStep ? 'has-steps' : ''}` },
        canStep && stepButton('minus', 'Меньше', -1, steps),
        h('span', { class: 'input-box' }, input, f.unit ? h('span', { class: 'unit' }, f.unit) : null),
        canStep && stepButton('plus', 'Больше', 1, steps),
      );
      bindings.push({ control: input, write: () => write(f.get(getTarget(), getProject())) });
    } else if (f.type === 'select') {
      const opts = typeof f.options === 'function' ? f.options(target, getProject()) : f.options;
      const option = ([k, v]) => h('option', { value: k }, v);
      const select = h(
        'select',
        { id },
        f.groups ? f.groups.map((g) => h('optgroup', { label: g.label }, Object.entries(g.options).map(option))) : Object.entries(opts).map(option),
      );
      write = (v) => (select.value = v);
      select.addEventListener('change', () => onChange(f, select.value));
      control = select;
      bindings.push({ control: select, write: () => write(f.get(getTarget(), getProject())) });
    } else if (f.type === 'text') {
      const listId = f.list ? `${id}-list` : null;
      const input = h('input', { id, type: 'text', list: listId, autocomplete: 'off' });
      write = (v) => (input.value = v ?? '');
      input.addEventListener('change', () => onChange(f, input.value.trim()));
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') input.blur();
      });
      control = h('div', {}, input, f.list ? h('datalist', { id: listId }, f.list.map((n) => h('option', { value: n }))) : null);
      bindings.push({ control: input, write: () => write(f.get(getTarget(), getProject())) });
    } else if (f.type === 'color') {
      const input = h('input', { id, type: 'color' });
      write = (v) => (input.value = /^#[0-9a-f]{6}$/i.test(v || '') ? v : '#ffffff');
      input.addEventListener('change', () => onChange(f, input.value));
      const reset = f.allowReset ? h('button', { class: 'link-btn', type: 'button', onclick: () => onChange(f, null) }, 'по умолчанию') : null;
      control = h('div', { class: 'color-row' }, input, reset);
      bindings.push({ control: input, write: () => write(f.get(getTarget(), getProject())) });
    } else if (f.type === 'checkbox') {
      const input = h('input', { id, type: 'checkbox' });
      write = (v) => (input.checked = !!v);
      input.addEventListener('change', () => onChange(f, input.checked));
      row.classList.add('form-check');
      control = input;
      bindings.push({ control: input, write: () => write(f.get(getTarget(), getProject())) });
    }

    write(f.get(target, getProject()));
    if (f.type === 'checkbox') row.append(control, label);
    else row.append(label, control);
    el.append(row);
  }

  return {
    el,
    refresh() {
      if (!getTarget()) return;
      for (const b of bindings) if (b.control !== document.activeElement) b.write();
    },
  };
}
