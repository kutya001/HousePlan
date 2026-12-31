/**
 * Открытые края перекрытий в 3D: террасы на уступах, крышка и ограда по их краю, подшивка под нависающим этажом.
 * Контуры считает geometry/openSlabs.js.
 */
import * as THREE from 'three';
import { box, extrudePolygon, mergeGeometries, mesh, planarUV } from '../meshUtils.js';
import { mat, TEX } from '../materials.js';
import { PARAPET_T, TERRACE_RAIL_H, openSlabs, terraceLook } from '../../geometry/openSlabs.js';
import { levelBelow, repeatOf } from '../../model/project.js';
import { railLook, terraceRail } from '../../model/railings.js';
import { wallType } from '../../model/wallTypes.js';
import { CEILING_T, FLOOR_LIFT, underLean } from './buildStructure.js';
import { moveGeometry } from '../leanMesh.js';
import { facadeLook } from './buildRoof.js';
import { railingMesh } from './railing.js';

const DECK_COLOR = '#b4b0a8';
const COPING_COLOR = '#8b9095';
const SOFFIT_COLOR = '#d5d6d5';
const CEILING_COLOR = '#f4f2ee';
/** Торец плиты у стеклянного фасада — как полоса витража у перекрытия. */
const GLASS_LIP = '#4c6372';
/** Подшивка ниже плиты на столько: их нижние грани не должны совпасть, м. */
const SOFFIT_T = 0.02;

export function buildOpenSlabs(project, level, base) {
  const s = openSlabs(project, level.id);
  if (!s) return null;
  const group = new THREE.Group();
  group.name = 'open-slabs';
  const y0 = base - ((repeatOf(project, level) > 1 ? level : levelBelow(project, level.id))?.slab ?? 0.25);
  const lean = underLean(project, levelBelow(project, level.id));
  const put = (parts, from, to, material, uv = true) => {
    let geo = mergeGeometries(parts.map((p) => extrudePolygon(p.outer, from, to, p.holes)).filter(Boolean));
    if (geo && lean) geo = moveGeometry(geo, lean);
    if (geo) group.add(mesh(uv && TEX.on ? planarUV(geo) : geo, material));
  };
  put(s.decks, y0 + CEILING_T, base + FLOOR_LIFT, mat(DECK_COLOR, { roughness: 0.85, map: 'tile' }));
  put(s.decks, y0, y0 + CEILING_T, mat(CEILING_COLOR, { roughness: 0.92 }));
  put(s.coping, base - 0.05, base + 0.035, mat(COPING_COLOR, { roughness: 0.6, metalness: 0.15 }), false);
  const outer = project.walls.filter((w) => w.levelId === level.id && w.kind === 'exterior');
  const glass = outer.length > 0 && outer.every((w) => wallType(w).glass);
  const look = glass ? { color: GLASS_LIP } : facadeLook(project, level.id);
  put(s.lips, y0 - SOFFIT_T, base - 0.001, mat(look.color, { roughness: 0.85, map: look.tex || undefined }));
  put(s.soffits, y0 - SOFFIT_T, y0 - 0.001, mat(SOFFIT_COLOR, { roughness: 0.6 }), false);
  if (!s.rails.length) return group;
  if (terraceRail(level) === 'parapet') {
    const face = facadeLook(project, level.id);
    const wall = [];
    const cap = [];
    // куски заходят друг за друга на полтолщины: в углах нет щелей
    for (const line of s.rails)
      for (let i = 0; i + 1 < line.length; i++) {
        const [a, b] = [line[i], line[i + 1]];
        const L = Math.hypot(b.x - a.x, b.y - a.y);
        const ends = (i > 0 ? PARAPET_T / 2 : 0) + (i + 2 < line.length ? PARAPET_T / 2 : 0);
        const mid = (L + (i + 2 < line.length ? PARAPET_T / 2 : 0) - (i > 0 ? PARAPET_T / 2 : 0)) / 2;
        const place = (g) => g.rotateY(-Math.atan2(b.y - a.y, b.x - a.x)).translate(a.x, 0, a.y);
        wall.push(place(box(L + ends, TERRACE_RAIL_H - 0.03, PARAPET_T, mid, base + 0.03, 0)));
        cap.push(place(box(L + ends + 0.04, 0.04, PARAPET_T + 0.06, mid, base + TERRACE_RAIL_H - 0.02, 0)));
      }
    const g = mergeGeometries(wall);
    group.add(mesh(TEX.on ? planarUV(g) : g, mat(face.color, { map: face.tex || undefined })), mesh(mergeGeometries(cap), mat(COPING_COLOR, { roughness: 0.6, metalness: 0.15 })));
  } else {
    const rl = railLook(terraceLook(level) || {}, { style: 'glass', height: TERRACE_RAIL_H });
    group.add(railingMesh(s.rails.map((l) => l.map((p) => ({ ...p, h: base + 0.035 }))), rl.height, null, rl));
  }
  return group;
}
