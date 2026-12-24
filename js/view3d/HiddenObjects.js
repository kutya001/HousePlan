/**
 * «Убрать, что мешает»: спрятать в 3D отдельную стену, дверь или предмет, а в прогулке — сразу
 * всю мебель, двери или сад. Проект не меняется: спрятанного просто не видно, сквозь него можно
 * пройти, и оно возвращается одной кнопкой. Группы действуют только во время прогулки.
 */
import { getEntity, SITE_LEVEL } from '../model/project.js';
import { catalogItem } from '../model/catalog.js';
import { isFenceGate } from '../model/fence.js';

/** Пол, лестницу и участок прятать нельзя — манекену нужно на чём-то стоять. */
const KINDS = new Set(['item', 'opening', 'wall', 'roof']);

export const HIDE_GROUPS = {
  furniture: { label: 'Мебель', icon: 'sofa' },
  doors: { label: 'Двери', icon: 'door' },
  garden: { label: 'Сад', icon: 'tree' },
};

/** К какой группе относится объект: furniture, doors, garden или ни к какой. */
export function hideGroup(ref, e) {
  if (!e) return null;
  if (ref.kind === 'opening') return e.kind === 'door' ? 'doors' : null;
  if (ref.kind !== 'item') return null;
  if (isFenceGate(e)) return 'doors';
  const cat = catalogItem(e.type)?.category;
  if (cat === 'structure' || cat === 'mep') return null; // балконы, козырьки, розетки — часть дома
  return e.levelId === SITE_LEVEL ? 'garden' : 'furniture';
}

export class HiddenObjects {
  constructor(view) {
    this.view = view;
    this.keys = new Set(); // 'wall:id' — спрятано по одному, до перезагрузки страницы
    view.app.bus.on('project:changed', ({ reason }) => reason === 'load' && this.keys.clear());
    view.app.bus.on('walk:changed', () => this.refresh());
  }

  get groups() {
    return new Set(String(this.view.app.state.settings.walkHide || '').split(',').filter(Boolean));
  }

  /** Сколько объектов спрятано по одному (удалённые из проекта не считаем). */
  get count() {
    const p = this.view.app.project;
    return [...this.keys].filter((k) => getEntity(p, ...k.split(':'))).length;
  }

  can(ref) {
    return !!ref && KINDS.has(ref.kind);
  }

  has(ref) {
    const { settings } = this.view.app.state;
    if ((!this.keys.size && !settings.walkHide) || !this.can(ref)) return false;
    if (this.keys.has(`${ref.kind}:${ref.id}`)) return true;
    const e = getEntity(this.view.app.project, ref.kind, ref.id);
    // вместе со стеной уходят её окна и двери
    if (ref.kind === 'opening' && e && this.keys.has(`wall:${e.wallId}`)) return true;
    return this.view.character.active && this.groups.has(hideGroup(ref, e));
  }

  hide(refs) {
    for (const r of refs) if (this.can(r)) this.keys.add(`${r.kind}:${r.id}`);
    this.view.app.state.clearSelection();
    this.refresh();
  }

  showAll() {
    this.keys.clear();
    this.refresh();
  }

  toggleGroup(id) {
    const g = this.groups;
    if (!g.delete(id)) g.add(id);
    this.view.app.state.setSetting('walkHide', [...g].join(','));
    this.refresh();
  }

  /** Состав спрятанного изменился: картинка, стены и мебель под ногами, счётчик. */
  refresh() {
    this.apply();
    this.view.character.refreshWorld();
    this.view.app.bus.emit('hidden:changed', { count: this.count });
  }

  /** Спрятать и вернуть сетки сцены. Вызывать и после каждой её пересборки. */
  apply() {
    const { root } = this.view;
    if (!root) return;
    const visit = (o, off) => {
      if (o.userData.ref) off = this.has(o.userData.ref);
      if (o.isMesh || o.isLine || o.isPoints || o.isSprite) {
        if (off && o.visible) {
          o.visible = false;
          o.userData.userHidden = true;
        } else if (!off && o.userData.userHidden) {
          o.visible = true;
          delete o.userData.userHidden;
        }
      }
      for (const c of o.children) visit(c, off);
    };
    visit(root, false);
    this.view._forceDraw = true;
  }
}
