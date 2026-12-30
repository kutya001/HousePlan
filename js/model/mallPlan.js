/**
 * Что находится в торговом или бизнес-центре на каждом этаже: супермаркет внизу, одежда и обувь выше,
 * фуд-корт, детский центр и кино — наверху; в бизнес-центре внизу ресепшен, банк и кофейня, выше — офисы.
 * Организации, которые знает карта, стоят под своими названиями; остальное — обычное для такого центра.
 * Без DOM и без three.
 */
import { cityHash } from './city.js';

/** Помещения центра: вид → вывески по очереди. */
const SIGNS = {
  clothes: ['Женская одежда', 'Мужская одежда', 'Джинсы', 'Платья', 'Верхняя одежда', 'Трикотаж', 'Школьная форма', 'Бельё'],
  shoes: ['Обувь', 'Сумки', 'Кроссовки', 'Кожа'],
  kidswear: ['Детская одежда', 'Всё для малышей'],
  sportswear: ['Спорттовары', 'Спортивная одежда'],
  cosmetics: ['Косметика', 'Парфюмерия'],
  jewelry: ['Ювелирный', 'Часы', 'Бижутерия'],
  tech: ['Телефоны', 'Электроника', 'Бытовая техника'],
  toys: ['Игрушки'],
  homeware: ['Посуда', 'Текстиль', 'Подарки', 'Всё для дома'],
  books: ['Книги', 'Канцелярия'],
  pharmacy: ['Аптека'],
  optics: ['Оптика'],
  flowers: ['Цветы'],
  bank: ['Банк'],
  beauty: ['Салон красоты', 'Маникюр'],
  repair: ['Ремонт телефонов', 'Ателье', 'Фотоуслуги', 'Турагентство'],
  coffee: ['Кофейня', 'Пекарня'],
  cafe: ['Кафе', 'Чайхана'],
  market: ['Супермаркет'],
  foodcourt: ['Фуд-корт'],
  kidszone: ['Детский центр'],
  arcade: ['Игровые автоматы'],
  cinema: ['Кинотеатр'],
  fitness: ['Фитнес-клуб'],
  reception: ['Ресепшен'],
};

/** Помещения, у которых над входом вывеска. */
export const hasSign = (kind) => Object.hasOwn(SIGNS, kind);
/** Прилавки фуд-корта, если карта не знает, кто там. */
export const FOOD = ['Плов', 'Лагман', 'Пицца', 'Бургеры', 'Суши', 'Самса', 'Шаурма', 'Мороженое'];
/** Островки в проходах. */
export const ISLANDS = ['Чехлы', 'Кофе', 'Аксессуары', 'Парфюм', 'Сладости', 'Часы', 'Очки', 'Сувениры', 'Мороженое', 'Подарки'];

/** Кто это: по названию организации. Порядок важен: «Sky Park» — детский центр, а не парк. */
const WHO = [
  [/глобус|globus|народный|азия(?! молл)|фрунзе|spar|супермаркет|supermarket|гипермаркет|продукт|алма$/i, 'market'],
  [/cinema|кино|broadway|cinematica/i, 'cinema'],
  [/sky ?park|mamalak|мамалак|батут|игров|детский (центр|парк)|flint/i, 'kidszone'],
  [/фитнес|fitness|gym/i, 'fitness'],
  [/банк|bank|\bkicb\b|сберкасса|ломбард|инвест|страхов|insurance/i, 'bank'],
  [/o!? ?store|о!|mega|билайн|beeline|sulpak|iqos|техник|электрон|телефон|гаджет/i, 'tech'],
  [/аптек|фарма|pharm/i, 'pharmacy'],
  [/оптик|optic/i, 'optics'],
  [/цвет[ыо]|flower/i, 'flowers'],
  [/обув|shoes|сумк/i, 'shoes'],
  [/игруш|toys|оюнчук/i, 'toys'],
  [/baby|kids|детск/i, 'kidswear'],
  [/книг|канц|book/i, 'books'],
  [/салон|beauty|парикмах|barber|nail|маникюр/i, 'beauty'],
  [/кофе|coffee|giraffe|tucano|positano|пекарн|kulikov|куликов|нектар/i, 'coffee'],
  [/пицц|pizza|kfc|бургер|burger|суши|sushi|doner|донер|шаурм|фаст|быстрое|блок питания|рамен|лагман/i, 'food'],
  [/кафе|cafe|ресторан|restaurant|чайхан|паб|\bpub\b|navat|(?<![а-яё])бар(?![а-яё])/i, 'cafe'],
  [/косметик|парфюм|beauty|gift|oro\b/i, 'cosmetics'],
  [/ювелир|золот|gold|часы/i, 'jewelry'],
  [/мебел|посуд|текстил|interior|интерьер|декор|decor/i, 'homeware'],
  [/(?<![а-яё])тур|tour|travel|сдэк|почта|ключ|фото/i, 'repair'],
  [/бутик|одежд|мода|модн|fashion|sela|lerros|jeans|wear/i, 'clothes'],
  [/спорт|sport/i, 'sportswear'],
];
/** Это сам центр, адрес или жильё, а не арендатор. */
const NOT = /торговый|бизнес|(?<![а-яё])(бц|тр?ц|цум|гум)(?![а-яё])|\bmall\b|молл|\bcent(er|re)\b|улица|проспект|посольств|embassy|hotel|hostel|хостел|homestel|отель|apartment|строительный|правлен/i;

export const tenantKind = (name) => WHO.find(([re]) => re.test(name))?.[1] || null;

/** О чём известно, но на карте этого нет: здание → организации. */
const KNOWN = {
  '03edbb7c65ba': ['Globus'], // «Ала-Арча»: гипермаркет на первом этаже
};
const KNOWN_NAMES = [
  [/азия ?молл|asia ?mall/i, ['Broadway']],
  [/dordoi ?plaza|дордой ?плаза/i, ['Cinematica', 'Mamalak', 'Sulpak']],
  [/bishkek ?park|бишкек ?парк/i, ['Cinematica']],
];

/** Арендаторы здания: [{ name, kind }] без повторов и самого центра. */
export function tenants(b) {
  const extra = KNOWN[b.id] || KNOWN_NAMES.find(([re]) => re.test(b.name || ''))?.[1] || [];
  const own = (b.name || '').toLowerCase();
  const out = [];
  for (const raw of [...extra, ...(b.orgs || [])]) {
    const name = String(raw).replace(/\s+/g, ' ').trim();
    const kind = extra.includes(raw) || !NOT.test(name) ? tenantKind(name) : null;
    const key = name.toLowerCase();
    if (!kind || name.length > 28 || own === key || out.some((t) => t.name.toLowerCase() === key)) continue;
    out.push({ name, kind });
  }
  return out;
}

/** Главные помещения этажа: want — желаемая площадь, м², min — меньше не бывает. */
const ANCHORS = {
  market: { want: 1300, min: 160 },
  foodcourt: { want: 520, min: 110 },
  kidszone: { want: 700, min: 110 },
  cinema: { want: 420, min: 150 },
  fitness: { want: 500, min: 110 },
  reception: { want: 60, min: 18, near: true }, // near — у самого входа, а не в дальнем крае
  open: { want: 190, min: 70 },
};

const POOLS = {
  ground: ['cosmetics', 'tech', 'jewelry', 'clothes', 'coffee', 'pharmacy', 'shoes', 'optics', 'bank', 'flowers', 'tech', 'homeware'],
  fashion: ['clothes', 'shoes', 'clothes', 'kidswear', 'clothes', 'sportswear', 'clothes', 'jewelry', 'shoes', 'clothes'],
  home: ['homeware', 'clothes', 'tech', 'toys', 'homeware', 'kidswear', 'books', 'clothes', 'beauty', 'repair'],
  top: ['toys', 'clothes', 'books', 'cafe', 'kidswear', 'beauty', 'homeware', 'repair'],
  only: ['clothes', 'tech', 'pharmacy', 'cosmetics', 'shoes', 'homeware', 'coffee', 'toys', 'bank', 'repair'],
  lobby: ['bank', 'coffee', 'office', 'repair', 'meeting', 'office'],
  offices: ['open', 'office', 'meeting', 'open', 'office', 'pantry', 'open', 'meeting'],
};
/** Куда поселить арендатора: на первый этаж или на верхний; остальные — посередине. */
const LOW = new Set(['market', 'bank', 'tech', 'pharmacy', 'coffee', 'cosmetics', 'flowers', 'optics', 'jewelry', 'repair']);
const HIGH = new Set(['foodcourt', 'kidszone', 'cinema', 'cafe', 'fitness', 'toys', 'beauty']);

/**
 * Программа здания по этажам снизу вверх.
 * @returns {Array<{ repeat, kinds, anchors: [{ kind, name, want, min }], tenants, food: string[] }> | null} null — обычная раскладка
 */
export function floorProgram(b, use) {
  const n = b.floors;
  if (use !== 'retail' && use !== 'office' && !(use === 'store' && n > 1)) return null;
  const list = tenants(b);
  const food = list.filter((t) => t.kind === 'food').map((t) => t.name);
  const named = (kind) => list.find((t) => t.kind === kind)?.name;
  const anchor = (kind) => ({ kind, name: named(kind) || SIGNS[kind]?.[0] || 'Опенспейс', ...ANCHORS[kind] });
  const floor = (pool, repeat, anchors = []) => ({ repeat, kinds: POOLS[pool], anchors, tenants: [], food: [] });
  let out;
  if (use === 'office') {
    out = [floor('lobby', 1, [anchor('reception'), named('market') && anchor('market')].filter(Boolean))];
    if (n > 1) out.push(floor('offices', n - 1, [anchor('open')]));
    if (n > 2) {
      out[1].repeat = n - 2;
      out.push(floor('offices', 1, [named('fitness') && anchor('fitness'), anchor('open')].filter(Boolean)));
    }
  } else if (use === 'store') out = [floor('only', 1), floor('fashion', n - 2), floor('fashion', 1)].filter((f) => f.repeat); // последний — отдельно: на нём нет лестницы вверх
  else {
    const fun = ['foodcourt', 'kidszone', named('cinema') && 'cinema', named('fitness') && 'fitness'].filter(Boolean).map(anchor);
    if (n < 2) out = [floor('only', 1, [anchor('market')])];
    else if (n === 2) out = [floor('ground', 1, [anchor('market')]), floor('fashion', 1, fun.filter((a) => a.kind !== 'foodcourt' || food.length || b.area > 1500))];
    else {
      const mid = n - 2;
      out = [floor('ground', 1, [anchor('market')]), floor('fashion', Math.ceil(mid / 2)), floor('home', Math.floor(mid / 2)), floor('top', 1, fun)].filter((f) => f.repeat);
    }
  }
  const last = out.length - 1;
  for (const t of list) {
    if (t.kind === 'food' || out.some((f) => f.anchors.some((a) => a.name === t.name))) continue;
    if (t.kind === 'market' || t.kind === 'cinema') continue; // второй супермаркет в одном доме — та же вывеска на другом языке
    (LOW.has(t.kind) || use === 'office' ? out[0] : HIGH.has(t.kind) ? out[last] : out[Math.min(1, last)]).tenants.push(t);
  }
  const court = out.find((f) => f.anchors.some((a) => a.kind === 'foodcourt'));
  if (court) court.food = food;
  else for (const name of food) out[0].tenants.push({ name, kind: 'cafe' });
  return out;
}

/** На этаже столько заведений одного вида, не больше; лишние места — под одежду или офисы. */
const MOST = { bank: 2, pharmacy: 1, optics: 1, flowers: 1, coffee: 2, cafe: 2, repair: 2, beauty: 2, books: 1, toys: 2, pantry: 2 };

/** Вывески: известные арендаторы — в подходящих помещениях, остальным — по очереди обычные названия. */
export function nameShops(cells, program, seed) {
  const count = {};
  const spare = program.kinds.includes('office') ? ['office', 'open'] : ['clothes', 'shoes', 'cosmetics', 'homeware', 'clothes'];
  for (const c of cells) {
    count[c.kind] = (count[c.kind] || 0) + 1;
    if (MOST[c.kind] && count[c.kind] > MOST[c.kind]) c.kind = spare[count[c.kind] % spare.length];
  }
  const shops = cells.filter((c) => hasSign(c.kind) && !c.name);
  const free = [...shops].sort((p, q) => cityHash(`${seed}${p.id}`) - cityHash(`${seed}${q.id}`));
  for (const t of program.tenants) {
    const k = Math.max(0, free.findIndex((c) => c.kind === t.kind));
    const [c] = free.splice(k, 1);
    if (!c) break;
    Object.assign(c, { kind: t.kind, name: t.name });
  }
  const next = {};
  for (const c of shops) {
    if (c.name) continue;
    const list = SIGNS[c.kind];
    next[c.kind] = (next[c.kind] ?? Math.floor(cityHash(`${seed}${c.kind}`) * list.length)) + 1;
    c.name = list[next[c.kind] % list.length];
  }
}

/** Чем торгует отдельный магазин в один зал. */
export function storeKind(b) {
  const t = [b.name, ...(b.orgs || [])].filter(Boolean).map((name) => ({ name, kind: tenantKind(name) })).find((x) => x.kind);
  if (!t) return { kind: b.area > 180 ? 'market' : 'shop', name: null };
  const kind = { food: 'cafe', cinema: 'shop', kidszone: 'kidszone' }[t.kind] || t.kind;
  return { kind, name: t.name.length <= 28 ? t.name : null };
}
