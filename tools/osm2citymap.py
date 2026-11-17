"""Импорт фрагмента OpenStreetMap (*.osm, XML) в исходник CityMap v2 (*.citymap.json).

Использование:
    python tools/osm2citymap.py карта.osm [выход.citymap.json] [--name "Название"] [--split]
                                [--clip-relation ID] [--clip-buffer М] [--clip-cut-road "Название"]...

  --clip-relation ID  оставить только то, что внутри границы OSM-отношения ID (например, административной границы
                      района; оно должно быть в том же файле) или ближе --clip-buffer метров к ней (по умолчанию 50).
                      Здания — по центру, дороги и реки обрезаются, площадные объекты целиком снаружи отбрасываются.
                      Сама граница пишется в districts[] с props.map_boundary = true
  --clip-cut-road НАЗВ  (с --clip-relation, можно несколько раз) разрезать область вдоль дорог с этим названием
                      (коридор: полширины проезжей части + 15 м) и оставить самый большой кусок. Для границы,
                      идущей по шоссе: шоссе и узкие полосы за ним отрезаются, а граница карты проходит вдоль него

  --split  для движков без многоугольников: здания сложной формы (Г, П, дуга; заполнение прямоугольника < 80%)
           делить на несколько прямоугольников с props.part / props.parts вместо контура footprint

Только стандартная библиотека Python.

Что переносится:
  highway=*            -> roads[]      (шаблон по классу дороги, полосы/одностороннее/покрытие из тегов)
  aeroway=taxiway      -> roads[]      (шаблон "taxiway")
  building=*           -> buildings[]  (описанный прямоугольник + footprint, если форма не прямоугольная; тип по значению building)
  natural/leisure/landuse (вода, лес, парки, площадки, стоянки) -> terrain[]
  landuse residential/industrial/garages/military/... -> districts[]
  waterway river/stream/canal -> terrain[] kind=river (линия с шириной; трубы пропускаются)
Не переносится: ж/д, заборы, ЛЭП, границы, маршруты (в формате нет подходящих сущностей).
Внутренние кольца мультиполигонов (дыры) отбрасываются: в формате их нет.

Карта обрезается по <bounds> файла. Координаты: метры от левого верхнего угла bounds, x на восток, y на юг.
Данные (c) участники OpenStreetMap, лицензия ODbL.
"""
import bisect
import json
import math
import sys
import xml.etree.ElementTree as ET
from collections import Counter
from pathlib import Path

CRS = {"units": "m", "axes": "x-right-y-down", "rotation": "deg-cw", "origin": "top-left"}

# ---------- шаблоны дорог (совпадают с ROAD_PRESETS в js/model.js) ----------
ROAD_PRESETS = {
    "highway": dict(width=24, lanes=6, sidewalk=4, radius=60, surface="asphalt"),
    "avenue": dict(width=16, lanes=4, sidewalk=4, radius=40, surface="asphalt"),
    "street": dict(width=8, lanes=2, sidewalk=3, radius=12, surface="asphalt"),
    "lane": dict(width=5, lanes=1, sidewalk=1.5, radius=6, surface="asphalt"),
    "alley": dict(width=4, lanes=0, sidewalk=0, radius=6, surface="dirt"),
    "path": dict(width=3, lanes=0, sidewalk=0, radius=4, surface="paving"),
    "taxiway": dict(width=18, lanes=0, sidewalk=0, radius=30, surface="asphalt"),
}
HIGHWAY_PRESET = {
    "motorway": "highway", "trunk": "highway", "motorway_link": "avenue", "trunk_link": "avenue",
    "primary": "avenue", "secondary": "avenue", "primary_link": "street", "secondary_link": "street",
    "tertiary": "street", "tertiary_link": "street", "residential": "street", "unclassified": "street",
    "living_street": "lane", "service": "lane", "track": "alley",
    "footway": "path", "path": "path", "pedestrian": "path", "cycleway": "path", "steps": "path", "bridleway": "path",
}
SKIP_HIGHWAY = {"proposed", "construction", "platform", "raceway", "bus_stop", "elevator", "corridor"}
SURFACE = {
    "asphalt": "asphalt", "concrete": "asphalt", "concrete:plates": "asphalt", "chipseal": "asphalt", "paved": "asphalt",
    "paving_stones": "paving", "sett": "paving", "cobblestone": "paving", "unhewn_cobblestone": "paving", "bricks": "paving",
    "unpaved": "dirt", "dirt": "dirt", "ground": "dirt", "gravel": "dirt", "fine_gravel": "dirt", "compacted": "dirt",
    "sand": "dirt", "grass": "dirt", "earth": "dirt", "mud": "dirt", "pebblestone": "dirt",
}

# ---------- типы зданий ----------
# (id, название, цвет, этажей, высота этажа, крыша, ширина, глубина)
BUILDING_TYPES = {
    "apartments": ("bt_apartments", "Жилой дом", "#c6ccd3", 5, 2.8, "flat", 60, 12),
    "residential": ("bt_apartments", None, None, None, None, None, None, None),
    "dormitory": ("bt_dormitory", "Общежитие", "#c9c1d8", 5, 2.8, "flat", 40, 12),
    "house": ("bt_house", "Частный дом", "#e2b98f", 2, 3, "pitched", 10, 9),
    "detached": ("bt_house", None, None, None, None, None, None, None),
    "kindergarten": ("bt_kindergarten", "Детский сад", "#f2d27a", 2, 3.2, "flat", 40, 25),
    "school": ("bt_school", "Школа", "#e8a87c", 3, 3.6, "flat", 60, 20),
    "retail": ("bt_shop", "Магазин", "#9fc3c9", 1, 4.5, "flat", 30, 20),
    "commercial": ("bt_shop", None, None, None, None, None, None, None),
    "kiosk": ("bt_kiosk", "Киоск", "#a9d1b3", 1, 3, "flat", 4, 3),
    "industrial": ("bt_industrial", "Производственное", "#b5a99a", 1, 6, "flat", 50, 30),
    "warehouse": ("bt_industrial", None, None, None, None, None, None, None),
    "garage": ("bt_garage", "Гараж", "#a7a7a7", 1, 3, "flat", 6, 4),
    "garages": ("bt_garage", None, None, None, None, None, None, None),
    "yes": ("bt_generic", "Здание (без уточнения)", "#cbbba3", 2, 3, "flat", 20, 12),
}

# ---------- рельеф и районы ----------
WATERWAY_WIDTH = {"river": 8, "canal": 6, "stream": 3}  # м, если в OSM нет width

def terrain_kind(t):
    n, l, le, a = t.get("natural"), t.get("landuse"), t.get("leisure"), t.get("aeroway")
    if n == "water" or l in ("reservoir", "basin") or le == "swimming_pool":
        return "lake"
    if n in ("wood", "scrub") or l == "forest":
        return "forest"
    if n in ("grassland", "heath") or l in ("grass", "meadow", "village_green", "recreation_ground", "orchard") \
            or le in ("park", "garden", "pitch", "playground", "dog_park"):
        return "park"
    if n in ("sand", "beach"):
        return "sand"
    if le == "track" or a in ("apron",) or t.get("amenity") == "parking" or t.get("place") == "square" \
            or (t.get("highway") == "pedestrian" and t.get("area") == "yes"):
        return "plaza"
    return None

DISTRICT_LANDUSE = {
    "residential": "Жилая застройка", "industrial": "Промзона", "garages": "Гаражи", "military": "Военная территория",
    "allotments": "Огороды", "commercial": "Коммерческая зона", "retail": "Торговая зона", "railway": "Ж/д полоса",
    "construction": "Стройка", "cemetery": "Кладбище",
}
DISTRICT_COLORS = ["#e0603a", "#3a7be0", "#8a4fd8", "#1f9e6e", "#d4a017", "#d63a84", "#2aa3b8"]


def r2(v):
    return round(v * 100) / 100


# ---------- проекция ----------
class Proj:
    def __init__(self, minlat, minlon, maxlat, maxlon):
        phi = math.radians((minlat + maxlat) / 2)
        self.mlat = 111132.92 - 559.82 * math.cos(2 * phi) + 1.175 * math.cos(4 * phi)
        self.mlon = 111412.84 * math.cos(phi) - 93.5 * math.cos(3 * phi)
        self.minlon, self.maxlat = minlon, maxlat
        self.width = (maxlon - minlon) * self.mlon
        self.height = (maxlat - minlat) * self.mlat

    def __call__(self, lat, lon):
        return ((lon - self.minlon) * self.mlon, (self.maxlat - lat) * self.mlat)


# ---------- геометрия ----------
def clip_polyline(pts, W, H):
    """Обрезка ломаной прямоугольником [0,W]x[0,H] (Лянг–Барски). Возвращает список кусков."""
    pieces, cur = [], []
    for a, b in zip(pts, pts[1:]):
        x0, y0 = a; dx, dy = b[0] - a[0], b[1] - a[1]
        t0, t1, ok = 0.0, 1.0, True
        for p, q in ((-dx, x0), (dx, W - x0), (-dy, y0), (dy, H - y0)):
            if p == 0:
                if q < 0: ok = False; break
            else:
                t = q / p
                if p < 0: t0 = max(t0, t)
                else: t1 = min(t1, t)
        if not ok or t0 > t1:
            if len(cur) >= 2: pieces.append(cur)
            cur = []
            continue
        A = (x0 + t0 * dx, y0 + t0 * dy); B = (x0 + t1 * dx, y0 + t1 * dy)
        if t0 > 0 or not cur:
            if len(cur) >= 2: pieces.append(cur)
            cur = [A]
        cur.append(B)
        if t1 < 1:
            if len(cur) >= 2: pieces.append(cur)
            cur = []
    if len(cur) >= 2: pieces.append(cur)
    return pieces


def clip_polygon(pts, W, H):
    """Сазерленд–Ходжмен по прямоугольнику."""
    def clip(poly, inside, inter):
        out = []
        for i, cur in enumerate(poly):
            prev = poly[i - 1]
            if inside(cur):
                if not inside(prev): out.append(inter(prev, cur))
                out.append(cur)
            elif inside(prev):
                out.append(inter(prev, cur))
        return out

    def ix(xv):
        return lambda a, b: (xv, a[1] + (b[1] - a[1]) * (xv - a[0]) / (b[0] - a[0]))

    def iy(yv):
        return lambda a, b: (a[0] + (b[0] - a[0]) * (yv - a[1]) / (b[1] - a[1]), yv)

    poly = pts
    for inside, inter in ((lambda p: p[0] >= 0, ix(0)), (lambda p: p[0] <= W, ix(W)),
                          (lambda p: p[1] >= 0, iy(0)), (lambda p: p[1] <= H, iy(H))):
        if not poly: break
        poly = clip(poly, inside, inter)
    return poly


def area(poly):
    return abs(sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(poly, poly[1:] + poly[:1]))) / 2


def centroid(poly):
    a = cx = cy = 0.0
    for p, q in zip(poly, poly[1:] + poly[:1]):
        c = p[0] * q[1] - q[0] * p[1]
        a += c; cx += (p[0] + q[0]) * c; cy += (p[1] + q[1]) * c
    if abs(a) < 1e-9:
        return sum(p[0] for p in poly) / len(poly), sum(p[1] for p in poly) / len(poly)
    return cx / (3 * a), cy / (3 * a)


def convex_hull(pts):
    pts = sorted(set(pts))
    if len(pts) < 3: return pts
    cross = lambda o, a, b: (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
    lo, up = [], []
    for p in pts:
        while len(lo) >= 2 and cross(lo[-2], lo[-1], p) <= 0: lo.pop()
        lo.append(p)
    for p in reversed(pts):
        while len(up) >= 2 and cross(up[-2], up[-1], p) <= 0: up.pop()
        up.append(p)
    return lo[:-1] + up[:-1]


def min_rect(poly):
    """Минимальный по площади описанный прямоугольник: (cx, cy, длина, ширина, угол длинной стороны, рад)."""
    hull = convex_hull(poly)
    best = None
    for a, b in zip(hull, hull[1:] + hull[:1]):
        ang = math.atan2(b[1] - a[1], b[0] - a[0])
        c, s = math.cos(ang), math.sin(ang)
        us = [p[0] * c + p[1] * s for p in hull]
        vs = [-p[0] * s + p[1] * c for p in hull]
        w, h = max(us) - min(us), max(vs) - min(vs)
        if best is None or w * h < best[0]:
            um, vm = (max(us) + min(us)) / 2, (max(vs) + min(vs)) / 2
            best = (w * h, um * c - vm * s, um * s + vm * c, w, h, ang)
    _, cx, cy, w, h, ang = best
    if h > w:
        w, h, ang = h, w, ang + math.pi / 2
    return cx, cy, w, h, ang


def point_in_rows(poly, g):
    """Растеризация полигона сеткой g м: {row: [col, ...]} по центрам клеток (чётно-нечётное правило)."""
    xs = [p[0] for p in poly]; ys = [p[1] for p in poly]
    x0, y0 = min(xs), min(ys)
    rows = {}
    n = len(poly)
    for j in range(int((max(ys) - y0) / g) + 1):
        y = y0 + (j + 0.5) * g
        cross = []
        for i in range(n):
            a, b = poly[i], poly[(i + 1) % n]
            if (a[1] > y) != (b[1] > y):
                cross.append(a[0] + (y - a[1]) * (b[0] - a[0]) / (b[1] - a[1]))
        cross.sort()
        cols = []
        for k in range(0, len(cross) - 1, 2):
            c0 = int(math.ceil((cross[k] - x0) / g - 0.5)); c1 = int(math.floor((cross[k + 1] - x0) / g - 0.5))
            cols.extend(range(c0, c1 + 1))
        if cols: rows[j] = cols
    return x0, y0, rows


def split_building(poly, g=0.5, fill_ok=0.8, min_area=40.0, depth=6):
    """Здание сложной формы (Г, П, дуга) -> несколько прямоугольников.
    Контур растеризуется, клетки рекурсивно режутся прямой, лучшей по суммарной площади описанных прямоугольников,
    половинки делятся на связные куски. Возвращает список (cx, cy, длина, ширина, угол)."""
    x0, y0, rows = point_in_rows(poly, g)
    cells = [(i, j) for j, cols in rows.items() for i in cols]
    if not cells: return [min_rect(poly)]
    ctr = lambda c: (x0 + (c[0] + 0.5) * g, y0 + (c[1] + 0.5) * g)

    def extremes(cs):
        by_r, by_c = {}, {}
        for i, j in cs:
            lo, hi = by_r.get(j, (i, i)); by_r[j] = (min(lo, i), max(hi, i))
            lo, hi = by_c.get(i, (j, j)); by_c[i] = (min(lo, j), max(hi, j))
        pts = set()
        for j, (a, b) in by_r.items(): pts.add((a, j)); pts.add((b, j))
        for i, (a, b) in by_c.items(): pts.add((i, a)); pts.add((i, b))
        return [ctr(c) for c in pts]

    def rect(cs):
        pts = extremes(cs)
        if len(pts) < 3:
            cx = sum(p[0] for p in pts) / len(pts); cy = sum(p[1] for p in pts) / len(pts)
            return cx, cy, g, g, 0.0
        cx, cy, w, h, a = min_rect(pts)
        return cx, cy, w + g, h + g, a

    def components(cs):
        left = set(cs); out = []
        while left:
            st = [left.pop()]; comp = []
            while st:
                c = st.pop(); comp.append(c)
                for d in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    q = (c[0] + d[0], c[1] + d[1])
                    if q in left: left.remove(q); st.append(q)
            out.append(comp)
        return out

    def go(cs, lvl):
        r = rect(cs)
        a_cells = len(cs) * g * g
        if a_cells < min_area * 0.5: return []          # обрезки после разреза
        if lvl >= depth or a_cells < min_area * 2 or a_cells / (r[2] * r[3]) >= fill_ok: return [r]
        cx, cy, w, h, ang = r
        best = None
        for axis in (ang, ang + math.pi / 2):
            ux, uy = math.cos(axis), math.sin(axis)
            proj = [(ctr(c)[0] - cx) * ux + (ctr(c)[1] - cy) * uy for c in cs]
            lo, hi = min(proj), max(proj)
            for f in range(3, 18):
                cut = lo + (hi - lo) * f / 20
                A = [c for c, p in zip(cs, proj) if p < cut]; B = [c for c, p in zip(cs, proj) if p >= cut]
                if len(A) < 8 or len(B) < 8: continue
                ra, rb = rect(A), rect(B)
                score = ra[2] * ra[3] + rb[2] * rb[3]
                if best is None or score < best[0]: best = (score, A, B)
        if best is None: return [r]
        out = []
        for half in best[1:]:
            for comp in components(half): out += go(comp, lvl + 1)
        return out or [r]

    return go(cells, 0)


def simplify(pts, tol):
    """Дуглас–Пекер для ломаной (концы сохраняются)."""
    if len(pts) < 3: return pts
    a, b = pts[0], pts[-1]
    dx, dy = b[0] - a[0], b[1] - a[1]
    L = math.hypot(dx, dy)
    best_i, best_d = 0, -1.0
    for i in range(1, len(pts) - 1):
        p = pts[i]
        d = abs(dy * (p[0] - a[0]) - dx * (p[1] - a[1])) / L if L > 1e-9 else math.hypot(p[0] - a[0], p[1] - a[1])
        if d > best_d: best_i, best_d = i, d
    if best_d <= tol: return [a, b]
    return simplify(pts[:best_i + 1], tol)[:-1] + simplify(pts[best_i:], tol)


def simplify_ring(pts, tol):
    """Дуглас–Пекер для замкнутого кольца (без повтора первой точки)."""
    if len(pts) <= 4: return pts
    k = max(range(len(pts)), key=lambda i: math.hypot(pts[i][0] - pts[0][0], pts[i][1] - pts[0][1]))
    a = simplify(pts[:k + 1], tol); b = simplify(pts[k:] + [pts[0]], tol)
    out = a[:-1] + b[:-1]
    return out if len(out) >= 3 else pts


def footprint_of(pts, bx, by, w, d, rot_deg, tol=0.3):
    """Контур в долях ширины/глубины в локальных осях здания (формат CityMap: building.footprint)."""
    r = math.radians(rot_deg); c, s = math.cos(r), math.sin(r)
    ring = simplify_ring(list(pts), tol)
    out = []
    for x, y in ring:
        lx = (x - bx) * c + (y - by) * s; ly = -(x - bx) * s + (y - by) * c
        q = {"x": round(max(-0.5, min(0.5, lx / w)), 4), "y": round(max(-0.5, min(0.5, ly / d)), 4)}
        if not out or out[-1] != q: out.append(q)
    if len(out) > 1 and out[0] == out[-1]: out.pop()
    return out if len(out) >= 3 else None


def join_rings(ways):
    """Склейка кусков (списков id узлов) мультиполигона в замкнутые кольца."""
    segs = [list(w) for w in ways if len(w) >= 2]
    rings = []
    while segs:
        ring = segs.pop(0)
        changed = True
        while ring[0] != ring[-1] and changed:
            changed = False
            for i, s in enumerate(segs):
                if s[0] == ring[-1]: ring += s[1:]
                elif s[-1] == ring[-1]: ring += s[-2::-1]
                elif s[-1] == ring[0]: ring = s[:-1] + ring
                elif s[0] == ring[0]: ring = s[:0:-1] + ring
                else: continue
                segs.pop(i); changed = True; break
        if ring[0] == ring[-1] and len(ring) >= 4:
            rings.append(ring)
    return rings


def _chamfer(src, g):
    """Расстояние (фаска 1/√2, м) от каждой клетки до ближайшей клетки src = True."""
    ny, nx = len(src), len(src[0]); INF = 1e18; s2 = g * math.sqrt(2)
    D = [[0.0 if src[j][i] else INF for i in range(nx)] for j in range(ny)]
    for j in range(ny):
        Dj = D[j]; Dp = D[j - 1] if j else None
        for i in range(nx):
            v = Dj[i]
            if v == 0: continue
            if i and Dj[i - 1] + g < v: v = Dj[i - 1] + g
            if Dp:
                if Dp[i] + g < v: v = Dp[i] + g
                if i and Dp[i - 1] + s2 < v: v = Dp[i - 1] + s2
                if i + 1 < nx and Dp[i + 1] + s2 < v: v = Dp[i + 1] + s2
            Dj[i] = v
    for j in range(ny - 1, -1, -1):
        Dj = D[j]; Dn = D[j + 1] if j + 1 < ny else None
        for i in range(nx - 1, -1, -1):
            v = Dj[i]
            if v == 0: continue
            if i + 1 < nx and Dj[i + 1] + g < v: v = Dj[i + 1] + g
            if Dn:
                if Dn[i] + g < v: v = Dn[i] + g
                if i + 1 < nx and Dn[i + 1] + s2 < v: v = Dn[i + 1] + s2
                if i and Dn[i - 1] + s2 < v: v = Dn[i - 1] + s2
            Dj[i] = v
    return D


def _outline(cells):
    """Внешний контур связного набора клеток растра (ломаная по сторонам клеток, в клетках)."""
    ny, nx = len(cells), len(cells[0]); on = lambda i, j: 0 <= i < nx and 0 <= j < ny and cells[j][i]
    nxt = {}
    for j in range(ny):
        for i in range(nx):
            if not cells[j][i]: continue
            if not on(i, j - 1): nxt.setdefault((i, j), []).append((i + 1, j))
            if not on(i + 1, j): nxt.setdefault((i + 1, j), []).append((i + 1, j + 1))
            if not on(i, j + 1): nxt.setdefault((i + 1, j + 1), []).append((i, j + 1))
            if not on(i - 1, j): nxt.setdefault((i, j + 1), []).append((i, j))
    loops = []
    while nxt:
        start = next(iter(nxt)); loop = [start]; cur = start
        while True:
            outs = nxt.get(cur)
            if not outs: break
            n = outs.pop()
            if not outs: del nxt[cur]
            if n == start: break
            loop.append(n); cur = n
        loops.append(loop)
    best = max(loops, key=lambda L: abs(area(L)))
    # убрать точки посреди прямых
    out = [p for k, p in enumerate(best)
           if (best[k - 1][0] - p[0]) * (best[(k + 1) % len(best)][1] - p[1]) != (best[k - 1][1] - p[1]) * (best[(k + 1) % len(best)][0] - p[0])]
    return out


class Region:
    """Область «внутри границы или ближе buf метров к ней». Внутренность — по строкам через 1 м (бинарный поиск
    по пересечениям строки с контуром), близость к контуру — через сетку отрезков."""
    def __init__(self, rings, buf):
        self.rings, self.buf = rings, buf
        self.y0 = min(p[1] for r in rings for p in r)
        self.y1 = max(p[1] for r in rings for p in r)
        self.rows = []
        for j in range(int(self.y1 - self.y0) + 2):
            y = self.y0 + j + 0.5; xs = []
            for r in rings:
                for a, b in zip(r, r[1:] + r[:1]):
                    if (a[1] > y) != (b[1] > y):
                        xs.append(a[0] + (y - a[1]) * (b[0] - a[0]) / (b[1] - a[1]))
            xs.sort(); self.rows.append(xs)
        self.cell = max(buf, 1.0); self.grid = {}
        for r in rings:
            for a, b in zip(r, r[1:] + r[:1]):
                for i in range(int(math.floor((min(a[0], b[0]) - buf) / self.cell)), int(math.floor((max(a[0], b[0]) + buf) / self.cell)) + 1):
                    for j in range(int(math.floor((min(a[1], b[1]) - buf) / self.cell)), int(math.floor((max(a[1], b[1]) + buf) / self.cell)) + 1):
                        self.grid.setdefault((i, j), []).append((a, b))

    def strictly_inside(self, x, y):
        j = int(y - self.y0)
        if j < 0 or j >= len(self.rows): return False
        return bisect.bisect_left(self.rows[j], x) % 2 == 1

    def near_edge(self, x, y):
        for a, b in self.grid.get((int(math.floor(x / self.cell)), int(math.floor(y / self.cell))), ()):
            dx, dy = b[0] - a[0], b[1] - a[1]; L2 = dx * dx + dy * dy
            t = 0 if L2 == 0 else max(0.0, min(1.0, ((x - a[0]) * dx + (y - a[1]) * dy) / L2))
            if math.hypot(x - a[0] - dx * t, y - a[1] - dy * t) < self.buf: return True
        return False

    def __contains__(self, p):
        if self.cut is not None and not self.allowed(*p): return False
        return self.strictly_inside(*p) or self.near_edge(*p)

    # ---- разрез по дорогам (--clip-cut-road) ----
    cut = None

    def cut_by(self, lines, g=10.0):
        """Разрезать область коридорами вдоль ломаных lines = [(точки, полуширина коридора)] и оставить самый большой
        кусок. Пример: граница района идёт по шоссе, и за ним узкая полоса — шоссе с полосой отрезаются, жильё остаётся.
        После разреза self.rings — контур оставшегося куска (растр g м, упрощённый)."""
        self.cgrid, self.ccell = {}, 25.0
        for pts, hw in lines:
            for a, b in zip(pts, pts[1:]):
                for i in range(int(math.floor((min(a[0], b[0]) - hw) / self.ccell)), int(math.floor((max(a[0], b[0]) + hw) / self.ccell)) + 1):
                    for j in range(int(math.floor((min(a[1], b[1]) - hw) / self.ccell)), int(math.floor((max(a[1], b[1]) + hw) / self.ccell)) + 1):
                        self.cgrid.setdefault((i, j), []).append((a, b, hw))
        xs = [p[0] for r in self.rings for p in r]; ys = [p[1] for r in self.rings for p in r]
        self.gx0, self.gy0, self.g = min(xs) - self.buf - 2 * g, min(ys) - self.buf - 2 * g, g
        nx, ny = int((max(xs) - self.gx0 + self.buf) / g) + 3, int((max(ys) - self.gy0 + self.buf) / g) + 3
        ctr = lambda i, j: (self.gx0 + (i + 0.5) * g, self.gy0 + (j + 0.5) * g)
        cell_in = [[self.strictly_inside(*ctr(i, j)) and not self.in_corridor(*ctr(i, j)) for i in range(nx)] for j in range(ny)]
        # самый большой связный кусок
        seen, best = [[False] * nx for _ in range(ny)], []
        for j in range(ny):
            for i in range(nx):
                if cell_in[j][i] and not seen[j][i]:
                    st, comp = [(i, j)], []; seen[j][i] = True
                    while st:
                        a, c = st.pop(); comp.append((a, c))
                        for q in ((a + 1, c), (a - 1, c), (a, c + 1), (a, c - 1)):
                            if 0 <= q[0] < nx and 0 <= q[1] < ny and cell_in[q[1]][q[0]] and not seen[q[1]][q[0]]:
                                seen[q[1]][q[0]] = True; st.append(q)
                    if len(comp) > len(best): best = comp
        kept = [[False] * nx for _ in range(ny)]
        for a, c in best: kept[c][a] = True
        self.cut_area = sum(map(sum, cell_in)) - len(best)
        # разрешено: не дальше buf (+клетка) от оставленного куска — чтобы запас вокруг границы остался только у него
        D = _chamfer(kept, g)
        self.cut = [[D[j][i] <= self.buf + g for i in range(nx)] for j in range(ny)]
        self.cnx, self.cny = nx, ny
        # новый контур — граница оставленного куска
        loop = _outline(kept)
        ring = [(self.gx0 + x * g, self.gy0 + y * g) for x, y in loop]
        self.rings = [simplify_ring(ring, g * 0.45)]

    def in_corridor(self, x, y):
        for a, b, hw in self.cgrid.get((int(math.floor(x / self.ccell)), int(math.floor(y / self.ccell))), ()):
            dx, dy = b[0] - a[0], b[1] - a[1]; L2 = dx * dx + dy * dy
            t = 0 if L2 == 0 else max(0.0, min(1.0, ((x - a[0]) * dx + (y - a[1]) * dy) / L2))
            if math.hypot(x - a[0] - dx * t, y - a[1] - dy * t) < hw: return True
        return False

    def allowed(self, x, y):
        i, j = int((x - self.gx0) / self.g), int((y - self.gy0) / self.g)
        if not (0 <= i < self.cnx and 0 <= j < self.cny) or not self.cut[j][i]: return False
        return not self.in_corridor(x, y)

    def clip_line(self, pts, step=5.0):
        """Ломаная -> куски внутри области (сгущение до step м, точность обреза ~step)."""
        dense = []
        for a, b in zip(pts, pts[1:]):
            n = max(1, int(math.hypot(b[0] - a[0], b[1] - a[1]) / step))
            dense += [(a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n) for k in range(n)]
        dense.append(pts[-1])
        pieces, cur = [], []
        for q in dense:
            if q in self: cur.append(q)
            else:
                if len(cur) >= 2: pieces.append(cur)
                cur = []
        if len(cur) >= 2: pieces.append(cur)
        # лишние точки сгущения на прямых участках убираем упрощением
        return [simplify(pc, 0.05) for pc in pieces]

    def touches_poly(self, poly):
        """Полигон хотя бы частично в области: вершина внутри или контур границы заходит внутрь полигона."""
        if any(p in self for p in poly): return True
        def pip(P, x, y):
            c = False
            for a, b in zip(P, P[1:] + P[:1]):
                if (a[1] > y) != (b[1] > y) and x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]: c = not c
            return c
        return any(pip(poly, *r[0]) for r in self.rings)


def parse_float(v):
    if v is None: return None
    try:
        return float(str(v).replace(",", ".").split()[0].rstrip("m"))
    except ValueError:
        return None


# ---------- конвертер ----------
def convert(osm_path, name=None, split=False, clip_rel=None, clip_buf=50.0, cut_roads=()):
    root = ET.parse(osm_path).getroot()
    bounds = root.find("bounds")
    nodes_ll = {n.get("id"): (float(n.get("lat")), float(n.get("lon"))) for n in root.iter("node")}
    if bounds is not None:
        bb = [float(bounds.get(k)) for k in ("minlat", "minlon", "maxlat", "maxlon")]
    else:
        lats = [v[0] for v in nodes_ll.values()]; lons = [v[1] for v in nodes_ll.values()]
        bb = [min(lats), min(lons), max(lats), max(lons)]
    proj = Proj(*bb)
    W, H = proj.width, proj.height
    XY = {k: proj(*v) for k, v in nodes_ll.items()}

    tags_of = lambda el: {t.get("k"): t.get("v") for t in el.findall("tag")}
    ways = {}
    for w in root.iter("way"):
        refs = [n.get("ref") for n in w.findall("nd") if n.get("ref") in XY]
        ways[w.get("id")] = (refs, tags_of(w))

    stats, skipped = Counter(), Counter()
    roads, terrain, buildings, districts = [], [], [], []

    # обрезка по границе (обычно административной) из того же файла: всё дальше clip_buf м от неё отбрасывается
    region, clip_rings, clip_name = None, [], ""
    if clip_rel:
        rel = next((r for r in root.iter("relation") if r.get("id") == str(clip_rel)), None)
        if rel is None: sys.exit(f"relation {clip_rel} нет в файле — скачайте карту по его границам")
        outer = [ways[m.get("ref")][0] for m in rel.findall("member")
                 if m.get("type") == "way" and m.get("role") in ("outer", "") and m.get("ref") in ways]
        rings_ids = join_rings(outer)
        if not rings_ids: sys.exit(f"relation {clip_rel}: контур не замыкается — не все пути границы есть в файле")
        clip_rings = [[XY[n] for n in r[:-1]] for r in rings_ids]
        region = Region(clip_rings, clip_buf)
        clip_name = tags_of(rel).get("name", f"relation {clip_rel}")
        if cut_roads:
            # коридор: половина ширины проезжей части + 15 м (обочины, откосы, второе направление рядом)
            lines = []
            for refs, t in ways.values():
                if t.get("name") in cut_roads and t.get("highway") in HIGHWAY_PRESET:
                    preset = HIGHWAY_PRESET[t["highway"]]
                    lanes = parse_float(t.get("lanes"))
                    wv = parse_float(t.get("width")) or max(ROAD_PRESETS[preset]["width"], (lanes or 0) * 3.5)
                    lines.append(([XY[r] for r in refs], wv / 2 + 15))
            if not lines: sys.exit(f"--clip-cut-road: в файле нет дорог с названием {', '.join(cut_roads)}")
            region.cut_by(lines)
            clip_rings = region.rings
            stats["граница: отрезано по дорогам, га"] = round(region.cut_area * region.g ** 2 / 1e4)
    used_types = {}
    approx = []  # здания, плохо описываемые прямоугольником

    def P(pts):
        return [{"x": r2(x), "y": r2(y)} for x, y in pts]

    def polygon_items(refs, t, oid):
        """Кольцо -> обрезанный полигон в метрах (без повтора первой точки)."""
        pts = [XY[r] for r in refs]
        if len(pts) > 1 and pts[0] == pts[-1]: pts = pts[:-1]
        pts = clip_polygon(pts, W, H)
        # убрать подряд идущие совпадения после округления
        out = []
        for p in pts:
            q = (r2(p[0]), r2(p[1]))
            if not out or out[-1] != q: out.append(q)
        if len(out) > 1 and out[0] == out[-1]: out.pop()
        return out if len(out) >= 3 and area(out) > 1 else None

    def add_area(t, ring_refs, oid, src):
        kind = terrain_kind(t)
        lu = t.get("landuse")
        if kind is None and lu not in DISTRICT_LANDUSE:
            return False
        for k, refs in enumerate(ring_refs):
            poly = polygon_items(refs, t, oid)
            if not poly: continue
            if region and not region.touches_poly(poly):
                skipped["за границей: " + (kind or "район")] += 1; continue
            sid = f"{oid}" + (f"_{k}" if len(ring_refs) > 1 else "")
            props = {"osm": src + "/" + oid.split("_")[-1]}
            if kind:
                el = -3 if kind == "lake" else 0
                item = {"id": "t_" + sid, "kind": kind, "name": t.get("name", ""), "smooth": False,
                        "elevation": el, "points": P(poly), "props": props}
                for tk in ("natural", "landuse", "leisure", "water", "aeroway", "sport"):
                    if tk in t: props[tk] = t[tk]
                terrain.append(item); stats["terrain:" + kind] += 1
            else:
                districts.append({"id": "d_" + sid, "name": t.get("name") or DISTRICT_LANDUSE[lu],
                                  "color": DISTRICT_COLORS[len(districts) % len(DISTRICT_COLORS)], "smooth": False,
                                  "points": P(poly), "props": dict(props, landuse=lu)})
                stats["district:" + lu] += 1
        return True

    def add_building(t, refs, oid):
        pts = [XY[r] for r in refs]
        if len(pts) > 1 and pts[0] == pts[-1]: pts = pts[:-1]
        if len(pts) < 3: return
        cx, cy = centroid(pts)
        if not (0 <= cx <= W and 0 <= cy <= H):
            skipped["building вне границ"] += 1; return
        if region and (cx, cy) not in region:
            skipped["за границей: здание"] += 1; return
        bx, by, w, d, ang = min_rect(pts)
        if w < 0.5 or d < 0.5: return
        bkey = t.get("building", "yes")
        spec = BUILDING_TYPES.get(bkey) or BUILDING_TYPES["yes"]
        tid = spec[0]
        if tid not in used_types:
            base = next(v for v in BUILDING_TYPES.values() if v[0] == tid and v[1])
            _, tname, col, fl, fh, roof, tw, td = base
            used_types[tid] = {"id": tid, "name": tname, "width": tw, "depth": td, "floors": fl, "floorHeight": fh,
                               "color": col, "roof": roof, "props": {}}
        bt = used_types[tid]
        ov = {"width": r2(w), "depth": r2(d)}
        lv = parse_float(t.get("building:levels"))
        if lv is None and t.get("height"):
            hv = parse_float(t.get("height"))
            if hv: lv = max(1, round(hv / bt["floorHeight"]))
        if lv is not None and lv >= 1 and int(round(lv)) != bt["floors"]:
            ov["floors"] = int(round(lv))
        roof = {"gabled": "pitched", "pitched": "pitched", "hipped": "hip", "hip": "hip", "flat": "flat"}.get(t.get("roof:shape", ""))
        if roof and roof != bt["roof"]: ov["roof"] = roof
        # Локальная +X здания — вдоль длинной стороны; из двух равноправных направлений берём угол в [0, 180)
        rot = math.degrees(ang) % 180
        props = {"osm": "way/" + oid}
        if t.get("name"): props["name"] = t["name"]
        if t.get("addr:street"): props["addr_street"] = t["addr:street"]
        if t.get("addr:housenumber"): props["addr_housenumber"] = t["addr:housenumber"]
        if bkey != "yes": props["osm_building"] = bkey
        fill = area(pts) / (w * d)
        props["footprint_fill"] = round(fill, 2)
        if fill < 0.8 and split:
            parts = split_building(pts, g=0.5 if area(pts) < 1500 else 1.0)
            if len(parts) > 1:
                stats["building:split"] += 1
                for k, (px, py, pw, pd, pa) in enumerate(parts):
                    pov = dict(ov, width=r2(pw), depth=r2(pd))
                    buildings.append({"id": f"b_{oid}_p{k}", "typeId": tid, "x": r2(px), "y": r2(py),
                                      "rot": r2(math.degrees(pa) % 180) % 360, "overrides": pov,
                                      "props": dict(props, part=k, parts=len(parts))})
                stats["building:" + tid] += 1
                return
        item = {"id": "b_" + oid, "typeId": tid, "x": r2(bx), "y": r2(by), "rot": r2(rot) % 360,
                "overrides": ov, "props": props}
        if fill < 0.97:
            fp = footprint_of(pts, bx, by, w, d, rot)
            if fp and len(fp) > 4 or (fp and fill < 0.9):
                item["footprint"] = fp
                stats["building:footprint"] += 1
        buildings.append(item)
        stats["building:" + tid] += 1

    def add_waterway(t, refs, oid):
        """waterway=river/stream/canal (линия) -> terrain kind=river с шириной; трубы (tunnel) пропускаются."""
        ww = t.get("waterway")
        if ww not in WATERWAY_WIDTH or t.get("tunnel") not in (None, "no"): return False
        wv = parse_float(t.get("width")) or WATERWAY_WIDTH[ww]
        pieces = clip_polyline([XY[r] for r in refs], W, H)
        if region: pieces = [q for pc in pieces for q in region.clip_line(pc)]
        for k, piece in enumerate(pieces):
            q = []
            for x, y in piece:
                pt = (r2(x), r2(y))
                if not q or q[-1] != pt: q.append(pt)
            if len(q) < 2: continue
            terrain.append({"id": "t_" + oid + (f"_{k}" if len(pieces) > 1 else ""), "kind": "river",
                            "name": t.get("name", ""), "smooth": False, "width": wv, "elevation": -1,
                            "points": P(q), "props": {"osm": "way/" + oid, "waterway": ww}})
            stats["terrain:river"] += 1
        return True

    def add_road(t, refs, oid):
        hw = t.get("highway")
        if t.get("aeroway") == "taxiway":
            preset, hw = "taxiway", None
        else:
            preset = HIGHWAY_PRESET.get(hw)
        if not preset:
            skipped[f"highway={hw}"] += 1; return
        if t.get("area") == "yes": return
        pts = [XY[r] for r in refs]
        p = dict(ROAD_PRESETS[preset])
        ow = t.get("oneway")
        direction = "forward" if ow in ("yes", "true", "1") else "backward" if ow == "-1" else "two-way"
        if t.get("junction") == "roundabout" and ow is None: direction = "forward"
        lanes = parse_float(t.get("lanes"))
        oneway_road = direction != "two-way" and preset in ("highway", "avenue", "street")
        if lanes is None and oneway_road: lanes = max(1, p["lanes"] // 2)   # пресет — на обе стороны, односторонней — половина
        if lanes is not None: p["lanes"] = int(lanes)
        wv = parse_float(t.get("width"))
        if wv and wv > 0: p["width"] = wv
        elif oneway_road: p["width"] = round(p["lanes"] * 3.5 + 1, 1)    # одна проезжая часть разделённой дороги: по числу полос, а не по пресету
        elif lanes and preset not in ("path", "alley"): p["width"] = max(p["width"], round(lanes * 3.5, 1))
        if t.get("sidewalk") in ("no", "none"): p["sidewalk"] = 0
        p["surface"] = SURFACE.get(t.get("surface", ""), p["surface"])
        pieces = clip_polyline(pts, W, H)
        if region:
            n0 = len(pieces); pieces = [q for pc in pieces for q in region.clip_line(pc)]
            if n0 and not pieces: skipped["за границей: дорога"] += 1
        for k, piece in enumerate(pieces):
            q = []
            for x, y in piece:
                pt = (r2(x), r2(y))
                if not q or q[-1] != pt: q.append(pt)
            if len(q) < 2: continue
            props = {"osm": "way/" + oid}
            if hw: props["highway"] = hw
            for tk in ("ref", "maxspeed", "service", "footway", "bridge", "tunnel", "layer"):
                if tk in t: props[tk] = t[tk]
            roads.append({"id": "r_" + oid + (f"_{k}" if len(pieces) > 1 else ""), "name": t.get("name", ""),
                          "preset": preset, "width": p["width"], "lanes": p["lanes"], "sidewalk": p["sidewalk"],
                          "direction": direction, "surface": p["surface"], "corner": "sharp", "radius": p["radius"],
                          "points": P(q), "props": props})
            stats["road:" + preset] += 1

    # мультиполигоны (их внешние пути без тегов ниже пропускаются сами)
    for rel in root.iter("relation"):
        t = tags_of(rel)
        if t.get("type") != "multipolygon": continue
        outer = [ways[m.get("ref")][0] for m in rel.findall("member")
                 if m.get("type") == "way" and m.get("role") in ("outer", "") and m.get("ref") in ways]
        rings = join_rings(outer)
        if not rings: skipped["multipolygon неполный"] += 1; continue
        if "building" in t:
            for k, ring in enumerate(rings): add_building(t, ring, f"{rel.get('id')}_{k}")
        elif not add_area(t, rings, rel.get("id"), "relation"):
            skipped["multipolygon без соответствия"] += 1

    for oid, (refs, t) in ways.items():
        if len(refs) < 2 or not t: continue
        closed = refs[0] == refs[-1] and len(refs) >= 4
        if "building" in t:
            if closed: add_building(t, refs, oid)
            continue
        if "highway" in t or t.get("aeroway") == "taxiway":
            if t.get("area") == "yes" and closed and add_area(t, [refs], oid, "way"): continue
            add_road(t, refs, oid); continue
        if closed and add_area(t, [refs], oid, "way"): continue
        if "waterway" in t and add_waterway(t, refs, oid): continue
        key = next((k for k in ("railway", "barrier", "power", "boundary", "aeroway", "waterway", "man_made") if k in t), None)
        skipped[f"{key}={t[key]}" if key else "прочее"] += 1

    for k, ring in enumerate(clip_rings):
        poly = clip_polygon(ring, W, H)
        if len(poly) < 3: continue
        districts.append({"id": f"d_boundary_{k}", "name": f"Граница: {clip_name}", "color": "#ff3b30", "smooth": False,
                          "points": P(poly),
                          "props": {"osm": f"relation/{clip_rel}", "map_boundary": True, "buffer_m": clip_buf}})

    # Сначала крупные районы, потом мелкие: при перекрытии здание достаётся первому в списке
    districts.sort(key=lambda d: area([(p["x"], p["y"]) for p in d["points"]]))
    for i, d in enumerate(districts): d["color"] = DISTRICT_COLORS[i % len(DISTRICT_COLORS)]

    order = {"plaza": 0, "sand": 1, "hill": 2, "park": 3, "forest": 4, "lake": 5, "river": 6}
    terrain.sort(key=lambda t: (order[t["kind"]], -area([(p["x"], p["y"]) for p in t["points"]])))

    doc = {
        "format": "citymap", "version": 2,
        "meta": {"name": name or f"{Path(osm_path).stem} (OpenStreetMap)", "width": r2(W), "height": r2(H),
                 "gridSize": 5, "crs": dict(CRS), "underlays": []},
        "propDefs": [
            {"entity": "road", "key": "osm", "type": "string", "description": "Источник: OSM way/<id>. Данные © участники OpenStreetMap, ODbL"},
            {"entity": "road", "key": "highway", "type": "string", "description": "Исходный тег highway"},
            {"entity": "building", "key": "osm", "type": "string", "description": "Источник: OSM way/<id>"},
            {"entity": "building", "key": "footprint_fill", "type": "number",
             "description": "Доля площади настоящего контура в прямоугольнике; < 0.8 — здание сложной формы"},
            {"entity": "building", "key": "addr_street", "type": "string", "description": "Улица"},
            {"entity": "building", "key": "addr_housenumber", "type": "string", "description": "Номер дома"},
            {"entity": "terrain", "key": "osm", "type": "string", "description": "Источник OSM"},
            {"entity": "district", "key": "osm", "type": "string", "description": "Источник OSM"},
            {"entity": "district", "key": "map_boundary", "type": "bool",
             "description": "Граница карты: дальше buffer_m от неё данных нет, движку стоит не рисовать и не пускать туда"},
            {"entity": "district", "key": "buffer_m", "type": "number", "description": "Запас за границей карты, м"},
        ],
        "buildingTypes": list(used_types.values()),
        "roads": roads, "terrain": terrain, "buildings": buildings, "districts": districts,
    }
    return doc, stats, skipped, approx, bb


def main(argv):
    args = [a for a in argv[1:]]
    name = None
    if "--name" in args:
        i = args.index("--name"); name = args[i + 1]; del args[i:i + 2]
    split = "--split" in args
    if split: args.remove("--split")
    clip_rel, clip_buf, cut_roads = None, 50.0, []
    while "--clip-cut-road" in args:
        i = args.index("--clip-cut-road"); cut_roads.append(args[i + 1]); del args[i:i + 2]
    if "--clip-relation" in args:
        i = args.index("--clip-relation"); clip_rel = int(args[i + 1]); del args[i:i + 2]
    if "--clip-buffer" in args:
        i = args.index("--clip-buffer"); clip_buf = float(args[i + 1]); del args[i:i + 2]
    if not args:
        sys.exit(__doc__)
    src = Path(args[0])
    dst = Path(args[1]) if len(args) > 1 else src.with_name(src.stem + ".citymap.json")
    doc, stats, skipped, approx, bb = convert(src, name, split, clip_rel, clip_buf, tuple(cut_roads))
    dst.write_text(json.dumps(doc, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"{dst}: {doc['meta']['width']:.0f} x {doc['meta']['height']:.0f} м")
    print(f"  дорог {len(doc['roads'])}, зданий {len(doc['buildings'])}, рельефа {len(doc['terrain'])}, районов {len(doc['districts'])}")
    for k, v in sorted(stats.items()): print(f"    {k}: {v}")
    if approx: print(f"  зданий сложной формы (заменены прямоугольником, заполнение < 80%): {len(approx)}")
    if skipped:
        print("  пропущено:", ", ".join(f"{k} ×{v}" for k, v in skipped.most_common()))
    return 0


if __name__ == "__main__":
    if hasattr(sys.stdout, "reconfigure"): sys.stdout.reconfigure(encoding="utf-8")
    sys.exit(main(sys.argv))
