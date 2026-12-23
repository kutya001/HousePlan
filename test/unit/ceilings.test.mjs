/** Потолок на этаже, где крыша стоит только над частью: терраса на крыше с надстройкой. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { roomUnderRoof } from '../../js/geometry/ceilings.js';
import { polygonArea } from '../../js/core/geometry.js';
import { buildTopCeilings, buildCornices } from '../../js/view3d/builders/buildStructure.js';
import { buildHousePreset } from '../../js/model/presets.js';
import { createItem } from '../../js/model/factories.js';
import { SITE_LEVEL, levelElevation } from '../../js/model/project.js';
import { checkProject } from '../../js/model/validate.js';

const rect = (x0, y0, x1, y1) => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
const roof = (x, y, w, d) => ({ id: 'r', levelId: 't', type: 'flat', x, y, w, d, overhang: 0.3, rotation: 0 });
const room = (points) => ({ id: 'k', levelId: 't', points });
const area = (r) => r.parts.reduce((s, p) => s + polygonArea(p), 0);

test('потолок: целиком под крышей, наполовину, рядом с крышей', () => {
  const p = { roofs: [roof(5, 5, 10, 10)] };
  const full = roomUnderRoof(p, room(rect(1, 1, 9, 9)));
  assert.equal(full.share, 1);
  assert.equal(full.parts.length, 1);
  const half = roomUnderRoof(p, room(rect(5, 1, 15, 9)));
  assert.ok(Math.abs(half.share - 0.5) < 1e-6);
  assert.ok(Math.abs(area(half) - 40) < 1e-6);
  assert.deepEqual(roomUnderRoof(p, room(rect(10, 0, 20, 10))), { parts: [], share: 0 });
  // Г-образная терраса вокруг надстройки: только край чужой крыши — потолка нет
  const L = [{ x: -10, y: -10 }, { x: 10, y: -10 }, { x: 10, y: 0.1 }, { x: 0.1, y: 0.1 }, { x: 0.1, y: 10 }, { x: -10, y: 10 }];
  assert.equal(roomUnderRoof(p, room(L)).share, 0);
});

test('потолок: две крыши внахлёст не дают двойной плиты', () => {
  const r = roomUnderRoof({ roofs: [roof(3, 5, 6, 10), roof(5, 5, 6, 10)] }, room(rect(0, 0, 16, 10)));
  assert.ok(Math.abs(area(r) - 80) < 1e-6, `площадь ${area(r)}`);
});

test('терраса на крыше: над открытой частью нет ни потолка, ни потолочного плинтуса', () => {
  const p = buildHousePreset('house2');
  const top = p.levels[1];
  p.rooms = p.rooms.filter((r) => r.levelId !== top.id);
  p.rooms.push({ id: 'open', levelId: top.id, points: rect(-5, -6, 0, 6) }, { id: 'hut', levelId: top.id, points: rect(0, -6, 5, 6) });
  p.roofs = [{ ...p.roofs[0], levelId: top.id, type: 'flat', x: 2.5, y: 0, w: 5, d: 12, rotation: 0 }];
  const ceiling = buildTopCeilings(p).find((c) => c.levelIndex === 1);
  const min = (o) => {
    let m = Infinity;
    o.traverse((n) => {
      const a = n.geometry?.attributes.position;
      for (let i = 0; a && i < a.count; i++) m = Math.min(m, a.getX(i));
    });
    return m;
  };
  assert.ok(min(ceiling.group) > -0.01, 'плита над террасой');
  const c = buildCornices(p, top, levelElevation(p, top.id));
  if (c) assert.ok(min(c) > -0.01, 'плинтус под открытым небом');
});

test('проверка: ворота в линии забора — не «за пределами участка», беседка за забором — да', () => {
  const p = buildHousePreset('house9');
  const b = p.site.boundary;
  const at = { x: (b[0].x + b[1].x) / 2, y: (b[0].y + b[1].y) / 2 };
  p.items.push(createItem(SITE_LEVEL, 'gate_swing', at.x, at.y));
  const out = () => checkProject(p).filter((i) => i.id.startsWith('so:'));
  assert.deepEqual(out(), []);
  p.items.push(createItem(SITE_LEVEL, 'gazebo', at.x, at.y - 8));
  assert.equal(out().length, 1);
});
