/**
 * Бизнес- и торговые центры городов — такие же записи, как в landmarks.js, и уточнения к зданиям карты. Без DOM.
 *
 * Облик взят с фотографий и проектов застройщиков; снимков самих в проекте нет. Где фотографий не нашлось, у здания только
 * вывеска и обычный для его вида фасад, и в about это сказано: выдуманных колонн и куполов здесь быть не должно.
 */

/** Центр, чей фасад мы не видели: вывеска на уличной стороне, остальное — обычное. */
const signed = ({ sign, sides = null, h = 2, color = '#f4f4f1', plate = '#2f4a63', note = '', params, ...m }) => ({
  angle: 0,
  parts: 'slabs',
  ...m,
  about: m.about || `${note ? `${note} ` : ''}Облик условный: фотографий фасада в открытых источниках не нашлось.`,
  patch: { name: m.name, look: 'glass', ...m.patch },
  params: { signs: (sides || [m.front]).map((dir) => ({ dir, text: sign, h, color, plate })), cornice: { out: 0.4, h: 0.7, color: '#dfe2e2' }, ...params },
});

const STONE = '#ded4c3';

export const BISHKEK_CENTERS = [
  {
    key: 'maximum',
    name: 'Бизнес-центр «Максимум»',
    about: 'Пять этажей на Турусбекова, 109/1: внизу красный камень и высокие арочные окна, вверху — светлые простенки и бирюзовое стекло.',
    building: '73a245794356',
    x: -1446.5, y: -493.9, angle: 0,
    patch: { name: 'Бизнес-центр «Максимум»', floors: 5, height: 20, look: 'glass', color: '#6fb0b4', kind: 'office' },
    front: 'E',
    parts: 'slabs',
    params: {
      fins: [
        { step: 7.2, w: 2.9, out: 0.5, color: '#a5604f', to: -9 },
        { step: 7.2, w: 1.5, out: 0.35, color: '#c9cec6', from: 12 },
      ],
      bands: { out: 0.6, h: 2.2, color: '#a5604f', from: 3, every: 9 },
      cornice: { out: 1.3, h: 1.3, color: '#a9b0ac' },
    },
  },
  {
    key: 'maximumPlus',
    name: 'Бизнес-центр «Максимум +»',
    about: 'Офисы и апартаменты на Турусбекова, 109/3, открыты в 2016 году. Светлый камень, карниз, балконы на торце.',
    building: '149287fe943d',
    x: -1448.6, y: -437.1, angle: 0,
    patch: { name: 'Бизнес-центр «Максимум +»', floors: 8, height: 28, look: 'public', color: '#d9cbb9', kind: 'office' },
    front: 'E',
    parts: 'slabs',
    params: {
      bands: [{ out: 0.25, h: 0.5, color: '#efe7da', from: 2, every: 9 }, { out: 0.35, h: 0.6, color: '#efe7da', from: 7, every: 9 }],
      cornice: { out: 1, h: 1, color: '#efe7da' },
      fins: { step: 5.4, w: 0.9, out: 0.22, color: '#e6dbca', from: 7.4, to: -4 },
      boxes: [1, 2, 3, 4, 5, 6].map((f) => ({ dir: 'E', s: 0, o: 0.75, w: 5, d: 1.42, y0: f * 3.5 - 0.1, y1: f * 3.5 + 0.95, color: '#e3c98f' })),
    },
  },
  {
    key: 'tommi',
    name: 'Торговый центр Tommi Mall',
    about: 'Торговый центр на Токомбаева: светлый камень, узкие высокие окна, посередине — тёмный портал.',
    building: 'c26580eb8294',
    x: 1213.6, y: 6213.9, angle: 0,
    patch: { name: 'Торговый центр Tommi Mall', floors: 3, height: 15, look: 'glass', color: '#56707f', kind: 'retail' },
    front: -51,
    parts: 'slabs',
    params: {
      fins: { step: 4.4, w: 3.1, out: 0.3, color: '#e3d8c6' },
      bands: { out: 0.32, h: 1.1, color: '#e3d8c6' },
      cornice: { out: 0.45, h: 2, color: '#e9dfce' },
      boxes: [
        { dir: -51, s: -11, o: 1.2, w: 2.2, d: 2.4, y0: 0, y1: 18, color: '#4a3230' },
        { dir: -51, s: 11, o: 1.2, w: 2.2, d: 2.4, y0: 0, y1: 18, color: '#4a3230' },
        { dir: -51, s: 0, o: 1.2, w: 19.8, d: 2.38, y0: 14.6, y1: 17.98, color: '#4a3230' },
        { dir: -51, s: 0, o: 0.8, w: 19.8, d: 0.8, y0: 6.4, y1: 9.6, color: '#d3c7b4' },
        { dir: -51, s: 0, o: 0.8, w: 19.8, d: 0.7, y0: 9.62, y1: 14.58, color: '#6f9fbe', grid: '#33424d' },
        { dir: -51, s: 0, o: 3, w: 27, d: 5.8, y0: 5, y1: 6.38, color: '#4a3230' },
      ],
      signs: [{ dir: -51, text: 'TOMMI', h: 3, s: 33, roof: true, color: '#4a55d6' }],
    },
  },
  {
    key: 'monolit',
    name: 'Бизнес-центр Monolit',
    about: 'Девять этажей синего стекла и белая стена с вывеской сверху вниз. Построен в 2019 году для строительных компаний; рядом — двухэтажный торговый корпус.',
    building: 'b64a0063574f',
    x: 2288, y: 1168.4, angle: 0,
    patch: { name: 'Бизнес-центр Monolit', floors: 9, height: 33, look: 'glass', color: '#3d5fae', kind: 'office' },
    front: 'E',
    parts: 'slabs',
    params: {
      bands: { out: 0.2, h: 0.35, color: '#dfe5ee', from: 2 },
      cornice: { out: 0.3, h: 0.9, color: '#e8eaec' },
      boxes: [
        { dir: 'E', s: 19.3, o: 0.55, w: 4.4, d: 1.9, y0: 0, y1: 35.5, color: '#eceded' },
        { dir: 'E', s: -8, o: 0.4, w: 5, d: 1.2, y0: 7.4, y1: 35, color: '#e4e6e8' },
        { dir: 'E', s: -8, o: -6, w: 12, d: 9, y0: 0, y1: 4, color: '#dfe1e3', up: true },
      ],
      signs: [{ dir: 'E', text: 'MONOLIT', s: 19.3, o: 1.5, y: 27, h: 1.9, color: '#3a3f45', down: true }],
    },
  },
  {
    key: 'soho',
    name: 'Бизнес-центр SOHO',
    about: 'Десятиэтажный апарт-отель с офисами на Байтик Баатыра, 70: бежевые и коричневые плиты, тёмные окна, навес из реек над верхним этажом.',
    building: '4a22e6c86a49',
    x: 472.8, y: 2393.8, angle: 0,
    patch: { name: 'Бизнес-центр SOHO', floors: 10, height: 34, look: 'public', color: '#c3a684', kind: 'office' },
    front: 'E',
    parts: 'slabs',
    params: {
      bands: [{ out: 0.12, h: 1.05, color: '#e6e0d4', from: 2, to: 1 }, { out: 0.7, h: 1.1, color: '#e6e0d4', from: 9 }],
      cornice: { out: 1.9, h: 0.25, color: '#c9ccca', lift: 0.3 },
      fins: { step: 3.6, w: 0.8, out: 0.24, color: '#6f523c', to: -27.4 },
      boxes: [
        { dir: 'E', s: -1.6, o: 0.8, w: 1.5, d: 1.58, y0: 4, y1: 37, color: '#6f523c' },
        { dir: 'E', s: 1.4, o: 0.9, w: 1.5, d: 1.78, y0: 4, y1: 38, color: '#e6e0d4' },
        { dir: 'E', s: 0, o: -14, w: 9, d: 15, y0: 0.05, y1: 3, color: '#7d5c43', up: true },
      ],
    },
  },
  {
    key: 'destination',
    name: 'Бизнес-центр Destination Kyrgyzstan',
    about: 'Восемь этажей светлых плит с серыми вставками у окон, низ обшит рейками под дерево. Исанова, 105/3.',
    building: '68ed234a6e20',
    x: -935.5, y: -202.4, angle: 0,
    patch: { name: 'Бизнес-центр Destination Kyrgyzstan', floors: 8, height: 27, look: 'public', color: '#e2ddd0', kind: 'office' },
    front: 'W',
    parts: 'slabs',
    params: {
      bands: { out: 0.1, h: 1, color: '#a3a7a8', every: 2, from: 2 },
      cornice: { out: 0.2, h: 1.6, color: '#b9bcbb' },
      boxes: [
        { dir: 'W', s: 1.5, o: 0.6, w: 3.4, d: 1.18, y0: 3.4, y1: 28.2, color: '#ece8dd' },
        { dir: 'W', s: -5.6, o: 0.12, w: 3, d: 0.3, y0: 0.05, y1: 3, color: '#8a4f35' },
      ],
    },
  },
  {
    key: 'binokl',
    name: 'Бизнес-центр Binokl',
    about: 'Семь этажей на Ахунбаева, 169: чёрные и белые плиты в шахматном порядке и круглые окна — отсюда и название.',
    building: 'feb89598fb29',
    x: -1092.1, y: 3584.2, angle: 0,
    patch: { name: 'Бизнес-центр Binokl', floors: 7, height: 25, look: 'public', color: '#e8e6e1', kind: 'office' },
    front: 'S',
    parts: 'slabs',
    params: {
      checks: {},
      cornice: { out: 0.25, h: 0.6, color: '#e8e6e1' },
      fins: { step: 5, w: 0.4, out: 0.2, color: '#23262b', to: -21.6 },
      signs: [{ dir: 'S', text: 'BINOKL', h: 1, y: 3.4, color: '#f2f6ff', plate: '#23262b' }],
    },
  },
  {
    key: 'steel',
    name: 'Бизнес-центр Steel',
    about: 'Светлый камень и тёмная мансарда с окнами-домиками, сбоку — стеклянный выступ. Горького, 108.',
    building: 'eb4ae9edaed1',
    x: 709.4, y: 2142.8, angle: 0,
    patch: { name: 'Бизнес-центр Steel', floors: 6, height: 21, look: 'public', color: '#e4ddcf', kind: 'office' },
    front: 'N',
    parts: 'slabs',
    params: {
      mansard: {},
      bands: { out: 0.15, h: 0.4, color: '#cfc7b8', from: 1, every: 9 },
      boxes: [2, 3, 4, 5].map((f) => ({ dir: 'E', s: -3, o: 0.7, w: 4, d: 1.36, y0: f * 3.5 - 0.15, y1: f * 3.5 + 0.9, color: '#3e444c' })),
      signs: [{ dir: 'N', text: 'STEEL', h: 1, y: 3.7, color: '#dfe6ec', plate: '#2f3a46' }],
    },
  },
  {
    key: 'premiumBc',
    name: 'Бизнес-центр Premium',
    about: 'Угол Токтогула и Орозбекова: коричневый гранит широкими полосами и чёрное стекло между ними.',
    building: '75dff4153ddd',
    x: -78.8, y: 442.4, angle: 0,
    patch: { name: 'Бизнес-центр Premium', floors: 8, height: 29, look: 'glass', color: '#3f4a55', kind: 'office' },
    front: 'N',
    parts: 'slabs',
    params: {
      fins: { step: 4.6, w: 2, out: 0.45, color: '#8d6c60', from: 3.6, to: -0.6 },
      bands: { out: 0.6, h: 0.9, color: '#6f544b', from: 1, every: 9 },
      cornice: { out: 0.7, h: 1, color: '#4d4a4c' },
      boxes: [{ dir: 'N', s: -3, o: -6, w: 6, d: 8, y0: 0.03, y1: 3, color: '#8a4b3c', up: true }],
    },
  },
  {
    key: 'royalBc',
    name: 'Бизнес-центр Royal',
    about: 'Двенадцать этажей синего стекла за медными рёбрами, которые отгибаются наверху; между этажами — чёрный мрамор. Абдумомунова, 282.',
    building: '4c80dd08ae72',
    x: -1034.7, y: -458.1, angle: 0,
    patch: { name: 'Бизнес-центр Royal', floors: 12, height: 43, look: 'glass', color: '#4f86a8', kind: 'office' },
    front: 'N',
    parts: 'slabs',
    params: {
      bands: { out: 0.2, h: 0.8, color: '#24252a' },
      fins: { step: 2.1, w: 0.4, out: 0.85, color: '#c88a63', from: 4, to: 2.2 },
      boxes: [
        { dir: 'N', s: -3.2, o: 0.6, w: 0.9, d: 1.9, y0: 3.4, y1: 46.4, color: '#24252a' },
        { dir: 'N', s: 3.2, o: 0.6, w: 0.9, d: 1.9, y0: 3.4, y1: 46.4, color: '#24252a' },
        { dir: 'N', s: 0, o: 0.5, w: 5.5, d: 1.8, y0: 38, y1: 46, color: '#5f8fae', grid: '#24252a' },
      ],
      signs: [{ dir: 'N', text: 'ROYAL', h: 1.1, o: 1.4, y: 42, color: '#f3f1ea' }],
    },
  },
  {
    key: 'alMusbah',
    name: 'Бизнес-центр Al Musbah',
    about: 'Серый камень: внизу широкие ленты окон, выше — балконы с коваными решётками. Суеркулова, 146/1.',
    building: '4f7d54e812f0',
    x: 1050.3, y: 4347.3, angle: 0,
    patch: { name: 'Бизнес-центр Al Musbah', floors: 9, height: 31, look: 'public', color: '#cfcfcc', kind: 'office' },
    front: 'N',
    parts: 'slabs',
    params: {
      bands: [{ out: 0.3, h: 1, color: '#dcdcd8', from: 1, to: 5 }, { out: 0.5, h: 0.6, color: '#dcdcd8', from: 4, every: 9 }],
      cornice: { out: 0.4, h: 1.6, color: '#d6d4cd' },
      boxes: [4, 5, 6, 7, 8].flatMap((f) => [-10, 0, 10].map((s) => ({ dir: 'N', s, o: 0.6, w: 5.4, d: 1.56, y0: (f * 31) / 9 - 0.12, y1: (f * 31) / 9 + 0.85, color: '#55585c' }))),
    },
  },
  {
    key: 'ololo',
    name: 'ololoPlanet',
    about: 'Центр творческих и цифровых компаний на Юнусалиева, 80: два корпуса из тёмного стекла и белый с терракотовыми полосами, между ними — открытые галереи.',
    building: 'e5f4e49f8c38',
    x: 1626.2, y: 3012.5, angle: 0,
    patch: { name: 'ololoPlanet', floors: 5, height: 20, look: 'glass', color: '#4a6076', kind: 'office' },
    front: 'W',
    parts: 'slabs',
    params: {
      bands: { out: 0.12, h: 0.35, color: '#2b323a' },
      boxes: [
        { dir: 'W', s: -15.6, o: 0.6, w: 10, d: 1.18, y0: 4, y1: 20.8, color: '#5a7691', grid: '#232a32' },
        { dir: 'W', s: 0, o: 1.2, w: 9.6, d: 2.38, y0: 6, y1: 20.8, color: '#5a7691', grid: '#232a32' },
        ...[7.9, 11.8, 15.7].map((y) => ({ dir: 'W', s: -7.7, o: 0.45, w: 5.7, d: 0.88, y0: y, y1: y + 1, color: '#ece9e2' })),
        ...[7.9, 11.8, 15.7].map((y) => ({ dir: 'W', s: 7.7, o: 0.45, w: 5.7, d: 0.88, y0: y, y1: y + 1, color: '#ece9e2' })),
        ...[11.2, 13, 14.8, 16.6, 18.4, 20.1].map((s, i) => ({ dir: 'W', s, o: 0.35, w: 1.1, d: 0.68, y0: 0.4, y1: 20.6, color: i % 2 ? '#a85f45' : '#ece9e2' })),
      ],
    },
  },
  {
    key: 'zapad',
    name: 'Бизнес-центр «Запад»',
    about: 'Тёмно-серое стекло над полосатым каменным низом, у входа — стальная ферма с вывеской. Турусбекова, 13.',
    building: 'c63cc47546f5',
    x: -1579.4, y: 784.3, angle: 0,
    patch: { name: 'Бизнес-центр «Запад»', floors: 10, height: 34, look: 'glass', color: '#5b636d', kind: 'office' },
    front: 'W',
    parts: 'slabs',
    params: {
      fins: { step: 5.8, w: 1.6, out: 0.3, color: STONE, from: 10.2 },
      bands: [{ out: 0.35, h: 0.8, color: '#a98f78', from: 1, every: 9 }, { out: 0.4, h: 0.9, color: STONE, from: 3, every: 9 }],
      cornice: { out: 0.6, h: 1, color: STONE },
      boxes: [2.6, 7.8].map((s) => ({ dir: 'W', s, o: 1.6, w: 0.5, d: 0.5, y0: 0, y1: 13, color: '#7d8790' })).concat(
        [4.4, 7.2, 10, 12.6].map((y) => ({ dir: 'W', s: 5.2, o: 1.6, w: 4.7, d: 0.3, y0: y, y1: y + 0.3, color: '#7d8790' })),
      ),
      signs: [{ dir: 'W', text: 'ЗАПАД', s: 5.2, h: 0.9, o: 1.55, y: 5.4, color: '#2f6f9c', plate: '#e7eaec' }],
    },
  },
  {
    key: 'alaArcha',
    name: 'Торговый центр «Ала-Арча»',
    about: 'Три высоких этажа на углу Айтматова и Токомбаева, открыт в 2018 году. Глухие стены из жёлтых плит в белых скруглённых рамах, между ними — тёмное стекло.',
    building: '03edbb7c65ba',
    x: -1617.1, y: 5250.1, angle: 0,
    patch: { name: 'Торговый центр «Ала-Арча»', floors: 3, height: 21, look: 'glass', color: '#5f6e7c', kind: 'retail' },
    front: 'N',
    parts: 'slabs',
    params: {
      panels: [
        { dir: 'N', s: -20.5, w: 33, y0: 4.6, y1: 21, color: '#dea32c', light: '#ecc878', dark: '#454a53', rim: '#e9ebec' },
        { dir: 'N', s: 19.5, w: 33, y0: 4.6, y1: 21, color: '#dea32c', light: '#ecc878', dark: '#454a53', rim: '#e9ebec' },
        { dir: 'E', s: 0, w: 46, y0: 4.6, y1: 21, color: '#dea32c', light: '#ecc878', dark: '#454a53', rim: '#e9ebec' },
        { dir: 'W', w: 29, y0: 4.6, y1: 21, color: '#f0dc8c', light: '#e6c33c' },
      ],
      boxes: [
        { dir: 'N', s: 40.6, o: -0.8, w: 4.4, d: 4.4, y0: 0, y1: 25, color: '#454a53' },
        { dir: 'N', s: -31, o: 1.15, w: 9.5, d: 0.6, y0: 15, y1: 21.6, color: '#c3c8cd' },
      ],
      cornice: { out: 0.3, h: 0.8, color: '#454a53' },
      signs: [{ dir: 'N', text: 'АЛА АРЧА', h: 1.15, s: -31, o: 1.45, y: 16.4, color: '#3c4668' }],
    },
  },
  {
    key: 'gum',
    name: 'ГУМ «Чынар»',
    about: 'Семь этажей на углу Чуй и Шопокова, открыт в 2017 году: внизу чёрный камень и витрины, выше — светлые плиты с ровной сеткой окон.',
    building: '80eb94cc06ac',
    x: 878.6, y: 111.1, angle: 0,
    patch: { name: 'ГУМ «Чынар»', address: 'Чуй проспект, 302', floors: 7, height: 29, look: 'public', color: '#dededa', kind: 'retail' },
    front: 'N',
    parts: 'slabs',
    params: {
      fins: { step: 6, w: 3.2, out: 0.35, color: '#23262a', to: -21.4 },
      bands: [{ out: 0.55, h: 1.3, color: '#23262a', from: 1, every: 9 }, { out: 0.7, h: 1.1, color: '#f0f0ee', from: 2, every: 9 }],
      cornice: { out: 0.35, h: 0.9, color: '#e9e9e6' },
      boxes: [{ dir: 'N', s: 0, o: 1.4, w: 26, d: 2.78, y0: 5.2, y1: 9.4, color: '#5b87aa', grid: '#23262a' }],
      signs: [{ dir: 'N', text: 'ГУМ', h: 3.4, y: 22.5, color: '#b3322c', plate: '#f0f0ee' }, { dir: 'E', text: 'ГУМ', h: 3.4, y: 22.5, color: '#b3322c', plate: '#f0f0ee' }],
    },
  },
  {
    key: 'tsum2',
    name: 'ЦУМ 2',
    about: 'Второй корпус ЦУМа на Шопокова: полосы синего стекла и серых панелей, между ними белые пилоны.',
    building: '1d69d10e4cdf',
    x: 885.8, y: -106.1, angle: 0,
    patch: { name: 'ЦУМ 2', floors: 6, height: 25, look: 'glass', color: '#3f6ea8', kind: 'retail' },
    front: 'E',
    parts: 'slabs',
    params: {
      fins: [
        { step: 11.6, w: 5.4, out: 0.3, color: '#6b7074', from: 4.4 },
        { step: 5.8, w: 0.9, out: 0.75, color: '#e8eaeb', from: 4.4, to: 0.6 },
      ],
      bands: { out: 1, h: 1.6, color: '#eef0f1', from: 1, every: 9 },
      cornice: { out: 0.4, h: 0.8, color: '#6b7074' },
      boxes: [
        { dir: 'E', s: -8, o: 1.3, w: 2, d: 2.6, y0: 0, y1: 26.4, color: '#e8eaeb' },
        { dir: 'E', s: 8, o: 1.3, w: 2, d: 2.6, y0: 0, y1: 26.4, color: '#e8eaeb' },
        { dir: 'E', s: 0, o: 0.95, w: 13.9, d: 1.7, y0: 5.2, y1: 25.8, color: '#5b6064' },
      ],
      signs: [{ dir: 'E', text: 'ЦУМ 2', h: 2.8, o: 1.8, y: 18, color: '#f4f4f1' }],
    },
  },
  {
    key: 'tashRabat',
    name: 'Торговый центр «Таш Рабат»',
    about: 'Длинный торговый центр на улице Анкара: светлые плиты с афишами и терракотовый портал с верхом-дугой.',
    building: '7247fd80df14',
    x: 1170.5, y: 2110.1, angle: 0,
    patch: { name: 'Торговый центр «Таш Рабат»', floors: 3, height: 13, look: 'glass', color: '#6d8492', kind: 'retail' },
    front: 'S',
    parts: 'slabs',
    params: {
      fins: [
        { step: 8.6, w: 8, out: 0.3, color: '#cbc8c4', from: 4.2 },
        { step: 8.6, w: 1.1, out: 0.6, color: '#b9b6b2' },
      ],
      bands: { out: 0.5, h: 1, color: '#45474b', from: 1, every: 9 },
      cornice: { out: 0.7, h: 0.8, color: '#b9b6b2' },
      portals: [{ dir: 'S', s: 0, o: 0.8, w: 20, d: 1.6, y0: 4.4, y1: 13.2, rise: 3, color: '#c4532b' }],
      boxes: [
        { dir: 'S', s: 0, o: 1.65, w: 13, d: 0.12, y0: 5.4, y1: 10.6, color: '#e9ecec' },
        ...[[-38.25, '#d8e4e6'], [-29.75, '#b7c3c9'], [-21.25, '#2f4f5a'], [-12.75, '#d9c7b0'], [12.75, '#c9d8d4'], [21.25, '#d8b7a8'], [29.75, '#3f5866'], [38.25, '#dfe3df']].map(([s, color]) => (
          { dir: 'S', s, o: 0.42, w: 5.4, d: 0.3, y0: 5.4, y1: 11.6, color })),
      ],
      canopies: [{ dir: 'S', w: 16, out: 5, h: 3.6, thick: 0.4, posts: 2, color: '#45474b' }],
      signs: [{ dir: 'S', text: 'ТАШРАБАТ', h: 1.6, o: 1.62, y: 11.6, color: '#f7f5f0' }],
    },
  },
  {
    key: 'karavan',
    name: 'Торговый центр «Караван»',
    about: 'Три этажа на Киевской, 128. Глухие светлые стены, чёрный каменный низ, а у входа под большим козырьком лежат золотистые верблюды. Облик — по снимку 2017 года.',
    building: 'cd40f319a88d',
    x: -817.8, y: 144.8, angle: 0,
    patch: { name: 'Торговый центр «Караван»', floors: 3, height: 14, look: 'glass', color: '#5f7480', kind: 'retail' },
    front: 'N',
    parts: 'slabs',
    params: {
      fins: [
        { step: 5.8, w: 5.7, out: 0.3, color: '#cbc7b6', from: 4.7 },
        { step: 5.8, w: 1.8, out: 0.35, color: '#2b2c30', to: -9.4 },
      ],
      cornice: { out: 0.4, h: 0.6, color: '#b9b5a4' },
      boxes: [
        { dir: 'N', s: 0, o: 2.6, w: 18, d: 5.18, y0: 4.7, y1: 7.6, color: '#cbc7b6' },
        { dir: 'N', s: -7.4, o: 1.6, w: 2, d: 3, y0: 0, y1: 4.69, color: '#2b2c30' },
        { dir: 'N', s: 7.4, o: 1.6, w: 2, d: 3, y0: 0, y1: 4.69, color: '#2b2c30' },
      ],
      camels: [{ dir: 'N', s: -7.4, o: 6.4, turn: -20 }, { dir: 'N', s: 7.4, o: 6.4, turn: 20 }],
      signs: [{ dir: 'N', text: 'CARAVAN', h: 1.6, o: 5.2, y: 5.3, color: '#b5332f' }],
    },
  },
  signed({
    key: 'bum', name: 'Торговый центр «БУМ»', sign: 'БУМ', h: 3, color: '#ffffff', plate: '#b3322c',
    note: 'Семь этажей на углу Фрунзе и Тимирязева: внизу бутики, выше — офисы. Сам центр называет себя «БУМ Запад».',
    building: 'a49605bf7ec2', x: -1953.1, y: -731, front: 'S', sides: ['S', 'E'], patch: { floors: 7, height: 28, kind: 'retail' },
  }),
  signed({
    key: 'atrium', name: 'Бизнес-центр «Атриум»', sign: 'АТРИУМ', note: 'Десять этажей на Калыка Акиева, 95.',
    building: '854c562bd316', x: -2070.8, y: -306.5, front: 'W', patch: { floors: 10, height: 34, kind: 'office' },
  }),
  signed({
    key: 'bc79', name: 'Бизнес-центр «79»', sign: '79', h: 3, note: 'Десять этажей с панорамными окнами на Исанова, 79.',
    building: 'a58e24889e56', x: -941.4, y: 182.3, front: 'W', patch: { floors: 10, height: 34, kind: 'office' },
  }),
  signed({
    key: 'meikin', name: 'Бизнес-центр «Мейкин»', sign: 'МЕЙКИН', note: 'Восемь этажей на углу Анкары и Фатьянова.',
    building: '7b3be40086aa', x: 170.2, y: 2061, front: 'S', patch: { floors: 8, height: 27, kind: 'office' },
  }),


  signed({
    key: 'bereketGrand', name: 'Торговый центр «Берекет Гранд»', sign: 'БЕРЕКЕТ ГРАНД', h: 2.4, note: 'Торговый центр у Ошского рынка, Чуй, 204; этажность — по объявлениям.',
    building: '1dc288014154', x: -2937.7, y: -108.5, front: 'N', patch: { floors: 3, height: 14, kind: 'retail' },
  }),

  signed({
    key: 'alamedinGrand', name: 'Торговый центр «Аламедин Гранд»', sign: 'АЛАМЕДИН ГРАНД', h: 2.4, about: 'Три этажа у Аламединского рынка. Синие пилоны и купол — по снимку с воздуха, их места приблизительные.',
    building: '7faf4c43f1e7', x: 2688, y: -1189.2, front: 'W', patch: { floors: 3, height: 13, kind: 'retail', color: '#c9ced0' },
    params: {
      boxes: [-46, -22, 22, 46].map((s) => ({ dir: 'W', s, o: 0.6, w: 3.4, d: 1.4, y0: 4, y1: 14.5, color: '#0a4fa8' })),
      tops: [{ dir: 'W', s: 38, o: -12, w: 13, h: 5.5, y: 1.6, color: '#186fc1' }],
    },
  }),

  signed({
    key: 'seoulPlaza', name: 'Торговый центр Seoul Plaza', sign: 'SEOUL PLAZA', h: 1.8, note: 'Пять этажей в 7-м микрорайоне.',
    building: '7256728486de', x: 1310.2, y: 4621.3, front: 'N', patch: { floors: 5, kind: 'retail' },
  }),
];

export const KARAKOL_CENTERS = [
  signed({
    key: 'tsumKarakol', name: 'ЦУМ Каракола', sign: 'ЦУМ', h: 2.6, plate: '#7b2f3a', note: 'Главный магазин города на углу Токтогула.',
    building: '223c46556d2f', x: -26.8, y: -186.8, front: 48, patch: { floors: 4, height: 17, kind: 'retail' },
  }),
];

/**
 * Бизнес-центры, про которые известны только название и этажность: [здание, название, этажей, x, y]. Без вывесок и украшений.
 * 0 — этажность оставить как на карте.
 */
const OFFICES = {
  bishkek: [
    ['6357d0a5829d', 'Бизнес-центр Lotus', 10, -1144, -527],
    ['fc3615377e4a', 'Бизнес-центр «Адмирал»', 0, -1248, 376],
    ['ab72440cdcb2', 'Бизнес-центр «Альтаир»', 11, -54, 949],
    ['153c007a2ce0', 'Бизнес-центр DaKar', 10, 1394, 451],
    ['2a84aa4a5a10', 'Бизнес-центр «Шар»', 6, -1278, -378],
    ['e6483a6c02ff', 'Бизнес-центр «Ордо»', 8, 600, 333],
    ['55d6b6ba4375', 'Бизнес-центр Liverpool', 10, -712, -160],
    ['6345dbfa696d', 'Бизнес-центр «Чынар»', 7, -2162, -27],
    ['d5834f31e2f3', 'Бизнес-центр «Берекет»', 0, -3300, -121],
    ['0d6f3c265237', 'Бизнес-центр «Каухар»', 5, 1148, 4378],
    ['8e7b7d54a633', 'Бизнес-центр «Энергия»', 7, 1588, 3571],
    ['c31f200c7b1a', 'Business Studio', 0, 664, 474],
  ],
};

/** Они же для поиска: [{ name, x, y }]. */
export const cityOffices = (cityId) => (OFFICES[cityId] || []).map(([, name, , x, y]) => ({ name, x, y }));

/** Уточнения к зданиям города: id → поля. */
export const cityFacts = (cityId) =>
  new Map((OFFICES[cityId] || []).map(([id, name, floors]) => [id, { name, kind: 'office', kindGuess: false, ...(floors && { floors, est: 0, height: 0, floorsGuess: false }) }]));
