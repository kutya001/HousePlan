/**
 * Лупа под пальцем: палец закрывает точку, в которую встаёт стена, проём или ручка,
 * поэтому рядом показываем это место крупно, с перекрестием в точной точке.
 * Картинка берётся с готового холста плана (drawImage) — план лишний раз не рисуется.
 */
import { THEME } from './render/theme.js';
import { TAP_SLOP } from './touch.js';

const SIZE = 120; // диаметр, px
const ZOOM = 1.9;
/** Обычное касание короче — ради него лупа не мигает, мс. */
const HOLD_MS = 120;

/**
 * Где показать лупу: над пальцем, а если сверху нет места — сбоку, где просторнее, или снизу.
 * @param finger {x, y} — палец; area { left, top, right, bottom } — свободная часть плана
 * @param prev — где лупа была только что: у самой границы она не скачет туда-сюда
 * @returns {{ x, y, side: 'above'|'left'|'right'|'below' }} левый верхний угол
 */
export function placeLoupe(finger, area, { size = SIZE, gap = 44, margin = 8, prev = null } = {}) {
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(Math.max(lo, hi), v));
  const x = clamp(finger.x - size / 2, area.left + margin, area.right - margin - size);
  const above = finger.y - gap - size;
  const stick = prev && prev !== 'above' ? 14 : 0;
  if (above >= area.top + margin + stick) return { x, y: above, side: 'above' };
  const room = { left: finger.x - area.left - gap - margin, right: area.right - finger.x - gap - margin };
  const order = room.left >= room.right ? ['left', 'right'] : ['right', 'left'];
  if (order.includes(prev)) order.sort((a, b) => Number(b === prev) - Number(a === prev));
  const side = order.find((s) => room[s] >= size);
  // сбоку — чуть выше пальца, чтобы её не закрывала кисть
  const y = clamp(finger.y - size * 0.8, area.top + margin, area.bottom - margin - size);
  if (side) return { x: side === 'left' ? finger.x - gap - size : finger.x + gap, y, side };
  return { x, y: finger.y + gap, side: 'below' };
}

export class Loupe {
  constructor(editor) {
    this.editor = editor;
    this.el = document.createElement('canvas');
    this.el.className = 'loupe';
    this.el.hidden = true;
    this.el.setAttribute('aria-hidden', 'true');
    editor.container.append(this.el);
    this.ctx = this.el.getContext('2d');
    this.finger = null; // точка пальца на холсте, пока он ведёт инструмент
    this.ready = false; // касание оказалось не коротким
  }

  /** Палец лёг на план (действие уже передано инструменту). */
  press(e) {
    this.release();
    // стилус точку не закрывает — ему лупа не нужна
    if (e.original.pointerType !== 'touch' || this.editor.app.state.settings.touchLoupe === false) return;
    this.finger = this.start = e.screen;
    this.timer = setTimeout(() => {
      this.ready = true;
      this.draw();
    }, HOLD_MS);
  }

  move(e) {
    if (!this.finger) return;
    this.finger = e.screen;
    if (Math.hypot(e.screen.x - this.start.x, e.screen.y - this.start.y) > TAP_SLOP) this.ready = true;
  }

  release() {
    clearTimeout(this.timer);
    this.finger = null;
    this.ready = false;
    this.area = null;
    this.side = null;
    this.el.hidden = true;
  }

  /** Вызывается после каждой отрисовки плана. */
  draw() {
    const { editor, finger } = this;
    const on = !!finger && this.ready && !!editor.tool?.precise;
    this.el.hidden = !on;
    if (!on) return;
    const { canvas, viewport } = editor;
    const dpr = canvas.width / viewport.width;
    const px = Math.round(SIZE * dpr);
    if (this.el.width !== px) {
      this.el.width = px;
      this.el.height = px;
    }
    this.area ||= editor.freeArea();
    const at = placeLoupe(finger, this.area, { prev: this.side });
    this.side = at.side;
    this.el.style.transform = `translate(${Math.round(at.x)}px, ${Math.round(at.y)}px)`;

    const { ctx } = this;
    const c = editor.tool.aim ? viewport.toScreen(editor.tool.aim) : finger;
    const src = SIZE / ZOOM;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = THEME.paper;
    ctx.fillRect(0, 0, px, px);
    ctx.drawImage(canvas, (c.x - src / 2) * dpr, (c.y - src / 2) * dpr, src * dpr, src * dpr, 0, 0, px, px);
    // перекрестие с просветом: сама точка остаётся видна
    ctx.setTransform(dpr, 0, 0, dpr, px / 2, px / 2);
    for (const [color, width] of [[THEME.halo, 4], [THEME.ink, 1.5]]) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        ctx.moveTo(dx * 6, dy * 6);
        ctx.lineTo(dx * 20, dy * 20);
      }
      ctx.stroke();
    }
  }
}
