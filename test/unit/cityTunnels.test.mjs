import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { CityDoc, decodeTile } from '../../js/model/city.js';
import { ROOF, TUNNEL, inPits, isCovered, layersOf, makeTunnel, ownTunnel, splitByPits, tunnelLayer, tunnelPits, tunnelShape, tunnelSteps } from '../../js/geometry/cityTunnels.js';
import { heightAt, ownBridge, rim } from '../../js/geometry/cityBridges.js';
import { cityRoads, tileStreetsSteps } from '../../js/geometry/cityRoads.js';
import { cityStreets } from '../../js/geometry/cityStreets.js';
import { CityEntries } from '../../js/model/cityEntries.js';
import { buildingShell } from '../../js/geometry/cityBuilding.js';
import { trafficNet } from '../../js/geometry/cityTraffic.js';
import { pointInPolygon, polygonArea } from '../../js/core/geometry.js';

const run = (job) => {
  let step = job.next();
  while (!step.done) step = job.next();
  return step.value;
};
const dir = new URL('../../cities/bishkek/', import.meta.url);
const read = (key) => JSON.parse(readFileSync(new URL(`${key}.json`, dir), 'utf8'));
const tiles = readdirSync(dir)
  .filter((f) => /^-?\d+_-?\d+\.json$/.test(f))
  .map((f) => ({ key: f.slice(0, -5), raw: read(f.slice(0, -5)) }))
  .filter((t) => t.raw.d)
  .map(({ key, raw }) => ({ raw, ...decodeTile(raw, key, 1000) }));
const META = { id: 'town', name: 'Г', tile: 1000, box: [0, 0, 2, 1], tiles: ['0_0', '1_0'], places: [], heights: null };
const street = (x) => ({ b: [], r: [{ c: 'primary', w: 11, n: 'Верхняя', p: [x, 0, 0, 10000] }], a: [], t: [] });
function town() {
  const doc = new CityDoc(META);
  doc.addTile('0_0', street(5000));
  return doc;
}
const low = { id: 'r1', cls: 'tertiary', width: 10, name: 'Нижняя', points: [{ x: 300, y: 500 }, { x: 700, y: 500 }], deep: 6 };

test('тоннели карты: глубина без разрывов, спуски посильные, в соседних квадратах одно и то же', () => {
  const seen = new Map();
  for (const t of tiles)
    for (const b of t.tunnels) {
      const who = `${b.id} ${b.name}`;
      assert.ok(b.z.flat().every(Number.isFinite) && b.z.every(([s, h], i) => h >= -1e-6 && h < 9 && (!i || s > b.z[i - 1][0])), who);
      const steep = Math.max(...b.z.slice(1).map(([s, h], i) => Math.abs(h - b.z[i][1]) / (s - b.z[i][0])));
      assert.ok(steep < (b.kind === 'foot' ? 0.7 : 0.19), `${who}: уклон ${steep}`);
      for (const [p, q] of b.cover) for (let s = p + 0.6; s < q - 0.6; s += 1) assert.ok(heightAt(b.z, s) - ROOF[b.kind] > (b.kind === 'foot' ? 1.95 : 2.6), `${who}: потолок ${heightAt(b.z, s)} м на ${s}`);
      const was = seen.get(b.id);
      if (was) assert.ok(was.z.length === b.z.length && b.z.every(([, h], i) => Math.abs(h - was.z[i][1]) < 1e-6) && b.points.every((p, i) => Math.hypot(p.x - was.points[i].x, p.y - was.points[i].y) < 0.01), `${who}: тот же профиль`);
      seen.set(b.id, b);
    }
  assert.ok([...seen.values()].filter((b) => b.kind === 'road' && b.cover.length).length >= 15);
  assert.ok([...seen.values()].filter((b) => b.kind === 'foot').length > 80);
  const ends = new Map();
  for (const b of seen.values())
    for (const [p, h] of [[b.points[0], b.z[0][1]], [b.points.at(-1), b.z.at(-1)[1]]]) {
      const at = `${Math.round(p.x * 5)}:${Math.round(p.y * 5)}`;
      if (ends.has(at)) assert.ok(Math.abs(ends.get(at) - h) < 0.06, `${b.id}: уступ ${h} и ${ends.get(at)}`);
      ends.set(at, h);
    }
});

test('Манаса: под рельсами — перекрытие, рельсы целы, навес над съездом не стоит в выемке', () => {
  const t = tiles.find((v) => v.key === '-4_0');
  const b = t.tunnels.find((v) => v.name.startsWith('Манас'));
  assert.ok(b.top > 5 && b.cover.length === 2, `${b.top} ${b.cover}`);
  const s = b.path.near({ x: -3332, y: 985 }).s;
  assert.ok(isCovered(b, s));
  assert.ok(t.roads.filter((r) => /Lugov/.test(r.name)).length > 0, 'рельсы на месте');
  assert.ok(!t.roads.some((r) => r.name === b.name && r.points.some((p) => Math.hypot(p.x - b.path.at(s).x, p.y - b.path.at(s).y) < 60)), 'на земле этой улицы нет');
  const roof = tiles.flatMap((v) => v.buildings).find((v) => v.id === '344650781f60');
  assert.equal(roof.kind, 'roof');
});

test('вырез: земля режется без потерь, под перекрытием цела', () => {
  const b = makeTunnel({ id: 't', cls: 'tertiary', width: 10, points: [{ x: 10, y: 50 }, { x: 60, y: 52 }, { x: 110, y: 70 }], z: [[0, 0], [30, 6], [75, 6], [104, 0]], cover: [[30, 75]] });
  const pits = tunnelPits([b]);
  let [out, holes] = [0, 0];
  for (let x = 0; x < 125; x += 25)
    for (let y = 0; y < 125; y += 25)
      for (const tri of [[{ x, y }, { x: x + 25, y }, { x, y: y + 25 }], [{ x: x + 25, y }, { x: x + 25, y: y + 25 }, { x, y: y + 25 }]]) {
        const cut = splitByPits(tri, pits);
        out += cut.out.reduce((n, p) => n + polygonArea(p), 0);
        holes += cut.holes.reduce((n, p) => n + polygonArea(p), 0);
      }
  assert.ok(Math.abs(out + holes - 125 * 125) < 0.5, `${out + holes}`);
  assert.ok(Math.abs(holes - (b.path.L - 45) * (b.side + 0.15) * 2) < 25, `вырезано ${holes}`);
  for (let s = 1; s < b.path.L - 1; s += 1.5) assert.equal(inPits(pits, b.path.at(s)), !isCovered(b, s), `на ${s} м`);
});

test('постройка: ни одного NaN, стенки внутри не перегораживают проезд и стыки', () => {
  for (const key of ['0_0', '-4_0', '9_3']) {
    const t = tiles.find((v) => v.key === key);
    if (!t) continue;
    for (const list of layersOf(t.tunnels).values()) {
      const l = tunnelLayer(list);
      const solids = [];
      for (const b of list) {
        const made = run(tunnelSteps(b, l, l.field, () => 100, { x: b.bb.minX - 9, y: b.bb.minY - 9, size: 2000 }));
        for (const v of [made.base, made.inner]) assert.ok(v.pos.every(Number.isFinite) && v.pos.length % 9 === 0, b.id);
        solids.push(...made.solids);
      }
      for (const b of list)
        for (let s = 0.3; s < b.path.L - 0.3; s += 0.7) {
          const y = 100 - heightAt(b.z, s) + 1;
          const p = b.path.at(s);
          const hit = solids.find((v) => y > v.y0 && y < v.y1 && pointInPolygon(p, v.poly));
          assert.ok(!hit, `${key} ${b.id} ${b.cls}: стенка поперёк на ${s.toFixed(1)} м (${p.x.toFixed(1)}, ${p.y.toFixed(1)})`);
        }
    }
  }
});

test('над выемкой нет ни асфальта, ни деревьев, ни столбов; своя улица внизу — есть', () => {
  const doc = town();
  doc.changePlan((p) => p.roads.push(low));
  const tile = doc.tiles.get('0_0');
  assert.equal(tile.tunnels.length, 1);
  assert.ok(tile.pits.length > 4);
  const b = tile.tunnels[0];
  const plan = cityRoads(doc, tile, { x: 250, y: 250, size: 500 }, () => 0, {});
  for (let s = 6; s < b.path.L - 6; s += 2)
    for (const o of [-4, 0, 4]) {
      const p = rim(b.path, s, o);
      if (inPits(tile.pits, p)) assert.equal(plan.liftAt(p.x, p.y), 0, `асфальт над выемкой: ${p.x}`);
    }
  assert.ok(plan.liftAt(500, 500) > 0, 'верхняя улица цела');
  const [t0] = [tiles.find((v) => v.key === '0_0')];
  const city = new CityDoc({ ...META, tiles: ['0_0'] });
  const real = city.addTile('0_0', t0.raw);
  assert.ok(real.pits.length > 5);
  assert.ok(!real.trees.some((p) => inPits(real.pits, p)));
  const { items } = cityStreets(city, real, { x: 500, y: 0, size: 500 }, new CityEntries(city, () => 0), () => 0);
  assert.ok(items.length > 50);
  assert.deepEqual(items.filter((it) => inPits(real.pits, it)).map((it) => it.kind), []);
});

test('столб навеса над выемкой встаёт у её края, а не висит в ней', () => {
  const b = { id: 'n', look: 'canopy', kind: 'roof', color: '#aa8866', floors: 1, height: 5.5, points: [{ x: 0, y: 0 }, { x: 20, y: 0 }, { x: 20, y: 8 }, { x: 0, y: 8 }], rect: { x: 10, y: 4, w: 20, d: 8, angle: 0 } };
  const pit = (x, y) => y > 5;
  const posts = (opts) => {
    const { pos } = buildingShell(b, () => 0, opts).plain;
    const out = [];
    for (let i = 0; i < pos.length; i += 3) if (pos[i + 1] < 1) out.push([pos[i], pos[i + 2]]);
    return out;
  };
  assert.ok(posts({}).some(([x, y]) => pit(x, y)));
  assert.ok(posts({ pit }).length > 0 && !posts({ pit }).some(([x, y]) => pit(x, y - 0.2)));
});

test('свой тоннель: спускается плавно, концы на земле; короткий — мельче; отмена возвращает всё', () => {
  const doc = town();
  doc.changePlan((p) => p.roads.push(low));
  const { tunnel: b, stubs } = ownTunnel(low, 10);
  assert.ok(Math.abs(b.top - 6) < 1e-6 && b.z[0][1] === 0 && b.z.at(-1)[1] === 0);
  assert.equal(stubs.length, 2);
  assert.ok(isCovered(b, 200) && !isCovered(b, 20));
  assert.ok(doc.tiles.get('0_0').roads.some((r) => r.name === 'Верхняя'));
  assert.ok(trafficNet([doc.tiles.get('0_0')]).ways.some((w) => w.bridge?.sunk), 'машины едут и внизу');
  assert.ok(tunnelShape(60, 6, 'tertiary').depth < 6);
  assert.equal(ownTunnel({ ...low, points: [{ x: 0, y: 0 }, { x: 15, y: 0 }] }, 10), null);
  doc.undo();
  const tile = doc.tiles.get('0_0');
  assert.deepEqual([tile.tunnels.length, tile.pits.length, tile.roads.length], [0, 0, 1]);
});

test('чужие данные: глубина в пределах, мост и тоннель сразу не бывают, старая карта без тоннелей открывается', () => {
  const doc = town();
  doc.changePlan((p) => p.roads.push({ ...low, id: 'a', deep: 99 }, { ...low, id: 'b', deep: 'x' }, { ...low, id: 'c', deep: 5, lift: 6 }, { ...low, id: 'd', deep: undefined }));
  const [a, b, c, d] = doc.plan.roads;
  assert.equal(a.deep, TUNNEL.max);
  assert.ok(!('deep' in b) && !('deep' in c) && c.lift === 6 && !('deep' in d));
  assert.deepEqual(decodeTile(street(5000), '0_0', 1000).tunnels, []);
});

test('своё здание над перекрытием остаётся, над выемкой — нет', () => {
  const doc = town();
  doc.addTile('0_0', { b: [
    { i: 'mid', f: 2, k: 'house', p: [4000, 4900, 200, 0, 0, 200, -200, 0] },
    { i: 'ramp', f: 2, k: 'house', p: [3300, 4900, 200, 0, 0, 200, -200, 0] },
  ], r: [], a: [], t: [] });
  assert.equal(doc.tiles.get('0_0').buildings.length, 2);
  doc.changePlan((p) => p.roads.push(low));
  assert.deepEqual(doc.tiles.get('0_0').buildings.map((b) => b.id), ['mid']);
});

test('своя эстакада на границе квадратов: пролёты одинаковые, в каком порядке ни загружай', () => {
  const over = { id: 'o', cls: 'tertiary', width: 10, name: 'Мост', points: [{ x: 850, y: 500 }, { x: 1150, y: 500 }], lift: 6.5 };
  const unders = [['0_0', '1_0'], ['1_0', '0_0']].map((order) => {
    const doc = new CityDoc(META);
    doc.changePlan((p) => p.roads.push(over));
    for (const key of order) doc.addTile(key, street(key === '0_0' ? 9500 : 600));
    const [a, b] = ['0_0', '1_0'].map((k) => doc.tiles.get(k).bridges[0].under);
    assert.equal(a.length, 2);
    assert.deepEqual(a, b);
    return a;
  });
  assert.deepEqual(unders[0], unders[1]);
  assert.ok(ownBridge(over, 10, []).bridge.under.length === 0);
});

test('объездная: машины едут, половины — в одну сторону, по ходу', () => {
  const line = (y, back) => ({ cls: 'motorway', width: 10, name: 'Объездная', points: back ? [{ x: 900, y }, { x: 100, y }] : [{ x: 100, y }, { x: 900, y }] });
  const net = (roads) => trafficNet([{ key: '0_0', x: 0, y: 0, size: 1000, roads, bridges: [] }]).ways;
  // y — на юг: едем на восток, встречные — слева, то есть севернее
  assert.deepEqual(net([line(520), line(500, true)]).map((w) => w.only), [1, 1]);
  assert.deepEqual(net([line(520)]).map((w) => w.only), [0]);
});

test('внизу нет зебр и стоп-линий, а на улицах сверху они остались', () => {
  let zebras = 0;
  for (const t of tiles)
    for (const tunnels of layersOf(t.tunnels).values()) {
      const tile = { ...t, areas: [], objects: [], pits: [], roads: tunnelLayer(tunnels).roads };
      const plan = (opts) => run(tileStreetsSteps({ tiles: new Map(), views: () => [] }, tile, opts)).net.roads;
      zebras += plan({}).reduce((n, r) => n + (r.zebras?.length || 0), 0);
      for (const r of plan({ walk: false })) {
        assert.equal(r.zebras.length, 0);
        assert.ok(r.runs.every((v) => v.stopA === undefined && v.stopB === undefined));
      }
    }
  assert.ok(zebras > 0, 'проверка не пустая: без запрета зебры были бы');
});
