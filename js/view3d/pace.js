/**
 * Плавность важнее резкости: если компьютер не успевает рисовать, картинка становится чуть
 * менее подробной (меньше точек), а не дёргается. Меряем только подряд идущие кадры —
 * редкий рывок от правки или открытия окна не в счёт.
 */
const LEVELS = [1, 0.8, 0.64]; // доля точек по каждой стороне
const SAMPLE = 45; // кадров на одно измерение
const SLOW = 23; // мс на кадр: реже 43 кадров в секунду — заметно глазу

export class Pace {
  constructor(onChange) {
    this.onChange = onChange;
    this.reset();
  }

  get scale() {
    return LEVELS[this.level];
  }

  /** Настройки графики поменяли — мерить заново. */
  reset() {
    this.level = 0;
    this.frames = [];
    this.before = 0; // сколько занимал кадр до последнего снижения
    this.locked = false; // снижать дальше бесполезно
  }

  /** @param ms — время от прошлого кадра, если рисовали оба; null — серия прервалась */
  tick(ms) {
    if (this.locked) return;
    if (ms == null || ms > 250) {
      this.frames.length = 0;
      return;
    }
    this.frames.push(ms);
    if (this.frames.length < SAMPLE) return;
    const mid = this.frames.sort((a, b) => a - b)[SAMPLE >> 1];
    this.frames = [];
    if (this.before && mid > this.before * 0.9) {
      // меньше точек, а быстрее не стало: дело не в видеокарте — вернуть резкость
      this.level--;
      this.locked = true;
      this.onChange();
    } else if (mid > SLOW && this.level < LEVELS.length - 1) {
      this.before = mid;
      this.level++;
      this.onChange();
    } else this.before = 0;
  }
}
