/**
 * Город издалека: рельеф всей карты с её общим видом сверху, горы вокруг и крупные здания простыми
 * коробками. Там, где построены подробные квадраты, эта картинка сама себя вырезает (маска в шейдере),
 * поэтому слои не лежат друг на друге и не мерцают.
 */
import * as THREE from 'three';
import { cityBounds } from '../../model/city.js';

const BLOCK = 10000; // м: земля кусками — лишние за спиной не рисуются
const SKIRT = 60; // м: край города опущен вниз — на стыке с горами, где сетка крупнее, щели не видно
const BIG = 4000; // м: крупные здания — сетками по таким клеткам города: те, что за спиной, не рисуются

export class CityTerrain {
  constructor(meta, ground, { low = false } = {}) {
    this.meta = meta;
    this.ground = ground;
    this.low = low;
    this.group = new THREE.Group();
    const b = (this.box = cityBounds(meta));
    const size = meta.tile;
    this.nx = Math.round((b.maxX - b.minX) / size);
    this.ny = Math.round((b.maxY - b.minY) / size);
    this.i0 = b.minX / size;
    this.j0 = b.minY / size;
    this.mask = new THREE.DataTexture(new Uint8Array(this.nx * this.ny), this.nx, this.ny, THREE.RedFormat);
    this.mask.needsUpdate = true;
    this.uniforms = { cityMask: { value: this.mask }, cityBox: { value: new THREE.Vector4(b.minX, b.minY, b.maxX - b.minX, b.maxY - b.minY) } };
    this.land = this._masked(new THREE.MeshStandardMaterial({ color: '#9aa582', roughness: 1 }), false);
    this.far = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 });
    this.boxes = this._masked(new THREE.MeshLambertMaterial({ vertexColors: true, emissive: '#ffcf8a', emissiveIntensity: 0 }), true);
    this._land();
    this._mountains();
  }

  /** Материал, который пропадает на построенных квадратах: земля — по точке, здание — целиком, по своей середине. */
  _masked(material, whole) {
    material.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.uniforms);
      const head = 'uniform sampler2D cityMask;\nuniform vec4 cityBox;\n';
      const built = (p) => `texture2D(cityMask, (${p} - cityBox.xy) / cityBox.zw).r > 0.5`;
      if (whole) {
        s.vertexShader = `${head}attribute vec2 spot;\n${s.vertexShader}`.replace('#include <project_vertex>', `#include <project_vertex>\nif (${built('spot')}) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);`);
      } else {
        s.vertexShader = `varying vec2 vSpot;\n${s.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\nvSpot = position.xz;');
        s.fragmentShader = `${head}varying vec2 vSpot;\n${s.fragmentShader}`.replace('void main() {', `void main() {\nif (${built('vSpot')}) discard;`);
      }
    };
    material.customProgramCacheKey = () => (whole ? 'city-box' : 'city-land');
    return material;
  }

  /** Отметить построенные квадраты. */
  setBuilt(keys) {
    const d = this.mask.image.data;
    d.fill(0);
    for (const key of keys) {
      const [i, j] = key.split('_').map(Number);
      d[(j - this.j0) * this.nx + (i - this.i0)] = 255;
    }
    this.mask.needsUpdate = true;
  }

  setNight(on) {
    this.boxes.emissiveIntensity = on ? 0.1 : 0;
  }

  /** Общий вид сверху — на землю. */
  setOverview(img, aniso) {
    const map = new THREE.Texture(img);
    if (this.low) {
      map.image = Object.assign(document.createElement('canvas'), { width: img.width / 2, height: img.height / 2 });
      map.image.getContext('2d').drawImage(img, 0, 0, map.image.width, map.image.height);
    }
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = aniso;
    map.needsUpdate = true;
    this.land.map = map;
    this.land.color.set('#ffffff');
    this.land.needsUpdate = true;
  }

  _land() {
    const { near } = this.meta.heights;
    const { box } = this;
    const per = Math.round(BLOCK / near.step);
    for (let bj = 0; bj < near.ny - 1; bj += per) {
      for (let bi = 0; bi < near.nx - 1; bi += per) {
        const g = gridGeometry(near, bi, bj, Math.min(per, near.nx - 1 - bi), Math.min(per, near.ny - 1 - bj), (x, y) => [(x - box.minX) / (box.maxX - box.minX), 1 - (y - box.minY) / (box.maxY - box.minY)]);
        const m = new THREE.Mesh(g, this.land);
        m.receiveShadow = true;
        this.group.add(m);
      }
    }
    // отвес по краю города
    const pos = [];
    const uv = [];
    const edge = (n, at) => {
      for (let i = 0; i < n; i++) {
        const [a, b] = [at(i), at(i + 1)];
        for (const [p, down] of [[a, 0], [b, 0], [b, SKIRT], [a, 0], [b, SKIRT], [a, SKIRT]]) {
          pos.push(p[0], this.ground(p[0], p[1]) - down, p[1]);
          uv.push((p[0] - box.minX) / (box.maxX - box.minX), 1 - (p[1] - box.minY) / (box.maxY - box.minY));
        }
      }
    };
    const { step } = near;
    edge(near.nx - 1, (i) => [box.minX + i * step, box.minY]);
    edge(near.nx - 1, (i) => [box.minX + i * step, box.maxY]);
    edge(near.ny - 1, (i) => [box.minX, box.minY + i * step]);
    edge(near.ny - 1, (i) => [box.maxX, box.minY + i * step]);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    this.rim = new THREE.MeshStandardMaterial({ color: '#a3a481', roughness: 1, side: THREE.DoubleSide });
    this.group.add(new THREE.Mesh(g, this.rim));
  }

  /** Горы и степь вокруг: цвет — по высоте и крутизне. Сам город вырезан. */
  _mountains() {
    const { far } = this.meta.heights;
    const { box } = this;
    const inside = (x, y) => x >= box.minX && y >= box.minY && x < box.maxX && y < box.maxY;
    const g = gridGeometry(far, 0, 0, far.nx - 1, far.ny - 1, null, inside);
    const nor = g.attributes.normal;
    const col = new Float32Array(far.nx * far.ny * 3);
    const steppe = new THREE.Color('#a3a481');
    const meadow = new THREE.Color('#7f9268');
    const rock = new THREE.Color('#827d74');
    const snow = new THREE.Color('#f1f4f7');
    const water = new THREE.Color('#7fa9c4');
    const lake = this.meta.lake ?? -Infinity; // большое озеро за краем карты: высота воды над морем
    const c = new THREE.Color();
    const mix = (v, a, b) => Math.min(1, Math.max(0, (v - a) / (b - a)));
    for (let k = 0; k < far.z.length; k++) {
      const h = far.z[k] + this.meta.base; // над уровнем моря
      const steep = mix(1 - nor.getY(k), 0.08, 0.3);
      c.copy(steppe).lerp(meadow, mix(h, 1100, 1900)).lerp(rock, Math.max(steep * 0.7, mix(h, 2700, 3300)));
      c.lerp(snow, mix(h + ((k * 7919) % 97) * 3, 3300, 3900) * (1 - steep * 0.35));
      if (h <= lake + 0.5) c.copy(water);
      c.toArray(col, k * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.group.add(new THREE.Mesh(g, this.far));
  }

  /** Крупные здания всего города: пять граней на дом. */
  setBuildings(list) {
    const c = new THREE.Color();
    const cells = new Map();
    for (const b of list) {
      const key = `${Math.floor(b.x / BIG)}_${Math.floor(b.y / BIG)}`;
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key).push(b);
    }
    for (const part of cells.values()) {
      const n = part.length * 30;
      const pos = new Float32Array(n * 3);
      const nor = new Float32Array(n * 3);
      const col = new Float32Array(n * 3);
      const spot = new Float32Array(n * 2);
      let k = 0;
      const quad = (p, q, r, s, normal, shade, b) => {
        for (const v of [p, q, r, p, r, s]) {
          pos.set(v, k * 3);
          nor.set(normal, k * 3);
          col.set([c.r * shade, c.g * shade, c.b * shade], k * 3);
          spot.set([b.x, b.y], k * 2);
          k++;
        }
      };
      for (const b of part) {
        const y0 = this.ground(b.x, b.y) - 3;
        const y1 = y0 + 3 + b.h;
        const a = (b.angle * Math.PI) / 180;
        const [ux, uy] = [Math.cos(a), Math.sin(a)];
        const at = (s, t) => [b.x + (ux * s * b.w - uy * t * b.d) / 2, b.y + (uy * s * b.w + ux * t * b.d) / 2];
        const p = [at(-1, -1), at(1, -1), at(1, 1), at(-1, 1)];
        c.set(b.color);
        p.forEach((q, i) => {
          const r = p[(i + 1) % 4];
          const L = Math.hypot(r[0] - q[0], r[1] - q[1]) || 1;
          // окна издалека сливаются со стеной и темнят её
          quad([q[0], y0, q[1]], [q[0], y1, q[1]], [r[0], y1, r[1]], [r[0], y0, r[1]], [(r[1] - q[1]) / L, 0, -(r[0] - q[0]) / L], 0.72, b);
        });
        c.set('#77756f');
        quad([p[0][0], y1, p[0][1]], [p[3][0], y1, p[3][1]], [p[2][0], y1, p[2][1]], [p[1][0], y1, p[1][1]], [0, 1, 0], 1, b);
      }
      const g = new THREE.BufferGeometry();
      for (const [name, data, size] of [['position', pos, 3], ['normal', nor, 3], ['color', col, 3], ['spot', spot, 2]]) g.setAttribute(name, new THREE.BufferAttribute(data, size));
      this.group.add(new THREE.Mesh(g, this.boxes));
    }
  }

  dispose() {
    for (const m of this.group.children) m.geometry.dispose();
    this.land.map?.dispose();
    this.mask.dispose();
    for (const m of [this.land, this.far, this.boxes, this.rim]) m.dispose();
  }
}

/** Кусок сетки высот: от узла (i0, j0), nx × ny клеток. hole(x, y) — клетку с этой середины не строить. */
function gridGeometry(h, i0, j0, nx, ny, uvAt, hole = null) {
  const w = nx + 1;
  const pos = new Float32Array(w * (ny + 1) * 3);
  const nor = new Float32Array(pos.length);
  const uv = uvAt && new Float32Array(w * (ny + 1) * 2);
  const idx = [];
  const z = (i, j) => h.z[Math.min(h.ny - 1, Math.max(0, j)) * h.nx + Math.min(h.nx - 1, Math.max(0, i))];
  for (let j = 0, k = 0; j <= ny; j++) {
    for (let i = 0; i <= nx; i++, k++) {
      const [a, b] = [i0 + i, j0 + j];
      const x = h.x0 + a * h.step;
      const y = h.y0 + b * h.step;
      pos.set([x, z(a, b), y], k * 3);
      // нормаль — по соседям всей сетки, а не куска: на стыках кусков нет шва
      const n = [(z(a - 1, b) - z(a + 1, b)) / (2 * h.step), 1, (z(a, b - 1) - z(a, b + 1)) / (2 * h.step)];
      const l = Math.hypot(...n);
      nor.set([n[0] / l, n[1] / l, n[2] / l], k * 3);
      if (uv) uv.set(uvAt(x, y), k * 2);
      if (i < nx && j < ny && !hole?.(x + h.step / 2, y + h.step / 2)) idx.push(k, k + w, k + 1, k + 1, k + w, k + w + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  if (uv) g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}
