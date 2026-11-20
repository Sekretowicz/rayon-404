#!/usr/bin/env python3
"""Парковки на карте CityMap: ряды машино-мест по проездам и целые парковки, привязанные к узлам дорог.

    python tools/parking.py assets                       # (пере)записать ассеты парковки в data/objects.json
    python tools/parking.py fill butovo --in t_95968178 --ascii --dry
    python tools/parking.py fill butovo r_322232081 r_322232084 --in t_88232770 --cars 0.8
    python tools/parking.py lot butovo parking_lot_2x8 --node r_322232081:0 --connect
    python tools/parking.py lot butovo parking_lot_2x8 --near 4500 1650 --side right --cars 0.6
    python tools/parking.py clear butovo [r_… | --near X Y R]   # убрать расставленное (ряды, машины, фонари)
    python tools/parking.py list butovo                  # что расставлено, по дорогам

Идея «ассеты совместимы с дорогами»: парковка не рисуется на глаз, а выводится из дорог карты.
  • fill — на проездах (`parking_aisle` из OSM или любая дорога, названная явно) по обе стороны от оси ставит ряды мест
    (`parking_row_6/3/1`, «лицо» ряда — к проезду) шагом в одно место. Ряд встаёт, только если целиком лежит внутри контура
    парковки (`--in` — id рельефа `plaza`…), не лезет в дома, чужие дороги, пешеходные дорожки и уже стоящие объекты. Всё привязано
    к дороге: у каждого объекта `props.parking` = id дороги — подвинули проезд, запустили fill снова, ряды легли заново.
    Дороги выбираются сами (`service=parking_aisle` внутри контура) и/или перечисляются.
  • lot — целая парковка-штамп (`parking_lot_CxR`) с **портами**: у ассета в `ports` есть точки стыковки с дорогой
    (`at_m`, `dir` — куда смотрит наружу). Штамп ставится так, чтобы порт совпал с узлом дороги (`--node ROAD:IDX` — точка по
    номеру, `--near X Y` — ближайший узел) и смотрел вдоль дороги: конец дороги — продолжение, середина — сбоку (`--side`).
    `--connect` дорисует дороги внутри парковки от узла, они сойдутся с ним координатами — как перекрёсток в CityMap.
Машины — метки `parked_car` на каждое место (`--cars` — шанс, что место занято; 0 — без машин), как их читает js/parked.js.
Единицы: размеры ассета — метры масштаба машин (1 м = 10 px), карта — метры карты (15 px); 1 м ассета = 2/3 м карты.
--dry — не записывать, --ascii — нарисовать результат буквами, --no-build — не пересобирать maps/<карта>.js, --seed N — зерно.
Только стандартная библиотека Python.
"""
import json
import math
import random
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import objects as OB                                         # общие помощники: карта, дороги, запись
from _textedit import DATA, read, write

K = OB.ASSET_M                                               # м ассета → м карты
STALL_W, STALL_D = 2.6, 5.0                                  # место, м ассета (как в parking_lot)
AISLE, END = 8.0, 4.0                                        # проезд между рядами и поля парковки по концам, м ассета
PITCH, DEPTH = STALL_W * K, STALL_D * K                      # то же в метрах карты
CURB = OB.YARD.get("curb_m", 0.4)                            # бордюр проезда-двора, м карты
ROW_SIZES = (6, 3, 1)                                        # длины рядов-ассетов (мест), от большего к меньшему
BEND_MAX = 6.0                                               # на сколько градусов можно повернуть ряд вдоль изгиба проезда
LAMP_STEP = 26.0                                             # шаг фонарей вдоль проезда, м карты
LAMP = "street_lamp"
COLORS = {"asphalt": "#46494d", "paint": "#d8d6cc", "curb": "#9a9da1", "curb_edge": "#6a6d71",
          "pole": "#5a6068", "base": "#3f444b", "head": "#2e3238", "glass": "#fff4cf"}


# ------------------------------------------------------------------ ассеты каталога
def n3(v):
    return ("%.3f" % v).rstrip("0").rstrip(".") if v else "0"


def shape(kind, vals, **kw):
    """Строка фигуры в стиле objects.json: {"rect": [...], "fill": "$x"}."""
    s = '{"%s": [%s]' % (kind, ", ".join(n3(v) for v in vals))
    for k, v in kw.items():
        s += ', "%s": %s' % (k, json.dumps(v) if not isinstance(v, float) else n3(v))
    return s + "}"


def line(pts, **kw):
    return shape("line", pts, stroke="$paint", lw=0.12, **kw)


def row_asset(n):
    W = STALL_W * n
    sh = [shape("rect", [0, 0, W, STALL_D], fill="$asphalt")]
    for k in range(n + 1):
        x = -W / 2 + k * STALL_W
        sh.append(line([x, -STALL_D / 2, x, STALL_D / 2]))
    sh.append(line([-W / 2, STALL_D / 2, W / 2, STALL_D / 2]))
    return {"name": f"Парковка: ряд на {n} {'место' if n == 1 else 'места' if n < 5 else 'мест'}",
            "colors": {k: COLORS[k] for k in ("asphalt", "paint")}, "draw": sh, "stalls": n,
            "note": "ставится вдоль проезда лицом (−y) к нему: ряды раскладывает tools/parking.py fill; места внутри — по 2.6 м, глубина 5 м"}


def lamp_shapes(x, y, side, double):
    """Фонарь парковки: основание, стойка, лапа и голова (голов две, если double); side — куда смотрят головы по y (+1 / −1)."""
    sh = [shape("circle", [x, y, 0.36], fill="$base"), shape("pole", [x, y, 0, 7], stroke="$pole", lw=0.24)]
    ys = (-1.7, 1.7) if double else (1.7 * side,)
    y0, y1 = (y - 1.5, y + 1.5) if double else (y, y + 1.5 * side)
    sh.append(shape("line", [x, y0, x, y1], stroke="$pole", lw=0.16, h_m=7.0))
    for dy in ys:
        sh.append(shape("rect", [x, y + dy, 0.45, 0.85], fill="$head", r=0.12, h_m=7.0))
        sh.append(shape("rect", [x, y + dy, 0.27, 0.6], fill="$glass", r=0.08, h_m=7.0, glow=True))
    return sh, [[x, y + dy] for dy in ys]


def lot_asset(cols, mods):
    """Парковка-штамп: cols мест в ряду, mods проездов (у каждого два ряда); проезды вдоль +x, порты — на торцах."""
    W = STALL_W * cols
    PW, H = W + 2 * END, (STALL_D * 2 + AISLE) * mods
    sh = [shape("rect", [0, 0, PW, H], fill="$asphalt")]
    ym = lambda m: (m - (mods - 1) / 2) * (STALL_D * 2 + AISLE)
    for m in range(mods):
        for sgn in (-1, 1):
            y0, y1 = ym(m) + sgn * AISLE / 2, ym(m) + sgn * (AISLE / 2 + STALL_D)
            for k in range(cols + 1):
                x = -W / 2 + k * STALL_W
                sh.append(line([x, y0, x, y1]))
            sh.append(line([-W / 2, y0, W / 2, y0]))
            sh.append(line([-W / 2, y1, W / 2, y1]))
    gaps = [(ym(m) - AISLE / 2 - 0.5, ym(m) + AISLE / 2 + 0.5) for m in range(mods)]
    for ex in (-PW / 2, PW / 2):                                # торцы бордюром с проёмами у проездов
        y = -H / 2
        for g0, g1 in gaps + [(H / 2, H / 2)]:
            if g0 > y:
                sh.append(shape("line", [ex, y, ex, g0], stroke="$curb", lw=0.4))
            y = g1
    sh.append(shape("line", [-PW / 2, -H / 2, PW / 2, -H / 2], stroke="$curb", lw=0.4))
    sh.append(shape("line", [-PW / 2, H / 2, PW / 2, H / 2], stroke="$curb", lw=0.4))
    n_l = max(2, round(W / 15))
    pools, poles = [], []
    for i in range(n_l):
        x = -W / 2 + W * (i + 0.5) / n_l
        for yb, side in ((-H / 2 - 0.8, 1), (H / 2 + 0.8, -1)):         # снаружи бордюра, головы — над парковкой
            s, p = lamp_shapes(x, yb, side, False)
            poles += s
            pools += p
        for m in range(mods - 1):                                       # между проездами — двойные, на задней линии
            s, p = lamp_shapes(x, ym(m) + (STALL_D * 2 + AISLE) / 2, 1, True)
            poles += s
            pools += p
    sh += poles
    ports = {}
    for m in range(mods):
        ports[f"w{m + 1}"] = {"at_m": [-PW / 2, ym(m)], "dir": 270}
        ports[f"e{m + 1}"] = {"at_m": [PW / 2, ym(m)], "dir": 90}
    a = {"name": f"Парковка {cols}×{mods * 2} мест с фонарями", "colors": dict(COLORS), "shadow": True, "draw": sh, "stalls": cols * mods * 2,
         "light": {"at_m": pools, "radius_m": 9, "color": "#ffd9a0", "intensity": 0.85, "on_from": 19, "on_to": 6.5}, "ports": ports,
         "note": "штамп: tools/parking.py lot — порт w*/e* совмещается с узлом дороги"}
    return a


def asset_text(aid, a):
    """Блок ассета в стиле objects.json: служебные поля — по строке, фигуры — по строке на фигуру."""
    cat = {"category": "Парковка", "icon": "🅿️"}
    out = ['    "%s": {' % aid]
    head = [("name", a["name"]), ("category", cat["category"]), ("icon", cat["icon"])]
    for k, v in head:
        out.append('      "%s": %s,' % (k, json.dumps(v, ensure_ascii=False)))
    out.append('      "colors": %s,' % json.dumps(a["colors"], ensure_ascii=False).replace('", "', '", "'))
    if a.get("shadow"):
        out.append('      "shadow": true,')
    if "light" in a:
        out.append('      "light": %s,' % json.dumps(a["light"], ensure_ascii=False))
    if "ports" in a:
        out.append('      "ports": {')
        items = list(a["ports"].items())
        for i, (pk, pv) in enumerate(items):
            out.append('        "%s": %s%s' % (pk, json.dumps(pv), "," if i < len(items) - 1 else ""))
        out.append("      },")
    out.append('      "stalls": %d,' % a["stalls"] if "stalls" in a else "")
    out.append('      "note": %s,' % json.dumps(a["note"], ensure_ascii=False))
    out.append('      "draw": [')
    for i, s in enumerate(a["draw"]):
        out.append("        " + s + ("," if i < len(a["draw"]) - 1 else ""))
    out.append("      ]")
    out.append("    },")
    return "\n".join(l for l in out if l != "")


LOTS = ((6, 1), (8, 1), (8, 2), (12, 2))                     # какие штампы кладём в каталог: (мест в ряду, проездов)


def catalog_assets():
    out = {f"parking_row_{n}": row_asset(n) for n in ROW_SIZES}
    for c, m in LOTS:
        out[f"parking_lot_{c}x{m * 2}"] = lot_asset(c, m)
    return out


def cmd_assets():
    path = DATA / "objects.json"
    text = read(path)
    new = catalog_assets()
    for aid in new:                                          # убрать прежние блоки этих ассетов
        text = re.sub(r'^    "%s": \{\n.*?^    \},?\n' % re.escape(aid), "", text, flags=re.S | re.M)
    block = "".join(asset_text(aid, a) + "\n" for aid, a in new.items())
    marker = '    "street_lamp": {'
    if marker not in text:
        sys.exit("в objects.json нет «street_lamp» — не знаю, куда вставить")
    text = text.replace(marker, block + marker, 1)
    json.loads(text)                                         # сломанный файл не пишем
    write(path, text)
    for aid, a in new.items():
        print(f"✔ {aid:20} {a['name']}")
    print("✔ data/objects.json")


# ------------------------------------------------------------------ геометрия
def rot_of(fx, fy):
    return OB.face_rot(fx, fy)


def heading(vx, vy):
    return math.degrees(math.atan2(vx, -vy)) % 360


def to_world(x0, y0, rot_deg, lx, ly):
    a = math.radians(rot_deg)
    return x0 + lx * math.cos(a) - ly * math.sin(a), y0 + lx * math.sin(a) + ly * math.cos(a)


def rect_pts(cx, cy, tx, ty, hw, hd):
    nx, ny = -ty, tx
    return [(cx + sx * tx * hw + sy * nx * hd, cy + sx * ty * hw + sy * ny * hd) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]


def rects_overlap(a, b, shrink=0.05):
    for poly in (a, b):
        for i in range(4):
            ex, ey = poly[(i + 1) % 4][0] - poly[i][0], poly[(i + 1) % 4][1] - poly[i][1]
            nx, ny = -ey, ex
            L = math.hypot(nx, ny) or 1
            nx, ny = nx / L, ny / L
            pa = [p[0] * nx + p[1] * ny for p in a]
            pb = [p[0] * nx + p[1] * ny for p in b]
            if max(pa) <= min(pb) + shrink or max(pb) <= min(pa) + shrink:
                return False
    return True


class Poly:
    """Ломаная дороги: точка и направление по расстоянию вдоль неё."""

    def __init__(self, pts):
        self.p = pts
        self.seg = [math.hypot(b[0] - a[0], b[1] - a[1]) for a, b in zip(pts, pts[1:])]
        self.L = sum(self.seg)

    def at(self, s):
        acc = 0.0
        for k, ln in enumerate(self.seg):
            if s <= acc + ln or k == len(self.seg) - 1:
                t = (s - acc) / ln if ln else 0
                (ax, ay), (bx, by) = self.p[k], self.p[k + 1]
                d = math.hypot(bx - ax, by - ay) or 1
                return ax + (bx - ax) * t, ay + (by - ay) * t, (bx - ax) / d, (by - ay) / d
            acc += ln


def dist_poly(pts, x, y):
    return min(OB.seg_dist(x, y, a[0], a[1], b[0], b[1]) for a, b in zip(pts, pts[1:]))


# ------------------------------------------------------------------ fill
class Site:
    """Что уже стоит вокруг: контуры парковки, дома, чужие дороги и объекты."""

    def __init__(self, doc, polys, bbox):
        x0, y0, x1, y1 = bbox
        self.polys = polys
        types = {t["id"]: t for t in doc.get("buildingTypes") or []}
        self.blds = [(b, types.get(b.get("typeId"), {})) for b in doc.get("buildings") or []
                     if x0 - 80 < b["x"] < x1 + 80 and y0 - 80 < b["y"] < y1 + 80]
        self.roads = []
        for r in doc.get("roads") or []:
            pts = [(p["x"], p["y"]) for p in r.get("points") or []]
            if len(pts) >= 2 and any(x0 - 30 < px < x1 + 30 and y0 - 30 < py < y1 + 30 for px, py in pts):
                self.roads.append((r, pts, OB.scatter_half(r)))
        self.objs = [o for o in doc.get("objects") or [] if x0 - 20 < o["x"] < x1 + 20 and y0 - 20 < o["y"] < y1 + 20
                     and o.get("asset") not in ("manhole", "parked_car")]
        self.cells = []                                       # принятые ряды (4 угла), для проверки перекрытия
        self.grid = {}

    def inside(self, x, y):
        return any(OB.in_poly(p, x, y) for p in self.polys) if self.polys else True

    def point_ok(self, x, y, own_id, own_half):
        if not self.inside(x, y):
            return False
        for b, t in self.blds:
            if OB.in_building(b, t, x, y):
                return False
        for r, pts, half in self.roads:
            d = dist_poly(pts, x, y)
            if r["id"] == own_id:
                if d < own_half - 0.3:
                    return False
            elif d < half:
                return False
        return True

    def add_cell(self, poly):
        key = (int(poly[0][0] // 8), int(poly[0][1] // 8))
        self.cells.append(poly)
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                self.grid.setdefault((key[0] + dx, key[1] + dy), []).append(poly)

    def hits_cell(self, poly):
        key = (int(poly[0][0] // 8), int(poly[0][1] // 8))
        return any(rects_overlap(poly, c) for c in self.grid.get(key, ()))

    def blocked(self, x, y, r=0.6):
        """Точка внутри принятого ряда или вплотную к нему."""
        for c in self.grid.get((int(x // 8), int(y // 8)), ()):
            if OB.in_poly(c, x, y) or min(OB.seg_dist(x, y, *c[i], *c[(i + 1) % 4]) for i in range(4)) < r:
                return True
        return False

    def hits_object(self, poly, margin=0.4):
        xs, ys = [p[0] for p in poly], [p[1] for p in poly]
        cx, cy = sum(xs) / 4, sum(ys) / 4
        for o in self.objs:
            if abs(o["x"] - cx) < 8 and abs(o["y"] - cy) < 8 and OB.in_poly(poly, o["x"], o["y"]):
                return True
        return False


def mark_ids(doc):
    return {o.get("id") for k in ("roads", "terrain", "buildings", "districts", "objects", "buildingTypes") for o in doc.get(k) or []}


class Ids:
    def __init__(self, doc):
        self.used, self.n = mark_ids(doc), 0

    def new(self, base):
        while True:
            self.n += 1
            i = f"o_{base}_p{self.n}"
            if i not in self.used:
                self.used.add(i)
                return i


def car_mark(ids, rng, x, y, rot, chance, tag):
    """Метка parked_car на месте: чаще носом в ряд (к задней линии), чуть небрежно."""
    r = rng.random()
    group = "traffic" if r < 0.9 else "rich" if r < 0.96 else "offroad"
    nose_in = rng.random() < 0.82
    a = (rot + (180 if nose_in else 0) + rng.uniform(-2.5, 2.5)) % 360
    x += rng.uniform(-0.08, 0.08)
    y += rng.uniform(-0.08, 0.08)
    return {"id": ids.new("parked_car"), "asset": "parked_car", "x": round(x, 2), "y": round(y, 2), "rot": round(a, 2),
            "props": {"group": group, "chance": chance, "parking": tag}}


def fill_road(doc, site, ids, rng, road, chance, lamps, ascii_cells):
    pts = [(p["x"], p["y"]) for p in road["points"]]
    P = Poly(pts)
    own_half = OB.road_half(road) + CURB
    off = own_half + DEPTH / 2 + 0.05
    n_cells = int(P.L // PITCH)
    made = []
    placed = 0
    for side in (1, -1):                                       # +1 — слева по ходу точек, −1 — справа (y вниз)
        ok = []                                                # (индекс, центр, касательная)
        for i in range(n_cells):
            s = (i + 0.5) * PITCH
            px, py, tx, ty = P.at(s)
            nx, ny = ty * side, -tx * side                     # наружу от оси проезда
            cx, cy = px + nx * off, py + ny * off
            poly = rect_pts(cx, cy, tx, ty, PITCH / 2, DEPTH / 2)
            samples = poly + [(cx, cy)] + [((poly[k][0] + poly[(k + 1) % 4][0]) / 2, (poly[k][1] + poly[(k + 1) % 4][1]) / 2) for k in range(4)]
            if not all(site.point_ok(x, y, road["id"], own_half) for x, y in samples):
                ok.append(None)
                continue
            if site.hits_cell(poly) or site.hits_object(poly):
                ok.append(None)
                continue
            ok.append((i, cx, cy, tx, ty, nx, ny, poly))
        i = 0
        while i < n_cells:
            if ok[i] is None:
                i += 1
                continue
            j = i
            while j < n_cells and ok[j] is not None:
                j += 1
            k = i                                              # run [i, j): раскладываем ряды-ассеты
            while k < j:
                for size in ROW_SIZES:
                    if k + size > j:
                        continue
                    a0, a1 = ok[k], ok[k + size - 1]
                    dev = abs((math.degrees(math.atan2(a1[4], a1[3]) - math.atan2(a0[4], a0[3])) + 180) % 360 - 180)
                    if dev > BEND_MAX and size > 1:
                        continue
                    cells = ok[k:k + size]
                    gx = sum(c[1] for c in cells) / size
                    gy = sum(c[2] for c in cells) / size
                    mid = cells[size // 2]
                    tx, ty, nx, ny = mid[3], mid[4], mid[5], mid[6]
                    if size % 2 == 0:
                        tx, ty = (cells[size // 2 - 1][3] + cells[size // 2][3]) / 2, (cells[size // 2 - 1][4] + cells[size // 2][4]) / 2
                        L = math.hypot(tx, ty)
                        tx, ty, nx, ny = tx / L, ty / L, ty * side / L, -tx * side / L
                    rot = rot_of(-nx, -ny)                     # лицо ряда — к проезду
                    poly_all = [c[7] for c in cells]
                    if any(site.hits_cell(pl) for pl in poly_all):
                        continue
                    for pl in poly_all:
                        site.add_cell(pl)
                    made.append({"id": ids.new(f"parking_row_{size}"), "asset": f"parking_row_{size}", "x": round(gx, 2), "y": round(gy, 2),
                                 "rot": rot, "props": {"parking": road["id"]}})
                    for q in range(size):
                        lx = (q - (size - 1) / 2) * STALL_W * K
                        cxq, cyq = gx + tx * lx, gy + ty * lx
                        ascii_cells.append((cxq, cyq))
                        placed += 1
                        if chance > 0:
                            made.append(car_mark(ids, rng, cxq + nx * 0.05, cyq + ny * 0.05, rot, chance, road["id"]))
                    k += size
                    break
                else:
                    k += 1
            i = j
    if lamps:                                                  # фонари на задней стороне, там, где осталась щель
        s = LAMP_STEP / 2
        flip = 1
        while s < P.L:
            px, py, tx, ty = P.at(s)
            for side in (flip,):
                nx, ny = ty * side, -tx * side
                for back in (off + DEPTH / 2 + 0.7, off + DEPTH / 2 + 1.2):
                    x, y = px + nx * back, py + ny * back
                    if site.point_ok(x, y, road["id"], own_half) and not site.blocked(x, y):
                        made.append({"id": ids.new(LAMP), "asset": LAMP, "x": round(x, 2), "y": round(y, 2), "rot": rot_of(-nx, -ny),
                                     "props": {"parking": road["id"]}})
                        ascii_cells.append((x, y, "L"))
                        break
            flip = -flip
            s += LAMP_STEP
    return made, placed


def ascii_map(doc, site, cells, polys, bbox, roads):
    x0, y0, x1, y1 = bbox
    sx, sy = 1.2, 2.4
    W, H = int((x1 - x0) / sx) + 1, int((y1 - y0) / sy) + 1
    grid = [[" "] * W for _ in range(H)]
    for j in range(H):
        for i in range(W):
            x, y = x0 + i * sx, y0 + j * sy
            if any(OB.in_poly(p, x, y) for p in polys):
                grid[j][i] = "."
            for b, t in site.blds:
                if OB.in_building(b, t, x, y):
                    grid[j][i] = "#"
            for r, pts, half in site.roads:
                if dist_poly(pts, x, y) < min(half, OB.road_half(r) + CURB):
                    grid[j][i] = "=" if r["id"] in roads else "-"
    for c in cells:
        i, j = int((c[0] - x0) / sx), int((c[1] - y0) / sy)
        if 0 <= i < W and 0 <= j < H:
            grid[j][i] = c[2] if len(c) > 2 else "S"
    print("\n".join("".join(r).rstrip() for r in grid))
    print("legend: # дом, = проезд, - др. дорога, . контур, S место, L фонарь")


def terrain_polys(doc, ids):
    tmap = {t["id"]: t for t in doc.get("terrain") or []}
    out = []
    for i in ids:
        if i not in tmap:
            sys.exit(f"нет рельефа «{i}» (смотрите: mapq.py butovo find kind=plaza)")
        out.append([(p["x"], p["y"]) for p in tmap[i]["points"]])
    return out


def cmd_fill(doc, argv, flags, rng):
    inn = OB.opt(argv, "--in", 1, "")
    chance = OB.opt(argv, "--cars", 1, 0.65, float)
    lamps = "--no-lamps" not in flags
    polys = terrain_polys(doc, [s for s in inn.split(",") if s])
    ids_given = [a for a in argv[2:] if a.startswith("r_")]
    roads = {r["id"]: r for r in doc.get("roads") or []}
    bad = [i for i in ids_given if i not in roads]
    if bad:
        sys.exit(f"нет дорог: {', '.join(bad)}")
    pick = set(ids_given)
    if polys:                                                  # проезды-парковки внутри контуров
        for r in doc["roads"]:
            if (r.get("props") or {}).get("service") != "parking_aisle" or r["id"] in pick:
                continue
            q = r["points"]
            if sum(any(OB.in_poly(p, a["x"], a["y"]) for p in polys) for a in q) * 2 >= len(q):
                pick.add(r["id"])
    if not pick:
        sys.exit("нет дорог: укажите id или --in контур с проездами service=parking_aisle")
    objs = doc.setdefault("objects", [])
    before = len(objs)
    objs[:] = [o for o in objs if (o.get("props") or {}).get("parking") not in pick]          # прежнее по этим дорогам — заново
    removed = before - len(objs)
    allpts = [(p["x"], p["y"]) for i in pick for p in roads[i]["points"]] + [q for p in polys for q in p]
    bbox = (min(p[0] for p in allpts) - 6, min(p[1] for p in allpts) - 6, max(p[0] for p in allpts) + 6, max(p[1] for p in allpts) + 6)
    site = Site(doc, polys, bbox)
    ids = Ids(doc)
    ascii_cells, total, new = [], 0, []
    for rid in sorted(pick):
        made, placed = fill_road(doc, site, ids, rng, roads[rid], chance, lamps, ascii_cells)
        new += made
        total += placed
        print(f"  {rid:14} мест {placed:3}" + ("  (ничего не влезло)" if not placed else ""))
    objs.extend(new)
    cars = sum(1 for o in new if o["asset"] == "parked_car")
    print(f"+ {total} мест, {cars} меток машин, {sum(1 for o in new if o['asset'] == LAMP)} фонарей"
          + (f"; убрано прежних: {removed}" if removed else ""))
    if "--ascii" in flags:
        ascii_map(doc, site, ascii_cells, polys, bbox, pick)


# ------------------------------------------------------------------ lot
def cmd_lot(doc, argv, flags, rng, catalog):
    if len(argv) < 3 or argv[2] not in catalog or "ports" not in catalog[argv[2]]:
        sys.exit("ассет с портами: " + ", ".join(a for a, v in catalog.items() if "ports" in v))
    aid = argv[2]
    A = catalog[aid]
    node = OB.opt(argv, "--node", 1, None)
    near = OB.opt(argv, "--near", 2, None, float)
    side = OB.opt(argv, "--side", 1, "left")
    port = OB.opt(argv, "--port", 1, None)
    chance = OB.opt(argv, "--cars", 1, 0.65, float)
    roads = {r["id"]: r for r in doc["roads"]}
    if node:
        rid, _, k = node.partition(":")
        if rid not in roads or not k.isdigit() or int(k) >= len(roads[rid]["points"]):
            sys.exit("--node ROAD:IDX — id дороги и номер точки с 0")
        k = int(k)
    elif near:
        best = None
        for r in doc["roads"]:
            if r.get("preset") not in OB.CAR_PRESETS:
                continue
            for i, p in enumerate(r["points"]):
                d = math.hypot(p["x"] - near[0], p["y"] - near[1])
                if best is None or d < best[0]:
                    best = (d, r["id"], i)
        rid, k = best[1], best[2]
        print(f"узел: {rid}:{k} в {best[0]:.1f} м от точки")
    else:
        sys.exit("нужен --node ROAD:IDX или --near X Y")
    pts = [(p["x"], p["y"]) for p in roads[rid]["points"]]
    nx_, ny_ = pts[k]
    if k == 0 or k == len(pts) - 1:                            # конец дороги: парковка — её продолжение
        a, b = (pts[1], pts[0]) if k == 0 else (pts[-2], pts[-1])
        ux, uy = b[0] - a[0], b[1] - a[1]
    else:                                                      # узел посреди дороги: парковка сбоку
        tx, ty = pts[k + 1][0] - pts[k - 1][0], pts[k + 1][1] - pts[k - 1][1]
        ux, uy = (ty, -tx) if side == "left" else (-ty, tx)
    L = math.hypot(ux, uy) or 1
    ux, uy = ux / L, uy / L
    names = sorted(A["ports"])
    if port is None:                                           # порт на западе по умолчанию — первый проезд
        port = "w1"
    if port not in A["ports"]:
        sys.exit(f"порты {aid}: {', '.join(names)}")
    pa = A["ports"][port]
    rot = (heading(-ux, -uy) - pa["dir"]) % 360                # порт смотрит назад, на дорогу
    gx, gy = to_world(0, 0, rot, pa["at_m"][0] * K, pa["at_m"][1] * K)
    ox, oy = nx_ - gx, ny_ - gy
    objs = doc.setdefault("objects", [])
    ids = Ids(doc)
    tag = f"{rid}:{k}"
    objs[:] = [o for o in objs if (o.get("props") or {}).get("parking") != tag]
    lot = {"id": ids.new(aid), "asset": aid, "x": round(ox, 2), "y": round(oy, 2), "rot": round(rot, 2),
           "props": {"parking": tag, "snap": {"road": rid, "node": k, "port": port}}}
    objs.append(lot)
    W_cols = A["stalls"] // (2 * sum(1 for p in A["ports"] if p.startswith("w")))
    mods = sum(1 for p in A["ports"] if p.startswith("w"))
    cars = 0
    for m in range(mods):
        ym = A["ports"][f"w{m + 1}"]["at_m"][1]
        for sgn in (-1, 1):
            for q in range(W_cols):
                lx = (-W_cols * STALL_W / 2 + (q + 0.5) * STALL_W) * K
                ly = (ym + sgn * (AISLE / 2 + STALL_D / 2)) * K
                if chance > 0:
                    x, y = to_world(ox, oy, rot, lx, ly)
                    objs.append(car_mark(ids, rng, x, y, (rot + (180 if sgn < 0 else 0)) % 360, chance, tag))
                    cars += 1
    print(f"+ {aid} в ({ox:.1f}, {oy:.1f}), поворот {rot:.1f}°, порт {port} на узле {tag}; машин-меток {cars}")
    if "--connect" in flags:
        PW = (W_cols * STALL_W + 2 * END)
        new = []
        spine = []
        for m in range(mods):
            ym = A["ports"][f"w{m + 1}"]["at_m"][1]
            sx = A["ports"][port]["at_m"][0] + (END / 2 if port.startswith("w") else -END / 2)
            spine.append(to_world(ox, oy, rot, sx * K, ym * K))
        pm = int(port[1:]) - 1
        ends = []
        for m in range(mods):
            ym = A["ports"][f"w{m + 1}"]["at_m"][1]
            fx = A["ports"][port]["at_m"][0] * -1
            ends.append(to_world(ox, oy, rot, fx * K, ym * K))

        def road(pts_, name):
            rid2 = f"r_parking_{len(doc['roads']) + 1}"
            while rid2 in roads:
                rid2 += "x"
            r = {"id": rid2, "name": "", "preset": "lane", "width": 5, "lanes": 1, "sidewalk": 1.5, "direction": "two-way",
                 "surface": "asphalt", "corner": "sharp", "radius": 6, "points": [{"x": round(x, 2), "y": round(y, 2)} for x, y in pts_],
                 "props": {"service": "parking_aisle", "parking": tag}}
            roads[rid2] = r
            doc["roads"].append(r)
            return rid2
        if mods > 1:
            road([spine[m] for m in range(mods)], "spine")
        road([(nx_, ny_), spine[pm]] if mods > 1 else [(nx_, ny_), ends[0]], "entry")
        if mods > 1:
            for m in range(mods):
                road([spine[m], ends[m]], f"aisle{m}")
        print(f"+ дороги парковки: {mods + (1 if mods > 1 else 0) + (1 if mods > 1 else 0)} (сходятся в узле {tag})")


def cmd_clear(doc, argv):
    near = OB.opt(argv, "--near", 3, None, float)
    what = argv[2] if len(argv) > 2 else None
    objs = doc.get("objects") or []
    keep = []
    for o in objs:
        t = (o.get("props") or {}).get("parking")
        hit = t is not None and (what is None or t == what or t.startswith(what + ":"))
        if hit and near and math.hypot(o["x"] - near[0], o["y"] - near[1]) > near[2]:
            hit = False
        if not hit:
            keep.append(o)
    print(f"− {len(objs) - len(keep)} объектов")
    doc["objects"] = keep
    before = len(doc["roads"])
    doc["roads"] = [r for r in doc["roads"] if not ((r.get("props") or {}).get("parking") and (what is None or r["props"]["parking"] == what or r["props"]["parking"].startswith(str(what) + ":")))]
    if before != len(doc["roads"]):
        print(f"− {before - len(doc['roads'])} дорог парковки")


def cmd_list(doc):
    cnt = {}
    for o in doc.get("objects") or []:
        t = (o.get("props") or {}).get("parking")
        if t:
            c = cnt.setdefault(t, {})
            c[o["asset"]] = c.get(o["asset"], 0) + 1
    for t, c in sorted(cnt.items()):
        print(f"{t:22} " + ", ".join(f"{a}×{n}" for a, n in c.items()))
    if not cnt:
        print("парковок нет")


def main(argv):
    argv = list(argv[1:])
    flags = {a for a in argv if a in ("--dry", "--no-build", "--force", "--ascii", "--connect", "--no-lamps")}
    argv = [a for a in argv if a not in flags]
    seed = OB.opt(argv, "--seed", 1, 404, int)
    if not argv:
        sys.exit(__doc__)
    if argv[0] == "assets":
        return cmd_assets()
    if len(argv) < 2:
        sys.exit(__doc__)
    cmd, path = argv[0], OB.map_path(argv[1])
    catalog = json.loads((DATA / "objects.json").read_text(encoding="utf-8")).get("objects", {})
    text = read(path)
    doc = json.loads(text)
    if OB.dump(doc, "\r\n" if "\r\n" in text else "\n").rstrip() != text.rstrip() and "--force" not in flags:
        sys.exit(f"{path.name}: формат файла отличается от json.dumps(indent=1) — запись переформатирует его целиком. --force, если это нормально")
    rng = random.Random(seed)
    if cmd == "fill":
        for need in ("parking_row_6", "parking_row_3", "parking_row_1", LAMP, "parked_car"):
            if need not in catalog:
                sys.exit(f"нет ассета {need} — python tools/parking.py assets")
        cmd_fill(doc, argv, flags, rng)
    elif cmd == "lot":
        cmd_lot(doc, argv, flags, rng, catalog)
    elif cmd == "clear":
        cmd_clear(doc, argv)
    elif cmd == "list":
        return cmd_list(doc)
    else:
        sys.exit(__doc__)
    if not doc.get("objects"):
        doc.pop("objects", None)
    OB.save(path, doc, text, flags)


if __name__ == "__main__":
    main(sys.argv)
