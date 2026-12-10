# Gorodok — «Район 404»

Top-down игра в духе GTA. Без сборки и зависимостей (чистый HTML/JS + Python-утилиты из стандартной библиотеки).
Графика только своя (canvas-код), без чужих ассетов.

Корень репозитория — игра: `index.html`, `js/`, `data/`, `locales/`, `maps/` (игровые копии карт).
Рядом: `citymaps/` — исходники карт CityMap, `editor/` — редактор карт CityMap Editor (формат — `editor/spec/FORMAT.md`),
`tools/` — утилиты, `previews/` — отдельные витрины машин.

Запуск: `play.bat` / `python tools/play.py` (сервер + браузер), `python -m http.server` из корня или конфигурации `rayon404*` в `.claude/launch.json`;
игра — `/` (без `?map` — Южное Бутово (урезанная карта; старое полное Бутово — только архив `citymaps/backup/butovo.full.citymap.json`), `DEFAULT_MAP` в `index.html`; `?map=random` — процедурный город), `?dev=1` включает режим разработчика; редактор — `/editor/`.

## Не читать целиком

- `citymaps/*.citymap.json` (Бутово — 5 МБ) и `maps/*.js` (сгенерированные копии карт) не читать
  (запрет должен стоять в `.claude/settings.json › permissions.deny`; если его там нет — всё равно не читать). Для запросов к карте:
  `python tools/mapq.py butovo` (сводка), `… id <id>`, `… find landuse=military`, `… find name~Бутов --in districts`.
  Правка — `python tools/mapedit.py butovo set|unset|move|copy|add|rm …` (игровая копия пересобирается сама).
- Большие JS (`js/render/vehicles.js`, `js/world/roads.js`, `js/render/world.js`, в редакторе `editor/js/editor.js`, `editor/js/panels.js`):
  сначала `Grep` по имени функции, потом `Read` с `offset`/`limit`.

## Где что в «Районе 404»

Карта файлов кода и правила глобальной области — `js/README.md`. Данные — `data/README.md`,
тексты — `locales/README.md`. Читать их по нужде, а не все сразу.

**Сначала утилиты, а не ручная правка** (они сохраняют форматирование, сами запускают проверку и откатывают при ошибке; запуск без аргументов печатает справку, обзор — `tools/README.md`):

- машина / оружие / банда / отряд: `python tools/new.py add vehicle bus --from van --name "Автобус" "Bus" --traffic 4 --set max_speed_kmh=70`;
  правка полей — `new.py set vehicle bus k=v`, просмотр — `new.py get …`, `new.py list`, удаление — `new.py rm …`;
- тексты: `python tools/i18n.py set toast.key "рус" "eng"`, `get`, `find`, `group`, `mv`, `rm`, `missing`.

Руками остаётся только код:

| Что | Где |
|---|---|
| особый вид машины | **сначала `js/render/CARS.md`** (оси, основы, помощники, витрина); новая `drawXxxCar` в `js/render/vehicles.js` + запись в `CAR_DRAW` (вид как у существующей — `new.py … --look fire`) |
| поведение оружия, вид в руках, иконка | `js/weapons.js`, `js/render/world.js`, `drawGunIcon` в `js/cops.js` |
| ИИ силовиков / выезд отряда | `js/cops.js`, `js/roadblocks.js`, `js/army.js`; `data/law.json › dispatch` |
| банда (и её боевой дух, кучки на тротуаре) | `js/gangs.js`; числа — `data/factions.json › morale`, `street_group` |
| нрав прохожих (убежать / дать сдачи), разговоры и жесты | `js/peds.js`, руки — `drawPedArms` в `js/render/world.js`; числа — `data/peds.json › temper`, `talk` |
| миссии такси / патруля / парамедика / пожарного / грабителя | `js/missions/*.js` (грабитель: склад — `props.service=burglar` на доме карты, магазины — `props.shop`); числа подработок — `data/jobs.json`; больницы — `HOSPITALS` в `js/state.js` |
| объект на карте (фонарь, столбик…): вид, твёрдость, разрушаемость, свет | ассет — `data/objects.json` (формат — `data/README.md`, «Объекты-ассеты»), код не нужен; расставить — редактор (инструмент «Объект»), `python tools/objects.py along …` или правилом в `objects.json › scatter` + `objects.py scatter butovo`; поведение всех объектов — `js/objects.js` |
| парковка (ряды мест, машины, фонари, целая парковка у дороги) | ассеты `parking_*` в `data/objects.json`, раскладка по дорогам и узлам — `python tools/parking.py` (`fill butovo --in t_…`, `lot … --node ROAD:IDX`; `data/README.md › «Парковки»`), код не нужен |
| магазин с интерьером (пристройка к дому или отдельный): здание карты `props.service=store` + расстановка | `python tools/stores.py scan butovo` (габариты), `carve` / `mark` / `fill`; ассеты «Магазин» и правила — `data/objects.json` (`stores`); движок — `js/stores.js` |
| метро: трасса, станции, поезда, вестибюли | `data/metro.json` (ось и станции в метрах карты; вестибюли — дома OSM `transportation`/`train_station` на оси), рисование, расписание, эскалаторы, пассажиры — `js/metro.js` |
| сцены за окном метро (кордон, погоня, разборка, поджог, военная колонна на перегоне) | заданные и числа — `data/metro.json › lines › scenes`, `scenes`; код — `js/metroscenes.js` |
| особняк мафии (дом «Поляны, 57» с интерьером: комнаты, двери, мебель) | **стоит на основной карте** на месте дома b_62280998 (старый дом — в `citymaps/backup/butovo.polyany57.original.json`, вернуть — `py tools/mansion.py restore`); `python tools/mansion.py build` (списки `ROOMS`/`DOORS`/`FURN`/`STORY_POINTS` в начале файла; пересоздаёт и отдельную карту-песочницу `mansion`), данные — `data/mansion.json`, код — `js/mansion.js`; смотреть — `/?dev=1&play=1&at=4669,1176` (или песочница `/?map=mansion&dev=1&play=1&at=130,140`) |
| миссии мафии (бильярд, покер, «Черепа», «Сходняк»: портной, лимузин, засада у ресторана; с кат-сценами) | **данные**: `mafia_billiards` и `mafia_poker` (`after` — открывается после первой), кат-сцены `mafia_*` в `data/story.json`, метки `mafia.*` ставит `tools/mansion.py`; клей со столами — `js/missions/mafia.js` (числа — `billiards.json › mission`, `poker.json › mission`); сопровождение и засада — шаги `board` / `protect` / `combat` / `raid` (`js/missions/escort.js`), «Сходняк» — `mafia_summit` (`?dev=1&play=1&mission=mafia_summit`); смотреть — `py tools/story.py show mafia_poker`, играть — `/?dev=1&play=1&at=4663,1160` (круг запуска у парадной двери) |
| ресторан «Адмирал» (Лазарева, 24: залы, VIP-кабинет для сходняка, сцена, террасы с зонтиками) | `python tools/restaurant.py build` (списки `ROOMS`/`DOORS`/`FURN`/`STORY_POINTS` в начале файла; `restore` возвращает «ТЦ Успех»); данные — `data/mansion.json › venues`, ассеты `rest_*`, код — общий с особняком `js/mansion.js`; метки `rest.*`; смотреть — `/?dev=1&play=1&at=3923,1535` |
| бойцовский клуб «Нокдаун» (бывший склад на Бартеневской, 10: зал боёв с рингом и трибунами, бар, касса ставок с табло коэффициентов, раздевалки, разминка, кабинет организатора) | `python tools/fightclub.py build` (списки `ROOMS`/`DOORS`/`FURN`/`STORY_POINTS` в начале файла; `restore` возвращает склад); план в осях здания (дом повёрнут, `layout.rot`), данные — `data/mansion.json › venues`, ассеты `fc_*`, код — общий `js/mansion.js`; метки `fc.*`; смотреть — `/?dev=1&play=1&at=3855,953` (зал боёв) |
| договорные бои и ставки в клубе «Нокдаун» (расписание по вечерам, касса, пул бойцов со скрытыми параметрами, подсказки распорядителя) | **данные**: `data/fights.json` (формат — `data/README.md › «Ставки на бои»`), тексты — группа `fight`, диалоги `fc_cashier` / `fc_host` в `data/dialogs.json`; движок — `js/fights.js`; новый боец — запись в `fighters` + `i18n.py set fight.f_<id>`; смотреть — `/?dev=1&play=1&at=3855,953` и `fightsNow()` в консоли |
| бильярд (стол в особняке, физика шаров, правила) | числа и цвета — `data/billiards.json`, код — `js/billiards.js`; стол — ассет `furn_pool_table` в `data/objects.json`; проверка физики без браузера — загрузить файл в `vm` с заглушками |
| покер (стол в казино особняка, Техасский холдем против бандитов-ИИ) | ставки, соперники, тайминги и цвета — `data/poker.json`, код — `js/poker.js`; стол — ассет `furn_poker_table` (`tools/mansion.py`); карты рисует `js/render/cards.js` (витрина — `previews/cards-preview.html`); проверка логики без браузера — загрузить файлы в `vm` с заглушками |
| миссия мафии «Ревизия» (налёт на армейский склад: полковник у дона, фургон в 22:00, пять ящиков до 6:00, погоня прапорщика на джипе) | **данные**: `mafia_heist` + кат-сцены `mafia_heist_*` в `data/story.json` (идёт после «Сходняка»); метки `heist.*` на карте (`depot`, `office`, `jeep`, `exit`, `warehouse`); шаги `crates` / `deadline` / `gunner` / `chase` — `js/missions/heist.js`; смотреть — `?dev=1&play=1&mission=mafia_heist`, на самом складе — `/?dev=1&play=1&at=3096,3688` |
| миссия, кат-сцена, диалог | **данные**: `data/story.json` (шаги `say`, `goto`, `cutscene`, `cam`, `spawn_*`, `win`… — формат в `data/README.md › «Сюжет»`), движок `js/story.js`; навык `story-mission`; смотреть — `py tools/story.py show <id>`; место действия — метка `story_point` на карте |
| гонка (трасса, соперники, награды) | **данные**: `data/races.json` (формат — `data/README.md`), движок `js/missions/race.js`; гонка — миссия: блокирует другие миссии и подработки (`RACE`, `missionLock`); смотреть — `/?dev=1&play=1&at=3660,3372&car=sport` (стать на круг у склада) |
| коллекционные и редкие машины (Bison, Jefferson, Yamamoto, Monarch, Quasar — не в трафике) | вид — `drawBisonCar` и соседи в `js/render/vehicles.js`; выставка всех редких — `py tools/collectionmap.py` (новую редкую машину добавить в `ROWS`), смотреть — `/?map=collection&dev=1&play=1&at=75,48` |
| диалог с собеседником / магазин (не сюжетная кат-сцена) | **данные**: `data/dialogs.json` (формат — `data/README.md`), движок `js/dialog.js`; новое условие или действие — `dialogCondDef` / `dialogFxDef`; поставить в мир — `dialogPlace` |
| текст в игре | только `t('группа.id')`, строку — через `i18n.py set` |
| новое поле в JSON | ещё схема `data/schemas/*.schema.json`, чтение в `js/data.js`, описание в `data/README.md` |
| новый JS-файл | `GAME_FILES` в `js/boot.js` (порядок важен) + строка в `js/README.md` |

## Отладка (навык `debug-game`)

- Игра из адреса без кликов: `/?dev=1&play=1&at=x,y&clock=12&stars=2&car=sport&mission=id&cutscene=id&pause=1&seed=7` (`at` — метры карты).
- В консоли — объект `dbg` (`js/debug.js`, `dbg.help()`): `state()`, `near(r)`, `tp`, `place`, `pause` / `step(n)`, `log()`, `perf()`, `autoplay(id)`, `selfcheck()`.
- ИИ машин (трафик и погони, `js/carai.js`) проверяется полигоном: `/?map=ai_test&dev=1&play=1`, в консоли `AITEST.runAll()` (все сценарии с вердиктом за пару секунд), `AITEST.watch(id)` — посмотреть; карта — `py tools/aitestmap.py`. После правки ИИ — прогнать `runAll()`.
- Навыки проекта (`.claude/skills/`): `story-mission` (миссии и кат-сцены), `debug-game`, `map-edit`, `verify`.
- На этой машине Python — `py` (в PATH `python` — заглушка Магазина). Если окно браузера скрыто, канвас 0×0 — см. `debug-game`.

## Правила кода

- Файлы `js/*` — обычные скрипты с общей глобальной областью, без `import`. Имена верхнего уровня не должны повторяться.
- Не называть локальные переменные `t` (закрывает функцию перевода).
- Числа и характеристики — в `data/*.json`, а не в коде.
- Комментарии и документация — по-русски.

## Git

- Работаем прямо в `main`: коммит и пуш в `main` без промежуточных веток и PR, если явно не сказано работать в другой ветке.

## Проверка

1. `python tools/validate_data.py` — JSON, схемы, перекрёстные ссылки, все ли строки переводов на месте. Запускать после любой правки данных или текстов.
   После правки кода — `node tools/smoke.js` (браузер без окна: нет ли ошибок в консоли, время кадра; `--phone` — как на телефоне).
2. В браузере — сначала консоль (`read_console_messages`) и `javascript_tool` (всё глобальное доступно: `player`, `cars`, `wanted=5`, `giveWeapon('pistol',99)`).
   Скриншот — только когда проверяется внешний вид.

В Windows-консоли Python печатает кириллицу кракозябрами: `PYTHONIOENCODING=utf-8` или `sys.stdout.reconfigure(encoding="utf-8")`.
