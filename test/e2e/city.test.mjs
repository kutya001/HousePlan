/** Режим «Город» в настоящем браузере: карта, правка здания, 3D, свой дом на месте здания, хранение правок. */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openApp } from '../support/browser.mjs';

let app;
let page;

const openCity = async () => {
  await page.evaluate(() => houseplan.openCity());
  await page.waitForFunction(() => houseplan.city?.doc && houseplan.city.doc.tiles.size === houseplan.city.doc.meta.tiles.length);
};

before(async () => {
  app = await openApp({ view: 'plan' });
  page = app.page;
});
after(() => app?.close());

test('город открывается кнопкой, здание выбирается на карте, этажность правится и отменяется', async () => {
  await page.click('.topbar button[aria-label="Город"]');
  await page.waitForFunction(() => houseplan.city?.doc && houseplan.city.doc.tiles.size === houseplan.city.doc.meta.tiles.length);
  const at = await page.evaluate(() => {
    const { doc, map } = houseplan.city;
    const b = [...doc.byId.values()].filter((x) => x.points.length === 4 && x.floors === 9).sort((p, q) => q.area - p.area)[0];
    map.center(b.x, b.y);
    const r = map.canvas.getBoundingClientRect();
    return { id: b.id, x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });
  await page.mouse.click(at.x, at.y);
  assert.equal(await page.evaluate(() => houseplan.city.selected), at.id);
  await page.fill('.city-card [data-field="floors"]', '14');
  await page.press('.city-card [data-field="floors"]', 'Enter');
  assert.equal(await page.evaluate((id) => houseplan.city.doc.view(id).floors, at.id), 14);
  await page.click('.city-bar button[aria-label="Отменить правку города"]');
  assert.equal(await page.evaluate((id) => houseplan.city.doc.view(id).floors, at.id), 9);
});

test('3D города: квадраты построены, здание находится лучом, вблизи появляются подробности', async () => {
  await page.click('[data-city-mode="3d"]');
  await page.waitForFunction(() => houseplan.city.view?.drawn > 1);
  const ok = await page.evaluate(() => {
    const { view, doc } = houseplan.city;
    const b = doc.view(houseplan.city.selected);
    view.camera.position.set(b.x, view.ground(b.x, b.y) + 300, b.y + 1);
    view.controls.target.set(b.x, view.ground(b.x, b.y), b.y);
    view.camera.lookAt(view.controls.target);
    view.camera.updateMatrixWorld();
    const r = view.renderer.domElement.getBoundingClientRect();
    const hit = view.pick(r.left + r.width / 2, r.top + r.height / 2);
    view.lookAt(b.x, b.y, 80);
    return { same: hit?.id === b.id, tiles: view.tiles.size, shells: [...view.tiles.values()].every((t) => t.shells.length > 0) };
  });
  assert.deepEqual(ok, { same: true, tiles: 4, shells: true });
  await page.waitForFunction(() => houseplan.city.view.details.has(houseplan.city.selected));
});

test('этажность набрали и сразу нажали кнопку: значение записано, нажатие не пропало', async () => {
  await page.fill('.city-card [data-field="floors"]', '7');
  await page.click('.city-card button:has-text("Поставить готовый дом")');
  await page.waitForSelector('.city-house');
  assert.equal(await page.evaluate(() => houseplan.city.doc.view(houseplan.city.selected).floors), 7);
  await page.click('.modal button[aria-label="Закрыть"]');
});

test('готовый дом встаёт на место здания; правка переживает закрытие города', async () => {
  const id = await page.evaluate(() => {
    const { doc } = houseplan.city;
    const b = [...doc.byId.values()].find((x) => x.kind === 'house');
    doc.edit(b.id, { house: 'library:dacha-6x8' });
    return b.id;
  });
  await page.waitForFunction((x) => houseplan.city.view.houses.get(x)?.mesh, id);
  // балконы прежнего здания не торчат из дома
  assert.equal(await page.evaluate((x) => !!houseplan.city.view.details.get(x)?.mesh, id), false);
  await page.evaluate(() => houseplan.city._saving);
  // правка из соседней вкладки не затирается: пишется только изменённое здание
  const both = await page.evaluate(async (x) => {
    const m = await import('./js/io/cityStore.js');
    const { doc } = houseplan.city;
    await m.saveCityEdits(doc.meta.id, ['other'], { other: { floors: 3 } });
    doc.edit(x, { name: 'Дача' });
    await houseplan.city._saving;
    return m.loadCityEdits(doc.meta.id);
  }, id);
  assert.deepEqual([both.other, both[id]], [{ floors: 3 }, { name: 'Дача', house: 'library:dacha-6x8' }]);
  await page.click('.city-bar button[aria-label="Вернуться к дому"]');
  assert.equal(await page.locator('#city-screen').count(), 0);
  assert.equal(await page.evaluate(() => document.getElementById('app').inert), false);
  await openCity();
  assert.equal(await page.evaluate((x) => houseplan.city.doc.view(x).house, id), 'library:dacha-6x8');
});

test('из здания получается проект в редакторе, и он ставится обратно в город', async () => {
  const id = await page.evaluate(() => {
    const c = houseplan.city;
    const b = [...c.doc.byId.values()].find((x) => x.kind === 'apartments' && x.floors === 5);
    c.select(b.id);
    return b.id;
  });
  await page.click('.city-card button:has-text("Сделать проект дома")');
  await page.waitForFunction(() => !houseplan.city && houseplan.project.levels.length === 5);
  await openCity();
  await page.evaluate((x) => houseplan.city.select(x), id);
  await page.click('.city-card button:has-text("Поставить мой текущий проект")');
  await page.waitForFunction((x) => houseplan.city.doc.view(x).house?.startsWith('own:'), id);
  await page.click('[data-city-mode="3d"]');
  await page.waitForFunction((x) => houseplan.city.view?.houses.get(x)?.mesh, id);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !houseplan.city);
});

test('правки не прочитались — город не открывается пустым и ничего не затирает', async () => {
  const r = await page.evaluate(async () => {
    const get = IDBObjectStore.prototype.get;
    IDBObjectStore.prototype.get = () => {
      throw new Error('сбой чтения');
    };
    await houseplan.openCity();
    const opened = !!houseplan.city;
    IDBObjectStore.prototype.get = get;
    const m = await import('./js/io/cityStore.js');
    return { opened, other: (await m.loadCityEdits('bishkek-asanbaj')).other };
  });
  assert.deepEqual(r, { opened: false, other: { floors: 3 } });
});

test('в консоли нет ошибок', () => {
  assert.deepEqual(app.errors, []);
});
