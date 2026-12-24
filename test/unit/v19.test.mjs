/** Версия 1.9: шторы не теряются при загрузке, земля на рельефе ровная, зеркала и плафоны. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import * as THREE from 'three';
import { drapeGeometry } from '../../js/view3d/terrainDrape.js';
import { importProject } from '../../js/io/exchange.js';
import { applyDaylight } from '../../js/view3d/daylight.js';
import { lampGlowMat } from '../../js/view3d/materials.js';
import { buildItem } from '../../js/view3d/builders/buildItems.js';
import { isMirror } from '../../js/view3d/mirrors.js';
import { createItem } from '../../js/model/factories.js';
import { catalogItem } from '../../js/model/catalog.js';
import { itemElevation } from '../../js/model/layers.js';
import { isAttic, levelElevation, levelTop } from '../../js/model/project.js';
import { coveringPlanes, planeAt } from '../../js/geometry/roofClip.js';
import { rectCorners } from '../../js/core/geometry.js';

const DIR = new URL('../../houses/', import.meta.url);
const files = readdirSync(DIR).filter((f) => f.endsWith('.houseplan-ai.json'));

test('шторы из файла доходят до проекта во всех готовых домах', () => {
  for (const f of files) {
    const text = readFileSync(new URL(f, DIR), 'utf8');
    const want = JSON.parse(text).levels.flatMap((l) => l.openings || []).filter((o) => o.dressing).length;
    const got = importProject(text).project.openings.filter((o) => o.dressing).length;
    assert.ok(want > 0, `${f}: нет штор`);
    assert.equal(got, want, f);
  }
});

test('рельеф: земля поднимается ровно на высоту отметки, без шипов', () => {
  const g = new THREE.PlaneGeometry(12, 9);
  g.rotateX(-Math.PI / 2);
  const p = drapeGeometry(g, () => 0.6, () => 1).attributes.position;
  for (let i = 0; i < p.count; i++) assert.ok(Math.abs(p.getY(i) - 0.6) < 0.01, `высота ${p.getY(i)}`);
});

test('плафоны и уличные детали не получают копию материала: вечером свет загорится', () => {
  const { project } = importProject(readFileSync(new URL(files[0], DIR), 'utf8'));
  const root = new THREE.Group();
  const add = (data, m) => {
    const g = new THREE.Group();
    Object.assign(g.userData, data);
    const o = new THREE.Mesh(new THREE.BoxGeometry(), m);
    g.add(o);
    root.add(g);
    return o;
  };
  const m = new THREE.MeshStandardMaterial();
  const lamp = add({ levelIndex: 0 }, lampGlowMat);
  const out = add({ levelIndex: 0, outdoor: true }, m);
  const inside = add({ levelIndex: 0 }, m);
  applyDaylight(root, project);
  assert.equal(lamp.material, lampGlowMat);
  assert.equal(out.material, m);
  assert.notEqual(inside.material, m, 'в комнате — копия с дневным светом');
});

test('у зеркал и туалетного столика есть отражающая грань', () => {
  for (const type of ['mirror', 'bath_mirror', 'dressing_table']) {
    let n = 0;
    buildItem(createItem('l1', type, 0, 0), 0, 0).traverse((o) => (n += isMirror(o) ? 1 : 0));
    assert.ok(n > 0, type);
  }
});

test('мансарды готовых домов: мебель не торчит сквозь скат', () => {
  for (const f of files) {
    const { project: p } = importProject(readFileSync(new URL(f, DIR), 'utf8'));
    for (const l of p.levels.filter(isAttic)) {
      const roofs = p.roofs.filter((r) => r.levelId === l.id);
      for (const it of p.items.filter((i) => i.levelId === l.id && !catalogItem(i.type)?.roofMount && !catalogItem(i.type)?.chimney)) {
        const top = levelElevation(p, l.id) + itemElevation(p, it) + it.h;
        for (const c of rectCorners(it.x, it.y, it.w, it.d, it.rotation || 0)) {
          for (const pl of coveringPlanes(roofs, levelTop(p, l.id), c)) assert.ok(top < planeAt(pl, c), `${f}: ${it.type} выше ската`);
        }
      }
    }
  }
});
