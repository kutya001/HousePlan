import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Batcher, HIDDEN } from '../../js/view3d/batcher.js';
import { edgeMaterial } from '../../js/view3d/materials.js';

const std = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...extra });

/** Этаж с четырьмя кубиками: два цвета с одинаковыми свойствами, один блестящий, один створка. */
function scene() {
  const root = new THREE.Group();
  const level = new THREE.Group();
  level.userData.levelIndex = 0;
  root.add(level);
  const box = (m, x) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), m);
    b.position.x = x;
    b.castShadow = true;
    level.add(b);
    return b;
  };
  const red = box(std('#ff0000'), 0);
  const blue = box(std('#0000ff'), 3);
  const steel = box(std('#cccccc', { roughness: 0.2, metalness: 0.9 }), 6);
  const door = box(std('#00ff00'), 9);
  return { root, level, red, blue, steel, door };
}

const batches = (root) => {
  const out = [];
  root.traverse((o) => o.isMesh && o.userData.batch && out.push(o));
  return out;
};

test('общая сетка: разные цвета с одинаковыми свойствами рисуются вместе, створка — сама', () => {
  const { root, red, blue, steel, door } = scene();
  const b = new Batcher();
  const { before, after } = b.build(root, new Set([door]));
  assert.equal(before, 3);
  assert.equal(after, 2, 'матовые вместе, блестящий отдельно');
  for (const m of [red, blue, steel]) assert.ok(!m.layers.test(new THREE.Layers()), 'исходная сетка камере не видна');
  assert.ok(door.layers.test(new THREE.Layers()));
  const big = batches(root).find((m) => m.geometry.index.count === 72);
  assert.ok(big && big.castShadow);
  const { position, color } = big.geometry.attributes;
  assert.ok(position.getX(30) > 2, 'второй куб стоит на своём месте');
  assert.deepEqual([color.getX(0), color.getZ(0), color.getX(30), color.getZ(30)], [1, 0, 0, 1], 'у каждого свой цвет');
});

test('общая сетка: подсвеченная, спрятанная и поехавшая детали вынимаются и возвращаются', () => {
  const { root, level, red, blue, door } = scene();
  const b = new Batcher();
  b.build(root, new Set([door]));
  const index = b.byMesh.get(red).batch.geometry.index.array;
  const drawn = () => {
    const e = b.byMesh.get(red);
    return index.slice(e.start, e.start + e.count).some((v) => v > 0);
  };
  assert.equal(b.sync(), false, 'ничего не менялось');

  const was = red.material;
  red.material = std('#ffffff');
  assert.equal(b.sync(), true);
  assert.equal(drawn(), false);
  assert.ok(red.layers.isEnabled(0), 'подсвеченная рисуется сама');
  red.material = was;
  b.sync();
  assert.ok(drawn() && red.layers.isEnabled(HIDDEN));

  red.visible = false;
  b.sync();
  assert.equal(drawn(), false);
  red.visible = true;
  b.sync();
  assert.ok(drawn());

  b.move([level], true);
  b.sync();
  assert.ok(!drawn() && blue.layers.isEnabled(0));
  b.move([level], false);
  b.sync();
  assert.ok(drawn());
});

test('общая сетка: клик попадает в исходную деталь, а не в объединённую', () => {
  const { root, red } = scene();
  new Batcher().build(root);
  const ray = new THREE.Raycaster(new THREE.Vector3(0, 0, 5), new THREE.Vector3(0, 0, -1));
  ray.layers.enableAll();
  const hits = ray.intersectObject(root, true);
  assert.equal(hits[0].object, red);
});

test('общая сетка: стекло, свечение и свои шейдеры не перекрашиваются, контуры живут с деталью', () => {
  const root = new THREE.Group();
  const add = (m, x) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), m);
    b.position.x = x;
    b.add(new THREE.LineSegments(new THREE.EdgesGeometry(b.geometry), edgeMaterial));
    root.add(b);
    return b;
  };
  const glow = std('#ffffff', { emissive: '#ffcc88' });
  const own = std('#ffffff');
  own.onBeforeCompile = () => {};
  const a = add(glow, 0);
  add(glow, 2);
  add(own, 4);
  const b = new Batcher();
  b.build(root);
  assert.equal(b.byMesh.get(a).batch.material, glow, 'лампа зажигается через свой материал');
  assert.equal(b.entries.filter((e) => e.mesh.material === own).length, 0, 'одиночка со своим шейдером рисуется сама');
  const line = b.byMesh.get(a.children[0]);
  assert.ok(line.line);
  a.visible = false;
  b.sync();
  assert.ok(line.off, 'контур спрятан вместе с деталью');
});

test('общая сетка: зеркально отражённая деталь не выворачивается наизнанку', () => {
  const root = new THREE.Group();
  const m = std('#ffffff');
  const g = new THREE.PlaneGeometry(1, 1);
  const p = new THREE.Mesh(g, m);
  p.scale.x = -1;
  root.add(p, new THREE.Mesh(g, m));
  const b = new Batcher();
  b.build(root);
  const geo = b.byMesh.get(p).batch.geometry;
  const v = (i) => new THREE.Vector3().fromBufferAttribute(geo.attributes.position, geo.index.array[i]);
  for (const s of [0, 6]) {
    const n = v(s + 1).sub(v(s)).cross(v(s + 2).sub(v(s)));
    assert.ok(n.z > 0, 'лицевая сторона смотрит туда же, куда нормаль');
  }
});

test('общая сетка: деталь, раскрашенная по вершинам, попадает к остальным и сохраняет цвета', () => {
  const root = new THREE.Group();
  const g = new THREE.PlaneGeometry(1, 1);
  g.setAttribute('color', new THREE.Float32BufferAttribute([1, 0, 0, 0, 1, 0, 0, 0, 1, 1, 1, 1], 3));
  const painted = new THREE.Mesh(g, std('#ffffff', { vertexColors: true }));
  const plain = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), std('#ff0000'));
  root.add(painted, plain);
  const b = new Batcher();
  assert.equal(b.build(root).after, 1);
  const { color } = b.byMesh.get(painted).batch.geometry.attributes;
  assert.deepEqual([...color.array].slice(0, 15), [1, 0, 0, 0, 1, 0, 0, 0, 1, 1, 1, 1, 1, 0, 0]);
});
