/** Карта города: сдвиг, масштаб, выбор здания. Цвет дома — этажность. */
import { pointInPolygon } from '../core/geometry.js';
import { cityBounds } from '../model/city.js';
import { drawCityGround } from './render/cityGround.js';

/** Шкала этажности: до скольких этажей — цвет. */
export const FLOOR_SCALE = [
  [1, '#e9dcc3'],
  [3, '#e3b981'],
  [5, '#d98e5c'],
  [9, '#bb5f5a'],
  [16, '#84457a'],
  [Infinity, '#45397f'],
];
const colorOf = (f) => FLOOR_SCALE.find(([max]) => f <= max)[1];
const MIN = 0.15; // точек на метр
const MAX = 14;

export class CityMap2D {
  /** @param on { select(id), moved({x, y, radius}) } */
  constructor(host, doc, on) {
    this.doc = doc;
    this.on = on;
    this.selected = null;
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'city-canvas';
    this.canvas.setAttribute('aria-label', 'Карта города');
    host.append(this.canvas);
    this.ctx = this.canvas.getContext('2d');
    this.cam = { x: 0, y: 0, k: 0 };
    this.pointers = new Map();
    this._observer = new ResizeObserver(() => this.resize());
    this._observer.observe(host);
    this._bind();
  }

  resize() {
    const r = this.canvas.parentElement.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.w = r.width;
    this.h = r.height;
    this.canvas.width = Math.round(r.width * dpr);
    this.canvas.height = Math.round(r.height * dpr);
    this.dpr = dpr;
    if (!this.cam.k) this.fit();
    this.draw();
  }

  fit() {
    const b = cityBounds(this.doc.meta);
    this.cam = { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2, k: Math.min(this.w / (b.maxX - b.minX), this.h / (b.maxY - b.minY)) * 0.96 };
    this._moved();
  }

  center(x, y) {
    Object.assign(this.cam, { x, y, k: Math.max(this.cam.k, 1.6) });
    this._moved();
  }

  /** Показать точку, если она ушла за край (карточка на телефоне занимает пол-экрана). */
  reveal(x, y) {
    if (Math.abs(x - this.cam.x) * this.cam.k > this.w / 2 - 30 || Math.abs(y - this.cam.y) * this.cam.k > this.h / 2 - 30) this.center(x, y);
  }

  zoom(factor, sx = this.w / 2, sy = this.h / 2) {
    const p = this.world(sx, sy);
    this.cam.k = Math.min(MAX, Math.max(MIN, this.cam.k * factor));
    this.cam.x = p.x - (sx - this.w / 2) / this.cam.k;
    this.cam.y = p.y - (sy - this.h / 2) / this.cam.k;
    this._moved();
  }

  world(sx, sy) {
    return { x: this.cam.x + (sx - this.w / 2) / this.cam.k, y: this.cam.y + (sy - this.h / 2) / this.cam.k };
  }

  _moved() {
    this.draw();
    this.on.moved({ x: this.cam.x, y: this.cam.y, radius: Math.hypot(this.w, this.h) / 2 / this.cam.k });
  }

  draw() {
    if (this._raf) return;
    this._raf = requestAnimationFrame(() => {
      this._raf = 0;
      this._paint();
    });
  }

  _paint() {
    const { ctx, cam, doc } = this;
    if (!this.w) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = getComputedStyle(this.canvas).getPropertyValue('--paper') || '#edf1f3';
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    const k = cam.k * this.dpr;
    ctx.setTransform(k, 0, 0, k, (this.w / 2) * this.dpr - cam.x * k, (this.h / 2) * this.dpr - cam.y * k);
    const px = 1 / cam.k;
    for (const tile of doc.tiles.values()) drawCityGround(ctx, tile, px);
    for (const key of doc.tiles.keys()) {
      for (const b of doc.views(key)) {
        ctx.beginPath();
        b.points.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
        ctx.closePath();
        ctx.fillStyle = b.house ? '#2456d6' : colorOf(b.floors);
        ctx.fill();
        // этажность не из карты, а догадка — контур пунктиром
        ctx.setLineDash(b.floorsGuess && cam.k > 0.8 ? [3 * px, 2 * px] : []);
        ctx.lineWidth = (b.id === this.selected ? 3 : 0.8) * px;
        ctx.strokeStyle = b.id === this.selected ? '#2456d6' : 'rgba(40,30,25,0.6)';
        ctx.stroke();
      }
    }
    ctx.setLineDash([]);
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this._labels();
  }

  /** Подписи: этажность крупных домов, названия, улицы. */
  _labels() {
    const { ctx, cam, doc } = this;
    if (cam.k < 0.9) return;
    const at = (p) => [(p.x - cam.x) * cam.k + this.w / 2, (p.y - cam.y) * cam.k + this.h / 2];
    const boxes = [];
    const put = (text, x, y, font, color, halo) => {
      if (x < -80 || y < -30 || x > this.w + 80 || y > this.h + 30) return;
      ctx.font = font;
      const w = ctx.measureText(text).width;
      const box = [x - w / 2 - 3, y - 9, x + w / 2 + 3, y + 9];
      if (boxes.some((b) => b[0] < box[2] && b[2] > box[0] && b[1] < box[3] && b[3] > box[1])) return;
      boxes.push(box);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 3;
      ctx.strokeStyle = halo;
      ctx.strokeText(text, x, y);
      ctx.fillStyle = color;
      ctx.fillText(text, x, y);
    };
    const family = getComputedStyle(this.canvas).fontFamily;
    for (const key of doc.tiles.keys()) {
      for (const b of doc.views(key)) {
        const [x, y] = at(b);
        if (b.name && cam.k > 1.6) put(b.name, x, y, `600 12px ${family}`, '#1c2329', 'rgba(255,255,255,0.9)');
        else if (b.rect.d * cam.k > 16) put(`${b.floors}${b.floorsGuess ? '?' : ''}`, x, y, `600 11px ${family}`, '#ffffff', 'rgba(40,30,25,0.65)');
      }
    }
    const named = new Set();
    for (const tile of doc.tiles.values()) {
      for (const r of tile.roads) {
        if (!r.name || named.has(r.name) || r.points.length < 2) continue;
        const [x, y] = at(r.points[r.points.length >> 1]);
        if (x < 40 || y < 20 || x > this.w - 40 || y > this.h - 20) continue;
        named.add(r.name);
        put(r.name, x, y, `500 12px ${family}`, '#33404a', 'rgba(255,255,255,0.9)');
      }
    }
  }

  pick(sx, sy) {
    const p = this.world(sx, sy);
    let best = null;
    for (const tile of this.doc.tiles.values()) {
      for (const b of tile.buildings) if (pointInPolygon(p, b.points) && (!best || b.area < best.area)) best = b;
    }
    return best?.id || null;
  }

  _bind() {
    const c = this.canvas;
    const pos = (e) => {
      const r = c.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    c.addEventListener('pointerdown', (e) => {
      c.setPointerCapture(e.pointerId);
      this.pointers.set(e.pointerId, pos(e));
      if (this.pointers.size === 1) this._tap = { ...pos(e), moved: false };
      else if (this._tap) this._tap.moved = true;
    });
    c.addEventListener('pointermove', (e) => {
      const was = this.pointers.get(e.pointerId);
      if (!was) return;
      const now = pos(e);
      const other = [...this.pointers].find(([id]) => id !== e.pointerId)?.[1];
      this.pointers.set(e.pointerId, now);
      if (this._tap && Math.hypot(now.x - this._tap.x, now.y - this._tap.y) > 6) this._tap.moved = true;
      if (other) {
        // щипок: точка между пальцами остаётся под ними
        const d0 = Math.hypot(was.x - other.x, was.y - other.y) || 1;
        const d1 = Math.hypot(now.x - other.x, now.y - other.y);
        this.cam.x -= (now.x - was.x) / 2 / this.cam.k;
        this.cam.y -= (now.y - was.y) / 2 / this.cam.k;
        this.zoom(d1 / d0, (now.x + other.x) / 2, (now.y + other.y) / 2);
      } else if (this._tap?.moved) {
        this.cam.x -= (now.x - was.x) / this.cam.k;
        this.cam.y -= (now.y - was.y) / this.cam.k;
        this._moved();
      }
    });
    const up = (e) => {
      if (!this.pointers.delete(e.pointerId) || this.pointers.size) return;
      if (e.type === 'pointerup' && this._tap && !this._tap.moved) this.on.select(this.pick(this._tap.x, this._tap.y));
      this._tap = null;
    };
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', up);
    c.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const p = pos(e);
        this.zoom(Math.exp(-e.deltaY * 0.0015), p.x, p.y);
      },
      { passive: false },
    );
  }

  dispose() {
    this._observer.disconnect();
    cancelAnimationFrame(this._raf);
    this.canvas.remove();
  }
}
