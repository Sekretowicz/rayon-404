---
name: map-edit
description: Правка и просмотр карты «Района 404» (CityMap) — запросы, правка объектов и свойств, расстановка объектов, метки для миссий, редактор карт. Использовать, когда нужно что-то найти на карте, поставить, подвинуть, переименовать или проверить.
---

# Карта

**Файлы карты целиком не читать** (`citymaps/*.citymap.json` — 5 МБ, `maps/*.js` — сборка). Только утилиты:

| Нужно | Команда |
|---|---|
| сводка карты | `py tools/mapq.py butovo` |
| сущность по id | `py tools/mapq.py butovo id <id>` |
| поиск | `py tools/mapq.py butovo find landuse=military`, `… find name~Бутов --in districts`, `--near X Y R` (метры) |
| правка | `py tools/mapedit.py butovo set <id> props.k=v` · `unset` · `move` · `copy` · `add` · `rm` (игровая копия `maps/` пересоберётся сама) |
| объекты (фонари…) | `py tools/objects.py along butovo street_lamp --near X Y R --presets street --step 30`, `scatter`, `count`, `clear` |
| парковки | `py tools/parking.py fill butovo --in t_<контур plaza> --ascii --dry` (ряды и машины по проездам `parking_aisle`), `py tools/parking.py lot butovo parking_lot_8x4 --node r_…:0 --connect` (штамп портом на узел дороги), `clear`, `list` |
| метки сюжета | `py tools/story.py points butovo`, `py tools/story.py check butovo` |

- Координаты везде — **метры карты** (в игре px = м × `PXM`; `dbg.state()` показывает метры). Что в точке — `dbg.near(r)` в игре.
- Визуально — редактор `/editor/` (`py tools/play.py --editor`): формат — `editor/spec/FORMAT.md`, описание — `editor/README.md`.
- Метка для миссии — объект `story_point` с `props.story="ключ"` (в редакторе: «Объект» → «Сюжет»); сюжет ссылается на неё `{ "point": "ключ" }`.
- Новый вид объекта (скамейка, ларёк…) — запись в `data/objects.json`, код не нужен (`data/README.md › «Объекты-ассеты»`).
- Карту Бутово нельзя пересобирать из OSM (`osm2citymap.py`) без потери расставленного вручную.
- После правки: `py tools/validate_data.py`, `py tools/story.py check butovo`, посмотреть в игре (навык `debug-game`).
