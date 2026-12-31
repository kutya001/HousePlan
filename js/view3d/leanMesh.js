/** Наклонные стены в 3D: тела из geometry/lean.js → сетки, сдвиг готовых сеток, срез полос вдоль перегородок. */
import * as THREE from 'three';
import { toGeometry } from './meshUtils.js';

/** Выпуклые тела — одной сеткой, грани наружу. */
export function solidsGeometry(solids) {
  const pos = [];
  for (const solid of solids) {
    const pts = solid.flat();
    const c = [0, 1, 2].map((k) => pts.reduce((s, p) => s + p[k], 0) / pts.length);
    for (const f of solid) {
      for (let i = 1; i + 1 < f.length; i++) {
        const [a, b, d] = [f[0], f[i], f[i + 1]];
        const n = [0, 1, 2].map((k) => (b[(k + 1) % 3] - a[(k + 1) % 3]) * (d[(k + 2) % 3] - a[(k + 2) % 3]) - (b[(k + 2) % 3] - a[(k + 2) % 3]) * (d[(k + 1) % 3] - a[(k + 1) % 3]));
        if (n[0] * n[0] + n[1] * n[1] + n[2] * n[2] < 1e-16) continue;
        const out = n[0] * (a[0] - c[0]) + n[1] * (a[1] - c[1]) + n[2] * (a[2] - c[2]);
        pos.push(...(out < 0 ? [...a, ...d, ...b] : [...a, ...b, ...d]));
      }
    }
  }
  return pos.length ? toGeometry(pos) : null;
}

/** Сдвинуть вершины сетки: move([x, y, z]) → [x, y, z]; нормали — по новым граням. */
export function moveGeometry(geo, move) {
  if (!geo) return geo;
  const g = geo.index ? geo.toNonIndexed() : geo;
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setXYZ(i, ...move([p.getX(i), p.getY(i), p.getZ(i)]));
  p.needsUpdate = true;
  if (g.attributes.normal) g.computeVertexNormals();
  g.boundingBox = g.boundingSphere = null;
  return g;
}

/** Сетка выпуклого тела (брусок полосы) — гранями-треугольниками для среза. */
export function geometrySolid(geo) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const p = g.attributes.position;
  const at = (i) => [p.getX(i), p.getY(i), p.getZ(i)];
  return Array.from({ length: p.count / 3 }, (_, i) => [at(i * 3), at(i * 3 + 1), at(i * 3 + 2)]);
}

/** Узел, который кренится вместе со стеной: skew — на сколько { x, y } плана уходит за метр высоты, base — где сдвига нет. */
export function skewed(node, skew, base) {
  const g = new THREE.Group();
  g.name = 'lean';
  g.matrixAutoUpdate = false;
  g.matrix.set(1, skew.x, 0, -skew.x * base, 0, 1, 0, 0, 0, skew.y, 1, -skew.y * base, 0, 0, 0, 1);
  g.matrixWorldNeedsUpdate = true;
  g.add(node);
  return g;
}
