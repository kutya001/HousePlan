/**
 * Физический мир прогулки по городу: земля по рельефу и здания вокруг манекена. Дома — сплошные тела:
 * в них не зайти (только пролететь сквозь стены), зато на крышу можно сесть. Проверки — те же, что в доме.
 */
import { CollisionWorld } from '../character/CollisionWorld.js';
import { buildingLevels } from '../../geometry/cityBuilding.js';
import { bboxOf } from '../../core/geometry.js';

const REACH = 70; // м: тела собираем вокруг манекена с таким запасом
const STEP = 25; // м: отошли на столько — собираем заново

export class CityWorld extends CollisionWorld {
  /** @param houseAt(id) → { outline, top } — вместо здания стоит проект дома */
  constructor(doc, ground, houseAt = () => null) {
    super(null);
    this.doc = doc;
    this.ground = ground;
    this.houseAt = houseAt;
    this.minY = -1;
    this.at = null;
  }

  groundAt(x, z) {
    return this.ground ? this.ground(x, z) : 0;
  }

  landAt(x, z) {
    return this.groundAt(x, z);
  }

  /** Ниже земли не летаем. */
  flyFloor(x, z) {
    return this.groundAt(x, z);
  }

  /** Здания поменялись или догрузились. */
  reset() {
    this.at = null;
  }

  /** Собрать тела вокруг точки. @returns true — мир новый */
  focus(x, z) {
    if (this.at && Math.hypot(this.at.x - x, this.at.z - z) < STEP) return false;
    this.at = { x, z };
    this.solids = [];
    const { tile } = this.doc.meta;
    for (const t of this.doc.tiles.values()) {
      // контур здания может выступать за свой квадрат
      if (x < t.x - tile / 5 || z < t.y - tile / 5 || x > t.x + tile * 1.2 || z > t.y + tile * 1.2) continue;
      for (const b of t.buildings) {
        const r = Math.hypot(b.rect.w, b.rect.d) / 2 + REACH;
        if (Math.abs(b.rect.x - x) > r || Math.abs(b.rect.y - z) > r) continue;
        const v = this.doc.view(b.id);
        const house = v.house && this.houseAt(b.id);
        const { low, top } = buildingLevels(v, this.ground);
        const poly = house?.outline || v.points;
        const roof = v.look === 'canopy' && !house;
        this.solids.push({ poly, holes: null, y0: roof ? top - 0.25 : low, y1: house?.top ?? top, bb: bboxOf(poly), kind: 'wall', ref: null, id: b.id, drape: null });
      }
    }
    return true;
  }

  /** Точка внутри здания. */
  inside({ x, y, z }) {
    return this.solids.some((s) => y > s.y0 && y < s.y1 && this._contains(s, x, z));
  }

  /** Сколько метров по лучу от точки до стены или земли, но не дальше far: камера не заходит в дом. */
  clear(from, dir, far, { groundOnly = false } = {}) {
    const step = 0.25;
    for (let d = step; d <= far; d += step) {
      const x = from.x + dir.x * d;
      const y = from.y + dir.y * d;
      const z = from.z + dir.z * d;
      if (y < this.groundAt(x, z) + 0.25) return d - step;
      if (!groundOnly && this.inside({ x, y, z })) return d - step;
    }
    return far;
  }
}
