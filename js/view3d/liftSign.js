/**
 * Табло лифтов: на каком этаже кабина. Материал у шахты один на все этажи — номер меняется
 * сразу везде, сцена не перестраивается. В node (тесты) холста нет — табло просто тёмное.
 */
import * as THREE from 'three';
import { mat } from './materials.js';

/** Шахт больше этого в памяти не держим: лифт таскают по плану, и у каждого места своё табло. */
const KEEP = 48;
const signs = new Map(); // шахта → { material, canvas, text }

export function liftSign(key) {
  if (typeof document === 'undefined') return mat('#141a1e', { roughness: 0.4 });
  const known = signs.get(key);
  if (known) {
    // нужное недавно — в конец очереди
    signs.delete(key);
    signs.set(key, known);
  } else {
    if (signs.size >= KEEP) {
      const [old, s] = signs.entries().next().value;
      s.material.map.dispose();
      s.material.dispose();
      signs.delete(old);
    }
    const canvas = document.createElement('canvas');
    canvas.width = 104;
    canvas.height = 40;
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    const material = new THREE.MeshBasicMaterial({ map });
    material.userData.shared = true;
    signs.set(key, { material, canvas, text: null });
    setLiftSign(key, '1');
  }
  return signs.get(key).material;
}

/** Показать на табло шахты: «▲ 5». @returns {boolean} надпись изменилась */
export function setLiftSign(key, text) {
  const s = signs.get(key);
  if (!s || s.text === text) return false;
  s.text = text;
  const g = s.canvas.getContext('2d');
  g.fillStyle = '#10161a';
  g.fillRect(0, 0, s.canvas.width, s.canvas.height);
  g.fillStyle = '#ffb347';
  g.font = '700 30px sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, s.canvas.width / 2, s.canvas.height / 2 + 2);
  s.material.map.needsUpdate = true;
  return true;
}
