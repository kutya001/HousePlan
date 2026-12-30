/**
 * Свойства архитектурных элементов и памятников (ордер, материал, форма, число колонн)
 * и торгового оборудования (надпись на вывеске, что лежит на полках).
 * У строки каталога поле props — значения по умолчанию; предмет хранит только то, что поменяли.
 * По этому описанию строятся поля формы (schemas.js), обмен (exchange.js) и текст для ИИ (aiPrompt.js). Без DOM.
 */
import { catalogItem } from './catalog.js';
import { GOODS } from './catalogTrade.js';

/** Материалы: цвет по умолчанию и вид поверхности (KINDS в buildItems.js). */
export const ITEM_MATERIALS = {
  marble: { name: 'Мрамор', color: '#ece7dc', kind: 'marble' },
  granite: { name: 'Гранит', color: '#8d8883', kind: 'granite' },
  redgranite: { name: 'Красный гранит', color: '#8a5247', kind: 'granite' },
  sandstone: { name: 'Песчаник', color: '#d6bf97', kind: 'masonry' },
  plaster: { name: 'Штукатурка', color: '#f2ede2', kind: 'masonry' },
  concrete: { name: 'Бетон', color: '#b9b6af', kind: 'concrete' },
  brick: { name: 'Кирпич', color: '#a85c43', kind: 'brick' },
  tile: { name: 'Изразцы', color: '#2f7f9c', kind: 'glaze' },
  wood: { name: 'Дерево', color: '#8f6440', kind: 'wood' },
  steel: { name: 'Сталь', color: '#5b636a', kind: 'metal' },
  bronze: { name: 'Бронза', color: '#6e5638', kind: 'bronze' },
  copper: { name: 'Медь с патиной', color: '#5f9c86', kind: 'bronze' },
  gold: { name: 'Позолота', color: '#d2a63f', kind: 'gold' },
  membrane: { name: 'Ткань', color: '#f4f2ea', kind: 'linen' },
};

export const ORDERS = { plain: 'Простая', doric: 'Дорическая', ionic: 'Ионическая', corinth: 'Коринфская' };

/** Поля по порядку в форме: ключ → название по умолчанию и вид. У предмета название может быть своё (labels). */
const FIELDS = [
  ['form', 'Форма', 'select'],
  ['order', 'Ордер', 'select'],
  ['flutes', 'Каннелюры', 'check'],
  ['count', 'Количество', 'number'],
  ['material', 'Материал', 'select'],
  ['extra', 'Дополнительно', 'check'],
  ['goods', 'Товар', 'select'],
  ['text', 'Надпись', 'text'],
];
export const ITEM_PROP_KEYS = FIELDS.map(([k]) => k);

/** Самая длинная надпись на вывеске, знаков. */
export const TEXT_MAX = 40;

/** Надпись без переводов строк, невидимых знаков и лишних пробелов, не длиннее TEXT_MAX. */
export function cleanText(v) {
  const s = typeof v === 'number' ? String(v) : typeof v === 'string' ? v : '';
  return [...s.replace(/\s/gu, ' ').replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '').replace(/ +/g, ' ').trim()].slice(0, TEXT_MAX).join('').trim();
}

/** Есть ли у предмета такое свойство. */
export const hasProp = (type, key) => catalogItem(type)?.props?.[key] !== undefined;

/** Варианты свойства-списка: { ключ: название }. */
export function propOptions(type, key) {
  const c = catalogItem(type);
  if (key === 'order') return ORDERS;
  if (key === 'goods') return GOODS;
  if (key === 'form') return c?.forms || {};
  if (key === 'material') return Object.fromEntries((c?.mats || Object.keys(ITEM_MATERIALS)).map((m) => [m, ITEM_MATERIALS[m].name]));
  return {};
}

/** Значение, если оно годится этому предмету, иначе undefined. */
function valid(type, key, v) {
  const kind = FIELDS.find(([k]) => k === key)?.[2];
  if (kind === 'check') return typeof v === 'boolean' ? v : undefined;
  if (kind === 'text') return cleanText(v) || undefined; // пустая — надпись из каталога
  if (kind === 'number') {
    const [lo, hi] = catalogItem(type).range || [1, 20];
    const n = Math.round(Number(v));
    return v !== null && v !== '' && Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : undefined;
  }
  return typeof v === 'string' && Object.hasOwn(propOptions(type, key), v) ? v : undefined;
}

/** Свойство предмета: своё или из каталога. */
export function itemProp(it, key) {
  const def = catalogItem(it.type)?.props?.[key];
  if (def === undefined) return undefined;
  return valid(it.type, key, it[key]) ?? def;
}

/** Записать свойство: значение из каталога не хранится. Смена материала меняет и цвет. */
export function setItemProp(it, key, value) {
  const def = catalogItem(it.type)?.props?.[key];
  const v = def === undefined ? undefined : valid(it.type, key, value);
  if (v === undefined || v === def) delete it[key];
  else it[key] = v;
  if (key === 'material' && v) it.color = ITEM_MATERIALS[v].color;
}

/** Выбор в форме: у вида со своими размерами (светофор на консоли, полукруглая колоннада) меняется и размер. */
export function pickProp(it, key, value) {
  const sizes = catalogItem(it.type)?.sizes;
  const was = itemProp(it, key);
  setItemProp(it, key, value);
  const now = itemProp(it, key);
  if (key !== 'form' || !sizes || was === now) return;
  const c = catalogItem(it.type);
  const from = { w: c.w, d: c.d, h: c.h, ...sizes[was] };
  const to = { w: c.w, d: c.d, h: c.h, ...sizes[now] };
  // размер, который человек уже поправил сам, не трогаем
  for (const k of ['w', 'd', 'h']) if (Math.abs(it[k] - from[k]) < 1e-6) it[k] = to[k];
}

/** Убрать из загруженного предмета чужие и испорченные свойства. */
export function cleanItemProps(it) {
  for (const key of ITEM_PROP_KEYS) {
    if (it[key] === undefined) continue;
    const v = hasProp(it.type, key) ? valid(it.type, key, it[key]) : undefined;
    if (v === undefined) delete it[key];
    else it[key] = v;
  }
  return it;
}

/** Свойства, отличные от каталожных, — для файла обмена. */
export const ownProps = (it) =>
  Object.fromEntries(
    ITEM_PROP_KEYS.filter((k) => hasProp(it.type, k) && it[k] !== undefined && itemProp(it, k) !== catalogItem(it.type).props[k]).map((k) => [
      k,
      itemProp(it, k),
    ]),
  );

/** Отличия вида от каталожного одной строкой: ключ для картинок. */
export const propsKey = (it) => ITEM_PROP_KEYS.map((k) => it[k] ?? '').join(',');

/** Поля формы свойств (одни на все предметы, видны нужные). */
export const propFields = () =>
  FIELDS.map(([key, name, kind]) => ({
    type: { select: 'select', check: 'checkbox', number: 'number', text: 'text' }[kind],
    label: (i) => catalogItem(i.type)?.labels?.[key] || name,
    unit: '',
    min: 1,
    max: 40,
    step: 1,
    options: (i) => propOptions(i.type, key),
    get: (i) => itemProp(i, key),
    set: (i, v) => pickProp(i, key, v),
    visible: (i) => hasProp(i.type, key),
    bulk: true,
  }));

/** Описание свойств предмета для ИИ: «order: plain | doric…». */
export function propsText(c) {
  if (!c.props) return '';
  const parts = Object.entries(c.props).map(([k, def]) => {
    const name = c.labels?.[k] ? ` (${c.labels[k].toLowerCase()})` : '';
    if (k === 'text') return `text — надпись, до ${TEXT_MAX} знаков`;
    if (typeof def === 'boolean') return `${k}${name}: true/false`;
    if (typeof def === 'number') return `${k}${name}: ${(c.range || [1, 20]).join('…')}, обычно ${def}`;
    return `${k}: ${Object.keys(propOptions(c.type, k)).join(' | ')}`;
  });
  return ` [${parts.join('; ')}]`;
}
