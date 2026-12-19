/**
 * Размеры панелей, которые пользователь сдвигает и раздвигает: ширина панели справа,
 * доля плана в режиме «План и 3D». Чистые функции — без DOM, проверяются тестами.
 */

export const SIDE_DEFAULT = 312;
export const SIDE_MIN = 260;
export const SIDE_MAX = 640;
/** Утянули панель уже этой ширины — она сворачивается (как в Figma и VS Code). */
export const SIDE_COLLAPSE_AT = 190;
export const SPLIT_DEFAULT = 0.5;
export const SPLIT_MIN = 0.2;
export const SPLIT_MAX = 0.8;

export const DEFAULT_LAYOUT = Object.freeze({ sideW: SIDE_DEFAULT, sideHidden: false, split: SPLIT_DEFAULT });

const num = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

/** Ширина панели справа: не уже SIDE_MIN и не шире SIDE_MAX и 45% окна. */
export function clampSide(w, viewportW = Infinity) {
  const max = Math.max(SIDE_MIN, Math.min(SIDE_MAX, Math.round(viewportW * 0.45)));
  return Math.round(Math.max(SIDE_MIN, Math.min(max, num(w, SIDE_DEFAULT))));
}

/** Доля плана в режиме «План и 3D»: каждой половине — не меньше 20%. */
export function clampSplit(f) {
  return Math.max(SPLIT_MIN, Math.min(SPLIT_MAX, num(f, SPLIT_DEFAULT)));
}

/**
 * Ширина панели при перетаскивании её левой границы: от ширины и точки, где границу
 * взяли (так не важны отступы островков и где именно в границу попал указатель).
 * @returns {{ width: number, collapse: boolean }} collapse — утянули почти к краю
 */
export function sideFromPointer(startW, startX, clientX, viewportW) {
  const raw = startW + (startX - clientX);
  if (raw < SIDE_COLLAPSE_AT) return { width: SIDE_MIN, collapse: true };
  return { width: clampSide(raw, viewportW), collapse: false };
}

/** Доля плана по положению указателя внутри сцены (по ширине или высоте). */
export function splitFromPointer(pos, start, size) {
  if (!(size > 0)) return SPLIT_DEFAULT;
  return clampSplit((pos - start) / size);
}

/** Сохранённая раскладка из localStorage; мусор и старые версии — значения по умолчанию. */
export function parseLayout(text) {
  let o = null;
  try {
    o = JSON.parse(text || 'null');
  } catch {
    o = null;
  }
  if (!o || typeof o !== 'object') return { ...DEFAULT_LAYOUT };
  return { sideW: clampSide(o.sideW), sideHidden: o.sideHidden === true, split: clampSplit(o.split) };
}

/** Колонки сетки сцены в режиме «План и 3D» для доли плана f. */
export function splitTracks(f) {
  const a = clampSplit(f);
  return `minmax(0, ${a.toFixed(4)}fr) minmax(0, ${(1 - a).toFixed(4)}fr)`;
}
