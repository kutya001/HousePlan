/** Прогулка манекеном: управление и физика без браузера — ввод, столкновения, лестницы, двери, сиденья, рельеф. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CollisionWorld } from '../../js/view3d/character/CollisionWorld.js';
import { CharacterController } from '../../js/view3d/character/CharacterController.js';
import { CharacterMode } from '../../js/view3d/character/CharacterMode.js';
import { FollowCamera } from '../../js/view3d/character/FollowCamera.js';
import { entranceSpawn, insideSpawn } from '../../js/view3d/character/spawn.js';
import { buildHousePreset, HOUSE_PRESETS } from '../../js/model/presets.js';
import { createEmptyProject, levelElevation, groundLevel, SITE_LEVEL } from '../../js/model/project.js';
import { createItem, createWall, createOpening, createZone } from '../../js/model/factories.js';
import { stairLayout } from '../../js/geometry/stairGeometry.js';
import { stairRise3D } from '../../js/view3d/builders/buildStructure.js';
import { importProject } from '../../js/io/exchange.js';
import * as THREE from 'three';

const DT = 1 / 60;
const RUN = 4.3;
const empty = () => {
  const p = createEmptyProject();
  return { p, lvl: p.levels[0].id };
};
const hero = (p, x, z, maxY = 2, opts) => {
  const c = new CharacterController(new CollisionWorld(p, opts));
  c.place(x, z, maxY);
  return c;
};
/** Держать ввод sec секунд; each — проверка на каждом кадре. */
function hold(c, input, sec, each) {
  const seen = { maxSpeed: 0, maxStep: 0, ev: {} };
  for (let t = 0; t < sec; t += DT) {
    const b = { ...c.pos };
    const ev = c.update(DT, { x: 0, z: 0, ...input });
    Object.assign(seen.ev, ev);
    seen.maxSpeed = Math.max(seen.maxSpeed, c.speed);
    seen.maxStep = Math.max(seen.maxStep, Math.hypot(c.pos.x - b.x, c.pos.z - b.z));
    each?.(c);
  }
  return seen;
}
const houses = () => {
  const dir = new URL('../../houses/', import.meta.url);
  const list = HOUSE_PRESETS.map((h) => [h.id, buildHousePreset(h.id)]);
  for (const h of JSON.parse(readFileSync(new URL('index.json', dir))).houses || []) list.push([h.file, importProject(readFileSync(new URL(h.file, dir), 'utf8')).project]);
  return list;
};

// ── Ходьба ──

test('прогулка: шаг и бег — нужная скорость, отпустил — остановился', () => {
  const { p } = empty();
  const c = hero(p, 0, 0);
  hold(c, { z: 1 }, 1);
  assert.ok(Math.abs(c.speed - 1.45) < 0.05, `шаг ${c.speed}`);
  assert.ok(Math.abs(c.yaw) < 0.05, 'смотрит туда, куда идёт');
  hold(c, { z: 1, run: true }, 1);
  assert.ok(Math.abs(c.speed - RUN) < 0.1, `бег ${c.speed}`);
  hold(c, {}, 0.5);
  assert.ok(c.speed < 0.05, 'не остановился');
});

test('прогулка: вдоль стены скользит, сквозь стену не проходит', () => {
  const { p, lvl } = empty();
  p.walls = [createWall(lvl, { x: -20, y: 0 }, { x: 20, y: 0 }, { thickness: 0.2 })];
  const c = hero(p, 0, 1);
  const s = hold(c, { x: 0.7, z: -0.7, run: true }, 3);
  assert.ok(c.pos.z > 0.3, `зашёл в стену: ${c.pos.z}`);
  assert.ok(c.pos.x > 6, `застрял у стены: ${c.pos.x}`);
  assert.ok(s.maxSpeed < RUN + 0.1);
});

test('прогулка: сойти со стола, кровати, крыльца — без рывка в сторону', () => {
  for (const type of ['dining_table', 'bed_double', 'desk']) {
    // медленный шаг опаснее всего: тело падает вплотную к краю, и его выталкивает сильнее
    for (const [x, run, sec] of [[0.15, false, 9], [1, false, 1.6], [1, true, 1.6]]) {
      const { p } = empty();
      p.items = [createItem(SITE_LEVEL, type, 0, 0)];
      const c = hero(p, 0, 0, 3);
      assert.ok(c.pos.y > 0.3, 'не встал на предмет');
      const s = hold(c, { x, run }, sec);
      assert.ok(c.pos.y < 0.01, `${type}: не сошёл`);
      assert.ok(s.maxSpeed <= RUN + 0.1, `${type}: разогнало до ${s.maxSpeed.toFixed(1)} м/с`);
      assert.ok(s.maxStep < 0.13, `${type}: рывок на ${s.maxStep.toFixed(2)} м за кадр`);
    }
  }
});

test('прогулка: по всем пресетам и готовым домам — не проваливается, не вылетает, не застревает в числах', () => {
  let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const [name, p] of houses()) {
    const w = new CollisionWorld(p, { doorPassable: () => true });
    const starts = p.rooms.map((r) => ({ ...insideSpawn({ ...p, rooms: [r] }, r.levelId, null, w), y0: levelElevation(p, r.levelId) + 0.3 }));
    const e = entranceSpawn(p, w);
    if (e) starts.push({ ...e, y0: w.groundAt(e.x, e.y) + 0.4 });
    for (const s of starts) {
      const c = new CharacterController(w);
      c.place(s.x, s.y, s.y0);
      let a = rnd() * 6.28;
      for (let i = 0; i < 900; i++) {
        if (i % 50 === 0) a += (rnd() - 0.5) * 3;
        const b = { ...c.pos };
        const was = c.mode;
        const ev = c.update(DT, { x: Math.sin(a), z: Math.cos(a), run: i % 400 > 200, jump: rnd() < 0.01 });
        const at = `${name}: (${b.x.toFixed(2)}; ${b.z.toFixed(2)}), высота ${b.y.toFixed(2)}`;
        assert.ok(Number.isFinite(c.pos.x + c.pos.y + c.pos.z), `${at} — NaN`);
        assert.ok(!ev.fell, `${at} — провалился`);
        assert.ok(c.speed < RUN + 0.2, `${at} — скорость ${c.speed.toFixed(1)}`);
        if (was === 'move' && c.mode === 'move') assert.ok(Math.hypot(c.pos.x - b.x, c.pos.z - b.z) < 0.13, `${at} — рывок`);
      }
    }
  }
});

test('прогулка: под скатом мансарды идёт вдоль ската, а не встаёт как вкопанный', () => {
  const p = buildHousePreset('mansard');
  const top = p.levels.at(-1);
  const w = new CollisionWorld({ ...p, items: [], walls: p.walls.filter((x) => x.levelId !== top.id || x.kind === 'exterior') });
  const base = levelElevation(p, top.id);
  // идём поперёк к скату, пока не упрёмся, затем — наискось
  let tried = 0;
  for (const [dx, dz] of [[1, 0], [-1, 0]]) {
    const c = new CharacterController(w);
    c.place(dx * 0.5, 2.2, base + 0.3);
    if (Math.abs(c.pos.y - base) > 0.05) continue;
    hold(c, { x: dx, z: dz }, 4);
    if (w.headroom(c.pos.x + dx * 0.1, c.pos.z, c.pos.y) > 1.7) continue; // упёрся не в скат
    tried++;
    const z0 = c.pos.z;
    hold(c, { x: dx * 0.7, z: 0.7 }, 1);
    assert.ok(c.pos.z - z0 > 0.6, `прошёл вдоль ската только ${(c.pos.z - z0).toFixed(2)} м`);
  }
  assert.ok(tried > 0, 'скат не нашёлся — тест ничего не проверил');
});

// ── Прыжок и залезание ──

test('прогулка: прыжок возвращает на землю, пробел чуть раньше приземления не теряется', () => {
  const { p } = empty();
  const c = hero(p, 0, 0);
  let top = 0;
  c.update(DT, { x: 0, z: 0, jump: true });
  while (!(c.vy < 0 && c.pos.y < 0.2)) {
    c.update(DT, { x: 0, z: 0 });
    top = Math.max(top, c.pos.y);
  }
  assert.ok(top > 0.6 && top < 0.9, `высота прыжка ${top}`);
  c.update(DT, { x: 0, z: 0, jump: true }); // ещё в воздухе
  assert.ok(!c.grounded);
  let again = 0;
  hold(c, {}, 0.4, () => (again = Math.max(again, c.pos.y)));
  assert.ok(again > 0.5, 'второй прыжок потерялся');
  hold(c, {}, 1);
  assert.ok(c.grounded && c.pos.y === 0);
});

test('прогулка: на стол залезает, но не на стол за стеной и не головой в потолок', () => {
  const setup = (wall) => {
    const { p, lvl } = empty();
    p.items = [createItem(SITE_LEVEL, 'desk', 0, -0.45)];
    if (wall) p.walls = [createWall(lvl, { x: -3, y: 0 }, { x: 3, y: 0 }, { thickness: 0.1 })];
    const c = hero(p, 0, 0.31, 0.3);
    c.yaw = Math.PI;
    return c;
  };
  assert.equal(setup(false).tryMantle(), true);
  assert.equal(setup(true).tryMantle(), false, 'залез сквозь стену');
  const low = setup(false);
  low.world._add([{ x: -2, y: -2 }, { x: 2, y: -2 }, { x: 2, y: 2 }, { x: -2, y: 2 }], 2.2, 2.4, { kind: 'floor', noSide: true });
  assert.equal(low.tryMantle(), false, 'голова ушла в перекрытие');
});

// ── Лестницы, двери ──

test('прогулка: по лестнице поднимается на второй этаж и спускается обратно', () => {
  const p = buildHousePreset('house2');
  const w = new CollisionWorld(p, { doorPassable: () => true });
  const s = p.stairs[0];
  const steps = stairLayout(s, stairRise3D(p, s)).steps.map((st) => ({
    x: st.poly.reduce((a, q) => a + q.x, 0) / st.poly.length,
    z: st.poly.reduce((a, q) => a + q.y, 0) / st.poly.length,
  }));
  const c = new CharacterController(w);
  c.place(steps[0].x, steps[0].z, 0.8);
  const go = (path) => {
    for (const q of path) {
      for (let i = 0; i < 240 && Math.hypot(q.x - c.pos.x, q.z - c.pos.z) > 0.12; i++) {
        const d = Math.hypot(q.x - c.pos.x, q.z - c.pos.z);
        c.update(DT, { x: (q.x - c.pos.x) / d, z: (q.z - c.pos.z) / d });
      }
    }
  };
  go(steps);
  const up = levelElevation(p, p.levels[1].id);
  assert.ok(up - c.pos.y < 0.25, `поднялся только до ${c.pos.y.toFixed(2)} из ${up}`);
  go([...steps].reverse());
  assert.ok(c.pos.y < 0.9, `не спустился: ${c.pos.y.toFixed(2)}`);
  assert.equal(w.levelAt(c.pos.y, c.pos.x, c.pos.z), p.levels[0].id);
});

test('прогулка: закрытая дверь останавливает и сообщает о толчке, открытая пропускает', () => {
  const { p, lvl } = empty();
  const wall = createWall(lvl, { x: -3, y: 0 }, { x: 3, y: 0 }, { thickness: 0.2, kind: 'interior' });
  p.walls = [wall];
  p.openings = [createOpening(wall.id, 'door', { t: 3, width: 0.9 })];
  let open = false;
  const c = hero(p, 0, 1, 0.5, { doorPassable: () => open });
  const s = hold(c, { z: -1 }, 1.5);
  assert.ok(c.pos.z > 0.2, 'прошёл сквозь закрытую дверь');
  assert.equal(s.ev.doorBump, p.openings[0].id);
  open = true;
  hold(c, { z: -1 }, 1.5);
  assert.ok(c.pos.z < -0.5, `не прошёл в открытую дверь: ${c.pos.z}`);
});

// ── Сесть, лечь, встать ──

const SEAT = { point: { x: 0, y: 0 }, yaw: 0, height: 0.46, floorY: 0 };

test('прогулка: сел с зажатой «вперёд» — сидит; отпустил и нажал снова — встал', () => {
  const { p } = empty();
  p.items = [createItem(SITE_LEVEL, 'chair', 0, 0)];
  const c = hero(p, 0, 1);
  c.sitDown(SEAT);
  hold(c, { z: 1 }, 1.5);
  assert.equal(c.mode, 'sit', 'сразу вскочил');
  hold(c, {}, 0.1);
  hold(c, { z: 1 }, 0.7);
  assert.equal(c.mode, 'move', 'не встаёт');
});

test('прогулка: стул из-под сидящего убрали — встаёт на пол, а не висит', () => {
  const { p } = empty();
  p.items = [createItem(SITE_LEVEL, 'chair', 0, 0)];
  const c = hero(p, 0, 1);
  c.sitDown(SEAT);
  hold(c, {}, 1);
  assert.equal(c.mode, 'sit');
  c.setWorld(new CollisionWorld({ ...p, items: [] }), false);
  assert.equal(c.mode, 'move');
  assert.equal(c.anchor, null);
  assert.ok(Math.abs(c.pos.y) < 1e-6);
});

// ── Где появляется ──

test('прогулка: в доме появляется на полу комнаты, а не в лестничном проёме или шкафу', () => {
  for (const [name, p] of houses()) {
    const w = new CollisionWorld(p);
    for (const l of p.levels) {
      if (!p.rooms.some((r) => r.levelId === l.id)) continue;
      const s = insideSpawn(p, l.id, null, w);
      const base = levelElevation(p, l.id);
      assert.ok(Math.abs(w.supportAt(s.x, s.y, base + 0.3).y - base) < 0.07, `${name}, ${l.name}: под ногами не пол`);
      assert.ok(w.freeAt(s.x, s.y, 0.24, base + 0.1, base + 1.6), `${name}, ${l.name}: внутри предмета`);
    }
  }
});

test('прогулка: на рельефе стоит на земле и на дорожке, а не под ними; прыжок в гору не проваливает', () => {
  const p = buildHousePreset('house9');
  p.items.push(createItem(SITE_LEVEL, 'height_mark', 9, 14, { ground: 1.6 }));
  p.zones.push(createZone([{ x: 5, y: 9 }, { x: 13, y: 9 }, { x: 13, y: 17 }, { x: 5, y: 17 }], 'paving'));
  const w = new CollisionWorld(p);
  const c = new CharacterController(w);
  c.place(9, 14, 0.4); // высота «как у дома» — ниже бугра
  assert.ok(c.pos.y >= 1.6, `под землёй: ${c.pos.y}`);
  c.place(7, 6.5, 2);
  for (let i = 0; i < 360; i++) {
    const d = Math.hypot(9 - c.pos.x, 14 - c.pos.z) || 1;
    const ev = c.update(DT, { x: (9 - c.pos.x) / d, z: (14 - c.pos.z) / d, run: true, jump: i % 40 === 0 });
    assert.ok(!ev.fell && c.pos.y > w.groundAt(c.pos.x, c.pos.z) - 0.12, `ушёл под землю: ${c.pos.y.toFixed(2)}`);
  }
});

test('прогулка: «Пройтись отсюда» снаружи дома при активном подвале ставит на землю', () => {
  const p = importProject(readFileSync(new URL('../../houses/s-podvalom-9x8.houseplan-ai.json', import.meta.url), 'utf8')).project;
  const w = new CollisionWorld(p);
  const e = entranceSpawn(p, w);
  const c = new CharacterController(w);
  c.place(e.x, e.y, Math.min(...p.levels.map((l) => levelElevation(p, l.id))) + 0.3);
  assert.ok(Math.abs(c.pos.y - w.groundAt(c.pos.x, c.pos.z)) < 0.2, `высота ${c.pos.y}`);
  assert.equal(w.levelAt(c.pos.y, c.pos.x, c.pos.z), groundLevel(p).id);
});

// ── Клавиши и камера ──

function mode({ selection = [], project = createEmptyProject() } = {}) {
  const calls = [];
  const m = new CharacterMode({ placer: { active: false }, hidden: { has: () => false, count: 0 }, app: { state: { selection, coarse: false, settings: {} }, project, toast: (t) => calls.push(t) } });
  m.active = true;
  m.keyFocus = true;
  m.cam = new FollowCamera(new THREE.PerspectiveCamera());
  for (const k of ['action', 'sit', 'lie', 'toggleCamera', 'respawn', 'stop', 'openCatalog', 'toggleLock', 'toggleFly']) m[k] = () => calls.push(k);
  return { m, calls };
}
const key = (code, more = {}) => ({ code, ...more });

test('прогулка: W A S D и стрелки идут относительно камеры, по диагонали не быстрее', () => {
  const { m } = mode();
  const dir = (yaw, ...codes) => {
    m.cam.yaw = yaw;
    m.keys.clear();
    for (const c of codes) assert.equal(m.keyDown(key(c)), true);
    const i = m._input();
    return [i.x, i.z].map((v) => Math.round(v * 100) / 100 + 0);
  };
  assert.deepEqual(dir(0, 'KeyW'), [0, 1]);
  assert.deepEqual(dir(0, 'ArrowDown'), [0, -1]);
  assert.deepEqual(dir(0, 'KeyD'), [-1, 0], 'вправо от взгляда на +Z — это −X');
  assert.deepEqual(dir(Math.PI / 2, 'KeyW'), [1, 0]);
  assert.deepEqual(dir(0, 'KeyW', 'KeyS'), [0, 0]);
  assert.deepEqual(dir(0, 'KeyW', 'KeyA'), [0.71, 0.71]);
  m.keyDown(key('ShiftLeft'));
  assert.equal(m._input().run, true);
});

test('прогулка: «вперёд» дважды и держать — бег, отпустил — шаг; одно нажатие не считается', () => {
  const { m } = mode();
  m.keyDown(key('KeyW'));
  m.keyDown(key('KeyW', { repeat: true }));
  assert.equal(m._input().run, false, 'удержание — не второе нажатие');
  m.keyUp(key('KeyW'));
  m.keyDown(key('KeyW'));
  assert.equal(m._input().run, true);
  m.keyDown(key('KeyD'));
  m.keyUp(key('KeyD'));
  assert.equal(m._input().run, true, 'поворот на бегу бег не сбивает');
  m.keyUp(key('KeyW'));
  m._forwardAt -= 1000;
  m.keyDown(key('KeyW'));
  assert.equal(m._input().run, false, 'нажал спустя время — идёт');
});

test('прогулка: Enter — взлёт, второй подряд его не отменяет; в полёте Shift — вниз, пробел — вверх', () => {
  const { m, calls } = mode();
  assert.equal(m.keyDown(key('Enter')), true);
  m.keyDown(key('Enter', { repeat: true }));
  m.keyDown(key('Enter'));
  assert.deepEqual(calls, ['toggleFly'], 'один раз или дважды подряд — взлетел');
  m._flyAt -= 1000;
  m.keyDown(key('Enter'));
  assert.equal(calls.length, 2, 'позже — обратно на ноги');
  assert.equal(m.keyDown(key('KeyF')), true);
  assert.equal(calls.length, 2, 'F больше ничего не включает');
  // картинка подвисла: нажатия дошли с опозданием, но нажаты были подряд
  m._flyAt = -1e4;
  m.keyDown(key('Enter', { timeStamp: 5000 }));
  const late = performance.now;
  performance.now = () => 9e6;
  try {
    m.keyDown(key('Enter', { timeStamp: 5150 }));
  } finally {
    performance.now = late;
  }
  assert.equal(calls.length, 3, 'второй Enter после подвисания взлёт не отменил');
  m.ctrl = { flying: true };
  m.keyDown(key('ShiftLeft'));
  const down = m._input();
  assert.deepEqual([down.y, down.run], [-1, false]);
  m.keyUp(key('ShiftLeft'));
  m.keyDown(key('Space'));
  assert.equal(m._input().y, 1);
});

test('прогулка: клавиши действий; удержание не повторяет, буквы инструментов плана молчат', () => {
  const { m, calls } = mode();
  for (const c of ['KeyE', 'KeyC', 'KeyZ', 'KeyV', 'KeyR', 'Escape']) m.keyDown(key(c));
  assert.deepEqual(calls, ['action', 'sit', 'lie', 'toggleCamera', 'respawn', 'stop']);
  for (const c of ['KeyM', 'KeyB']) m.keyDown(key(c));
  assert.deepEqual(calls.splice(6), ['toggleLock', 'openCatalog']);
  m.keyDown(key('KeyE', { repeat: true }));
  assert.equal(calls.length, 6, 'удержание E дёргает дверь');
  m.keyDown(key('Space'));
  assert.equal(m._input().jump, true);
  assert.equal(m._input().jump, false, 'прыжок — один раз на нажатие');
  for (const c of ['KeyF', 'KeyB', 'KeyG']) assert.equal(m.keyDown(key(c)), true, `${c} включил бы инструмент плана`);
  assert.equal(m.keyDown(key('KeyZ', { ctrlKey: true })), false, 'Ctrl+Z — отмена, не «лечь»');
  assert.equal(m.keyDown(key('Delete')), false, 'Delete — правке');
});

test('прогулка: в полёте стены не мешают, высоту держит; выключили — падает на пол и стены снова твёрдые', () => {
  const { p, lvl } = empty();
  p.walls.push(createWall(lvl, { x: -5, y: 2 }, { x: 5, y: 2 }));
  const c = hero(p, 0, 0);
  hold(c, { z: 1 }, 3);
  assert.ok(c.pos.z < 2, 'пешком сквозь стену не проходит');
  c.setFlying(true);
  hold(c, { z: 1 }, 2);
  assert.ok(c.pos.z > 3, `сквозь стену: ${c.pos.z}`);
  hold(c, { y: 1 }, 1);
  const y = c.pos.y;
  assert.ok(y > 1.5, `поднялся на ${y}`);
  hold(c, {}, 1);
  assert.ok(Math.abs(c.pos.y - y) < 0.6, 'висит на месте');
  hold(c, { y: -1 }, 20);
  assert.ok(c.pos.y > -50 && Number.isFinite(c.pos.y));
  assert.equal(c.landed, true, 'опустился до земли');
  c.setFlying(false);
  c.place(0, 4, 3);
  hold(c, {}, 2);
  assert.ok(Math.abs(c.pos.y) < 0.2, `стоит на земле: ${c.pos.y}`);
  hold(c, { z: -1 }, 3);
  assert.ok(c.pos.z > 2, 'стена снова держит');
});

test('прогулка: R поворачивает выделенное, окно без фокуса отпускает клавиши, клавиши у плана — плану', () => {
  const sel = mode({ selection: [{ kind: 'item', id: 'x' }] });
  assert.equal(sel.m.keyDown(key('KeyR')), false);
  assert.deepEqual(sel.calls, []);
  const { m } = mode();
  m.keyDown(key('KeyW'));
  m.keyDown(key('Space'));
  m.releaseInput();
  const i = m._input();
  assert.deepEqual([i.x, i.z, i.jump], [0, 0, false]);
  m.keyDown(key('KeyW'));
  m.keyUp(key('MetaLeft'));
  assert.equal(m.keys.size, 0, 'после Cmd манекен идёт сам');
  m.keyFocus = false;
  assert.equal(m.keyDown(key('KeyW')), false);
});

test('прогулка: E — стул или дверь: сквозь стену не садится, дверь за спиной не мешает сесть', () => {
  const { p, lvl } = empty();
  const wall = createWall(lvl, { x: -3, y: 0 }, { x: 3, y: 0 }, { thickness: 0.1, kind: 'interior' });
  p.walls = [wall];
  p.items = [createItem(lvl, 'chair', 0, -0.4)];
  const at = (x, z, yaw) => {
    const { m } = mode({ project: p });
    m.view.doors = { isOpen: () => false };
    m.world = new CollisionWorld(p);
    m.ctrl = new CharacterController(m.world);
    m.ctrl.place(x, z, 0.5);
    m.ctrl.yaw = yaw;
    m.levelId = lvl;
    return m._nearby();
  };
  assert.equal(at(0, 0.35, Math.PI), null, 'сел на стул за стеной');
  assert.equal(at(0, -1.1, 0)?.type, 'sit');
  p.openings = [createOpening(wall.id, 'door', { t: 3, width: 0.9 })];
  p.items = [createItem(lvl, 'chair', 0, -1.9)];
  assert.equal(at(0, -1.2, Math.PI)?.type, 'sit', 'дверь за спиной перебила стул');
  assert.equal(at(0, -0.6, 0)?.type, 'door');
});

test('прогулка: камера не переворачивается и не уходит дальше предела, вплотную — вид из глаз', () => {
  const cam = new FollowCamera(new THREE.PerspectiveCamera());
  cam.rotate(0, 100);
  assert.ok(cam.pitch <= 1.35);
  cam.rotate(0, -100);
  assert.ok(cam.pitch >= -0.6);
  for (let i = 0; i < 40; i++) cam.zoom(1.15);
  assert.ok(cam.dist <= 9);
  for (let i = 0; i < 40 && !cam.firstPerson; i++) cam.zoom(1 / 1.15);
  assert.equal(cam.firstPerson, true);
  cam.zoom(1.15);
  assert.equal(cam.firstPerson, false);
});

test('прогулка: в полёте камера не уходит под землю, если смотреть снизу вверх', () => {
  const cam = new FollowCamera(new THREE.PerspectiveCamera());
  cam.pitch = -0.6;
  cam.dist = 6;
  cam.through = true;
  cam.floorAt = () => 0;
  const head = new THREE.Vector3(0, 1.7, 0);
  for (let i = 0; i < 120; i++) cam.update(DT, head, head, null);
  assert.ok(cam.camera.position.y >= 0.3 - 1e-9, `камера на ${cam.camera.position.y}`);
});

test('прогулка: по картине, зеркалу и вешалке на стене не «спотыкается»', () => {
  for (const type of ['picture', 'mirror', 'coat_rack', 'tv_wall']) {
    const { p, lvl } = empty();
    p.items = [createItem(lvl, type, 0, 0)];
    const c = hero(p, 0, 1);
    hold(c, { z: -1 }, 1.5);
    assert.ok(c.pos.z < -0.5, `${type}: остановил`);
  }
});
