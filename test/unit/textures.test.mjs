/** Рисунки материалов: светлота, рельеф, бесшовность — расчёт идёт в числах, без браузера. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { paintPattern, patternDef, patternMaps, patternNames, FLOOR_TEXTURE, ZONE_TEXTURE } from '../../js/view3d/textures.js';
import '../../js/view3d/texturePack.js';
import { Surface, colorPixels, normalPixels, roughPixels } from '../../js/view3d/reliefMaps.js';
import { WALL_FINISHES } from '../../js/model/wallTypes.js';
import { PLINTH_FINISHES } from '../../js/model/foundation.js';
import { ROOF_COVERS } from '../../js/model/finishes.js';

test('рисунки: есть для каждой отделки; без браузера — без карт', () => {
  const names = new Set(patternNames());
  const used = [...Object.values(FLOOR_TEXTURE), ...Object.values(ZONE_TEXTURE), ...Object.values(WALL_FINISHES).map((f) => f.tex), ...Object.values(PLINTH_FINISHES).map((f) => f.tex)];
  for (const id of [...used, ...Object.keys(ROOF_COVERS).filter((c) => c !== 'plain')]) if (id) assert.ok(names.has(id), id);
  assert.equal(patternMaps('brick'), null);
});

test('рисунки: холст не больше 1024, светлота прежняя, числа конечные, повтор одинаков', () => {
  for (const kind of patternNames()) {
    const def = patternDef(kind);
    assert.ok(Math.max(...def.px) <= 1024, kind);
    for (const lite of [false, true]) {
      const s = paintPattern(kind, lite);
      assert.ok(s.a.every(Number.isFinite) && s.z.every(Number.isFinite), `${kind}: не число`);
      const px = colorPixels(s, def.tone, def.warm);
      let sum = 0;
      for (let i = 1; i < px.length; i += 4) sum += px[i];
      if (def.tone) assert.ok(Math.abs(sum / (px.length / 4) / 255 - def.tone) < 0.02, `${kind}: светлота ${sum / (px.length / 4) / 255}`);
    }
  }
  assert.deepEqual(paintPattern('brick', true).a, paintPattern('brick', true).a);
});

test('рисунки: бесшовные — на стыке повтора перепад такой же, как внутри', () => {
  for (const kind of patternNames()) {
    const { w, h, a } = paintPattern(kind);
    const col = (x, y) => Math.abs(a[y * w + x] - a[y * w + ((x + 1) % w)]);
    const row = (y, x) => Math.abs(a[y * w + x] - a[((y + 1) % h) * w + x]);
    const mean = (f, at, n) => Array.from({ length: n }, (_, i) => f(at, i)).reduce((p, c) => p + c, 0) / n;
    const worst = (f, m, n) => Math.max(...Array.from({ length: m - 1 }, (_, i) => mean(f, i, n)));
    assert.ok(mean(col, w - 1, h) <= worst(col, w, h) * 1.7 + 0.004, `${kind}: виден стык по ширине`);
    assert.ok(mean(row, h - 1, w) <= worst(row, h, w) * 1.7 + 0.004, `${kind}: виден стык по высоте`);
  }
});

test('рельеф: нормаль бугра смотрит наружу, шов кирпича ниже лица и матовее у плитки', () => {
  const s = new Surface(16, 16, [0.016, 0.016]);
  s.each((x, y, i) => (s.z[i] = 4 - Math.hypot(x - 8, y - 8) / 2));
  const n = normalPixels(s);
  const at = (x, y) => (y * 16 + x) * 4;
  assert.ok(n[at(3, 8)] < 118 && n[at(12, 8)] > 138, 'по ширине');
  assert.ok(n[at(8, 3) + 1] > 138 && n[at(8, 12) + 1] < 118, 'по высоте: строка 0 — верх');
  const b = paintPattern('brick');
  const mid = Math.round(37 / b.my) * b.w + Math.round(100 / b.mx);
  assert.ok(b.z[0] < b.z[mid] - 2, 'шов не утоплен');
  const g = roughPixels(paintPattern('tile'));
  assert.ok(g[1] > 200 && g[(60 * 512 + 60) * 4 + 1] < 120);
});
