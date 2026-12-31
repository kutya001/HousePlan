/** Торговые и бизнес-центры города изнутри: что на каком этаже, вывески, островки, никаких спален в офисах. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CityDoc } from '../../js/model/city.js';
import { CityEntries } from '../../js/model/cityEntries.js';
import { interiorProject } from '../../js/model/cityInterior.js';
import { furnishedProject } from '../../js/model/cityHouse.js';
import { normalizeProject } from '../../js/model/project.js';
import { checkProject } from '../../js/model/validate.js';
import { floorProgram, storeKind, tenantKind, tenants } from '../../js/model/mallPlan.js';
import { catalogItem } from '../../js/model/catalog.js';
import { pointInPolygon } from '../../js/core/geometry.js';
import { buildingLevels, buildingShell } from '../../js/geometry/cityBuilding.js';
import { skylightHoles } from '../../js/geometry/floorHoles.js';
import { openMark } from '../../js/geometry/landmarkParts.js';

const dir = new URL('../../cities/bishkek/', import.meta.url);
const read = (f) => JSON.parse(readFileSync(new URL(f, dir), 'utf8'));
const doc = new CityDoc(read('city.json'));
for (const key of ['-2_5', '0_0', '-2_-1', '0_-1']) doc.addTile(key, read(`${key}.json`));
const flat = () => 0;
const entries = new CityEntries(doc, flat);
const build = (b) => interiorProject(b, flat, entries.of(b).front).project;
const roomsOf = (p, i) => p.rooms.filter((r) => r.levelId === p.levels[i].id).map((r) => r.name);

test('арендаторы узнаются по названию, сам центр и адреса — нет', () => {
  assert.equal(tenantKind('Глобус'), 'market');
  assert.equal(tenantKind('Sky Park'), 'kidszone');
  assert.equal(tenantKind('TSUM Cinema'), 'cinema');
  assert.equal(tenantKind('Бакай банк'), 'bank');
  assert.equal(tenantKind('Dodo Pizza'), 'food');
  assert.equal(tenantKind('Архитектура'), null, '«тур» посреди слова — не турагентство');
  const list = tenants({ id: 'x', name: 'ТЦ Пример', orgs: ['ТЦ Пример', 'Бизнес Центр Maximum', 'KFC', 'kfc', 'Аптека'] });
  assert.deepEqual(list.map((t) => t.name), ['KFC', 'Аптека']);
});

test('программа: этажей ровно столько, сколько у здания, при любой высоте', () => {
  for (const use of ['retail', 'office', 'store']) {
    for (let floors = 1; floors <= 14; floors++) {
      const p = floorProgram({ id: 'a', name: '', orgs: [], floors, area: 2000 }, use);
      if (use === 'store' && floors === 1) assert.equal(p, null);
      else assert.equal(p.reduce((n, f) => n + f.repeat, 0), floors, `${use} ${floors}`);
    }
  }
  assert.equal(floorProgram({ id: 'a', floors: 5, area: 900 }, 'flats'), null);
  assert.equal(storeKind({ name: 'Аптека №5', orgs: [], area: 90 }).kind, 'pharmacy');
});

test('известный этаж: арендатор стоит именно там и только один раз, этажи не теряются', () => {
  const where = (program, name) => {
    const hits = [];
    let floor = 1;
    for (const f of program) {
      if (f.anchors.some((a) => a.name === name) || f.tenants.some((t) => t.name === name)) hits.push(...Array.from({ length: f.repeat }, (_, i) => floor + i));
      floor += f.repeat;
    }
    return hits;
  };
  const mall = (name, floors) => floorProgram({ id: 'x', name, orgs: ['KFC'], floors, area: 5000 }, 'retail');
  const cases = [
    ['Dordoi Plaza', 4, { Азия: [1], 'O!Store': [1], Cinematica: [3], Mamalak: [3], 'Фуд-корт': [3], Nike: [2] }],
    ['ТРЦ Bishkek Park', 6, { Cinematica: [4], Koton: [2], 'Фуд-корт': [6] }],
    ['ЦУМ 2', 6, { 'TSUM Cinema': [5], 'Magic Ocean': [6] }],
    ['ГУМ «Чынар»', 7, { 'Луна-парк': [5] }],
    ['Торговый центр «Таш Рабат»', 3, { 'Мир развлечений': [3] }], // по газете — четвёртый, на карте этажей три
  ];
  for (const [name, floors, want] of cases) {
    const p = mall(name, floors);
    assert.equal(p.reduce((s, f) => s + f.repeat, 0), floors, name);
    for (const [shop, at] of Object.entries(want)) assert.deepEqual(where(p, shop), at, `${name}: ${shop}`);
    assert.deepEqual(p.find((f) => f.anchors.some((a) => a.kind === 'foodcourt')).food, ['KFC'], 'прилавки — на этаже фуд-корта');
  }
  for (const f of mall('Asia Mall', 1)) assert.equal(f.repeat, 1, 'одноэтажному известный этаж не мешает');
});

test('«Ала-Арча»: Globus внизу, одежда выше, наверху фуд-корт и Sky Park; в проходах островки', () => {
  const p = build(doc.view('03edbb7c65ba'));
  assert.equal(p.levels.length, 3);
  assert.ok(roomsOf(p, 0).includes('Globus'));
  assert.ok(roomsOf(p, 1).filter((n) => /одежда|Обувь|Платья|Джинсы|Трикотаж/i.test(n)).length > 5);
  assert.ok(roomsOf(p, 2).includes('Sky Park') && roomsOf(p, 2).includes('Фуд-корт'));
  for (const l of p.levels) assert.ok(p.items.filter((i) => i.levelId === l.id && i.type === 'kiosk_island').length >= 5, 'островки');
  assert.ok(p.items.some((i) => i.type === 'food_counter' && /Dodo|пицц/i.test(i.text || '')), 'прилавки фуд-корта — настоящие');
  assert.equal(p.items.filter((i) => i.type === 'bookcase_wide').length < 10, true, 'книжных шкафов вместо товара нет');
});

test('вывеска — над входом своего магазина, со стороны прохода и ниже потолка', () => {
  const p = build(doc.view('03edbb7c65ba'));
  const signs = p.items.filter((i) => i.type === 'shop_sign');
  assert.ok(signs.length > 40);
  for (const s of signs) {
    const level = p.levels.find((l) => l.id === s.levelId);
    const rooms = p.rooms.filter((r) => r.levelId === level.id);
    const a = ((s.rotation || 0) * Math.PI) / 180;
    const at = (k) => rooms.find((r) => pointInPolygon({ x: s.x - Math.sin(a) * k, y: s.y + Math.cos(a) * k }, r.points))?.name;
    assert.match(at(0.6) || '', /Коридор|Атриум|Галерея|Вестибюль/, `${s.text}: лицом в проход`);
    assert.equal(at(-0.6), s.text, 'за вывеской — этот магазин');
    assert.ok(s.elevation + (s.h || catalogItem('shop_sign').h) <= level.height + 0.01, 'не выше потолка');
  }
});

test('бизнес-центр: внизу ресепшен у входа, на каждом этаже выше — опенспейс', () => {
  const b = doc.view('73a245794356');
  const { front } = entries.of(b);
  const p = build(b);
  assert.equal(p.levels.reduce((n, l) => n + (l.repeat || 1), 0), b.floors);
  assert.ok(roomsOf(p, 0).includes('Ресепшен') && front != null);
  assert.ok(p.items.some((i) => i.type === 'reception_desk' && i.levelId === p.levels[0].id));
  for (let i = 1; i < p.levels.length; i++) {
    const hall = p.rooms.find((r) => r.levelId === p.levels[i].id && r.name === 'Опенспейс');
    const desks = p.items.filter((it) => it.levelId === hall?.levelId && it.type === 'gaming_desk' && pointInPolygon(it, hall.points));
    assert.ok(desks.length >= 20, `этаж ${i + 1}: столов в опенспейсе ${desks.length}`);
  }
});

test('магазин в несколько этажей: с каждого этажа, кроме верхнего, есть лестница выше', () => {
  for (const floors of [2, 3, 4, 6]) {
    const points = [{ x: 0, y: 0 }, { x: 18, y: 0 }, { x: 18, y: 13 }, { x: 0, y: 13 }];
    const src = doc.view('03edbb7c65ba');
    const p = interiorProject({ ...src, id: `s${floors}`, name: '', orgs: [], points, area: 234, floors, height: floors * 3.6, tiers: null, rect: { x: 9, y: 6.5, w: 18, d: 13, angle: 0, fill: 1 } }, flat, 2).project;
    assert.equal(p.levels.reduce((n, l) => n + (l.repeat || 1), 0), floors);
    p.levels.forEach((l, i) => assert.equal(p.stairs.some((s) => s.levelId === l.id), i < p.levels.length - 1, `${floors} эт., запись ${i + 1}`));
    assert.equal(p.levels.at(-1).repeat || 1, 1);
  }
});

test('торговый центр из города открывается в редакторе вместе с магазинами', () => {
  const b = doc.view('03edbb7c65ba');
  const p = normalizeProject(furnishedProject(b, { lat: 42.8, lon: 74.6 }));
  assert.ok(p.rooms.some((r) => r.name === 'Globus') && p.items.length > 500 && p.roofs.length);
  assert.deepEqual(checkProject(p).filter((i) => i.level === 'error'), []);
});

test('в офисах и магазинах нет спален, кухонь квартир и детских', () => {
  let n = 0;
  for (const key of doc.tiles.keys()) {
    for (const b of doc.views(key)) {
      if (!['retail', 'office'].includes(b.kind) || b.area < 110 || b.area > 2500 || b.look === 'canopy') continue;
      const bad = build(b).rooms.find((r) => /Гостиная|Спальня|^Детская$|^Кухня$|Прихожая|Кухня-гостиная/.test(r.name));
      assert.equal(bad, undefined, `${b.id} ${b.name}: ${bad?.name}`);
      n++;
    }
  }
  assert.ok(n > 30, `проверено ${n}`);
});

test('Asia Mall: три этажа, вход со стороны площади на Айтматова, над атриумом стеклянный фонарь вместо глухой крыши', () => {
  for (const key of ['-2_2', '-1_2']) if (!doc.tiles.has(key)) doc.addTile(key, JSON.parse(readFileSync(new URL(`../../cities/bishkek/${key}.json`, import.meta.url), 'utf8')));
  const b = doc.view('1748f2f45fe4');
  assert.equal(b.floors, 3);
  const { front } = entries.of(b);
  const [p, q] = [b.points[front], b.points[(front + 1) % b.points.length]];
  assert.ok((p.x + q.x) / 2 > b.x + 40, 'главный вход — на восточной стене');
  const { project, origin } = interiorProject(b, flat, front);
  assert.equal(project.levels.length, 3);
  const top = project.levels.at(-1).id;
  const holes = skylightHoles(project, top);
  assert.equal(holes.length, 1);
  const hall = project.voids.find((v) => v.levelId === top).points;
  const mid = hall.reduce((a, v) => ({ x: a.x + v.x / 4, y: a.y + v.y / 4 }), { x: 0, y: 0 });
  assert.ok(pointInPolygon(mid, holes[0]), 'фонарь — над атриумом');
  // в крыше города под фонарём вырез, а рядом крыша цела
  const world = holes.map((h) => h.map((v) => ({ x: v.x + origin.x, y: v.y + origin.y })));
  const { top: y } = buildingLevels(b, flat);
  const covered = (tris, x, z) => {
    for (let i = 0; i < tris.pos.length; i += 9) {
      const t = [0, 3, 6].map((k) => ({ x: tris.pos[i + k], y: tris.pos[i + k + 2] }));
      if ([1, 4, 7].every((k) => Math.abs(tris.pos[i + k] - y) < 1e-6) && pointInPolygon({ x, y: z }, t)) return true;
    }
    return false;
  };
  const at = [mid.x + origin.x, mid.y + origin.y];
  assert.ok(covered(buildingShell(b, flat, { open: true }).plain, ...at));
  const cut = buildingShell(b, flat, { open: true, holes: world }).plain;
  assert.ok(!covered(cut, ...at) && covered(cut, at[0] - 30, at[1] + 1));
  assert.ok(openMark(b.mark).params.lanterns.length < b.mark.params.lanterns.length, 'нарисованный фонарь не закрывает стеклянный');
});
