/** Форма зданий города, витраж, архитектурные элементы и готовые стили: контуры, рисунок, тела прогулки, хранение. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CityDoc, townMeta } from '../../js/model/city.js';
import { CITY_STYLES, styleEdit } from '../../js/model/cityStyles.js';
import { FORM_BODIES, FORM_FIELDS, FORM_PLANS, FORM_TOPS, cleanForm, formTiers, uprightFloors } from '../../js/geometry/cityForms.js';
import { MAX_PARTS, PART_KINDS, cleanParts, partValues } from '../../js/geometry/cityPartKinds.js';
import { buildingDetails, buildingShell } from '../../js/geometry/cityBuilding.js';
import { buildingEntries, buildingFaces, buildingFront, buildingLevels, innerView } from '../../js/geometry/cityFacade.js';
import { formSolids } from '../../js/geometry/cityFormMesh.js';
import { userParts } from '../../js/geometry/cityParts.js';
import { CityWorld } from '../../js/view3d/city/CityWorld.js';
import { CityEntries } from '../../js/model/cityEntries.js';
import { interiorProject } from '../../js/model/cityInterior.js';
import { isSimplePolygon, polygonArea, polygonSignedArea } from '../../js/core/geometry.js';

const FLAT = () => 0;
/** Свой городок с одним зданием. */
function town(rec, { floors = 12, w = 40, d = 22, a = 20 } = {}) {
  const doc = new CityDoc(townMeta({ id: 'town_f', name: 'Пробный' }));
  for (const key of doc.meta.tiles) doc.addTile(key, {});
  doc.changePlan((p) => p.buildings.push({ id: 'b1', x: 100, y: 100, w, d, a, floors, kind: 'office', look: 'plaster', ...rec }));
  return doc;
}
const view = (rec, size) => town(rec, size).view('b1');

/** Нет NaN, нормали единичные, обход граней по нормали, одинаковых треугольников нет. */
function sound(t, at) {
  const seen = new Set();
  for (let i = 0; i < t.pos.length; i += 9) {
    const P = t.pos.slice(i, i + 9);
    const N = t.nor.slice(i, i + 9);
    const rest = [...t.col.slice(i, i + 9), ...t.uv.slice((i / 9) * 6, (i / 9) * 6 + 6)];
    if (![...P, ...N, ...rest].every(Number.isFinite)) assert.fail(`${at}: NaN`);
    for (let k = 0; k < 9; k += 3) if (Math.abs(Math.hypot(N[k], N[k + 1], N[k + 2]) - 1) > 1e-3) assert.fail(`${at}: нормаль ${N}`);
    const [u, v] = [[0, 1, 2].map((k) => P[3 + k] - P[k]), [0, 1, 2].map((k) => P[6 + k] - P[k])];
    const c = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const same = c[0] * (N[0] + N[3] + N[6]) + c[1] * (N[1] + N[4] + N[7]) + c[2] * (N[2] + N[5] + N[8]);
    if (same < -1e-5) assert.fail(`${at}: грань вывернута ${P.map((x) => x.toFixed(2))} / ${N.map((x) => x.toFixed(2))}`);
    if (Math.hypot(...c) < 1e-6) continue;
    // стык двух соседних тел смотрит в разные стороны и снаружи не виден — это не мерцание
    const key = `${[0, 3, 6].map((k) => P.slice(k, k + 3).map((q) => Math.round(q * 500)).join()).sort().join('|')}/${N.slice(0, 3).map((q) => Math.round(q * 4))}`;
    if (seen.has(key)) assert.fail(`${at}: две одинаковые грани ${P.map((x) => x.toFixed(2))}`);
    seen.add(key);
  }
}
const both = (s) => ({ ...s.plain, pos: [...s.wall.pos, ...s.plain.pos], nor: [...s.wall.nor, ...s.plain.nor], uv: [...s.wall.uv, ...s.plain.uv], col: [...s.wall.col, ...s.plain.col] });
const count = (t) => t.pos.length / 9;

const plans = Object.keys(FORM_PLANS).map((plan) => ({ plan }));
const bodies = Object.keys(FORM_BODIES).flatMap((body) => [{ body }, { body, plan: 'soft', podium: 2 }]);
const tops = Object.keys(FORM_TOPS).flatMap((top) => [{ top }, { top, plan: 'round', topGlass: true, spire: 12 }]);
const FORMS = [...plans, ...bodies, ...tops, { body: 'twins', bridge: 8, drop: 3 }, { body: 'twist', twist: 8, top: 'gable' }, { body: 'taper', taper: 0.95 }].map(cleanForm).filter(Boolean);

test('форма: этажи покрыты ярусами без пропусков, контуры простые, внутри участка и одного обхода', () => {
  for (const floors of [1, 2, 5, 12, 60]) {
    for (const form of FORMS) {
      const at = `${JSON.stringify(form)}, этажей ${floors}`;
      const v = view({ form }, { floors });
      assert.ok(v.tiers?.length, at);
      const own = v.tiers.filter((t) => !t.body);
      assert.equal(own[0].f0, 0, at);
      own.forEach((t, i) => assert.equal(t.f1, own[i + 1]?.f0 ?? floors, at));
      assert.ok(v.tiers.some((t) => t.last), at);
      for (const t of v.tiers) {
        for (const pts of [t.lo, t.hi]) {
          assert.ok(polygonSignedArea(pts) > 1 && isSimplePolygon(pts), `${at}: контур`);
          assert.equal(pts.length, t.lo.length, at);
          if (form.body !== 'twist') assert.ok(polygonArea(pts) <= 40 * 22 + 1, `${at}: больше участка`);
        }
      }
      assert.ok(uprightFloors(v) >= 1, at);
    }
  }
  const lot = view({}).points;
  const rect = view({}).rect;
  const area = (form) => polygonArea(formTiers(form, lot, rect, 12).at(-1).lo);
  assert.ok(Math.abs(area({ plan: 'round' }) / (Math.PI * 20 * 11) - 1) < 0.03, 'овал');
  assert.ok(Math.abs(area({ podium: 2, inset: 4 }) - 32 * 14) < 1, 'стилобат');
  assert.ok(Math.abs(area({ size: 0.5 }) - 20 * 22) < 1, 'длина корпуса');
  const top = formTiers({ body: 'taper', taper: 0.5 }, lot, rect, 12).at(-1).hi;
  assert.ok(Math.abs(polygonArea(top) - 40 * 22 * 0.25) < 1, 'сужение');
  const twist = formTiers({ body: 'twist', twist: 3 }, lot, rect, 12);
  assert.ok(Math.abs(polygonArea(twist.at(-1).hi) - 880) < 1, 'скрутка площадь не меняет');
});

test('форма: рисунок целый, крыша и тела прогулки стоят на верхнем ярусе, вблизи и вдали', () => {
  for (const look of ['plaster', 'glass', 'public', 'panel']) {
    for (const form of FORMS) {
      const at = `${look} ${JSON.stringify(form)}`;
      const v = view({ form, look, ...(look === 'glass' ? { glass: { step: 1.5 } } : {}) });
      const lv = buildingLevels(v, FLAT);
      for (const opts of [{}, { simple: true }, { open: true }]) {
        const s = both(buildingShell(v, FLAT, opts));
        assert.ok(count(s) >= 2, at);
        sound(s, `${at} ${JSON.stringify(opts)}`);
      }
      const near = count(both(buildingShell(v, FLAT)));
      assert.ok(near < 12000, `${at}: ${near} треугольников`);
      sound(buildingDetails(v, FLAT), `${at}: подробности`);
      const solids = formSolids(v, lv);
      assert.ok(Math.max(...solids.map((s) => s.y1)) >= lv.top - 1e-6, at);
      for (const s of solids) assert.ok(s.y1 > s.y0 && polygonArea(s.poly) > 0, at);
    }
  }
});

test('витраж: стойки с заданным шагом, стекло своего цвета, только у стеклянного облика', () => {
  const v = view({ look: 'glass', glass: { tint: '#558899', step: 2 } });
  assert.equal(v.color, '#558899');
  assert.equal(view({ look: 'brick', glass: { step: 2 } }).glass, undefined);
  assert.equal(buildingFaces(v, buildingLevels(v, FLAT)).length, 4);
  sound(both(buildingShell(v, FLAT)), 'витраж');
  assert.ok(count(buildingDetails(v, FLAT)) > count(buildingDetails(v, FLAT, { full: false })) + 200, 'вблизи — настоящие стойки');
});

test('элементы: каждый вид рисуется целым на любой форме и не закрывает вход', () => {
  const shapes = [null, { plan: 'round' }, { body: 'steps', podium: 2 }, { body: 'twist', plan: 'soft' }, { body: 'twins' }];
  for (const kind of Object.keys(PART_KINDS)) {
    for (const form of shapes) {
      const flags = Object.fromEntries(Object.keys(PART_KINDS[kind].flags).map((k) => [k, true]));
      for (const part of [{ kind }, { kind, side: 'all', ...flags }, { kind, side: 'back', s: 3 }]) {
        const at = `${JSON.stringify(part)} на ${JSON.stringify(form)}`;
        const v = view({ parts: [part], form });
        const { t, solids } = userParts(v, FLAT);
        assert.ok(count(t) > 0, `${at}: пусто`);
        assert.ok(count(t) < 45000, `${at}: ${count(t)} треугольников`);
        sound(t, at);
        const b = v.points;
        const [p, q] = [b[buildingFront(v)], b[(buildingFront(v) + 1) % b.length]];
        const L = Math.hypot(q.x - p.x, q.y - p.y);
        const [ux, uy] = [(q.x - p.x) / L, (q.y - p.y) / L];
        const { floor } = buildingLevels(v, FLAT);
        for (const d of buildingEntries(v, FLAT).list) {
          // по дорожке от двери на шесть метров — ни одного тела на высоте человека
          for (let o = 0.6; o < 6; o += 0.3) {
            const at2 = { x: p.x + ux * d.s + uy * o, y: p.y + uy * d.s - ux * o };
            for (const s of solids) if (s.y0 < floor + 1.8 && s.y1 > floor + 0.4) assert.ok(!inPoly(at2, s.poly), `${at}: дверь закрыта`);
          }
        }
      }
    }
  }
});
const inPoly = (p, poly) => {
  let on = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [a, b] = [poly[i], poly[j]];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) on = !on;
  }
  return on;
};

test('готовые стили: подходят маленькому и большому зданию, целые и в пределах бюджета', () => {
  for (const style of Object.keys(CITY_STYLES)) {
    for (const [w, d, floors] of [[14, 10, 2], [40, 22, 9], [90, 30, 16], [22, 60, 60]]) {
      const doc = town({}, { w, d, floors });
      doc.edit('b1', styleEdit(style, doc.view('b1')));
      const v = doc.view('b1');
      const at = `${style} ${w}×${d}, ${v.floors} эт.`;
      assert.deepEqual(cleanForm(v.form), v.form ?? null, at);
      assert.ok(v.parts?.length, at);
      const all = [both(buildingShell(v, FLAT)), userParts(v, FLAT).t, buildingDetails(v, FLAT)];
      all.forEach((t, i) => sound(t, `${at} ${i}`));
      const n = all.reduce((s, t) => s + count(t), 0);
      assert.ok(n < 130000, `${at}: ${n} треугольников`);
      const far = count(both(buildingShell(v, FLAT, { simple: true }))) + count(userParts({ ...v }, FLAT, { simple: true }).t);
      assert.ok(far < 26000, `${at}: издали ${far}`);
      const before = doc.view('b1');
      doc.undo();
      assert.equal(doc.view('b1').parts, undefined, `${at}: отмена`);
      assert.ok(before.parts);
    }
  }
});

test('хранение: лишнее отбрасывается, значения в пределах, правки проходят файл и отмену', () => {
  assert.equal(cleanForm({ plan: 'lot', body: 'straight', size: 1 }), null);
  assert.deepEqual(cleanForm({ plan: 'звезда', body: 'twist', twist: 900, taper: 0.5, x: 1 }), { body: 'twist', twist: FORM_FIELDS.twist.max });
  assert.deepEqual(cleanForm({ body: 'steps', steps: [[8, 2], [4, 99], ['a', 1], [4, 1]] }).steps, [[4, 30], [8, 2]]);
  assert.equal(cleanForm({ __proto__: { plan: 'round' } })?.constructor, cleanForm({ plan: 'round' })?.constructor);
  const parts = cleanParts([{ kind: 'dome', w: 1e9, color: 'red', ribs: 1 }, { kind: 'нет' }, null, { kind: 'sign', text: ' АБВ ' }, { kind: 'toString' }]);
  assert.deepEqual(parts, [{ kind: 'dome', w: 200 }, { kind: 'sign', text: 'АБВ' }]);
  assert.equal(partValues(parts[0]).h, 6);
  assert.equal(cleanParts(Array(99).fill({ kind: 'bay' })).length, MAX_PARTS);

  const doc = town({});
  doc.edit('b1', { form: { plan: 'round', top: 'dome' }, parts: [{ kind: 'clock' }], look: 'glass', glass: { step: 99 }, front: 2 });
  const rec = doc.plan.buildings[0];
  assert.deepEqual(rec.form, { plan: 'round', top: 'dome' });
  assert.equal(rec.glass.step, 6);
  assert.equal(rec.front, 2);
  const copy = new CityDoc(doc.meta);
  for (const key of doc.meta.tiles) copy.addTile(key, {});
  copy.replaceEdits({ x1: { form: { plan: 'cross' }, parts: [{ kind: 'bay' }], front: 1 } }, JSON.parse(JSON.stringify(doc.plan)));
  assert.deepEqual(copy.plan.buildings[0], rec);
  assert.deepEqual(copy.edits.x1, { form: { plan: 'cross' }, parts: [{ kind: 'bay' }], front: 1 });
  doc.edit('b1', { form: null, parts: null, glass: null, front: null });
  const plain = doc.view('b1');
  assert.ok(!plain.tiers && !plain.parts && !plain.glass);
  doc.undo();
  assert.equal(doc.view('b1').form.plan, 'round');
});

test('прогулка: стены — по ярусам, внутрь — на этажи одинакового контура, над ними — верх здания', () => {
  for (const form of FORMS) {
    const at = JSON.stringify(form);
    const doc = town({ form });
    const v = doc.view('b1');
    const inner = innerView(v, FLAT);
    assert.equal(inner.floors, uprightFloors(v), at);
    const { project } = interiorProject(inner, FLAT, buildingFront(v));
    assert.ok(project.walls.length >= 3, at);
  }
  const doc = town({ form: { body: 'steps', steps: [[4, 3]], podium: 1, inset: 5 }, a: 0 });
  const v = doc.view('b1');
  const { floor, floorH, top } = buildingLevels(v, FLAT);
  const w = new CityWorld(doc, FLAT, new CityEntries(doc, FLAT));
  const high = (x, y) => w.supportAt(x, y, 1e4).y;
  w.focus(100, 100);
  assert.ok(Math.abs(high(100, 100) - top) < 0.01, 'верх башни');
  assert.ok(Math.abs(high(81, 100) - floor - floorH) < 0.01, 'на краю стилобата стоят на его крыше');
  assert.ok(Math.abs(high(86.5, 100) - floor - floorH * 4) < 0.01, 'на уступе');
  assert.ok(!w.inside({ x: 81, y: top - 1, z: 100 }) && w.inside({ x: 100, y: top - 1, z: 100 }));
  // внутри открыт только стилобат, башня над ним сплошная
  w.setInner({ b: v, outline: v.points, low: 0, top: floor + floorH, base: floor, origin: { x: 1e6, y: 1e6 }, pits: [], world: null });
  w.focus(100, 100);
  assert.ok(Math.abs(w.supportAt(100, 100, floor + 0.5).y - floor) < 0.03, 'пол первого этажа');
  assert.ok(!w.solids.some((s) => s.kind === 'wall' && s.y0 < floor + floorH - 0.01), 'стен-коробок на открытом этаже нет');
  assert.ok(Math.abs(high(100, 100) - top) < 0.01);
});
