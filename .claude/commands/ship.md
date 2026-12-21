---
description: Влить готовую ветку в main (опубликовать сайт) после проверки
allowed-tools: Bash(git:*), Bash(gh api:*), Bash(npm test)
---
Опубликуй ветку `$ARGUMENTS` (или текущую), только если владелец уже сказал «влей в main» в этом разговоре. Если не говорил — спроси и остановись.

1. `npm test` локально.
2. Последний запуск GitHub Actions «Тесты» для ветки — `success` (`gh api "repos/kutya001/houseplan/actions/runs?branch=ВЕТКА&per_page=1"`).
3. Ветка идёт прямо от `main` (fast-forward): `git merge-base --is-ancestor origin/main HEAD`.
4. `git push origin HEAD:main`.
5. Дождись, что прошёл «pages build and deployment», и сообщи, что сайт обновлён.
