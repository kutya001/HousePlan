/** «Убрать, что мешает»: спрятанное не видно и сквозь него можно пройти, проект не меняется. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { HiddenObjects, hideGroup } from '../../js/view3d/HiddenObjects.js';
import { CollisionWorld } from '../../js/view3d/character/CollisionWorld.js';
import { buildHousePreset } from '../../js/model/presets.js';
import { SITE_LEVEL } from '../../js/model/project.js';
import { EventBus } from '../../js/core/EventBus.js';

function setup(walking = true) {
  const project = buildHousePreset('house2');
  const root = new THREE.Group();
  const mesh = (kind, id) => {
    const g = new THREE.Group();
    g.userData.ref = { kind, id };
    const m = new THREE.Mesh();
    g.add(m);
    root.add(g);
    return m;
  };
  const settings = { walkHide: '' };
  const bus = new EventBus();
  const app = { bus, project, state: { settings, setSetting: (k, v) => (settings[k] = v), clearSelection() {} } };
  const view = { app, root, character: { active: walking, refreshWorld() {} } };
  view.hidden = new HiddenObjects(view);
  return { project, view, hidden: view.hidden, mesh, bus, settings };
}

test('спрятать: сетка исчезает, вместе со стеной — её окна; «показать» возвращает всё', () => {
  const { project, hidden, mesh } = setup();
  const o = project.openings[0];
  const wall = mesh('wall', o.wallId);
  const opening = mesh('opening', o.id);
  const other = mesh('wall', project.walls.find((w) => w.id !== o.wallId).id);
  hidden.hide([{ kind: 'wall', id: o.wallId }]);
  assert.deepEqual([wall.visible, opening.visible, other.visible], [false, false, true]);
  assert.equal(hidden.count, 1);
  hidden.showAll();
  assert.deepEqual([wall.visible, opening.visible], [true, true]);
  // то, что спрятал кто-то другой (например, предмет «в руке»), не показываем
  other.visible = false;
  hidden.apply();
  assert.equal(other.visible, false);
});

test('пол, лестницу и участок спрятать нельзя', () => {
  const { hidden, project } = setup();
  hidden.hide([{ kind: 'room', id: project.rooms[0].id }, { kind: 'stair', id: 'x' }, { kind: 'site', id: 'site' }]);
  assert.equal(hidden.keys.size, 0);
});

test('группы «Мебель», «Двери», «Сад» действуют только в прогулке и запоминаются', () => {
  const { project, view, hidden, settings } = setup();
  const item = project.items.find((i) => hideGroup({ kind: 'item', id: i.id }, i) === 'furniture');
  const ref = { kind: 'item', id: item.id };
  hidden.toggleGroup('furniture');
  assert.equal(settings.walkHide, 'furniture');
  assert.ok(hidden.has(ref));
  view.character.active = false;
  assert.equal(hidden.has(ref), false, 'после прогулки мебель на месте');
  hidden.toggleGroup('furniture');
  assert.equal(settings.walkHide, '');
  const kinds = new Set(project.items.map((i) => hideGroup({ kind: 'item', id: i.id }, i)));
  assert.ok(kinds.has('furniture'));
  for (const i of project.items.filter((x) => x.levelId === SITE_LEVEL)) assert.notEqual(hideGroup({ kind: 'item', id: i.id }, i), 'furniture');
});

test('сквозь спрятанное можно пройти, пол остаётся', () => {
  const { project, hidden } = setup();
  const kinds = (w) => w.solids.reduce((m, s) => ((m[s.kind] = (m[s.kind] || 0) + 1), m), {});
  const was = kinds(new CollisionWorld(project));
  hidden.toggleGroup('furniture');
  hidden.toggleGroup('doors');
  hidden.toggleGroup('garden');
  const now = kinds(new CollisionWorld(project, { skip: (r) => hidden.has(r) }));
  assert.ok(was.door > 0 && was.item > 0);
  assert.equal(now.door || 0, 0);
  assert.ok((now.item || 0) < was.item / 4, `${was.item} → ${now.item}`);
  assert.equal(now.wall, was.wall);
  assert.equal(now.stair, was.stair);
});
