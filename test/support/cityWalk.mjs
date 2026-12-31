/** Город без экрана: настоящие CityWorld, тоннели и манекен — чтобы ходить по городу в модульных тестах. */
import * as THREE from 'three';
import { cityGround } from '../../js/model/city.js';
import { rim } from '../../js/geometry/cityBridges.js';
import { CityEntries } from '../../js/model/cityEntries.js';
import { CityWorld } from '../../js/view3d/city/CityWorld.js';
import { CityTunnels } from '../../js/view3d/city/CityTunnels.js';
import { CityBridges } from '../../js/view3d/city/CityBridges.js';
import { CityRoads } from '../../js/view3d/city/CityRoads.js';
import { CharacterController } from '../../js/view3d/character/CharacterController.js';

const run = (job) => {
  let step = job.next();
  while (!step.done) step = job.next();
};

/** doc — CityDoc; near(cell) — какие клетки построить. @returns { world, ground, tunnels, build(key) } */
export function cityWalk(doc, near = () => true) {
  const ground = doc.meta.heights ? (x, y) => cityGround(doc.meta, x, y) : () => 0;
  const city = {
    doc, ground, entries: new CityEntries(doc, ground), quality: 'medium', materials: { aniso: 1 }, houses: new Map(), walk: { world: null },
    redraw() {},
    geometryOf: () => new THREE.BufferGeometry(),
    streets: { mats: { plain: new THREE.Material(), lamp: new THREE.Material() }, settle() {}, roadAt: (x, y) => ground(x, y) + 0.05 },
  };
  city.roads = new CityRoads(city);
  city.bridges = new CityBridges(city);
  city.tunnels = new CityTunnels(city);
  const world = new CityWorld(doc, ground, city.entries, () => null, () => [], (x, z) => city.roads.surface(x, z), city.bridges, city.tunnels);
  city.walk.world = world;
  const build = (key) => {
    const tile = doc.tiles.get(key);
    const t = { tile, group: new THREE.Group(), quarters: [0, 1, 2, 3].map((i) => ({ x: tile.x + (i % 2) * 500, y: tile.y + (i >> 1) * 500, size: 500, tile, mesh: new THREE.Mesh() })) };
    for (const q of t.quarters) for (const { c } of city.roads.around(q, 0, 0)) if (near(c)) for (const part of ['bridges', 'tunnels']) if (city[part].want(t, c, 0)) run(city[part].job(t, q, c));
  };
  return { world, ground, tunnels: city.tunnels, build };
}

/**
 * Манекен бежит вдоль пути, off — на сколько в стороне. height(s) — каким должен быть пол,
 * also(p) — какой ещё пол там годится: край улицы на перекрёстке — это уже полотно поперечной.
 * @returns null — дошёл; иначе где и почему нет
 */
export function runAlong({ world }, path, { dir = 1, off = 0, height, also = () => [], slack = 1.2 }) {
  const { L } = path;
  // тропа в стороне от оси: на изломе — по биссектрисе, как и сама стенка
  const marks = [...path.cum, ...Array.from({ length: Math.floor(L) }, (_, i) => i + 0.5)].sort((a, b) => a - b);
  let way = marks.map((s) => ({ ...rim(path, s, off * dir), s, u: path.at(s) }));
  way = way.filter((p, i) => !i || !off || (p.x - way[i - 1].x) * p.u.ux + (p.y - way[i - 1].y) * p.u.uy > 0.01).filter((p) => p.s > 0.7 && p.s < L - 0.7);
  if (dir < 0) way.reverse();
  const [first] = way;
  const man = new CharacterController(world);
  world.reset();
  world.focus(first.x, first.y);
  man.place(first.x, first.y, height(first.s) + 0.5);
  let still = 0;
  for (let i = 1; i < way.length; ) {
    const goal = way[i];
    const l = Math.hypot(goal.x - man.pos.x, goal.y - man.pos.z);
    if (l < 0.6) {
      i++;
      still = 0;
      continue;
    }
    if (++still > 60) return `застрял на ${goal.s.toFixed(1)} из ${L.toFixed(0)}`;
    if (world.focus(man.pos.x, man.pos.z)) man.setWorld?.(world);
    const was = man.pos.y;
    man.update(1 / 30, { x: (goal.x - man.pos.x) / l, y: 0, z: (goal.y - man.pos.z) / l, run: true });
    if (Math.abs(man.pos.y - was) > 0.6) return `скачок ${(man.pos.y - was).toFixed(2)} м на ${goal.s.toFixed(1)} из ${L.toFixed(0)}`;
    const at = { x: man.pos.x, y: man.pos.z };
    const wrong = man.pos.y - height(path.near(at).s);
    if (Math.abs(wrong) > slack && !also(at).some((y) => Math.abs(man.pos.y - y) <= slack)) return `не на полу: ${wrong.toFixed(2)} м на ${goal.s.toFixed(1)} из ${L.toFixed(0)}`;
  }
  return null;
}
