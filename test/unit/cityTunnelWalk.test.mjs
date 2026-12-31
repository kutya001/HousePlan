/** Прогулка по тоннелям: манекен проходит их насквозь, а свои тоннели не мешают друг другу. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { CityDoc, unpackHeights } from '../../js/model/city.js';
import { clashText, inPits, layersOf, tunnelPits } from '../../js/geometry/cityTunnels.js';
import { heightAt } from '../../js/geometry/cityBridges.js';
import { CharacterController } from '../../js/view3d/character/CharacterController.js';
import { cityWalk, runAlong } from '../support/cityWalk.mjs';

globalThis.matchMedia ??= () => ({ matches: false }); // редактору нужен ответ браузера: палец или мышь
const { CityDraw } = await import('../../js/editor/CityDraw.js');

const META = { id: 'town', name: 'Г', tile: 1000, box: [0, 0, 2, 1], tiles: ['0_0', '1_0'], places: [], heights: null };
const EMPTY = { b: [], r: [], a: [], t: [] };
const road = (id, x0, y0, x1, y1, deep, more) => ({ id, cls: 'tertiary', width: 10, name: '', points: [{ x: x0, y: y0 }, { x: x1, y: y1 }], deep, ...more });
const FOOT = { cls: 'footway', width: 3 };

/** Пустой город со своими дорогами, построенный вокруг них. */
function own(roads, raw = EMPTY) {
  const doc = new CityDoc(META);
  doc.addTile('0_0', raw);
  doc.addTile('1_0', EMPTY);
  doc.changePlan((p) => p.roads.push(...roads));
  const all = roads.flatMap((r) => r.points);
  const [xs, ys] = ['x', 'y'].map((k) => all.map((p) => p[k]));
  const s = cityWalk(doc, (c) => c.x < Math.max(...xs) + 30 && c.x + 250 > Math.min(...xs) - 30 && c.y < Math.max(...ys) + 30 && c.y + 250 > Math.min(...ys) - 30);
  s.build('0_0');
  return { ...s, doc, list: doc.tiles.get('0_0').tunnels };
}
const depthOf = (s, b) => (q) => {
  const p = b.path.at(q);
  return s.ground(p.x, p.y) - heightAt(b.z, q);
};

/** Наименьший просвет под перекрытием — по тому полу и потолку, которые видит прогулка. */
function headroom(s, b) {
  let least = Infinity;
  for (const [p, q] of b.cover)
    for (let d = p + 0.05; d < q; d += 0.2) {
      const at = b.path.at(d);
      const low = s.tunnels.floorAt(at.x, at.y);
      if (low) least = Math.min(least, low.roof - low.y);
    }
  return least;
}

const city = (() => {
  let made = null;
  return () => {
    if (made) return made;
    const dir = new URL('../../cities/bishkek/', import.meta.url);
    const read = (name) => JSON.parse(readFileSync(new URL(`${name}.json`, dir), 'utf8'));
    const doc = new CityDoc({ ...read('city'), heights: unpackHeights(read('heights')) });
    const keys = readdirSync(dir).map((f) => f.slice(0, -5)).filter((k) => /^-?\d+_-?\d+$/.test(k));
    const raw = new Map(keys.map((k) => [k, read(k)]));
    const dug = keys.filter((k) => raw.get(k).d);
    for (const k of dug) doc.addTile(k, raw.get(k));
    const all = new Map(dug.flatMap((k) => doc.tiles.get(k).tunnels).map((b) => [b.id, b]));
    const s = cityWalk(doc, (c) => [...all.values()].some(({ bb }) => bb.minX - 60 < c.x + 250 && bb.maxX + 60 > c.x && bb.minY - 60 < c.y + 250 && bb.maxY + 60 > c.y));
    for (const k of dug) s.build(k);
    made = { ...s, doc, all: [...all.values()] };
    return made;
  };
})();

test('тоннели карты: манекен проходит насквозь в обе стороны, под перекрытием не ниже 1,9 м', () => {
  const s = city();
  const bad = [];
  let foot = 0;
  for (const b of s.all) {
    const h = headroom(s, b);
    if (h < 1.9) bad.push(`${b.id} ${b.cls}: просвет ${h.toFixed(2)}`);
    if (b.path.L < 3) continue;
    foot += b.kind === 'foot';
    const mates = s.all.filter((u) => u !== b && u.bb.minX < b.bb.maxX && u.bb.maxX > b.bb.minX && u.bb.minY < b.bb.maxY && u.bb.maxY > b.bb.minY);
    const cross = (p) => mates.map((u) => [u, u.path.near(p)]).filter(([u, n]) => n.d < u.side).map(([u, n]) => s.ground(p.x, p.y) - heightAt(u.z, n.s));
    for (const dir of [1, -1])
      for (const off of b.kind === 'foot' ? [0] : [0, b.side - 1.2]) {
        const why = runAlong(s, b.path, { dir, off, height: depthOf(s, b), also: off ? cross : undefined });
        if (why) bad.push(`${b.id} ${b.cls} ${b.name} ${dir}/${off}: ${why}`);
      }
  }
  assert.ok(foot > 80, `переходов ${foot}`);
  assert.deepEqual(bad, []);
});

test('дома у выемок на Сыдыкова и Айтматова: не нависают над ней и не мешают идти по краю', () => {
  const s = city();
  for (const [id, name] of [['30eb8c61b277', 'Сыдыков'], ['4ebd66d78a6c', 'Айтматов']]) {
    const b = s.doc.byId.get(id);
    assert.ok(b, `${id} на месте`);
    const near = s.all.filter((u) => u.name.startsWith(name) && b.points.some((p) => u.path.near(p).d < u.side + 3));
    assert.ok(near.length, id);
    for (const u of near) {
      const pits = tunnelPits([u]);
      for (let i = 0; i < b.points.length; i++)
        for (let k = 0; k < 1; k += 0.05) {
          const [p, q] = [b.points[i], b.points[(i + 1) % b.points.length]];
          assert.ok(!inPits(pits, { x: p.x + (q.x - p.x) * k, y: p.y + (q.y - p.y) * k }), `${id} над ${u.id}`);
        }
      for (const dir of [1, -1]) for (const off of [1.2 - u.side, u.side - 1.2]) assert.equal(runAlong(s, u.path, { dir, off, height: depthOf(s, u) }), null);
    }
  }
});

test('свои переходы глубиной 3–8 м проходимы насквозь, как их ни поверни', () => {
  const bad = [];
  let n = 0;
  for (const deep of [3, 3.2, 4, 5, 6, 8])
    for (const L of [30, 40, 60])
      for (const a of [0, 20, 45, 70, 90, 130])
        for (const shift of [0, 1.3, 2.7]) {
          const [x, y] = [300 + shift, 500 + shift * 0.7];
          const s = own([road('f', x, y, x + L * Math.cos((a * Math.PI) / 180), y + L * Math.sin((a * Math.PI) / 180), deep, FOOT)]);
          const [b] = s.list;
          n++;
          const h = headroom(s, b);
          if (h < 1.9) bad.push(`${deep} м, ${L} м, ${a}°: просвет ${h.toFixed(2)}`);
          for (const dir of [1, -1]) {
            const why = runAlong(s, b.path, { dir, height: depthOf(s, b) });
            if (why) bad.push(`${deep} м, ${L} м, ${a}°, ${dir}: ${why}`);
          }
        }
  assert.equal(n, 324);
  assert.deepEqual(bad, []);
});

test('прыжок на бегу через портал: манекен остаётся внизу, а не вылетает на улицу', () => {
  const s = own([road('r', 300, 500, 700, 500, 6)]);
  const [b] = s.list;
  const [from, to] = b.cover[0].map((q) => b.path.at(q).x);
  for (const dt of [1 / 60, 1 / 30])
    for (const dir of [1, -1])
      for (const before of [3, 2, 1, 0.5, 0.1]) {
        const portal = dir > 0 ? from : to;
        const man = new CharacterController(s.world);
        s.world.reset();
        s.world.focus(portal - dir * 8, 502);
        man.place(portal - dir * 8, 502, -3);
        let jumped = false;
        let top = -Infinity;
        for (let i = 0; i < 5 / dt; i++) {
          const jump = !jumped && (man.pos.x - portal) * dir > -before;
          jumped ||= jump;
          if (s.world.focus(man.pos.x, man.pos.z)) man.setWorld?.(s.world);
          man.update(dt, { x: dir, y: 0, z: 0, run: true, jump });
          if ((man.pos.x - portal) * dir > 0) top = Math.max(top, man.pos.y);
        }
        assert.ok(jumped && (man.pos.x - portal) * dir > 5, 'пробежал под перекрытие');
        assert.ok(top < -1.5, `прыжок за ${before} м: поднялся до ${top.toFixed(2)}`);
      }
});

test('свои тоннели пересекаются: при близкой глубине — общий проход во все стороны', () => {
  // x — где встречаются: посередине и недалеко от портала
  for (const [d1, d2, more, x = 500] of [[6, 6], [6, 5.2], [5.7, 6.7], [5.7, 5, FOOT], [4, 3.2, FOOT], [6, 5, {}, 390], [6, 4.5, FOOT, 385]]) {
    const kind = more && d1 < 5 ? more : {};
    const s = own([road('a', 300, 500, 700, 500, d1, kind), road('b', x, 300, x, 700, d2, more)]);
    assert.equal(s.list.length, 2, `${d1} и ${d2} на ${x}`);
    assert.equal(layersOf(s.list).size, 1);
    for (const b of s.list) {
      assert.ok(headroom(s, b) >= 1.9, `${d1} и ${d2}: просвет`);
      for (const dir of [1, -1]) assert.equal(runAlong(s, b.path, { dir, off: b.kind === 'road' ? 2 : 0, height: depthOf(s, b) }), null, `${d1} и ${d2}, ${b.id}`);
    }
    // порядок рисования не важен: оба на месте, глубина на пересечении одна
    const [p, q] = s.list.map((b) => heightAt(b.z, b.path.near({ x, y: 500 }).s));
    assert.ok(Math.abs(p - q) < 0.05, `${p} и ${q}`);
  }
});

test('далёкие глубины или портал на пути: второй тоннель не строится, а при рисовании — понятный отказ', () => {
  const a = road('a', 300, 500, 700, 500, 8, { name: 'Первый' });
  const s = own([a, road('b', 500, 300, 500, 700, 4)]);
  assert.deepEqual(s.list.map((b) => b.id), ['a'], 'первый цел');
  assert.equal(runAlong(s, s.list[0].path, { off: 2, height: depthOf(s, s.list[0]) }), null, 'и проходим');
  assert.ok(s.doc.tiles.get('0_0').roads.some((r) => r.id === 'b'), 'второй — обычная улица');
  assert.ok(s.doc.tunnelClash(s.doc.own('b').rec));

  const said = [];
  const draw = (points, deep) => {
    const d = Object.create(CityDraw.prototype);
    Object.assign(d, { doc: s.doc, mode: 'road', points, opts: { cls: 'tertiary', width: 10, deep }, on: { warn: (t) => said.push(t), select() {}, change() {} }, use() {} });
    Object.defineProperty(d, 'ready', { value: true });
    const n = s.doc.plan.roads.length;
    d.finish();
    return s.doc.plan.roads.length - n;
  };
  assert.equal(draw([{ x: 520, y: 300 }, { x: 520, y: 700 }], 4), 0);
  assert.match(said.at(-1), /«Первый».*на глубине 8 м.*ближе к 8 м/);
  const portal = s.list[0].cover[0][0] - 3;
  const { x } = s.list[0].path.at(portal);
  assert.equal(draw([{ x, y: 300 }, { x, y: 700 }], heightAt(s.list[0].z, portal)), 0);
  assert.match(said.at(-1), /«Первый».*под землёй/);
  assert.equal(draw([{ x: 560, y: 300 }, { x: 560, y: 700 }], 8), 1, 'близкая глубина годится');
  assert.match(clashText({ own: true, depth: 5.5, portal: true }), /ваш другой тоннель.*под землёй/);

  // первый убрали — второму больше никто не мешает
  s.doc.changePlan((p) => (p.roads = p.roads.filter((r) => r.id === 'b')));
  assert.deepEqual(s.doc.tiles.get('0_0').tunnels.map((b) => b.id), ['b']);
});

test('навес над съездом остаётся навесом при любых старых правках', () => {
  const { doc } = city();
  const id = '344650781f60';
  const view = (edit) => {
    doc.replaceEdits(edit ? { [id]: edit } : {});
    const [t] = [...doc.tiles.values()].filter((v) => v.buildings.some((b) => b.id === id));
    return doc.views(t.key).find((v) => v.id === id);
  };
  const plain = view(null);
  assert.equal(plain.look, 'canopy');
  for (const edit of [{ look: 'brick' }, { kind: 'house' }, { floors: 5 }, { kind: 'office', floors: 9, look: 'glass' }]) {
    const v = view(edit);
    assert.deepEqual([v.kind, v.look, v.floors, v.height], [plain.kind, plain.look, plain.floors, plain.height], JSON.stringify(edit));
  }
  assert.equal(view({ name: 'Навес' }).name, 'Навес');
  view(null);
});
