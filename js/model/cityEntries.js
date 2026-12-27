/**
 * Входы зданий открытого города: где дверь и крыльцо с учётом соседей. Рисунок фасада, тела прогулки
 * и планировка внутри берут их отсюда — дверь у всех на одном месте. Без DOM и без three.
 */
import { buildingEntries, buildingFront } from '../geometry/cityFacade.js';

const NEAR = 6; // м: сосед дальше ко входу подойти не мешает

export class CityEntries {
  constructor(doc, ground) {
    this.doc = doc;
    this.ground = ground;
    this.known = new Map(); // id → { front, list }
  }

  /** Здания или квадраты поменялись: входы — заново; keep — id, у которых дверь остаётся на месте. */
  reset(keep = []) {
    const kept = [...keep].map((id) => [id, this.known.get(id)]).filter(([, v]) => v);
    this.known = new Map(kept);
  }

  /** @returns {{ front, list }} номер стены со входом и сами входы (cityFacade.buildingEntries) */
  of(b) {
    if (!this.known.has(b.id)) {
      const front = buildingFront(b, this._around(b));
      this.known.set(b.id, { front, list: buildingEntries(b, this.ground, front).list });
    }
    return this.known.get(b.id);
  }

  _around(b) {
    const out = [];
    const { tile } = this.doc.meta;
    const { x, y } = b.rect;
    const r = Math.hypot(b.rect.w, b.rect.d) / 2 + NEAR;
    for (const t of this.doc.tiles.values()) {
      if (x + r < t.x - tile / 5 || y + r < t.y - tile / 5 || x - r > t.x + tile * 1.2 || y - r > t.y + tile * 1.2) continue;
      for (const n of t.buildings) if (n.id !== b.id && Math.hypot(n.rect.x - x, n.rect.y - y) < r + Math.hypot(n.rect.w, n.rect.d) / 2) out.push(n);
    }
    return out;
  }
}
