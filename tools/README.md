# Утилиты

Все — Python 3 без сборки (кроме `smoke.js` — ему нужны Node и Playwright). `validate_data.py` требует `python -m pip install jsonschema`.
В консоли Windows кириллица видна правильно, если задан `PYTHONIOENCODING=utf-8`
(утилиты ниже переключают вывод в UTF-8 сами).

| Файл | Что делает |
|---|---|
| `play.py` | запуск игры: локальный сервер из корня + браузер (`--map`, `--dev`, `--editor`, `--port`); то же — `play.bat` в корне |
| `new.py` | машины, оружие, банды, отряды: `add` по образцу (`--from`), `set`, `get`, `list`, `rm` — с переводами и трафиком |
| `i18n.py` | строки переводов: `get`, `group`, `find`, `set`, `rm`, `mv`, `missing` |
| `mapq.py` | запросы к карте: сводка, объект по id, поиск по свойствам; `--near X Y R` — рядом с точкой (м), `--limit N` — сколько показать (0 — все) |
| `stores.py` | магазины с интерьером: `scan` — отдельные магазины и пристройки-«крылья» жилых домов с габаритами, `annex` — типовая пристройка (дом → прямоугольник, магазин-прямоугольник вплотную к длинной стене, вход к дороге), `carve` / `split` — отделить крыло или вырезать прямоугольник из слитого контура, `mark` — сделать здание магазином (дверь к дороге), `fill` / `clear` — расставить / убрать типовой интерьер (стеллажи, кассы, холодильники), `plan` — схема интерьера в тексте |
| `objects.py` | объекты-ассеты на карте (`data/objects.json`): `list`, `along` — расставить вдоль дорог рядом с точкой, `scatter` / `unscatter` — мелочь по правилам `objects.json › scatter`, `clear`, `count` |
| `parking.py` | парковки по дорогам карты: `assets` — ассеты `parking_*` в каталог, `fill` — ряды мест и машины вдоль проездов внутри контура (`--in t_…`, `--ascii`), `lot` — готовый штамп портом на узел дороги (`--node ROAD:IDX`, `--connect`), `clear`, `list`; описание — `data/README.md › «Парковки»` |
| `mansion.py` | особняк мафии: `build` — особняк на основной карте (дом «Поляны, 57» b_62280998 в `butovo.citymap.json`: мебель и метки сюжета `mafia.*`; старое здание — в `citymaps/backup/butovo.polyany57.original.json`), карта-песочница `mansion` (citymaps + maps), планировка `data/mansion.json` и ассеты мебели `furn_*` в `objects.json`; `restore` — вернуть старый дом и убрать особняк с основной карты; `preview файл.svg` — схема стен и дверей; комнаты, двери и мебель — списки `ROOMS`, `DOORS`, `EXT_DOORS`, `FURN` в начале файла (повторный `build` всё пересоздаёт) |
| `restaurant.py` | ресторан «Адмирал» в доме Лазарева, 24 (b_47936729): `build` — планировка в `data/mansion.json › venues`, ассеты `rest_*`, мебель, столики с зонтиками и метки `rest.*` на карте; `restore` — вернуть «ТЦ Успех»; `preview` — SVG-схема. Движок — тот же, что у особняка (`js/mansion.js`) |
| `mapedit.py` | правка карты по id: `set`, `unset`, `move`, `copy`, `add`, `rm`; игровая копия пересобирается сама |
| `story.py` | сюжет (`data/story.json`): `list`, `show <id>` — шаги с русскими текстами, `points <карта>` — метки `story_point`, `check <карта>` — все ли `{point}` из сюжета расставлены на карте |
| `aitestmap.py` | тестовая карта `ai_test` («Тест: ИИ машин») для сценариев `js/aitest.js`: улицы 1+1, 2+2, односторонняя, перекрёсток, арена с домами и площадью с бетоном; собирает `citymaps/ai_test.citymap.json`, `maps/ai_test.js` и запись в `maps/maps.json` |
| `collectionmap.py` | карта `collection` («Парковка редких машин»): всё, чего нет в трафике, плюс такси люкс; состав рядов — `ROWS`; собирает `citymaps/collection.citymap.json`, `maps/collection.js` и запись в `maps/maps.json` |
| `validate_data.py` | проверка `data` и `locales` (то же делает игра при запуске); ещё предупреждает о локальной переменной `t` в `js/` |
| `smoke.js` | смоук-тест в браузере без окна (Node + Playwright): загрузка, игра днём / ночью / в сумерках, ошибки консоли, не копятся ли надписи, частицы и следы; время кадра. `node tools/smoke.js [--map random] [--phone]` |
| `samara_fetch.py` | Самара из OpenStreetMap плитками через Overpass (`_ovp.py` — запрос с повторами по зеркалам): `minlat minlon maxlat maxlon выход.osm poi.json [--tiles 3x2]` — карта (дороги, здания, вода, парки, парковки) и POI (магазины, сервисы) |
| `samara_poi.py` | карты «Самара (центр)» (`samara`) и «Самара (город)» (`samara_city`, ядро города 8×6,7 км вдоль Волги): `poi.json analyze` / `apply [--map ID --bbox S W N E --scale K]` — сопоставляет POI со зданиями, ставит магазины с интерьером (целые здания и пристройки к жилым домам), мастерские `repaint`, склады `burglar`. Конвейер: `samara_fetch.py` → `osm2citymap.py` → `samara_poi.py apply` → `objects.py along ID street_lamp --presets avenue,street --step 38` → `objects.py scatter ID` → `_parkall.py ID` (парковки по всем плазам с проездами) → `citymap2js.py` |
| `perfdrive.js` | замер плавности в консоли игры: `await import('./tools/perfdrive.js'); await perfDrive({sec:10, profile:true})` — игрока везут по карте, на выходе время кадра (логика / отрисовка / растеризация) и самые дорогие функции |
| `mapgrow.py` | раздвинуть границу усечённой карты вдоль застройки (полоса вокруг домов за границей) и вернуть из полной карты дома, объекты, дороги, землю: `mapgrow.py butovo_center --from butovo --bbox X0 Y0 X1 Y1`, `--dry --png` — посмотреть |
| `osm2citymap.py` | карта из OpenStreetMap → CityMap |
| `citymap2js.py` | CityMap → `maps/*.js` для игры |
| `validate.py` | проверка файла CityMap по схеме |
| `_textedit.py` | общий модуль: точечная правка JSON и XML без переформатирования |

Подробное описание и примеры — в начале каждого файла (запуск без аргументов печатает его; у `play.py` — `--help`).

## Как устроены new.py, i18n.py, mapedit.py

- **Форматирование не трогается.** JSON данных и XML языков правятся как текст: меняется только нужный
  кусок, остальное остаётся байт в байт (включая CRLF, поля в одну строку, комментарии).
  Карта CityMap пишется через `json.dumps(indent=1)` — тем же форматом, что у `osm2citymap.py`;
  если файл отформатирован иначе, `mapedit.py` откажется (`--force`).
- **Проверка после правки.** `new.py` и `i18n.py` запускают `validate_data.py`; `new.py` при ошибке
  возвращает все файлы как были. `--no-check` — не проверять (например, в серии команд, проверить последней).
- **Удаление осторожное.** `new.py rm` откажет, если на id ссылаются другие данные или код,
  и не даст удалить id, на которые код опирается напрямую (`fist`, `pistol`, `skull`, `police`, `army`).

## Примеры

```
python tools/new.py add vehicle bus --from van --name "Автобус" "Bus" --role "Гражданский · огромный" "Civilian · huge" --traffic 4 --set length_m=9 max_speed_kmh=70
python tools/new.py add vehicle ambulance --from van --name "Скорая" "Ambulance" --look fire
python tools/new.py add weapon smg --from rifle --name "пистолет-пулемёт" "SMG" --set damage=18 fire_interval=0.07
python tools/new.py add gang triads --from mafia --name "Триады" "Triads" --bail "Триады вышли!" "Triads bail out!" --street 20
python tools/i18n.py set toast.fire_out "Пожар потушен" "Fire is out"
python tools/i18n.py set patrol.left --plural "one={n} бандит|few={n} бандита|many={n} бандитов|other={n} бандита" "one={n} bandit|other={n} bandits"
python tools/story.py show example
python tools/story.py check butovo
python tools/mapq.py butovo find landuse=military
python tools/mapedit.py butovo set d_236232502 props.landuse=military
python tools/objects.py along butovo street_lamp --near 2859 1675 700 --presets street --step 30
python tools/objects.py scatter butovo
python tools/objects.py scatter butovo park_benches --near 2500 3200 400
python tools/mapedit.py butovo set o_street_lamp_12 props.light.flicker=0.3
```
