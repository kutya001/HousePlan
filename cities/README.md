# Карты для режима «Город»

`index.json` — список городов. Папка города:

- `city.json` — центр, границы в метрах, список квадратов, населённые пункты, источник;
- `<i>_<j>.json` — квадрат 1000×1000 м: здания, дороги, зелень (формат — в `js/model/city.js`); грузятся только те, что рядом со взглядом;
- `heights.json` — рельеф: по городу шаг 100 м, вокруг (горы на горизонте) — 500 м;
- `overview.webp` — общий вид сверху, 12,5 м на точку: карта издалека и земля в 3D вдали;
- `far.bin` — крупные здания для вида издалека, 9 байт на каждое.

Собрать заново (Python: `pyarrow`, `shapely`, `numpy`, `pillow`; потом Node):

```bash
python tools/city/fetch_overture.py --id bishkek --name Бишкек --lat 42.8759 --lon 74.6037 --box=-30,-12,30,20 --release 2026-12-16.0 --replaces bishkek-asanbaj
node tools/city/overview.mjs bishkek
python tools/city/fetch_overture.py --id karakol --name Каракол --lat 42.4907 --lon 78.3936 --box=-9,-11,8,8 --release 2026-12-16.0 --lake 1601 --flats 3
node tools/city/overview.mjs karakol
```

`--lake` — высота воды большого озера за краем карты (рисуется водой), `--flats` — обычная этажность жилых домов там, где карта её не знает. Если расширяете границы (`--box`), берите чистую папку `--cache`: скачанное помнит прежние.

`far.bin` пересобирают и тогда, когда меняются догадки об этажности (`completeBuildings`) или узнаваемые здания (`js/model/landmarks.js`): тест сверяет его с квадратами. Файлы руками не правят: правки человека хранятся отдельно, в браузере.

## Источники и лицензия

- Здания, дороги, зелень: [Overture Maps](https://overturemaps.org), выпуск указан в `city.json`. Внутри — © участники [OpenStreetMap](https://www.openstreetmap.org/copyright) и Microsoft (контуры зданий). Данные в этой папке распространяются по лицензии [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/): использовать и менять можно, указывая источник и сохраняя ту же лицензию для производных баз данных.
- Рельеф: [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) (SRTM и другие открытые съёмки), сильно сглажен.

Фасады, цвета и часть этажности в карте отсутствуют — программа подбирает их сама.
