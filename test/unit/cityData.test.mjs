/** Дополнения карты (tools/city/enrich.py): адреса, организации, оценки этажности, деревья со снимков, поиск. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CityDoc, buildingView, completeBuildings, decodeTile } from '../../js/model/city.js';
import { LANDMARKS } from '../../js/model/landmarks.js';
import { findPlaces } from '../../js/model/citySearch.js';
import { cityTrees } from '../../js/geometry/cityBuilding.js';
import { pointInPolygon } from '../../js/core/geometry.js';

const read = (f) => JSON.parse(readFileSync(new URL(`../../cities/${f}`, import.meta.url), 'utf8'));
const square = (x, y, w, h) => [x, y, w, 0, 0, h, -w, 0];
/** Дерево в трёх байтах — как в enrich.py. */
const pack = (list) => btoa(list.map(([x, y, h]) => { const v = (x << 14) | (y << 4) | (h / 2); return String.fromCharCode(v >> 16, (v >> 8) & 255, v & 255); }).join(''));

test('оценка по тени — догадка, а не факт: соседей по ней не равняем, правка человека её снимает', () => {
  const raw = { b: [
    { i: 'a', p: square(1000, 1000, 600, 130), e: 9 },
    { i: 'b', p: square(1000, 1500, 600, 130), k: 'apartments' },
    { i: 'c', p: square(3000, 3000, 400, 200), z: 'school', e: 3, d: 'улица Токтогула, 12', s: ['Аптека'] },
  ] };
  const [a, b, c] = completeBuildings(decodeTile(raw, '0_0', 1000).buildings);
  assert.deepEqual([a.floors, a.floorsGuess, a.kind, a.kindGuess], [9, true, 'apartments', true]);
  assert.equal(b.floors, 5, 'по чужой оценке этажность не раздаём');
  assert.deepEqual([c.kind, c.kindGuess, c.floors, c.address, c.orgs[0]], ['school', true, 3, 'улица Токтогула, 12', 'Аптека']);
  const v = buildingView(c, { floors: 4, kind: 'office' });
  assert.deepEqual([v.floors, v.floorsGuess, v.est, v.kindGuess, v.zone], [4, false, 0, false, '']);
});

test('название важнее оценки вида; у навеса один этаж; котельная — не отель', () => {
  const p = (i) => square(1000 + i * 900, 1000, 400, 200);
  const [a, b, c] = completeBuildings(decodeTile({ b: [{ i: 'a', p: p(0), n: 'Музыкальная школа № 1', z: 'apartments' }, { i: 'b', p: p(1), k: 'roof', e: 3 }, { i: 'c', p: p(2), n: 'Котельная', z: 'industrial' }] }, '0_0', 1000).buildings);
  assert.deepEqual([a.kind, b.floors, c.kind], ['school', 1, 'industrial']);
});

test('деревья со снимков: место и высота; крона не заходит в дом, своих не досаживаем', () => {
  const raw = { b: [{ i: 'a', p: square(1000, 1000, 600, 130), f: 5 }], g: pack([[120, 99, 14], [130, 117, 12], [500, 600, 30], [130, 105, 8], [810, 810, 10]]), a: [{ k: 'pitch', p: square(8000, 8000, 300, 300) }, { k: 'park', p: square(5500, 5500, 2000, 2000) }] };
  const tile = decodeTile(raw, '0_0', 1000);
  assert.deepEqual(tile.trees[2], { x: 500.5, y: 600.5, h: 30 });
  completeBuildings(tile.buildings);
  const out = cityTrees(tile);
  assert.equal(out.length, 2, 'вплотную к стене и внутри дома — нет, на поле тоже, лишних в парке — тоже');
  assert.ok(out[0].r <= 4 && out[1].h === 30 && out[1].r > 4);
});

test('Бишкек: новые адреса на Чуй находятся, корпуса Ошского рынка не выше трёх этажей', () => {
  const index = { streets: { 'Чуй проспект': ['92', 879, 111, '205', -289, -157] } };
  const go = (q) => findPlaces(q, { marks: LANDMARKS.bishkek, index })[0].n;
  assert.match(go('Чуй 445'), /Белый дом/);
  assert.match(go('проспект Чуй, 302'), /ГУМ/);
  assert.equal(go('Чуй 205'), 'Чуй проспект, 205', 'старый номер тоже ведёт на место');
  const doc = new CityDoc(read('bishkek/city.json'));
  for (const k of ['-3_-1', '-3_0', '-1_-1', '0_0']) doc.addTile(k, read(`bishkek/${k}.json`));
  const by = new Map([...doc.tiles.keys()].flatMap((k) => doc.views(k)).map((b) => [b.id, b]));
  assert.equal(by.get('3836c03c119f').address, 'Чуй проспект, 445');
  assert.equal(by.get('80eb94cc06ac').address, 'Чуй проспект, 302');
  for (const id of ['de72b5c68070', '36452e684b3b', '3ae79fc86798', 'd830259d71ba']) {
    const b = by.get(id);
    assert.deepEqual([b.floors, b.floorsGuess, b.look], [3, true, 'plaster'], id);
  }
});

test('поиск: район, улица, дом, организация', () => {
  const index = { streets: { 'улица Токтогула': ['12', 10, 20, '123', 30, 40, '123/1', 31, 41], 'улица 7 Апреля': ['5', 1, 2] }, orgs: ['Аптека Неман', 7, 8] };
  const go = (q) => findPlaces(q, { places: [{ n: 'Асанбай', x: 0, y: 0, k: 'area' }], marks: [{ name: 'Опера', x: 1, y: 1 }], index });
  assert.equal(go('асан')[0].n, 'Асанбай');
  assert.deepEqual(go('ул. токтогула 123').map((p) => p.n), ['улица Токтогула, 123', 'улица Токтогула, 123/1']);
  assert.deepEqual([go('Токтогула')[0].k, go('Токтогула')[0].count], ['street', 3]);
  assert.equal(go('7 апреля')[0].n, 'улица 7 Апреля');
  assert.equal(go('неман')[0].k, 'org');
  // как пишут люди: буква отдельно, «пр-т», обратная черта, номера нет на карте
  const more = { streets: { 'проспект Чуй': ['100', 1, 1, '6\\1', 2, 2, '18/7 блок 4', 3, 3], 'Киевская улица': ['77б', 5, 5, '77', 6, 6] }, orgs: ['Аптека', 5000, 0, 'Аптека', 10, 0] };
  const top = (q) => findPlaces(q, { index: more, from: { x: 0, y: 0 } });
  assert.equal(top('Киевская 77 б')[0].n, 'Киевская улица, 77б');
  assert.equal(top('пр-т Чуй 100')[0].n, 'проспект Чуй, 100');
  assert.equal(top('Чуй 6/1')[0].n, 'проспект Чуй, 6\\1');
  assert.equal(top('чуй 18/7 блок 4')[0].n, 'проспект Чуй, 18/7 блок 4');
  assert.deepEqual(top('чуй 100а').map((p) => p.n), ['проспект Чуй, 100']);
  assert.deepEqual(top('чуй 55').map((p) => p.k), ['street']);
  assert.deepEqual(top('аптека').map((p) => p.x), [10, 5000], 'ближняя — первой');
  assert.equal(go('').length, 2);
  assert.equal(findPlaces('опера', { marks: [{ name: 'Опера', x: 1, y: 1 }] }).length, 1, 'без указателя — тоже ищет');
});

test('файлы карты: дополнения на месте, адреса и деревья настоящих кварталов читаются', () => {
  for (const [id, key] of [['bishkek', '1_6'], ['bishkek', '0_0'], ['karakol', '-1_-1']]) {
    const meta = read(`${id}/city.json`);
    const doc = new CityDoc(meta);
    const tile = doc.addTile(key, read(`${id}/${key}.json`));
    assert.ok(tile.grown && tile.trees.length > 200, `${id} ${key}: деревьев ${tile.trees.length}`);
    for (const p of tile.trees) {
      assert.ok(p.x >= tile.x && p.x <= tile.x + 1000 && p.y >= tile.y && p.y <= tile.y + 1000 && p.h >= 2 && p.h <= 30);
      for (const b of tile.buildings) if (Math.hypot(b.x - p.x, b.y - p.y) < b.rect.w) assert.ok(!pointInPolygon(p, b.points) || b.mark);
    }
    assert.ok(tile.buildings.some((b) => b.address), `${id} ${key}: адресов нет`);
    const index = read(`${id}/search.json`);
    for (const list of Object.values(index.streets)) assert.equal(list.length % 3, 0);
    assert.equal(index.orgs.length % 3, 0);
    // адрес из указателя — у настоящего здания
    const b = tile.buildings.find((x) => x.address);
    const [street, no] = [b.address.slice(0, b.address.lastIndexOf(', ')), b.address.slice(b.address.lastIndexOf(', ') + 2)];
    const at = index.streets[street];
    assert.ok(at.some((v, i) => i % 3 === 0 && v === no && Math.hypot(at[i + 1] - b.x, at[i + 2] - b.y) < 60), b.address);
  }
});
