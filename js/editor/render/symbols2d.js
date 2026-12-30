/**
 * Условные обозначения мебели и объектов участка (вид сверху).
 * Каждое обозначение рисуется в локальных координатах объекта:
 * центр в (0,0), ширина по X, глубина по Y, «спинка» — сторона −Y.
 */
import { SYMBOLS_HOME } from '../../model/catalogHome.js';
import { SYMBOLS_TRADE } from '../../model/catalogTrade.js';
import { SYMBOLS_YARD } from '../../model/catalogYard.js';
import { SYMBOLS_TOWER } from '../../model/catalogTower.js';
import { SYMBOLS_ARCH } from '../../model/catalogArch.js';
import { SYMBOLS_MONUMENTS } from '../../model/catalogMonuments.js';
import { itemProp } from '../../model/itemProps.js';
import { catalogItem } from '../../model/catalog.js';
import { THEME, tint, shade, itemFill } from './theme.js';
import { MEP_SYMBOLS, drawMepSymbol } from './symbolsMep.js';

const TAU = Math.PI * 2;

function rr(ctx, x, y, w, h, r) {
  const rad = Math.max(0, Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function circle(ctx, x, y, r) {
  ctx.beginPath();
  ctx.arc(x, y, Math.max(0.001, r), 0, TAU);
}

function line(ctx, x0, y0, x1, y1) {
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.stroke();
}

function fs(ctx) {
  ctx.fill();
  ctx.stroke();
}

/** Волнистая крона дерева / куста. */
function scallop(ctx, r, bumps, jitter = 0.08) {
  ctx.beginPath();
  for (let i = 0; i <= bumps; i++) {
    const a = (i / bumps) * TAU;
    const rr2 = r * (1 - jitter * ((i * 7) % 3) / 2);
    const x = Math.cos(a) * rr2;
    const y = Math.sin(a) * rr2;
    if (i === 0) ctx.moveTo(x, y);
    else {
      const am = ((i - 0.5) / bumps) * TAU;
      ctx.quadraticCurveTo(Math.cos(am) * r * 1.12, Math.sin(am) * r * 1.12, x, y);
    }
  }
  ctx.closePath();
}

const SYMBOLS = {
  // отметка высоты: перевёрнутый треугольник с точкой, как на генплане
  height_mark(ctx, w, d) {
    const r = Math.min(w, d) / 2;
    ctx.save();
    ctx.fillStyle = 'rgba(180, 83, 42, 0.16)';
    ctx.strokeStyle = '#b4532a';
    ctx.beginPath();
    ctx.moveTo(-r * 0.8, -r * 0.55);
    ctx.lineTo(r * 0.8, -r * 0.55);
    ctx.lineTo(0, r * 0.75);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#b4532a';
    circle(ctx, 0, r * 0.75, r * 0.12);
    ctx.fill();
    ctx.restore();
  },
  sofa(ctx, w, d) {
    const back = Math.min(0.24, d * 0.28);
    const arm = Math.min(0.22, w * 0.12);
    rr(ctx, -w / 2, -d / 2, w, d, 0.06);
    fs(ctx);
    rr(ctx, -w / 2, -d / 2, w, back, 0.05);
    fs(ctx);
    rr(ctx, -w / 2, -d / 2, arm, d, 0.05);
    fs(ctx);
    rr(ctx, w / 2 - arm, -d / 2, arm, d, 0.05);
    fs(ctx);
    const seats = w > 1.6 ? 3 : 2;
    const sw = (w - arm * 2) / seats;
    for (let i = 1; i < seats; i++) line(ctx, -w / 2 + arm + sw * i, -d / 2 + back, -w / 2 + arm + sw * i, d / 2 - 0.05);
  },
  sofa_corner(ctx, w, d) {
    const depth = Math.min(0.95, d * 0.6, w * 0.45);
    ctx.beginPath();
    ctx.moveTo(-w / 2, -d / 2);
    ctx.lineTo(w / 2, -d / 2);
    ctx.lineTo(w / 2, -d / 2 + depth);
    ctx.lineTo(-w / 2 + depth, -d / 2 + depth);
    ctx.lineTo(-w / 2 + depth, d / 2);
    ctx.lineTo(-w / 2, d / 2);
    ctx.closePath();
    fs(ctx);
    const back = 0.22;
    ctx.beginPath();
    ctx.moveTo(-w / 2 + back, d / 2);
    ctx.lineTo(-w / 2 + back, -d / 2 + back);
    ctx.lineTo(w / 2 - back, -d / 2 + back);
    ctx.lineTo(w / 2 - back, -d / 2 + depth);
    ctx.stroke();
    line(ctx, -w / 2 + depth, -d / 2 + back, -w / 2 + depth, -d / 2 + depth);
    line(ctx, (-w / 2 + depth + w / 2) / 2, -d / 2 + back, (-w / 2 + depth + w / 2) / 2, -d / 2 + depth);
  },
  armchair(ctx, w, d) {
    const back = Math.min(0.22, d * 0.26);
    const arm = Math.min(0.18, w * 0.2);
    rr(ctx, -w / 2, -d / 2, w, d, 0.08);
    fs(ctx);
    rr(ctx, -w / 2, -d / 2, w, back, 0.06);
    fs(ctx);
    rr(ctx, -w / 2, -d / 2, arm, d, 0.06);
    fs(ctx);
    rr(ctx, w / 2 - arm, -d / 2, arm, d, 0.06);
    fs(ctx);
  },
  coffee_table(ctx, w, d) {
    rr(ctx, -w / 2, -d / 2, w, d, 0.05);
    fs(ctx);
    rr(ctx, -w / 2 + 0.06, -d / 2 + 0.06, w - 0.12, d - 0.12, 0.03);
    ctx.stroke();
  },
  tv_stand(ctx, w, d) {
    ctx.beginPath();
    ctx.rect(-w / 2, -d / 2, w, d);
    fs(ctx);
    const prev = ctx.fillStyle;
    ctx.fillStyle = '#2b2e33';
    rr(ctx, -w * 0.4, -d / 2 + 0.06, w * 0.8, 0.07, 0.02);
    ctx.fill();
    ctx.fillStyle = prev;
  },
  bookshelf(ctx, w, d) {
    ctx.beginPath();
    ctx.rect(-w / 2, -d / 2, w, d);
    fs(ctx);
    const n = Math.max(2, Math.round(w / 0.4));
    for (let i = 1; i < n; i++) line(ctx, -w / 2 + (w / n) * i, -d / 2, -w / 2 + (w / n) * i, d / 2);
  },
  rug(ctx, w, d) {
    ctx.beginPath();
    ctx.rect(-w / 2, -d / 2, w, d);
    fs(ctx);
    ctx.beginPath();
    ctx.rect(-w / 2 + 0.1, -d / 2 + 0.1, w - 0.2, d - 0.2);
    ctx.stroke();
    const n = Math.max(4, Math.round(d / 0.08));
    for (let i = 0; i <= n; i++) {
      const y = -d / 2 + (d / n) * i;
      line(ctx, -w / 2 - 0.05, y, -w / 2, y);
      line(ctx, w / 2, y, w / 2 + 0.05, y);
    }
  },
  // ограждение: линия со стойками
  railing(ctx, w) {
    const lw = ctx.lineWidth;
    ctx.lineWidth = lw * 2.2;
    line(ctx, -w / 2, 0, w / 2, 0);
    ctx.lineWidth = lw;
    const n = Math.max(1, Math.round(w / 1.2));
    for (let i = 0; i <= n; i++) {
      const x = -w / 2 + (w * i) / n;
      ctx.beginPath();
      ctx.rect(x - 0.04, -0.04, 0.08, 0.08);
      ctx.fill();
      ctx.stroke();
    }
  },
  // ворота участка: столбы, створки и дуги открывания (откатные — стрелка вдоль забора)
  gate(ctx, w, d, color, slide = false) {
    for (const x of [-w / 2 + 0.06, w / 2 - 0.06]) {
      ctx.beginPath();
      ctx.rect(x - 0.07, -0.07, 0.14, 0.14);
      fs(ctx);
    }
    const lw = ctx.lineWidth;
    const half = w / 2 - 0.12;
    if (slide) {
      ctx.lineWidth = lw * 2.4;
      line(ctx, -half, 0, half, 0);
      ctx.lineWidth = lw;
      ctx.save();
      ctx.setLineDash([0.18, 0.12]);
      line(ctx, -half, 0.22, -half - 2 * half * 0.9, 0.22);
      ctx.restore();
      return;
    }
    for (const sx of [-1, 1]) {
      ctx.lineWidth = lw * 2;
      line(ctx, sx * half, 0, sx * half, half);
      ctx.lineWidth = lw;
      ctx.save();
      ctx.setLineDash([0.12, 0.1]);
      ctx.beginPath();
      ctx.arc(sx * half, 0, half, sx > 0 ? Math.PI / 2 : 0, sx > 0 ? Math.PI : Math.PI / 2);
      ctx.stroke();
      ctx.restore();
    }
  },
  gate_slide(ctx, w, d, color) {
    SYMBOLS.gate(ctx, w, d, color, true);
  },
  wicket(ctx, w) {
    for (const x of [-w / 2 + 0.05, w / 2 - 0.05]) {
      ctx.beginPath();
      ctx.rect(x - 0.06, -0.06, 0.12, 0.12);
      fs(ctx);
    }
    const lw = ctx.lineWidth;
    const L = w - 0.2;
    ctx.lineWidth = lw * 2;
    line(ctx, -L / 2, 0, -L / 2, L);
    ctx.lineWidth = lw;
    ctx.save();
    ctx.setLineDash([0.12, 0.1]);
    ctx.beginPath();
    ctx.arc(-L / 2, 0, L, 0, Math.PI / 2);
    ctx.stroke();
    ctx.restore();
  },
  // дымоход: стенки и канал с крестом
  chimney(ctx, w, d) {
    ctx.beginPath();
    ctx.rect(-w / 2, -d / 2, w, d);
    fs(ctx);
    const k = 0.28;
    ctx.beginPath();
    ctx.rect(-w * k, -d * k, w * 2 * k, d * 2 * k);
    ctx.stroke();
    line(ctx, -w * k, -d * k, w * k, d * k);
    line(ctx, -w * k, d * k, w * k, -d * k);
  },
  fireplace(ctx, w, d) {
    ctx.beginPath();
    ctx.rect(-w / 2, -d / 2, w, d);
    fs(ctx);
    ctx.beginPath();
    ctx.moveTo(-w * 0.3, d / 2);
    ctx.lineTo(-w * 0.2, -d / 2 + 0.12);
    ctx.lineTo(w * 0.2, -d / 2 + 0.12);
    ctx.lineTo(w * 0.3, d / 2);
    const prev = ctx.fillStyle;
    ctx.fillStyle = '#3a2f2a';
    ctx.fill();
    ctx.fillStyle = prev;
  },
  plant(ctx, w) {
    const r = w / 2;
    const prev = ctx.fillStyle;
    ctx.fillStyle = 'rgba(94, 143, 78, 0.55)';
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU;
      ctx.beginPath();
      ctx.ellipse(Math.cos(a) * r * 0.5, Math.sin(a) * r * 0.5, r * 0.5, r * 0.22, a, 0, TAU);
      fs(ctx);
    }
    ctx.fillStyle = prev;
    circle(ctx, 0, 0, r * 0.28);
    fs(ctx);
  },
  bed_double(ctx, w, d) {
    bed(ctx, w, d, 2);
  },
  bed_single(ctx, w, d) {
    bed(ctx, w, d, 1);
  },
  crib(ctx, w, d) {
    ctx.beginPath();
    ctx.rect(-w / 2, -d / 2, w, d);
    fs(ctx);
    const n = Math.max(4, Math.round(d / 0.1));
    for (let i = 1; i < n; i++) {
      const y = -d / 2 + (d / n) * i;
      line(ctx, -w / 2, y, -w / 2 + 0.05, y);
      line(ctx, w / 2 - 0.05, y, w / 2, y);
    }
  },
  nightstand(ctx, w, d) {
    ctx.beginPath();
    ctx.rect(-w / 2, -d / 2, w, d);
    fs(ctx);
    circle(ctx, 0, 0, Math.min(w, d) * 0.22);
    ctx.stroke();
  },
  wardrobe(ctx, w, d) {
    ctx.beginPath();
    ctx.rect(-w / 2, -d / 2, w, d);
    fs(ctx);
    ctx.save();
    ctx.setLineDash([0.08, 0.05]);
    line(ctx, -w / 2 + 0.05, 0, w / 2 - 0.05, 0);
    ctx.restore();
    const n = Math.max(1, Math.round(w / 0.55));
    for (let i = 1; i < n; i++) line(ctx, -w / 2 + (w / n) * i, d / 2 - 0.04, -w / 2 + (w / n) * i, d / 2);
    for (let i = 0; i < Math.round(w / 0.12); i++) {
      const x = -w / 2 + 0.1 + i * 0.12;
      if (x > w / 2 - 0.08) break;
      line(ctx, x - 0.03, -d * 0.18, x + 0.03, d * 0.18);
    }
  },
  dresser(ctx, w, d) {
    ctx.beginPath();
    ctx.rect(-w / 2, -d / 2, w, d);
    fs(ctx);
    line(ctx, -w / 2, d / 2 - 0.06, w / 2, d / 2 - 0.06);
    line(ctx, 0, -d / 2, 0, d / 2);
  },
  desk(ctx, w, d) {
    ctx.beginPath();
    ctx.rect(-w / 2, -d / 2, w, d);
    fs(ctx);
    ctx.beginPath();
    ctx.rect(-w * 0.18, -d / 2 + 0.06, w * 0.36, 0.05);
    ctx.stroke();
  },
  office_chair(ctx, w, d) {
    circle(ctx, 0, 0.03, Math.min(w, d) * 0.38);
    fs(ctx);
    ctx.beginPath();
    ctx.arc(0, 0.03, Math.min(w, d) * 0.46, Math.PI * 1.15, Math.PI * 1.85);
    ctx.lineWidth *= 2.2;
    ctx.stroke();
    ctx.lineWidth /= 2.2;
  },
  kitchen_counter(ctx, w, d) {
    ctx.beginPath();
    ctx.rect(-w / 2, -d / 2, w, d);
    fs(ctx);
    line(ctx, -w / 2, d / 2 - 0.04, w / 2, d / 2 - 0.04);
    const n = Math.max(1, Math.round(w / 0.6));
    for (let i = 1; i < n; i++) line(ctx, -w / 2 + (w / n) * i, d / 2 - 0.04, -w / 2 + (w / n) * i, d / 2);
  },
  kitchen_sink(ctx, w, d) {
    ctx.beginPath();
    ctx.rect(-w / 2, -d / 2, w, d);
    fs(ctx);
    rr(ctx, -w * 0.38, -d * 0.3, w * 0.76, d * 0.6, 0.06);
    ctx.stroke();
    circle(ctx, 0, 0, 0.025);
    ctx.stroke();
    circle(ctx, 0, -d * 0.38, 0.02);
    ctx.stroke();
  },
  stove(ctx, w, d) {
    ctx.beginPath();
    ctx.rect(-w / 2, -d / 2, w, d);
    fs(ctx);
    const r = Math.min(w, d) * 0.14;
    for (const [x, y] of [
      [-w / 4, -d / 4],
      [w / 4, -d / 4],
      [-w / 4, d / 4],
      [w / 4, d / 4],
    ]) {
      circle(ctx, x, y, r);
      ctx.stroke();
    }
  },
  fridge(ctx, w, d) {
    ctx.beginPath();
    ctx.rect(-w / 2, -d / 2, w, d);
    fs(ctx);
    line(ctx, -w / 2, d / 2 - 0.06, w / 2, d / 2 - 0.06);
    line(ctx, -w / 2, -d / 2, w / 2, d / 2 - 0.06);
    line(ctx, w / 2, -d / 2, -w / 2, d / 2 - 0.06);
  },
  kitchen_island(ctx, w, d) {
    rr(ctx, -w / 2, -d / 2, w, d, 0.04);
    fs(ctx);
    rr(ctx, -w / 2 + 0.05, -d / 2 + 0.05, w - 0.1, d - 0.1, 0.03);
    ctx.stroke();
  },
  dining_table(ctx, w, d) {
    rr(ctx, -w / 2, -d / 2, w, d, 0.05);
    fs(ctx);
  },
  round_table(ctx, w, d) {
    ctx.beginPath();
    ctx.ellipse(0, 0, w / 2, d / 2, 0, 0, TAU);
    fs(ctx);
  },
  chair(ctx, w, d) {
    rr(ctx, -w / 2, -d / 2 + d * 0.15, w, d * 0.85, 0.04);
    fs(ctx);
    rr(ctx, -w / 2, -d / 2, w, d * 0.15, 0.03);
    fs(ctx);
  },
  toilet(ctx, w, d) {
    const tank = Math.min(0.2, d * 0.3);
    rr(ctx, -w / 2, -d / 2, w, tank, 0.03);
    fs(ctx);
    ctx.beginPath();
    ctx.ellipse(0, -d / 2 + tank + (d - tank) / 2, w * 0.42, (d - tank) / 2, 0, 0, TAU);
    fs(ctx);
    ctx.beginPath();
    ctx.ellipse(0, -d / 2 + tank + (d - tank) / 2 + 0.02, w * 0.28, (d - tank) / 2 - 0.07, 0, 0, TAU);
    ctx.stroke();
  },
  bathtub(ctx, w, d) {
    rr(ctx, -w / 2, -d / 2, w, d, 0.06);
    fs(ctx);
    rr(ctx, -w / 2 + 0.08, -d / 2 + 0.08, w - 0.16, d - 0.16, Math.min(0.25, d * 0.3));
    ctx.stroke();
    circle(ctx, -w / 2 + 0.25, 0, 0.03);
    ctx.stroke();
  },
  shower(ctx, w, d) {
    ctx.beginPath();
    ctx.rect(-w / 2, -d / 2, w, d);
    fs(ctx);
    line(ctx, -w / 2, -d / 2, w / 2, d / 2);
    line(ctx, w / 2, -d / 2, -w / 2, d / 2);
    circle(ctx, 0, 0, 0.04);
    ctx.stroke();
  },
  washbasin(ctx, w, d) {
    ctx.beginPath();
    ctx.rect(-w / 2, -d / 2, w, Math.min(0.08, d * 0.2));
    fs(ctx);
    ctx.beginPath();
    ctx.ellipse(0, -d / 2 + 0.08, w / 2, d - 0.08, 0, 0, Math.PI);
    fs(ctx);
    ctx.beginPath();
    ctx.ellipse(0, -d / 2 + 0.1, w * 0.34, (d - 0.08) * 0.7, 0, 0, Math.PI);
    ctx.stroke();
  },
  washing_machine(ctx, w, d) {
    rr(ctx, -w / 2, -d / 2, w, d, 0.03);
    fs(ctx);
    circle(ctx, 0, 0.03, Math.min(w, d) * 0.3);
    ctx.stroke();
  },
  boiler(ctx, w, d) {
    rr(ctx, -w / 2, -d / 2, w, d, 0.03);
    fs(ctx);
    circle(ctx, 0, 0, Math.min(w, d) * 0.22);
    ctx.stroke();
  },
  box(ctx, w, d) {
    ctx.beginPath();
    ctx.rect(-w / 2, -d / 2, w, d);
    fs(ctx);
    ctx.save();
    ctx.globalAlpha *= 0.4;
    line(ctx, -w / 2, -d / 2, w / 2, d / 2);
    line(ctx, w / 2, -d / 2, -w / 2, d / 2);
    ctx.restore();
  },
  column(ctx, w, d) {
    const prev = ctx.fillStyle;
    ctx.fillStyle = THEME.wallInt;
    ctx.beginPath();
    ctx.rect(-w / 2, -d / 2, w, d);
    fs(ctx);
    ctx.fillStyle = prev;
  },
  piano(ctx, w, d) {
    ctx.beginPath();
    ctx.rect(-w / 2, -d / 2, w, d);
    fs(ctx);
    const prev = ctx.fillStyle;
    ctx.fillStyle = '#f4f2ee';
    ctx.beginPath();
    ctx.rect(-w / 2 + 0.05, d / 2 - 0.18, w - 0.1, 0.14);
    fs(ctx);
    ctx.fillStyle = prev;
  },
  treadmill(ctx, w, d) {
    rr(ctx, -w / 2, -d / 2, w, d, 0.06);
    fs(ctx);
    const prev = ctx.fillStyle;
    ctx.fillStyle = '#2b2e33';
    rr(ctx, -w * 0.32, -d / 2 + 0.35, w * 0.64, d - 0.5, 0.03);
    ctx.fill();
    ctx.fillStyle = prev;
  },

  // ── Участок ──
  tree(ctx, w, d, color) {
    const r = Math.min(w, d) / 2;
    ctx.fillStyle = withA(color, 0.55);
    ctx.strokeStyle = shade(color, 0.35);
    scallop(ctx, r, 14);
    fs(ctx);
    scallop(ctx, r * 0.55, 9);
    ctx.stroke();
    ctx.fillStyle = shade(color, 0.45);
    circle(ctx, 0, 0, Math.max(0.08, r * 0.07));
    ctx.fill();
  },
  fruit_tree(ctx, w, d, color) {
    SYMBOLS.tree(ctx, w, d, color);
    ctx.fillStyle = '#c8433a';
    const r = Math.min(w, d) / 2;
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * TAU + 0.4;
      circle(ctx, Math.cos(a) * r * 0.65, Math.sin(a) * r * 0.65, 0.09);
      ctx.fill();
    }
  },
  conifer(ctx, w, d, color) {
    const r = Math.min(w, d) / 2;
    ctx.fillStyle = withA(color, 0.6);
    ctx.strokeStyle = shade(color, 0.35);
    ctx.beginPath();
    const n = 18;
    for (let i = 0; i < n * 2; i++) {
      const a = (i / (n * 2)) * TAU;
      const rr2 = i % 2 ? r * 0.72 : r;
      if (i === 0) ctx.moveTo(Math.cos(a) * rr2, Math.sin(a) * rr2);
      else ctx.lineTo(Math.cos(a) * rr2, Math.sin(a) * rr2);
    }
    ctx.closePath();
    fs(ctx);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU;
      line(ctx, 0, 0, Math.cos(a) * r * 0.75, Math.sin(a) * r * 0.75);
    }
  },
  bush(ctx, w, d, color) {
    const r = Math.min(w, d) / 2;
    ctx.fillStyle = withA(color, 0.6);
    ctx.strokeStyle = shade(color, 0.35);
    scallop(ctx, r, 9, 0.15);
    fs(ctx);
  },
  flowerbed(ctx, w, d, color) {
    ctx.fillStyle = tint('#8a6a4f', 0.35);
    rr(ctx, -w / 2, -d / 2, w, d, Math.min(w, d) * 0.4);
    fs(ctx);
    const colors = [color, '#f0c94d', '#e8e4f0', '#c45b8a'];
    let k = 0;
    for (let x = -w / 2 + 0.2; x < w / 2 - 0.1; x += 0.25) {
      for (let y = -d / 2 + 0.2; y < d / 2 - 0.1; y += 0.25) {
        ctx.fillStyle = colors[k++ % colors.length];
        circle(ctx, x, y, 0.06);
        ctx.fill();
      }
    }
  },
  garden_bed(ctx, w, d, color) {
    ctx.fillStyle = tint(color, 0.25);
    ctx.beginPath();
    ctx.rect(-w / 2, -d / 2, w, d);
    fs(ctx);
    ctx.fillStyle = '#6c9a4c';
    const rows = Math.max(1, Math.round(d / 0.4));
    for (let i = 0; i < rows; i++) {
      const y = -d / 2 + (d / rows) * (i + 0.5);
      for (let x = -w / 2 + 0.15; x < w / 2 - 0.1; x += 0.3) {
        circle(ctx, x, y, 0.07);
        ctx.fill();
      }
    }
  },
  greenhouse(ctx, w, d) {
    ctx.fillStyle = 'rgba(190, 225, 238, 0.55)';
    ctx.beginPath();
    ctx.rect(-w / 2, -d / 2, w, d);
    fs(ctx);
    const n = Math.max(2, Math.round(d / 1));
    for (let i = 1; i < n; i++) line(ctx, -w / 2, -d / 2 + (d / n) * i, w / 2, -d / 2 + (d / n) * i);
    line(ctx, 0, -d / 2, 0, d / 2);
  },
  balcony(ctx, w, d) {
    ctx.beginPath();
    ctx.rect(-w / 2, -d / 2, w, d);
    ctx.fill();
    // ограждение с трёх сторон — жирной линией
    const lw = ctx.lineWidth;
    ctx.lineWidth = lw * 2.4;
    ctx.beginPath();
    ctx.moveTo(-w / 2 + 0.04, -d / 2);
    ctx.lineTo(-w / 2 + 0.04, d / 2 - 0.04);
    ctx.lineTo(w / 2 - 0.04, d / 2 - 0.04);
    ctx.lineTo(w / 2 - 0.04, -d / 2);
    ctx.stroke();
    ctx.lineWidth = lw;
  },
  canopy(ctx, w, d) {
    // над головой — пунктиром
    ctx.save();
    ctx.setLineDash([0.15, 0.1]);
    ctx.fillStyle = 'rgba(138, 75, 58, 0.12)';
    ctx.beginPath();
    ctx.rect(-w / 2, -d / 2, w, d);
    fs(ctx);
    ctx.setLineDash([]);
    line(ctx, -w / 2, -d / 2, w / 2, d / 2);
    line(ctx, w / 2, -d / 2, -w / 2, d / 2);
    ctx.restore();
  },
  carport(ctx, w, d) {
    ctx.save();
    ctx.setLineDash([0.25, 0.15]);
    ctx.fillStyle = 'rgba(190, 220, 232, 0.25)';
    ctx.beginPath();
    ctx.rect(-w / 2, -d / 2, w, d);
    fs(ctx);
    ctx.restore();
    const n = d > 4.5 ? 3 : 2;
    ctx.fillStyle = THEME.itemStroke;
    for (let i = 0; i < n; i++) {
      const y = -d / 2 + 0.1 + ((d - 0.2) * i) / (n - 1);
      for (const sx of [-1, 1]) {
        ctx.beginPath();
        ctx.rect(sx * (w / 2 - 0.1) - 0.06, y - 0.06, 0.12, 0.12);
        ctx.fill();
      }
    }
  },
  gazebo(ctx, w, d) {
    ctx.beginPath();
    ctx.rect(-w / 2, -d / 2, w, d);
    fs(ctx);
    line(ctx, -w / 2, -d / 2, w / 2, d / 2);
    line(ctx, w / 2, -d / 2, -w / 2, d / 2);
    for (const [x, y] of [
      [-w / 2 + 0.12, -d / 2 + 0.12],
      [w / 2 - 0.12, -d / 2 + 0.12],
      [w / 2 - 0.12, d / 2 - 0.12],
      [-w / 2 + 0.12, d / 2 - 0.12],
    ]) {
      ctx.beginPath();
      ctx.rect(x - 0.07, y - 0.07, 0.14, 0.14);
      ctx.stroke();
    }
  },
  bench(ctx, w, d) {
    ctx.beginPath();
    ctx.rect(-w / 2, -d / 2 + d * 0.25, w, d * 0.75);
    fs(ctx);
    ctx.beginPath();
    ctx.rect(-w / 2, -d / 2, w, d * 0.18);
    fs(ctx);
  },
  bbq(ctx, w, d) {
    ctx.beginPath();
    ctx.rect(-w / 2, -d / 2, w, d);
    fs(ctx);
    for (let x = -w / 2 + 0.1; x < w / 2; x += 0.1) line(ctx, x, -d / 2 + 0.05, x, d / 2 - 0.05);
  },
  pool(ctx, w, d, color) {
    ctx.fillStyle = tint('#d9d4c9', 0.2);
    rr(ctx, -w / 2, -d / 2, w, d, 0.15);
    fs(ctx);
    ctx.fillStyle = withA(color, 0.75);
    rr(ctx, -w / 2 + 0.25, -d / 2 + 0.25, w - 0.5, d - 0.5, 0.1);
    fs(ctx);
    ctx.strokeStyle = 'rgba(255,255,255,0.7)';
    for (let i = 1; i < 4; i++) {
      const y = -d / 2 + (d / 4) * i;
      ctx.beginPath();
      for (let x = -w / 2 + 0.4; x <= w / 2 - 0.4; x += 0.1) {
        const yy = y + Math.sin(x * 4) * 0.05;
        if (x === -w / 2 + 0.4) ctx.moveTo(x, yy);
        else ctx.lineTo(x, yy);
      }
      ctx.stroke();
    }
  },
  car(ctx, w, d, color) {
    ctx.fillStyle = tint(color, 0.25);
    rr(ctx, -w / 2, -d / 2, w, d, Math.min(0.35, d * 0.25));
    fs(ctx);
    ctx.fillStyle = 'rgba(40, 50, 60, 0.55)';
    // лобовое и заднее стекло (капот — к +X)
    ctx.beginPath();
    ctx.moveTo(w * 0.18, -d * 0.36);
    ctx.lineTo(w * 0.3, -d * 0.42);
    ctx.lineTo(w * 0.3, d * 0.42);
    ctx.lineTo(w * 0.18, d * 0.36);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-w * 0.28, -d * 0.34);
    ctx.lineTo(-w * 0.36, -d * 0.38);
    ctx.lineTo(-w * 0.36, d * 0.38);
    ctx.lineTo(-w * 0.28, d * 0.34);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.rect(-w * 0.28, -d * 0.36, w * 0.46, d * 0.72);
    ctx.stroke();
  },
  playground(ctx, w, d) {
    ctx.fillStyle = 'rgba(232, 208, 150, 0.6)';
    rr(ctx, -w / 2, -d / 2, w, d, 0.2);
    fs(ctx);
    ctx.fillStyle = '#e2a446';
    ctx.beginPath();
    ctx.rect(-w * 0.35, -d * 0.3, w * 0.25, d * 0.25);
    fs(ctx);
    ctx.beginPath();
    ctx.rect(-w * 0.1, -d * 0.24, w * 0.4, d * 0.13);
    fs(ctx);
    circle(ctx, w * 0.25, d * 0.22, Math.min(w, d) * 0.14);
    ctx.stroke();
  },
  custom(ctx, w, d) {
    // своя 3D-модель: габарит и «куб» внутри
    ctx.beginPath();
    ctx.rect(-w / 2, -d / 2, w, d);
    fs(ctx);
    const k = Math.min(w, d) * 0.22;
    ctx.beginPath();
    ctx.rect(-k, -k * 0.6, k * 1.4, k * 1.4);
    ctx.moveTo(-k, -k * 0.6);
    ctx.lineTo(-k * 0.6, -k);
    ctx.lineTo(k * 0.8, -k);
    ctx.lineTo(k * 0.4, -k * 0.6);
    ctx.moveTo(k * 0.8, -k);
    ctx.lineTo(k * 0.8, k * 0.4);
    ctx.lineTo(k * 0.4, k * 0.8);
    ctx.stroke();
  },
  roof_window(ctx, w, d) {
    // рама, стекло и стрелка вниз по скату
    ctx.beginPath();
    ctx.rect(-w / 2, -d / 2, w, d);
    fs(ctx);
    const prev = ctx.fillStyle;
    ctx.fillStyle = 'rgba(120, 175, 215, 0.55)';
    ctx.beginPath();
    ctx.rect(-w / 2 + 0.07, -d / 2 + 0.07, w - 0.14, d - 0.14);
    fs(ctx);
    ctx.fillStyle = prev;
    line(ctx, 0, -d / 2 + 0.2, 0, d / 2 - 0.2);
    ctx.beginPath();
    ctx.moveTo(-0.12, d / 2 - 0.34);
    ctx.lineTo(0, d / 2 - 0.2);
    ctx.lineTo(0.12, d / 2 - 0.34);
    ctx.stroke();
  },
  well(ctx, w) {
    circle(ctx, 0, 0, w / 2);
    fs(ctx);
    ctx.fillStyle = 'rgba(60, 100, 140, 0.6)';
    circle(ctx, 0, 0, w * 0.32);
    fs(ctx);
  },
};

/** Прямоугольник предмета со скруглением. */
function plain(ctx, w, d, r = 0.02) {
  rr(ctx, -w / 2, -d / 2, w, d, r);
  fs(ctx);
}

/** Значки предметов интерьера: прихожая, свет, стены, техника. */
Object.assign(SYMBOLS, {
  tv_wall(ctx, w, d) {
    plain(ctx, w, d, 0.01);
    line(ctx, -w * 0.15, -d / 2, w * 0.15, -d / 2);
  },
  console_table(ctx, w, d) {
    plain(ctx, w, d);
    line(ctx, 0, -d / 2 + 0.04, 0, d / 2);
  },
  pouf(ctx, w, d) {
    ctx.beginPath();
    ctx.ellipse(0, 0, w / 2, d / 2, 0, 0, TAU);
    fs(ctx);
    circle(ctx, 0, 0, Math.min(w, d) * 0.07);
    ctx.stroke();
  },
  floor_lamp(ctx, w, d) {
    const r = Math.min(w, d) / 2;
    circle(ctx, 0, 0, r);
    fs(ctx);
    line(ctx, -r * 0.7, -r * 0.7, r * 0.7, r * 0.7);
    line(ctx, -r * 0.7, r * 0.7, r * 0.7, -r * 0.7);
  },
  picture(ctx, w, d) {
    plain(ctx, w, d, 0.005);
  },
  mirror(ctx, w, d) {
    plain(ctx, w, d, 0.005);
    line(ctx, -w * 0.2, d / 2, -w * 0.08, d / 2 + 0.07);
    line(ctx, w * 0.02, d / 2, w * 0.14, d / 2 + 0.07);
  },
  wall_shelf(ctx, w, d) {
    plain(ctx, w, d, 0.01);
    for (let x = -w / 2 + 0.08; x < -w * 0.08; x += 0.07) line(ctx, x, -d / 2, x, d * 0.3);
  },
  wall_clock(ctx, w, d) {
    plain(ctx, w, d, 0.01);
    line(ctx, 0, -d / 2, 0, d / 2);
  },
  aquarium(ctx, w, d) {
    plain(ctx, w, d);
    ctx.save();
    ctx.fillStyle = 'rgba(95, 176, 216, 0.45)';
    rr(ctx, -w / 2 + 0.04, -d / 2 + 0.04, w - 0.08, d - 0.08, 0.02);
    fs(ctx);
    ctx.restore();
    for (const x of [-0.2, 0.15]) {
      ctx.beginPath();
      ctx.ellipse(x * w, 0, 0.06, 0.03, 0, 0, TAU);
      ctx.stroke();
    }
  },
  bunk_bed(ctx, w, d) {
    bed(ctx, w, d, 1);
    // лестница у ног
    const y0 = d * 0.21;
    for (let i = 0; i <= 3; i++) line(ctx, w / 2 - 0.12, y0 + ((d * 0.27) * i) / 3, w / 2, y0 + ((d * 0.27) * i) / 3);
    line(ctx, w / 2 - 0.12, y0, w / 2 - 0.12, y0 + d * 0.27);
  },
  dressing_table(ctx, w, d) {
    plain(ctx, w, d, 0.03);
    ctx.beginPath();
    ctx.ellipse(0, -d / 2 + 0.05, Math.min(0.34, w * 0.34), 0.04, 0, 0, TAU);
    fs(ctx);
  },
  blanket_box(ctx, w, d) {
    plain(ctx, w, d, 0.05);
    rr(ctx, -w / 2 + 0.05, -d / 2 + 0.05, w - 0.1, d - 0.1, 0.03);
    ctx.stroke();
  },
  coat_rack(ctx, w, d) {
    plain(ctx, w, d, 0.01);
    const n = Math.max(2, Math.round(w / 0.2));
    for (let i = 0; i < n; i++) {
      const x = -w / 2 + (w / n) * (i + 0.5);
      line(ctx, x, -d / 2, x, 0);
      circle(ctx, x, 0.02, 0.02);
      ctx.stroke();
    }
  },
  shoe_cabinet(ctx, w, d) {
    plain(ctx, w, d);
    line(ctx, -w / 2, d / 2 - 0.05, w / 2, d / 2 - 0.05);
  },
  hall_bench(ctx, w, d) {
    plain(ctx, w, d, 0.04);
    for (const k of [-1, 1]) line(ctx, -w / 2 + 0.05, (k * d) / 6, w / 2 - 0.05, (k * d) / 6);
  },
  dishwasher(ctx, w, d) {
    plain(ctx, w, d);
    line(ctx, -w / 2, d / 2 - 0.05, w / 2, d / 2 - 0.05);
    circle(ctx, 0, -0.02, Math.min(w, d) * 0.28);
    ctx.stroke();
    circle(ctx, 0, -0.02, Math.min(w, d) * 0.16);
    ctx.stroke();
  },
  oven_column(ctx, w, d) {
    plain(ctx, w, d);
    line(ctx, -w / 2, -d / 2, w / 2, d / 2);
    line(ctx, -w / 2, d / 2 - 0.05, w / 2, d / 2 - 0.05);
  },
  range_hood(ctx, w, d) {
    ctx.save();
    ctx.setLineDash?.([0.05, 0.04]);
    plain(ctx, w, d, 0.01);
    ctx.restore();
    rr(ctx, -w * 0.17, -d * 0.21, w * 0.34, d * 0.34, 0.01);
    ctx.stroke();
  },
  microwave(ctx, w, d) {
    plain(ctx, w, d);
    line(ctx, w * 0.24, -d / 2, w * 0.24, d / 2);
  },
  bar_stool(ctx, w, d) {
    plain(ctx, w, d, 0.12);
    rr(ctx, -w * 0.43, -d / 2, w * 0.86, d * 0.16, 0.03);
    fs(ctx);
  },
  bidet(ctx, w, d) {
    rr(ctx, -w * 0.35, -d / 2, w * 0.7, d * 0.24, 0.03);
    fs(ctx);
    ctx.beginPath();
    ctx.ellipse(0, d * 0.06, w * 0.47, d * 0.43, 0, 0, TAU);
    fs(ctx);
    ctx.beginPath();
    ctx.ellipse(0, d * 0.08, w * 0.3, d * 0.28, 0, 0, TAU);
    ctx.stroke();
  },
  bath_cabinet(ctx, w, d) {
    plain(ctx, w, d);
    line(ctx, -w / 2, -d / 2, w / 2, d / 2);
  },
  laundry_basket(ctx, w, d) {
    ctx.beginPath();
    ctx.ellipse(0, 0, w / 2, d / 2, 0, 0, TAU);
    fs(ctx);
    ctx.beginPath();
    ctx.ellipse(0, 0, w * 0.36, d * 0.36, 0, 0, TAU);
    ctx.stroke();
  },
});

/** Значки: кабинет, спорт и досуг, сауна. */
Object.assign(SYMBOLS, {
  executive_desk(ctx, w, d) {
    plain(ctx, w, d, 0.03);
    rr(ctx, -w * 0.28, -d * 0.42, w * 0.56, d * 0.5, 0.02);
    ctx.stroke();
    for (const s of [-1, 1]) line(ctx, s * w * 0.32, -d / 2, s * w * 0.32, d / 2);
  },
  meeting_table(ctx, w, d) {
    ctx.beginPath();
    ctx.ellipse(0, 0, w / 2, d / 2, 0, 0, TAU);
    fs(ctx);
    ctx.beginPath();
    ctx.ellipse(0, 0, w / 2 - 0.08, d / 2 - 0.08, 0, 0, TAU);
    ctx.stroke();
  },
  file_cabinet(ctx, w, d) {
    plain(ctx, w, d);
    line(ctx, -w / 2, d / 2 - 0.05, w / 2, d / 2 - 0.05);
    line(ctx, 0, d / 2 - 0.05, 0, d / 2);
    for (let x = -w / 2 + 0.1; x < w / 2 - 0.05; x += 0.1) line(ctx, x, -d / 2 + 0.04, x, d * 0.2);
  },
  printer_stand(ctx, w, d) {
    plain(ctx, w, d);
    rr(ctx, -w * 0.4, -d * 0.45, w * 0.8, d * 0.75, 0.02);
    ctx.stroke();
    rr(ctx, -w * 0.24, d * 0.3, w * 0.48, d * 0.14, 0.01);
    ctx.stroke();
  },
  safe(ctx, w, d) {
    plain(ctx, w, d);
    rr(ctx, -w / 2 + 0.05, -d / 2 + 0.05, w - 0.1, d - 0.1, 0.01);
    ctx.stroke();
    circle(ctx, 0, 0, Math.min(w, d) * 0.16);
    ctx.stroke();
  },
  whiteboard(ctx, w, d) {
    plain(ctx, w, d, 0.01);
    line(ctx, -w * 0.25, d / 2, w * 0.25, d / 2);
  },
  billiard(ctx, w, d) {
    plain(ctx, w, d, 0.06);
    ctx.save();
    ctx.fillStyle = 'rgba(40, 132, 86, 0.6)';
    rr(ctx, -w / 2 + 0.13, -d / 2 + 0.13, w - 0.26, d - 0.26, 0.02);
    fs(ctx);
    ctx.fillStyle = 'rgba(20, 22, 25, 0.85)';
    for (const x of [-w / 2 + 0.12, 0, w / 2 - 0.12]) {
      for (const s of [-1, 1]) {
        circle(ctx, x, s * (d / 2 - 0.12), 0.06);
        ctx.fill();
      }
    }
    ctx.restore();
    for (let r = 0; r < 3; r++) {
      for (let i = 0; i <= r; i++) {
        circle(ctx, w * 0.2 + r * 0.06, (i - r / 2) * 0.07, 0.03);
        ctx.stroke();
      }
    }
  },
  ping_pong(ctx, w, d) {
    plain(ctx, w, d, 0.01);
    line(ctx, -w / 2, 0, w / 2, 0);
    ctx.save();
    ctx.lineWidth *= 2;
    line(ctx, 0, -d / 2 - 0.02, 0, d / 2 + 0.02);
    ctx.restore();
  },
  exercise_bike(ctx, w, d) {
    rr(ctx, -w * 0.12, -d / 2, w * 0.24, d, 0.04);
    fs(ctx);
    for (const s of [-1, 1]) line(ctx, -w / 2, s * (d / 2 - 0.05), w / 2, s * (d / 2 - 0.05));
    ctx.beginPath();
    ctx.ellipse(0, -d * 0.26, w * 0.22, d * 0.12, 0, 0, TAU);
    fs(ctx);
    line(ctx, -w * 0.42, d * 0.28, w * 0.42, d * 0.28);
  },
  weight_bench(ctx, w, d) {
    rr(ctx, -0.15, -d * 0.26, 0.3, d * 0.72, 0.05);
    fs(ctx);
    const y = -d / 2 + 0.36;
    line(ctx, -w / 2, y, w / 2, y);
    for (const s of [-1, 1]) {
      rr(ctx, s * (w / 2 - 0.13) - 0.04, y - 0.2, 0.08, 0.4, 0.02);
      fs(ctx);
    }
  },
  dumbbell_rack(ctx, w, d) {
    plain(ctx, w, d);
    const n = Math.max(2, Math.floor((w - 0.16) / 0.2));
    for (let i = 0; i < n; i++) {
      const x = -w / 2 + 0.08 + ((w - 0.16) / n) * (i + 0.5);
      line(ctx, x, -d * 0.3, x, d * 0.3);
      for (const s of [-1, 1]) {
        rr(ctx, x - 0.05, s * d * 0.26 - 0.03, 0.1, 0.06, 0.01);
        ctx.stroke();
      }
    }
  },
  punching_bag(ctx, w, d) {
    line(ctx, -w / 2, -d / 2 + 0.05, w / 2, -d / 2 + 0.05);
    line(ctx, -w / 2, d / 2 - 0.05, w / 2, d / 2 - 0.05);
    line(ctx, 0, -d / 2, 0, d / 2);
    circle(ctx, 0, d * 0.1, 0.17);
    fs(ctx);
    circle(ctx, 0, d * 0.1, 0.07);
    ctx.stroke();
  },
  wall_bars(ctx, w, d) {
    plain(ctx, w, d, 0.01);
    line(ctx, -w / 2, 0, w / 2, 0);
    line(ctx, -w / 2, d * 0.3, w / 2, d * 0.3);
  },
  jacuzzi(ctx, w, d) {
    plain(ctx, w, d, 0.12);
    ctx.save();
    ctx.fillStyle = 'rgba(95, 176, 216, 0.45)';
    rr(ctx, -w / 2 + 0.18, -d / 2 + 0.18, w - 0.36, d - 0.36, 0.2);
    fs(ctx);
    ctx.restore();
    for (const [x, y, r] of [[-0.15, 0.1, 0.05], [0.12, -0.08, 0.07], [0.2, 0.18, 0.04], [-0.1, -0.2, 0.04]]) {
      circle(ctx, x * w, y * d, r);
      ctx.stroke();
    }
  },
  sauna_bench(ctx, w, d) {
    plain(ctx, w, d);
    const n = Math.max(6, Math.round(d / 0.11));
    for (let i = 1; i < n; i++) line(ctx, -w / 2, -d / 2 + (d * i) / n, w / 2, -d / 2 + (d * i) / n);
    ctx.save();
    ctx.lineWidth *= 2;
    line(ctx, -w / 2, 0, w / 2, 0);
    ctx.restore();
  },
  sauna_stove(ctx, w, d) {
    plain(ctx, w, d, 0.03);
    for (const [x, y] of [[-0.2, -0.05], [0.05, 0.12], [0.22, -0.1], [-0.08, 0.25], [0.1, -0.02]]) {
      circle(ctx, x * w, y * d, 0.05);
      ctx.stroke();
    }
    circle(ctx, 0, -d * 0.28, 0.06);
    fs(ctx);
  },
});

Object.assign(SYMBOLS, SYMBOLS_HOME, SYMBOLS_YARD, SYMBOLS_TOWER, SYMBOLS_TRADE, SYMBOLS_ARCH, SYMBOLS_MONUMENTS);

function bed(ctx, w, d, pillows) {
  ctx.beginPath();
  ctx.rect(-w / 2, -d / 2, w, d);
  fs(ctx);
  const head = 0.08;
  const prev = ctx.fillStyle;
  ctx.fillStyle = shade('#c8b296', 0.05);
  ctx.beginPath();
  ctx.rect(-w / 2, -d / 2, w, head);
  fs(ctx);
  ctx.fillStyle = '#fbfaf8';
  const pw = (w - 0.12 - (pillows - 1) * 0.06) / pillows;
  for (let i = 0; i < pillows; i++) {
    rr(ctx, -w / 2 + 0.06 + i * (pw + 0.06), -d / 2 + head + 0.05, pw, Math.min(0.32, d * 0.16), 0.06);
    fs(ctx);
  }
  ctx.fillStyle = prev;
  const fold = -d / 2 + d * 0.36;
  line(ctx, -w / 2, fold, w / 2, fold);
  ctx.beginPath();
  ctx.moveTo(w / 2, fold);
  ctx.lineTo(w / 2 - Math.min(0.35, w * 0.3), fold + 0.18);
  ctx.lineTo(w / 2, fold + 0.22);
  ctx.stroke();
}

function withA(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

/**
 * Рисует объект в мировых координатах.
 * @param r — рендерер (для толщины линий в пикселях); может быть null (иконки каталога)
 */
export function drawItemSymbol(ctx, item, lineWidth, { alpha = 1, px = null } = {}) {
  if (MEP_SYMBOLS[item.type]) return drawMepSymbol(ctx, item, lineWidth, px, alpha);
  ctx.save();
  ctx.translate(item.x, item.y);
  ctx.rotate(((item.rotation || 0) * Math.PI) / 180);
  ctx.globalAlpha *= alpha;
  ctx.lineWidth = lineWidth;
  ctx.fillStyle = itemFill(item.color || '#c9c3b8');
  ctx.strokeStyle = THEME.itemStroke;
  // у видов одного предмета (навесы, козырьки, ограждения, ворота) значок общий
  const fn = SYMBOLS[item.type] || SYMBOLS[catalogItem(item.type)?.family] || SYMBOLS.box;
  fn(ctx, item.w, item.d, item.color || '#8dbb6e', (key) => itemProp(item, key), item);
  ctx.restore();
}

export function hasSymbol(type) {
  return !!SYMBOLS[type] || !!MEP_SYMBOLS[type] || !!SYMBOLS[catalogItem(type)?.family];
}
