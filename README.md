# Район 404

Top-down игра в духе GTA. Чистый HTML/JS, без сборки и зависимостей; вся графика рисуется кодом на canvas.

## Запуск

Игра читает данные через `fetch`, поэтому нужен локальный сервер (из корня репозитория):

```bash
python -m http.server 8765
```

Игра — http://localhost:8765/ (`?dev=1` — режим разработчика, `?map=butovo` — сразу реальная карта, `?lang=en` — английский).
Редактор карт — http://localhost:8765/editor/.

## Что где

| Папка | Что там |
|---|---|
| `index.html`, `js/` | игра: разметка и код (по файлам на тему, порядок загрузки и правила — [js/README.md](js/README.md)) |
| `data/` | машины, оружие, полиция, банды, пешеходы, трафик, предметы — JSON со схемами ([data/README.md](data/README.md)) |
| `locales/` | все тексты игры, русский и английский ([locales/README.md](locales/README.md)) |
| `maps/` | карты для игры (`*.js`, собираются из `citymaps/`) и список карт меню `maps.json` |
| `citymaps/` | исходники карт в формате CityMap (`*.citymap.json`) |
| `editor/` | CityMap Editor — векторный редактор карт и спецификация формата ([editor/README.md](editor/README.md)) |
| `tools/` | утилиты на Python: данные, переводы, карты ([tools/README.md](tools/README.md)) |
| `previews/` | отдельные страницы-витрины машин и вертолётов |

Проверка данных и языков без браузера:

```bash
python tools/validate_data.py
```

## Реальная карта (OpenStreetMap)

Кусок города из OSM → исходник CityMap → JS-файл, который игра подхватывает по `?map=имя`:

```bash
python tools/osm2citymap.py butovo.osm citymaps/butovo.citymap.json --name "Южное Бутово (OSM)" --clip-relation 1257403 --clip-buffer 50 --clip-cut-road "Варшавское шоссе"
python tools/citymap2js.py citymaps/butovo.citymap.json maps/butovo.js
```

`butovo.osm` — выгрузка по прямоугольнику вокруг района (Overpass `api/map?bbox=…`); `--clip-relation 1257403`
оставляет только то, что внутри административной границы Южного Бутово плюс 50 м; `--clip-cut-road` режет район
вдоль Варшавского шоссе (граница идёт по нему) и оставляет самый большой кусок — без шоссе и полос за ним. Граница пишется в карту
районом с `props.map_boundary`, и игра за неё не рисует и не пускает.

Карта выбирается в главном меню игры (или `index.html?map=butovo`; без параметра — процедурный город).
Чтобы новая карта появилась в меню, добавь её в `maps/maps.json` (`{ "id": "имя", "icon": "🏙️" }`,
файл — `maps/имя.js`) и название в `locales/*.xml`, группа `<maps>`: `<s id="имя">…</s>`
и, по желанию, подпись `<s id="имя_note">…</s>`. Здания сложной формы
(Г, П, дуга) получают настоящий контур `footprint` (см. [editor/spec/FORMAT.md](editor/spec/FORMAT.md) §4.4); для движков без многоугольников
есть `--split` — тогда такие здания делятся на прямоугольники.
Масштаб в игре: 10 px = 1 м. Данные © участники OpenStreetMap, ODbL: подпись в игре обязательна.
