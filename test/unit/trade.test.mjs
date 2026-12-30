/** Торговля и офис: надпись и товар (проверка, обмен туда-обратно), модели, места для сидения, проходы. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CATALOG, CATEGORIES, catalogItem } from '../../js/model/catalog.js';
import { CATALOG_TRADE, GOODS, PRICES_TRADE } from '../../js/model/catalogTrade.js';
import { TEXT_MAX, cleanText, itemProp, propFields, setItemProp } from '../../js/model/itemProps.js';
import { createEmptyProject, normalizeProject } from '../../js/model/project.js';
import { createItem } from '../../js/model/factories.js';
import { computeEstimate } from '../../js/model/estimate.js';
import { importProject, toExchange } from '../../js/io/exchange.js';
import { buildAiPrompt } from '../../js/io/aiPrompt.js';
import { buildItem } from '../../js/view3d/builders/buildItems.js';
import { hasSymbol } from '../../js/editor/render/symbols2d.js';
import { CollisionWorld } from '../../js/view3d/character/CollisionWorld.js';
import { findSpot } from '../../js/view3d/character/seats.js';

const withItems = (...items) => {
  const p = createEmptyProject();
  p.foundation = 0;
  p.items.push(...items.map(([type, opts], i) => createItem(p.levels[0].id, type, i * 6, 0, opts)));
  return p;
};
const tris = (g) => {
  let n = 0;
  g.traverse((o) => o.isMesh && (n += o.geometry.attributes.position.count / 3));
  return n;
};

test('каталог: раздел «Торговля и офис», у каждого предмета значок и цена', () => {
  assert.ok(CATEGORIES.some((c) => c.id === 'trade' && c.name === 'Торговля и офис'));
  assert.equal(CATALOG_TRADE.length, 23);
  for (const c of CATALOG_TRADE) {
    assert.equal(CATALOG.filter((x) => x.type === c.type).length, 1, c.type);
    assert.ok(hasSymbol(c.type), `${c.type}: нет значка`);
    assert.ok(PRICES_TRADE[c.type] > 0, `${c.type}: нет цены`);
  }
});

test('надпись чистится: пробелы, невидимые знаки, длина; пустая и чужая — из каталога', () => {
  assert.equal(cleanText('  Кофе\n\t и  чай\u200b\u0007 '), 'Кофе и чай');
  assert.equal([...cleanText('😀'.repeat(60))].length, TEXT_MAX);
  assert.equal(cleanText(24), '24');
  for (const bad of [null, undefined, {}, ['a'], true]) assert.equal(cleanText(bad), '');
  const it = createItem('l', 'shop_sign', 0, 0, { text: '  ОБУВЬ  ' });
  assert.equal(it.text, 'ОБУВЬ');
  setItemProp(it, 'text', '   ');
  assert.ok(!('text' in it));
  assert.equal(itemProp(it, 'text'), 'МАГАЗИН');
  assert.equal(itemProp(createItem('l', 'sofa', 0, 0, { text: 'А', goods: 'tech' }), 'text'), undefined);
});

test('загрузка файла: испорченные надпись и товар убираются, верные остаются', () => {
  const p = withItems(['shop_shelf'], ['shop_wall'], ['shop_sign'], ['kiosk_island'], ['sofa']);
  Object.assign(p.items[0], { goods: 'constructor' });
  Object.assign(p.items[1], { goods: 'books' });
  Object.assign(p.items[2], { text: { a: 1 } });
  Object.assign(p.items[3], { text: `Чехлы\n${'я'.repeat(99)}` });
  Object.assign(p.items[4], { text: 'x', goods: 'tech' });
  const n = normalizeProject(JSON.parse(JSON.stringify(p))).items;
  assert.ok(!('goods' in n[0]) && !('text' in n[2]) && !('text' in n[4]) && !('goods' in n[4]));
  assert.equal(n[1].goods, 'books');
  assert.equal(n[3].text.length, TEXT_MAX);
  assert.ok(n[3].text.startsWith('Чехлы я'));
});

test('обмен туда-обратно: в файле только отличия, надпись и товар не теряются', () => {
  const p = withItems(...Object.keys(GOODS).map((goods) => ['shop_shelf', { goods }]), ['shop_sign', { text: 'Цветы, подарки', color: '#ffcc00' }], ['shop_sign'], ['food_counter', { text: 'ПЛОВ' }]);
  const ex = toExchange(p);
  const list = ex.levels[0].furniture;
  assert.ok(!('goods' in list[0]), 'продукты — значение из каталога');
  assert.equal(list[1].goods, 'clothes');
  const back = importProject(JSON.stringify(ex)).project.items;
  const key = (i) => [i.type, i.x, i.color, itemProp(i, 'goods'), itemProp(i, 'text')].join('|');
  assert.deepEqual(back.map(key).sort(), p.items.map(key).sort());
});

test('форма и описание для ИИ: поля видны только у своих предметов', () => {
  const [goods, text] = ['Товар', 'Надпись'].map((l) => propFields().find((f) => f.label({ type: 'box' }) === l));
  assert.equal(goods.type, 'select');
  assert.equal(text.type, 'text');
  assert.ok(goods.visible({ type: 'shop_wall' }) && !goods.visible({ type: 'shop_sign' }) && text.visible({ type: 'shop_sign' }));
  const all = buildAiPrompt();
  assert.match(all, /shop_shelf — [^\n]*goods: grocery \| clothes/);
  assert.match(all, /shop_sign — [^\n]*text — надпись, до 40 знаков/);
});

test('3D: каждый товар даёт свои полки, на каждом размере — без NaN и без лишних треугольников', () => {
  for (const type of ['shop_shelf', 'shop_wall']) {
    const looks = new Set();
    for (const goods of Object.keys(GOODS)) {
      const g = buildItem({ ...catalogItem(type), id: 'x', goods, x: 0, y: 0 }, 0);
      const n = tris(g);
      assert.ok(n > 60 && n < 3600, `${type} ${goods}: ${n}`);
      looks.add(n);
    }
    assert.equal(looks.size, Object.keys(GOODS).length, type);
  }
  for (const c of CATALOG_TRADE) {
    for (const k of [0.6, 1.7]) {
      const g = buildItem({ ...c, id: 'x', x: 0, y: 0, w: c.w * k, d: c.d * k, h: c.h * k }, 0);
      g.traverse((o) => o.isMesh && o.geometry.attributes.position.array.forEach((v) => assert.ok(Number.isFinite(v), `${c.type} ×${k}`)));
    }
  }
});

test('смета: торговое оборудование — в «Мебель и техника»', () => {
  const e = computeEstimate(withItems(['atm'], ['atm']));
  const row = e.sections.flatMap((s) => s.rows).find((r) => r.key === 'item_atm');
  assert.equal(row.qty, 2);
});

test('прогулка: сквозь турникет и в примерочную проходят, вывеска не мешает, прилавок твёрдый', () => {
  const p = withItems(['turnstile'], ['fitting_room'], ['shop_sign'], ['checkout']);
  const world = new CollisionWorld(p);
  const depth = (x, z) => world.depthAt(x, z, 0.24, 0.4, 1.7);
  for (let z = -1; z <= 1; z += 0.1) assert.equal(depth(0, z), 0, `турникет ${z}`);
  assert.ok(depth(0.4, 0) > 0, 'тумба турникета');
  for (let z = 1; z >= -0.2; z -= 0.1) assert.equal(depth(6, z), 0, `примерочная ${z}`);
  assert.ok(depth(6, -0.5) > 0, 'задняя стенка');
  assert.ok(!world.solids.some((s) => s.ref?.id === p.items[2].id));
  assert.ok(depth(18, 0) > 0);
});

test('прогулка: за столом фуд-корта сидят лицом к столу, в кинозале — на ближайшем кресле', () => {
  const p = withItems(['food_table'], ['cinema_seats']);
  const front = findSpot(p.items, { x: 0.3, y: 1.1 });
  assert.equal(front.item.type, 'food_table');
  assert.ok(front.point.y > 0.5 && Math.cos(front.yaw) < -0.99, 'спереди смотрит назад, к столу');
  const back = findSpot(p.items, { x: 0.3, y: -1.1 });
  assert.ok(back.point.y < -0.5 && Math.cos(back.yaw) > 0.99);
  const xs = [-0.9, -0.3, 0.3, 0.9].map((dx) => findSpot(p.items, { x: 6 + dx, y: 0.7 }).point.x - 6);
  assert.deepEqual(xs.map((x) => Math.round(x * 10) / 10), [-0.9, -0.3, 0.3, 0.9]);
});
