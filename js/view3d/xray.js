/**
 * «Рентген»: стены, полы, крыша и мебель становятся полупрозрачными (рисунок материала
 * остаётся), а инженерия и трассы сетей светятся своим цветом и видны насквозь.
 */
import * as THREE from 'three';
import { MEP_VIEWS, LAYER_COLORS, itemLayer } from '../model/layers.js';
import { catalogItem } from '../model/catalog.js';
import { ROUTES, isFixture } from '../geometry/mepRoutes.js';
import { mergeGeometries } from './meshUtils.js';

const RADIUS = { cable: 0.02, cold: 0.022, hot: 0.022, sewer: 0.05, supply: 0.022, return: 0.022, floor: 0.01 };
const ghosts = new WeakMap(); // материал → { прозрачность: копия }
const glows = new Map();

function ghost(m, opacity) {
  if (!ghosts.has(m)) ghosts.set(m, new Map());
  const set = ghosts.get(m);
  if (!set.has(opacity)) {
    const c = new THREE.MeshLambertMaterial({ color: m.color, map: m.map || null, vertexColors: m.vertexColors, alphaTest: m.alphaTest, side: THREE.DoubleSide, transparent: true, opacity: m.transparent ? Math.min(opacity, 0.08) : opacity, depthWrite: false });
    c.userData.xray = true;
    set.set(opacity, c);
  }
  return set.get(opacity);
}

function glow(color) {
  if (!glows.has(color)) {
    // рисуется последним: полупрозрачные стены не ложатся поверх и не гасят цвет
    const m = new THREE.MeshLambertMaterial({ color, emissive: color, emissiveIntensity: 0.4, transparent: true, side: THREE.DoubleSide });
    m.userData.xray = true;
    glows.set(color, m);
  }
  return glows.get(color);
}

/** Перекрасить собранную сцену и добавить трассы. */
export function applyXray(root, project, view, routes) {
  const kinds = MEP_VIEWS[view]?.kinds;
  if (!kinds) return;
  const items = new Map(project.items.map((i) => [i.id, i]));
  const plumbing = kinds.includes('cold');
  root.getObjectByName('lawn-detail')?.removeFromParent();
  const site = root.getObjectByName('site') || root.children[0];
  root.traverse((o) => {
    if (o.isLineSegments) return;
    if (!o.isMesh || Array.isArray(o.material) || o.isInstancedMesh) return;
    o.castShadow = false;
    let ref = null;
    let onSite = false;
    let roof = false;
    for (let p = o; p; p = p.parent) {
      ref ||= p.userData.ref || null;
      onSite ||= p === site;
      roof ||= !!p.userData.isRoof;
    }
    const it = ref?.kind === 'item' ? items.get(ref.id) : null;
    if (it && catalogItem(it.type)?.category === 'mep') {
      o.material = glow(LAYER_COLORS[itemLayer(it)]);
      o.renderOrder = 6;
      return;
    }
    const k = onSite ? 0.45 : roof ? 0.05 : it ? (plumbing && isFixture(it.type) ? 0.7 : 0.1) : 0.08;
    o.material = ghost(o.material, k);
  });
  project.levels.forEach((level, i) => {
    const group = new THREE.Group();
    group.name = `mep-${level.id}`;
    group.userData.levelIndex = i;
    for (const kind of kinds) {
      const geos = [];
      for (const l of routes.lines) {
        if (l.kind !== kind || l.levelId !== level.id) continue;
        for (let j = 1; j < l.pts.length; j++) geos.push(pipe(l.pts[j - 1], l.pts[j], RADIUS[kind]));
      }
      const g = mergeGeometries(geos);
      if (!g) continue;
      const m = new THREE.Mesh(g, glow(ROUTES[kind].color));
      m.renderOrder = 5;
      m.raycast = () => {};
      group.add(m);
    }
    root.add(group);
  });
}

function pipe(a, b, r) {
  const dir = new THREE.Vector3(b.x - a.x, b.z - a.z, b.y - a.y);
  const len = dir.length();
  if (len < 1e-4) return null;
  // чуть длиннее отрезка: на поворотах трубы смыкаются
  const g = new THREE.CylinderGeometry(r, r, len + r, 7);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()));
  g.translate((a.x + b.x) / 2, (a.z + b.z) / 2, (a.y + b.y) / 2);
  return g;
}
