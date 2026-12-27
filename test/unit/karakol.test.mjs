/** Каракол — второй город: карта полная, известные места на ней есть, дальний вид сходится с квадратами. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { CityDoc, cityBounds, cityGround, unpackFar, unpackHeights } from '../../js/model/city.js';

const dir = new URL('../../cities/karakol/', import.meta.url);
const read = (f) => JSON.parse(readFileSync(new URL(f, dir), 'utf8'));
const meta = read('city.json');
meta.heights = unpackHeights(read('heights.json'));
const doc = new CityDoc(meta);
for (const key of meta.tiles) doc.addTile(key, read(`${key}.json`));
const all = meta.tiles.flatMap((k) => doc.views(k));

test('Каракол есть в списке городов, но первым открывается Бишкек', () => {
  const { cities } = JSON.parse(readFileSync(new URL('../index.json', dir), 'utf8'));
  assert.equal(cities[0].id, 'bishkek');
  assert.equal(cities.filter((c) => c.id === 'karakol').length, 1);
  assert.equal(new Set(cities.map((c) => c.id)).size, cities.length);
});

test('Каракол: все квадраты на диске, лишних нет, здания читаются и лежат в своих квадратах', () => {
  const files = readdirSync(dir).filter((f) => /^-?\d+_-?\d+\.json$/.test(f)).map((f) => f.slice(0, -5));
  assert.deepEqual(files.sort(), [...meta.tiles].sort());
  // программа чинит контур, но не должна терять здания; в правках они узнаются по id
  // кроме кусков, вместо которых стоит модель узнаваемого места
  const hidden = doc.landmarks.flatMap((m) => m.hide || []);
  assert.equal(all.length, meta.buildings - hidden.length);
  assert.ok(all.length > 40000);
  assert.equal(new Set(all.map((b) => b.id)).size, all.length, 'id повторяются');
  const box = cityBounds(meta);
  for (const b of all) {
    const t = doc.tiles.get(b.tile);
    assert.ok(b.x >= t.x - 1 && b.x <= t.x + t.size + 1 && b.y >= t.y - 1 && b.y <= t.y + t.size + 1, b.id);
    assert.ok(b.x >= box.minX - 1 && b.x <= box.maxX + 1 && b.y >= box.minY - 1 && b.y <= box.maxY + 1, b.id);
    assert.ok(b.floors >= 1 && b.floors <= 40, b.id);
  }
});

test('Каракол: известные места на карте', () => {
  for (const [name, x, y] of [
    ['Дунганская мечеть', -235, -743],
    ['Свято-Троицкий собор', 107, 175],
    ['Музей Пржевальского', -5966, -9137],
    ['ЦУМ', -27, -187],
    ['Гостиница "Каракол"', 633, -57],
  ]) {
    assert.ok(all.some((b) => b.name.startsWith(name) && Math.hypot(b.x - x, b.y - y) < 20), name);
  }
  for (const n of ['Каракол', 'Пристань-Пржевальск']) assert.ok(meta.places.some((p) => p.n === n), n);
});

test('Каракол: земля поднимается от озера к горам', () => {
  const ground = (x, y) => cityGround(meta, x, y);
  assert.ok(Math.abs(meta.base + ground(-8000, -9900) - 1607) < 10, 'уровень Иссык-Куля');
  assert.ok(ground(0, 0) > ground(-8000, -9900) + 100);
  assert.ok(ground(0, 7900) > ground(0, 0) + 300);
  assert.ok(ground(0, 30000) > 1200, 'горы на юге');
});

test('Каракол: дальний вид — ровно крупные здания из квадратов', () => {
  const far = unpackFar(new Uint8Array(readFileSync(new URL('far.bin', dir))), meta);
  const big = all.filter((b) => b.floors >= 4 || b.area > 320);
  assert.equal(far.length, big.length);
  big.forEach((b, i) => {
    assert.ok(Math.hypot(far[i].x - b.rect.x, far[i].y - b.rect.y) < 1, `${b.id} не на своём месте`);
    assert.ok(Math.abs(far[i].h - Math.min(255, (b.height || b.floors * b.floorH) + 1)) <= 0.5 + 1e-6, `${b.id}: высота`);
    if (!b.mark) assert.equal(far[i].color, b.color, b.id); // у узнаваемых — ближайший из набора
  });
});
