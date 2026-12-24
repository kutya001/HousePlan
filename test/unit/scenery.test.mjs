import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildScene } from '../../js/view3d/SceneBuilder.js';
import { buildHousePreset } from '../../js/model/presets.js';
import { lawnSpots, buildMountains, ridgeHeight, buildFarTrees } from '../../js/view3d/scenery.js';
import { levelFootprints } from '../../js/geometry/roomDetect.js';
import { pointInPolygon } from '../../js/core/geometry.js';
import { groundLevel } from '../../js/model/project.js';
import { exportOBJ } from '../../js/io/export3d.js';

const OPTS = { roofs: true, furniture: true, textures: false, layers: {}, edges: false };

test('трава растёт на газоне: не в доме, не на дорожках и одинаково при каждой сборке', () => {
  const p = buildHousePreset('house2');
  const a = lawnSpots(p, 3);
  const b = lawnSpots(p, 3);
  assert.ok(a.length > 1000, `пучков ${a.length}`);
  assert.deepEqual(a.slice(0, 20), b.slice(0, 20), 'расстановка меняется между сборками');
  const fps = levelFootprints(p.walls.filter((w) => w.levelId === groundLevel(p).id));
  const paved = p.zones.filter((z) => z.material !== 'lawn');
  for (const s of a) {
    assert.ok(pointInPolygon(s, p.site.boundary), 'трава за забором');
    assert.ok(!fps.some((f) => pointInPolygon(s, f)), 'трава в доме');
    assert.ok(!paved.some((z) => pointInPolygon(s, z.points)), 'трава на дорожке');
  }
});

test('окружение: трава, перелески и горы строятся без NaN, клик сквозь них проходит, в выгрузку не идут', async () => {
  const p = buildHousePreset('house2');
  const root = buildScene(p, { activeLevelId: p.levels[0].id, ...OPTS });
  const lawn = root.getObjectByName('lawn-detail');
  const far = root.getObjectByName('far-trees');
  assert.ok(lawn && far, 'окружения нет в сцене');
  const mountains = buildMountains();
  const m = new THREE.Matrix4();
  for (const g of [lawn, far, mountains]) {
    g.traverse((o) => {
      if (!o.isMesh) return;
      for (const v of o.geometry.attributes.position.array) assert.ok(Number.isFinite(v));
      if (o.isInstancedMesh) for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, m);
        for (const v of m.elements) assert.ok(Number.isFinite(v));
      }
      const hits = [];
      o.raycast(new THREE.Raycaster(new THREE.Vector3(0, 50, 0), new THREE.Vector3(0, -1, 0)), hits);
      assert.equal(hits.length, 0, 'окружение перехватывает клик');
    });
  }
  // перелески — только за участком
  const b = p.site.boundary;
  far.traverse((o) => {
    if (!o.isInstancedMesh) return;
    for (let i = 0; i < o.count; i++) {
      o.getMatrixAt(i, m);
      const pos = new THREE.Vector3().setFromMatrixPosition(m);
      assert.ok(!pointInPolygon({ x: pos.x, y: pos.z }, b), 'дерево перелеска на участке');
    }
  });
  // горы: на юге выше, чем на севере (как Ала-Тоо у Бишкека)
  assert.ok(ridgeHeight(Math.PI / 2) > ridgeHeight(-Math.PI / 2));
  const obj = await exportOBJ(p, { textures: false });
  const objects = (obj.match(/^o /gm) || []).length;
  const plain = buildScene(p, { activeLevelId: p.levels[0].id, ...OPTS, scenery: false });
  let meshes = 0;
  plain.traverse((o) => o.isMesh && !o.isLine && meshes++);
  assert.ok(objects <= meshes, 'в OBJ попало окружение');
  assert.ok(buildFarTrees(p, 'low').getObjectByProperty('isInstancedMesh', true).count < buildFarTrees(p, 'high').getObjectByProperty('isInstancedMesh', true).count);
});

test('дальний лес стоит на земле, а не висит за её краем', () => {
  for (const q of ['low', 'medium']) {
    const p = buildHousePreset('house2');
    const site = buildScene(p, OPTS).getObjectByName('site');
    const land = new THREE.Box3();
    for (const o of site.children) if (o.isMesh) land.expandByObject(o);
    const m = new THREE.Matrix4();
    const at = new THREE.Vector3();
    for (const im of buildFarTrees(p, q).children.filter((o) => o.isInstancedMesh))
      for (let i = 0; i < im.count; i++) {
        im.getMatrixAt(i, m);
        at.setFromMatrixPosition(m);
        assert.ok(at.x > land.min.x && at.x < land.max.x && at.z > land.min.z && at.z < land.max.z, `${q}: ${at.x.toFixed(0)}, ${at.z.toFixed(0)}`);
      }
  }
});
