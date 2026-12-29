/** Инструменты площадей: комната (пол), проём в перекрытии, граница участка, зона ландшафта. */
import { PolygonTool } from './PolygonTool.js';
import { createRoom, createVoid, createZone } from '../../model/factories.js';
import { FLOOR_MATERIALS, ZONE_MATERIALS, ROOM_NAMES } from '../../model/defaults.js';
import { detectRoomAt } from '../../geometry/roomDetect.js';
import { dist, pointInPolygon, polygonLabelPoint, polygonArea, bboxOf } from '../../core/geometry.js';
import { fmtArea, fmtSotki } from '../../core/format.js';
import { RAIL_STYLE_NAMES } from '../../model/railings.js';
import { SITE_PRESETS, siteRect } from '../../model/presets.js';
import { withAlpha } from '../render/theme.js';
import { canCut } from '../../geometry/floorHoles.js';
import { groundLevel, levelIndex } from '../../model/project.js';

const names = (dict) => Object.fromEntries(Object.entries(dict).map(([k, v]) => [k, v.name]));

export class RoomTool extends PolygonTool {
  constructor(editor) {
    super(editor);
    this.id = 'room';
    this.name = 'Комната';
    this.hint =
      'Кликните внутри замкнутых стен — комната появится сама. Или обведите пол по точкам (клик в первую точку — готово), либо протяните прямоугольник.';
    this.settings = { name: 'Комната', floor: 'laminate' };
    this.options = [
      { key: 'name', label: 'Название', type: 'select', options: Object.fromEntries(['Комната', ...ROOM_NAMES].map((n) => [n, n])) },
      { key: 'floor', label: 'Пол', type: 'select', options: names(FLOOR_MATERIALS) },
      { key: 'auto', label: 'Найти все комнаты', short: 'Найти все', icon: 'room', main: true, type: 'button', action: () => this.app.commands.autoRooms() },
    ];
    this.snapOpts = { roomPoints: true };
  }

  get summary() {
    return `${this.settings.name} · ${FLOOR_MATERIALS[this.settings.floor]?.name || ''}`;
  }

  pointerDown(e) {
    // палец: комнату ищем, когда он отпущен, — иначе её создавало бы первое касание щипка
    if (!e.touch && this._detect(e)) return;
    super.pointerDown(e);
  }

  pointerUp(e) {
    const tap = e.touch && this.touchDown && this.dragStart && dist(e.world, this.dragStart) < Math.max(0.3, this.px(12));
    if (tap && this._detect(e)) {
      this.pointerCancel();
      return;
    }
    super.pointerUp(e);
  }

  /** Касание внутри замкнутых стен: создать комнату по ним. true — нашли. */
  _detect(e) {
    if (this.points.length) return false;
    const walls = this.project.walls.filter((w) => w.levelId === this.levelId);
    const poly = detectRoomAt(walls, e.world);
    if (!poly) return false;
    const label = polygonLabelPoint(poly);
    const existing = this.project.rooms.find((r) => r.levelId === this.levelId && pointInPolygon(label, r.points) && Math.abs(polygonArea(r.points) - polygonArea(poly)) < 0.5);
    if (existing) {
      this.state.select({ kind: 'room', id: existing.id });
      this.toast(`Здесь уже есть комната «${existing.name}»`);
      return true;
    }
    let id;
    this.store.commit((p) => {
      const room = createRoom(this.levelId, poly, { name: this.settings.name, floor: this.settings.floor });
      id = room.id;
      p.rooms.push(room);
    });
    this.state.select({ kind: 'room', id });
    this.toast(`Комната ${fmtArea(polygonArea(poly))} по осям стен`);
    return true;
  }

  complete(pts) {
    let id;
    this.store.commit((p) => {
      const room = createRoom(this.levelId, pts, { name: this.settings.name, floor: this.settings.floor });
      id = room.id;
      p.rooms.push(room);
    });
    this.state.select({ kind: 'room', id });
  }
}

export class SiteTool extends PolygonTool {
  constructor(editor) {
    super(editor);
    this.id = 'site';
    this.name = 'Участок';
    this.hint = 'Обведите границу участка по точкам или протяните прямоугольник. Готовые размеры — кнопками сверху.';
    this.optionsLabel = 'Размеры';
    this.settings = {};
    this.fill = 'rgba(141, 187, 110, 0.25)';
    this.snapOpts = { sitePoints: true, walls: false };
    this.options = SITE_PRESETS.map((s) => ({
      key: s.id,
      label: s.name,
      type: 'button',
      action: () => this.applyPreset(s),
    }));
  }

  get summary() {
    return `сейчас ${fmtSotki(polygonArea(this.project.site.boundary))}`;
  }

  applyPreset(s) {
    const walls = this.project.walls;
    let center = { x: 0, y: 0 };
    if (walls.length) {
      const bb = bboxOf(walls.flatMap((w) => [{ x: w.x1, y: w.y1 }, { x: w.x2, y: w.y2 }]));
      center = { x: (bb.minX + bb.maxX) / 2, y: (bb.minY + bb.maxY) / 2 };
    }
    this.store.commit((p) => {
      p.site.boundary = siteRect(s.w, s.d, center);
    });
    this.toast(`Участок ${s.w} × ${s.d} м — ${s.name}`);
    this.editor.fitToContent({ includeSite: true });
    this.refreshOptions();
  }

  complete(pts) {
    this.store.commit((p) => {
      p.site.boundary = pts;
    });
    this.toast(`Участок: ${fmtSotki(polygonArea(pts))}`);
  }
}

export class ZoneTool extends PolygonTool {
  constructor(editor) {
    super(editor);
    this.id = 'zone';
    this.name = 'Ландшафт';
    this.hint = 'Обведите зону по точкам или протяните прямоугольник: газон, дорожка, терраса, пруд, грядки. Зоны видны на первом этаже.';
    this.settings = { material: 'paving' };
    this.options = [{ key: 'material', label: 'Покрытие', type: 'segmented', options: names(ZONE_MATERIALS) }];
    this.snapOpts = { sitePoints: true };
  }

  get summary() {
    return ZONE_MATERIALS[this.settings.material]?.name || '';
  }

  get fill() {
    return withAlpha(ZONE_MATERIALS[this.settings.material]?.color || '#888888', 0.45);
  }

  set fill(v) {
    void v;
  }

  activate() {
    const ground = groundLevel(this.project)?.id;
    if (ground && this.levelId !== ground) {
      this.state.setLevel(ground);
      this.toast('Ландшафт рисуется на уровне земли — переключено на первый этаж');
    }
  }

  complete(pts) {
    let id;
    this.store.commit((p) => {
      const z = createZone(pts, this.settings.material);
      id = z.id;
      p.zones.push(z);
    });
    this.state.select({ kind: 'zone', id });
  }
}

export class VoidTool extends PolygonTool {
  constructor(editor) {
    super(editor);
    this.id = 'void';
    this.name = 'Проём в полу';
    this.hint = 'Обведите место без перекрытия — «второй свет» или атриум: в полу этого этажа и в потолке этажа ниже будет вырез с ограждением. Рисуйте на верхнем из двух этажей.';
    this.settings = { through: 1, railStyle: 'glass' };
    this.options = [
      { key: 'through', label: 'Сквозь этажи', type: 'segmented', options: { 1: 'Один', 2: 'Два', 3: 'Три', 99: 'До верха' } },
      { key: 'railStyle', label: 'Ограждение', type: 'select', options: RAIL_STYLE_NAMES },
    ];
    this.snapOpts = { roomPoints: true };
    this.fill = 'rgba(90, 110, 130, 0.25)';
  }

  get summary() {
    return RAIL_STYLE_NAMES[this.settings.railStyle] || '';
  }

  complete(pts) {
    if (!canCut(this.project, this.levelId)) {
      this.toast('Под полом нижнего этажа — земля: перейдите на этаж выше и обведите проём там', 'warn');
      return;
    }
    const left = this.project.levels.length - levelIndex(this.project, this.levelId);
    let id;
    this.store.commit((p) => {
      const v = createVoid(this.levelId, pts, { through: Math.min(left, Number(this.settings.through) || 1), railStyle: this.settings.railStyle });
      id = v.id;
      p.voids.push(v);
    });
    this.state.select({ kind: 'void', id });
    this.toast(`Проём ${fmtArea(polygonArea(pts))}: вырезан в полу, по краю — ограждение`);
  }
}
