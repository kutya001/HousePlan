/**
 * Слои плана: мебель, электрика, сантехника, отопление. Слой предмета — из каталога
 * (у инженерии свой), видимость — настройки layer_<слой>. Тёплый пол — отопление.
 */
import { podiumUnder } from '../geometry/podium.js';
import { catalogItem, isBuildingPart } from './catalog.js';
import { getLevel, levelElevation, levelTop, SITE_LEVEL } from './project.js';
import { toWorld } from '../core/geometry.js';

export const LAYERS = [
  ['furniture', 'Мебель и объекты', 'sofa'],
  ['electric', 'Электрика', 'bolt'],
  ['plumbing', 'Сантехника', 'drop'],
  ['heating', 'Отопление и тёплый пол', 'flame'],
];

export const LAYER_COLORS = { electric: '#d39a12', plumbing: '#2f7fd1', heating: '#d6452f' };

/** Просмотр сетей (план с трассами и «рентген» в 3D): что показывать — виды трасс из geometry/mepRoutes.js. */
export const MEP_VIEWS = {
  all: { name: 'Все сети', short: 'Все', icon: 'layers', kinds: ['cable', 'cold', 'hot', 'sewer', 'supply', 'return', 'floor'] },
  electric: { name: 'Электрика', short: 'Электрика', icon: 'bolt', kinds: ['cable'] },
  plumbing: { name: 'Вода и канализация', short: 'Вода', icon: 'drop', kinds: ['cold', 'hot', 'sewer'] },
  heating: { name: 'Отопление и тёплый пол', short: 'Тепло', icon: 'flame', kinds: ['supply', 'return', 'floor'] },
};

export function itemLayer(it) {
  const c = catalogItem(it.type);
  // балкон, козырёк, навес, мансардное окно — часть здания, не прячутся со слоем мебели
  if (isBuildingPart(it.type)) return 'structure';
  return c?.layer || 'furniture';
}

export function layerVisible(settings, layer) {
  // в просмотре сетей инженерия видна по его выбору, а не по переключателям слоёв
  if (settings?.mepView && LAYER_COLORS[layer]) return settings.mepView === 'all' || settings.mepView === layer;
  return settings?.[`layer_${layer}`] !== false;
}

export function itemVisible(settings, it) {
  return layerVisible(settings, itemLayer(it));
}

/** Высота низа предмета над полом этажа: потолочные светильники — под потолком. */
export function itemElevation(project, it) {
  const c = catalogItem(it.type);
  if (c?.ceiling) {
    const lvl = getLevel(project, it.levelId);
    return Math.max(0, (lvl?.height ?? 2.8) - (it.h || 0.1));
  }
  // стеклянный фонарь атриума стоит на перекрытии верхнего этажа
  if (c?.skylight) {
    const lvl = getLevel(project, it.levelId);
    return lvl ? lvl.height + lvl.slab : 0;
  }
  // купол, шпиль, зенитный фонарь стоят на верху стен этажа (на участке — просто на земле)
  if (c?.onTop && it.levelId !== SITE_LEVEL) return topOf(project, it.levelId) + (it.elevation || 0);
  return (it.elevation || 0) + podiumUnder(project, it);
}

/** От пола этажа до верха его стен (у типового — до верха последнего повтора). */
function topOf(project, levelId) {
  return getLevel(project, levelId) ? levelTop(project, levelId) - levelElevation(project, levelId) : 0;
}

export const isMarker = (it) => !!catalogItem(it.type)?.marker;

/** Минимальный размер значка на экране, пиксели: у стены (ширина × глубина) и под потолком. */
const WALL_PX = [16, 9];
const FREE_PX = 14;

/**
 * Прямоугольник объекта на плане. Мелкие значки инженерии не меньше
 * нескольких пикселей при любом масштабе; у стены значок растёт в комнату.
 * @param px метров в пикселе (Viewport.px(1)); без него — настоящий размер
 */
export function planRect(it, px) {
  const r = { x: it.x, y: it.y, w: it.w, d: it.d, rotation: it.rotation || 0 };
  const c = catalogItem(it.type);
  if (!c?.marker || !px) return r;
  const [mw, md] = c.markerPx || (c.wallSnap ? WALL_PX : [FREE_PX, FREE_PX]);
  const w = Math.max(it.w, mw * px);
  const d = Math.max(it.d, md * px);
  if (w === it.w && d === it.d) return r;
  const shift = c.wallSnap ? (d - it.d) / 2 : 0;
  const p = toWorld({ x: 0, y: shift }, it.x, it.y, r.rotation);
  return { ...r, x: p.x, y: p.y, w, d };
}
