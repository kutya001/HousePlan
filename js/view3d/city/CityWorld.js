/**
 * Физический мир прогулки по городу: земля по рельефу, здания вокруг манекена и ступени их крылец.
 * Дома — сплошные тела, на крышу можно сесть; здание, в которое входят (CityInterior), — настоящий дом
 * со стенами, дверями и лестницами. Проверки — те же, что в доме.
 */
import { CollisionWorld } from '../character/CollisionWorld.js';
import { balconySides, buildingLevels } from '../../geometry/cityBuilding.js';
import { BALCONY, buildingBalconies, buildingEdges, patch } from '../../geometry/cityFacade.js';
import { landmarkSolids } from '../../geometry/landmarkParts.js';
import { formSolids } from '../../geometry/cityFormMesh.js';
import { userParts } from '../../geometry/cityParts.js';
import { uprightFloors } from '../../geometry/cityForms.js';
import { inExcavation } from '../../geometry/excavation.js';
import { bboxOf } from '../../core/geometry.js';

const REACH = 70; // м: тела собираем вокруг манекена с таким запасом
const STEP = 25; // м: отошли на столько — собираем заново
const DEEP = 12; // м: глубже тоннелей в городе нет
const NONE = -40; // ниже — опоры в доме нет

export class CityWorld extends CollisionWorld {
  /**
   * @param entries — CityEntries: крыльца зданий
   * @param houseAt(id) → { outline, top } — вместо здания стоит проект дома
   * @param streets(x, z, r) → [{ poly, y0, y1, kind }] — машины, столбы, заборы вокруг точки
   * @param bridges — CityBridges: полотна мостов, перила и опоры
   * @param tunnels — CityTunnels: полы, потолки и стенки тоннелей
   * @param surface(x, z) — высота дороги или тротуара; без неё под ногами земля
   */
  constructor(doc, ground, entries, houseAt = () => null, streets = () => [], surface = null, bridges = null, tunnels = null) {
    super(null);
    this.doc = doc;
    this.ground = ground;
    this.entries = entries;
    this.houseAt = houseAt;
    this.streets = streets;
    this.surface = surface;
    this.bridges = bridges;
    this.tunnels = tunnels;
    this.minY = -1;
    this.at = null;
    this.around = []; // здания рядом: { view, poly, top }
    this.inner = null; // открытое здание
  }

  /** Открыть здание: a — CityInterior.active; null — закрыть. */
  setInner(a) {
    this.inner = a;
    this.pits = a?.pits || [];
    this.reset();
  }

  /** Полотна мостов над точкой (CityBridges.decks); соседние вопросы кадра — про одно и то же место. */
  decksAt(x, z) {
    const { _deck: d, bridges } = this;
    if (!bridges) return [];
    if (d?.x === x && d.z === z) return d.list;
    this._deck = { x, z, list: bridges.decks(x, z) };
    return this._deck.list;
  }

  /** Пол тоннеля под точкой (CityTunnels.floorAt) или null. */
  floorAt(x, z) {
    const { _floor: f, tunnels } = this;
    if (!tunnels) return null;
    if (f?.x === x && f.z === z) return f.at;
    this._floor = { x, z, at: tunnels.floorAt(x, z) };
    return this._floor.at;
  }

  /** Земля под ногами: в открытой выемке — её дно, над перекрытием — улица сверху; насыпь моста — тоже земля, а под пролётом она внизу. */
  groundAt(x, z) {
    const { ground, surface } = this;
    const bank = this.decksAt(x, z).find((d) => d.solid);
    if (bank) return bank.y;
    const low = this.floorAt(x, z);
    if (low?.roof === Infinity) return low.y;
    if (surface) return surface(x, z);
    return ground ? ground(x, z) : 0;
  }

  /** На что приземляются, поднявшись с высоты y: в тоннеле — на его пол, а не на улицу над ним. */
  landAt(x, z, y = Infinity) {
    const low = this.floorAt(x, z);
    if (low && y < low.roof) return low.y;
    return inExcavation(this.pits, { x, y: z }) ? -Infinity : this.groundAt(x, z);
  }

  /** Ниже земли не летаем, в подвале — ниже его пола, в тоннеле — ниже дороги. y — где сейчас. */
  flyFloor(x, z, y = Infinity) {
    const low = this.floorAt(x, z);
    if (low && y < low.roof) return low.y;
    return inExcavation(this.pits, { x, y: z }) ? this.inner.base + this.inner.world.minY : this.groundAt(x, z);
  }

  /** Здания поменялись или догрузились. */
  reset() {
    this.at = null;
    this._deck = null;
    this._floor = null;
  }

  /** Собрать тела вокруг точки. @returns true — мир новый */
  focus(x, z) {
    if (this.at && Math.hypot(this.at.x - x, this.at.z - z) < STEP) return false;
    this.at = { x, z };
    this.minY = Math.min(-1, (this.ground?.(x, z) ?? 0) - DEEP);
    this.solids = [];
    this.bands = new Map();
    this.around = [];
    const { tile } = this.doc.meta;
    for (const t of this.doc.tiles.values()) {
      // контур здания может выступать за свой квадрат
      if (x < t.x - tile / 5 || z < t.y - tile / 5 || x > t.x + tile * 1.2 || z > t.y + tile * 1.2) continue;
      for (const b of t.buildings) {
        const r = Math.hypot(b.rect.w, b.rect.d) / 2 + REACH;
        if (Math.abs(b.rect.x - x) > r || Math.abs(b.rect.y - z) > r) continue;
        this._addBuilding(this.doc.view(b.id));
      }
    }
    for (const m of this.doc.marks()) if (Math.hypot(m.x - x, m.y - z) < REACH + (m.r || REACH)) this._addMark(m, null);
    for (const s of this.streets(x, z, REACH)) this.solids.push({ poly: s.poly, holes: null, y0: s.y0, y1: s.y1, bb: bboxOf(s.poly), ref: null, drape: null, noSide: false, kind: s.kind });
    for (const s of [...(this.bridges?.solidsAround(x, z, REACH) || []), ...(this.tunnels?.solidsAround(x, z, REACH) || [])]) this.solids.push({ poly: s.poly, holes: null, y0: s.y0, y1: s.y1, bb: s.bb, ref: null, drape: null, noSide: false, kind: s.kind });
    return true;
  }

  /** Колонны, постаменты, минареты узнаваемого места: сквозь них не пройти. */
  _addMark(mark, v) {
    for (const s of landmarkSolids(mark, v, this.ground)) this.solids.push({ poly: s.poly, holes: null, y0: s.y0, y1: s.y1, bb: bboxOf(s.poly), ref: null, drape: null, noSide: false, kind: 'mark' });
  }

  _addBuilding(v) {
    const house = v.house && this.houseAt(v.id);
    const lv = buildingLevels(v, this.ground);
    const poly = house?.outline || v.points;
    const top = house?.top ?? lv.top;
    const add = (p, y0, y1, info) => this.solids.push({ poly: p, holes: null, y0, y1, bb: bboxOf(p), ref: null, drape: null, noSide: false, ...info });
    // у необычной формы внутрь пускают только нижние этажи: выше — уже крыша уступа
    this.around.push({ view: v, poly, top: v.tiers && !house ? lv.floor + uprightFloors(v) * lv.floorH : top });
    if (v.mark && !house) this._addMark(v.mark, v);
    if (v.parts && !house) for (const s of userParts(v, this.ground).solids) add(s.poly, s.y0, s.y1, { kind: 'mark' });
    if (!house) for (const e of this.entries.of(v).list) for (const s of e.steps) add(s.poly, lv.low, s.y, { kind: 'porch' });
    const tiers = v.tiers && !house;
    if (this.inner?.b.id !== v.id && tiers) {
      for (const s of formSolids(v, lv)) add(s.poly, s.y0, s.y1, { kind: 'wall', id: v.id });
      return;
    }
    if (this.inner?.b.id !== v.id) {
      add(poly, v.look === 'canopy' && !house ? top - 0.25 : lv.low, top, { kind: 'wall', id: v.id });
      return;
    }
    if (house) {
      add(poly, lv.low, this.inner.base - 0.05, { kind: 'floor', noSide: true, holes: this.pits }); // насыпь под домом на склоне
      return;
    }
    // открытое здание: цоколь под полом, крыша и балконы; остальное — в самом доме
    add(poly, lv.low, lv.floor - 0.02, { kind: 'floor' });
    if (tiers) {
      // внутри открыты нижние этажи, верх остаётся сплошным
      const from = uprightFloors(v);
      const y = lv.floor + from * lv.floorH;
      add(poly, y - 0.06, y, { kind: 'floor', noSide: true });
      for (const s of formSolids(v, lv, from)) add(s.poly, s.y0, s.y1, { kind: 'wall', id: v.id });
    } else add(poly, top - 0.06, top, { kind: 'floor', noSide: true });
    const edges = buildingEdges(v);
    for (const { edge, s, w } of buildingBalconies(v, this.entries.of(v).front)) {
      for (let f = 1; f < v.floors; f++) {
        const y = lv.floor + f * lv.floorH;
        add(patch(edges[edge], s - w / 2, s + w / 2, 0, BALCONY), y - 0.12, y, { kind: 'floor', noSide: true });
        for (const p of balconySides(edges[edge], s, w)) add(p, y, y + 1.05, { kind: 'rail' });
      }
    }
  }

  /** Точка внутри здания. */
  inside({ x, y, z }) {
    const { inner } = this;
    if (inner && y > inner.low && y < inner.top && this._contains({ poly: inner.outline, bb: bboxOf(inner.outline) }, x, z)) return true;
    return this.solids.some((s) => s.kind === 'wall' && y > s.y0 && y < s.y1 && this._contains(s, x, z));
  }

  /** Сколько метров по лучу от точки до стены или земли, но не дальше far: камера не заходит в дом. */
  clear(from, dir, far, { groundOnly = false } = {}) {
    const step = 0.25;
    for (let d = step; d <= far; d += step) {
      const x = from.x + dir.x * d;
      const y = from.y + dir.y * d;
      const z = from.z + dir.z * d;
      const low = this.floorAt(x, z);
      if (low && y < low.roof - 0.2) {
        if (y < low.y + 0.25) return d - step; // в тоннеле — до его дороги
      } else if (y < this.groundAt(x, z) + 0.25) return d - step;
      if (this.decksAt(x, z).some((k) => y > k.low - 0.2 && y < k.y + 0.25)) return d - step;
      if (!groundOnly && this.inside({ x, y, z })) return d - step;
    }
    return far;
  }

  // ── Открытое здание: его тела живут в своих координатах ────────────────

  /** Спросить дом: f(мир дома, x, z, высота его нуля). */
  _in(x, z, f, none) {
    const a = this.inner;
    if (!a || Math.abs(x - a.origin.x) > 400 || Math.abs(z - a.origin.y) > 400) return none;
    return f(a.world, x - a.origin.x, z - a.origin.y, a.base);
  }

  supportAt(x, z, maxY) {
    let out = super.supportAt(x, z, maxY);
    for (const d of this.decksAt(x, z)) if (d.y <= maxY + 1e-4 && d.y > out.y) out = { y: d.y, solid: null };
    const low = this.floorAt(x, z);
    if (low && low.y <= maxY + 1e-4 && low.y > out.y) out = { y: low.y, solid: null };
    const own = this._in(x, z, (w, u, v, h) => {
      const s = w.supportAt(u, v, maxY - h);
      return s.y > NONE ? { ...s, y: s.y + h } : null;
    }, null);
    return own && own.y >= out.y ? own : out;
  }

  ceilingAt(x, z, fromY) {
    const deck = Math.min(Infinity, ...this.decksAt(x, z).filter((d) => !d.solid && d.low >= fromY).map((d) => d.low));
    const low = this.floorAt(x, z);
    const roof = low && low.roof >= fromY ? low.roof : Infinity;
    return Math.min(deck, roof, super.ceilingAt(x, z, fromY), this._in(x, z, (w, u, v, h) => w.ceilingAt(u, v, fromY - h) + h, Infinity));
  }

  headroom(x, z, feetY) {
    return this._in(x, z, (w, u, v, h) => w.headroom(u, v, feetY - h), Infinity);
  }

  resolve(x, z, r, yLo, yHi, iterations = 3) {
    let at = super.resolve(x, z, r, yLo, yHi, iterations);
    if (!this.inner) return at;
    const { contacts } = at;
    // у порога держат и дом, и крыльцо: проходим по очереди, пока место не устоится
    for (let k = 0; k < 2; k++) {
      const own = this._in(at.x, at.z, (w, u, v, h) => {
        const q = w.resolve(u, v, r, yLo - h, yHi - h, iterations);
        return { x: at.x + q.x - u, z: at.z + q.z - v, contacts: q.contacts };
      }, null);
      if (!own?.contacts.length) break;
      contacts.push(...own.contacts);
      at = super.resolve(own.x, own.z, r, yLo, yHi, iterations);
      if (!at.contacts.length) break;
      contacts.push(...at.contacts);
    }
    return { x: at.x, z: at.z, contacts };
  }

  depthAt(x, z, r, yLo, yHi) {
    return Math.max(super.depthAt(x, z, r, yLo, yHi), this._in(x, z, (w, u, v, h) => w.depthAt(u, v, r, yLo - h, yHi - h), 0));
  }

  freeAt(x, z, r, yLo, yHi) {
    return super.freeAt(x, z, r, yLo, yHi) && this._in(x, z, (w, u, v, h) => w.freeAt(u, v, r, yLo - h, yHi - h), true);
  }

  wallBetween(a, b, yLo, yHi) {
    const o = this.inner?.origin;
    return super.wallBetween(a, b, yLo, yHi) || this._in(a.x, a.z, (w, u, v, h) => w.wallBetween({ x: u, z: v }, { x: b.x - o.x, z: b.z - o.y }, yLo - h, yHi - h), false);
  }

  waterAt() {
    return -Infinity;
  }

  /** Этаж открытого здания по высоте и опоре. */
  levelAt(y, x, z) {
    return this._in(x, z, (w, u, v, h) => w.levelAt(y - h, u, v), null);
  }

  storeyAt(y, levelId) {
    return this.inner ? this.inner.world.storeyAt(y - this.inner.base, levelId) : 0;
  }
}
