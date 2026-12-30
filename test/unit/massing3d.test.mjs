/** Сложные объёмы в 3D и на прогулке: террасы уступов, низ нависающих этажей, двор. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { pointInPolygon } from '../../js/core/geometry.js';
import { openSlabs } from '../../js/geometry/openSlabs.js';
import { levelYards } from '../../js/geometry/roomDetect.js';
import { addStackedShape } from '../../js/model/shapes.js';
import { combineOutline, roundCorners, shapeCorners, transformFloors } from '../../js/model/massing.js';
import { computeEstimate } from '../../js/model/estimate.js';
import { checkProject } from '../../js/model/validate.js';
import { createItem } from '../../js/model/factories.js';
import { SITE_LEVEL, createEmptyProject, levelElevation } from '../../js/model/project.js';
import { CollisionWorld } from '../../js/view3d/character/CollisionWorld.js';
import { buildScene } from '../../js/view3d/SceneBuilder.js';
import { coplanarFaces } from '../support/coplanar.mjs';

const box = (x0, y0, x1, y1) => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];

function tower(floors, type = 'aerated') {
  const p = createEmptyProject('Башня');
  p.site.boundary = box(-30, -30, 30, 30);
  const { levels } = addStackedShape(p, p.levels[0].id, -10, -8, 20, 16, { shape: 'rect', floors, roof: 'flat', type });
  return { p, levels };
}
const CASES = {
  уступы: () => {
    const { p, levels } = tower(4);
    transformFloors(p, { from: levels[1], to: levels[3], inset: 1.5 });
    p.levels[1].terraceRail = 'parapet';
    return p;
  },
  'закрученная башня': () => {
    const { p, levels } = tower(3, 'curtain');
    p.levels[1].repeat = 4;
    transformFloors(p, { from: levels[1], to: levels[2], angle: 6 });
    return p;
  },
  'круглый угол и нависание': () => {
    const { p, levels } = tower(3, 'curtain');
    roundCorners(p, levels, [shapeCorners(p, levels[0])[1]], 5);
    transformFloors(p, { from: levels[1], to: levels[2], inset: -1 });
    return p;
  },
  двор: () => {
    const { p, levels } = tower(3);
    combineOutline(p, levels, box(-4, -3, 4, 3), 'cut');
    combineOutline(p, levels.slice(1), box(6, -9, 11, -5), 'cut');
    return p;
  },
};

for (const [name, make] of Object.entries(CASES)) {
  test(`3D: ${name} — без NaN и мерцающих граней у открытых плит, проверка дома без ошибок`, () => {
    const p = make();
    const root = buildScene(p, { activeLevelId: p.levels.at(-1).id, roofs: true, furniture: true, textures: false, layers: {}, edges: false });
    const { nan, pairs } = coplanarFaces(root, (o) => {
      for (let g = o; g; g = g.parent) if (g.name === 'open-slabs') return true;
      return false;
    });
    assert.equal(nan, 0);
    assert.deepEqual(pairs, []);
    assert.deepEqual(checkProject(p).filter((i) => i.level === 'error').map((i) => i.title), []);
  });
}

test('прогулка: по террасе уступа можно ходить, у края — ограда, двор — под открытым небом', () => {
  const p = CASES.уступы();
  const world = new CollisionWorld(p);
  const base = levelElevation(p, p.levels[1].id);
  const at = (x, y, kind) => world.solids.filter((s) => s.kind === kind && pointInPolygon({ x, y }, s.poly) && !(s.holes || []).some((h) => pointInPolygon({ x, y }, h)));
  assert.ok(at(-9.2, 0, 'floor').some((s) => Math.abs(s.y1 - base) < 0.01), 'под ногами настил');
  assert.ok(at(-10, 0.05, 'rail').some((s) => s.y0 < base + 0.1 && s.y1 > base + 1), 'на краю ограда');
  const q = CASES.двор();
  const yard = new CollisionWorld(q);
  assert.ok(!yard.solids.some((s) => s.kind === 'floor' && !s.site && pointInPolygon({ x: 0, y: 0 }, s.poly) && !(s.holes || []).some((h) => pointInPolygon({ x: 0, y: 0 }, h))), 'во дворе пола нет');
  assert.ok(yard.roofs.every((r) => r.above.some((a) => pointInPolygon({ x: 0, y: 0 }, a))), 'и крыши тоже');
});

test('смета и проверка знают о террасах, нависании и дворе', () => {
  const rows = (p) => computeEstimate(p).sections.flatMap((s) => s.rows);
  const has = (p, key) => rows(p).find((r) => r.key === key)?.qty || 0;
  const p = CASES.уступы();
  assert.ok(has(p, 'terrace_deck') > 100 && has(p, 'terrace_rail') > 150);
  assert.ok(has(CASES['круглый угол и нависание'](), 'soffit') > 40);
  const q = CASES.двор();
  assert.equal(levelYards(q, q.levels[0].id).length, 1);
  q.items.push(createItem(SITE_LEVEL, 'bench', 0, 0));
  assert.ok(!checkProject(q).some((i) => /внутри дома|заходит в дом/.test(i.title)), 'скамейка во дворе — не в доме');
  // мебель на террасе — не «вне дома»
  const t = CASES.уступы();
  t.items.push(createItem(t.levels[1].id, 'chair', -9.2, 0));
  assert.ok(openSlabs(t, t.levels[1].id).area > 0);
  assert.ok(!checkProject(t).some((i) => /вне дома|вне комнат/.test(i.title)));
});
