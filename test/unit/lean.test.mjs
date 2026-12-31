/** Наклонные наружные стены: оболочка без щелей, окна и перегородки, прогулка, смета, обмен, подгонка этажа. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { bboxOf, dist, insetPolygon, pointInPolygon, polygonArea } from '../../js/core/geometry.js';
import { solidShadow } from '../../js/geometry/convexSolid.js';
import { leanProblem, levelLean, topShape, topWalls } from '../../js/geometry/lean.js';
import { openSlabs } from '../../js/geometry/openSlabs.js';
import { computeWallGeometry } from '../../js/geometry/wallGeometry.js';
import { fromExchange, toExchange } from '../../js/io/exchange.js';
import { computeEstimate } from '../../js/model/estimate.js';
import { createItem, createOpening, createWall } from '../../js/model/factories.js';
import { leanIssues, setLevelLean, setWallLean } from '../../js/model/leanFit.js';
import { levelShape, previewLosses, transformFloors, withRoofs } from '../../js/model/massing.js';
import { addFloorLevel, setAutoRoofs } from '../../js/model/operations.js';
import { buildHousePreset } from '../../js/model/presets.js';
import { createEmptyProject, levelElevation, levelWallHeight, normalizeProject } from '../../js/model/project.js';
import { addStackedShape } from '../../js/model/shapes.js';
import { checkProject } from '../../js/model/validate.js';
import { sectionCuts } from '../../js/app/drawings.js';
import { CollisionWorld } from '../../js/view3d/character/CollisionWorld.js';
import { buildScene } from '../../js/view3d/SceneBuilder.js';
import { coplanarFaces } from '../support/coplanar.mjs';

const box = (x0, y0, x1, y1) => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
const SHOW = { roofs: true, furniture: true, textures: false, layers: {}, edges: false };

function tower(floors, { type = 'aerated', shape = 'rect' } = {}) {
  const p = createEmptyProject('Башня');
  p.site.boundary = box(-30, -30, 30, 30);
  addStackedShape(p, p.levels[0].id, -10, -8, 20, 16, { shape, floors, roof: 'flat', type });
  return p;
}
/** Дом 20 × 16 с перегородкой поперёк, окном и дверью на каждом этаже. */
function furnished(floors = 2) {
  const p = tower(floors);
  for (const l of p.levels) {
    const south = p.walls.find((w) => w.levelId === l.id && w.y1 > 7.9 && w.y2 > 7.9);
    p.openings.push(createOpening(south.id, 'window', { t: 5, width: 3, height: 1.5, sill: 0.8 }), createOpening(south.id, 'door', { t: 14, width: 1, height: 2.1, sill: 0 }));
    p.walls.push(createWall(l.id, { x: 0, y: -8 }, { x: 0, y: 8 }, { kind: 'interior', thickness: 0.12 }));
  }
  return p;
}
const lean = (p, mode, inset) => transformFloors(p, { from: p.levels[0].id, to: p.levels.at(-1).id, lean: mode, inset });
const CASES = {
  пирамида: () => [furnished(3), 'sides', 1],
  'раскрывается кверху': () => [furnished(3), 'sides', -0.8],
  огранённая: () => [tower(4), 'facets', 1],
  'Г-образная, внутрь': () => [tower(3, { shape: 'L' }), 'sides', 0.7],
  'Г-образная, наружу': () => [tower(3, { shape: 'L' }), 'sides', -0.7],
};

for (const [name, make] of Object.entries(CASES)) {
  test(`наклонные стены: ${name} — без NaN и совпадающих граней, оболочка сплошная, этажи сходятся`, () => {
    const [p, mode, inset] = make();
    assert.ok(lean(p, mode, inset));
    const { nan, pairs } = coplanarFaces(buildScene(p, { ...SHOW, activeLevelId: p.levels.at(-1).id }), () => true, { slanted: true });
    assert.equal(nan, 0);
    // у земли крыльцо лежит на отмостке и у обычных домов — это не про стены
    assert.deepEqual(pairs.filter((q) => q.y > 0.05), []);
    assert.deepEqual(checkProject(p).filter((i) => i.level === 'error').map((i) => i.title), []);
    p.levels.forEach((level, i) => {
      const l = levelLean(p, level.id);
      assert.ok(l, level.name);
      const geoms = [...computeWallGeometry(p.walls.filter((w) => w.levelId === level.id)).values()].filter((g) => l.edgeOf(g.wall.id));
      const h = levelWallHeight(level);
      // на любой высоте куски стен вместе — ровно кольцо между наружной и внутренней гранью: ни щелей, ни нахлёста
      for (const k of [0.02, 0.35, 0.7, 0.98]) {
        const y = l.base + h * k;
        const real = geoms.reduce((s, g) => s + l.wallSolids(g, [], h).reduce((q, { solid }) => q + polygonArea(solidShadow(solid, y, y + 1e-7)), 0), 0);
        const ring = l.contour(k).reduce((s, c) => s + polygonArea(insetPolygon(c, c.map(() => -0.2))) - polygonArea(insetPolygon(c, c.map(() => 0.2))), 0);
        assert.ok(Math.abs(real - ring) < 0.01, `${level.name}, ${k}: ${real.toFixed(3)} и ${ring.toFixed(3)}`);
      }
      const next = p.levels[i + 1];
      if (!next) return;
      const [top, floor] = [topShape(p, level.id)[0].outer, levelShape(p, next.id)[0].outer];
      assert.equal(top.length, floor.length);
      for (const c of top) assert.ok(floor.some((q) => dist(c, q) < 0.01), 'угол верха — угол пола следующего этажа');
      assert.ok(!openSlabs(p, next.id)?.decks.length, 'ни уступа, ни нависания');
    });
  });
}

test('перегородка достаёт до наклонной стены на любой высоте и не выходит за неё', () => {
  for (const inset of [1, -0.8]) {
    const p = furnished(2);
    lean(p, 'sides', inset);
    const level = p.levels[0];
    const l = levelLean(p, level.id);
    const h = levelWallHeight(level);
    const g = [...computeWallGeometry(p.walls.filter((w) => w.levelId === level.id)).values()].find((x) => x.wall.kind === 'interior');
    const solids = l.wallSolids(g, [], h);
    for (const k of [0.05, 0.5, 0.95]) {
      const b = bboxOf(solids.flatMap(({ solid }) => solidShadow(solid, l.base + h * k, l.base + h * k + 1e-7)));
      const inner = 8 - inset * k - 0.2; // внутренняя грань на этой высоте
      for (const end of [-b.minY, b.maxY]) assert.ok(end > inner && end < inner + 0.01, `${inset}, ${k}: ${end} у ${inner}`);
    }
  }
});

test('окно и дверь кренятся вместе со стеной, проём в стене — на том же месте', () => {
  const p = furnished(1);
  setLevelLean(p.levels[0], -1.2);
  const l = levelLean(p, p.levels[0].id);
  const root = buildScene(p, { ...SHOW, activeLevelId: p.levels[0].id });
  root.updateMatrixWorld(true);
  let seen = 0;
  root.traverse((o) => {
    if (!o.isMesh || o.userData.ref?.kind !== 'opening') return;
    seen++;
    const v = o.geometry.attributes.position;
    for (let i = 0; i < v.count; i++) {
      const q = o.position.clone().fromBufferAttribute(v, i).applyMatrix4(o.matrixWorld);
      const wall = 8 - (1.2 * (q.y - l.base)) / l.H;
      assert.ok(Math.abs(q.z - wall) < 0.45, `${q.z} у стены ${wall}`);
    }
  });
  assert.ok(seen > 3);
});

test('прогулка: сквозь наклонную стену не пройти, в воздух не упереться, в открытую дверь — можно', () => {
  const p = furnished(1);
  setLevelLean(p.levels[0], -1.5);
  const base = levelElevation(p, p.levels[0].id);
  const world = new CollisionWorld(p, { doorPassable: () => true });
  const body = (z, y0, y1, x = 5) => world.resolve(x, z, 0.25, base + y0, base + y1);
  assert.ok(body(7.3, 0.3, 1.7).z < 7.3 - 0.2, 'голова у завалившейся внутрь стены');
  assert.equal(body(7.3, 0.01, 0.3).z, 7.3, 'у ног стена ещё далеко');
  assert.equal(body(8.05, 2.4, 2.8).z, 8.05, 'снаружи наверху стены уже нет');
  assert.ok(world.wallBetween({ x: 5, z: 6 }, { x: 5, z: 9 }, base + 0.3, base + 1.7));
  const door = p.openings.find((o) => o.kind === 'door');
  const w = p.walls.find((x) => x.id === door.wallId);
  const x = w.x1 + Math.sign(w.x2 - w.x1) * door.t;
  for (let z = 6; z < 9; z += 0.1) assert.equal(body(z, 0.3, 1.7, x).contacts.length, 0, `в дверях, ${z.toFixed(1)}`);
  const out = furnished(1);
  setLevelLean(out.levels[0], 1.5);
  const wide = new CollisionWorld(out);
  assert.equal(wide.resolve(5, 8, 0.25, base + 1.7, base + 2.1).z, 8, 'где была бы отвесная стена — пусто');
  assert.ok(wide.resolve(5, 8.9, 0.25, base + 1.7, base + 2.1).contacts.length);
});

test('смета: отделка — по скату, кладка — по средней длине; без наклона цифры прежние', () => {
  const p = tower(1);
  const qty = (q, key) => computeEstimate(q).sections.flatMap((s) => s.rows).find((r) => r.key === key).qty;
  const H = levelWallHeight(p.levels[0]);
  const flat = qty(p, 'wall_ext');
  setLevelLean(p.levels[0], -1.5);
  const mean = 72 - 4 * 1.5; // периметр 72 м, наверху на 8 × 1,5 м короче
  assert.ok(Math.abs(qty(p, 'wall_ext') - (flat * mean) / 72) < 0.05);
  assert.ok(Math.abs(qty(p, 'facade') - mean * Math.hypot(H, 1.5)) < 0.1);
  setLevelLean(p.levels[0], 0);
  assert.equal(qty(p, 'wall_ext'), flat);
});

test('поле lean: файл, обмен и места, где наклона не бывает', () => {
  const p = tower(2);
  setLevelLean(p.levels[0], 0.6);
  const side = p.walls.find((w) => w.levelId === p.levels[0].id);
  setWallLean(p, side, 0);
  const back = fromExchange(toExchange(p)).project;
  assert.equal(back.levels[0].lean, 0.6);
  assert.equal(back.walls.filter((w) => w.lean === 0).length, 1);
  assert.deepEqual(topShape(back, back.levels[0].id)[0].outer.length, 4);
  const raw = structuredClone(p);
  raw.levels[0].lean = 99;
  raw.levels[1].lean = 'вбок';
  assert.deepEqual(normalizeProject(raw).levels.map((l) => l.lean), [3, undefined]);
  raw.levels[0].lean = 1;
  raw.levels[0].kind = 'basement';
  const cellar = normalizeProject(raw);
  assert.ok(!('lean' in cellar.levels[0]) && cellar.walls.every((w) => !('lean' in w)));
  const plain = tower(2);
  assert.ok(!JSON.stringify(toExchange(plain)).includes('lean'));
  assert.equal(levelLean(plain, plain.levels[0].id), null);
  assert.deepEqual(topWalls(plain, plain.levels[0].id), plain.walls.filter((w) => w.levelId === plain.levels[0].id));
});

test('невозможный наклон: стены остаются отвесными, проверка объясняет почему', () => {
  const p = createEmptyProject('Узкий');
  addStackedShape(p, p.levels[0].id, 0, 0, 4, 10, { shape: 'rect', floors: 1, roof: 'none', type: 'aerated' });
  setLevelLean(p.levels[0], -2.5);
  assert.equal(levelLean(p, p.levels[0].id), null);
  assert.match(leanProblem(p, p.levels[0]), /меньше/);
  assert.ok(checkProject(p).some((i) => i.level === 'error' && i.title === 'Наклон стен не получается'));
});

test('окно, которому наверху тесно, замечает проверка, а «Форма этажей» сужает; предпросмотр считает те же потери', async () => {
  const p = buildHousePreset('house2', {});
  const q = p.project || p;
  const opts = { from: q.levels[0].id, to: q.levels.at(-1).id, lean: 'sides', inset: 0.7 };
  const seen = await new Promise((done) => previewLosses(q, opts, done));
  const { lost } = transformFloors(q, opts);
  assert.deepEqual(seen, lost);
  assert.deepEqual(checkProject(q).filter((i) => i.level === 'error').map((i) => i.title), []);
  for (const l of q.levels) {
    const bad = leanIssues(q, l.id);
    assert.equal(bad.openings.length + bad.doors.length + bad.stairs.length, 0);
  }
  const tight = tower(1);
  const south = tight.walls.find((w) => w.y1 > 7.9 && w.y2 > 7.9);
  tight.openings.push(createOpening(south.id, 'window', { t: 10, width: 19, height: 1.5, sill: 0.8 }));
  setLevelLean(tight.levels[0], -1.5);
  assert.ok(checkProject(tight).some((i) => i.title === 'Проём не помещается в наклонную стену'));
  lean(tight, 'sides', 1.5);
  assert.ok(tight.openings[0].width < 17 && tight.openings[0].width > 15);
});

test('шкаф у завалившейся стены отодвигается, картина на уходящей наружу едет за ней', () => {
  const p = tower(1);
  p.items.push(createItem(p.levels[0].id, 'wardrobe', 5, 7.45));
  const tall = p.items[0].h;
  lean(p, 'sides', 1);
  const inner = 8 - 0.2 - tall / levelWallHeight(p.levels[0]);
  assert.ok(p.items[0].y + p.items[0].d / 2 < inner + 0.01);
  const q = tower(1);
  q.items.push(createItem(q.levels[0].id, 'picture', 5, 7.78));
  lean(q, 'sides', -1);
  assert.ok(q.items[0].y > 7.9);
});

test('крыша по контуру идёт за верхом стен, поставленная руками — нет; этаж сверху садится на верхний контур', () => {
  const p = tower(1);
  const id = p.levels[0].id;
  setAutoRoofs(p, id, { type: 'hip' });
  withRoofs(p, id, () => setLevelLean(p.levels[0], 1));
  assert.ok(Math.abs(Math.max(p.roofs[0].w, p.roofs[0].d) - 22.4) < 0.45, String(p.roofs[0].w));
  p.roofs[0].w += 3;
  const own = p.roofs[0].w;
  withRoofs(p, id, () => setLevelLean(p.levels[0], 0.5));
  assert.equal(p.roofs[0].w, own);
  const lvl = addFloorLevel(p);
  const b = bboxOf(levelShape(p, lvl.id)[0].outer);
  assert.ok(Math.abs(b.w - 21) < 0.01 && !lvl.lean, String(b.w));
});

test('разрез режет наклонную стену по её настоящей форме', () => {
  const p = tower(1);
  setLevelLean(p.levels[0], -1);
  const cuts = sectionCuts(p, { p: { x: 0, y: 0 }, n: { x: 1, y: 0 } });
  const base = levelElevation(p, p.levels[0].id);
  const wall = cuts.find((s) => s.length === 4 && s.every(([q]) => q.y > 5) && Math.min(...s.map(([, y]) => y)) >= base - 1e-6 && Math.max(...s.map(([, y]) => y)) > base + 2);
  const at = (top) => wall.filter(([, y]) => (top ? y > base + 2 : y < base + 0.1)).map(([q]) => q.y);
  assert.ok(Math.abs(Math.max(...at(false)) - 8.2) < 0.01 && Math.abs(Math.max(...at(true)) - 7.2) < 0.01);
  assert.ok(!pointInPolygon({ x: 0, y: 7.9 }, topShape(p, p.levels[0].id)[0].outer));
});
