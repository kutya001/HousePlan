import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { buildOpening } from '../../js/view3d/builders/buildOpenings.js';
import { buildScene } from '../../js/view3d/SceneBuilder.js';
import { setQuality } from '../../js/view3d/materials.js';
import { threadMat, sweep } from '../../js/view3d/builders/openingDetails.js';
import { DoorAnimator } from '../../js/view3d/doors.js';
import { computeWallGeometry } from '../../js/geometry/wallGeometry.js';
import { importProject } from '../../js/io/exchange.js';
import { DOOR_LEAVES } from '../../js/model/openings.js';
import { OPENING_STYLES } from '../../js/model/defaults.js';

afterEach(() => setQuality('medium'));

const WALL_H = 2.7;
/** Проём в середине прямой стены вдоль X; комната — со стороны −Z. */
function build(o, { thickness = 0.4, kind = 'exterior', quality = 'medium', inside = -1 } = {}) {
  setQuality(quality);
  const g = [...computeWallGeometry([{ id: 'w', levelId: 'l', x1: -5, y1: 0, x2: 5, y2: 0, thickness, kind }]).values()][0];
  const group = buildOpening(g, { id: 'o', wallId: 'w', t: 5, sill: 0, ...o }, 0, WALL_H, null, { inside });
  group.updateMatrixWorld(true);
  return group;
}
function count(group) {
  let tris = 0;
  group.traverse((m) => {
    if (!m.isMesh) return;
    const p = m.geometry.attributes.position;
    for (const v of p.array) assert.ok(Number.isFinite(v), 'NaN в геометрии');
    tris += (m.geometry.index ? m.geometry.index.count : p.count) / 3;
  });
  return tris;
}
const win = (o = {}) => ({ kind: 'window', style: 'double', width: 1.4, height: 1.4, sill: 0.85, ...o });
const door = (o = {}) => ({ kind: 'door', style: 'single', width: 0.9, height: 2.1, ...o });

test('подробные окна: без NaN, до 1000 треугольников; на быстрой графике — простые', () => {
  for (const style of Object.keys(OPENING_STYLES.window))
    for (const size of [{}, { width: 0.5, height: 0.4, sill: 1.5 }, { width: 2.6, height: 2.3, sill: 0.1 }, { width: 1.8, grid: true }]) {
      const o = win({ style, ...size });
      const tris = count(build(o));
      assert.ok(tris > 100 && tris <= 1000, `${style} ${JSON.stringify(size)}: ${tris}`);
      assert.ok(count(build(o, { quality: 'low' })) < tris);
    }
  assert.ok(count(build(win({ arched: true }))) <= 1050, 'арочное окно');
  for (const thickness of [0.02, 0.08, 0.6]) count(build(win(), { thickness, kind: 'interior' }));
});

test('подробные двери: все полотна и конструкции, до 1400 треугольников', () => {
  for (const leaf of Object.keys(DOOR_LEAVES))
    for (const [style, width] of [['single', 0.9], ['double', 1.5], ['sliding', 1.8], ['fold', 2.4]])
      for (const kind of ['interior', 'exterior']) {
        const g = build(door({ leaf, style, width }), { kind, thickness: kind === 'interior' ? 0.12 : 0.4 });
        const tris = count(g);
        // у двустворчатой входной и гармошки полотен два и четыре — им чуть больше
        assert.ok(tris <= (style === 'fold' || (style === 'double' && kind === 'exterior') ? 1650 : 1400), `${leaf} ${style} ${kind}: ${tris}`);
        assert.ok(g.userData.door.parts.length > 0);
      }
  count(build(door({ leaf: 'metal', width: 1.9, height: 2.5, transom: 0.4, sidelight: 'both' })));
  count(build(door({ style: 'double', width: 1.4, height: 2.55, arched: true })));
  count(build({ kind: 'arch', style: 'arched', width: 1.2, height: 2.2 }, { kind: 'interior', thickness: 0.12 }));
});

test('ручки двери — с обеих сторон полотна', () => {
  for (const leaf of ['solid', 'panel', 'metal', 'glazed', 'glass']) {
    const node = build(door({ leaf }), { kind: 'interior', thickness: 0.12 }).userData.door.parts[0].node;
    const b = new THREE.Box3().setFromObject(node);
    const z = node.position.z;
    assert.ok(b.max.z - z > 0.045 && z - b.min.z > 0.045, `${leaf}: ${b.min.z} … ${b.max.z}`);
  }
});

test('профиль рамки смотрит наружу: объём со знаком плюс', () => {
  const square = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }];
  const g = sweep(square, [[0, -0.05], [0, 0.05], [0.1, 0.05], [0.1, -0.05], [0, -0.05]]);
  const p = g.attributes.position;
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  let v = 0;
  for (let i = 0; i < p.count; i += 3) v += a.fromBufferAttribute(p, i).dot(b.fromBufferAttribute(p, i + 1).cross(c.fromBufferAttribute(p, i + 2))) / 6;
  assert.ok(Math.abs(v - (1 - 0.8 * 0.8) * 0.1) < 1e-6, `объём ${v}`);
});

test('шторы подключены: ткань и карниз со стороны комнаты, до 900 треугольников', () => {
  for (const dressing of ['curtains', 'blinds', 'roman'])
    for (const width of [0.6, 1.4, 2.6]) {
      const o = win({ width, dressing, dressingColor: '#123456' });
      const g = build(o);
      const cloth = [];
      g.traverse((m) => m.isMesh && m.material.color.getHexString() === '123456' && cloth.push(m));
      assert.equal(cloth.length, 1, `${dressing}: нет ткани`);
      const b = new THREE.Box3().setFromObject(cloth[0]);
      assert.ok(b.max.z < -0.2, `${dressing}: ткань в стене или снаружи (${b.max.z})`);
      assert.ok(b.max.y < WALL_H && b.min.y > 0, `${dressing}: выше потолка или ниже пола`);
      const extra = count(g) - count(build(win({ width })));
      assert.ok(extra <= 900, `${dressing} ${width}: ${extra}`);
    }
});

test('под низким окном не виден срез стены (утеплитель, кладка)', () => {
  for (const quality of ['medium', 'low']) {
    setQuality(quality);
    const text = fs.readFileSync(new URL('../../houses/barnhaus-6x12.houseplan-ai.json', import.meta.url), 'utf8');
    const p = importProject(text).project;
    const root = buildScene(p, { activeLevelId: p.levels[0].id, roofs: false, furniture: false, textures: false, layers: {}, edges: false, scenery: false });
    root.updateMatrixWorld(true);
    const o = p.openings.find((x) => x.kind === 'window' && x.sill === 0.1);
    const w = p.walls.find((x) => x.id === o.wallId);
    const L = Math.hypot(w.x2 - w.x1, w.y2 - w.y1);
    const [ux, uy] = [(w.x2 - w.x1) / L, (w.y2 - w.y1) / L];
    const c = { x: w.x1 + ux * (o.t + 0.3), y: w.y1 + uy * (o.t + 0.3) };
    for (const off of [-0.45, -0.3, 0.3, 0.45]) {
      const at = new THREE.Vector3(c.x - uy * w.thickness * off, 0, c.y + ux * w.thickness * off);
      const base = new THREE.Box3().setFromObject(root.getObjectByName(p.levels[0].id)).max.y;
      const hit = new THREE.Raycaster(at.setY(Math.min(base, 1.6)), new THREE.Vector3(0, -1, 0)).intersectObject(root, true).find((h) => !h.object.material.transparent);
      assert.equal(hit.object.userData.ref?.kind, 'opening', `${quality}, ${off}: сверху видно ${JSON.stringify(hit.object.userData.ref)}`);
    }
  }
});

test('подъёмные ворота уходят под потолок гаража, а не сквозь него', () => {
  for (const quality of ['medium', 'low']) {
    const g = build(door({ style: 'garage', width: 2.8, height: 2.3 }), { quality });
    const a = new DoorAnimator();
    const box = () => {
      g.updateMatrixWorld(true);
      const b = new THREE.Box3();
      for (const p of g.userData.door.parts) b.expandByObject(p.node);
      return b;
    };
    a.attach(g);
    const shut = box();
    assert.ok(shut.min.y < 0.05 && shut.max.y > 2.25 && shut.max.z < 0.1, 'закрыты');
    a.set('o', true);
    a.update(9);
    const open = box();
    assert.ok(open.max.y < WALL_H, `${quality}: полотно выше потолка (${open.max.y})`);
    assert.ok(open.min.y > 2.05, `${quality}: проезд перекрыт (${open.min.y})`);
    assert.ok(open.min.z < -2 && open.max.z < 0.3, `${quality}: полотно не в гараже (${open.min.z} … ${open.max.z})`);
    a.set('o', false);
    a.update(9);
    assert.ok(Math.abs(box().max.y - shut.max.y) < 1e-6, 'закрылись обратно');
  }
});

test('тёмные нитки: один материал на пару цветов, с расстоянием — цвет рамы', () => {
  const m = threadMat('#111111', '#ffffff');
  assert.equal(threadMat('#111111', '#ffffff'), m);
  assert.notEqual(threadMat('#111111', '#336699'), m);
  assert.ok(m.userData.shared && m.userData.daylight, 'копии с комнатным светом не нужны');
  const sh = { uniforms: {}, vertexShader: '#include <common>\n#include <begin_vertex>', fragmentShader: '#include <common>\n#include <color_fragment>\n#include <aomap_fragment>' };
  m.onBeforeCompile(sh);
  assert.match(sh.fragmentShader, /uniform vec3 farTone;[\s\S]*mix\(diffuseColor\.rgb, farTone, smoothstep/);
  assert.match(sh.fragmentShader, /daylightAt/);
  assert.equal(sh.uniforms.farTone.value.getHexString(), 'ffffff');
});
