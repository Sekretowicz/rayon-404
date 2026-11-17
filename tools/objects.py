"""Объекты-ассеты на карте CityMap: фонари, столбики и прочее из data/objects.json.

    python tools/objects.py list                                        # ассеты каталога
    python tools/objects.py along butovo street_lamp --near 2324 2138 600
    python tools/objects.py along butovo street_lamp --near 2324 2138 600 --step 30 --sides auto --presets highway,avenue,street
    python tools/objects.py clear butovo street_lamp --near 2324 2138 600   # убрать (без ассета — все объекты)
    python tools/objects.py count butovo                                 # сколько каких объектов на карте

along — расставить ассет вдоль автомобильных дорог (как их видит игра: ломаная по точкам, полуширина
clamp(width/2, 2.4, 9) м) с шагом --step м, на --offset м от края проезжей части внутрь тротуара, «лицом»
(−y ассета) к дороге. --sides: both — с двух сторон вразбежку, right / left — по ходу точек дороги,
auto (по умолчанию) — с двух сторон на дорогах шире --wide м (12), иначе справа. Пропускает точки на проезжей
части других дорог, на поперечных пешеходных дорожках (переходы), внутри домов и ближе --gap м (6) к уже стоящим объектам.
Без --near — по всей карте (тысячи объектов: подумайте дважды).

Один объект по id — tools/mapedit.py (set / move / rm), поиск — tools/mapq.py butovo find asset=street_lamp.
--dry — показать, что изменится, и не записывать; --no-build — не пересобирать maps/<карта>.js.
Только стандартная библиотека Python.
"""
import json
import math
import subprocess
import sys
from pathlib import Path

from _textedit import DATA, GAME, ROOT, read, write

CAR_PRESETS = ("highway", "avenue", "street", "lane")   # как в игре (js/world/roads.js): остальное — пешеходное
NOCAR = {"parking_aisle", "driveway", "drive-through"}
HALF_MIN, HALF_MAX = 2.4, 9.0                           # полуширина проезжей части в игре, м карты (UM(16), UM(60) / PXM)
FOOT_HALF = 0.3                                         # запас вокруг пешеходных дорожек, м: только чтобы не встать прямо на дорожку (вдоль проспектов в OSM тротуар — отдельная дорожка)


def map_path(arg):
    p = Path(arg)
    return p if p.exists() else ROOT / "citymaps" / f"{arg}.citymap.json"


def dump(doc, nl):
    return json.dumps(doc, ensure_ascii=False, indent=1).replace("\n", nl)


def opt(argv, name, n=1, default=None, conv=str):
    if name not in argv:
        return default
    i = argv.index(name)
    vals = [conv(v) for v in argv[i + 1:i + 1 + n]]
    del argv[i:i + 1 + n]
    return vals if n > 1 else vals[0]


def road_half(r):
    return min(max(r.get("width", 6) / 2, HALF_MIN), HALF_MAX)


def is_car_road(r, presets):
    p = r.get("props") or {}
    if p.get("tunnel") not in (None, "no", "building_passage"):
        return False
    return r.get("preset") in presets and p.get("service") not in NOCAR


class Grid:
    """Сетка отрезков и точек для быстрых запросов «что рядом»."""
    def __init__(self, cell=40.0):
        self.cell, self.cells = cell, {}

    def add(self, x0, y0, x1, y1, item):
        c = self.cell
        for i in range(int(math.floor(x0 / c)), int(math.floor(x1 / c)) + 1):
            for j in range(int(math.floor(y0 / c)), int(math.floor(y1 / c)) + 1):
                self.cells.setdefault((i, j), []).append(item)

    def near(self, x, y, r):
        c, seen = self.cell, set()
        for i in range(int(math.floor((x - r) / c)), int(math.floor((x + r) / c)) + 1):
            for j in range(int(math.floor((y - r) / c)), int(math.floor((y + r) / c)) + 1):
                for it in self.cells.get((i, j), ()):
                    if id(it) not in seen:
                        seen.add(id(it))
                        yield it


def seg_dist(px, py, ax, ay, bx, by):
    dx, dy = bx - ax, by - ay
    L2 = dx * dx + dy * dy
    t = 0 if L2 == 0 else max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / L2))
    return math.hypot(px - ax - dx * t, py - ay - dy * t)


def in_building(b, t, x, y):
    o = b.get("overrides") or {}
    w, d = o.get("width", t.get("width", 10)), o.get("depth", t.get("depth", 10))
    a = math.radians(b.get("rot", 0))
    dx, dy = x - b["x"], y - b["y"]
    lx, ly = dx * math.cos(a) + dy * math.sin(a), -dx * math.sin(a) + dy * math.cos(a)
    return abs(lx) < w / 2 + 0.3 and abs(ly) < d / 2 + 0.3


def build_index(doc, presets):
    segs, foot, blds, objs = Grid(), Grid(), Grid(60.0), Grid(20.0)
    for r in doc.get("roads") or []:
        pts = r.get("points") or []
        car = is_car_road(r, presets) or r.get("preset") in CAR_PRESETS
        half = road_half(r) if car else max(r.get("width", 2) * 0.6 / 2, 0.5) + FOOT_HALF
        for a, b in zip(pts, pts[1:]):
            item = (r, half, a["x"], a["y"], b["x"], b["y"])
            (segs if car else foot).add(min(a["x"], b["x"]) - half, min(a["y"], b["y"]) - half,
                                        max(a["x"], b["x"]) + half, max(a["y"], b["y"]) + half, item)
    types = {t["id"]: t for t in doc.get("buildingTypes") or []}
    for b in doc.get("buildings") or []:
        t = types.get(b.get("typeId"), {})
        o = b.get("overrides") or {}
        rad = math.hypot(o.get("width", t.get("width", 10)), o.get("depth", t.get("depth", 10))) / 2
        blds.add(b["x"] - rad, b["y"] - rad, b["x"] + rad, b["y"] + rad, (b, t, rad))
    for o in doc.get("objects") or []:
        objs.add(o["x"], o["y"], o["x"], o["y"], o)
    return segs, foot, blds, objs


def free_spot(x, y, road, idx, gap, off, ang=None):
    segs, foot, blds, objs = idx
    for (r, half, ax, ay, bx, by) in segs.near(x, y, HALF_MAX + 2):
        if r is not road and seg_dist(x, y, ax, ay, bx, by) < half + max(off, 1.5):
            return False
    for (r, half, ax, ay, bx, by) in foot.near(x, y, 6):
        # дорожка вдоль дороги (тротуар отдельной линией, как часто в OSM) не мешает — столб тонкий, люди обходят;
        # поперёк (переход, пересечение) — пропускаем точку
        L = math.hypot(bx - ax, by - ay)
        along_road = ang is not None and L > 0 and abs((bx - ax) * math.cos(ang) + (by - ay) * math.sin(ang)) / L > 0.85
        if not along_road and seg_dist(x, y, ax, ay, bx, by) < half:
            return False
    for (b, t, rad) in blds.near(x, y, 2):
        if math.hypot(x - b["x"], y - b["y"]) < rad + 0.5 and in_building(b, t, x, y):
            return False
    for o in objs.near(x, y, gap):
        if math.hypot(x - o["x"], y - o["y"]) < gap:
            return False
    return True


def along(doc, asset, near, step, sides, presets, off, wide, gap):
    idx = build_index(doc, presets)
    used = {o.get("id") for k in ("roads", "terrain", "buildings", "districts", "objects", "buildingTypes") for o in doc.get(k) or []}
    n = 0
    made = []

    def new_id():
        nonlocal n
        while True:
            n += 1
            oid = f"o_{asset}_{n}"
            if oid not in used:
                used.add(oid)
                return oid

    for r in doc.get("roads") or []:
        if not is_car_road(r, presets):
            continue
        pts = [(p["x"], p["y"]) for p in r.get("points") or []]
        if len(pts) < 2:
            continue
        if near:
            nx, ny, nr = near
            if all(math.hypot(px - nx, py - ny) > nr + 200 for px, py in pts):
                continue
        lens = [math.hypot(b[0] - a[0], b[1] - a[1]) for a, b in zip(pts, pts[1:])]
        L = sum(lens)
        if L < step / 2:
            continue
        side_mode = sides if sides != "auto" else ("both" if r.get("width", 0) >= wide else "right")
        side_list = {"both": (1, -1), "right": (1,), "left": (-1,)}[side_mode]
        dist = road_half(r) + off
        for side in side_list:
            d = step / 2 if side == 1 or side_mode != "both" else step * 1.5
            stride = step * 2 if side_mode == "both" else step
            while d < L - step / 4:
                acc, k = 0.0, 0                             # точка на расстоянии d вдоль ломаной
                while k < len(lens) - 1 and acc + lens[k] < d:
                    acc += lens[k]
                    k += 1
                (ax, ay), (bx, by) = pts[k], pts[k + 1]
                t = (d - acc) / lens[k] if lens[k] else 0
                ang = math.atan2(by - ay, bx - ax)
                px, py = ax + (bx - ax) * t, ay + (by - ay) * t
                x, y = px - math.sin(ang) * side * dist, py + math.cos(ang) * side * dist
                d += stride
                if near and math.hypot(x - near[0], y - near[1]) > near[2]:
                    continue
                if not (0 <= x <= doc["meta"]["width"] and 0 <= y <= doc["meta"]["height"]):
                    continue
                if not free_spot(x, y, r, idx, gap, off, ang):
                    continue
                rot = (math.degrees(ang) + (180 if side < 0 else 0)) % 360
                o = {"id": new_id(), "asset": asset, "x": round(x, 2), "y": round(y, 2), "rot": round(rot, 2) % 360, "props": {}}
                made.append(o)
                idx[3].add(x, y, x, y, o)
    return made


def save(path, doc, text, flags):
    nl = "\r\n" if "\r\n" in text else "\n"
    if "--dry" in flags:
        print("(--dry: файл не записан)")
        return
    write(path, dump(doc, nl) + (nl if text.endswith(("\n", "\r\n")) else ""))
    print(f"✔ {path.relative_to(ROOT).as_posix() if path.is_relative_to(ROOT) else path}")
    game_js = GAME / "maps" / (path.name.replace(".citymap.json", "") + ".js")
    if "--no-build" not in flags and game_js.exists():
        subprocess.run([sys.executable, str(ROOT / "tools" / "citymap2js.py"), str(path), str(game_js)], check=True)
        print(f"✔ пересобрано {game_js.relative_to(ROOT).as_posix()}")


def main(argv):
    sys.stdout.reconfigure(encoding="utf-8")
    argv = list(argv[1:])
    flags = {a for a in argv if a in ("--dry", "--no-build", "--force")}
    argv = [a for a in argv if a not in flags]
    near = opt(argv, "--near", 3, None, float)
    step = opt(argv, "--step", 1, 30.0, float)
    sides = opt(argv, "--sides", 1, "auto")
    presets = tuple(opt(argv, "--presets", 1, "highway,avenue,street").split(","))
    off = opt(argv, "--offset", 1, 0.6, float)
    wide = opt(argv, "--wide", 1, 12.0, float)
    gap = opt(argv, "--gap", 1, 6.0, float)
    if not argv:
        sys.exit(__doc__)
    catalog = json.loads((DATA / "objects.json").read_text(encoding="utf-8")).get("objects", {})
    cmd = argv[0]
    if cmd == "list":
        for aid, a in catalog.items():
            feats = [k for k in ("collider", "breakable", "light") if k in a]
            print(f"{aid:22} {a.get('icon', ' ')} {a.get('name', '')}  [{a.get('category', '')}]  {', '.join(feats) or 'декор'}")
        return
    if len(argv) < 2:
        sys.exit(__doc__)
    path = map_path(argv[1])
    text = read(path)
    doc = json.loads(text)
    if dump(doc, "\r\n" if "\r\n" in text else "\n").rstrip() != text.rstrip() and "--force" not in flags:
        sys.exit(f"{path.name}: формат файла отличается от json.dumps(indent=1) — запись переформатирует его целиком. --force, если это нормально")
    objs = doc.setdefault("objects", [])
    if cmd == "count":
        cnt = {}
        for o in objs:
            cnt[o.get("asset")] = cnt.get(o.get("asset"), 0) + 1
        for a, c in sorted(cnt.items(), key=lambda kv: -kv[1]):
            print(f"{a:22} {c}{'' if a in catalog else '   ⚠ нет в data/objects.json'}")
        print(f"— всего {len(objs)}")
        return
    if cmd == "along":
        if len(argv) < 3 or argv[2] not in catalog:
            sys.exit(f"ассет: {', '.join(catalog)}")
        if sides not in ("auto", "both", "right", "left"):
            sys.exit("--sides: auto, both, right, left")
        made = along(doc, argv[2], near, step, sides, presets, off, wide, gap)
        objs.extend(made)
        print(f"+ {len(made)} × {argv[2]}" + (f" в радиусе {near[2]:g} м от ({near[0]:g}, {near[1]:g})" if near else " по всей карте"))
    elif cmd == "clear":
        asset = argv[2] if len(argv) > 2 else None
        keep = [o for o in objs if (asset and o.get("asset") != asset) or (near and math.hypot(o["x"] - near[0], o["y"] - near[1]) > near[2])]
        print(f"− {len(objs) - len(keep)} объектов")
        doc["objects"] = keep
    else:
        sys.exit(__doc__)
    if not doc["objects"]:
        del doc["objects"]                                  # пустой раздел не пишем (необязательное поле формата)
    save(path, doc, text, flags)


if __name__ == "__main__":
    main(sys.argv)
