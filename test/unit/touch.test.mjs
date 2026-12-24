/** План под пальцем: лупа, свободное место, касания, ручки, крестовина — всё, что считается без DOM. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { onBack, closeTop } from '../../js/ui/dismiss.js';
import { placeLoupe } from '../../js/editor/Loupe.js';
import { freeRect, shiftIntoFree, isDoubleTap, isTwoFingerTap, repeatDelay } from '../../js/editor/touch.js';
import { hitTest, hitTestTouch } from '../../js/editor/hitTest.js';
import { computeHandles, hitHandle, bodyCloser, entityOutline, HANDLE_TOL } from '../../js/editor/handles.js';
import { Viewport } from '../../js/editor/Viewport.js';
import { computeWallGeometry } from '../../js/geometry/wallGeometry.js';
import { createEmptyProject } from '../../js/model/project.js';
import { createWall, createRoom, createItem, createOpening } from '../../js/model/factories.js';
import { EventBus } from '../../js/core/EventBus.js';
import { Store } from '../../js/core/Store.js';
import { Commands } from '../../js/app/commands.js';

const SIZE = 120;
const screen = { left: 0, top: 0, right: 390, bottom: 560 };

/** Комната 4 × 3 м: стены 10 см, стул у левой стены, окно в верхней. */
function room() {
  const p = createEmptyProject();
  const l = p.levels[0].id;
  const pts = [[0, 0], [4, 0], [4, 3], [0, 3]];
  pts.forEach(([x, y], i) => {
    const [x2, y2] = pts[(i + 1) % 4];
    p.walls.push(createWall(l, { x, y }, { x: x2, y: y2 }, { type: 'aerated', thickness: 0.1 }));
  });
  p.rooms.push(createRoom(l, pts.map(([x, y]) => ({ x, y })), { name: 'Комната' }));
  p.items.push(createItem(l, 'chair', 1, 1.5, { rotation: 0 }));
  p.openings.push(createOpening(p.walls[0].id, 'window', { width: 1.2, t: 2 }));
  return p;
}

/** Редактор без холста: ровно то, что нужно поиску и ручкам. */
function editorOf(project, { scale = 26, selection = [], coarse = true } = {}) {
  const viewport = Object.assign(new Viewport(), { scale, width: 390, height: 560, cx: 2, cy: 1.5 });
  const levelId = project.levels[0].id;
  const geoms = computeWallGeometry(project.walls.filter((w) => w.levelId === levelId));
  return { viewport, project, levelId, geomsFor: () => geoms, app: { project, state: { activeLevelId: levelId, selection, coarse, settings: {} } } };
}

test('лупа: обычно над пальцем, у краёв экрана не выходит за них и не закрывает палец', () => {
  const mid = placeLoupe({ x: 200, y: 400 }, screen);
  assert.equal(mid.side, 'above');
  assert.equal(mid.x + SIZE / 2, 200);
  assert.ok(mid.y + SIZE < 400 - 30, 'между лупой и пальцем есть просвет');
  for (let x = 0; x <= 390; x += 10) {
    for (let y = 0; y <= 560; y += 10) {
      const at = placeLoupe({ x, y }, screen);
      assert.ok(at.x >= 0 && at.x + SIZE <= 390 && at.y >= 0 && at.y + SIZE <= 560, `за краем: палец ${x},${y} → ${JSON.stringify(at)}`);
      const inside = x > at.x - 20 && x < at.x + SIZE + 20 && y > at.y - 20 && y < at.y + SIZE + 20;
      assert.ok(!inside, `лупа под пальцем: ${x},${y} → ${JSON.stringify(at)}`);
    }
  }
});

test('лупа: сверху нет места — встаёт сбоку, где просторнее; под панелью параметров место тоже занято', () => {
  assert.equal(placeLoupe({ x: 60, y: 80 }, screen).side, 'right');
  assert.equal(placeLoupe({ x: 330, y: 80 }, screen).side, 'left');
  assert.equal(placeLoupe({ x: 200, y: 200 }, screen).side, 'above');
  assert.notEqual(placeLoupe({ x: 200, y: 200 }, { ...screen, top: 64 }).side, 'above');
  // узкая полоса, сбоку не помещается — снизу
  assert.equal(placeLoupe({ x: 90, y: 60 }, { left: 0, top: 0, right: 180, bottom: 560 }).side, 'below');
});

test('лупа у границы не скачет: назад наверх — только с запасом', () => {
  const edge = 44 + SIZE + 8; // ровно столько нужно над пальцем
  assert.equal(placeLoupe({ x: 100, y: edge }, screen).side, 'above');
  assert.equal(placeLoupe({ x: 100, y: edge }, screen, { prev: 'right' }).side, 'right');
  assert.equal(placeLoupe({ x: 100, y: edge + 20 }, screen, { prev: 'right' }).side, 'above');
  assert.equal(placeLoupe({ x: 200, y: 60 }, screen, { prev: 'right' }).side, 'right');
});

test('свободная часть плана: шторка снизу, панель сверху, панель справа', () => {
  const area = { left: 0, top: 52, right: 390, bottom: 716 };
  assert.deepEqual(freeRect(area, []), area);
  assert.deepEqual(freeRect(area, [{ left: 0, top: 340, right: 390, bottom: 716 }]), { ...area, bottom: 340 });
  assert.deepEqual(freeRect(area, [{ left: 8, top: 60, right: 382, bottom: 116 }, { left: 8, top: 600, right: 382, bottom: 708 }]), { ...area, top: 116, bottom: 600 });
  assert.deepEqual(freeRect({ left: 68, top: 52, right: 1024, bottom: 740 }, [{ left: 712, top: 52, right: 1024, bottom: 740 }]), { left: 68, top: 52, right: 712, bottom: 740 });
  assert.deepEqual(freeRect(area, [null, { left: 500, top: 0, right: 600, bottom: 800 }]), area, 'что вне плана — не мешает');
});

test('сдвиг плана: закрытое шторкой — на середину свободной части, видимое — на месте', () => {
  const free = { left: 0, top: 0, right: 390, bottom: 288 };
  const s = shiftIntoFree({ left: 180, top: 400, right: 240, bottom: 440 }, free);
  assert.deepEqual(s, { dx: 0, dy: 144 - 420 });
  assert.deepEqual(shiftIntoFree({ left: 100, top: 100, right: 160, bottom: 150 }, free), { dx: 0, dy: 0 });
  // объект за левым краем и под шторкой — сдвиг по обеим осям
  assert.deepEqual(shiftIntoFree({ left: -40, top: 300, right: 0, bottom: 320 }, free), { dx: 215, dy: -166 });
  // стена длиннее экрана: середина и так занята ею — по горизонтали не двигаем
  assert.equal(shiftIntoFree({ left: -100, top: 100, right: 600, bottom: 110 }, free).dx, 0);
  // свободного места нет (шторка на весь экран) — не двигаем
  assert.deepEqual(shiftIntoFree({ left: 10, top: 300, right: 60, bottom: 320 }, { ...free, bottom: 30 }), { dx: 160, dy: 0 });
});

test('касания: двойное, двумя пальцами и то, что ими не является', () => {
  const tap = { x: 100, y: 100, t: 1000 };
  assert.ok(isDoubleTap(tap, { x: 108, y: 95, t: 1220 }));
  assert.ok(!isDoubleTap(tap, { x: 108, y: 95, t: 1500 }), 'поздно');
  assert.ok(!isDoubleTap(tap, { x: 160, y: 100, t: 1200 }), 'в другом месте — две точки стены');
  assert.ok(!isDoubleTap(null, tap));
  assert.ok(isTwoFingerTap({ t0: 0, t1: 60, moved: 3 }, 200));
  assert.ok(!isTwoFingerTap({ t0: 0, t1: 60, moved: 24 }, 200), 'пальцы разъехались — щипок');
  assert.ok(!isTwoFingerTap({ t0: 0, t1: 60, moved: 3 }, 900), 'держали — не касание');
  assert.ok(!isTwoFingerTap({ t0: 0, t1: 700, moved: 3 }, 760), 'второй палец лёг посреди рисования');
  assert.ok(!isTwoFingerTap({ t0: 0, t1: Infinity, moved: 0 }, 100), 'один или три пальца');
});

test('удержание стрелки: пауза, затем всё чаще, но не быстрее предела', () => {
  assert.ok(repeatDelay(0) > 300);
  for (let n = 1; n < 40; n++) assert.ok(repeatDelay(n + 1) <= repeatDelay(n) && repeatDelay(n) >= 45);
});

test('палец в 5 px от тонкой перегородки и окна попадает в них, а в середине комнаты — в пол', () => {
  const p = room();
  const ed = editorOf(p);
  const px = ed.viewport.px(1);
  const wall = { x: 0.05 + 5 * px, y: 2.6 };
  assert.equal(hitTest(ed, wall, { tolPx: 0 }).kind, 'room', 'точное попадание — пол');
  assert.deepEqual(hitTestTouch(ed, wall), { kind: 'wall', id: p.walls[3].id });
  assert.equal(hitTestTouch(ed, { x: 2, y: 0.05 + 5 * px }).kind, 'opening');
  assert.equal(hitTestTouch(ed, { x: 2.6, y: 1.5 }).kind, 'room');
  assert.equal(hitTestTouch(ed, { x: 1, y: 1.5 }).kind, 'item');
});

test('крупно: запас вокруг стены не растёт вместе с масштабом', () => {
  const ed = editorOf(room(), { scale: 300 });
  assert.equal(hitTestTouch(ed, { x: 0.05 + 0.04, y: 2.6 }).kind, 'room', '12 px от стены толщиной 30 px');
});

test('мелкая мебель: ручки под палец не закрывают сам предмет', () => {
  const p = room();
  const chair = p.items[0];
  const ref = { kind: 'item', id: chair.id };
  const ed = editorOf(p, { selection: [ref] });
  const handles = computeHandles(ed);
  const tol = ed.viewport.px(HANDLE_TOL.touch);
  assert.ok(HANDLE_TOL.touch >= 22);
  const at = (q) => {
    const h = hitHandle(handles, q, tol, { touch: true });
    return h && !bodyCloser(entityOutline(ed, ref), h, q) ? h.type : null;
  };
  assert.equal(at({ x: chair.x, y: chair.y }), null, 'середина стула тянет стул');
  const resize = handles.find((h) => h.type === 'resize');
  assert.ok(resize.anchor, 'ручка отнесена от угла, угол запомнен');
  assert.equal(at(resize.pos), 'resize');
  assert.equal(at({ x: resize.pos.x + tol * 0.7, y: resize.pos.y + tol * 0.5 }), 'resize');
  // под мышью ручка — на самом углу, как раньше
  const mouse = computeHandles(editorOf(p, { selection: [ref], coarse: false })).find((h) => h.type === 'resize');
  assert.ok(Math.abs(mouse.pos.x - (chair.x + chair.w / 2)) < 1e-9 && !mouse.anchor);
});

test('вершины и середины рёбер: пальцем попадаешь в ближайшую, у коротких рёбер середины нет', () => {
  const p = room();
  const ref = { kind: 'room', id: p.rooms[0].id };
  const ed = editorOf(p, { selection: [ref], scale: 60 });
  const handles = computeHandles(ed);
  const tol = ed.viewport.px(HANDLE_TOL.touch);
  assert.equal(hitHandle(handles, { x: 2, y: 20 / 60 }, tol, { touch: true }).type, 'edge-mid', '20 px от середины ребра');
  assert.equal(hitHandle(handles, { x: 0.2, y: 0.2 }, tol, { touch: true }).type, 'vertex');
  assert.equal(hitHandle(handles, { x: 2, y: 20 / 60 }, ed.viewport.px(HANDLE_TOL.mouse)), null, 'для мыши зоны прежние');
  // 3 м при 26 px/м — 78 px: между вершинами середине уже тесно, 4 м — ещё есть место
  const mids = computeHandles(editorOf(p, { selection: [ref] })).filter((h) => h.type === 'edge-mid');
  assert.deepEqual(mids.map((h) => h.index), [0, 2]);
});

/** Команды без интерфейса: хранилище, шина и выделение. */
function commandsOf(project, selection) {
  const bus = new EventBus();
  const store = new Store(bus, project);
  const app = { bus, store, state: { selection }, editor: { tool: null }, toast() {} };
  return { store, commands: new Commands(app) };
}

test('крестовина: вся серия нажатий — один шаг истории, шаги складываются без хвостов', () => {
  const p = room();
  const { store, commands } = commandsOf(p, [{ kind: 'item', id: p.items[0].id }]);
  const x = () => store.project.items[0].x;
  let d;
  for (let i = 0; i < 3; i++) d = commands.nudgeSeries(0.05, 0);
  for (let i = 0; i < 2; i++) d = commands.nudgeSeries(0, -0.01);
  assert.deepEqual(d, { dx: 0.15, dy: -0.02 });
  commands.endNudge();
  assert.ok(Math.abs(x() - 1.15) < 1e-9);
  assert.equal(store.undo(), true);
  assert.equal(x(), 1, 'одна отмена возвращает на прежнее место');
  assert.equal(store.canUndo, false);
  // следующее открытие крестовины — свой шаг
  store.redo();
  commands.nudgeSeries(0.25, 0);
  commands.endNudge();
  store.undo();
  assert.ok(Math.abs(x() - 1.15) < 1e-9);
});

test('крестовина: отмена и другая правка посреди серии не ломают историю', () => {
  const p = room();
  const id = p.items[0].id;
  const { store, commands } = commandsOf(p, [{ kind: 'item', id }]);
  const it = () => store.project.items.find((i) => i.id === id);
  commands.nudgeSeries(0.05, 0);
  store.undo(); // кнопка «Отменить» в шапке, крестовина открыта
  assert.equal(it().x, 1);
  assert.deepEqual(commands.nudgeSeries(0.01, 0), { dx: 0.01, dy: 0 }, 'счёт заново');
  store.commit((q) => (q.items[0].rotation = 90)); // повернули кнопкой
  commands.nudgeSeries(0.01, 0);
  commands.endNudge();
  assert.ok(Math.abs(it().x - 1.02) < 1e-9);
  store.undo();
  assert.ok(Math.abs(it().x - 1.01) < 1e-9 && it().rotation === 90, 'отменён только последний сдвиг');
  store.undo();
  assert.equal(it().rotation, 0);
  store.undo();
  assert.equal(it().x, 1);
  assert.equal(store.canUndo, false);
});

test('крестовина двигает стену вместе с примыкающими и не подхватывает чужие углы по пути', () => {
  const p = room();
  const l = p.levels[0].id;
  // отдельная стенка: её конец лежит на пути левой стены
  p.walls.push(createWall(l, { x: -0.1, y: 0 }, { x: -0.1, y: -2 }, { type: 'aerated', thickness: 0.1 }));
  const { store, commands } = commandsOf(p, [{ kind: 'wall', id: p.walls[3].id }]);
  for (let i = 0; i < 20; i++) commands.nudgeSeries(-0.01, 0);
  commands.endNudge();
  const [top, , , left, other] = store.project.walls;
  assert.ok(Math.abs(left.x1 + 0.2) < 1e-9 && Math.abs(left.x2 + 0.2) < 1e-9);
  assert.ok(Math.abs(top.x1 + 0.2) < 1e-9, 'угол с верхней стеной не разошёлся');
  assert.equal(other.x1, -0.1, 'чужой угол остался на месте');
  assert.equal(commandsOf(p, [{ kind: 'opening', id: p.openings[0].id }]).commands.nudgeSeries(0.05, 0), null);
});

test('«назад» закрывает верхнее окно; закрытое иначе второй раз не закрывается', () => {
  const app = { state: { compact: true } };
  const log = [];
  const open = (name) => {
    const forget = onBack(app, () => {
      forget();
      log.push(name);
    });
    return forget;
  };
  open('шторка');
  const menu = open('меню');
  open('окно');
  assert.equal(closeTop(), true);
  menu(); // меню закрыли крестиком
  assert.equal(closeTop(), true);
  assert.equal(closeTop(), false);
  assert.deepEqual(log, ['окно', 'шторка']);
  onBack({ state: { compact: false } }, () => log.push('ПК'));
  assert.equal(closeTop(), false, 'на компьютере окна закрывает Escape');
});

test('установленное приложение открывается на весь экран, под вырез камеры заходит сама страница', () => {
  const read = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
  assert.equal(JSON.parse(read('manifest.webmanifest')).display, 'fullscreen');
  assert.match(read('index.html'), /name="viewport"[^>]*viewport-fit=cover/);
});
