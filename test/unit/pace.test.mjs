/** Плавность важнее резкости: когда и насколько снижается подробность картинки. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Pace } from '../../js/view3d/pace.js';

const feed = (p, ms, n = 45) => {
  for (let i = 0; i < n; i++) p.tick(typeof ms === 'function' ? ms(i) : ms);
};

test('быстрый компьютер: подробность не трогаем, редкие рывки не в счёт', () => {
  let changes = 0;
  const p = new Pace(() => changes++);
  feed(p, (i) => (i % 15 ? 8 : 180), 450);
  assert.deepEqual([p.scale, changes], [1, 0]);
});

test('медленная видеокарта: точек меньше, пока кадры не станут плавными', () => {
  const p = new Pace(() => {});
  feed(p, 40);
  assert.ok(p.scale < 1);
  const first = p.scale;
  feed(p, 30);
  assert.ok(p.scale < first);
  feed(p, 18, 200);
  const last = p.scale;
  assert.ok(last > 0.5);
  p.reset();
  assert.equal(p.scale, 1);
});

test('дело не в видеокарте: резкость возвращается, больше не пробуем', () => {
  const p = new Pace(() => {});
  feed(p, 40);
  feed(p, 40, 400);
  assert.equal(p.scale, 1);
});

test('паузы между движениями камеры не считаются медленными кадрами', () => {
  const p = new Pace(() => {});
  for (let i = 0; i < 40; i++) {
    feed(p, 30, 20);
    p.tick(null);
  }
  assert.equal(p.scale, 1);
});
