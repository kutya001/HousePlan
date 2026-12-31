/** Сложные объёмы: этажи разной формы, крылья и вырезы, двор, углы, открытые плиты уступов. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { bboxOf, dist, isSimplePolygon, pointInPolygon, polygonArea } from '../../js/core/geometry.js';
import { clipPolygon, cutPolygon, joinPolygons, partsArea, simpleLoops } from '../../js/geometry/polygonCut.js';
import { openSlabs } from '../../js/geometry/openSlabs.js';
import { findFaces, levelYards } from '../../js/geometry/roomDetect.js';
import { fromExchange, toExchange } from '../../js/io/exchange.js';
import { addStackedShape } from '../../js/model/shapes.js';
import { createItem, createOpening, createRoom, createStair, createWall } from '../../js/model/factories.js';
import { combineOutline, curvedOutline, levelShape, planFloors, previewLosses, roundCorners, shapeCorners, transformFloors } from '../../js/model/massing.js';
import { buildHousePreset } from '../../js/model/presets.js';
import { createEmptyProject, normalizeProject } from '../../js/model/project.js';

const box = (x0, y0, x1, y1) => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
const near = (a, b, eps = 0.05) => assert.ok(Math.abs(a - b) < eps, `${a} ≈ ${b}`);

/** Дом 20 × 14 на floors этажей: перегородка с дверью, окна, лестница, шкаф у стены. */
function house(floors = 4, shape = 'rect') {
  const p = createEmptyProject('Объём');
  const { levels } = addStackedShape(p, p.levels[0].id, -10, -7, 20, 14, { shape, floors, type: 'curtain' });
  addRoof(p, levels.at(-1));
  for (const id of levels) {
    if (shape === 'rect') {
      const wall = createWall(id, { x: 0, y: -7 }, { x: 0, y: 7 }, { kind: 'interior' });
      p.walls.push(wall);
      p.openings.push(createOpening(wall.id, 'door', { t: 5 }));
      const room = p.rooms.find((r) => r.levelId === id);
      room.points = box(-10, -7, 0, 7);
      p.rooms.push(createRoom(id, box(0, -7, 10, 7), { name: 'Зал' }));
      p.items.push(createItem(id, 'wardrobe', 8, -6.55));
    }
    for (const w of p.walls.filter((x) => x.levelId === id && x.kind === 'exterior')) {
      const L = dist({ x: w.x1, y: w.y1 }, { x: w.x2, y: w.y2 });
      for (let t = 2; t < L; t += 4) p.openings.push(createOpening(w.id, 'window', { t, width: 1.5 }));
    }
    if (id !== levels.at(-1)) p.stairs.push(createStair(id, -3, 0, { shape: 'U' }));
  }
  return { p, levels };
}
function addRoof(p, id) {
  combineOutline(p, [], [], 'add');
  p.roofs.push({ id: 'r1', levelId: id, type: 'flat', x: 0, y: 0, w: 20, d: 14, rotation: 0, pitch: 0, overhang: 0.2, parapet: 0.5 });
}

/** Этаж цел: контуры простые, стены стыкуются, комнаты накрывают пятно без дыр и нахлёстов, проёмы — на стенах. */
function sound(p, levelId) {
  const shape = levelShape(p, levelId);
  assert.ok(shape.length, 'контур замкнут');
  for (const l of shape.flatMap((q) => [q.outer, ...q.holes])) assert.ok(isSimplePolygon(l), 'контур простой');
  const rooms = p.rooms.filter((r) => r.levelId === levelId);
  for (const r of rooms) {
    assert.ok(isSimplePolygon(r.points) && polygonArea(r.points) > 0.05, `комната ${r.name}`);
    assert.ok(r.points.every((q) => Number.isFinite(q.x + q.y)));
  }
  near(rooms.reduce((s, r) => s + polygonArea(r.points), 0), partsArea(shape), 0.4);
  const walls = new Map(p.walls.filter((w) => w.levelId === levelId).map((w) => [w.id, w]));
  for (const w of walls.values()) assert.ok(Number.isFinite(w.x1 + w.y1 + w.x2 + w.y2) && dist({ x: w.x1, y: w.y1 }, { x: w.x2, y: w.y2 }) > 0.1);
  for (const o of p.openings.filter((x) => walls.has(x.wallId))) {
    const w = walls.get(o.wallId);
    const L = dist({ x: w.x1, y: w.y1 }, { x: w.x2, y: w.y2 });
    assert.ok(o.t - o.width / 2 > -0.01 && o.t + o.width / 2 < L + 0.01, `проём ${o.kind} на стене ${L}`);
  }
  assert.equal(new Set(p.walls.map((w) => w.id)).size, p.walls.length, 'номера стен не повторяются');
}

test('контуры: пересечение, сумма и разрезание кольца сохраняют площадь', () => {
  const a = box(0, 0, 10, 10);
  near(partsArea(clipPolygon(a, box(5, 5, 15, 15))), 25);
  near(partsArea(joinPolygons(a, box(5, 5, 15, 15))), 175);
  assert.equal(joinPolygons(a, box(10, 2, 14, 8)).length, 1, 'касание стороной — одна фигура');
  assert.equal(joinPolygons(a, box(20, 0, 24, 4)).length, 2);
  const ring = cutPolygon(a, [box(3, 3, 7, 7)]);
  const loops = ring.flatMap(simpleLoops);
  assert.ok(loops.length >= 2 && loops.every(isSimplePolygon));
  near(loops.reduce((s, l) => s + polygonArea(l), 0), 84);
});

test('уступы: каждый этаж меньше на шаг, окна и мебель едут со стенами, террасы закрыты плитой с оградой', () => {
  const { p, levels } = house(4);
  const count = p.openings.length;
  const r = transformFloors(p, { from: levels[1], to: levels[3], inset: 1 });
  levels.forEach((id, i) => {
    sound(p, id);
    const b = bboxOf(levelShape(p, id)[0].outer);
    near(b.w, 20 - 2 * i);
    near(b.h, 14 - 2 * i);
  });
  assert.equal(r.lost.items, 0);
  assert.equal(p.openings.length + r.lost.openings, count);
  assert.ok(r.lost.openings <= 6, `потеряно проёмов ${r.lost.openings}`);
  assert.equal(p.stairs.length, 3);
  for (const id of levels.slice(1)) {
    const s = openSlabs(p, id);
    near(s.over, 0);
    assert.ok(s.area > 45 && s.rails.length === 1 && s.coping.length >= 1);
  }
  const roof = p.roofs.find((x) => x.levelId === levels[3]);
  near(Math.max(roof.w, roof.d), 14.3, 0.4);
});

test('расширение кверху и сдвиг: низ нависающей части закрыт, перегородки дотянуты до фасада', () => {
  const { p, levels } = house(3);
  const r = transformFloors(p, { from: levels[1], to: levels[2], inset: -1, dx: 1.5 });
  assert.equal(r.lost.stairs + r.lost.rooms + r.lost.items, 0);
  for (const id of levels) sound(p, id);
  assert.equal(findFaces(p.walls.filter((w) => w.levelId === levels[2])).length, 2, 'комнаты замкнуты стенами');
  const s = openSlabs(p, levels[1]);
  near(s.over, 22 * 16 - 20 * 14 + 0.5 * 16, 3);
});

test('закрученная башня: типовой этаж разбирается, лестницы остаются на месте', () => {
  const { p, levels } = house(3);
  p.levels[1].repeat = 6;
  const plan = planFloors(p, { from: levels[1], to: levels[2], angle: 5 });
  assert.equal(plan.steps.length, 7);
  assert.equal(plan.split, 5);
  const at = p.stairs.map((s) => [s.x, s.y]).slice(0, 1);
  const r = transformFloors(p, { from: levels[1], to: levels[2], angle: 5 });
  assert.equal(p.levels.length, 8);
  assert.equal(r.levels.length, 7);
  for (const l of p.levels) sound(p, l.id);
  assert.ok(p.stairs.every((s) => s.x === at[0][0] && s.y === at[0][1]));
  for (const l of p.levels.slice(1)) assert.ok(openSlabs(p, l.id).over > 1);
  // шаг раз в три этажа: типовые остаются типовыми
  const q = house(3);
  q.p.levels[1].repeat = 5;
  transformFloors(q.p, { from: q.levels[1], to: q.levels[2], angle: 5, every: 3 });
  assert.deepEqual(q.p.levels.map((l) => l.repeat || 1), [1, 3, 2, 1]);
});

test('уменьшать некуда: форма останавливается на последней годной, слишком много этажей — отказ', () => {
  const { p, levels } = house(4);
  const plan = planFloors(p, { from: levels[1], to: levels[3], inset: 3 });
  assert.equal(plan.stopped, 3);
  assert.ok(plan.steps.every((s) => s.area > 1));
  p.levels[1].repeat = 60;
  const before = JSON.stringify(p);
  assert.equal(transformFloors(p, { from: levels[1], to: levels[3], angle: 1 }), null);
  assert.equal(JSON.stringify(p), before);
});

test('двор: сквозной вырез даёт наружные стены во двор, комнаты вокруг, без пола и крыши', () => {
  const { p, levels } = house(3);
  p.stairs = [];
  const r = combineOutline(p, levels, box(-4, -3, 4, 3), 'cut');
  assert.ok(r.yard && r.done.length === 3);
  for (const id of levels) {
    sound(p, id);
    const [y] = levelYards(p, id);
    near(polygonArea(y.axis), 48);
    assert.equal(levelYards(p, id).length, 1);
  }
  for (const id of levels.slice(1)) assert.equal(openSlabs(p, id), null);
  assert.equal(p.roofs.length, 1);
  // двор переживает файл
  const { project } = fromExchange(toExchange(p));
  for (const l of project.levels) assert.equal(levelYards(project, l.id).length, 1);
});

test('крыло и вырез с краю: общая стена стала внутренней, в крыло есть проход', () => {
  const { p, levels } = house(2);
  const r = combineOutline(p, levels, box(8, -3, 18, 3), 'add');
  assert.equal(r.done.length, 2);
  for (const id of levels) {
    sound(p, id);
    near(partsArea(levelShape(p, id)), 280 + 48);
    assert.ok(p.rooms.some((x) => x.levelId === id && x.name === 'Крыло'));
  }
  assert.ok(p.openings.some((o) => o.kind === 'arch'));
  const cut = combineOutline(p, [levels[1]], box(-12, -9, -6, -2), 'cut');
  assert.equal(cut.done.length, 1);
  sound(p, levels[1]);
  near(partsArea(levelShape(p, levels[1])), 328 - 20);
  assert.ok(openSlabs(p, levels[1]).area > 15, 'на вырезе — терраса');
  assert.equal(combineOutline(p, levels, box(50, 50, 51, 51), 'cut').missed, 2);
});

test('вырез, задевший круглый двор: обрезки сторон убраны, этаж цел', () => {
  const { p, levels } = house(3);
  p.stairs = [];
  combineOutline(p, levels, curvedOutline(box(-6, -4, 6, 4), ['line', 'arc', 'line', 'arc'], 0.35), 'cut');
  const r = combineOutline(p, levels.slice(1), box(4, -9, 12, -2.5), 'cut');
  assert.equal(r.done.length, 2);
  for (const id of levels) sound(p, id);
  assert.ok(openSlabs(p, levels[1]).area > 20);
});

test('углы: скругление и срез на всех этажах, прочие стены и окна на месте', () => {
  const { p, levels } = house(3);
  const c = shapeCorners(p, levels[0]);
  assert.equal(c.length, 4);
  const r = roundCorners(p, levels, [c[0]], 4);
  assert.deepEqual([r.corners, r.done.length, r.missed], [1, 3, 0]);
  for (const id of levels) {
    sound(p, id);
    near(partsArea(levelShape(p, id)), 280 - 16 * (1 - Math.PI / 4), 0.6);
  }
  const s = roundCorners(p, levels, [c[2]], 2, { chamfer: true });
  assert.equal(s.done.length, 3);
  near(partsArea(levelShape(p, levels[0])), 280 - 16 * (1 - Math.PI / 4) - 2, 0.6);
  // на уступах тот же угол находится по направлению сторон
  transformFloors(p, { from: levels[1], to: levels[2], inset: 1 });
  assert.equal(roundCorners(p, levels, [c[1]], 2).done.length, 3);
  for (const id of levels) sound(p, id);
});

test('контур с дугами и плавными сторонами — простой, с гранями не короче полуметра', () => {
  const pts = box(0, 0, 16, 10);
  for (const [sides, bulge] of [[['line', 'arc', 'line', 'line'], 0.3], [['arc', 'arc', 'arc', 'arc'], 0.5], [['smooth', 'smooth', 'smooth', 'smooth'], 0], [['line', 'arc'], -0.2]]) {
    for (const src of [pts, [...pts].reverse()]) {
      const l = curvedOutline(src, sides, bulge);
      assert.ok(isSimplePolygon(l) && l.length > 6);
      assert.ok(l.every((p, i) => dist(p, l[(i + 1) % l.length]) > 0.45));
    }
  }
  assert.ok(polygonArea(curvedOutline(pts, ['arc'], 0.3)) > 160 && polygonArea(curvedOutline(pts, ['arc'], -0.3)) < 160);
});

test('ограда террасы: поле этажа проходит обмен и чистится от мусора', () => {
  const { p, levels } = house(3);
  transformFloors(p, { from: levels[1], to: levels[2], inset: 1.5 });
  p.levels[1].terraceRail = 'parapet';
  assert.equal(fromExchange(toExchange(p)).project.levels[1].terraceRail, 'parapet');
  p.levels[1].terraceRail = 'none';
  assert.equal(openSlabs(p, levels[1]).rails.length, 0);
  p.levels[1].terraceRail = 'lava';
  assert.ok(!('terraceRail' in normalizeProject(p).levels[1]));
  assert.ok(pointInPolygon({ x: 0, y: 0 }, levelShape(p, levels[1])[0].outer));
});

test('типовой этаж с парапетом: у каждого отделённого этажа ограда та же', () => {
  const { p, levels } = house(3);
  p.levels[1].terraceRail = 'parapet';
  p.levels[1].repeat = 3;
  transformFloors(p, { from: levels[1], to: levels[1], inset: 1 });
  const rails = p.levels.filter((l) => l.terraceRail === 'parapet');
  assert.equal(rails.length, 3);
});

/** Все порции предпросмотра подряд, без часов. @returns {{ lost, parts }} parts — сколько порций понадобилось */
function preview(p, opts, budget = 0) {
  const queue = [];
  let [lost, parts] = [undefined, 0];
  previewLosses(p, opts, (l) => (lost = l), { later: (fn) => queue.push(fn), budget });
  while (queue.length) {
    parts++;
    queue.shift()();
  }
  return { lost, parts };
}

test('окно «Форма этажей»: потери, названные заранее, — те же, что после применения', () => {
  const made = buildHousePreset('panel9', {});
  const cases = [
    [house(4).p, { inset: 2.5 }],
    [house(4).p, { dx: 4, dy: -3 }],
    [house(5).p, { angle: 12 }],
    [made.project || made, { inset: 1.5 }],
  ];
  let some = 0;
  for (const [p, set] of cases) {
    for (const l of p.levels) delete l.repeat;
    const opts = { from: p.levels[1].id, to: p.levels.at(-1).id, ...set };
    const was = JSON.stringify(p);
    const { lost, parts } = preview(p, opts);
    assert.equal(JSON.stringify(p), was, 'сам проект не тронут');
    assert.ok(parts > 1, 'длинный расчёт идёт порциями');
    assert.deepEqual(preview(p, opts, 1e9).lost, lost, 'размер порции на ответ не влияет');
    const ids = (k) => p[k].map((x) => x.id);
    const had = Object.fromEntries(['openings', 'items', 'stairs', 'rooms'].map((k) => [k, ids(k)]));
    const res = transformFloors(p, opts);
    assert.deepEqual(lost, res.lost);
    for (const [k, list] of Object.entries(had)) {
      const left = new Set(ids(k));
      assert.equal(lost[k], list.filter((id) => !left.has(id)).length, `${k} при ${JSON.stringify(set)}`);
      some += lost[k];
    }
  }
  assert.ok(some > 10, 'в этих домах есть что терять');
});

test('потери заранее: типовой этаж разбирается на копии, менять нечего — ответа нет, отмена останавливает расчёт', () => {
  const { p, levels } = house(3);
  p.levels[1].repeat = 6;
  const opts = { from: levels[1], to: levels[2], inset: 1, every: 2 };
  const { lost } = preview(p, opts);
  assert.equal(p.levels.length, 3);
  assert.deepEqual(lost, transformFloors(p, opts).lost);
  assert.equal(preview(p, { from: levels[1], to: levels[2] }).lost, null);
  const queue = [];
  const cancel = previewLosses(p, { ...opts, every: 1 }, () => assert.fail('ответ после отмены'), { later: (fn) => queue.push(fn), budget: 0 });
  queue.shift()();
  cancel();
  while (queue.length) queue.shift()();
});

test('«Шире кверху»: висящее на стене едет за ней наружу, стоящее на полу и на столешнице остаётся; пристройка крыла картину не сдвигает', () => {
  const { p, levels } = house(3);
  const [, id] = levels;
  const add = (type, x, y, more = {}) => p.items.push(Object.assign(createItem(id, type, x, y), more)) && p.items.at(-1);
  const wall = p.walls.find((w) => w.levelId === id && w.kind === 'exterior');
  const inner = 7 - wall.thickness / 2;
  const picture = add('picture', 5, inner - 0.02);
  const side = add('picture', 10 - wall.thickness / 2 - 0.02, 2, { rotation: 90 });
  const radiator = add('radiator', -5, inner - 0.05);
  const across = add('picture', 0.1, inner - 0.45, { rotation: 90 }); // на перегородке у самого фасада
  const counter = add('kitchen', -7, inner - 0.3);
  const oven = add('microwave', -7, inner - 0.2, { elevation: counter.h });
  const was = new Map(p.items.map((i) => [i, { x: i.x, y: i.y }]));
  const moved = (i) => [i.x - was.get(i).x, i.y - was.get(i).y].map((v) => Math.round(v * 1000) / 1000 + 0);
  const wing = structuredClone(p);
  assert.deepEqual(transformFloors(p, { from: id, to: levels[2], inset: -0.6 }).lost.items, 0);
  assert.deepEqual([picture, side, radiator, across, counter, oven].map(moved), [[0, 0.6], [0.6, 0], [0, 0.6], [0, 0], [0, 0], [0, 0]]);
  combineOutline(wing, [id], box(2, 7, 8, 11), 'add');
  const same = wing.items.find((i) => i.id === picture.id);
  assert.deepEqual([same.x, same.y], [was.get(picture).x, was.get(picture).y]);
});
