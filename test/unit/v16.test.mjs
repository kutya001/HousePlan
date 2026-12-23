/** Ссылка на дом, солнце в комнатах, выравнивание, свои материалы, бассейн, арочная дверь, мебель в смете. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildHousePreset, HOUSE_PRESETS } from '../../js/model/presets.js';
import { createEmptyProject, normalizeProject, SITE_LEVEL } from '../../js/model/project.js';
import { createItem, createWall, createOpening, createRoom } from '../../js/model/factories.js';
import { CATALOG } from '../../js/model/catalog.js';
import { projectToHash, projectFromHash, isShareHash, shareLosses } from '../../js/io/shareLink.js';
import { roomSunHours, SUN_DAYS } from '../../js/geometry/roomSun.js';
import { arrangeItems, itemBox } from '../../js/model/arrange.js';
import { normalizeMaterials, removeMaterial, roomMaterial } from '../../js/model/ownMaterials.js';
import { ITEM_PRICES, pricedItem } from '../../js/model/itemPrices.js';
import { computeEstimate, estimateTotal, defaultPrice, PRICE_DEFAULTS } from '../../js/model/estimate.js';
import { setDoorArch, isArchedDoor } from '../../js/model/openings.js';
import { poolDepth, poolHole, poolWater, isDugPool } from '../../js/geometry/pool.js';
import { pointInPolygon } from '../../js/core/geometry.js';
import { CollisionWorld } from '../../js/view3d/character/CollisionWorld.js';
import { CharacterController } from '../../js/view3d/character/CharacterController.js';
import { buildRoomPapers } from '../../js/view3d/builders/buildStructure.js';
import { measure, measureText } from '../../js/view3d/Ruler3D.js';
import { carryOver } from '../../js/ai/assistant.js';

/** Комната 6×4 м с одним окном; side: 0 — север, 2 — юг. */
function box(side = 2) {
  const p = createEmptyProject();
  const lvl = p.levels[0].id;
  const c = [[-3, -2], [3, -2], [3, 2], [-3, 2]].map(([x, y]) => ({ x, y }));
  const walls = c.map((a, i) => createWall(lvl, a, c[(i + 1) % 4], { thickness: 0.4 }));
  p.walls.push(...walls);
  p.openings.push(createOpening(walls[side].id, 'window', { t: 3, width: 1.6, height: 1.4, sill: 0.9 }));
  p.rooms.push(createRoom(lvl, c, { name: 'Комната' }));
  return p;
}

test('ссылка: дом возвращается тем же, испорченная — понятная ошибка', async () => {
  for (const h of HOUSE_PRESETS) {
    const p = buildHousePreset(h.id);
    const hash = await projectToHash(p);
    assert.ok(isShareHash(hash) && /^#p=[\w-]+$/.test(hash), 'в адресе только безопасные знаки');
    const q = await projectFromHash(hash);
    for (const k of ['walls', 'openings', 'rooms', 'items', 'stairs', 'roofs', 'zones', 'levels']) assert.equal(q[k].length, p[k].length, `${h.id}: ${k}`);
    // проёмы остались на своих стенах
    q.openings.forEach((o, i) => {
      const w = q.walls.findIndex((x) => x.id === o.wallId);
      assert.equal(w, p.walls.findIndex((x) => x.id === p.openings[i].wallId));
    });
    await assert.rejects(projectFromHash(hash.slice(0, hash.length >> 1)), /повреждена или обрезана/);
  }
  await assert.rejects(projectFromHash('#p=привет'), /повреждена/);
});

test('ссылка: предупреждает о том, что в неё не вошло', () => {
  const p = box();
  assert.deepEqual(shareLosses(p), []);
  p.materials = [{ id: 'm', name: 'Плитка', w: 1, h: 1, color: '#aabbcc' }];
  assert.equal(shareLosses(p).length, 1);
});

test('солнце: южное окно светлее северного, стена напротив даёт тень, без окон — ноль', () => {
  const hours = (p, day) => roomSunHours(p, SUN_DAYS[day]).get(p.rooms[0].id).hours;
  const south = box(2);
  const north = box(0);
  assert.ok(hours(south, 'winter') > 5, `юг зимой ${hours(south, 'winter')}`);
  assert.equal(hours(north, 'winter'), 0);
  assert.ok(hours(south, 'winter') <= 9.5, 'не дольше самого дня');
  const shaded = box(2);
  shaded.walls.push(createWall(shaded.levels[0].id, { x: -30, y: 5 }, { x: 30, y: 5 }, { thickness: 0.3 }));
  assert.ok(hours(shaded, 'winter') < hours(south, 'winter'), 'стена перед окном не дала тени');
  const blind = box(2);
  blind.openings = [];
  assert.equal(hours(blind, 'summer'), 0);
});

test('выравнивание: край, ось, равные промежутки; повторно — без изменений', () => {
  const mk = () => [createItem('l', 'sofa', 0, 0, { rotation: 90 }), createItem('l', 'plant', 2, 0.7), createItem('l', 'armchair', 5, -1)];
  const near = (a, b) => Math.abs(a - b) < 1e-3;
  let it = mk();
  assert.ok(arrangeItems(it, 'top'));
  const tops = it.map((i) => itemBox(i).minY);
  assert.ok(tops.every((y) => near(y, tops[0])));
  assert.equal(arrangeItems(it, 'top'), false);
  it = mk();
  arrangeItems(it, 'spaceX');
  const b = it.map(itemBox).sort((p, q) => p.minX - q.minX);
  assert.ok(near(b[1].minX - b[0].maxX, b[2].minX - b[1].maxX));
  assert.ok(near(it[0].x, 0) && near(it[2].x, 5), 'крайние на месте');
  assert.equal(arrangeItems(mk().slice(0, 2), 'spaceX'), false, 'для промежутков нужно три предмета');
});

test('свои материалы: мусор отсеивается, удаление убирает из комнат, ИИ их не теряет', () => {
  assert.deepEqual(normalizeMaterials([null, {}, { id: 'a', w: -5, h: 'x', color: 'red' }]), [{ id: 'a', name: 'Материал', w: 0.05, h: 1, color: '#c9c3b8' }]);
  const p = normalizeProject({ ...box(), materials: [{ id: 'a', name: 'Плитка', w: 0.6, h: 0.6, color: '#aabbcc' }] });
  Object.assign(p.rooms[0], { floorPhoto: 'a', wallPhoto: 'a' });
  assert.equal(roomMaterial(p, p.rooms[0], 'floorPhoto').name, 'Плитка');
  assert.equal(carryOver(p, box()).materials.length, 1);
  removeMaterial(p, 'a');
  assert.deepEqual([p.materials.length, p.rooms[0].floorPhoto, p.rooms[0].wallPhoto], [0, undefined, undefined]);
});

test('обои: ложатся на внутренние грани стен, окно не закрыто, углы сходятся', () => {
  const p = box(2);
  p.materials = [{ id: 'a', name: 'Обои', w: 0.5, h: 0.5, color: '#aabbcc' }];
  p.rooms[0].wallPhoto = 'a';
  const g = buildRoomPapers(p, p.levels[0], 0);
  assert.ok(g, 'обои не построены');
  g.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromObject(g);
  // комната 6×4 по осям, стены 0,4 → внутри 5,6×3,6
  assert.ok(Math.abs(b.max.x - 2.8) < 0.01 && Math.abs(b.max.z - 1.8) < 0.01, JSON.stringify(b));
  const hit = (x, y) => new THREE.Raycaster(new THREE.Vector3(x, y, 0), new THREE.Vector3(0, 0, 1)).intersectObject(g, true).length;
  assert.equal(hit(0, 1.6), 0, 'обои закрыли окно');
  assert.ok(hit(0, 0.4) && hit(0, 2.6) && hit(2, 1.6), 'под, над и сбоку от окна обои есть');
});

test('бассейн: по ступеням можно войти в воду и выйти, с борта — не застрять', () => {
  const p = createEmptyProject();
  const it = createItem(SITE_LEVEL, 'pool', 0, 0, {});
  p.items.push(it);
  assert.ok(isDugPool(it));
  const world = new CollisionWorld(p);
  const c = new CharacterController(world);
  const go = (x, z, sec) => {
    for (let t = 0; t < sec; t += 1 / 60) c.update(1 / 60, { x, z });
  };
  c.place(-it.w / 2 - 1.2, 0, 2);
  const ground = c.pos.y;
  // −X — сторона ступеней: идём вдоль +X
  c.camYaw = 0;
  const at = () => pointInPolygon({ x: c.pos.x, y: c.pos.z }, poolHole(it));
  go(1, 0, 0.5);
  const dir = Math.sign(c.pos.x + it.w / 2 + 1.2) || 1;
  go(dir, 0, 5);
  assert.ok(at(), `не вошёл: ${c.pos.x.toFixed(2)}`);
  assert.ok(Math.abs(c.pos.y - (ground - poolDepth(it))) < 0.1, `дно ${c.pos.y.toFixed(2)}`);
  assert.ok(world.waterAt(c.pos.x, c.pos.z) === poolWater(it));
  go(-dir, 0, 12);
  assert.ok(!at() && Math.abs(c.pos.y - ground) < 0.1, `не вышел: ${c.pos.x.toFixed(2)}; ${c.pos.y.toFixed(2)}`);
});

test('арочная дверь: проём подрастает и возвращается, ворота и раздвижные — без арки', () => {
  const o = createOpening('w', 'door', { t: 2, style: 'single', width: 0.9, height: 2.1 });
  setDoorArch(o, true);
  assert.ok(isArchedDoor(o) && o.height >= 2.45);
  setDoorArch(o, false);
  assert.ok(!isArchedDoor(o) && o.height === 2.1);
  const s = createOpening('w', 'door', { t: 2, style: 'sliding' });
  setDoorArch(s, true);
  assert.ok(!isArchedDoor(s));
});

test('смета: мебель отдельно от стройки, у каждой цены есть предмет, ключи не пересекаются', () => {
  const types = new Set(CATALOG.map((c) => c.type));
  for (const t of Object.keys(ITEM_PRICES)) {
    assert.ok(types.has(t), `нет предмета ${t}`);
    assert.ok(ITEM_PRICES[t] > 0 && pricedItem(t));
  }
  const p = box();
  const before = estimateTotal(computeEstimate(p), {});
  p.items.push(createItem(p.levels[0].id, 'sofa', 0, 0), createItem(p.levels[0].id, 'sofa', 1, 0));
  const est = computeEstimate(p);
  assert.equal(estimateTotal(est, {}), before, 'мебель попала в стройку');
  assert.equal(estimateTotal(est, {}, true), 2 * ITEM_PRICES.sofa);
  assert.equal(estimateTotal(est, { item_sofa: 1000 }, true), 2000);
  assert.equal(defaultPrice('item_sofa'), ITEM_PRICES.sofa);
  assert.ok(!Object.keys(PRICE_DEFAULTS).some((k) => k in ITEM_PRICES), 'ключ сметы совпал с типом предмета');
});

test('смета: предмет не посчитан дважды — в стройке и в мебели', () => {
  for (const h of HOUSE_PRESETS) {
    const names = computeEstimate(buildHousePreset(h.id)).sections.flatMap((s) => s.rows.map((r) => r.name));
    const twice = names.filter((n, i) => names.indexOf(n) !== i && !/стен|пол/i.test(n));
    assert.deepEqual(twice, [], h.id);
  }
});

test('рулетка: прямая, наклонная', () => {
  const v = (x, y, z) => new THREE.Vector3(x, y, z);
  assert.equal(measureText(v(0, 0, 0), v(3, 0, 4)), '5,00 м');
  assert.deepEqual(measure(v(0, 0, 0), v(3, 2, 4)).rise, 2);
  assert.match(measureText(v(0, 0, 0), v(3, 2, 4)), /^5,39 м \(вдоль 5,00 м, вверх 2,00 м\)$/);
});
