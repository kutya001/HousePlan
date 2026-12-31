/** Совпадающие грани разных материалов — стены и плиты (вертикальные и горизонтальные), смотрящие в одну сторону. */
import * as THREE from 'three';

const side = (A, B, p) => (B[0] - A[0]) * (p[1] - A[1]) - (B[1] - A[1]) * (p[0] - A[0]);

/** Площадь общей части двух треугольников. */
function common(S, C) {
  const left = side(C[0], C[1], C[2]) > 0;
  let out = S;
  for (let i = 0; i < 3 && out.length; i++) {
    const [A, B, src] = [C[i], C[(i + 1) % 3], out];
    const ins = (p) => (left ? side(A, B, p) > -1e-9 : side(A, B, p) < 1e-9);
    out = src.flatMap((P, j) => {
      const Q = src[(j + 1) % src.length];
      if (ins(P) === ins(Q)) return ins(P) ? [P] : [];
      const [a, b] = [side(A, B, P), side(A, B, Q)];
      const X = [P[0] + (a / (a - b)) * (Q[0] - P[0]), P[1] + (a / (a - b)) * (Q[1] - P[1])];
      return ins(P) ? [P, X] : [X];
    });
  }
  return Math.abs(out.reduce((s, p, i) => s + p[0] * out[(i + 1) % out.length][1] - out[(i + 1) % out.length][0] * p[1], 0)) / 2;
}

/**
 * @param only(mesh) — хотя бы одна из двух граней должна быть из такого меша
 * @param opts.slanted — смотреть и наклонные грани (наклонные стены, скаты)
 * @returns {{ nan: number, pairs: Array<{ colors, area, y }> }} nan — сколько неверных координат в сцене
 */
export function coplanarFaces(root, only = () => true, { slanted = false } = {}) {
  root.updateMatrixWorld(true);
  const planes = new Map();
  let nan = 0;
  let id = 0;
  const v = [0, 1, 2].map(() => new THREE.Vector3());
  root.traverse((o) => {
    if (!o.isMesh) return;
    const pos = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry).attributes.position;
    nan += pos.array.reduce((n, x) => n + !Number.isFinite(x), 0);
    if (o.material.transparent || o.isInstancedMesh) return;
    const mine = only(o);
    id++;
    for (let i = 0; i + 2 < pos.count; i += 3) {
      v.forEach((p, k) => p.fromBufferAttribute(pos, i + k).applyMatrix4(o.matrixWorld));
      const n = new THREE.Vector3().subVectors(v[1], v[0]).cross(new THREE.Vector3().subVectors(v[2], v[0]));
      if (n.length() < 1e-7) continue;
      n.normalize();
      const flat = Math.abs(n.y) > 0.99;
      if (!slanted && !flat && Math.abs(n.y) > 0.01) continue;
      const key = `${n.x.toFixed(3)},${n.y.toFixed(3)},${n.z.toFixed(3)}|${n.dot(v[0]).toFixed(3)}`;
      if (!planes.has(key)) planes.set(key, []);
      planes.get(key).push({ id, mine, mat: o.material, y: v[0].y, tri: v.map((p) => (flat ? [p.x, p.z] : [p.z * n.x - p.x * n.z, p.y])) });
    }
  });
  const pairs = [];
  for (const list of planes.values())
    list.forEach((a, i) => {
      for (const b of list.slice(i + 1)) {
        if (a.id === b.id || a.mat === b.mat || (!a.mine && !b.mine)) continue;
        const area = common(a.tri, b.tri);
        if (area > 1e-3) pairs.push({ colors: [a.mat.color.getHexString(), b.mat.color.getHexString()], area, y: a.y });
      }
    });
  return { nan, pairs };
}
