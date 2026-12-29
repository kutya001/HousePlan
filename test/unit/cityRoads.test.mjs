/** Объёмные дороги города: тротуары, асфальт, разметка — на настоящих квадратах Бишкека и на простых перекрёстках. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CityDoc, cityGround, townMeta, unpackHeights } from '../../js/model/city.js';
import { GRID, KIND, LIFT, cityRoads, cityRoadsSteps, tileStreetsSteps } from '../../js/geometry/cityRoads.js';
import { walkWidth } from '../../js/geometry/cityRoadNet.js';
import { meshGround } from '../../js/geometry/cityStreetModels.js';
import { StreetPath } from '../../js/geometry/streetSpace.js';
import { pointInPolygon, polygonArea, polygonCentroid } from '../../js/core/geometry.js';
import * as THREE from 'three';
import { isCar } from '../../js/geometry/cityStreets.js';
import { CityEntries } from '../../js/model/cityEntries.js';
import { CityRoads } from '../../js/view3d/city/CityRoads.js';
import { CityStreets } from '../../js/view3d/city/CityStreets.js';
import { CityWorld } from '../../js/view3d/city/CityWorld.js';

const read = (f) => JSON.parse(readFileSync(new URL(`../../cities/bishkek/${f}.json`, import.meta.url), 'utf8'));
const meta = read('city');
meta.heights = unpackHeights(read('heights'));
const ground = (x, y) => cityGround(meta, x, y);
const flat = meshGround(ground, GRID);
const WALKS = new Set(['footway', 'path', 'cycleway', 'steps', 'pedestrian', 'track', 'rail']);
const CURBED = new Set(['trunk', 'primary', 'secondary', 'tertiary', 'residential', 'unclassified', 'living_street']);

const KEYS = ['0_0', '0_-1', '1_6', '5_3']; // центр, проспект Чуй и Жибек Жолу, Асанбай, частный сектор
const doc = new CityDoc(meta);
for (const k of KEYS) doc.addTile(k, read(k));
const built = KEYS.map((k) => {
  const tile = doc.tiles.get(k);
  const part = { x: tile.x, y: tile.y, size: 250 };
  return { tile, part, plan: cityRoads(doc, tile, part, ground) };
});

/** Треугольники набора: точки, нормаль, вид покрытия. */
function* faces(t) {
  for (let i = 0; i < t.pos.length; i += 9) {
    const p = [0, 3, 6].map((k) => t.pos.slice(i + k, i + k + 3));
    yield { p, n: t.nor.slice(i, i + 3), kind: t.road[i], at: i };
  }
}
/** Нормаль по точкам. */
const facing = ([a, b, c]) => {
  const [u, v] = [b, c].map((q) => q.map((k, i) => k - a[i]));
  return [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
};

/** Свой городок: дороги plan на ровном месте. */
function town(roads, extra = {}) {
  const m = townMeta({ id: 'own', name: 'Свой' });
  const d = new CityDoc(m, {}, { buildings: [], roads: roads.map((r, i) => ({ id: `r${i}`, name: '', ...r })), areas: [], ...extra });
  const tile = d.addTile('0_0', {});
  const part = { x: 0, y: 0, size: 250 };
  return { doc: d, tile, part, plan: cityRoads(d, tile, part, () => 0) };
}
const line = (cls, width, ...pts) => ({ cls, width, points: pts.map(([x, y]) => ({ x, y })) });

test('дороги: числа настоящие, нормали единичные и смотрят наружу, всё внутри своего куска', () => {
  for (const { tile, part, plan } of built) {
    for (const t of [plan.base, plan.paint]) {
      assert.ok(t.pos.length > 1000, tile.key);
      assert.ok([t.pos, t.nor, t.uv, t.col, t.road].every((a) => a.every(Number.isFinite)));
      assert.equal(t.nor.length, t.pos.length);
      assert.equal(t.road.length, t.pos.length);
      assert.equal(t.uv.length * 3, t.pos.length * 2);
      let turned = 0;
      for (const { p, n } of faces(t)) {
        assert.ok(Math.abs(Math.hypot(...n) - 1) < 1e-6);
        const f = facing(p);
        const l = Math.hypot(...f);
        // осколок без площади ни на что не влияет
        if (l > 1e-4 && f.reduce((s, k, i) => s + (k / l) * n[i], 0) < 0.9) turned++;
        for (const [x, , z] of p) assert.ok(x > part.x - 0.01 && x < part.x + part.size + 0.01 && z > part.y - 0.01 && z < part.y + part.size + 0.01);
      }
      assert.equal(turned, 0, `${tile.key}: грани вывернуты`);
    }
  }
});

test('покрытие лежит над нарисованной землёй и не тонет в ней', () => {
  for (const { tile, plan } of built) {
    for (const [t, low, high] of [
      [plan.base, 0.012, 0.16],
      [plan.paint, 0.024, 0.045],
    ]) {
      for (const { p, n } of faces(t)) {
        if (n[1] < 0.5) continue; // боковая грань бордюра уходит в землю
        const c = [0, 1, 2].map((k) => (p[0][k] + p[1][k] + p[2][k]) / 3);
        for (const [x, y, z] of [...p, c]) {
          const h = y - flat(x, z);
          assert.ok(h > low && h < high, `${tile.key} ${x.toFixed(1)},${z.toFixed(1)}: ${h.toFixed(3)} м над землёй`);
        }
      }
    }
  }
});

test('тротуар — не на проезжей части, не в домах и не дальше своей ширины от улицы', () => {
  for (const { tile, part, plan } of built) {
    const roads = tile.roads.filter((r) => !WALKS.has(r.cls)).map((r) => ({ r, path: new StreetPath(r.points) }));
    const houses = doc.views(tile.key).filter((b) => b.x < part.x + 330 && b.y < part.y + 330 && b.look !== 'canopy');
    const inPart = plan.slabs.list.filter((s) => s.bb.minX > part.x && s.bb.minY > part.y && s.bb.maxX < part.x + part.size && s.bb.maxY < part.y + part.size);
    assert.ok(inPart.length > 60, `${tile.key}: кусков ${inPart.length}`);
    for (const s of inPart) {
      const c = polygonCentroid(s.poly);
      let near = Infinity;
      for (const { r, path } of roads) {
        if (path.beyond(c, 12)) continue;
        const d = path.near(c).d - r.width / 2;
        assert.ok(d > -0.01, `${tile.key}: тротуар на дороге ${r.cls} ${c.x},${c.y}`);
        if (CURBED.has(r.cls)) near = Math.min(near, d - walkWidth(r.cls));
      }
      assert.ok(near < 2.5, `${tile.key}: тротуар без улицы ${c.x},${c.y}`); // на скруглённом углу он отходит дальше
      assert.ok(!houses.some((b) => pointInPolygon(c, b.points)), `${tile.key}: тротуар в доме ${c.x},${c.y}`);
    }
  }
});

test('у каждой точки одно покрытие: куски не перекрываются', () => {
  for (const { part, plan } of built.slice(0, 2)) {
    for (const list of [plan.slabs, plan.paths]) {
      for (const s of list.list) {
        const c = polygonCentroid(s.poly);
        if (polygonArea(s.poly) < 0.05 || c.x < part.x || c.y < part.y || c.x > part.x + part.size || c.y > part.y + part.size) continue;
        assert.equal(list.near({ minX: c.x, maxX: c.x + 1e-4, minY: c.y, maxY: c.y + 1e-4 }).filter((o) => pointInPolygon(c, o.poly)).length, 1);
      }
    }
  }
});

test('бюджет: кусок 250 м — до 9 тысяч треугольников, до 0,6 с, порциями', () => {
  const tile = doc.tiles.get('0_0');
  const steps = (job) => {
    let n = 1;
    let r = job.next();
    while (!r.done) {
      n++;
      r = job.next();
    }
    return { n, value: r.value };
  };
  const streets = steps(tileStreetsSteps(doc, tile));
  assert.ok(streets.n > 20);
  const started = performance.now();
  let tris = 0;
  for (let i = 0; i < 4; i++) {
    const { n, value } = steps(cityRoadsSteps(doc, streets.value, { x: tile.x + (i % 2) * 250, y: tile.y + (i >> 1) * 250, size: 250 }, ground));
    assert.ok(n > 10);
    const count = (value.base.pos.length + value.paint.pos.length) / 9;
    assert.ok(count < 9000, `${count} треугольников`);
    tris += count;
  }
  assert.ok(tris > 4000);
  // обычно 40 мс на кусок; предел с запасом — на случай занятой машины
  assert.ok((performance.now() - started) / 4 < 600);
});

test('перекрёсток: тротуары расступаются, углы скруглены, есть зебры, стоп-линии и понижение у перехода', () => {
  const { plan, tile, doc: d, part } = town([line('tertiary', 10, [20, 120], [230, 120]), line('tertiary', 10, [120, 20], [120, 230])]);
  // посреди перекрёстка — асфальт; у обеих улиц по обе стороны — тротуар
  assert.equal(plan.liftAt(120, 120), LIFT.asphalt);
  for (const [x, y] of [
    [60, 126.5],
    [60, 113.5],
    [126.5, 60],
    [113.5, 180],
  ])
    assert.ok(Math.abs(plan.liftAt(x, y) - LIFT.slab) < 1e-6, `${x},${y}`);
  // угол срезан дугой: у самого угла — ещё дорога, чуть дальше по диагонали — тротуар
  assert.equal(plan.liftAt(126, 126), LIFT.asphalt);
  assert.equal(plan.liftAt(128.5, 128.5), LIFT.slab);
  const [r] = plan.net.roads;
  assert.equal(r.zebras.length, 2);
  assert.equal(r.runs.filter((q) => q.stopA !== undefined || q.stopB !== undefined).length, 2);
  for (const z of r.zebras) {
    const p = r.path.at(z);
    const lift = plan.liftAt(p.x - p.uy * 5.5, p.y + p.ux * 5.5);
    assert.ok(lift < 0.05 && lift > 0, `бордюр у перехода ${lift}`);
  }
  // стрелок на однополосных подъездах нет; краска не лежит на середине перекрёстка
  for (const { p } of faces(plan.paint)) assert.ok(!p.every(([x, , z]) => Math.hypot(x - 120, z - 120) < 4));
  // без перекрёстка — ни зебр, ни стоп-линий
  assert.equal(town([line('tertiary', 10, [20, 120], [230, 120])]).plan.net.roads[0].zebras.length, 0);
  // повторный расчёт даёт то же самое
  assert.deepEqual(cityRoads(d, tile, part, () => 0).base.pos, plan.base.pos);
});

test('въезд во двор разрывает тротуар, проспект делит островок с газоном, под участком дороги нет', () => {
  const yard = town([line('residential', 7, [20, 120], [230, 120]), line('service', 4.5, [100, 120], [100, 200])]).plan;
  assert.equal(yard.liftAt(100, 124.5), LIFT.asphalt);
  assert.equal(yard.liftAt(60, 124.5), LIFT.slab);
  assert.equal(yard.liftAt(100, 115.5), LIFT.slab, 'напротив въезда тротуар целый');
  const avenue = town([line('primary', 18, [20, 120], [230, 120])]).plan;
  assert.ok(Math.abs(avenue.liftAt(120, 120) - LIFT.slab) < 1e-6);
  assert.equal(avenue.liftAt(120, 124), LIFT.asphalt);
  assert.ok([...faces(avenue.base)].some((f) => f.kind === KIND.grass));
  const area = {
    id: 'a1',
    kind: 'grass',
    points: [
      { x: 60, y: 100 },
      { x: 100, y: 100 },
      { x: 100, y: 140 },
      { x: 60, y: 140 },
    ],
  };
  const cut = town([line('service', 4.5, [20, 120], [230, 120])], { areas: [area] });
  cut.tile.roads = cut.tile.roads.map((r) => ({ ...r, cut: [area] }));
  const { liftAt } = cityRoads(cut.doc, cut.tile, cut.part, () => 0);
  assert.deepEqual([liftAt(80, 120), liftAt(150, 120)], [0, LIFT.asphalt]);
});

test('соседние куски сходятся: на стыке одна и та же высота, без разрыва и нахлёста', () => {
  const tile = doc.tiles.get('0_0');
  const right = cityRoads(doc, tile, { x: tile.x + 250, y: tile.y, size: 250 }, ground);
  const left = built[0].plan;
  let slabs = 0;
  for (let y = tile.y + 1; y < tile.y + 249; y += 0.7) {
    const [a, b] = [left.liftAt(tile.x + 250 - 1e-4, y), right.liftAt(tile.x + 250 + 1e-4, y)];
    if (a !== b) assert.ok(Math.abs(a - b) < 0.02, `y=${y}: ${a} и ${b}`);
    slabs += a > 0.1;
  }
  assert.ok(slabs > 3);
});

test('прогулка: по тротуару — на его высоте, с дороги на тротуар — обычная ступень', () => {
  const { plan, doc: d } = town([line('tertiary', 10, [20, 120], [230, 120])]);
  const world = new CityWorld(
    d,
    () => 0,
    { of: () => ({ list: [] }) },
    () => null,
    () => [],
    (x, y) => plan.liftAt(x, y),
  );
  world.focus(60, 120);
  assert.ok(Math.abs(world.supportAt(60, 126.5, 0.4).y - LIFT.slab) < 1e-6);
  assert.equal(world.supportAt(60, 120, 0.4).y, LIFT.asphalt);
  // с проезжей части: ступень до 0,36 м ловит тротуар, стен на пути нет
  assert.ok(Math.abs(world.supportAt(60, 125.1, LIFT.asphalt + 0.36).y - LIFT.slab) < 1e-6);
  assert.deepEqual(world.resolve(60, 125, 0.3, LIFT.asphalt + 0.36, 1.7).contacts, []);
});

test('3D: куски дорог строятся и убираются; фонари поднимаются на тротуар, машины стоят на асфальте', () => {
  const tile = doc.tiles.get('0_0');
  const city = {
    doc,
    ground,
    entries: new CityEntries(doc, ground),
    quality: 'medium',
    materials: { aniso: 1 },
    houses: new Map(),
    walk: { world: null },
    redraw() {},
  };
  city.roads = new CityRoads(city);
  city.streets = new CityStreets(city, () => new THREE.BufferGeometry());
  const t = { group: new THREE.Group() };
  const q = { x: tile.x, y: tile.y, size: 500, tile };
  for (const _ of city.streets.job(t, q)); // eslint-disable-line no-unused-vars
  const before = t.group.children.length;
  const cells = [...city.roads.around(q, tile.x + 10, tile.y + 10)];
  assert.equal(cells.length, 4);
  assert.equal(cells[0].d, 0);
  for (const { c, d } of cells) {
    assert.ok(city.roads.want(t, c, d));
    for (const _ of city.roads.job(t, q, c)); // eslint-disable-line no-unused-vars
    assert.ok(!city.roads.want(t, c, d), 'построенное второй раз не строится');
  }
  assert.equal(t.group.children.length, before + 8, 'на кусок — две сетки');
  const [{ items, things, solids }] = city.streets.quarters.values();
  const at = new THREE.Vector3();
  const count = { lamp: 0, car: 0 };
  for (const [i, it] of items.entries()) {
    at.setFromMatrixPosition(things[i].m);
    assert.ok(Math.abs(at.y - city.roads.surface(it.x, it.y)) < 1e-3 && Math.abs(things[i].h - at.y) < 1e-3);
    const lift = at.y - flat(it.x, it.y);
    if (it.kind.startsWith('lamp') && lift > 0.1) count.lamp++;
    if (isCar(it.kind)) count.car += lift < 0.05 ? 1 : -1000;
  }
  assert.ok(count.lamp > 4 && count.car > 10, JSON.stringify(count));
  assert.ok(items.length && solids.every((s) => Number.isFinite(s.y0) && s.y1 > s.y0));
  for (const g of t.group.children.filter((x) => x.material === city.roads.mats[0])) {
    const { normal, road, position } = g.geometry.attributes;
    assert.ok(normal.normalized && road.count === position.count && g.geometry.boundingSphere.radius < 260);
  }
  city.roads.touch(['0_0']);
  assert.ok(city.roads.want(t, cells[0].c, 0));
  city.roads.want(t, cells[0].c, 5000);
  city.roads.dropAll(t, q);
  assert.equal(t.group.children.length, before);
  assert.equal(city.roads.surface(tile.x + 5, tile.y + 5), flat(tile.x + 5, tile.y + 5));
});

test('ступени крылец и подножия памятников покрытие обходит', () => {
  const tile = doc.tiles.get('0_0');
  const entries = new CityEntries(doc, ground);
  const roads = new CityRoads({ doc, ground, entries, quality: 'medium', materials: { aniso: 1 }, houses: new Map() });
  const part = { x: tile.x, y: tile.y, size: 250 };
  const plan = cityRoads(doc, tile, part, ground, { standsOf: (t, meets) => roads._stands(t, meets) });
  let n = 0;
  for (const { poly } of roads._stands(tile, () => true)) {
    if (!poly) continue;
    const c = { x: poly.reduce((s, p) => s + p.x / poly.length, 0), y: poly.reduce((s, p) => s + p.y / poly.length, 0) };
    if (c.x < part.x || c.y < part.y || c.x > part.x + 250 || c.y > part.y + 250 || !pointInPolygon(c, poly)) continue;
    n++;
    assert.ok(!plan.slabs.at(c.x, c.y) && !plan.paths.at(c.x, c.y), `${c.x},${c.y}`);
  }
  assert.ok(n > 5, `${n}`);
});
