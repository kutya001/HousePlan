/**
 * Сборка 3D-сцены из проекта. Сцена пересобирается целиком при изменениях —
 * для домов из сотен объектов это быстро и избавляет от рассинхронизации.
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
import { edgeMaterial, TEX, getQuality } from './materials.js';
import { buildLawnDetail, buildFarTrees } from './scenery.js';
import { itemVisible, itemElevation } from '../model/layers.js';
import { catalogItem } from '../model/catalog.js';
import { roofSurfaceAt, chimneyTop } from '../geometry/roofSurface.js';

/**
 * Строим все этажи и крыши; «разрез» по активному этажу — это просто видимость
 * групп (applyCutaway): переключение этажей мгновенное, без пересборки сцены.
 * @param project
 * @param opts { activeLevelId, cutaway, roofs, furniture, edges }
 */
export function buildScene(project, opts) {
  TEX.on = opts.textures !== false;
  const root = new THREE.Group();
  root.name = 'building';

  const site = buildSite(project);
  const blind = buildBlindArea(project);
  if (blind) site.add(blind);
  root.add(site);
  // трава, цветы и перелески за забором — только для просмотра (в выгрузку 3D-модели не идут)
  if (opts.scenery !== false) {
    const at = terrainOf(project)?.at || null;
    site.add(buildLawnDetail(project, getQuality(), at));
    site.add(buildFarTrees(project, getQuality(), at));
  }
  // слои (электрика, сантехника, отопление) — те же переключатели, что на плане
  const shown = (it) => (opts.furniture || catalogItem(it.type)?.category === 'structure') && itemVisible(opts.layers, it);
  // объекты участка стоят на земле: на рельефе — на её высоте под центром; отметки высот в 3D не видны
  const terrain = terrainOf(project);
  for (const it of project.items.filter((i) => i.levelId === SITE_LEVEL && shown(i) && !isHeightMark(i))) {
    root.add(buildItem(it, terrain ? terrain.at(it.x, it.y) : 0));
  }

  const ground = groundLevel(project);
  const roofItems = [];
  project.levels.forEach((level, i) => {
    const base = levelElevation(project, level.id);
    const g = new THREE.Group();
    g.name = level.id;
    g.add(buildFloors(project, level, base, i));
    g.add(buildWalls(project, level.id, base, { porch: level === ground }));
    const skirting = buildBaseboards(project, level, base);
    if (skirting) g.add(skirting);
    const papers = buildRoomPapers(project, level, base);
    if (papers) g.add(papers);
    const cornice = buildCornices(project, level, base);
    if (cornice) g.add(cornice);
    if (i === 0) g.add(buildFoundation(project));
    g.add(buildStairs(project, level.id, base));
    g.add(buildStairGuards(project, level.id, base));
    for (const it of project.items.filter((x) => x.levelId === level.id && shown(x))) {
      if (catalogItem(it.type)?.roofMount) {
        // мансардное окно — в плоскости ската (крыши может не быть — тогда на перекрытии)
        const surf = roofSurfaceAt(project, level.id, it);
        const gr = surf ? buildItem(it, 0, surf.h + ROOF_LIFT + 0.005, surf) : buildItem(it, base, levelWallHeightOf(project, level));
        // в разрезе прячется вместе с крышей
        gr.userData.levelIndex = i;
        gr.userData.isRoof = !!surf;
        if (surf) roofItems.push(gr);
        else g.add(gr);
      } else if (catalogItem(it.type)?.chimney) {
        // дымоход — от пола своего этажа до верха над кровлей
        g.add(buildItem({ ...it, h: Math.max(0.6, chimneyTop(project, it) - base) }, base, 0));
      } else g.add(buildItem(it, base, itemElevation(project, it)));
    }
    g.userData.levelIndex = i;
    root.add(g);
  });

  for (const gr of roofItems) if (opts.roofs) root.add(gr);
  if (opts.roofs) {
    // потолки под крышей прячутся вместе с ней: в разрезе и без крыш видно комнаты сверху
    for (const { group, levelIndex: idx } of buildTopCeilings(project)) {
      group.userData.levelIndex = idx;
      group.userData.isRoof = true;
      group.userData.indoor = true; // потолок комнаты: свет как в комнате
      root.add(group);
    }
    for (const roof of project.roofs) {
      const idx = levelIndex(project, roof.levelId);
      if (idx < 0) continue;
      const r = buildRoof(project, roof);
      r.userData.levelIndex = idx;
      r.userData.isRoof = true;
      root.add(r);
    }
  }

  // то, чего нет в проекте, но есть у каждого дома: вентрешётки, фонарь у входа, отливы, аэраторы…
  for (const { group, levelIndex: idx, isRoof } of buildHouseDetails(project)) {
    if (isRoof && !opts.roofs) continue;
    group.userData.levelIndex = idx;
    group.userData.isRoof = !!isRoof;
    root.add(group);
  }

  if (opts.edges) {
    root.traverse((obj) => {
      if (obj.isMesh && (obj.userData.edges || obj.userData.edgesFrom)) {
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
      }
    });
  }
  applyCutaway(root, project, opts.activeLevelId, opts.cutaway);
  return root;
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
