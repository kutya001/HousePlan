/**
 * Фасады города: рисунок окон на 8 шагов × 8 этажей, повторяется по всей стене.
 * Стена белая — цвет здания приходит из вершин, стёкла и рамы свой цвет сохраняют. Кроме цвета у облика ещё три карты:
 * какие окна горят вечером, рельеф (окно утоплено, швы и кирпич видны под косым светом) и блеск — стекло отражает небо.
 */
import * as THREE from 'three';
import { rng } from '../random.js';
import { BAYS, FLOORS } from '../../geometry/cityBuilding.js';
import { WINDOW_CELLS } from '../../geometry/cityFacade.js';

/** Точек на одно окно: чёткость рисунка; relief — во сколько раз мельче карты рельефа и блеска. */
const SHARP = { low: 64, coarse: 96, full: 128 };
const RELIEF = 2;

/** Рисунок облика: bars — сколько створок, frame — цвет рамы; дальше — чем покрыта стена. Место окна — WINDOW_CELLS. */
const LOOKS = {
  panel: { bars: 2, seam: '#a39f95', split: true },
  brick: { bars: 2, bricks: true, split: true },
  plaster: { bars: 3, band: '#d6d2c8', frame: '#4e565c', grain: 9 },
  glass: { bars: 2, frame: '#6d7a82', tinted: true },
  public: { bars: 3, split: true, grain: 7, stone: true },
  private: { bars: 2, split: true, grain: 12 },
  industrial: { bars: 6, frame: '#7d8488', ribs: true },
  curtain: { tinted: true, curtain: true },
};
const CELLS = { ...WINDOW_CELLS, curtain: { x: 0, w: 1, y: 0, h: 1 } };
const WARMTH = ['#ffc983', '#ffd9a3', '#ffe9c6', '#ffb765', '#f4f1e2', '#dfe9f6', '#ffd08f'];

const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
const grey = (v) => `rgb(${v},${v},${v})`;
/** Блеск: красный — берёт ли место цвет здания, зелёный — шероховатость, синий — насколько зеркально. */
const gloss = (tint, rough, mirror) => `rgb(${Math.round(tint * 255)},${Math.round(rough * 255)},${Math.round(mirror * 255)})`;

/** Четыре холста облика: день, ночь, рельеф (серый) и блеск. */
function paint(look, CELL) {
  const L = LOOKS[look];
  const cell = CELLS[look];
  const W = CELL * BAYS;
  const H = CELL * FLOORS;
  const all = [0, 1, 2, 3].map(() => canvas(W, H));
  const [c, n, z, g] = all.map((x) => x.getContext('2d'));
  const r = rng(look.length * 977 + look.charCodeAt(0));
  const k = CELL / 96; // размеры ниже — для клетки в 96 точек
  c.fillStyle = '#ffffff';
  n.fillStyle = '#000000';
  z.fillStyle = grey(190);
  g.fillStyle = gloss(1, 0.9, 0);
  for (const x of [c, n, z, g]) x.fillRect(0, 0, W, H);
  if (L.bricks) bricks(c, z, W, H, k, r);
  if (L.grain) {
    // неровный тон штукатурки: пятна и потёки
    for (let i = 0; i < 900; i++) {
      const v = 255 - Math.round(r() * L.grain);
      c.fillStyle = `rgba(${v},${v - 1},${v - 3},0.5)`;
      c.fillRect(r() * W, r() * H, (4 + r() * 26) * k, (2 + r() * 14) * k);
    }
  }
  if (L.ribs) {
    for (let x = 0; x < W; x += 8 * k) {
      c.fillStyle = '#e3e5e6';
      c.fillRect(x, 0, 3 * k, H);
      z.fillStyle = grey(150);
      z.fillRect(x, 0, 4 * k, H);
    }
  }
  const lit = Array.from({ length: FLOORS }, () => r()); // в офисах свет горит целыми этажами
  for (let f = 0; f < FLOORS; f++) {
    for (let b = 0; b < BAYS; b++) {
      const at = { x0: b * CELL, y0: f * CELL, CELL, k, r, L };
      if (L.curtain) {
        pane(c, n, z, g, at, lit[f]);
        continue;
      }
      wallCell(c, z, at);
      window3(c, n, z, g, look, cell, at, lit[f]);
    }
  }
  return all;
}

function bricks(c, z, W, H, k, r) {
  z.fillStyle = grey(168);
  z.fillRect(0, 0, W, H);
  c.fillStyle = '#d9d2ca';
  c.fillRect(0, 0, W, H);
  const [w, h] = [W / Math.round(W / (12 * k)), H / Math.round(H / (4 * k))];
  for (let j = 0; j * h < H - 0.5; j++) {
    for (let x = j % 2 ? -w / 2 : 0; x < W; x += w) {
      const v = 226 + Math.round(r() * 29);
      c.fillStyle = `rgb(${v},${v - 5},${v - 10})`;
      c.fillRect(x, j * h, w - k, h - k);
      z.fillStyle = grey(186 + Math.round(r() * 10));
      z.fillRect(x, j * h, w - k, h - k);
    }
  }
}

/** Стена вокруг окна: швы панелей, пояс, потёк под окном. */
function wallCell(c, z, { x0, y0, CELL, k, r, L }) {
  if (L.seam) {
    const v = 246 + Math.round(r() * 9); // панели чуть разные по тону
    c.fillStyle = grey(v);
    c.fillRect(x0, y0, CELL, CELL);
    c.strokeStyle = L.seam;
    z.strokeStyle = grey(120);
    c.lineWidth = 2.4 * k;
    z.lineWidth = 4 * k;
    for (const x of [c, z]) x.strokeRect(x0 + k, y0 + k, CELL - 2 * k, CELL - 2 * k);
  }
  if (L.stone) {
    c.fillStyle = 'rgba(120,110,95,0.10)';
    for (let i = 0; i < 4; i++) c.fillRect(x0, y0 + (i * CELL) / 4, CELL, 1.2 * k);
  }
  if (L.band) {
    c.fillStyle = L.band;
    c.fillRect(x0, y0 + CELL - 8 * k, CELL, 8 * k);
    z.fillStyle = grey(220);
    z.fillRect(x0, y0 + CELL - 8 * k, CELL, 8 * k);
  }
}

/** Окно: тень откоса, стекло с отблеском неба, рамы, шторы, отлив; ночью — свет своего тепла. */
function window3(c, n, z, g, look, cell, { x0, y0, CELL, k, r, L }, lit) {
  const [x, y, w, h] = [x0 + cell.x * CELL, y0 + cell.y * CELL, cell.w * CELL, cell.h * CELL];
  const frame = L.frame || '#f1f1ee';
  const wide = 4 * k;
  c.fillStyle = frame;
  c.fillRect(x - wide, y - wide, w + wide * 2, h + wide * 2);
  g.fillStyle = gloss(L.tinted ? 1 : 0, 0.55, 0);
  g.fillRect(x - wide, y - wide, w + wide * 2, h + wide * 2);
  z.fillStyle = grey(205);
  z.fillRect(x - wide, y - wide, w + wide * 2, h + wide * 2);
  // стекло: сверху отражает небо, внизу темнее; в каждом окне глубина своя
  const deep = Math.round(r() * 34);
  const sky = c.createLinearGradient(x, y, x + w * 0.25, y + h);
  sky.addColorStop(0, `rgb(${112 + deep},${138 + deep},${158 + deep})`);
  sky.addColorStop(0.45, `rgb(${70 + deep},${90 + deep},${106 + deep})`);
  sky.addColorStop(1, `rgb(${40 + deep / 2},${52 + deep / 2},${62 + deep / 2})`);
  c.fillStyle = sky;
  c.fillRect(x, y, w, h);
  const home = look !== 'glass' && look !== 'industrial';
  const roll = r();
  if (home) curtains(c, x, y, w, h, roll, r);
  else if (look === 'glass' && roll < 0.35) {
    c.fillStyle = 'rgba(214,218,216,0.4)'; // жалюзи на разной высоте
    c.fillRect(x, y, w, h * (0.15 + r() * 0.5));
  }
  // косой отблеск
  c.save();
  c.beginPath();
  c.rect(x, y, w, h);
  c.clip();
  c.fillStyle = 'rgba(232,242,250,0.13)';
  const s = x + r() * w;
  c.beginPath();
  c.moveTo(s, y);
  c.lineTo(s + w * 0.22, y);
  c.lineTo(s - w * 0.2, y + h);
  c.lineTo(s - w * 0.42, y + h);
  c.fill();
  // тень от верхнего и бокового откосов
  c.fillStyle = 'rgba(18,24,30,0.42)';
  c.fillRect(x, y, w, 4 * k);
  c.fillRect(x, y, 2.5 * k, h);
  c.restore();
  z.fillStyle = grey(96);
  z.fillRect(x, y, w, h);
  g.fillStyle = gloss(L.tinted ? 1 : 0, 0.08 + r() * 0.1, 0.55);
  g.fillRect(x, y, w, h);
  const bars = [];
  for (let i = 1; i < L.bars; i++) bars.push([x + (w * i) / L.bars - 1.6 * k, y, 3.2 * k, h]);
  if (L.split) bars.push([x, y + h * 0.27, w / L.bars, 2.6 * k]); // форточка
  c.fillStyle = frame;
  z.fillStyle = grey(140);
  for (const q of bars) {
    c.fillRect(...q);
    z.fillRect(...q);
  }
  g.fillStyle = gloss(L.tinted ? 1 : 0, 0.55, 0);
  for (const q of bars) g.fillRect(...q);
  if (!L.frame) {
    c.fillStyle = '#bdbab2';
    c.fillRect(x - 7 * k, y + h + 4 * k, w + 14 * k, 3.4 * k); // отлив и тень под ним
    c.fillStyle = 'rgba(70,64,56,0.20)';
    c.fillRect(x - 6 * k, y + h + 7.4 * k, w + 12 * k, 2.4 * k);
    z.fillStyle = grey(245);
    z.fillRect(x - 7 * k, y + h + 3 * k, w + 14 * k, 4 * k);
  }
  const on = look === 'industrial' ? 0.16 : look === 'glass' ? (lit < 0.35 ? 0.85 : 0.18) : 0.42;
  if (r() >= on) return;
  light(n, x, y, w, h, look === 'glass' ? 4 + Math.floor(r() * 2) : Math.floor(r() * WARMTH.length), 0.45 + r() * 0.55);
  if (home && roll < 0.55) {
    n.fillStyle = 'rgba(60,30,10,0.45)'; // свет сквозь шторы
    n.fillRect(x, y, w * 0.26, h);
    n.fillRect(x + w * 0.78, y, w * 0.22, h);
  }
  n.fillStyle = '#000000';
  for (const q of bars) n.fillRect(...q);
}

/** Шторы, тюль или рулонная штора. */
function curtains(c, x, y, w, h, roll, r) {
  if (roll > 0.72) return;
  const v = Math.round(r() * 26);
  const tone = r() < 0.75 ? `${228 - v},${220 - v},${206 - v}` : [`186,120,104`, `128,150,128`, `150,140,170`][Math.floor(r() * 3)];
  if (roll < 0.3) {
    c.fillStyle = `rgba(${tone},0.72)`;
    const a = w * (0.14 + r() * 0.2);
    c.fillRect(x, y, a, h);
    c.fillRect(x + w - a * 0.9, y, a * 0.9, h);
    c.fillStyle = 'rgba(60,55,50,0.16)'; // складки
    for (let i = 1; i < 4; i++) {
      c.fillRect(x + (a * i) / 4, y, w * 0.012, h);
      c.fillRect(x + w - (a * 0.9 * i) / 4, y, w * 0.012, h);
    }
  } else if (roll < 0.55) {
    c.fillStyle = `rgba(240,240,236,${0.26 + r() * 0.25})`;
    c.fillRect(x, y, w, h);
  } else {
    c.fillStyle = `rgba(${tone},0.8)`;
    c.fillRect(x, y, w, h * (0.2 + r() * 0.55));
  }
}

/** Свет в окне: ярче у потолка. */
function light(n, x, y, w, h, tone, power) {
  const c = new THREE.Color(WARMTH[tone % WARMTH.length]);
  const css = (k) => `rgb(${[c.r, c.g, c.b].map((v) => Math.round(255 * Math.min(1, (v * k) ** (1 / 2.2)))).join()})`;
  const glow = n.createLinearGradient(0, y, 0, y + h);
  glow.addColorStop(0, css(power));
  glow.addColorStop(1, css(power * 0.45));
  n.fillStyle = glow;
  n.fillRect(x, y, w, h);
}

/** Клетка навесного витража: панель стекла, внизу — непрозрачная полоса перекрытия, по краям — тонкие швы. */
function pane(c, n, z, g, { x0, y0, CELL, k, r }, lit) {
  const v = 214 + Math.round(r() * 41); // панели отражают чуть по-разному
  const glass = c.createLinearGradient(0, y0, 0, y0 + CELL);
  glass.addColorStop(0, `rgb(${v},${v},${v})`);
  glass.addColorStop(1, `rgb(${v - 34},${v - 32},${v - 28})`);
  c.fillStyle = glass;
  c.fillRect(x0, y0, CELL, CELL);
  g.fillStyle = gloss(1, 0.05 + r() * 0.05, 0.86);
  g.fillRect(x0, y0, CELL, CELL);
  const band = CELL * 0.2;
  c.fillStyle = 'rgba(52,64,74,0.42)';
  c.fillRect(x0, y0 + CELL - band, CELL, band);
  g.fillStyle = gloss(1, 0.3, 0.6);
  g.fillRect(x0, y0 + CELL - band, CELL, band);
  if (r() < 0.3) {
    c.fillStyle = 'rgba(235,238,236,0.22)'; // жалюзи
    c.fillRect(x0, y0, CELL, CELL * (0.2 + r() * 0.5));
  }
  // наклон панелей на доли градуса: отражение неба не сплошное
  z.fillStyle = grey(186 + Math.round(r() * 8));
  z.fillRect(x0, y0, CELL, CELL);
  for (const [x, y, w, h] of [[x0, y0, 2 * k, CELL], [x0 + CELL - 2 * k, y0, 2 * k, CELL], [x0, y0 + CELL - band, CELL, 2 * k], [x0, y0 + CELL - 2 * k, CELL, 2 * k]]) {
    c.fillStyle = 'rgba(30,38,44,0.75)';
    c.fillRect(x, y, w, h);
    z.fillStyle = grey(225);
    z.fillRect(x, y, w, h);
  }
  if (r() < (lit < 0.55 ? 0.75 : 0.2)) light(n, x0 + 2 * k, y0 + 2 * k, CELL - 4 * k, CELL - band - 2 * k, 3 + Math.floor(r() * 4), 0.35 + r() * 0.45);
}

/** Рельеф по серому холсту → карта нормалей; края сходятся с краями: рисунок повторяется. */
function normals(src, strength) {
  const out = canvas(src.width / RELIEF, src.height / RELIEF);
  const { width: w, height: h } = out;
  const ctx = out.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(src, 0, 0, w, h);
  const im = ctx.getImageData(0, 0, w, h);
  const z = new Float32Array(w * h);
  for (let i = 0; i < z.length; i++) z[i] = im.data[i * 4] / 255;
  for (let y = 0, i = 0; y < h; y++) {
    const [up, down] = [((y + h - 1) % h) * w, ((y + 1) % h) * w];
    for (let x = 0; x < w; x++, i++) {
      const dx = (z[y * w + ((x + w - 1) % w)] - z[y * w + ((x + 1) % w)]) * strength;
      const dy = (z[down + x] - z[up + x]) * strength; // на холсте y — вниз, в карте нормалей — вверх
      const l = Math.hypot(dx, dy, 1);
      im.data[i * 4] = (dx / l) * 127 + 128;
      im.data[i * 4 + 1] = (dy / l) * 127 + 128;
      im.data[i * 4 + 2] = (1 / l) * 127 + 128;
    }
  }
  ctx.putImageData(im, 0, 0);
  return out;
}

function smaller(src) {
  const out = canvas(src.width / RELIEF, src.height / RELIEF);
  out.getContext('2d').drawImage(src, 0, 0, out.width, out.height);
  return out;
}

/** Материалы города: по одному на облик и общий с цветом в вершинах. */
export class CityMaterials {
  /** @param level — 'low' (без отражений и рельефа), 'coarse' (телефон) или 'full' */
  constructor(anisotropy, level = 'full') {
    this.aniso = anisotropy;
    this.level = level;
    this.rich = level !== 'low';
    this.walls = new Map();
    this.glow = { value: 0 };
    this.plain = this._shiny(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 }));
    this.night = 0;
  }

  /**
   * Общий материал: рисунка у него нет, поэтому в uv вершин лежат блеск и свечение (cityDetails.shiny):
   * стекло светится тепло, вывеска — своим цветом;
   * стекло витрин и вывески рисуются вместе со всем остальным, одним вызовом.
   */
  _shiny(material) {
    material.onBeforeCompile = (s) => {
      s.uniforms.cityGlow = this.glow;
      s.vertexShader = `varying vec2 vShine;\n${s.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\nvShine = uv;');
      s.fragmentShader = `uniform float cityGlow;\nvarying vec2 vShine;\n${s.fragmentShader}`
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.07, vShine.x);')
        .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>\nmetalnessFactor = ${this.rich ? '0.6' : '0.0'} * vShine.x;`)
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += (mix(vColor.rgb, vec3(0.9, 0.62, 0.34), vShine.x * 0.8) + 0.05) * vShine.y * cityGlow;');
    };
    material.customProgramCacheKey = () => `city-shiny-${this.rich}`;
    return material;
  }

  _texture(source, color) {
    const t = new THREE.CanvasTexture(source);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    if (color) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = this.aniso;
    return t;
  }

  /** @param look — облик или 'curtain' — навесной витраж */
  wall(look) {
    const id = LOOKS[look] ? look : 'plaster';
    if (!this.walls.has(id)) {
      const [day, night, relief, shine] = paint(id, SHARP[this.level] || SHARP.full);
      const glassy = id === 'glass' || id === 'curtain';
      const m = new THREE.MeshStandardMaterial({
        map: this._texture(day, true),
        emissiveMap: this._texture(night, true),
        emissive: '#ffffff',
        emissiveIntensity: this.night,
        vertexColors: true,
        roughness: this.rich ? 1 : glassy ? 0.45 : 0.85,
        metalness: this.rich ? 1 : 0,
      });
      if (this.rich) {
        m.normalMap = this._texture(normals(relief, id === 'curtain' ? 1.2 : 2.4), false);
        m.roughnessMap = m.metalnessMap = this._texture(smaller(shine), false);
        // цвет здания красит стену, а не рамы и стёкла
        m.onBeforeCompile = (s) => {
          s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', 'diffuseColor.rgb *= mix(vec3(1.0), vColor.rgb, texture2D(roughnessMap, vRoughnessMapUv).r);');
        };
        m.customProgramCacheKey = () => 'city-wall';
      }
      this.walls.set(id, m);
    }
    return this.walls.get(id);
  }

  setNight(k) {
    this.night = k * 1.25;
    this.glow.value = k * 1.4;
    for (const m of this.walls.values()) m.emissiveIntensity = this.night;
  }

  dispose() {
    this.plain.dispose();
    for (const m of this.walls.values()) {
      for (const k of ['map', 'emissiveMap', 'normalMap', 'roughnessMap']) m[k]?.dispose();
      m.dispose();
    }
  }
}
