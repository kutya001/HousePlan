/** Сборка сцены из готовых частей: результат — тот же, что с нуля, а строится только изменившееся. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { buildScene } from '../../js/view3d/SceneBuilder.js';
import { PartCache } from '../../js/view3d/PartCache.js';
import { Batcher } from '../../js/view3d/batcher.js';
import { importProject } from '../../js/io/exchange.js';
import { createItem } from '../../js/model/factories.js';
import { SITE_LEVEL } from '../../js/model/project.js';

const DIR = new URL('../../houses/', import.meta.url);
const house = (name) => importProject(readFileSync(new URL(`${name}.houseplan-ai.json`, DIR), 'utf8')).project;
const opts = (p, more = {}) => ({ activeLevelId: p.levels[0].id, cutaway: false, roofs: true, furniture: true, textures: true, layers: {}, edges: true, ...more });

/** Всё, что видно: объект проекта, материал, место и сумма координат каждой сетки. */
function print(root) {
  root.updateMatrixWorld(true);
  const out = [];
  const v = new THREE.Vector3();
  root.traverse((o) => {
    if (!o.isMesh && !o.isLineSegments) return;
    const p = o.geometry.attributes.position;
    let s = 0;
    for (let i = 0; i < p.count; i += 7) {
      v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld);
      s += v.x * 1.3 + v.y * 1.7 + v.z * 2.1;
    }
    let ref = '';
    let lvl = '';
    for (let q = o; q; q = q.parent) {
      if (!ref && q.userData.ref) ref = `${q.userData.ref.kind}:${q.userData.ref.id}`;
      if (q.parent === root) lvl = `${q.userData.levelIndex}|${!!q.userData.isRoof}|${q.visible}`;
    }
    out.push([ref, lvl, o.type, p.count, s.toFixed(2), o.isInstancedMesh ? o.count : '', o.material.color?.getHexString() || ''].join(' '));
  });
  return out.sort();
}

/** Правки, каждая — поверх предыдущих. */
const EDITS = {
  'сдвинуть стул': (p) => (p.items.find((i) => i.levelId !== SITE_LEVEL).x += 0.1),
  'удалить предмет': (p) => p.items.splice(3, 1),
  'добавить дерево': (p) => p.items.push(createItem(p.levels[0].id, 'tree', -9, 9)),
  'дымоход': (p) => p.items.push(createItem(p.levels[0].id, 'chimney', 1, 1)),
  'сдвинуть стену': (p) => (p.walls[0].thickness += 0.05),
  'расширить окно': (p) => (p.openings.find((o) => o.kind === 'window').width += 0.2),
  'дверь другая и сдвинута': (p) => Object.assign(p.openings.find((o) => o.kind === 'door'), { leaf: 'glass', t: p.openings.find((o) => o.kind === 'door').t + 0.1 }),
  'окно на верхнем этаже': (p) => {
    const up = p.levels.at(-1).id;
    p.openings.find((o) => o.kind === 'window' && p.walls.find((w) => w.id === o.wallId).levelId === up).height -= 0.1;
  },
  'удалить дверь в подвал или вход': (p) => p.openings.splice(p.openings.findIndex((o) => o.kind === 'door' && p.walls.find((w) => w.id === o.wallId).kind === 'exterior'), 1),
  'цвет стены': (p) => (p.walls[2].colorA = '#aa8866'),
  'цвет комнаты': (p) => (p.rooms[0].floor = 'tile'),
  'выше этаж': (p) => (p.levels[0].height += 0.2),
  'круче крыша': (p) => p.roofs.forEach((r) => (r.pitch = 38)),
  'выше цоколь': (p) => (p.foundation = 0.8),
  'дорожка': (p) => p.zones.push({ id: 'zz', material: 'gravel', points: [{ x: -9, y: 8 }, { x: -7, y: 8 }, { x: -7, y: 10 }, { x: -9, y: 10 }] }),
  'высота земли': (p) => p.items.push({ ...createItem(p.levels[0].id, 'height_mark', -10, -10), levelId: SITE_LEVEL, elevation: 0.5 }),
  'другой фасад': (p) => (p.facade = 'brick'),
};

test('после каждой правки сцена из готовых частей совпадает с собранной с нуля', () => {
  for (const name of ['mansardnyj-8x10', 's-podvalom-9x8']) {
    let p = house(name);
    const cache = new PartCache();
    buildScene(p, opts(p), cache);
    for (const [what, edit] of Object.entries(EDITS)) {
      p = structuredClone(p);
      edit(p);
      assert.deepEqual(print(buildScene(p, opts(p), cache)), print(buildScene(p, opts(p))), `${name}: ${what}`);
    }
    // переключатели вида
    for (const more of [{ furniture: false }, { roofs: false }, { edges: false }, { cutaway: true }, {}]) {
      assert.deepEqual(print(buildScene(p, opts(p, more), cache)), print(buildScene(p, opts(p, more))), `${name}: ${JSON.stringify(more)}`);
    }
  }
});

test('передвинули один предмет — остальные сетки прежние, перестроены только его общие', () => {
  const p = house('dvuhetazhnyj-9x9');
  const cache = new PartCache();
  const batcher = new Batcher();
  const meshes = (root) => {
    const s = new Set();
    root.traverse((o) => o.isMesh && !o.userData.batch && s.add(o));
    return s;
  };
  const a = buildScene(p, opts(p), cache);
  const one = batcher.build(a);
  const before = meshes(a);
  const q = structuredClone(p);
  const it = q.items.find((i) => i.type === 'dining_table');
  it.x += 0.2;
  batcher.release();
  const b = buildScene(q, opts(q), cache);
  const two = batcher.build(b);
  const fresh = [...meshes(b)].filter((m) => !before.has(m));
  assert.ok(fresh.length > 0 && fresh.length < 12, `заново построено сеток: ${fresh.length}`);
  assert.equal(two.before, one.before);
  assert.equal(two.after, one.after);
  assert.ok(two.kept > one.after * 0.5, `прежних общих сеток ${two.kept} из ${one.after}`);
  // вторая сборка поверх первой рисует то же, что сборка с нуля
  const clean = new Batcher();
  clean.build(buildScene(q, opts(q)));
  const sum = (x) => x.entries.reduce((s, e) => s + e.count, 0);
  assert.equal(sum(batcher), sum(clean));
});
