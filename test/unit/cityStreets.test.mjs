import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { CityDoc, cityGround, unpackHeights } from '../../js/model/city.js';
import { emptyPlan } from '../../js/model/cityPlan.js';
import { CityEntries } from '../../js/model/cityEntries.js';
import { STREET_ITEMS, cityStreets, isCar, itemSolids, panelSolid } from '../../js/geometry/cityStreets.js';
import { FENCE_H, WICKET, panelPoly } from '../../js/geometry/cityFences.js';
import { LIFT } from '../../js/geometry/cityRoads.js';
import { arykTris, fenceTris, itemGlow, itemTris, meshGround, paintTris, poolTris, wireTris } from '../../js/geometry/cityStreetModels.js';
import { ARYK } from '../../js/geometry/cityStreetProps.js';
import { StreetPath, shapeGap } from '../../js/geometry/streetSpace.js';
import { bboxOf, pointInPolygon, polygonsOverlap, rectCorners } from '../../js/core/geometry.js';
import { CityStreets } from '../../js/view3d/city/CityStreets.js';
import { CityWorld } from '../../js/view3d/city/CityWorld.js';

const read = (f) => JSON.parse(readFileSync(new URL(`../../cities/bishkek/${f}.json`, import.meta.url), 'utf8'));
const meta = read('city');
meta.heights = unpackHeights(read('heights'));
const ground = (x, y) => cityGround(meta, x, y);
const LOCAL = new Set(['residential', 'living_street', 'unclassified']);
const CAR_PARK = 2.6; // м: на жилой улице машина стоит на асфальте у бордюра и занимает столько
const WALKS = new Set(['footway', 'path', 'cycleway', 'steps', 'pedestrian', 'track']);

/** Остановки, светофоры и переходы у больших улиц: на карте они могут быть не везде. */
function withObjects(tile) {
  tile.objects = [];
  for (const r of tile.roads.filter((q) => ['primary', 'secondary', 'tertiary'].includes(q.cls) && q.points.length > 1)) {
    const [a, b] = [r.points[0], r.points[r.points.length >> 1]];
    tile.objects.push({ kind: 'cross', ...a, name: '' }, { kind: 'light', ...a, name: '' }, { kind: 'stop', x: b.x + 4, y: b.y + 4, name: 'Остановка' }, { kind: 'bench', x: b.x + 9, y: b.y - 9 });
  }
  tile.objects.push({ kind: 'fountain', x: tile.x + 250, y: tile.y + 250 }, { kind: 'lamp', x: tile.x + 210, y: tile.y + 250 });
}
const load = (keys, edits, plan) => {
  const doc = new CityDoc(meta, edits, plan);
  for (const k of keys) withObjects(doc.addTile(k, read(k)));
  return doc;
};
const quarters = (t) => [0, 1, 2, 3].map((i) => ({ x: t.x + (i % 2) * 500, y: t.y + (i >> 1) * 500, size: 500, tile: t }));
const footprint = (it) => rectCorners(it.x, it.y, STREET_ITEMS[it.kind].w, STREET_ITEMS[it.kind].d, it.angle);

const KEYS = ['0_0', '1_6', '2_0', '5_3']; // центр, Асанбай, Восток-5, частный сектор
const doc = load(KEYS);
const entries = new CityEntries(doc, ground);
const parts = KEYS.flatMap((k) => quarters(doc.tiles.get(k)));
for (const q of parts.slice(4, 8)) cityStreets(doc, q.tile, q, entries, ground); // прогрев
entries.reset();
const started = performance.now();
const plans = parts.map((q) => ({ q, ...cityStreets(doc, q.tile, q, entries, ground) }));
const spent = (performance.now() - started) / plans.length;
const near = (list, p, r) => list.filter((b) => Math.hypot(b.rect.x - p.x, b.rect.y - p.y) < r + Math.hypot(b.rect.w, b.rect.d) / 2);

test('обстановка улиц: в центре, микрорайоне и частном секторе стоит то, что там бывает', () => {
  const count = (keys, kind) => plans.filter((p) => keys.includes(p.q.tile.key)).reduce((n, p) => n + p.items.filter((i) => i.kind === kind).length, 0);
  for (const kind of ['stop', 'light', 'lamp', 'car', 'bench']) assert.ok(count(['0_0'], kind) > 10, `центр: ${kind} ${count(['0_0'], kind)}`);
  for (const kind of ['car', 'bench', 'swing', 'slide', 'sandbox']) assert.ok(count(['1_6'], kind) > 20, `Асанбай: ${kind}`);
  assert.ok(count(['2_0'], 'goal') + count(['2_0'], 'hoop') > 5);
  assert.ok(plans.filter((p) => p.q.tile.key === '0_0').reduce((n, p) => n + p.zebras.length, 0) > 10);
  const village = plans.filter((p) => p.q.tile.key === '5_3');
  assert.ok(village.reduce((n, p) => n + p.panels.length, 0) > 800 && village.reduce((n, p) => n + p.gates.length, 0) > 200);
  assert.equal(count(['5_3'], 'swing'), 0);
  for (const kind of ['kiosk', 'citylight', 'hydrant', 'bin', 'bollard', 'planter', 'rack', 'dumpster', 'suv']) assert.ok(count(['0_0'], kind) > 4, `центр: ${kind} ${count(['0_0'], kind)}`);
  // знаки — там, где на карте нет светофоров: смотрим квадрат без добавленных
  const raw = new CityDoc(meta);
  const q = quarters(raw.addTile('1_6', read('1_6')))[0];
  const signs = cityStreets(raw, q.tile, q, new CityEntries(raw, ground), ground).items.filter((i) => ['signMain', 'signYield'].includes(i.kind));
  assert.ok(signs.length > 3, `знаков ${signs.length}`);
  for (const kind of ['lampBall', 'flowerbed', 'hedge']) assert.ok(count(['0_0', '1_6'], kind) > 20, kind);
  assert.ok(count(['2_0'], 'lampTwin') > 10 && count(['2_0'], 'hedge') > 200, 'разделительная полоса');
  assert.ok(village.reduce((n, p) => n + p.wires.length, 0) > 100 && village.reduce((n, p) => n + p.aryks.length, 0) > 500, 'провода и арыки');
  assert.equal(count(['5_3'], 'kiosk') + count(['5_3'], 'dumpster'), 0);
  // обычно 25 мс; предел с большим запасом — на случай занятой машины
  assert.ok(spent < 2000, `${spent.toFixed(0)} мс на кусок`);
});

test('предметы — не в зданиях, не на проезжей части и не друг в друге', () => {
  for (const { q, items, panels, gates, aryks } of plans) {
    const all = doc.views(q.tile.key);
    const roads = q.tile.roads.filter((r) => !WALKS.has(r.cls)).map((r) => ({ r, path: new StreetPath(r.points) }));
    const shapes = [...items.map((it) => ({ it, poly: footprint(it) })), ...panels.map((p) => ({ it: { kind: 'fence' }, poly: panelPoly(p) })), ...aryks.map((p) => ({ it: { kind: 'aryk' }, poly: panelPoly(p, ARYK / 2) }))];
    shapes.forEach((s) => (s.bb = bboxOf(s.poly)));
    for (const { it, poly } of shapes) {
      const [c] = poly;
      assert.ok(poly.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y)), it.kind);
      for (const b of near(all, c, 8)) assert.ok(!polygonsOverlap(poly, b.points), `${it.kind} в здании ${b.id}`);
      for (const { r, path } of roads) {
        if (path.beyond(c, 15 + r.width)) continue;
        for (let i = 1; i < path.pts.length; i++) assert.ok(shapeGap(poly, [path.pts[i - 1], path.pts[i]]) >= r.width / 2 - (isCar(it.kind) && LOCAL.has(r.cls) ? CAR_PARK : 0.01), `${it.kind} на дороге ${r.cls} ${c.x},${c.y}`);
      }
    }
    // пересечения: предмет с предметом и с забором; заборы двух улиц на углу сходятся — это можно
    const sorted = shapes.sort((a, b) => a.bb.minX - b.bb.minX);
    sorted.forEach((a, i) => {
      for (let j = i + 1; j < sorted.length && sorted[j].bb.minX < a.bb.maxX; j++) {
        const b = sorted[j];
        if ((a.it.kind === b.it.kind && ['fence', 'aryk'].includes(a.it.kind)) || a.bb.minY > b.bb.maxY || a.bb.maxY < b.bb.minY) continue;
        assert.ok(shapeGap(a.poly, b.poly) > 0, `${a.it.kind} и ${b.it.kind} ${a.poly[0].x},${a.poly[0].y}`);
      }
    });
    for (const g of gates) assert.ok(!panels.some((p) => shapeGap([g], panelPoly(p)) < WICKET / 2 - 0.1), 'калитка закрыта');
  }
});

test('остановка смотрит на дорогу, светофор стоит у края, переход — поперёк улицы', () => {
  for (const { q, items, zebras } of plans) {
    const roads = q.tile.roads.filter((r) => ['primary', 'secondary', 'tertiary', 'residential', 'living_street', 'unclassified'].includes(r.cls)).map((r) => ({ r, path: new StreetPath(r.points) }));
    for (const it of items.filter((i) => i.kind === 'stop')) {
      const a = (it.angle * Math.PI) / 180;
      const front = [it, { x: it.x - Math.sin(a) * 5, y: it.y + Math.cos(a) * 5 }];
      assert.ok(roads.some(({ r, path }) => path.pts.slice(1).some((p, i) => shapeGap(front, [path.pts[i], p]) < r.width / 2)), 'остановка спиной к дороге');
    }
    for (const it of items.filter((i) => i.kind === 'light')) assert.ok(Math.min(...roads.map(({ r, path }) => path.near(it).d - r.width / 2)) < 1.5);
    for (const z of zebras) {
      const n = Math.min(...roads.map(({ path }) => path.near(z)).map((p) => (Math.abs(p.ux * z.ux + p.uy * z.uy) > 0.99 ? p.d : Infinity)));
      assert.ok(n < 0.05);
    }
  }
});

test('одно и то же место обставлено всегда одинаково; порядок загрузки квадратов не важен', () => {
  const again = load([...KEYS].reverse());
  const e = new CityEntries(again, ground);
  for (const { q, ...plan } of [plans[0], plans[5], plans[12]]) assert.deepEqual(cityStreets(again, again.tiles.get(q.tile.key), q, e, ground), plan);
});

test('к дверям частных домов и подъездам остаётся проход от улицы, перед крыльцом — 3 м пусто', () => {
  const STEP = 0.4;
  const BODY = 0.32; // м: половина манекена
  for (const { q, items, panels } of [plans[5], plans[10], plans[12]]) {
    const n = Math.round(q.size / STEP);
    const base = new Uint8Array(n * n);
    /** Закрасить клетки, где манекен задел бы фигуру. */
    const paint = (grid, poly, pad) => {
      const b = bboxOf(poly);
      const from = (v, o) => Math.max(0, Math.floor((v - o) / STEP));
      const to = (v, o) => Math.min(n - 1, Math.ceil((v - o) / STEP));
      for (let j = from(b.minY - pad, q.y); j <= to(b.maxY + pad, q.y); j++) {
        for (let i = from(b.minX - pad, q.x); i <= to(b.maxX + pad, q.x); i++) {
          const p = { x: q.x + (i + 0.5) * STEP, y: q.y + (j + 0.5) * STEP };
          if (!grid[j * n + i] && shapeGap([p], poly) < pad) grid[j * n + i] = 1;
        }
      }
    };
    const all = doc.views(q.tile.key).filter((b) => b.x > q.x - 60 && b.y > q.y - 60 && b.x < q.x + 560 && b.y < q.y + 560);
    for (const b of all) paint(base, b.points, BODY);
    const ours = base.slice();
    const solids = [...items.flatMap(itemSolids), ...panels.map(panelSolid)];
    for (const s of solids) paint(ours, s.poly, BODY);
    const reach = (grid) => {
      const seen = new Uint8Array(n * n);
      const queue = [];
      for (const r of q.tile.roads.filter((o) => ['residential', 'primary', 'secondary', 'tertiary', 'unclassified'].includes(o.cls))) {
        const path = new StreetPath(r.points);
        for (let s = 0; s < path.L; s += 2) {
          const p = path.at(s);
          const [i, j] = [Math.floor((p.x - q.x) / STEP), Math.floor((p.y - q.y) / STEP)];
          if (i >= 0 && j >= 0 && i < n && j < n && !grid[j * n + i] && !seen[j * n + i]) {
            queue.push(j * n + i);
            seen[j * n + i] = 1;
          }
        }
      }
      while (queue.length) {
        const k = queue.pop();
        const [i, j] = [k % n, Math.floor(k / n)];
        for (const [a, b] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]) {
          const m = b * n + a;
          if (a < 0 || b < 0 || a >= n || b >= n || seen[m] || grid[m]) continue;
          seen[m] = 1;
          queue.push(m);
        }
      }
      return seen;
    };
    const [before, after] = [reach(base), reach(ours)];
    let doors = 0;
    for (const b of all.filter((v) => ['house', 'apartments'].includes(v.kind))) {
      for (const e of entries.of(b).list) {
        const deep = Math.max(...e.steps.at(-1).poly.map((p) => (p.x - e.x) * e.out.x + (p.y - e.y) * e.out.y));
        const way = [e, { x: e.x + e.out.x * (deep + 3), y: e.y + e.out.y * (deep + 3) }];
        for (const s of solids) if (Math.abs(s.poly[0].x - e.x) < 12 && Math.abs(s.poly[0].y - e.y) < 12) assert.ok(shapeGap(way, s.poly) > e.wide / 2, `${s.kind} у двери ${b.id}`);
        const [i, j] = [(e.x + e.out.x * (deep + 0.6) - q.x) / STEP, (e.y + e.out.y * (deep + 0.6) - q.y) / STEP].map(Math.floor);
        if (i < 0 || j < 0 || i >= n || j >= n || !before[j * n + i]) continue;
        assert.ok(after[j * n + i], `к двери ${b.id} (${e.x.toFixed(0)}, ${e.y.toFixed(0)}) не пройти`);
        doors++;
      }
    }
    assert.ok(doors > 40, `${doors} дверей`);
  }
});

test('своё и снесённое: внутри своих границ пусто, правка меняет обстановку', () => {
  const plan = emptyPlan();
  const [x, y] = [1750, 6250];
  plan.areas.push({ id: 'a1', kind: 'park', points: rectCorners(x, y, 120, 120, 0) });
  plan.buildings.push({ id: 'b1', x: x + 90, y, w: 20, d: 20, a: 0, floors: 5, kind: 'apartments' });
  plan.roads.push({ id: 'r1', cls: 'residential', width: 7, name: '', points: [{ x: x - 100, y: y - 90 }, { x: x + 100, y: y - 90 }] });
  const d = load(['1_6'], {}, plan);
  const t = d.tiles.get('1_6');
  const e = new CityEntries(d, ground);
  const q = quarters(t)[1];
  const { items, panels, pads } = cityStreets(d, t, q, e, ground);
  assert.ok(items.length > 50);
  for (const poly of [...items.map(footprint), ...panels.map((p) => panelPoly(p)), ...pads.map((p) => rectCorners(p.x, p.y, p.w, p.d, p.angle))]) {
    assert.equal(polygonsOverlap(poly, plan.areas[0].points), false);
    assert.equal(polygonsOverlap(poly, d.view('b1').points), false);
    assert.ok(shapeGap(poly, plan.roads[0].points) > 3.5);
  }
  // памятники и украшения зданий тоже не загорожены
  const center = plans[0].q.tile;
  for (const m of doc.marks(center.key)) for (const p of plans.slice(0, 4)) assert.ok(!p.items.some((i) => pointInPolygon(m, footprint(i))));
  // снесли многоэтажку — лавок у её подъездов больше нет
  const b = d.views('1_6').find((v) => v.kind === 'apartments' && !v.own && v.x > q.x && v.y < q.y + 500 && e.of(v).list.length > 1 && items.some((i) => i.kind === 'bench' && Math.hypot(i.x - e.of(v).list[0].x, i.y - e.of(v).list[0].y) < 5));
  const door = e.of(b).list[0];
  d.edit(b.id, { gone: true });
  e.reset();
  const after = cityStreets(d, t, q, e, ground);
  assert.ok(!after.items.some((i) => i.kind === 'bench' && Math.hypot(i.x - door.x, i.y - door.y) < 3.5));
});

test('переход: на вырезанной улице и под своим домом полос нет; дом-проект шире здания забор не пересекает', () => {
  const z = { x: 443, y: 226 }; // переход на жилой улице
  const crossed = (plan) => {
    const d = load(['0_0'], {}, plan);
    const t = d.tiles.get('0_0');
    t.objects = [{ kind: 'cross', ...z, name: '' }];
    return cityStreets(d, t, quarters(t)[0], new CityEntries(d, ground), ground).zebras.length;
  };
  assert.equal(crossed(emptyPlan()), 1);
  assert.equal(crossed({ ...emptyPlan(), areas: [{ id: 'a1', kind: 'park', points: rectCorners(z.x, z.y, 40, 40, 0) }] }), 0, 'улица вырезана');
  assert.equal(crossed({ ...emptyPlan(), buildings: [{ id: 'b1', ...z, w: 20, d: 20, a: 0, floors: 5, kind: 'apartments' }] }), 0, 'дом на переходе');
  // большой проект вместо частного дома
  const v = quarters(doc.tiles.get('5_3'))[0];
  const old = plans.find((p) => p.q.tile.key === '5_3' && p.q.x === v.x && p.q.y === v.y);
  const b = doc.views('5_3').find((k) => k.kind === 'house' && old.panels.some((p) => polygonsOverlap(panelPoly(p), rectCorners(k.x, k.y, 66, 12, 0))));
  const d = load(['5_3'], { [b.id]: { house: 'library:x' } }, emptyPlan());
  const big = rectCorners(b.x, b.y, 66, 12, 0);
  const now = cityStreets(d, d.tiles.get('5_3'), quarters(d.tiles.get('5_3'))[0], new CityEntries(d, ground), ground, { houseAt: (id) => (id === b.id ? big : null) });
  assert.ok(![...now.panels.map((p) => panelPoly(p)), ...now.items.map(footprint)].some((p) => polygonsOverlap(p, big)));
});

test('модели и заборы: без NaN, в пределах бюджета треугольников и своих габаритов, нормали единичные, краска чуть выше земли', () => {
  const flat = meshGround(ground, 25);
  const { q, panels, zebras, pads, items, wires, aryks } = plans[12];
  assert.ok(q && panels.length);
  const centre = plans.find((p) => p.zebras.length && p.pads.length);
  const lamps = plans[0].items.filter((i) => i.kind.startsWith('lamp'));
  const paint = paintTris(centre, flat);
  const list = [...Object.keys(STREET_ITEMS).flatMap((k) => [itemTris(k), itemTris(k, true), itemGlow(k)]), fenceTris(panels, flat), wireTris(wires, flat), arykTris(aryks, flat), paintTris({ zebras, pads }, flat), paint, poolTris(lamps, flat)].filter(Boolean);
  for (const t of list) {
    assert.equal(t.pos.length % 9, 0);
    for (const key of ['pos', 'nor', 'col']) assert.ok(t[key].length === t.pos.length && t[key].every(Number.isFinite), key);
    assert.equal(t.uv.length, (t.pos.length / 3) * 2);
    for (let i = 0; i < t.nor.length; i += 3) assert.ok(Math.abs(Math.hypot(t.nor[i], t.nor[i + 1], t.nor[i + 2]) - 1) < 1e-6);
  }
  for (const kind of Object.keys(STREET_ITEMS)) {
    const n = itemTris(kind).pos.length / 9;
    assert.ok(n <= (isCar(kind) ? 330 : 950), `${kind}: ${n}`);
    if (isCar(kind)) assert.ok(itemTris(kind, true).pos.length / 9 <= 60, `вдали ${kind}`);
    const s = STREET_ITEMS[kind];
    for (const { pos } of [itemTris(kind), itemGlow(kind)].filter(Boolean)) {
      for (let i = 0; i < pos.length; i += 3) {
        const [x, y] = [Math.abs(pos[i]) - s.w / 2, Math.abs(pos[i + 2]) - s.d / 2];
        const out = pos[i + 1] > 2.2 ? 0.25 + (s.over || 0) : 0.25; // консоли — только над головой
        assert.ok(x < out && y < out && pos[i + 1] < s.h + 0.15 && pos[i + 1] > -0.05, `${kind} вышел из габаритов: ${pos.slice(i, i + 3)}`);
      }
    }
  }
  for (let i = 0; i < paint.pos.length; i += 3) {
    const up = paint.pos[i + 1] - flat(paint.pos[i], paint.pos[i + 2]);
    assert.ok(up > LIFT.paint + 0.005 && up < 0.055);
  }
  assert.ok(items.every((i) => i.tone >= 0 && i.tone < 1));
});

test('3D: кусок строится порциями, стоит на земле, держит манекена и освобождает видеопамять', () => {
  let freed = 0;
  let made = 0;
  const geometryOf = (list) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(list.flatMap((t) => t.pos), 3));
    made++;
    g.addEventListener('dispose', () => freed++);
    return g;
  };
  let resets = 0;
  const city = { doc, ground, entries, quality: 'medium', low: false, coarse: false, walk: { world: { reset: () => resets++ } }, roads: { surface: ground }, redraw() {} };
  const streets = new CityStreets(city, geometryOf);
  const t = { group: new THREE.Group() };
  const q = parts[4];
  assert.ok(streets.want(t, q, 100) && !streets.want(t, q, 5000));
  const job = streets.job(t, q);
  let steps = 0;
  while (!job.next().done) steps++;
  assert.ok(steps > 12 && resets === 1);
  assert.ok(!streets.want(t, q, 100), 'построенное второй раз не строится');
  assert.ok(t.group.children.length > 1 && t.group.children.length < 9, 'заборы, краска и лотки — в общих сетках');
  const car = plans[4].items.find((i) => isCar(i.kind));
  const eye = new THREE.Vector3(car.x, ground(car.x, car.y) + 2, car.y);
  assert.equal(streets.update(eye), true);
  assert.equal(streets.update(eye), false, 'глаз на месте — наборы прежние');
  const inst = streets.group.children.filter((m) => m.isInstancedMesh && m.visible);
  assert.ok(inst.length > 12 && inst.length < 60, `вызовов ${inst.length}`);
  const drawn = inst.reduce((n, o) => n + (o.geometry.attributes.position.count / 3) * o.count, 0);
  assert.ok(drawn > 5000 && drawn < 200000, `треугольников ${drawn}`);
  const m = new THREE.Matrix4();
  const at = new THREE.Vector3();
  for (const mesh of inst) {
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, m);
      assert.ok(m.elements.every(Number.isFinite));
      at.setFromMatrixPosition(m);
      assert.ok(Math.abs(at.y - ground(at.x, at.z)) < 0.3);
    }
  }
  const ray = new THREE.Raycaster(new THREE.Vector3(q.x + 250, 500, q.y + 250), new THREE.Vector3(0, -1, 0));
  assert.equal(ray.intersectObject(t.group, true).length + ray.intersectObject(streets.group, true).length, 0);
  // в машину не войти
  const world = new CityWorld(doc, ground, entries, () => null, (x, z, r) => streets.solidsAround(x, z, r));
  world.focus(car.x, car.y);
  const y = ground(car.x, car.y);
  assert.ok(world.depthAt(car.x, car.y, 0.3, y + 0.3, y + 1.7) > 0);
  // правка здания — кусок устарел
  streets.touch([q.tile.key]);
  assert.ok(streets.want(t, q, 100));
  streets.setNight(true);
  assert.ok(streets.mats.lamp.emissiveIntensity > 1 && streets.mats.pool.visible);
  let copies = 0;
  for (const mesh of inst) mesh.addEventListener('dispose', () => copies++);
  streets.want(t, q, 5000);
  assert.equal(t.group.children.length, 0);
  streets.update(eye);
  assert.ok(!streets.group.children.some((m) => m.isInstancedMesh && m.visible), 'кусок ушёл — предметов нет');
  streets.dispose();
  assert.equal(copies, inst.length);
  assert.equal(freed, made);
  // «Быстро»: только карта и заборы
  const low = new CityStreets({ ...city, low: true }, geometryOf);
  for (const _ of low.job(t, parts[0])); // eslint-disable-line no-unused-vars
  const [now] = low.quarters.values();
  assert.ok(now.meshes.length > 0 && now.meshes.length < 9 && now.solids.every((s) => Number.isFinite(s.y0) && s.y1 > s.y0 && s.y1 - s.y0 < FENCE_H + 6));
});
