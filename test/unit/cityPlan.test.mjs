/** Своё в городе: план, застройка квартала, что скрывается под ним, отмена и свой городок. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CityDoc, cityGround, cleanPlan, housePlacement, townMeta, wantedTiles } from '../../js/model/city.js';
import { AREA_KINDS, LIMIT, BUILDING_PRESETS, QUARTER_STYLES, emptyPlan, findInPlan, pickInPlan, planBuilding, rebuildQuarter, removeFromPlan } from '../../js/model/cityPlan.js';
import { fillQuarter } from '../../js/model/cityFill.js';
import { buildingShell, cityTrees } from '../../js/geometry/cityBuilding.js';
import { distToPolygonEdges, pointInPolygon, polygonsOverlap, rectCorners, toWorld } from '../../js/core/geometry.js';
import { createTown, removeTown, saveCityHouse, saveCityPlan, loadCityPlan, loadCityHouse } from '../../js/io/cityStore.js';
import { buildHousePreset } from '../../js/model/presets.js';
import { drawCityGround } from '../../js/editor/render/cityGround.js';

const pts = (list) => list.map(([x, y]) => ({ x, y }));
const SHAPES = {
  косой: pts([[0, 0], [320, 40], [300, 280], [-20, 230]]),
  малый: pts([[0, 0], [120, 0], [120, 90], [0, 90]]),
  уголком: pts([[0, 0], [500, 0], [500, 200], [250, 200], [250, 420], [0, 420]]),
};
const box = (x, y, w, d) => rectCorners(x, y, w, d);
/** Полоса прямой дороги. */
const strip = ({ points: [a, b], width }) => rectCorners((a.x + b.x) / 2, (a.y + b.y) / 2, Math.hypot(b.x - a.x, b.y - a.y), width, (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI);
const poly = (b) => rectCorners(b.x, b.y, b.w, b.d, b.a);

const read = (f) => JSON.parse(readFileSync(new URL(`../../cities/bishkek/${f}`, import.meta.url), 'utf8'));
const meta = read('city.json');
const city = (edits, plan) => {
  const doc = new CityDoc(meta, edits, plan);
  for (const key of ['0_5', '1_6']) doc.addTile(key, read(`${key}.json`));
  return doc;
};
const town = (plan) => {
  const doc = new CityDoc(townMeta({ id: 'town_x', name: 'Пробный' }), {}, plan);
  for (const key of doc.meta.tiles) doc.addTile(key, {});
  return doc;
};
const quarter = (doc, points, style = 'micro', id = 'k1') =>
  doc.changePlan((p) => {
    p.areas.push({ id, kind: 'quarter', points, fill: { style, seed: 1, tall: 1 } });
    rebuildQuarter(p, id, fillQuarter);
  });

test('автозаполнение: дома внутри квартала, не друг на друге и не на дорогах; вариант повторяется', () => {
  for (const [name, shape] of Object.entries(SHAPES)) {
    for (const style of Object.keys(QUARTER_STYLES)) {
      for (const tall of [0, 1, 2]) {
        const at = `${name}, ${style}, ${tall}`;
        const f = fillQuarter(shape, { style, seed: 7, tall });
        assert.deepEqual(fillQuarter(shape, { style, seed: 7, tall }), f, at);
        assert.notDeepEqual(fillQuarter(shape, { style, seed: 8, tall }).buildings, f.buildings, at);
        assert.ok(f.buildings.length >= 2, `${at}: домов ${f.buildings.length}`);
        const solid = f.buildings.map(poly);
        solid.forEach((p, i) => {
          assert.ok(p.every((q) => pointInPolygon(q, shape) && distToPolygonEdges(q, shape) > 1.4), `${at}: дом ${i} у границы`);
          for (let j = 0; j < i; j++) assert.ok(!polygonsOverlap(p, solid[j]), `${at}: дома ${i} и ${j}`);
          for (const r of f.roads) assert.ok(!polygonsOverlap(p, strip(r)), `${at}: дом на дороге`);
          for (const a of f.areas) assert.ok(!polygonsOverlap(p, a.points), `${at}: дом на площадке`);
        });
        assert.ok(f.roads.every((r) => r.points.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y))));
      }
    }
  }
  // плотность похожа на настоящую: не поле с парой домов
  assert.ok(fillQuarter(SHAPES.косой, { style: 'private' }).buildings.filter((b) => b.kind === 'house').length > 80);
  assert.ok(fillQuarter(SHAPES.косой, { style: 'micro' }).buildings.length > 10);
});

test('план из файла: лишнее и вредное отбрасывается, застройка без квартала — тоже', () => {
  const good = { id: 'b1', x: 1, y: 2, w: 10, d: 8, a: 400, kind: 'house', floors: 2 };
  const p = cleanPlan({
    buildings: [good, { ...good }, { ...good, id: 'b2', x: NaN }, { ...good, id: '<b>' }, { ...good, id: 'b3', q: 'нет' }, { ...good, id: 'b4', q: 'gone' }, { ...good, id: 'b5', floors: 1e9, house: 'http://x', color: 'red' }, null],
    roads: [{ id: 'r1', cls: 'tertiary', width: 9, points: pts([[0, 0], [50, 0]]) }, { id: 'r2', cls: 'toString', points: pts([[0, 0], [1, 1]]) }, { id: 'r3', cls: 'service', points: pts([[0, 0]]) }],
    areas: [{ id: 'a1', kind: 'park', points: box(0, 0, 20, 20) }, { id: 'a2', kind: 'park', points: pts([[0, 0], [10, 10], [10, 0], [0, 10]]) }, { id: 'a3', kind: 'quarter', points: box(0, 0, 90, 90), fill: { style: 'constructor' } }],
  });
  assert.deepEqual(p.buildings.map((b) => b.id), ['b1', 'b3', 'b5']);
  assert.equal(p.buildings[0].a, 40);
  assert.deepEqual([p.buildings[2].floors, p.buildings[2].house, p.buildings[2].color], [60, undefined, undefined]);
  assert.deepEqual(p.roads.map((r) => r.id), ['r1']);
  assert.deepEqual(p.areas.map((a) => a.id), ['a1', 'a3']);
  assert.equal(p.areas[1].fill, undefined);
  assert.deepEqual(cleanPlan(JSON.parse(JSON.stringify(p))), p);
  for (const bad of [null, 5, [], { buildings: 'x' }]) assert.deepEqual(cleanPlan(bad), emptyPlan());
});

test('квартал поверх города: здания и дворовые проезды под ним скрыты, большая улица цела; отмена всё возвращает', () => {
  const doc = city();
  const tile = doc.tiles.get('0_5');
  const before = { buildings: tile.buildings.map((b) => b.id), roads: tile.roads.length, trees: tile.trees.length };
  const b = tile.buildings.find((x) => x.floors === 9 && x.x > 250 && x.x < 750 && x.y > 5250 && x.y < 5750);
  const shape = box(b.x, b.y, 260, 220);
  const changes = [];
  doc.onChange = (ids, tiles, own) => changes.push({ ids, tiles, own });
  quarter(doc, shape);
  assert.ok(changes[0].tiles.includes('0_5') && changes[0].own.includes('k1'));
  assert.equal(doc.view(b.id), null, 'здание карты под кварталом скрыто');
  for (const x of tile.buildings) if (!x.own) assert.ok(!pointInPolygon(x, shape), x.id);
  const mine = tile.buildings.filter((x) => x.own);
  assert.ok(mine.length > 3);
  for (const m of mine) for (const x of tile.buildings) if (!x.own) assert.ok(!polygonsOverlap(m.points, x.points), 'дома карты не торчат из своих');
  assert.ok(tile.roads.some((r) => r.cut), 'проезды карты под кварталом обрезаны');
  for (const r of tile.roads) if (['primary', 'secondary', 'tertiary'].includes(r.cls)) assert.ok(!r.cut);
  assert.equal(new Set(doc.byId.keys()).size, [...doc.tiles.values()].reduce((n, t) => n + t.buildings.length, 0));
  doc.undo();
  assert.deepEqual(tile.buildings.map((x) => x.id), before.buildings);
  assert.deepEqual([tile.roads.length, tile.trees.length], [before.roads, before.trees]);
  assert.ok(!tile.roads.some((r) => r.cut));
});

test('снос, своя дорога и своё здание: мешающее скрыто, соседние квадраты не трогаются', () => {
  const doc = city();
  const tile = doc.tiles.get('0_5');
  const [a, b, c] = tile.buildings.filter((x) => x.area > 300 && x.x > 300 && x.x < 700 && x.y > 5300 && x.y < 5700);
  const other = doc.tiles.get('1_6').rev;
  doc.edit(a.id, { gone: true });
  assert.equal(doc.view(a.id), null);
  doc.changePlan((p) => p.roads.push({ id: 'r1', cls: 'residential', width: 7, points: [{ x: b.x - 60, y: b.y }, { x: b.x + 60, y: b.y }] }));
  assert.equal(doc.view(b.id), null, 'дорога прошла по зданию');
  doc.changePlan((p) => p.buildings.push({ ...BUILDING_PRESETS.tower, id: 'own1', x: c.x, y: c.y, a: 30 }));
  assert.equal(doc.view(c.id), null, 'на месте здания стоит своё');
  assert.equal(doc.view('own1').floors, 16);
  assert.equal(doc.tiles.get('1_6').rev, other);
  doc.edit('own1', { floors: 20, w: 40 });
  assert.deepEqual([doc.view('own1').floors, doc.view('own1').rect.w], [20, 40]);
  assert.deepEqual(Object.keys(doc.edits), [a.id], 'своё здание меняется в плане, а не в правках карты');
  doc.edit(a.id, { gone: null });
  assert.ok(doc.view(a.id));
  for (let i = 0; i < 5; i++) doc.undo();
  assert.ok([a, b, c].every((x) => doc.view(x.id)));
  assert.equal(doc.canUndo, false);
});

test('поверх квартала: своё здание, дорога и пруд важнее застройки; квартал уходит со всеми домами', () => {
  const doc = town();
  quarter(doc, box(300, 300, 320, 280), 'private');
  const tile = doc.tiles.get('0_0');
  const [a, b] = tile.buildings.filter((x) => x.kind === 'house');
  const all = tile.buildings.length;
  doc.changePlan((p) => p.buildings.push({ ...BUILDING_PRESETS.office, id: 'own1', x: a.x, y: a.y, a: 0 }));
  assert.equal(doc.view(a.id), null);
  doc.changePlan((p) => p.areas.push({ id: 'w', kind: 'water', points: box(b.x, b.y, 30, 30) }));
  assert.equal(doc.view(b.id), null);
  assert.ok(tile.buildings.length < all);
  assert.equal(pickInPlan(doc.plan, b), 'w', 'сверху — пруд');
  const street = doc.plan.roads.find((r) => r.q === 'k1');
  const far = { x: (street.points[0].x * 9 + street.points[1].x) / 10, y: (street.points[0].y * 9 + street.points[1].y) / 10 };
  assert.equal(pickInPlan(doc.plan, far), 'k1', 'улица квартала — это квартал');
  // квартал перестроили: своё на месте
  doc.changePlan((p) => {
    findInPlan(p, 'k1').rec.fill.seed = 99;
    rebuildQuarter(p, 'k1', fillQuarter);
  });
  assert.ok(doc.view('own1'));
  doc.changePlan((p) => removeFromPlan(p, 'k1'));
  assert.deepEqual(doc.plan.buildings.map((x) => x.id), ['own1']);
  assert.deepEqual([doc.plan.roads.length, doc.plan.areas.map((x) => x.id)], [0, ['w']]);
});

test('свой городок: ровное поле с горами вдали, всё своё лежит в своих квадратах и строится в 3D', () => {
  const doc = town();
  const { meta: m } = doc;
  const ground = (x, y) => cityGround(m, x, y);
  assert.equal(ground(0, 0), 0);
  assert.equal(ground(-1999, 1999), 0);
  assert.ok(ground(0, 29000) > 800 && Number.isFinite(ground(5e4, -5e4)));
  assert.equal(wantedTiles(m, 0, 0, 3000).length, 16);
  quarter(doc, box(0, 0, 600, 500), 'center'); // на стыке четырёх квадратов
  const own = [...doc.tiles.values()].flatMap((t) => t.buildings);
  assert.equal(own.length, doc.plan.buildings.length);
  assert.equal(new Set(own.map((b) => b.tile)).size, 4);
  for (const key of doc.tiles.keys()) for (const b of doc.views(key)) for (const t of Object.values(buildingShell(b, ground))) assert.ok(t.pos.every(Number.isFinite));
  const trees = cityTrees(doc.tiles.get('0_0'));
  for (const t of trees) for (const b of doc.tiles.get('0_0').buildings) assert.ok(!pointInPolygon(t, b.points));
});

test('деревья: в своём парке есть, на своей парковке и дороге нет', () => {
  const doc = town();
  doc.changePlan((p) => {
    p.areas.push({ id: 'park', kind: 'park', points: box(250, 250, 300, 300) }, { id: 'cars', kind: 'parking', points: box(250, 250, 100, 60) });
    p.roads.push({ id: 'r', cls: 'residential', width: 7, points: pts([[700, 100], [700, 900]]) });
  });
  const trees = cityTrees(doc.tiles.get('0_0'), 5000);
  const inside = (id) => trees.filter((t) => pointInPolygon(t, findInPlan(doc.plan, id).rec.points)).length;
  assert.ok(inside('park') > 200);
  assert.equal(inside('cars'), 0);
  assert.ok(trees.every((t) => Math.abs(t.x - 700) > 3.5 || t.y < 100 || t.y > 900));
});

test('готовый дом на своём месте: стены проекта — ровно в пятне здания', () => {
  const p = buildHousePreset('panel9', { sections: 2 });
  const ends = p.walls.flatMap((w) => [{ x: w.x1, y: w.y1 }, { x: w.x2, y: w.y2 }]);
  const [w, d] = ['x', 'y'].map((k) => Math.max(...ends.map((e) => e[k])) - Math.min(...ends.map((e) => e[k])));
  for (const [ww, dd, a] of [[w, d, 25], [w, d, 200]]) {
    const b = planBuilding({ id: 'h', x: 100, y: 50, w: ww + 0.5, d: dd + 0.5, a, floors: 9, kind: 'apartments', house: 'preset:panel9' }, 1000);
    const at = housePlacement({ ...b, turn: 0 }, p);
    for (const e of ends) assert.ok(pointInPolygon(toWorld(e, at.x, at.y, at.angle), b.points));
  }
});

test('земля рисуется со всем своим: обрезанные дороги и разметка парковки, холст возвращается как был', () => {
  const doc = city();
  const b = doc.tiles.get('0_5').buildings.find((x) => x.x > 300 && x.x < 700 && x.y > 5300 && x.y < 5700);
  doc.changePlan((p) => p.areas.push(...Object.keys(AREA_KINDS).map((kind, i) => ({ id: `a${i}`, kind, points: box(b.x + i * 10, b.y, 80, 60) }))));
  let depth = 0;
  let clips = 0;
  const ctx = new Proxy({}, {
    get: (t, k) => t[k] ?? ((...a) => {
      if (k === 'save') depth++;
      if (k === 'restore') depth--;
      if (k === 'clip' && a[0] === 'evenodd') clips++;
      assert.ok(a.flat().every((v) => typeof v !== 'number' || Number.isFinite(v)), `${String(k)}(${a})`);
    }),
  });
  drawCityGround(ctx, doc.tiles.get('0_5'), 0.2);
  assert.equal(depth, 0);
  assert.ok(clips > 0);
});

test('здание переехало в соседний квадрат и обратно: оно находится по id, прогулка не падает', () => {
  const doc = town({ buildings: [{ id: 'own1', x: 1100, y: 300, w: 20, d: 12, a: 0, kind: 'house', floors: 1 }] });
  for (const x of [900, 1100, 900]) {
    doc.edit('own1', { x });
    assert.equal(doc.view('own1')?.tile, `${Math.floor(x / 1000)}_0`);
  }
  doc.undo();
  assert.equal(doc.view('own1').x, 1100);
  doc.dropTile('0_0');
  assert.ok(doc.view('own1'));
});

test('своё здание поверх выступа корпуса из соседнего квадрата скрывает его сразу', () => {
  const doc = new CityDoc(townMeta({ id: 'town_x', name: 'x' }));
  // корпус 100×20 м, середина в квадрате 0_0, правый край заходит на 40 м в 1_0
  doc.addTile('0_0', { b: [{ i: 'long', p: [9400, 5000, 1000, 0, 0, 200, -1000, 0], f: 5, k: 'apartments' }] });
  doc.addTile('1_0', {});
  assert.ok(doc.view('long'));
  doc.changePlan((p) => p.buildings.push({ id: 'own1', x: 1033, y: 510, w: 8, d: 8, a: 0, kind: 'house', floors: 1 }));
  assert.equal(doc.view('long'), null);
});

test('дом квартала, который поправили, переживает перестройку; лишнее не отрезается молча', () => {
  const doc = town();
  quarter(doc, box(300, 300, 320, 280), 'private');
  const b = doc.tiles.get('0_0').buildings.find((x) => x.kind === 'house');
  doc.edit(b.id, { house: 'library:osobnyak' });
  doc.changePlan((p) => {
    findInPlan(p, 'k1').rec.fill.seed = 5;
    rebuildQuarter(p, 'k1', fillQuarter);
  });
  assert.equal(doc.view(b.id)?.house, 'library:osobnyak');
  let full = 0;
  doc.onFull = () => full++;
  const before = doc.plan;
  assert.equal(doc.changePlan((p) => p.buildings.push(...Array.from({ length: LIMIT.buildings }, (_, i) => ({ id: `x${i}`, x: 0, y: 0, w: 5, d: 5, a: 0 })))), false);
  assert.equal(full, 1);
  assert.equal(doc.plan, before);
});

test('хранилище: две вкладки перестроили квартал — остаётся одна застройка; удалённый городок уносит свои дома', async () => {
  const { id } = await createTown('Пробный');
  const first = town();
  quarter(first, box(300, 300, 320, 280), 'private');
  const ids = (p) => Object.values(p).flatMap((l) => l.map((r) => r.id));
  await saveCityPlan(id, ids(first.plan), first.plan);
  const tabs = [1, 2].map((seed) => {
    const doc = town(structuredClone(first.plan));
    let changed;
    doc.onChange = (_, tiles, own) => (changed = own);
    doc.changePlan((p) => {
      findInPlan(p, 'k1').rec.fill.seed = seed + 50;
      rebuildQuarter(p, 'k1', fillQuarter);
    });
    return { doc, changed };
  });
  for (const t of tabs) await saveCityPlan(id, t.changed, t.doc.plan);
  assert.deepEqual(await loadCityPlan(id), tabs[1].doc.plan);
  const refs = [await saveCityHouse(buildHousePreset('box1')), await saveCityHouse(buildHousePreset('box1'))];
  const other = await createTown('Второй');
  const at = (ref, i) => ({ id: `h${i}`, x: 0, y: 0, w: 9, d: 9, a: 0, kind: 'house', floors: 1, house: ref });
  await saveCityPlan(id, ['h0', 'h1'], { buildings: refs.map(at), roads: [], areas: [] });
  await saveCityPlan(other.id, ['h1'], { buildings: [at(refs[1], 1)], roads: [], areas: [] });
  await removeTown(id);
  await assert.rejects(loadCityHouse(refs[0]));
  assert.ok(await loadCityHouse(refs[1]), 'дом есть и в другом городке');
});
