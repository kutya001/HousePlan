---
description: Проверить изменения в текущей ветке по правилам HousePlan
allowed-tools: Bash(git diff:*), Bash(git log:*), Bash(git status:*), Bash(npm test), Bash(node --check:*), Read, Grep, Glob
---
Проверь изменения текущей ветки относительно `main` (`git diff main...HEAD` и незакоммиченное).

Смотри по правилам из `CLAUDE.md` и `.claude/rules/`:
1. Нет ли `three`, `document`, `window` в `js/model`, `js/geometry`, `js/core`, `js/ai`.
2. Новое поле проекта прошло весь путь: `normalizeProject` → `schemas.js` → `io/exchange.js` → `io/aiPrompt.js` → README.
3. Нет ли совпадающих граней в новой 3D-геометрии, NaN, лишней детализации на телефоне.
4. Есть ли тест на исправленный баг, обновлено ли число тестов в README, поднята ли версия (`js/version.js`, `package.json`, `CACHE` в `sw.js`).
5. Тексты интерфейса — по-русски и понятны.

Запусти `npm test`. Ответ: сначала что обязательно исправить, потом что желательно; по каждому пункту — файл и строка.
$ARGUMENTS
