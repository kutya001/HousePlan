/**
 * Проект дома из здания города: наружные стены по контуру, этажи, окна с тем же шагом, вход и крыша.
 * Планировку карта не знает: внутри — один зал на этаж, перегородки рисует человек, или та же догадка,
 * что и в прогулке по городу: комнаты, магазины и мебель (furnishedProject). Без DOM.
 */
import { insetPolygon, rotate } from '../core/geometry.js';
import { buildingFront, innerView } from '../geometry/cityFacade.js';
import { interiorProject, moveProject } from './cityInterior.js';
import { MAX_REPEAT, createEmptyProject, createLevel, renumberLevels } from './project.js';
import { createOpening, createRoom, createWall } from './factories.js';
import { setAutoRoofs } from './operations.js';

/** Первый этаж и типовой над ним, повторённый до крыши. */
export const MAX_PROJECT_FLOORS = MAX_REPEAT + 1;
const SLAB = 0.3;
const WALL = 0.4;
const FACADE = { brick: 'brick', panel: 'plaster', glass: 'plaster' };

/** @param b — здание с правками (buildingView); @param geo { lat, lon } — для солнца */
export function buildingProject(b, geo = {}) {
  const floors = Math.min(MAX_PROJECT_FLOORS, b.floors);
  const floorH = b.height > 2 ? Math.min(6, Math.max(2.5, b.height / b.floors)) : b.floorH;
  const project = createEmptyProject(b.name || 'Здание из города');
  // стены вдоль осей плана: контур поворачиваем на угол длинной стороны
  const turn = (p) => {
    const q = rotate({ x: p.x - b.rect.x, y: p.y - b.rect.y }, (-b.rect.angle * Math.PI) / 180);
    return { x: Math.round(q.x * 100) / 100, y: Math.round(q.y * 100) / 100 };
  };
  // на карте — наружный контур, в проекте стена задана осью
  const axis = insetPolygon(b.points.map(turn), b.points.map(() => WALL / 2));
  project.facade = FACADE[b.look] || 'plaster';
  project.levels = Array.from({ length: Math.min(2, floors) }, (_, i) => createLevel(i, { height: Math.round((floorH - SLAB) * 100) / 100, slab: SLAB }));
  if (floors > 2) project.levels[1].repeat = floors - 1;
  renumberLevels(project);
  const sizes = axis.map((p, i) => Math.hypot(axis[(i + 1) % axis.length].x - p.x, axis[(i + 1) % axis.length].y - p.y));
  const front = sizes.indexOf(Math.max(...sizes));
  project.levels.forEach((level, f) => {
    axis.forEach((p, i) => {
      const w = createWall(level.id, p, axis[(i + 1) % axis.length], { thickness: WALL, color: b.color });
      project.walls.push(w);
      const L = sizes[i];
      const bays = ['plain', 'canopy'].includes(b.look) || L < 2.6 ? 0 : Math.max(1, Math.round(L / 3.3));
      const step = L / (bays || 1);
      for (let k = 0; k < bays; k++) {
        const door = f === 0 && i === front && k === bays >> 1;
        project.openings.push(
          door
            ? createOpening(w.id, 'door', { t: (k + 0.5) * step, style: 'double', width: Math.min(1.6, step - 0.8), height: 2.1 })
            : createOpening(w.id, 'window', { t: (k + 0.5) * step, width: Math.min(b.look === 'glass' ? 2.4 : 1.5, step - 0.8), height: 1.5, sill: 0.9 }),
        );
      }
    });
    project.rooms.push(createRoom(level.id, axis, { name: f && floors > 2 ? 'Типовой этаж' : `Этаж ${f + 1}` }));
  });
  setAutoRoofs(project, project.levels.at(-1).id, b.look === 'private' && b.floors <= 3 ? { type: 'hip' } : { type: 'flat' });
  return place(project, axis, b, geo);
}

/** Участок вокруг дома и стороны света: дом повёрнут длинной стороной вдоль плана. */
function place(project, axis, b, geo) {
  const x = axis.map((p) => p.x);
  const y = axis.map((p) => p.y);
  const [x0, x1, y0, y1] = [Math.min(...x) - 8, Math.max(...x) + 8, Math.min(...y) - 8, Math.max(...y) + 8];
  project.site.boundary = [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
  project.site.fence.enabled = false;
  Object.assign(project.site, geo, { north: Math.round((360 - b.rect.angle) % 360) });
  return project;
}

/** Здание из города со всем, что внутри: комнаты, магазины, лестницы, лифты и мебель — как в прогулке. */
export function furnishedProject(b, geo = {}, front = buildingFront(b)) {
  const inner = innerView(b, () => 0);
  const { project } = interiorProject(b.floors > MAX_PROJECT_FLOORS ? { ...inner, floors: MAX_PROJECT_FLOORS, height: 0 } : inner, () => 0, front);
  moveProject(project, -b.rect.angle, { x: 0, y: 0 });
  project.name = b.name || 'Здание из города';
  project.foundation = 0.3;
  const top = project.levels.at(-1).id;
  setAutoRoofs(project, top, b.look === 'private' && b.floors <= 3 ? { type: 'hip' } : { type: 'flat' });
  const outer = project.walls.filter((w) => w.levelId === top && w.kind === 'exterior').map((w) => ({ x: w.x1, y: w.y1 }));
  return place(project, outer, b, geo);
}
