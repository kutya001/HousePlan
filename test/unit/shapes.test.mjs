/** Дом необычной формы: контуры, крыша по контуру, стена дугой, сетка колонн, стеклянный фасад. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SHAPES, arcPoints, shapeOutline } from '../../js/geometry/shapeOutline.js';
import { addStackedShape, arcWall, columnGrid, outwardSign, setGlassFacade } from '../../js/model/shapes.js';
import { createEmptyProject } from '../../js/model/project.js';
import { addOpeningAt } from '../../js/model/operations.js';
import { findFaces } from '../../js/geometry/roomDetect.js';
import { computeWallGeometry } from '../../js/geometry/wallGeometry.js';
import { itemSolids } from '../../js/geometry/itemSolids.js';
import { isSimplePolygon, pointInPolygon, polygonArea, polygonsOverlap } from '../../js/core/geometry.js';
import { buildHousePreset } from '../../js/model/presets.js';
import { importProject, toExchange } from '../../js/io/exchange.js';
import { checkProject } from '../../js/model/validate.js';
import { isBearing, wallTypeId } from '../../js/model/wallTypes.js';

const area = (pts) => Math.abs(polygonArea(pts));
const near = (a, b, tol, text) => assert.ok(Math.abs(a - b) <= tol, `${text}: ${a} и ${b}`);
const make = (shape, opts = {}) => {
  const p = createEmptyProject();
  addStackedShape(p, p.levels[0].id, -6, -4.5, 12, 9, { shape, sides: 24, floors: 2, roof: 'hip', type: 'aerated', thickness: 0.4, ...opts });
  return p;
};

test('формы дома: контур замкнут, комната одна и той же площади на каждом этаже, есть крыша', () => {
  for (const shape of Object.keys(SHAPES)) {
    const pts = shapeOutline(shape, 12, 9, 24);
    assert.ok(isSimplePolygon(pts), `${shape}: контур пересекает себя`);
    const p = make(shape);
    assert.equal(p.levels.length, 2);
    for (const l of p.levels) {
      const faces = findFaces(p.walls.filter((w) => w.levelId === l.id));
      assert.equal(faces.length, 1, `${shape}: комнат ${faces.length}`);
      near(area(faces[0].poly), area(pts), 0.05, `${shape}: площадь`);
      near(
        p.rooms.filter((r) => r.levelId === l.id).reduce((s, r) => s + area(r.points), 0),
        area(pts),
        0.05,
        `${shape}: пол`,
      );
    }
    assert.ok(p.roofs.length > 0, `${shape}: нет крыши`);
    assert.deepEqual(
      checkProject(p)
        .filter((i) => i.level === 'error')
        .map((i) => i.title),
      [],
      shape,
    );
  }
  near(area(shapeOutline('round', 10, 10, 48)), Math.PI * 25, 0.8, 'круг');
});

test('крыша по контуру переживает обмен', () => {
  const p = make('hex');
  const r = p.roofs[0];
  assert.ok(r.contour?.length >= 6);
  const back = importProject(JSON.stringify(toExchange(p))).project.roofs[0];
  assert.equal(back.contour.length, r.contour.length);
  r.contour.forEach((q, i) => q.forEach((v, k) => near(back.contour[i][k], v, 0.002, 'точка')));
});

test('дуга: концы на месте, прогиб точный, проёмы и комнаты целы, дверь не потерялась', () => {
  const pts = arcPoints({ x: 0, y: 0 }, { x: 8, y: 0 }, 2, 8);
  near(Math.max(...pts.map((q) => Math.abs(q.y))), 2, 1e-6, 'прогиб');
  assert.deepEqual(
    [pts[0], pts.at(-1)].map((q) => [Math.round(q.x), Math.round(q.y)]),
    [
      [0, 0],
      [8, 0],
    ],
  );
  for (const id of ['house9', 'house2', 'lhouse', 'portico']) {
    const p = buildHousePreset(id);
    const l = p.levels[0].id;
    const count = () => findFaces(p.walls.filter((w) => w.levelId === l)).length;
    const was = { faces: count(), doors: p.openings.length, area: area(findFaces(p.walls.filter((w) => w.levelId === l))[0].poly) };
    const w = p.walls
      .filter((x) => x.levelId === l && x.kind === 'exterior')
      .reduce((a, b) => (Math.hypot(b.x2 - b.x1, b.y2 - b.y1) > Math.hypot(a.x2 - a.x1, a.y2 - a.y1) ? b : a));
    const res = arcWall(p, w.id, 1.2 * outwardSign(p, w));
    assert.ok(res.ids.length >= 2, id);
    assert.equal(count(), was.faces, `${id}: число помещений`);
    assert.equal(p.openings.length, was.doors - res.dropped, `${id}: проёмы`);
    assert.equal(res.dropped, 0, id);
    for (const o of p.openings)
      assert.ok(
        p.walls.some((x) => x.id === o.wallId),
        `${id}: проём без стены`,
      );
    for (const r of p.rooms) assert.ok(isSimplePolygon(r.points), `${id}: ${r.name}`);
  }
  const p = createEmptyProject();
  assert.equal(arcWall(p, 'нет', 1), null);
});

test('сетка колонн: внутри дома, не в стенах и не перед дверью, балки под потолком', () => {
  for (const shape of ['rect', 'round', 'l', 'hex']) {
    const p = make(shape);
    const l = p.levels[0];
    const w = p.walls.find((x) => x.levelId === l.id);
    addOpeningAt(p, w, { x: (w.x1 + w.x2) / 2, y: (w.y1 + w.y2) / 2 }, 'door', { width: 0.8 });
    const res = columnGrid(p, l.id, { step: 4 });
    assert.ok(res.columns >= 4 && res.beams >= 2, `${shape}: ${res.columns} / ${res.beams}`);
    const pts = shapeOutline(shape, 12, 9, 24);
    const walls = [...computeWallGeometry(p.walls.filter((x) => x.levelId === l.id)).values()].map((g) => g.poly).filter(Boolean);
    for (const it of p.items.filter((i) => res.ids.includes(i.id))) {
      if (it.type === 'arch_rc_column') {
        assert.ok(pointInPolygon({ x: it.x, y: it.y }, pts), `${shape}: колонна снаружи`);
        near(it.h, l.height, 1e-6, 'высота колонны');
        for (const s of itemSolids(it)) for (const q of walls) assert.ok(!polygonsOverlap(s.poly, q), `${shape}: колонна в стене`);
      } else {
        assert.ok(it.elevation > 2 && it.elevation + it.h <= l.height + 1e-6, `${shape}: балка не под потолком`);
      }
    }
    assert.deepEqual(
      checkProject(p)
        .filter((i) => i.level === 'error')
        .map((i) => i.title),
      [],
      shape,
    );
  }
});

test('стеклянный фасад: только наружные стены, этаж или весь дом', () => {
  const p = buildHousePreset('house2');
  const [a, b] = p.levels;
  const inner = p.walls.filter((w) => w.kind === 'interior').map(wallTypeId);
  assert.ok(setGlassFacade(p, [a.id]) >= 4);
  for (const w of p.walls.filter((x) => x.kind === 'exterior')) assert.equal(wallTypeId(w) === 'curtain', w.levelId === a.id);
  setGlassFacade(p);
  assert.ok(p.walls.filter((x) => x.kind === 'exterior' && x.levelId === b.id).every((w) => wallTypeId(w) === 'curtain' && !isBearing(w)));
  assert.deepEqual(p.walls.filter((w) => w.kind === 'interior').map(wallTypeId), inner);
  assert.equal(setGlassFacade(p), 0);
});
