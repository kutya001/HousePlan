/**
 * Сквозная проверка в настоящем браузере (Chromium через Playwright):
 * приложение открывается, пресет строится, проверка чистая, смета, чертежи,
 * варианты, слои и 3D работают без ошибок в консоли.
 *   npm run test:e2e   (в CI перед этим: npx playwright install --with-deps chromium)
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openApp } from '../support/browser.mjs';
import { sseStream } from '../sse.mjs';

let app;
let page;
let errors;
let loadPreset;

before(async () => {
  app = await openApp();
  ({ page, errors, loadPreset } = app);
});

after(() => app?.close());

test('пресет строится, проверка без замечаний', async () => {
  await loadPreset('house2');
  await page.waitForTimeout(800);
  const s = await page.evaluate(() => ({ walls: houseplan.project.walls.length, levels: houseplan.project.levels.length, issues: houseplan.checks.issues.map((i) => i.title) }));
  assert.ok(s.walls > 10);
  assert.equal(s.levels, 2);
  assert.deepEqual(s.issues, []);
});

test('3D-сцена собирается', async () => {
  await page.evaluate(() => houseplan.setViewMode('3d'));
  await page.waitForFunction(() => houseplan.view3d?.root?.children.length > 3, null, { timeout: 120000 });
  const meshes = await page.evaluate(() => {
    let n = 0;
    houseplan.view3d.root.traverse((o) => o.isMesh && n++);
    return n;
  });
  assert.ok(meshes > 50, `мешей ${meshes}`);
});

test('вечером светильники зажигаются', async () => {
  await page.evaluate(async () => {
    const f = await import('./js/model/factories.js');
    const r = houseplan.project.rooms[0];
    houseplan.store.commit((p) => p.items.push(f.createItem(r.levelId, 'ceiling_light', r.points[0].x + 1, r.points[0].y + 1)));
    houseplan.state.setSetting('sunReal', true);
    houseplan.state.setSetting('sunHour', 22.5);
  });
  // 3D пересобирается с задержкой; на занятой машине — дольше
  const lit = await page
    .waitForFunction(() => houseplan.view3d.lamps.lights.some((l) => l.intensity > 1), null, { timeout: 30000 })
    .then(() => true)
    .catch(() => false);
  assert.ok(lit);
  await page.evaluate(() => houseplan.state.setSetting('sunReal', false));
});

test('слои скрывают инженерию', async () => {
  await page.evaluate(() => houseplan.state.setSetting('layer_electric', false));
  await page.waitForTimeout(600);
  const hidden = await page.evaluate(() => {
    const id = houseplan.project.items.find((i) => i.type === 'ceiling_light').id;
    let found = false;
    houseplan.view3d.rebuild();
    houseplan.view3d.root.traverse((o) => o.userData.ref?.id === id && (found = true));
    return !found;
  });
  assert.ok(hidden);
  await page.evaluate(() => houseplan.state.setSetting('layer_electric', true));
});

test('затенение в углах, рельеф участка и выгрузка 3D-модели', async () => {
  // обработка кадра включается на «высокой» графике и рисует кадры без ошибок.
  // В программной графике CI кадр с ней тяжёлый, поэтому ждём дольше и всегда возвращаем «Быстро»
  await page.evaluate(() => houseplan.state.setSetting('quality', 'high'));
  try {
    const ao = await page
      .waitForFunction(() => !!houseplan.view3d.post || houseplan.view3d._postFailed, null, { timeout: 60000 })
      .then(() => page.evaluate(() => ({ on: !!houseplan.view3d.post, failed: !!houseplan.view3d._postFailed })));
    assert.ok(ao.on, `обработка кадра не включилась (сбой: ${ao.failed})`);
    await page.waitForTimeout(800);
    assert.ok(await page.evaluate(() => !!houseplan.view3d.post && !houseplan.view3d._postFailed), 'обработка кадра выключилась при отрисовке');
    const fx = await page.evaluate(() => ({ gtao: !!houseplan.view3d.post.gtao, bloom: !!houseplan.view3d.post.bloom, grade: !!houseplan.view3d.post.grade, samples: houseplan.view3d.post.composer.renderTarget1.samples }));
    assert.deepEqual(fx, { gtao: true, bloom: true, grade: true, samples: 4 }, 'обработка кадра неполная');
    // без «киношной» обработки остаётся только затенение
    await page.evaluate(() => houseplan.state.setSetting('fx', false));
    await page.waitForFunction(() => houseplan.view3d.post && !houseplan.view3d.post.bloom, null, { timeout: 60000 });
    await page.evaluate(() => houseplan.state.setSetting('fx', true));
  } finally {
    await page.evaluate(() => houseplan.state.setSetting('quality', 'low'));
  }
  await page.waitForFunction(() => !houseplan.view3d.post, null, { timeout: 60000 });

  // отметка высоты на участке поднимает газон
  await page.evaluate(async () => {
    const f = await import('./js/model/factories.js');
    const b = houseplan.project.site.boundary;
    const x = Math.max(...b.map((q) => q.x)) - 2;
    const y = Math.max(...b.map((q) => q.y)) - 2;
    houseplan.store.commit((p) => p.items.push(f.createItem('site', 'height_mark', x, y, { ground: 1.5 })));
  });
  const lifted = await page
    .waitForFunction(
      () => {
        let top = -1;
        houseplan.view3d.root.getObjectByName('site')?.traverse((o) => {
          if (o.isMesh && o.userData?.ref?.kind === 'site') {
            o.geometry.computeBoundingBox();
            top = Math.max(top, o.geometry.boundingBox.max.y);
          }
        });
        return top > 1;
      },
      null,
      { timeout: 30000 },
    )
    .then(() => true)
    .catch(() => false);
  assert.ok(lifted, 'газон не поднялся по отметке');

  // выгрузка в glTF и OBJ
  const sizes = await page.evaluate(async () => {
    const m = await import('./js/io/export3d.js');
    const glb = await m.exportGLB(houseplan.project, houseplan.state.settings);
    const obj = await m.exportOBJ(houseplan.project, houseplan.state.settings);
    return { glb: glb.byteLength, magic: new TextDecoder().decode(new Uint8Array(glb, 0, 4)), obj: obj.length };
  });
  assert.equal(sizes.magic, 'glTF');
  assert.ok(sizes.glb > 100000 && sizes.obj > 100000, JSON.stringify(sizes));
  await page.evaluate(() => houseplan.store.undo());
});

test('смета открывается, итог больше нуля', async () => {
  await page.evaluate(() => houseplan.ui.estimate.open());
  await page.waitForSelector('.est-total-sum');
  const total = await page.locator('.est-total-sum').innerText();
  assert.ok(/[1-9]/.test(total) && /сом/.test(total), total);
  await page.keyboard.press('Escape');
});

test('чертежи: листы планов, фасадов и разреза', async () => {
  await page.evaluate(() => houseplan.ui.drawings.open());
  await page.waitForFunction(() => document.querySelectorAll('.sheet').length > 0, null, { timeout: 180000 });
  const titles = await page.locator('.sheet .st-title').allInnerTexts();
  assert.ok(titles.length >= 10, titles.join(' | '));
  assert.ok(titles.some((t) => /Разрез/.test(t)));
  assert.ok(titles.some((t) => /фасад/.test(t)));
  await page.click('.print-bar button:has-text("Закрыть")');
});

test('варианты: сохранить и сравнить', async () => {
  await page.evaluate(() => houseplan.ui.variants.saveCurrent('Тест'));
  await page.evaluate(() => houseplan.ui.variants.open());
  await page.waitForSelector('.var-compare');
  assert.equal(await page.locator('.var-card').count(), 1);
  await page.keyboard.press('Escape');
});

test('ИИ-помощник (API подменён): ключ, постройка по шагам, правка, запрос по области, отмена', async () => {
  const requests = [];
  const replies = [];
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
  await page.route('https://api.anthropic.com/**', async (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { ...cors, 'access-control-allow-methods': 'GET,POST' } });
    requests.push({ url: req.url(), headers: req.headers(), body: req.postDataJSON?.() ?? null });
    if (req.url().includes('/v1/models')) {
      return route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify({ data: [{ id: 'claude-sonnet-5-5', display_name: 'Claude Sonnet 5.5' }] }) });
    }
    return route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'text/event-stream' }, body: replies.shift() ?? sseStream({ text: 'Нечего добавить.' }) });
  });
  const messages = () => requests.filter((r) => r.url.includes('/v1/messages'));
  const example = await page.evaluate(() => import('./js/io/aiPrompt.js').then((m) => m.EXAMPLE));
  await page.evaluate(() => houseplan.ui.side.ai.focus());
  await page.click('#tab-ai .ai-card .btn-primary');
  await page.fill('.ai-key-input', `sk-ant-api03-${'t'.repeat(40)}`);
  await page.click('.ai-settings .btn-primary');
  await page.waitForSelector('.ai-settings', { state: 'detached' }).catch(async (err) => {
    // в отчёте нужна причина, а не только «не дождались»
    const said = await page.locator('.ai-key-status').textContent({ timeout: 1000 }).catch(() => '—');
    throw new Error(`настройки ИИ не закрылись: «${said}», запросов ${requests.length}`, { cause: err });
  });

  // дом строится тремя шагами одного ответа: каркас → окно → мебель
  const undoBefore = await page.evaluate(() => houseplan.store._undo.length);
  replies.push(
    sseStream({ text: 'План: каркас, окно, мебель.', tool: 'build_project', input: { summary: 'Каркас дома 8×6', project: example }, id: 't1' }),
    sseStream({ text: 'Окно в санузел.', tool: 'edit_project', input: { summary: 'Окно в спальне', patch: [{ op: 'add', path: '/levels/0/openings/-', value: { wall: 'w2', type: 'window', offset: 1.5, width: 0.9, height: 1.4, sill: 0.9 } }] }, id: 't2' }),
    sseStream({ text: 'Мебель.', tool: 'edit_project', input: { summary: 'Кресло в гостиной', patch: [{ op: 'add', path: '/levels/0/furniture/-', value: { type: 'armchair', x: -2, y: 0, rotation: 0 } }] }, id: 't3' }),
    sseStream({ text: 'Дом готов.' }),
  );
  await page.fill('.ai-input', 'Дом 8×6: гостиная, спальня, санузел, с мебелью');
  await page.press('.ai-input', 'Enter');
  await page.waitForSelector('.ai-result');
  assert.equal(await page.evaluate(() => houseplan.project.walls.length), 6);
  assert.equal(await page.evaluate(() => houseplan.project.openings.length), example.levels[0].openings.length + 1);
  assert.equal(await page.locator('.ai-result .ai-steps li').count(), 3);
  assert.match(await page.textContent('.ai-result-title'), /Проект построен · 3 шага/);
  // три шага — один шаг истории
  assert.equal(await page.evaluate(() => houseplan.store._undo.length), undoBefore + 1);
  assert.equal(messages().length, 4);

  replies.push(sseStream({ text: 'Кладу плитку.', tool: 'edit_project', input: { summary: 'Плитка в гостиной', patch: [{ op: 'replace', path: '/levels/0/rooms/r1/floor', value: 'tile' }] } }), sseStream({ text: 'Готово.' }));
  await page.fill('.ai-input', 'Плитку в гостиную');
  await page.press('.ai-input', 'Enter');
  await page.waitForFunction(() => document.querySelectorAll('.ai-result').length === 2);
  assert.equal(await page.evaluate(() => houseplan.project.rooms.find((r) => r.name === 'Гостиная').floor), 'tile');

  const msg = messages();
  assert.equal(msg.length, 6);
  assert.equal(msg[0].headers['anthropic-dangerous-direct-browser-access'], 'true');
  assert.match(msg[0].headers['x-api-key'], /^sk-ant-api03-t+$/);
  assert.equal(msg[4].body.model, 'claude-sonnet-5-5');
  assert.match(msg[4].body.messages.at(-1).content.at(-1).text, /"id":"r1"/);
  // ключ — только в localStorage, не в проекте и не в настройках
  assert.ok(!(await page.evaluate(() => JSON.stringify(houseplan.project).includes('sk-ant'))));

  await page.click('.ai-msg.bot:last-child .ai-undo');
  assert.equal(await page.evaluate(() => houseplan.project.rooms.find((r) => r.name === 'Гостиная').floor), 'laminate');

  // запрос по области: правый клик по комнате → «Запрос ИИ…» → меняется только она
  await page.evaluate(async () => {
    await houseplan.setViewMode('plan');
    houseplan.editor.setTool('select');
    houseplan.editor.fitToContent();
  });
  await page.waitForTimeout(400);
  const at = await page.evaluate(() => {
    // свободное место в спальне: под курсором должна быть сама комната, а не мебель
    const room = houseplan.project.rooms.find((r) => r.name === 'Спальня');
    const xs = room.points.map((q) => q.x);
    const ys = room.points.map((q) => q.y);
    for (let i = 1; i < 10; i++) {
      for (let j = 1; j < 10; j++) {
        const q = { x: Math.min(...xs) + ((Math.max(...xs) - Math.min(...xs)) * i) / 10, y: Math.min(...ys) + ((Math.max(...ys) - Math.min(...ys)) * j) / 10 };
        const hit = houseplan.editor.hitTest(q, { tolPx: 6 });
        if (hit?.kind !== 'room' || hit.id !== room.id) continue;
        const p = houseplan.editor.viewport.toScreen(q);
        const r = houseplan.editor.canvas.getBoundingClientRect();
        return { x: r.left + p.x, y: r.top + p.y };
      }
    }
    return null;
  });
  assert.ok(at, 'в спальне есть свободное место для клика');
  await page.mouse.click(at.x, at.y, { button: 'right' });
  await page.click('.ctx-item:has-text("Запрос ИИ по этой комнате")');
  await page.waitForSelector('.ai-scope:not([hidden])');
  assert.match(await page.textContent('.ai-scope'), /Только: комната «Спальня»/);
  replies.push(
    sseStream({ text: 'Плитку везде.', tool: 'edit_project', input: { summary: 'Плитка', patch: [{ op: 'replace', path: '/levels/0/rooms/r1/floor', value: 'stone' }] }, id: 's1' }),
    sseStream({ text: 'Только спальня.', tool: 'edit_project', input: { summary: 'Паркет в спальне заменён ковролином', patch: [{ op: 'replace', path: '/levels/0/rooms/r2/floor', value: 'carpet' }] }, id: 's2' }),
    sseStream({ text: 'В спальне ковролин.' }),
  );
  await page.fill('.ai-input', 'Постели ковролин');
  await page.press('.ai-input', 'Enter');
  await page.waitForFunction(() => document.querySelectorAll('.ai-result').length === 3);
  const floors = await page.evaluate(() => Object.fromEntries(houseplan.project.rooms.map((r) => [r.name, r.floor])));
  assert.equal(floors['Спальня'], 'carpet');
  assert.equal(floors['Гостиная'], 'laminate', 'правка вне области отклонена');
  const scoped = messages().slice(6);
  assert.equal(scoped.length, 3);
  assert.match(scoped[0].body.messages.at(-1).content.at(-1).text, /ОБЛАСТЬ ЗАДАНИЯ: комната «Спальня»/);
  assert.match(scoped[1].body.messages.at(-1).content[0].content, /выходит за область/);
  // область и выделение остаются — можно сразу дать следующий запрос по той же комнате
  assert.match(await page.textContent('.ai-scope'), /комната «Спальня»/);
  assert.deepEqual(await page.evaluate(() => houseplan.state.selection.map((s) => houseplan.project.rooms.find((r) => r.id === s.id)?.name)), ['Спальня']);
  assert.match(await page.textContent('.ai-msg.user:nth-last-child(2) .ai-meta'), /Область: комната «Спальня»/);
  await page.click('.ai-scope-x');
  assert.ok(await page.isHidden('.ai-scope'));
  await page.unroute('https://api.anthropic.com/**');
});

test('панели сдвигаются и раздвигаются: ширина панели, граница плана и 3D, скрыть панель', async () => {
  await page.evaluate(() => {
    houseplan.layout.reset();
    houseplan.setViewMode('split');
    document.activeElement?.blur?.();
  });
  await page.waitForTimeout(400);
  const box = (sel) => page.evaluate((s) => {
    const r = document.querySelector(s).getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height };
  }, sel);
  const drag = async (x0, y0, x1, y1) => {
    await page.mouse.move(x0, y0);
    await page.mouse.down();
    await page.mouse.move((x0 + x1) / 2, (y0 + y1) / 2, { steps: 4 });
    await page.mouse.move(x1, y1, { steps: 4 });
    await page.mouse.up();
    await settle();
  };
  const resizer = () => box('.side-resizer');
  // размеры меняются с анимацией — ждём, пока перестанут меняться
  const settle = async () => {
    let prev = '';
    for (let i = 0; i < 30; i++) {
      const cur = JSON.stringify(await page.evaluate(() => ['#side', '#stage', '#pane-plan'].map((q) => Math.round(document.querySelector(q).getBoundingClientRect().width))));
      if (cur === prev) return;
      prev = cur;
      await page.waitForTimeout(120);
    }
  };
  const near = (a, b, eps, msg) => assert.ok(Math.abs(a - b) <= eps, `${msg}: ${a} ≈ ${b}`);

  // ширина панели справа: тянем левую границу на 100 px влево
  let side = await box('#side');
  near(side.w, 312, 2, 'ширина по умолчанию');
  let rz = await resizer();
  const hx = rz.x + rz.w / 2;
  await drag(hx, side.y + 300, hx - 100, side.y + 300);
  side = await box('#side');
  near(side.w, 412, 4, 'панель стала шире');
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('houseplan.layout.v1')));
  near(saved.sideW, 412, 4, 'ширина запомнилась');
  // двойной клик — как было
  rz = await resizer();
  const at = await page.evaluate(([x, y]) => {
    window.__downs = 0;
    document.querySelector('.side-resizer').addEventListener('pointerdown', () => window.__downs++);
    const el = document.elementFromPoint(x, y);
    return `${el?.tagName}.${el?.className}`;
  }, [rz.x + rz.w / 2, side.y + 300]);
  await page.waitForTimeout(300);
  await page.mouse.dblclick(rz.x + rz.w / 2, side.y + 300);
  await settle();
  const dd = await page.evaluate(() => JSON.stringify({ downs: window.__downs, w: houseplan.layout.s.sideW }));
  near((await box('#side')).w, 312, 2, `двойной клик вернул ширину (под указателем ${at}, ${dd}, rz ${JSON.stringify(rz)})`);

  // граница плана и 3D
  let stage = await box('#stage');
  await drag(stage.x + stage.w / 2, stage.y + stage.h / 2, stage.x + stage.w * 0.3, stage.y + stage.h / 2);
  near((await box('#pane-plan')).w, stage.w * 0.3, 8, 'план занял 30%');
  await page.waitForTimeout(300);
  await page.mouse.dblclick(stage.x + stage.w * 0.3, stage.y + stage.h / 2);
  await settle();
  near((await box('#pane-plan')).w, stage.w * 0.5, 8, 'двойной клик — поровну');

  // Ctrl+\ скрывает и показывает панель, план с 3D занимают освободившееся место
  await page.evaluate(() => {
    document.activeElement?.blur?.();
    window.__keys = [];
    window.addEventListener('keydown', (e) => window.__keys.push(`${e.code}|${e.key}|${e.ctrlKey}`), { capture: true });
  });
  await page.keyboard.press('Control+Backslash');
  await settle();
  const hidden = await page.evaluate(() => ({ w: document.getElementById('side').offsetWidth, pressed: document.querySelector('.side-toggle').getAttribute('aria-pressed') }));
  const diag = await page.evaluate(() => JSON.stringify({ keys: window.__keys, modal: houseplan.modalOpen, layout: houseplan.state.layout, hidden: houseplan.layout.s.sideHidden, body: document.body.className, active: document.activeElement?.className }));
  assert.equal(hidden.w, 0, `панель скрыта ${diag}`);
  assert.equal(hidden.pressed, 'false');
  const wide = await box('#stage');
  assert.ok(wide.w > stage.w + 250, `сцена стала шире: ${stage.w} → ${wide.w}`);
  await page.keyboard.press('Control+Backslash');
  await settle();
  near((await box('#side')).w, 312, 2, 'панель вернулась');

  // утянули границу панели к краю — свернулась; кнопка в шапке показывает снова
  side = await box('#side');
  rz = await resizer();
  const vw = await page.evaluate(() => window.innerWidth);
  await drag(rz.x + rz.w / 2, side.y + 300, vw - 40, side.y + 300);
  assert.equal(await page.evaluate(() => document.getElementById('side').offsetWidth), 0, 'свернулась у края');
  await page.click('.side-toggle');
  await settle();
  near((await box('#side')).w, 312, 2, 'кнопка в шапке показала панель');

  // открыть вкладку на скрытой панели (например, ИИ) — панель появляется сама
  await page.evaluate(() => houseplan.layout.setSideHidden(true));
  await page.evaluate(() => houseplan.ui.side.open('checks'));
  await settle();
  assert.ok((await box('#side')).w > 300, 'панель показалась при открытии вкладки');
  await page.evaluate(() => houseplan.layout.reset());
});

test('телефон: островков и границ нет, нижняя панель на месте', async () => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(600);
  const s = await page.evaluate(() => {
    const vis = (sel) => {
      const el = document.querySelector(sel);
      return !!el && getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().width > 0;
    };
    return { layout: document.body.dataset.layout, bottombar: vis('#bottombar'), resizer: vis('.side-resizer'), divider: vis('.split-divider'), pad: getComputedStyle(document.getElementById('app')).paddingLeft };
  });
  assert.equal(s.layout, 'phone');
  assert.ok(s.bottombar, 'нижняя панель инструментов видна');
  assert.ok(!s.resizer && !s.divider, 'границ для перетаскивания на телефоне нет');
  assert.equal(s.pad, '0px', 'на телефоне каркас без отступов островков');
  await page.setViewportSize({ width: 1280, height: 820 });
  await page.waitForTimeout(600);
});

test('готовые дома: библиотека в «Пресетах» загружается и дом открывается', async () => {
  await page.evaluate(() => houseplan.ui.presets.open('library'));
  await page.waitForFunction(() => document.querySelectorAll('[data-library] [data-house]').length >= 10, null, { timeout: 30000 });
  await page.evaluate(() => {
    houseplan.confirm = async () => true; // в тесте не спрашиваем «Заменить?»
  });
  await page.click('[data-house="dacha-6x8"] button');
  await page.waitForFunction(() => houseplan.project.name === 'Дача 6×8 из бруса', null, { timeout: 15000 });
  await page.waitForTimeout(1500);
  const s = await page.evaluate(() => ({ rooms: houseplan.project.rooms.length, issues: houseplan.checks.issues.length }));
  assert.equal(s.rooms, 3);
  assert.equal(s.issues, 0);
});

test('каталог: у каждого предмета раздела — объёмная картинка, в свойствах — тоже', async () => {
  await page.evaluate(() => houseplan.ui.side.open('catalog'));
  await page.click('.chip[data-cat="kitchen"]');
  await page.waitForFunction(() => {
    const cards = [...document.querySelectorAll('.catalog-card')];
    cards.find((c) => !c.querySelector('img.is-3d'))?.scrollIntoView();
    return cards.length > 5 && cards.every((c) => c.querySelector('img.is-3d')?.naturalWidth > 0);
  });
  const urls = await page.$$eval('.catalog-card img', (l) => l.map((i) => i.src));
  assert.equal(new Set(urls).size, urls.length, 'картинки повторяются');
  await page.evaluate(() => {
    const it = houseplan.project.items[0];
    houseplan.state.select({ kind: 'item', id: it.id });
    houseplan.ui.side.open('properties');
  });
  await page.waitForSelector('.item-look img');
  await page.evaluate(() => houseplan.state.clearSelection());
});

test('версия видна в строке состояния, клик открывает список изменений', async () => {
  const v = await page.evaluate(async () => (await import('./js/version.js')).APP_VERSION);
  assert.equal(await page.textContent('.status-version'), `v${v}`);
  await page.click('.status-version');
  await page.waitForSelector('.about');
  assert.ok((await page.textContent('.about')).includes(v));
  await page.keyboard.press('Escape');
});

test('ссылка на дом: открывается, свой проект уходит в варианты, адрес чистый', async () => {
  await loadPreset('banya');
  const url = await page.evaluate(async () => {
    (await import('./js/ui/ShareDialog.js')).openShare(houseplan);
    await new Promise((r) => setTimeout(r, 1500));
    return document.querySelector('.share-url').value;
  });
  await page.keyboard.press('Escape');
  await loadPreset('garage');
  const before = await page.evaluate(() => houseplan.project.name);
  await page.evaluate((h) => (location.hash = h), url.slice(url.indexOf('#')));
  await page.waitForFunction((n) => houseplan.project.name !== n && !location.hash, before);
  const names = await page.evaluate(async () => (await (await import('./js/io/idb.js')).idbAll('variants')).map((v) => v.value.name));
  assert.ok(names.some((n) => n.startsWith(before)), names.join(', '));
});

test('выравнивание: кнопки в свойствах сдвигают предметы одним шагом', async () => {
  await loadPreset('house2');
  await page.evaluate(() => {
    const l = houseplan.project.levels[0].id;
    houseplan.state.setLevel(l);
    houseplan.ui.side.showTab('properties');
    houseplan.state.setSelection(houseplan.project.items.filter((i) => i.levelId === l).slice(0, 3).map((i) => ({ kind: 'item', id: i.id })));
  });
  const ys = () => page.evaluate(() => houseplan.state.selection.map((s) => houseplan.project.items.find((i) => i.id === s.id)).map((i) => [i.x, i.y].join()).join(';'));
  const a = await ys();
  await page.click('[data-arrange="left"]');
  assert.notEqual(await ys(), a);
  await page.evaluate(() => houseplan.commands.undo());
  assert.equal(await ys(), a);
});

test('свои материалы: фото с диска ложится на пол и стены комнаты', async () => {
  await page.evaluate(async () => {
    await houseplan.setViewMode('3d');
    (await import('./js/ui/MaterialsDialog.js')).openMaterials(houseplan, houseplan.project.rooms[0].id);
  });
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('.own-mats .btn-primary')]);
  await chooser.setFiles(new URL('../../icons/icon-192.png', import.meta.url).pathname);
  await page.waitForSelector('.own-mat');
  for (const t of ['На пол', 'На стены']) await page.locator('.own-mat .btn', { hasText: t }).click();
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => {
    let n = 0;
    houseplan.view3d?.root?.traverse((o) => o.isMesh && o.userData.ref?.id === houseplan.project.rooms[0].id && o.material.map?.image?.width && n++);
    return n >= 2;
  });
});

test('рулетка в 3D: два клика — подпись с расстоянием, «Готово» выключает', async () => {
  await page.evaluate(() => houseplan.view3d.ruler.toggle(true));
  const box = await page.locator('.ruler3d').boundingBox();
  await page.mouse.click(box.x + box.width * 0.45, box.y + box.height * 0.5);
  await page.mouse.click(box.x + box.width * 0.55, box.y + box.height * 0.55);
  await page.waitForSelector('.ruler3d-label');
  assert.match(await page.locator('.ruler3d-label').first().textContent(), /^\d+,\d\d м/);
  await page.locator('.ruler3d-bar .btn-primary').click();
  assert.equal(await page.locator('.ruler3d-label').count(), 0);
});

test('телефон: панель действий с выделенным не выходит за край экрана', async () => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => {
    houseplan.setViewMode('plan');
    houseplan.ui.side.close?.();
    houseplan.state.setSelection(houseplan.project.items.slice(0, 3).map((i) => ({ kind: 'item', id: i.id })));
  });
  await page.waitForTimeout(700);
  const r = await page.evaluate(() => {
    const b = document.querySelector('.selection-bar').getBoundingClientRect();
    return { w: b.width, left: b.left, right: b.right, page: document.documentElement.scrollWidth };
  });
  assert.ok(r.w > 0 && r.left >= 0 && r.right <= 390 && r.page === 390, JSON.stringify(r));
  // узкий телефон и широкий шрифт: шапка тоже не распирает страницу
  await page.setViewportSize({ width: 360, height: 740 });
  const style = await page.addStyleTag({ content: '.topbar * { letter-spacing: 0.4px !important }' });
  await page.waitForTimeout(400);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 360);
  await style.evaluate((el) => el.remove());
  await page.setViewportSize({ width: 1280, height: 820 });
  // пока программа считает экран телефоном, режима «План и 3D» нет
  await page.waitForFunction(() => houseplan.state.layout === 'desktop');
});

test('просмотр сетей: панель с метражом, рентген в 3D и возврат к обычному виду', async () => {
  await loadPreset('house2');
  await page.evaluate(() => houseplan.setViewMode('split'));
  await page.click('[data-mep-toggle]');
  await page.locator('.ctx-menu button', { hasText: 'Вода и канализация' }).click();
  await page.waitForFunction(() => houseplan.view3d?.root?.children.some((c) => c.name.startsWith('mep-') && c.children.length));
  assert.match(await page.locator('.mep-legend').innerText(), /Холодная вода/);
  await page.click('[data-mep="heating"]');
  assert.equal(await page.evaluate(() => houseplan.state.settings.mepView), 'heating');
  await page.click('.mep-close');
  await page.waitForFunction(() => !houseplan.view3d.root.children.some((c) => c.name.startsWith('mep-')));
  assert.equal(await page.locator('.mep-view').isVisible(), false);
});

test('камера 3D как на карте: левая кнопка тащит, правая вращает, колесо — к курсору, есть компас', async () => {
  await page.evaluate(async () => {
    await houseplan.setViewMode('3d');
    houseplan.state.clearSelection();
    houseplan.view3d.frame();
  });
  const look = () => page.evaluate(() => {
    const c = houseplan.view3d.controls;
    return { x: c.target.x, z: c.target.z, turn: c.getAzimuthalAngle(), tilt: c.getPolarAngle(), dist: c.getDistance() };
  });
  const box = await page.locator('.view3d-canvas').boundingBox();
  const [x, y] = [box.x + box.width / 2, box.y + box.height * 0.8];
  const drag = async (button) => {
    await page.mouse.move(x, y);
    await page.mouse.down({ button });
    await page.mouse.move(x + 120, y - 40, { steps: 5 });
    await page.mouse.up({ button });
  };
  const a = await look();
  await drag('left');
  await page.waitForFunction((p) => Math.hypot(houseplan.view3d.controls.target.x - p.x, houseplan.view3d.controls.target.z - p.z) > 1, a);
  const b = await look();
  assert.ok(Math.abs(b.turn - a.turn) < 1e-3 && Math.abs(b.tilt - a.tilt) < 1e-3, 'левая кнопка не вращает');
  await drag('right');
  await page.waitForFunction((t) => Math.abs(houseplan.view3d.controls.getAzimuthalAngle() - t) > 0.3, b.turn);
  await page.mouse.wheel(0, -300);
  await page.waitForFunction((d) => houseplan.view3d.controls.getDistance() < d * 0.8, b.dist);
  await page.click('#pane-3d [aria-label="Повернуть на север"]');
  await page.waitForFunction(() => !houseplan.view3d.controls.flight);
  await page.evaluate(() => houseplan.view3d.frame());
});

test('мебель в 3D: каталог → клик по сцене ставит, Esc отменяет, выделенное тянется мышью', async () => {
  await page.evaluate(async () => {
    await houseplan.setViewMode('3d');
    houseplan.state.setSetting('cutaway', true);
    houseplan.furnish3D();
    const v = houseplan.view3d;
    const r = houseplan.project.rooms[0].points;
    const c = { x: r.reduce((s, p) => s + p.x, 0) / r.length, y: r.reduce((s, p) => s + p.y, 0) / r.length };
    v.camera.position.set(c.x, 12, c.y + 3);
    v.controls.target.set(c.x, 0, c.y);
    v.controls.update();
    document.querySelector('.chips [data-cat="living"]').click();
  });
  const count = () => page.evaluate(() => houseplan.project.items.length);
  const n = await count();
  const box = await page.locator('.view3d-canvas').boundingBox();
  const at = [box.x + box.width / 2, box.y + box.height / 2];
  await page.click('.catalog-card[data-type="side_table"]');
  await page.mouse.move(at[0] - 5, at[1]);
  await page.waitForFunction(() => houseplan.view3d.placer.node?.visible);
  await page.keyboard.press('Escape');
  assert.equal(await count(), n);
  await page.click('.catalog-card[data-type="side_table"]');
  await page.mouse.move(...at);
  await page.waitForFunction(() => houseplan.view3d.placer.node?.visible);
  await page.mouse.click(...at);
  assert.equal(await count(), n + 1);
  await page.waitForFunction(() => houseplan.view3d.refMeshes.has(`item:${houseplan.project.items.at(-1).id}`));
  const x = () => page.evaluate(() => houseplan.project.items.at(-1).x);
  const x0 = await x();
  await page.mouse.move(...at);
  await page.mouse.down();
  await page.mouse.move(at[0] + 70, at[1], { steps: 4 });
  await page.waitForTimeout(500);
  await page.mouse.up();
  assert.ok((await x()) > x0 + 0.2, 'предмет не поехал за мышью');
  await page.evaluate(() => houseplan.commands.undo());
  assert.equal(await x(), x0, 'перемещение — один шаг истории');
});

test('прогулка: мышь захвачена, M отпускает, Esc выходит', async () => {
  await page.evaluate(() => houseplan.state.clearSelection());
  await page.evaluate(() => houseplan.walk());
  const locked = (v) => page.waitForFunction((x) => houseplan.view3d.character.locked === x, v);
  await locked(true);
  assert.equal(await page.locator('.walk-cross').isVisible(), true);
  await page.keyboard.press('m');
  await locked(false);
  await page.waitForTimeout(600);
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !houseplan.view3d.walking);
});

test('3D: мелкие сетки объединены, выделение вынимает предмет, зеркало отражает комнату', async () => {
  await page.evaluate(async () => {
    const m = await import('./js/io/exchange.js');
    houseplan.commands.loadProject(m.importProject(await (await fetch('houses/semejnyj-14x12.houseplan-ai.json')).text()).project);
    houseplan.state.setSetting('cutaway', false);
    houseplan.state.setSetting('quality', 'medium');
    await houseplan.setViewMode('3d');
  });
  const ready = () => page.waitForFunction(() => houseplan.view3d.batcher.root === houseplan.view3d.root && !houseplan.view3d._batchAt, null, { timeout: 60000 });
  await page.waitForTimeout(500);
  await ready();
  const calls = await page.evaluate(() => {
    const v = houseplan.view3d;
    const count = (on) => {
      for (const e of v.batcher.entries) e.moved = !on;
      v.batcher.sync();
      v.renderer.info.autoReset = false;
      v.renderer.info.reset();
      v.renderer.render(v.scene, v.camera);
      v.renderer.info.autoReset = true;
      return v.renderer.info.render.calls;
    };
    return [count(false), count(true)];
  });
  assert.ok(calls[1] < calls[0] / 2, `обращений к видеокарте: было ${calls[0]}, стало ${calls[1]}`);

  const off = await page.evaluate(() => {
    const v = houseplan.view3d;
    const it = houseplan.project.items.find((i) => i.type === 'dining_table');
    houseplan.state.select({ kind: 'item', id: it.id });
    v.batcher.sync();
    const n = v.batcher.entries.filter((e) => e.off).length;
    houseplan.state.clearSelection();
    v.batcher.sync();
    return [n, v.batcher.entries.filter((e) => e.off).length];
  });
  assert.ok(off[0] > 0 && off[1] === 0, `вынуто ${off}`);

  const reflected = await page.evaluate(() => {
    const v = houseplan.view3d;
    const m = v.mirrors.list.reduce((a, b) => (b.area > a.area ? b : a));
    v.camera.position.copy(m.center).addScaledVector(m.normal, 1.2);
    v.camera.lookAt(m.center);
    v.camera.updateMatrixWorld();
    v.mirrors._picked = 0;
    v.mirrors.render();
    const on = v.mirrors.active.some((a) => a.m === m && m.mesh.material === a.slot.material);
    v.mirrors.off();
    return [on, m.mesh.material === m.base];
  });
  assert.deepEqual(reflected, [true, true]);
});

test('в консоли нет ошибок', () => {
  assert.deepEqual(errors, []);
});

test('дом необычной формы: круг из «Коробки», стена дугой, сетка колонн, стеклянный фасад', async () => {
  await page.evaluate(() => houseplan.setViewMode('2d'));
  await loadPreset('box1');
  await page.evaluate(() => {
    houseplan.store.commit((p) => Object.assign(p, { walls: [], rooms: [], openings: [], roofs: [] }));
    houseplan.editor.setTool('box');
    const t = houseplan.editor.tool;
    t.onOptionChange('shape', 'round');
    t.onOptionChange('sides', 16);
    t.onOptionChange('roof', 'hip');
    t.createAtCenter(9, 9);
  });
  const made = await page.evaluate(() => {
    return { walls: houseplan.project.walls.length, rooms: houseplan.project.rooms.length, roof: !!houseplan.project.roofs[0]?.contour };
  });
  assert.deepEqual(made, { walls: 16, rooms: 1, roof: true });

  await loadPreset('house9');
  await page.evaluate(() => {
    houseplan.editor.setTool('select');
    const w = houseplan.project.walls.find((x) => x.kind === 'exterior');
    houseplan.state.setSelection([{ kind: 'wall', id: w.id }]);
  });
  const walls = () => page.evaluate(() => houseplan.project.walls.length);
  const was = await walls();
  await page.getByRole('button', { name: 'Дугой…' }).click();
  await page.getByRole('button', { name: 'Сделать дугой', exact: true }).click();
  assert.ok((await walls()) > was);
  await page.evaluate(() => houseplan.state.clearSelection());
  await page.getByRole('button', { name: 'Колонны', exact: true }).click();
  await page.getByRole('button', { name: 'Поставить', exact: true }).click();
  const res = await page.evaluate(() => {
    houseplan.commands.glassFacade(true);
    houseplan.state.setSetting('bearing', true);
    houseplan.state.setSetting('bearing', false);
    return { columns: houseplan.project.items.filter((i) => i.type === 'arch_rc_column').length, glass: houseplan.project.walls.filter((w) => w.kind === 'exterior').every((w) => w.type === 'curtain') };
  });
  assert.ok(res.columns >= 3);
  assert.ok(res.glass);
  assert.deepEqual(errors, []);
});

test('форма здания: уступы из окна «Форма этажей», скруглённые углы, контур с дугой, двор', async () => {
  await page.evaluate(() => houseplan.setViewMode('2d'));
  await loadPreset('box1');
  await page.evaluate(() => {
    houseplan.store.commit((p) => Object.assign(p, { walls: [], rooms: [], openings: [], roofs: [], items: [], stairs: [] }));
    houseplan.editor.setTool('box');
    const t = houseplan.editor.tool;
    t.onOptionChange('shape', 'rect');
    t.onOptionChange('floors', '3');
    t.onOptionChange('roof', 'flat');
    t.createAtCenter(24, 16);
    t.onOptionChange('floors', '1');
    t.onOptionChange('roof', 'none');
    houseplan.editor.setTool('select');
    houseplan.state.clearSelection();
  });
  const span = () =>
    page.evaluate(() => houseplan.project.levels.map((l) => {
      const xs = houseplan.project.walls.filter((w) => w.levelId === l.id).flatMap((w) => [w.x1, w.x2]);
      return Math.round((Math.max(...xs) - Math.min(...xs)) * 100) / 100;
    }));
  await page.getByRole('button', { name: 'Форма этажей', exact: true }).click();
  await page.getByRole('button', { name: 'Уступы', exact: true }).click();
  assert.match(await page.locator('.mass-table').textContent(), /21,0 × 13,0 м/);
  await page.locator('.modal').getByRole('button', { name: 'Применить', exact: true }).click();
  assert.deepEqual(await span(), [24, 21, 18]);
  await page.evaluate(() => houseplan.commands.undo());
  assert.deepEqual(await span(), [24, 24, 24]);

  // потери видны до применения, и они те же, что после него: лестница у самого фасада второго этажа не помещается
  await page.evaluate(async () => {
    const { createStair } = await import('./js/model/factories.js');
    houseplan.store.commit((p) => {
      const ws = p.walls.filter((w) => w.levelId === p.levels[1].id);
      p.stairs.push(createStair(p.levels[1].id, Math.min(...ws.flatMap((w) => [w.x1, w.x2])) + 1, Math.min(...ws.flatMap((w) => [w.y1, w.y2])) + 3));
    });
  });
  await page.getByRole('button', { name: 'Форма этажей', exact: true }).click();
  await page.locator('.mass-loss[data-state="ready"]').waitFor();
  // нажать и посмотреть одним махом: между двумя запросами к странице расчёт успевает закончиться
  const now = await page.getByRole('button', { name: 'Поворот', exact: true }).evaluate((b) => {
    b.click();
    const loss = document.querySelector('.mass-loss');
    return { state: loss.dataset.state, text: loss.textContent };
  });
  assert.equal(now.state, 'wait', 'настройка сменилась — прежнее число убрано');
  assert.doesNotMatch(now.text, /лестниц: \d|Всё поместится/);
  await page.getByRole('button', { name: 'Уступы', exact: true }).click();
  await page.locator('.mass-loss[data-state="ready"]').waitFor();
  assert.equal(await page.locator('.mass-loss').textContent(), 'Не поместится — лестниц: 1');
  assert.equal(await page.evaluate(() => houseplan.project.stairs.length), 1, 'сам дом ещё не менялся');
  await page.locator('.modal').getByRole('button', { name: 'Применить', exact: true }).click();
  assert.equal(await page.evaluate(() => houseplan.project.stairs.length), 0);
  assert.match(await page.locator('.toast-warn').last().textContent(), /Не поместилось — лестниц: 1/);
  await page.evaluate(() => {
    houseplan.commands.undo();
    houseplan.commands.undo();
  });
  assert.deepEqual(await span(), [24, 24, 24]);

  // наклонные стены: пол этажа — верх предыдущего, уступов и лишних ползунков нет
  await page.getByRole('button', { name: 'Форма этажей', exact: true }).click();
  await page.getByRole('button', { name: 'Пирамида', exact: true }).click();
  assert.equal(await page.getByLabel('Поворот', { exact: true }).last().isVisible(), false);
  assert.match(await page.locator('.mass-table').textContent(), /24,0 × 16,0 м.*22,0 × 14,0 м.*20,0 × 12,0 м/);
  await page.locator('.mass-loss[data-state="ready"]').waitFor();
  assert.match(await page.locator('.mass-loss').textContent(), /лестниц: 1|Всё поместится/);
  await page.locator('.modal').getByRole('button', { name: 'Применить', exact: true }).click();
  assert.deepEqual(await span(), [24, 22, 20]);
  assert.deepEqual(await page.evaluate(() => houseplan.project.levels.map((l) => l.lean)), [-1, -1, -1]);
  await page.evaluate(() => houseplan.commands.undo());
  assert.deepEqual(await page.evaluate(() => houseplan.project.levels.map((l) => l.lean ?? null)), [null, null, null]);

  await page.getByRole('button', { name: 'Углы', exact: true }).click();
  await page.locator('.mass-corner').first().click();
  await page.locator('.modal').getByRole('button', { name: 'Применить', exact: true }).click();
  const round = await page.evaluate(() => houseplan.project.levels.map((l) => houseplan.project.walls.filter((w) => w.levelId === l.id).length));
  assert.ok(round.every((n) => n > 12 && n === round[0]), String(round));
  await page.evaluate(() => houseplan.commands.undo());

  // контур: вырез внутри дома, одна сторона — дугой
  const made = await page.evaluate(() => {
    houseplan.editor.setTool('outline');
    const t = houseplan.editor.tool;
    t.onOptionChange('mode', 'cut');
    const xs = houseplan.project.walls.flatMap((w) => [w.x1, w.x2]);
    const ys = houseplan.project.walls.flatMap((w) => [w.y1, w.y2]);
    const c = { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
    const at = (x, y) => t._addPoint({ x: c.x + x, y: c.y + y }, 1);
    at(-4, -3);
    at(4, -3);
    t.onOptionChange('side', 'arc');
    at(4, 3);
    t.onOptionChange('side', 'line');
    at(-4, 3);
    t._complete();
    t.onOptionChange('mode', 'new');
    houseplan.editor.setTool('select');
    return houseplan.project.levels.map((l) => houseplan.project.walls.filter((w) => w.levelId === l.id && w.kind === 'exterior').length);
  });
  assert.ok(made.every((n) => n > 4 + 4), String(made));
  await page.evaluate(() => houseplan.commands.undo());
  assert.deepEqual(await page.evaluate(() => houseplan.project.walls.length), 12);
  assert.deepEqual(errors, []);
});
