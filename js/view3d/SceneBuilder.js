/**
 * Сборка 3D-сцены из проекта. Всё описание сцены — здесь, одним проходом: рассинхронизации
 * с проектом не бывает. Чтобы правка не ждала весь дом, неизменившиеся части берутся готовыми
 * (PartCache.js): передвинули стул — строится один стул.
 */
import * as THREE from 'three';
import { levelElevation, levelIndex, SITE_LEVEL, groundLevel, levelWallHeight, repeatOf } from '../model/project.js';
import { terrainOf, isHeightMark } from '../geometry/terrain.js';

const levelWallHeightOf = (project, level) => levelWallHeight(level);
import { buildSite } from './builders/buildSite.js';
import { buildWalls, wallSteps } from './builders/buildWalls.js';
import { buildFloors, buildStairs, buildStairGuards, buildBaseboards, buildCornices, buildRoomPapers, buildTopCeilings } from './builders/buildStructure.js';
import { buildRoof, ROOF_LIFT } from './builders/buildRoof.js';
import { buildHouseDetails } from './builders/houseDetails.js';
import { buildOpenSlabs } from './builders/buildOpenSlabs.js';
import { buildFoundation, buildBlindArea } from './builders/buildFoundation.js';
import { buildItem } from './builders/buildItems.js';
import { buildBelts, hasBelts } from './builders/buildEscalator.js';
import { buildLiftCar } from './builders/buildLift.js';
import { glassShaft, isGlassLift, liftShafts } from '../geometry/lift.js';
import { modelReady } from './models.js';
import { moveGeometry } from './leanMesh.js';
import { edgeMaterial, TEX, getQuality } from './materials.js';
import { buildLawnDetail, buildFarTrees } from './scenery.js';
import { copyStoreys } from './storeyCopies.js';
import { itemFoot } from '../geometry/itemSolids.js';
import { itemVisible, itemElevation } from '../model/layers.js';
import { catalogItem, isBuildingPart } from '../model/catalog.js';
import { roofSurfaceAt, chimneyTop } from '../geometry/roofSurface.js';

/**
 * Строим все этажи и крыши; «разрез» по активному этажу — это просто видимость
 * групп (applyCutaway): переключение этажей мгновенное, без пересборки сцены.
 * @param opts { activeLevelId, cutaway, roofs, furniture, textures, layers, edges, scenery,
 *   bare — без мелочей, которых нет в проекте (фонарь у входа, отливы, вентрешётки),
 *   copies — ставить ли повторы типового этажа (по умолчанию да; просмотр рисует их сам, storeyCopies.js) }
 * @param cache — PartCache: взять неизменившиеся части из прошлой сборки (они переезжают в новую сцену)
 */
export function buildScene(project, opts, cache = null) {
  const steps = sceneSteps(project, opts, cache);
  for (;;) {
    const s = steps.next();
    if (s.done) return s.value;
  }
}

/** То же по частям: дом в городе собирается, пока человек идёт, и не должен останавливать картинку. */
export function* sceneSteps(project, opts, cache = null) {
  TEX.on = opts.textures !== false;
  const root = new THREE.Group();
  root.name = 'building';
  // от этого зависит вид любой части
  const env = `${getQuality()}|${TEX.on}|${!!opts.edges}`;
  const part = (key, build) => {
    const make = () => {
      const objs = build().filter(Boolean);
      if (opts.edges) for (const o of objs) addEdges(o);
      return objs;
    };
    return cache ? cache.take(`${env}|${key}`, make) : make();
  };
  const on = (parent, objs) => objs.length && parent.add(...objs);
  // всё, кроме мебели: стены, проёмы, комнаты, крыши, участок… Правка здесь пересобирает дом, но не мебель
  const { name, items, ...house } = project;
  const houseKey = cache ? JSON.stringify(house) : '';
  // этажу важны свои окна и двери, крышам — никакие, участку — только двери (крыльцо, вход в подвал) и не важны крыши
  const levelOf = new Map(project.walls.map((w) => [w.id, w.levelId]));
  const levelKey = (id) => (cache ? JSON.stringify({ ...house, openings: house.openings.filter((o) => levelOf.get(o.wallId) === id) }) : '');
  const roofKey = cache ? JSON.stringify({ ...house, openings: [] }) : '';
  const siteKey = cache ? JSON.stringify({ ...house, roofs: [], openings: house.openings.filter((o) => o.kind === 'door') }) : '';
  const itemsKey = (test) => (cache ? JSON.stringify(items.filter(test)) : '');
  const onSite = (i) => i.levelId === SITE_LEVEL;
  // от этих предметов зависит сам дом: дымоход и мансардное окно режут кровлю, бассейн — землю
  const inHouse = (i) => isBuildingPart(i.type) || catalogItem(i.type)?.category === 'mep' || (catalogItem(i.type)?.lamp && !catalogItem(i.type).ceiling);

  const site = new THREE.Group();
  site.name = 'site';
  // дом стоит в городе — земля вокруг него городская
  if (opts.site !== false) on(
    site,
    part(`site|${siteKey}|${itemsKey(onSite)}`, () => [...buildSite(project).children.slice(), buildBlindArea(project)]),
  );
  // объекты участка стоят на земле: на рельефе — на её высоте под центром
  const terrain = terrainOf(project);
  // трава, цветы и перелески за забором — только для просмотра (в выгрузку 3D-модели не идут)
  if (opts.scenery !== false) {
    const at = terrain?.at || null;
    on(site, part(`lawn|${siteKey}|${itemsKey(onSite)}`, () => [buildLawnDetail(project, getQuality(), at)]));
    const flat = cache && !terrain ? JSON.stringify([project.site, project.zones]) : `${siteKey}|${itemsKey(onSite)}`;
    on(site, part(`trees|${flat}`, () => [buildFarTrees(project, getQuality(), at)]));
  }
  root.add(site);
  yield;
  // слои (электрика, сантехника, отопление) — те же переключатели, что на плане
  const shown = (it) => (opts.furniture || isBuildingPart(it.type)) && itemVisible(opts.layers, it);
  const addItem = (parent, it, base, elev, surf = null, more = '') =>
    on(parent, part(`item|${JSON.stringify(it)}|${base}|${elev}|${surf ? JSON.stringify(surf) : ''}|${it.model ? !!modelReady(it.model) : ''}${more}`, () => {
      const node = surf ? buildItem(it, base, elev, surf) : buildItem(it, base, elev);
      if (isBuildingPart(it.type)) node.traverse((o) => (o.userData.fixed = true)); // часть дома, а не мебель
      return [node];
    }));
  // отметки высот в 3D не видны
  for (const it of items.filter((i) => onSite(i) && shown(i) && !isHeightMark(i))) addItem(root, it, terrain ? terrain.at(it.x, it.y) : 0);

  const ground = groundLevel(project);
  const roofItems = [];
  for (const [i, level] of project.levels.entries()) {
    const base = levelElevation(project, level.id);
    const g = new THREE.Group();
    g.name = level.id;
    // то, что стоит в доме один раз, сколько бы ни повторялся этаж: дымоход, мансардное окно без ската
    const once = new THREE.Group();
    once.userData.levelIndex = i;
    once.userData.once = true;
    const walls = () => buildWalls(project, level.id, base, { porch: level === ground, part });
    const pieces = [
      () => buildFloors(project, level, base, i),
      walls,
      () => buildBaseboards(project, level, base),
      () => buildRoomPapers(project, level, base),
      () => buildCornices(project, level, base),
      () => (i === 0 ? buildFoundation(project) : null),
      () => buildStairs(project, level.id, base),
      () => buildStairGuards(project, level.id, base),
    ];
    if (cache) on(g, part(`level|${level.id}|${levelKey(level.id)}|${itemsKey(inHouse)}`, () => pieces.map((build) => build())));
    else
      for (const build of pieces) {
        const made = build === walls ? yield* wallSteps(project, level.id, base, { porch: level === ground }) : build();
        on(g, part('', () => [made]));
        yield;
      }
    for (const it of items.filter((x) => x.levelId === level.id && shown(x))) {
      if (catalogItem(it.type)?.roofMount) {
        // мансардное окно — в плоскости ската (крыши может не быть — тогда на перекрытии)
        const surf = roofSurfaceAt(project, level.id, it);
        const holder = new THREE.Group();
        if (surf) addItem(holder, it, 0, surf.h + ROOF_LIFT + 0.005, surf);
        else addItem(holder, it, levelElevation(project, level.id, repeatOf(project, level) - 1), levelWallHeightOf(project, level));
        const gr = holder.children[0];
        // в разрезе прячется вместе с крышей
        gr.userData.levelIndex = i;
        gr.userData.isRoof = !!surf;
        if (surf) roofItems.push(gr);
        else once.add(gr);
      } else if (catalogItem(it.type)?.skylight) {
        // фонарь — часть крыши: в разрезе прячется вместе с ней
        const holder = new THREE.Group();
        addItem(holder, it, levelElevation(project, level.id, repeatOf(project, level) - 1), itemElevation(project, it));
        Object.assign(holder.userData, { levelIndex: i, isRoof: true });
        roofItems.push(holder);
      } else if (catalogItem(it.type)?.chimney) {
        // дымоход — от пола своего этажа до верха над кровлей
        addItem(once, { ...it, h: Math.max(0.6, chimneyTop(project, it) - base) }, base, 0);
      } else if (catalogItem(it.type)?.onTop) {
        // купол, шпиль, зенитный фонарь — над крышей и прячутся вместе с ней
        const holder = new THREE.Group();
        addItem(holder, it, base, itemElevation(project, it));
        const gr = holder.children[0];
        gr.userData.levelIndex = i;
        gr.userData.isRoof = true;
        roofItems.push(gr);
      } else {
        const foot = itemFoot(it, base, level === ground);
        addItem(g, foot ? { ...it, foot } : isGlassLift(it) ? glassShaft(project, it) : it, base, itemElevation(project, it));
      }
    }
    // террасы на уступах и подшивка нависания — у нижнего из повторов: выше такие же этажи стоят друг на друге
    if (i > 0) on(once, part(`slabs|${level.id}|${base}|${levelKey(level.id)}`, () => [buildOpenSlabs(project, level, base)]));
    // ступени эскалаторов — сразу на всех повторах этажа: копии этажа подвижных частей не содержат
    if (hasBelts(project, level.id)) on(once, part(`belts|${level.id}|${base}|${levelKey(level.id)}|${itemsKey((x) => x.type === 'moving_walk')}`, () => buildBelts(project, level, base)));
    g.userData.levelIndex = i;
    root.add(g);
    if (once.children.length) root.add(once);
    yield;
  }

  // кабины панорамных лифтов: одна на всю шахту
  for (const shaft of liftShafts(project)) {
    if (!isGlassLift(shaft.item) || !shown(shaft.item)) continue;
    const g = new THREE.Group();
    Object.assign(g.userData, { levelIndex: levelIndex(project, shaft.item.levelId), once: true });
    on(g, part(`car|${JSON.stringify(shaft)}`, () => [buildLiftCar(shaft)]));
    root.add(g);
  }

  for (const gr of roofItems) if (opts.roofs) root.add(gr);
  if (opts.roofs) {
    on(
      root,
      part(`roofs|${roofKey}|${itemsKey(inHouse)}`, () => {
        // потолки под крышей прячутся вместе с ней: в разрезе и без крыш видно комнаты сверху
        const out = buildTopCeilings(project).map(({ group, levelIndex: idx }) => {
          Object.assign(group.userData, { levelIndex: idx, isRoof: true, indoor: true }); // свет — как в комнате
          return group;
        });
        for (const roof of project.roofs) {
          const idx = levelIndex(project, roof.levelId);
          if (idx < 0) continue;
          const r = buildRoof(project, roof);
          Object.assign(r.userData, { levelIndex: idx, isRoof: true });
          out.push(r);
        }
        return out;
      }),
    );
  }

  yield;
  // то, чего нет в проекте, но есть у каждого дома: вентрешётки, фонарь у входа, отливы, аэраторы…
  const detailsOf = (what) =>
    buildHouseDetails(project, what).map(({ group, levelIndex: idx, isRoof }) => {
      Object.assign(group.userData, { levelIndex: idx, isRoof: !!isRoof });
      return group;
    });
  const details = opts.bare ? [] : [
    ...part(`details|${houseKey}|${itemsKey((i) => onSite(i) || inHouse(i))}`, () => detailsOf({ decor: false })),
    ...part(`decor|${houseKey}`, () => detailsOf({ small: false })),
  ];
  for (const g of details) if (opts.roofs || !g.userData.isRoof) root.add(g);

  cache?.commit();
  if (opts.copies !== false) copyStoreys(root, project);
  applyCutaway(root, project, opts.activeLevelId, opts.cutaway);
  return root;
}

/** Тонкие контуры по рёбрам — у сеток, которые их попросили. */
function addEdges(part) {
  part.traverse((obj) => {
    if (!obj.isMesh || obj.userData.edged || !(obj.userData.edges || obj.userData.edgesFrom)) return;
    obj.userData.edged = true;
    const src = obj.userData.edgesFrom || obj.geometry;
    const eg = new THREE.EdgesGeometry(src, 28);
    if (obj.userData.edgesSkipY) dropEdges(eg, obj.userData.edgesSkipY, obj.userData.edgesSkipAt || []);
    if (obj.userData.edgesMove) {
      moveGeometry(eg, obj.userData.edgesMove); // лишние линии убраны, пока стена была вертикальной
      delete obj.userData.edgesMove;
    }
    const edges = new THREE.LineSegments(eg, edgeMaterial);
    if (obj.userData.edgesFrom) {
      obj.userData.edgesFrom.dispose();
      delete obj.userData.edgesFrom;
    }
    edges.raycast = () => {};
    obj.add(edges);
  });
}

/** Убрать линии на стыке этажей (ys) и стен по одной прямой (joints): фасад — одна поверхность. */
function dropEdges(geo, ys, joints) {
  const p = geo.attributes.position.array;
  const out = [];
  for (let i = 0; i < p.length; i += 6) {
    const flat = Math.abs(p[i + 1] - p[i + 4]) < 1e-3 && ys.some((y) => Math.abs(p[i + 1] - y) < 0.02);
    const upright = Math.abs(p[i] - p[i + 3]) < 1e-3 && Math.abs(p[i + 2] - p[i + 5]) < 1e-3 && joints.some((j) => Math.hypot(p[i] - j.x, p[i + 2] - j.y) < j.r);
    if (!flat && !upright) out.push(...p.slice(i, i + 6));
  }
  geo.setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
}

/** Разрез: скрыть этажи выше активного, его крышу и всё, что над ним. */
export function applyCutaway(root, project, activeLevelId, enabled) {
  if (!root) return;
  const active = Math.max(0, levelIndex(project, activeLevelId));
  for (const ch of root.children) {
    const i = ch.userData.levelIndex;
    if (i == null) continue;
    ch.visible = !enabled || (ch.userData.isRoof ? i < active : i <= active);
  }
}

/** Виден ли объект (с учётом скрытых родителей) — лучи не должны задевать спрятанное. */
export function isShown(obj) {
  for (let o = obj; o; o = o.parent) if (!o.visible) return false;
  return true;
}

export function disposeTree(obj) {
  obj.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    // у окружения материалы свои (не из кэша) — их тоже освобождаем
    if (o.userData.scenery && o.material && !o.material.userData.shared) o.material.dispose();
    if (o.isInstancedMesh) o.dispose();
  });
}
