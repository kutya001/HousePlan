/** «Строить» в городе: рисование по карте мышью и пальцем, карточки, перенос, готовый дом, свой городок, хранение и файл. */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openApp } from '../support/browser.mjs';
import { sseStream } from '../sse.mjs';

let app;
let page;
const ev = (fn, arg) => page.evaluate(fn, arg);
/** Точка города → точка окна. */
const at = (x, y) =>
  ev(([wx, wy]) => {
    const { map } = houseplan.city;
    const r = map.canvas.getBoundingClientRect();
    return { x: r.left + r.width / 2 + (wx - map.cam.x) * map.cam.k, y: r.top + r.height / 2 + (wy - map.cam.y) * map.cam.k };
  }, [x, y]);
const click = async (x, y) => {
  const p = await at(x, y);
  await page.mouse.click(p.x, p.y);
};
const drag = async (from, to) => {
  const [a, b] = [await at(...from), await at(...to)];
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 3 });
  await page.mouse.move(b.x, b.y, { steps: 3 });
  await page.mouse.up();
};
const plan = () => ev(() => houseplan.city.doc.plan);
const ready = () => page.waitForFunction(() => houseplan.city?.build && (houseplan.city.doc.tiles.size || !houseplan.city.doc.meta.own) && !houseplan.city.loading.size);
const settled = () => page.waitForFunction(() => houseplan.city.view?.tiles.size > 0 && houseplan.city.view.settled && !houseplan.city.loading.size, null, { timeout: 90000, polling: 200 });

before(async () => {
  app = await openApp({ view: 'plan' });
  page = app.page;
});
after(() => app?.close());

test('новый городок: квартал обводится точками, застраивается, меняется и отменяется', async () => {
  await ev(() => houseplan.openCity());
  await ready();
  await page.click('.city-bar button[aria-label="Меню города"]');
  await page.click('.ctx-menu >> text=Города и городки');
  await page.fill('.city-towns input', 'Ак-Жол');
  await page.click('.city-towns >> text=Создать');
  await page.waitForFunction(() => houseplan.city?.doc?.meta.own && houseplan.city.build?.open);
  await page.waitForFunction(() => houseplan.city.doc.tiles.size === 16);
  assert.equal(await page.textContent('.city-title'), 'Ак-Жол');
  await ev(() => houseplan.city.map.center(100, 100, 1));
  await page.click('[data-tool="quarter"]');
  await page.selectOption('[data-key="style"]', 'private');
  for (const p of [[0, 0], [300, 0], [300, 240], [0, 240]]) await click(...p);
  await page.click('[data-key="done"]');
  let p = await plan();
  const id = p.areas[0].id;
  assert.equal(await ev(() => houseplan.city.selected), id);
  assert.ok(p.buildings.length > 50, `домов ${p.buildings.length}`);
  const first = JSON.stringify(p.buildings);
  await page.click('[data-field="again"]');
  p = await plan();
  assert.notEqual(JSON.stringify(p.buildings), first);
  await page.selectOption('.city-card [data-field="style"]', 'center');
  p = await plan();
  assert.ok(p.buildings.some((b) => b.kind === 'apartments'));
  // угол тянется — квартал перестраивается под новый контур
  await drag([300, 240], [380, 300]);
  p = await plan();
  assert.ok(Math.abs(p.areas[0].points[2].x - 380) < 3, JSON.stringify(p.areas[0].points));
  await ev(() => houseplan.city.doc.undo());
  assert.equal((await plan()).areas[0].points[2].x, 300);
  // слишком малым квартал не сделать
  await drag([300, 240], [3, 3]);
  assert.equal((await plan()).areas[0].points[2].x, 300);
});

test('дорога: точки, Backspace и Enter; конец прилипает к соседней дороге; карту при этом можно двигать', async () => {
  await ev(() => houseplan.city.select(null));
  await page.click('[data-tool="road"]');
  await page.selectOption('[data-key="road"]', 'tertiary');
  await click(-250, -60);
  await click(-100, -60);
  await click(-50, 30);
  await page.keyboard.press('Backspace');
  const was = await ev(() => houseplan.city.map.cam.x);
  await drag([-150, 100], [-130, 100]);
  assert.ok(Math.abs((await ev(() => houseplan.city.map.cam.x)) - was) > 10, 'движение с нажатием сдвинуло карту');
  await click(350, -60);
  await page.locator('.city-canvas').first().focus().catch(() => {});
  await page.keyboard.press('Enter');
  let { roads } = await plan();
  const main = roads.find((r) => !r.q);
  assert.equal(main.points.length, 3);
  assert.equal(await ev(() => houseplan.city.build.tool), null);
  await ev(() => houseplan.city.select(null));
  await page.click('[data-tool="road"]');
  await click(-200, 150);
  await click(-200, -52); // в 8 точках от оси первой дороги
  await page.keyboard.press('Enter');
  ({ roads } = await plan());
  const y = roads.filter((r) => !r.q)[1].points[1].y;
  assert.ok(Math.abs(y - main.points[0].y) < 1.5, `прилип к дороге: ${y}`);
});

test('двойной щелчок заканчивает рисование и не сдвигает карту; отмена снимает выбор', async () => {
  await ev(() => houseplan.city.select(null));
  await page.click('[data-tool="road"]');
  await click(-250, 200);
  const cam = await ev(() => ({ ...houseplan.city.map.cam }));
  const p = await at(-150, 230);
  await page.mouse.dblclick(p.x, p.y);
  assert.equal(await ev(() => houseplan.city.doc.own(houseplan.city.selected)?.type), 'roads');
  assert.deepEqual(await ev(() => ({ ...houseplan.city.map.cam })), cam);
  await ev(() => houseplan.city.doc.undo());
  assert.equal(await ev(() => houseplan.city.selected), null);
  assert.equal(await page.isVisible('.city-card'), false);
});

test('здание встаёт вдоль дороги, тянется, поворачивается, копируется и удаляется', async () => {
  await ev(() => houseplan.city.select(null));
  await page.click('[data-tool="building"]');
  await page.selectOption('[data-key="building"]', 'five');
  await click(-120, -110);
  const own = () => ev(() => houseplan.city.doc.own(houseplan.city.selected)?.rec);
  let b = await own();
  assert.equal(b.floors, 5);
  assert.ok(Math.min(b.a % 180, 180 - (b.a % 180)) < 2, `вдоль дороги: ${b.a}`);
  await drag([b.x, b.y], [b.x - 40, b.y - 30]);
  const moved = await own();
  assert.ok(Math.abs(moved.x - b.x + 40) < 3 && Math.abs(moved.y - b.y + 30) < 3);
  await page.fill('.city-card [data-field="a"]', '45');
  await page.press('.city-card [data-field="a"]', 'Enter');
  assert.equal((await own()).a, 45);
  await page.click('.city-card >> text=Копия рядом');
  b = await own();
  assert.notEqual(b.id, moved.id);
  await ev(() => document.activeElement?.blur());
  await page.keyboard.press('Delete');
  assert.equal(await ev((id) => houseplan.city.doc.own(id), b.id), null);
  assert.ok(await ev((id) => !!houseplan.city.doc.own(id), moved.id));
});

test('готовый дом ставится на свободное место и виден в 3D вместе с кварталом', async () => {
  await page.click('[data-tool="house"]');
  await page.click('[data-house="brick5"]');
  await page.waitForFunction(() => houseplan.city.build.draw.mode === 'building');
  await click(-280, 60);
  const id = await ev(() => houseplan.city.selected);
  assert.equal(await ev((i) => houseplan.city.doc.view(i).house, id), 'preset:brick5');
  await page.click('[data-city-mode="3d"]');
  await settled();
  await page.waitForFunction((i) => houseplan.city.view.houses.get(i)?.mesh, id);
  const shells = await ev(() => [...houseplan.city.view.tiles.values()].reduce((n, t) => n + t.shells.reduce((m, s) => m + s.userData.ranges.length, 0), 0));
  assert.ok(shells > 5, `зданий в 3D ${shells}`);
  // правка плана перерисовывает землю своих квадратов
  const stale = await ev(() => {
    // в одном вызове: между двумя браузер успевал перерисовать землю до проверки
    houseplan.city.doc.changePlan((p) => p.areas.push({ id: 'pond', kind: 'water', points: [{ x: 20, y: -300 }, { x: 90, y: -300 }, { x: 60, y: -220 }] }));
    return [...houseplan.city.view.tiles.values()].some((t) => t.quarters.some((q) => q.rev !== t.tile.rev));
  });
  assert.equal(stale, true);
  await settled();
  assert.equal(await ev(() => [...houseplan.city.view.tiles.values()].every((t) => t.quarters.every((q) => q.rev === t.tile.rev))), true);
  // дом снесли — его проекта в 3D больше нет
  await ev((i) => houseplan.city.build.remove(i), id);
  assert.equal(await ev((i) => houseplan.city.view.houses.has(i), id), false);
});

test('городок переживает закрытие, открывается следующим, а его файл — это отдельный городок', async () => {
  const now = await plan();
  const id = await ev(() => houseplan.city.doc.meta.id);
  await ev(() => houseplan.city._saving);
  await ev(() => houseplan.closeCity());
  await page.click('.topbar button[aria-label="Город"]');
  await ready();
  assert.equal(await ev(() => houseplan.city.doc.meta.id), id);
  assert.deepEqual(await plan(), now);
  const text = await ev(async () => {
    const m = await import('./js/io/cityStore.js');
    const { doc } = houseplan.city;
    return m.cityEditsFile(doc.meta, doc.edits, doc.plan);
  });
  await page.click('.city-bar button[aria-label="Меню города"]');
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('.ctx-menu >> text=Открыть файл правок')]);
  await chooser.setFiles({ name: 'town.json', mimeType: 'application/json', buffer: Buffer.from(text) });
  await page.waitForFunction((old) => houseplan.city?.build && houseplan.city.doc.meta.id !== old, id);
  assert.deepEqual(await plan(), now);
  assert.equal(await page.textContent('.city-title'), 'Ак-Жол');
});

test('квартал по описанию (API подменён): место, слова, план, правка словами и отмена', async () => {
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
  const asked = [];
  const replies = [];
  await page.route('https://api.anthropic.com/**', (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { ...cors, 'access-control-allow-methods': 'GET,POST' } });
    asked.push(route.request().postDataJSON());
    return route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'text/event-stream' }, body: replies.shift() });
  });
  await ev(() => localStorage.setItem('houseplan.ai.key.v1', `sk-ant-api03-${'t'.repeat(40)}`));
  const nine = (x, y) => ({ x, y, w: 72, d: 13, floors: 9, kind: 'apartments' });
  const pond = { kind: 'water', points: [[110, 70], [180, 70], [180, 130], [110, 130]] };
  const road = { cls: 'service', points: [[0, 60], [200, 60]] };
  replies.push(sseStream({ tool: 'build_quarter', input: { summary: 'Два дома и пруд', buildings: [nine(50, 20), nine(50, 60)], roads: [road], areas: [pond] }, id: 't1' }), sseStream({ tool: 'build_quarter', input: { summary: 'Два дома и пруд', buildings: [nine(50, 20), nine(50, 100)], roads: [road], areas: [pond] }, id: 't2' }));
  const was = await plan();
  await ev(() => houseplan.city.select(null));
  if (!(await page.isVisible('.city-tools'))) await page.click('.city-build-btn');
  await ev(() => houseplan.city.map.center(1100, 1100, 1.5));
  await page.click('[data-tool="words"]');
  for (const p of [[1000, 1000], [1200, 1000], [1200, 1160], [1000, 1160]]) await click(...p);
  await page.click('[data-key="done"]');
  // закрыли окно — обведённое место осталось, обводить заново не нужно
  await page.waitForSelector('.city-words');
  await page.keyboard.press('Escape');
  await page.waitForSelector('.city-words', { state: 'detached' });
  await page.click('[data-key="done"]');
  await page.fill('.city-words textarea', 'Две девятиэтажки и пруд');
  await page.click('[data-key="make"]');
  await page.waitForSelector('.city-words', { state: 'detached' });
  assert.equal(asked.length, 2, 'замечания ушли обратно');
  let p = await plan();
  const id = await ev(() => houseplan.city.selected);
  assert.equal(p.buildings.filter((b) => b.q === id).length, 2);
  assert.equal(await page.textContent('.city-about'), 'Две девятиэтажки и пруд');
  replies.push(sseStream({ tool: 'build_quarter', input: { summary: 'Остался один дом', buildings: [nine(50, 20)], roads: [road], areas: [pond] } }));
  await page.click('[data-field="words"]');
  await page.fill('.city-words textarea', 'Убери южный дом');
  await page.click('[data-key="make"]');
  await page.waitForSelector('.city-words', { state: 'detached' });
  assert.match(asked[2].messages[0].content[0].text, /СЕЙЧАС В КВАРТАЛЕ.*"floors":9/);
  p = await plan();
  assert.equal(p.buildings.filter((b) => b.q === id).length, 1);
  await ev(() => houseplan.city.doc.undo());
  await ev(() => houseplan.city.doc.undo());
  assert.deepEqual(await plan(), was, 'каждая просьба — один шаг отмены');
  await page.unroute('https://api.anthropic.com/**');
  await ev(() => localStorage.removeItem('houseplan.ai.key.v1'));
});

test('в настоящем городе: здание сносится и возвращается, парк скрывает дома; городок удаляется', async () => {
  const id = await ev(() => houseplan.city.doc.meta.id);
  await ev(() => {
    houseplan.closeCity();
    return houseplan.openCity('bishkek');
  });
  await ready();
  await ev(() => houseplan.city.map.center(1190, 6177, 1));
  await page.waitForFunction(() => houseplan.city.doc.tiles.size >= 2 && !houseplan.city.loading.size);
  const b = await ev(() => {
    const { doc, map } = houseplan.city;
    const x = [...doc.byId.values()].filter((v) => v.points.length === 4 && v.floors === 9).sort((p, q) => q.area - p.area)[0];
    map.center(x.x, x.y, 1);
    return { id: x.id, x: x.x, y: x.y };
  });
  await click(b.x, b.y);
  await page.click('.city-card >> text=Снести здание');
  assert.equal(await ev((i) => houseplan.city.doc.view(i), b.id), null);
  assert.equal(await page.isVisible('.city-card'), false);
  await page.click('.toast button:has-text("Вернуть")');
  assert.ok(await ev((i) => houseplan.city.doc.view(i), b.id));
  await page.click('.city-build-btn');
  await page.click('[data-tool="area"]');
  for (const [dx, dy] of [[-120, -90], [120, -90], [120, 90], [-120, 90], [-120, -90]]) await click(b.x + dx, b.y + dy);
  assert.equal(await ev(() => houseplan.city.doc.own(houseplan.city.selected).rec.kind), 'park');
  assert.equal(await ev((i) => houseplan.city.doc.view(i), b.id), null);
  await page.click('.city-card >> text=Удалить участок');
  assert.ok(await ev((i) => houseplan.city.doc.view(i), b.id));
  await page.click('.city-bar button[aria-label="Меню города"]');
  await page.click('.ctx-menu >> text=Города и городки');
  await page.waitForSelector('.city-town');
  const n = await page.locator('.city-town').count();
  await page.locator('.city-town', { has: page.locator(`[data-town="${id}"]`) }).locator('.icon-btn').click();
  await page.click('.modal-actions .btn-primary');
  await page.waitForFunction(async (i) => !(await (await import('./js/io/cityStore.js')).listTowns()).some((t) => t.id === i), id);
  assert.equal(n, await page.evaluate(async () => (await (await fetch('cities/index.json')).json()).cities.length) + 2, 'города с картой и свои городки');
});

test('«Форма и фасад»: стиль одним нажатием, форма значком, ползунок, элемент; отмена возвращает прежнее', async () => {
  await page.evaluate(() => houseplan.city.map.center(1190, 6177, 1));
  await page.waitForFunction(() => houseplan.city.doc.tiles.size >= 2 && !houseplan.city.loading.size);
  const id = await ev(() => {
    const b = [...houseplan.city.doc.byId.values()].filter((v) => v.points.length === 4 && v.floors === 9).sort((p, q) => q.area - p.area)[0];
    houseplan.city.select(b.id);
    return b.id;
  });
  const view = () => ev((i) => {
    const { look, form, parts, tiers, frontDeg } = houseplan.city.doc.view(i);
    return { look, form, parts, tiers: tiers?.length, front: frontDeg != null };
  }, id);
  const before = await view();
  await page.click('.city-form > summary');
  await page.click('.city-form [data-style="neo"]');
  let v = await view();
  assert.equal(v.look, 'public');
  assert.ok(v.front && v.parts.some((p) => p.kind === 'dome'));
  // раздел остался раскрытым, хотя карточка построена заново
  await page.click('.city-form [data-body="steps"]');
  assert.ok((await view()).tiers > 1);
  await page.locator('[data-field="form-podium"]').evaluate((el) => {
    el.value = 2;
    el.dispatchEvent(new Event('change', { bubbles: true }));
  });
  assert.equal((await view()).form.podium, 2);
  const n = (await view()).parts.length;
  await page.click('[data-field="add-part"]');
  await page.click('.ctx-menu >> text=Часы');
  v = await view();
  assert.equal(v.parts.length, n + 1);
  assert.ok(await page.isVisible(`[data-field="part-${n}-w"]`), 'новый элемент раскрыт');
  await page.click('.city-card >> text=Убрать форму и элементы');
  v = await view();
  assert.ok(!v.form && !v.parts);
  for (let k = 0; k < 5; k++) await page.click('.city-bar button[aria-label="Отменить правку города"]');
  assert.deepEqual(await view(), before);
});

test('в консоли нет ошибок', () => {
  assert.deepEqual(app.errors, []);
});
