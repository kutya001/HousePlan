/** Просмотр сетей, рентген, установка мебели в 3D, цвета тем. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { mepRoutes, serpentine, ROUTES } from '../../js/geometry/mepRoutes.js';
import { solvePlace, placeBlocked } from '../../js/geometry/placeItem.js';
import { MEP_VIEWS, itemVisible, layerVisible } from '../../js/model/layers.js';
import { buildHousePreset, HOUSE_PRESETS } from '../../js/model/presets.js';
import { importProject } from '../../js/io/exchange.js';
import { createEmptyProject, levelElevation, SITE_LEVEL } from '../../js/model/project.js';
import { createItem, createRoom, createWall } from '../../js/model/factories.js';
import { buildScene } from '../../js/view3d/SceneBuilder.js';
import { applyXray } from '../../js/view3d/xray.js';
import { pointInPolygon } from '../../js/core/geometry.js';

const P = (x, y) => ({ x, y });
/** Комната 6×4, стены 0,4. */
function box() {
  const p = createEmptyProject();
  const l = p.levels[0].id;
  const c = [P(-3, -2), P(3, -2), P(3, 2), P(-3, 2)];
  c.forEach((a, i) => p.walls.push(createWall(l, a, c[(i + 1) % 4], { thickness: 0.4 })));
  p.rooms.push(createRoom(l, c, { name: 'Комната' }));
  return { p, l, add: (type, x, y, o = {}) => p.items[p.items.push(createItem(l, type, x, y, o)) - 1] };
}

test('сети: кабель идёт от щита к каждой розетке и светильнику, по стенам и под потолком', () => {
  const { p, l, add } = box();
  const panel = add('el_panel', -2.7, 0, { rotation: 270 });
  const socket = add('socket', 2.78, 1, { rotation: 90 });
  const lamp = add('ceiling_light', 0, 0);
  const r = mepRoutes(p);
  const cable = r.lines.filter((x) => x.kind === 'cable');
  const ends = cable.map((x) => x.pts.at(-1));
  for (const it of [socket, lamp]) assert.ok(ends.some((e) => Math.hypot(e.x - it.x, e.y - it.y) < 0.01), `${it.type}: кабель не дошёл`);
  assert.ok(cable.some((x) => Math.hypot(x.pts[0].x - panel.x, x.pts[0].y - panel.y) < 0.01), 'кабель не от щита');
  assert.ok(!r.hubs[0].assumed);
  const base = levelElevation(p, l);
  const h = p.levels[0].height;
  assert.ok(cable.every((x) => x.pts.every((q) => q.z >= base - 1e-6 && q.z <= base + h + 1e-6)), 'кабель вне этажа');
  assert.ok(r.totals.cable > 6 && r.totals.cable < 30, `${r.totals.cable} м`);
  p.items = p.items.filter((i) => i !== panel);
  assert.ok(mepRoutes(p).hubs[0].assumed, 'без щита место условное');
});

test('сети: унитазу — холодная вода и канализация, раковине — ещё горячая; вывод воды у прибора не дублирует', () => {
  const { p, add } = box();
  add('water_heater', -2.5, 1.5);
  add('toilet', 0, -1.4);
  const only = mepRoutes(p).totals;
  assert.ok(only.cold > 0 && !only.hot);
  add('washbasin', 1.5, -1.5);
  const n = mepRoutes(p).lines.length;
  assert.ok(mepRoutes(p).totals.hot > 0 && mepRoutes(p).totals.sewer > 0);
  add('water_point', 1.6, -1.7);
  assert.equal(mepRoutes(p).lines.length, n);
});

test('сети: во всех готовых домах трассы без NaN, а виды трасс описаны', () => {
  const list = HOUSE_PRESETS.map((h) => buildHousePreset(h.id));
  for (const f of fs.readdirSync('houses').filter((x) => x.endsWith('houseplan-ai.json'))) list.push(importProject(fs.readFileSync(`houses/${f}`, 'utf8')).project);
  for (const p of list) {
    for (const l of mepRoutes(p).lines) {
      assert.ok(ROUTES[l.kind] && MEP_VIEWS.all.kinds.includes(l.kind));
      for (const q of l.pts) assert.ok(Number.isFinite(q.x + q.y + q.z));
    }
  }
  assert.deepEqual(mepRoutes(createEmptyProject()).lines, []);
});

test('тёплый пол: змейка внутри комнаты, в Г-образной — тоже', () => {
  const poly = [P(0, 0), P(5, 0), P(5, 2), P(2, 2), P(2, 5), P(0, 5)];
  const s = serpentine(poly);
  assert.ok(s.length);
  for (const line of s) for (const q of line) assert.ok(pointInPolygon(q, poly), JSON.stringify(q));
});

test('просмотр сетей: выбор вида важнее переключателей слоёв, мебель не прячет', () => {
  const socket = { type: 'socket' };
  assert.ok(itemVisible({ mepView: 'electric', layer_electric: false }, socket));
  assert.ok(!itemVisible({ mepView: 'heating' }, socket));
  assert.ok(itemVisible({ mepView: 'heating' }, { type: 'sofa' }));
  assert.ok(!layerVisible({ mepView: '', layer_electric: false }, 'electric'));
});

test('рентген: стены прозрачны, приборы и трассы яркие, исходные материалы не тронуты', () => {
  const { p, l, add } = box();
  add('el_panel', -2.7, 0);
  add('socket', 2.78, 1);
  const opts = { activeLevelId: l, cutaway: false, roofs: true, furniture: true, edges: true, layers: {} };
  const root = buildScene(p, opts);
  const wall = [];
  root.traverse((o) => o.isMesh && o.userData.ref?.kind === 'wall' && wall.push([o, o.material]));
  applyXray(root, p, 'electric', mepRoutes(p));
  for (const [o, was] of wall) {
    assert.ok(o.material.transparent && o.material.opacity < 0.2 && !o.material.depthWrite);
    assert.ok(!was.transparent, 'общий материал из кэша испорчен');
  }
  const g = root.getObjectByName(`mep-${l}`);
  assert.ok(g?.children.length, 'нет трасс');
  assert.equal(g.userData.levelIndex, 0, 'трассы не прячутся в разрезе вместе с этажом');
  const hits = [];
  g.children[0].raycast(new THREE.Raycaster(), hits);
  assert.equal(hits.length, 0);
});

test('установка в 3D: шкаф — спинкой к стене с любой стороны, в угол не залезает; стул — по сетке', () => {
  const { p, l } = box();
  const w = createItem(l, 'wardrobe', 0, 0);
  const s = solvePlace(p, w, P(0.52, -1.6));
  assert.ok(s.snapped && s.rotation === 0 && Math.abs(s.y - (-1.8 + w.d / 2)) < 0.01, JSON.stringify(s));
  const east = solvePlace(p, w, P(2.6, 0));
  assert.ok(east.rotation === 90 && Math.abs(east.x - (2.8 - w.d / 2)) < 0.01);
  const corner = solvePlace(p, w, P(-2.7, -1.7));
  const long = corner.rotation === 0;
  assert.ok(long ? corner.x - w.w / 2 >= -2.8 - 1e-6 : Math.abs(corner.y) + w.w / 2 <= 1.8 + 1e-6, JSON.stringify(corner));
  assert.ok(!placeBlocked(p, { ...w, ...corner }));
  const c = solvePlace(p, createItem(l, 'chair', 0, 0), P(0.513, -1.6));
  assert.deepEqual([c.x, c.snapped], [0.5, false]);
  assert.equal(solvePlace(p, w, P(0, -1.6), { free: true }).snapped, false);
});

test('установка в 3D: рамка краснеет в стене и в соседе; стул под столом и ваза на столе — можно', () => {
  const { p, l, add } = box();
  const table = add('dining_table', 0, 0);
  const it = (type, x, y, o) => createItem(l, type, x, y, o);
  assert.ok(placeBlocked(p, it('sofa', 0.3, 0)));
  assert.ok(placeBlocked(p, it('armchair', 2.9, 0)));
  assert.ok(!placeBlocked(p, it('chair', 0, 0.5)));
  assert.ok(!placeBlocked(p, it('microwave', 0, 0, { elevation: table.h })));
  assert.ok(!placeBlocked(p, table, table.id));
  assert.ok(!placeBlocked(p, it('sofa', 0, 0, {}), table.id));
  assert.ok(!placeBlocked(p, { ...it('bench', 9, 9), levelId: SITE_LEVEL }));
});

test('темы: у каждого цвета есть тёмная пара, основной текст читается на панелях', () => {
  const css = fs.readFileSync('css/tokens.css', 'utf8');
  const block = (sel) => Object.fromEntries([...css.slice(css.indexOf(sel)).split('}')[0].matchAll(/--([\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
  const light = block(':root {');
  const dark = block(":root[data-theme='dark'] {");
  for (const [k, v] of Object.entries(light)) if (/^(#|rgba)/.test(v)) assert.ok(dark[k], `нет тёмного --${k}`);
  const lum = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)).reduce((s, c, i) => s + c * [0.2126, 0.7152, 0.0722][i], 0);
  for (const t of [light, dark]) {
    for (const ink of ['ink', 'ink-2', 'ink-3', 'accent-ink', 'danger', 'warn']) {
      const [a, b] = [lum(t[ink]), lum(t.surface)].sort((x, y) => y - x);
      assert.ok((a + 0.05) / (b + 0.05) >= 4.5, `--${ink} на панели: ${((a + 0.05) / (b + 0.05)).toFixed(1)}`);
    }
  }
  // цвета текста — только через роли: иначе в одной из тем он пропадёт
  for (const f of fs.readdirSync('css')) assert.ok(!/(?<![-\w])color: var\(--accent\);/.test(fs.readFileSync(`css/${f}`, 'utf8')), `${f}: текст цветом кнопки`);
});
