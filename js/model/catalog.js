/**
 * Каталог мебели и объектов участка.
 * w — ширина (вдоль стены), d — глубина, h — высота, метры.
 * wallSnap — при установке прижимать спинкой к стене.
 * outdoor  — объект участка (ставится на землю, виден на первом этаже).
 * decor    — висит на стене и не мешает пройти (картина, зеркало, вешалка).
 * lamp     — вечером светит; lampAt — на какой доле высоты предмета источник света.
 * heightMark — отметка высоты земли: по ним строится рельеф участка (geometry/terrain.js), в 3D не видна.
 * Внешний вид в 2D задаётся в editor/render/symbols2d.js, в 3D — в view3d/builders/buildItems.js.
 */

import { CATALOG_HOME } from './catalogHome.js';
import { CATALOG_YARD } from './catalogYard.js';
import { CATALOG_TOWER } from './catalogTower.js';
import { CATALOG_TRADE } from './catalogTrade.js';
import { CATALOG_ARCH } from './catalogArch.js';
import { CATALOG_MONUMENTS } from './catalogMonuments.js';

export const CATEGORIES = [
  { id: 'living', name: 'Гостиная' },
  { id: 'bedroom', name: 'Спальня' },
  { id: 'kitchen', name: 'Кухня' },
  { id: 'bath', name: 'Санузел' },
  { id: 'hall', name: 'Прихожая' },
  { id: 'office', name: 'Кабинет' },
  { id: 'leisure', name: 'Спорт и досуг' },
  { id: 'trade', name: 'Торговля и офис' },
  { id: 'other', name: 'Разное' },
  { id: 'structure', name: 'Конструкции' },
  { id: 'arch', name: 'Архитектура' },
  { id: 'mep', name: 'Инженерия' },
  { id: 'outdoor', name: 'Участок' },
  { id: 'monument', name: 'Город и памятники' },
];

export const CATALOG = [
  // Гостиная
  { type: 'sofa', name: 'Диван', category: 'living', w: 2.1, d: 0.95, h: 0.85, color: '#7d8a99', wallSnap: true },
  { type: 'sofa_corner', name: 'Угловой диван', category: 'living', w: 2.7, d: 1.7, h: 0.85, color: '#8c8f7d', wallSnap: true },
  { type: 'armchair', name: 'Кресло', category: 'living', w: 0.85, d: 0.85, h: 0.85, color: '#a8806a' },
  { type: 'coffee_table', name: 'Журнальный столик', category: 'living', w: 1.1, d: 0.6, h: 0.42, color: '#8b6a4e' },
  { type: 'tv_stand', name: 'ТВ-тумба с телевизором', category: 'living', w: 1.8, d: 0.45, h: 0.5, color: '#3d3f43', wallSnap: true },
  { type: 'bookshelf', name: 'Стеллаж', category: 'living', w: 1.0, d: 0.35, h: 2.0, color: '#b89572', wallSnap: true },
  { type: 'rug', name: 'Ковёр', category: 'living', w: 2.0, d: 1.4, h: 0.01, color: '#c9a99a' },
  { type: 'fireplace', name: 'Камин', category: 'living', w: 1.4, d: 0.5, h: 1.1, color: '#a9a39b', wallSnap: true },
  { type: 'plant', name: 'Комнатное растение', category: 'living', w: 0.5, d: 0.5, h: 1.2, color: '#5e8f4e' },
  { type: 'tv_wall', name: 'Телевизор на стене', category: 'living', w: 1.45, d: 0.08, h: 0.83, color: '#16181b', wallSnap: true, elevation: 0.95, decor: true },
  { type: 'console_table', name: 'Консоль', category: 'living', w: 1.1, d: 0.35, h: 0.8, color: '#a07a56', wallSnap: true },
  { type: 'pouf', name: 'Пуф', category: 'living', w: 0.5, d: 0.5, h: 0.42, color: '#b7886a' },
  { type: 'floor_lamp', name: 'Торшер', category: 'living', w: 0.42, d: 0.42, h: 1.6, color: '#3d3f43', lamp: true, lampAt: 0.9 },
  { type: 'picture', name: 'Картина', category: 'living', w: 0.9, d: 0.04, h: 0.6, color: '#6f5138', wallSnap: true, elevation: 1.4, decor: true },
  { type: 'wall_shelf', name: 'Полка настенная', category: 'living', w: 1.0, d: 0.22, h: 0.3, color: '#b89572', wallSnap: true, elevation: 1.5, decor: true },
  { type: 'wall_clock', name: 'Часы настенные', category: 'living', w: 0.36, d: 0.06, h: 0.36, color: '#2f3236', wallSnap: true, elevation: 1.8, decor: true },
  { type: 'aquarium', name: 'Аквариум на тумбе', category: 'living', w: 1.0, d: 0.42, h: 1.25, color: '#5a4636', wallSnap: true },

  // Спальня
  { type: 'bed_double', name: 'Кровать двуспальная', category: 'bedroom', w: 1.8, d: 2.1, h: 0.5, color: '#e6e2da', wallSnap: true },
  { type: 'bed_single', name: 'Кровать односпальная', category: 'bedroom', w: 0.9, d: 2.0, h: 0.5, color: '#e6e2da', wallSnap: true },
  { type: 'nightstand', name: 'Тумбочка', category: 'bedroom', w: 0.5, d: 0.4, h: 0.55, color: '#b89572', wallSnap: true },
  { type: 'wardrobe', name: 'Шкаф', category: 'bedroom', w: 1.8, d: 0.6, h: 2.3, color: '#d9cbb8', wallSnap: true },
  { type: 'dresser', name: 'Комод', category: 'bedroom', w: 1.2, d: 0.5, h: 0.85, color: '#b89572', wallSnap: true },
  { type: 'desk', name: 'Письменный стол', category: 'office', w: 1.3, d: 0.65, h: 0.75, color: '#c8b296', wallSnap: true },
  { type: 'office_chair', name: 'Рабочее кресло', category: 'office', w: 0.6, d: 0.6, h: 1.1, color: '#45484d' },
  { type: 'crib', name: 'Детская кроватка', category: 'bedroom', w: 0.7, d: 1.3, h: 0.9, color: '#f0ebe3', wallSnap: true },
  { type: 'bunk_bed', name: 'Кровать двухъярусная', category: 'bedroom', w: 1.0, d: 2.05, h: 1.75, color: '#c8a578', wallSnap: true },
  { type: 'dressing_table', name: 'Туалетный столик с зеркалом', category: 'bedroom', w: 1.0, d: 0.45, h: 0.75, color: '#e3d5c2', wallSnap: true },
  { type: 'blanket_box', name: 'Банкетка у кровати', category: 'bedroom', w: 1.3, d: 0.45, h: 0.48, color: '#9a7a5c' },

  // Кухня
  { type: 'kitchen_counter', name: 'Кухонный модуль', category: 'kitchen', w: 2.4, d: 0.6, h: 0.9, color: '#e9e6e1', wallSnap: true },
  { type: 'kitchen_sink', name: 'Мойка', category: 'kitchen', w: 0.8, d: 0.6, h: 0.9, color: '#e9e6e1', wallSnap: true },
  { type: 'stove', name: 'Плита', category: 'kitchen', w: 0.6, d: 0.6, h: 0.9, color: '#d7d9db', wallSnap: true },
  { type: 'fridge', name: 'Холодильник', category: 'kitchen', w: 0.7, d: 0.7, h: 1.95, color: '#e4e6e8', wallSnap: true },
  { type: 'kitchen_island', name: 'Остров', category: 'kitchen', w: 1.8, d: 0.9, h: 0.9, color: '#cfc6b8' },
  { type: 'dining_table', name: 'Обеденный стол', category: 'kitchen', w: 1.6, d: 0.9, h: 0.75, color: '#a07a56' },
  { type: 'round_table', name: 'Круглый стол', category: 'kitchen', w: 1.1, d: 1.1, h: 0.75, color: '#a07a56' },
  { type: 'chair', name: 'Стул', category: 'kitchen', w: 0.45, d: 0.5, h: 0.9, color: '#8b6a4e' },
  { type: 'dishwasher', name: 'Посудомоечная машина', category: 'kitchen', w: 0.6, d: 0.6, h: 0.9, color: '#e9e6e1', wallSnap: true },
  { type: 'oven_column', name: 'Пенал с духовкой', category: 'kitchen', w: 0.6, d: 0.6, h: 2.15, color: '#e9e6e1', wallSnap: true },
  { type: 'range_hood', name: 'Вытяжка', category: 'kitchen', w: 0.6, d: 0.48, h: 0.9, color: '#c3c8cd', wallSnap: true, elevation: 1.65 },
  { type: 'microwave', name: 'Микроволновка', category: 'kitchen', w: 0.5, d: 0.38, h: 0.29, color: '#c3c8cd', wallSnap: true, elevation: 0.9 },
  { type: 'bar_stool', name: 'Барный стул', category: 'kitchen', w: 0.42, d: 0.44, h: 0.98, color: '#6f7f78' },

  // Санузел
  { type: 'toilet', name: 'Унитаз', category: 'bath', w: 0.4, d: 0.7, h: 0.8, color: '#f4f5f6', wallSnap: true },
  { type: 'bathtub', name: 'Ванна', category: 'bath', w: 1.7, d: 0.75, h: 0.6, color: '#f4f5f6', wallSnap: true },
  { type: 'shower', name: 'Душевая', category: 'bath', w: 0.9, d: 0.9, h: 2.1, color: '#dfe9ee', wallSnap: true },
  { type: 'washbasin', name: 'Раковина', category: 'bath', w: 0.6, d: 0.45, h: 0.85, color: '#f4f5f6', wallSnap: true },
  { type: 'washing_machine', name: 'Стиральная машина', category: 'bath', w: 0.6, d: 0.6, h: 0.85, color: '#eef0f2', wallSnap: true },
  { type: 'boiler', name: 'Котёл', category: 'bath', w: 0.45, d: 0.4, h: 0.75, color: '#eef0f2', wallSnap: true, elevation: 1.2 },
  { type: 'bidet', name: 'Биде', category: 'bath', w: 0.37, d: 0.56, h: 0.4, color: '#f4f5f6', wallSnap: true },
  { type: 'bath_cabinet', name: 'Пенал для ванной', category: 'bath', w: 0.4, d: 0.34, h: 1.8, color: '#e9e6e1', wallSnap: true },
  { type: 'laundry_basket', name: 'Корзина для белья', category: 'bath', w: 0.42, d: 0.42, h: 0.6, color: '#cdb692' },
  { type: 'jacuzzi', name: 'Джакузи', category: 'bath', w: 2.0, d: 2.0, h: 0.85, color: '#e9edf0' },
  { type: 'sauna_bench', name: 'Полок для сауны', category: 'bath', w: 2.0, d: 1.2, h: 0.95, color: '#d2a873', wallSnap: true },
  { type: 'sauna_stove', name: 'Печь для сауны', category: 'bath', w: 0.7, d: 0.7, h: 1.0, color: '#33363a', wallSnap: true },

  // Прихожая
  { type: 'coat_rack', name: 'Вешалка настенная', category: 'hall', w: 1.0, d: 0.28, h: 1.3, color: '#a98563', wallSnap: true, elevation: 0.7, decor: true },
  { type: 'shoe_cabinet', name: 'Обувница', category: 'hall', w: 0.8, d: 0.26, h: 0.95, color: '#d9cbb8', wallSnap: true },
  { type: 'hall_bench', name: 'Скамья для обуви', category: 'hall', w: 0.9, d: 0.36, h: 0.47, color: '#a98563', wallSnap: true },
  { type: 'mirror', name: 'Зеркало в рост', category: 'hall', w: 0.6, d: 0.04, h: 1.6, color: '#6f5138', wallSnap: true, elevation: 0.25, decor: true },

  // Кабинет
  { type: 'executive_desk', name: 'Стол руководителя', category: 'office', w: 1.8, d: 0.85, h: 0.76, color: '#6a4a35' },
  { type: 'meeting_table', name: 'Стол для переговоров', category: 'office', w: 2.6, d: 1.1, h: 0.75, color: '#a9825c' },
  { type: 'file_cabinet', name: 'Шкаф для документов', category: 'office', w: 0.9, d: 0.42, h: 1.9, color: '#8f969d', wallSnap: true },
  { type: 'printer_stand', name: 'Принтер на тумбе', category: 'office', w: 0.6, d: 0.5, h: 0.95, color: '#c9ccd0', wallSnap: true },
  { type: 'safe', name: 'Сейф', category: 'office', w: 0.5, d: 0.45, h: 0.7, color: '#4a4f55', wallSnap: true },
  { type: 'whiteboard', name: 'Доска маркерная', category: 'office', w: 1.5, d: 0.05, h: 1.0, color: '#b9bec4', wallSnap: true, elevation: 0.95, decor: true },

  // Спорт и досуг
  { type: 'billiard', name: 'Бильярдный стол', category: 'leisure', w: 2.85, d: 1.6, h: 0.82, color: '#6a4226' },
  { type: 'ping_pong', name: 'Стол для настольного тенниса', category: 'leisure', w: 2.74, d: 1.53, h: 0.76, color: '#2c5f8a' },
  { type: 'exercise_bike', name: 'Велотренажёр', category: 'leisure', w: 0.55, d: 1.15, h: 1.3, color: '#3f4449' },
  { type: 'weight_bench', name: 'Скамья со штангой', category: 'leisure', w: 1.6, d: 1.5, h: 1.15, color: '#33373c' },
  { type: 'dumbbell_rack', name: 'Стойка с гантелями', category: 'leisure', w: 1.4, d: 0.5, h: 0.9, color: '#3f4449', wallSnap: true },
  { type: 'punching_bag', name: 'Боксёрский мешок', category: 'leisure', w: 0.9, d: 1.0, h: 2.1, color: '#8a2f2a' },
  { type: 'wall_bars', name: 'Шведская стенка', category: 'leisure', w: 0.85, d: 0.16, h: 2.3, color: '#c9a06a', wallSnap: true },

  // Разное
  { type: 'box', name: 'Блок / тумба', category: 'other', w: 1.0, d: 0.6, h: 0.8, color: '#c9c3b8' },
  { type: 'column', name: 'Колонна', category: 'other', w: 0.4, d: 0.4, h: 2.8, color: '#e0dcd5' },
  { type: 'piano', name: 'Пианино', category: 'leisure', w: 1.5, d: 0.6, h: 1.3, color: '#2f2a28', wallSnap: true },
  { type: 'treadmill', name: 'Беговая дорожка', category: 'leisure', w: 0.8, d: 1.9, h: 1.4, color: '#4a4d52' },

  // Конструкции: балкон и козырёк крепятся к наружной стене снаружи дома
  { type: 'balcony', name: 'Балкон', category: 'structure', w: 3.0, d: 1.2, h: 1.0, color: '#c9c3b8', wallSnap: true, attached: true, family: 'balcony' },
  // family — виды одного предмета: в свойствах переключаются списком «Вид», размеры и место остаются
  { type: 'canopy', name: 'Козырёк односкатный', category: 'structure', w: 2.2, d: 1.3, h: 0.16, color: '#8a4b3a', wallSnap: true, attached: true, elevation: 2.4, family: 'canopy' },
  { type: 'canopy_gable', name: 'Козырёк двускатный', category: 'structure', w: 2.2, d: 1.3, h: 0.5, color: '#8a4b3a', wallSnap: true, attached: true, elevation: 2.4, family: 'canopy' },
  { type: 'canopy_arch', name: 'Козырёк арочный', category: 'structure', w: 2.2, d: 1.3, h: 0.45, color: '#6d7276', wallSnap: true, attached: true, elevation: 2.4, family: 'canopy' },
  { type: 'canopy_glass', name: 'Козырёк стеклянный на тягах', category: 'structure', w: 2.2, d: 1.3, h: 0.5, color: '#9aa1a8', wallSnap: true, attached: true, elevation: 2.4, family: 'canopy' },
  // ограждения: прямой участок, ставится по краю террасы, балкона, крыши; стыкуются в линию
  { type: 'railing', name: 'Ограждение: балясины', category: 'structure', w: 2.0, d: 0.06, h: 1.0, color: '#3d4146', family: 'railing', rail: 'bars' },
  { type: 'railing_wood', name: 'Ограждение: дерево', category: 'structure', w: 2.0, d: 0.06, h: 1.0, color: '#8a6a4a', family: 'railing', rail: 'wood' },
  { type: 'railing_glass', name: 'Ограждение: стекло', category: 'structure', w: 2.0, d: 0.06, h: 1.0, color: '#9aa1a8', family: 'railing', rail: 'glass' },
  { type: 'railing_lines', name: 'Ограждение: ригели', category: 'structure', w: 2.0, d: 0.06, h: 1.0, color: '#3d4146', family: 'railing', rail: 'horizontal' },
  { type: 'railing_forged', name: 'Ограждение: ковка', category: 'structure', w: 2.0, d: 0.06, h: 1.0, color: '#2f3134', family: 'railing', rail: 'forged' },
  { type: 'roof_window', name: 'Мансардное окно', category: 'structure', w: 0.78, d: 1.18, h: 0.12, color: '#4a4f55', roofMount: true },
  // дымоход идёт от пола своего этажа сквозь перекрытия и кровлю — высоту считает программа
  { type: 'chimney', name: 'Дымоход', category: 'structure', w: 0.5, d: 0.5, h: 3.0, color: '#8a5646', chimney: true },
  { type: 'carport', name: 'Навес односкатный (поликарбонат)', category: 'structure', w: 3.6, d: 6.0, h: 2.7, color: '#6d7276', outdoor: true, family: 'carport' },
  { type: 'carport_gable', name: 'Навес двускатный', category: 'structure', w: 3.6, d: 6.0, h: 3.0, color: '#6d5a48', outdoor: true, family: 'carport' },
  { type: 'carport_arch', name: 'Навес арочный', category: 'structure', w: 3.6, d: 6.0, h: 2.9, color: '#6d7276', outdoor: true, family: 'carport' },
  { type: 'carport_flat', name: 'Навес плоский', category: 'structure', w: 3.6, d: 6.0, h: 2.6, color: '#4b4f55', outdoor: true, family: 'carport' },
  { type: 'pergola', name: 'Пергола', category: 'structure', w: 3.6, d: 4.0, h: 2.6, color: '#8a6a4a', outdoor: true, family: 'carport' },
  // ворота и калитка участка: встают на линию забора, пролёт под ними размыкается
  { type: 'gate_swing', name: 'Ворота распашные', category: 'outdoor', w: 3.6, d: 0.12, h: 1.8, color: '#6f5a48', outdoor: true, fenceGate: true, family: 'gate' },
  { type: 'gate_slide', name: 'Ворота откатные', category: 'outdoor', w: 4.0, d: 0.12, h: 1.8, color: '#5c6b78', outdoor: true, fenceGate: true, family: 'gate' },
  { type: 'wicket', name: 'Калитка', category: 'outdoor', w: 1.0, d: 0.1, h: 1.8, color: '#6f5a48', outdoor: true, fenceGate: true },

  // Инженерия: layer — слой плана (электрика, сантехника, отопление);
  // marker — маленький значок не меньше markerPx пикселей на плане; ceiling — висит под потолком
  { type: 'socket', name: 'Розетка', category: 'mep', layer: 'electric', w: 0.08, d: 0.04, h: 0.08, color: '#f3f3f1', wallSnap: true, marker: true, elevation: 0.3 },
  { type: 'socket_double', name: 'Розетка двойная', category: 'mep', layer: 'electric', w: 0.16, d: 0.04, h: 0.08, color: '#f3f3f1', wallSnap: true, marker: true, elevation: 0.3 },
  { type: 'socket_kitchen', name: 'Розетка над столешницей', category: 'mep', layer: 'electric', w: 0.16, d: 0.04, h: 0.08, color: '#f3f3f1', wallSnap: true, marker: true, elevation: 1.1 },
  { type: 'switch', name: 'Выключатель', category: 'mep', layer: 'electric', w: 0.08, d: 0.04, h: 0.08, color: '#f3f3f1', wallSnap: true, marker: true, markerPx: [14, 14], elevation: 0.9 },
  { type: 'ceiling_light', name: 'Светильник потолочный', category: 'mep', layer: 'electric', w: 0.45, d: 0.45, h: 0.12, color: '#f6f1e2', marker: true, ceiling: true, lamp: true },
  { type: 'chandelier', name: 'Люстра', category: 'mep', layer: 'electric', w: 0.75, d: 0.75, h: 0.6, color: '#b08d57', marker: true, ceiling: true, lamp: true, lampAt: 0.3 },
  { type: 'pendant_light', name: 'Подвес над столом', category: 'mep', layer: 'electric', w: 0.4, d: 0.4, h: 1.0, color: '#3d4146', marker: true, ceiling: true, lamp: true, lampAt: 0.1 },
  { type: 'spot_light', name: 'Точечный светильник', category: 'mep', layer: 'electric', w: 0.1, d: 0.1, h: 0.04, color: '#f6f1e2', marker: true, ceiling: true, lamp: true },
  { type: 'wall_lamp', name: 'Бра', category: 'mep', layer: 'electric', w: 0.25, d: 0.15, h: 0.22, color: '#f6f1e2', wallSnap: true, marker: true, markerPx: [16, 11], elevation: 1.8, lamp: true },
  { type: 'el_panel', name: 'Электрощит', category: 'mep', layer: 'electric', w: 0.4, d: 0.14, h: 0.5, color: '#c9ccd0', wallSnap: true, elevation: 1.4 },
  { type: 'water_point', name: 'Вывод воды', category: 'mep', layer: 'plumbing', w: 0.1, d: 0.08, h: 0.1, color: '#2f7fd1', wallSnap: true, marker: true, markerPx: [15, 15], elevation: 0.5 },
  { type: 'sewer_point', name: 'Вывод канализации', category: 'mep', layer: 'plumbing', w: 0.12, d: 0.12, h: 0.12, color: '#7a5b44', wallSnap: true, marker: true, markerPx: [15, 15], elevation: 0 },
  { type: 'floor_drain', name: 'Трап в полу', category: 'mep', layer: 'plumbing', w: 0.15, d: 0.15, h: 0.01, color: '#9aa1a8', marker: true },
  { type: 'water_heater', name: 'Водонагреватель', category: 'mep', layer: 'plumbing', w: 0.45, d: 0.45, h: 0.85, color: '#eef0f2', wallSnap: true, elevation: 1.1 },
  { type: 'radiator', name: 'Радиатор', category: 'mep', layer: 'heating', w: 1.0, d: 0.1, h: 0.55, color: '#f3f3f1', wallSnap: true, elevation: 0.12 },
  { type: 'towel_rail', name: 'Полотенцесушитель', category: 'mep', layer: 'heating', w: 0.5, d: 0.1, h: 0.8, color: '#c8ccd1', wallSnap: true, elevation: 0.9 },

  // Своя модель .glb — в каталоге не показывается, ставится кнопкой «Своя 3D-модель»
  { type: 'custom', name: 'Своя 3D-модель', category: 'custom', w: 1, d: 1, h: 1, color: '#b8c4d0', hidden: true },

  // Участок
  { type: 'tree', name: 'Дерево лиственное', category: 'outdoor', w: 4.5, d: 4.5, h: 6.5, color: '#6f9d4f', outdoor: true },
  { type: 'conifer', name: 'Ель / сосна', category: 'outdoor', w: 3, d: 3, h: 7, color: '#3f6f4a', outdoor: true },
  { type: 'fruit_tree', name: 'Плодовое дерево', category: 'outdoor', w: 3.2, d: 3.2, h: 4, color: '#7fae58', outdoor: true },
  { type: 'bush', name: 'Куст', category: 'outdoor', w: 1.3, d: 1.3, h: 1.1, color: '#6b9a52', outdoor: true },
  { type: 'flowerbed', name: 'Клумба', category: 'outdoor', w: 2.0, d: 1.0, h: 0.35, color: '#d895b4', outdoor: true },
  { type: 'garden_bed', name: 'Грядка', category: 'outdoor', w: 3.0, d: 1.2, h: 0.25, color: '#8a6a4f', outdoor: true },
  { type: 'greenhouse', name: 'Теплица', category: 'outdoor', w: 3.0, d: 6.0, h: 2.3, color: '#d9ecf2', outdoor: true },
  { type: 'gazebo', name: 'Беседка', category: 'outdoor', w: 3.5, d: 3.5, h: 2.9, color: '#a77a52', outdoor: true },
  { type: 'bench', name: 'Скамейка', category: 'outdoor', w: 1.6, d: 0.55, h: 0.85, color: '#9a6b47', outdoor: true },
  { type: 'bbq', name: 'Мангал', category: 'outdoor', w: 1.0, d: 0.5, h: 0.95, color: '#3b3c3e', outdoor: true },
  { type: 'pool', name: 'Бассейн', category: 'outdoor', w: 6, d: 3, h: 0.15, color: '#5fb0d8', outdoor: true },
  { type: 'car', name: 'Автомобиль', category: 'outdoor', w: 4.6, d: 1.85, h: 1.5, color: '#556b8a', outdoor: true },
  { type: 'playground', name: 'Детская площадка', category: 'outdoor', w: 3, d: 2.5, h: 2.4, color: '#e2a446', outdoor: true },
  { type: 'height_mark', name: 'Отметка высоты земли', category: 'outdoor', w: 0.9, d: 0.9, h: 0.01, color: '#b4532a', outdoor: true, heightMark: true },
  { type: 'well', name: 'Колодец', category: 'outdoor', w: 1.2, d: 1.2, h: 1.6, color: '#9b938a', outdoor: true },

  // большие наборы — в своих файлах, вместе с ценами и знаками на плане
  ...CATALOG_HOME,
  ...CATALOG_YARD,
  ...CATALOG_TOWER,
  ...CATALOG_TRADE,
  ...CATALOG_ARCH,
  ...CATALOG_MONUMENTS,
];

const BY_TYPE = new Map(CATALOG.map((c) => [c.type, c]));

export function catalogItem(type) {
  return BY_TYPE.get(type) || null;
}

/** Часть здания, а не мебель: конструкции и архитектурные элементы. Не прячется со слоем мебели. */
export const isBuildingPart = (type) => ['structure', 'arch'].includes(BY_TYPE.get(type)?.category);

/** Виды одного предмета (козырьки, навесы, ограждения, ворота): { type: название } или null. */
export function familyOptions(type) {
  const fam = BY_TYPE.get(type)?.family;
  if (!fam) return null;
  return Object.fromEntries(CATALOG.filter((c) => c.family === fam).map((c) => [c.type, c.name]));
}
