/** Приложение в настоящем браузере для сквозных тестов: сервер, Chromium, быстрая графика, сбор ошибок консоли. */
import { createRequire } from 'node:module';
import { startServer } from '../serve.mjs';

// require понимает и локальный node_modules, и глобально установленный playwright
const { chromium } = createRequire(import.meta.url)('playwright');

/** @returns {{ page, errors, loadPreset(id), close() }} */
export async function openApp({ view = 'split', viewport = { width: 1280, height: 820 }, context = {} } = {}) {
  const { server, url } = await startServer(0);
  const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport, ...context });
  const errors = [];
  page.setDefaultTimeout(180000);
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    // адрес — в тексте: иначе не видно, что именно не загрузилось (шрифты Google в тестах не нужны)
    const text = `${m.text()} ${m.location()?.url || ''}`.trim();
    if (m.type() === 'error' && !/ERR_FAILED|fonts\.g/.test(text)) errors.push(text);
  });
  await page.route('**/fonts.googleapis.com/**', (r) => r.abort());
  await page.route('**/fonts.gstatic.com/**', (r) => r.abort());
  await page.goto(`${url}/index.html`);
  await page.evaluate((v) => {
    localStorage.clear();
    localStorage.setItem('houseplan.view.v1', v);
    // программная отрисовка: «быстрая» графика — тесты проверяют поведение, а не картинку
    localStorage.setItem('houseplan.settings.v1', JSON.stringify({ quality: 'low' }));
  }, view);
  await page.reload();
  await page.waitForFunction(() => window.houseplan?.project);
  return {
    page,
    errors,
    loadPreset: (id) =>
      page.evaluate(async (pid) => {
        const m = await import('./js/model/presets.js');
        const r = m.buildHousePreset(pid, {});
        window.houseplan.commands.loadProject(r.project || r);
      }, id),
    async close() {
      await browser.close();
      server.close();
    },
  };
}
