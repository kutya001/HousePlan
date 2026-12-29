/**
 * Готовое здание «Бизнес-центр с атриумом»: двусветный вестибюль, атриум через все этажи под стеклянным
 * фонарём, галереи с мостиком, парный эскалатор, два панорамных лифта, офисы и переговорные за стеклом.
 *
 * Уровни: вестибюль, второй этаж (над входом — второй свет), типовой офисный с повторами.
 */
import { escalatorLength } from '../geometry/escalator.js';
import { createLevel, renumberLevels } from './project.js';
import { B, R } from './presetBuilder.js';

const [W, D] = [24, 16]; // половины габаритов
const ROW = 6.4; // от середины до стеклянных стен офисов
const CORE = 16.5; // от середины до торцевых блоков
const [VX, VY] = [10, 4]; // половины атриума
const BEAR = { type: 'bearing_concrete' };
const PART = { type: 'part_block', thickness: 0.12 };
const GLASS = { type: 'glass', thickness: 0.06 };
const DOUBLE = { style: 'double', width: 1.8, height: 2.3, leaf: 'glass' };

const pts = (list) => list.map(([x, y]) => ({ x, y }));
/** Атриум со срезанными углами. */
const ATRIUM = pts([[-VX + 1.4, -VY], [VX, -VY], [VX, VY], [-VX + 1.4, VY], [-VX, VY - 1.4], [-VX, -VY + 1.4]]);

/** Галерея вместе с местом у главного входа. */
const AROUND = [[-CORE, -ROW], [CORE, -ROW], [CORE, ROW], [12, ROW], [12, D], [-12, D], [-12, ROW], [-CORE, ROW]];

/** Торцевые блоки: слева — две лестницы и санузлы, справа — переговорные (внизу — охрана и кладовая). */
function ends(b, i, run) {
  const core = b.wall(i, -CORE, -ROW, -CORE, ROW, BEAR);
  b.wall(i, -W, -2.1, -CORE, -2.1, BEAR);
  b.wall(i, -W, 2.1, -CORE, 2.1, BEAR);
  b.wall(i, -W, 0, -CORE, 0, PART);
  for (const m of [-1, 1]) {
    b.room(i, 'Лестничная клетка', R(-W, m < 0 ? -ROW : 2.1, -CORE, m < 0 ? -2.1 : ROW), 'tile');
    b.door(core, -CORE, m * 4.25, { width: 1.2, height: 2.2, leaf: 'metal' });
    b.stair(i, 'U', -W + 0.35 + run / 2, m * 4.25, 270, { width: 3.4, length: run });
    b.room(i, m < 0 ? 'Санузел мужской' : 'Санузел женский', R(-W, m < 0 ? -2.1 : 0, -CORE, m < 0 ? 0 : 2.1), 'tile');
    b.door(core, -CORE, m * 0.95, { width: 0.8 });
    for (const x of [-23, -21.8, -20.6]) b.item(i, 'toilet', x, m * 1.6, m < 0 ? 0 : 180);
    b.item(i, 'ceiling_light', -20, m * 1.05);
    b.item(i, 'ceiling_light', -18, m * 4.25);
  }
  const glass = b.wall(i, CORE, -ROW, CORE, ROW, GLASS);
  b.wall(i, CORE, 0, W, 0, PART);
  for (const m of [-1, 1]) {
    b.room(i, i ? 'Переговорная' : m < 0 ? 'Охрана' : 'Кладовая', R(CORE, m < 0 ? -ROW : 0, W, m < 0 ? 0 : ROW), i ? 'carpet' : 'tile');
    b.door(glass, CORE, m * 1.4, { width: 0.9, height: 2.2, leaf: 'glass' });
    b.item(i, 'ceiling_light', 20.4, m * 3.2);
    if (i) b.item(i, 'meeting_table', 20.4, m * 3.4, 0);
    else if (m < 0) {
      b.item(i, 'desk', 20.4, -3.2, 0);
      b.item(i, 'office_chair', 20.4, -4.1, 0);
    } else for (const x of [18.6, 21.4]) b.item(i, 'bookcase_wide', x, ROW - 0.3, 180);
  }
}

/** Перегородка вдоль галереи: стекло, а у торцевого блока слева — глухая стена лестницы. */
function rowWall(b, i, y, x0, x1) {
  if (x0 < -CORE) b.wall(i, x0, y, -CORE, y, BEAR);
  return b.wall(i, Math.max(x0, -CORE), y, x1, y, GLASS);
}

/** Ряд офисов вдоль фасада: m = −1 — задний, 1 — передний; xs — границы комнат. */
function offices(b, i, m, xs, h) {
  const glass = rowWall(b, i, m * ROW, xs[0], xs.at(-1));
  for (let k = 0; k + 1 < xs.length; k++) {
    const [x0, x1] = [xs[k], xs[k + 1]];
    if (k) b.wall(i, x0, m * ROW, x0, m * D, PART);
    b.room(i, 'Офис', R(x0, m < 0 ? -D : ROW, x1, m < 0 ? -ROW : D), 'laminate');
    // крайние офисы открываются в галерею, а не в торцевой блок
    b.door(glass, Math.max(-14.4, Math.min(14.4, (x0 + x1) / 2)), m * ROW, DOUBLE);
    // столы парами лицом друг к другу
    for (let x = x0 + 2.2; x < x1 - 1.6; x += 2.6) {
      for (const s of [-1, 1]) {
        b.item(i, 'desk', x, m * 12.6 + s * 0.42, s < 0 ? 180 : 0, { w: 1.5, d: 0.75 });
        b.item(i, 'office_chair', x, m * 12.6 + s * 1.3, s < 0 ? 0 : 180);
      }
    }
    b.item(i, 'plant', x0 + 0.8, m * (ROW + 0.8));
    b.item(i, 'sofa', x0 < -CORE ? -19.5 : x1 - 1.7, m * (ROW + 0.75), m < 0 ? 180 : 0);
    for (const x of [x0 + (x1 - x0) / 3, x1 - (x1 - x0) / 3]) b.item(i, 'ceiling_light', x, m * 11.4);
  }
  for (const x of [-12, 0, 12]) b.item(i, 'column', x + (x ? 0.5 * Math.sign(x) : 0.5), m * 9.4, 0, { w: 0.5, d: 0.5, h });
}

/** Галерея вокруг атриума: колонны, свет, диваны у лифтов. */
function gallery(b, i, h) {
  for (const x of [-11.2, 0, 11.2]) for (const y of [-5.6, 5.6]) b.item(i, 'column', x, y, 0, { w: 0.55, d: 0.55, h });
  for (const y of [-1.06, 1.06]) b.item(i, 'lift', 9, y, 270, { w: 2, d: 2, h, liftKind: 'glass', color: '#8fa3ad' });
  for (const x of [-13.6, 13.6]) for (const y of [-5.2, 5.2]) b.item(i, 'ceiling_light', x, y);
  if (!i) return;
  for (const y of [-3.4, 3.4]) {
    b.item(i, 'sofa', 15.9, y, 90);
    b.item(i, 'coffee_table', 14.6, y, 90);
    b.item(i, 'plant', 15.9, y * 1.5);
  }
}

function lobby(b, h) {
  const [back, right, front, left] = b.p.walls.filter((w) => w.kind === 'exterior');
  // задний ряд: конференц-зал со сценой, коворкинг, фитнес
  const rear = rowWall(b, 0, -ROW, -W, W);
  for (const x of [-8, 8]) b.wall(0, x, -D, x, -ROW, PART);
  b.room(0, 'Конференц-зал', R(-W, -D, -8, -ROW), 'carpet');
  b.room(0, 'Коворкинг', R(-8, -D, 8, -ROW), 'laminate');
  b.room(0, 'Фитнес-клуб', R(8, -D, W, -ROW), 'laminate');
  b.door(rear, -14, -ROW, DOUBLE);
  b.door(rear, 3, -ROW, DOUBLE);
  b.door(rear, 14, -ROW, DOUBLE);
  b.item(0, 'podium', -21.9, -11.2, 270, { w: 7, d: 3.4, h: 0.48 });
  b.item(0, 'executive_desk', -22.4, -13, 270, { w: 1.6, d: 0.8 });
  for (let k = 0; k < 7; k++) for (let n = 0; n < 6; n++) b.item(0, 'chair', -18.6 + k * 1.15, -13.7 + n * 0.95, 90);
  for (const x of [-5.4, 0, 5.4]) {
    b.item(0, 'meeting_table', x, -12.4, 0);
    b.item(0, 'ceiling_light', x, -11.4);
  }
  for (const x of [10.4, 12.6, 14.8, 17]) b.item(0, 'treadmill', x, -14.4, 0);
  for (const x of [10.4, 12.6, 14.8, 17, 19.2]) b.item(0, 'exercise_bike', x, -11, 0);
  b.item(0, 'ping_pong', 21, -13.2, 90);
  for (const x of [-20, -14, 12, 19]) b.item(0, 'ceiling_light', x, -11.4);

  // впереди: кафе и банк по сторонам вестибюля
  for (const m of [-1, 1]) {
    const side = b.wall(0, m * 12, ROW, m * 12, D, GLASS);
    rowWall(b, 0, ROW, m < 0 ? -W : 12, m < 0 ? -12 : W);
    b.room(0, m < 0 ? 'Кафе' : 'Банк', R(m < 0 ? -W : 12, ROW, m < 0 ? -12 : W, D), 'tile');
    b.door(side, m * 12, 11, DOUBLE);
    for (const x of [15.5, 20.5]) b.item(0, 'ceiling_light', m * x, 11.2);
  }
  b.item(0, 'bar_counter', -18, 7.6, 0, { w: 5 });
  for (const x of [-21.6, -18, -14.8]) {
    for (const y of [11, 13.9]) {
      b.item(0, 'round_table', x, y, 0, { w: 0.9, d: 0.9 });
      for (const s of [-1, 1]) b.item(0, 'chair', x + s * 0.85, y, s < 0 ? 90 : 270);
    }
  }
  for (const y of [8.6, 11.2, 13.8]) {
    b.item(0, 'desk', 19.4, y, 90);
    b.item(0, 'office_chair', 20.4, y, 270);
    b.item(0, 'chair', 18.4, y, 90);
  }

  b.room(0, 'Вестибюль', pts(AROUND), 'tile');
  // верхняя площадка — на западной галерее второго этажа
  const rise = h + 0.3;
  b.stair(0, 'escalator', escalatorLength('escalator', rise) / 2 - 11.2, 0, 270, { pair: true, rise });
  b.item(0, 'bar_counter', 5.2, 10.4, 180, { w: 4.4, d: 0.8 });
  b.item(0, 'office_chair', 5.2, 9.4, 0);
  for (const y of [9.2, 13.2]) {
    b.item(0, 'sofa', -10.6, y, 270);
    b.item(0, 'coffee_table', -9, y, 90);
  }
  for (const [x, y] of [[-10.9, 14.9], [10.9, 14.9], [4.6, -3.4], [4.6, 3.4], [15.6, -5.4], [15.6, 5.4]]) b.item(0, 'plant', x, y);
  for (const x of [-3.4, 0, 3.4]) b.door(front, x, D, { style: 'double', width: 2.2, height: 2.6, leaf: 'glass' });
  b.door(left, -W, 9, { style: 'double', width: 1.8, height: 2.4, leaf: 'glass' });
  b.door(right, W, 9, { style: 'double', width: 1.8, height: 2.4, leaf: 'glass' });
  b.door(back, 16, -D, { style: 'double', width: 1.8, height: 2.3, leaf: 'metal' });
}

/** @param opts.floors — число этажей, не меньше четырёх */
export function businessCenter({ floors }) {
  const b = new B(`Бизнес-центр с атриумом, ${floors} этажей`, { height: 4.5, foundation: 0.15 });
  b.p.levels[0].slab = 0.3;
  b.p.levels.push(createLevel(1, { height: 3.6, slab: 0.3 }), createLevel(2, { height: 3.6, slab: 0.3 }));
  b.p.levels[2].repeat = floors - 2;
  renumberLevels(b.p);
  for (const i of [0, 1, 2]) {
    const h = i ? 3.6 : 4.5;
    b.loop(i, R(-W, -D, W, D), { type: 'curtain', color: '#6b93a8' });
    ends(b, i, i ? 3.95 : 4.65);
    gallery(b, i, h);
    if (!i) lobby(b, h);
    else {
      offices(b, i, -1, [-W, -12, 0, 12, W], h);
      if (i > 1) offices(b, i, 1, [-W, -12, 0, 12, W], h);
      else {
        // над входом — второй свет: галерея между ним и атриумом остаётся мостиком
        for (const m of [-1, 1]) {
          b.wall(1, m * 12, ROW, m * 12, D, GLASS);
          const row = rowWall(b, 1, ROW, m < 0 ? -W : 12, m < 0 ? -12 : W);
          b.room(1, m < 0 ? 'Конференц-зал' : 'Лаунж', R(m < 0 ? -W : 12, ROW, m < 0 ? -12 : W, D), 'carpet');
          b.door(row, m * 14.4, ROW, DOUBLE);
          for (const x of [15.5, 20.5]) b.item(1, 'ceiling_light', m * x, 11.2);
        }
        b.item(1, 'meeting_table', -18, 11.2, 0, { w: 4.4 });
        for (const y of [9.4, 13.4]) for (const x of [16, 20.6]) b.item(1, 'sofa', x, y, y < 11 ? 0 : 180);
      }
    }
    if (i) {
      b.room(i, 'Галерея', i > 1 ? R(-CORE, -ROW, CORE, ROW) : pts(AROUND), 'tile');
      b.void(i, ATRIUM);
    }
  }
  b.void(1, R(-11.9, ROW, 11.9, D - 0.12));
  b.roof(2, 'flat', 0, 0, W * 2, D * 2, 0, { overhang: 0.12, color: '#6f757a', parapet: 0.6 });
  b.item(2, 'atrium_roof', 0, 0, 0, { w: 2 * VX + 0.7, d: 2 * VY + 0.7, h: 1.9 });
  b.item(0, 'canopy_glass', 0, D + 1.6, 0, { w: 12, d: 3, elevation: 3.1 });

  b.site(84, 84, 0, 12);
  b.p.site.fence.enabled = false;
  b.zone('paving', R(-30, D + 0.1, 30, 30));
  b.zone('asphalt', R(-40, 30, 40, 50));
  for (const x of [-25, -17, 17, 25]) {
    b.out('tree', x, 21.5);
    b.out('bench', x + 3.6, 21.5, 180);
    b.out('street_lamp', x + 3.6, 27.5);
  }
  b.out('fountain', 0, 25, 0, { w: 4, d: 4 });
  for (const x of [-32, 32]) for (const y of [-20, -8, 4]) b.out('tree', x, y);
  for (let k = 0; k < 22; k++) {
    const x = -29 + k * 2.6 + (k > 10 ? 3 : 0);
    b.out('parking_place', x, 46.8, 0, { elevation: 0.034 });
    if (k % 3) b.out('car', x, 46.8, 90, { elevation: 0.03, color: ['#556b8a', '#d9dce0', '#8a3f3a', '#33383e'][k % 4] });
  }
  return b;
}
