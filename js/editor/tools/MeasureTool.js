/** Рулетка: две точки — расстояние. Точки прилипают к стенам и углам. */
import { Tool } from './Tool.js';
import { THEME } from '../render/theme.js';
import { drawSnapIndicator } from '../Snapper.js';
import { dist, sub, perp, norm } from '../../core/geometry.js';
import { dimLine } from '../render/drawDimensions.js';
import { fmtLen } from '../../core/format.js';

export class MeasureTool extends Tool {
  constructor(editor) {
    super(editor);
    this.id = 'measure';
    this.name = 'Рулетка';
    this.cursor = 'crosshair';
    this.hint = 'Кликните в двух точках — покажу расстояние. Shift — по горизонтали, вертикали или 45°.';
    this.a = null;
    this.b = null;
  }

  cancel() {
    this.a = null;
    this.b = null;
    this.done = false;
    this.dragging = false;
    this.render();
  }

  _snap(e) {
    return this.editor.snapper.snap(e.world, {
      from: this.a && !this.done ? this.a : null,
      force45: e.shift,
      disabled: e.alt,
      roomPoints: true,
      sitePoints: true,
      itemPoints: true,
    });
  }

  get precise() {
    return !!this.dragging;
  }

  get summary() {
    return this.done ? fmtLen(dist(this.a, this.b)) : 'от точки до точки';
  }

  undoStep() {
    if (!this.a) return false;
    this.cancel();
    return true;
  }

  /** Второй палец посреди замера: первая точка, поставленная прошлым касанием, остаётся. */
  pointerCancel() {
    if (!this.dragging) return;
    this.dragging = false;
    if (this.second) this.b = this.a;
    else this.cancel();
    this.render();
  }

  pointerMove(e) {
    this.snap = this._snap(e);
    if (this.a && !this.done) this.b = this.snap.point;
    this.render();
  }

  pointerUp(e) {
    if (!this.dragging) return;
    this.dragging = false;
    const p = this._snap(e).point;
    if (dist(this.a, p) > this.px(12)) {
      this.b = p;
      this.done = true;
      this.setHint(`Расстояние: ${fmtLen(dist(this.a, this.b))}. Кликните, чтобы начать новый замер.`);
      this.app.bus.emit('hint:show', { text: `Расстояние: ${fmtLen(dist(this.a, this.b))}` });
      this.refreshOptions();
      this.render();
    }
  }

  get shortHint() {
    return 'Проведите пальцем от точки до точки';
  }

  pointerDown(e) {
    const p = this._snap(e).point;
    if (e.touch) {
      // вторую точку тоже ведём пальцем: она встанет, когда его отпустят
      this.second = !!this.a && !this.done;
      if (!this.second) this.a = p;
      this.b = p;
      this.done = false;
      this.dragging = true;
      this.render();
      return;
    }
    if (!this.a || this.done) {
      this.a = p;
      this.b = p;
      this.done = false;
    } else {
      this.b = p;
      this.done = true;
      this.setHint(`Расстояние: ${fmtLen(dist(this.a, this.b))}. Кликните, чтобы начать новый замер.`);
    }
    this.render();
  }

  drawOverlay(ctx, r) {
    if (this.snap && !this.done) drawSnapIndicator(ctx, r, this.snap, THEME);
    if (!this.a || !this.b || dist(this.a, this.b) < 1e-3) return;
    const n = perp(norm(sub(this.b, this.a)));
    ctx.save();
    ctx.strokeStyle = THEME.guide;
    ctx.lineWidth = r.px(1.5);
    ctx.beginPath();
    ctx.moveTo(this.a.x, this.a.y);
    ctx.lineTo(this.b.x, this.b.y);
    ctx.stroke();
    ctx.restore();
    r.dot(ctx, this.a, 4, THEME.guide, THEME.handleFill);
    r.dot(ctx, this.b, 4, THEME.guide, THEME.handleFill);
    dimLine(ctx, r, this.a, this.b, n, 0, true, fmtLen(dist(this.a, this.b)));
  }
}
