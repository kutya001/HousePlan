/**
 * Готовые части сцены: при правке пересобирается только то, что изменилось. Передвинули стул —
 * заново строится один стул, а дом, участок и остальная мебель берутся прежние, вместе с тем,
 * что уже лежит в памяти видеокарты.
 *
 * Ключ части — всё, от чего она зависит, одной строкой (обычно JSON). Не тот ключ — новая часть.
 */
export class PartCache {
  constructor() {
    this.parts = new Map(); // ключ → { objs, inner: ключи частей внутри }
    this.next = new Map();
    this.open = null; // ключи внутри части, которая строится сейчас
  }

  /**
   * Часть с этим ключом: прежняя или новая. build() возвращает массив объектов сцены
   * и сам может собирать себя из частей поменьше (этаж — из стен).
   */
  take(key, build) {
    this.open?.push(key);
    const hit = this.next.get(key) || this.parts.get(key);
    if (hit) {
      this._keep(key, hit);
      return hit.objs;
    }
    const outer = this.open;
    const inner = (this.open = []);
    const objs = build();
    this.open = outer;
    this.next.set(key, { objs, inner });
    return objs;
  }

  /** Взяли прежнюю часть целиком — помним и то, из чего она собрана. */
  _keep(key, part) {
    if (this.next.has(key)) return;
    this.next.set(key, part);
    for (const k of part.inner) if (this.parts.has(k)) this._keep(k, this.parts.get(k));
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
