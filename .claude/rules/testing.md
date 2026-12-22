---
paths:
  - "test/**"
  - "js/**/*.js"
---
# Тесты

- Модульные: `test/unit/*.test.mjs`, `node:test` + `node:assert/strict`. Запуск `npm test`; `three` подключает `test/support/register.mjs`.
- Сквозные: `test/e2e/app.test.mjs` (Playwright, Chromium, swiftshader, графика `low`). Приложение доступно как `window.houseplan` (`project`, `store`, `state`, `view3d`, `ui`). Тесты идут по порядку и делят одну страницу — после теста возвращать настройки и делать `store.undo()` за собой. Последний тест проверяет, что в консоли нет ошибок.
- Прогулка: управление и физика — `test/unit/walk.test.mjs` (без браузера, быстро), клавиши, мышь и джойстик — `test/e2e/walk.test.mjs`. Общий запуск браузера — `test/support/browser.mjs`.
- Исправил баг — добавь тест, который **падает без исправления** (так сделаны тесты на мерцание граней в `zfight.test.mjs`).
- 3D-геометрию проверять в node: сборка `buildScene(project, { activeLevelId, roofs, furniture, textures: false, layers: {}, edges: false })`, затем обход мешей — нет NaN, нет совпадающих граней, предметы в своих габаритах.
- Ожидание в e2e — `page.waitForFunction(...)`, а не фиксированные паузы; CI медленный.
- Число модульных тестов указано в README — обновлять.
