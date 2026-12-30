import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { CityDoc, decodeTile } from '../../js/model/city.js';
import { OVERPASS, bridgeSteps, cutRoads, deckField, deepAt, heightAt, isOpen, makeBridge, overpassShape, ownBridge, piers, rim } from '../../js/geometry/cityBridges.js';
import { cityRoads } from '../../js/geometry/cityRoads.js';
import { StreetPath } from '../../js/geometry/streetSpace.js';
import { trafficNet } from '../../js/geometry/cityTraffic.js';

const run = (job) => {
  let step = job.next();
  while (!step.done) step = job.next();
  return step.value;
};
const dir = (id) => new URL(`../../cities/${id}/`, import.meta.url);
const tiles = ['bishkek', 'karakol'].flatMap((id) =>
  readdirSync(dir(id))
    .filter((f) => /^-?\d+_-?\d+\.json$/.test(f))
    .map((f) => ({ id, key: f.slice(0, -5), raw: JSON.parse(readFileSync(new URL(f, dir(id)), 'utf8')) }))
    .filter((t) => t.raw.v),
).map(({ id, key, raw }) => ({ id, ...decodeTile(raw, key, 1000) }));
const slopes = (z) => z.slice(1).map(([s, h], i) => Math.abs(h - z[i][1]) / (s - z[i][0]));
const META = { id: 'town', name: 'Г', tile: 1000, box: [0, 0, 1, 1], tiles: ['0_0'], places: [], heights: null };

/** Пустой городок: улица с севера на юг и дом. */
function town() {
  const doc = new CityDoc(META);
  doc.addTile('0_0', { b: [], r: [{ c: 'primary', w: 11, n: 'Нижняя', p: [5000, 0, 0, 10000] }], a: [], t: [] });
  return doc;
}
const over = { id: 'r1', cls: 'tertiary', width: 10, name: 'Верхняя', points: [{ x: 300, y: 500 }, { x: 700, y: 500 }], lift: 6.5 };

test('мосты карты: высота без разрывов, уклоны посильные, на границе квадратов одинаковая', () => {
  const seen = new Map();
  for (const t of tiles) {
    for (const b of t.bridges) {
      const who = `${t.id} ${b.id} ${b.name}`;
      assert.ok(b.z.flat().every(Number.isFinite), who);
      assert.ok(b.z.every(([s], i) => !i || s > b.z[i - 1][0]), `${who}: узлы высоты по порядку`);
      assert.ok(Math.max(...slopes(b.z)) < (b.kind === 'foot' ? 0.85 : 0.17), `${who}: уклон ${Math.max(...slopes(b.z))}`);
      assert.ok(b.top > 0.1 && b.top < 12, who);
      const key = `${t.id}/${b.id}`;
      const was = seen.get(key);
      if (!was) seen.set(key, b);
      else {
        b.z.forEach(([, h], i) => assert.ok(Math.abs(h - was.z[i][1]) < 1e-6, `${who}: тот же профиль`));
        b.points.forEach((p, i) => assert.ok(Math.hypot(p.x - was.points[i].x, p.y - was.points[i].y) < 0.01, `${who}: та же ось`));
      }
    }
  }
  assert.ok(seen.size > 300, `мостов: ${seen.size}`);
  // где сходятся два моста, высота общая
  const ends = new Map();
  for (const [key, b] of seen)
    for (const [p, h] of [[b.points[0], b.z[0][1]], [b.points.at(-1), b.z.at(-1)[1]]]) {
      const at = `${key.split('/')[0]}:${b.kind === 'rail'}:${Math.round(p.x * 5)}:${Math.round(p.y * 5)}`;
      if (ends.has(at)) assert.ok(Math.abs(ends.get(at) - h) < 0.06, `${key}: уступ ${h} и ${ends.get(at)}`);
      ends.set(at, h);
    }
});

test('под мостом: просвет над дорогой и рельсами, опоры не на проезжей части', () => {
  let [crossed, stood] = [0, 0];
  for (const t of tiles) {
    const low = t.roads.map((r) => ({ r, path: new StreetPath(r.points) })).filter((q) => q.path.pts.length > 1);
    for (const b of t.bridges) {
      for (const { r, path } of low) {
        if (['footway', 'path', 'steps', 'cycleway', 'pedestrian', 'track'].includes(r.cls)) continue;
        const { b: q } = path;
        if (q.x0 > b.bb.maxX || q.x1 < b.bb.minX || q.y0 > b.bb.maxY || q.y1 < b.bb.minY) continue;
        for (let s = 0; s <= path.L; s += 0.5) {
          const p = path.at(s);
          const n = b.path.near(p);
          if (n.d > 0.3 || n.s < 1 || n.s > b.path.L - 1 || Math.abs(n.ux * p.ux + n.uy * p.uy) > 0.9) continue;
          const h = heightAt(b.z, n.s);
          if (h < 2.4) continue; // невысокий подъём улица обходит сбоку
          crossed++;
          assert.ok(h - deepAt(b, h) > (r.cls === 'rail' ? 5.9 : 4.2), `${t.id} ${b.id} над «${r.name || r.cls}»: ${(h - deepAt(b, h)).toFixed(1)} м`);
          assert.ok(isOpen(b, n.s), `${t.id} ${b.id}: над дорогой пролёт, а не насыпь`);
        }
      }
      for (const s of piers(b)) {
        if (b.top < 1.45) continue;
        for (const o of [-b.side + 1.3, 0, b.side - 1.3]) {
          const c = rim(b.path, s, o);
          stood++;
          for (const { r, path } of low) {
            if (b.kind === 'foot' || ['footway', 'path', 'steps', 'cycleway', 'pedestrian', 'track'].includes(r.cls) || path.beyond(c, 10)) continue;
            const n = path.near(c);
            if (n.s < 0.5 || n.s > path.L - 0.5) continue;
            assert.ok(n.d > r.width / 2, `${t.id} ${b.id}: опора на «${r.name || r.cls}»`);
          }
        }
      }
    }
  }
  assert.ok(crossed > 100 && stood > 100, `${crossed} пересечений, ${stood} опор`);
});

test('с земли поднятое срезано, а конец среза — не тупик', () => {
  const road = { cls: 'primary', width: 11, name: '', points: [{ x: 0, y: 0 }, { x: 300, y: 0 }] };
  const side = { cls: 'primary', width: 11, name: '', points: [{ x: 150, y: -50 }, { x: 150, y: 50 }] };
  const path = new StreetPath([{ x: 100, y: 0.2 }, { x: 200, y: 0.2 }]);
  const left = cutRoads([road, side], [{ cls: 'primary', path }]);
  assert.equal(left.length, 3);
  assert.deepEqual(left[0].open, [false, true]);
  assert.deepEqual(left[1].open, [true, false]);
  assert.ok(Math.abs(left[0].points.at(-1).x - 100) < 0.01 && Math.abs(left[1].points[0].x - 200) < 0.01);
  assert.equal(left[2], side, 'дорога поперёк — целая');
  for (const t of tiles)
    for (const b of t.bridges)
      for (const r of t.roads) if (r.cls === b.cls && r.width === b.width && new StreetPath(r.points).L > 4) assert.equal(cutRoads([r], [{ cls: b.cls, path: b.path }]).length, 1, `${t.key} ${b.id}`);
});

test('ровное начало моста остаётся улицей', () => {
  const b = makeBridge({ id: 'a', cls: 'primary', width: 11, points: [{ x: 0, y: 0 }, { x: 200, y: 0 }], z: [[0, 0], [20, 0], [100, 6], [180, 0], [200, 0]], under: [[90, 110]] });
  assert.ok(Math.abs(b.path.L - 160) < 1e-6 && Math.abs(b.points[0].x - 20) < 1e-6);
  assert.equal(heightAt(b.z, 80), 6);
  assert.ok(isOpen(b, 80) && !isOpen(b, 5));
  assert.equal(makeBridge({ id: 'b', cls: 'primary', width: 11, points: [{ x: 0, y: 0 }, { x: 20, y: 0 }], z: [[0, 0], [20, 0]] }), null);
});

test('постройка: ни одного NaN, полотно и плита сходятся, перила по краям', () => {
  const picked = [...tiles.find((t) => t.id === 'bishkek' && t.key === '5_0').bridges, ...tiles.find((t) => t.id === 'bishkek' && t.key === '0_1').bridges].filter((b) => b.top > 2);
  assert.ok(picked.length > 5);
  const ground = (x, y) => (x + y) * 0.002;
  let rails = 0;
  for (const b of picked) {
    const mates = picked.filter((q) => q.level === b.level && q.kind !== 'rail');
    const part = { x: b.bb.minX - 5, y: b.bb.minY - 5, size: Math.max(b.bb.maxX - b.bb.minX, b.bb.maxY - b.bb.minY) + 10 };
    const field = deckField(b.kind === 'rail' ? [b] : mates);
    const made = run(bridgeSteps(b, mates, field, ground, part));
    for (const list of [made.base.pos, made.base.nor, made.base.col, made.lamp.pos]) assert.ok(list.every(Number.isFinite), b.id);
    for (const s of made.solids) assert.ok(s.y1 > s.y0 && s.poly.every((p) => Number.isFinite(p.x + p.y)), b.id);
    rails += made.solids.filter((s) => s.kind === 'rail').length;
    // на оси высота слоя — высота этого моста
    const m = b.path.at(b.path.L / 2);
    assert.ok(Math.abs(field(m.x, m.y) - heightAt(b.z, b.path.L / 2)) < 0.35, `${b.id}: ${field(m.x, m.y)}`);
  }
  assert.ok(rails > 50);
});

test('своя эстакада: поднимается плавно, концы — на земле, улица под ней целая', () => {
  const doc = town();
  assert.ok(doc.changePlan((p) => p.roads.push(structuredClone(over))));
  const t = doc.tiles.get('0_0');
  assert.equal(t.bridges.length, 1);
  const [b] = t.bridges;
  assert.ok(Math.abs(b.top - 6.5) < 1e-6);
  assert.ok(b.z[0][1] === 0 && b.z.at(-1)[1] === 0 && Math.max(...slopes(b.z)) < 0.12);
  const mid = b.path.near({ x: 500, y: 500 }).s;
  assert.ok(isOpen(b, mid) && heightAt(b.z, mid) - deepAt(b, 6.5) > 5);
  for (const s of piers(b)) assert.ok(Math.abs(b.path.at(s).x - 500) > 5.5 + 0.5, 'опора не на улице');
  const own = t.roads.filter((r) => r.own);
  assert.equal(own.length, 2, 'два ровных конца');
  assert.ok(own.every((r) => new StreetPath(r.points).L <= 8.01));
  // на земле нижняя улица без перекрёстка
  const plan = cityRoads(doc, t, { x: 400, y: 400, size: 200 }, () => 0);
  assert.equal(plan.net.nodes.length, 0);
  assert.ok(plan.liftAt(500, 500) > 0 && plan.liftAt(470, 500) === 0);
  // машины знают мост и попадают на него с улицы
  const net = trafficNet([t]);
  const way = net.ways.find((w) => w.bridge);
  assert.ok([...net.nodes.values()].some((list) => list.some((n) => n.way === way) && list.some((n) => n.way !== way)));
  doc.undo();
  assert.equal(t.bridges.length, 0);
  assert.equal(t.roads.length, 1);
});

test('своя эстакада: удаление, короткая — ниже, проверка чужих данных', () => {
  const doc = town();
  doc.changePlan((p) => p.roads.push(structuredClone(over)));
  doc.changePlan((p) => (p.roads = p.roads.filter((r) => r.id !== 'r1')));
  assert.equal(doc.tiles.get('0_0').bridges.length, 0);
  const lift = (v) => new CityDoc(META, {}, { roads: [{ ...over, lift: v }] }).plan.roads[0].lift;
  assert.equal(lift(6), 6);
  assert.equal(lift(500), OVERPASS.max);
  assert.equal(lift(-3), OVERPASS.min);
  for (const bad of ['7', null, NaN, {}, undefined]) assert.equal(lift(bad), undefined, String(bad));
  const at = (L, h, cls) => overpassShape(L, h, cls).height;
  assert.equal(at(400, 6.5, 'primary'), 6.5);
  assert.ok(at(60, 6.5, 'primary') < 3 && at(60, 6.5, 'primary') > 1);
  assert.ok(at(60, 4.8, 'footway') === 4.8, 'лестнице хватает места');
  assert.equal(ownBridge({ ...over, points: [{ x: 0, y: 0 }, { x: 12, y: 0 }] }, 10), null, 'негде подняться — обычная улица');
  // концы ломаной и слипшиеся точки не дают NaN
  const v = ownBridge({ ...over, points: [{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 150, y: 1 }, { x: 150, y: 200 }, { x: 10, y: 210 }] }, 10);
  assert.ok(v.bridge.z.flat().every(Number.isFinite));
});
