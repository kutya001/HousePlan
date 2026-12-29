/** Архитектура и памятники: каталог, 3D-модели, цена, обмен, свойства, прогулка и проверка проекта. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { CATALOG, catalogItem } from '../../js/model/catalog.js';
import { ITEM_PROP_KEYS, ORDERS, itemProp, setItemProp } from '../../js/model/itemProps.js';
import { ITEM_PRICES } from '../../js/model/itemPrices.js';
import { createEmptyProject, groundLevel, SITE_LEVEL } from '../../js/model/project.js';
import { createItem } from '../../js/model/factories.js';
import { addStackedBox } from '../../js/model/operations.js';
import { importProject, toExchange } from '../../js/io/exchange.js';
import { checkProject } from '../../js/model/validate.js';
import { itemSolids } from '../../js/geometry/itemSolids.js';
import { porchSteps } from '../../js/geometry/porch.js';
import { computeWallGeometry } from '../../js/geometry/wallGeometry.js';
import { buildItem } from '../../js/view3d/builders/buildItems.js';
import { CollisionWorld } from '../../js/view3d/character/CollisionWorld.js';
import { hasSymbol } from '../../js/editor/render/symbols2d.js';

const NEW = CATALOG.filter((c) => c.category === 'arch' || c.category === 'monument');
const variants = (c) => [
  {},
  ...Object.keys(c.forms || {}).map((form) => ({ form, ...(c.sizes?.[form] || {}) })),
  ...(c.props?.order ? Object.keys(ORDERS).map((order) => ({ order, flutes: !c.props.flutes })) : []),
];
/** Все треугольники предмета в мировых координатах. */
function triangles(group) {
  const out = [];
  const v = new THREE.Vector3();
  group.updateMatrixWorld(true);
  group.traverse((o) => {
    if (!o.isMesh) return;
    const pos = o.geometry.attributes.position;
    const idx = o.geometry.index;
    const n = idx ? idx.count : pos.count;
    for (let i = 0; i < n; i += 3) {
      const t = [];
      for (let k = 0; k < 3; k++) {
        v.fromBufferAttribute(pos, idx ? idx.getX(i + k) : i + k).applyMatrix4(o.matrixWorld);
        t.push([v.x, v.y, v.z]);
      }
      out.push(t);
    }
  });
  return out;
}

test('каталог: в «Архитектуре» и «Городе и памятниках» у каждого предмета есть знак и цена', () => {
  assert.ok(NEW.filter((c) => c.category === 'arch').length >= 25);
  assert.ok(NEW.filter((c) => c.category === 'monument').length >= 25);
  for (const c of NEW) {
    assert.ok(hasSymbol(c.type), `${c.type}: нет знака на плане`);
    assert.ok(ITEM_PRICES[c.type] > 0, `${c.type}: нет цены`);
  }
});

test('3D: каждый вид — в своих габаритах, без пустых чисел и двойных граней', () => {
  const bad = [];
  for (const c of NEW) {
    for (const v of variants(c)) {
      const name = `${c.type} ${JSON.stringify(v)}`;
      const it = { ...c, id: 'i', x: 0, y: 0, rotation: 0, ...v, elevation: 0 };
      const tris = triangles(buildItem(it, 0));
      assert.ok(tris.length > 4 && tris.length <= 7000, `${name}: треугольников ${tris.length}`);
      const seen = new Set();
      let twins = 0;
      for (const t of tris) {
        for (const [x, y, z] of t) {
          assert.ok(Number.isFinite(x + y + z), `${name}: пустые числа`);
          assert.ok(
            Math.abs(x) <= it.w / 2 + 0.03 && Math.abs(z) <= it.d / 2 + 0.03 && y >= -0.03 && y <= it.h + 0.03,
            `${name}: вышел за габарит ${x.toFixed(3)} ${y.toFixed(3)} ${z.toFixed(3)}`,
          );
        }
        const keys = t.map((p) => p.map((q) => Math.round(q * 2000)).join());
        if (new Set(keys).size < 3) continue;
        // соприкоснулись спиной к спине — не видно; мерцают только грани, смотрящие в одну сторону
        const first = keys.indexOf([...keys].sort()[0]);
        const key = [0, 1, 2].map((k) => keys[(first + k) % 3]).join('|');
        if (seen.has(key)) twins++;
        seen.add(key);
      }
      if (twins) bad.push(`${name}: совпадающих граней ${twins}`);
    }
  }
  assert.deepEqual(bad, []);
});

test('обмен: свойства предметов доходят до файла и обратно, лишнее отбрасывается', () => {
  const p = createEmptyProject();
  addStackedBox(p, p.levels[0].id, -8, -8, 16, 16, {});
  let n = 0;
  for (const c of NEW) {
    if (!c.props) continue;
    const it = createItem(p.levels[0].id, c.type, 0, 0);
    if (c.forms) setItemProp(it, 'form', Object.keys(c.forms).at(-1));
    if (c.props.order) setItemProp(it, 'order', 'doric');
    if (c.props.count !== undefined) setItemProp(it, 'count', c.props.count + 1);
    if (c.props.material) setItemProp(it, 'material', (c.mats || ['granite']).at(-1));
    if (c.props.extra !== undefined) setItemProp(it, 'extra', !c.props.extra);
    it.name = `#${n++}`;
    p.items.push(it);
  }
  const back = importProject(JSON.stringify(toExchange(p))).project;
  assert.equal(back.items.length, p.items.length);
  for (const it of p.items) {
    const b = back.items.find((x) => x.type === it.type);
    for (const k of ITEM_PROP_KEYS) assert.deepEqual(itemProp(b, k), itemProp(it, k), `${it.type}.${k}`);
    assert.equal(b.color, it.color, `${it.type}: цвет`);
  }
  const it = createItem('l', 'arch_column', 0, 0, { order: 'нет такого', flutes: 'да' });
  assert.equal(it.order, undefined);
  assert.equal(it.flutes, undefined);
});

test('прогулка: колонна твёрдая, под аркой проход, по дороге и ступеням ходят', () => {
  const p = createEmptyProject();
  p.foundation = 0;
  p.items.push(createItem(SITE_LEVEL, 'mon_arch', 0, 0));
  p.items.push(createItem(SITE_LEVEL, 'arch_column', 15, 0));
  p.items.push(createItem(SITE_LEVEL, 'mon_road', 0, 15));
  p.items.push(createItem(SITE_LEVEL, 'arch_steps', 15, 15));
  const w = new CollisionWorld(p);
  const free = (x, z) => w.freeAt(x, z, 0.25, 0.4, 1.7);
  assert.ok(free(0, 0), 'под триумфальной аркой закрыто');
  assert.ok(!free(p.items[0].w / 2 - 0.4, 0), 'опора арки пустая');
  assert.ok(!free(15, 0), 'колонна пустая');
  assert.ok(free(0, 15), 'дорога мешает идти');
  const top = w.supportAt(15, 15 - catalogItem('arch_steps').d / 2 + 0.15, 3).y;
  assert.ok(top > 0.3, `на ступени не подняться: ${top}`);
});

test('купол на крыше не опускается в комнату, балка под потолком не мешает ходить', () => {
  const p = createEmptyProject();
  const l = p.levels[0];
  addStackedBox(p, l.id, -5, -5, 10, 10, { roof: 'flat' });
  p.items.push(createItem(l.id, 'arch_dome', 0, 0, { w: 4, d: 4 }));
  p.items.push(createItem(l.id, 'arch_beam', 0, 3, { w: 6 }));
  const w = new CollisionWorld(p);
  assert.ok(w.freeAt(0, 0, 0.25, 0.9, 2.1));
  assert.ok(w.freeAt(0, 3, 0.25, 0.9, 2.1));
});

test('проверка: колонны, балки и купол — не ошибки', () => {
  const p = createEmptyProject();
  const l = p.levels[0];
  addStackedBox(p, l.id, -6, -6, 12, 12, { roof: 'flat' });
  const before = checkProject(p).map((i) => i.title);
  p.items.push(createItem(l.id, 'arch_rc_column', 0, 0, { h: l.height }));
  p.items.push(createItem(l.id, 'arch_beam', 0, 0, { w: 8, elevation: l.height - 0.45 }));
  p.items.push(createItem(l.id, 'arch_dome', 0, 0, { w: 4, d: 4 }));
  assert.deepEqual(
    checkProject(p).map((i) => i.title),
    before,
  );
});

test('портик и парадная лестница заменяют обычное крыльцо', async () => {
  const { buildHousePreset } = await import('../../js/model/presets.js');
  const p = buildHousePreset('portico');
  const g = groundLevel(p);
  const geoms = computeWallGeometry(p.walls.filter((w) => w.levelId === g.id));
  assert.equal(porchSteps(p, g.id, geoms, 0.6).length, 0);
  p.items = [];
  assert.ok(porchSteps(p, g.id, geoms, 0.6).length > 0);
  assert.ok(itemSolids({ ...catalogItem('arch_portico'), x: 0, y: 0, rotation: 0, elevation: 0 }).length > 3);
});
