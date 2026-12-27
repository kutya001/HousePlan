# Карты для режима «Город»

`index.json` — список районов, папка района — `city.json` (центр, рельеф, список квадратов) и по файлу на квадрат 500×500 м. Формат описан в `js/model/city.js`.

Файлы собирает `tools/city/fetch_overture.py` (Python: `pyarrow`, `shapely`, `numpy`). Руками их не правят: правки человека хранятся отдельно, в браузере.

## Источники и лицензия

- Здания, дороги, зелень: [Overture Maps](https://overturemaps.org), выпуск указан в `city.json`. Внутри — © участники [OpenStreetMap](https://www.openstreetmap.org/copyright) и Microsoft (контуры зданий). Данные в этой папке распространяются по лицензии [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/): использовать и менять можно, указывая источник и сохраняя ту же лицензию для производных баз данных.
- Рельеф: [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) (SRTM и другие открытые съёмки), сильно сглажен.

Фасады, цвета и часть этажности в карте отсутствуют — программа подбирает их сама.
