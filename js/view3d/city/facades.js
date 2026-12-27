/**
 * Фасады города: рисунок окон на 8 шагов × 8 этажей, повторяется по всей стене.
 * Стена белая — цвет здания приходит из вершин. Вторая карта — какие окна горят вечером.
 */
import * as THREE from 'three';
import { rng } from '../random.js';
import { BAYS, FLOORS } from '../../geometry/cityBuilding.js';

const CELL = 96; // точек на одно окно

/** Окно в ячейке: доли ширины и высоты этажа; bars — сколько створок. */
const LOOKS = {
  panel: { x: 0.24, w: 0.52, y: 0.2, h: 0.5, bars: 2, seam: '#a9a69e' },
  brick: { x: 0.27, w: 0.46, y: 0.2, h: 0.52, bars: 2, bricks: true },
  plaster: { x: 0.18, w: 0.64, y: 0.14, h: 0.62, bars: 3, band: '#d6d2c8' },
  glass: { x: 0.03, w: 0.94, y: 0.05, h: 0.8, bars: 2, frame: '#6d7a82' },
  public: { x: 0.2, w: 0.6, y: 0.18, h: 0.6, bars: 3 },
  private: { x: 0.28, w: 0.44, y: 0.2, h: 0.5, bars: 2 },
  industrial: { x: 0.08, w: 0.84, y: 0.1, h: 0.24, bars: 6, frame: '#7d8488' },
};

function paint(look) {
  const L = LOOKS[look];
  const W = CELL * BAYS;
  const H = CELL * FLOORS;
  const [day, night] = [0, 1].map(() => Object.assign(document.createElement('canvas'), { width: W, height: H }));
  const c = day.getContext('2d');
  const n = night.getContext('2d');
  const r = rng(look.length * 977 + look.charCodeAt(0));
  c.fillStyle = '#ffffff';
  c.fillRect(0, 0, W, H);
  n.fillStyle = '#000000';
  n.fillRect(0, 0, W, H);
  if (L.bricks) {
    for (let y = 0; y < H; y += 4) {
      for (let x = (y / 4) % 2 ? -6 : 0; x < W; x += 12) {
        const v = 232 + Math.round(r() * 23);
        c.fillStyle = `rgb(${v},${v - 4},${v - 8})`;
        c.fillRect(x, y, 11, 3);
      }
    }
  }
  for (let f = 0; f < FLOORS; f++) {
    for (let b = 0; b < BAYS; b++) {
      const x0 = b * CELL;
      const y0 = f * CELL;
      if (L.seam) {
        c.strokeStyle = L.seam;
        c.lineWidth = 2;
        c.strokeRect(x0 + 1, y0 + 1, CELL - 2, CELL - 2);
      }
      if (L.band) {
        c.fillStyle = L.band;
        c.fillRect(x0, y0 + CELL - 8, CELL, 8);
      }
      const x = x0 + L.x * CELL;
      const y = y0 + L.y * CELL;
      const w = L.w * CELL;
      const h = L.h * CELL;
      c.fillStyle = L.frame || '#f3f3f0';
      c.fillRect(x - 4, y - 4, w + 8, h + 8);
      const g = c.createLinearGradient(0, y, 0, y + h);
      const k = Math.round(r() * 26);
      g.addColorStop(0, `rgb(${92 + k},${116 + k},${134 + k})`);
      g.addColorStop(1, `rgb(${44 + k},${58 + k},${70 + k})`);
      c.fillStyle = g;
      c.fillRect(x, y, w, h);
      if (r() < 0.45 && look !== 'glass' && look !== 'industrial') {
        // занавеска
        c.fillStyle = `rgba(${226 - k},${218 - k},${202 - k},0.75)`;
        c.fillRect(x, y, w * (0.2 + r() * 0.25), h);
        c.fillRect(x + w * 0.78, y, w * 0.22, h);
      }
      c.fillStyle = L.frame || '#f3f3f0';
      for (let i = 1; i < L.bars; i++) c.fillRect(x + (w * i) / L.bars - 2, y, 4, h);
      if (!L.frame) {
        c.fillStyle = '#c9c6bf';
        c.fillRect(x - 7, y + h + 4, w + 14, 4); // отлив
      }
      if (r() < (look === 'industrial' ? 0.2 : 0.45)) {
        n.fillStyle = ['#ffcf8a', '#ffdca8', '#fff0d2', '#ffc16e'][Math.floor(r() * 4)];
        n.fillRect(x, y, w, h);
        n.fillStyle = '#000000';
        for (let i = 1; i < L.bars; i++) n.fillRect(x + (w * i) / L.bars - 2, y, 4, h);
      }
    }
  }
  return [day, night];
}

/** Материалы города: по одному на облик и общий с цветом в вершинах. */
export class CityMaterials {
  constructor(anisotropy) {
    this.aniso = anisotropy;
    this.walls = new Map();
    this.plain = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 });
    this.night = 0;
  }

  wall(look) {
    const id = LOOKS[look] ? look : 'plaster';
    if (!this.walls.has(id)) {
      const [map, emissiveMap] = paint(id).map((canvas) => {
        const t = new THREE.CanvasTexture(canvas);
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.colorSpace = THREE.SRGBColorSpace;
        t.anisotropy = this.aniso;
        return t;
      });
      const m = new THREE.MeshStandardMaterial({ map, emissiveMap, emissive: '#ffffff', emissiveIntensity: this.night, vertexColors: true, roughness: id === 'glass' ? 0.45 : 0.85, metalness: 0 });
      this.walls.set(id, m);
    }
    return this.walls.get(id);
  }

  setNight(k) {
    this.night = k * 1.1;
    for (const m of this.walls.values()) m.emissiveIntensity = this.night;
  }

  dispose() {
    this.plain.dispose();
    for (const m of this.walls.values()) {
      m.map.dispose();
      m.emissiveMap.dispose();
      m.dispose();
    }
  }
}
