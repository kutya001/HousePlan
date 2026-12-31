/**
 * Карта города: сдвиг, масштаб, выбор здания, метка «я здесь». Цвет дома — этажность.
 * Издалека — общий вид одной картинкой, ближе — квадраты из заготовленных рисунков, вблизи — чистые линии.
 * Рисование своего (дороги, кварталы, дома) — CityDraw.js, подключается полем tool.
 * Мини-карта в 3D — она же с { mini: true }: следует за меткой, нажатие — перелёт в это место.
 */
import { pointInPolygon } from '../core/geometry.js';
import { marketPlan } from '../geometry/landmark/market.js';
import { cityBounds, tileDistance } from '../model/city.js';
import { drawCityGround, GROUND } from './render/cityGround.js';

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
const MAX = 14; // точек на метр
const TILES_FROM = 0.22; // мельче отдельных домов не видно: хватает общего вида, квадраты не грузим
const VECTOR_FROM = 1.3; // крупнее — рисуем линиями, мельче — готовыми картинками квадратов
const KEEP = matchMedia('(pointer: coarse)').matches ? 16e6 : 50e6; // точек во всех заготовленных рисунках (по 4 байта): у телефонов память холстов мала
const PAINT = 14; // мс на кадр: рисунки квадратов готовятся понемногу

const paints = new WeakMap(); // город → рисунки его квадратов: общие у карты и мини-карты

export class CityMap2D {
  /** @param on { select(id), moved({x, y, radius}), go({x, y}), follow(on) } — go: перелететь сюда */
  constructor(host, doc, on, { mini = false } = {}) {
    this.doc = doc;
    this.mini = mini;
    this.overview = null;
    this.tool = null; // инструмент рисования: первым получает нажатия и чертит поверх карты
    this.pose = null;
    this.follow = mini;
    if (!paints.has(doc)) paints.set(doc, new Map());
    this.paints = paints.get(doc);
    this.on = on;
    this.selected = null;
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'city-canvas';
    this.canvas.setAttribute('aria-label', mini ? 'Мини-карта: нажмите, чтобы перелететь' : 'Карта города');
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
    if (!this.cam.k) this.cam = { x: 0, y: 0, k: Math.max(this.w, this.h) / 15000 };
    // карту только что открыли или растянули: какие квадраты видны, решаем заново
    this._moved();
  }

  /** Меньше этого масштаб не нужен: весь город уже на экране. */
  get min() {
    const b = cityBounds(this.doc.meta);
    return Math.min(this.w / (b.maxX - b.minX), this.h / (b.maxY - b.minY)) * 0.8;
  }

  /** Видны ли отдельные дома. */
  get detailed() {
    return this.cam.k >= TILES_FROM || !!this.doc.meta.own; // свой городок мал: дома видны всегда
  }

  /** Где сейчас камера или манекен: { x, y, yaw, dist }; null — метки нет. */
  setPose(pose) {
    this.pose = pose;
    if (pose && this.follow && !this.pointers.size) {
      if (this.mini) {
        // чем выше летим, тем больше города на мини-карте
        this.cam = { x: pose.x, y: pose.y, k: (Math.min(this.w, this.h) / (2 * Math.max(320, pose.dist * 1.4))) * (this.scale || 1) };
      } else if (Math.abs(pose.x - this.cam.x) * this.cam.k > this.w * 0.3 || Math.abs(pose.y - this.cam.y) * this.cam.k > this.h * 0.3) {
        this.cam.x = pose.x;
        this.cam.y = pose.y;
        this._moved();
      }
    }
    this.draw();
  }

  setFollow(on) {
    if (on === this.follow) return;
    this.follow = on;
    this.on.follow?.(on);
    if (on && this.pose) this.center(this.pose.x, this.pose.y, this.cam.k);
  }

  fit() {
    const b = cityBounds(this.doc.meta);
    this.cam = { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2, k: Math.min(this.w / (b.maxX - b.minX), this.h / (b.maxY - b.minY)) * 0.96 };
    this._moved();
  }

  center(x, y, k = Math.max(this.cam.k, 1.6)) {
    Object.assign(this.cam, { x, y, k: Math.min(MAX, Math.max(this.min, k)) });
    this._moved();
  }

  /** Показать точку, если она ушла за край (карточка на телефоне занимает пол-экрана). */
  reveal(x, y) {
    if (Math.abs(x - this.cam.x) * this.cam.k > this.w / 2 - 30 || Math.abs(y - this.cam.y) * this.cam.k > this.h / 2 - 30) this.center(x, y);
  }

  zoom(factor, sx = this.w / 2, sy = this.h / 2) {
    const p = this.world(sx, sy);
    this.cam.k = Math.min(MAX, Math.max(this.min, this.cam.k * factor));
    this.cam.x = p.x - (sx - this.w / 2) / this.cam.k;
    this.cam.y = p.y - (sy - this.h / 2) / this.cam.k;
    this._moved();
  }

  world(sx, sy) {
    return { x: this.cam.x + (sx - this.w / 2) / this.cam.k, y: this.cam.y + (sy - this.h / 2) / this.cam.k };
  }

  _moved() {
    this.draw();
    const b = cityBounds(this.doc.meta);
    this.cam.x = Math.min(b.maxX, Math.max(b.minX, this.cam.x));
    this.cam.y = Math.min(b.maxY, Math.max(b.minY, this.cam.y));
    if (!this.mini) this.on.moved({ x: this.cam.x, y: this.cam.y, radius: this.detailed ? Math.hypot(this.w, this.h) / 2 / this.cam.k : 0 });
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
    const box = cityBounds(doc.meta);
    ctx.fillStyle = GROUND;
    ctx.fillRect(box.minX, box.minY, box.maxX - box.minX, box.maxY - box.minY);
    if (this.overview) ctx.drawImage(this.overview, box.minX, box.minY, box.maxX - box.minX, box.maxY - box.minY);
    if (this.detailed || this.mini) {
      const x0 = cam.x - (this.w / 2) * px;
      const y0 = cam.y - (this.h / 2) * px;
      const seen = (x, y, r) => x + r > x0 && y + r > y0 && x - r < x0 + this.w * px && y - r < y0 + this.h * px;
      const list = [...doc.tiles.values()].filter((t) => seen(t.x + t.size / 2, t.y + t.size / 2, t.size / 2 + 60));
      if (cam.k >= VECTOR_FROM) {
        for (const tile of list) drawCityGround(ctx, tile, px, tile, { map: true });
        for (const tile of list) paintBuildings(ctx, doc.views(tile.key).filter((b) => seen(b.rect.x, b.rect.y, b.rect.w)), px, cam.k > 1.5);
      } else this._tiles(list, k);
      for (const m of doc.marks()) if (m.parts === 'rows' && seen(m.x, m.y, m.r)) paintRows(ctx, m, px);
    } else this._plan(px);
    const sel = this.selected && doc.view(this.selected);
    if (sel) {
      trace(ctx, sel.points);
      ctx.lineWidth = 3 * px;
      ctx.strokeStyle = '#2456d6';
      ctx.stroke();
    }
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this._labels();
    this.tool?.paint(ctx);
    this._marker();
  }

  /** Своё издалека: квадраты там не грузятся, а нарисованное должно быть видно. */
  _plan(px) {
    const { ctx, doc } = this;
    for (const a of doc.plan.areas) {
      if (a.q) continue;
      trace(ctx, a.points);
      ctx.fillStyle = 'rgba(36,86,214,0.35)';
      ctx.fill();
    }
    ctx.strokeStyle = '#2456d6';
    for (const r of doc.plan.roads) {
      if (r.q) continue;
      ctx.beginPath();
      r.points.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      ctx.lineWidth = Math.max(r.width, 1.5 * px);
      ctx.stroke();
    }
    ctx.fillStyle = '#2456d6';
    for (const b of doc.plan.buildings) if (!b.q) ctx.fillRect(b.x - 2 * px, b.y - 2 * px, 4 * px, 4 * px);
  }

  /** Квадраты готовыми рисунками: чертить десятки тысяч домов на каждый сдвиг слишком долго. */
  _tiles(list, k) {
    const { ctx, doc, paints } = this;
    const want = k * doc.meta.tile;
    const px = want <= 700 ? 512 : want <= 1500 ? 1024 : 2048;
    const end = performance.now() + PAINT;
    let later = false;
    const over = [];
    for (const tile of list) {
      const views = doc.views(tile.key);
      let p = paints.get(tile.key);
      // у мини-карты чёткость не меняем: иначе две карты перерисовывали бы её друг за другом
      if (!p || p.views !== views || (!this.mini && p.canvas.width !== px)) {
        if (performance.now() < end) {
          free(p);
          p = { views, canvas: paintTile(tile, views, px), over: views.filter((b) => crosses(b.points, tile)) };
        } else later = true;
      }
      if (!p) continue;
      paints.delete(tile.key);
      paints.set(tile.key, p); // недавно нужные — в конце
      ctx.drawImage(p.canvas, tile.x, tile.y, tile.size, tile.size);
      over.push(...p.over);
    }
    paintBuildings(ctx, over, 1 / k, false); // дома на стыке квадратов рисунок обрезал бы
    const shown = new Set(list.map((t) => t.key));
    let total = 0;
    for (const p of paints.values()) total += p.canvas.width ** 2;
    for (const [key, p] of paints) {
      if (doc.tiles.has(key) && (total <= KEEP || shown.has(key))) continue;
      total -= p.canvas.width ** 2;
      free(p);
      paints.delete(key);
    }
    if (later) this.draw();
  }

  /** Метка «я здесь» с лучом туда, куда смотрим. */
  _marker() {
    if (!this.pose) return;
    const { ctx, cam } = this;
    ctx.save();
    ctx.translate((this.pose.x - cam.x) * cam.k + this.w / 2, (this.pose.y - cam.y) * cam.k + this.h / 2);
    ctx.rotate(-this.pose.yaw); // 0 — на юг, то есть вниз по карте
    const g = ctx.createRadialGradient(0, 0, 4, 0, 0, 46);
    g.addColorStop(0, 'rgba(36,86,214,0.55)');
    g.addColorStop(1, 'rgba(36,86,214,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, 46, Math.PI / 2 - 0.5, Math.PI / 2 + 0.5);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(0, 11);
    ctx.lineTo(7.5, -8);
    ctx.lineTo(0, -4.5);
    ctx.lineTo(-7.5, -8);
    ctx.closePath();
    ctx.lineWidth = 4;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
    ctx.fillStyle = '#2456d6';
    ctx.fill();
    ctx.restore();
  }

  /** Подписи: этажность крупных домов, названия, улицы. */
  _labels() {
    const { ctx, cam, doc } = this;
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
    if (cam.k < 1.2) {
      for (const p of doc.meta.places || []) {
        // деревни и кварталы — когда карта ближе, города — всегда
        if (cam.k < (p.p > 8000 ? 0 : p.k === 'town' ? 0.035 : 0.07)) continue;
        const [x, y] = at(p);
        put(p.n, x, y, `${p.p > 15000 ? '700 15px' : p.k === 'town' ? '600 13px' : '500 12px'} ${family}`, '#1c2329', 'rgba(255,255,255,0.85)');
      }
    }
    if (cam.k < 0.9 || this.mini) return;
    for (const key of doc.tiles.keys()) {
      for (const b of doc.views(key)) {
        const [x, y] = at(b);
        if (b.name && cam.k > 1.6) put(b.name, x, y, `600 12px ${family}`, '#1c2329', 'rgba(255,255,255,0.9)');
        else if (b.rect.d * cam.k > 16) put(`${b.floors}${b.floorsGuess ? '?' : ''}`, x, y, `600 11px ${family}`, '#ffffff', 'rgba(40,30,25,0.65)');
        // номер дома — когда под этажностью есть место
        if (b.address && b.rect.d * cam.k > 38) put(b.address.split(', ').at(-1), x, y + 14, `500 11px ${family}`, '#1c2329', 'rgba(255,255,255,0.9)');
      }
    }
    const named = new Set();
    for (const tile of doc.tiles.values()) {
      for (const r of [...tile.roads, ...tile.bridges, ...tile.tunnels]) {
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
      if (tileDistance(this.doc.meta, tile.key, p.x, p.y) > 300) continue; // дом может выступать за свой квадрат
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
      if (this.pointers.size === 1) {
        this._tap = { ...pos(e), moved: false };
        this._held = !!this.tool?.down(pos(e), e);
      } else if (this._tap) {
        this._tap.moved = true;
        if (this._held) this.tool.cancelDrag(); // второй палец: это щипок, а не перенос
        this._held = false;
      }
    });
    c.addEventListener('pointermove', (e) => {
      const was = this.pointers.get(e.pointerId);
      if (!was) return this.tool?.hover(pos(e));
      const now = pos(e);
      const other = [...this.pointers].find(([id]) => id !== e.pointerId)?.[1];
      this.pointers.set(e.pointerId, now);
      if (this._tap && Math.hypot(now.x - this._tap.x, now.y - this._tap.y) > 6) this._tap.moved = true;
      if (this.mini) return;
      if (this._held) return this.tool.drag(now);
      if (this._tap?.moved) this.setFollow(false); // карту увели рукой — метку больше не догоняем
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
      if (this._held) {
        this._held = false;
        if (e.type === 'pointerup') this.tool.drop();
        else this.tool.cancelDrag();
        this._tap = null;
        return;
      }
      if (e.type === 'pointerup' && this._tap && !this._tap.moved) {
        if (this.mini) this.on.go(this.world(this._tap.x, this._tap.y));
        else if (this.tool?.tap({ x: this._tap.x, y: this._tap.y })) this.draw();
        else this.on.select(this.pick(this._tap.x, this._tap.y));
      }
      this._tap = null;
    };
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', up);
    c.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const p = pos(e);
        if (this.mini) {
          this.scale = Math.min(6, Math.max(0.1, (this.scale || 1) * Math.exp(-e.deltaY * 0.0015)));
          this.setPose(this.pose);
          return;
        }
        this.setFollow(false);
        this.zoom(Math.exp(-e.deltaY * 0.0015), p.x, p.y);
      },
      { passive: false },
    );
    if (!this.mini) c.addEventListener('dblclick', (e) => !this.tool?.busy && this.on.go(this.world(pos(e).x, pos(e).y)));
  }

  dispose() {
    this._observer.disconnect();
    cancelAnimationFrame(this._raf);
    this.canvas.remove();
  }
}

/** Отдать память рисунка сразу, не дожидаясь сборки мусора. */
const free = (p) => p && (p.canvas.width = p.canvas.height = 0);

function trace(ctx, points) {
  ctx.beginPath();
  points.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  ctx.closePath();
}

/** Дома на карте; dashed — этажность не из карты, а догадка: контур пунктиром. */
function paintBuildings(ctx, list, px, dashed) {
  ctx.strokeStyle = 'rgba(40,30,25,0.6)';
  ctx.lineWidth = 0.8 * px;
  for (const b of list) {
    trace(ctx, b.points);
    ctx.fillStyle = b.house ? '#2456d6' : colorOf(b.floors);
    ctx.fill();
    ctx.setLineDash(b.floorsGuess && dashed ? [3 * px, 2 * px] : []);
    ctx.stroke();
  }
  ctx.setLineDash([]);
}

/** Ряды рынка: их нет среди домов карты. */
const plans = new WeakMap();
function paintRows(ctx, mark, px) {
  if (!plans.has(mark)) plans.set(mark, marketPlan(mark.params));
  ctx.strokeStyle = 'rgba(40,30,25,0.5)';
  ctx.lineWidth = 0.5 * px;
  for (const { poly, color } of plans.get(mark)) {
    trace(ctx, poly);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.stroke();
  }
}

const crosses = (points, t) => points.some((p) => p.x < t.x || p.y < t.y || p.x > t.x + t.size || p.y > t.y + t.size);

/** Рисунок квадрата px × px точек. */
function paintTile(tile, views, px) {
  const canvas = Object.assign(document.createElement('canvas'), { width: px, height: px });
  const ctx = canvas.getContext('2d');
  const k = px / tile.size;
  ctx.setTransform(k, 0, 0, k, -tile.x * k, -tile.y * k);
  drawCityGround(ctx, tile, 1 / k, tile, { map: true });
  paintBuildings(ctx, views, 1 / k, false);
  return canvas;
}
