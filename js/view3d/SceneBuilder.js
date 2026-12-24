/**
 * Сборка 3D-сцены из проекта. Всё описание сцены — здесь, одним проходом: рассинхронизации
 * с проектом не бывает. Чтобы правка не ждала весь дом, неизменившиеся части берутся готовыми
 * (PartCache.js): передвинули стул — строится один стул.
 */
import * as THREE from 'three';
import { levelElevation, levelIndex, SITE_LEVEL, groundLevel, levelWallHeight } from '../model/project.js';
import { terrainOf, isHeightMark } from '../geometry/terrain.js';

const levelWallHeightOf = (project, level) => levelWallHeight(level);
import { buildSite } from './builders/buildSite.js';
import { buildWalls } from './builders/buildWalls.js';
import { buildFloors, buildStairs, buildStairGuards, buildBaseboards, buildCornices, buildRoomPapers, buildTopCeilings } from './builders/buildStructure.js';
import { buildRoof, ROOF_LIFT } from './builders/buildRoof.js';
import { buildHouseDetails } from './builders/houseDetails.js';
import { buildFoundation, buildBlindArea } from './builders/buildFoundation.js';
import { buildItem } from './builders/buildItems.js';
import { modelReady } from './models.js';
import { edgeMaterial, TEX, getQuality } from './materials.js';
import { buildLawnDetail, buildFarTrees } from './scenery.js';
import { itemVisible, itemElevation } from '../model/layers.js';
import { catalogItem } from '../model/catalog.js';
import { roofSurfaceAt, chimneyTop } from '../geometry/roofSurface.js';

/**
 * Строим все этажи и крыши; «разрез» по активному этажу — это просто видимость
 * групп (applyCutaway): переключение этажей мгновенное, без пересборки сцены.
 * @param opts { activeLevelId, cutaway, roofs, furniture, textures, layers, edges, scenery }
 * @param cache — PartCache: взять неизменившиеся части из прошлой сборки (они переезжают в новую сцену)
 */
export function buildScene(project, opts, cache = null) {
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
  const itemsKey = (test) => (cache ? JSON.stringify(items.filter(test)) : '');
  const onSite = (i) => i.levelId === SITE_LEVEL;
  // от этих предметов зависит сам дом: дымоход и мансардное окно режут кровлю, бассейн — землю
  const inHouse = (i) => ['structure', 'mep'].includes(catalogItem(i.type)?.category) || (catalogItem(i.type)?.lamp && !catalogItem(i.type).ceiling);

  const site = new THREE.Group();
  site.name = 'site';
  on(
    site,
    part(`site|${houseKey}|${itemsKey(onSite)}`, () => {
      const at = terrainOf(project)?.at || null;
      return [
        ...buildSite(project).children.slice(),
        buildBlindArea(project),
        // трава, цветы и перелески за забором — только для просмотра (в выгрузку 3D-модели не идут)
        ...(opts.scenery !== false ? [buildLawnDetail(project, getQuality(), at), buildFarTrees(project, getQuality(), at)] : []),
      ];
    }),
  );
  root.add(site);
  // слои (электрика, сантехника, отопление) — те же переключатели, что на плане
  const shown = (it) => (opts.furniture || catalogItem(it.type)?.category === 'structure') && itemVisible(opts.layers, it);
  const addItem = (parent, it, base, elev, surf = null, more = '') =>
    on(parent, part(`item|${JSON.stringify(it)}|${base}|${elev}|${surf ? JSON.stringify(surf) : ''}|${it.model ? !!modelReady(it.model) : ''}${more}`, () => [surf ? buildItem(it, base, elev, surf) : buildItem(it, base, elev)]));
  // объекты участка стоят на земле: на рельефе — на её высоте под центром; отметки высот в 3D не видны
  const terrain = terrainOf(project);
  for (const it of items.filter((i) => onSite(i) && shown(i) && !isHeightMark(i))) addItem(root, it, terrain ? terrain.at(it.x, it.y) : 0);

  const ground = groundLevel(project);
  const roofItems = [];
  project.levels.forEach((level, i) => {
    const base = levelElevation(project, level.id);
    const g = new THREE.Group();
    g.name = level.id;
    on(
      g,
      part(`level|${level.id}|${houseKey}|${itemsKey(inHouse)}`, () => [
        buildFloors(project, level, base, i),
        buildWalls(project, level.id, base, { porch: level === ground }),
        buildBaseboards(project, level, base),
        buildRoomPapers(project, level, base),
        buildCornices(project, level, base),
        i === 0 ? buildFoundation(project) : null,
        buildStairs(project, level.id, base),
        buildStairGuards(project, level.id, base),
      ]),
    );
    for (const it of items.filter((x) => x.levelId === level.id && shown(x))) {
      if (catalogItem(it.type)?.roofMount) {
        // мансардное окно — в плоскости ската (крыши может не быть — тогда на перекрытии)
        const surf = roofSurfaceAt(project, level.id, it);
        const holder = new THREE.Group();
        if (surf) addItem(holder, it, 0, surf.h + ROOF_LIFT + 0.005, surf);
        else addItem(holder, it, base, levelWallHeightOf(project, level));
        const gr = holder.children[0];
        // в разрезе прячется вместе с крышей
        gr.userData.levelIndex = i;
        gr.userData.isRoof = !!surf;
        if (surf) roofItems.push(gr);
        else g.add(gr);
      } else if (catalogItem(it.type)?.chimney) {
        // дымоход — от пола своего этажа до верха над кровлей
        addItem(g, { ...it, h: Math.max(0.6, chimneyTop(project, it) - base) }, base, 0);
      } else addItem(g, it, base, itemElevation(project, it));
    }
    g.userData.levelIndex = i;
    root.add(g);
  });

  for (const gr of roofItems) if (opts.roofs) root.add(gr);
  if (opts.roofs) {
    on(
      root,
      part(`roofs|${houseKey}|${itemsKey(inHouse)}`, () => {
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

  // то, чего нет в проекте, но есть у каждого дома: вентрешётки, фонарь у входа, отливы, аэраторы…
  const details = part(`details|${houseKey}|${itemsKey((i) => onSite(i) || inHouse(i))}`, () =>
    buildHouseDetails(project).map(({ group, levelIndex: idx, isRoof }) => {
      Object.assign(group.userData, { levelIndex: idx, isRoof: !!isRoof });
      return group;
    }),
  );
  for (const g of details) if (opts.roofs || !g.userData.isRoof) root.add(g);

  cache?.commit();
  applyCutaway(root, project, opts.activeLevelId, opts.cutaway);
  return root;
}

/** Тонкие контуры по рёбрам — у сеток, которые их попросили. */
function addEdges(part) {
  part.traverse((obj) => {
    if (!obj.isMesh || !(obj.userData.edges || obj.userData.edgesFrom)) return;
    const src = obj.userData.edgesFrom || obj.geometry;
    const eg = new THREE.EdgesGeometry(src, 28);
    if (obj.userData.edgesSkipY) dropEdges(eg, obj.userData.edgesSkipY, obj.userData.edgesSkipAt || []);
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
