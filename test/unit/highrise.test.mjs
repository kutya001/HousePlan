/** Многоэтажки: типовой этаж, лифт, витраж, пандус и готовые здания. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { HIGHRISE_PRESETS } from '../../js/model/highrise.js';
import { buildHousePreset } from '../../js/model/presets.js';
import { checkProject } from '../../js/model/validate.js';
import { computeEstimate, estimateTotal } from '../../js/model/estimate.js';
import { createLevel, expandLevels, floorCount, levelElevation, levelStep, levelTop, normalizeProject, removeLevel, repeatOf, storeyNumber } from '../../js/model/project.js';
import { addAtticLevel, addTypicalLevel, detachTopStorey, settleGround } from '../../js/model/operations.js';
import { importProject, toExchange } from '../../js/io/exchange.js';
import { createItem } from '../../js/model/factories.js';
import { DoorAnimator } from '../../js/view3d/doors.js';
import { Batcher } from '../../js/view3d/batcher.js';
import { StoreyCopies } from '../../js/view3d/storeyCopies.js';
import { liftGaps, liftStops } from '../../js/geometry/lift.js';
import { stairsUnder } from '../../js/geometry/stairHoles.js';
import { cellarEntries } from '../../js/geometry/cellarEntry.js';
import { buildScene } from '../../js/view3d/SceneBuilder.js';
import { CollisionWorld } from '../../js/view3d/character/CollisionWorld.js';
import { CharacterController } from '../../js/view3d/character/CharacterController.js';

const near = (a, b, eps = 1e-6) => Math.abs(a - b) < eps;
const DT = 1 / 60;
const walkTo = (c, x, z, sec = 12) => {
  for (let t = 0; t < sec; t += DT) {
    const [dx, dz] = [x - c.pos.x, z - c.pos.z];
    const d = Math.hypot(dx, dz);
    if (d < 0.12) return true;
    c.update(DT, { x: dx / d, z: dz / d });
  }
  return false;
};

test('типовой этаж: отметки, номера и имена с учётом повторов', () => {
  const p = buildHousePreset('panel9');
  const [first, typical, top] = p.levels;
  assert.equal(floorCount(p), 9);
  assert.equal(repeatOf(p, typical), 7);
  assert.equal(typical.name, '2–8 этажи');
  assert.equal(top.name, '9 этаж');
  assert.ok(near(levelElevation(p, typical.id, 3), levelElevation(p, typical.id) + 3 * levelStep(typical)));
  assert.ok(near(levelElevation(p, top.id), levelElevation(p, first.id) + 8 * levelStep(typical)));
  assert.ok(near(levelTop(p, typical.id), levelElevation(p, top.id) - typical.slab, 0.01) || near(levelTop(p, typical.id), levelElevation(p, top.id), 0.01));
  assert.deepEqual([storeyNumber(p, first.id), storeyNumber(p, typical.id, 0), storeyNumber(p, typical.id, 6), storeyNumber(p, top.id)], [1, 2, 8, 9]);
});

test('типовой этаж: чужие значения повтора отбрасываются, первый этаж и подвал не повторяются', () => {
  const p = buildHousePreset('panel9');
  p.levels[1].repeat = 9999;
  p.levels[0].repeat = 5;
  const q = normalizeProject(structuredClone(p));
  assert.equal(repeatOf(q, q.levels[0]), 1);
  assert.ok(repeatOf(q, q.levels[1]) <= 60);
  for (const bad of [-3, 'много', NaN, 1]) {
    const r = structuredClone(p);
    r.levels[1].repeat = bad;
    assert.equal(normalizeProject(r).levels[1].repeat, undefined, String(bad));
  }
});

test('добавить типовой и отделить верхний: этажей столько же, крыша — наверху', () => {
  const p = buildHousePreset('house9');
  const was = floorCount(p);
  addTypicalLevel(p, 5);
  assert.equal(floorCount(p), was + 5);
  const typical = p.levels.at(-1);
  assert.equal(repeatOf(p, typical), 5);
  const top = detachTopStorey(p, typical.id);
  assert.equal(floorCount(p), was + 5);
  assert.equal(repeatOf(p, typical), 4);
  assert.ok(p.walls.some((w) => w.levelId === top.id));
  assert.ok(!p.roofs.some((r) => r.levelId === typical.id));
});

test('смета с повторами равна смете того же дома, где каждый этаж нарисован', () => {
  for (const { id } of HIGHRISE_PRESETS) {
    const p = buildHousePreset(id);
    const full = expandLevels(p);
    assert.equal(full.levels.length, p.levels.reduce((n, l) => n + repeatOf(p, l), 0));
    const [a, b] = [computeEstimate(p), computeEstimate(full)];
    assert.ok(near(a.summary.total, b.summary.total, 0.5), `${id}: площадь ${a.summary.total} и ${b.summary.total}`);
    const [x, y] = [estimateTotal(a, {}), estimateTotal(b, {})];
    assert.ok(Math.abs(x - y) < y * 0.002, `${id}: ${x} и ${y}`);
  }
});

test('готовые здания: любое число подъездов и этажей — без замечаний, обмен ничего не теряет', () => {
  for (const { id, params = [] } of HIGHRISE_PRESETS) {
    for (const edge of ['min', 'max']) {
      const p = buildHousePreset(id, Object.fromEntries(params.map((x) => [x.key, x[edge]])));
      assert.deepEqual(checkProject(p).map((i) => i.title), [], `${id} ${edge}`);
      const q = importProject(toExchange(p)).project;
      assert.deepEqual(q.levels.map((l) => l.repeat || 1), p.levels.map((l) => l.repeat || 1));
      assert.equal(floorCount(q), floorCount(p));
    }
  }
});

test('проверка: высокий дом без лифта и этаж, который лифт проезжает мимо', () => {
  const p = buildHousePreset('panel9');
  const lift = p.items.find((i) => i.type === 'lift');
  assert.equal(liftGaps(p, lift).length, 0);
  const typical = p.levels[1];
  const skip = { ...p, items: p.items.filter((i) => !(i.type === 'lift' && i.levelId === typical.id)) };
  assert.ok(checkProject(skip).some((i) => i.title.startsWith('Лифт проезжает мимо') && i.levelId === typical.id));
  const none = { ...p, items: p.items.filter((i) => i.type !== 'lift') };
  assert.equal(checkProject(none).filter((i) => i.title === 'Нет лифта').length, 1);
  assert.ok(!checkProject(buildHousePreset('brick5')).some((i) => i.title === 'Нет лифта'));
});

test('лифт останавливается на каждом повторе и в парковке', () => {
  const p = buildHousePreset('complex', { sections: 1, floors: 16 });
  const stops = liftStops(p, p.items.find((i) => i.type === 'lift'));
  assert.equal(stops.length, 17);
  assert.equal(stops[0].label, '−1');
  assert.equal(stops.at(-1).label, '16');
  for (let i = 1; i < stops.length; i++) assert.ok(stops[i].y > stops[i - 1].y + 2.5);
});

test('проём над лестницей: на типовом этаже — и от нижнего, и от своего марша, на верхнем — один', () => {
  const p = buildHousePreset('panel9', { sections: 1 });
  for (const l of p.levels.slice(1)) assert.equal(stairsUnder(p, l.id).length, 1, l.name);
  assert.equal(p.stairs.filter((s) => s.levelId === p.levels.at(-1).id).length, 0);
});

test('3D: этажи-повторы стоят по высоте, без NaN, ничего выше крыши', () => {
  for (const { id } of HIGHRISE_PRESETS) {
    const p = buildHousePreset(id);
    const opts = { activeLevelId: p.levels[0].id, roofs: true, furniture: true, textures: false, layers: {}, edges: false, scenery: false };
    const root = buildScene(p, opts);
    root.updateMatrixWorld(true);
    const box = new THREE.Box3();
    for (const ch of root.children) if (ch.name !== 'site') box.expandByObject(ch);
    assert.ok(Number.isFinite(box.min.y + box.max.y + box.min.x + box.max.x), `${id}: NaN`);
    const top = levelTop(p, p.levels.at(-1).id);
    assert.ok(box.max.y > top - 0.3 && box.max.y < top + 3, `${id}: верх ${box.max.y}, а крыша ${top}`);
    const typical = p.levels.find((l) => l.repeat > 1);
    const parts = root.children.filter((c) => c.userData.storey > 0);
    assert.equal(new Set(parts.map((c) => c.userData.storey)).size, repeatOf(p, typical) - 1, id);
    for (const c of parts) assert.ok(near(c.position.y, c.userData.storey * levelStep(typical)), id);
    // для просмотра повторы рисует видеокарта — в самой сцене их нет
    assert.equal(buildScene(p, { ...opts, copies: false }).children.filter((c) => c.userData.storey).length, 0);
  }
});

test('прогулка: по лестнице с типового этажа на следующий такой же', () => {
  const p = buildHousePreset('panel9', { sections: 1 });
  const typical = p.levels[1];
  const world = new CollisionWorld(p);
  const c = new CharacterController(world);
  const st = p.stairs.find((s) => s.levelId === typical.id);
  for (const k of [0, 4]) {
    const y0 = levelElevation(p, typical.id, k);
    c.place(0.2, 1.2, y0 + 0.5);
    assert.ok(near(c.pos.y, y0, 0.03), `пол ${k + 2} этажа: ${c.pos.y} вместо ${y0}`);
    assert.equal(world.storeyAt(c.pos.y, typical.id), k);
    // вход в марш с одной стороны, выход — с другой: который из двух идёт вверх, пробуем оба
    let up = false;
    for (const side of [-0.6, 0.6]) {
      c.place(st.x, 1.4, y0 + 0.5);
      walkTo(c, st.x + side, 2.0, 4);
      walkTo(c, st.x + side, st.y + st.length / 2 - 0.45, 8);
      walkTo(c, st.x - side, st.y + st.length / 2 - 0.45, 4);
      walkTo(c, st.x - side, 1.4, 8);
      if (near(c.pos.y, y0 + levelStep(typical), 0.05)) up = true;
      if (up) break;
    }
    assert.ok(up, `с ${k + 2} этажа не подняться: высота ${c.pos.y}, ждали ${y0 + levelStep(typical)}`);
    assert.equal(world.storeyAt(c.pos.y, typical.id), k + 1);
  }
});

test('пандус в парковку: съезжаешь с улицы до самого пола', () => {
  const p = buildHousePreset('complex', { sections: 1, floors: 9 });
  const [e] = cellarEntries(p);
  assert.ok(e.ramp, 'спуск не пандус');
  const y = levelElevation(p, p.levels[0].id);
  const x0 = Math.min(...e.ramp.poly.map((q) => q.x));
  const z = (Math.min(...e.ramp.poly.map((q) => q.y)) + Math.max(...e.ramp.poly.map((q) => q.y))) / 2;
  const c = new CharacterController(new CollisionWorld(p, { doorPassable: () => true }));
  c.place(x0 - 1, z, 1);
  assert.ok(Math.abs(c.pos.y) < 0.1, `на улице ${c.pos.y}`);
  walkTo(c, -11.8, z, 30);
  assert.ok(Math.abs(c.pos.y - y) < 0.35, `у ворот ${c.pos.y}, пол парковки ${y}`);
});

test('этаж без повторов ведёт себя как раньше', () => {
  const p = buildHousePreset('house9');
  assert.equal(expandLevels(p).levels.length, p.levels.length);
  assert.equal(floorCount(p), p.levels.length);
  assert.equal(repeatOf(p, createLevel(1, { repeat: 5 })), 5);
});

const SCENE = { roofs: true, furniture: true, textures: false, layers: {}, edges: false, scenery: false };
const heightOf = (root) => {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3();
  for (const ch of root.children) if (ch.name !== 'site') box.expandByObject(ch);
  return box.max.y;
};

test('дымоход один: типовой этаж и отделение верхнего его не размножают, в 3D он не торчит выше своего верха', () => {
  const p = buildHousePreset('box2');
  p.items.push(createItem(p.levels.at(-1).id, 'chimney', 1, 1), createItem(p.levels.at(-1).id, 'canopy', 0, 3));
  addTypicalLevel(p, 5);
  const typical = p.levels.at(-1);
  assert.deepEqual(p.items.filter((i) => i.levelId === typical.id).map((i) => i.type), []);
  detachTopStorey(p, typical.id);
  assert.equal(p.items.filter((i) => i.type === 'chimney').length, 1);
  // и на самом типовом этаже он нарисован один раз
  const q = buildHousePreset('box2');
  addTypicalLevel(q, 5);
  const bare = heightOf(buildScene(q, { ...SCENE, activeLevelId: q.levels[0].id }));
  q.items.push(createItem(q.levels.at(-1).id, 'chimney', 1, 1));
  const top = heightOf(buildScene(q, { ...SCENE, activeLevelId: q.levels[0].id }));
  assert.ok(top < bare + 2, `кровля ${bare}, дымоход ${top}`);
});

test('двери: у каждого повтора свои, остальные двери дома смена повтора не трогает', () => {
  const d = new DoorAnimator();
  d.set('вход', true);
  d.set('квартира', true);
  d.update(1);
  d.at(new Map([['квартира', 3]]));
  assert.equal(d.isOpen('вход'), true);
  assert.equal(d.isOpen('квартира'), false);
  d.at(new Map([['квартира', 0]]));
  assert.equal(d.isOpen('квартира'), true);
  assert.equal(d.amount('квартира'), 1);
});

test('копии этажа: со сменой материала сетки берётся новая копия, а не прежняя', () => {
  const p = buildHousePreset('panel9', { sections: 1 });
  const typical = p.levels[1];
  const batcher = new Batcher();
  const view = { app: { project: p, state: { settings: {}, activeLevelId: typical.id } }, camera: new THREE.PerspectiveCamera(), character: {}, hidden: { groups: new Set() }, batcher };
  const copies = new StoreyCopies(view);
  view.root = buildScene(p, { ...SCENE, activeLevelId: typical.id, copies: false });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(), [new THREE.MeshBasicMaterial()]); // такую сетку не объединить
  const holder = new THREE.Group();
  holder.userData.levelIndex = 1;
  holder.add(mesh);
  view.root.add(holder);
  batcher.build(view.root);
  copies.build(view.root);
  const of = () => copies.levels[0].list.filter((m) => m.material === mesh.material).length;
  assert.equal(of(), 1);
  assert.ok(copies.levels[0].list.every((m) => m.count <= 6));
  mesh.material = [new THREE.MeshBasicMaterial({ color: '#0000ff' })];
  copies.release();
  batcher.build(view.root);
  copies.build(view.root);
  assert.equal(of(), 1, 'на повторах остался старый материал');
});

test('витраж в мансарде не торчит над скатами', () => {
  const p = buildHousePreset('box1');
  for (const w of p.walls) w.type = 'curtain';
  addAtticLevel(p);
  const plain = structuredClone(p);
  for (const w of plain.walls) w.type = 'aerated';
  const [a, b] = [p, plain].map((x) => heightOf(buildScene(x, { ...SCENE, roofs: false, activeLevelId: x.levels[0].id })));
  assert.ok(a < b + 0.05, `каркас ${a}, обычные стены ${b}`);
});

test('типовой этаж стал первым: этажей не убавилось, первый — обычный', () => {
  const p = buildHousePreset('tower', { floors: 20 });
  removeLevel(p, p.levels[0].id);
  settleGround(p);
  assert.equal(floorCount(p), 19);
  assert.deepEqual(p.levels.map((l) => l.repeat || 1), [1, 17, 1]);
  assert.equal(floorCount(normalizeProject(structuredClone(p))), 19);
});

test('проверка: под лестницей типового этажа нет нижней, а на типовом — нет своей', () => {
  const p = buildHousePreset('panel9', { sections: 1 });
  const only = (id) => ({ ...p, stairs: p.stairs.filter((s) => s.levelId === id) });
  assert.ok(checkProject(only(p.levels[1].id)).some((i) => i.title === 'Лестница типового этажа не продолжает нижнюю'));
  assert.ok(checkProject(only(p.levels[0].id)).some((i) => i.title.endsWith('нет лестницы')));
});
