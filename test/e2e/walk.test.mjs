/**
 * Прогулка манекеном в браузере: настоящие клавиши, мышь и джойстик.
 * Физика отдельно проверяется в test/unit/walk.test.mjs.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openApp } from '../support/browser.mjs';

let app;
let page;

before(async () => {
  app = await openApp({ view: '3d', viewport: { width: 900, height: 600 } });
  page = app.page;
  await app.loadPreset('house9');
  await startWalk();
});
after(() => app?.close());

async function startWalk() {
  await page.evaluate(() => houseplan.walk());
  await page.waitForFunction(() => houseplan.view3d?.walking && houseplan.view3d.root);
}
const state = () =>
  page.evaluate(() => {
    const c = houseplan.view3d.character;
    return { x: c.ctrl.pos.x, y: c.ctrl.pos.y, z: c.ctrl.pos.z, mode: c.ctrl.mode, speed: c.ctrl.speed, fp: c.firstPerson, yaw: c.cam.yaw, dist: c.cam.dist };
  });
/** Поставить манекена в точку первого этажа лицом по yaw (радианы, 0 — на юг плана). */
const put = (x, z, yaw = 0) =>
  page.evaluate(
    ([px, pz, a]) => {
      const c = houseplan.view3d.character;
      c.releaseInput();
      houseplan.view3d.startWalk({ at: { x: px, y: pz } });
      c.cam.yaw = a;
      c.ctrl.yaw = a;
    },
    [x, z, yaw],
  );
const until = (fn, arg) => page.waitForFunction(fn, arg, { timeout: 60000 });
const box = () => page.locator('.view3d-canvas').boundingBox();

test('появляется у входа на участке; W ведёт вперёд, отпустили — стоит', async () => {
  const a = await state();
  assert.equal(a.mode, 'move');
  await page.keyboard.down('KeyW');
  await until(([x, z]) => {
    const p = houseplan.view3d.character.ctrl.pos;
    return Math.hypot(p.x - x, p.z - z) > 0.8;
  }, [a.x, a.z]);
  await page.keyboard.up('KeyW');
  await until(() => houseplan.view3d.character.ctrl.speed < 0.05);
  const b = await state();
  const along = (b.x - a.x) * Math.sin(a.yaw) + (b.z - a.z) * Math.cos(a.yaw);
  assert.ok(along > 0.7, `вперёд прошёл ${along.toFixed(2)} м`);
});

test('окно потеряло фокус с зажатой W — манекен останавливается', async () => {
  await page.keyboard.down('KeyW');
  await until(() => houseplan.view3d.character.ctrl.speed > 0.5);
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await until(() => houseplan.view3d.character.ctrl.speed < 0.05);
  await page.keyboard.up('KeyW');
});

test('E открывает и закрывает дверь рядом', async () => {
  await put(-2.5, 0.9, Math.PI);
  await until(() => /Открыть дверь/.test(document.querySelector('.walk-prompt').textContent));
  await page.keyboard.press('KeyE');
  await until(() => houseplan.view3d.character._nearby()?.text === 'Закрыть дверь');
  await page.keyboard.press('KeyE');
  await until(() => houseplan.view3d.character._nearby()?.text === 'Открыть дверь');
});

test('закрытую дверь открывает толчком и проходит в соседнюю комнату', async () => {
  await put(-2.5, 0.9, Math.PI);
  await until(() => houseplan.view3d.doors.nodes.size > 0);
  await page.keyboard.down('KeyW');
  await until(() => houseplan.view3d.character.ctrl.pos.z < -0.5);
  await page.keyboard.up('KeyW');
});

test('C — сесть на диван; зажатая W не поднимает сразу, новое нажатие — встаёт', async () => {
  await put(-0.1, 3.2, -Math.PI / 2);
  await page.keyboard.down('KeyW');
  await page.keyboard.press('KeyC');
  await until(() => houseplan.view3d.character.ctrl.mode === 'sit');
  await page.waitForTimeout(500);
  assert.equal((await state()).mode, 'sit');
  await page.keyboard.up('KeyW');
  await until(() => !houseplan.view3d.character.ctrl.restHold);
  await page.keyboard.down('KeyW');
  await until(() => houseplan.view3d.character.ctrl.mode === 'move');
  await page.keyboard.up('KeyW');
});

test('диван удалили из-под сидящего — встаёт на пол', async () => {
  await put(-0.1, 3.2, -Math.PI / 2);
  await page.keyboard.press('KeyC');
  await until(() => houseplan.view3d.character.ctrl.mode === 'sit' && houseplan.view3d.character.ctrl.anchor.spot);
  await page.evaluate(() => {
    const id = houseplan.view3d.character.ctrl.anchor.spot.item.id;
    houseplan.store.commit((p) => (p.items = p.items.filter((i) => i.id !== id)));
  });
  await until(() => houseplan.view3d.character.ctrl.mode === 'move');
  await page.evaluate(() => houseplan.store.undo());
});

test('мышь крутит камеру, правая кнопка не открывает меню браузера, V — вид из глаз, колесо — обратно', async () => {
  const b = await box();
  const cx = b.x + b.width / 2;
  const cy = b.y + b.height / 2;
  const a = await state();
  await page.evaluate(() => {
    window.__menu = null;
    window.addEventListener('contextmenu', (e) => (window.__menu = e.defaultPrevented), { once: true });
  });
  // захват выключен (настройка) — взгляд на перетаскивании, как раньше
  await page.evaluate(() => {
    houseplan.state.setSetting('walkLock', false);
    houseplan.view3d.character.unlock();
  });
  await until(() => !houseplan.view3d.character.locked);
  await page.mouse.move(cx, cy);
  await page.mouse.down({ button: 'right' });
  await page.mouse.move(cx + 120, cy, { steps: 4 });
  await page.mouse.up({ button: 'right' });
  assert.ok(Math.abs((await state()).yaw - a.yaw) > 0.2, 'камера не повернулась');
  assert.equal(await page.evaluate(() => window.__menu), true, 'открылось меню браузера');
  await page.keyboard.press('KeyV');
  await until(() => houseplan.view3d.character.firstPerson);
  await page.mouse.wheel(0, 200);
  await until(() => !houseplan.view3d.character.firstPerson);
});

test('R с выделенным предметом поворачивает его, без выделения — возвращает к входу', async () => {
  await put(-0.1, 3.2, 0);
  const r = await page.evaluate(() => {
    const it = houseplan.project.items.find((i) => i.type === 'coffee_table');
    houseplan.state.select({ kind: 'item', id: it.id });
    return { id: it.id, rot: it.rotation };
  });
  await page.keyboard.press('KeyR');
  const s = await page.evaluate((id) => houseplan.project.items.find((i) => i.id === id).rotation, r.id);
  assert.equal((s - r.rot + 360) % 360, 90);
  await page.evaluate(() => {
    houseplan.store.undo();
    houseplan.state.clearSelection();
  });
  await page.keyboard.press('KeyR');
  await until(() => houseplan.view3d.character.ctrl.pos.z > 5);
});

test('стул из каталога на улице встаёт на землю, а не висит на высоте пола', async () => {
  await page.keyboard.press('KeyR'); // у входа, снаружи
  await until(() => houseplan.view3d.character.ctrl.pos.y < 0.3);
  const n = await page.evaluate(() => {
    const v = houseplan.view3d;
    v.character.cam.pitch = 0.9; // смотрим под ноги
    v.edit.place('chair');
    return houseplan.project.items.length;
  });
  await until(() => houseplan.view3d.placer.node?.visible);
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(() => houseplan.view3d.placer.active || houseplan.project.items.length), n, 'Esc не отменил установку');
  await page.evaluate(() => houseplan.view3d.edit.place('chair'));
  await until(() => houseplan.view3d.placer.node?.visible);
  await page.keyboard.press('Enter');
  const it = await page.evaluate(() => houseplan.project.items.at(-1));
  assert.equal(it.type, 'chair');
  assert.equal(it.levelId, 'site');
  await page.evaluate(() => {
    houseplan.store.undo();
    houseplan.state.clearSelection();
  });
});

test('бег с кнопки не остаётся включённым в следующей прогулке; Esc выходит', async () => {
  await page.evaluate(() => (houseplan.view3d.character.runToggle = true));
  await page.keyboard.press('Escape');
  await until(() => !houseplan.view3d.walking);
  await startWalk();
  assert.equal(await page.evaluate(() => houseplan.view3d.character.runToggle), false);
  // с захватом мыши первый Esc отдаёт курсор, второй выходит
  await page.evaluate(() => {
    houseplan.state.setSetting('walkLock', true);
    houseplan.view3d.character.lock();
  });
  await until(() => houseplan.view3d.character.locked);
  await page.keyboard.press('Escape');
  await until(() => !houseplan.view3d.character.locked);
  assert.equal(await page.evaluate(() => houseplan.view3d.walking), true);
});

test('телефон: джойстик ведёт, отпустили — стоит; кнопка «Прыжок» работает', async () => {
  const phone = await openApp({ view: '3d', viewport: { width: 390, height: 780 }, context: { hasTouch: true, isMobile: true } });
  try {
    const pg = phone.page;
    await phone.loadPreset('house9');
    await pg.evaluate(() => houseplan.walk());
    await pg.waitForFunction(() => houseplan.view3d?.walking && document.querySelector('.joystick'));
    const j = await pg.locator('.joystick').boundingBox();
    const at = { x: j.x + j.width / 2, y: j.y + j.height / 2 };
    const cdp = await pg.context().newCDPSession(pg);
    const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
    await touch('touchStart', at.x, at.y);
    await touch('touchMove', at.x, at.y - 40);
    await pg.waitForFunction(() => houseplan.view3d.character.ctrl.speed > 0.5);
    await touch('touchEnd');
    await pg.waitForFunction(() => houseplan.view3d.character.ctrl.speed < 0.05);
    await pg.locator('.walk-act[data-act="jump"]').tap();
    await pg.waitForFunction(() => !houseplan.view3d.character.ctrl.grounded || houseplan.view3d.character.ctrl.mode === 'mantle');
    assert.deepEqual(phone.errors, []);
  } finally {
    await phone.close();
  }
});

test('телефон: прогулка на весь экран, «Вид» убирает мебель, «Скрыть» — все кнопки, идти можно и без них', async () => {
  const phone = await openApp({ view: '3d', viewport: { width: 390, height: 780 }, context: { hasTouch: true, isMobile: true } });
  try {
    const pg = phone.page;
    const wait = (fn, arg) => pg.waitForFunction(fn, arg);
    await phone.loadPreset('house9');
    await pg.evaluate(() => houseplan.walk());
    await wait(() => houseplan.view3d?.walking && document.querySelector('.joystick'));
    for (const cls of ['.topbar', '.bottombar']) assert.equal(await pg.locator(cls).isVisible(), false, `${cls} мешает прогулке`);
    await wait(() => document.querySelector('.view3d-canvas').getBoundingClientRect().height > 775);

    // «Вид» → «Мебель»: не видно и не мешает пройти
    const furniture = () => pg.evaluate(() => houseplan.view3d.character.world.solids.filter((s) => s.kind === 'item').length);
    const was = await furniture();
    await pg.locator('.walk-view').tap();
    await pg.locator('.walk-tile[data-id="furniture"]').tap();
    assert.ok((await furniture()) < was);
    await pg.locator('.walk-tile[data-id="furniture"]').tap();
    assert.equal(await furniture(), was);
    await pg.locator('.walk-panel .icon-btn').tap();

    // один предмет: карточка → «Скрыть», потом вернуть
    await pg.evaluate(() => houseplan.state.select({ kind: 'item', id: houseplan.project.items[0].id }));
    await pg.locator('.edit3d-btn', { hasText: 'Скрыть' }).tap();
    assert.equal(await pg.evaluate(() => houseplan.view3d.hidden.count), 1);
    await pg.locator('.walk-view').tap();
    await pg.locator('.walk-tile[data-id="restore"]').tap();
    assert.equal(await pg.evaluate(() => houseplan.view3d.hidden.count), 0);
    await pg.locator('.walk-panel .icon-btn').tap();

    // пустой экран: пальцем слева — идти, другим пальцем справа — смотреть
    await pg.locator('.walk-hide').tap();
    for (const cls of ['.walk-top', '.joystick', '.walk-actions']) assert.equal(await pg.locator(cls).isVisible(), false, cls);
    const cdp = await pg.context().newCDPSession(pg);
    const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
    await touch('touchStart', [[80, 600]]);
    await touch('touchMove', [[80, 552]]);
    await wait(() => houseplan.view3d.character.ctrl.speed > 0.5);
    const yaw = await pg.evaluate(() => houseplan.view3d.character.cam.yaw);
    await touch('touchStart', [[80, 552], [320, 400]]);
    await touch('touchMove', [[80, 552], [250, 400]]);
    await wait((y) => Math.abs(houseplan.view3d.character.cam.yaw - y) > 0.1, yaw);
    await touch('touchEnd', []);
    await wait(() => houseplan.view3d.character.ctrl.speed < 0.05);
    await pg.locator('.walk-restore').tap();
    assert.equal(await pg.locator('.walk-actions').isVisible(), true);

    await pg.locator('.walk-exit').tap();
    await wait(() => !houseplan.view3d.walking);
    assert.equal(await pg.locator('.topbar').isVisible(), true);
    assert.deepEqual(phone.errors, []);
  } finally {
    await phone.close();
  }
});

test('в доме со спины: потолок на месте, камера под ним', async () => {
  await startWalk();
  await put(-2.5, 0.9, Math.PI);
  for (const pitch of [0.1, 0.42, 1]) {
    await page.evaluate((v) => {
      const { cam } = houseplan.view3d.character;
      cam.firstPerson = false;
      cam.dist = 3.8;
      cam.pitch = v;
    }, pitch);
    await page.waitForTimeout(400);
    const r = await page.evaluate(() => {
      const v = houseplan.view3d;
      const l = houseplan.project.levels.find((x) => x.id === v.character.levelId);
      return { cut: v.character.cutaway, eye: v.camera.position.y, top: houseplan.project.foundation + l.height };
    });
    assert.equal(r.cut, false);
    assert.ok(r.eye < r.top, `наклон ${pitch}: камера ${r.eye}, потолок ${r.top}`);
  }
});

test('Enter дважды — полёт сквозь стены: пробел — выше, Shift — до земли и на ноги', async () => {
  await startWalk();
  // не дожидаясь ответа страницы: на медленной машине между ответами проходит полсекунды и больше
  const k = page.keyboard;
  await Promise.all([k.down('Enter'), k.up('Enter'), k.down('Enter'), k.up('Enter')]);
  await until(() => houseplan.view3d.character.flying);
  assert.equal(await page.locator('button[aria-pressed="true"]', { hasText: 'Полёт' }).count(), 1);
  const y = (await state()).y;
  await page.keyboard.down('Space');
  await until((y0) => houseplan.view3d.character.ctrl.pos.y > y0 + 2, y);
  await page.keyboard.up('Space');
  await page.keyboard.down('ShiftLeft');
  await until(() => !houseplan.view3d.character.flying && houseplan.view3d.character.ctrl.grounded);
  await page.keyboard.up('ShiftLeft');
});

test('во время прогулки нет ошибок в консоли', () => {
  assert.deepEqual(app.errors, []);
});
