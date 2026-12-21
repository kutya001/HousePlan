/**
 * «Укладка» плоской геометрии участка на рельеф: треугольники мельчатся, пока
 * их рёбра в плане длиннее шага, затем каждая вершина поднимается на высоту земли.
 * Решение «делить ребро или нет» зависит только от самого ребра, поэтому у соседних
 * треугольников общие рёбра делятся одинаково — без щелей и Т-стыков.
 */
import * as THREE from 'three';

const MAX_DEPTH = 14;

/**
 * @param geo   BufferGeometry (позиции в метрах, Y — вверх)
 * @param at    (x, z) => высота земли
 * @param limit (midX, midZ) => наибольшая длина ребра в плане в этом месте
 * @returns новая неиндексированная геометрия
 */
export function drapeGeometry(geo, at, limit) {
  if (!geo) return geo;
  const g = geo.index ? geo.toNonIndexed() : geo;
  const names = Object.keys(g.attributes).filter((n) => n === 'position' || n === 'normal' || n === 'uv');
  const src = names.map((n) => g.attributes[n]);
  const sizes = src.map((a) => a.itemSize);
  const stride = sizes.reduce((s, k) => s + k, 0);
  const out = [];

  const vert = (i) => {
    const v = new Float64Array(stride);
    let o = 0;
    src.forEach((a, k) => {
      for (let c = 0; c < sizes[k]; c++) v[o++] = a.array[i * sizes[k] + c];
    });
    return v;
  };
  const mid = (a, b) => {
    const v = new Float64Array(stride);
    for (let c = 0; c < stride; c++) v[c] = (a[c] + b[c]) / 2;
    return v;
  };
  // позиция — первые три числа (атрибут position всегда первый)
  const long = (a, b) => {
    const dx = b[0] - a[0];
    const dz = b[2] - a[2];
    return dx * dx + dz * dz > limit((a[0] + b[0]) / 2, (a[2] + b[2]) / 2) ** 2;
  };
  const emit = (a, b, c) => out.push(a, b, c);

  function tri(a, b, c, depth) {
    if (depth >= MAX_DEPTH) return emit(a, b, c);
    const s = [long(a, b), long(b, c), long(c, a)];
    const n = s[0] + s[1] + s[2];
    if (n === 0) return emit(a, b, c);
    // поворачиваем вершины так, чтобы длинные рёбра шли первыми: (v0v1), (v1v2)
    let v = [a, b, c];
    let f = s;
    for (let r = 0; r < 3; r++) {
      const ok = n === 1 ? f[0] : n === 2 ? f[0] && f[1] : true;
      if (ok) break;
      v = [v[1], v[2], v[0]];
      f = [f[1], f[2], f[0]];
    }
    const [v0, v1, v2] = v;
    if (n === 1) {
      const m = mid(v0, v1);
      tri(v0, m, v2, depth + 1);
      tri(m, v1, v2, depth + 1);
    } else if (n === 2) {
      const m01 = mid(v0, v1);
      const m12 = mid(v1, v2);
      tri(m01, v1, m12, depth + 1);
      tri(v0, m01, m12, depth + 1);
      tri(v0, m12, v2, depth + 1);
    } else {
      const m01 = mid(v0, v1);
      const m12 = mid(v1, v2);
      const m20 = mid(v2, v0);
      tri(v0, m01, m20, depth + 1);
      tri(m01, v1, m12, depth + 1);
      tri(m20, m12, v2, depth + 1);
      tri(m01, m12, m20, depth + 1);
    }
  }

  const count = src[0].count;
  for (let i = 0; i + 2 < count; i += 3) tri(vert(i), vert(i + 1), vert(i + 2), 0);

  const res = new THREE.BufferGeometry();
  const arrays = sizes.map((k) => new Float32Array(out.length * k));
  const ni = names.indexOf('normal');
  const e = 0.05;
  for (let i = 0; i < out.length; i++) {
    const v = out[i];
    const x = v[0];
    const z = v[2];
    v[1] += at(x, z);
    // верх и низ слоя — по наклону земли; боковые грани остаются как были
    if (ni >= 0) {
      const o = sizes.slice(0, ni).reduce((s, k) => s + k, 0);
      const ny = v[o + 1];
      if (Math.abs(ny) > 0.9) {
        const gx = (at(x + e, z) - at(x - e, z)) / (2 * e);
        const gz = (at(x, z + e) - at(x, z - e)) / (2 * e);
        const L = Math.hypot(gx, 1, gz);
        const sgn = Math.sign(ny);
        v[o] = (-gx / L) * sgn;
        v[o + 1] = (1 / L) * sgn;
        v[o + 2] = (-gz / L) * sgn;
      }
    }
    let o = 0;
    sizes.forEach((k, a) => {
      for (let c = 0; c < k; c++) arrays[a][i * k + c] = v[o++];
    });
  }
  names.forEach((n, a) => res.setAttribute(n, new THREE.BufferAttribute(arrays[a], sizes[a])));
  if (ni < 0) res.computeVertexNormals();
  return res;
}

/** Сдвиг всех вершин по высоте земли без деления (опоры, столбы, мелкие детали). */
export function liftGeometry(geo, at) {
  if (!geo) return geo;
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setY(i, pos.getY(i) + at(pos.getX(i), pos.getZ(i)));
  pos.needsUpdate = true;
  return geo;
}
