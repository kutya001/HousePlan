/** Классический декор, крыша вокруг башенки, кирпичная ограда и особняк 16×16. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { importProject, toExchange } from '../../js/io/exchange.js';
import { checkProject } from '../../js/model/validate.js';
import { FENCE_TYPES, fenceOf, setFenceType } from '../../js/model/fence.js';
import { COLORS } from '../../js/model/defaults.js';
import { createEmptyProject, levelElevation, levelTop, normalizeProject } from '../../js/model/project.js';
import { createItem } from '../../js/model/factories.js';
import { levelFootprints } from '../../js/geometry/roomDetect.js';
import { buriedOverhang, storeysAbove } from '../../js/geometry/roofClip.js';
import { pointInPolygon, distToPolygonEdges, bboxOf } from '../../js/core/geometry.js';
import { buildRoof } from '../../js/view3d/builders/buildRoof.js';
import { buildFence } from '../../js/view3d/builders/buildFence.js';
import { CollisionWorld } from '../../js/view3d/character/CollisionWorld.js';

// образец — первый вариант особняка, со скатной крышей; дом в библиотеке владелец меняет сам (сейчас там терраса)
const villa = () => importProject(readFileSync(new URL('../fixtures/osobnyak-skatnaya-krysha.houseplan-ai.json', import.meta.url), 'utf8')).project;
const footprint = (p, i) => levelFootprints(p.walls.filter((w) => w.levelId === p.levels[i].id));

function points(root, fn) {
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    if (!o.isMesh) return;
    const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry;
    const q = g.attributes.position;
    for (let i = 0; i < q.count; i += 3) {
      const v = [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(q, i + k).applyMatrix4(o.matrixWorld));
      fn(v[0].clone().add(v[1]).add(v[2]).divideScalar(3));
      v.forEach(fn);
    }
  });
}

test('особняк: размеры, снятые с фото, держатся', () => {
  const p = villa();
  const bb = bboxOf(footprint(p, 0).flat());
  const near = (v, want, what) => assert.ok(Math.abs(v - want) < 0.06, `${what}: ${v.toFixed(2)} вместо ${want}`);
  near(bb.maxX - bb.minX, 19.9, 'длина с портиком');
  near(bb.maxY - bb.minY, 18.5, 'ширина с выступом');
  const tower = bboxOf(footprint(p, 2).flat());
  near(tower.maxX - tower.minX, 10, 'башенка, длина');
  near(tower.maxY - tower.minY, 6.5, 'башенка, ширина');
  near(levelElevation(p, p.levels[1].id), 5.6, 'пол второго этажа');
  near(levelTop(p, p.levels[1].id), 10.85, 'верх стен второго этажа');
  near(levelTop(p, p.levels[2].id), 14.45, 'верх стен башенки');
});

test('крыша нижнего этажа не проходит сквозь башенку, свесы врезанных крыш не торчат в комнатах', () => {
  const p = villa();
  const [tower] = footprint(p, 2);
  const [floor2] = footprint(p, 1);
  const ceiling = levelElevation(p, p.levels[1].id) + p.levels[1].height;
  const lower = p.roofs.filter((r) => r.levelId === p.levels[1].id);
  assert.equal(lower.length, 4);
  assert.ok(lower.every((r) => storeysAbove(p, r).length === 1));
  assert.ok(lower.some((r) => buriedOverhang(p, r).length));
  for (const r of lower) {
    points(buildRoof(p, r), (q) => {
      const at = { x: q.x, y: q.z };
      if (pointInPolygon(at, tower)) assert.ok(distToPolygonEdges(at, tower) < 0.2, `крыша внутри башенки ${JSON.stringify(q)}`);
      if (pointInPolygon(at, floor2) && distToPolygonEdges(at, floor2) > 0.6) assert.ok(q.y > ceiling, `крыша ниже потолка ${JSON.stringify(q)}`);
    });
  }
  // и головой о невидимый скат в башенке не ударишься
  const w = new CollisionWorld(p);
  const base = levelElevation(p, p.levels[2].id);
  assert.ok(w.headroom(3, -1, base) > 3);
});

test('лоджия: ограждение в открытом проёме верхнего этажа — не ошибка, внизу — ошибка', () => {
  const p = villa();
  assert.deepEqual(checkProject(p).map((i) => i.title), []);
  const wallOf = (o) => p.walls.find((w) => w.id === o.wallId);
  const loggia = p.openings.filter((o) => o.kind === 'arch' && wallOf(o).kind === 'exterior');
  assert.equal(loggia.length, 7);
  assert.ok(loggia.every((o) => wallOf(o).levelId === p.levels[1].id));
  const porch = p.walls.find((w) => w.levelId === p.levels[0].id && w.kind === 'exterior' && p.openings.some((o) => o.wallId === w.id && o.kind === 'door' && o.style === 'double'));
  const rail = createItem(p.levels[0].id, 'railing', porch.x1 + 0.05, (porch.y1 + porch.y2) / 2, { rotation: 90, w: 1.2 });
  p.items.push(rail);
  assert.ok(checkProject(p).some((i) => i.id.startsWith('idoor:') && i.refs.some((r) => r.id === rail.id)));
});

test('декор и цвет забора: по умолчанию выключены, переживают обмен', () => {
  assert.equal(createEmptyProject().facadeDecor, 'none');
  assert.equal(normalizeProject({ ...createEmptyProject(), facadeDecor: 'готика' }).facadeDecor, 'none');
  assert.ok(!('facadeDecor' in toExchange(createEmptyProject())));
  const out = toExchange(villa());
  assert.equal(out.facadeDecor, 'classic');
  assert.equal(out.site.fenceType, 'masonry');
  assert.equal(out.site.fenceColor, villa().site.fence.color);
  const back = importProject(JSON.stringify(out)).project;
  assert.equal(back.facadeDecor, 'classic');
  assert.equal(back.site.fence.color, villa().site.fence.color);
});

test('вид забора меняет и цвет, пока его не выбрали сами', () => {
  const site = createEmptyProject().site;
  assert.equal(fenceOf(site).color, COLORS.fence);
  setFenceType(site, 'masonry');
  assert.equal(site.fence.color, FENCE_TYPES.masonry.color);
  setFenceType(site, 'mesh');
  assert.equal(site.fence.color, FENCE_TYPES.mesh.color);
  site.fence.color = '#123456';
  setFenceType(site, 'masonry');
  assert.equal(site.fence.color, '#123456');
});

test('кирпичная ограда: заданной высоты с колпаками, размыкается под ворота', () => {
  const p = villa();
  const group = buildFence(p);
  const box = new THREE.Box3().setFromObject(group);
  assert.ok(box.max.y > p.site.fence.height && box.max.y < p.site.fence.height + 0.4);
  const gate = p.items.find((i) => i.type === 'gate_swing');
  points(group, (q) => assert.ok(!(Math.abs(q.z - gate.y) < 0.3 && Math.abs(q.x - gate.x) < gate.w / 2 - 0.35), 'стена в проёме ворот'));
});
