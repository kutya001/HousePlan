/**
 * Для модульных тестов 3D-сборки: в браузере «three» задаёт importmap в index.html,
 * в node — этот обработчик разрешения модулей.
 */
const VENDOR = new URL('../../vendor/three/', import.meta.url);

export async function resolve(specifier, context, next) {
  if (specifier === 'three') return next(new URL('three.module.min.js', VENDOR).href, context);
  if (specifier.startsWith('three/addons/')) return next(new URL('addons/' + specifier.slice('three/addons/'.length), VENDOR).href, context);
  return next(specifier, context);
}
