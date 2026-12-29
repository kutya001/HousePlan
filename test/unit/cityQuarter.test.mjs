/** Квартал по описанию: что уходит Claude, как принимается его план и как исправляются замечания. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { quarterContext, quarterFromTool, quarterTooBig, roadsAround, runQuarter } from '../../js/ai/cityQuarter.js';
import { rectCorners, polygonsOverlap } from '../../js/core/geometry.js';
import { normalizePlan, emptyPlan, placeQuarter, trimQuarter } from '../../js/model/cityPlan.js';
import { fakeFetch, sseStream } from '../sse.mjs';

const answers = (...list) => fakeFetch(list.map((sse) => ({ sse })));

// место 200×160 м, угол — в точке (1000, −500)
const place = [[1000, -500], [1200, -500], [1200, -340], [1000, -340]].map(([x, y]) => ({ x, y }));
const nine = (x, y, more = {}) => ({ x, y, w: 72, d: 13, floors: 9, kind: 'apartments', ...more });
const good = {
  summary: 'Два дома и пруд',
  buildings: [nine(50, 20), nine(50, 100, { look: 'panel', name: 'Дом 2' })],
  roads: [{ cls: 'service', points: [[0, 60], [200, 60]] }],
  areas: [{ kind: 'water', points: [[120, 80], [180, 80], [180, 130], [120, 130]] }],
};

test('план Claude встаёт на место; координаты — от угла места', () => {
  const { made, problems } = quarterFromTool(good, place);
  assert.deepEqual(problems, []);
  assert.deepEqual([made.buildings[0].x, made.buildings[0].y], [1050, -480]);
  assert.equal(made.roads[0].width, 4.5);
  const area = { id: 'a1', kind: 'quarter', points: place, about: 'два дома' };
  const plan = { ...emptyPlan(), areas: [area] };
  placeQuarter(plan, area, made);
  const clean = normalizePlan(plan, ({ floors, kind, look, name }) => ({ floors, kind, look, name }));
  assert.equal(clean.buildings.length, 2);
  assert.ok(clean.buildings.every((b) => b.q === 'a1'));
  assert.equal(clean.areas[0].about, 'два дома');
});

test('чего ставить нельзя — не ставится и попадает в замечания', () => {
  const bad = quarterFromTool({
    ...good,
    buildings: [nine(50, 20), nine(60, 24), nine(10, 100), nine(50, 60), nine(150, 100), { x: 'a' }, { ...nine(50, 130), kind: 'castle' }],
    areas: [...good.areas, { kind: 'quarter', points: [[0, 0], [9, 0], [9, 9]] }, { kind: 'park', points: [[0, 0], [90, 90], [90, 0], [0, 90]] }],
  }, place);
  assert.equal(bad.made.buildings.length, 1);
  assert.equal(bad.problems.length, 8, bad.problems.join('\n'));
  for (const re of [/наезжает/, /за границу/, /на дороге/, /на участке/, /неизвестный вид quarter/, /контур негодный/]) assert.ok(bad.problems.some((p) => re.test(p)), String(re));
  assert.ok(quarterFromTool(null, place).problems.length);
  assert.ok(quarterFromTool({ buildings: 'два дома', roads: [null] }, place).problems.length);
});

test('зону застраивает программа и обходит поставленное словами', () => {
  const big = [[0, 0], [400, 0], [400, 300], [0, 300]].map(([x, y]) => ({ x, y }));
  const pond = [[150, 100], [250, 100], [250, 200], [150, 200]];
  const { made, problems } = quarterFromTool({ summary: '', areas: [{ kind: 'water', points: pond }], zones: [{ style: 'private', tall: 1, points: [[0, 0], [400, 0], [400, 300], [0, 300]] }] }, big);
  assert.deepEqual(problems, []);
  assert.ok(made.buildings.length > 40, `домов ${made.buildings.length}`);
  const water = pond.map(([x, y]) => ({ x, y }));
  assert.ok(!made.buildings.some((b) => polygonsOverlap(rectCorners(b.x, b.y, b.w, b.d, b.a), water)));
});

test('Claude знает место, улицы рядом и то, что уже стоит', () => {
  const roads = roadsAround([
    { cls: 'tertiary', name: 'Токтогула', points: [[900, -505], [1100, -505], [1300, -505], [1900, -505]].map(([x, y]) => ({ x, y })) },
    { cls: 'tertiary', name: 'Далёкая', points: [{ x: 0, y: 0 }, { x: 50, y: 0 }] },
    { cls: 'footway', name: 'Тропа', points: [place[0], place[1]] },
  ], place);
  assert.deepEqual(roads.map((r) => r.name), ['Токтогула']);
  const text = quarterContext({ points: place, roads, current: quarterFromTool(good, place).made });
  assert.match(text, /200×160 м/);
  assert.match(text, /Токтогула/);
  assert.match(text, /"x":50,"y":20,"w":72/);
});

test('замечания уходят обратно Claude, исправленный план принимается; ответ словами ничего не строит', async () => {
  const events = [];
  const opts = { key: 'k', model: 'm', points: place, text: 'два дома', retryDelays: [], onProgress: (p) => events.push(p.type) };
  const f = answers(sseStream({ tool: 'build_quarter', input: { ...good, buildings: [nine(50, 20), nine(50, 60)] }, thinking: 'думаю' }), sseStream({ tool: 'build_quarter', input: good, id: 't2' }));
  const res = await runQuarter({ ...opts, fetchImpl: f });
  assert.equal(res.plan.made.buildings.length, 2);
  assert.deepEqual(res.plan.problems, []);
  assert.ok(events.includes('fix'));
  const second = f.calls[1].body.messages;
  assert.equal(second[1].content[0].signature, 'SIG_abc123==');
  assert.match(second[2].content[0].content, /buildings\[1\]: стоит на дороге/);
  const words = await runQuarter({ ...opts, fetchImpl: answers(sseStream({ text: 'Что именно построить?' })) });
  assert.equal(words.plan, null);
  assert.equal(words.text, 'Что именно построить?');
  // не исправил за три раза — берём то, что поместилось
  const same = { ...good, buildings: [nine(50, 20), nine(50, 60)] };
  const three = await runQuarter({ ...opts, fetchImpl: answers(...[1, 2, 3].map((i) => sseStream({ tool: 'build_quarter', input: same, id: `t${i}` }))) });
  assert.equal(three.plan.made.buildings.length, 1);
  assert.equal(three.plan.problems.length, 1);
});

test('улицы карты: большая через место видна и не застраивается, мелкая внутри места уступает кварталу', () => {
  const y = -420;
  const long = (cls, width) => ({ cls, width, name: cls, points: [{ x: 700, y }, { x: 1500, y }] }); // узлы далеко от места
  const roads = roadsAround([long('residential', 6), long('secondary', 10)], place);
  assert.equal(roads.filter((r) => r.cls === 'secondary').length, 1);
  const small = roads.filter((r) => r.cls === 'residential');
  assert.equal(small.length, 2, 'мелкая — двумя концами по сторонам места');
  assert.ok(small.every((r) => r.points.every((p) => p.x <= 1001 || p.x >= 1199)));
  const on = quarterFromTool({ summary: '', buildings: [nine(100, 80), nine(100, 20)] }, place, { roads });
  assert.equal(on.made.buildings.length, 1);
  assert.match(on.problems[0], /на улице, которая уже есть/);
});

test('дом, поправленный человеком, Claude видит и не занимает; слишком большой квартал не портится', async () => {
  const fixed = [{ x: 1050, y: -480, w: 72, d: 13, a: 0, floors: 5, kind: 'apartments', color: '#aa0000' }];
  const text = quarterContext({ points: place, fixed });
  assert.match(text, /ДОМА ЧЕЛОВЕКА.*"x":50,"y":20.*#aa0000/);
  const { made, problems } = quarterFromTool({ summary: '', buildings: [nine(50, 20), nine(50, 100)] }, place, { fixed });
  assert.equal(made.buildings.length, 1);
  assert.match(problems[0], /человек поставил сам/);
  const many = { buildings: Array(401).fill(fixed[0]), roads: [], areas: [] };
  assert.match(quarterTooBig(many), /больше 400 зданий/);
  assert.equal(quarterTooBig({ ...many, buildings: fixed }), '');
  const f = answers();
  await assert.rejects(runQuarter({ key: 'k', model: 'm', points: place, current: many, text: 'x', fetchImpl: f }), /слишком большой/);
  assert.equal(f.calls.length, 0);
});

test('зона: газон и двор под ней не мешают, а пустая зона — замечание', () => {
  const big = [[0, 0], [300, 0], [300, 200], [0, 200]];
  const pts = big.map(([x, y]) => ({ x, y }));
  const zones = [{ style: 'private', tall: 1, points: big }];
  assert.ok(quarterFromTool({ summary: '', areas: [{ kind: 'grass', points: big }], zones }, pts).made.buildings.length > 10);
  const wet = quarterFromTool({ summary: '', areas: [{ kind: 'water', points: big }], zones }, pts);
  assert.match(wet.problems.join(), /места для домов не осталось/);
});

test('сузили квартал по описанию — построенное за границей уходит', () => {
  const area = { id: 'a1', kind: 'quarter', points: place.map((p) => ({ x: Math.min(p.x, 1100), y: p.y })) };
  const plan = { ...emptyPlan(), areas: [area] };
  placeQuarter(plan, area, quarterFromTool(good, place).made);
  trimQuarter(plan, area);
  assert.equal(plan.buildings.length, 2);
  assert.equal(plan.areas.length, 1, 'пруд был правее');
});

test('стиль, форма и элементы из плана Claude попадают в здание и уходят обратно в описание квартала', () => {
  const { made, problems } = quarterFromTool({
    summary: '',
    buildings: [
      { x: 50, y: 30, w: 44, d: 26, floors: 14, kind: 'office', style: 'glass', front: 'south' },
      { x: 130, y: 30, w: 40, d: 24, floors: 3, kind: 'public', angle: 90, front: 'west', form: { plan: 'round', top: 'dome', topH: 900 }, parts: [{ kind: 'portico', n: 8 }, { kind: 'ракета' }] },
      { x: 50, y: 110, w: 40, d: 24, floors: 5, kind: 'office', glass: '#88aabb', style: 'нет такого' },
    ],
  }, place);
  assert.deepEqual(problems, []);
  const bc = made.buildings[0];
  assert.equal(bc.look, 'glass');
  assert.equal(bc.floors, 14, 'этажей — сколько просили');
  assert.equal(bc.front, 1);
  assert.ok(bc.form && bc.glass && bc.parts.length);
  const round = made.buildings.find((b) => b.form?.plan === 'round');
  assert.deepEqual(round.parts, [{ kind: 'portico', n: 8 }]);
  assert.equal(round.form.topH, 60);
  assert.equal(round.front, 1, 'запад для дома, повёрнутого на 90°');
  const last = made.buildings.at(-1);
  assert.deepEqual([last.look, last.glass.tint], ['glass', '#88aabb']);
  const text = quarterContext({ points: place, current: { ...made, roads: [], areas: [] } });
  assert.ok(text.includes('"front":"south"') && text.includes('"glass":"#88aabb"') && text.includes('"kind":"portico"'), text);
});
