/**
 * Тоннели города в 3D: внизу — те же дороги (cityRoads.js), вокруг — стенки, перекрытие, порталы, перила сверху
 * (geometry/cityTunnels.js). Куски — те же 250 м, что у мостов. Пока кусок не построен, вырез в земле закрыт крышкой
 * с тем же рисунком (CityView3D._groundMesh): издалека дыры не видно.
 * Здесь же ответы прогулке и машинам: где под точкой пол, есть ли над ним потолок, какие стенки рядом.
 */
import * as THREE from 'three';
import { GRID, LIFT, cityRoadsSteps, tileStreetsSteps } from '../../geometry/cityRoads.js';
import { heightAt } from '../../geometry/cityBridges.js';
import { ROOF, gridOf, inPits, jointTris, layersOf, tunnelLayer, tunnelSteps } from '../../geometry/cityTunnels.js';
import { meshGround } from '../../geometry/cityStreetModels.js';
import { inConvex } from '../../geometry/cityRoadNet.js';
import { roadMeshes } from './CityRoads.js';

const FAR = 2; // во сколько раз дальше дорог видны тоннели
const CELL = 250; // м: как у дорог
const NOWHERE = { tiles: new Map(), views: () => [] }; // внизу нет ни домов, ни стоянок
const NONE = [];

export class CityTunnels {
  /** @param city — CityView3D */
  constructor(city) {
    this.city = city;
    this.reach = city.roads.reach * FAR;
    this.ground = meshGround(city.ground, GRID);
    this.cells = new Map(); // «i_j» → { rev, meshes, layers, solids }
    this.tiles = new Map(); // квадрат → { rev, layers }
    this.glow = new THREE.MeshBasicMaterial({ vertexColors: true }); // под перекрытием солнца нет: стены светятся сами
  }

  /** Нужно ли строить кусок; дальний — убрать. */
  want(t, c, d) {
    const now = this.cells.get(c.key);
    if (now && d > this.reach * 1.3) this.drop(t, c);
    if (d > this.reach || now?.rev === t.tile.rev) return false;
    const box = { minX: c.x, minY: c.y, maxX: c.x + c.size, maxY: c.y + c.size };
    if (now?.meshes.length || (t.tile.tunnels || NONE).some((b) => meets(b.bb, box))) return true;
    this.cells.set(c.key, { rev: t.tile.rev, meshes: [], layers: [], solids: [] });
    return false;
  }

  *_layers(tile) {
    const known = this.tiles.get(tile.key);
    if (known?.rev === tile.rev) return known.layers;
    const layers = [];
    for (const tunnels of layersOf(tile.tunnels || NONE).values()) {
      const layer = tunnelLayer(tunnels);
      layer.grid = gridOf(tunnels);
      layer.depth = meshGround(layer.field, layer.grid);
      layer.top = (x, y) => this.ground(x, y) - layer.depth(x, y);
      layer.streets = yield* tileStreetsSteps(NOWHERE, { ...tile, areas: [], objects: [], pits: [], roads: layer.roads }, { walk: false });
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
    const cell = { rev, meshes: [], layers: [], solids: [] };
    const [plain, inner] = [[], []];
    for (const l of yield* this._layers(t.tile)) {
      const here = l.tunnels.filter((b) => meets(b.bb, box));
      if (!here.length) continue;
      const plan = yield* cityRoadsSteps(NOWHERE, l.streets, c, l.top, { detail: false, grid: l.grid });
      yield;
      const rooms = l.rooms.filter((r) => meets(r.bb, box));
      const joints = l.joints.filter((j) => meets(j.bb, box));
      const dark = [...rooms, ...joints].filter((r) => r.covered);
      cell.meshes.push(...roadMeshes(plan, city.roads.mats, (x, y) => (dark.some((r) => near(r, x, y)) ? 1 : 0)));
      cell.layers.push({ top: l.top, rooms, joints, liftAt: plan.liftAt });
      yield;
      const add = (made) => {
        plain.push(made.base);
        inner.push(made.inner);
        cell.solids.push(...made.solids);
      };
      for (const b of here) {
        add(yield* tunnelSteps(b, l, l.depth, this.ground, c));
        yield;
      }
      for (const j of joints) add(jointTris(j, l, l.depth, this.ground, c));
    }
    for (const [list, mat] of [
      [plain, city.streets.mats.plain],
      [inner, this.glow],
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
    this.cover(t, c.key);
    if (cell.meshes.length) {
      city.walk.world?.reset();
      city.redraw();
    }
  }

  /** Крышки над вырезами куска: видны, пока сам тоннель не построен. */
  cover(t, key) {
    const built = !!this.cells.get(key)?.meshes.length;
    for (const q of t.quarters) for (const m of q.mesh.children) if (m.userData.cell === key) m.visible = !built;
  }

  drop(t, c) {
    const now = this.cells.get(c.key);
    if (!now) return;
    for (const m of now.meshes) {
      t.group.remove(m);
      m.geometry.dispose();
    }
    this.cells.delete(c.key);
    if (!now.meshes.length) return;
    this.cover(t, c.key);
    this.city.redraw();
  }

  dropAll(t, q) {
    for (const c of q.cells || []) this.drop(t, c);
    this.tiles.delete(q.tile.key);
  }

  /** Пол тоннеля под точкой: { y, roof — низ перекрытия или Infinity, tunnel } или null. */
  floorAt(x, y) {
    const cell = this.cells.get(`${Math.floor(x / CELL)}_${Math.floor(y / CELL)}`);
    for (const l of cell?.layers || NONE) {
      const inside = (r) => x >= r.bb.minX && x <= r.bb.maxX && y >= r.bb.minY && y <= r.bb.maxY && inConvex(r.poly, x, y);
      const all = l.rooms.filter(inside);
      const room = all.find((r) => !r.covered) || all[0] || l.joints.find(inside);
      if (!room) continue;
      return { y: l.top(x, y) + (l.liftAt(x, y) || LIFT.asphalt), roof: room.covered ? this.ground(x, y) - ROOF[(room.tunnel || room).kind] : Infinity, tunnel: room.tunnel || null };
    }
    return null;
  }

  /** Высота проезжей части тоннеля b у точки: по ней едут машины. */
  roadOn(b, x, y) {
    const tile = this.city.doc.meta.tile;
    const layers = this.tiles.get(`${Math.floor(x / tile)}_${Math.floor(y / tile)}`)?.layers;
    const layer = layers?.find((l) => l.tunnels.some((o) => o.id === b.id));
    return (layer ? layer.top(x, y) : this.ground(x, y) - heightAt(b.z, b.path.near({ x, y }).s)) + LIFT.asphalt;
  }

  /** Стенки и перила рядом с точкой — для прогулки. */
  *solidsAround(x, y, r) {
    for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++)
      for (let j = Math.floor((y - r) / CELL); j <= Math.floor((y + r) / CELL); j++)
        for (const s of this.cells.get(`${i}_${j}`)?.solids || NONE) if (s.bb.minX < x + r && s.bb.maxX > x - r && s.bb.minY < y + r && s.bb.maxY > y - r) yield s;
  }

  dispose() {
    this.glow.dispose();
  }
}

/** Открытая выемка под точкой — по данным квадрата, даже если сам тоннель ещё не построен. */
export const overPit = (tile, x, y) => inPits(tile?.pits, { x, y });
const meets = (a, b) => a.minX < b.maxX && a.maxX > b.minX && a.minY < b.maxY && a.maxY > b.minY;
const near = (r, x, y) => x > r.bb.minX - 0.3 && x < r.bb.maxX + 0.3 && y > r.bb.minY - 0.3 && y < r.bb.maxY + 0.3 && inConvex(r.poly, x, y, 0.3);

function boxOf(poly) {
  const [xs, ys] = [poly.map((p) => p.x), poly.map((p) => p.y)];
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
}
