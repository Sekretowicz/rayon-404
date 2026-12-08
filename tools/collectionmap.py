"""Карта «Парковка редких машин» (citymaps/collection.citymap.json) — всё, чего не встретить в потоке.

Использование:
    py tools/collectionmap.py        # собрать исходник карты и игровую копию maps/collection.js, добавить в maps/maps.json

Площадка в кольце улиц, четыре ряда (метры, 150 × 120; капоты смотрят на север):
коллекционные; награды и бандитские; силовики; крупная техника. Состав рядов — ROWS.
Метки parked_car с keep=true: машина стоит всегда (даже ещё не открытая) и возвращается, когда место ушло с экрана.

Запуск: /?map=collection&dev=1&play=1&at=75,48
Только стандартная библиотека Python.
"""
import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "citymaps" / "collection.citymap.json"
JS = ROOT / "maps" / "collection.js"
MAPS = ROOT / "maps" / "maps.json"

CX = 75
# (y ряда, шаг между машинами, рисовать ли разметку мест, машины)
ROWS = [
    (40, 5, True, ["bison", "jefferson", "yamamoto", "monarch", "quasar"]),
    (55, 5, True, ["taxi_lux", "hell_limo", "mafia", "gang"]),
    (69, 5, True, ["swat", "fbi", "jeep_army"]),
    (84, 18, False, ["army", "tank", "heli"]),
]


def pt(x, y, r=0):
    return {"x": x, "y": y, "r": r}


def road(rid, name, pts):
    return {"id": rid, "name": name, "preset": "street", "width": 8, "lanes": 2, "sidewalk": 3,
            "direction": "two-way", "surface": "asphalt", "corner": "fillet", "radius": 10,
            "points": [pt(*p) for p in pts], "props": {}}


def obj(oid, asset, x, y, rot=0, props=None):
    return {"id": oid, "asset": asset, "x": x, "y": y, "rot": rot, "props": props or {}}


def build():
    roads = [
        road("r_n", "Выставочная, север", [(18, 15), (132, 15)]),
        road("r_e", "Выставочная, восток", [(132, 15), (132, 105)]),
        road("r_s", "Выставочная, юг", [(132, 105), (18, 105)]),
        road("r_w", "Выставочная, запад", [(18, 105), (18, 15)]),
    ]
    terrain = [{"id": "t_lot", "kind": "plaza", "smooth": False, "props": {},
                "points": [{"x": 28, "y": 25}, {"x": 122, "y": 25}, {"x": 122, "y": 95}, {"x": 28, "y": 95}]}]
    objects = []
    for r, (y, step, bays, cars) in enumerate(ROWS):
        x0 = CX - step * (len(cars) - 1) / 2
        for i, car in enumerate(cars):
            x = x0 + step * i
            if bays:
                objects.append(obj(f"o_bay_{r}_{i}", "parking_row_1", x, y))
            objects.append(obj(f"o_car_{car}", "parked_car", x, y, 0, {"car": car, "keep": True}))
    for i, (x, y) in enumerate([(31, 28), (119, 28), (31, 62), (119, 62), (31, 92), (119, 92)]):
        objects.append(obj(f"o_lamp_{i}", "park_lamp", x, y))
    return {
        "format": "citymap", "version": 2,
        "meta": {"name": "Парковка редких машин", "width": 150, "height": 120, "gridSize": 5,
                 "crs": {"units": "m", "axes": "x-right-y-down", "rotation": "deg-cw", "origin": "top-left"}, "underlays": []},
        "propDefs": [],
        "buildingTypes": [{"id": "bt_generic", "name": "Здание (без уточнения)", "width": 20, "depth": 12, "floors": 2,
                           "floorHeight": 3, "color": "#cbbba3", "roof": "flat", "props": {}}],
        "roads": roads, "terrain": terrain, "buildings": [],
        "districts": [{"id": "d_collection", "name": "Выставка", "color": "#d4a72c", "smooth": False,
                       "points": [{"x": 0, "y": 0}, {"x": 150, "y": 0}, {"x": 150, "y": 120}, {"x": 0, "y": 120}], "props": {}}],
        "objects": objects,
    }


def main():
    doc = build()
    SRC.write_text(json.dumps(doc, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"{SRC}: {SRC.stat().st_size // 1024} КБ")
    subprocess.run([sys.executable, str(ROOT / "tools" / "citymap2js.py"), str(SRC), str(JS)], check=True)
    m = json.loads(MAPS.read_text(encoding="utf-8"))
    if not any(x["id"] == "collection" for x in m["maps"]):
        raw = MAPS.read_text(encoding="utf-8")
        anchor = '{ "id": "mansion", "icon": "🏛️" }'
        assert anchor in raw, "в maps/maps.json нет записи mansion — добавьте collection руками"
        MAPS.write_text(raw.replace(anchor, anchor + ',\n    { "id": "collection", "icon": "🏆" }'), encoding="utf-8")
        print("добавлено в maps/maps.json")


if __name__ == "__main__":
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    main()
