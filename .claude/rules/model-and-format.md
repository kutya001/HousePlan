---
paths:
  - "js/model/**"
  - "js/io/**"
  - "js/geometry/**"
---
# Модель проекта и форматы

- Проект — простой JSON (см. README, «Формат проекта»): `levels`, `walls`, `openings`, `rooms`, `stairs`, `items`, `roofs`, `zones`, `site`.
- Объекты участка — `items` с `levelId: 'site'` (`SITE_LEVEL`). Отметка высоты земли — предмет `height_mark` с полем `ground`.
- Новые объекты создавать фабриками из `model/factories.js` (они ставят id и значения по умолчанию).
- Правка проекта — только через `store.commit((p) => { … })`: так работает отмена и пересборка 2D/3D.
- Загруженный файл всегда проходит `normalizeProject`; старые файлы без нового поля должны открываться.
- Формат «для ИИ» (`houseplan-ai`) — `io/exchange.js`; поля, которые знает ИИ, описаны в `io/aiPrompt.js`.
