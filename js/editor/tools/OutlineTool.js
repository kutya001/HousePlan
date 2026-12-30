/**
 * «Контур»: здание свободной формы по точкам. Сторона — прямая, дуга или плавная кривая; вид можно менять
 * перед каждой точкой. Готовый контур становится новым зданием, крылом дома или вырезом (внутри дома — двором).
 */
import { WALL_TYPES, WALL_TYPE_GROUPS } from '../../model/wallTypes.js';
import { isSimplePolygon, polygonArea } from '../../core/geometry.js';
import { fmtArea } from '../../core/format.js';
import { ROOF_TYPES } from '../../model/defaults.js';
import { curvedOutline } from '../../model/massing.js';
import { addStackedShape } from '../../model/shapes.js';
import { THEME } from '../render/theme.js';
import { PolygonTool } from './PolygonTool.js';
import { MODE_OPTIONS, applyShape, modeText } from './shapeModes.js';

const SIDES = { line: 'Прямая', arc: 'Дуга', smooth: 'Плавная' };

export class OutlineTool extends PolygonTool {
  constructor(editor) {
    super(editor);
    this.id = 'outline';
    this.name = 'Контур';
    this.hint = 'Ставьте углы здания по порядку, клик в первую точку — готово. Вид следующей стороны (прямая, дуга, плавная) меняйте сверху на ходу.';
    this.settings = { mode: 'new', scope: 'all', side: 'line', bulge: 25, type: 'aerated', floors: '1', roof: 'none' };
    this.snapOpts = { roomPoints: true };
    this.sides = [];
    this.options = this._options();
  }

  _options() {
    const { mode, side } = this.settings;
    return [
      { key: 'side', label: 'Сторона', type: 'segmented', options: SIDES },
      ...(side === 'arc' ? [{ key: 'bulge', label: 'Прогиб', type: 'number', min: -50, max: 50, step: 5, unit: '%' }] : []),
      ...MODE_OPTIONS(this.settings),
      ...(mode === 'new'
        ? [
            { key: 'type', label: 'Стены', type: 'select', options: Object.fromEntries(WALL_TYPE_GROUPS[0].ids.map((id) => [id, WALL_TYPES[id].name])) },
            { key: 'floors', label: 'Этажей', type: 'segmented', options: { 1: '1', 2: '2', 3: '3' } },
            { key: 'roof', label: 'Крыша', type: 'select', options: { none: 'Без крыши', ...ROOF_TYPES } },
          ]
        : []),
    ];
  }

  onOptionChange(key, value) {
    this.settings[key] = value;
    if (key === 'mode' || key === 'side') {
      this.options = this._options();
      this.app.bus.emit('tool:options-refresh');
    }
    this.render();
  }

  get summary() {
    const { mode, side, type, floors } = this.settings;
    return `${SIDES[side]} · ${mode === 'new' ? `${WALL_TYPES[type].name} · этажей: ${floors}` : modeText(this.settings)}`;
  }

  get _side() {
    return { kind: this.settings.side, bulge: this.settings.bulge / 100 };
  }

  /** Стороны по числу точек: у ещё не отмеченных — вид, выбранный сейчас. */
  _curve(points) {
    return curvedOutline(points, points.map((_, i) => this.sides[i] || this._side));
  }

  _addPoint(p, closePx) {
    const n = this.points.length;
    if (n) this.sides[n - 1] = this._side; // сторона, которую эта точка закончила
    super._addPoint(p, closePx);
    if (this.points.length <= n) this.sides.length = Math.max(0, this.points.length - 1);
  }

  _popPoint() {
    super._popPoint();
    this.sides.length = Math.max(0, this.points.length - 1);
  }

  cancel() {
    this.sides = [];
    super.cancel();
  }

  complete(corners) {
    const points = this._curve(corners);
    this.sides = [];
    if (!isSimplePolygon(points)) return this.toast('Контур пересекает сам себя — нарисуйте его без петель', 'warn');
    if (polygonArea(points) < 1) return this.toast('Контур слишком маленький', 'warn');
    if (this.settings.mode !== 'new') return applyShape(this, points);
    const { type, floors, roof } = this.settings;
    this.store.commit((p) => addStackedShape(p, this.levelId, 0, 0, 0, 0, { points, floors: Number(floors) || 1, roof, type, thickness: WALL_TYPES[type].thickness }));
    this.toast(`Здание по контуру: ${fmtArea(polygonArea(points))}, стен ${points.length}`);
  }

  areaOf(pts) {
    return polygonArea(this._curve(pts));
  }

  drawOverlay(ctx, r) {
    super.drawOverlay(ctx, r);
    const pts = this.cursorPt && this.points.length ? [...this.points, this.cursorPt] : this.points;
    if (pts.length < 3) return;
    ctx.save();
    r.path(ctx, this._curve(pts));
    ctx.strokeStyle = THEME.accent;
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = r.px(5);
    ctx.stroke();
    ctx.restore();
  }
}
