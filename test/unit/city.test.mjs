import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { CityDoc, buildingView, cityBounds, cityGround, completeBuildings, decodeTile, housePlacement, minRect, normalizeEdits, tileDistance, unpackFar, unpackHeights, wantedTiles } from '../../js/model/city.js';
import { CityEntries } from '../../js/model/cityEntries.js';
import { buildingDetails, buildingLevels, buildingShell, cityTrees } from '../../js/geometry/cityBuilding.js';
import { buildingProject } from '../../js/model/cityHouse.js';
import { pointInPolygon, polygonArea, toWorld } from '../../js/core/geometry.js';
import { normalizeProject, floorCount } from '../../js/model/project.js';
import { checkProject } from '../../js/model/validate.js';
import { importProject } from '../../js/io/exchange.js';
import { CityWorld } from '../../js/view3d/city/CityWorld.js';
import { CharacterController } from '../../js/view3d/character/CharacterController.js';

const read = (f) => JSON.parse(readFileSync(new URL(`../../cities/${f}`, import.meta.url), 'utf8'));
const cities = read('index.json').cities;
const id = cities[0].id;
const meta = read(`${id}/city.json`);
meta.heights = unpackHeights(read(`${id}/heights.json`));
// весь город для проверки слишком велик: микрорайоны Асанбая, центр, частный сектор, Кант
const SOME = ['0_5', '1_6', '0_0', '-3_2', '20_-3'];
const load = (edits) => {
  const doc = new CityDoc(meta, edits);
  for (const key of SOME) doc.addTile(key, read(`${id}/${key}.json`));
  return doc;
};
const doc = load();
const all = SOME.flatMap((k) => doc.views(k));
// геометрию проверяем на каждом десятом доме частного сектора и на всех остальных
const shown = all.filter((b, i) => b.tile !== '-3_2' || i % 10 === 0);
const ground = (x, y) => cityGround(meta, x, y);

test('карты городов: файлы на месте, здания лежат в своих квадратах, источник указан', () => {
  for (const c of cities) {
    const m = read(`${c.id}/city.json`);
    assert.equal(m.id, c.id);
    assert.match(m.source.text, /OpenStreetMap/);
    const { near, far } = unpackHeights(read(`${c.id}/heights.json`));
    for (const g of [near, far]) {
      assert.equal(g.z.length, g.nx * g.ny);
      assert.ok(g.z.every((z) => Number.isFinite(z) && z > -1000 && z < 6000));
    }
    assert.ok(m.places.length > 0);
    for (const f of ['overview.webp', 'far.bin']) assert.ok(existsSync(new URL(`../../cities/${c.id}/${f}`, import.meta.url)), f);
    for (const k of m.tiles) assert.ok(existsSync(new URL(`../../cities/${c.id}/${k}.json`, import.meta.url)), k);
  }
  assert.ok(all.length > 3000);
  assert.ok(meta.tiles.length > 1500 && meta.buildings > 400000);
  assert.equal(new Set(all.map((b) => b.id)).size, all.length, 'id повторяются');
  for (const b of all) {
    const t = doc.tiles.get(b.tile);
    assert.ok(b.x >= t.x - 1 && b.x <= t.x + t.size + 1 && b.y >= t.y - 1 && b.y <= t.y + t.size + 1, b.id);
  }
});

test('контур здания разворачивается из приращений, обход всегда один', () => {
  const square = [100, 100, 200, 0, 0, 100, -200, 0];
  const back = [100, 100, 0, 100, 200, 0, 0, -100];
  for (const p of [square, back]) {
    const [b] = decodeTile({ b: [{ i: 'a', p }] }, '-1_2', 500).buildings;
    assert.equal(b.area, 200);
    assert.deepEqual([b.x, b.y].map(Math.round), [-480, 1015]);
    const [p0, p1, p2] = b.points;
    assert.ok((p1.x - p0.x) * (p2.y - p1.y) - (p1.y - p0.y) * (p2.x - p1.x) > 0);
  }
});

test('прямоугольник вокруг повёрнутого дома: размеры, угол и заполнение', () => {
  const pts = [[-30, -6], [30, -6], [30, 6], [-30, 6]].map(([x, y]) => toWorld({ x, y }, 50, 20, 35));
  const r = minRect(pts);
  assert.ok(Math.abs(r.w - 60) < 1e-6 && Math.abs(r.d - 12) < 1e-6 && Math.abs(r.angle - 35) < 1e-6);
  assert.ok(Math.abs(r.x - 50) < 1e-6 && Math.abs(r.y - 20) < 1e-6 && Math.abs(r.fill - 1) < 1e-6);
});

test('неизвестная этажность — как у похожих соседей и помечена; известная не меняется', () => {
  const at = (id, x, floors) => ({ id, x, y: 0, area: 900, floors, height: 0, kind: '', rect: { w: 75, d: 12, fill: 1 } });
  const list = completeBuildings([at('a', 0, 9), at('b', 60, 9), at('c', 120, 5), at('x', 30, 0), at('far', 5000, 0)]);
  assert.deepEqual(list.map((b) => b.floors), [9, 9, 5, 9, 1]);
  assert.deepEqual(list.map((b) => b.floorsGuess), [false, false, false, true, true]);
  assert.equal(list[3].kind, 'apartments');
  assert.ok(all.every((b) => b.floors >= 1 && b.floors <= 40));
});

test('правки: применяются поверх карты, отменяются, чужие значения отбрасываются', () => {
  const d = load();
  const b = all.find((x) => x.floorsGuess);
  const seen = [];
  d.onChange = (ids) => seen.push(ids);
  d.edit(b.id, { floors: 12, look: 'glass' });
  assert.deepEqual([d.view(b.id).floors, d.view(b.id).look, d.view(b.id).floorsGuess], [12, 'glass', false]);
  d.edit(b.id, { floors: 12 }); // то же самое — не правка
  assert.equal(seen.length, 1);
  d.edit(b.id, { floors: null, look: null });
  assert.deepEqual(d.edits, {});
  d.undo();
  assert.equal(d.view(b.id).floors, 12);
  d.undo();
  assert.equal(d.view(b.id).floors, b.floors);
  assert.equal(d.canUndo, false);
  // отмена называет только изменённое здание: остальные записали бы поверх правок соседней вкладки
  d.edit(b.id, { floors: 3 });
  const other = all.find((x) => x.id !== b.id);
  d.edit(other.id, { floors: 4 });
  seen.length = 0;
  d.undo();
  assert.deepEqual(seen, [[other.id]]);
  const bad = normalizeEdits(JSON.parse('{"a":{"floors":500,"kind":"toString","color":"red","house":"http://x"},"__proto__":{"floors":2},"b":{"kind":"zzz"},"c d":{"floors":3}}'));
  assert.deepEqual(bad, { a: { floors: 60 } });
  assert.deepEqual(normalizeEdits([1]), {});
});

test('здания в 3D: без NaN, стены смотрят наружу, крыша — вверх, всё в габаритах дома', () => {
  const entries = new CityEntries(doc, ground);
  for (const b of shown) {
    const { low, top } = buildingLevels(b, ground);
    // крыльцо со ступенями на склоне выступает дальше балконов — ровно на свою длину
    const porch = Math.max(0, ...entries.of(b).list.flatMap((e) => e.steps.flatMap((q) => q.poly.map((p) => (p.x - e.x) * e.out.x + (p.y - e.y) * e.out.y))));
    const s = buildingShell(b, ground);
    const d = buildingDetails(b, ground, { front: entries.of(b).front });
    for (const [t, pad, over] of [[s.wall, 0.01, 0.01], [s.plain, 1.2, 4], [d, Math.max(2.5, porch + 0.01), 4]]) {
      assert.equal(t.pos.length, t.nor.length);
      assert.equal(t.pos.length, t.col.length);
      assert.equal((t.pos.length / 3) * 2, t.uv.length);
      const box = { x0: Math.min(...b.points.map((p) => p.x)), x1: Math.max(...b.points.map((p) => p.x)), y0: Math.min(...b.points.map((p) => p.y)), y1: Math.max(...b.points.map((p) => p.y)) };
      if (t === s.plain) {
        // скатная крыша — по прямоугольнику вокруг дома
        const r = b.rect;
        for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
          const c = toWorld({ x: (u * r.w) / 2, y: (v * r.d) / 2 }, r.x, r.y, r.angle);
          Object.assign(box, { x0: Math.min(box.x0, c.x), x1: Math.max(box.x1, c.x), y0: Math.min(box.y0, c.y), y1: Math.max(box.y1, c.y) });
        }
      }
      for (let i = 0; i < t.pos.length; i += 9) {
        const [ax, ay, az, bx, by, bz, cx, cy, cz] = t.pos.slice(i, i + 9);
        assert.ok([ax, ay, az, bx, by, bz, cx, cy, cz, ...t.nor.slice(i, i + 3)].every(Number.isFinite), b.id);
        for (const [x, y, z] of [[ax, ay, az], [bx, by, bz], [cx, cy, cz]]) {
          assert.ok(x > box.x0 - pad && x < box.x1 + pad && z > box.y0 - pad && z < box.y1 + pad, `${b.id} вышел за контур`);
          assert.ok(y >= low - 2 && y <= top + over, `${b.id} по высоте`);
        }
        // порядок вершин и нормаль согласны — иначе грань видно только изнутри
        const u = [bx - ax, by - ay, bz - az];
        const v = [cx - ax, cy - ay, cz - az];
        const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
        assert.ok(n[0] * t.nor[i] + n[1] * t.nor[i + 1] + n[2] * t.nor[i + 2] > -1e-6, `${b.id}: грань вывернута`);
      }
    }
    // стена с окнами: шаг по нормали от середины грани — снаружи контура
    for (let i = 0; i < s.wall.pos.length; i += 18) {
      const mx = (s.wall.pos[i] + s.wall.pos[i + 3]) / 2;
      const mz = (s.wall.pos[i + 2] + s.wall.pos[i + 5]) / 2;
      assert.equal(pointInPolygon({ x: mx + s.wall.nor[i] * 0.05, y: mz + s.wall.nor[i + 2] * 0.05 }, b.points), false, `${b.id}: стена внутрь`);
    }
  }
});

test('город лёгкий: самый плотный квадрат в простом виде — меньше особняка, подробности дома — в пределах', () => {
  const tris = (key, simple) => doc.views(key).reduce((n, b) => {
    const s = buildingShell(b, ground, { simple });
    return n + (s.wall.pos.length + s.plain.pos.length) / 9;
  }, 0);
  assert.ok(tris('-3_2', true) < 45000, `просто: ${tris('-3_2', true)}`);
  assert.ok(tris('-3_2', false) < 90000, `подробно: ${tris('-3_2', false)}`);
  for (const b of shown) {
    const n = buildingDetails(b, ground).pos.length / 9;
    assert.ok(n < 40000, `${b.id}: ${n}`);
  }
});

test('дальние здания: далеко видны все высотки, на своих местах и своей высоты', () => {
  const far = unpackFar(new Uint8Array(readFileSync(new URL(`../../cities/${id}/far.bin`, import.meta.url))), meta);
  assert.ok(far.length > 10000);
  for (const b of all.filter((x) => x.floors >= 5)) {
    const f = far.find((q) => Math.hypot(q.x - b.rect.x, q.y - b.rect.y) < 3);
    assert.ok(f, `${b.id} не виден издалека`);
  }
});

test('по городу: в дом не войти, сквозь стену — только в полёте; камера не заходит в стену', () => {
  const b = shown.filter((x) => x.floors >= 9 && x.points.length === 4 && x.look !== 'canopy').sort((p, q) => q.area - p.area)[0];
  const run = (fly) => {
    const world = new CityWorld(doc, ground, new CityEntries(doc, ground));
    const [p, q] = b.points;
    const L = Math.hypot(q.x - p.x, q.y - p.y);
    const out = { x: (q.y - p.y) / L, y: -(q.x - p.x) / L }; // наружу: обход контура по часовой стрелке в осях плана
    const at = { x: (p.x + q.x) / 2 + out.x * 3, y: (p.y + q.y) / 2 + out.y * 3 };
    assert.equal(pointInPolygon(at, b.points), false);
    assert.equal(world.focus(at.x, at.y), true);
    assert.equal(world.focus(at.x + 1, at.y), false);
    const c = new CharacterController(world);
    c.place(at.x, at.y, ground(at.x, at.y) + 1);
    assert.ok(Math.abs(c.pos.y - ground(at.x, at.y)) < 0.4, 'стоит на земле');
    if (fly) c.setFlying(true);
    for (let t = 0; t < 4; t += 1 / 60) c.update(1 / 60, { x: -out.x, y: 0, z: -out.y });
    const eye = { x: at.x, y: ground(at.x, at.y) + 1.6, z: at.y };
    assert.ok(world.clear(eye, { x: -out.x, y: 0, z: -out.y }, 20) < 3.1);
    assert.equal(world.clear({ ...eye, y: eye.y + 200 }, { x: -out.x, y: 0, z: -out.y }, 20), 20);
    assert.equal(world.clear(eye, { x: -out.x, y: 0, z: -out.y }, 5, { groundOnly: true }) > 3.1, true, 'в полёте стена камеру не держит');
    return pointInPolygon({ x: c.pos.x, y: c.pos.z }, b.points);
  };
  assert.equal(run(false), false);
  assert.equal(run(true), true);
});

test('деревья — не в домах и не на проезжей части', () => {
  for (const t of doc.tiles.values()) {
    const list = cityTrees(t);
    assert.ok(list.length > 50 && list.length <= 700, `${t.key}: ${list.length}`);
    const part = { x: t.x, y: t.y, size: t.size / 2 };
    for (const p of cityTrees(t, 200, part)) assert.ok(p.x >= part.x && p.y >= part.y && p.x <= part.x + part.size && p.y <= part.y + part.size, 'дерево чужой четверти');
    for (const p of list) {
      assert.ok(!t.buildings.some((b) => pointInPolygon(p, b.points)), 'дерево в доме');
      for (const r of t.roads) {
        for (let i = 1; i < r.points.length; i++) {
          const [a, b] = [r.points[i - 1], r.points[i]];
          const l2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2 || 1;
          const k = Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / l2));
          assert.ok(Math.hypot(a.x + (b.x - a.x) * k - p.x, a.y + (b.y - a.y) * k - p.y) > r.width / 2, 'дерево на дороге');
        }
      }
    }
  }
});

test('земля и квадраты: высота плавная, за краем не обрывается; грузится только нужное', () => {
  const b = cityBounds(meta);
  assert.deepEqual(b, { minX: -30000, minY: -12000, maxX: 30000, maxY: 20000 });
  for (let x = -2000; x < 2000; x += 10) assert.ok(Math.abs(ground(x, 33) - ground(x + 10, 33)) < 1.5);
  // край подробного рельефа и дальние горы сходятся без обрыва
  for (let x = b.minX; x < b.maxX; x += 500) assert.ok(Math.abs(ground(x, b.maxY - 1) - ground(x, b.maxY + 1)) < 25, `уступ у ${x}`);
  assert.ok(ground(0, 10000) > ground(0, 0) + 50, 'к горам, на юг, земля выше');
  assert.ok(ground(0, 35000) > 1500, 'горы на юге');
  assert.ok(Number.isFinite(ground(-500000, 0)));
  assert.deepEqual(wantedTiles(meta, 400, 400, 50), ['0_0']);
  assert.equal(wantedTiles(meta, 0, 0, 10).length, 4);
  assert.deepEqual(wantedTiles(meta, 90000, 0, 100), []);
  assert.equal(tileDistance(meta, '0_0', 500, 500), 0);
  assert.equal(tileDistance(meta, '0_0', 1300, 500), 300);
});

test('проект из здания: стены по контуру, этажи и окна; встаёт обратно на своё место', () => {
  const b = all.filter((x) => x.floors === 9 && x.points.length === 4).sort((p, q) => q.area - p.area)[0];
  const p = normalizeProject(buildingProject(b, { lat: meta.lat, lon: meta.lon }));
  // первый этаж и типовой, повторённый восемь раз
  assert.deepEqual(p.levels.map((l) => l.repeat || 1), [1, 8]);
  assert.equal(floorCount(p), 9);
  assert.equal(p.walls.length, 2 * b.points.length);
  assert.equal(p.openings.filter((o) => o.kind === 'door').length, 1);
  assert.ok(p.openings.length > 2 * 10);
  assert.ok(p.roofs.length >= 1);
  assert.ok(Math.abs(polygonArea(p.rooms[0].points) - b.area) < b.area * 0.08);
  for (const o of p.openings) {
    const w = p.walls.find((x) => x.id === o.wallId);
    const L = Math.hypot(w.x2 - w.x1, w.y2 - w.y1);
    assert.ok(o.t - o.width / 2 > 0.1 && o.t + o.width / 2 < L - 0.1);
  }
  const at = housePlacement(b, p);
  for (const w of p.walls.slice(0, b.points.length)) {
    const q = toWorld({ x: w.x1, y: w.y1 }, at.x, at.y, at.angle);
    assert.ok(b.points.some((c) => Math.hypot(c.x - q.x, c.y - q.y) < 0.45), 'угол дома не на месте');
  }
  assert.deepEqual(checkProject(p).filter((i) => i.level === 'error'), []);
});

test('готовый дом встаёт серединой в середину контура, поворот на 90° его не сдвигает', () => {
  const file = readFileSync(new URL('../../houses/klassicheskij-osobnyak-16x16.houseplan-ai.json', import.meta.url), 'utf8');
  const { project } = importProject(file);
  const xs = project.walls.flatMap((w) => [w.x1, w.x2]);
  const ys = project.walls.flatMap((w) => [w.y1, w.y2]);
  const mid = { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
  for (const turn of [0, 90, 270]) {
    const b = buildingView(all[0], { house: 'library:x', turn });
    const at = housePlacement(b, project);
    const c = toWorld(mid, at.x, at.y, at.angle);
    assert.ok(Math.hypot(c.x - b.rect.x, c.y - b.rect.y) < 1e-6);
  }
});
