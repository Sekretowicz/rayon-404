"""Объекты-ассеты на карте CityMap: фонари, столбики и прочее из data/objects.json.

    python tools/objects.py list                                        # ассеты каталога
    python tools/objects.py along butovo street_lamp --near 2324 2138 600
    python tools/objects.py along butovo street_lamp --near 2324 2138 600 --step 30 --sides auto --presets highway,avenue,street
    python tools/objects.py clear butovo street_lamp --near 2324 2138 600   # убрать (без ассета — все объекты)
    python tools/objects.py count butovo                                 # сколько каких объектов на карте
    python tools/objects.py scatter butovo                               # мелочь по правилам data/objects.json › scatter
    python tools/objects.py scatter butovo park_benches playgrounds --near 2400 3000 500   # только эти правила, только тут
    python tools/objects.py unscatter butovo [правила…]                  # убрать расставленное правилами

along — расставить ассет вдоль автомобильных дорог (как их видит игра: ломаная по точкам, полуширина
clamp(width/2, 2.4, 9) м) с шагом --step м, на --offset м от края проезжей части внутрь тротуара, «лицом»
(−y ассета) к дороге. --sides: both — с двух сторон вразбежку, right / left — по ходу точек дороги,
auto (по умолчанию) — с двух сторон на дорогах шире --wide м (12), иначе справа. Пропускает точки на проезжей
части других дорог, на поперечных пешеходных дорожках (переходы), внутри домов и ближе --gap м (6) к уже стоящим объектам.
Без --near — по всей карте (тысячи объектов: подумайте дважды).

scatter — процедурная мелочь (скамейки, урны, фонари в парках, детские площадки, контейнеры у домов, люки) по правилам
data/objects.json › scatter (описание — data/README.md, «Процедурная расстановка»). Детерминированно (seed): тот же запуск
даёт те же объекты. Перед расстановкой убирает прежние объекты этих правил (у них props.scatter = id правила), остальные
не трогает — правленное руками объектом без props.scatter переживёт перезапуск. Против перегруза: правила идут по
порядку (раньше — важнее), у каждого gap_m (ни к чему ближе) и spacing_m (к своим ближе), а на всю карту — квота:
в клетке cell_m × cell_m не больше cell_max объектов (мелочь с quota 0 не считается).

Один объект по id — tools/mapedit.py (set / move / rm), поиск — tools/mapq.py butovo find asset=street_lamp.
--dry — показать, что изменится, и не записывать; --no-build — не пересобирать maps/<карта>.js.
Только стандартная библиотека Python.
"""
import json
import math
import random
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


# ---------------------------------------------------------------- scatter: процедурная мелочь по правилам
# Правила — data/objects.json › scatter (описание — data/README.md, «Процедурная расстановка»). Всё в метрах карты.
ASSET_M = 10 / 15                                       # 1 м ассета (масштаб машин, 10 px) в метрах карты (15 px)
CLOSED = {"plaza", "sand", "hill", "park", "forest", "lake"}
SIDEWALK = 2.1                                          # тротуар у каждой проезжей части в игре, м карты (SW = UM(14) / PXM)
FOOT_DRAWN = 1.45                                       # полуширина нарисованной пешеходной дорожки, м карты (не уже — collision.js › UM(9))


YARD = json.loads((DATA / "traffic.json").read_text(encoding="utf-8")).get("yard_drives") or {}


def scatter_half(r):
    """Полуширина полосы, на которую нельзя ставить: проезжая часть с тротуарами (у дворового проезда —
    с бордюром, data/traffic.json › yard_drives) или пешеходная дорожка."""
    if r.get("preset") in YARD.get("presets", ()):
        return road_half(r) + YARD.get("curb_m", 0.4) + 0.3
    if r.get("preset") in CAR_PRESETS:
        return road_half(r) + SIDEWALK
    return max(r.get("width", 2) * 0.3, FOOT_DRAWN)


def matches(item, conds, special):
    """Подходит ли рельеф / дорога / здание хотя бы под одно условие [{ключ: значение | [значения]}]."""
    if not conds:
        return True
    props = item.get("props") or {}
    for c in conds:
        ok = True
        for k, want in c.items():
            v = item.get(k) if k in special else props.get(k)
            if v not in (want if isinstance(want, list) else [want]):
                ok = False
                break
        if ok:
            return True
    return False


def in_poly(pts, x, y):
    inside, j = False, len(pts) - 1
    for i in range(len(pts)):
        xi, yi = pts[i]
        xj, yj = pts[j]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi:
            inside = not inside
        j = i
    return inside


def poly_area(pts):
    return abs(sum(pts[i - 1][0] * p[1] - p[0] * pts[i - 1][1] for i, p in enumerate(pts))) / 2


def edge_dist(pts, x, y):
    return min(seg_dist(x, y, *pts[i - 1], *p) for i, p in enumerate(pts))


def asset_box(a):
    """Рамка рисунка ассета (x0, y0, x1, y1) в метрах карты: по ней — отступы и «радиус» для зазоров."""
    xs, ys = [], []
    for sh in a.get("draw", []):
        if "circle" in sh:
            x, y, r = sh["circle"]
            xs += [x - r, x + r]
            ys += [y - r, y + r]
        elif "rect" in sh:
            x, y, w, h = sh["rect"]
            xs += [x - w / 2, x + w / 2]
            ys += [y - h / 2, y + h / 2]
        else:
            v = next(sh[k] for k in ("line", "poly", "pole") if k in sh)
            v = v[:2] if "pole" in sh else v
            xs += v[0::2]
            ys += v[1::2]
    return tuple(c * ASSET_M for c in (min(xs), min(ys), max(xs), max(ys)))


def world_poly(b, t):
    o = b.get("overrides") or {}
    w, d = o.get("width", t.get("width", 10)), o.get("depth", t.get("depth", 10))
    fp = b.get("footprint") or [{"x": -.5, "y": -.5}, {"x": .5, "y": -.5}, {"x": .5, "y": .5}, {"x": -.5, "y": .5}]
    a = math.radians(b.get("rot", 0))
    ca, sa = math.cos(a), math.sin(a)
    return [(b["x"] + p["x"] * w * ca - p["y"] * d * sa, b["y"] + p["x"] * w * sa + p["y"] * d * ca) for p in fp]


def face_rot(fx, fy):
    """Поворот (° по часовой), при котором «лицо» ассета (−y) смотрит по (fx, fy)."""
    return round(math.degrees(math.atan2(fx, -fy)) % 360, 2)


class Scatter:
    def __init__(self, doc, catalog, cfg, near):
        self.doc, self.cat, self.cfg, self.near = doc, catalog, cfg, near
        self.box = {aid: asset_box(a) for aid, a in catalog.items()}
        self.rad = {aid: max(math.hypot(b[0], b[1]), math.hypot(b[2], b[3]), math.hypot(b[0], b[3]), math.hypot(b[2], b[1]))
                    for aid, b in self.box.items()}
        self.cell, self.cell_max = cfg.get("cell_m", 40), cfg.get("cell_max", 8)
        self.quota = {}
        self.roads, self.blds, self.terr, self.objs = Grid(), Grid(60.0), Grid(100.0), Grid(20.0)
        for r in doc.get("roads") or []:
            pts = r.get("points") or []
            half = scatter_half(r)
            for a, b in zip(pts, pts[1:]):
                self.roads.add(min(a["x"], b["x"]) - half, min(a["y"], b["y"]) - half,
                               max(a["x"], b["x"]) + half, max(a["y"], b["y"]) + half, (r, half, a["x"], a["y"], b["x"], b["y"]))
        types = {t["id"]: t for t in doc.get("buildingTypes") or []}
        self.buildings = []
        for b in doc.get("buildings") or []:
            t = types.get(b.get("typeId"), {})
            P = world_poly(b, t)
            item = (b, P)
            self.buildings.append(item)
            xs, ys = [p[0] for p in P], [p[1] for p in P]
            self.blds.add(min(xs), min(ys), max(xs), max(ys), item)
        self.avoid, self.polys = [], []
        for tr in doc.get("terrain") or []:
            if tr.get("kind") not in CLOSED or len(tr.get("points") or []) < 3:
                if tr.get("kind") == "river" and matches(tr, cfg.get("avoid"), ("kind",)):
                    pts = tr.get("points") or []
                    half = tr.get("width", 10) / 2
                    for a, b in zip(pts, pts[1:]):
                        self.roads.add(min(a["x"], b["x"]) - half, min(a["y"], b["y"]) - half,
                                       max(a["x"], b["x"]) + half, max(a["y"], b["y"]) + half, (tr, half, a["x"], a["y"], b["x"], b["y"]))
                continue
            P = [(p["x"], p["y"]) for p in tr["points"]]
            xs, ys = [p[0] for p in P], [p[1] for p in P]
            item = (tr, P, (min(xs), min(ys), max(xs), max(ys)))
            self.polys.append(item)
            if matches(tr, cfg.get("avoid"), ("kind",)):
                self.terr.add(min(xs), min(ys), max(xs), max(ys), item)
                self.avoid.append(item)
        for o in doc.get("objects") or []:
            self.put_index(o, None, 1)

    # --- проверки места
    def put_index(self, o, rule, weight):
        r = self.rad.get(o.get("asset"), 0.5)
        self.objs.add(o["x"] - r, o["y"] - r, o["x"] + r, o["y"] + r, (o, r, rule))
        k = (math.floor(o["x"] / self.cell), math.floor(o["y"] / self.cell))
        self.quota[k] = self.quota.get(k, 0) + weight

    def quota_ok(self, x, y, weight):
        k = (math.floor(x / self.cell), math.floor(y / self.cell))
        return self.quota.get(k, 0) + weight <= self.cell_max

    def free(self, x, y, asset, gap, rule=None, spacing=0, on_road=False):
        r = self.rad[asset]
        W, H = self.doc["meta"]["width"], self.doc["meta"]["height"]
        if not (r <= x <= W - r and r <= y <= H - r):
            return False
        if self.near and math.hypot(x - self.near[0], y - self.near[1]) > self.near[2]:
            return False
        if not on_road:
            for (_, half, ax, ay, bx, by) in self.roads.near(x, y, r + HALF_MAX + 10):
                if seg_dist(x, y, ax, ay, bx, by) < half + r * 0.8:
                    return False
        for (b, P) in self.blds.near(x, y, r + 1):
            if in_poly(P, x, y) or edge_dist(P, x, y) < r + 0.4:
                return False
        for (tr, P, bb) in self.terr.near(x, y, r):
            if in_poly(P, x, y):
                return False
        R = max(gap, spacing) + r + 2
        for (o, ro, orule) in self.objs.near(x, y, R):
            d = math.hypot(x - o["x"], y - o["y"])
            if d < max(gap, (r + ro) * 0.85) or (spacing and orule == rule and d < spacing):
                return False
        return True

    def polys_at(self, conds):
        return [it for it in self.polys if matches(it[0], conds, ("kind",))]

    @staticmethod
    def inside_any(polys, x, y):
        return any(bb[0] <= x <= bb[2] and bb[1] <= y <= bb[3] and in_poly(P, x, y) for (_, P, bb) in polys)


class Raster:
    """Карта занятости клетками res м: 0 — пусто, 1 — дом из «своих» (жилой), 2 — другой дом, 3 — дорога с тротуаром, вода.
    Дороги through (внутридворовые проезды) двор не разрывают — на них не ставит уже Scatter.free."""
    def __init__(self, S, conds, res, through=None):
        self.res = res
        self.nx, self.ny = int(S.doc["meta"]["width"] / res) + 1, int(S.doc["meta"]["height"] / res) + 1
        self.a = bytearray(self.nx * self.ny)
        for (b, P) in S.buildings:
            self.fill(P, 1 if matches(b, conds, ("typeId",)) else 2)
        for (tr, P, bb) in S.avoid:
            self.fill(P, 3)
        for r in S.doc.get("roads") or []:
            if r.get("preset") not in CAR_PRESETS or (through and matches(r, through, ("preset",))):
                continue
            half = scatter_half(r)
            pts = r.get("points") or []
            for a, b in zip(pts, pts[1:]):
                self.stroke(a["x"], a["y"], b["x"], b["y"], half)

    def fill(self, P, v):
        res, ys = self.res, [p[1] for p in P]
        for j in range(max(0, int(min(ys) / res)), min(self.ny - 1, int(max(ys) / res)) + 1):
            y = (j + .5) * res
            xs = sorted(P[i - 1][0] + (y - P[i - 1][1]) * (p[0] - P[i - 1][0]) / (p[1] - P[i - 1][1])
                        for i, p in enumerate(P) if (P[i - 1][1] > y) != (p[1] > y))
            for x0, x1 in zip(xs[0::2], xs[1::2]):
                for i in range(max(0, int(x0 / res)), min(self.nx - 1, int(x1 / res)) + 1):
                    k = j * self.nx + i
                    if v == 3 or self.a[k] == 0 or (v == 1 and self.a[k] == 2):
                        self.a[k] = v

    def stroke(self, ax, ay, bx, by, half):
        res = self.res
        for j in range(max(0, int((min(ay, by) - half) / res)), min(self.ny - 1, int((max(ay, by) + half) / res)) + 1):
            for i in range(max(0, int((min(ax, bx) - half) / res)), min(self.nx - 1, int((max(ax, bx) + half) / res)) + 1):
                if seg_dist((i + .5) * res, (j + .5) * res, ax, ay, bx, by) < half:
                    self.a[j * self.nx + i] = 3

    def at(self, x, y):
        i, j = int(x / self.res), int(y / self.res)
        if not (0 <= i < self.nx and 0 <= j < self.ny):
            return 3
        return self.a[j * self.nx + i]


DIRS8 = [(math.cos(k * math.pi / 4), math.sin(k * math.pi / 4)) for k in range(8)]


def find_yards(S, R):
    """Дворы: точки сетки grid_m на открытом месте (до ближайшего дома или дороги не меньше open_m), из которых
    лучи длиной ray_m в enclosed из 8 сторон упираются в «свои» дома раньше дороги (другие дома лучи проходят насквозь:
    школы и садики стоят посреди дворов). Связные куски — дворы.
    Возвращает [(клетки [(x, y)], краевые клетки, центр)] крупнее min_area_m2."""
    res, g = 5.0, R.get("grid_m", 10)
    ras = Raster(S, R.get("in"), res, R.get("through"))
    ray, need, open_m = R.get("ray_m", 60), R.get("enclosed", 5), R.get("open_m", 8)
    ok = set()
    gx, gy = int(S.doc["meta"]["width"] / g), int(S.doc["meta"]["height"] / g)
    ring = [(c * open_m, s * open_m) for c, s in DIRS8] + [(c * open_m / 2, s * open_m / 2) for c, s in DIRS8]
    for j in range(gy):
        y = (j + .5) * g
        for i in range(gx):
            x = (i + .5) * g
            if ras.at(x, y):
                continue
            if S.near and math.hypot(x - S.near[0], y - S.near[1]) > S.near[2] + ray:
                continue
            if any(ras.at(x + dx, y + dy) for dx, dy in ring):
                continue
            hits = 0
            for k, (c, s) in enumerate(DIRS8):
                d = open_m
                while d <= ray:
                    v = ras.at(x + c * d, y + s * d)
                    if v and v != 2:                          # школа или садик посреди двора — луч идёт дальше
                        hits += v == 1
                        break
                    d += res
                if hits + (7 - k) < need:                    # уже не набрать
                    break
            if hits >= need:
                ok.add((i, j))
    yards, seen = [], set()
    for start in sorted(ok, key=lambda c: (c[1], c[0])):
        if start in seen:
            continue
        comp, stack = [], [start]
        seen.add(start)
        while stack:
            c = stack.pop()
            comp.append(c)
            for d in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                n = (c[0] + d[0], c[1] + d[1])
                if n in ok and n not in seen:
                    seen.add(n)
                    stack.append(n)
        if len(comp) * g * g < R.get("min_area_m2", 600):
            continue
        cs = set(comp)
        comp.sort()
        edge = [c for c in comp if any((c[0] + d[0], c[1] + d[1]) not in cs for d in ((1, 0), (-1, 0), (0, 1), (0, -1)))]
        pts = [((i + .5) * g, (j + .5) * g) for i, j in comp]
        cx, cy = sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts)
        yards.append((pts, [((i + .5) * g, (j + .5) * g) for i, j in edge], (cx, cy)))
    return yards


def scatter_rule(S, rid, R, seed, new_id):
    """Одно правило: список новых объектов (главные + спутники); счётчики — для отчёта.
    Зерно своё у каждой дороги / контура / дома: расстановка с --near совпадает с той же частью полной."""
    rnd = random.Random(f"{seed}:{rid}")
    made, stat = [], {"quota": 0}
    place, gap, spacing = R["place"], R.get("gap_m", 2), R.get("spacing_m", 0)
    chance, cap = R.get("chance", 1), R.get("max")

    def props_for():
        p = {"scatter": rid}
        p.update(R.get("props") or {})
        if R.get("variants"):
            p.update(rnd.choice(R["variants"]))
        return p

    def put(asset, x, y, rot, weight, sp=0, on_road=False):
        if not S.free(x, y, asset, gap if sp is not None else 0, rid, sp or 0, on_road):
            return None
        if not S.quota_ok(x, y, weight):
            stat["quota"] += 1
            return None
        o = {"id": new_id(rid), "asset": asset, "x": round(x, 2), "y": round(y, 2), "rot": round(rot % 360, 2), "props": props_for()}
        S.put_index(o, rid, weight)
        made.append(o)
        return o

    def companions(o):
        a = math.radians(o["rot"])
        ca, sa = math.cos(a), math.sin(a)
        for c in R.get("with", []):
            if rnd.random() >= c.get("chance", 1):
                continue
            dx, dy = c["at_m"]
            put(c["asset"], o["x"] + dx * ca - dy * sa, o["y"] + dx * sa + dy * ca, o["rot"], c.get("quota", 1), None)

    def full():
        return cap is not None and sum(1 for o in made if o["asset"] == R.get("asset")) >= cap

    w_main = R.get("quota", 1)
    if place in ("path", "road"):
        polys = S.polys_at(R["in"]) if R.get("in") else None
        step, jit = R.get("step_m", 30), R.get("jitter_m", 0)
        for r in S.doc.get("roads") or []:
            if not matches(r, R["roads"], ("preset", "typeId")):
                continue
            rnd = random.Random(f"{seed}:{rid}:{r.get('id')}")
            if place == "road" and not is_car_road(r, CAR_PRESETS):
                continue
            pts = [(p["x"], p["y"]) for p in r.get("points") or []]
            if len(pts) < 2:
                continue
            if S.near and all(math.hypot(px - S.near[0], py - S.near[1]) > S.near[2] + 200 for px, py in pts):
                continue
            lens = [math.hypot(b[0] - a[0], b[1] - a[1]) for a, b in zip(pts, pts[1:])]
            L = sum(lens)
            half = road_half(r) if place == "road" else scatter_half(r)
            side_mode = R.get("side", "alternate")
            sides = {"both": (1, -1), "right": (1,), "left": (-1,), "alternate": (1,)}[side_mode]
            d, k_step = step / 2 + rnd.uniform(0, step / 2), 0
            while d < L - 1 and not full():
                dd = min(max(d + rnd.uniform(-jit, jit), 0.5), L - 0.5)
                d += step
                k_step += 1
                acc, k = 0.0, 0
                while k < len(lens) - 1 and acc + lens[k] < dd:
                    acc += lens[k]
                    k += 1
                (ax, ay), (bx, by) = pts[k], pts[k + 1]
                tt = (dd - acc) / lens[k] if lens[k] else 0
                ang = math.atan2(by - ay, bx - ax)
                px, py = ax + (bx - ax) * tt, ay + (by - ay) * tt
                if place == "road":
                    if rnd.random() >= chance:
                        continue
                    lat = rnd.uniform(-1, 1) * R.get("lateral", 0) * half
                    put(R["asset"], px - math.sin(ang) * lat, py + math.cos(ang) * lat, rnd.uniform(0, 360), w_main, spacing, True)
                    continue
                for side in sides:
                    if side_mode == "alternate":
                        side = 1 if k_step % 2 else -1
                    if rnd.random() >= chance:
                        continue
                    off = half + R.get("offset_m", 0.5) - S.box[R["asset"]][1]      # лицо (−y) к дорожке, спиной от неё
                    x, y = px - math.sin(ang) * side * off, py + math.cos(ang) * side * off
                    if polys is not None and not S.inside_any(polys, x, y):
                        continue
                    o = put(R["asset"], x, y, face_rot(px - x, py - y), w_main, spacing)
                    if o:
                        companions(o)
    elif place == "area":
        for (tr, P, bb) in S.polys_at(R["in"]):
            rnd = random.Random(f"{seed}:{rid}:{tr.get('id')}")
            if S.near and not (bb[0] - S.near[2] <= S.near[0] <= bb[2] + S.near[2] and bb[1] - S.near[2] <= S.near[1] <= bb[3] + S.near[2]):
                continue
            A = poly_area(P)
            if A < R.get("min_area_m2", 0):
                continue
            edges = [(P[i - 1], p, math.hypot(p[0] - P[i - 1][0], p[1] - P[i - 1][1])) for i, p in enumerate(P)]
            Ltot = sum(e[2] for e in edges) or 1
            ea, eb, _ = max(edges, key=lambda e: e[2])
            base = math.degrees(math.atan2(eb[1] - ea[1], eb[0] - ea[0]))     # оси площадки — по длинной стороне

            def edge_spot(asset):
                u = rnd.uniform(0, Ltot)
                for a, b, l in edges:
                    if u <= l or (a, b, l) == edges[-1]:
                        break
                    u -= l
                if l < 0.5:
                    return None
                ux, uy = (b[0] - a[0]) / l, (b[1] - a[1]) / l
                ex, ey = a[0] + ux * min(u, l), a[1] + uy * min(u, l)
                nx, ny = -uy, ux                              # нормаль внутрь: проверяем точкой
                if not in_poly(P, ex + nx * 0.5, ey + ny * 0.5):
                    nx, ny = -nx, -ny
                back = S.box[asset][3] + 0.6
                return ex + nx * back, ey + ny * back, face_rot(nx, ny)

            def inner_spot(asset):
                x, y = rnd.uniform(bb[0], bb[2]), rnd.uniform(bb[1], bb[3])
                if not in_poly(P, x, y) or edge_dist(P, x, y) < S.rad[asset] + 0.5:
                    return None
                return x, y, base + 90 * rnd.randrange(4)

            if R.get("kit"):
                items = [(it, it.get("edge", False)) for it in R["kit"] for _ in range(it.get("n", 1))]
            else:
                n = A / 10000 * R.get("per_ha", 1)
                n = int(n) + (1 if rnd.random() < n - int(n) else 0)
                n = min(n, R.get("max_per_area", n))
                items = [({"asset": R["asset"], "chance": chance, "quota": w_main}, False)] * n
            for it, edge in items:
                if rnd.random() >= it.get("chance", 1):
                    continue
                for _ in range(30):
                    sp = (edge_spot if edge else inner_spot)(it["asset"])
                    if sp and put(it["asset"], sp[0], sp[1], sp[2], it.get("quota", 1), spacing):
                        break
    elif place == "building":
        row, rstep = R.get("row", 1), R.get("row_step_m", 1.5)
        need = (row - 1) * rstep + 2 * S.rad[R["asset"]] + 2
        for (b, P) in S.buildings:
            if full():
                break
            rnd = random.Random(f"{seed}:{rid}:{b.get('id')}")
            if not matches(b, R.get("in"), ("typeId",)) or rnd.random() >= chance:
                continue
            if S.near and math.hypot(b["x"] - S.near[0], b["y"] - S.near[1]) > S.near[2]:
                continue
            edges = [(P[i - 1], p, math.hypot(p[0] - P[i - 1][0], p[1] - P[i - 1][1])) for i, p in enumerate(P)]
            edges = [e for e in edges if e[2] >= need]
            if not edges:
                continue
            for _ in range(12):
                a, p, l = rnd.choices(edges, weights=[e[2] for e in edges])[0]
                ux, uy = (p[0] - a[0]) / l, (p[1] - a[1]) / l
                nx, ny = uy, -ux                              # наружу: проверяем точкой
                mx, my = (a[0] + p[0]) / 2, (a[1] + p[1]) / 2
                if in_poly(P, mx + nx * 0.5, my + ny * 0.5):
                    nx, ny = -nx, -ny
                tt = rnd.uniform(need / 2 / l, 1 - need / 2 / l)
                back = R.get("offset_m", 3) + S.box[R["asset"]][3]
                cx, cy = a[0] + ux * l * tt + nx * back, a[1] + uy * l * tt + ny * back
                rot = face_rot(nx, ny)
                spots = [(cx + ux * (i - (row - 1) / 2) * rstep, cy + uy * (i - (row - 1) / 2) * rstep) for i in range(row)]
                if not all(S.free(x, y, R["asset"], gap if i == 0 else 0, rid, spacing if i == 0 else 0) for i, (x, y) in enumerate(spots)):
                    continue
                if not S.quota_ok(cx, cy, w_main * row):
                    stat["quota"] += 1
                    break
                first = put(R["asset"], *spots[0], rot, w_main, spacing)
                for x, y in spots[1:]:
                    put(R["asset"], x, y, rot, w_main, None)
                if first:
                    companions(first)
                break
    elif place == "yard":
        g = R.get("grid_m", 10)
        busy = set(R.get("busy_if") or [])
        yards = find_yards(S, R)
        stat["yards"] = len(yards)
        for pts, edge, (cx, cy) in yards:
            rnd = random.Random(f"{seed}:{rid}:{round(cx)}:{round(cy)}")
            area = len(pts) * g * g
            kits = max(1, min(R.get("max_kits", 1), math.ceil(area / R.get("m2_per_kit", 1e12))))
            taken = busy and any(o.get("props", {}).get("scatter") in busy or orule in busy
                                 for p in pts for (o, ro, orule) in S.objs.near(p[0], p[1], g * .7)
                                 if abs(o["x"] - p[0]) <= g / 2 and abs(o["y"] - p[1]) <= g / 2)
            for _ in range(kits):
                for it in R["kit"]:
                    if it.get("only_empty") and taken:
                        continue
                    for _ in range(it.get("n", 1)):
                        if rnd.random() >= it.get("chance", 1):
                            continue
                        for _ in range(20):
                            px, py = rnd.choice(edge if it.get("edge") else pts)
                            x, y = px + rnd.uniform(-g / 2, g / 2), py + rnd.uniform(-g / 2, g / 2)
                            rot = face_rot(cx - x, cy - y) if it.get("face", "center") == "center" else rnd.uniform(0, 360)
                            if put(it["asset"], x, y, rot, it.get("quota", 1), spacing):
                                break
    return made, stat


def scatter(doc, catalog, cfg, only, near):
    """Удаляет прежние объекты выбранных правил (props.scatter) и расставляет заново."""
    rules = cfg.get("rules") or {}
    chosen = [r for r in rules if not only or r in only]
    gone = [o for o in doc.get("objects") or [] if (o.get("props") or {}).get("scatter") in chosen
            and (not near or math.hypot(o["x"] - near[0], o["y"] - near[1]) <= near[2])]
    gone_ids = {id(o) for o in gone}
    doc["objects"] = [o for o in doc.get("objects") or [] if id(o) not in gone_ids]
    if gone:
        print(f"− {len(gone)} прежних объектов этих правил")
    S = Scatter(doc, catalog, cfg, near)
    used = {o.get("id") for k in ("roads", "terrain", "buildings", "districts", "objects", "buildingTypes") for o in doc.get(k) or []}
    nums = {}

    def new_id(rid):
        while True:
            nums[rid] = nums.get(rid, 0) + 1
            oid = f"o_{rid}_{nums[rid]}"
            if oid not in used:
                used.add(oid)
                return oid

    total = []
    for rid in chosen:
        made, stat = scatter_rule(S, rid, rules[rid], cfg.get("seed", 404), new_id)
        cnt = {}
        for o in made:
            cnt[o["asset"]] = cnt.get(o["asset"], 0) + 1
        print(f"+ {rid:14} " + (", ".join(f"{a} × {c}" for a, c in cnt.items()) or "ничего")
              + (f"   (дворов найдено: {stat['yards']})" if "yards" in stat else "")
              + (f"   (квота клеток не дала {stat['quota']})" if stat["quota"] else ""))
        total += made
    doc["objects"].extend(total)
    return total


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
    elif cmd in ("scatter", "unscatter"):
        cfg = json.loads((DATA / "objects.json").read_text(encoding="utf-8")).get("scatter") or {}
        rules = cfg.get("rules") or {}
        only = argv[2:]
        bad = [r for r in only if r not in rules]
        if bad:
            sys.exit(f"нет правил {', '.join(bad)}; есть: {', '.join(rules)}")
        if cmd == "scatter":
            made = scatter(doc, catalog, cfg, only, near)
            print(f"— всего + {len(made)}" + (f" в радиусе {near[2]:g} м от ({near[0]:g}, {near[1]:g})" if near else " по всей карте"))
        else:
            keep = [o for o in objs if (o.get("props") or {}).get("scatter") not in (only or rules)
                    or (near and math.hypot(o["x"] - near[0], o["y"] - near[1]) > near[2])]
            print(f"− {len(objs) - len(keep)} объектов")
            doc["objects"] = keep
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
