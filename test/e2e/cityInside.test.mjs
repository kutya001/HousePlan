/** Здания города изнутри в настоящем браузере: вход с карточки, дверь, окно, лестница, лифт, выход. */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openApp } from '../support/browser.mjs';

let app;
let page;

before(async () => {
  app = await openApp({ view: 'plan' });
  page = app.page;
});
after(() => app?.close());

const wait = (f, arg) => page.waitForFunction(f, arg, { timeout: 90000, polling: 100 });
const opened = (id) => wait((x) => houseplan.city.view?.interior.active?.b.id === x, id);
/** Поставить манекена в точку дома (координаты проекта) лицом к другой точке. */
const stand = (at, to, y = 0) =>
  page.evaluate(([p, q, up]) => {
    const { interior, walk } = houseplan.city.view;
    const a = interior.active;
    walk.ctrl.place(p.x + a.origin.x, p.y + a.origin.y, a.base + up + 0.4);
    walk.ctrl.yaw = walk.cam.yaw = Math.atan2(q.x - p.x, q.y - p.y);
  }, [at, to, y]);

test('«Зайти внутрь»: манекен у двери, дверь открывается клавишей, за ней — комнаты с мебелью', async () => {
  await page.evaluate(() => houseplan.openCity());
  await wait(() => houseplan.city?.map);
  await page.evaluate(() => houseplan.city.map.center(692, 613, 1));
  await wait(() => houseplan.city.doc.tiles.size >= 1 && !houseplan.city.loading.size);
  const id = await page.evaluate(() => {
    const b = [...houseplan.city.doc.tiles.get('0_0').buildings].filter((x) => x.kind === 'apartments' && x.floors === 9).sort((p, q) => p.area - q.area)[0];
    houseplan.city.select(b.id);
    return b.id;
  });
  await page.click('.city-enter');
  await wait(() => houseplan.city.view?.walking);
  await opened(id);
  await wait(() => /дверь/i.test(document.querySelector('.walk-prompt')?.textContent || ''));
  const before = await page.evaluate(() => {
    const { interior, walk, tiles } = houseplan.city.view;
    const t = tiles.get('0_0');
    return { within: walk.within, items: interior.project.items.length, hidden: houseplan.city.view._hidden?.length, shells: t?.shells.length };
  });
  assert.equal(before.within, false);
  assert.ok(before.items > 50);
  await page.keyboard.press('KeyE');
  await wait(() => [...houseplan.city.view.interior.doors.nodes.keys()].some((k) => houseplan.city.view.interior.doors.passable(k)));
  await page.keyboard.down('KeyW');
  await wait(() => houseplan.city.view.walk.within);
  await page.keyboard.up('KeyW');
  await wait(() => /1 этаж/.test(document.querySelector('.walk-status')?.textContent || ''));
});

test('внутри со спины потолок на месте и камера под ним; «Этажи выше» прячет его', async () => {
  const look = (pitch) =>
    page.evaluate((v) => {
      const { walk } = houseplan.city.view;
      walk.cam.firstPerson = false;
      walk.cam.dist = 3.5;
      walk.cam.pitch = v;
    }, pitch);
  const shown = () =>
    page.evaluate(() => {
      const { interior, walk } = houseplan.city.view;
      const i = interior.project.levels.findIndex((l) => l.id === walk.levelId);
      return interior.active.root.children.filter((c) => c.userData.levelIndex > i).map((c) => c.visible);
    });
  // посреди самой просторной комнаты: у входа камера сквозь стену смотрит с улицы, там потолка над ней нет
  const back = await page.evaluate(() => {
    const { interior, walk } = houseplan.city.view;
    const { project, origin } = interior.active;
    const box = (r) => {
      const [xs, ys] = [r.points.map((p) => p.x), r.points.map((p) => p.y)];
      return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2, s: Math.min(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) };
    };
    const c = project.rooms.filter((r) => r.levelId === project.levels[0].id).map(box).sort((p, q) => q.s - p.s)[0];
    const { x, z } = walk.ctrl.pos;
    return { c, at: { x: x - origin.x, y: z - origin.y } };
  });
  await stand(back.c, back.at, await page.evaluate(() => houseplan.city.view.interior.project.foundation));
  await page.waitForTimeout(500);
  assert.ok((await shown()).length && (await shown()).every(Boolean), 'этажи выше спрятаны');
  for (const pitch of [0.1, 0.42, 0.9, 1.3]) {
    await look(pitch);
    await page.waitForTimeout(400);
    const { eye, top } = await page.evaluate(() => {
      const { interior, walk, camera } = houseplan.city.view;
      const l = interior.project.levels.find((x) => x.id === walk.levelId);
      return { eye: camera.position.y, top: interior.active.base + interior.floorOf(l.id) + l.height };
    });
    assert.ok(eye < top, `наклон ${pitch}: камера ${eye} выше потолка ${top}`);
  }
  await look(0.42);
  await page.evaluate(() => houseplan.city.view.walk.toggleCeiling());
  assert.ok((await shown()).every((v) => !v));
  await page.evaluate(() => houseplan.city.view.walk.toggleCeiling());
  await stand(back.at, back.c, await page.evaluate(() => houseplan.city.view.interior.project.foundation));
});

test('внутри: окно открывается, лифт везёт на другой этаж типовой секции', async () => {
  const w = await page.evaluate(() => {
    const p = houseplan.city.view.interior.project;
    const L = p.levels[0].id;
    const o = p.openings.find((x) => x.kind === 'window' && p.walls.find((y) => y.id === x.wallId).levelId === L && houseplan.city.view.interior.doors.nodes.has(x.id));
    const s = p.walls.find((y) => y.id === o.wallId);
    const l = Math.hypot(s.x2 - s.x1, s.y2 - s.y1);
    const [ux, uy] = [(s.x2 - s.x1) / l, (s.y2 - s.y1) / l];
    const at = { x: s.x1 + ux * o.t, y: s.y1 + uy * o.t };
    return { id: o.id, at, from: { x: at.x - uy * 0.6, y: at.y + ux * 0.6 } };
  });
  await page.evaluate((id) => houseplan.city.view.walk.view.doors.set(id, true), w.id);
  await wait((id) => houseplan.city.view.interior.doors.amount(id) > 0.9, w.id);
  const lift = await page.evaluate(() => {
    const p = houseplan.city.view.interior.project;
    const it = p.items.find((x) => x.type === 'lift' && x.levelId === p.levels[0].id);
    const r = ((it.rotation || 0) * Math.PI) / 180;
    return { at: { x: it.x, y: it.y }, out: { x: it.x - Math.sin(r) * 1.7, y: it.y + Math.cos(r) * 1.7 } };
  });
  await stand(lift.at, lift.out);
  await wait(() => houseplan.city.view.walk._liftHere?.());
  const y0 = await page.evaluate(() => houseplan.city.view.walk.ctrl.pos.y);
  await page.keyboard.press('KeyE');
  await page.waitForSelector('.walk-floors');
  await page.locator('.walk-floor', { hasText: /^5$/ }).click();
  await wait((y) => houseplan.city.view.walk.ctrl.pos.y > y + 10, y0);
  await wait(() => /5 этаж/.test(document.querySelector('.walk-status')?.textContent || ''));
  // вокруг — настоящий этаж: стены держат, пол под ногами
  assert.ok(await page.evaluate(() => {
    const { walk, interior } = houseplan.city.view;
    const p = walk.ctrl.pos;
    return walk.within && interior.contains(p.x, p.z, p.y + 1) && Math.abs(walk.world.supportAt(p.x, p.z, p.y + 0.3).y - p.y) < 0.05;
  }));
});

test('по лестнице — пешком на второй этаж', async () => {
  const s = await page.evaluate(() => {
    const p = houseplan.city.view.interior.project;
    const q = p.stairs.find((x) => x.levelId === p.levels[0].id);
    const r = ((q.rotation || 0) * Math.PI) / 180;
    const { walk, interior } = houseplan.city.view;
    const a = interior.active;
    // подъём П-образной: по каждому маршу от свободного края
    for (const side of [-0.6, 0.6]) {
      const at = (along) => ({ x: q.x - Math.sin(r) * along + Math.cos(r) * side, y: q.y + Math.cos(r) * along + Math.sin(r) * side });
      const [from, to] = [at(q.length / 2 + 0.45), at(-q.length / 2)];
      walk.ctrl.place(from.x + a.origin.x, from.y + a.origin.y, a.base + 0.4);
      const y0 = walk.ctrl.pos.y;
      const l = Math.hypot(to.x - from.x, to.y - from.y);
      for (let i = 0; i < 150; i++) walk.ctrl.update(1 / 60, { x: (to.x - from.x) / l, y: 0, z: (to.y - from.y) / l });
      if (walk.ctrl.pos.y > y0 + 1) return { shape: q.shape, up: walk.ctrl.pos.y - y0 };
    }
    return { shape: q.shape, up: 0 };
  });
  assert.ok(s.up > 1, JSON.stringify(s));
});

test('вышли и отошли — здание снова коробка, повторно открывается', async () => {
  const id = await page.evaluate(() => {
    const { interior, walk } = houseplan.city.view;
    const { id } = interior.active.b;
    walk._placeAt({ x: interior.active.b.rect.x - 120, y: interior.active.b.rect.y });
    return id;
  });
  await wait((x) => houseplan.city.view.interior.active?.b.id !== x, id);
  assert.equal(await page.evaluate((x) => {
    // вершины коробки вернулись на место
    const { tiles, doc } = houseplan.city.view;
    const b = doc.view(x);
    const m = tiles.get(b.tile).shells.find((q) => q.userData.ranges.some((r) => r.id === x));
    const i = m.userData.ranges.findIndex((r) => r.id === x);
    const k = (m.userData.ranges[i - 1]?.end || 0) * 9;
    return Math.hypot(m.geometry.attributes.position.array[k] - b.x, m.geometry.attributes.position.array[k + 2] - b.y) < 200;
  }, id), true);
  await page.click('.city-walk');
  await wait(() => !houseplan.city.view.walking);
  assert.equal(await page.evaluate(() => houseplan.city.view.interior.active), null);
});

test('дом-проект на месте здания: внутри — он сам, в подвал можно спуститься; в консоли нет ошибок', async () => {
  const id = await page.evaluate(() => {
    const { city } = houseplan;
    const b = city.doc.tiles.get('0_0').buildings.map((x) => city.doc.view(x.id)).filter((x) => x.kind === 'house' && x.area > 100 && !x.mark)[0];
    city.doc.edit(b.id, { house: 'library:s-podvalom-9x8' });
    city._enter(b.id); // проект ещё грузится: обычной планировки вместо него быть не должно
    return b.id;
  });
  await opened(id);
  const floor = await page.evaluate(() => {
    const { interior, walk } = houseplan.city.view;
    const a = interior.active;
    const low = a.project.levels[0];
    const r = a.project.rooms.find((q) => q.levelId === low.id);
    const n = r.points.length;
    const c = { x: r.points.reduce((s, p) => s + p.x, 0) / n + a.origin.x, y: r.points.reduce((s, p) => s + p.y, 0) / n + a.origin.y };
    walk.world.focus(c.x, c.y);
    return { levels: a.project.levels.length, y: walk.world.supportAt(c.x, c.y, a.base - 1).y - a.base, pit: houseplan.city.view.pit.pitBox.value.toArray() };
  });
  assert.ok(floor.levels > 1 && floor.y < -1.5 && floor.y > -5, JSON.stringify(floor));
  assert.ok(floor.pit[2] > 1 && floor.pit[3] > 1, 'в земле вырез под подвал');
  assert.deepEqual(app.errors, []);
});
