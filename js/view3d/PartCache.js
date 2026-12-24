/**
 * Готовые части сцены: при правке пересобирается только то, что изменилось. Передвинули стул —
 * заново строится один стул, а дом, участок и остальная мебель берутся прежние, вместе с тем,
 * что уже лежит в памяти видеокарты.
 *
 * Ключ части — всё, от чего она зависит, одной строкой (обычно JSON). Не тот ключ — новая часть.
 */
export class PartCache {
  constructor() {
    this.parts = new Map();
    this.next = new Map();
  }

  /** Часть с этим ключом: прежняя или новая. build() возвращает массив объектов сцены. */
  take(key, build) {
    let objs = this.next.get(key) || this.parts.get(key);
    if (!objs) objs = build();
    this.next.set(key, objs);
    return objs;
  }

  /** Сцена собрана: чего в ней не оказалось, больше не помним (освобождает её владелец). */
  commit() {
    this.parts = this.next;
    this.next = new Map();
  }

  clear() {
    this.parts.clear();
    this.next.clear();
  }
}
