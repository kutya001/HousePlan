/**
 * Выбор и редактирование: клик — выделить, Shift — добавить, рамка — несколько,
 * перетаскивание — переместить, ручки — концы стен, поворот, размер, вершины.
 */
import { snapToFence } from '../../geometry/fence.js';
import { isFenceGate } from '../../model/fence.js';
import { Tool } from './Tool.js';
import { THEME } from '../render/theme.js';
import { computeHandles, hitHandle, bodyCloser, entityOutline, HANDLE_TOL } from '../handles.js';
import { entitiesInRect } from '../hitTest.js';
import { drawSnapIndicator } from '../Snapper.js';
import { collectMoveRefs, collectPointRefs } from '../../model/operations.js';
import { getEntity } from '../../model/project.js';
import { snapToWall, itemSnapsToWall, findWallForOpening } from '../placement.js';
import { alignRect, drawAlign, snapWallOffset, drawWallOffset, drawOpeningSnap } from '../smartSnap.js';
import { add, sub, mul, dot, dist, snapValue, toWorld, toLocal, DEG, normalizeDeg, mid, bboxOf, pointInPolygon, distToPolygonEdges } from '../../core/geometry.js';
import { fmtLen, fmtAngle } from '../../core/format.js';
import { drawOpening, openingFrame } from '../render/drawOpenings.js';
import { TAP_SLOP } from '../touch.js';
import { fitBelt, isEscalator, isMovingWalk } from '../../geometry/escalator.js';

const DRAG_START_PX = 4;
/** Палец рядом с уже выделенным предметом тянет его, даже если попал чуть мимо, px. */
const OWN_TOL_PX = 16;

export class SelectTool extends Tool {
  constructor(editor) {
    super(editor);
    this.id = 'select';
    this.name = 'Выбор';
    this.hint = 'Клик — выделить, Shift — добавить к выделению, рамка — выделить несколько. Тяните объект, чтобы переместить. Колесо — масштаб, правая кнопка — сдвиг плана.';
    this.mode = null;
  }

  cancel() {
    if (this.mode && !['marquee', 'pending', 'pan'].includes(this.mode)) this.store.cancelGesture();
    this.mode = null;
    this.snap = null;
    this.marquee = null;
    this.info = null;
    this.align = null;
    this.wallSnap = null;
    this.openingSnap = null;
    this.handlePt = null;
    this.render();
  }

  /** Лупа — когда палец тянет объект или ручку; сдвиг плана и рамка обходятся без неё. */
  get precise() {
    return ['move', 'opening', 'handle'].includes(this.mode);
  }

  get aim() {
    if (this.mode === 'opening') {
      const o = getEntity(this.project, 'opening', this.opening.id);
      const g = o && this.editor.geomsFor(this.levelId).get(o.wallId);
      return g ? openingFrame(g, o).center : null;
    }
    if (this.mode === 'handle') return this.snap?.point || this.handlePt;
    return null;
  }

  get shortHint() {
    return this.marqueeArmed ? 'Проведите пальцем — выделю всё в рамке' : 'Нажмите на объект, чтобы выбрать. Долгое нажатие — меню действий.';
  }

  pointerDown(e) {
    const handles = computeHandles(this.editor);
    let h = hitHandle(handles, e.world, this.px(e.touch ? HANDLE_TOL.touch : HANDLE_TOL.mouse), { touch: e.touch });
    if (h && e.touch && bodyCloser(entityOutline(this.editor, h.ref), h, e.world)) h = null;
    this.start = e.world;
    this.startScreen = e.screen;
    this.startClient = e.client;
    this.lastClient = e.client;
    if (h) {
      this._beginHandle(h, e);
      return;
    }
    const hit = this.marqueeArmed ? null : this.editor.hitTest(e.world, { tolPx: e.touch ? 14 : 6, touch: e.touch });
    // пальцем объект двигается, только если уже выделен: касание — выделить, затем тянуть.
    // Так случайный сдвиг плана не портит стены.
    if (e.touch && !this.marqueeArmed) {
      this.tapHit = hit;
      this.pendingHit = this._ownHit(e.world);
      this.mode = this.pendingHit ? 'pending' : 'pan'; // палец мимо выделенного двигает план
      this.panMoved = false;
      return;
    }
    if (hit) {
      if (e.shift) {
        this.state.select(hit, true);
        this.mode = null;
        return;
      }
      if (!this.state.isSelected(hit.kind, hit.id)) this.state.select(hit);
      this.pendingHit = hit;
      this.mode = 'pending';
      return;
    }
    if (!e.shift && !this.marqueeArmed) this.state.clearSelection();
    this.mode = 'marquee';
    this.marqueeAdd = e.shift || this.marqueeArmed;
    this.marquee = { a: e.world, b: e.world };
  }

  /**
   * Выделенный объект, который потянет палец: под ним или совсем рядом (у мелкой мебели и перегородок).
   * Пол комнаты и большая площадка пальцем не едут: они занимают пол-экрана, и сдвиг плана портил бы проект.
   */
  _ownHit(p) {
    const vp = this.editor.viewport;
    return (
      this.state.selection.find((s) => {
        const poly = entityOutline(this.editor, s);
        if (!poly || s.kind === 'room' || s.kind === 'site') return false;
        const near = distToPolygonEdges(p, poly) < this.px(OWN_TOL_PX);
        if (s.kind === 'roof') return near;
        const b = bboxOf(poly);
        if ((s.kind === 'zone' || s.kind === 'void') && (b.w > vp.px(vp.width) / 2 || b.h > vp.px(vp.height) / 2)) return false;
        return near || pointInPolygon(p, poly);
      }) || null
    );
  }

  pointerMove(e) {
    if (!this.mode) {
      if (!e.touch) this._hover(e);
      return;
    }
    if (this.mode === 'pan') {
      // дрожание пальца — ещё касание: объект выберется, план не поползёт
      if (!this.panMoved) {
        this.panMoved = dist(e.client, this.startClient) > TAP_SLOP;
        this.lastClient = e.client;
        return;
      }
      const dx = e.client.x - this.lastClient.x;
      const dy = e.client.y - this.lastClient.y;
      this.lastClient = e.client;
      this.editor.panBy(dx, dy);
      return;
    }
    if (this.mode === 'pending') {
      if (dist(e.screen, this.startScreen) < (e.touch ? TAP_SLOP : DRAG_START_PX)) return;
      this._beginMove(e);
    }
    if (this.mode === 'handle') {
      if (e.touch && !this.handleMoved && dist(e.screen, this.startScreen) < TAP_SLOP) return;
      this.handleMoved = true;
      this._dragHandle({ ...e, world: add(e.world, this.grab) });
    } else if (this.mode === 'move') this._move(e);
    else if (this.mode === 'opening') this._moveOpening(e);
    else if (this.mode === 'marquee') {
      this.marquee.b = e.world;
      this.render();
    }
  }

  pointerUp(e) {
    if (this.mode === 'pan') {
      if (!this.panMoved) this.state.select(this.tapHit || null);
      this.tapHit = null;
    } else if (this.mode === 'pending' && e.touch && this.tapHit && !this.state.isSelected(this.tapHit.kind, this.tapHit.id)) {
      // палец не поехал: выбираем то, что точно под ним, а не выделенное по соседству
      this.state.select(this.tapHit);
    } else if (this.mode === 'pending') {
      // простой клик по уже выделенному среди нескольких — оставить только его
      if (this.state.selection.length > 1 && this.pendingHit) this.state.select((e.touch && this.tapHit) || this.pendingHit);
    } else if (this.mode === 'marquee') {
      const { a, b } = this.marquee;
      if (dist(a, b) > this.px(3)) {
        const rect = { minX: Math.min(a.x, b.x), minY: Math.min(a.y, b.y), maxX: Math.max(a.x, b.x), maxY: Math.max(a.y, b.y) };
        const found = entitiesInRect(this.editor, rect);
        if (this.marqueeAdd) {
          const keys = new Set(this.state.selection.map((s) => `${s.kind}:${s.id}`));
          this.state.setSelection([...this.state.selection, ...found.filter((f) => !keys.has(`${f.kind}:${f.id}`))]);
        } else this.state.setSelection(found);
        if (this.marqueeArmed && found.length) this.toast(`Выделено: ${this.state.selection.length}`);
      }
      this.marquee = null;
      if (this.marqueeArmed) {
        this.marqueeArmed = false;
        this.app.bus.emit('hint:show', { text: '' });
      }
    } else if (this.mode) {
      const changed = this.store.endGesture();
      if (e.touch && changed) this.app.bus.emit('hint:show', { text: 'Не туда? Коснитесь плана двумя пальцами — отменю', once: 'undo2' });
      if (e.touch && this.mode === 'handle' && !this.handleMoved) {
        // короткое касание у ручки: возможно, хотели выбрать соседний объект
        const hit = this.editor.hitTest(e.world, { tolPx: 0, touch: true });
        if (hit && !['room', 'zone', 'void', 'site'].includes(hit.kind)) this.state.select(hit);
      }
    }
    this.mode = null;
    this.handlePt = null;
    this.snap = null;
    this.info = null;
    this.align = null;
    this.wallSnap = null;
    this.openingSnap = null;
    if (!e.touch) this._hover(e);
    this.render();
  }

  /** Правый клик или долгое нажатие — меню действий для объекта под курсором. */
  contextClick(e) {
    if (this.mode && this.mode !== 'pan') this.cancel();
    this.mode = null;
    const hit = this.editor.hitTest(e.world, { tolPx: e.touch ? 14 : 6, touch: e.touch });
    if (hit && !this.state.isSelected(hit.kind, hit.id)) this.state.select(hit);
    this.app.openContextMenu?.({ client: e.client, world: e.world, hit, touch: e.touch });
  }

  longPress(e) {
    this.contextClick(e);
  }

  /** Следующее движение пальцем выделит объекты рамкой. */
  armMarquee() {
    this.marqueeArmed = true;
    this.app.bus.emit('hint:show', { text: this.shortHint, sticky: true });
  }

  doubleClick(e) {
    const hit = this.editor.hitTest(e.world);
    if (!hit) return;
    if (hit.kind === 'opening') {
      this.store.commit((p) => {
        const o = getEntity(p, 'opening', hit.id);
        if (o) o.flipSide = !o.flipSide;
      });
    } else {
      this.state.select(hit);
      this.app.bus.emit('properties:focus', hit);
    }
  }

  /** Двойное касание: по объекту — его свойства, по пустому месту — приблизить. */
  doubleTap(e) {
    if (this.marqueeArmed) return false;
    const hit = this.editor.hitTest(e.world, { tolPx: 14, touch: true });
    if (hit && hit.kind !== 'site') {
      this.state.select(hit);
      this.app.bus.emit('properties:focus', hit);
    } else this.editor.zoomTo(e.screen, 1.8);
    return true;
  }

  keyDown(ev) {
    if (ev.code === 'Escape' && (this.mode || this.marqueeArmed)) {
      this.marqueeArmed = false;
      this.cancel();
      return true;
    }
    return false;
  }

  // ── Подсветка ──────────────────────────────────────────────────────────

  _hover(e) {
    const handles = computeHandles(this.editor);
    const h = hitHandle(handles, e.world, this.px(10));
    let cursor = 'default';
    let hover = null;
    if (h) cursor = h.type === 'rotate' ? 'grab' : h.type === 'resize' ? 'nwse-resize' : 'crosshair';
    else {
      hover = this.editor.hitTest(e.world);
      if (hover) cursor = this.state.isSelected(hover.kind, hover.id) ? 'move' : 'pointer';
    }
    this.editor.canvas.style.cursor = this.editor.spaceDown ? 'grab' : cursor;
    if (this.state.setHover(hover)) this.render();
  }

  // ── Перемещение ────────────────────────────────────────────────────────

  _beginMove() {
    const sel = this.state.selection;
    this.store.beginGesture();
    if (sel.length === 1 && sel[0].kind === 'opening') {
      this.mode = 'opening';
      this.opening = sel[0];
      return;
    }
    this.mode = 'move';
    this.refs = collectMoveRefs(this.project, sel.filter((s) => s.kind !== 'opening'));
    const single = sel.length === 1 ? getEntity(this.project, sel[0].kind, sel[0].id) : null;
    this.single = single ? { ref: sel[0], e: single, rot: single.rotation } : null;
  }

  _move(e) {
    let delta = sub(e.world, this.start);
    const s = this.single;
    this.info = null;
    this.snap = null;
    this.align = null;
    this.wallSnap = null;
    let rotation = null;

    if (s?.ref.kind === 'wall' && !e.shift) {
      // стена двигается перпендикулярно себе — так удобнее менять размер комнаты
      const w = s.e;
      const ref1 = this.refs.find((r) => r.key === `w:${w.id}:1`);
      const ref2 = this.refs.find((r) => r.key === `w:${w.id}:2`);
      const a = ref1.orig;
      const b = ref2.orig;
      const L = dist(a, b) || 1;
      const n = { x: -(b.y - a.y) / L, y: (b.x - a.x) / L };
      const g0 = { wall: w, a, b, d: { x: (b.x - a.x) / L, y: (b.y - a.y) / L }, n, len: L, half: w.thickness / 2 };
      const ws = snapWallOffset(this.editor, g0, dot(delta, n), { disabled: e.alt });
      const k = ws.k;
      delta = mul(n, k);
      this.wallSnap = ws;
      this.info = { p: mid(add(a, delta), add(b, delta)), text: `сдвиг ${fmtLen(Math.abs(k))}${ws.label ? ` · ${ws.label}` : ''}` };
    } else if (s && (s.ref.kind === 'item' || s.ref.kind === 'stair' || s.ref.kind === 'roof')) {
      const orig = this.refs[0].orig;
      let c = add(orig, delta);
      let snapped = null;
      if (s.ref.kind === 'item' && itemSnapsToWall(s.e) && !e.alt) {
        snapped = snapToWall(this.editor, c, s.e.d, s.e.w, { ignoreId: s.e.id });
      }
      // ворота и калитка держатся линии забора
      if (s.ref.kind === 'item' && isFenceGate(s.e) && !e.alt) {
        const sn = snapToFence(this.project, c, s.e.w);
        if (sn) snapped = { ...sn, label: 'в линию забора' };
      }
      if (snapped) {
        c = snapped;
        rotation = snapped.rotation;
        this.align = { labels: snapped.label ? [snapped.label] : [], guides: [], dims: [], at: c };
      } else {
        const dims = s.ref.kind === 'stair' ? { w: s.e.width, d: s.e.length } : { w: s.e.w, d: s.e.d };
        const al = alignRect(this.editor, { kind: s.ref.kind, id: s.e.id, x: c.x, y: c.y, ...dims, rotation: s.rot, levelId: s.e.levelId }, { disabled: e.alt });
        c = { x: al.x, y: al.y };
        this.align = { ...al, at: c };
      }
      delta = sub(c, orig);
    } else if (!e.alt) {
      delta = { x: snapValue(delta.x, this.editor.gridStep), y: snapValue(delta.y, this.editor.gridStep) };
    }

    this.store.gesture(() => {
      for (const r of this.refs) r.set(add(r.orig, delta));
      if (s && rotation != null && s.e.rotation !== undefined) s.e.rotation = rotation;
      else if (s && s.rot !== undefined) s.e.rotation = s.rot;
    });
  }

  _moveOpening(e) {
    const o = getEntity(this.project, 'opening', this.opening.id);
    if (!o) return;
    const found = findWallForOpening(this.editor, e.world, o.width, o.id, { kind: o.kind, disabled: e.alt });
    this.openingOk = !!found?.ok;
    this.openingSnap = found?.ok ? found.snap : null;
    if (!found || !found.ok) {
      this.render();
      return;
    }
    this.store.gesture(() => {
      o.wallId = found.g.wall.id;
      o.t = found.t;
    });
  }

  // ── Ручки ──────────────────────────────────────────────────────────────

  _beginHandle(h, ev) {
    this.mode = 'handle';
    this.handle = h;
    // палец ложится рядом с ручкой: она едет вместе с ним, а не прыгает под него
    this.handlePt = (h.type === 'resize' && h.anchor) || h.pos;
    this.grab = ev.touch || this.handlePt !== h.pos ? sub(this.handlePt, ev.world) : { x: 0, y: 0 };
    this.handleMoved = false;
    this.store.beginGesture();
    const e = getEntity(this.project, h.ref.kind, h.ref.id);
    this.handleEntity = e;
    if (h.type === 'wall-end') {
      const p = h.end === 1 ? { x: e.x1, y: e.y1 } : { x: e.x2, y: e.y2 };
      this.pointRefs = collectPointRefs(this.project, e.levelId, p);
      this.excludeWalls = new Set(this.pointRefs.filter((r) => r.wall).map((r) => r.wall.id));
      this.otherEnd = h.end === 1 ? { x: e.x2, y: e.y2 } : { x: e.x1, y: e.y1 };
    } else if (h.type === 'resize') {
      const dims = this._dims(h.ref.kind, e);
      this.resizeOrigin = toWorld({ x: -dims.w / 2, y: -dims.d / 2 }, e.x, e.y, e.rotation || 0);
    }
  }

  _dims(kind, e) {
    if (kind === 'stair') return { w: e.width, d: e.length };
    return { w: e.w, d: e.d };
  }

  _dragHandle(ev) {
    const h = this.handle;
    const e = this.handleEntity;
    if (!e) return;
    this.info = null;
    if (h.type === 'wall-end') {
      const sn = this.editor.snapper.snap(ev.world, {
        from: this.otherEnd,
        excludeWalls: this.excludeWalls,
        force45: ev.shift,
        disabled: ev.alt,
        roomPoints: false,
      });
      this.snap = sn;
      this.store.gesture(() => {
        for (const r of this.pointRefs) r.set(sn.point);
      });
      this.info = { p: sn.point, text: fmtLen(dist(this.otherEnd, sn.point)), offset: true };
    } else if (h.type === 'rotate') {
      const v = sub(ev.world, e);
      let ang = (Math.atan2(v.y, v.x) / DEG) + 90;
      const step = ev.shift ? 45 : ev.alt ? 1 : 15;
      ang = normalizeDeg(Math.round(ang / step) * step);
      this.store.gesture(() => {
        e.rotation = ang;
      });
      this.handlePt = ev.world;
      this.info = { p: ev.world, text: fmtAngle(ang), offset: true };
    } else if (h.type === 'resize') {
      const o = this.resizeOrigin;
      const local = toLocal(ev.world, o.x, o.y, e.rotation || 0);
      const step = ev.alt ? 0.001 : this.editor.gridStep;
      let w = Math.max(0.1, snapValue(local.x, step));
      let d = Math.max(0.1, snapValue(local.y, step));
      if (isEscalator(e)) ({ width: w, length: d } = fitBelt({ shape: e.shape, pair: e.pair, width: w, length: d }));
      if (isMovingWalk(e)) ({ w, d } = fitBelt({ type: e.type, pair: e.pair, w, d }));
      const c = toWorld({ x: w / 2, y: d / 2 }, o.x, o.y, e.rotation || 0);
      this.store.gesture(() => {
        if (h.ref.kind === 'stair') {
          e.width = w;
          e.length = d;
        } else {
          e.w = w;
          e.d = d;
        }
        e.x = c.x;
        e.y = c.y;
      });
      this.handlePt = toWorld({ x: w, y: d }, o.x, o.y, e.rotation || 0);
      this.info = { p: ev.world, text: `${fmtLen(w)} × ${fmtLen(d)}`, offset: true };
    } else if (h.type === 'vertex' || h.type === 'edge-mid') {
      const pts = h.ref.kind === 'site' ? this.project.site.boundary : e.points;
      if (h.type === 'edge-mid') {
        // первая попытка тянуть середину ребра — добавляем вершину
        this.store.gesture(() => pts.splice(h.index + 1, 0, { ...h.pos }));
        this.handle = { ...h, type: 'vertex', index: h.index + 1 };
      }
      const idx = this.handle.index;
      const prev = pts[(idx - 1 + pts.length) % pts.length];
      const sn = this.editor.snapper.snap(ev.world, {
        from: prev,
        force45: ev.shift,
        disabled: ev.alt,
        roomPoints: h.ref.kind === 'room',
        sitePoints: h.ref.kind !== 'room',
        walls: h.ref.kind === 'room',
      });
      this.snap = sn;
      this.store.gesture(() => {
        pts[idx].x = sn.point.x;
        pts[idx].y = sn.point.y;
      });
    }
  }

  drawOverlay(ctx, r) {
    if (this.marquee) {
      const { a, b } = this.marquee;
      ctx.save();
      ctx.fillStyle = 'rgba(36, 86, 214, 0.08)';
      ctx.strokeStyle = THEME.accent;
      ctx.lineWidth = r.px(1);
      ctx.setLineDash([r.px(4), r.px(3)]);
      ctx.fillRect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y));
      ctx.strokeRect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y));
      ctx.restore();
    }
    if (this.mode === 'opening') {
      const o = getEntity(this.project, 'opening', this.opening?.id);
      const g = o && r.geoms.get(o.wallId);
      if (g && this.openingOk === false) drawOpening(ctx, r, g, o, { ghost: true });
      else if (g && this.openingSnap) drawOpeningSnap(ctx, r, g, o, this.openingSnap);
    }
    if (this.mode === 'move' && this.align) drawAlign(ctx, r, this.align, this.align.at);
    if (this.mode === 'move' && this.wallSnap) drawWallOffset(ctx, r, this.wallSnap);
    if (this.snap) drawSnapIndicator(ctx, r, this.snap, THEME);
    if (this.info) {
      const p = this.info.offset ? add(this.info.p, { x: r.px(14), y: r.px(-14) }) : this.info.p;
      r.label(ctx, p, this.info.text, { size: 12, weight: 600, color: THEME.labelInk, bg: THEME.accent, halo: false, align: this.info.offset ? 'left' : 'center' });
    }
  }
}
