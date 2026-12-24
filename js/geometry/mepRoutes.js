/**
 * Ориентировочные трассы инженерных сетей — для просмотра на плане и «рентгена» в 3D.
 * В проекте есть только точки (розетки, радиаторы, сантехника); трассы программа
 * прокладывает сама, кратчайшим путём по стенам: кабели — под потолком от щита, вода и
 * канализация — внизу стен, отопление — от котла подачей и обраткой, тёплый пол — змейкой.
 * Это схема для понимания и прикидки метража, а не рабочий проект. Без DOM и three.
 */
import { catalogItem } from '../model/catalog.js';
import { itemElevation } from '../model/layers.js';
import { SITE_LEVEL, groundLevel, levelElevation } from '../model/project.js';
import { wallType } from '../model/wallTypes.js';
import { projectOnSegment, bboxOf } from '../core/geometry.js';

/** Вид трассы: слой, цвет, название, высота над полом (или от потолка — отрицательная). */
export const ROUTES = {
  cable: { layer: 'electric', color: '#e58a00', name: 'Кабель', z: -0.2 },
  cold: { layer: 'plumbing', color: '#2f7fd1', name: 'Холодная вода', z: 0.3 },
  hot: { layer: 'plumbing', color: '#e2553d', name: 'Горячая вода', z: 0.38 },
  sewer: { layer: 'plumbing', color: '#7d5238', name: 'Канализация', z: 0.02 },
  supply: { layer: 'heating', color: '#e0452f', name: 'Подача', z: 0.14 },
  return: { layer: 'heating', color: '#4a7fe0', name: 'Обратка', z: 0.07 },
  floor: { layer: 'heating', color: '#f08a3c', name: 'Тёплый пол', z: 0.01 },
};

/** Что подвести к предмету: c — холодная, h — горячая, s — канализация. */
const NEEDS = {
  toilet: 'cs', bidet: 'chs', washbasin: 'chs', double_basin: 'chs', urinal: 'cs', bathtub: 'chs', shower: 'chs', jacuzzi: 'chs', kitchen_sink: 'chs',
  washing_machine: 'cs', dishwasher: 'cs', water_point: 'ch', sewer_point: 's', floor_drain: 's', water_heater: 'ch', boiler: 'ch',
};
const HEATERS = new Set(['radiator', 'towel_rail', 'convector']);
const FIXTURE_NEAR = 1; // вывод воды рядом с прибором — это его же вывод

export const isFixture = (type) => !!NEEDS[type];

/** Сеть стен этажа: по ней идут трассы. */
class WallNet {
  constructor(walls) {
    this.nodes = [];
    this.walls = walls.map((w) => ({ a: { x: w.x1, y: w.y1 }, b: { x: w.x2, y: w.y2 }, on: [] }));
    for (const w of this.walls) {
      for (const o of this.walls) {
        for (const p of [o.a, o.b]) {
          const pr = projectOnSegment(p, w.a, w.b);
          if (pr.dist < 0.12) this._put(w, pr.along, p);
        }
      }
    }
  }

  _node(p) {
    let i = this.nodes.findIndex((n) => Math.hypot(n.x - p.x, n.y - p.y) < 0.06);
    if (i < 0) i = this.nodes.push({ x: p.x, y: p.y }) - 1;
    return i;
  }

  _put(w, along, p) {
    const n = this._node(p);
    if (!w.on.some((e) => e.n === n)) w.on.push({ n, along });
    return n;
  }

  /** Врезка: ближайшая к точке стена. @returns номер узла или -1 */
  attach(p) {
    let best = null;
    for (const w of this.walls) {
      const pr = projectOnSegment(p, w.a, w.b);
      if (!best || pr.dist < best.d) best = { w, d: pr.dist, along: pr.along };
    }
    if (!best) return -1;
    const { w } = best;
    const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y) || 1;
    const k = Math.max(0, Math.min(1, best.along / L));
    return this._put(w, best.along, { x: w.a.x + (w.b.x - w.a.x) * k, y: w.a.y + (w.b.y - w.a.y) * k });
  }

  /** Дерево кратчайших путей от узла (Дейкстра): prev[i] — следующий узел к началу. */
  tree(from) {
    const adj = this.nodes.map(() => []);
    for (const w of this.walls) {
      const on = [...w.on].sort((a, b) => a.along - b.along);
      for (let i = 0; i + 1 < on.length; i++) {
        const d = Math.abs(on[i + 1].along - on[i].along);
        adj[on[i].n].push([on[i + 1].n, d]);
        adj[on[i + 1].n].push([on[i].n, d]);
      }
    }
    const dist = this.nodes.map(() => Infinity);
    const prev = this.nodes.map(() => -1);
    const done = new Set();
    dist[from] = 0;
    for (;;) {
      let u = -1;
      for (let i = 0; i < dist.length; i++) if (!done.has(i) && dist[i] < Infinity && (u < 0 || dist[i] < dist[u])) u = i;
      if (u < 0) break;
      done.add(u);
      for (const [v, d] of adj[u]) if (dist[u] + d < dist[v] - 1e-9) [dist[v], prev[v]] = [dist[u] + d, u];
    }
    return { dist, prev };
  }
}

/**
 * @returns {{ lines: Array<{ kind, levelId, pts: {x,y,z}[] }>, totals: Object<string, number>, hubs: Array }}
 * z — высота от нуля участка; totals — метры по видам; hubs — откуда сети идут,
 * assumed: true — щита или котла в проекте нет, место условное
 */
export function mepRoutes(project) {
  const lines = [];
  const totals = {};
  const hubs = [];
  const levels = project.levels;
  const base = new Map(levels.map((l) => [l.id, levelElevation(project, l.id)]));
  const wallsOf = new Map(levels.map((l) => [l.id, project.walls.filter((w) => w.levelId === l.id && !wallType(w).glass)]));
  const items = project.items.filter((i) => i.levelId !== SITE_LEVEL && base.has(i.levelId));

  const push = (kind, levelId, pts) => {
    const out = pts.filter((p, i) => !i || Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y, p.z - pts[i - 1].z) > 0.005);
    if (out.length < 2) return;
    for (let i = 1; i < out.length; i++) totals[kind] = (totals[kind] || 0) + Math.hypot(out[i].x - out[i - 1].x, out[i].y - out[i - 1].y, out[i].z - out[i - 1].z);
    lines.push({ kind, levelId, pts: out });
  };
  const trunkZ = (kind, level) => base.get(level.id) + (ROUTES[kind].z < 0 ? level.height + ROUTES[kind].z : ROUTES[kind].z);

  /** Проложить сеть одного вида от начала ко всем потребителям: { x, y, z, levelId }. */
  const lay = (kind, hub, users) => {
    if (!users.length) return;
    const used = levels.filter((l) => users.some((u) => u.levelId === l.id) || l.id === hub.levelId);
    for (const level of used) {
      const z = trunkZ(kind, level);
      const here = users.filter((u) => u.levelId === level.id);
      const net = new WallNet(wallsOf.get(level.id));
      const start = net.attach(hub);
      const ends = here.map((u) => net.attach(u));
      const s = start < 0 ? hub : net.nodes[start];
      if (level.id === hub.levelId) push(kind, level.id, [{ x: hub.x, y: hub.y, z: hub.z }, { x: s.x, y: s.y, z: hub.z }, { x: s.x, y: s.y, z }]);
      else push(kind, level.id, [{ x: s.x, y: s.y, z: trunkZ(kind, levels.find((l) => l.id === hub.levelId)) }, { x: s.x, y: s.y, z }]); // стояк
      const t = start < 0 ? null : net.tree(start);
      const seen = new Set();
      here.forEach((u, i) => {
        const n = ends[i];
        if (!t || n < 0 || t.dist[n] === Infinity) {
          push(kind, level.id, [{ x: s.x, y: s.y, z }, { x: s.x, y: u.y, z }, { x: u.x, y: u.y, z }, u]);
          return;
        }
        const a = net.nodes[n];
        // светильник — по потолку от стены; прибор — вниз по стене и к нему
        push(kind, level.id, u.ceiling ? [{ x: a.x, y: a.y, z }, { x: a.x, y: a.y, z: u.z }, u] : [{ x: a.x, y: a.y, z }, { x: a.x, y: a.y, z: u.z }, { x: u.x, y: u.y, z: u.z }]);
        for (let v = n; t.prev[v] >= 0; v = t.prev[v]) {
          const w = t.prev[v];
          const key = v < w ? `${v}-${w}` : `${w}-${v}`;
          if (seen.has(key)) break; // дальше до начала уже проложено
          seen.add(key);
          push(kind, level.id, [{ x: net.nodes[v].x, y: net.nodes[v].y, z }, { x: net.nodes[w].x, y: net.nodes[w].y, z }]);
        }
      });
    }
  };

  const at = (it, k = 0.5) => {
    const c = catalogItem(it.type);
    return { x: it.x, y: it.y, z: base.get(it.levelId) + itemElevation(project, it) + it.h * (c?.ceiling ? 1 : k), levelId: it.levelId, ceiling: !!c?.ceiling };
  };
  const find = (...types) => types.map((t) => items.find((i) => i.type === t)).find(Boolean);
  const hubOf = (layer, name, it, fallback) => {
    if (it) {
      const h = { ...at(it), layer, name: catalogItem(it.type).name };
      hubs.push(h);
      return h;
    }
    const h = fallback && { ...fallback, layer, name, assumed: true };
    if (h) hubs.push(h);
    return h;
  };

  // ── Электрика: от щита ──
  const el = items.filter((i) => catalogItem(i.type)?.layer === 'electric' && i.type !== 'el_panel');
  if (el.length) {
    const hub = hubOf('electric', 'Щит (условно — у входа)', find('el_panel'), entrance(project, base) || at(el[0]));
    lay('cable', hub, el.map((i) => at(i)));
  }

  // ── Вода и канализация ──
  const wet = items.filter((i) => NEEDS[i.type]);
  const real = wet.filter((i) => !['water_point', 'sewer_point', 'floor_drain'].includes(i.type));
  const users = wet.filter((i) => real.includes(i) || i.type === 'floor_drain' || !real.some((r) => r.levelId === i.levelId && Math.hypot(r.x - i.x, r.y - i.y) < FIXTURE_NEAR));
  const need = (k, hub) => users.filter((i) => NEEDS[i.type].includes(k) && i !== hub).map((i) => ({ ...at(i), z: base.get(i.levelId) + (k === 's' ? 0.12 : Math.min(0.5, Math.max(0.3, itemElevation(project, i) + i.h * 0.5))) }));
  const heater = find('water_heater', 'boiler');
  if (users.length) {
    const src = hubOf('plumbing', 'Ввод воды (условно)', heater, need('c')[0] || need('s')[0]);
    lay('cold', src, need('c', heater));
    lay('hot', src, need('h', heater));
    const wc = find('toilet') || users.find((i) => NEEDS[i.type].includes('s'));
    if (wc) lay('sewer', { ...at(wc), z: base.get(wc.levelId) + 0.12 }, need('s', wc));
  }

  // ── Отопление: подача и обратка от котла, тёплый пол ──
  const rads = items.filter((i) => HEATERS.has(i.type));
  const warm = project.rooms.filter((r) => r.heatedFloor && base.has(r.levelId));
  if (rads.length || warm.length) {
    const first = rads.length ? at(rads[0]) : { ...center(warm[0].points), z: base.get(warm[0].levelId) + 0.1, levelId: warm[0].levelId };
    const hub = hubOf('heating', 'Котёл (условно)', find('boiler'), heater ? at(heater) : first);
    const ends = [...rads.map((i) => at(i, 0.2)), ...warm.map((r) => ({ ...nearestCorner(r.points, hub), z: base.get(r.levelId) + 0.05, levelId: r.levelId }))];
    lay('supply', hub, ends);
    lay('return', hub, ends.map((e) => ({ ...e, z: e.z - 0.04 })));
    for (const r of warm) for (const pts of serpentine(r.points)) push('floor', r.levelId, pts.map((p) => ({ ...p, z: base.get(r.levelId) + ROUTES.floor.z })));
  }
  return { lines, totals, hubs };
}

const center = (pts) => ({ x: pts.reduce((s, p) => s + p.x, 0) / pts.length, y: pts.reduce((s, p) => s + p.y, 0) / pts.length });
const nearestCorner = (pts, h) => pts.reduce((b, p) => (Math.hypot(p.x - h.x, p.y - h.y) < Math.hypot(b.x - h.x, b.y - h.y) ? p : b));

/** Место щита, когда его нет в проекте: у наружной двери первого этажа. */
function entrance(project, base) {
  const g = groundLevel(project);
  for (const o of project.openings) {
    if (o.kind !== 'door') continue;
    const w = project.walls.find((x) => x.id === o.wallId);
    if (!w || w.levelId !== g.id || w.kind !== 'exterior') continue;
    const L = Math.hypot(w.x2 - w.x1, w.y2 - w.y1) || 1;
    const t = Math.min(L, o.t + o.width / 2 + 0.4) / L;
    return { x: w.x1 + (w.x2 - w.x1) * t, y: w.y1 + (w.y2 - w.y1) * t, z: base.get(g.id) + 1.6, levelId: g.id };
  }
  return null;
}

/** Змейка тёплого пола: шаг 25 см, отступ от осей стен 25 см. */
export function serpentine(poly, step = 0.25, pad = 0.25) {
  const bb = bboxOf(poly);
  const out = [];
  let cur = null;
  let flip = false;
  for (let y = bb.minY + pad; y <= bb.maxY - pad + 1e-6; y += step) {
    const xs = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      if (a.y > y !== b.y > y) xs.push(a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x));
    }
    xs.sort((a, b) => a - b);
    // самый длинный отрезок строки: в Г-образной комнате змейка идёт по широкой части
    let best = null;
    for (let i = 0; i + 1 < xs.length; i += 2) if (!best || xs[i + 1] - xs[i] > best[1] - best[0]) best = [xs[i], xs[i + 1]];
    if (!best || best[1] - best[0] < pad * 2 + 0.3) {
      cur = null;
      continue;
    }
    const row = [{ x: best[0] + pad, y }, { x: best[1] - pad, y }];
    if (flip) row.reverse();
    flip = !flip;
    if (!cur) out.push((cur = []));
    cur.push(...row);
  }
  return out;
}
