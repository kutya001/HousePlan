/**
 * Заборы частного сектора: вдоль жилой улицы с той стороны, где стоят дома. Напротив каждого дома —
 * открытая калитка, часто рядом и ворота; у перекрёстков, проездов и тропинок забор прерывается. Без DOM и без three.
 */
import { cityHash } from '../model/city.js';
import { shapeGap } from './streetSpace.js';

const STREETS = new Set(['residential', 'living_street', 'unclassified']);
export const FENCE_LINE = 2.3; // м: от края дороги до забора — остаётся тротуар
export const FENCE_H = 1.6;
export const WICKET = 1.4; // м: калитка; манекену нужно 0,7
const DRIVE = 3; // м: ворота рядом с калиткой
const LOT = 28; // м: дом первого ряда не дальше от забора
const LOT_SIDE = 8; // м: от дома до забора соседа по улице
const GAP = 12; // м: просвет между участками меньше — забор сплошной
const PIECE = 6; // м: забор кусками — он идёт по рельефу
const SHORT = 1.5; // м: обрывок короче не ставим
/** Сколько метров нужно вокруг забора: за ним и перед ним можно пройти. */
const NEED = { drive: FENCE_LINE - 0.1, walk: 0.4, build: 1.3, ban: 0.3, own: 0.5, door: 0, item: 0.5, cross: 0.5, tree: 0.1 };

/**
 * @param list — дороги с путём ({ road, path })
 * @param houses — частные дома вокруг
 * @param inside(p) — точка в своём куске земли: чужое строит соседний кусок
 * @returns {{ panels: [{ a, b, gate, tone }], gates: [{ x, y, w }] }} panels — глухие куски (gate — закрытые ворота),
 *   gates — середины открытых калиток
 */
export function planFences(space, list, houses, inside) {
  const panels = [];
  const gates = [];
  for (const { road, path } of list) {
    if (road.own || !STREETS.has(road.cls) || path.L < 8) continue;
    for (const side of [1, -1]) {
      const line = path.shifted(side * (road.width / 2 + FENCE_LINE));
      if (line.pts.length < 2) continue;
      const lots = [];
      for (const b of houses) {
        if (line.beyond(b, LOT)) continue;
        const n = line.near(b);
        if (n.d > LOT || n.side !== side || n.s < 0.5 || n.s > line.L - 0.5) continue;
        lots.push({ b, s: n.s, half: Math.min(b.rect.w, 24) / 2 + LOT_SIDE });
      }
      if (lots.length) alongLots(space, line, lots.sort((p, q) => p.s - q.s), side, inside, panels, gates);
    }
  }
  // забор соседней улицы на углу мог перегородить калитку — этот кусок не ставим
  const shut = (p) => gates.some((g) => Math.abs(g.x - p.a.x) < PIECE + 1 && Math.abs(g.y - p.a.y) < PIECE + 1 && shapeGap([g], [p.a, p.b]) < WICKET / 2 - 0.05);
  return { panels: panels.filter((p) => !shut(p)), gates: gates.filter(inside) };
}

function alongLots(space, line, lots, side, inside, panels, gates) {
  const n = Math.floor(line.L);
  const free = new Uint8Array(n + 1);
  let to = -Infinity;
  for (const l of lots) {
    const from = l.s - l.half - to < GAP ? to : l.s - l.half;
    to = Math.max(to, l.s + l.half);
    for (let i = Math.max(0, Math.ceil(from)); i <= Math.min(n, to); i++) free[i] = 1;
  }
  for (let i = 0; i <= n; i++) {
    if (!free[i]) continue;
    const p = line.at(i);
    // край куска — тоже: калитку на самой границе соседний кусок посчитает так же
    if (space.busy([p], NEED)) free[i] = 0;
  }
  // калитка — напротив дома или рядом, где забор цел
  const holes = [];
  for (const { b, s } of lots) {
    if (holes.some((h) => Math.abs(h.s - s) < 7)) continue;
    const wide = cityHash(`${b.id}g`) < 0.6;
    for (const o of [0, 2, -2, 4, -4, 6, -6]) {
      const at = Math.round(s + o);
      if (at < 1 || at > n - 1 || !free[at - 1] || !free[at] || !free[at + 1] || holes.some((h) => Math.abs(h.s - at) < 5)) continue;
      holes.push({ s: at, drive: wide && [2, 3, 4, 5].every((k) => free[at + k]) });
      const p = line.at(at);
      gates.push({ x: p.x, y: p.y, ux: p.ux, uy: p.uy, w: WICKET });
      space.add('gate', [{ x: p.x + p.uy * side * 2.6, y: p.y - p.ux * side * 2.6 }, { x: p.x - p.uy * side * 1.5, y: p.y + p.ux * side * 1.5 }], WICKET / 2 + 0.2);
      if (holes.at(-1).drive) {
        const g = line.at(at + WICKET / 2 + DRIVE / 2);
        space.add('gate', [{ x: g.x + g.uy * side * 2.6, y: g.y - g.ux * side * 2.6 }, g], DRIVE / 2 + 0.2);
      }
      break;
    }
  }
  const tone = (s) => {
    const near = lots.reduce((m, l) => (Math.abs(l.s - s) < Math.abs(m.s - s) ? l : m));
    return cityHash(`${near.b.id}f`);
  };
  /** Кусок от s0 до s1: по поворотам улицы и не длиннее PIECE, иначе он не ляжет на рельеф. */
  const put = (s0, s1, gate) => {
    if (s1 - s0 < 0.1) return;
    const cuts = [s0, ...line.cum.filter((s) => s > s0 + 0.05 && s < s1 - 0.05), s1];
    for (let i = 1; i < cuts.length; i++) {
      const k = Math.ceil((cuts[i] - cuts[i - 1]) / PIECE);
      for (let j = 0; j < k; j++) {
        const [f, t] = [j, j + 1].map((m) => cuts[i - 1] + ((cuts[i] - cuts[i - 1]) * m) / k);
        const [a, b] = [line.at(f), line.at(t)];
        if (!inside(a) || !inside(b)) continue;
        panels.push({ a: { x: a.x, y: a.y }, b: { x: b.x, y: b.y }, gate, tone: tone((f + t) / 2) });
      }
    }
  };
  holes.sort((p, q) => p.s - q.s);
  for (let i = 0; i <= n; i++) {
    if (!free[i]) continue;
    const from = i;
    while (i < n && free[i + 1]) i++;
    let s = from;
    for (const h of [...holes.filter((q) => q.s >= from && q.s <= i), null]) {
      const end = h ? h.s - WICKET / 2 : i;
      if (end - s > SHORT) put(s, end, false);
      if (!h) break;
      s = h.s + WICKET / 2;
      if (h.drive) {
        put(s, s + DRIVE, true);
        s += DRIVE;
      }
    }
  }
}

/** Плоский контур куска забора для столкновений. */
export function panelPoly({ a, b }, half = 0.06) {
  const L = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const [nx, ny] = [(-(b.y - a.y) / L) * half, ((b.x - a.x) / L) * half];
  return [{ x: a.x + nx, y: a.y + ny }, { x: b.x + nx, y: b.y + ny }, { x: b.x - nx, y: b.y - ny }, { x: a.x - nx, y: a.y - ny }];
}

