/** Крайние случаи: малые участки, испорченные файлы, повторные и пустые действия. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FORM_BODIES, formTiers } from '../../js/geometry/cityForms.js';
import { cleanPlan, normalizeEdits } from '../../js/model/city.js';
import { createEmptyProject, createLevel, normalizeProject, removeLevel, repeatOf, voidsOf } from '../../js/model/project.js';
import { createItem, createStair, createVoid } from '../../js/model/factories.js';
import { addBox, settleGround } from '../../js/model/operations.js';
import { columnGrid } from '../../js/model/shapes.js';
import { computeEstimate } from '../../js/model/estimate.js';
import { toExchange } from '../../js/io/exchange.js';
import { buildScene } from '../../js/view3d/SceneBuilder.js';
import { EventBus } from '../../js/core/EventBus.js';
import { Store } from '../../js/core/Store.js';

const rect = (w, d) => [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: d }, { x: 0, y: d }];
const box = () => {
  const p = createEmptyProject();
  addBox(p, p.levels[0].id, -7, -7, 14, 14);
  return p;
};
const sound = (p) => {
  buildScene(p, {}).traverse((o) => {
    const a = o.geometry?.attributes.position?.array;
    if (a) assert.ok(a.every(Number.isFinite), 'в геометрии не число');
  });
};

test('форма здания города: любой корпус на малом участке доходит до верхнего этажа', () => {
  for (const [w, d] of [[8, 5], [12, 10], [30, 20]]) {
    for (const floors of [1, 2, 5]) {
      for (const body of Object.keys(FORM_BODIES)) {
        const tiers = formTiers({ body }, rect(w, d), { x: w / 2, y: d / 2, w, d, angle: 0 }, floors);
        assert.ok(tiers.length, `${body} ${w}×${d}: ярусов нет`);
        assert.equal(tiers[0].f0, 0);
        assert.equal(Math.max(...tiers.map((t) => t.f1)), floors, `${body} ${w}×${d}, этажей ${floors}`);
        assert.ok(tiers.some((t) => t.last));
      }
    }
  }
});

test('правки города из файла: цвет и дом — только строки', () => {
  const e = normalizeEdits({ a: { color: ['#ffffff'], house: ['own:a'], floors: 3 } });
  assert.deepEqual(Object.values(e)[0], { floors: 3 });
  assert.ok(cleanPlan({}));
});

test('короткий эскалатор и испорченные размеры не роняют 3D', () => {
  for (const length of [0.6, 1, 0, null, 'x']) {
    const p = box();
    p.levels.push(createLevel(1));
    p.stairs.push({ ...createStair(p.levels[0].id, 0, 0, { shape: 'escalator' }), length });
    p.items.push({ ...createItem(p.levels[0].id, 'moving_walk', 3, 0), d: length ?? 0.05, w: 0.05 });
    const n = normalizeProject(p);
    assert.ok(n.stairs[0].length >= 3 && n.items[0].d >= 3);
    sound(n);
  }
});

test('проёмы и виды из испорченного файла: негодное отброшено, сцена, смета и обмен работают', () => {
  const p = box();
  p.levels.push(createLevel(1));
  addBox(p, p.levels[1].id, -7, -7, 14, 14);
  const id = p.levels[1].id;
  const good = createVoid(id, rect(3, 3), { through: 1 });
  p.voids = [good, null, { ...good, points: [null, null, null] }, { ...good, points: [{ x: 'a', y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }] }, { ...good, points: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 }] }];
  Object.assign(good, { railStyle: 'constructor', railHeight: 'x', railColor: ['#ffffff'] });
  p.items.push(Object.assign(createItem(id, 'lift', 5, 5), { liftKind: 'constructor' }));
  p.items.push(Object.assign(createItem(id, 'podium', -4, -4), { edge: 'toString' }));
  const n = normalizeProject(p);
  assert.equal(n.voids.length, 1);
  assert.equal(n.voids[0].railStyle, 'glass');
  assert.ok(!('railHeight' in n.voids[0]) && !('railColor' in n.voids[0]));
  assert.ok(!('liftKind' in n.items[0]) && !('edge' in n.items[1]));
  sound(n);
  computeEstimate(n);
  toExchange(n);
});

test('атриум типового этажа остаётся, когда этаж под ним удалён', () => {
  const p = box();
  const upper = createLevel(1);
  p.levels.push(upper);
  upper.repeat = 5;
  addBox(p, upper.id, -7, -7, 14, 14);
  p.voids.push(createVoid(upper.id, rect(3, 3), { through: 1 }));
  removeLevel(p, p.levels[0].id);
  settleGround(p);
  assert.equal(repeatOf(p, p.levels[1]), 4);
  assert.equal(voidsOf(p, p.levels[1].id).length, 1);
  assert.equal(p.voids.length, 1);
  assert.equal(p.voids[0].through, 1);
});

test('сетка колонн второй раз ничего не добавляет', () => {
  for (const step of [6, 4]) {
    const p = box();
    const id = p.levels[0].id;
    const a = columnGrid(p, id, { step });
    assert.ok(a.columns > 0 && a.beams > 0);
    const n = p.items.length;
    const b = columnGrid(p, id, { step });
    assert.deepEqual([b.columns, b.beams, p.items.length], [0, 0, n]);
  }
});

test('действие, которое ничего не изменило, не попадает в историю и не стирает «Повторить»', () => {
  const s = new Store(new EventBus(), { a: 1 });
  s.commit((p) => (p.a = 2));
  s.undo();
  s.commit(() => {});
  assert.ok(!s.canUndo && s.canRedo);
  s.redo();
  assert.equal(s.project.a, 2);
  s.commit((p) => (p.a = 3));
  assert.ok(s.canUndo && !s.canRedo);
});
