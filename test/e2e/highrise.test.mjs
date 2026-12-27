/** Многоэтажки в браузере: пресет, активный повтор, клик по повтору, поездка на лифте, город. */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openApp } from '../support/browser.mjs';

let app;
let page;

before(async () => {
  app = await openApp({ view: '3d', viewport: { width: 1280, height: 760 } });
  page = app.page;
  page.setDefaultTimeout(60000);
});
after(() => app?.close());

const ready = () => page.waitForFunction(() => houseplan.view3d?.root && !houseplan.view3d.dirty);

test('вкладка «Высотные здания»: здание создаётся с заданным числом этажей', async () => {
  await page.evaluate(() => houseplan.ui.presets.open('tall'));
  await page.waitForSelector('.preset-card h3:has-text("Панельная 9-этажка")');
  const card = page.locator('.preset-card', { hasText: 'Панельная 9-этажка' });
  await card.locator('input').nth(0).fill('1');
  await card.locator('input').nth(1).fill('12');
  await card.locator('button:has-text("Создать")').click();
  const ok = page.locator('.modal button:has-text("Создать"), .modal button:has-text("Продолжить"), .modal button:has-text("Заменить")');
  await page.waitForTimeout(300);
  if (await ok.count()) await ok.first().click();
  await page.waitForFunction(() => houseplan.project.levels.length === 3 && houseplan.project.levels[1].repeat === 10);
  await ready();
  assert.equal(await page.evaluate(() => houseplan.view3d.storeys.levels[0].n), 10);
});

test('повторы нарисованы копиями; панель этажей переключает настоящий этаж', async () => {
  const id = await page.evaluate(() => houseplan.project.levels[1].id);
  await page.evaluate((x) => houseplan.state.setLevel(x), id);
  await page.waitForSelector('.level-storey');
  await page.locator('.level-storey button').last().click();
  await page.waitForFunction((x) => houseplan.view3d.storeyOf(x) === 1, id);
  const r = await page.evaluate((x) => {
    const e = houseplan.view3d.storeys.levels[0];
    return { y: e.parts[0].position.y, step: e.step, floor: houseplan.view3d.floorOf(x), copies: Math.max(...e.list.map((m) => m.count)) };
  }, id);
  assert.ok(Math.abs(r.y - r.step) < 1e-6);
  assert.ok(Math.abs(r.floor - (0.6 + 2 * r.step)) < 1e-6);
  assert.equal(r.copies, 9, 'на экране все остальные повторы');
});

test('клик по дальнему повтору выделяет стену типового этажа', async () => {
  const hit = await page.evaluate(() => {
    const v = houseplan.view3d;
    v.camera.position.set(3.2, 20, 40);
    v.controls.target.set(3.2, 20, 0);
    v.controls.update();
    v.camera.updateMatrixWorld(true);
    const r = v.renderer.domElement.getBoundingClientRect();
    const h = v.pickHit({ clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 });
    const w = h && houseplan.project.walls.find((x) => x.id === (h.ref ?? v.refOf?.(h.object))?.id);
    return { storey: h?.storey, level: w?.levelId === houseplan.project.levels[1].id, y: h?.point.y };
  });
  assert.ok(hit.storey?.k > 2, JSON.stringify(hit));
  assert.ok(hit.y > 15 && hit.y < 25, JSON.stringify(hit));
});

test('подсветка выделенного — только на настоящем этаже, снятая не остаётся на повторах', async () => {
  const glow = () =>
    page.evaluate(() => {
      const { list } = houseplan.view3d.storeys.levels[0];
      return list.filter((m) => m.material.emissive?.getHex()).length;
    });
  const was = await glow();
  await page.evaluate(() => {
    const it = houseplan.project.items.find((i) => i.type === 'lift' && i.levelId === houseplan.project.levels[1].id);
    houseplan.state.setSelection([{ kind: 'item', id: it.id }]);
    houseplan.view3d.rebuild();
  });
  assert.equal(await glow(), was);
  await page.evaluate(() => houseplan.state.setSelection([]));
});

test('лифт: E — выбор этажа, поездка на 7-й, Esc закрывает выбор и не выходит из прогулки', async () => {
  await page.evaluate(() => houseplan.state.setLevel(houseplan.project.levels[0].id));
  await page.evaluate(() => houseplan.walk());
  await page.waitForFunction(() => houseplan.view3d.walking && houseplan.view3d.root);
  const lift = await page.evaluate(() => {
    const it = houseplan.project.items.find((i) => i.type === 'lift' && i.levelId === houseplan.project.levels[0].id);
    houseplan.view3d.startWalk({ at: { x: it.x, y: it.y } });
    return { x: it.x, y: it.y };
  });
  await page.waitForFunction(() => houseplan.view3d.character._nearby()?.type === 'floors');
  await page.keyboard.press('KeyE');
  await page.waitForSelector('.walk-floor');
  assert.equal(await page.locator('.walk-floor').count(), 12);
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('.walk-floor'));
  assert.equal(await page.evaluate(() => houseplan.view3d.walking), true);
  await page.keyboard.press('KeyE');
  await page.locator('.walk-floor', { hasText: /^7$/ }).click();
  await page.waitForFunction(() => houseplan.view3d.character.storey === 5 && !houseplan.view3d.character._ride, null, { timeout: 90000 });
  const r = await page.evaluate(() => {
    const v = houseplan.view3d;
    const { pos } = v.character.ctrl;
    return { x: pos.x, z: pos.z, y: pos.y, floor: v.floorOf(houseplan.project.levels[1].id), level: houseplan.state.activeLevelId === houseplan.project.levels[1].id };
  });
  assert.ok(Math.hypot(r.x - lift.x, r.z - lift.y) < 1, JSON.stringify(r));
  assert.ok(Math.abs(r.y - r.floor) < 0.1 && r.level, JSON.stringify(r));
  await page.evaluate(() => houseplan.view3d.character.stop());
});

test('типовой этаж правится один раз: команда и отмена', async () => {
  const before = await page.evaluate(() => houseplan.project.levels.length);
  await page.evaluate(() => houseplan.commands.detachTopStorey(houseplan.project.levels[1].id));
  await page.waitForFunction((n) => houseplan.project.levels.length === n + 1 && houseplan.project.levels[1].repeat === 9, before);
  await page.evaluate(() => houseplan.store.undo());
  await page.waitForFunction((n) => houseplan.project.levels.length === n && houseplan.project.levels[1].repeat === 10, before);
});

test('высотное здание ставится на место здания в городе', async () => {
  await page.evaluate(() => houseplan.openCity());
  await page.waitForFunction(() => houseplan.city?.map);
  await page.evaluate(() => houseplan.city.map.center(1190, 6177, 1)); // Асанбай
  await page.waitForFunction(() => houseplan.city.doc.tiles.size >= 2 && !houseplan.city.loading.size);
  await page.click('[data-city-mode="3d"]');
  await page.waitForFunction(() => houseplan.city.view?.tiles.size);
  const id = await page.evaluate(() => {
    const { doc, view } = houseplan.city;
    const eye = view.camera.position;
    const b = [...doc.byId.values()].filter((x) => x.kind === 'apartments').sort((p, q) => Math.hypot(p.x - eye.x, p.y - eye.z) - Math.hypot(q.x - eye.x, q.y - eye.z))[0];
    doc.edit(b.id, { house: 'preset:tower' });
    return b.id;
  });
  await page.waitForFunction((x) => houseplan.city.view.houses.get(x)?.mesh, id);
  const r = await page.evaluate((x) => {
    const { mesh } = houseplan.city.view.houses.get(x);
    const copies = mesh.children.filter((m) => m.isInstancedMesh);
    return { n: copies[0]?.count, sets: mesh.children.length };
  }, id);
  assert.equal(r.n, 38);
  assert.ok(r.sets < 80, `${r.sets} сеток`);
  await page.evaluate((x) => houseplan.city.doc.edit(x, { house: null }), id);
});

test('в консоли нет ошибок', () => {
  assert.deepEqual(app.errors, []);
});
