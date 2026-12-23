/**
 * Картинка предмета: сразу — значок с плана, следом его сменяет объёмная модель.
 * Модуль 3D грузится, только когда картинка попала на экран; нет WebGL — остаётся значок.
 */
import { h } from './dom.js';
import { drawItemSymbol } from '../editor/render/symbols2d.js';

let lib = null;
const load = () => (lib ||= import('../view3d/thumbnails.js'));

const waiting = new WeakMap(); // холст → предмет
const seen =
  typeof IntersectionObserver === 'undefined'
    ? null
    : new IntersectionObserver(
        (entries) => {
          for (const e of entries) {
            if (!e.isIntersecting) continue;
            seen.unobserve(e.target);
            upgrade(e.target, waiting.get(e.target));
          }
        },
        { rootMargin: '160px' },
      );

export function itemThumb(c, cls = 'catalog-thumb') {
  const canvas = h('canvas', { width: 128, height: 96, class: cls, 'aria-hidden': 'true' });
  drawPlanSymbol(canvas, c);
  if (c.type === 'height_mark') return canvas; // пометка на плане, а не предмет
  waiting.set(canvas, c);
  if (seen) seen.observe(canvas);
  else upgrade(canvas, c);
  return canvas;
}

async function upgrade(canvas, c) {
  try {
    const url = await (await load()).itemThumb(c);
    if (!canvas.isConnected) return;
    canvas.replaceWith(h('img', { src: url, class: `${canvas.className} is-3d`, alt: '', draggable: 'false' }));
  } catch (err) {
    console.warn('Картинка предмета не собралась', c.type, err);
  }
}

function drawPlanSymbol(canvas, c) {
  const ctx = canvas.getContext('2d');
  const pad = 10;
  const scale = Math.min((canvas.width - pad * 2) / c.w, (canvas.height - pad * 2) / c.d);
  ctx.setTransform(scale, 0, 0, scale, canvas.width / 2, canvas.height / 2);
  drawItemSymbol(ctx, { ...c, x: 0, y: 0, rotation: 0 }, 1.6 / scale);
}
