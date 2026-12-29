/**
 * Типичная обстановка города по правилам (в дополнение к cityStreets.js): знаки и светофоры у перекрёстков,
 * разделительные полосы, парки, тротуары больших улиц, столбы линий в частном секторе, входы, баки во дворах,
 * изгороди и арыки. Всё спрашивает место у StreetSpace и всегда выходит одинаковым. Без DOM и без three.
 *
 * ctx — { roads, walks, areas, buildings, flats, houses, doors, space, out, place, inside, porch }.
 */
import { polygonSignedArea, toWorld } from '../core/geometry.js';
import { cityHash } from '../model/city.js';
import { walkWidth } from './cityRoadNet.js';
import { ARYK } from './cityStreetProps.js';

const BIG = new Set(['primary', 'secondary', 'tertiary', 'trunk']);
const MAIN = new Set(['primary', 'secondary', 'trunk']);
const LOCAL = new Set(['residential', 'living_street', 'unclassified']);
/** Сколько места нужно мелочи вокруг: не на дорожке, не у двери, не в стволе дерева. */
const FREE = { drive: 0.25, walk: 0.15, build: 0.5, item: 0.35, cross: 0.4, door: 0, gate: 0, tree: 0.15, ban: 0.2 };

const facing = (fx, fy) => (Math.atan2(-fx, fy) * 180) / Math.PI;
const degrees = (ux, uy) => (Math.atan2(uy, ux) * 180) / Math.PI;
const idOf = (p) => `${Math.round(p.x * 2)}:${Math.round(p.y * 2)}`;
const far = (list, p, r) => list.every((q) => Math.abs(q.x - p.x) > r || Math.abs(q.y - p.y) > r || Math.hypot(q.x - p.x, q.y - p.y) > r);
/** Точка сбоку от дороги: side 1 — справа по ходу, off — от оси. */
const beside = (q, side, off) => ({ x: q.x - q.uy * side * off, y: q.y + q.ux * side * off });

/** Перекрёстки: вершина, где сходятся хотя бы три луча улиц. */
export function streetNodes(roads) {
  const map = new Map();
  for (const r of roads) {
    if (!BIG.has(r.road.cls) && !LOCAL.has(r.road.cls)) continue;
    r.path.pts.forEach((p, i) => {
      const key = `${Math.round(p.x)}:${Math.round(p.y)}`;
      if (!map.has(key)) map.set(key, { x: p.x, y: p.y, arms: [] });
      const { arms } = map.get(key);
      const s = r.path.cum[i];
      if (i) arms.push({ ...r, s, dir: -1 });
      if (i < r.path.pts.length - 1) arms.push({ ...r, s, dir: 1 });
    });
  }
  return [...map.values()].filter((n) => n.arms.length >= 3);
}

/** Знаки на подъездах к перекрёстку, светофоры там, где сходятся большие улицы, столбики у переходов. */
export function* junctions({ roads, out, place }) {
  const need = { ...FREE, tree: 0.05, item: 0.2, walk: 0 };
  const lights = out.items.filter((i) => i.kind === 'light');
  const alone = [];
  for (const node of streetNodes(roads)) {
    const big = node.arms.filter((a) => BIG.has(a.road.cls));
    if (!big.length) continue;
    const wide = Math.max(...node.arms.map((a) => a.road.width));
    const lit = !far(lights, node, 32);
    const arrange = big.length >= 3 && big.some((a) => MAIN.has(a.road.cls)) && !lit && far(alone, node, 60);
    if (arrange) alone.push(node);
    for (const a of node.arms) {
      const kind = arrange ? 'lightArm' : BIG.has(a.road.cls) ? (lit || big.length === node.arms.length ? null : 'signMain') : lit ? null : 'signYield';
      if (!kind) continue;
      for (const back of [2.5, 4, 6, 8.5]) {
        const s = a.s + a.dir * (wide / 2 + back);
        if (s < 0 || s > a.path.L) break;
        const q = a.path.at(s);
        // едут к перекрёстку: справа по ходу и лицом к водителю
        const [ux, uy] = [-a.dir * q.ux, -a.dir * q.uy];
        const off = a.road.width / 2 + 0.55;
        if (place(kind, q.x - uy * off, q.y + ux * off, facing(-ux, -uy), need, { skip: a.road })) break;
      }
    }
  }
  yield;
  for (const z of out.zebras) {
    const off = z.width / 2 + 0.55;
    for (const side of [1, -1]) {
      // знак — перед переходом с той стороны, откуда едут
      const p = { x: z.x + z.ux * -side * 2.7 - z.uy * side * off, y: z.y + z.uy * -side * 2.7 + z.ux * side * off };
      if (z.width > 7 && far(lights, z, 25)) place('signCross', p.x, p.y, facing(-z.ux * side, -z.uy * side), need);
      if (z.width < 8 || cityHash(`${idOf(z)}ст`) > 0.55) continue;
      for (const u of [-4.7, -3.4, 3.4, 4.7]) {
        const o = z.width / 2 + 0.4;
        place('bollard', z.x + z.ux * u - z.uy * side * o, z.y + z.uy * u + z.ux * side * o, 0, { ...need, item: 0.3 });
      }
    }
  }
}

/** Разделительная полоса между двумя половинами большой улицы: изгородь, клумбы, двойные фонари. */
export function* medians({ roads, out, place, inside }) {
  const big = roads.filter((r) => BIG.has(r.road.cls) && r.path.L > 12);
  const lamps = out.items.filter((i) => i.kind === 'lamp');
  for (const [i, a] of big.entries()) {
    for (const b of big.slice(i + 1)) {
      if (a.path.b.x0 - 20 > b.path.b.x1 || a.path.b.x1 + 20 < b.path.b.x0 || a.path.b.y0 - 20 > b.path.b.y1 || a.path.b.y1 + 20 < b.path.b.y0) continue;
      for (let s = 3, k = 0; s < a.path.L - 3; s += 2.62, k++) {
        const q = a.path.at(s);
        if (!inside(q) || b.path.beyond(q, 26)) continue;
        const n = b.path.near(q);
        if (n.s < 1 || n.s > b.path.L - 1 || Math.abs(n.ux * q.ux + n.uy * q.uy) < 0.985) continue;
        const gap = n.d - a.road.width / 2 - b.road.width / 2;
        if (gap < 1.5 || gap > 9) continue;
        const side = (n.x - q.x) * -q.uy + (n.y - q.y) * q.ux > 0 ? 1 : -1;
        const angle = degrees(q.ux, q.uy);
        const at = (o) => beside(q, side, a.road.width / 2 + o);
        const mid = at(gap / 2);
        const need = { drive: 0.3, walk: 0.9, build: 1, item: 0.03, cross: 1.2, door: 0, tree: 0.05, ban: 0 };
        if (k % 13 === 6 && far(lamps, mid, 24)) {
          const it = place('lampTwin', mid.x, mid.y, angle, { ...need, walk: 0.2, cross: 0.2 });
          if (it) lamps.push(it);
        }
        if (gap < 4.4) place('hedge', mid.x, mid.y, angle, need);
        else {
          for (const o of [0.8, gap - 0.8]) place('hedge', at(o).x, at(o).y, angle, need);
          if (k % 5 === 2) place('flowerbed', mid.x, mid.y, angle, { ...need, item: 0.1 });
        }
      }
    }
    if (i % 8 === 7) yield;
  }
}

/** Дорожки парков: фонари с одной стороны, лавки с урнами — с другой, клумбы на развилках; у фонтана — цветы. */
export function* parks({ walks, areas, out, place, inside, contains }) {
  const green = areas.filter((a) => a.kind === 'park' && !a.own);
  const lamps = out.items.filter((i) => i.kind.startsWith('lamp'));
  const seats = out.items.filter((i) => i.kind === 'bench');
  const beds = [];
  for (const f of out.items.filter((i) => i.kind === 'fountain')) {
    for (const [x, y] of [
      [5.4, 5.4],
      [-5.4, 5.4],
      [5.4, -5.4],
      [-5.4, -5.4],
    ]) {
      if (place('flowerbed', f.x + x, f.y + y, x * y > 0 ? 135 : 45, FREE)) beds.push({ x: f.x + x, y: f.y + y });
    }
  }
  let n = 0;
  for (const { road, path } of walks) {
    if (path.L < 9 || road.cls === 'steps') continue;
    for (let s = 5; s < path.L - 3; s += 6.5) {
      const q = path.at(s);
      if (!inside(q)) continue;
      const area = contains(green, q);
      if (!area) continue;
      const style = cityHash(`${idOf(area.points[0])}фонари`) < 0.45 ? 'lampRetro' : 'lampBall';
      const side = cityHash(`${idOf(path.pts[0])}сторона`) < 0.5 ? 1 : -1;
      const edge = road.width / 2;
      const put = (kind, sd, off, angle, need = FREE) => {
        const p = beside(q, sd, edge + off);
        return place(kind, p.x, p.y, angle, need, { skip: road });
      };
      if (far(lamps, q, 21)) {
        const it = put(style, side, 0.55, degrees(q.ux, q.uy));
        if (it) {
          lamps.push(it);
          continue;
        }
      }
      if (far(seats, q, 15)) {
        const it = put('bench', -side, 0.65, facing(q.uy * -side, -q.ux * -side));
        if (it) {
          seats.push(it);
          const p = { x: it.x + q.ux * 1.35, y: it.y + q.uy * 1.35 };
          place('bin', p.x, p.y, 0, { ...FREE, item: 0.05 }, { skip: road });
          continue;
        }
      }
      if (beds.length < 26 && far(beds, q, 26)) {
        const it = put('flowerbed', cityHash(`${idOf(q)}к`) < 0.5 ? 1 : -1, 1.9, degrees(q.ux, q.uy), { ...FREE, walk: 0.4 });
        if (it) beds.push(it);
      }
    }
    if (++n % 12 === 0) yield;
  }
}

/** Живая изгородь по краю парка: кусками, через каждые шесть — проход. */
export function* hedges({ areas, place, inside }) {
  let left = 130;
  for (const a of areas) {
    if (a.kind !== 'park' || a.own || cityHash(`${idOf(a.points[0])}изгородь`) > 0.6) continue;
    const turn = polygonSignedArea(a.points) > 0 ? 1 : -1;
    for (const [i, p] of a.points.entries()) {
      const q = a.points[(i + 1) % a.points.length];
      const L = Math.hypot(q.x - p.x, q.y - p.y);
      if (L < 12) continue;
      const [ux, uy] = [(q.x - p.x) / L, (q.y - p.y) / L];
      for (let s = 2.5, k = 0; s < L - 2 && left > 0; s += 2.58, k++) {
        if (k % 7 === 6) continue;
        const at = { x: p.x + ux * s - uy * turn * 0.7, y: p.y + uy * s + ux * turn * 0.7 };
        if (
          inside(at) &&
          place('hedge', at.x, at.y, degrees(ux, uy), { drive: 0.9, walk: 1, build: 2, item: 0.03, cross: 1.2, door: 1, gate: 1, tree: 0.1, ban: 0.2 })
        )
          left--;
      }
    }
    yield;
  }
}

/** Тротуары больших улиц: лавки с урнами, ситилайты, киоски, щиты, гидранты. */
export function* pavements({ roads, buildings, out, place, inside }) {
  const seats = out.items.filter((i) => i.kind === 'bench');
  const shops = [];
  const boards = [];
  const pumps = [];
  const plates = [];
  for (const st of out.items.filter((i) => i.kind === 'stop')) {
    const p = toWorld({ x: 2.75, y: 0.1 }, st.x, st.y, st.angle);
    place('bin', p.x, p.y, 0, { ...FREE, item: 0.1 });
  }
  let n = 0;
  for (const { road, path } of roads) {
    if (!BIG.has(road.cls) || road.own) continue;
    for (const side of [1, -1]) {
      for (let s = 7; s < path.L - 5; s += 9) {
        const q = path.at(s);
        if (!inside(q)) continue;
        const roll = cityHash(`${idOf(q)}${side}тротуар`);
        const [nx, ny] = [-q.uy * side, q.ux * side];
        const angle = facing(-nx, -ny);
        const edge = road.width / 2;
        const pave = walkWidth(road.cls);
        const put = (kind, off, turn = 0, need = FREE) => place(kind, q.x + nx * (edge + off), q.y + ny * (edge + off), angle + turn, need, { skip: road });
        const near = () => buildings.some((b) => Math.abs(b.x - q.x) < 60 && Math.abs(b.y - q.y) < 60 && b.kind !== 'house' && b.kind !== 'shed');
        if (roll < 0.3) {
          if (!far(seats, q, 26)) continue;
          const it = put('bench', pave + 0.5);
          if (!it) continue;
          seats.push(it);
          const p = toWorld({ x: 1.35, y: 0 }, it.x, it.y, it.angle);
          place('bin', p.x, p.y, 0, { ...FREE, item: 0.05 });
        } else if (roll < 0.42) {
          if (far(shops, q, 90) && near()) {
            const it = put(cityHash(`${idOf(q)}вид`) < 0.55 ? 'kiosk' : 'booth', pave + 1.45, 0, { ...FREE, build: 0.9 });
            if (it) shops.push(it);
          }
        } else if (roll < 0.55) {
          if (far(boards, q, 70) && near()) {
            const it = put('citylight', pave + 0.35, 90);
            if (it) boards.push(it);
          }
        } else if (roll < 0.68) {
          if (MAIN.has(road.cls) && far(boards, q, 130)) {
            // лицом вдоль улицы: щит виден тем, кто едет
            const it = put('billboard', pave + 3.6, 90, { ...FREE, build: 1.5, tree: 1 });
            if (it) boards.push(it);
          }
        } else if (roll < 0.76) {
          const it = far(pumps, q, 110) && near() && put('hydrant', pave + 0.3);
          if (it) pumps.push(it);
        } else if (roll > 0.95 && far(plates, q, 130)) {
          const it = put('signSpeed', 0.55, side > 0 ? -90 : 90, { ...FREE, walk: 0 });
          if (it) plates.push(it);
        }
      }
    }
    if (++n % 10 === 0) yield;
  }
}

const SPAN = 33; // м: между столбами линии

/** Столбы с проводами вдоль улиц частного сектора; через один — с фонарём. */
export function* powerLines({ roads, houses, out, place, inside }) {
  out.wires = [];
  let n = 0;
  for (const { road, path } of roads) {
    if (!LOCAL.has(road.cls) || road.own || path.L < 20) continue;
    const row = houses.filter((b) => !path.beyond(b, 35) && path.near(b).d < 35);
    if (row.length < 2) continue;
    const side = cityHash(`${idOf(path.pts[0])}линия`) < 0.5 ? 1 : -1;
    const count = Math.max(1, Math.round(path.L / SPAN));
    let last = null; // столбы — у дальнего края тротуара
    for (let k = 0; k < count; k++) {
      let now = null;
      for (const ds of [0, 1.5, -1.5, 3.5, -3.5, 6, -6]) {
        const s = ((k + 0.5) * path.L) / count + ds;
        if (s < 0 || s > path.L || now) continue;
        const q = path.at(s);
        if (!inside(q)) continue;
        const p = beside(q, side, road.width / 2 + walkWidth(road.cls) - 0.2);
        now = place(
          k % 2 ? 'pole' : 'poleLamp',
          p.x,
          p.y,
          facing(q.uy * side, -q.ux * side),
          { drive: 0.3, walk: 0.1, build: 0.35, item: 0.05, cross: 0.5, door: 0, gate: 0, tree: 0.1, ban: 0 },
          { skip: road },
        );
      }
      if (now && last && Math.hypot(now.x - last.x, now.y - last.y) < SPAN * 1.6) out.wires.push({ a: { x: last.x, y: last.y }, b: { x: now.x, y: now.y } });
      last = now;
    }
    if (++n % 15 === 0) yield;
  }
}

/** Входы контор и магазинов: цветочницы по сторонам и велопарковка; во дворах многоэтажек — площадки с баками. */
export function* entrances({ buildings, doors, roads, flats, place, inside, porch }) {
  const need = { ...FREE, build: 0.15, walk: 0, ban: 0 };
  for (const b of buildings) {
    if (!['office', 'retail', 'public', 'school'].includes(b.kind) || b.own || b.house) continue;
    for (const [i, e] of (doors.get(b.id) || []).slice(0, 3).entries()) {
      const deep = porch(e);
      const at = (u, v) => ({ x: e.x + e.out.x * v - e.out.y * u, y: e.y + e.out.y * v + e.out.x * u });
      const roll = cityHash(`${b.id}вход${i}`);
      if (roll < 0.7) {
        for (const s of [1, -1]) {
          const p = at(s * (e.wide / 2 + 1.15), deep + 0.35);
          place('planter', p.x, p.y, facing(e.out.x, e.out.y), need);
        }
      }
      if (roll > 0.35) {
        for (const s of [1, -1]) {
          const p = at(s * (e.wide / 2 + 3.6), deep + 0.9);
          if (place('rack', p.x, p.y, facing(e.out.x, e.out.y), need)) break;
        }
      }
    }
  }
  yield;
  const bins = [];
  for (const { road, path } of roads) {
    if (road.cls !== 'service' || road.own) continue;
    const near = flats.filter((b) => !path.beyond(b, 50 + b.rect.w / 2));
    if (!near.length) continue;
    for (let s = 6; s < path.L - 5; s += 12) {
      const q = path.at(s);
      if (!inside(q) || cityHash(`${idOf(q)}баки`) > 0.5 || !far(bins, q, 95)) continue;
      for (const side of [1, -1]) {
        const p = beside(q, side, road.width / 2 + 1.35);
        const it = place('dumpster', p.x, p.y, facing(q.uy * side, -q.ux * side), { ...FREE, build: 2.5 }, { skip: road });
        if (!it) continue;
        bins.push(it);
        break;
      }
    }
  }
}

const PIECE = 4; // м: лоток кусками — он идёт по рельефу

/** Арыки вдоль улиц, сразу за тротуаром; у проездов, калиток и переходов — перерыв. */
export function* aryks({ roads, buildings, space, out, inside }) {
  out.aryks = [];
  const need = { drive: 0.15, walk: 0.1, build: 0.4, item: 0.02, cross: 0, door: 0, gate: 0.4, tree: 0.05, ban: 0, own: 0 };
  let n = 0;
  for (const { road, path } of roads) {
    if (road.own || path.L < 15 || !(BIG.has(road.cls) || LOCAL.has(road.cls))) continue;
    // за городом вдоль дороги — просто обочина
    if (!buildings.some((b) => !path.beyond(b, 45))) continue;
    for (const side of [1, -1]) {
      if (cityHash(`${idOf(path.pts[0])}${side}арык`) > 0.7) continue;
      const line = path.shifted(side * (road.width / 2 + walkWidth(road.cls) + 0.06 + ARYK / 2));
      if (line.pts.length < 2) continue;
      const cuts = [0.5, ...line.cum.filter((s) => s > 1 && s < line.L - 1), line.L - 0.5];
      for (let i = 1; i < cuts.length; i++) {
        const k = Math.ceil((cuts[i] - cuts[i - 1]) / PIECE);
        for (let j = 0; j < k; j++) {
          const [a, b] = [j, j + 1].map((m) => line.at(cuts[i - 1] + ((cuts[i] - cuts[i - 1]) * m) / k));
          if (Math.hypot(b.x - a.x, b.y - a.y) < 0.4 || !inside(a) || !inside(b)) continue;
          if (space.busy([a, b], Object.fromEntries(Object.entries(need).map(([w, v]) => [w, v + ARYK / 2])), road)) continue;
          out.aryks.push({ a: { x: a.x, y: a.y }, b: { x: b.x, y: b.y } });
        }
      }
    }
    if (++n % 8 === 0) yield;
  }
}
