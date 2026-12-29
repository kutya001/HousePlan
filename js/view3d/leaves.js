/**
 * Листва из «карточек»: плоские веточки с рисунком листьев и прозрачными краями.
 * Крона выходит рыхлой, с просветами и рваным краем, а треугольников меньше, чем у шаров.
 * Рисунок веточки рисуется на canvas; в node (тесты) карточки остаются без рисунка.
 * Нормали смотрят «от середины кроны» — карточки освещаются как одна пышная масса.
 */
import * as THREE from 'three';
import { rng } from './random.js';

const textures = new Map();
const materials = new Map();

const shadeOf = (v) => {
  const c = Math.max(0, Math.min(255, Math.round(v * 255)));
  return `rgb(${c},${c},${c})`;
};

/** Веточка с листьями: сначала тёмные нижние листья, сверху светлые. n — листьев, len — их длина (доля карточки), fat — ширина. */
export function drawLeaves(g, S, r, { n = 95, len = 0.06, fat = 0.75 } = {}) {
  for (let i = 0; i < n; i++) {
    const a = r() * Math.PI * 2;
    const d = Math.sqrt(r()) * S * 0.41;
    const L = S * (len + r() * 0.035);
    g.save();
    g.translate(S / 2 + Math.cos(a) * d, S / 2 + Math.sin(a) * d);
    g.rotate(a + (r() - 0.5) * 2);
    const v = 0.5 + 0.45 * (i / n) + r() * 0.08;
    g.fillStyle = shadeOf(v);
    g.beginPath();
    g.moveTo(-L, 0);
    g.quadraticCurveTo(0, -L * fat, L, 0);
    g.quadraticCurveTo(0, L * fat, -L, 0);
    g.fill();
    g.strokeStyle = shadeOf(v * 0.82);
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(-L, 0);
    g.lineTo(L * 0.8, 0);
    g.stroke();
    g.restore();
  }
}

/** Еловая лапа: стебель слева направо, от него веточки с иголками, к концу короче. */
export function drawNeedles(g, S, r) {
  g.lineCap = 'round';
  const twig = (x0, y0, ang, len, w) => {
    const n = Math.round(len / 3.2);
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const x = x0 + Math.cos(ang) * len * t;
      const y = y0 + Math.sin(ang) * len * t;
      const nl = w * (1 - t * 0.45);
      for (const s of [-1, 1]) {
        g.strokeStyle = shadeOf(0.5 + r() * 0.45);
        g.lineWidth = 2.6;
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x + Math.cos(ang + s * 0.75) * nl, y + Math.sin(ang + s * 0.75) * nl);
        g.stroke();
      }
    }
  };
  for (let i = 0; i < 11; i++) {
    const t = i / 11;
    const len = S * 0.44 * (1 - t * 0.72) * (0.85 + r() * 0.2);
    for (const s of [-1, 1]) twig(S * (0.02 + t * 0.8), S / 2, s * (0.95 - t * 0.35), len, S * 0.05);
  }
  twig(0, S / 2, 0, S * 0.94, S * 0.05);
}

function texture(kind) {
  if (textures.has(kind)) return textures.get(kind);
  if (typeof document === 'undefined') return null;
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  (kind === 'needle' ? drawNeedles : drawLeaves)(g, S, rng(kind.length * 71));
  // прозрачные места — того же серого, что листья: иначе вдали по краям тёмная кайма
  const img = g.getImageData(0, 0, S, S);
  for (let i = 0; i < img.data.length; i += 4) {
    if (img.data[i + 3] < 8) img.data[i] = img.data[i + 1] = img.data[i + 2] = 165;
    if (img.data[i + 3] < 8) img.data[i + 3] = 1;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  textures.set(kind, t);
  return t;
}

/** Нормаль карточки в шейдере: изнанка освещается так же, как лицо — нормаль общая для всей кроны. */
export const LEAF_NORMAL = THREE.ShaderChunk.normal_fragment_begin.replace(/gl_FrontFacing \? 1\.0 : - ?1\.0/, '1.0');

/** Материалу карточек — одинаковый свет с обеих сторон. */
export function bothSides(m) {
  m.customProgramCacheKey = () => 'leaf-card';
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', LEAF_NORMAL);
  };
}

/** Материал листвы: цвет × рисунок × оттенок карточки (цвет вершин). */
export function leafMat(color, kind = 'leaf') {
  const key = `${color}|${kind}`;
  if (materials.has(key)) return materials.get(key);
  const map = texture(kind);
  const m = new THREE.MeshStandardMaterial({ color, map, vertexColors: true, roughness: 0.9, side: THREE.DoubleSide, alphaTest: map ? 0.38 : 0, envMapIntensity: 0.6 });
  m.shadowSide = THREE.DoubleSide;
  m.userData.shared = true; // общий на все деревья — с окружением не удаляется
  bothSides(m);
  materials.set(key, m);
  return m;
}

class Cards {
  constructor() {
    this.pos = [];
    this.nor = [];
    this.uv = [];
    this.col = [];
  }

  /** Четырёхугольник: центр c, полуоси u и v, нормаль n, яркость k. */
  quad(c, u, v, n, k, warm = 0) {
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) {
      this.pos.push(c.x + u.x * a + v.x * b, c.y + u.y * a + v.y * b, c.z + u.z * a + v.z * b);
      this.nor.push(n.x, n.y, n.z);
      this.uv.push((a + 1) / 2, (b + 1) / 2);
      this.col.push(k * (1 + warm * 0.18), k * (1 + warm * 0.08), k * (1 - warm * 0.2));
    }
  }

  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    return g;
  }
}

/**
 * Крона из комков: по карточкам на поверхности каждого. Не выходит за R по бокам и за [y0, y1].
 * @param blobs [{ x, y, z, r, sy }], box { R, y0, y1 }
 */
export function crownGeometry(blobs, box, { size = 0.5, count = 40, seed = 1 } = {}) {
  const r = rng(Math.round(seed * 1000) + 17);
  const cards = new Cards();
  const cy = (box.y0 + box.y1) / 2;
  const ry = (box.y1 - box.y0) / 2;
  const n = new THREE.Vector3();
  const u = new THREE.Vector3();
  const v = new THREE.Vector3();
  const c = new THREE.Vector3();
  const out = new THREE.Vector3();
  for (const b of blobs) {
    for (let i = 0; i < count; i++) {
      // равномерно по сфере (спираль) с дрожанием
      const y = 1 - (2 * (i + 0.5)) / count;
      const a = i * 2.39996 + r() * 0.6;
      const q = Math.sqrt(1 - y * y);
      out.set(Math.cos(a) * q, y, Math.sin(a) * q);
      const depth = 0.72 + r() * 0.3;
      const s = (size * (0.8 + r() * 0.45)) / 2;
      c.set(b.x + out.x * b.r * depth, b.y + out.y * b.r * (b.sy || 1) * depth, b.z + out.z * b.r * depth);
      // плоскость карточки: наполовину наружу, наполовину случайно
      n.set(r() - 0.5, r() - 0.5, r() - 0.5).multiplyScalar(1.5).add(out).normalize();
      u.set(0, 1, 0).cross(n);
      if (u.lengthSq() < 1e-4) u.set(1, 0, 0);
      u.normalize().applyAxisAngle(n, r() * Math.PI * 2);
      v.copy(n).cross(u);
      // в габаритах предмета: уголки не торчат за его прямоугольник
      const lim = Math.max(0, box.R - s * 1.42);
      const flat = Math.hypot(c.x, c.z);
      if (flat > lim) {
        c.x *= lim / flat;
        c.z *= lim / flat;
      }
      c.y = Math.max(box.y0 + s * 1.42, Math.min(box.y1 - s * 1.42, c.y));
      const up = (c.y - cy) / ry;
      n.set(c.x / box.R, up, c.z / box.R);
      const shell = Math.min(1, n.length());
      n.normalize().lerp(out, 0.3).normalize();
      // внутри и снизу темнее, макушка светлее и теплее
      const k = (0.5 + 0.38 * shell + 0.2 * up) * (0.88 + r() * 0.24);
      cards.quad(c, u.multiplyScalar(s), v.multiplyScalar(s), n, k, Math.max(0, up) * r());
    }
  }
  return cards.geometry();
}

/** Ель: лапы ярусами вокруг ствола, свисают к концам. R — радиус внизу, h — высота. */
export function coniferGeometry(R, h, { seed = 1, tiers = 13, boughs = 9, bottom = 0.1 } = {}) {
  const r = rng(Math.round(seed * 1000) + 5);
  const cards = new Cards();
  const u = new THREE.Vector3();
  const v = new THREE.Vector3();
  const c = new THREE.Vector3();
  const n = new THREE.Vector3();
  for (let t = 0; t < tiers; t++) {
    const k = 1 - (1 - t / (tiers - 1)) ** 1.35; // к макушке ярусы чаще
    const y = h * (bottom + (0.9 - bottom) * k);
    const reach = R * (1 - k * 0.8);
    const m = Math.max(4, Math.round(boughs * (1 - k * 0.45)));
    for (let i = 0; i < m; i++) {
      const a = (i / m) * Math.PI * 2 + t * 0.7 + r() * 0.35;
      const L = reach * (0.82 + r() * 0.18);
      const drop = 0.34 - k * 0.75 + r() * 0.12; // верхние лапы смотрят вверх
      const s = Math.min(L * 0.5, h * 0.09 + L * 0.2);
      const tilt = Math.hypot(1, drop);
      const roll = (r() - 0.5) * (0.9 + k * 1.6);
      const half = L / 2;
      u.set(Math.cos(a), -drop, Math.sin(a)).multiplyScalar(half / tilt);
      v.set(-Math.sin(a), 0, Math.cos(a)).multiplyScalar(Math.cos(roll));
      v.y = Math.sin(roll);
      v.multiplyScalar(Math.min(s, half * (0.9 + k * 0.4)));
      c.set(Math.cos(a) * half, y - (drop * half) / tilt, Math.sin(a) * half);
      c.y = Math.max(c.y, Math.abs(u.y) + Math.abs(v.y) + 0.02);
      // концы лап не выходят за габарит
      const reachNow = Math.hypot(half * 2, v.length());
      if (reachNow > R) {
        const f = R / reachNow;
        c.x *= f;
        c.z *= f;
        u.multiplyScalar(f);
        v.multiplyScalar(f);
      }
      n.set(Math.cos(a) * 0.8, 0.75, Math.sin(a) * 0.8).normalize();
      cards.quad(c, u, v, n, (0.62 + 0.4 * k) * (0.85 + r() * 0.3), k * r() * 0.6);
    }
  }
  // макушка: две скрещённые лапы вертикально
  const top = h * 0.13;
  for (const a of [0, Math.PI / 2]) {
    c.set(0, h - top / 2, 0);
    u.set(0, top / 2, 0);
    v.set(Math.cos(a) * top * 0.3, 0, Math.sin(a) * top * 0.3);
    cards.quad(c, u, v, n.set(0, 1, 0), 1);
  }
  return cards.geometry();
}
