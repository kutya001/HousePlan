/**
 * Мосты города в 3D: полотно — те же дороги (cityRoads.js), только лежат на поверхности моста, под ним — плита, балки,
 * опоры, стенки спусков, перила (geometry/cityBridges.js). Куски — те же 250 м, что у дорог, но видны дальше.
 * Здесь же ответы прогулке и машинам: где полотно над точкой, что под ним, какие перила и опоры рядом.
 */
import * as THREE from 'three';
import { GRID, LIFT, cityRoadsSteps, tileStreetsSteps } from '../../geometry/cityRoads.js';
import { DECK_GRID, bridgeSteps, deckField, deckRoads, deepAt, flatRails, heightAt, isOpen } from '../../geometry/cityBridges.js';
import { meshGround } from '../../geometry/cityStreetModels.js';
import { StreetPath } from '../../geometry/streetSpace.js';
import { roadMeshes } from './CityRoads.js';

const FAR = 2; // во сколько раз дальше дорог видны мосты
const CELL = 250; // м: как у дорог
const NOWHERE = { tiles: new Map(), views: () => [] }; // на мосту нет ни домов, ни стоянок

export class CityBridges {
  /** @param city — CityView3D */
  constructor(city) {
    this.city = city;
    this.reach = city.roads.reach * FAR;
    this.ground = meshGround(city.ground, GRID);
    this.cells = new Map(); // «i_j» → { rev, meshes, layers, rails, solids }
    this.tiles = new Map(); // квадрат → { rev, layers }: полотно каждого слоя, общее для кусков
  }

  /** Нужно ли строить кусок; дальний — убрать. */
  want(t, c, d) {
    const now = this.cells.get(c.key);
    if (now && d > this.reach * 1.3) this.drop(t, c);
    if (d > this.reach || now?.rev === t.tile.rev) return false;
    const box = { minX: c.x, minY: c.y, maxX: c.x + c.size, maxY: c.y + c.size };
    if (now || this._here(t.tile, box).length || (t.tile.rails || []).some((r) => r.points.some((p) => inBox(box, p, 30)))) return true;
    this.cells.set(c.key, { rev: t.tile.rev, meshes: [], layers: [], rails: [], solids: [] });
    return false;
  }

  _here = (tile, box) => (tile.bridges || []).filter((b) => b.bb.minX < box.maxX && b.bb.maxX > box.minX && b.bb.minY < box.maxY && b.bb.maxY > box.minY);

  /** Слои квадрата: мосты, которые сходятся на одной высоте, — одно полотно; тот, что пересекает их сверху, — другое. */
  *_layers(tile) {
    const known = this.tiles.get(tile.key);
    if (known?.rev === tile.rev) return known.layers;
    const layers = [];
    const byLevel = new Map();
    for (const b of tile.bridges || []) {
      const key = b.kind === 'rail' ? `rail${b.id}` : b.level;
      if (!byLevel.has(key)) byLevel.set(key, []);
      byLevel.get(key).push(b);
    }
    for (const bridges of byLevel.values()) {
      const field = meshGround(deckField(bridges), DECK_GRID);
      const top = (x, y) => this.ground(x, y) + field(x, y);
      const layer = { bridges, field, top, streets: null };
      if (bridges[0].kind !== 'rail') layer.streets = yield* tileStreetsSteps(NOWHERE, { ...tile, areas: [], objects: [], pits: [], roads: deckRoads(bridges) });
      layers.push(layer);
      yield;
    }
    this.tiles.set(tile.key, { rev: tile.rev, layers });
    return layers;
  }

  *job(t, q, c) {
    const { city } = this;
    const { rev } = t.tile;
    const box = { minX: c.x, minY: c.y, maxX: c.x + c.size, maxY: c.y + c.size };
    const here = new Set(this._here(t.tile, box));
    const cell = { rev, meshes: [], layers: [], rails: [], solids: [] };
    const [plain, lamps] = [[], []];
    for (const l of yield* this._layers(t.tile)) {
      const bridges = l.bridges.filter((b) => here.has(b));
      if (!bridges.length) continue;
      if (l.streets) {
        const plan = yield* cityRoadsSteps(NOWHERE, l.streets, c, l.top, { detail: false, grid: DECK_GRID });
        yield;
        cell.meshes.push(...roadMeshes(plan, city.roads.mats));
        cell.layers.push({ bridges, top: l.top, liftAt: plan.liftAt });
      } else cell.rails.push({ bridge: bridges[0], top: l.top });
      for (const b of bridges) {
        const made = yield* bridgeSteps(b, l.bridges, l.field, this.ground, c);
        plain.push(made.base);
        lamps.push(made.lamp);
        cell.solids.push(...made.solids);
        yield;
      }
    }
    const near = (t.tile.roads || []).map((r) => ({ path: new StreetPath(r.points), half: r.width / 2 })).filter((r) => r.path.pts.length > 1);
    for (const r of t.tile.rails || []) {
      if (!r.points.some((p) => inBox(box, p, 150))) continue;
      const made = flatRails(r, near.filter((n) => !same(n.path, r)), this.ground, c);
      plain.push(made.base);
      cell.solids.push(...made.solids);
    }
    yield;
    for (const [list, mat] of [
      [plain, city.streets.mats.plain],
      [lamps, city.streets.mats.lamp],
    ]) {
      const full = list.filter((v) => v.pos.length);
      if (!full.length) continue;
      cell.meshes.push(new THREE.Mesh(city.geometryOf(full), mat));
      yield;
    }
    for (const s of cell.solids) s.bb = boxOf(s.poly);
    for (const m of cell.meshes) {
      m.castShadow = m.renderOrder === 0;
      m.receiveShadow = true;
      m.raycast = () => {};
    }
    this.drop(t, c);
    if (cell.meshes.length) t.group.add(...cell.meshes);
    this.cells.set(c.key, cell);
    if (cell.meshes.length) {
      city.walk.world?.reset();
      city.redraw();
    }
  }

  drop(t, c) {
    const now = this.cells.get(c.key);
    if (!now) return;
    for (const m of now.meshes) {
      t.group.remove(m);
      m.geometry.dispose();
    }
    this.cells.delete(c.key);
    if (now.meshes.length) this.city.redraw();
  }

  dropAll(t, q) {
    for (const c of q.cells || []) this.drop(t, c);
    this.tiles.delete(q.tile.key);
  }

  /** Полотна над точкой: [{ y — верх, low — низ, solid — под ним насыпь, а не проход, bridge }]. */
  decks(x, y) {
    const cell = this.cells.get(`${Math.floor(x / CELL)}_${Math.floor(y / CELL)}`);
    if (!cell || (!cell.layers.length && !cell.rails.length)) return NONE;
    const out = [];
    const push = (b, s, top) => {
      const h = heightAt(b.z, s);
      const solid = !isOpen(b, s);
      out.push({ y: top, low: solid ? -Infinity : top - deepAt(b, h) - 0.1, solid, bridge: b });
    };
    for (const l of cell.layers) {
      const lift = l.liftAt(x, y);
      if (!lift) continue;
      let best = null;
      for (const b of l.bridges) {
        if (b.path.beyond({ x, y }, b.side + 8)) continue;
        const n = b.path.near({ x, y });
        if (!best || n.d - b.side < best.gap) best = { b, s: n.s, gap: n.d - b.side };
      }
      if (best) push(best.b, best.s, l.top(x, y) + lift);
    }
    for (const { bridge: b, top } of cell.rails) {
      if (b.path.beyond({ x, y }, b.side)) continue;
      const n = b.path.near({ x, y });
      if (n.d <= b.side && Math.abs((x - n.x) * n.ux + (y - n.y) * n.uy) < 0.05) push(b, n.s, top(x, y) + 0.1);
    }
    return out;
  }

  /** Высота проезжей части моста b у точки: по ней едут машины. */
  roadOn(b, x, y) {
    const tile = this.city.doc.meta.tile;
    const layers = this.tiles.get(`${Math.floor(x / tile)}_${Math.floor(y / tile)}`)?.layers;
    const layer = layers?.find((l) => l.bridges.some((o) => o.id === b.id));
    return (layer ? layer.top(x, y) : this.ground(x, y) + heightAt(b.z, b.path.near({ x, y }).s)) + LIFT.asphalt;
  }

  /** Перила, опоры и стенки рядом с точкой — для прогулки. */
  *solidsAround(x, y, r) {
    for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++)
      for (let j = Math.floor((y - r) / CELL); j <= Math.floor((y + r) / CELL); j++)
        for (const s of this.cells.get(`${i}_${j}`)?.solids || []) if (s.bb.minX < x + r && s.bb.maxX > x - r && s.bb.minY < y + r && s.bb.maxY > y - r) yield s;
  }
}

const NONE = [];
const inBox = (b, p, pad) => p.x > b.minX - pad && p.x < b.maxX + pad && p.y > b.minY - pad && p.y < b.maxY + pad;

/** Та же дорога, на которой стоят перила: сквозь неё они идут вдоль. */
function same(path, r) {
  const a = r.points[0];
  const b = r.points.at(-1);
  const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  return [a, b].every((p) => path.near(p).d < 0.8) || (path.near(m).d < 0.8 && r.points.some((p) => path.near(p).d < 0.8 && Math.abs(path.near(p).ux * (b.x - a.x) + path.near(p).uy * (b.y - a.y)) > 0.9 * Math.hypot(b.x - a.x, b.y - a.y)));
}

function boxOf(poly) {
  const [xs, ys] = [poly.map((p) => p.x), poly.map((p) => p.y)];
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
}
