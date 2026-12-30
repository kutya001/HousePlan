/** Мосты города: инструмент «Эстакада», манекен на мосту и под ним, машины на его высоте, карточка, отмена. */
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

test('эстакада рисуется двумя точками над улицей; высота меняется в карточке', async () => {
  await ev(async () => {
    const { createTown } = await import('/js/io/cityStore.js');
    await houseplan.openCity((await createTown('Мостовой')).id);
  });
  await page.waitForFunction(() => houseplan.city?.build && houseplan.city.doc.tiles.size === 16);
  await ev(() => {
    const { city } = houseplan;
    city.map.center(100, 100, 1);
    city.doc.changePlan((p) => p.roads.push({ id: 'low', cls: 'primary', width: 14, name: 'Нижняя', points: [{ x: 100, y: -200 }, { x: 100, y: 400 }] }));
    city.build.toggle(true);
  });
  await page.click('[data-tool="bridge"]');
  await page.selectOption('[data-key="bridge"]', 'tertiary');
  await page.fill('input[data-key="lift"]', '7');
  await page.locator('input[data-key="lift"]').dispatchEvent('change');
  // коротко — подняться негде
  await click(50, 200);
  await click(72, 200);
  await page.click('[data-key="done"]');
  assert.equal((await roads()).length, 1);
  await page.click('[data-key="back"]');
  await page.click('[data-key="back"]');
  await click(-100, 100);
  await click(320, 100);
  await page.click('[data-key="done"]');
  const made = (await roads())[1];
  assert.equal(made.lift, 7);
  assert.equal(made.width, 10);
  assert.equal(await ev(() => houseplan.city.selected), made.id);
  await page.fill('.city-card [data-field="lift"]', '6');
  await page.locator('.city-card [data-field="lift"]').dispatchEvent('change');
  assert.equal((await roads())[1].lift, 6);
  const same = await ev(() => houseplan.city.doc.tiles.get('0_0').bridges.map((b) => [b.top, b.under.length]));
  assert.equal(same.length, 1);
  assert.ok(Math.abs(same[0][0] - 6) < 1e-6 && same[0][1] === 1);
});

test('манекен идёт по эстакаде и под ней', async () => {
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
  // с улицы вверх по спуску — до середины и дальше вниз
  const top = await walk(-96, 102, 0.3, Math.PI / 2, 3000);
  const high = top.filter(([x]) => x > 60 && x < 140).map(([, h]) => h);
  assert.ok(high.length > 20 && Math.min(...high) > 5.5, `на мосту: ${high.length} шагов, ${Math.min(...high)} м`);
  assert.ok(top.every(([, h], i) => !i || Math.abs(h - top[i - 1][1]) < 0.25), 'без прыжков и провалов');
  assert.ok(top.at(-1)[0] > 300, `дошёл до конца: ${top.at(-1)}`);
  // под мостом — по нижней улице
  const under = await walk(103, 60, 0.3, 0, 500);
  assert.ok(under.at(-1)[2] > 130, `прошёл под мостом: ${under.at(-1)}`);
  assert.ok(under.every(([, h]) => h < 0.6), 'остался на земле');
  // перила держат
  const rail = await walk(100, 103, 6.4, 0, 200);
  assert.ok(rail.at(-1)[1] > 5.5 && rail.at(-1)[2] < 108, `у перил: ${rail.at(-1)}`);
  // машина на мосту — на его высоте
  const car = await ev(() => {
    const { view: v, doc } = houseplan.city;
    const b = doc.tiles.get('0_0').bridges[0];
    return [v.bridges.roadOn(b, 100, 102) - v.ground(100, 102), v.streets.roadAt(100, 102) - v.ground(100, 102)];
  });
  assert.ok(car[0] > 5.9 && car[1] < 0.1, String(car));
  // отмена убирает эстакаду отовсюду
  await ev(() => {
    houseplan.city.view.walk.stop();
    houseplan.city.doc.undo();
    houseplan.city.doc.undo();
  });
  await settled();
  assert.equal(await ev(() => houseplan.city.doc.tiles.get('0_0').bridges.length), 0);
  assert.equal(await ev(() => houseplan.city.view.bridges.decks(100, 100).length), 0);
});

test('в консоли нет ошибок', () => {
  assert.deepEqual(app.errors, []);
});
