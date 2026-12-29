/**
 * Подиум — часть комнаты с поднятым полом: сцена, зона отдыха, уровень в офисе или лобби.
 * Предмет каталога podium: h — отметка верха, спереди (+Y) — ступени или пандус.
 * Мебель, поставленная на подиум, сама встаёт на его высоту (itemElevation в model/layers.js).
 */
import { pointInRotRect, toWorld } from '../core/geometry.js';

export const PODIUM_EDGES = { steps: 'Ступени', ramp: 'Пандус', none: 'Без ступеней' };
export const podiumEdge = (it) => (Object.hasOwn(PODIUM_EDGES, it.edge) ? it.edge : 'steps');
export const isPodium = (it) => it?.type === 'podium';

/** Подъём ступени не выше, проступь, м; уклон пандуса — 1:8. */
const RISER = 0.17;
const TREAD = 0.3;
const RAMP = 8;

/**
 * Части подиума в его осях: настил, ступени и пандус.
 * @returns {{ deck: [y0, y1], steps: Array<{ y0, y1, top }>, ramp: [y0, y1]|null }} y — поперёк ступеней, к зрителю растёт
 */
export function podiumParts({ d, h, edge }) {
  const back = -d / 2;
  const front = d / 2;
  const kind = podiumEdge({ edge });
  // подъезд занимает не больше 70 % глубины: настил остаётся всегда
  if (kind === 'ramp') {
    const y = front - Math.min(h * RAMP, d * 0.7);
    return { deck: [back, y], steps: [], ramp: [y, front] };
  }
  const n = kind === 'steps' ? Math.min(Math.ceil(h / RISER - 0.01) - 1, Math.floor((d * 0.7) / TREAD)) : 0;
  const deck = [back, front - n * TREAD];
  const steps = Array.from({ length: Math.max(0, n) }, (_, i) => ({ y0: deck[1] + i * TREAD, y1: deck[1] + (i + 1) * TREAD, top: (h * (n - i)) / (n + 1) }));
  return { deck, steps, ramp: null };
}

/** Тела для физики: { poly, y0, y1, tilt? } — высоты от низа подиума. */
export function podiumSolids(it) {
  const at = (x, y) => toWorld({ x, y }, it.x, it.y, it.rotation || 0);
  const band = (y0, y1) => [at(-it.w / 2, y0), at(it.w / 2, y0), at(it.w / 2, y1), at(-it.w / 2, y1)];
  const { deck, steps, ramp } = podiumParts(it);
  const out = [{ poly: band(...deck), y0: 0, y1: it.h }, ...steps.map((s) => ({ poly: band(s.y0, s.y1), y0: 0, y1: s.top }))];
  if (ramp) {
    // наклон — короткими кусками, как у эскалатора: через край каждого можно перешагнуть
    const L = ramp[1] - ramp[0] || 1;
    const o = at(0, 0);
    const up = at(0, -1);
    const n = Math.max(1, Math.ceil(L / 0.3));
    for (let i = 0; i < n; i++) {
      const [y0, y1] = [ramp[0] + (L * i) / n, ramp[0] + (L * (i + 1)) / n];
      const p = at(0, y0);
      out.push({ poly: band(y0, y1), y0: 0, y1: it.h * (1 - i / n), tilt: { x: p.x, z: p.y, dx: up.x - o.x, dz: up.y - o.y, k: it.h / L } });
    }
  }
  return out;
}

/** Высота подиума под предметом: 0 — стоит на полу. */
export function podiumUnder(project, it) {
  if (isPodium(it)) return 0;
  let h = 0;
  for (const p of project.items) {
    if (!isPodium(p) || p.levelId !== it.levelId || p.h <= h) continue;
    const { deck } = podiumParts(p);
    const c = toWorld({ x: 0, y: (deck[0] + deck[1]) / 2 }, p.x, p.y, p.rotation || 0);
    if (pointInRotRect(it, c.x, c.y, p.w, deck[1] - deck[0], p.rotation || 0)) h = p.h;
  }
  return h;
}
