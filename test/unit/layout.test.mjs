import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clampSide, clampSplit, parseLayout, sideFromPointer, splitFromPointer, splitTracks, SIDE_DEFAULT, SIDE_MIN, SIDE_MAX, DEFAULT_LAYOUT } from '../../js/core/layoutMath.js';

test('панель справа: ширина в пределах и не шире 45% окна', () => {
  assert.equal(clampSide(100, 1600), SIDE_MIN);
  assert.equal(clampSide(2000, 3000), SIDE_MAX);
  assert.equal(clampSide(700, 1200), 540); // 45% от 1200
  assert.equal(clampSide(400.4, 1600), 400);
  assert.equal(clampSide(NaN, 1600), SIDE_DEFAULT);
  // узкое окно: нижняя граница важнее процента
  assert.equal(clampSide(500, 400), SIDE_MIN);
});

test('панель справа: тянем границу; почти до края — свернуть', () => {
  // взяли границу панели шириной 312 в точке x = 1280 и повели
  assert.deepEqual(sideFromPointer(312, 1280, 1180, 1600), { width: 412, collapse: false });
  assert.deepEqual(sideFromPointer(312, 1280, 1380, 1600), { width: SIDE_MIN, collapse: false });
  assert.equal(sideFromPointer(312, 1280, 1420, 1600).collapse, true);
  assert.equal(sideFromPointer(312, 1280, 1700, 1600).collapse, true); // за край окна
});

test('«План и 3D»: доля плана от 20 до 80%', () => {
  assert.equal(clampSplit(0.05), 0.2);
  assert.equal(clampSplit(0.95), 0.8);
  assert.equal(clampSplit(undefined), 0.5);
  assert.equal(splitFromPointer(300, 100, 800), 0.25);
  assert.equal(splitFromPointer(50, 100, 800), 0.2);
  assert.equal(splitFromPointer(10, 0, 0), 0.5);
  assert.equal(splitTracks(0.3), 'minmax(0, 0.3000fr) minmax(0, 0.7000fr)');
});

test('сохранённая раскладка: мусор и чужие значения не ломают интерфейс', () => {
  assert.deepEqual(parseLayout(null), { ...DEFAULT_LAYOUT });
  assert.deepEqual(parseLayout('{не json'), { ...DEFAULT_LAYOUT });
  assert.deepEqual(parseLayout('[1,2]').sideHidden, false);
  assert.deepEqual(parseLayout(JSON.stringify({ sideW: 9999, sideHidden: 'yes', split: -3 })), { sideW: SIDE_MAX, sideHidden: false, split: 0.2 });
  assert.deepEqual(parseLayout(JSON.stringify({ sideW: 380, sideHidden: true, split: 0.62 })), { sideW: 380, sideHidden: true, split: 0.62 });
});
