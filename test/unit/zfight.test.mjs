import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildScene } from '../../js/view3d/SceneBuilder.js';
import { buildHousePreset } from '../../js/model/presets.js';
import { stairLayout } from '../../js/geometry/stairGeometry.js';

/**
 * Совпадающие грани разных материалов «мерцают» (z-fighting). Ищем пары треугольников
 * в одной плоскости с площадью перекрытия больше 1 см².
 */
function coplanarPairs(root, accept) {
  root.updateMatrixWorld(true);
  const buckets = new Map();
  let id = 0;
  root.traverse((o) => {
    if (!o.isMesh || o.material?.transparent) return;
    const meshId = ++id;
    const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry;
    const pos = g.attributes.position;
    const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    for (let i = 0; i + 2 < pos.count; i += 3) {
      for (let k = 0; k < 3; k++) v[k].fromBufferAttribute(pos, i + k).applyMatrix4(o.matrixWorld);
      const n = new THREE.Vector3().subVectors(v[1], v[0]).cross(new THREE.Vector3().subVectors(v[2], v[0]));
      if (n.lengthSq() < 1e-12 || Math.abs(n.normalize().y) > 0.01) continue; // только вертикальные
      const back = n.x < -1e-6 || (Math.abs(n.x) < 1e-6 && n.z < 0);
      if (back) n.negate();
      const key = `${n.x.toFixed(3)},${n.z.toFixed(3)}|${n.dot(v[0]).toFixed(3)}`;
      const t = new THREE.Vector3(-n.z, 0, n.x);
      const tri = v.map((p) => [p.dot(t), p.y]);
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key).push({ tri, plane: { n: [n.x, n.z], d: n.dot(v[0]) }, meshId, back, mat: o.material.uuid, kind: o.userData.ref?.kind || '-', color: `#${o.material.color.getHexString()}` });
    }
  });
  const found = [];
  for (const list of buckets.values())
    for (let a = 0; a < list.length; a++)
      for (let b = a + 1; b < list.length; b++) {
        const A = list[a];
        const B = list[b];
        if (A.meshId === B.meshId || A.mat === B.mat || !accept(A, B)) continue;
        const area = overlap(A.tri, B.tri);
        if (area > 1e-4) found.push({ a: `${A.kind} ${A.color}`, b: `${B.kind} ${B.color}`, area, plane: A.plane });
      }
  return found;
}

/** Площадь пересечения двух треугольников (отсечение Сазерленда — Ходжмана). */
function overlap(subject, clipPoly) {
  const cross = (A, B, p) => (B[0] - A[0]) * (p[1] - A[1]) - (B[1] - A[1]) * (p[0] - A[0]);
  const ccw = cross(clipPoly[0], clipPoly[1], clipPoly[2]) > 0;
  let out = subject;
  for (let i = 0; i < 3 && out.length; i++) {
    const A = clipPoly[i];
    const B = clipPoly[(i + 1) % 3];
    const inside = (p) => (ccw ? cross(A, B, p) > -1e-9 : cross(A, B, p) < 1e-9);
    const src = out;
    out = [];
    for (let j = 0; j < src.length; j++) {
      const P = src[j];
      const Q = src[(j + 1) % src.length];
      if (inside(P)) out.push(P);
      if (inside(P) !== inside(Q)) {
        const dx = Q[0] - P[0];
        const dy = Q[1] - P[1];
        const ex = B[0] - A[0];
        const ey = B[1] - A[1];
        const den = dx * ey - dy * ex;
        if (Math.abs(den) < 1e-12) continue;
        const t = ((A[0] - P[0]) * ey - (A[1] - P[1]) * ex) / den;
        out.push([P[0] + t * dx, P[1] + t * dy]);
      }
    }
  }
  let s = 0;
  for (let i = 0; i < out.length; i++) s += out[i][0] * out[(i + 1) % out.length][1] - out[(i + 1) % out.length][0] * out[i][1];
  return Math.abs(s) / 2;
}

const scene = (p) => buildScene(p, { activeLevelId: p.levels[0].id, roofs: true, furniture: true, textures: true, layers: {}, edges: false });

test('3D: торец проёма над лестницей у стены не совпадает со стеной этажа ниже', () => {
  const p = buildHousePreset('house2');
  const s = p.stairs[0];
  // лестница вплотную к внутренней грани наружной стены (y = −6, толщина 0,4)
  const minY = Math.min(...stairLayout(s, 3).outline.map((q) => q.y));
  s.y += -5.8 - minY;
  const pairs = coplanarPairs(scene(p), (A, B) => [A.kind, B.kind].sort().join('/') === 'room/wall');
  assert.deepEqual(pairs, []);
});

test('3D: грунт котлована и срез газона не совпадают со стенами подвала', () => {
  const p = buildHousePreset('mansard');
  assert.ok(p.levels.some((l) => l.kind === 'basement' || /подвал|цоколь/i.test(l.name)), 'в пресете есть подвал');
  const soil = new Set(['#8a7560', '#a7b58c', '#8dbb6e']); // грунт, луг, газон
  const pairs = coplanarPairs(scene(p), (A, B) => (A.kind === 'wall' && soil.has(B.color)) || (B.kind === 'wall' && soil.has(A.color)));
  assert.deepEqual(pairs, []);
});

test('3D: у приямка входа в подвал грунт котлована не торчит в приямок и не совпадает с газоном', async () => {
  const { createOpening } = await import('../../js/model/factories.js');
  const { cellarEntries } = await import('../../js/geometry/cellarEntry.js');
  const p = buildHousePreset('mansard');
  const lvl = p.levels.find((l) => /цокол|подвал/i.test(l.name));
  const w = p.walls.find((x) => x.levelId === lvl.id && x.kind === 'exterior');
  p.openings.push(createOpening(w.id, 'door', { t: 1.6, descent: 'out' }));
  const entry = cellarEntries(p)[0];
  assert.ok(entry, 'приямок построен');
  const root = scene(p);
  // грунт котлована (откосы) — ни одной вершины внутри приямка
  const xs = entry.pit.map((q) => q.x);
  const zs = entry.pit.map((q) => q.y);
  const [x0, x1, z0, z1] = [Math.min(...xs) + 1e-3, Math.max(...xs) - 1e-3, Math.min(...zs) + 1e-3, Math.max(...zs) - 1e-3];
  let inside = 0;
  root.traverse((o) => {
    if (!o.isMesh || `#${o.material.color.getHexString()}` !== '#8a7560') return;
    const a = o.geometry.attributes.position;
    for (let i = 0; i < a.count; i++) if (a.getX(i) > x0 && a.getX(i) < x1 && a.getZ(i) > z0 && a.getZ(i) < z1 && a.getY(i) > entry.base) inside++;
  });
  assert.equal(inside, 0, 'откос котлована не заходит в приямок');
  // срезы газона, дорожек и откосы у котлована не лежат в одной плоскости
  const ground = new Set(['#8a7560', '#a7b58c', '#8dbb6e']);
  const zoneish = (A) => A.kind === 'zone';
  const pairs = coplanarPairs(root, (A, B) => (ground.has(A.color) && (zoneish(B) || ground.has(B.color))) || (ground.has(B.color) && zoneish(A)));
  // края выреза у приямка спрятаны в подпорных стенках — их не считаем
  const onHole = (q) => entry.hole.some((h) => Math.abs(q.plane.n[0] * h.x + q.plane.n[1] * h.y - q.plane.d) < 1e-3);
  const visible = pairs.filter((q) => !onHole(q) && Math.abs(q.plane.d) < 15); // и край участка
  assert.deepEqual(visible, []);
});

test('3D: высотные здания — стены, витражи, лифты и лоджии не мерцают', () => {
  for (const id of ['panel9', 'complex', 'tower', 'atrium', 'mall']) {
    const p = buildHousePreset(id, id === 'tower' ? { floors: 12 } : id === 'atrium' ? { floors: 6 } : id === 'mall' ? {} : { sections: 1, floors: 9 });
    // повторы — сдвинутые копии: этажа и его соседей сверху и снизу достаточно
    for (const l of p.levels) if (l.repeat > 2) l.repeat = 2;
    // мерцают грани, глядящие в одну сторону; спина к спине их не видно
    const found = coplanarPairs(scene(p), (A, B) => A.back === B.back && ![A, B].some((x) => x.kind === 'zone') && ![A, B].every((x) => x.kind === 'item'));
    const area = found.reduce((n, x) => n + x.area, 0);
    assert.ok(area < 0.4, `${id}: ${found.length} пар, ${area.toFixed(2)} м², например ${JSON.stringify(found.sort((x, y) => y.area - x.area)[0])}`);
  }
});
