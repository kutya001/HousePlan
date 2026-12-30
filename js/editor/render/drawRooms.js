/** Полы комнат и подписи (название + чистая площадь). */
import { floorShare } from '../../geometry/floorHoles.js';
import { roomMaterial } from '../../model/ownMaterials.js';
import { THEME, floorFill } from './theme.js';
import { FLOOR_MATERIALS } from '../../model/defaults.js';
import { bboxOf, polygonLabelPoint } from '../../core/geometry.js';
import { fmtArea } from '../../core/format.js';
import { roomNetArea } from '../../geometry/roomDetect.js';
import { layerVisible, LAYER_COLORS } from '../../model/layers.js';

export function drawRooms(ctx, r) {
  const rooms = r.project.rooms.filter((x) => x.levelId === r.levelId);
  for (const room of rooms) {
    const mat = FLOOR_MATERIALS[room.floor] || FLOOR_MATERIALS.laminate;
    r.path(ctx, room.points);
    const own = roomMaterial(r.project, room, 'floorPhoto');
    ctx.fillStyle = floorFill(own?.color || mat.color);
    ctx.fill();
    if (r.vp.scale > 35) {
      ctx.save();
      r.path(ctx, room.points);
      ctx.clip();
      const bb = bboxOf(room.points);
      ctx.strokeStyle = 'rgba(80, 60, 40, 0.08)';
      ctx.lineWidth = r.px(1);
      ctx.beginPath();
      if (room.floor === 'tile' || room.floor === 'stone') {
        const s = room.floor === 'tile' ? 0.3 : 0.6;
        for (let x = Math.floor(bb.minX / s) * s; x <= bb.maxX; x += s) {
          ctx.moveTo(x, bb.minY);
          ctx.lineTo(x, bb.maxY);
        }
        for (let y = Math.floor(bb.minY / s) * s; y <= bb.maxY; y += s) {
          ctx.moveTo(bb.minX, y);
          ctx.lineTo(bb.maxX, y);
        }
      } else if (room.floor === 'parquet' || room.floor === 'laminate') {
        const s = room.floor === 'parquet' ? 0.12 : 0.2;
        for (let y = Math.floor(bb.minY / s) * s; y <= bb.maxY; y += s) {
          ctx.moveTo(bb.minX, y);
          ctx.lineTo(bb.maxX, y);
        }
      }
      ctx.stroke();
      ctx.restore();
    }
    if (room.heatedFloor && layerVisible(r.settings, 'heating')) drawHeatedFloor(ctx, r, room);
  }
}

/** Терраса на уступе (верхний этаж меньше нижнего): настил, край ограды и подпись. */
export function drawDecks(ctx, r) {
  const slabs = r.editor.slabsFor(r.levelId);
  if (!slabs) return;
  ctx.save();
  ctx.beginPath();
  for (const { outer, holes } of slabs.decks) {
    for (const l of [outer, ...holes]) {
      l.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      ctx.closePath();
    }
  }
  ctx.fillStyle = floorFill('#b4b0a8');
  ctx.globalAlpha = 0.6;
  ctx.fill('evenodd');
  ctx.globalAlpha = 1;
  ctx.strokeStyle = THEME.ink;
  ctx.lineWidth = r.px(1.5);
  for (const line of slabs.rails) {
    ctx.beginPath();
    line.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.stroke();
  }
  ctx.restore();
}

/** Тёплый пол — волнистая штриховка цвета слоя «Отопление». */
function drawHeatedFloor(ctx, r, room) {
  const bb = bboxOf(room.points);
  const step = 0.25;
  const amp = 0.06;
  ctx.save();
  r.path(ctx, room.points);
  ctx.clip();
  ctx.strokeStyle = LAYER_COLORS.heating;
  ctx.globalAlpha = 0.35;
  ctx.lineWidth = r.px(1);
  ctx.beginPath();
  for (let y = Math.floor(bb.minY / step) * step + step / 2; y <= bb.maxY; y += step) {
    for (let x = bb.minX; x <= bb.maxX + 0.2; x += 0.1) {
      const yy = y + amp * Math.sin((x / 0.4) * Math.PI * 2);
      if (x === bb.minX) ctx.moveTo(x, yy);
      else ctx.lineTo(x, yy);
    }
  }
  ctx.stroke();
  ctx.restore();
}

export function drawRoomLabels(ctx, r) {
  const rooms = r.project.rooms.filter((x) => x.levelId === r.levelId);
  const walls = r.project.walls.filter((w) => w.levelId === r.levelId);
  for (const room of rooms) {
    const bb = bboxOf(room.points);
    const sizePx = Math.min(bb.w, bb.h) * r.vp.scale;
    if (sizePx < 40) continue;
    const p = polygonLabelPoint(room.points);
    const big = sizePx > 90;
    const off = r.px(big ? 8 : 7);
    r.label(ctx, { x: p.x, y: p.y - off }, room.name, { size: big ? 13 : 11, weight: 600, color: THEME.text });
    r.label(ctx, { x: p.x, y: p.y + off }, fmtArea(roomNetArea(room, walls) * floorShare(r.project, room)), {
      size: big ? 12 : 10,
      weight: 500,
      color: THEME.muted,
    });
  }
}
