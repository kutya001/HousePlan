/** Камера 3D как на карте: что под курсором, то под ним и остаётся. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { MapControls } from '../../js/view3d/MapControls.js';

/** Холст-заглушка 800×600: слушатели не нужны, методы камеры зовём сами. */
function setup(opts) {
  const doc = { addEventListener() {}, removeEventListener() {} };
  const el = { style: {}, ...doc, ownerDocument: doc, getRootNode: () => doc, clientWidth: 800, clientHeight: 600, getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }) };
  const cam = new THREE.PerspectiveCamera(50, 800 / 600, 0.1, 5000);
  cam.position.set(20, 30, 40);
  cam.updateProjectionMatrix();
  const c = new MapControls(cam, el, opts);
  c.minDistance = 1;
  c.maxDistance = 400;
  c.update();
  return { c, cam };
}
/** Точка земли под точкой экрана. */
function ground({ c, cam }, x, y) {
  const d = c._ray(x, y);
  return new THREE.Vector3().copy(cam.position).addScaledVector(d, -cam.position.y / d.y);
}
const settle = (c) => {
  for (let i = 0; i < 120; i++) c.update();
};

test('камера: левая кнопка тащит, правая и средняя вращают; один палец тащит', () => {
  const { c } = setup();
  assert.deepEqual(c.mouseButtons, { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.ROTATE, RIGHT: THREE.MOUSE.ROTATE });
  assert.equal(c.touches.ONE, THREE.TOUCH.PAN);
});

test('камера: точка земли, за которую взялись, остаётся под курсором, наклон прежний', () => {
  const v = setup();
  const p = ground(v, 250, 420);
  const [phi, theta] = [v.c.getPolarAngle(), v.c.getAzimuthalAngle()];
  v.c._handleMouseDownPan({ clientX: 250, clientY: 420 });
  for (let i = 1; i <= 10; i++) v.c._handleMouseMovePan({ clientX: 250 + 30 * i, clientY: 420 - 12 * i });
  settle(v.c);
  assert.ok(ground(v, 550, 300).distanceTo(p) < 0.05);
  assert.ok(Math.abs(v.c.getPolarAngle() - phi) + Math.abs(v.c.getAzimuthalAngle() - theta) < 1e-6);
});

test('камера: колесо приближает к курсору, не поворачивая; ближе предела не подпускает', () => {
  const v = setup();
  const p = ground(v, 600, 400);
  const [phi, dist] = [v.c.getPolarAngle(), v.c.getDistance()];
  for (let i = 0; i < 4; i++) v.c._handleMouseWheel({ clientX: 600, clientY: 400, deltaY: -100 });
  settle(v.c);
  assert.ok(v.c.getDistance() < dist * 0.65, `стало ${v.c.getDistance()}`);
  assert.ok(ground(v, 600, 400).distanceTo(p) < 0.05);
  assert.ok(Math.abs(v.c.getPolarAngle() - phi) < 1e-6);
  for (let i = 0; i < 80; i++) {
    v.c._handleMouseWheel({ clientX: 600, clientY: 400, deltaY: -500 });
    v.c.update();
  }
  settle(v.c);
  assert.ok(v.c.getDistance() > 0.99);
});

test('камера: крышу приблизили — вращаемся вокруг неё; центр под землю не уходит', () => {
  const roof = new THREE.Vector3(3, 8, 2);
  const { c } = setup({ facade: true, grabAt: () => roof });
  c._handleMouseWheel({ clientX: 420, clientY: 280, deltaY: -100 });
  settle(c);
  assert.ok(Math.abs(c.target.y - 8) < 1e-6);
  for (let i = 0; i < 40; i++) {
    c._handleMouseWheel({ clientX: 420, clientY: 280, deltaY: 100 });
    c.update();
  }
  settle(c);
  assert.ok(c.target.y >= -1e-6 && c.target.y < 9);
});

test('камера: клавиши — буквы только там, где их можно занимать; с Ctrl — браузеру', () => {
  const { c } = setup();
  const key = (code, more) => ({ code, ...more });
  assert.equal(c.keyDown(key('KeyW')), false);
  assert.equal(c.keyDown(key('KeyW'), { letters: true }), true);
  assert.equal(c.keyDown(key('ArrowUp', { ctrlKey: true })), false);
  c.keyUp(key('KeyW'));
  assert.equal(c.held.size, 0);
  c.keyDown(key('ArrowUp'));
  c.enabled = false; // началась прогулка
  const at = c.target.clone();
  settle(c);
  assert.ok(c.target.distanceTo(at) < 1e-9);
});
