/** Проёмы в перекрытии, эскалаторы, стеклянные лифты, подиум: вырезы, ограды, физика, обмен, проверка. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { B, R } from '../../js/model/presetBuilder.js';
import { createLevel, normalizeProject, removeLevel, renumberLevels, voidsOf, levelElevation, repeatOf } from '../../js/model/project.js';
import { addBasementLevel, detachTopStorey } from '../../js/model/operations.js';
import { addBridge, twinLift, voidOverRoom } from '../../js/model/atrium.js';
import { cutPolygon, partsArea } from '../../js/geometry/polygonCut.js';
import { floorAt, floorGuards, floorShare } from '../../js/geometry/floorHoles.js';
import { escalatorAngle, isEscalator, SPEED } from '../../js/geometry/escalator.js';
import { liftShafts } from '../../js/geometry/lift.js';
import { itemElevation } from '../../js/model/layers.js';
import { checkProject } from '../../js/model/validate.js';
import { computeEstimate } from '../../js/model/estimate.js';
import { importProject, toExchange } from '../../js/io/exchange.js';
import { buildScene } from '../../js/view3d/SceneBuilder.js';
import { highlighted } from '../../js/view3d/materials.js';
import { Batcher } from '../../js/view3d/batcher.js';
import { Motion } from '../../js/view3d/motion.js';
import { CollisionWorld } from '../../js/view3d/character/CollisionWorld.js';
import { CharacterController } from '../../js/view3d/character/CharacterController.js';
import { buildHousePreset } from '../../js/model/presets.js';

const near = (a, b, eps = 0.02) => Math.abs(a - b) < eps;
const DT = 1 / 60;
const run = (c, sec, dir = null) => {
  for (let t = 0; t < sec; t += DT) c.update(DT, dir || { x: 0, z: 0 });
};

/** Коробка 20×14 м, n этажей по 3 м; на верхних — проём 8×6 м посередине. */
function hall({ floors = 2, repeat = 1, pit = true } = {}) {
  const b = new B('Зал', { height: 3, foundation: 0.3 });
  for (let i = 1; i < floors; i++) b.p.levels.push(createLevel(i, { height: 3 }));
  if (repeat > 1) b.p.levels.at(-1).repeat = repeat;
  renumberLevels(b.p);
  for (let i = 0; i < floors; i++) {
    b.loop(i, R(-10, -7, 10, 7));
    b.room(i, 'Зал', R(-10, -7, 10, 7), 'tile');
  }
  if (pit) b.void(1, R(-4, -3, 4, 3), { through: floors - 1 });
  return b;
}
const walker = (p, x, z, levelId) => {
  const world = new CollisionWorld(p);
  const c = new CharacterController(world);
  c.place(x, z, levelElevation(p, levelId) + 0.3);
  return { c, world };
};

test('вырез: площадь кусков и отверстий сходится, отверстие на краю и пересекающиеся — тоже', () => {
  const sq = R(0, 0, 10, 10);
  assert.ok(near(partsArea(cutPolygon(sq, [R(2, 2, 4, 4)])), 96));
  assert.ok(near(partsArea(cutPolygon(sq, [R(-1, 2, 4, 4)])), 92));
  assert.ok(near(partsArea(cutPolygon(sq, [R(2, 2, 6, 6), R(4, 4, 8, 8)])), 72));
  const split = cutPolygon(sq, [R(-1, 4, 11, 6)]);
  assert.equal(split.length, 2);
  assert.ok(near(partsArea(split), 80));
  assert.deepEqual(cutPolygon(sq, [R(-1, -1, 11, 11)]), []);
});

test('проём: пола нет, по краю ограда; без ограды — упадёшь на этаж ниже', () => {
  const { p } = hall();
  const [low, up] = p.levels;
  assert.equal(floorAt(p, up.id)({ x: 0, y: 0 }), false);
  assert.equal(floorAt(p, up.id)({ x: 6, y: 0 }), true);
  assert.ok(near(floorShare(p, p.rooms[1]), 1 - 48 / 280));
  const len = floorGuards(p, up.id, []).flatMap((g) => g.lines).reduce((s, l) => s + l.slice(1).reduce((q, a, i) => q + Math.hypot(a.x - l[i].x, a.y - l[i].y), 0), 0);
  assert.ok(near(len, 28, 0.6), `ограда ${len} м`);
  // перила держат
  const { c } = walker(p, 6, 0, up.id);
  run(c, 3, { x: -1, z: 0 });
  assert.ok(c.pos.x > 4 && near(c.pos.y, levelElevation(p, up.id), 0.05), JSON.stringify(c.pos));
  // без ограды — вниз
  p.voids[0].railing = 'none';
  const { c: d } = walker(p, 6, 0, up.id);
  run(d, 4, { x: -1, z: 0 });
  assert.ok(near(d.pos.y, levelElevation(p, low.id), 0.05), JSON.stringify(d.pos));
});

test('проём сквозь этажи и повторы: вставка этажа растягивает его, удаление этажа с ним — укорачивает', () => {
  const { p } = hall({ floors: 3, repeat: 3 });
  assert.equal(repeatOf(p, p.levels[2]), 3);
  assert.deepEqual(p.levels.map((l) => voidsOf(p, l.id).length), [0, 1, 1]);
  const top = detachTopStorey(p, p.levels[2].id);
  assert.equal(voidsOf(p, top.id).length, 1);
  addBasementLevel(p);
  assert.deepEqual(p.levels.map((l) => voidsOf(p, l.id).length), [0, 0, 1, 1, 1]);
  removeLevel(p, p.levels[2].id);
  assert.deepEqual(p.levels.map((l) => voidsOf(p, l.id).length), [0, 0, 1, 1]);
});

test('старый проект без voids открывается, плохие проёмы отбрасываются', () => {
  const { p } = hall();
  const old = structuredClone(p);
  delete old.voids;
  assert.deepEqual(normalizeProject(old).voids, []);
  const bad = structuredClone(p);
  bad.voids.push({ id: 'x', levelId: p.levels[1].id, points: [{ x: 0, y: 0 }] }, { id: 'y', levelId: 'нет', points: R(0, 0, 1, 1) });
  bad.voids[0].through = 'много';
  const q = normalizeProject(bad);
  assert.equal(q.voids.length, 1);
  assert.equal(q.voids[0].through, 1);
});

test('«второй свет над комнатой», мостик и второй лифт', () => {
  const b = hall({ pit: false });
  const v = voidOverRoom(b.p, b.p.rooms[0]);
  assert.equal(v.levelId, b.p.levels[1].id);
  assert.ok(floorShare(b.p, b.p.rooms[1]) < 0.1);
  assert.equal(voidOverRoom(b.p, b.p.rooms[0]), null, 'второй раз вырезать нечего');
  const parts = addBridge(b.p, v.id, { x: 0, y: 0 });
  assert.equal(parts.length, 2);
  assert.equal(b.p.voids.length, 2);
  assert.equal(floorAt(b.p, b.p.levels[1].id)({ x: 0, y: 5 }), true);
  for (const i of [0, 1]) b.item(i, 'lift', -8, 0, 0, { liftKind: 'glass' });
  assert.equal(twinLift(b.p, b.p.items[0]).length, 2);
  assert.equal(liftShafts(b.p).length, 2);
});

test('эскалатор: наклон 30°, везёт наверх сам, по встречному можно подняться пешком', () => {
  const b = hall({ pit: false });
  b.stair(0, 'escalator', 0, 0, 0, { rise: 3.25 });
  const { p } = b;
  const s = p.stairs[0];
  assert.ok(near(escalatorAngle(s, 3.25), 30, 0.6));
  assert.deepEqual(checkProject(p).filter((i) => i.refs?.some((r) => r.kind === 'stair')), []);
  const { c } = walker(p, 0, s.length / 2 - 0.5, p.levels[0].id);
  run(c, 1.1, { x: 0, z: -0.5 });
  const y0 = c.pos.y;
  run(c, 4);
  assert.ok(c.pos.y > y0 + 0.7, `стоит на ступени и едет: ${y0} → ${c.pos.y}`);
  run(c, 20);
  assert.ok(near(c.pos.y, levelElevation(p, p.levels[1].id), 0.06), `доехал: ${c.pos.y}`);
  // навстречу ходу: везёт вниз, но идти быстрее
  s.dir = 'down';
  const { c: d } = walker(p, 0, s.length / 2 - 0.5, p.levels[0].id);
  run(d, 14, { x: 0, z: -1 });
  assert.ok(d.pos.y > levelElevation(p, p.levels[1].id) - 0.1, `поднялся: ${d.pos.y}`);
  assert.ok(SPEED < 1);
});

test('траволатор на ровном полу везёт, подиум поднимает и мебель, и манекен', () => {
  const b = hall({ pit: false });
  b.item(0, 'moving_walk', 5, 0, 0);
  b.item(0, 'podium', -5, 0, 0, { w: 5, d: 5, h: 0.5 });
  b.item(0, 'chair', -5, -1);
  const { p } = b;
  assert.ok(near(itemElevation(p, p.items[2]), 0.5));
  assert.deepEqual(checkProject(p).filter((i) => i.levelId === p.levels[0].id && i.refs.some((r) => r.kind === 'item')), []);
  const { c } = walker(p, 5, 3, p.levels[0].id);
  run(c, 4);
  assert.ok(c.pos.z < 1.6, `проехал: ${c.pos.z}`);
  const { c: d } = walker(p, -6.5, 4, p.levels[0].id);
  run(d, 3, { x: 0, z: -1 });
  assert.ok(d.pos.y > levelElevation(p, p.levels[0].id) + 0.45, `взошёл по ступеням: ${d.pos.y}`);
  p.items[1].edge = 'ramp';
  const { c: e } = walker(p, -6.5, 4, p.levels[0].id);
  run(e, 3.6, { x: 0, z: -1 });
  assert.ok(e.pos.y > levelElevation(p, p.levels[0].id) + 0.45, `взошёл по пандусу: ${e.pos.y}`);
});

test('3D: ступени едут без пересборки, стеклянный лифт — одна кабина на шахту и ходит плавно', () => {
  const p = buildHousePreset('atrium');
  const root = buildScene(p, { activeLevelId: p.levels[0].id, roofs: true, furniture: true, textures: false, layers: {}, edges: false });
  const belts = [];
  const cars = [];
  root.traverse((o) => {
    if (o.userData.belt) belts.push(o);
    if (o.userData.liftCar) cars.push(o);
    if (o.isMesh) assert.ok(!Number.isNaN(o.geometry.attributes.position?.array[0]));
  });
  assert.equal(belts.length, 2, 'два встречных полотна');
  assert.equal(cars.length, 2);
  const steps = belts[0].isInstancedMesh ? belts[0] : belts[0].children.find((x) => x.isInstancedMesh);
  const at = () => {
    const m = new THREE.Matrix4();
    steps.getMatrixAt(5, m);
    return m.elements.slice(12, 15);
  };
  const m = new Motion();
  m.attach(root);
  const was = at();
  for (let i = 0; i < 20; i++) m.update(DT);
  assert.notDeepEqual(at(), was);
  const it = p.items.find((i) => i.liftKind && i.levelId === p.levels[1].id);
  const { car, y } = m.stop(it.id, 0);
  m.send(car, y);
  let prev = car.y ?? cars[0].position.y;
  for (let i = 0; i < 60 * 20 && !m.at(car, y); i++) m.update(DT);
  assert.ok(m.at(car, y), `кабина доехала (${prev} → ${y})`);
});

test('обмен туда-обратно: проёмы, эскалатор, траволатор, вид лифта, подиум', () => {
  const b = hall({ floors: 3 });
  b.p.voids[0].railStyle = 'forged';
  b.stair(0, 'escalator', 7, 0, 0, { rise: 3.25, pair: true, dir: 'down' });
  b.item(0, 'moving_walk', -7, 0, 0, { dir: 'down' });
  b.item(0, 'lift', -2, 5, 0, { liftKind: 'round' });
  b.item(0, 'podium', 0, 0, 0, { edge: 'ramp' });
  const out = toExchange(b.p);
  assert.equal(out.levels[0].voids, undefined, 'пустой список не пишем');
  const q = importProject(JSON.stringify(out)).project;
  assert.deepEqual(q.voids.map((v) => [v.points, v.through, v.railStyle]), b.p.voids.map((v) => [v.points, v.through, v.railStyle]));
  const s = q.stairs.find(isEscalator);
  assert.deepEqual([s.shape, s.dir, s.pair, s.width, s.length], ['escalator', 'down', true, 3.2, b.p.stairs[0].length]);
  assert.deepEqual(q.items.map((i) => i.dir || i.liftKind || i.edge), ['down', 'round', 'ramp']);
  assert.deepEqual(toExchange(q), out);
});

test('проверка и смета: мебель над проёмом — ошибка, крутой эскалатор — замечание, цены есть', () => {
  const b = hall();
  b.item(1, 'sofa', 0, 0);
  b.stair(0, 'escalator', 7, 0, 0, { length: 5 });
  const titles = checkProject(b.p).map((i) => i.title);
  assert.ok(titles.some((t) => t.includes('над проёмом')), titles.join());
  assert.ok(titles.some((t) => t.includes('слишком крутой')), titles.join());
  const rows = computeEstimate(b.p).sections.flatMap((s) => s.rows);
  for (const k of ['stair_escalator', 'void_rail']) assert.ok(rows.find((r) => r.key === k)?.qty > 0, k);
});

test('подсветка выделения не ломает материал без свечения: табло лифта', () => {
  const plain = new THREE.MeshBasicMaterial();
  assert.equal(highlighted(plain), plain);
  assert.ok(highlighted(new THREE.MeshStandardMaterial()).emissive.getHex());
});

test('купол и зенитный фонарь из «Архитектуры» над проёмом: стоят на верху стен, замечаний и поломок нет', () => {
  for (const type of ['arch_dome', 'arch_skylight']) {
    const p = buildHousePreset('atrium', { floors: 5 });
    const top = p.levels.at(-1);
    const it = p.items.find((i) => i.type === 'atrium_roof');
    Object.assign(it, { type, w: 6, d: 6, h: 2.5 });
    it.levelId = top.id;
    assert.ok(itemElevation(p, it) >= top.height, type);
    assert.deepEqual(checkProject(p).filter((i) => i.refs?.some((r) => r.id === it.id)), [], type);
    const root = buildScene(p, { activeLevelId: top.id, roofs: true, furniture: true, textures: false, layers: {}, edges: false });
    const seen = [];
    root.traverse((o) => o.userData.ref?.id === it.id && seen.push(o));
    assert.ok(seen.length, type);
    const world = new CollisionWorld(p);
    const v = p.voids[0];
    const y = levelElevation(p, v.levelId);
    assert.ok(world.supportAt(0, 0, y + 0.3).y < y - 1, `${type}: проём остался открыт`);
    const back = importProject(toExchange(p)).project;
    assert.ok(back.items.some((i) => i.type === type) && back.voids.length === p.voids.length);
  }
});

test('кабина панорамного лифта не склеивается со стенами дома: иначе картинка осталась бы внизу', () => {
  const p = buildHousePreset('atrium', { floors: 4 });
  const root = buildScene(p, { activeLevelId: p.levels[0].id, roofs: true, furniture: true, textures: false, layers: {}, edges: false });
  const batcher = new Batcher();
  batcher.build(root);
  const cars = [];
  root.traverse((o) => o.userData.liftCar && cars.push(o));
  assert.equal(cars.length, 2);
  for (const car of cars) car.traverse((o) => assert.ok(!batcher.byMesh.has(o)));
  batcher.clear();
});
