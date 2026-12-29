/**
 * «Строитель» B — короткая запись домов в пресетах: стены, комнаты, проёмы и предметы
 * по номеру этажа и координатам.
 */
import { createEmptyProject, rectPoints, SITE_LEVEL } from './project.js';
import { createWall, createRoom, createItem, createStair, createRoof, createVoid, createZone } from './factories.js';
import { ensureLevel, addOpeningAt } from './operations.js';

/** Прямоугольник по двум углам. */
export const R = (x0, y0, x1, y1) => [
  { x: x0, y: y0 },
  { x: x1, y: y0 },
  { x: x1, y: y1 },
  { x: x0, y: y1 },
];

/** Помощник для компактного описания домов. */
export class B {
  constructor(name, opts = {}) {
    this.p = createEmptyProject(name);
    if (opts.foundation != null) this.p.foundation = opts.foundation;
    if (opts.height) this.p.levels[0].height = opts.height;
  }
  lv(i) {
    return ensureLevel(this.p, i).id;
  }
  loop(i, pts, opts = {}) {
    const out = [];
    for (let k = 0; k < pts.length; k++) {
      const w = createWall(this.lv(i), pts[k], pts[(k + 1) % pts.length], { kind: 'exterior', ...opts });
      this.p.walls.push(w);
      out.push(w);
    }
    return out;
  }
  wall(i, x1, y1, x2, y2, opts = {}) {
    const w = createWall(this.lv(i), { x: x1, y: y1 }, { x: x2, y: y2 }, { kind: 'interior', ...opts });
    this.p.walls.push(w);
    return w;
  }
  room(i, name, pts, floor = 'laminate') {
    this.p.rooms.push(createRoom(this.lv(i), pts, { name, floor }));
  }
  door(wall, x, y, opts = {}) {
    return addOpeningAt(this.p, wall, { x, y }, 'door', opts);
  }
  arch(wall, x, y, opts = {}) {
    return addOpeningAt(this.p, wall, { x, y }, 'arch', opts);
  }
  win(wall, x, y, opts = {}) {
    return addOpeningAt(this.p, wall, { x, y }, 'window', opts);
  }
  item(i, type, x, y, rotation = 0, opts = {}) {
    // предмет этажа — даже «садовый» (скамья в бане, машина в гараже) стоит на полу этажа
    this.p.items.push(createItem(this.lv(i), type, x, y, { rotation, onLevel: true, ...opts }));
  }
  out(type, x, y, rotation = 0, opts = {}) {
    this.p.items.push(createItem(SITE_LEVEL, type, x, y, { rotation, ...opts }));
  }
  stair(i, shape, x, y, rotation = 0, opts = {}) {
    this.p.stairs.push(createStair(this.lv(i), x, y, { shape, rotation, ...opts }));
  }
  roof(i, type, x, y, w, d, rotation = 0, opts = {}) {
    this.p.roofs.push(createRoof(this.lv(i), x, y, w, d, { type, rotation, ...opts }));
  }
  /** Проём в полу этажа i. */
  void(i, pts, opts = {}) {
    this.p.voids.push(createVoid(this.lv(i), pts, opts));
  }
  zone(material, pts) {
    this.p.zones.push(createZone(pts, material));
  }
  site(w, d, cx = 0, cy = 0) {
    this.p.site.boundary = rectPoints(cx - w / 2, cy - d / 2, w, d);
  }
}
