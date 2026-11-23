"""Тестовая карта «Тест: ИИ машин» (citymaps/ai_test.citymap.json) — полигон для трафика и полицейских погонь.

Использование:
    py tools/aitestmap.py            # собрать исходник карты и игровую копию maps/ai_test.js, добавить в maps/maps.json

Карта (метры, 700 × 470; x вправо, y вниз). Станции, на которых js/aitest.js ставит сценарии:

  A  y=40   двусторонняя, по полосе в каждую сторону: стоящая машина, медленная машина, встречка, контейнер в полосе
  B  y=110  двусторонняя, по две полосы в сторону: объезд и обгон по соседней полосе
  C  y=170  односторонняя на две полосы (на запад): обгон без встречки
  D  петля x 160…300, y 260…340: перекрёсток крест-накрест (160, 260) — машины пересекают путь друг другу
  E  арена x 360…680, y 220…440: кольцо, внутренние улицы, три дома-«стены» и свободная площадь с бетонными
     блоками и столбиками (600, 385) — погони: стены, обход домов, срезание по площади

Запуск полигона: /?map=ai_test&dev=1&play=1 и в консоли  AITEST.runAll()  (описание — js/aitest.js).
Только стандартная библиотека Python.
"""
import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "citymaps" / "ai_test.citymap.json"
JS = ROOT / "maps" / "ai_test.js"
MAPS = ROOT / "maps" / "maps.json"


def pt(x, y, r=0):
    return {"x": x, "y": y, "r": r}


def road(rid, name, pts, width=8, lanes=2, direction="two-way", preset="street", radius=12):
    return {"id": rid, "name": name, "preset": preset, "width": width, "lanes": lanes, "sidewalk": 3,
            "direction": direction, "surface": "asphalt", "corner": "fillet", "radius": radius,
            "points": [pt(*p) for p in pts], "props": {}}


def building(bid, x, y, w, d, floors=4, rot=0, name=""):
    return {"id": bid, "typeId": "bt_generic", "x": x, "y": y, "rot": rot,
            "overrides": {"width": w, "depth": d, "floors": floors}, "props": {"addr_street": name or "Полигон", "addr_housenumber": bid[-2:]}}


def obj(oid, asset, x, y, rot=0):
    return {"id": oid, "asset": asset, "x": x, "y": y, "rot": rot, "props": {}}


def build():
    roads = [
        # A — двусторонняя 1+1
        road("r_a", "Улица А (стоящая и медленная машина)", [(20, 40, 0), (680, 40, 0)]),
        # B — двусторонняя 2+2
        road("r_b", "Проспект Б (обгон по полосам)", [(20, 110, 0), (680, 110, 0)], width=14, lanes=4, preset="avenue"),
        # C — односторонняя на запад, 2 полосы
        road("r_c", "Улица В (односторонняя)", [(680, 170, 0), (160, 170, 0), (20, 170, 0)], width=10, lanes=2, direction="forward"),
        # соединения по краям
        road("r_w", "Западная", [(20, 40, 0), (20, 110, 0), (20, 170, 0), (20, 260, 0)]),
        road("r_e", "Восточная", [(680, 40, 0), (680, 110, 0), (680, 170, 0), (680, 220, 0)]),
        # D — петля с перекрёстком
        road("r_d1", "Улица Г", [(20, 260, 0), (160, 260, 0), (300, 260, 0), (360, 260, 0)]),
        road("r_d2", "Перекрёсток Г", [(160, 170, 0), (160, 260, 0), (160, 340, 0)]),
        road("r_d3", "Улица Д", [(160, 340, 0), (300, 340, 0), (300, 260, 0)]),
        # E — арена погонь
        road("r_e1", "Арена, север", [(360, 220, 0), (520, 220, 0), (680, 220, 0)]),
        road("r_e2", "Арена, восток", [(680, 220, 0), (680, 330, 0), (680, 440, 0)]),
        road("r_e3", "Арена, юг", [(680, 440, 0), (520, 440, 0), (360, 440, 0)]),
        road("r_e4", "Арена, запад", [(360, 440, 0), (360, 330, 0), (360, 260, 0), (360, 220, 0)]),
        road("r_e5", "Арена, поперечная", [(360, 330, 0), (520, 330, 0), (680, 330, 0)]),
        road("r_e6", "Арена, продольная", [(520, 220, 0), (520, 330, 0), (520, 440, 0)]),
    ]
    buildings = [
        building("b_arena_nw", 440, 275, 110, 80, 5, name="Арена"),
        building("b_arena_ne", 600, 275, 110, 80, 5, name="Арена"),
        building("b_arena_sw", 440, 385, 110, 80, 5, name="Арена"),
        building("b_loop_in", 230, 300, 90, 50, 3, name="Петля"),
    ]
    # твёрдые объекты: контейнеры (прочные) и столбики. Станция A4 — контейнер в полосе: в тест-кейсе ставится сценарием,
    # здесь — постоянные препятствия площади и несколько штук вдоль улиц, чтобы карта была «живой»
    objects = []
    n = 0
    # площадь (600, 385): сетка столбиков и пара контейнеров
    for gx in range(555, 650, 22):
        for gy in range(352, 420, 22):
            if abs(gx - 600) < 12 and abs(gy - 385) < 12:
                continue
            n += 1
            objects.append(obj(f"o_bol_{n}", "bollard", gx, gy))
    for i, (x, y, r) in enumerate([(582, 385, 0), (618, 385, 90), (600, 366, 0), (600, 404, 90)]):
        objects.append(obj(f"o_cont_{i}", "garbage_container", x, y, r))
    return {
        "format": "citymap", "version": 2,
        "meta": {"name": "Тест: ИИ машин", "width": 700, "height": 470, "gridSize": 5,
                 "crs": {"units": "m", "axes": "x-right-y-down", "rotation": "deg-cw", "origin": "top-left"}, "underlays": []},
        "propDefs": [],
        "buildingTypes": [{"id": "bt_generic", "name": "Здание (без уточнения)", "width": 20, "depth": 12, "floors": 2,
                           "floorHeight": 3, "color": "#cbbba3", "roof": "flat", "props": {}}],
        "roads": roads, "terrain": [], "buildings": buildings,
        "districts": [{"id": "d_aitest", "name": "Полигон ИИ", "color": "#3a8fe0", "smooth": False,
                       "points": [{"x": 0, "y": 0}, {"x": 700, "y": 0}, {"x": 700, "y": 470}, {"x": 0, "y": 470}], "props": {}}],
        "objects": objects,
    }


def main():
    doc = build()
    SRC.write_text(json.dumps(doc, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"{SRC}: {SRC.stat().st_size // 1024} КБ")
    subprocess.run([sys.executable, str(ROOT / "tools" / "citymap2js.py"), str(SRC), str(JS)], check=True)
    m = json.loads(MAPS.read_text(encoding="utf-8"))
    if not any(x["id"] == "ai_test" for x in m["maps"]):
        raw = MAPS.read_text(encoding="utf-8")
        raw = raw.replace('{ "id": "parking_test", "icon": "🅿️" }', '{ "id": "parking_test", "icon": "🅿️" },\n    { "id": "ai_test", "icon": "🚦" }')
        MAPS.write_text(raw, encoding="utf-8")
        print("добавлено в maps/maps.json")


if __name__ == "__main__":
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    main()
