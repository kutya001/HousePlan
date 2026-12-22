---
name: publish
description: Порядок публикации HousePlan на GitHub Pages — ветка, тесты, GitHub Actions, вопрос владельцу, fast-forward в main, проверка деплоя. Использовать перед любым пушем в main.
---
# Публикация HousePlan

Сайт — это ветка `main` репозитория `kutya001/HousePlan`; Pages раздаёт её как есть (`.nojekyll`).

1. Работа идёт в отдельной ветке; `npm test` — зелёный.
2. `git push -u origin ВЕТКА`; ждать workflow «Тесты» (модульные + Chromium e2e, ~5–8 минут):
   `gh api "repos/kutya001/houseplan/actions/runs?branch=ВЕТКА&per_page=1" --jq '.workflow_runs[0] | [.status,.conclusion]'`.
   Упало — логи: `gh api repos/kutya001/houseplan/actions/jobs/JOB_ID/logs`.
3. **Спросить владельца** «Влить в main?» — без его «да» в `main` не пушить.
4. `git push origin HEAD:main` (только fast-forward, без `--force`).
5. Дождаться «pages build and deployment» со статусом success.
6. Номер версии (`js/version.js`, `package.json`, `package-lock.json`, `CACHE` в `sw.js`) уже должен быть поднят, иначе у пользователей останется старая версия в офлайн-кэше.
