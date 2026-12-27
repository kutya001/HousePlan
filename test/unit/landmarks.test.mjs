/** Узнаваемые здания и памятники: записи ссылаются на настоящие здания карты, модели целые, двери свободны. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CITY_KINDS, CITY_LOOKS, CityDoc, cityGround, unpackHeights } from '../../js/model/city.js';
import { CityEntries } from '../../js/model/cityEntries.js';
import { LANDMARKS, freeLandmarks, landmarkOf } from '../../js/model/landmarks.js';
import { LANDMARK_MODELS, landmarkParts, landmarkSolids } from '../../js/geometry/landmarkParts.js';
import { buildingEdges, buildingLevels } from '../../js/geometry/cityFacade.js';

const MAX_TRIS = 7000;

/** Город с квадратами, где стоят узнаваемые места, и здания уже с уточнениями. */
function open(cityId) {
  const dir = new URL(`../../cities/${cityId}/`, import.meta.url);
  const read = (f) => JSON.parse(readFileSync(new URL(f, dir), 'utf8'));
  const meta = read('city.json');
  meta.heights = unpackHeights(read('heights.json'));
  const doc = new CityDoc(meta);
  const near = (x, y) => [-1, 0, 1].flatMap((i) => [-1, 0, 1].map((j) => `${Math.floor(x / meta.tile) + i}_${Math.floor(y / meta.tile) + j}`));
  const keys = new Set(LANDMARKS[cityId].flatMap((m) => near(m.x, m.y)).filter((k) => meta.tiles.includes(k)));
  let text = ''; // квадраты как есть: спрятанных зданий среди собранных уже нет
  for (const key of keys) {
    const tile = read(`${key}.json`);
    text += JSON.stringify(tile);
    doc.addTile(key, tile);
  }
  const ground = (x, y) => cityGround(meta, x, y);
  const raw = new Map([...keys].flatMap((k) => doc.views(k)).map((b) => [b.id, b]));
  const entries = new CityEntries(doc, ground);
  const view = (m) => (m.building ? raw.get(m.building) : null);
  return { cityId, raw, text, ground, entries, view, marks: LANDMARKS[cityId] };
}

const cities = Object.keys(LANDMARKS).map(open);
const each = (fn) => cities.forEach((c) => c.marks.forEach((m) => fn(m, c)));
/** Место точки у стены: s — от середины двери, o — наружу. */
const atDoor = (e, door, p) => [(p.x - door.x) * e.ux + (p.y - door.y) * e.uy, (p.x - door.x) * e.uy - (p.y - door.y) * e.ux];

test('записи заполнены, ключи и здания не повторяются', () => {
  for (const { cityId, marks, raw, text } of cities) {
    assert.ok(marks.length > 0, cityId);
    assert.equal(new Set(marks.map((m) => m.key)).size, marks.length);
    const own = marks.filter((m) => m.building).map((m) => m.building);
    assert.equal(new Set(own).size, own.length);
    for (const m of marks) {
      assert.ok(m.name && m.about && LANDMARK_MODELS[m.parts], m.key);
      assert.ok([m.x, m.y, m.angle].every(Number.isFinite), m.key);
      for (const id of m.hide || []) {
        assert.ok(text.includes(`"${id}"`), `${m.key}: нет здания ${id}`);
        assert.ok(!raw.has(id), `${m.key}: ${id} не спрятано`);
        assert.ok(!own.includes(id), `${m.key}: прячет само место ${id}`);
      }
      if (!m.building) continue;
      const b = raw.get(m.building);
      assert.ok(b, `${m.key}: нет здания ${m.building}`);
      assert.ok(Math.hypot(b.x - m.x, b.y - m.y) < 25, `${m.key}: координаты не у здания`);
      assert.equal(b.mark, m, m.key);
      assert.ok(CITY_LOOKS[m.patch.look] && CITY_KINDS[m.patch.kind], m.key);
      assert.equal(landmarkOf(cityId, m.building), m);
    }
    assert.deepEqual(freeLandmarks(cityId), marks.filter((m) => !m.building));
  }
  assert.equal(landmarkOf('bishkek', 'нет такого'), null);
  assert.deepEqual(freeLandmarks('нет такого'), []);
});

test('модели: числа конечные, нормали единичные, треугольников немного, всё рядом со своим местом', () => {
  each((m, c) => {
    const t = landmarkParts(m, c.view(m), c.ground);
    const n = t.pos.length / 9;
    assert.ok(n > 0 && n <= MAX_TRIS && Number.isInteger(n), `${m.key}: ${n}`);
    for (const list of [t.pos, t.nor, t.col]) {
      assert.equal(list.length, t.pos.length, m.key);
      assert.ok(list.every(Number.isFinite), `${m.key}: не число`);
    }
    for (let i = 0; i < t.nor.length; i += 3) assert.ok(Math.abs(Math.hypot(t.nor[i], t.nor[i + 1], t.nor[i + 2]) - 1) < 1e-3, `${m.key}: нормаль`);
    const reach = m.building ? Math.hypot(c.view(m).rect.w, c.view(m).rect.d) / 2 + 30 : 130;
    for (let i = 0; i < t.pos.length; i += 3) assert.ok(Math.hypot(t.pos[i] - m.x, t.pos[i + 2] - m.y) < reach, `${m.key}: далеко от места`);
  });
});

test('опоры и постаменты стоят на земле, а не висят', () => {
  each((m, c) => {
    for (const { poly, y0, y1 } of landmarkSolids(m, c.view(m), c.ground)) {
      assert.ok(poly.length >= 3 && poly.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y)) && y1 > y0, m.key);
      const x = poly.reduce((a, p) => a + p.x, 0) / poly.length;
      const y = poly.reduce((a, p) => a + p.y, 0) / poly.length;
      assert.ok(y0 <= c.ground(x, y) + 0.05, `${m.key}: висит на ${y0 - c.ground(x, y)}`);
    }
  });
});

test('дверь свободна: на дорожке 1,2 м нет ни опор, ни украшений ниже двух метров', () => {
  each((m, c) => {
    const b = c.view(m);
    if (!b) return;
    const { list, front } = c.entries.of(b);
    const e = buildingEdges(b)[front];
    const { floor } = buildingLevels(b, c.ground);
    const solids = landmarkSolids(m, b, c.ground);
    const { pos } = landmarkParts(m, b, c.ground);
    assert.ok(list.length > 0, m.key);
    for (const door of list) {
      const half = Math.max(0.6, door.wide / 2);
      const hit = (pts) => {
        const at = pts.map((p) => atDoor(e, door, p));
        const [s, o] = [0, 1].map((k) => [Math.min(...at.map((q) => q[k])), Math.max(...at.map((q) => q[k]))]);
        return s[0] < half && s[1] > -half && o[0] < 6 && o[1] > 0.25;
      };
      assert.ok(!solids.some((q) => q.y0 < floor + 2 && q.y1 > floor - 2 && hit(q.poly)), `${m.key}: опора у двери`);
      for (let i = 0; i < pos.length; i += 9) {
        const ys = [pos[i + 1], pos[i + 4], pos[i + 7]];
        if (Math.min(...ys) > floor + 2 || Math.max(...ys) < floor - 0.1) continue;
        assert.ok(!hit([0, 3, 6].map((k) => ({ x: pos[i + k], y: pos[i + k + 2] }))), `${m.key}: украшение в дверях`);
      }
    }
  });
});

test('совпадающих треугольников нет: грани не мерцают', () => {
  each((m, c) => {
    const { pos } = landmarkParts(m, c.view(m), c.ground);
    const seen = new Set();
    for (let i = 0; i < pos.length; i += 9) {
      const key = [0, 3, 6].map((k) => pos.slice(i + k, i + k + 3).map((v) => v.toFixed(3)).join()).sort().join('|');
      assert.ok(!seen.has(key), `${m.key}: повтор ${key}`);
      seen.add(key);
    }
  });
});
