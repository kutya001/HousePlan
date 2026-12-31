/** Здания города изнутри: крыльцо и вход, планировка, лестницы, мебель, прогулка с улицы внутрь. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CityDoc, cityGround, unpackHeights } from '../../js/model/city.js';
import { CityEntries } from '../../js/model/cityEntries.js';
import { buildingUse } from '../../js/model/cityRooms.js';
import { interiorProject, moveProject } from '../../js/model/cityInterior.js';
import { levelElevation, normalizeProject } from '../../js/model/project.js';
import { largestRect, splitPolygon } from '../../js/geometry/splitPlan.js';
import { buildingDetails, buildingLevels, buildingShell } from '../../js/geometry/cityBuilding.js';
import { CollisionWorld } from '../../js/view3d/character/CollisionWorld.js';
import { CharacterController } from '../../js/view3d/character/CharacterController.js';
import { CityWorld } from '../../js/view3d/city/CityWorld.js';
import { CityInterior } from '../../js/view3d/city/CityInterior.js';
import { buildScene } from '../../js/view3d/SceneBuilder.js';
import { importProject } from '../../js/io/exchange.js';
import { pointInPolygon, polygonArea } from '../../js/core/geometry.js';

const dir = new URL('../../cities/bishkek/', import.meta.url);
const read = (f) => JSON.parse(readFileSync(new URL(f, dir), 'utf8'));
const meta = read('city.json');
meta.heights = unpackHeights(read('heights.json'));
const doc = new CityDoc(meta);
for (const key of ['0_0', '-3_4']) doc.addTile(key, read(`${key}.json`));
const ground = (x, y) => cityGround(meta, x, y);
const entries = new CityEntries(doc, ground);
const real = (b) => b.look !== 'canopy';
const every = (key, n) => doc.views(key).filter(real).filter((_, i) => i % n === 0);
const build = (b) => interiorProject(b, ground, entries.of(b).front);

/** Открытое здание — как его держит 3D (CityInterior.active). */
function open(b) {
  const r = build(b);
  const world = new CollisionWorld(r.project, { doorPassable: () => true });
  world.groundAt = () => -60;
  const { low, top } = buildingLevels(b, ground);
  return { b, world, project: r.project, origin: r.origin, base: r.base, outline: b.points, low, top };
}

test('план режется на части без потерь площади, прямоугольник — внутри контура', () => {
  const g = [[0, 0], [20, 0], [20, 8], [9, 8], [9, 15], [0, 15]].map(([x, y]) => ({ x, y }));
  for (const [axis, c] of [['x', 5], ['x', 12], ['y', 4], ['y', 11]]) {
    const { lo, hi } = splitPolygon(g, axis, c);
    const sum = [...lo, ...hi].reduce((n, p) => n + polygonArea(p), 0);
    assert.ok(Math.abs(sum - polygonArea(g)) < 1e-6, `${axis}=${c}: ${sum}`);
    assert.ok(lo.flat().every((p) => p[axis] <= c + 1e-6) && hi.flat().every((p) => p[axis] >= c - 1e-6));
  }
  const r = largestRect(g);
  assert.ok((r.maxX - r.minX) * (r.maxY - r.minY) > 130, 'почти весь длинный корпус');
  for (const [x, y] of [[r.minX, r.minY], [r.maxX, r.maxY], [r.minX, r.maxY], [r.maxX, r.minY]]) {
    const mid = { x: x + ((r.minX + r.maxX) / 2 - x) * 0.01, y: y + ((r.minY + r.maxY) / 2 - y) * 0.01 };
    assert.ok(pointInPolygon(mid, g));
  }
});

test('у каждого здания есть вход: дверь на стене, ступени с земли без высоких уступов', () => {
  for (const b of [...every('0_0', 3), ...every('-3_4', 3)]) {
    const { list } = entries.of(b);
    assert.ok(list.length, b.id);
    const { floor } = buildingLevels(b, ground);
    for (const e of list) {
      assert.ok(pointInPolygon({ x: e.x - e.out.x * 0.05, y: e.y - e.out.y * 0.05 }, b.points), `${b.id}: дверь на стене`);
      assert.equal(pointInPolygon({ x: e.x + e.out.x * 0.05, y: e.y + e.out.y * 0.05 }, b.points), false, `${b.id}: смотрит наружу`);
      assert.equal(e.steps[0].y, floor);
      for (let i = 1; i < e.steps.length; i++) assert.ok(e.steps[i - 1].y - e.steps[i].y < 0.3, `${b.id}: ступень высока`);
    }
  }
  // вход выбирается один раз: рисунок, тела и планировка получают один и тот же
  const b = every('0_0', 3)[0];
  assert.equal(entries.of(b), entries.of(doc.view(b.id)));
});

test('вид здания внутри — по названию и типу', () => {
  const b = (kind, name = '') => ({ kind, name, floors: 3, area: 900, look: 'public', rect: { w: 40, d: 22 }, id: 'a' });
  assert.equal(buildingUse(b('apartments')), 'flats');
  assert.equal(buildingUse(b('school')), 'school');
  assert.equal(buildingUse(b('office', 'Гостиница Каракол')), 'hotel');
  assert.equal(buildingUse(b('public', 'Исторический музей')), 'museum');
});

/** Комнаты этажа, до которых от входа можно дойти: обход по сетке, двери открыты. */
function reachable(a, starts, levelIndex = 0) {
  const { project, world } = a;
  const level = project.levels[levelIndex];
  const y = levelElevation(project, level.id);
  const S = 0.12;
  const near = world.solids.filter((s) => !s.noSide && s.y1 > y + 0.36 && s.y0 < y + 1.65 && s.kind !== 'door');
  const grid = new Map();
  for (const s of near) {
    for (let i = Math.floor(s.bb.minX - 0.3); i <= Math.floor(s.bb.maxX + 0.3); i++) {
      for (let j = Math.floor(s.bb.minY - 0.3); j <= Math.floor(s.bb.maxY + 0.3); j++) {
        const k = `${i},${j}`;
        if (!grid.has(k)) grid.set(k, []);
        grid.get(k).push(s);
      }
    }
  }
  const probe = new CollisionWorld(null);
  const free = (x, z) => {
    probe.solids = grid.get(`${Math.floor(x)},${Math.floor(z)}`) || [];
    probe.bands = new Map();
    return probe.freeAt(x, z, 0.24, y + 0.36, y + 1.65);
  };
  const rooms = project.rooms.filter((r) => r.levelId === level.id);
  const hit = new Set();
  const queue = starts.map((p) => [Math.round(p.x / S), Math.round(p.y / S)]);
  const seen = new Set(queue.map((q) => `${q}`));
  while (queue.length) {
    const [i, j] = queue.pop();
    const p = { x: i * S, y: j * S };
    const here = rooms.filter((r) => pointInPolygon(p, r.points));
    if (!here.length || !free(p.x, p.y)) continue;
    for (const r of here) hit.add(r);
    for (const q of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]) {
      if (seen.has(`${q}`)) continue;
      seen.add(`${q}`);
      queue.push(q);
    }
  }
  return { rooms, hit };
}

test('планировка: без NaN, предметы внутри дома, проект читается редактором, почти везде доступны все комнаты', () => {
  let bad = 0;
  const sample = [...every('0_0', 9), ...every('-3_4', 7)];
  for (const b of sample) {
    const a = open(b);
    const { project: p } = a;
    assert.ok(p.rooms.length && p.walls.length, b.id);
    assert.doesNotMatch(JSON.stringify([p.walls, p.rooms, p.items, p.stairs, p.openings]), /null,"y|NaN|:null,"x/);
    const local = b.points.map((q) => ({ x: q.x - a.origin.x, y: q.y - a.origin.y }));
    for (const it of p.items) assert.ok(pointInPolygon(it, local), `${b.id}: ${it.type} на улице`);
    const again = normalizeProject(structuredClone(p));
    assert.equal(again.walls.length, p.walls.length, b.id);
    assert.equal(again.openings.length, p.openings.length, `${b.id}: проёмы не потерялись`);
    // этажи занимают всю высоту дома: подъём по лестницам кончается под крышей
    const { floor, top } = buildingLevels(b, ground);
    const last = p.levels.at(-1);
    const height = levelElevation(p, last.id, (last.repeat || 1) - 1) + last.height;
    assert.ok(height <= top - floor + 0.05 && height > (top - floor) * 0.55, `${b.id}: ${height} из ${top - floor}`);
    // у многоэтажки в каждый подъезд — своя дверь
    const { rooms, hit } = reachable(a, entries.of(b).list.map((e) => ({ x: e.x - e.out.x * 0.7 - a.origin.x, y: e.y - e.out.y * 0.7 - a.origin.y })));
    if (rooms.some((r) => !hit.has(r) && polygonArea(r.points) > 4)) bad++;
  }
  assert.ok(sample.length > 60);
  assert.ok(bad <= sample.length * 0.035, `комнаты без прохода: ${bad} из ${sample.length}`);
});

test('стены: снаружи — цвет фасада, со стороны комнат — своя отделка', () => {
  const b = every('0_0', 1).find((x) => x.kind === 'apartments' && x.floors === 9);
  const outer = build(b).project.walls.filter((w) => w.colorB === b.color);
  assert.ok(outer.length >= 4);
  assert.ok(outer.every((w) => !w.color && !w.colorA));
});

test('с улицы по ступеням — внутрь; с закрытой дверью вход держит', () => {
  let inside = 0;
  const sample = every('0_0', 10);
  const go = (b, passable) => {
    const a = open(b);
    a.world.opts = { ...a.world.opts, doorPassable: () => passable };
    a.world.doorPassable = () => passable;
    const w = new CityWorld(doc, ground, entries);
    w.setInner(a);
    const e = entries.of(b).list[0];
    const far = 1.8 + 0.3 * e.steps.length;
    const at = { x: e.x + e.out.x * far, y: e.y + e.out.y * far };
    w.focus(at.x, at.y);
    const c = new CharacterController(w);
    c.place(at.x, at.y, ground(at.x, at.y) + 0.4);
    for (let i = 0; i < 420; i++) {
      c.update(1 / 60, { x: -e.out.x, y: 0, z: -e.out.y });
      if (pointInPolygon({ x: c.pos.x + e.out.x * 0.6, y: c.pos.z + e.out.y * 0.6 }, b.points) && c.pos.y > a.base - 0.1) {
        assert.ok(w.inside({ x: c.pos.x, y: c.pos.y + 1, z: c.pos.z }));
        assert.ok(w.levelAt(c.pos.y, c.pos.x, c.pos.z), `${b.id}: этаж известен`);
        return true;
      }
    }
    return false;
  };
  for (const b of sample) if (go(b, true)) inside++;
  // остаются сараи и дома вплотную к чужой стене
  assert.ok(inside >= sample.length * 0.95, `вошли: ${inside} из ${sample.length}`);
  assert.equal(go(sample.find((b) => b.kind === 'apartments'), false), false, 'закрытая дверь не пускает');
});

test('по лестнице — на второй этаж, лифт есть в высоких домах', () => {
  const sample = every('0_0', 1).filter((b) => b.floors > 1).filter((_, i) => i % 12 === 0);
  assert.ok(sample.length > 10);
  const S = 0.12;
  for (const b of sample) {
    const { project: p, world: w } = open(b);
    const s = p.stairs[0];
    assert.ok(s, `${b.id}: ${b.floors} эт. без лестницы`);
    if (b.floors >= 9) assert.ok(p.items.some((i) => i.type === 'lift'), `${b.id}: ${b.floors} эт. без лифта`);
    const target = p.levels[0].height + (p.levels[0].slab || 0);
    w.solids = w.solids.filter((x) => x.y0 < target + 1.8);
    const seen = new Set();
    const queue = [];
    for (let k = 0; k < 24; k++) {
      const r = s.shape === 'spiral' ? 1.3 : s.length / 2 + 0.45;
      queue.push([Math.round((s.x + Math.cos((k * Math.PI) / 12) * r) / S), Math.round((s.y + Math.sin((k * Math.PI) / 12) * r) / S), 0]);
    }
    let up = false;
    for (let h = 0; h < queue.length && h < 60000 && !up; h++) {
      const [i, j, y] = queue[h];
      const [x, z] = [i * S, j * S];
      const at = w.supportAt(x, z, y + 0.36).y;
      const key = `${i},${j},${Math.round(at * 4)}`;
      if (at < y - 0.42 || Math.hypot(x - s.x, z - s.y) > 3.5 || seen.has(key)) continue;
      seen.add(key);
      if (!w.freeAt(x, z, 0.24, at + 0.36, at + 1.65)) continue;
      up = at > target - 0.05;
      queue.push([i + 1, j, at], [i - 1, j, at], [i, j + 1, at], [i, j - 1, at]);
    }
    assert.ok(up, `${b.id}: по лестнице не подняться (${s.shape})`);
  }
});

test('открытое здание: вместо сплошного тела — цоколь, крыша и балконы; рисунок без стен и дверей коробки', () => {
  const b = every('0_0', 1).find((x) => x.kind === 'apartments' && x.floors === 9 && x.look !== 'glass');
  const w = new CityWorld(doc, ground, entries);
  const { floor, top } = buildingLevels(b, ground);
  const mid = { x: b.rect.x, y: b.rect.y };
  w.focus(mid.x, mid.y);
  assert.ok(Math.abs(w.supportAt(mid.x, mid.y, 1e4).y - top) < 0.01);
  assert.ok(w.solids.some((s) => s.kind === 'wall' && s.id === b.id));
  const a = open(b);
  w.setInner(a);
  assert.equal(w.focus(mid.x, mid.y), true, 'тела собираются заново');
  assert.ok(!w.solids.some((s) => s.kind === 'wall' && s.id === b.id));
  assert.ok(Math.abs(w.supportAt(mid.x, mid.y, 1e4).y - top) < 0.01, 'на крыше можно стоять');
  assert.ok(Math.abs(w.supportAt(mid.x, mid.y, floor + 0.5).y - floor) < 0.35, 'под ногами — пол первого этажа');
  w.setInner(null);
  w.focus(mid.x, mid.y);
  assert.ok(w.solids.some((s) => s.kind === 'wall' && s.id === b.id), 'закрыли — снова сплошное');
  assert.equal(buildingShell(b, ground, { open: true }).wall.pos.length, 0);
  assert.ok(buildingDetails(b, ground, { live: true }).pos.length > 0);
});

test('проект поворачивается и сдвигается целиком', () => {
  const b = every('0_0', 1).find((x) => x.kind === 'house' && x.floors === 2);
  const p = build(b).project;
  const was = structuredClone(p);
  moveProject(p, 90, { x: 10, y: -4 });
  const to = (q) => ({ x: -q.y + 10, y: q.x - 4 });
  const near = (q, r) => Math.hypot(q.x - r.x, q.y - r.y) < 1e-6;
  p.walls.forEach((w, i) => assert.ok(near({ x: w.x1, y: w.y1 }, to({ x: was.walls[i].x1, y: was.walls[i].y1 }))));
  p.rooms.forEach((r, i) => r.points.forEach((q, k) => assert.ok(near(q, to(was.rooms[i].points[k])))));
  p.items.forEach((it, i) => assert.ok(near(it, to(was.items[i])) && Math.abs(it.rotation - (((was.items[i].rotation || 0) + 90) % 360)) < 1e-6));
  moveProject(p, -90, { x: 0, y: 0 });
  assert.ok(Math.abs(p.items[0].rotation - (was.items[0].rotation || 0)) < 1e-6);
});

/** Город-заглушка для CityInterior: только то, что нужно до сборки сцены. */
function stage() {
  const city = { doc, ground, entries, houses: new Map(), quality: 'low', walk: { interiorChanged() {}, world: { around: [] } }, setPit() {}, hideBuilding() {}, redraw() {}, root: { remove() {}, add() {} } };
  return { city, inner: new CityInterior(city) };
}

test('открытие здания: дом-проект ждёт загрузку, сломанное не собирается снова, снос отменяет сборку', () => {
  const [a, b] = every('0_0', 1).filter((x) => x.kind === 'house');
  const { city, inner } = stage();
  const old = city.doc;
  try {
    // на месте здания — проект, который ещё не загрузился
    city.doc = { byId: old.byId, view: (id) => (id === a.id ? { ...a, house: 'own:x' } : old.view(id)) };
    inner.open(a.id);
    assert.equal(inner.work(50), false);
    assert.equal(inner.job?.b.id, a.id, 'ждём проект, а не показываем обычную планировку');
    assert.equal(inner.job.out.project, undefined);
    city.houses.set(a.id, { project: null, failed: true });
    for (let i = 0; i < 20 && !inner.job.out.project; i++) inner.job.steps.next();
    assert.ok(inner.job.out.project, 'проект не загрузился — обычная планировка');
    // собирается одно, открыто другое: снос собираемого отменяет сборку, открытое остаётся
    city.doc = old;
    inner.active = { b, outline: b.points };
    inner.open(a.id);
    inner.changed([a.id]);
    assert.equal(inner.job, null);
    assert.equal(inner.active.b, b);
    // вернулись в открытое, пока собиралось соседнее
    inner.open(a.id);
    city.walk.world.around = [{ view: b, poly: b.points, top: 1e4 }];
    inner._lookAt = -1e9;
    inner.watch({ x: b.rect.x, y: 0, z: b.rect.y });
    assert.equal(inner.job, null, 'соседнее больше не нужно');
    // сборка упала — второй раз сама не начинается
    inner.active = null;
    inner.open(a.id);
    inner.job.steps = { next() { throw new Error('сбой'); } };
    const { error } = console;
    console.error = () => {};
    try {
      inner.work(5);
    } finally {
      console.error = error;
    }
    inner.open(a.id);
    assert.equal(inner.job, null);
    inner.changed([a.id]);
    inner.open(a.id);
    assert.ok(inner.job, 'здание поменяли — можно пробовать снова');
  } finally {
    city.doc = old;
  }
});

test('здание открывается, когда идут к двери, а не мимо неё', () => {
  const [b] = every('0_0', 1).filter((x) => x.kind === 'house');
  const { city, inner } = stage();
  city.walk.world.around = [{ view: b, poly: b.points, top: 1e4 }];
  const e = entries.of(b).list[0];
  const pos = { x: e.x + e.out.x * 6, y: 0, z: e.y + e.out.y * 6 };
  const go = (x, z) => inner._wanted(pos, false, 1.5, { x: x * 1.5, z: z * 1.5 })?.id;
  assert.equal(go(-e.out.x, -e.out.y), b.id, 'идёт к двери');
  assert.equal(go(-e.out.y, e.out.x), undefined, 'идёт вдоль дома');
  assert.equal(inner._wanted(pos, false, 0, { x: 0, z: 0 })?.id, b.id, 'остановился рядом');
});

test('дверь остаётся на месте, пока в здании гуляют', () => {
  const [a, b] = every('0_0', 1);
  const [ka, kb] = [entries.of(a), entries.of(b)];
  entries.reset([a.id, undefined]);
  assert.equal(entries.of(a), ka);
  assert.notEqual(entries.of(b), kb);
});

test('подвал дома-проекта: земля города и насыпь над ним не держат', () => {
  const house = importProject(readFileSync(new URL('../../houses/s-podvalom-9x8.houseplan-ai.json', import.meta.url), 'utf8')).project;
  const b = every('0_0', 1).find((x) => x.kind === 'house' && x.area > 100);
  const at = { x: b.rect.x, y: b.rect.y };
  moveProject(house, 0, { x: -4.5, y: -4 });
  const world = new CollisionWorld(house, { doorPassable: () => true });
  world.groundAt = () => -60;
  const pits = world.pits.map((poly) => poly.map((p) => ({ x: p.x + at.x, y: p.y + at.y })));
  world.pits = [];
  assert.ok(pits.length);
  const base = Math.max(...b.points.map((p) => ground(p.x, p.y)));
  const w = new CityWorld(doc, ground, entries, () => ({ outline: b.points, top: base + 8 }));
  const inner = { b: { ...b }, world, project: house, origin: at, base, outline: b.points, low: base - 4, top: base + 8, pits };
  const view = doc.view(b.id);
  w.setInner(inner);
  w._addBuilding({ ...view, house: 'own:x' });
  const low = house.levels[0];
  const floor = levelElevation(house, low.id);
  assert.ok(floor < -1);
  const r = house.rooms.find((q) => q.levelId === low.id);
  const c = { x: r.points.reduce((n, p) => n + p.x, 0) / r.points.length, y: r.points.reduce((n, p) => n + p.y, 0) / r.points.length };
  const y = w.supportAt(c.x + at.x, c.y + at.y, base + floor + 0.5).y;
  assert.ok(Math.abs(y - (base + floor)) < 0.3, `под ногами пол подвала: ${y - base}, а не земля`);
});

test('большой торговый или деловой центр: атриум с эскалатором и стеклянными лифтами, из зала доступны все помещения', () => {
  const wide = (b) => ['retail', 'office'].includes(b.use || buildingUse(b)) && b.area >= 1100 && b.floors > 1;
  const list = ['0_0', '-3_4'].flatMap((k) => doc.views(k).filter(real).filter(wide)).map(open).filter((a) => a.project.voids.length);
  assert.ok(list.length > 4, `зданий с атриумом ${list.length}`);
  let bad = 0;
  for (const a of list) {
    const { project: p, b, world } = a;
    const shop = (b.use || buildingUse(b)) === 'retail';
    assert.equal(p.stairs.some((s) => s.shape === 'escalator'), shop, b.id);
    assert.ok(p.items.some((i) => i.liftKind === 'glass'), b.id);
    // в проёме пола нет, вокруг — есть
    const v = p.voids[0];
    const y = levelElevation(p, v.levelId);
    const [c, d] = [v.points[0], v.points[2]];
    const mid = { x: (c.x + d.x) / 2, y: (c.y + d.y) / 2 };
    const out = { x: c.x + ((c.x - mid.x) / Math.hypot(c.x - mid.x, c.y - mid.y)) * 1.2, y: c.y + ((c.y - mid.y) / Math.hypot(c.x - mid.x, c.y - mid.y)) * 1.2 };
    if (!shop) assert.ok(world.supportAt(mid.x, mid.y, y + 0.3).y < y - 2, `${b.id}: в проёме пол`);
    assert.ok(near2(world.supportAt(out.x, out.y, y + 0.3).y, y), `${b.id}: у проёма нет галереи`);
    for (const it of p.items) if (it.levelId === v.levelId && it.type !== 'lift') assert.ok(!pointInPolygon(it, v.points), `${b.id}: ${it.type} над проёмом`);
    // нижний этаж — от входа, верхний — с галереи
    const lo = reachable(a, entries.of(b).list.map((e) => ({ x: e.x - e.out.x * 0.7 - a.origin.x, y: e.y - e.out.y * 0.7 - a.origin.y })));
    const up = reachable(a, [out], 1);
    for (const { rooms, hit } of [lo, up]) if (rooms.some((r) => !hit.has(r) && polygonArea(r.points) > 4)) bad++;
  }
  assert.ok(bad <= Math.max(1, list.length * 0.1), `этажей с закрытыми комнатами ${bad} из ${list.length * 2}`);
});

const near2 = (a, b) => Math.abs(a - b) < 0.05;

test('эскалатор в торговом центре города везёт на второй этаж, а стоящего рядом не трогает', () => {
  const b = doc.views('0_0').filter(real).find((x) => (x.use || buildingUse(x)) === 'retail' && x.area >= 1100 && x.floors > 1 && open(x).project.stairs.some((s) => s.shape === 'escalator'));
  assert.ok(b);
  const a = open(b);
  const e = a.project.stairs.find((s) => s.shape === 'escalator');
  const rad = (e.rotation * Math.PI) / 180;
  const at = (lx, ly) => ({ x: a.origin.x + e.x + lx * Math.cos(rad) - ly * Math.sin(rad), z: a.origin.y + e.y + lx * Math.sin(rad) + ly * Math.cos(rad) });
  const w = new CityWorld(doc, ground, entries);
  w.setInner(a);
  const up = levelElevation(a.project, a.project.levels[1].id);
  const ride = (side) => {
    const c = new CharacterController(w);
    const p = at(side * 0.8, e.length / 2 - 1.5);
    w.focus(p.x, p.z);
    c.place(p.x, p.z, a.base + 0.4);
    for (let i = 0; i < 60 * 25; i++) c.update(1 / 60, { x: 0, y: 0, z: 0 });
    return c.pos.y - a.base;
  };
  const got = [ride(-1), ride(1)].sort((p, q) => p - q);
  assert.ok(near2(got[1], up), `наверх: ${got[1]} из ${up}`);
  assert.ok(near2(got[0], 0), `вторая дорожка идёт вниз: ${got[0]}`);
});

test('атриум в здании необычной формы: круглом, крестом, со стилобатом и витражом — собирается, проём внутри стен', () => {
  const b = doc.views('0_0').filter(real).find((x) => ['retail', 'office'].includes(x.use || buildingUse(x)) && x.area >= 2000 && x.floors > 1 && open(x).project.voids.length);
  assert.ok(b);
  let halls = 0;
  for (const form of [{ plan: 'round' }, { plan: 'cross' }, { plan: 'soft', radius: 8 }, { body: 'twist' }, { body: 'taper', podium: 2, inset: 6 }, { body: 'twins' }]) {
    assert.ok(doc.edit(b.id, { form, glass: { step: 1.5 }, floors: 8 }) !== false);
    const v = doc.view(b.id);
    const a = open(v);
    assert.doesNotMatch(JSON.stringify([a.project.voids, a.project.rooms, a.project.stairs, a.project.items]), /null,"y|NaN|:null,"x/, JSON.stringify(form));
    const local = v.points.map((q) => ({ x: q.x - a.origin.x, y: q.y - a.origin.y }));
    for (const x of a.project.voids) for (const p of x.points) assert.ok(pointInPolygon(p, local), `${JSON.stringify(form)}: проём за стеной`);
    halls += a.project.voids.length > 0;
    buildScene({ ...a.project, items: a.project.items.filter((i) => i.type === 'lift') }, { activeLevelId: a.project.levels[0].id, roofs: true, furniture: true, textures: false, layers: {}, edges: false, bare: true });
  }
  assert.ok(halls >= 2, `с атриумом ${halls}`);
  doc.edit(b.id, { form: null, glass: null, floors: null });
});
