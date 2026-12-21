/**
 * Рельеф участка: высота земли по отметкам («Отметка высоты» на участке).
 * Отметка — точка с высотой ground (м) относительно земли у дома: +0,8 — бугор, −0,5 — низина.
 * Между отметками высота сглаженно интерполируется (обратные расстояния), у дома земля
 * ровная: пятно дома, отмостка и приямки стоят на нуле, дальше идёт откос шириной SLOPE_W.
 * Без отметок рельефа нет — участок плоский, как раньше.
 */
import { SITE_LEVEL, groundLevel } from '../model/project.js';
import { catalogItem } from '../model/catalog.js';
import { levelFootprints } from './roomDetect.js';
import { excavationOutlines } from './excavation.js';
import { foundationOf } from '../model/foundation.js';
import { distToPolygonEdges, pointInPolygon, bboxOf } from '../core/geometry.js';

/** Ширина откоса от ровной площадки у дома до заданного рельефа (м). */
export const SLOPE_W = 2.5;
/** Ровная площадка у дома шире отмостки на столько (м). */
export const PAD_EXTRA = 0.4;

export const isHeightMark = (it) => !!catalogItem(it.type)?.heightMark;

export function heightMarks(project) {
  return project.items.filter((it) => it.levelId === SITE_LEVEL && isHeightMark(it));
}

const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

/**
 * Рельеф проекта или null (участок ровный).
 * @returns {{ at(x, y): number, marks, min, max, pad } | null}
 */
export function terrainOf(project) {
  const marks = heightMarks(project).map((m) => ({ x: m.x, y: m.y, h: +m.ground || 0 }));
  if (!marks.some((m) => Math.abs(m.h) >= 0.005)) return null;

  // ровная площадка: пятно дома (нижний и первый этажи) и ямы входов в подвал
  const flats = [];
  const ground = groundLevel(project);
  for (const lvl of new Set([project.levels[0], ground])) {
    if (lvl) flats.push(...levelFootprints(project.walls.filter((w) => w.levelId === lvl.id)));
  }
  flats.push(...excavationOutlines(project));
  const pad = (foundationOf(project).blind || 0) + PAD_EXTRA;
  const boxes = flats.map((f) => bboxOf(f));

  function flatDist(x, y) {
    const p = { x, y };
    let best = Infinity;
    for (let i = 0; i < flats.length; i++) {
      const b = boxes[i];
      // быстрый отсев: дальше площадки с откосом — не считаем
      const dx = Math.max(b.minX - x, 0, x - b.maxX);
      const dy = Math.max(b.minY - y, 0, y - b.maxY);
      if (Math.hypot(dx, dy) >= Math.min(best, pad + SLOPE_W)) continue;
      if (pointInPolygon(p, flats[i])) return 0;
      best = Math.min(best, distToPolygonEdges(p, flats[i]));
    }
    return best;
  }

  function raw(x, y) {
    let sw = 0;
    let sh = 0;
    for (const m of marks) {
      const d2 = (x - m.x) ** 2 + (y - m.y) ** 2;
      if (d2 < 1e-6) return m.h;
      const w = 1 / (d2 * d2 + 0.05); // p = 4: плато у отметок, мягкие склоны между ними
      sw += w;
      sh += w * m.h;
    }
    return sh / sw;
  }

  const at = (x, y) => {
    if (!flats.length) return raw(x, y);
    const d = flatDist(x, y);
    if (d <= pad) return 0;
    return raw(x, y) * smooth((d - pad) / SLOPE_W);
  };
  const hs = marks.map((m) => m.h);
  return { at, marks, min: Math.min(0, ...hs), max: Math.max(0, ...hs), pad };
}

/**
 * Горизонтали для плана: отрезки линий равной высоты внутри границы участка.
 * @returns {{ step, lines: Array<{ h, a:{x,y}, b:{x,y} }> }}
 */
export function contourLines(project, terrain = terrainOf(project), cell = 0.5) {
  const out = { step: 0, lines: [] };
  if (!terrain) return out;
  const range = terrain.max - terrain.min;
  const step = range <= 1.5 ? 0.25 : range <= 4 ? 0.5 : 1;
  out.step = step;
  const poly = project.site.boundary;
  const bb = bboxOf(poly);
  const nx = Math.max(2, Math.ceil(bb.w / cell));
  const ny = Math.max(2, Math.ceil(bb.h / cell));
  const sx = bb.w / nx;
  const sy = bb.h / ny;
  const H = [];
  for (let j = 0; j <= ny; j++) {
    const row = [];
    for (let i = 0; i <= nx; i++) row.push(terrain.at(bb.minX + i * sx, bb.minY + j * sy));
    H.push(row);
  }
  const lo = Math.ceil((terrain.min + 1e-6) / step) * step;
  for (let level = lo; level <= terrain.max + 1e-9; level += step) {
    if (Math.abs(level) < 1e-9) continue; // нулевая линия — край ровной площадки у дома
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const x0 = bb.minX + i * sx;
        const y0 = bb.minY + j * sy;
        // углы клетки по кругу и точки пересечения уровня на её рёбрах
        const c = [
          [x0, y0, H[j][i]],
          [x0 + sx, y0, H[j][i + 1]],
          [x0 + sx, y0 + sy, H[j + 1][i + 1]],
          [x0, y0 + sy, H[j + 1][i]],
        ];
        const pts = [];
        for (let k = 0; k < 4; k++) {
          const [ax, ay, ah] = c[k];
          const [bx, by, bh] = c[(k + 1) % 4];
          if ((ah < level) !== (bh < level)) {
            const t = (level - ah) / (bh - ah);
            pts.push({ x: ax + (bx - ax) * t, y: ay + (by - ay) * t });
          }
        }
        for (let k = 0; k + 1 < pts.length; k += 2) {
          const a = pts[k];
          const b = pts[k + 1];
          if (pointInPolygon({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, poly)) out.lines.push({ h: +level.toFixed(3), a, b });
        }
      }
    }
  }
  return out;
}
