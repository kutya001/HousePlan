/** Бизнес- и торговые центры: вид по названию, уточнения, вывески. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CityDoc, completeBuildings, decodeTile, minRect } from '../../js/model/city.js';
import { BISHKEK_CENTERS, KARAKOL_CENTERS, cityFacts, cityOffices } from '../../js/model/cityCenters.js';
import { pointInPolygon } from '../../js/core/geometry.js';
import { landmarkParts, landmarkSolids } from '../../js/geometry/landmarkParts.js';
import { canWrite, letters, textWidth } from '../../js/geometry/landmark/letters.js';
import { frame } from '../../js/geometry/landmark/shapes.js';
import { Tris } from '../../js/geometry/cityTris.js';

const box = (i) => [i * 6000, 0, 3000, 0, 0, 2000, -3000, 0];
const named = (n, k) => completeBuildings(decodeTile({ b: [{ i: 'a', p: box(0), n, k, f: 5 }] }, '0_0', 1000).buildings)[0].kind;

test('подписанный центр получает вид по названию, даже если карта считает иначе', () => {
  for (const n of ['Бизнес центр Максимум', 'БЦ SOHO', 'Monolit бизнес-центр', 'БЦ «Адылбек»']) assert.equal(named(n, 'retail'), 'office', n);
  for (const n of ['ТЦ Стиль', 'ЦУМ', 'Sky Mall', 'Торговый центр БУМ']) assert.equal(named(n, 'apartments'), 'retail', n);
  assert.equal(named('ТРК Пирамида', 'public'), 'public'); // телерадиокомпания
  // части слов — не сокращения
  assert.equal(named('Абцесс', 'public'), 'public');
  assert.equal(named('Small House', 'house'), 'house');
});

test('уточнения доходят до зданий карты, поиск знает, где они', () => {
  const dir = new URL('../../cities/bishkek/', import.meta.url);
  const read = (f) => JSON.parse(readFileSync(new URL(f, dir), 'utf8'));
  const meta = read('city.json');
  const facts = cityFacts('bishkek');
  const doc = new CityDoc(meta);
  for (const { name, x, y } of cityOffices('bishkek')) {
    const key = `${Math.floor(x / meta.tile)}_${Math.floor(y / meta.tile)}`;
    if (!doc.tiles.has(key)) doc.addTile(key, read(`${key}.json`));
    const b = doc.views(key).find((v) => v.name === name);
    assert.ok(b && Math.hypot(b.x - x, b.y - y) < 5, name);
    assert.equal(b.kind, 'office', name);
    assert.ok(!b.kindGuess, name);
    const want = facts.get(b.id).floors;
    if (want) assert.ok(b.floors === want && !b.floorsGuess, name);
  }
  assert.equal(cityFacts('нет такого').size, 0);
});

test('вывески: все знаки умеем рисовать, надпись не шире стены и читается слева направо', () => {
  for (const m of [...BISHKEK_CENTERS, ...KARAKOL_CENTERS]) {
    for (const s of m.params.signs || []) {
      assert.ok(canWrite(s.text), `${m.key}: ${s.text}`);
      if (!s.down) assert.ok(textWidth(s.text, s.h) < 45, m.key);
    }
  }
  assert.ok(!canWrite('漢'));
  const t = new Tris();
  // фасад смотрит на юг: вправо по надписи — на восток
  const F = frame(0, 0, 90);
  letters(t, F, 'ГО', { h: 6 });
  const xs = t.pos.filter((_, i) => i % 3 === 0);
  const w = textWidth('ГО', 6);
  assert.ok(Math.min(...xs) > -w / 2 - 1 && Math.max(...xs) < w / 2 + 1);
  assert.ok(F.p(1, 0, 0)[0] > 0);
});

test('у центров стоят все опоры, и ни одна не попала в соседний дом', () => {
  for (const [cityId, marks] of [['bishkek', BISHKEK_CENTERS], ['karakol', KARAKOL_CENTERS]]) {
    const dir = new URL(`../../cities/${cityId}/`, import.meta.url);
    const read = (f) => JSON.parse(readFileSync(new URL(f, dir), 'utf8'));
    const meta = read('city.json');
    for (const m of marks) {
      const doc = new CityDoc(meta);
      const keys = [-1, 0, 1].flatMap((i) => [-1, 0, 1].map((j) => `${Math.floor(m.x / meta.tile) + i}_${Math.floor(m.y / meta.tile) + j}`)).filter((k) => meta.tiles.includes(k));
      for (const k of keys) doc.addTile(k, read(`${k}.json`));
      const near = keys.flatMap((k) => doc.views(k)).filter((b) => b.id !== m.building && Math.hypot(b.x - m.x, b.y - m.y) < 200);
      const solids = landmarkSolids(m, doc.view(m.building), () => 0);
      const { boxes = [], canopies = [], camels = [] } = m.params;
      const want = boxes.filter((c) => !c.up && c.y0 <= 0).length + camels.length + canopies.reduce((n, c) => n + (c.posts ?? 2), 0);
      assert.equal(solids.length, want, `${m.key}: построены не все опоры`);
      for (const { poly } of solids) for (const p of poly) assert.ok(!near.some((b) => pointInPolygon(p, b.points)), `${m.key}: опора в соседнем доме`);
    }
  }
});

test('этажность поменяли в карточке — детали не висят над крышей', () => {
  const box = [{ x: -14, y: -9 }, { x: 14, y: -9 }, { x: 14, y: 9 }, { x: -14, y: 9 }];
  const m = BISHKEK_CENTERS.find((c) => c.key === 'royalBc');
  const top = (floors, height) => {
    const b = { id: 'r', points: box, x: 0, y: 0, area: 504, floors, height, floorH: 3.4, look: 'glass', kind: 'office', rect: minRect(box) };
    return Math.max(...landmarkParts(m, b, () => 0).pos.filter((_, i) => i % 3 === 1));
  };
  assert.ok(top(12, 43) > 40);
  assert.ok(top(4, 0) < 4 * 3.4 + 5);
});
