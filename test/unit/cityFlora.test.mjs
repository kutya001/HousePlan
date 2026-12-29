import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { CityDoc, cityGround, unpackHeights } from '../../js/model/city.js';
import { cityTrees } from '../../js/geometry/cityBuilding.js';
import { SPECIES, VARIANTS, cityFlora, treeKind } from '../../js/geometry/cityFlora.js';
import { Traffic, trafficNet } from '../../js/geometry/cityTraffic.js';
import { CityTrees, TREE_FORMS } from '../../js/view3d/city/CityTrees.js';
import { SAMPLE_H, farTree, nearTree } from '../../js/view3d/city/treeModels.js';
import { rng } from '../../js/view3d/random.js';

const read = (f) => JSON.parse(readFileSync(new URL(`../../cities/bishkek/${f}.json`, import.meta.url), 'utf8'));
const meta = read('city');
meta.heights = unpackHeights(read('heights'));
const ground = (x, y) => cityGround(meta, x, y);
const doc = new CityDoc(meta);
const tile = doc.addTile('0_-1', read('0_-1'));
const parts = [0, 1, 2, 3].map((i) => ({ x: tile.x + (i % 2) * 500, y: tile.y + (i >> 1) * 500, size: 500 }));
const count = (g) => g.attributes.position.count / 3;

test('породы деревьев: разные, по росту и ширине, всегда одни и те же', () => {
  const list = parts.flatMap((q) => cityFlora(cityTrees(tile, 900, q), tile.areas));
  const by = {};
  for (const p of list) by[p.kind] = (by[p.kind] || 0) + 1;
  assert.deepEqual(Object.keys(by).sort(), Object.keys(SPECIES).sort());
  assert.ok(Math.max(...Object.values(by)) < list.length * 0.5, 'одной породы не больше половины');
  for (const p of list) {
    assert.ok([p.x, p.y, p.h, p.r, p.turn, p.tone, p.shade].every(Number.isFinite));
    assert.ok(p.r > 0.2 && p.r < 9 && p.h > 1.5 && p.h < 40 && p.form >= 0 && p.form < VARIANTS);
  }
  const spots = cityTrees(tile, 900, parts[0]);
  assert.deepEqual(cityFlora([...spots].reverse(), tile.areas).reverse(), cityFlora(spots, tile.areas));
  // у стены крона не толще, чем позволено
  assert.ok(treeKind({ x: 5, y: 5, r: 1.6, h: 18 }).r < 4);
  // среди близких соседей чаще одна порода
  const same = (a, b) => treeKind({ x: a, y: b, r: 3, h: 13 }).kind;
  let alike = 0;
  for (let i = 0; i < 400; i++) alike += same(i * 70 + 10, 30) === same(i * 70 + 20, 40);
  assert.ok(alike > 160, `${alike} из 400`);
});

test('формы деревьев: без NaN, нормали единичные, в своих габаритах и бюджете; дальняя совпадает с ближней', () => {
  const check = (g, r, h, name) => {
    const { position, normal, uv, color, leaf } = g.attributes;
    for (const a of [position, normal, uv, color, leaf]) assert.ok(a.array.every(Number.isFinite), name);
    for (let i = 0; i < position.count; i++) {
      assert.ok(Math.abs(Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i)) - 1) < 1e-3, `${name}: нормаль`);
      assert.ok(Math.hypot(position.getX(i), position.getZ(i)) < r * 1.12 + 0.02, `${name}: шире кроны`);
      assert.ok(position.getY(i) < h * 1.02 && position.getY(i) > -0.7, `${name}: высота`);
      assert.ok(uv.getX(i) >= 0 && uv.getX(i) <= 1 && uv.getY(i) >= 0 && uv.getY(i) <= 1);
    }
  };
  for (const kind of Object.keys(SPECIES)) {
    const H = SAMPLE_H[kind];
    for (let form = 0; form < VARIANTS; form++) {
      const g = nearTree(kind, form);
      check(g, H * SPECIES[kind].wide, H, kind);
      assert.ok(count(g) > 200 && count(g) < 900, `${kind}: ${count(g)}`);
      assert.deepEqual(nearTree(kind, form).attributes.position.array, g.attributes.position.array);
    }
    assert.notDeepEqual(nearTree(kind, 0).attributes.position.array, nearTree(kind, 1).attributes.position.array);
  }
  for (const shape of ['round', 'column', 'cone']) {
    const g = farTree(shape);
    check(g, 1.08, 1, shape);
    assert.ok(count(g) <= 110, `${shape}: ${count(g)}`);
  }
});

test('деревья в 3D: рядом настоящие в пределах бюджета, вдали дешёвые, на «Быстро» — только дешёвые', () => {
  const group = new THREE.Group();
  const plantAll = (trees) => parts.map((q) => trees.plant(q, cityTrees(tile, trees.limit, q), tile.areas));
  const trees = new CityTrees(group, ground, 'medium');
  const meshes = plantAll(trees).flat();
  assert.ok(meshes.length <= parts.length * 3 && meshes.every((m) => m.castShadow && m.boundingSphere.radius > 0));
  const eye = new THREE.Vector3(230, ground(230, -150) + 2, -150);
  assert.deepEqual(trees.update(eye, 0), { gathered: true, sway: true });
  assert.equal(trees.update(eye, 16).gathered, false);
  const s = trees.stats();
  assert.ok(s.near > 40 && s.near <= 230 && s.nearCalls <= TREE_FORMS && s.nearTris < 200000 && s.farTris < 220000, JSON.stringify(s));
  const m = new THREE.Matrix4();
  const at = new THREE.Vector3();
  for (const mesh of [...meshes, ...group.children]) {
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, m);
      at.setFromMatrixPosition(m);
      assert.ok(m.elements.every(Number.isFinite) && Math.abs(at.y - ground(at.x, at.z)) < 0.01);
      if (group.children.includes(mesh)) assert.ok(at.distanceTo(eye) < 145);
    }
  }
  // взгляд замер — ветер стихает, кадры больше не нужны
  assert.equal(trees.update(eye, 60000).sway, false);
  // улетели — ближних нет
  trees.update(new THREE.Vector3(9000, 2000, 9000), 60016);
  assert.equal(trees.near, 0);
  assert.ok(group.children.every((o) => !o.visible));
  for (const q of parts) trees.drop(q);
  trees.dispose();
  assert.equal(group.children.length, 0);
  const low = new CityTrees(group, ground, 'low');
  plantAll(low);
  assert.deepEqual(low.update(eye, 0), { gathered: false, sway: false });
  assert.equal(group.children.length, 0);
  low.dispose();
});

test('движение: машины едут по своей стороне улицы, не слипаются и не исчезают все разом', () => {
  const net = trafficNet([tile]);
  assert.ok(net.ways.length > 20);
  const sim = new Traffic({ count: 24, reach: 300, random: rng(7) });
  sim.setNet(net);
  const eye = { x: 300, y: -520 };
  let gone = 0;
  const from = new Map();
  for (let k = 0; k < 1200; k++) {
    sim.step(0.05, eye);
    if (k < 100) continue;
    gone = Math.max(gone, 24 - sim.cars.length);
    for (const c of sim.cars) {
      assert.ok([c.x, c.y, c.ux, c.uy, c.v].every(Number.isFinite) && c.v >= -0.01 && c.v < 25);
      if (!from.has(c)) from.set(c, { x: c.x, y: c.y });
      const off = Math.min(...net.ways.filter((w) => !w.path.beyond(c, 12)).map((w) => w.path.near(c).d - w.width / 2));
      assert.ok(off < 1.5, `машина в ${off.toFixed(1)} м от дороги`);
    }
  }
  assert.ok(gone < 10, `не хватает ${gone}`);
  assert.ok([...from].some(([c, p]) => Math.hypot(c.x - p.x, c.y - p.y) > 100));
  // перед пешеходом машина встаёт
  const way = { path: net.ways.reduce((a, b) => (b.path.L > a.path.L ? b : a)).path, width: 11, speed: 14, only: 0 };
  sim.setNet({ ways: [], nodes: new Map() });
  const car = { way, s: 2, dir: 1, kind: 'car', tone: 0, v: 10, hurry: 1 };
  Object.assign(car, sim._place(car));
  sim.cars = [car];
  const stop = sim._place({ ...car, s: 32 });
  for (let k = 0; k < 200; k++) sim.step(0.05, car, stop);
  assert.ok(car.v < 0.5 && Math.hypot(car.x - stop.x, car.y - stop.y) > 2, `${car.v} ${Math.hypot(car.x - stop.x, car.y - stop.y)}`);
});
