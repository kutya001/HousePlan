/**
 * Едущие машины вокруг взгляда: по одной сетке копий на вид, ночью — фары. Куда едут — geometry/cityTraffic.js.
 * Кадры идут, только пока машины видно; на медленном компьютере и вдали от улиц движение замирает.
 */
import * as THREE from 'three';
import { CARS } from '../../geometry/cityCars.js';
import { CAR_COLORS, itemTris } from '../../geometry/cityStreetModels.js';
import { Traffic, trafficNet } from '../../geometry/cityTraffic.js';
import { haloMap } from './CityStreets.js';

const LEVELS = { low: 0, coarse: 10, medium: 30, high: 48 };
const REACH = 300; // м: машины — в таком круге
const HIGH = 420; // м: с такой высоты движение уже не разглядеть
const HEAVY = 45; // мс на кадр: такому компьютеру не до движения
const REST = 60000; // мс: на столько тогда замираем
const PAINT = { bus: ['#3f8a4d', '#4a7fb5', '#d8d9d4'], minibus: ['#f0f1ee', '#e9eae6', '#e8c548'], van: ['#eceeec', '#c9cdd0'] };

export class CityTraffic {
  /** @param city — CityView3D; quality — low, coarse, medium, high */
  constructor(city, quality) {
    this.city = city;
    this.on = true;
    this.max = LEVELS[quality] ?? LEVELS.medium;
    this.sim = new Traffic({ count: this.max, reach: REACH });
    this.group = new THREE.Group();
    this.group.name = 'traffic';
    city.root.add(this.group);
    if (!this.max) return;
    this.paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.1 });
    this.meshes = Object.fromEntries(
      Object.keys(CARS).map((kind) => {
        const m = new THREE.InstancedMesh(city.geometryOf([itemTris(kind)]), this.paint, this.max);
        m.setColorAt(0, new THREE.Color());
        // тени нет: карта теней стоит, пока стоит взгляд, и тень отставала бы от машины
        Object.assign(m, { count: 0, frustumCulled: false, receiveShadow: true, raycast: () => {} });
        this.group.add(m);
        return [kind, m];
      }),
    );
    this.lamps = new THREE.Points(
      new THREE.BufferGeometry(),
      new THREE.PointsMaterial({ map: haloMap(), size: 1.5, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    this.lamps.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.max * 12), 3));
    this.lamps.geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.max * 12), 3));
    Object.assign(this.lamps, { frustumCulled: false, raycast: () => {} });
    this.group.add(this.lamps);
  }

  setNight(on) {
    this.night = on;
  }

  /** Выключатель. */
  set(on) {
    this.on = on;
    this._net = null;
    this.sim.setNet({ ways: [], nodes: new Map() });
    if (!on) this.group.visible = false;
    this.city.redraw();
  }

  /** Улицы вокруг глаза поменялись — новая сеть. */
  _streets(eye) {
    const { doc } = this.city;
    const tiles = [...doc.tiles.values()].filter(
      (t) => eye.x > t.x - REACH && eye.z > t.y - REACH && eye.x < t.x + t.size + REACH && eye.z < t.y + t.size + REACH,
    );
    const key = tiles
      .map((t) => `${t.key}.${t.rev || 0}`)
      .sort()
      .join();
    if (key === this._net) return;
    this._net = key;
    this.sim.setNet(trafficNet(tiles));
  }

  /** Кадр. @returns {boolean} машины едут — нужен следующий кадр */
  update(now) {
    const ms = now - (this._now ?? now);
    this._now = now;
    if (!this.on || !this.max || !this.city.settled) return false;
    const eye = this.city.camera.position;
    const seen = eye.y - this.city.ground(eye.x, eye.z) < HIGH && !this.city.walk.within;
    this._pace = (this._pace || 16) * 0.92 + Math.min(200, ms) * 0.08;
    // после паузы пробуем снова: тормозила, может быть, стройка города
    if (this._pace > HEAVY && now > (this._rest || 0) + REST * 1.2) this._rest = now;
    if (!seen || (this._rest && now < this._rest + REST)) return false;
    this._streets(eye);
    const p = this.city.walking ? this.city.walk.ctrl.pos : null;
    this.sim.step(Math.min(0.1, ms / 1000), { x: eye.x, y: eye.z }, p && { x: p.x, y: p.z });
    this._draw();
    return this.sim.cars.length > 0;
  }

  _draw() {
    const count = Object.fromEntries(Object.keys(this.meshes).map((k) => [k, 0]));
    const m = new THREE.Matrix4();
    const c = new THREE.Color();
    const [up, side, nose, at] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    const { position, color } = this.lamps.geometry.attributes;
    let n = 0;
    for (const car of this.sim.cars) {
      const { bridge } = car.way;
      const h = (d) => {
        const [x, y] = [car.x + car.ux * d, car.y + car.uy * d];
        return bridge ? this.city[bridge.sunk ? 'tunnels' : 'bridges'].roadOn(bridge, x, y) : this.city.streets.roadAt(x, y);
      };
      const half = CARS[car.kind].L * 0.35;
      nose.set(car.ux, (h(half) - h(-half)) / (half * 2), car.uy).normalize();
      side.set(-car.uy, 0, car.ux);
      up.crossVectors(side, nose);
      m.makeBasis(nose, up, side).setPosition(at.set(car.x, (h(half) + h(-half)) / 2, car.y));
      const mesh = this.meshes[car.kind];
      const i = count[car.kind]++;
      mesh.setMatrixAt(i, m);
      const colors = PAINT[car.kind] || CAR_COLORS;
      mesh.setColorAt(i, c.set(colors[Math.floor(car.tone * colors.length)]));
      if (!this.night) continue;
      const { L, W } = CARS[car.kind];
      for (const [x, y, light] of [
        [L / 2, W * 0.38, [1, 0.94, 0.78]],
        [L / 2, -W * 0.38, [1, 0.94, 0.78]],
        [-L / 2, W * 0.4, [0.75, 0.05, 0.03]],
        [-L / 2, -W * 0.4, [0.75, 0.05, 0.03]],
      ]) {
        position.setXYZ(n, ...at.set(x, 0.68, y).applyMatrix4(m).toArray());
        color.setXYZ(n++, ...light);
      }
    }
    for (const [kind, mesh] of Object.entries(this.meshes)) {
      mesh.count = count[kind];
      mesh.visible = mesh.count > 0;
      mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true;
    }
    this.lamps.geometry.setDrawRange(0, n);
    this.lamps.visible = n > 0;
    position.needsUpdate = color.needsUpdate = true;
    this.group.visible = true;
  }

  dispose() {
    this.group.removeFromParent();
    if (!this.max) return;
    for (const m of Object.values(this.meshes)) {
      m.geometry.dispose();
      m.dispose();
    }
    this.lamps.geometry.dispose();
    this.lamps.material.map?.dispose();
    this.lamps.material.dispose();
    this.paint.dispose();
  }
}
