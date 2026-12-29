/**
 * «Архитектура»: колонны, балки, арки, купола, фронтоны — из чего складывают историческое или деловое здание.
 * Каталог, цены и знаки для плана; 3D-модели — view3d/builders/itemsArch.js.
 *
 * props   — свойства и их значения по умолчанию (itemProps.js), forms / mats / range / labels — варианты и подписи;
 * onTop   — стоит на верху стен этажа: купол, шпиль, зенитный фонарь (высота считается от верха стен);
 * toGround — на первом этаже продолжается вниз до земли (портик, эркер, контрфорс);
 * sizes   — размеры вида, если они не такие, как у предмета в каталоге;
 * bearing — несёт перекрытие: выделяется вместе с несущими стенами;
 * attached — ставится снаружи дома, вплотную к стене.
 */
const arch = (type, name, w, d, h, color, more = {}) => ({ type, name, category: 'arch', w, d, h, color, ...more });

const MARBLE = '#ece7dc';
const PLASTER = '#f2ede2';
const CONCRETE = '#b9b6af';
const WOOD = '#8f6440';
const STEEL = '#5b636a';
const STONES = ['marble', 'granite', 'redgranite', 'sandstone', 'plaster', 'concrete', 'wood'];
const WALLS = ['plaster', 'sandstone', 'brick', 'granite', 'marble', 'concrete', 'tile'];
const DOMES = ['copper', 'gold', 'steel', 'tile', 'concrete', 'plaster'];
const ARCHES = { round: 'Полукруглая', pointed: 'Стрельчатая', eastern: 'Восточная', segment: 'Лучковая', flat: 'Прямая перемычка' };
const column = { family: 'arch_column', bearing: true };

export const CATALOG_ARCH = [
  arch('arch_column', 'Колонна круглая', 0.5, 0.5, 3, MARBLE, { ...column, props: { order: 'doric', flutes: true, material: 'marble' }, mats: STONES }),
  arch('arch_pier', 'Колонна квадратная', 0.45, 0.45, 3, PLASTER, {
    ...column,
    props: { form: 'square', extra: true, material: 'plaster' },
    forms: { square: 'Квадратная', octagon: 'Восьмигранная' },
    labels: { extra: 'База и капитель' },
    mats: [...STONES, 'brick'],
  }),
  arch('arch_rc_column', 'Колонна железобетонная', 0.4, 0.4, 3, CONCRETE, {
    ...column,
    props: { form: 'square', material: 'concrete' },
    forms: { square: 'Квадратная', round: 'Круглая' },
    mats: ['concrete', 'plaster'],
  }),
  arch('arch_steel_column', 'Колонна стальная', 0.3, 0.3, 3, STEEL, {
    ...column,
    props: { form: 'ibeam', material: 'steel' },
    forms: { ibeam: 'Двутавр', tube: 'Труба', cross: 'Крестовая' },
    mats: ['steel', 'bronze'],
  }),
  arch('arch_mushroom', 'Колонна-гриб', 1.8, 1.8, 3, CONCRETE, {
    ...column,
    props: { form: 'round', material: 'concrete' },
    forms: { round: 'Круглая шляпка', square: 'Квадратная шляпка' },
    mats: ['concrete', 'plaster', 'marble'],
  }),
  arch('arch_pilaster', 'Пилястра', 0.5, 0.16, 3, PLASTER, { wallSnap: true, props: { order: 'doric', flutes: false, material: 'plaster' }, mats: STONES }),
  arch('arch_colonnade', 'Колоннада', 6, 0.7, 4, MARBLE, {
    bearing: true,
    sizes: { semi: { d: 3 } },
    props: { form: 'line', order: 'doric', flutes: true, count: 5, material: 'marble' },
    forms: { line: 'Прямая', semi: 'Полукруглая' },
    range: [2, 24],
    labels: { count: 'Колонн' },
    mats: STONES,
  }),
  arch('arch_beam', 'Балка', 4, 0.25, 0.35, WOOD, {
    elevation: 2.45,
    sizes: { haunch: { h: 0.5 }, bracket: { h: 0.6 } },
    props: { form: 'beam', material: 'wood' },
    forms: { beam: 'Прямоугольная', ibeam: 'Двутавр', haunch: 'С вутами', bracket: 'С подкосами' },
    mats: ['wood', 'concrete', 'steel', 'plaster'],
  }),
  arch('arch_truss', 'Ферма', 8, 0.2, 1.6, STEEL, {
    elevation: 3,
    sizes: { parallel: { h: 1 } },
    props: { form: 'tri', count: 6, material: 'steel' },
    forms: { tri: 'Треугольная', parallel: 'С параллельными поясами', bow: 'Арочная' },
    range: [2, 20],
    labels: { count: 'Панелей' },
    mats: ['steel', 'wood'],
  }),
  arch('arch_arch', 'Арка', 2.6, 0.5, 3.2, PLASTER, {
    bearing: true,
    family: 'arch_arch',
    props: { form: 'round', material: 'plaster', extra: true },
    forms: ARCHES,
    labels: { extra: 'Наличник и замковый камень' },
    mats: WALLS,
  }),
  arch('arch_arcade', 'Аркада', 8, 0.5, 3.6, PLASTER, {
    bearing: true,
    props: { form: 'round', count: 3, material: 'plaster', extra: true },
    forms: ARCHES,
    range: [2, 16],
    labels: { count: 'Пролётов', extra: 'Наличники и карниз' },
    mats: WALLS,
  }),
  arch('arch_iwan', 'Восточная арка (айван)', 4.2, 1.2, 5.4, '#d6bf97', {
    bearing: true,
    family: 'arch_arch',
    props: { material: 'sandstone', extra: true },
    labels: { extra: 'Изразцовый пояс' },
    mats: WALLS,
  }),
  arch('arch_cornice', 'Карниз', 4, 0.4, 0.4, PLASTER, {
    wallSnap: true,
    attached: true,
    elevation: 2.7,
    props: { material: 'plaster', extra: true },
    labels: { extra: 'Сухарики' },
    mats: STONES,
  }),
  arch('arch_pediment', 'Фронтон', 4.5, 0.6, 1.2, PLASTER, {
    wallSnap: true,
    attached: true,
    elevation: 2.8,
    props: { form: 'triangle', material: 'plaster', extra: true },
    forms: { triangle: 'Треугольный', bow: 'Лучковый', broken: 'Разорванный' },
    labels: { extra: 'Медальон' },
    mats: STONES,
  }),
  arch('arch_portico', 'Портик с колоннами', 6, 2.6, 5, MARBLE, {
    bearing: true,
    wallSnap: true,
    attached: true,
    toGround: true,
    sizes: { flat: { h: 4.4 } },
    props: { form: 'pediment', order: 'ionic', flutes: true, count: 4, material: 'marble' },
    forms: { pediment: 'С фронтоном', flat: 'С балюстрадой' },
    range: [2, 12],
    labels: { count: 'Колонн' },
    mats: STONES,
  }),
  arch('arch_dome', 'Купол', 5, 5, 3.6, '#5f9c86', {
    onTop: true,
    elevation: 0.25,
    sizes: { onion: { h: 5.6 }, eastern: { h: 4.2 } },
    props: { form: 'half', extra: true, material: 'copper' },
    forms: { half: 'Полусфера', onion: 'Луковица', ribbed: 'Ребристый', eastern: 'Восточный' },
    labels: { extra: 'На барабане с окнами' },
    mats: DOMES,
  }),
  arch('arch_spire', 'Шпиль', 1.6, 1.6, 7, '#d2a63f', {
    onTop: true,
    elevation: 0.25,
    props: { form: 'oct', material: 'gold' },
    forms: { oct: 'Гранёный', round: 'Круглый', needle: 'Игла с шарами' },
    mats: DOMES,
  }),
  arch('arch_turret', 'Башенка угловая', 2.4, 2.4, 6.5, PLASTER, {
    toGround: true,
    attached: true,
    props: { form: 'round', material: 'plaster' },
    forms: { round: 'Круглая', octagon: 'Восьмигранная' },
    mats: WALLS,
  }),
  arch('arch_bay', 'Эркер', 2.8, 0.9, 2.95, PLASTER, {
    wallSnap: true,
    attached: true,
    toGround: true,
    props: { form: 'trapeze', material: 'plaster' },
    forms: { trapeze: 'Гранёный', rect: 'Прямоугольный', round: 'Полукруглый' },
    mats: WALLS,
  }),
  arch('arch_buttress', 'Контрфорс', 0.6, 1.4, 4, '#d6bf97', {
    bearing: true,
    wallSnap: true,
    attached: true,
    toGround: true,
    props: { form: 'step', material: 'sandstone' },
    forms: { step: 'Ступенчатый', slope: 'Наклонный' },
    mats: WALLS,
  }),
  arch('arch_rosette', 'Лепная розетка', 0.9, 0.9, 0.08, PLASTER, {
    ceiling: true,
    decor: true,
    props: { count: 12, material: 'plaster' },
    range: [6, 24],
    labels: { count: 'Лепестков' },
    mats: ['plaster', 'gold', 'wood'],
  }),
  arch('arch_balustrade', 'Балюстрада каменная', 3, 0.28, 0.95, MARBLE, {
    props: { form: 'vase', material: 'marble' },
    forms: { vase: 'Точёные балясины', square: 'Квадратные столбики' },
    mats: STONES,
  }),
  arch('arch_steps', 'Парадная лестница', 5, 2.2, 0.75, '#8d8883', {
    outdoor: true,
    attached: true,
    props: { form: 'side', count: 5, material: 'granite' },
    forms: { side: 'С тумбами по бокам', open: 'С трёх сторон', round: 'Полукруглая' },
    range: [2, 14],
    labels: { count: 'Ступеней' },
    mats: ['granite', 'redgranite', 'marble', 'sandstone', 'concrete'],
  }),
  arch('arch_glazed', 'Витражная стена', 5, 0.18, 4, STEEL, {
    props: { form: 'grid', count: 4, material: 'steel' },
    forms: { grid: 'Стойки и ригели', spider: 'Точечное крепление', slats: 'С ламелями от солнца' },
    range: [1, 20],
    labels: { count: 'Стёкол в ряд' },
    mats: ['steel', 'wood', 'bronze'],
  }),
  arch('arch_skylight', 'Зенитный фонарь', 3, 1.8, 0.9, STEEL, {
    onTop: true,
    elevation: 0.25,
    props: { form: 'ridge', count: 4, material: 'steel' },
    forms: { ridge: 'Двускатный', pyramid: 'Пирамида', vault: 'Полукруглый' },
    range: [2, 16],
    labels: { count: 'Стёкол по длине' },
    mats: ['steel', 'bronze', 'copper'],
  }),
  arch('arch_membrane', 'Навес-мембрана', 6, 6, 4, '#f4f2ea', {
    attached: true,
    props: { form: 'sail', material: 'membrane' },
    forms: { sail: 'Парус', cone: 'Шатёр' },
    mats: ['membrane'],
  }),
  arch('arch_vault', 'Свод', 4, 5, 2.2, PLASTER, {
    elevation: 2.4,
    props: { form: 'barrel', material: 'plaster' },
    forms: { barrel: 'Цилиндрический', cross: 'Крестовый', sail: 'Парусный' },
    mats: ['plaster', 'brick', 'concrete', 'sandstone', 'wood'],
  }),
];

/** Ориентировочные цены за штуку каталожного размера, сом (Кыргызстан). */
export const PRICES_ARCH = {
  arch_column: 48000,
  arch_pier: 32000,
  arch_rc_column: 14000,
  arch_steel_column: 16000,
  arch_mushroom: 38000,
  arch_pilaster: 9500,
  arch_colonnade: 320000,
  arch_beam: 12000,
  arch_truss: 58000,
  arch_arch: 42000,
  arch_arcade: 140000,
  arch_iwan: 260000,
  arch_cornice: 8500,
  arch_pediment: 46000,
  arch_portico: 480000,
  arch_dome: 620000,
  arch_spire: 130000,
  arch_turret: 420000,
  arch_bay: 145000,
  arch_buttress: 28000,
  arch_rosette: 3500,
  arch_balustrade: 21000,
  arch_steps: 65000,
  arch_glazed: 260000,
  arch_skylight: 120000,
  arch_membrane: 210000,
  arch_vault: 95000,
};

const TAU = Math.PI * 2;

function fs(ctx) {
  ctx.fill();
  ctx.stroke();
}

function rect(ctx, x0, y0, x1, y1) {
  ctx.beginPath();
  ctx.rect(x0, y0, x1 - x0, y1 - y0);
}

function ell(ctx, rx, ry, x = 0, y = 0) {
  ctx.beginPath();
  ctx.ellipse(x, y, Math.max(1e-4, rx), Math.max(1e-4, ry), 0, 0, TAU);
}

function line(ctx, x0, y0, x1, y1) {
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.stroke();
}

function poly(ctx, pts) {
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
}

const dashed = (ctx, fn) => {
  ctx.save();
  ctx.setLineDash?.([0.12, 0.08]);
  fn();
  ctx.restore();
};

/** Сечение несущей колонны на плане залито тёмным, как стены. */
function cut(ctx, draw) {
  ctx.save();
  ctx.fillStyle = 'rgba(52, 58, 64, 0.72)';
  draw();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

const roundSpot = (ctx, x, y, r) => cut(ctx, () => ell(ctx, r, r, x, y));

/** Места колонн на плане: прямой ряд или полукруг вокруг середины задней стороны. */
export function colonnadeSpots(w, d, form, count, r) {
  if (form !== 'semi') return Array.from({ length: count }, (_, i) => ({ x: -w / 2 + r + ((w - 2 * r) * i) / Math.max(1, count - 1), y: 0, a: 90 }));
  return Array.from({ length: count }, (_, i) => {
    const a = Math.PI * (1 - i / Math.max(1, count - 1));
    return { x: Math.cos(a) * (w / 2 - r), y: -d / 2 + r + Math.sin(a) * (d - 2 * r), a: (Math.atan2(Math.sin(a) * w, Math.cos(a) * d) * 180) / Math.PI };
  });
}

/** Полуширина колонны колоннады: по глубине прямого ряда, у полукруглой — по высоте. */
export const colonnadeRadius = (it, form) => (form === 'semi' ? Math.min(0.35, it.h * 0.075, it.d * 0.2) : Math.min(it.d / 2, it.h * 0.12)) * 0.86;

/** Полуширина колонны портика. */
export const porticoRadius = (it) => Math.min(0.34, it.h * 0.055, it.d * 0.2);

const steps = (ctx, w, d, n) => {
  for (let i = 1; i < n; i++) line(ctx, -w / 2, -d / 2 + (d * i) / n, w / 2, -d / 2 + (d * i) / n);
};

/** Знаки: (ctx, ширина, глубина, цвет, свойство(ключ), предмет). */
export const SYMBOLS_ARCH = {
  arch_column(ctx, w, d) {
    rect(ctx, -w / 2, -d / 2, w / 2, d / 2);
    fs(ctx);
    cut(ctx, () => ell(ctx, w * 0.36, d * 0.36));
  },
  arch_pier(ctx, w, d, c, prop) {
    const k = prop('form') === 'octagon' ? 0.29 : 0.5;
    const [a, b] = [w / 2, d / 2];
    cut(ctx, () =>
      poly(ctx, [
        [-a, -b * k * 2 * 0.71],
        [-a * k * 2 * 0.71, -b],
        [a * k * 2 * 0.71, -b],
        [a, -b * k * 2 * 0.71],
        [a, b * k * 2 * 0.71],
        [a * k * 2 * 0.71, b],
        [-a * k * 2 * 0.71, b],
        [-a, b * k * 2 * 0.71],
      ]),
    );
  },
  arch_rc_column(ctx, w, d, c, prop) {
    cut(ctx, () => (prop('form') === 'round' ? ell(ctx, w / 2, d / 2) : rect(ctx, -w / 2, -d / 2, w / 2, d / 2)));
    line(ctx, -w * 0.25, -d * 0.25, w * 0.25, d * 0.25);
    line(ctx, w * 0.25, -d * 0.25, -w * 0.25, d * 0.25);
  },
  arch_steel_column(ctx, w, d, c, prop) {
    const [a, b, t] = [w / 2, d / 2, Math.min(w, d) * 0.07];
    if (prop('form') === 'tube') {
      ell(ctx, a, b);
      ctx.stroke();
      cut(ctx, () => ell(ctx, a * 0.7, b * 0.7));
    } else if (prop('form') === 'cross') {
      cut(ctx, () =>
        poly(ctx, [
          [-t, -b],
          [t, -b],
          [t, -t],
          [a, -t],
          [a, t],
          [t, t],
          [t, b],
          [-t, b],
          [-t, t],
          [-a, t],
          [-a, -t],
          [-t, -t],
        ]),
      );
    } else
      cut(ctx, () =>
        poly(ctx, [
          [-a, -b],
          [a, -b],
          [a, -b + t * 2],
          [t, -b + t * 2],
          [t, b - t * 2],
          [a, b - t * 2],
          [a, b],
          [-a, b],
          [-a, b - t * 2],
          [-t, b - t * 2],
          [-t, -b + t * 2],
          [-a, -b + t * 2],
        ]),
      );
  },
  arch_mushroom(ctx, w, d, c, prop) {
    dashed(ctx, () => {
      if (prop('form') === 'square') rect(ctx, -w / 2, -d / 2, w / 2, d / 2);
      else ell(ctx, w / 2, d / 2);
      ctx.stroke();
    });
    cut(ctx, () => ell(ctx, w * 0.14, d * 0.14));
  },
  arch_pilaster(ctx, w, d) {
    cut(ctx, () => rect(ctx, -w / 2, -d / 2, w / 2, d / 2));
  },
  arch_colonnade(ctx, w, d, c, prop, item) {
    const form = prop('form');
    const r = colonnadeRadius(item, form);
    dashed(ctx, () => {
      if (form !== 'semi') {
        rect(ctx, -w / 2, -d / 2, w / 2, d / 2);
        ctx.stroke();
      } else {
        for (const k of [0, 1]) {
          ctx.beginPath();
          ctx.ellipse(0, -d / 2 + r, w / 2 - k * 2 * r, d - r - k * 2 * r, 0, 0, Math.PI);
          ctx.stroke();
        }
      }
    });
    for (const p of colonnadeSpots(w, d, form, prop('count'), r)) roundSpot(ctx, p.x, p.y, r * 0.8);
  },
  arch_beam(ctx, w, d) {
    dashed(ctx, () => {
      line(ctx, -w / 2, -d / 2, w / 2, -d / 2);
      line(ctx, -w / 2, d / 2, w / 2, d / 2);
    });
    for (const s of [-1, 1]) line(ctx, (s * w) / 2, -d / 2, (s * w) / 2, d / 2);
  },
  arch_truss(ctx, w, d, c, prop) {
    dashed(ctx, () => {
      for (const s of [-1, 1]) line(ctx, -w / 2, (s * d) / 2, w / 2, (s * d) / 2);
    });
    const n = prop('count');
    for (let i = 0; i < n; i++) line(ctx, -w / 2 + (w * i) / n, i % 2 ? d / 2 : -d / 2, -w / 2 + (w * (i + 1)) / n, i % 2 ? -d / 2 : d / 2);
  },
  arch_arch(ctx, w, d) {
    openings(ctx, w, d, 1);
  },
  arch_arcade(ctx, w, d, c, prop) {
    openings(ctx, w, d, prop('count'));
  },
  arch_iwan(ctx, w, d) {
    const p = w * 0.19;
    cut(ctx, () =>
      poly(ctx, [
        [-w / 2, -d / 2],
        [-w / 2 + p, -d / 2],
        [-w / 2 + p, d / 2],
        [-w / 2, d / 2],
      ]),
    );
    cut(ctx, () =>
      poly(ctx, [
        [w / 2, -d / 2],
        [w / 2 - p, -d / 2],
        [w / 2 - p, d / 2],
        [w / 2, d / 2],
      ]),
    );
    dashed(ctx, () => rect(ctx, -w / 2 + p, -d / 2, w / 2 - p, d / 2) || ctx.stroke());
  },
  arch_cornice(ctx, w, d) {
    dashed(ctx, () => rect(ctx, -w / 2, -d / 2, w / 2, d / 2) || ctx.stroke());
    line(ctx, -w / 2, d * 0.1, w / 2, d * 0.1);
  },
  arch_pediment(ctx, w, d) {
    dashed(ctx, () => rect(ctx, -w / 2, -d / 2, w / 2, d / 2) || ctx.stroke());
    line(ctx, 0, -d / 2, 0, d / 2);
  },
  arch_portico(ctx, w, d, c, prop, item) {
    rect(ctx, -w / 2, -d / 2, w / 2, d / 2);
    fs(ctx);
    const r = porticoRadius(item);
    dashed(ctx, () => {
      rect(ctx, -w / 2 + r * 2, -d / 2, w / 2 - r * 2, d / 2 - r * 2);
      ctx.stroke();
    });
    for (const p of colonnadeSpots(w - r * 0.6, d, 'line', prop('count'), r)) roundSpot(ctx, p.x, d / 2 - r * 1.3, r * 0.8);
  },
  arch_dome(ctx, w, d) {
    ell(ctx, w / 2, d / 2);
    fs(ctx);
    for (let i = 0; i < 8; i++) line(ctx, 0, 0, (Math.cos((i * TAU) / 8) * w) / 2, (Math.sin((i * TAU) / 8) * d) / 2);
    ell(ctx, w * 0.06, d * 0.06);
    fs(ctx);
  },
  arch_spire(ctx, w, d) {
    const pts = Array.from({ length: 8 }, (_, i) => [(Math.cos(((i + 0.5) * TAU) / 8) * w) / 2, (Math.sin(((i + 0.5) * TAU) / 8) * d) / 2]);
    poly(ctx, pts);
    fs(ctx);
    for (const [x, y] of pts) line(ctx, 0, 0, x, y);
  },
  arch_turret(ctx, w, d, c, prop) {
    const n = prop('form') === 'octagon' ? 8 : 32;
    const at = (k) => Array.from({ length: n }, (_, i) => [(Math.cos(((i + 0.5) * TAU) / n) * w * k) / 2, (Math.sin(((i + 0.5) * TAU) / n) * d * k) / 2]);
    poly(ctx, at(1));
    fs(ctx);
    poly(ctx, at(0.74));
    ctx.stroke();
  },
  arch_bay(ctx, w, d, c, prop) {
    const pts = bayPlan(w, d, prop('form'));
    poly(ctx, pts);
    fs(ctx);
    poly(
      ctx,
      bayPlan(w - 0.4, d - 0.2, prop('form')).map(([x, y]) => [x, y - 0.1]),
    );
    ctx.stroke();
  },
  arch_buttress(ctx, w, d) {
    rect(ctx, -w / 2, -d / 2, w / 2, d / 2);
    fs(ctx);
    cut(ctx, () => rect(ctx, -w / 2, -d / 2, w / 2, 0));
  },
  arch_rosette(ctx, w, d, c, prop) {
    dashed(ctx, () => ell(ctx, w / 2, d / 2) || ctx.stroke());
    const n = prop('count');
    for (let i = 0; i < n; i++)
      line(ctx, Math.cos((i * TAU) / n) * w * 0.14, Math.sin((i * TAU) / n) * d * 0.14, Math.cos((i * TAU) / n) * w * 0.4, Math.sin((i * TAU) / n) * d * 0.4);
  },
  arch_balustrade(ctx, w, d) {
    rect(ctx, -w / 2, -d / 2, w / 2, d / 2);
    fs(ctx);
    const n = Math.max(2, Math.round(w / 0.22));
    for (let i = 1; i < n; i++) roundSpot(ctx, -w / 2 + (w * i) / n, 0, Math.min(0.05, d * 0.28));
  },
  arch_steps(ctx, w, d, c, prop) {
    const n = prop('count');
    if (prop('form') === 'round') {
      for (let i = 0; i < n; i++) {
        ctx.beginPath();
        ctx.ellipse(0, -d / 2, (w / 2) * (1 - (i / n) * 0.6), d * (1 - (i / n) * 0.75), 0, 0, Math.PI);
        ctx.closePath();
        if (i) ctx.stroke();
        else fs(ctx);
      }
      return;
    }
    rect(ctx, -w / 2, -d / 2, w / 2, d / 2);
    fs(ctx);
    if (prop('form') === 'open') {
      for (let i = 1; i < n; i++) {
        const k = i * (Math.min(d, w / 2) / (n + 0.5));
        ctx.beginPath();
        ctx.moveTo(-w / 2 + k, -d / 2);
        ctx.lineTo(-w / 2 + k, d / 2 - k);
        ctx.lineTo(w / 2 - k, d / 2 - k);
        ctx.lineTo(w / 2 - k, -d / 2);
        ctx.stroke();
      }
    } else {
      steps(ctx, w - 0.8, d, n);
      for (const s of [-1, 1]) line(ctx, s * (w / 2 - 0.4), -d / 2, s * (w / 2 - 0.4), d / 2);
    }
  },
  arch_glazed(ctx, w, d, c, prop) {
    rect(ctx, -w / 2, -d / 2, w / 2, d / 2);
    ctx.save();
    ctx.fillStyle = 'rgba(120, 175, 205, 0.55)';
    fs(ctx);
    ctx.restore();
    line(ctx, -w / 2, 0, w / 2, 0);
    const n = prop('count');
    for (let i = 0; i <= n; i++) line(ctx, -w / 2 + (w * i) / n, -d / 2, -w / 2 + (w * i) / n, d / 2);
  },
  arch_skylight(ctx, w, d, c, prop) {
    dashed(ctx, () => rect(ctx, -w / 2, -d / 2, w / 2, d / 2) || ctx.stroke());
    if (prop('form') === 'pyramid') for (const s of [-1, 1]) line(ctx, -w / 2, (s * d) / 2, w / 2, (-s * d) / 2);
    else {
      line(ctx, -w / 2, 0, w / 2, 0);
      const n = prop('count');
      for (let i = 1; i < n; i++) line(ctx, -w / 2 + (w * i) / n, -d / 2, -w / 2 + (w * i) / n, d / 2);
    }
  },
  arch_membrane(ctx, w, d) {
    const [a, b] = [w / 2, d / 2];
    ctx.save();
    ctx.globalAlpha *= 0.5;
    ctx.beginPath();
    ctx.moveTo(-a, -b);
    ctx.quadraticCurveTo(0, -b * 0.72, a, -b);
    ctx.quadraticCurveTo(a * 0.72, 0, a, b);
    ctx.quadraticCurveTo(0, b * 0.72, -a, b);
    ctx.quadraticCurveTo(-a * 0.72, 0, -a, -b);
    ctx.fill();
    ctx.restore();
    ctx.stroke();
    for (const x of [-1, 1]) for (const y of [-1, 1]) roundSpot(ctx, x * (a - 0.1), y * (b - 0.1), 0.08);
  },
  arch_vault(ctx, w, d, c, prop) {
    dashed(ctx, () => {
      rect(ctx, -w / 2, -d / 2, w / 2, d / 2);
      ctx.stroke();
      if (prop('form') === 'barrel') {
        line(ctx, 0, -d / 2, 0, d / 2);
        for (const s of [-1, 1]) line(ctx, s * w * 0.35, -d / 2, s * w * 0.35, d / 2);
      } else for (const s of [-1, 1]) line(ctx, -w / 2, (s * d) / 2, w / 2, (-s * d) / 2);
    });
  },
};

/** Арочный простенок на плане: опоры залиты, проёмы — пунктиром. */
function openings(ctx, w, d, n) {
  const { open, pier } = archSpans(w, n);
  dashed(ctx, () => rect(ctx, -w / 2, -d / 2, w / 2, d / 2) || ctx.stroke());
  for (let i = 0; i <= n; i++) {
    const x = -w / 2 + i * (open + pier);
    cut(ctx, () => rect(ctx, x, -d / 2, x + pier, d / 2));
  }
}

/** Ширина проёма и опоры арочного простенка на n пролётов. */
export function archSpans(w, n) {
  const pier = Math.min(0.6, (w / n) * 0.16);
  return { pier, open: (w - pier * (n + 1)) / n };
}

/** Контур эркера: спинка у стены (y = −d/2). */
export function bayPlan(w, d, form) {
  const [a, b] = [w / 2, d / 2];
  if (form === 'rect')
    return [
      [-a, -b],
      [a, -b],
      [a, b],
      [-a, b],
    ];
  if (form === 'round') return Array.from({ length: 9 }, (_, i) => [a * Math.cos((i / 8) * Math.PI), -b + d * Math.sin((i / 8) * Math.PI)]);
  const k = Math.min(d, a * 0.6);
  return [
    [-a, -b],
    [a, -b],
    [a - k, b],
    [-a + k, b],
  ];
}
