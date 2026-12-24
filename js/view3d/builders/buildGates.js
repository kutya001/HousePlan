/**
 * Ворота и калитка участка в 3D: столбы и створки. Створки — отдельные узлы,
 * чтобы открываться в прогулке (group.userData.door, как у дверей дома).
 * Локальная система: X — вдоль забора, Y — вверх, Z — поперёк (открывание — в +Z).
 */
import * as THREE from 'three';
import { box, cylinder, mergeGeometries, mesh, planarUV } from '../meshUtils.js';
import { mat, TEX, getQuality } from '../materials.js';
import { postCap } from './buildFence.js';
import { DEG } from '../../core/geometry.js';

const POST = '#4b4f55';
const shade = (hex, k) => `#${new THREE.Color(hex).multiplyScalar(k).getHexString()}`;

/** Створка: рама из профиля и глухая зашивка. Петля в x = 0, створка — на dir · lw. */
function leaf(lw, h, dir) {
  const cx = (dir * lw) / 2;
  const frame = [
    box(lw, 0.05, 0.05, cx, 0.08, 0),
    box(lw, 0.05, 0.05, cx, h - 0.05, 0),
    box(0.05, h - 0.08, 0.05, dir * 0.025, 0.08, 0),
    box(0.05, h - 0.08, 0.05, dir * (lw - 0.025), 0.08, 0),
    box(lw, 0.04, 0.04, cx, h * 0.5, 0),
  ];
  return { frame, panel: [box(lw - 0.06, h - 0.2, 0.012, cx, 0.12, 0.012)] };
}

/** Пруток задвижки: r — радиус, длина L вдоль X (или вверх), центр в (x, y, z). */
function pin(L, r, x, y, z, up = false) {
  const g = new THREE.CylinderGeometry(r, r, L, 8);
  if (!up) g.rotateZ(Math.PI / 2);
  return g.translate(x, y, z);
}

/**
 * Фурнитура створки: петли у столба, ручка-скоба с двух сторон, изнутри (+Z) — задвижка
 * и у ворот вертикальный шпингалет в землю. Входит в раму — отдельных сеток нет.
 */
function hardware(lw, h, dir, { hinges = true, bolt = true, drop = false } = {}) {
  const out = [];
  const hy = Math.min(1, h * 0.56); // высота ручки
  if (hinges) {
    for (const y of [0.28, h - 0.34]) {
      out.push(cylinder(0.014, 0.12, 0, y, 0, 10), box(0.11, 0.045, 0.058, dir * 0.055, y + 0.037, 0));
    }
  }
  const hx = dir * (lw - 0.025);
  for (const z of [-1, 1]) {
    out.push(pin(0.17, 0.008, hx, hy + 0.12, z * 0.062, true));
    for (const y of [hy + 0.045, hy + 0.195]) out.push(box(0.014, 0.014, 0.05, hx, y - 0.007, z * 0.043));
  }
  if (bolt) {
    // засов: пруток в двух скобах заходит за край створки
    out.push(pin(0.26, 0.008, dir * (lw - 0.1), hy - 0.02, 0.036));
    for (const x of [lw - 0.2, lw - 0.03]) out.push(box(0.022, 0.034, 0.024, dir * x, hy - 0.037, 0.034));
    out.push(pin(0.04, 0.006, dir * (lw - 0.12), hy - 0.02, 0.058, true));
  }
  if (drop) {
    out.push(pin(0.5, 0.008, dir * (lw - 0.025), 0.27, 0.036, true));
    for (const y of [0.16, 0.44]) out.push(box(0.034, 0.022, 0.024, dir * (lw - 0.025), y, 0.034));
  }
  return out;
}

export function buildGate(item, baseY) {
  const group = new THREE.Group();
  const ref = { kind: 'item', id: item.id };
  const { w, h } = item;
  const fine = getQuality() !== 'low';
  const withHardware = (lf, lw, dir, opts) => (fine ? { ...lf, frame: [...lf.frame, ...hardware(lw, h, dir, opts)] } : lf);
  const color = item.color || '#6f5a48';
  const frameMat = mat(shade(color, 0.6), { roughness: 0.5, metalness: 0.3 });
  const panelMat = mat(color, { roughness: 0.6, map: 'profsheet' });
  const postMat = mat(POST, { roughness: 0.6, metalness: 0.2 });
  const put = (host, list, material, uv = false) => {
    let g = mergeGeometries(list.filter(Boolean));
    if (!g) return;
    if (uv && TEX.on) g = planarUV(g);
    host.add(mesh(g, material, ref));
  };
  // столбы по краям
  const posts = [-1, 1].flatMap((s) => [box(0.12, h + 0.12, 0.12, s * (w / 2 - 0.06), 0, 0), ...postCap(0.14, s * (w / 2 - 0.06), h + 0.12)]);
  if (fine && item.type === 'gate_slide') {
    // ролики: верхние держат полотно у столба, нижние катятся по рельсу
    for (const z of [-0.045, 0.045]) posts.push(cylinder(0.018, 0.05, w / 2 - 0.2, h + 0.01, z, 10));
    posts.push(box(0.16, 0.012, 0.13, w / 2 - 0.16, h + 0.06, 0));
  }
  put(group, posts, postMat);
  const parts = [];
  const node = (pivotX, lf, motion) => {
    const n = new THREE.Group();
    n.position.set(pivotX, 0, 0);
    put(n, lf.frame, frameMat);
    put(n, lf.panel, panelMat, true);
    group.add(n);
    parts.push({ node: n, motion, base: n.position.clone() });
  };
  const inner = w - 0.24; // просвет между столбами
  if (item.type === 'gate_slide') {
    // одно полотно откатывается вдоль забора; противовес — за столбом
    node(-inner / 2, withHardware(leaf(inner, h, 1), inner, 1, { hinges: false }), { type: 'slide', dx: -(inner - 0.05) });
    put(group, [box(inner + 0.2, 0.04, 0.06, 0, 0.02, 0)], postMat);
  } else if (item.type === 'wicket') {
    node(-inner / 2, withHardware(leaf(inner, h, 1), inner, 1), { type: 'swing', angle: -(Math.PI / 2) * 0.95 });
  } else {
    node(-inner / 2, withHardware(leaf(inner / 2 - 0.01, h, 1), inner / 2 - 0.01, 1, { drop: true }), { type: 'swing', angle: -(Math.PI / 2) * 0.95 });
    node(inner / 2, withHardware(leaf(inner / 2 - 0.01, h, -1), inner / 2 - 0.01, -1, { bolt: false, drop: true }), { type: 'swing', angle: (Math.PI / 2) * 0.95 });
  }
  group.position.set(item.x, baseY, item.y);
  group.rotation.y = -(item.rotation || 0) * DEG;
  group.userData.door = { id: item.id, parts };
  group.userData.ref = ref;
  return group;
}
