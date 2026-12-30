/**
 * Дневной свет в комнатах: карта «сколько рассеянного света неба доходит до точки».
 * У окна светло, в глубине комнаты и за углом темнее, в комнате без окон — сумрак.
 * По сетке каждого этажа: вклад окна — по его площади, расстоянию и углу, стены загораживают.
 * Плюс доля отражённого света, общая на комнату. Без DOM и three: свет накладывает view3d/daylight.js.
 */
import { bboxOf, pointInPolygon, distToPolygonEdges } from '../core/geometry.js';
import { levelElevation, levelTop } from '../model/project.js';
import { openingLook } from '../model/openings.js';
import { wallType } from '../model/wallTypes.js';
import { catalogItem } from '../model/catalog.js';
import { levelFootprints, levelYards } from './roomDetect.js';

const CELL = 0.3;
const MAX_N = 160; // клеток по стороне: большой дом — крупнее клетка
/** Полоса снаружи контура, которую считаем «внутри»: пол у стены не светится от улицы. */
const EDGE = 0.18;
const GAIN = 4;
/** Светлее этого в доме не бывает: через окно видна лишь часть неба — снаружи комнаты темнее фасада. */
const INDOOR = 0.72;

/** Насколько проём пропускает свет: 1 — арка и окно, 0 — глухая дверь и ворота. */
function passes(o) {
  if (o.kind !== 'door') return 1;
  const g = openingLook(o).glass;
  return g === 'full' ? 0.9 : g === 'part' ? 0.5 : 0;
}

/** Что влияет на карту — для кэша: перестановка мебели её не меняет. */
export function daylightKey(project) {
  return JSON.stringify([
    project.levels.map((l) => [l.id, l.height, l.slab, l.kind, l.repeat]),
    project.foundation,
    project.walls.map((w) => [w.levelId, w.x1, w.y1, w.x2, w.y2, w.thickness, w.type]),
    project.openings.map((o) => [o.wallId, o.kind, o.t, o.width, o.height, o.style, o.leaf]),
    project.rooms.map((r) => [r.levelId, r.points]),
    project.items.filter((i) => catalogItem(i.type)?.roofMount).map((i) => [i.levelId, i.x, i.y, i.w, i.d]),
  ]);
}

/**
 * @returns {null | { minX, minY, cell, nx, ny, levels: number[], top, data: Uint8Array }}
 * levels — отметки пола этажей снизу вверх, top — верх последнего; data — слоями по этажам, 255 — улица
 */
export function daylightMap(project) {
  if (!project.walls.length) return null;
  const bb = bboxOf(project.walls.flatMap((w) => [{ x: w.x1, y: w.y1 }, { x: w.x2, y: w.y2 }]));
  const minX = bb.minX - 1.2;
  const minY = bb.minY - 1.2;
  const W = bb.maxX + 1.2 - minX;
  const H = bb.maxY + 1.2 - minY;
  const cell = Math.max(CELL, Math.max(W, H) / MAX_N);
  const nx = Math.ceil(W / cell);
  const ny = Math.ceil(H / cell);
  const data = new Uint8Array(nx * ny * project.levels.length).fill(255);
  project.levels.forEach((level, li) => {
    const walls = project.walls.filter((w) => w.levelId === level.id);
    const prints = levelFootprints(walls).map((poly) => ({ poly, bb: bboxOf(poly) }));
    if (!prints.length) return;
    const yards = levelYards(project, level.id).map((y) => y.open); // во двор — такое же небо, как на улицу
    const within = (p, pad) => !yards.some((y) => pointInPolygon(p, y) && distToPolygonEdges(p, y) >= pad) && prints.some((f) => p.x > f.bb.minX - pad && p.x < f.bb.maxX + pad && p.y > f.bb.minY - pad && p.y < f.bb.maxY + pad && (pointInPolygon(p, f.poly) || (pad > 0 && distToPolygonEdges(p, f.poly) < pad)));
    const { solid, lights } = scan(project, walls, within);
    for (const it of project.items) {
      if (it.levelId === level.id && catalogItem(it.type)?.roofMount) lights.push({ x: it.x, y: it.y, area: it.w * it.d * 1.6, sky: true });
    }
    const rooms = project.rooms.filter((r) => r.levelId === level.id).map((r) => ({ poly: r.points, bb: bboxOf(r.points), sum: 0, n: 0 }));
    const cells = [];
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const p = { x: minX + (i + 0.5) * cell, y: minY + (j + 0.5) * cell };
        if (!within(p, EDGE)) continue;
        const e = lightAt(p, lights, solid);
        const room = rooms.find((r) => p.x >= r.bb.minX && p.x <= r.bb.maxX && p.y >= r.bb.minY && p.y <= r.bb.maxY && pointInPolygon(p, r.poly));
        if (room) {
          room.sum += e;
          room.n++;
        }
        cells.push([li * nx * ny + j * nx + i, e, room]);
      }
    }
    for (const [k, e, room] of cells) {
      const bounce = room?.n ? (room.sum / room.n) * 0.6 : 0;
      data[k] = Math.round(255 * INDOOR * (1 - Math.exp(-(e + bounce) * GAIN)));
    }
  });
  const levels = project.levels.map((l) => levelElevation(project, l.id));
  // повторы типового этажа идут подряд: карта у них одна, до пола следующего этажа
  const last = project.levels[project.levels.length - 1];
  const top = (last.kind === 'attic' ? levels[levels.length - 1] + last.height : levelTop(project, last.id) - last.slab) + 0.05;
  return { minX, minY, cell, nx, ny, levels, top, data };
}

/** Глухие отрезки стен и окна на улицу. */
function scan(project, walls, within) {
  const solid = [];
  const lights = [];
  for (const w of walls) {
    const L = Math.hypot(w.x2 - w.x1, w.y2 - w.y1);
    if (L < 1e-3) continue;
    const ux = (w.x2 - w.x1) / L;
    const uy = (w.y2 - w.y1) / L;
    const at = (s) => ({ x: w.x1 + ux * s, y: w.y1 + uy * s });
    const half = w.thickness / 2 + 0.25;
    const inA = (s) => within({ x: at(s).x - uy * half, y: at(s).y + ux * half }, 0);
    const inB = (s) => within({ x: at(s).x + uy * half, y: at(s).y - ux * half }, 0);
    const ops = project.openings.filter((o) => o.wallId === w.id).map((o) => ({ o, k: passes(o), a: o.t - o.width / 2, b: o.t + o.width / 2 })).filter((e) => e.k > 0);
    const emit = (a, b, area, k) => {
      const s = (a + b) / 2;
      const A = inA(s);
      if (A === inB(s)) return; // проём между комнатами или стена на улице
      const n = A ? { x: -uy, y: ux } : { x: uy, y: -ux };
      // широкое окно — несколько источников: свет ложится вдоль него ровно
      const m = Math.max(1, Math.min(4, Math.round((b - a) / 0.9)));
      for (let i = 0; i < m; i++) {
        const c = at(a + ((b - a) * (i + 0.5)) / m);
        lights.push({ x: c.x + (n.x * w.thickness) / 2, y: c.y + (n.y * w.thickness) / 2, n, area: (area * k) / m });
      }
    };
    if (wallType(w).glass) {
      emit(0, L, L * 2.4, 0.9);
      continue;
    }
    let s = 0;
    for (const e of [...ops].sort((p, q) => p.a - q.a)) {
      if (e.a > s + 0.02) solid.push([at(s), at(e.a)]);
      s = Math.max(s, e.b);
      emit(e.a, e.b, e.o.width * e.o.height, e.k);
    }
    if (L > s + 0.02) solid.push([at(s), at(L)]);
  }
  return { solid, lights };
}

/**
 * Загораживает ли глухая стена луч из (x, y) на (dx, dy). Проверок тысячи на каждую правку,
 * поэтому всё на числах, без промежуточных точек.
 */
function blocked(x, y, dx, dy, solid) {
  for (const [a, b] of solid) {
    const sx = b.x - a.x;
    const sy = b.y - a.y;
    const den = dx * sy - dy * sx;
    if (Math.abs(den) < 1e-9) continue; // вдоль стены
    const qx = a.x - x;
    const qy = a.y - y;
    const t = (qx * sy - qy * sx) / den;
    if (t < -1e-7 || t > 1 + 1e-7) continue;
    const u = (qx * dy - qy * dx) / den;
    if (u >= -1e-7 && u <= 1 + 1e-7) return true;
  }
  return false;
}

function lightAt(p, lights, solid) {
  let e = 0;
  for (const l of lights) {
    const dx = p.x - l.x;
    const dy = p.y - l.y;
    const d2 = dx * dx + dy * dy;
    if (d2 > 225) continue;
    let q;
    if (l.sky) q = l.area / (Math.PI * (d2 + 4)) + 0.02;
    else {
      const d = Math.sqrt(d2) || 1e-6;
      const front = dx * l.n.x + dy * l.n.y;
      if (front < -0.05) continue;
      // сбоку от окна света меньше, но не ноль: стена с окном тоже освещена
      const cos = Math.max(0.18, front / d);
      q = (l.area * cos) / (Math.PI * d2 + l.area);
    }
    if (q < 0.003) continue;
    if (blocked(l.x, l.y, dx, dy, solid)) continue;
    e += q;
  }
  return e;
}
