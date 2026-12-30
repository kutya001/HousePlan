/** Телефон 390×780: план под пальцем, меню, нижняя панель, шторка. Касания — настоящие (CDP). */
import { test, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { openApp } from '../support/browser.mjs';

let app;
let page;
let cdp;
const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
/** Точка плана → точка экрана. */
const at = (x, y) =>
  page.evaluate(([a, b]) => {
    const e = houseplan.editor;
    const p = e.viewport.toScreen({ x: a, y: b });
    const r = e.canvas.getBoundingClientRect();
    return [r.x + p.x, r.y + p.y];
  }, [x, y]);
/** Все элементы целиком на экране? */
const inside = (sel) =>
  page.evaluate((s) => {
    const list = [...document.querySelectorAll(s)].filter((e) => e.offsetParent !== null || getComputedStyle(e).position === 'fixed');
    return { n: list.length, out: list.filter((e) => ((r) => r.left < -0.5 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5)(e.getBoundingClientRect())).map((e) => e.textContent) };
  }, sel);
const select = (type) =>
  page.evaluate((t) => {
    const it = houseplan.project.items.find((i) => i.type === t);
    houseplan.state.select({ kind: 'item', id: it.id });
    return it.id;
  }, type);

before(async () => {
  app = await openApp({ view: 'plan', viewport: { width: 390, height: 780 }, context: { hasTouch: true, isMobile: true } });
  page = app.page;
  page.setDefaultTimeout(60000);
  cdp = await page.context().newCDPSession(page);
  await page.evaluate(async () => {
    const m = await import('./js/io/exchange.js');
    houseplan.commands.loadProject(m.importProject(await (await fetch('houses/semejnyj-14x12.houseplan-ai.json')).text()).project);
  });
});
// каждый сценарий — с чистого плана: упавший не должен ронять следующие
beforeEach(() =>
  page.evaluate(() => {
    houseplan.ui.side.close();
    houseplan.state.clearSelection();
    houseplan.editor.setTool('select');
  }),
);
after(() => app?.close());

test('на весь экран: с первого касания; «назад» закрывает окно; «Обычный экран» запоминается', async () => {
  const full = (on) => page.waitForFunction((v) => !!document.fullscreenElement === v, on);
  const tap = async () => {
    const [x, y] = await page.evaluate(() => ((r) => [r.x + r.width / 2, r.y + 40])(document.getElementById('plan-host').getBoundingClientRect()));
    await touch('touchStart', [[x, y]]);
    await touch('touchEnd', []);
  };
  assert.equal(await page.evaluate(() => !!document.fullscreenElement), false);
  await tap();
  await full(true);
  // браузер сбросил полный экран, окон нет — вернётся со следующего касания
  await page.evaluate(() => document.exitFullscreen());
  await full(false);
  await tap();
  await full(true);
  // «назад» при открытой шторке: браузер вышел из полного экрана — шторка закрывается
  await page.evaluate(() => houseplan.ui.side.open('catalog'));
  await page.evaluate(() => document.exitFullscreen());
  await page.waitForFunction(() => !document.body.classList.contains('sheet-open'));
  await tap();
  await full(true);
  // выключили в меню — касания больше не разворачивают
  await page.locator('#topbar .only-phone[aria-label="Меню"]').tap();
  await page.locator('.ctx-sheet button', { hasText: 'Обычный экран' }).tap();
  await full(false);
  await page.waitForFunction(() => !document.querySelector('.ctx-sheet'));
  await tap();
  await page.waitForTimeout(400);
  assert.equal(await page.evaluate(() => !!document.fullscreenElement), false);
  assert.equal(await page.evaluate(() => JSON.parse(localStorage['houseplan.settings.v1']).fullscreen), false);
  // частые касания приблизили план — вернуть, как был
  await page.evaluate(() => {
    houseplan.state.clearSelection();
    houseplan.editor.fitToContent();
  });
});

test('выделенное: все действия видны без прокрутки, свойства не закрывают сам предмет', async () => {
  const id = await select('dining_table');
  await page.waitForSelector('.selection-bar .sel-row');
  const r = await inside('.selection-bar .sel-btn');
  assert.ok(r.n >= 6 && !r.out.length, JSON.stringify(r));
  await page.evaluate(() => houseplan.ui.side.open('properties'));
  // шторка доехала (верх больше не меняется), и план сдвинулся следом
  await page.waitForFunction((i) => {
    const top = document.getElementById('side').getBoundingClientRect().top;
    const still = Math.abs(top - (window.__top ?? 0)) < 0.5;
    window.__top = top;
    const it = houseplan.project.items.find((x) => x.id === i);
    const e = houseplan.editor;
    return still && top < innerHeight * 0.5 && e.canvas.getBoundingClientRect().y + e.viewport.toScreen(it).y < top;
  }, id, { polling: 200 });
  await page.evaluate(() => houseplan.ui.side.close());
});

test('«Двигать»: стрелки сдвигают точно, вся серия отменяется одним шагом', async () => {
  const id = await select('dining_table');
  const x = () => page.evaluate((i) => houseplan.project.items.find((q) => q.id === i).x, id);
  const x0 = await x();
  await page.locator('.selection-bar .sel-btn', { hasText: 'Двигать' }).tap();
  for (let i = 0; i < 3; i++) await page.locator('.pad-arrow.right').tap();
  assert.ok((await x()) > x0 + 0.02);
  await page.locator('.selection-bar button', { hasText: 'Готово' }).tap();
  await page.evaluate(() => houseplan.commands.undo());
  assert.ok(Math.abs((await x()) - x0) < 1e-9, 'одна отмена не вернула предмет');
});

test('лупа видна, пока палец ведёт стену; касание двумя пальцами отменяет, щипок — нет', async () => {
  await page.evaluate(() => {
    houseplan.state.clearSelection();
    houseplan.editor.setTool('wall');
  });
  const a = await at(-12, 9);
  const b = await at(-12, 14);
  const walls = () => page.evaluate(() => houseplan.project.walls.length);
  const n = await walls();
  await touch('touchStart', [a]);
  await touch('touchEnd', []);
  await touch('touchStart', [a]);
  for (let i = 1; i <= 8; i++) {
    await touch('touchMove', [[a[0] + ((b[0] - a[0]) * i) / 8, a[1] + ((b[1] - a[1]) * i) / 8]]);
    await page.waitForTimeout(30);
  }
  await page.waitForFunction(() => document.querySelector('.loupe')?.offsetWidth > 60);
  await touch('touchEnd', []);
  await page.waitForFunction(() => !document.querySelector('.loupe')?.offsetWidth);
  assert.equal(await walls(), n + 1);
  await page.evaluate(() => houseplan.editor.setTool('select'));

  const two = (d) => [[195 - d, 330], [195 + d, 330]];
  await touch('touchStart', two(30));
  for (const d of [40, 50, 60]) await touch('touchMove', two(d));
  await touch('touchEnd', []);
  await page.waitForTimeout(400);
  assert.equal(await walls(), n + 1, 'щипок отменил действие');
  await touch('touchStart', two(35));
  await touch('touchEnd', []);
  await page.waitForFunction((k) => houseplan.project.walls.length === k, n);
});

test('меню ☰: до последнего пункта можно долистать, лоток инструментов сам закрывается', async () => {
  await page.locator('.topbar button').first().tap();
  await page.waitForTimeout(400);
  const last = page.locator('.ctx-menu button', { hasText: 'О программе' });
  await last.scrollIntoViewIfNeeded();
  const r = await last.boundingBox();
  assert.ok(r && r.y + r.height <= 780, JSON.stringify(r));
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('.ctx-menu'));

  await page.locator('.bb-btn', { hasText: 'Стены' }).tap();
  await page.waitForSelector('.tool-tray');
  await select('dining_table');
  await page.waitForFunction(() => !document.querySelector('.tool-tray'));
  await page.evaluate(() => houseplan.state.clearSelection());
});

test('форма этажей на телефоне: окно помещается, «Поворот» меняет этаж; «Контур» есть в лотке', async () => {
  await page.evaluate(() => {
    houseplan.setViewMode('plan');
    if (houseplan.project.levels.length < 2) houseplan.commands.addLevel('exterior');
  });
  await page.locator('.bottombar button', { hasText: 'Стены' }).tap();
  await page.locator('.tool-tray button', { hasText: 'Контур' }).tap();
  assert.equal(await page.evaluate(() => houseplan.state.toolId), 'outline');
  await page.evaluate(async () => {
    houseplan.editor.setTool('select');
    (await import('./js/ui/MassingDialogs.js')).openFloorsDialog(houseplan);
  });
  await page.locator('.modal').getByRole('button', { name: 'Поворот', exact: true }).tap();
  const box = await page.evaluate(() => {
    const m = document.querySelector('.modal').getBoundingClientRect();
    return { left: m.left, right: m.right, wide: document.querySelector('.modal-body').scrollWidth - document.querySelector('.modal-body').clientWidth };
  });
  assert.ok(box.left >= 0 && box.right <= 390 && box.wide <= 0, JSON.stringify(box));
  const was = await page.evaluate(() => houseplan.project.walls.map((w) => w.x1).join());
  await page.locator('.modal').getByRole('button', { name: 'Применить', exact: true }).tap();
  assert.notEqual(await page.evaluate(() => houseplan.project.walls.map((w) => w.x1).join()), was);
  await page.evaluate(() => houseplan.commands.undo());
});

test('в 3D своя нижняя панель: «Вид» переключает разрез, карточка предмета одна', async () => {
  await page.evaluate(() => houseplan.setViewMode('3d'));
  await page.waitForFunction(() => houseplan.view3d?.root);
  const labels = await page.evaluate(() => [...document.querySelectorAll('.bottombar button')].filter((b) => b.offsetParent).map((b) => b.textContent.trim()));
  for (const l of ['Весь дом', 'Прогулка', 'Мебель', 'Вид']) assert.ok(labels.includes(l), `нет «${l}»: ${labels}`);
  assert.equal(await page.locator('.view3d-bar').isVisible(), false);
  await page.locator('.bottombar button', { hasText: 'Вид' }).tap();
  const cut = () => page.evaluate(() => houseplan.state.settings.cutaway);
  const was = await cut();
  await page.locator('.tool-tray button', { hasText: 'Разрез' }).tap();
  assert.equal(await cut(), !was);
  await select('dining_table');
  await page.waitForSelector('.edit3d-btn');
  assert.equal(await page.locator('.selection-bar').isVisible(), false);
  const r = await inside('.edit3d-btn');
  assert.ok(r.n >= 6 && !r.out.length, JSON.stringify(r));
});

test('город: дверь здания открывается кнопкой под пальцем, название не заходит под мини-карту', async () => {
  await page.evaluate(() => houseplan.openCity('bishkek'));
  await page.evaluate(() => houseplan.city.map.center(692, 613, 1.5));
  await page.waitForFunction(() => houseplan.city.doc.byId.has('06e4a5410dbc'));
  await page.evaluate(() => houseplan.city._enter('06e4a5410dbc'));
  await page.waitForSelector('.walk-act[data-act="use"].ready');
  await page.locator('.walk-act[data-act="use"]').tap();
  await page.waitForFunction(() => houseplan.city.view.walk.view.doors.open?.size !== 0 && /Закрыть/.test(document.querySelector('.walk-act[data-act="use"]').textContent));
  const [status, map] = await page.evaluate(() => {
    const el = document.querySelector('.walk-status');
    el.textContent = 'Очень длинное название здания в центре города · 1 этаж · стоит';
    return [el.getBoundingClientRect().right, document.querySelector('.city-mini').getBoundingClientRect().left];
  });
  assert.ok(status <= map, `${status} > ${map}`);
  await page.locator('.city-walk').tap();
  await page.evaluate(() => houseplan.closeCity());
});

test('телефон: в консоли нет ошибок, страница не шире экрана', async () => {
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
  assert.deepEqual(app.errors, []);
});
