/**
 * Дом в 3D-файл: glTF (.glb — одним файлом, с материалами и текстурами) для Blender,
 * SketchUp, сайтов и AR, или OBJ (только геометрия) для любых 3D-программ.
 * Сцена собирается заново: все этажи, крыши, мебель и участок — без разреза и подсветки.
 * Three.js и экспортёры грузятся только в момент выгрузки.
 */

/** Сцена проекта для выгрузки (оси: Y — вверх, метры). */
export async function exportScene(project, settings = {}) {
  const THREE = await import('three');
  const { buildScene } = await import('../view3d/SceneBuilder.js');
  const root = buildScene(project, {
    activeLevelId: project.levels[0]?.id,
    cutaway: false,
    roofs: settings.roofs3d !== false,
    furniture: settings.furniture3d !== false,
    textures: settings.textures !== false,
    layers: settings,
    edges: false,
    scenery: false,
  });
  spread(THREE, root);
  // контуры и служебные невидимые объекты в файл не попадают
  const drop = [];
  root.traverse((o) => {
    if (o.isLine || o.isLineSegments || o.visible === false) drop.push(o);
  });
  for (const o of drop) o.parent?.remove(o);
  const scene = new THREE.Scene();
  scene.name = project.name || 'HousePlan';
  scene.add(root);
  scene.updateMatrixWorld(true);
  return scene;
}

/** Ступени эскалаторов — обычными сетками: копии на видеокарте (InstancedMesh) понимают не все программы. */
function spread(THREE, root) {
  const list = [];
  root.traverse((o) => o.isInstancedMesh && list.push(o));
  for (const o of list) {
    const g = new THREE.Group();
    for (let i = 0; i < o.count; i++) {
      const m = new THREE.Mesh(o.geometry, o.material);
      o.getMatrixAt(i, m.matrix);
      m.matrix.decompose(m.position, m.quaternion, m.scale);
      g.add(m);
    }
    o.parent.add(g);
    o.parent.remove(o);
  }
}

/** .glb: ArrayBuffer. */
export async function exportGLB(project, settings) {
  const scene = await exportScene(project, settings);
  const { GLTFExporter } = await import('three/addons/exporters/GLTFExporter.js');
  return new GLTFExporter().parseAsync(scene, { binary: true, onlyVisible: true });
}

/** .obj: текст. */
export async function exportOBJ(project, settings) {
  const scene = await exportScene(project, settings);
  const { OBJExporter } = await import('three/addons/exporters/OBJExporter.js');
  return shortenNumbers(new OBJExporter().parse(scene));
}

/** Миллиметровой точности хватает: файл становится в 3–4 раза меньше. */
export function shortenNumbers(text) {
  return text.replace(/-?\d+\.\d{5,}(e-?\d+)?/g, (n) => {
    const v = +(+n).toFixed(4);
    return Object.is(v, -0) ? '0' : String(v);
  });
}
