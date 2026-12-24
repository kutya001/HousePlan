/**
 * Расчёты для работы пальцем — без DOM, их проверяют модульные тесты:
 * какая часть плана не закрыта панелями, куда сдвинуть вид, чтобы увидеть выделенное,
 * как отличить двойное касание и касание двумя пальцами от щипка.
 * Прямоугольники — { left, top, right, bottom } в пикселях экрана.
 */

/** Насколько палец может «гулять», чтобы это всё ещё было касание, а не движение, px. */
export const TAP_SLOP = 9;
/** Второе касание не позже этого времени и не дальше этого расстояния — двойное. */
const DOUBLE_TAP = { ms: 320, px: 26 };
/** Два пальца: второй лёг почти сразу за первым, оба быстро отпущены и не двигались. */
const TWO_FINGER = { gap: 200, ms: 280, px: 10 };

/** Свободная часть области: каждое препятствие отрезает её с той стороны, где потеря меньше. */
export function freeRect(area, obstacles) {
  let f = { left: area.left, top: area.top, right: area.right, bottom: area.bottom };
  const size = (r) => Math.max(0, r.right - r.left) * Math.max(0, r.bottom - r.top);
  for (const o of obstacles) {
    if (!o || o.right <= f.left || o.left >= f.right || o.bottom <= f.top || o.top >= f.bottom) continue;
    f = [
      { ...f, bottom: o.top },
      { ...f, top: o.bottom },
      { ...f, right: o.left },
      { ...f, left: o.right },
    ].reduce((a, b) => (size(b) > size(a) ? b : a));
  }
  return f;
}

/**
 * На сколько сдвинуть план, чтобы объект (box) оказался посередине свободной части (free).
 * По той оси, где он и так виден целиком, вид не двигается; крупный объект,
 * уже занимающий середину, тоже остаётся на месте.
 */
export function shiftIntoFree(box, free, pad = 28) {
  const axis = (a0, a1, f0, f1) => {
    const room = f1 - f0 - pad * 2;
    if (room <= 0 || (a0 >= f0 + pad && a1 <= f1 - pad)) return 0;
    const mid = (f0 + f1) / 2;
    if (a1 - a0 > room && a0 <= mid && a1 >= mid) return 0;
    return mid - (a0 + a1) / 2;
  };
  return { dx: axis(box.left, box.right, free.left, free.right), dy: axis(box.top, box.bottom, free.top, free.bottom) };
}

/** Два касания подряд в одном месте. tap — { x, y, t }, t — время в мс. */
export function isDoubleTap(prev, tap) {
  return !!prev && tap.t - prev.t <= DOUBLE_TAP.ms && Math.hypot(tap.x - prev.x, tap.y - prev.y) <= DOUBLE_TAP.px;
}

/**
 * Касание двумя пальцами (отмена) вместо щипка.
 * @param g { t0, t1, moved } — когда лёг первый и второй палец, наибольший сдвиг пальца, px
 * @param now — когда убран последний палец
 */
export function isTwoFingerTap(g, now) {
  return !!g && g.t1 - g.t0 <= TWO_FINGER.gap && now - g.t0 <= TWO_FINGER.gap + TWO_FINGER.ms && g.moved <= TWO_FINGER.px;
}
/** Пока пальцы сдвинулись не больше этого, щипок не начинаем: иначе план дёргается под касанием. */
export const PINCH_SLOP = TWO_FINGER.px;

/** Пауза перед n-м повтором, пока стрелка удерживается: сначала редко, потом всё чаще. */
export function repeatDelay(n) {
  return n === 0 ? 380 : Math.max(45, 170 - n * 14);
}
