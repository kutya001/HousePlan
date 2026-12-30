/**
 * «Коробка»: протяните прямоугольник (или два клика) — получите 4 стены и пол.
 * Кроме прямоугольника — круг, многоугольники, Г, П, Т, крест, капля, волна (geometry/shapeOutline.js).
 * Можно сразу на 2–3 этажа и с крышей. Размеры можно набрать: 8x10 и Enter.
 */
import { WALL_TYPES, WALL_TYPE_GROUPS } from '../../model/wallTypes.js';
import { Tool } from './Tool.js';
import { MODE_OPTIONS, applyShape, modeText } from './shapeModes.js';
import { THEME } from '../render/theme.js';
import { drawSnapIndicator } from '../Snapper.js';
import { addStackedShape } from '../../model/shapes.js';
import { SHAPES, SIDES, shapeOutline } from '../../geometry/shapeOutline.js';
import { DEFAULTS, ROOF_TYPES } from '../../model/defaults.js';
import { dist } from '../../core/geometry.js';
import { fmtLen } from '../../core/format.js';
import { levelIndex } from '../../model/project.js';

export class BoxTool extends Tool {
  constructor(editor) {
    super(editor);
    this.id = 'box';
    this.name = 'Коробка';
    this.cursor = 'crosshair';
    this.hint =
      'Протяните прямоугольник или кликните в двух углах. Размеры можно набрать с клавиатуры: 8x10 и Enter. Форму, этажность и крышу выберите сверху.';
    this.settings = { mode: 'new', scope: 'all', shape: 'rect', sides: SIDES.def, floors: '1', roof: 'none', type: 'aerated', thickness: DEFAULTS.wall.exterior.thickness };
    this.options = this._options();
    this.start = null;
    this.end = null;
    this.input = '';
  }

  /** Поля сверху: число граней — только у круглых форм. */
  _options() {
    const fresh = this.settings.mode === 'new';
    return [
      ...MODE_OPTIONS(this.settings),
      { key: 'shape', label: 'Форма', type: 'select', options: Object.fromEntries(Object.entries(SHAPES).map(([k, s]) => [k, s.name])) },
      { key: 'sides', label: 'Граней', type: 'number', min: SIDES.min, max: SIDES.max, step: 2 },
      { key: 'type', label: 'Стены', type: 'select', options: Object.fromEntries(WALL_TYPE_GROUPS[0].ids.map((id) => [id, WALL_TYPES[id].name])) },
      { key: 'floors', label: 'Этажей', type: 'segmented', options: { 1: '1', 2: '2', 3: '3' } },
      { key: 'roof', label: 'Крыша', type: 'select', options: { none: 'Без крыши', ...ROOF_TYPES } },
      { key: 'thickness', label: 'Толщина', type: 'number', min: 0.05, max: 1.5, step: 0.01, unit: 'м' },
    ].filter((o) => (o.key !== 'sides' || SHAPES[this.settings.shape]?.sides) && (fresh || !['type', 'floors', 'roof', 'thickness'].includes(o.key)));
  }

  onOptionChange(key, value) {
    this.settings[key] = value;
    // тип стены задаёт толщину по умолчанию
    if (key === 'type' && WALL_TYPES[value]) {
      this.settings.thickness = WALL_TYPES[value].thickness;
      this.app.bus.emit('tool:options-refresh');
    }
    if (key === 'shape' || key === 'mode') {
      this.options = this._options();
      this.app.bus.emit('tool:options-refresh');
    }
    this.render();
  }

  get precise() {
    return !!(this.dragging || this.secondTouch);
  }

  get summary() {
    const { type, floors, roof, shape } = this.settings;
    const n = Number(floors);
    if (this.settings.mode !== 'new') return `${modeText(this.settings)} · ${SHAPES[shape].name}`;
    return `${shape === 'rect' ? '' : `${SHAPES[shape].name} · `}${WALL_TYPES[type].name} · ${n} этаж${n > 1 ? 'а' : ''}${roof === 'none' ? '' : ' и крыша'}`;
  }

  undoStep() {
    if (!this.start) return false;
    this.cancel();
    return true;
  }

  /** Второй палец посреди рисования: первый угол, поставленный прошлым касанием, остаётся. */
  pointerCancel() {
    if (!this.secondTouch) return this.dragging && this.cancel();
    this.secondTouch = false;
    this.end = this.start;
    this.render();
  }

  get shortHint() {
    return `Протяните пальцем прямоугольник — или задайте размер ${this.app.ui.toolOptions?.brief ? 'в «Параметрах»' : 'сверху'}`;
  }

  actions() {
    return [{ type: 'dims', label: 'Размер', apply: (w, d) => this.createAtCenter(w, d) }];
  }

  /** Коробка заданного размера по центру экрана. */
  createAtCenter(w, d) {
    const vp = this.editor.viewport;
    const c = vp.toWorld({ x: vp.width / 2, y: vp.height / 2 });
    const step = this.editor.gridStep;
    const x = Math.round((c.x - w / 2) / step) * step;
    const y = Math.round((c.y - d / 2) / step) * step;
    this.start = { x, y };
    this._commit([w, d]);
    this.editor.fitToContent();
  }

  cancel() {
    this.secondTouch = false;
    this.start = null;
    this.end = null;
    this.dragging = false;
    this.input = '';
    this.render();
  }

  _snap(e) {
    return this.editor.snapper.snap(e.world, { disabled: e.alt, roomPoints: true });
  }

  pointerMove(e) {
    this.snap = this._snap(e);
    if (this.start) this.end = this.snap.point;
    this.render();
  }

  pointerDown(e) {
    const p = this._snap(e).point;
    if (!this.start) {
      this.start = p;
      this.end = p;
      this.dragging = true;
    } else if (e.touch) {
      // второе касание: можно поводить пальцем, угол зафиксируется при отпускании
      this.end = p;
      this.secondTouch = true;
      this.render();
    } else {
      this.end = p;
      this._commit();
    }
  }

  pointerUp(e) {
    if (this.secondTouch) {
      this.secondTouch = false;
      this.end = this._snap(e).point;
      this._commit();
      return;
    }
    if (!this.dragging) return;
    this.dragging = false;
    const p = this._snap(e).point;
    if (dist(this.start, p) > 0.5) {
      this.end = p;
      this._commit();
    }
  }

  _commit(dims = null) {
    let x;
    let y;
    let w;
    let d;
    if (dims) {
      x = this.start.x;
      y = this.start.y;
      [w, d] = dims;
    } else {
      x = Math.min(this.start.x, this.end.x);
      y = Math.min(this.start.y, this.end.y);
      w = Math.abs(this.end.x - this.start.x);
      d = Math.abs(this.end.y - this.start.y);
    }
    if (w < 0.5 || d < 0.5) {
      this.toast('Коробка слишком маленькая: нужно хотя бы 0,5 × 0,5 м', 'warn');
      this.cancel();
      return;
    }
    if (this.settings.mode !== 'new') {
      const pts = shapeOutline(this.settings.shape, w, d, this.settings.sides).map((p) => ({ x: p.x + x + w / 2, y: p.y + y + d / 2 }));
      this.cancel();
      return applyShape(this, pts);
    }
    const floors = Number(this.settings.floors) || 1;
    const startIdx = levelIndex(this.project, this.levelId);
    this.store.commit((p) =>
      addStackedShape(p, this.levelId, x, y, w, d, {
        shape: this.settings.shape,
        sides: this.settings.sides,
        floors,
        roof: this.settings.roof,
        type: this.settings.type,
        thickness: this.settings.thickness,
      }),
    );
    const extra = floors > 1 ? `, этажи ${startIdx + 1}–${startIdx + floors}` : '';
    this.toast(`${this.settings.shape === 'rect' ? 'Коробка' : SHAPES[this.settings.shape].name} ${fmtLen(w)} × ${fmtLen(d)}${extra}`);
    this.cancel();
  }

  keyDown(ev) {
    if (!this.start) return false;
    if (/^[0-9.,xх*×]$/i.test(ev.key)) {
      this.input += ev.key.replace(',', '.');
      this.render();
      return true;
    }
    // во время рисования коробки Backspace не должен удалять выделенное
    if (ev.key === 'Backspace') {
      if (this.input) this.input = this.input.slice(0, -1);
      this.render();
      return true;
    }
    if (ev.key === 'Enter' && this.input) {
      const [w, d] = this.input.split(/[xх*×]/i).map(parseFloat);
      if (w > 0 && d > 0) this._commit([w, d]);
      return true;
    }
    if (ev.key === 'Escape') {
      this.cancel();
      return true;
    }
    return false;
  }

  drawOverlay(ctx, r) {
    if (this.snap) drawSnapIndicator(ctx, r, this.snap, THEME);
    if (!this.start || !this.end) return;
    let x0 = Math.min(this.start.x, this.end.x);
    let y0 = Math.min(this.start.y, this.end.y);
    let w = Math.abs(this.end.x - this.start.x);
    let d = Math.abs(this.end.y - this.start.y);
    const [iw, id] = this.input.split(/[xх*×]/i).map(parseFloat);
    if (iw > 0 && id > 0) {
      x0 = this.start.x;
      y0 = this.start.y;
      w = iw;
      d = id;
    }
    if (w < 0.01 && d < 0.01) return;
    const t = this.settings.thickness;
    ctx.save();
    // наружный и внутренний контуры будущих стен
    ctx.fillStyle = 'rgba(43, 48, 54, 0.5)';
    const { shape, sides } = this.settings;
    if (shape === 'rect') {
      ctx.beginPath();
      ctx.rect(x0 - t / 2, y0 - t / 2, w + t, d + t);
      if (w > t && d > t) ctx.rect(x0 + w - t / 2, y0 + t / 2, -(w - t), d - t);
      ctx.fill('evenodd');
    } else if (w >= 0.5 && d >= 0.5) {
      r.path(ctx, shapeOutline(shape, w, d, sides).map((p) => ({ x: p.x + x0 + w / 2, y: p.y + y0 + d / 2 })));
      ctx.strokeStyle = 'rgba(43, 48, 54, 0.5)';
      ctx.lineWidth = t;
      ctx.stroke();
    }
    ctx.strokeStyle = THEME.accent;
    ctx.lineWidth = r.px(1.5);
    ctx.setLineDash([r.px(5), r.px(4)]);
    ctx.strokeRect(x0, y0, w, d);
    ctx.restore();
    r.label(ctx, { x: x0 + w / 2, y: y0 - t / 2 - r.px(14) }, fmtLen(w), { size: 12, weight: 600, color: THEME.accent });
    r.label(ctx, { x: x0 - t / 2 - r.px(14), y: y0 + d / 2 }, fmtLen(d), { size: 12, weight: 600, color: THEME.accent, angle: -Math.PI / 2 });
    if (this.settings.mode === 'new' && this.settings.floors !== '1') {
      r.label(ctx, { x: x0 + w / 2, y: y0 + d / 2 }, `${this.settings.floors} этажа`, { size: 12, color: THEME.muted });
    }
    if (this.input) {
      r.label(ctx, { x: this.end.x + r.px(16), y: this.end.y + r.px(18) }, `Размер: ${this.input} м ⏎`, {
        size: 12,
        weight: 600,
        color: THEME.labelInk,
        bg: THEME.ink,
        halo: false,
        align: 'left',
      });
    }
  }
}
