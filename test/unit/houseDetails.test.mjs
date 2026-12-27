/** Детали дома снаружи: отливы, продухи, фонарь, снегозадержатели; планки крыши, бордюры, забор, луг. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import * as THREE from 'three';
import { buildHouseDetails, mainDoor } from '../../js/view3d/builders/houseDetails.js';
import { facadeEdges } from '../../js/view3d/builders/facade.js';
import { buildRoof } from '../../js/view3d/builders/buildRoof.js';
import { buildFence } from '../../js/view3d/builders/buildFence.js';
import { buildGate } from '../../js/view3d/builders/buildGates.js';
import { buildSite } from '../../js/view3d/builders/buildSite.js';
import { buildFarTrees, edgeSpots } from '../../js/view3d/scenery.js';
import { setQuality } from '../../js/view3d/materials.js';
import { buildHousePreset, HOUSE_PRESETS } from '../../js/model/presets.js';
import { importProject } from '../../js/io/exchange.js';
import { createEmptyProject, groundLevel, levelElevation, levelTop } from '../../js/model/project.js';
import { createItem, createRoof } from '../../js/model/factories.js';
import { computeWallGeometry } from '../../js/geometry/wallGeometry.js';
import { levelFootprints } from '../../js/geometry/roomDetect.js';
import { roofPlanes, roofHeightAt } from '../../js/geometry/roofGeometry.js';
import { pointInPolygon, distToPolygonEdges } from '../../js/core/geometry.js';

const DIR = new URL('../../houses/', import.meta.url);
const house = (name) => importProject(readFileSync(new URL(`${name}.houseplan-ai.json`, DIR), 'utf8')).project;
const HOUSES = [
  ...readdirSync(DIR).filter((f) => f.endsWith('.houseplan-ai.json')).map((f) => [f, () => house(f.replace('.houseplan-ai.json', ''))]),
  ...HOUSE_PRESETS.map((h) => [h.id, () => buildHousePreset(h.id)]),
];
// те же дома с классическим декором: он подстраивается под любую высоту этажа
HOUSES.push(...HOUSES.map(([name, make]) => [`${name} + классика`, () => Object.assign(make(), { facadeDecor: 'classic' })]));

/** Обойти треугольники сеток: fn(три вершины, сетка). */
function triangles(root, fn) {
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh) return;
    const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry;
    const p = g.attributes.position;
    for (let i = 0; i + 2 < p.count; i += 3) fn([0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(p, i + k).applyMatrix4(o.matrixWorld)), o);
  });
}
const count = (root) => {
  let n = 0;
  triangles(root, () => n++);
  return n;
};
const boxOf = (o) => new THREE.Box3().setFromObject(o);

test('детали дома: есть у каждого дома, без NaN, немного и не перехватывают клик', () => {
  for (const [name, make] of HOUSES) {
    const p = make();
    const list = buildHouseDetails(p);
    assert.ok(list.some((d) => !d.isRoof), `${name}: деталей фасада нет`);
    let tris = 0;
    let meshes = 0;
    for (const { group, levelIndex, isRoof } of list) {
      assert.ok(p.levels[levelIndex], `${name}: этаж ${levelIndex}`);
      assert.equal(typeof isRoof, 'boolean');
      triangles(group, (v) => {
        tris++;
        for (const q of v) assert.ok(Number.isFinite(q.x + q.y + q.z), `${name}: NaN`);
      });
      group.traverse((o) => {
        assert.ok(!o.userData.ref, `${name}: деталь выделяется`);
        if (!o.isMesh) return;
        meshes++;
        const hits = [];
        o.raycast(new THREE.Raycaster(new THREE.Vector3(0, 50, 0), new THREE.Vector3(0, -1, 0)), hits);
        assert.equal(hits.length, 0);
      });
    }
    // многоквартирный дом длиннее и с десятками окон — лимит растёт с их числом
    const room = Math.max(1, p.openings.length / 90);
    assert.ok(tris < (p.facadeDecor === 'classic' ? 42000 : 8000) * room && meshes <= 18, `${name}: ${tris} треугольников, ${meshes} сеток`);
  }
});

test('детали фасада не заходят в проёмы и внутрь дома', () => {
  for (const [name, make] of HOUSES) {
    const p = make();
    for (const { group, levelIndex, isRoof } of buildHouseDetails(p)) {
      if (isRoof) continue;
      const level = p.levels[levelIndex];
      const walls = p.walls.filter((w) => w.levelId === level.id);
      const fps = levelFootprints(walls);
      const edges = facadeEdges(p, level);
      // порог открытой лоджии лежит в толще стены на уровне пола
      const floor = levelElevation(p, level.id);
      const loggia = edges.some((e) => e.blocks.some((b) => b.o.kind === 'arch')) && levelIndex > 0;
      triangles(group, (v) => {
        const c = v[0].clone().add(v[1]).add(v[2]).divideScalar(3);
        for (const q of [...v, c]) {
          const at = { x: q.x, y: q.z };
          const inside = fps.some((f) => pointInPolygon(at, f) && distToPolygonEdges(at, f) > 0.03);
          const threshold = loggia && q.y > floor - 0.06 && q.y < floor + 0.02;
          assert.ok(!inside || threshold, `${name}: деталь внутри дома ${JSON.stringify(q)}`);
          assert.ok(q.y > -0.05, `${name}: деталь под землёй`);
          for (const e of edges) {
            const dx = q.x - e.a.x;
            const dz = q.z - e.a.y;
            const u = dx * e.out.x + dz * e.out.z;
            const s = dx * e.d.x + dz * e.d.z;
            if (u < -0.03 || u > 0.2) continue;
            // проём с запасом 1 см: коврик и отлив — ниже порога, ниже проёма
            const hit = e.blocks.find((b) => s > b.s0 + 0.01 && s < b.s1 - 0.01 && q.y > b.y0 + 0.02 && q.y < b.y1 - 0.01);
            assert.ok(!hit, `${name}: деталь в проёме ${hit?.o.kind} на высоте ${q.y.toFixed(2)}`);
          }
        }
      });
    }
  }
});

test('пустой проект и быстрая графика — деталей нет', () => {
  assert.deepEqual(buildHouseDetails(createEmptyProject()), []);
  setQuality('low');
  try {
    assert.deepEqual(buildHouseDetails(buildHousePreset('house2')), []);
  } finally {
    setQuality('medium');
  }
});

test('вход: фонарь сбоку от двери, на стене; рядом свой светильник — фонаря нет', () => {
  const p = buildHousePreset('house2');
  const level = groundLevel(p);
  const base = levelElevation(p, level.id);
  const { e, b } = mainDoor(p, level, facadeEdges(p, level));
  const glow = (q) => {
    let found = null;
    for (const { group } of buildHouseDetails(q)) group.traverse((o) => o.isMesh && o.material.emissive.getHexString() === 'ffcf86' && (found = o));
    return found;
  };
  const lamp = glow(p);
  assert.ok(lamp, 'фонаря нет');
  const c = boxOf(lamp).getCenter(new THREE.Vector3());
  const s = (c.x - e.a.x) * e.d.x + (c.z - e.a.y) * e.d.z;
  const u = (c.x - e.a.x) * e.out.x + (c.z - e.a.y) * e.out.z;
  assert.ok(s < b.s0 - 0.1 || s > b.s1 + 0.1 || c.y > b.y1, 'фонарь в проёме двери');
  assert.ok(u > 0.04 && u < 0.15, `от стены ${u}`);
  assert.ok(c.y - base > 1.6 && c.y - base < 3, `высота ${c.y - base}`);
  const m = { x: e.a.x + e.d.x * (b.s1 + 0.4) + e.out.x * 0.08, y: e.a.y + e.d.z * (b.s1 + 0.4) + e.out.z * 0.08 };
  p.items.push(createItem(level.id, 'wall_lamp', m.x, m.y));
  assert.equal(glow(p), null, 'фонарь рядом с поставленным бра');
});

test('снегозадержатели и трубы вентиляции стоят на кровле, у пологой крыши снегозадержателей нет', () => {
  for (const id of ['house2', 'lhouse', 'mansard']) {
    const p = buildHousePreset(id);
    const planes = p.roofs.map((r) => roofPlanes(r, levelTop(p, r.levelId)));
    const list = buildHouseDetails(p).filter((d) => d.isRoof);
    assert.ok(list.length, `${id}: на крыше пусто`);
    for (const { group } of list) {
      triangles(group, (v) => {
        for (const q of v) {
          const h = Math.max(...planes.map((rp) => roofHeightAt(rp, { x: q.x, y: q.z })).filter((k) => k < Infinity));
          assert.ok(q.y > h - 0.2 && q.y < h + 0.85, `${id}: ${q.y - h} м от кровли`);
        }
      });
    }
  }
  const shed = buildHousePreset('garage'); // односкатная, уклон 10°
  assert.ok(!buildHouseDetails(shed).some((d) => d.isRoof), 'снегозадержатели на пологой крыше гаража');
});

test('фальцевая кровля — без рисунка со швом: рёбра настоящие, белых точек вдали нет', () => {
  const p = house('barnhaus-6x12');
  const g = buildRoof(p, p.roofs[0]);
  const top = g.children.find((m) => m.userData.edges);
  assert.equal(top.material.map, null);
  assert.equal(top.material.bumpMap, null);
  // рёбер по одному на полметра с каждого ската
  const plain = structuredClone(p);
  plain.roofs[0].cover = 'plain';
  const ribs = (count(g) - count(buildRoof(plain, plain.roofs[0]))) / 12;
  assert.ok(ribs > 40 && ribs < 60, `рёбер ${ribs}`);
});

test('плоская крыша: торец перекрытия — в отделке фасада, а не цвета кровли', () => {
  const p = house('sovremennyj-kub-10x10');
  const roof = p.roofs[0];
  const g = buildRoof(p, roof);
  const H = levelTop(p, roof.levelId);
  const cover = `#${new THREE.Color(roof.color).getHexString()}`;
  let side = 0;
  triangles(g, (v, o) => {
    if (`#${o.material.color.getHexString()}` !== cover) return;
    const n = v[1].clone().sub(v[0]).cross(v[2].clone().sub(v[0])).normalize();
    const c = v[0].clone().add(v[1]).add(v[2]).divideScalar(3);
    // видна ли снаружи: вертикальная грань у края крыши
    if (Math.abs(n.y) < 0.1 && distToPolygonEdges({ x: c.x, y: c.z }, [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => ({ x: roof.x + x * (roof.w / 2 + roof.overhang), y: roof.y + y * (roof.d / 2 + roof.overhang) }))) < 0.02) side++;
  });
  assert.equal(side, 0, 'полоса цвета кровли под парапетом');
  // фасад без щели от стены до парапета
  const face = g.children.filter((m) => m.userData.edges).map(boxOf);
  assert.ok(Math.min(...face.map((b) => b.min.y + g.position.y)) <= H + 1e-6 || Math.min(...face.map((b) => b.min.y)) <= H + 1e-6);
});

test('крыши всех видов строятся с планками и желобами без NaN', () => {
  const p = buildHousePreset('box1');
  const level = p.levels[0];
  for (const type of ['gable', 'hip', 'pyramid', 'halfhip', 'mansard', 'mansard4', 'shed', 'flat']) {
    for (const cover of ['seam', 'metal']) {
      for (const overhang of [0, 0.5]) {
        const roof = createRoof(level.id, { type, cover, overhang, x: 0, y: 0, w: 10, d: 8, rotation: 30, gutters: true, parapet: type === 'flat' ? 0.4 : 0 });
        p.roofs = [roof];
        const all = [buildRoof(p, roof), ...buildHouseDetails(p).map((d) => d.group)];
        for (const g of all) triangles(g, (v) => v.forEach((q) => assert.ok(Number.isFinite(q.x + q.y + q.z), `${type} ${cover}: NaN`)));
      }
    }
  }
});

test('бордюр — у дорожек со стороны газона, не у дома; у настила — обвязка', () => {
  const p = buildHousePreset('house2');
  const site = buildSite(p);
  const curb = [];
  const deck = [];
  site.traverse((o) => {
    if (!o.isMesh || o.userData.ref) return;
    const c = o.material.color.getHexString();
    if (c === 'aaa79f') curb.push(o);
    const b = boxOf(o);
    if (Math.abs(b.max.y - 0.128) < 1e-6) deck.push(o);
  });
  assert.equal(curb.length, 1);
  assert.equal(deck.length, 1);
  const fps = levelFootprints(p.walls.filter((w) => w.levelId === groundLevel(p).id));
  triangles(curb[0], (v) => {
    for (const q of v) {
      const at = { x: q.x, y: q.z };
      assert.ok(q.y < 0.06, 'бордюр выше 6 см');
      assert.ok(!fps.some((f) => pointInPolygon(at, f) || distToPolygonEdges(at, f) < (p.blindArea ?? 0.8) - 0.2), 'бордюр на отмостке');
    }
  });
});

test('забор: полотно не касается земли, столбы и лаги — со стороны участка', () => {
  const p = buildHousePreset('house2');
  for (const reverse of [false, true]) {
    if (reverse) p.site.boundary.reverse();
    const f = buildFence(p);
    const sheet = f.children.find((m) => m.material.map !== undefined && m.geometry.attributes.uv) || f.children[1];
    assert.ok(boxOf(sheet).min.y > 0.03, 'полотно на земле');
    const posts = f.children.find((m) => m !== sheet);
    const outer = boxOf(sheet);
    const inner = boxOf(posts);
    // нижняя часть столбов — внутри прямоугольника полотна
    assert.ok(inner.min.y < 0.01);
    let out = 0;
    triangles(posts, (v) => v.forEach((q) => q.y < 0.01 && (q.x < outer.min.x + 0.02 || q.x > outer.max.x - 0.02 || q.z < outer.min.z + 0.02 || q.z > outer.max.z - 0.02) && out++));
    assert.equal(out, 0, 'столбы снаружи забора');
  }
});

test('ворота: петли и задвижка — на створке, без новых сеток', () => {
  for (const type of ['gate_swing', 'gate_slide', 'wicket']) {
    const it = createItem('site', type, 0, 0);
    const fine = buildGate(it, 0);
    setQuality('low');
    const plain = buildGate(it, 0);
    setQuality('medium');
    let a = 0;
    let b = 0;
    fine.traverse((o) => o.isMesh && a++);
    plain.traverse((o) => o.isMesh && b++);
    assert.equal(a, b, type);
    assert.ok(count(fine) > count(plain), type);
    assert.ok(fine.userData.door.parts.length);
  }
});

test('луг: трава у забора — на участке, камни и кусты — за ним; на быстрой графике их нет', () => {
  const p = buildHousePreset('house2');
  const b = p.site.boundary;
  const spots = edgeSpots(p, 4);
  assert.ok(spots.length > 200);
  assert.deepEqual(spots.slice(0, 5), edgeSpots(p, 4).slice(0, 5));
  for (const s of spots) assert.ok(pointInPolygon(s, b) && !p.zones.some((z) => z.material !== 'lawn' && pointInPolygon(s, z.points)));
  const far = buildFarTrees(p, 'high');
  assert.equal(far.children.length, buildFarTrees(p, 'low').children.length + 3);
  const m = new THREE.Matrix4();
  for (const o of far.children) {
    assert.ok(o.count > 10);
    for (let i = 0; i < o.count; i++) {
      o.getMatrixAt(i, m);
      assert.ok(m.elements.every(Number.isFinite));
      assert.ok(!pointInPolygon({ x: m.elements[12], y: m.elements[14] }, b), 'камень или куст на участке');
    }
  }
});

test('стены этажа для деталей: проёмы на фасаде — там же, где на плане', () => {
  const p = buildHousePreset('house2');
  const l = groundLevel(p);
  const edges = facadeEdges(p, l);
  const geoms = computeWallGeometry(p.walls.filter((w) => w.levelId === l.id));
  const ext = p.openings.filter((o) => geoms.get(o.wallId)?.wall.kind === 'exterior');
  assert.equal(edges.reduce((s, e) => s + e.blocks.length, 0), ext.length);
  for (const e of edges) for (const b of e.blocks) assert.ok(b.s0 >= 0 && b.s1 <= e.L, 'проём вне стороны дома');
});
