# Gorodok

Два проекта без сборки и зависимостей (чистый HTML/JS + Python-утилиты из стандартной библиотеки):

- **CityMap Editor** — корень: `index.html`, `js/*.js`, формат карт в `spec/FORMAT.md`.
- **«Район 404»** — top-down игра в духе GTA: `rayon404/`. Почти вся работа идёт здесь.
  Графика только своя (canvas-код), без чужих ассетов.

Запуск: `python -m http.server` из корня (или конфигурации `rayon404*` в `.claude/launch.json`),
игра — `/rayon404/index.html`, `?dev=1` включает режим разработчика.

## Не читать целиком

- `maps/*.citymap.json` (Бутово — 5 МБ) и `rayon404/maps/*.js` (сгенерированные копии карт) закрыты
  для чтения в `.claude/settings.json`. Для запросов к карте:
  `python tools/mapq.py butovo` (сводка), `… id <id>`, `… find landuse=military`, `… find name~Бутов --in districts`.
  Правка — `python tools/mapedit.py butovo set|unset|move|copy|add|rm …` (игровая копия пересобирается сама).
- Большие JS (`rayon404/js/render/vehicles.js`, `world/roads.js`, `render/world.js`, корневые `js/editor.js`, `js/panels.js`):
  сначала `Grep` по имени функции, потом `Read` с `offset`/`limit`.

## Где что в «Районе 404»

Карта файлов кода и правила глобальной области — `rayon404/js/README.md`. Данные — `rayon404/data/README.md`,
тексты — `rayon404/locales/README.md`. Читать их по нужде, а не все сразу.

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
| банда | `js/gangs.js` |
| текст в игре | только `t('группа.id')`, строку — через `i18n.py set` |
| новое поле в JSON | ещё схема `data/schemas/*.schema.json`, чтение в `js/data.js`, описание в `data/README.md` |
| новый JS-файл | `GAME_FILES` в `js/boot.js` (порядок важен) + строка в `js/README.md` |

## Правила кода

- Файлы `rayon404/js/*` — обычные скрипты с общей глобальной областью, без `import`. Имена верхнего уровня не должны повторяться.
- Не называть локальные переменные `t` (закрывает функцию перевода).
- Числа и характеристики — в `data/*.json`, а не в коде.
- Комментарии и документация — по-русски.

## Проверка

1. `python tools/validate_data.py` — JSON, схемы, перекрёстные ссылки, все ли строки переводов на месте. Запускать после любой правки данных или текстов.
2. В браузере — сначала консоль (`read_console_messages`) и `javascript_tool` (всё глобальное доступно: `player`, `cars`, `wanted=5`, `giveWeapon('pistol',99)`).
   Скриншот — только когда проверяется внешний вид.

В Windows-консоли Python печатает кириллицу кракозябрами: `PYTHONIOENCODING=utf-8` или `sys.stdout.reconfigure(encoding="utf-8")`.
