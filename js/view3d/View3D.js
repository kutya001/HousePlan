/**
 * 3D-просмотр: орбитальная камера, прогулка манекеном (от третьего и первого лица),
 * открывание дверей, выбор объектов кликом, подсветка выделения, тени.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CharacterMode } from './character/CharacterMode.js';
import { DoorAnimator } from './doors.js';
import { buildScene, disposeTree, applyCutaway, isShown } from './SceneBuilder.js';
import { siteGeo, solarPosition, azimuthVector } from '../geometry/sun.js';
import { highlighted } from './materials.js';
import { Lamps } from './lamps.js';
import { EditCard } from './EditCard.js';
import { Placer3D } from './Placer3D.js';
import { Batcher } from './batcher.js';
import { StoreyCopies } from './storeyCopies.js';
import { PartCache } from './PartCache.js';
import { WarmUp } from './warmup.js';
import { Pace } from './pace.js';
import { HiddenObjects } from './HiddenObjects.js';
import { Mirrors } from './mirrors.js';
import { applyXray } from './xray.js';
import { Ruler3D } from './Ruler3D.js';
import { onPhotoLoaded, forgetPhotos, setPhotoAnisotropy } from './photoMaterial.js';
import { Sky } from './sky.js';
import { buildMountains, setMountainLight } from './scenery.js';
import { setQuality, getQuality } from './materials.js';
import { applyDaylight, setDaylight, daylightAtPoint } from './daylight.js';
import { setTextureAnisotropy } from './textures.js';
import { onModelLoaded } from './models.js';
import { levelElevation, levelTop, repeatOf, getEntity, SITE_LEVEL, groundLevel } from '../model/project.js';
import { isLift } from '../geometry/lift.js';

/** Объект проекта, которому принадлежит сетка. */
function refOf(o) {
  while (o && !o.userData.ref) o = o.parent;
  return o?.userData.ref || null;
}

/** Яркость кадра на улице. */
const EXPOSURE = 1.1;

export class View3D {
  constructor(app, container) {
    this.app = app;
    this.container = container;
    this.visible = false;
    this.dirty = true;
    this.framedOnce = false;

    // у ноутбука часто две видеокарты: без просьбы браузер берёт слабую встроенную
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    // на телефонах ограничиваем плотность — плавнее и экономнее
    renderer.setPixelRatio(Math.min(app.state.coarse ? 1.5 : 2, window.devicePixelRatio || 1));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    // нейтральная передача: цвета такие, как выбраны в свойствах, белое — белое, яркое не «выгорает»
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.toneMappingExposure = EXPOSURE;
    renderer.domElement.className = 'view3d-canvas';
    container.appendChild(renderer.domElement);
    this.renderer = renderer;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#dde7ee');
    // дымка нарастает плавно (экспоненциально): ближний участок чистый, перелески вдали тают
    scene.fog = new THREE.FogExp2('#dde7ee', 0.0042);
    this.scene = scene;

    this.sky = new Sky(renderer, scene);
    // горы на горизонте — часть неба, от проекта не зависят
    this.mountains = buildMountains();
    scene.add(this.mountains);
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.1, 2000);
    this.camera.position.set(22, 18, 26);

    const hemi = new THREE.HemisphereLight('#f4f8fc', '#8d8a7f', 1.05);
    scene.add(hemi);
    this.hemi = hemi;
    this._sunDir = new THREE.Vector3(30, 50, 22).normalize();
    this.night = 0; // 0 — день, 1 — ночь (для светильников)
    const sun = new THREE.DirectionalLight('#fff3e0', 2.6);
    sun.position.set(30, 45, 20);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.02;
    scene.add(sun);
    scene.add(sun.target);
    this.sun = sun;

    this.controls = new OrbitControls(this.camera, renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.12;
    this.controls.maxPolarAngle = Math.PI * 0.495;
    this.controls.minDistance = 1;
    this.controls.maxDistance = 400;
    this.controls.screenSpacePanning = true;

    this.doors = new DoorAnimator();
    this.character = new CharacterMode(this);
    this.hidden = new HiddenObjects(this);
    this.lamps = new Lamps(this);
    this.batcher = new Batcher();
    this.storeys = new StoreyCopies(this); // повторы типового этажа
    this.parts = new PartCache(); // готовые части сцены: пересобирается только изменившееся
    this.mirrors = new Mirrors(this);
    this.warm = new WarmUp(this);
    this.pace = new Pace(() => this.resize());
    // тени пересчитываем, только когда в сцене что-то сдвинулось, а не на каждый поворот камеры
    renderer.shadowMap.autoUpdate = false;
    this.placer = new Placer3D(app, this);
    this.edit = new EditCard(app, this);
    this.ruler = new Ruler3D(app, this);
    onPhotoLoaded(() => (this._forceDraw = true));
    // своя модель догрузилась из хранилища — пересобрать сцену
    onModelLoaded(() => this.invalidate(60));

    this.root = null;
    this.refMeshes = new Map();
    this.highlightedMeshes = [];
    this._last = performance.now();

    this._bindEvents();
    const bus = app.bus;
    // кадр перерисовывается, когда что-то меняется: камера, проект, настройки, выделение.
    // Движение мыши само по себе — нет: иначе 3D рисовалось без остановки, пока чертят на плане.
    // В покое — раз в полсекунды: видеокарта не греется впустую (обработка кадра тяжёлая)
    this._forceDraw = true;
    this._lastDraw = 0;
    this._lastSig = '';
    for (const ev of ['project:changed', 'settings:changed', 'selection:changed', 'level:changed']) bus.on(ev, () => (this._forceDraw = true));
    // во время перетаскивания пересобираем реже — план остаётся отзывчивым
    bus.on('project:changed', ({ reason }) => this.invalidate(reason === 'gesture' ? 160 : 30));
    // разрез по этажу — видимость готовых групп, без пересборки
    bus.on('level:changed', () => this.applyCutaway());
    bus.on('settings:changed', ({ key }) => {
      if (key.startsWith('sun') || key === 'windowGlow') this.applySun();
      if (key === 'cutaway') this.applyCutaway();
      if (key === 'mepView') {
        this.applySun();
        this.invalidate();
      }
      if (['roofs3d', 'edges', 'furniture3d', 'textures'].includes(key) || key.startsWith('layer_')) this.invalidate();
      if (key === 'shadows') {
        this.renderer.shadowMap.enabled = !!app.state.settings.shadows;
        this.invalidate();
      }
      if (key === 'quality') {
        this.applyQuality();
        this.invalidate();
      }
      if (key === 'ao' || key === 'fx') this._syncPost();
    });
    bus.on('selection:changed', () => this._applyHighlight());

    this._resizeObserver = new ResizeObserver(() => this.resize());
    this._resizeObserver.observe(container);
    this.renderer.shadowMap.enabled = !!app.state.settings.shadows;
    this.applyQuality();
    this.applySun();
    this._loop = this._loop.bind(this);
  }

  /**
   * Качество графики (Настройки): «быстрое» — для слабых телефонов, «высокое» — чёткие
   * тени и полное разрешение. Среднее — по умолчанию.
   */
  applyQuality() {
    const q = this.app.state.settings.quality || 'medium';
    this.pace.reset();
    this.renderer.shadowMap.type = q === 'low' ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
    const size = q === 'low' ? 1024 : q === 'high' ? 4096 : 2048;
    const shadow = this.sun.shadow;
    if (shadow.mapSize.x !== size) {
      shadow.mapSize.set(size, size);
      shadow.map?.dispose();
      shadow.map = null;
    }
    shadow.radius = q === 'high' ? 2.5 : 1.5;
    this.sky.setEnv(q !== 'low');
    setQuality(q);
    // рисунки под углом — до 16× анизотропии, сколько даёт видеокарта; на «Быстро» — 2×
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy?.() || 4;
    setTextureAnisotropy(q === 'low' ? Math.min(2, maxAniso) : Math.min(q === 'high' ? 16 : 8, maxAniso));
    setPhotoAnisotropy(q === 'low' ? 2 : Math.min(8, maxAniso));
    this.renderer.shadowMap.needsUpdate = true;
    if (this.visible) this.resize();
    this._syncPost();
  }

  /** Плотность точек: по качеству, размеру окна и тому, успевает ли компьютер (pace.js). */
  _ratio(w, h) {
    const q = this.app.state.settings.quality || 'medium';
    const { coarse } = this.app.state;
    const cap = q === 'low' ? 1 : q === 'high' ? (coarse ? 2 : 2.5) : coarse ? 1.5 : 2;
    // большой экран: не больше 4 млн точек (на «Высокой» — 8), дальше разницы не видно
    const fit = Math.sqrt((q === 'high' ? 8e6 : 4e6) / (w * h));
    return Math.min(cap, window.devicePixelRatio || 1, fit) * (q === 'medium' ? this.pace.scale : 1);
  }

  /**
   * Обработка кадра: затенение в углах и «киношная» обработка (свечение, цвет, виньетка) —
   * на компьютере при обычной и высокой графике (Настройки → 3D). Модуль грузится, только когда нужен.
   */
  _syncPost() {
    const st = this.app.state;
    const s = st.settings;
    const want = { ao: s.ao !== false, fx: s.fx !== false };
    const allowed = (s.quality || 'medium') !== 'low' && !st.coarse && !this._postFailed;
    if (!allowed || (!want.ao && !want.fx)) {
      this.post?.dispose();
      this.post = null;
      return;
    }
    if (this.post && this.post.opts.ao === want.ao && this.post.opts.fx === want.fx) return;
    if (this._postLoading) {
      this._postAgain = true;
      return;
    }
    this._postLoading = import('./postfx.js')
      .then(({ PostFX }) => {
        this._postLoading = null;
        this.post?.dispose();
        this.post = null;
        // пока грузилось, настройки могли поменять
        const cur = this.app.state.settings;
        if ((cur.quality || 'medium') !== 'low' && (cur.ao !== false || cur.fx !== false)) {
          this.post = new PostFX(this.renderer, this.scene, this.camera, { ao: cur.ao !== false, fx: cur.fx !== false, detail: cur.quality === 'high' ? 1 : 0.6 });
          this.post.setNight(this.night || 0);
          this.resize();
        }
        if (this._postAgain) {
          this._postAgain = false;
          this._syncPost();
        }
      })
      .catch((err) => {
        this._postLoading = null;
        this._postFailed = true;
        console.warn('Обработка кадра недоступна', err);
      });
  }

  /** Кадр: через обработку, если она есть, иначе — обычный рендер. */
  _draw() {
    this.sky.setPost(!!this.post);
    this.batcher.sync();
    if (getQuality() !== 'low' && !this.app.state.coarse) this.mirrors.render();
    else if (this.mirrors.active.length) this.mirrors.off();
    this.batcher.sync(); // у зеркала мог смениться материал
    if (this.post) {
      try {
        this.post.render();
        return;
      } catch (err) {
        // видеокарта не справилась — дальше без обработки
        console.warn('Обработка кадра выключена', err);
        this._postFailed = true;
        this.post.dispose();
        this.post = null;
      }
    }
    this.renderer.render(this.scene, this.camera);
  }

  setVisible(v) {
    const was = this.visible;
    this.visible = v;
    this.edit?.render();
    if (v) {
      this.resize();
      if (this.dirty) this.rebuild();
      if (!this.framedOnce) {
        this.frame();
        this.framedOnce = true;
      }
      // цикл отрисовки один: повторный вызов не запускает второй (иначе сцена рисуется N раз за кадр)
      if (!was) {
        this._last = performance.now();
        requestAnimationFrame(this._loop);
      }
    } else if (this.walking) this.character.stop();
  }

  get walking() {
    return this.character.active;
  }

  invalidate(delay = 30) {
    this.dirty = true;
    if (this.visible) {
      clearTimeout(this._rebuildTimer);
      this._rebuildTimer = setTimeout(() => this.rebuild(), delay);
    }
  }

  /** Объединить сетки (batcher.js) — сразу: мелкие исходные тогда вовсе не грузятся в видеокарту. */
  _batch() {
    const moving = new Set();
    for (const parts of this.doors.nodes.values()) for (const p of parts) moving.add(p.node);
    this.batcher.build(this.root, moving);
    this.storeys.build(this.root);
    const s = this.app.state;
    applyCutaway(this.root, this.app.project, s.activeLevelId, s.settings.cutaway || this.character.cutaway);
  }

  /** В разрезе и без крыш комнаты открыты небу: свет от окон — вполсилы. */
  _syncDaylight() {
    const s = this.app.state.settings;
    setDaylight(getQuality() === 'low' ? 0 : !this.walking && (s.cutaway || !s.roofs3d) ? 0.35 : 1);
  }

  /** «Глаз» привыкает к комнате: внутри кадр плавно светлеет, на улице возвращается. */
  _adaptEye(dt) {
    const want = EXPOSURE * (getQuality() === 'low' ? 1 : 1 + (this.character.cutaway ? 0.25 : 0.95) * (1 - daylightAtPoint(this.camera.position)) * (1 - this.night));
    const cur = this.renderer.toneMappingExposure;
    if (Math.abs(want - cur) < 0.004) return;
    this.renderer.toneMappingExposure = cur + (want - cur) * Math.min(1, dt * 3);
    this._forceDraw = true;
  }

  /** Показать / скрыть этажи выше активного (кнопка «Разрез» и прогулка). */
  applyCutaway() {
    this._forceDraw = true;
    if (!this.root) return;
    const s = this.app.state;
    applyCutaway(this.root, this.app.project, s.activeLevelId, s.settings.cutaway || this.character.cutaway);
    this.storeys.sync();
    this._solid = null;
    this._syncDaylight();
    this.character.cam?.resetFade();
    this.lamps?._assign();
  }

  // ── Типовой этаж ───────────────────────────────────────────────────────

  /** Который из повторов этажа сейчас настоящий: с кликом, дверями и мебелью. */
  storeyOf(levelId) {
    return this.storeys.of(levelId);
  }

  /** Высота пола этажа, с которым сейчас работают: у типового — активного повтора. */
  floorOf(levelId) {
    return levelElevation(this.app.project, levelId) + this.storeys.lift(levelId);
  }

  /** Сделать активным другой повтор типового этажа. */
  setStorey(levelId, k) {
    const was = this.storeyOf(levelId);
    this.storeys.current.set(levelId, Math.max(0, k));
    if (this.storeyOf(levelId) === was) return;
    this._forceDraw = true;
    this.app.bus.emit('storey:changed', { levelId, storey: this.storeyOf(levelId) });
    if (!this.root || this.dirty) return;
    this.mirrors.off();
    this.storeys.sync();
    this._solid = null;
    this.doors.at(this._doorStoreys());
    this.mirrors.collect(this.root);
    this.lamps._assign();
    this.character.cam?.resetFade();
  }

  /** Двери и лифты типовых этажей → повтор, на котором они сейчас: на соседнем они закрыты. */
  _doorStoreys() {
    const { project } = this.app;
    const out = new Map();
    for (const { level } of this.storeys.levels) {
      const k = this.storeyOf(level.id);
      const walls = new Set(project.walls.filter((w) => w.levelId === level.id).map((w) => w.id));
      for (const o of project.openings) if (walls.has(o.wallId)) out.set(o.id, k);
      for (const it of project.items) if (it.levelId === level.id && isLift(it)) out.set(it.id, k);
    }
    return out;
  }

  /**
   * Сетки не дальше reach от точки — по ним камера прогулки ищет стены перед собой. Лучу не нужно
   * каждый кадр обходить весь дом и участок.
   */
  near(p, reach = 11) {
    if (!this._solid) {
      this._solid = [];
      this.root.updateMatrixWorld(true);
      this.root.traverse((o) => {
        if (!o.isMesh || o.userData.batch || o.isInstancedMesh) return;
        if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
        // с готовой коробкой луч отсеивает сетку сразу, не перебирая её треугольники
        if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
        this._solid.push({ o, s: o.geometry.boundingSphere.clone().applyMatrix4(o.matrixWorld) });
      });
      for (const o of this.storeys.slabs()) this._solid.push({ o, s: o.geometry.boundingSphere.clone().applyMatrix4(o.matrixWorld) });
    }
    return this._solid.filter(({ s }) => s.center.distanceTo(p) < s.radius + reach).map((x) => x.o);
  }

  /** Снять с сеток всё временное — подсветку, прозрачность, отражения: они могут пойти в новую сцену. */
  _unmark() {
    for (const m of this.highlightedMeshes) m.material = m.userData.baseMaterial;
    this.highlightedMeshes = [];
    this.character.cam?.resetFade();
    this.mirrors.off();
    this.placer.showOriginal();
    this.edit.resetMove();
  }

  rebuild() {
    this._forceDraw = true;
    this.dirty = false;
    const { state, project } = this.app;
    const s = state.settings;
    this._unmark();
    this.storeys.release();
    this.batcher.release();
    // «рентген» перекрашивает сами сетки: такие части назад не берём
    if (s.mepView || this._xray) this.parts.clear();
    this._xray = !!s.mepView;
    const was = this.root;
    this.root = buildScene(project, {
      activeLevelId: state.activeLevelId,
      cutaway: s.cutaway || this.character.cutaway,
      roofs: s.roofs3d,
      furniture: s.furniture3d,
      textures: s.textures !== false,
      layers: s,
      edges: s.edges,
      copies: false,
    }, this.parts);
    // в прежней сцене осталось только то, что не пригодилось
    if (was) {
      this.scene.remove(was);
      disposeTree(was);
    }
    // «рентген» инженерных сетей — вместо обычных материалов
    if (s.mepView) applyXray(this.root, project, s.mepView, this.app.ui.mep.routes());
    else if (getQuality() !== 'low') applyDaylight(this.root, project);
    this._syncDaylight();
    this.scene.add(this.root);
    this.refMeshes.clear();
    this.highlightedMeshes = [];
    this.root.traverse((o) => {
      if (o.isMesh && o.userData.ref) {
        const key = `${o.userData.ref.kind}:${o.userData.ref.id}`;
        if (!this.refMeshes.has(key)) this.refMeshes.set(key, []);
        this.refMeshes.get(key).push(o);
        o.userData.baseMaterial = o.material;
      }
    });
    this.lamps.collect();
    this.applySun(); // и тени подгоняет под дом
    this.doors.attach(this.root);
    this.hidden.apply();
    this.doors.shut(() => this._batch());
    this._fitShadow(); // ещё раз: теперь известна высота с повторами
    this._applyHighlight(); // после копий — иначе подсветка достанется всем повторам
    this.mirrors.collect(this.root);
    this.doors.at(this._doorStoreys());
    this._solid = null;
    this.warm.schedule();
    this.character.onProjectChanged();
    this.edit.onRebuilt();
    // первый дом в пустом проекте — показать его крупно
    const hasWalls = project.walls.length > 0;
    if (hasWalls && this._hadWalls === false) this.frame();
    this._hadWalls = hasWalls;
  }

  /**
   * Точность буфера глубины зависит от отношения far/near: издалека стыки стен и
   * полов начинают «рябить». Ближнюю плоскость отодвигаем вместе с камерой.
   */
  _fitDepth() {
    const cam = this.camera;
    const d = cam.position.distanceTo(this.controls.target);
    const near = Math.min(2, Math.max(0.1, d * 0.02));
    const far = Math.max(400, d * 25);
    if (Math.abs(near - cam.near) / cam.near > 0.15 || Math.abs(far - cam.far) / cam.far > 0.15) {
      cam.near = near;
      cam.far = far;
      cam.updateProjectionMatrix();
    }
  }

  _fitShadow() {
    // габариты построек без участка: плоскость земли (160 м и больше) растягивала тень
    // на всю карту — она выходила размытой и «лесенкой»
    const box = new THREE.Box3();
    for (const ch of this.root.children) if (ch.name !== 'site' && !ch.userData.batch) box.expandByObject(ch);
    for (const e of this.storeys.levels) box.expandByPoint(new THREE.Vector3(e.box.min.x, e.base + e.n * e.step, e.box.min.z));
    if (box.isEmpty()) box.setFromObject(this.root);
    if (box.isEmpty()) return;
    const c = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    // дымка рассчитана на обычный дом: большое здание в ней тонет
    this.scene.fog.density = 0.0042 * Math.min(1, 32 / Math.max(size.x, size.y, size.z));
    // высотка: тень длинная, и солнце надо ставить выше крыши
    const tall = size.y > 40;
    const r = Math.min(tall ? 140 : 80, Math.max(size.x, size.z, size.y) * 0.7 + 5);
    const away = Math.max(80, size.y * 1.2 + 40);
    const cam = this.sun.shadow.camera;
    cam.left = -r;
    cam.right = r;
    cam.top = r;
    cam.bottom = -r;
    cam.near = 1;
    cam.far = tall ? away * 3 : 260;
    cam.updateProjectionMatrix();
    // отступ тени — с точку карты: на «Быстро» карта грубее, и стены покрывались косой штриховкой
    this.sun.shadow.normalBias = Math.min(0.08, Math.max(0.02, ((2 * r) / this.sun.shadow.mapSize.x) * 1.2));
    // низкое солнце даёт длинные тени — свет ставим по направлению на солнце
    const d = this._sunDir.clone();
    if (d.y < 0.08) d.y = 0.08;
    d.normalize().multiplyScalar(away);
    this.sun.position.set(c.x + d.x, c.y + d.y, c.z + d.z);
    this.sun.target.position.set(c.x, 0, c.z);
  }

  /**
   * Солнце по дате и времени (Настройки → «Солнце»): направление света и теней,
   * сумерки и ночь. Без этого — постоянный удобный свет «днём».
   */
  applySun() {
    this._forceDraw = true;
    const st = this.app.state.settings;
    const sky = new THREE.Color('#dde7ee');
    // контрастнее прежнего: солнце сильнее и теплее, рассеянный свет слабее — объём и тени читаются
    let sunI = 2.6;
    let hemiI = 1.25;
    const sunC = new THREE.Color('#fff3e0');
    // отсвет снизу — нейтральный: зелёный от газона красил потолки в комнатах
    const ground = new THREE.Color('#8d8a7f');
    this.night = 0;
    if (st.sunReal) {
      const geo = siteGeo(this.app.project.site);
      const p = solarPosition(geo, st.sunMonth || 6, st.sunDay || 21, st.sunHour ?? 14);
      const hv = azimuthVector(p.azimuth, geo.north);
      const el = p.elevation * (Math.PI / 180);
      this._sunDir.set(hv.x * Math.cos(el), Math.sin(el), hv.y * Math.cos(el)).normalize();
      this.sunInfo = p;
      // день (выше 12°) → сумерки → ночь (ниже −5°)
      const day = Math.max(0, Math.min(1, (p.elevation + 5) / 17));
      this.night = 1 - day;
      sunI = 2.8 * Math.max(0, Math.min(1, p.elevation / 12));
      hemiI = 0.75 + 0.5 * day; // ночью — лунный свет: дом и участок угадываются
      sunC.lerpColors(new THREE.Color('#ff9a5c'), new THREE.Color('#fff3e0'), Math.max(0, Math.min(1, p.elevation / 20)));
      sky.lerpColors(new THREE.Color('#121a27'), new THREE.Color('#dde7ee'), day);
      if (p.elevation > -5 && p.elevation < 8) sky.lerp(new THREE.Color('#e9b08a'), 0.35 * (1 - Math.abs(p.elevation - 1.5) / 6.5));
      ground.lerpColors(new THREE.Color('#2a2e36'), new THREE.Color('#8d8a7f'), day);
    } else {
      this._sunDir.set(30, 50, 22).normalize();
      this.sunInfo = null;
    }
    this.sun.intensity = sunI;
    this.sun.color.copy(sunC);
    this.sun.castShadow = sunI > 0.05 && !!st.shadows && !st.mepView;
    this.hemi.intensity = hemiI;
    this.hemi.groundColor.copy(ground);
    this.hemi.color.lerpColors(new THREE.Color('#8fa6d6'), new THREE.Color('#f4f8fc'), 1 - this.night);
    this.scene.background = sky;
    this.scene.fog.color.copy(sky);
    // купол неба: у горизонта — цвет дымки, к зениту — синева (ночью — почти чёрный)
    const day = 1 - this.night;
    const zenith = new THREE.Color('#070b14').lerp(new THREE.Color('#4a86cc'), day);
    this.sky.set({ zenith, horizon: sky, ground: ground.clone().lerp(sky, 0.35), sunDir: this._sunDir, day });
    const warm = this.sunInfo && this.sunInfo.elevation > -5 && this.sunInfo.elevation < 10 ? 1 - Math.abs(this.sunInfo.elevation - 2.5) / 7.5 : 0;
    setMountainLight(this.mountains, day, Math.max(0, warm));
    if (this.root) this._fitShadow();
    this.lamps?.update(this.night);
    this.post?.setNight(this.night);
    this.app.bus.emit('sun:changed', { info: this.sunInfo, night: this.night });
  }

  _applyHighlight() {
    this._forceDraw = true;
    this.character.cam?.resetFade();
    for (const m of this.highlightedMeshes) m.material = m.userData.baseMaterial;
    this.highlightedMeshes = [];
    for (const ref of this.app.state.selection) {
      for (const m of this.refMeshes.get(`${ref.kind}:${ref.id}`) || []) {
        if (ref.kind === 'site') continue;
        m.material = highlighted(m.userData.baseMaterial);
        this.highlightedMeshes.push(m);
      }
    }
  }

  /** Камера на весь дом (без участка, если дом есть). */
  frame() {
    const { project } = this.app;
    const box = new THREE.Box3();
    const tops = new Map(project.levels.map((l) => [l.id, repeatOf(project, l) > 1 ? levelTop(project, l.id) : 0]));
    for (const w of project.walls) {
      box.expandByPoint(new THREE.Vector3(w.x1, 0, w.y1));
      box.expandByPoint(new THREE.Vector3(w.x2, Math.max(levelElevation(project, w.levelId) + 3, tops.get(w.levelId)), w.y2));
    }
    if (box.isEmpty()) for (const p of project.site.boundary) box.expandByPoint(new THREE.Vector3(p.x, 0, p.y));
    if (box.isEmpty()) box.set(new THREE.Vector3(-10, 0, -10), new THREE.Vector3(10, 3, 10));
    const c = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const r = Math.max(size.x, size.z, size.y * 1.5) * 0.5 + 2;
    const vfov = (this.camera.fov * Math.PI) / 180;
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * this.camera.aspect);
    const distance = (r / Math.sin(Math.min(vfov, hfov) / 2)) * 1.05;
    const dir = new THREE.Vector3(0.62, 0.55, 0.85).normalize();
    this.controls.target.set(c.x, size.y > 15 ? c.y * 0.85 : Math.min(c.y, 2), c.z);
    this.camera.position.copy(this.controls.target).addScaledVector(dir, distance);
    this.controls.update();
  }

  /** Вид сверху. */
  topView() {
    const t = this.controls.target;
    const dist = this.camera.position.distanceTo(t);
    this.camera.position.set(t.x, t.y + dist, t.z + 0.001);
    this.controls.update();
  }

  resize() {
    this._forceDraw = true;
    const rect = this.container.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width));
    const h = Math.max(1, Math.round(rect.height));
    this.renderer.setPixelRatio(this._ratio(w, h));
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = `${w}px`;
    this.renderer.domElement.style.height = `${h}px`;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.post?.setSize(w, h);
  }

  _loop() {
    if (!this.visible) return;
    const now = performance.now();
    const dt = Math.min(0.1, (now - this._last) / 1000);
    this._last = now;
    const doorsMoving = this.doors.update(dt);
    if (this.walking) {
      // в прогулке камера у самых стен — ближняя плоскость маленькая
      if (this.camera.near !== 0.08) {
        this.camera.near = 0.08;
        this.camera.far = 600;
        this.camera.updateProjectionMatrix();
      }
      this.character.update(dt);
    } else {
      this.controls.update();
      this._fitDepth();
    }
    if (this.storeys.sync()) this._forceDraw = true;
    this._adaptEye(dt);
    this.lamps.tick();
    this.edit.tick();
    this.placer.tick();
    this.ruler.tick();
    this.sky.follow(this.camera);
    const e = this.camera.matrixWorld.elements;
    const p = this.camera.projectionMatrix.elements;
    const sig = `${e[0].toFixed(5)},${e[1].toFixed(5)},${e[2].toFixed(5)},${e[8].toFixed(5)},${e[9].toFixed(5)},${e[12].toFixed(4)},${e[13].toFixed(4)},${e[14].toFixed(4)},${p[0].toFixed(5)},${p[5].toFixed(5)}`;
    const busy = doorsMoving || this.walking || sig !== this._lastSig;
    if (this._forceDraw || busy || now - this._lastDraw > 500) {
      if (this._forceDraw || doorsMoving || (this.walking && this.character.stirring) || this.placer.active || this.edit.move) this.renderer.shadowMap.needsUpdate = true;
      this._draw();
      this._forceDraw = false;
      this._lastDraw = now;
      this._lastSig = sig;
    }
    // успевает ли компьютер — судим по камере, которая движется несколько кадров подряд
    this.pace.tick(busy && this._busy ? now - this._tickAt : null);
    this._busy = busy;
    this._tickAt = now;
    requestAnimationFrame(this._loop);
  }

  // ── Прогулка ───────────────────────────────────────────────────────────

  /** Начать прогулку манекеном; at — точка плана на активном этаже. */
  startWalk({ at = null } = {}) {
    if (this.walking) return this.character.teleport(at);
    this.controls.enabled = false;
    this._beforeWalk = { pos: this.camera.position.clone(), target: this.controls.target.clone() };
    this.character.start({ at });
    this.app.bus.emit('walk:changed', { walking: true });
  }

  stopWalk() {
    this.character.stop();
  }

  /** Манекен ушёл: орбитальная камера смотрит туда, где он стоял. */
  onWalkEnd() {
    this.placer.cancel(true);
    this.controls.enabled = true;
    // дом снова виден так, как до прогулки: иначе камера оставалась в комнате под крышей
    this.camera.position.copy(this._beforeWalk.pos);
    this.controls.target.copy(this._beforeWalk.target);
    this.controls.update();
    this.invalidate(0);
    this.app.bus.emit('walk:changed', { walking: false });
  }

  keyDown(ev) {
    if (ev.code === 'Escape' && this.ruler.active) {
      this.ruler.toggle(false);
      return true;
    }
    if (this.placer.active && !ev.ctrlKey && !ev.metaKey) {
      const act = { Escape: () => this.placer.cancel(), KeyR: () => this.placer.rotate(ev.shiftKey ? -90 : 90), KeyQ: () => this.placer.rotate(-15), KeyE: () => this.placer.rotate(15), Enter: () => this.placer.confirm(ev.shiftKey) }[ev.code];
      if (act) {
        act();
        return true;
      }
    }
    if (ev.code === 'Escape' && this.edit.move) {
      this.edit.cancelMove();
      return true;
    }
    return this.character.keyDown(ev);
  }

  keyUp(ev) {
    this.character.keyUp(ev);
  }

  // ── Выбор кликом ───────────────────────────────────────────────────────

  _bindEvents() {
    const el = this.renderer.domElement;
    const { placer, app } = this;
    const track = (ev) => (placer.pointer = { x: ev.clientX, y: ev.clientY });
    // выделенный предмет тянут мышью или пальцем: камера в это время стоит.
    // Слушаем контейнер на погружении — раньше, чем управление камерой
    this.container.addEventListener(
      'pointerdown',
      (ev) => {
        if (ev.target !== el || ev.button !== 0 || placer.active || this.ruler.active || this.character.locked) return;
        const sel = app.state.selection;
        if (sel.length !== 1 || sel[0].kind !== 'item') return;
        const hit = this.pickHit(ev, true);
        if (hit?.ref?.kind !== 'item' || hit.ref.id !== sel[0].id) return;
        const e = getEntity(app.project, 'item', sel[0].id);
        this._dragItem = { id: sel[0].id, x: ev.clientX, y: ev.clientY, pointer: ev.pointerId, grab: { x: hit.point.x - e.x, y: hit.point.z - e.y } };
        this.controls.enabled = false;
        if (this.walking) ev.stopPropagation();
      },
      true,
    );
    window.addEventListener('pointermove', (ev) => {
      const d = this._dragItem;
      if (!d || d.pointer !== ev.pointerId) return;
      track(ev);
      if (!d.on && Math.hypot(ev.clientX - d.x, ev.clientY - d.y) > 6) d.on = placer.startMove(d.id, { origin: 'drag', grab: d.grab });
    });
    const drop = (ev) => {
      const d = this._dragItem;
      if (!d || d.pointer !== ev.pointerId) return;
      this._dragItem = null;
      this.controls.enabled = !this.walking;
      if (!d.on) return;
      this._down = null;
      if (ev.type === 'pointerup') placer.confirm();
      else placer.cancel();
    };
    window.addEventListener('pointerup', drop, true);
    window.addEventListener('pointercancel', drop, true);
    el.addEventListener('pointermove', (ev) => {
      if (ev.pointerType === 'touch') return;
      track(ev);
      // «План и 3D»: предмет, выбранный для плана, можно поставить и в 3D
      const tool = app.editor.tool;
      if (!placer.active && !this._dragItem && !ev.buttons && tool?.id === 'item' && !this.character.locked) placer.start(tool.settings.type, { origin: 'tool' });
    });
    el.addEventListener('pointerleave', () => {
      if (!this._dragItem) placer.pointer = null;
      if (placer.origin === 'tool') placer.cancel();
    });
    // перетаскивание карточки из каталога
    el.addEventListener('dragover', (ev) => {
      if (!app.dragType) return;
      ev.preventDefault();
      track(ev);
      if (!placer.active) placer.start(app.dragType, { origin: 'dnd' });
    });
    el.addEventListener('dragleave', () => placer.origin === 'dnd' && placer.cancel());
    el.addEventListener('drop', (ev) => {
      if (placer.origin !== 'dnd') return;
      ev.preventDefault();
      track(ev);
      if (!placer.confirm()) placer.cancel();
    });
    app.bus.on('tool:changed', () => placer.origin === 'tool' && app.editor.tool?.id !== 'item' && placer.cancel());
    el.addEventListener('pointerdown', (ev) => {
      this._down = { x: ev.clientX, y: ev.clientY };
    });
    el.addEventListener('pointerup', (ev) => {
      if (!this._down || this.walking || ev.button !== 0) return;
      const moved = Math.hypot(ev.clientX - this._down.x, ev.clientY - this._down.y);
      this._down = null;
      if (moved < 4) this._pick(ev);
    });
    el.addEventListener('dblclick', () => {
      if (!this.walking) this.frameSelection();
    });
  }

  /** Открыли файл с фото материалов — достать их заново. */
  reloadPhotos() {
    forgetPhotos();
    this.invalidate();
  }

  /** Объект проекта под курсором (без манекена). */
  pickRef(ev) {
    return this.pickHit(ev, true)?.ref || null;
  }

  /** Точка модели под курсором: { point, object, face, ref }; refOnly — только у объектов проекта. */
  pickHit(ev, refOnly = false) {
    if (!this.root) return null;
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((ev.clientX - rect.left) / rect.width) * 2 - 1, -((ev.clientY - rect.top) / rect.height) * 2 + 1);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, this.camera);
    ray.layers.enableAll();
    const other = this.storeys.hit(ray, (h) => isShown(h.object) && h.object.isMesh && refOf(h.object));
    for (const h of ray.intersectObject(this.root, true)) {
      if (!isShown(h.object) || (!refOnly && !h.object.isMesh)) continue;
      // стена, которую камера прогулки сделала прозрачной, клик не перехватывает
      if (h.object.material?.userData?.fadedFrom) continue;
      if (other && other.hit.distance < h.distance) break;
      let o = h.object;
      while (o && !o.userData.ref) o = o.parent;
      if (o || !refOnly) return Object.assign(h, { ref: o?.userData.ref || null });
    }
    return other ? Object.assign(other.hit, { ref: refOf(other.hit.object), storey: { levelId: other.levelId, k: other.storey } }) : null;
  }

  _pick(ev) {
    if (!this.root) return;
    if (this.ruler.active) return this.ruler.click(ev);
    // объект «в руке»: клик ставит его на место
    // пальцем: касание переносит предмет, ставит кнопка «Поставить» — палец закрывает место
    if (this.placer.active && ev.pointerType === 'touch') return void (this.placer.pointer = { x: ev.clientX, y: ev.clientY });
    if (this.placer.active) return void this.placer.confirm(ev.shiftKey || this.placer.origin === 'tool');
    if (this.edit.move) return this.edit.confirmMove();
    const { state, project } = this.app;
    const hit = this.pickHit(ev, true);
    const ref = hit?.ref;
    if (ref) {
      // клик по повтору типового этажа: теперь настоящий — он
      if (hit.storey && !this.walking) this.setStorey(hit.storey.levelId, hit.storey.k);
      if (ref.kind === 'site') {
        state.clearSelection();
        return;
      }
      const e = getEntity(project, ref.kind, ref.id);
      let levelId = e?.levelId;
      if (ref.kind === 'opening') levelId = getEntity(project, 'wall', e?.wallId)?.levelId;
      if (ref.kind === 'zone' || levelId === SITE_LEVEL) levelId = groundLevel(project).id;
      // во время прогулки этаж задаёт манекен — не переключаем
      if (levelId && levelId !== state.activeLevelId && !this.walking) state.setLevel(levelId);
      state.select(ref, ev.shiftKey);
      return;
    }
    state.clearSelection();
  }

  /** Приблизить камеру к выделенному объекту. */
  frameSelection() {
    const sel = this.app.state.selection[0];
    if (!sel) return this.frame();
    const meshes = this.refMeshes.get(`${sel.kind}:${sel.id}`);
    if (!meshes?.length) return;
    const box = new THREE.Box3();
    for (const m of meshes) box.expandByObject(m);
    const c = box.getCenter(new THREE.Vector3());
    const r = box.getSize(new THREE.Vector3()).length() * 0.5 + 1;
    const dir = this.camera.position.clone().sub(this.controls.target).normalize();
    // предмет в доме — сверху: сбоку его закрыла бы стена
    if (this.app.state.settings.cutaway && sel.kind === 'item') dir.setY(Math.max(dir.y, 1.2)).normalize();
    this.controls.target.copy(c);
    this.camera.position.copy(c).addScaledVector(dir, Math.max(3, r * 2.2));
    this.controls.update();
  }

  /**
   * Снимок 3D-вида. scale > 1 — высокое качество: кадр рендерится крупнее
   * экрана (до 4096 px по длинной стороне) с более чёткими тенями.
   */
  screenshot({ scale = 1 } = {}) {
    const r = this.renderer;
    r.shadowMap.needsUpdate = true;
    if (scale <= 1) {
      this._draw();
      return r.domElement.toDataURL('image/png');
    }
    const prevRatio = r.getPixelRatio();
    const size = r.getSize(new THREE.Vector2());
    const k = Math.min(scale, 4096 / Math.max(size.x, size.y));
    const shadow = this.sun.shadow;
    const prevMap = shadow.mapSize.clone();
    try {
      r.setPixelRatio(k);
      r.setSize(size.x, size.y, false);
      this.post?.setSize(size.x, size.y);
      shadow.mapSize.set(4096, 4096);
      shadow.map?.dispose();
      shadow.map = null;
      r.shadowMap.needsUpdate = true;
      this._draw();
      return r.domElement.toDataURL('image/png');
    } finally {
      r.setPixelRatio(prevRatio);
      r.setSize(size.x, size.y, false);
      shadow.mapSize.copy(prevMap);
      shadow.map?.dispose();
      shadow.map = null;
      this.post?.setSize(size.x, size.y);
      r.shadowMap.needsUpdate = true;
      this._draw();
    }
  }
}
