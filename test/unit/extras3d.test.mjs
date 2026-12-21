import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildScene } from '../../js/view3d/SceneBuilder.js';
import { buildHousePreset } from '../../js/model/presets.js';
import { createItem } from '../../js/model/factories.js';
import { groundLevel, SITE_LEVEL } from '../../js/model/project.js';
import { levelFootprints } from '../../js/geometry/roomDetect.js';
import { pointInPolygon } from '../../js/core/geometry.js';
import { terrainOf, contourLines } from '../../js/geometry/terrain.js';
import { exportOBJ, exportGLB, shortenNumbers } from '../../js/io/export3d.js';
import { toExchange, importProject } from '../../js/io/exchange.js';
import { CollisionWorld } from '../../js/view3d/character/CollisionWorld.js';

const OPTS = { roofs: true, furniture: true, textures: false, layers: {}, edges: false };
const scene = (p, extra = {}) => {
  const root = buildScene(p, { activeLevelId: p.levels[0].id, ...OPTS, ...extra });
  root.updateMatrixWorld(true);
  return root;
};
const byColor = (root, hex) => {
  const out = [];
  root.traverse((m) => m.isMesh && m.material?.color?.getHexString() === hex && out.push(m));
  return out;
};

test('потолки: белые под перекрытием и под крышей; без крыши — только под перекрытием', () => {
  const p = buildHousePreset('house2');
  const withRoof = byColor(scene(p), 'f4f2ee').length;
  const noRoof = byColor(scene(p, { roofs: false }), 'f4f2ee').length;
  assert.ok(noRoof > 0, 'под перекрытием второго этажа нет потолка');
  assert.ok(withRoof > noRoof, 'под крышей нет потолка');
});

test('шторы, жалюзи и римские шторы висят внутри дома', () => {
  for (const kind of ['curtains', 'blinds', 'roman']) {
    const p = buildHousePreset('house9');
    for (const o of p.openings) if (o.kind === 'window') Object.assign(o, { dressing: kind, dressingColor: '#123456' });
    const fps = levelFootprints(p.walls.filter((w) => w.levelId === groundLevel(p).id));
    const meshes = byColor(scene(p), '123456');
    assert.ok(meshes.length > 0, `${kind}: не построены`);
    const v = new THREE.Vector3();
    let out = 0;
    for (const m of meshes) {
      const a = m.geometry.attributes.position;
      for (let i = 0; i < a.count; i++) {
        v.fromBufferAttribute(a, i).applyMatrix4(m.matrixWorld);
        if (!fps.some((f) => pointInPolygon({ x: v.x, y: v.z }, f))) out++;
      }
    }
    assert.equal(out, 0, `${kind}: ${out} вершин снаружи дома`);
  }
});

test('экспорт: OBJ — объекты без NaN и с короткими числами, glTF — двоичный .glb', async () => {
  globalThis.FileReader ??= class {
    readAsArrayBuffer(b) {
      b.arrayBuffer().then((r) => {
        this.result = r;
        this.onloadend?.();
      });
    }
  };
  const p = buildHousePreset('banya');
  const obj = await exportOBJ(p, { textures: false });
  assert.ok((obj.match(/^o /gm) || []).length > 10);
  assert.ok(!/NaN/.test(obj));
  assert.ok(!/\d\.\d{5,}/.test(obj), 'в OBJ остались длинные дроби');
  const glb = await exportGLB(p, { textures: false });
  assert.equal(new TextDecoder().decode(new Uint8Array(glb, 0, 4)), 'glTF');
  assert.equal(shortenNumbers('v 1.234567 -0.0000001 2.5'), 'v 1.2346 0 2.5');
});

function hilly() {
  const p = buildHousePreset('house9');
  p.items.push(createItem(SITE_LEVEL, 'height_mark', 9, 14, { ground: 1.2 }));
  p.items.push(createItem(SITE_LEVEL, 'height_mark', -9, -15, { ground: -0.6 }));
  return p;
}

test('рельеф: без отметок участок ровный, с отметками — у дома ровно, у отметок их высота', () => {
  assert.equal(terrainOf(buildHousePreset('house9')), null);
  const p = hilly();
  const t = terrainOf(p);
  assert.ok(t);
  assert.equal(t.at(0, 0), 0, 'под домом земля поднялась');
  assert.ok(Math.abs(t.at(9, 14) - 1.2) < 1e-6);
  assert.ok(Math.abs(t.at(-9, -15) + 0.6) < 1e-6);
  const { lines, step } = contourLines(p);
  assert.ok(step > 0 && lines.length > 10, 'нет горизонталей');
});

test('рельеф в 3D: газон и деревья на высоте земли, отметка не видна, манекен стоит на бугре', () => {
  const p = hilly();
  p.items.push(createItem(SITE_LEVEL, 'tree', 8, 13));
  const t = terrainOf(p);
  const root = scene(p);
  const lawn = byColor(root, '8dbb6e')[0];
  const box = new THREE.Box3().setFromObject(lawn);
  assert.ok(box.max.y > 1, `газон не поднялся: ${box.max.y}`);
  assert.ok(box.min.y < -0.4, `газон не опустился: ${box.min.y}`);
  // у края ровной площадки у дома газон на нуле
  const pos = lawn.geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    if (Math.abs(pos.getX(i)) < 1 && Math.abs(pos.getZ(i)) < 1) assert.ok(Math.abs(pos.getY(i)) < 0.02);
  }
  const tree = root.children.find((c) => c.userData?.ref?.id === p.items.at(-1).id) || null;
  assert.ok(tree, 'дерево не найдено');
  const tb = new THREE.Box3().setFromObject(tree);
  assert.ok(Math.abs(tb.min.y - t.at(8, 13)) < 0.3, `дерево не на земле: ${tb.min.y}`);
  let marks = 0;
  root.traverse((o) => o.userData?.ref?.kind === 'item' && p.items.find((i) => i.id === o.userData.ref.id)?.type === 'height_mark' && marks++);
  assert.equal(marks, 0, 'отметка высоты видна в 3D');
  const world = new CollisionWorld(p);
  // земля под ногами — там, где нет объектов участка
  let checked = 0;
  for (const [x, z] of [[9, 14], [-9, -15], [10, 15], [-10, -16], [8.5, 15.5]]) {
    const sup = world.supportAt(x, z, 5);
    if (sup.solid) continue;
    assert.ok(Math.abs(sup.y - t.at(x, z)) < 1e-6, `манекен на ${sup.y}`);
    assert.ok(Math.abs(sup.y) > 0.3);
    checked++;
  }
  assert.ok(checked > 0);
});

test('рельеф: отметки высот переживают обмен через JSON', () => {
  const p = hilly();
  const back = importProject(JSON.parse(JSON.stringify(toExchange(p)))).project;
  const marks = back.items.filter((i) => i.type === 'height_mark');
  assert.deepEqual(marks.map((m) => m.ground).sort(), [-0.6, 1.2]);
});
