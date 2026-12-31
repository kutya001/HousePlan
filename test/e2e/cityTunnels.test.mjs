/** Тоннели города: вид «Тоннель» в инструменте «Эстакада», манекен внизу и над тоннелем, камера, машины, отмена. */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openApp } from '../support/browser.mjs';

let app;
let page;
const ev = (fn, arg) => page.evaluate(fn, arg);
const click = async (x, y) => {
  const p = await ev(([wx, wy]) => {
    const { map } = houseplan.city;
    const r = map.canvas.getBoundingClientRect();
    return { x: r.left + r.width / 2 + (wx - map.cam.x) * map.cam.k, y: r.top + r.height / 2 + (wy - map.cam.y) * map.cam.k };
  }, [x, y]);
  await page.mouse.click(p.x, p.y);
};
const settled = () => page.waitForFunction(() => houseplan.city.view?.tiles.size > 0 && houseplan.city.view.settled && !houseplan.city.loading.size, null, { timeout: 120000, polling: 200 });
const roads = () => ev(() => houseplan.city.doc.plan.roads);
/** Поставить манекен в точку на высоту up над землёй, пройти steps шагов вперёд по yaw. */
const walk = (x, y, up, yaw, steps) =>
  ev(([x, y, up, yaw, steps]) => {
    const { walk: w, ground } = houseplan.city.view;
    w.world.reset();
    w.teleport({ x, y, yaw, up: ground(x, y) + up });
    const c = w.ctrl;
    const out = [];
    for (let i = 0; i < steps; i++) {
      if (w.world.focus(c.pos.x, c.pos.z)) c.setWorld(w.world);
      c.update(1 / 30, { x: Math.sin(yaw), y: 0, z: Math.cos(yaw), run: true });
      out.push([c.pos.x, c.pos.y - ground(c.pos.x, c.pos.z), c.pos.z]);
    }
    return out;
  }, [x, y, up, yaw, steps]);

before(async () => {
  app = await openApp({ view: 'plan' });
  page = app.page;
});
after(() => app?.close());

test('тоннель рисуется под улицей; глубина меняется в карточке, высота её отменяет', async () => {
  await ev(async () => {
    const { createTown } = await import('/js/io/cityStore.js');
    await houseplan.openCity((await createTown('Тоннельный')).id);
  });
  await page.waitForFunction(() => houseplan.city?.build && houseplan.city.doc.tiles.size === 16);
  await ev(() => {
    const { city } = houseplan;
    city.map.center(100, 100, 1);
    city.doc.changePlan((p) => p.roads.push({ id: 'top', cls: 'primary', width: 14, name: 'Верхняя', points: [{ x: 100, y: -200 }, { x: 100, y: 400 }] }));
    city.build.toggle(true);
  });
  await page.click('[data-tool="bridge"]');
  await page.selectOption('[data-key="under"]', '1');
  await page.selectOption('[data-key="bridge"]', 'tertiary');
  await page.fill('input[data-key="deep"]', '7');
  await page.locator('input[data-key="deep"]').dispatchEvent('change');
  // коротко — опуститься негде
  await click(50, 200);
  await click(66, 200);
  await page.click('[data-key="done"]');
  assert.equal((await roads()).length, 1);
  await page.click('[data-key="back"]');
  await page.click('[data-key="back"]');
  await click(-100, 100);
  await click(320, 100);
  await page.click('[data-key="done"]');
  const made = (await roads())[1];
  assert.equal(made.deep, 7);
  assert.equal(made.lift, undefined);
  const field = async (name, v) => {
    await page.fill(`.city-card [data-field="${name}"]`, v);
    await page.locator(`.city-card [data-field="${name}"]`).dispatchEvent('change');
    const { lift, deep } = (await roads())[1];
    return [lift, deep];
  };
  assert.deepEqual(await field('lift', '6'), [6, undefined]);
  assert.deepEqual(await field('deep', '6'), [undefined, 6]);
  assert.deepEqual(await ev(() => houseplan.city.doc.tiles.get('0_0').tunnels.map((b) => Math.round(b.top * 10))), [60]);
});

test('манекен проходит тоннель насквозь и ходит по улице над ним', async () => {
  await ev(() => {
    houseplan.city.select(null);
    houseplan.city.build.toggle(false);
    return houseplan.city.setMode('3d');
  });
  await page.waitForFunction(() => houseplan.city.view);
  await ev(() => houseplan.city.view.lookAt(100, 100, 120));
  await settled();
  await ev(() => houseplan.city.view.startWalk({ x: 90, y: 100 }));
  await settled();
  const way = await walk(-96, 102, 0.3, Math.PI / 2, 3000);
  const deep = way.filter(([x]) => x > 60 && x < 140).map(([, h]) => h);
  assert.ok(deep.length > 20 && Math.max(...deep) < -5.5, `под улицей: ${deep.length} шагов, ${Math.max(...deep)} м`);
  assert.ok(way.every(([, h], i) => !i || Math.abs(h - way[i - 1][1]) < 0.25), 'без прыжков и провалов');
  assert.ok(way.at(-1)[0] > 300 && Math.abs(way.at(-1)[1]) < 0.4, `вышел: ${way.at(-1)}`);
  // по улице сверху — не проваливаясь
  const over = await walk(103, 60, 0.3, 0, 500);
  assert.ok(over.at(-1)[2] > 130 && over.every(([, h]) => h > -0.1 && h < 0.6), `над тоннелем: ${over.at(-1)}`);
  // стенка внизу держит, прыжок не выносит сквозь потолок
  const wall = await walk(100, 102, -5.9, 0, 200);
  assert.ok(wall.at(-1)[1] < -5.5 && wall.at(-1)[2] < 108, `у стенки: ${wall.at(-1)}`);
  const jump = await ev(() => {
    const { walk: w, ground } = houseplan.city.view;
    const c = w.ctrl;
    let top = -99;
    for (let i = 0; i < 90; i++) {
      c.update(1 / 30, { x: 0, y: 0, z: 0, jump: i < 3 });
      top = Math.max(top, c.pos.y - ground(c.pos.x, c.pos.z));
    }
    return top;
  });
  assert.ok(jump < -2.5, `прыжок: ${jump}`);
  // перила у выемки держат
  const rail = await walk(30, 85, 0.2, 0, 300);
  assert.ok(rail.every(([, h]) => h > -0.2), `у выемки: ${rail.at(-1)}`);
});

test('камера внизу остаётся внизу, машина — на высоте проезда, отмена засыпает тоннель', async () => {
  await walk(90, 102, -5.9, Math.PI / 2, 30);
  await page.waitForTimeout(1500);
  const cam = await ev(() => {
    const { view: v } = houseplan.city;
    const f = v.tunnels.floorAt(v.camera.position.x, v.camera.position.z);
    return f && [v.camera.position.y - f.y, f.roof - v.camera.position.y];
  });
  assert.ok(cam && cam[0] > 0 && cam[1] > 0, `камера между полом и потолком: ${cam}`);
  const car = await ev(() => {
    const { view: v, doc } = houseplan.city;
    return v.tunnels.roadOn(doc.tiles.get('0_0').tunnels[0], 100, 102) - v.ground(100, 102);
  });
  assert.ok(Math.abs(car + 6) < 0.1, String(car));
  await ev(() => {
    houseplan.city.view.walk.stop();
    for (let i = 0; i < 4; i++) houseplan.city.doc.undo();
  });
  await settled();
  assert.equal(await ev(() => houseplan.city.doc.tiles.get('0_0').tunnels.length), 0);
  assert.equal(await ev(() => houseplan.city.view.tunnels.floorAt(100, 100)), null);
  assert.equal(await ev(() => [...houseplan.city.view.tiles.values()].flatMap((t) => t.quarters).reduce((n, q) => n + q.mesh.children.length, 0)), 0);
});

test('тоннель поперёк чужой глубины: карточка объясняет, почему он остался улицей', async () => {
  await ev(() => {
    const c = houseplan.city;
    c.setMode('plan');
    const road = (id, points, deep) => ({ id, cls: 'tertiary', width: 10, name: id === 'x1' ? 'Нижняя' : '', points, deep });
    c.doc.changePlan((p) => p.roads.push(road('x1', [{ x: 100, y: 300 }, { x: 500, y: 300 }], 8), road('x2', [{ x: 300, y: 100 }, { x: 300, y: 500 }], 4)));
    c.select('x2');
  });
  const text = await page.waitForSelector('p[role=status]:has-text("Нижняя")').then((e) => e.textContent());
  assert.match(text, /на глубине 8 м.*Пока это обычная улица/);
});

test('в консоли нет ошибок', () => {
  assert.deepEqual(app.errors, []);
});
