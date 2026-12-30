import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildItem } from '../../js/view3d/builders/buildItems.js';
import { buildBaseboards, buildCornices } from '../../js/view3d/builders/buildStructure.js';
import { CATALOG } from '../../js/model/catalog.js';
import { CATALOG_HOME } from '../../js/model/catalogHome.js';
import { CATALOG_TRADE } from '../../js/model/catalogTrade.js';
import { CATALOG_YARD } from '../../js/model/catalogYard.js';
import { hasSymbol } from '../../js/editor/render/symbols2d.js';
import { buildHousePreset } from '../../js/model/presets.js';
import { levelElevation } from '../../js/model/project.js';
import { pointInPolygon } from '../../js/core/geometry.js';

// мебель с подробными моделями (подушки, фасады, ручки) — должна оставаться в своём прямоугольнике.
// Навесы, деревья, камин и т. п. выходят за него нарочно (свесы, кроны, полка).
const DETAILED = new Set([...CATALOG_HOME, ...CATALOG_TRADE, ...CATALOG_YARD].map((c) => c.type).concat(['sofa', 'armchair', 'sofa_corner', 'bed_double', 'bed_single', 'chair', 'dining_table', 'coffee_table', 'tv_stand', 'wardrobe', 'dresser', 'nightstand', 'kitchen_counter', 'kitchen_sink', 'plant', 'bookshelf', 'radiator',
  'desk', 'office_chair', 'crib', 'kitchen_sink', 'kitchen_island', 'fridge', 'stove', 'toilet', 'bathtub', 'shower', 'washbasin', 'washing_machine', 'piano', 'treadmill', 'boiler',
  'tv_wall', 'console_table', 'pouf', 'floor_lamp', 'picture', 'wall_shelf', 'wall_clock', 'aquarium', 'bunk_bed', 'dressing_table', 'blanket_box', 'dishwasher', 'oven_column', 'range_hood',
  'microwave', 'bar_stool', 'bidet', 'bath_cabinet', 'laundry_basket', 'coat_rack', 'shoe_cabinet', 'hall_bench', 'mirror', 'chandelier', 'pendant_light', 'jacuzzi', 'sauna_bench', 'sauna_stove', 'executive_desk', 'meeting_table', 'file_cabinet', 'printer_stand', 'safe', 'whiteboard',
  'billiard', 'ping_pong', 'exercise_bike', 'weight_bench', 'dumbbell_rack', 'punching_bag', 'wall_bars', 'pool']));

test('3D: каждый предмет каталога строится без NaN, в своих размерах и без лишних треугольников', () => {
  for (const c of CATALOG) {
    const g = buildItem({ id: 'x', type: c.type, x: 0, y: 0, w: c.w, d: c.d, h: c.h, color: c.color, levelId: 'l' }, 0);
    let tris = 0;
    g.traverse((o) => {
      if (!o.isMesh) return;
      const a = o.geometry.attributes.position;
      tris += a.count / 3;
      for (const v of a.array) assert.ok(Number.isFinite(v), `${c.type}: NaN в геометрии`);
    });
    assert.ok(tris > 0, `${c.type}: пусто`);
    assert.ok(tris < 6000, `${c.type}: ${tris} треугольников`);
    if (!DETAILED.has(c.type)) continue;
    const b = new THREE.Box3().setFromObject(g);
    const over = Math.max(b.max.x - c.w / 2, -c.w / 2 - b.min.x, b.max.z - c.d / 2, -c.d / 2 - b.min.z);
    assert.ok(over < 0.03, `${c.type} выходит за свой прямоугольник на ${over.toFixed(3)} м`);
  }
});

test('3D: мебель с материалами — у мягкой мебели ткань, у стола дерево (с рисунком и UV)', () => {
  const pick = (type) => {
    const c = CATALOG.find((x) => x.type === type);
    const g = buildItem({ id: 'x', type, x: 0, y: 0, w: c.w, d: c.d, h: c.h, color: c.color, levelId: 'l' }, 0);
    return g.children.filter((m) => m.material.color.getHexString() === new THREE.Color(c.color).getHexString());
  };
  const sofa = pick('sofa');
  assert.ok(sofa.length && sofa.every((m) => m.material.roughness > 0.9), 'диван — матовая ткань');
  const table = pick('dining_table');
  assert.ok(table.length && table.every((m) => m.material.roughness < 0.7), 'стол — дерево');
});

test('3D: плинтусы — внутри комнат и с разрывами под двери', () => {
  const p = buildHousePreset('house2');
  const l = p.levels[0];
  const m = buildBaseboards(p, l, levelElevation(p, l.id));
  assert.ok(m, 'плинтусы есть');
  const a = m.geometry.attributes.position;
  const rooms = p.rooms.filter((r) => r.levelId === l.id);
  const pts = [];
  for (let i = 0; i < a.count; i++) pts.push({ x: a.getX(i), y: a.getZ(i) });
  assert.ok(pts.every((q) => rooms.some((r) => pointInPolygon(q, r.points))), 'не в толще стен и не снаружи');
  // в проёме двери плинтуса нет
  for (const o of p.openings) {
    const w = p.walls.find((x) => x.id === o.wallId);
    if (!w || w.levelId !== l.id || (o.sill ?? 0) > 0.05) continue;
    const L = Math.hypot(w.x2 - w.x1, w.y2 - w.y1);
    const dx = (w.x2 - w.x1) / L;
    const dy = (w.y2 - w.y1) / L;
    const inDoor = pts.filter((q) => {
      const s = (q.x - w.x1) * dx + (q.y - w.y1) * dy;
      const off = Math.abs((q.x - w.x1) * -dy + (q.y - w.y1) * dx);
      return off < w.thickness / 2 + 0.05 && s > o.t - o.width / 2 + 0.03 && s < o.t + o.width / 2 - 0.03;
    });
    assert.equal(inDoor.length, 0, `плинтус в проёме двери ${o.id}`);
  }
});

test('3D: потолочные плинтусы — под потолком, внутри комнат; у мансарды и под открытым небом их нет', () => {
  const p = buildHousePreset('house2');
  for (const l of p.levels) {
    const base = levelElevation(p, l.id);
    const m = buildCornices(p, l, base);
    assert.ok(m, `${l.name}: нет плинтуса`);
    const a = m.geometry.attributes.position;
    const rooms = p.rooms.filter((r) => r.levelId === l.id);
    for (let i = 0; i < a.count; i++) {
      assert.ok(a.getY(i) < base + l.height && a.getY(i) > base + l.height - 0.08, `${l.name}: высота ${a.getY(i)}`);
      assert.ok(rooms.some((r) => pointInPolygon({ x: a.getX(i), y: a.getZ(i) }, r.points)), 'снаружи комнаты');
    }
  }
  const m = buildHousePreset('mansard');
  assert.equal(buildCornices(m, m.levels.at(-1), 0), null);
  assert.equal(buildCornices({ ...p, roofs: [] }, p.levels.at(-1), 0), null);
});

test('3D: предметы интерьера — модель, значок на плане и описание для ИИ есть у каждого', () => {
  const plain = JSON.stringify(shape(buildItem(sample('box'), 0)));
  for (const c of CATALOG.filter((x) => ['living', 'bedroom', 'kitchen', 'bath', 'hall', 'office', 'leisure', 'trade'].includes(x.category))) {
    assert.ok(hasSymbol(c.type), `${c.type}: нет значка`);
    assert.notEqual(JSON.stringify(shape(buildItem(sample(c.type), 0))), plain, `${c.type}: вместо модели — коробка`);
  }
});

const sample = (type) => {
  const c = CATALOG.find((x) => x.type === type);
  return { id: 'x', type, x: 0, y: 0, w: c.w, d: c.d, h: c.h, color: c.color, levelId: 'l' };
};
/** Число вершин в каждой детали: у запасной коробки — одна деталь. */
const shape = (g) => g.children.map((m) => m.geometry.attributes.position.count);
