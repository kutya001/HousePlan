/** Дневной свет в комнатах, листва из карточек, линии на фасаде. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { daylightMap, daylightKey } from '../../js/geometry/daylight.js';
import { applyDaylight, daylightAtPoint, keepDaylight } from '../../js/view3d/daylight.js';
import { buildScene } from '../../js/view3d/SceneBuilder.js';
import { buildItem } from '../../js/view3d/builders/buildItems.js';
import { mat } from '../../js/view3d/materials.js';
import { buildHousePreset, HOUSE_PRESETS } from '../../js/model/presets.js';
import { createEmptyProject, levelElevation } from '../../js/model/project.js';
import { createItem, createOpening, createRoom, createWall } from '../../js/model/factories.js';
import { CATALOG } from '../../js/model/catalog.js';

const OPTS = { cutaway: false, roofs: true, furniture: true, edges: true, layers: {} };

/** Две комнаты 4×4 рядом; окно только в левой (на юг). */
function twoRooms() {
  const p = createEmptyProject();
  const l = p.levels[0].id;
  const P = (x, y) => ({ x, y });
  const w = (a, b, t = 0.4) => p.walls[p.walls.push(createWall(l, a, b, { thickness: t })) - 1];
  w(P(-4, -2), P(4, -2));
  w(P(4, -2), P(4, 2));
  const south = w(P(4, 2), P(-4, 2));
  w(P(-4, 2), P(-4, -2));
  const mid = w(P(0, -2), P(0, 2), 0.12);
  p.openings.push(createOpening(south.id, 'window', { t: 6, width: 1.8, height: 1.4, sill: 0.9 }));
  p.rooms.push(createRoom(l, [P(-4, -2), P(0, -2), P(0, 2), P(-4, 2)], {}), createRoom(l, [P(0, -2), P(4, -2), P(4, 2), P(0, 2)], {}));
  return { p, mid };
}
const at = (m, x, y) => m.data[Math.floor((y - m.minY) / m.cell) * m.nx + Math.floor((x - m.minX) / m.cell)] / 255;

test('дневной свет: у окна светлее, без окна темно, снаружи — полный', () => {
  const { p, mid } = twoRooms();
  const m = daylightMap(p);
  assert.ok(at(m, -2, 1.2) > at(m, -2, -1.2) + 0.2, 'у окна не светлее, чем в глубине');
  assert.ok(at(m, 2, 0) < 0.05, `в комнате без окна ${at(m, 2, 0)}`);
  assert.equal(at(m, -2, 2.9), 1);
  assert.ok(Math.max(...[-3, -2, -1].map((x) => at(m, x, 1.4))) < 0.8, 'в комнате не светлее улицы');
  // арка в перегородке пускает свет, глухая дверь — нет
  p.openings.push(createOpening(mid.id, 'door', { t: 3, width: 0.9, height: 2.1, style: 'single' }));
  assert.ok(at(daylightMap(p), 1, 1.2) < 0.05);
  p.openings.pop();
  p.openings.push(createOpening(mid.id, 'arch', { t: 3, width: 1.4, height: 2.2 }));
  assert.ok(at(daylightMap(p), 1, 1) > 0.05, 'свет не прошёл в арку');
});

test('дневной свет: мебель карту не меняет, окно — меняет; все дома считаются', () => {
  const { p } = twoRooms();
  const k = daylightKey(p);
  p.items.push(createItem(p.levels[0].id, 'sofa', -2, 0));
  assert.equal(daylightKey(p), k);
  p.openings[0].width = 1;
  assert.notEqual(daylightKey(p), k);
  assert.equal(daylightMap(createEmptyProject()), null);
  for (const h of HOUSE_PRESETS) {
    const q = buildHousePreset(h.id);
    const m = daylightMap(q);
    assert.equal(m.data.length, m.nx * m.ny * q.levels.length);
    assert.ok(m.nx <= 161 && m.ny <= 161);
  }
});

test('дневной свет в сцене: этажи — на своих копиях материалов, крыша и участок — нет', () => {
  const p = buildHousePreset('house2');
  const root = buildScene(p, { activeLevelId: p.levels[0].id, ...OPTS });
  applyDaylight(root, p);
  let inside = 0;
  for (const ch of root.children) {
    const indoor = ch.userData.levelIndex != null && (!ch.userData.isRoof || ch.userData.indoor);
    ch.traverse((o) => {
      if (!o.isMesh || !o.material.userData) return;
      if (!indoor) assert.ok(!o.material.userData.daylight, 'комнатный свет на крыше или участке');
      else if (o.material.userData.daylight) inside++;
    });
  }
  assert.ok(inside > 20);
  // исходный материал из кэша не тронут: им рисуются картинки каталога
  const base = mat('#123456');
  assert.ok(!base.userData.daylight);
  const y = levelElevation(p, p.levels[0].id) + 1.5;
  assert.equal(daylightAtPoint(new THREE.Vector3(500, y, 0)), 1);
  assert.equal(daylightAtPoint(new THREE.Vector3(0, 50, 0)), 1);
  const from = { userData: { daylight: true } };
  assert.ok(keepDaylight(new THREE.MeshStandardMaterial(), from).userData.daylight);
});

test('листва: деревья в своих габаритах, без NaN, картинка одинакова при каждой сборке', () => {
  for (const type of ['tree', 'fruit_tree', 'conifer', 'bush', 'plant']) {
    const c = CATALOG.find((x) => x.type === type);
    const make = () => buildItem({ ...c, id: 'x', x: 0, y: 0, rotation: 0 }, 0, 0);
    const a = make();
    const box = new THREE.Box3().setFromObject(a);
    assert.ok(box.max.x <= c.w / 2 + 0.06 && box.min.x >= -c.w / 2 - 0.06 && box.max.z <= c.d / 2 + 0.06, `${type}: вылез за габарит ${JSON.stringify(box)}`);
    assert.ok(box.max.y <= c.h + 0.05 && box.min.y >= -0.05, `${type}: высота ${box.max.y}`);
    const leaf = (g) => g.children.find((m) => m.geometry.attributes.color);
    assert.ok(leaf(a), `${type}: нет листвы`);
    const pos = leaf(a).geometry.attributes.position.array;
    assert.ok(pos.length / 9 < 1600, `${type}: ${pos.length / 9} треугольников`);
    assert.ok(pos.every(Number.isFinite));
    assert.deepEqual([...pos.slice(0, 60)], [...leaf(make()).geometry.attributes.position.array.slice(0, 60)]);
  }
});

test('фасад: на стыке этажей линий нет, верхний край дома обведён', () => {
  const p = buildHousePreset('house2');
  const root = buildScene(p, { activeLevelId: p.levels[0].id, ...OPTS });
  const y1 = levelElevation(p, p.levels[1].id);
  let joint = 0;
  let any = 0;
  for (const ch of root.children.filter((c) => c.userData.levelIndex != null && !c.userData.isRoof)) {
    ch.traverse((o) => {
      if (!o.isLineSegments || o.parent.userData.ref?.kind !== 'wall') return;
      const a = o.geometry.attributes.position;
      for (let i = 0; i < a.count; i += 2) {
        any++;
        if (Math.abs(a.getY(i) - a.getY(i + 1)) < 1e-3 && Math.abs(a.getY(i) - y1) < 0.02) joint++;
      }
    });
  }
  assert.ok(any > 10);
  assert.equal(joint, 0);
});
