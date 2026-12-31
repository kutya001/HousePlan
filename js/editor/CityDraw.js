/**
 * Рисование своего на карте города: дороги, участки и кварталы по точкам, здания и готовые дома,
 * перенос, поворот и правка узлов выбранного. Нажатие ставит точку, движение с нажатием двигает карту —
 * поэтому рисовать удобно и пальцем. Правки уходят в план города (CityDoc.changePlan).
 */
import { bboxOf, isSimplePolygon, projectOnSegment, rectCorners, toLocal } from '../core/geometry.js';
import { overpassShape } from '../geometry/cityBridges.js';
import { clashText, tunnelShape } from '../geometry/cityTunnels.js';
import { StreetPath } from '../geometry/streetSpace.js';
import { uid } from '../core/ids.js';
import { fillQuarter } from '../model/cityFill.js';
import { facingSide, styleEdit } from '../model/cityStyles.js';
import { BUILDING_PRESETS, MAX_POINTS, ROAD_KINDS, findInPlan, pickInPlan, quarterProblem, rebuildQuarter, trimQuarter } from '../model/cityPlan.js';

const SNAP = 12; // точек экрана: ближе — прилипаем
const GRAB = matchMedia('(pointer: coarse)').matches ? 22 : 11; // точек: на таком расстоянии узел берётся
const ALIGN = 90; // м: здание встаёт вдоль дороги, если она не дальше
const INK = '#2456d6';

/** Запись здания по заготовке: стиль раскрывается в форму и элементы. */
function presetRecord(id) {
  const { name, style, ...rec } = BUILDING_PRESETS[id];
  return style ? { ...rec, ...styleEdit(style, { rect: rec, floors: rec.floors }) } : rec;
}

export class CityDraw {
  /**
   * @param on { change() — сменился инструмент или число точек, select(id), warn(text) }
   */
  constructor(map, doc, on) {
    this.map = map;
    this.doc = doc;
    this.on = on;
    this.mode = 'select'; // 'select' | 'road' | 'area' | 'building'
    this.opts = {}; // road: { cls, width, lift — это эстакада, deep — тоннель }; area: { kind, fill, describe(points) — вместо застройки по fill }; building: { kind, floors, w, d, … }
    this.points = [];
    this.cursor = null;
    this._acted = -Infinity; // когда рисование последний раз приняло нажатие
    this.held = null; // что тащим: { what, rec, i, from }
    map.tool = this;
  }

  /** Идёт рисование: двойной клик и Enter — наши. */
  get busy() {
    // рисование кончилось этим же двойным щелчком — он ещё наш
    return this.mode !== 'select' || performance.now() - this._acted < 500;
  }

  use(mode, opts = {}) {
    this.mode = mode;
    this.opts = opts;
    this.points = [];
    this.cursor = null;
    this.map.canvas.style.cursor = mode === 'select' ? '' : 'crosshair';
    this.map.draw();
    this.on.change();
  }

  get ready() {
    return this.points.length >= (this.mode === 'road' ? 2 : 3);
  }

  /** Убрать последнюю точку. @returns была ли она */
  back() {
    if (!this.points.pop()) return false;
    this.map.draw();
    this.on.change();
    return true;
  }

  _screen(p) {
    const { cam, w, h } = this.map;
    return { x: (p.x - cam.x) * cam.k + w / 2, y: (p.y - cam.y) * cam.k + h / 2 };
  }

  /** Точка на карте с прилипанием к дорогам и углам участков. skip — id того, что тащим. */
  _snap(s, skip = null) {
    const p = this.map.world(s.x, s.y);
    const reach = SNAP / this.map.cam.k;
    let best = { d: reach, p };
    const corner = (q) => {
      const d = Math.hypot(q.x - p.x, q.y - p.y);
      if (d < best.d) best = { d, p: { x: q.x, y: q.y }, hit: true };
    };
    const road = this.mode === 'road' || findInPlan(this.doc.plan, skip)?.type === 'roads';
    if (this.points.length) corner(this.points[0]);
    for (const a of this.doc.plan.areas) if (a.id !== skip && !a.q) a.points.forEach(corner);
    const lines = road ? this._roads(p, reach).filter((r) => r.id !== skip) : [];
    for (const r of lines) r.points.forEach(corner);
    // угол важнее середины отрезка
    if (!best.hit) {
      for (const r of lines) {
        for (let i = 1; i < r.points.length; i++) {
          const on = projectOnSegment(p, r.points[i - 1], r.points[i]);
          if (on.dist < best.d) best = { d: on.dist, p: { x: on.point.x, y: on.point.y } };
        }
      }
    }
    return best.p;
  }

  /** Дороги карты и свои рядом с точкой. */
  _roads(p, reach) {
    const out = [];
    for (const t of this.doc.tiles.values()) {
      if (p.x < t.x - reach || p.y < t.y - reach || p.x > t.x + t.size + reach || p.y > t.y + t.size + reach) continue;
      for (const r of t.roads) {
        const b = bboxOf(r.points);
        if (p.x > b.minX - reach && p.x < b.maxX + reach && p.y > b.minY - reach && p.y < b.maxY + reach) out.push(r);
      }
    }
    return out;
  }

  /** Поворот здания: вдоль ближайшей дороги. */
  _along(p) {
    let best = { d: ALIGN, a: 0 };
    for (const r of this._roads(p, ALIGN)) {
      if (['footway', 'path', 'steps', 'cycleway'].includes(r.cls)) continue;
      for (let i = 1; i < r.points.length; i++) {
        const [a, b] = [r.points[i - 1], r.points[i]];
        const d = projectOnSegment(p, a, b).dist;
        if (d < best.d) best = { d, a: (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI };
      }
    }
    return Math.round(best.a * 10) / 10;
  }

  /** Какой стороной здание с фасадом смотрит на ближайшую дорогу. */
  _facing(p, a) {
    let best = { d: ALIGN, side: 1 };
    for (const r of this._roads(p, ALIGN)) {
      for (let i = 1; i < r.points.length; i++) {
        const q = projectOnSegment(p, r.points[i - 1], r.points[i]);
        if (q.dist < best.d && q.dist > 0.5) best = { d: q.dist, side: facingSide((Math.atan2(q.point.y - p.y, q.point.x - p.x) * 180) / Math.PI, a) };
      }
    }
    return best.side;
  }

  hover(s) {
    if (this.mode === 'select') return;
    this.cursor = this.mode === 'building' ? this.map.world(s.x, s.y) : this._snap(s);
    this.map.draw();
  }

  /** Нажатие без движения. @returns true — нажатие обработано */
  tap(s) {
    if (this.mode === 'select') {
      const id = this.map.pick(s.x, s.y) || pickInPlan(this.doc.plan, this.map.world(s.x, s.y), 6 / this.map.cam.k);
      this.on.select(id);
      return true;
    }
    this._acted = performance.now();
    if (this.mode === 'building') {
      this._build(this.map.world(s.x, s.y));
      return true;
    }
    const p = this._snap(s);
    const first = this.points[0];
    const last = this.points.at(-1);
    // нажали на первую точку участка или ещё раз на последнюю — готово
    if (this.ready && ((this.mode === 'area' && Math.hypot(p.x - first.x, p.y - first.y) < 0.1) || Math.hypot(p.x - last.x, p.y - last.y) < 4 / this.map.cam.k)) {
      this.finish();
      return true;
    }
    if (!last || Math.hypot(p.x - last.x, p.y - last.y) > 0.5) {
      if (this.points.length >= MAX_POINTS) this.on.warn(`Больше ${MAX_POINTS} точек не бывает: нажмите «Готово»`);
      else this.points.push(p);
    }
    this.cursor = null;
    this.on.change();
    return true;
  }

  /** Дорога или участок готовы. */
  finish() {
    if (!this.ready) return;
    const { points, mode, opts } = this;
    const rec = { id: uid(mode), points };
    if (mode === 'road') {
      Object.assign(rec, { cls: opts.cls, width: opts.width || ROAD_KINDS[opts.cls].width, name: '' });
      if (opts.lift) {
        if (overpassShape(new StreetPath(points).L, opts.lift, opts.cls).height < 1) return this.on.warn('Эстакаде негде подняться: протяните её дальше');
        rec.lift = opts.lift;
      }
      if (opts.deep) {
        if (tunnelShape(new StreetPath(points).L, opts.deep, opts.cls).depth < 1) return this.on.warn('Тоннелю негде опуститься: протяните его дальше');
        rec.deep = opts.deep;
        const clash = this.doc.tunnelClash(rec);
        if (clash) return this.on.warn(clashText(clash));
      }
    } else {
      if (!isSimplePolygon(points)) return this.on.warn('Граница пересекает сама себя: уберите лишнюю точку');
      const problem = opts.kind === 'quarter' && quarterProblem(points);
      if (problem) return this.on.warn(problem);
      if (opts.describe) {
        // застройку опишут словами: квартал появится вместе с ней
        this.use('select');
        return opts.describe(points);
      }
      Object.assign(rec, { kind: opts.kind });
      if (opts.kind === 'quarter') rec.fill = { ...opts.fill, seed: Math.floor(Math.random() * 1e6) };
    }
    this.use('select');
    this.doc.changePlan((p) => {
      p[mode === 'road' ? 'roads' : 'areas'].push(rec);
      if (rec.fill) rebuildQuarter(p, rec.id, fillQuarter);
    });
    if (this.doc.own(rec.id)) this.on.select(rec.id);
  }

  /** Поставить здание серединой в точку. opts.prepare() → ссылка на дом: его сохраняем только теперь. */
  async _build(p) {
    if (!this.doc.covers(p) || !this.map.detailed) return this.on.warn('Здесь ставить нельзя: приблизьте карту или выберите место внутри города');
    const { prepare, preset, ...opts } = this.opts;
    const rec = { ...opts, ...(preset && presetRecord(preset)), id: uid('own'), x: p.x, y: p.y, a: this._along(p) };
    if (rec.parts) rec.front = this._facing(p, rec.a);
    this.use('select');
    try {
      if (prepare) rec.house = await prepare();
    } catch (err) {
      return this.on.warn(`Дом не встал: ${err.message}`);
    }
    this.doc.changePlan((plan) => plan.buildings.push(rec));
    if (this.doc.own(rec.id)) this.on.select(rec.id);
  }

  _selected() {
    return this.map.selected && this.mode === 'select' ? this.doc.own(this.map.selected) : null;
  }

  /** Где у здания ручка поворота, в метрах города. */
  _knob(r) {
    const a = ((r.a - 90) * Math.PI) / 180;
    const L = r.d / 2 + 26 / this.map.cam.k;
    return { x: r.x + Math.cos(a) * L, y: r.y + Math.sin(a) * L };
  }

  /** Нажали: взялись ли за выбранное — узел, ручку поворота или само здание. */
  down(s) {
    const own = this._selected();
    if (!own) return false;
    const near = (p) => {
      const q = this._screen(p);
      return Math.hypot(q.x - s.x, q.y - s.y) < GRAB;
    };
    const { rec, type } = own;
    if (type === 'buildings') {
      const p = this.map.world(s.x, s.y);
      const at = toLocal(p, rec.x, rec.y, rec.a);
      if (near(this._knob(rec))) this.held = { what: 'turn', type, rec: { ...rec } };
      else if (Math.abs(at.x) < rec.w / 2 && Math.abs(at.y) < rec.d / 2) this.held = { what: 'move', type, rec: { ...rec }, dx: rec.x - p.x, dy: rec.y - p.y };
    } else {
      if (rec.q) return false; // построенное кварталом меняется вместе с ним
      const i = rec.points.findIndex(near);
      if (i >= 0) this.held = { what: 'node', type, i, rec: structuredClone(rec) };
    }
    if (this.held) this.held.start = s;
    return !!this.held;
  }

  drag(s) {
    const { held } = this;
    if (!held) return;
    // дрогнувший палец — ещё не перенос
    if (!held.moved && Math.hypot(s.x - held.start.x, s.y - held.start.y) < 4) return;
    held.moved = true;
    const p = this.map.world(s.x, s.y);
    if (held.what === 'move') Object.assign(held.rec, { x: p.x + held.dx, y: p.y + held.dy });
    else if (held.what === 'turn') {
      const a = (Math.atan2(p.y - held.rec.y, p.x - held.rec.x) * 180) / Math.PI + 90;
      const road = this._along(held.rec);
      const off = ((((a - road) % 90) + 135) % 90) - 45;
      held.rec.a = Math.abs(off) < 4 ? a - off : Math.round(a); // прилипает к дороге и поперёк неё
    } else held.rec.points[held.i] = this._snap(s, held.rec.id);
    this.map.draw();
  }

  drop() {
    const { held } = this;
    this.held = null;
    if (!held) return;
    if (!held.moved) {
      this.tap(held.start);
      return;
    }
    const { rec, type } = held;
    if (type === 'areas' && !isSimplePolygon(rec.points)) this.on.warn('Так граница пересечёт сама себя');
    else if (rec.kind === 'quarter' && quarterProblem(rec.points)) this.on.warn(quarterProblem(rec.points));
    else if (type === 'buildings' && !this.doc.covers(rec)) this.on.warn('Это уже за краем карты');
    else {
      this.doc.changePlan((p) => {
        // что сдвинули рукой, живёт само: перестройка квартала его не тронет
        const { q, ...own } = rec;
        p[type][p[type].findIndex((r) => r.id === rec.id)] = type === 'buildings' ? own : { ...own, ...(q && { q }) };
        if (rec.fill) rebuildQuarter(p, rec.id, fillQuarter);
        else if (rec.kind === 'quarter') trimQuarter(p, rec);
      });
    }
    this.map.draw();
  }

  cancelDrag() {
    this.held = null;
    this.map.draw();
  }

  /** Поверх карты: рисуемое, выбранное и его ручки. Холст — в точках экрана. */
  paint(ctx) {
    const { k } = this.map.cam;
    const line = (points, close) => {
      ctx.beginPath();
      points.map((p) => this._screen(p)).forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      if (close) ctx.closePath();
    };
    const dot = (p, fill = '#ffffff', r = 5.5) => {
      const q = this._screen(p);
      ctx.beginPath();
      ctx.arc(q.x, q.y, r, 0, Math.PI * 2);
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = INK;
      ctx.stroke();
    };
    const ribbon = (points, width) => {
      line(points);
      ctx.lineCap = ctx.lineJoin = 'round';
      ctx.lineWidth = Math.max(2, width * k);
      ctx.strokeStyle = 'rgba(36,86,214,0.35)';
      ctx.stroke();
      ctx.lineWidth = 2;
      ctx.strokeStyle = INK;
      ctx.stroke();
    };
    const zone = (points) => {
      line(points, true);
      ctx.fillStyle = 'rgba(36,86,214,0.16)';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = INK;
      ctx.stroke();
    };
    ctx.save();
    const own = this._selected();
    if (own) {
      const rec = this.held?.rec || own.rec;
      if (own.type === 'roads') ribbon(rec.points, rec.width);
      else if (own.type === 'areas') zone(rec.points);
      else {
        zone(rectCorners(rec.x, rec.y, rec.w, rec.d, rec.a));
        const knob = this._knob(rec);
        line([rec, knob]);
        ctx.stroke();
        dot(knob, INK, 7);
      }
      if (rec.points && !rec.q) for (const p of rec.points) dot(p);
    }
    if (this.mode === 'building' && this.cursor) {
      const o = this.opts.preset ? BUILDING_PRESETS[this.opts.preset] : this.opts;
      zone(rectCorners(this.cursor.x, this.cursor.y, o.w, o.d, this._along(this.cursor)));
    } else if (this.points.length) {
      const all = this.cursor ? [...this.points, this.cursor] : this.points;
      if (this.mode === 'road') ribbon(all, this.opts.width || ROAD_KINDS[this.opts.cls].width);
      else if (all.length > 2) zone(all);
      else ribbon(all, 0);
      this.points.forEach((p, i) => dot(p, i ? '#ffffff' : '#9db8ff', i ? 5.5 : 7.5));
    } else if (this.mode !== 'select' && this.cursor) dot(this.cursor);
    ctx.restore();
  }
}
