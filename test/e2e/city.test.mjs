/** Режим «Город» в настоящем браузере: карта, правка здания, 3D, прогулка и полёт, мини-карта, свой дом на месте здания, хранение правок. */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openApp } from '../support/browser.mjs';

let app;
let page;

const ASANBAJ = { x: 1190, y: 6177 };
/** Карта над Асанбаем, квадраты вокруг загружены. */
const atAsanbaj = async () => {
  await page.waitForFunction(() => houseplan.city?.map);
  await page.evaluate((p) => houseplan.city.map.center(p.x, p.y, 1), ASANBAJ);
  await loaded();
};
const loaded = () => page.waitForFunction(() => houseplan.city.doc.tiles.size >= 2 && !houseplan.city.loading.size);
const openCity = async () => {
  await page.evaluate(() => houseplan.openCity());
  await atAsanbaj();
};
/** 3D построило всё вокруг. */
const settled = () => page.waitForFunction(() => houseplan.city.view?.tiles.size > 0 && houseplan.city.view.settled && !houseplan.city.loading.size, null, { timeout: 90000, polling: 200 });

before(async () => {
  app = await openApp({ view: 'plan' });
  page = app.page;
});
after(() => app?.close());

test('город открывается кнопкой, здание выбирается на карте, этажность правится и отменяется', async () => {
  await page.click('.topbar button[aria-label="Город"]');
  await page.waitForFunction(() => houseplan.city?.map?.overview);
  // весь город — одной картинкой: квадраты издалека не качаем
  await page.evaluate(() => houseplan.city.map.fit());
  assert.equal(await page.evaluate(() => houseplan.city.map.detailed), false);
  await atAsanbaj();
  assert.ok((await page.evaluate(() => houseplan.city.doc.tiles.size)) < 40, 'грузится только то, что рядом');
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
  await settled();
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
    return { same: hit?.id === b.id, built: view.tiles.size > 1, shells: [...view.tiles.values()].every((t) => t.ready && t.shells.length > 0) };
  });
  assert.deepEqual(ok, { same: true, built: true, shells: true });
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
    // ближайший к месту взгляда: далёкие от камеры дома строятся, только когда подойдёшь
    const eye = houseplan.city.view.camera.position;
    const b = [...doc.byId.values()].filter((x) => x.kind === 'house').sort((p, q) => Math.hypot(p.x - eye.x, p.y - eye.z) - Math.hypot(q.x - eye.x, q.y - eye.z))[0];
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
  await page.waitForFunction(() => !houseplan.city && houseplan.project.levels[1]?.repeat === 4);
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

test('прогулка по городу: карта и 3D рядом, метка идёт следом, в дом не войти; полёт — сквозь стену и выше', async () => {
  await openCity();
  await page.click('.city-walk');
  await page.waitForFunction(() => houseplan.city.view?.walking && houseplan.city.mode === 'split');
  await settled();
  const pose = () => page.evaluate(() => ({ ...houseplan.city.map.pose, h: houseplan.city.view.walk.height }));
  await page.waitForFunction(() => houseplan.city.map.pose?.walking);
  const a = await pose();
  assert.ok(a.h < 1, `стоит на земле: ${a.h}`);
  await page.keyboard.down('KeyW');
  await page.waitForFunction((p) => Math.hypot(houseplan.city.map.pose.x - p.x, houseplan.city.map.pose.y - p.y) > 1.5, a);
  await page.keyboard.up('KeyW');
  // к стене многоэтажки: пешком она держит, в полёте — нет
  const inside = await page.evaluate(() => {
    const { doc, view } = houseplan.city;
    const { walk } = view;
    const b = [...doc.byId.values()].filter((x) => x.floors >= 9 && x.points.length === 4 && x.rect.fill > 0.95).sort((p, q) => q.area - p.area)[0];
    const [p, q] = b.points;
    const L = Math.hypot(q.x - p.x, q.y - p.y);
    const n = { x: (q.y - p.y) / L, y: -(q.x - p.x) / L };
    const run = (fly) => {
      walk.toggleFly(fly);
      walk._placeAt({ x: (p.x + q.x) / 2 + n.x * 3, y: (p.y + q.y) / 2 + n.y * 3 });
      for (let i = 0; i < 200; i++) walk.ctrl.update(1 / 60, { x: -n.x, y: 0, z: -n.y });
      const at = walk.ctrl.pos;
      return (at.x - p.x) * n.x + (at.z - p.y) * n.y < 0; // за плоскостью стены
    };
    return [run(false), run(true)];
  });
  assert.deepEqual(inside, [false, true]);
  assert.equal(await page.evaluate(() => houseplan.city.view.walk.flying), true);
  await page.keyboard.down('Space');
  await page.waitForFunction(() => houseplan.city.view.walk.height > 6);
  await page.keyboard.up('Space');
  // только 3D — на экране мини-карта, нажатие по ней переносит, высота остаётся
  await page.evaluate(() => document.exitPointerLock?.());
  await page.evaluate(() => houseplan.city.setMode('3d'));
  assert.equal(await page.locator('.city-mini').isVisible(), true);
  await page.waitForFunction(() => houseplan.city.mini.pose);
  const b = await page.evaluate(() => ({ x: houseplan.city.view.walk.ctrl.pos.x, y: houseplan.city.view.walk.ctrl.pos.z }));
  await page.locator('.city-mini canvas').click({ position: { x: 30, y: 30 }, force: true });
  await page.waitForFunction((p) => Math.hypot(houseplan.city.view.walk.ctrl.pos.x - p.x, houseplan.city.view.walk.ctrl.pos.z - p.y) > 50, b);
  assert.ok((await page.evaluate(() => houseplan.city.view.walk.height)) > 4);
  await page.keyboard.press('Enter');
  assert.equal(await page.evaluate(() => houseplan.city.view.walk.flying), false);
  await page.click('.city-walk');
  assert.equal(await page.evaluate(() => houseplan.city.view.walking), false);
});

test('дороги рядом — объёмные: с асфальта манекен поднимается на тротуар и сходит обратно', async () => {
  const at = await page.evaluate(() => houseplan.city.view.focus);
  await page.click('[data-city-mode="3d"]');
  await settled();
  // место у бордюра на прямом участке ближайшей улицы, где на пути ничего не стоит
  const p = await page.evaluate(() => {
    const { view } = houseplan.city;
    const { roads } = view;
    const f = view.focus;
    const lift = (x, y) => roads.surface(x, y) - roads.ground(x, y);
    const list = [];
    for (const { plan } of roads.streets.values()) {
      for (const r of plan.net.roads) {
        if (r.type !== 'street') continue;
        for (let s = 5; s < r.path.L - 5; s += 4) {
          const q = r.path.at(s);
          const on = (o) => ({ x: q.x - q.uy * o, y: q.y + q.ux * o });
          const [a, b] = [on(r.half - 0.8), on(r.half + 0.9)];
          if (Math.abs(lift(a.x, a.y) - 0.02) > 1e-3 || Math.abs(lift(b.x, b.y) - 0.15) > 1e-3) continue;
          if ([...view.streets.solidsAround(b.x, b.y, 4)].length) continue;
          list.push({ ...a, yaw: Math.atan2(-q.uy, q.ux), d: Math.hypot(a.x - f.x, a.y - f.y) });
        }
      }
    }
    const best = list.sort((u, v) => u.d - v.d)[0];
    if (best) view.startWalk(best);
    return best;
  });
  assert.ok(p, 'рядом есть улица с тротуаром');
  await settled();
  const height = (h) => page.waitForFunction((want) => {
    const { view } = houseplan.city;
    const q = view.walk.ctrl.pos;
    return Math.abs(q.y - view.roads.ground(q.x, q.z) - want) < 0.012;
  }, h);
  await height(0.02);
  await page.keyboard.down('KeyW');
  await height(0.15);
  await page.keyboard.up('KeyW');
  await page.keyboard.down('KeyS');
  await height(0.02);
  await page.keyboard.up('KeyS');
  await page.evaluate((f) => {
    houseplan.city.view.walk.stop();
    houseplan.city.view.lookAt(f.x, f.y, 160);
  }, at);
});

test('с карты издалека обратно в 3D: квадраты вокруг догружаются сами, сбой сети не оставляет дыр', async () => {
  await page.click('[data-city-mode="3d"]');
  await settled();
  const was = await page.evaluate(() => houseplan.city.view.tiles.size);
  const b = await page.evaluate(() => {
    const c = houseplan.city;
    const f = c.view.focus;
    const near = [...c.doc.byId.values()].sort((p, q) => Math.hypot(p.x - f.x, p.y - f.y) - Math.hypot(q.x - f.x, q.y - f.y))[0];
    c.select(near.id);
    c.view.lookAt(near.x, near.y, Math.max(90, c.doc.view(near.id).rect.w * 1.6 + c.doc.view(near.id).floors * 4));
    return near.id;
  });
  await settled();
  await page.click('[data-city-mode="map"]');
  await page.evaluate(() => houseplan.city.map.center(-9000, 0, 1));
  await loaded();
  await page.click('[data-city-mode="3d"]');
  await page.waitForFunction((n) => houseplan.city.view.tiles.size >= n - 2, was);
  assert.equal(await page.evaluate(() => houseplan.city.selected), b);
  // один сбой: квадрат приходит со второй попытки
  await page.evaluate(() => {
    // запросы идут через service worker, page.route их не видит
    const real = window.fetch;
    window.failed = 0;
    window.fetch = (url, ...a) => (/\/20_-?\d+\.json/.test(String(url)) && window.failed < 3 ? (window.failed++, Promise.reject(new Error('сети нет'))) : real(url, ...a));
    houseplan.city.select(null);
    houseplan.city.view.lookAt(20500, 0, 300);
  });
  await page.waitForFunction(() => [...houseplan.city.doc.tiles.keys()].filter((k) => k.startsWith('20_')).length >= 2 && !houseplan.city.failed.size);
  assert.equal(await page.evaluate(() => window.failed), 3);
});

test('поиск по адресу: дом с номером находится, в карточке — адрес', async () => {
  // адрес, который точно есть, — из самого указателя
  const want = await page.evaluate(async () => {
    const { streets } = await (await fetch('cities/bishkek/search.json')).json();
    const [street, list] = Object.entries(streets).sort((a, b) => b[1].length - a[1].length)[0];
    return { street, no: list[0], x: list[1], y: list[2] };
  });
  await page.click('.city-bar button[aria-label="Найти место"]');
  await page.fill('.modal input[type="search"]', `${want.street} ${want.no}`);
  await page.waitForFunction((n) => document.querySelector('.city-place strong')?.textContent === n, `${want.street}, ${want.no}`);
  await page.click('.city-place');
  // квадрат с этим домом ещё может загружаться: ждём сам дом, а не «всё, что просили, пришло»
  await page.waitForFunction(({ x, y }) => [...houseplan.city.doc.byId.values()].some((v) => v.address && Math.hypot(v.x - x, v.y - y) < 60), want);
  await loaded();
  const card = await page.evaluate(({ x, y }) => {
    const city = houseplan.city;
    const b = [...city.doc.byId.values()].filter((v) => v.address).sort((p, q) => Math.hypot(p.x - x, p.y - y) - Math.hypot(q.x - x, q.y - y))[0];
    city.select(b.id);
    return { near: Math.hypot(city.map.cam.x - x, city.map.cam.y - y), text: document.querySelector('.city-card .city-address')?.textContent, address: b.address };
  }, want);
  assert.ok(card.near < 60, `карта не переехала: ${card.near}`);
  assert.equal(card.text, card.address);
  await page.evaluate(() => houseplan.city.select(null));
});

test('поиск места: Кант находится, карта и 3D переезжают туда', async () => {
  await page.click('.city-bar button[aria-label="Найти место"]');
  await page.waitForTimeout(100);
  // Tab ходит по кругу внутри окна, а печатать можно сразу; Enter — первое найденное
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Shift+Tab');
  assert.ok(await page.evaluate(() => !!document.activeElement.closest('.modal')), 'Tab ушёл из окна');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await page.keyboard.type('нет такого места');
  await page.keyboard.press('Enter');
  assert.ok(await page.evaluate(() => houseplan.modalOpen && !!houseplan.city), 'Enter без находок закрыл окно');
  await page.fill('.modal input[type="search"]', 'кант');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => houseplan.city.view.focus.x > 15000 && [...houseplan.city.doc.tiles.keys()].some((k) => Number(k.split('_')[0]) > 15));
  await page.click('[data-city-mode="map"]');
  assert.ok((await page.evaluate(() => houseplan.city.map.cam.x)) > 15000);
  await page.click('.city-bar button[aria-label="Вернуться к дому"]');
});

test('правки прежней карты Асанбая переезжают в большой город один раз', async () => {
  const got = await page.evaluate(async () => {
    const m = await import('./js/io/cityStore.js');
    await m.saveCityEdits('old-map', ['q1'], { q1: { floors: 7 } });
    const first = await m.loadCityEdits('new-map', ['old-map']);
    await m.saveCityEdits('new-map', ['q1'], {}); // правку убрали — из старой карты она не возвращается
    return [first, await m.loadCityEdits('new-map', ['old-map'])];
  });
  assert.deepEqual(got, [{ q1: { floors: 7 } }, {}]);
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
    return { opened, other: (await m.loadCityEdits('bishkek')).other };
  });
  assert.deepEqual(r, { opened: false, other: { floors: 3 } });
});

test('в консоли нет ошибок', () => {
  assert.deepEqual(app.errors, []);
});
