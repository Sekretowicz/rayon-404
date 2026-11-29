"""Особняк мафии: изолированная карта `mansion` с интерьером дома «улица Поляны, 57» (Южное Бутово, b_62280998).

Использование:
    python tools/mansion.py build            # всё: отдельная карта mansion + особняк на карте butovo (дом «Поляны, 57»), планировка, ассеты, js-копии
    python tools/mansion.py restore          # вернуть на карте butovo старый дом «Поляны, 57» из резервной копии (особняк на карте убирается)
    python tools/mansion.py preview [файл]   # SVG-схема планировки (по умолчанию mansion_plan.svg рядом со скриптом не пишется — укажи путь)
    python tools/mansion.py assets           # только ассеты мебели `furn_*` в data/objects.json

Контур дома берётся из citymaps/butovo.citymap.json как есть (форма нестандартная: два крыла, северный дворик,
южная ниша, западная выемка, скруглённая южная доля). Планировка считается в «чистых» осях дома (фасад с входом смотрит на юг),
потом для каждой цели (TARGETS) поворачивается и переносится: `mansion` — отдельная карта-песочница без поворота,
`butovo` — настоящее место дома на основной карте (центр и поворот — как у исходного здания b_62280998).
Старое здание перед первой заменой сохраняется в citymaps/backup/butovo.polyany57.original.json (`restore` возвращает его).
Планировка — комнаты-прямоугольники (ROOMS), которые режутся по контуру: стены между ними — рёбра этих прямоугольников,
обрезанные по дому и разрезанные проёмами дверей (DOORS); наружные стены — рёбра контура, разрезанные внешними дверями.
Результат:
    citymaps/mansion.citymap.json  — карта-песочница (улица, подъезд, ограда, газон, дом, мебель объектами `furn_*`)
    citymaps/butovo.citymap.json   — у дома b_62280998: props.service=mansion; мебель `furn_*` (id `o_mansion_*`) и метки сюжета `story_point` (id `o_mpt_*`)
    data/mansion.json              — стены, двери, комнаты и числа вида (читает js/mansion.js)
    maps/mansion.js, maps/maps.json — игровая копия и запись в списке карт; названия — locales (maps.mansion)
Мебель — обычные объекты карты (видны и правятся в редакторе); повторный `build` пересоздаёт всё, что здесь описано.
Только стандартная библиотека Python.
"""
import json
import math
import re
import subprocess
import sys
from pathlib import Path

for _s in (sys.stdout, sys.stderr):
    _s.reconfigure(encoding="utf-8")

ROOT = Path(__file__).resolve().parent.parent
SRC_MAP = ROOT / "citymaps" / "butovo.citymap.json"
SRC_ID = "b_62280998"
MAP_ID = "mansion"
BID = "b_mansion"
# цели переноса: центр дома на карте (м) и поворот (градусы по часовой, как у здания карты); для butovo — как у исходного дома
TARGETS = {
    "mansion": {"cx": 120.0, "cy": 100.0, "rot": 0.0},
    "butovo": {"cx": 4685.33, "cy": 1190.8, "rot": 155.09},
}
CX, CY, ROT = 120.0, 100.0, 0.0     # текущая цель (use())
BACKUP = ROOT / "citymaps" / "backup" / "butovo.polyany57.original.json"
MAP_W, MAP_H = 240, 220
K = 1.0                         # масштаб мебели относительно метров карты (на картах WS = 1 метр карты = метр ассета = 10 px)

# ---------- планировка (локальные метры от центра дома, ось y вниз) ----------
# комната: id, [x0, y0, x1, y1] (режется по контуру дома), пол
ROOMS = [
    ("bedroom",   [-30, -30, -14, -12], "parquet_dark"),
    ("vault",     [-14, -30, 2, -20],   "stone"),
    ("guard",     [-14, -20, 2, -12],   "linoleum"),
    ("reception", [2, -20, 11, -12],    "parquet"),
    ("study",     [11, -30, 30, -12],   "carpet_green"),
    ("council",   [-30, -12, -8, 4],    "parquet_dark"),
    ("billiard",  [-8, -12, 11, 4],     "carpet_wine"),
    ("library",   [11, -12, 30, 4],     "parquet"),
    ("dining",    [-30, 4, 3, 19.5],    "parquet"),
    ("kitchen",   [-30, 19.5, -0.5, 30], "tile"),
    ("hall",      [3, 4, 17, 30],       "marble"),
    ("cloak",     [-1.5, 19.5, 3, 30],  "parquet_dark"),
    ("casino",    [17, 4, 30, 30],      "carpet_casino"),
]
# внутренние двери: ориентация стены (h — вдоль x при y=c, v — вдоль y при x=c), c, середина вдоль стены, ширина, вид
DOORS = [
    ("h", -12, -22, 2.4, "open"),      # спальня — зал совета
    ("v", -14, -16, 2.4, "open"),      # спальня — охрана
    ("h", -20, -6, 2.6, "vault"),      # охрана — хранилище
    ("v", 2, -16, 2.4, "open"),        # охрана — приёмная
    ("v", 11, -16, 2.4, "open"),       # приёмная — кабинет
    ("h", -12, 6.5, 2.4, "open"),      # приёмная — бильярдная
    ("h", -12, -11, 2.4, "open"),      # охрана — зал совета
    ("h", -12, 17, 2.4, "open"),       # кабинет — библиотека
    ("v", -8, -9.5, 2.4, "open"),      # зал совета — бильярдная
    ("v", 11, -4, 2.4, "open"),        # бильярдная — библиотека
    ("h", 4, -15, 2.8, "open"),        # зал совета — столовая
    ("h", 4, -3, 2.8, "open"),         # бильярдная — столовая
    ("h", 4, 5, 2.4, "open"),          # бильярдная — холл
    ("h", 4, 14.5, 2.4, "open"),       # библиотека — холл
    ("h", 4, 21, 2.4, "open"),         # библиотека — казино
    ("v", 3, 11, 2.8, "open"),         # столовая — холл
    ("v", 3, 16.5, 2.8, "open"),       # столовая — холл
    ("h", 19.5, -20, 2.8, "open"),     # столовая — кухня
    ("v", 17, 10, 2.8, "open"),        # холл — казино
    ("v", 17, 21, 2.8, "open"),        # холл — казино
    ("v", 3, 24, 2.2, "open"),         # холл — гардероб
]
# внешние двери: точка на контуре (локально), ширина, вид
EXT_DOORS = [
    ((10.0, 25.4), 3.6, "front"),      # парадный вход, юг
    ((-21.4, 26.7), 2.6, "service"),   # кухня, служебный вход
    ((7.4, -19.2), 2.8, "patio"),      # приёмная — северный дворик
]

# ---------- мебель: (ассет, x, y, rot°, props) в локальных метрах; rot 0 — «лицо» (−y) на север, по часовой ----------
N, E, S, W = 0, 90, 180, 270
FURN = [
    # спальня дона
    ("furn_bed", -21, -26.0, N, {}), ("furn_nightstand", -23.4, -26.9, N, {}), ("furn_nightstand", -18.6, -26.9, N, {}),
    ("furn_wardrobe", -27.0, -18, E, {}), ("furn_wardrobe", -27.0, -22.5, E, {}),
    ("furn_rug_m", -21, -20.5, N, {}), ("furn_sofa", -17.2, -12.9, N, {}), ("furn_coffee_table", -17.2, -15.0, N, {}),
    ("furn_armchair", -25.2, -15.2, 100, {}), ("furn_armchair", -24.6, -13.0, 20, {}),
    ("furn_chandelier", -21, -19.5, N, {}), ("furn_floor_lamp", -15.4, -13.0, N, {}), ("furn_plant", -27.0, -13.0, N, {}),
    # хранилище
    ("furn_safe", -10.5, -26.7, S, {}), ("furn_safe", -6.0, -26.7, S, {}), ("furn_safe", -1.5, -26.7, S, {}),
    ("furn_money_pile", -11.0, -22.6, N, {}), ("furn_money_pile", -7.5, -22.6, N, {}), ("furn_money_pile", -4.0, -22.6, N, {}),
    ("furn_crate", -12.9, -23.9, E, {}), ("furn_crate", -12.9, -25.3, E, {}), ("furn_crate", -0.8, -22.8, W, {}),
    ("furn_floor_lamp", -2.2, -21.2, N, {}),
    # охрана
    ("furn_gun_rack", -12.0, -19.2, S, {}), ("furn_gun_rack", -9.4, -19.2, S, {}),
    ("furn_desk_small", -3.0, -17.0, S, {"colors.top": "#3b4048"}), ("furn_desk_small", -9.0, -14.2, N, {"colors.top": "#3b4048"}),
    ("furn_crate", 0.6, -13.0, N, {}), ("furn_plant", -12.7, -13.0, N, {}),
    # приёмная
    ("furn_desk_small", 9.0, -13.4, N, {}), ("furn_sofa", 3.9, -13.0, N, {}), ("furn_rug_s", 6.5, -16.0, N, {}),
    ("furn_plant_big", 3.3, -19.0, N, {}), ("furn_plant", 10.0, -19.0, N, {}), ("furn_chandelier", 6.5, -16.0, N, {}),
    # кабинет дона
    ("furn_rug_m", 19, -18.5, N, {}), ("furn_desk_boss", 19, -21.6, S, {}),
    ("furn_armchair", 16.7, -16.8, N, {}), ("furn_armchair", 21.5, -16.8, N, {}), ("furn_coffee_table", 19.1, -15.0, N, {}),
    ("furn_bookcase", 14.6, -27.0, S, {}), ("furn_bookcase", 18.2, -27.0, S, {}), ("furn_bookcase", 23.2, -27.0, S, {}),
    ("furn_fireplace", 26.2, -20.5, W, {}), ("furn_plant_big", 12.8, -26.0, N, {}), ("furn_floor_lamp", 24.4, -14.0, N, {}),
    ("furn_statue", 13.2, -14.0, N, {}), ("furn_chandelier", 19, -18.5, N, {}),
    # зал совета
    ("furn_rug_l", -17.5, -5, N, {}), ("furn_table_conf", -17.5, -5, N, {}),
    ("furn_bookcase", -17.0, -11.2, S, {}), ("furn_plant_big", -26.5, -10.4, N, {}), ("furn_plant", -9.4, -10.6, N, {}),
    ("furn_statue", -26.0, 1.0, N, {}), ("furn_chandelier", -17.5, -5, N, {}),
    # бильярдная
    ("furn_pool_table", 0.5, -4.5, N, {}), ("furn_pool_table", 7.0, -4.5, N, {}), ("furn_bar", -6.7, -3.0, E, {}),
    ("furn_sofa", -1.5, -11.1, S, {}), ("furn_sofa", 3.0, -11.1, S, {}),
    ("furn_chandelier", 0.5, -4.5, N, {}), ("furn_chandelier", 7.0, -4.5, N, {}), ("furn_plant", 9.4, 2.4, N, {}),
    ("furn_armchair", -4.5, 2.2, 210, {}), ("furn_armchair", -2.6, 2.4, 160, {}),
    # библиотека
    ("furn_bookcase", 13.4, -11.2, S, {}), ("furn_bookcase", 21.2, -11.3, S, {}), ("furn_rug_s", 15.5, -3.5, N, {}),
    ("furn_armchair", 13.8, -3.4, E, {}), ("furn_armchair", 17.2, -3.4, W, {}), ("furn_coffee_table", 15.5, -3.5, N, {}),
    ("furn_floor_lamp", 12.7, -6.0, N, {}), ("furn_plant", 19.0, 2.4, N, {}), ("furn_globe_stand", 18.6, -8.0, N, {}),
    # столовая
    ("furn_rug_l", -9, 12, N, {}), ("furn_table_long", -9, 12, N, {}), ("furn_wine_rack", -9.6, 5.1, S, {}),
    ("furn_chandelier", -12.5, 12, N, {}), ("furn_chandelier", -5.5, 12, N, {}), ("furn_sideboard", -9, 18.4, N, {}),
    ("furn_plant_big", -18.8, 16.6, N, {}), ("furn_plant_big", 1.2, 18.0, N, {}), ("furn_floor_lamp", -19.4, 6.0, N, {}),
    # кухня
    ("furn_counter", -25.0, 20.5, S, {}), ("furn_stove", -22.6, 20.5, S, {}), ("furn_fridge", -16.8, 20.5, S, {}),
    ("furn_counter", -14.0, 20.5, S, {}), ("furn_island", -16.5, 24.2, N, {}), ("furn_crate", -12.4, 23.6, N, {}),
    ("furn_counter", -26.8, 23.2, E, {}), ("furn_chandelier", -19, 23, N, {}),
    # холл
    ("furn_stairs_grand", 10, 6.3, N, {}), ("furn_runner", 10, 16.2, N, {}), ("furn_rug_s", 10, 23.4, N, {}),
    ("furn_column", 5.5, 13.5, N, {}), ("furn_column", 14.5, 13.5, N, {}), ("furn_column", 5.5, 20.5, N, {}), ("furn_column", 14.5, 20.5, N, {}),
    ("furn_piano", 15.2, 8.8, W, {}), ("furn_plant_big", 4.8, 5.4, N, {}), ("furn_plant_big", 15.2, 5.4, N, {}),
    ("furn_statue", 4.8, 24.2, N, {}), ("furn_statue", 15.2, 24.2, N, {}),
    ("furn_chandelier", 10, 12.5, N, {}), ("furn_chandelier", 10, 20, N, {}),
    # гардероб
    ("furn_wardrobe", -0.2, 23.0, E, {}), ("furn_plant", 1.8, 28.0, N, {}),
    # казино
    ("furn_poker_table", 20.2, 9.0, N, {}), ("furn_roulette", 20.2, 14.7, N, {}), ("furn_poker_table", 20.2, 20.4, N, {}),
    ("furn_slot", 23.7, 6.2, W, {}), ("furn_slot", 23.7, 7.4, W, {}), ("furn_slot", 23.7, 8.6, W, {}),
    ("furn_slot", 23.7, 14.6, W, {}), ("furn_slot", 23.7, 15.8, W, {}), ("furn_slot", 23.7, 17.0, W, {}),
    ("furn_chandelier", 20.2, 9.0, N, {}), ("furn_chandelier", 20.2, 20.4, N, {}), ("furn_rug_round", 20.2, 14.7, N, {}),
]

# ---------- вид (числа и цвета — в data/mansion.json › style) ----------
STYLE = {
    "wall_out_m": 0.6, "wall_in_m": 0.35, "door_leaf_m": 0.12,
    "wall_side": "#5c4a3e", "wall_top": "#e6dccb", "wall_trim": "#b59a72", "out_side": "#6f5546", "out_top": "#efe6d6",
    "roof": "#4a3f46", "roof_edge": "#2f2830", "roof_alpha": 0.1, "roof_fade_s": 0.4,
    "in_k": 0.6,
    "window": {"step_m": 4.2, "len_m": 1.7, "margin_m": 1.4, "glass": "#9fcde0", "frame": "#7d6a54"},
    "door": {"leaf": "#6b4a2b", "frame": "#3a2a1a", "glass": "#bfe3f2", "vault": "#6c747c", "vault_edge": "#c9a227", "open_dist_m": 4.5},
    "portico": {"width_m": 6.4, "depth_m": 2.6, "roof": "#d8cdb8", "roof_edge": "#9c8f78", "column": "#efe9dc", "column_r_m": 0.28},
    "light": {"radius_m": 11, "color": "#ffe2b0", "intensity": 0.34, "grid_m": 8, "door_radius_m": 8},
    "floors": {
        "parquet": {"kind": "planks", "a": "#b8864f", "b": "#a9783f", "line": "#8d6232", "plank_m": 0.9},
        "parquet_dark": {"kind": "planks", "a": "#7a4f2e", "b": "#6e4528", "line": "#573520", "plank_m": 0.9},
        "marble": {"kind": "checker", "a": "#ece6da", "b": "#2f2f36", "line": "#b8b0a0", "tile_m": 1.6},
        "stone": {"kind": "checker", "a": "#8f9298", "b": "#82858c", "line": "#6a6d73", "tile_m": 1.4},
        "tile": {"kind": "checker", "a": "#d8d3c6", "b": "#cbc5b6", "line": "#a9a393", "tile_m": 1.0},
        "linoleum": {"kind": "solid", "a": "#7d8b86", "b": "#73817c", "line": "#68756f"},
        "carpet_green": {"kind": "carpet", "a": "#4a7d58", "b": "#427350", "line": "#d4af37"},
        "carpet_wine": {"kind": "carpet", "a": "#6a2330", "b": "#5f1f2b", "line": "#b59a52"},
        "carpet_casino": {"kind": "carpet", "a": "#3c1f4f", "b": "#46245c", "line": "#d4af37"},
        "carpet_burgundy": {"kind": "carpet", "a": "#5a1a2a", "b": "#4f1624", "line": "#c9a227"},
        "carpet_navy": {"kind": "carpet", "a": "#1f2f4f", "b": "#1a2a47", "line": "#b8a46a"},
        "black_marble": {"kind": "checker", "a": "#26262d", "b": "#1b1b21", "line": "#4a4a54", "tile_m": 1.2},
        "walnut": {"kind": "planks", "a": "#6b4426", "b": "#5f3b20", "line": "#47291a", "plank_m": 0.7},
    },
}


# ---------- геометрия ----------
def load_footprint():
    d = json.loads(SRC_MAP.read_text(encoding="utf-8"))
    b = next(x for x in d["buildings"] if x["id"] == SRC_ID)
    w, dp = b["overrides"]["width"], b["overrides"]["depth"]
    return b, w, dp, [(p["x"], p["y"]) for p in b["footprint"]]


def inside(P, x, y):
    c = False
    n = len(P)
    for i in range(n):
        x1, y1 = P[i]
        x2, y2 = P[(i + 1) % n]
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
            c = not c
    return c


def clip_axis(P, horiz, c, a0, a1):
    """Кусок оси-параллельного отрезка (y=c, x∈[a0,a1] либо x=c, y∈[a0,a1]) внутри контура P — список [t0,t1]."""
    ts = [a0, a1]
    n = len(P)
    for i in range(n):
        (x1, y1), (x2, y2) = P[i], P[(i + 1) % n]
        p1, q1 = (y1, x1) if horiz else (x1, y1)    # q — вдоль отрезка, p — поперёк
        p2, q2 = (y2, x2) if horiz else (x2, y2)
        if p1 == p2:
            continue
        if (p1 - c) * (p2 - c) < 0 or p1 == c or p2 == c:
            t = (c - p1) / (p2 - p1)
            if 0 <= t <= 1:
                ts.append(q1 + (q2 - q1) * t)
    ts = sorted(t for t in ts if a0 - 1e-9 <= t <= a1 + 1e-9)
    out = []
    for u, v in zip(ts, ts[1:]):
        if v - u < 0.05:
            continue
        m = (u + v) / 2
        if (inside(P, m, c) if horiz else inside(P, c, m)):
            out.append([u, v])
    return out


def merge(iv):
    iv = sorted(iv)
    out = []
    for a, b in iv:
        if out and a <= out[-1][1] + 1e-9:
            out[-1][1] = max(out[-1][1], b)
        else:
            out.append([a, b])
    return out


def inner_walls(P):
    """Стены между комнатами: рёбра прямоугольников → слить → обрезать по контуру. {(h|v, c): [[a,b],…]}"""
    H, V = {}, {}
    for _id, (x0, y0, x1, y1), _f in ROOMS:
        H.setdefault(y0, []).append([x0, x1])
        H.setdefault(y1, []).append([x0, x1])
        V.setdefault(x0, []).append([y0, y1])
        V.setdefault(x1, []).append([y0, y1])
    out = {}
    for horiz, D in ((True, H), (False, V)):
        for c, iv in D.items():
            pieces = []
            for a, b in merge(iv):
                pieces += clip_axis(P, horiz, c, a, b)
            if pieces:
                out[("h" if horiz else "v", c)] = merge(pieces)
    return out


def cut(iv, a, b):
    out = []
    for u, v in iv:
        if b <= u or a >= v:
            out.append([u, v])
            continue
        if a > u:
            out.append([u, a])
        if b < v:
            out.append([b, v])
    return out


def build_layout(P):
    W = inner_walls(P)
    doors = []
    for o, c, mid, w, kind in DOORS:
        key = (o, c)
        if key not in W:
            sys.exit(f"дверь {o} {c} {mid}: там нет стены")
        if not any(u - 1e-6 <= mid <= v + 1e-6 for u, v in W[key]):
            sys.exit(f"дверь {o} {c} {mid}: середина вне стены {W[key]}")
        W[key] = cut(W[key], mid - w / 2, mid + w / 2)
        doors.append({"x": mid if o == "h" else c, "y": c if o == "h" else mid, "o": o, "w": w, "kind": kind})
    inner = []
    for (o, c), iv in W.items():
        for a, b in iv:
            if b - a < 0.2:
                continue
            inner.append([a, c, b, c] if o == "h" else [c, a, c, b])
    # наружные стены: рёбра контура, разрезанные внешними дверями
    n = len(P)
    edge_cuts = {i: [] for i in range(n)}
    ext = []
    for (px, py), w, kind in EXT_DOORS:
        best = (1e9, 0, 0)
        for i in range(n):
            (x1, y1), (x2, y2) = P[i], P[(i + 1) % n]
            dx, dy = x2 - x1, y2 - y1
            L2 = dx * dx + dy * dy
            t = max(0, min(1, ((px - x1) * dx + (py - y1) * dy) / L2))
            d = math.hypot(px - (x1 + dx * t), py - (y1 + dy * t))
            if d < best[0]:
                best = (d, i, t)
        d, i, t = best
        (x1, y1), (x2, y2) = P[i], P[(i + 1) % n]
        L = math.hypot(x2 - x1, y2 - y1)
        tx, ty = (x2 - x1) / L, (y2 - y1) / L
        nx, ny = ty, -tx
        if inside(P, x1 + (x2 - x1) * t + nx * 0.5, y1 + (y2 - y1) * t + ny * 0.5):
            nx, ny = -nx, -ny
        s = t * L
        if s - w / 2 < 0 or s + w / 2 > L:
            sys.exit(f"внешняя дверь {kind}: ребро {i} слишком короткое ({L:.2f} м) для двери {w} м у точки {px, py}")
        edge_cuts[i].append((s - w / 2, s + w / 2))
        ext.append({"x": round(x1 + tx * s, 3), "y": round(y1 + ty * s, 3), "w": w, "kind": kind,
                    "tx": round(tx, 4), "ty": round(ty, 4), "nx": round(nx, 4), "ny": round(ny, 4)})
    outer = []
    for i in range(n):
        (x1, y1), (x2, y2) = P[i], P[(i + 1) % n]
        L = math.hypot(x2 - x1, y2 - y1)
        iv = [[0, L]]
        for a, b in sorted(edge_cuts[i]):
            iv = cut(iv, a, b)
        for a, b in iv:
            if b - a < 0.05:
                continue
            f, g = a / L, b / L
            outer.append([round(x1 + (x2 - x1) * f, 3), round(y1 + (y2 - y1) * f, 3),
                          round(x1 + (x2 - x1) * g, 3), round(y1 + (y2 - y1) * g, 3)])
    return inner, outer, doors, ext


def r3(v):
    return round(v + 1e-9, 3)


# ---------- ассеты мебели ----------
def sc_shape(sh):
    out = {}
    for k, v in sh.items():
        if k in ("circle", "rect", "line", "poly"):
            out[k] = [r3(x * K) for x in v]
        elif k == "pole":
            out[k] = [r3(v[0] * K), r3(v[1] * K), v[2], v[3]]
        elif k in ("lw", "r"):
            out[k] = r3(v * K)
        else:
            out[k] = v
    return out


def asset(name, icon, colors, draw, box=None, circle=None, light=None, glow=False, shadow=True, hp=None, breakable=False):
    a = {"name": name, "category": "Интерьер", "icon": icon, "colors": colors}
    if shadow:
        a["shadow"] = True
    if box:
        a["collider"] = {"shape": "box", "size_m": [r3(box[0] * K), r3(box[1] * K)]}
    if circle:
        a["collider"] = {"shape": "circle", "r_m": r3(circle * K)}
    if light:
        a["light"] = light
    a["draw"] = [sc_shape(s) for s in draw]
    return a


def sh(kind, vals, fill=None, stroke=None, lw=None, h=None, r=None, glow=False):
    d = {kind: vals}
    if fill:
        d["fill"] = fill
    if stroke:
        d["stroke"] = stroke
    if lw:
        d["lw"] = lw
    if h:
        d["h_m"] = h
    if r:
        d["r"] = r
    if glow:
        d["glow"] = True
    return d


def chairs_ring(cx, cy, rad, n, col, size=0.5, h=0.3):
    out = []
    for i in range(n):
        a = 2 * math.pi * i / n
        out.append(sh("circle", [cx + math.cos(a) * rad, cy + math.sin(a) * rad, size / 2], fill=col, h=h))
    return out


def chairs_row(xs, y, col, w=0.5, d=0.5, h=0.3):
    return [sh("rect", [x, y, w, d], fill=col, r=0.08, h=h) for x in xs]


def make_assets():
    A = {}
    A["furn_sofa"] = asset("Диван (2,4 м)", "🛋️", {"fabric": "#7a2e2e", "back": "#5e2020", "cush": "#8c3a3a"}, [
        sh("rect", [0, 0, 2.4, 1.0], "$fabric", r=0.1), sh("rect", [0, 0.38, 2.4, 0.26], "$back", r=0.08, h=0.55),
        sh("rect", [-1.1, 0, 0.22, 1.0], "$back", r=0.08, h=0.35), sh("rect", [1.1, 0, 0.22, 1.0], "$back", r=0.08, h=0.35),
        sh("rect", [-0.5, -0.1, 0.95, 0.58], "$cush", r=0.06, h=0.3), sh("rect", [0.5, -0.1, 0.95, 0.58], "$cush", r=0.06, h=0.3)],
        box=(2.4, 1.0))
    A["furn_armchair"] = asset("Кресло", "💺", {"fabric": "#4a3a2a", "back": "#382b1f", "cush": "#5e4a36"}, [
        sh("rect", [0, 0, 0.95, 0.95], "$fabric", r=0.12), sh("rect", [0, 0.34, 0.95, 0.24], "$back", r=0.08, h=0.55),
        sh("rect", [-0.4, 0, 0.16, 0.95], "$back", r=0.06, h=0.35), sh("rect", [0.4, 0, 0.16, 0.95], "$back", r=0.06, h=0.35),
        sh("rect", [0, -0.1, 0.6, 0.55], "$cush", r=0.06, h=0.3)], box=(0.95, 0.95))
    A["furn_coffee_table"] = asset("Журнальный столик", "☕", {"top": "#c9d6dc", "edge": "#b59a52", "base": "#2e2a26"}, [
        sh("rect", [0, 0, 1.3, 0.7], "$base", r=0.05), sh("rect", [0, 0, 1.25, 0.65], "$top", r=0.05, h=0.42),
        sh("rect", [0, 0, 1.25, 0.65], stroke="$edge", lw=0.04, r=0.05, h=0.43), sh("rect", [0.2, 0.05, 0.3, 0.2], "#8e2b2b", h=0.45)], box=(1.3, 0.7))
    A["furn_table_long"] = asset("Обеденный стол (7 м, 12 мест)", "🍽️", {"wood": "#5a3820", "wood2": "#6d4529", "cloth": "#eae4d6", "chair": "#3a2515", "plate": "#f3f0e8"}, [
        *chairs_row([-2.6 + i * 1.0 for i in range(6)], -1.15, "$chair"), *chairs_row([-2.6 + i * 1.0 for i in range(6)], 1.15, "$chair"),
        sh("circle", [-3.9, 0, 0.3], "$chair", h=0.3), sh("circle", [3.9, 0, 0.3], "$chair", h=0.3),
        sh("rect", [0, 0, 7, 1.6], "$wood", r=0.1), sh("rect", [0, 0, 6.9, 1.5], "$wood2", r=0.08, h=0.8),
        sh("rect", [0, 0, 6.2, 0.45], "$cloth", h=0.82),
        *[sh("circle", [x, y, 0.2], "$plate", h=0.84) for x in [-2.8 + i * 1.12 for i in range(6)] for y in (-0.55, 0.55)]], box=(7, 1.6))
    A["furn_table_conf"] = asset("Стол совета (9 м)", "🏛️", {"wood": "#2f1d12", "inlay": "#4a2d1a", "chair": "#16110d", "gold": "#b59a52", "paper": "#f1ecde"}, [
        *chairs_row([-3.6 + i * 1.2 for i in range(7)], -1.55, "$chair", 0.7, 0.6, 0.45), *chairs_row([-3.6 + i * 1.2 for i in range(7)], 1.55, "$chair", 0.7, 0.6, 0.45),
        sh("rect", [-4.9, 0, 0.7, 0.7], "$chair", r=0.1, h=0.5), sh("rect", [4.9, 0, 0.7, 0.7], "$chair", r=0.1, h=0.5),
        sh("rect", [0, 0, 9, 2.4], "$wood", r=0.25), sh("rect", [0, 0, 8.8, 2.2], "$inlay", r=0.2, h=0.8),
        sh("rect", [0, 0, 8.8, 2.2], stroke="$gold", lw=0.05, r=0.2, h=0.82),
        *[sh("rect", [x, y, 0.5, 0.35], "$paper", h=0.84) for x in [-3.6 + i * 1.2 for i in range(7)] for y in (-0.7, 0.7)]], box=(9, 2.4))
    A["furn_bed"] = asset("Кровать двуспальная", "🛏️", {"frame": "#4a2d1a", "sheet": "#d9d2c2", "cover": "#6a1f2b", "pillow": "#f2eee4"}, [
        sh("rect", [0, 0, 2.3, 2.4], "$frame", r=0.08), sh("rect", [0, -1.1, 2.3, 0.22], "$frame", r=0.05, h=1.1),
        sh("rect", [0, 0.05, 2.1, 2.2], "$sheet", r=0.08, h=0.5), sh("rect", [0, 0.65, 2.1, 1.5], "$cover", r=0.06, h=0.6),
        sh("rect", [-0.5, -0.8, 0.8, 0.45], "$pillow", r=0.1, h=0.65), sh("rect", [0.5, -0.8, 0.8, 0.45], "$pillow", r=0.1, h=0.65),
        sh("line", [-1.0, 0.65, 1.0, 0.65], stroke="#c9a227", lw=0.05, h=0.62)], box=(2.3, 2.4))
    A["furn_nightstand"] = asset("Тумбочка", "🕯️", {"wood": "#d2bf9b", "lamp": "#f3d98a", "shade": "#fff2c8"}, [
        sh("rect", [0, 0, 0.55, 0.5], "$wood", r=0.04), sh("circle", [0, 0, 0.16], "$shade", h=0.7), sh("circle", [0, 0, 0.08], "$lamp", h=0.72)], box=(0.55, 0.5))
    A["furn_wardrobe"] = asset("Шкаф-купе", "🚪", {"wood": "#b9a583", "door": "#d7c6a4", "knob": "#4a3a1a"}, [
        sh("rect", [0, 0, 2.2, 0.7], "$wood", r=0.04), sh("rect", [0, 0, 2.15, 0.62], "$door", r=0.03, h=1.5),
        sh("line", [0, -0.3, 0, 0.3], stroke="$wood", lw=0.05, h=1.52), sh("circle", [-0.15, -0.28, 0.05], "$knob", h=1.55), sh("circle", [0.15, -0.28, 0.05], "$knob", h=1.55)], box=(2.2, 0.7))
    A["furn_desk_boss"] = asset("Стол босса", "💼", {"wood": "#2f1d12", "leather": "#1f3a2a", "gold": "#b59a52", "chair": "#16110d", "paper": "#efe9d9", "lamp": "#f6e3a0"}, [
        sh("rect", [0, 1.3, 0.9, 0.9], "$chair", r=0.2, h=0.5), sh("rect", [0, 1.65, 0.95, 0.3], "$chair", r=0.1, h=1.0),
        sh("rect", [0, 0, 2.8, 1.3], "$wood", r=0.08), sh("rect", [0, 0, 2.7, 1.2], "$wood", r=0.06, h=0.8),
        sh("rect", [0, 0.05, 1.7, 0.8], "$leather", r=0.04, h=0.82), sh("rect", [0, 0.05, 1.7, 0.8], stroke="$gold", lw=0.04, r=0.04, h=0.83),
        sh("rect", [-0.4, 0.1, 0.5, 0.35], "$paper", h=0.85), sh("circle", [1.05, 0.15, 0.17], "$lamp", h=1.1), sh("circle", [1.05, 0.15, 0.08], "#fff3c4", h=1.12, glow=False),
        sh("rect", [0.5, 0.12, 0.28, 0.2], "#141414", h=0.86)], box=(2.8, 1.3))
    A["furn_desk_small"] = asset("Стол (охрана / приёмная)", "🖥️", {"top": "#8a6a45", "leg": "#3a2a1a", "chair": "#262626", "screen": "#1c2a33", "glow": "#7fd0ff"}, [
        sh("rect", [0, 1.0, 0.6, 0.6], "$chair", r=0.15, h=0.45),
        sh("rect", [0, 0, 1.8, 0.85], "$leg", r=0.04), sh("rect", [0, 0, 1.76, 0.8], "$top", r=0.03, h=0.8),
        sh("rect", [-0.45, -0.1, 0.55, 0.35], "$screen", r=0.03, h=1.05), sh("rect", [-0.45, -0.1, 0.45, 0.25], "$glow", r=0.02, h=1.07),
        sh("rect", [0.45, -0.1, 0.55, 0.35], "$screen", r=0.03, h=1.05), sh("rect", [0.45, -0.1, 0.45, 0.25], "$glow", r=0.02, h=1.07)], box=(1.8, 0.85))
    A["furn_bookcase"] = asset("Книжный шкаф (3 м)", "📚", {"wood": "#3a2515", "b1": "#8e2b2b", "b2": "#2b4a7a", "b3": "#c9a227", "b4": "#2f5a3e", "b5": "#6a4a8a"}, [
        sh("rect", [0, 0, 3.0, 0.55], "$wood", r=0.03), sh("rect", [0, 0, 2.9, 0.4], "#241609", h=1.9),
        *[sh("rect", [-1.35 + i * 0.3, -0.05 + (0.1 if i % 2 else -0.04), 0.24, 0.26], f"$b{i % 5 + 1}", h=1.95) for i in range(10)],
        sh("rect", [0, 0, 3.0, 0.55], stroke="$wood", lw=0.06, h=1.97)], box=(3.0, 0.55))
    A["furn_pool_table"] = asset("Бильярдный стол", "🎱", {"rail": "#3a2515", "felt": "#1f6b3a", "felt2": "#1a5c32", "pocket": "#0d0d0d", "b1": "#f3f0e8", "b2": "#d94a3a", "b3": "#f0c040", "b4": "#222222"}, [
        sh("rect", [0, 0, 3.1, 1.75], "$rail", r=0.12), sh("rect", [0, 0, 2.7, 1.35], "$felt", r=0.03, h=0.85),
        sh("rect", [0.2, 0, 1.9, 1.2], "$felt2", h=0.86),
        *[sh("circle", [x, y, 0.1], "$pocket", h=0.87) for x in (-1.3, 0, 1.3) for y in (-0.65, 0.65)],
        sh("circle", [-0.8, 0.1, 0.055], "$b1", h=0.9), sh("circle", [0.6, -0.1, 0.055], "$b2", h=0.9), sh("circle", [0.7, 0.05, 0.055], "$b3", h=0.9),
        sh("circle", [0.8, -0.05, 0.055], "$b4", h=0.9), sh("circle", [0.75, 0.2, 0.055], "$b2", h=0.9), sh("line", [-1.7, -0.9, -1.0, -0.2], stroke="#c9a227", lw=0.05, h=0.95)],
        box=(3.1, 1.75))
    A["furn_bar"] = asset("Барная стойка с табуретами", "🍸", {"wood": "#2f1d12", "top": "#5a3820", "gold": "#b59a52", "stool": "#7a2e2e", "b1": "#6fa96f", "b2": "#d9a441", "b3": "#9ac0d6", "shelf": "#241609"}, [
        *[sh("circle", [-2.0 + i * 1.0, -1.0, 0.25], "$stool", h=0.55) for i in range(5)],
        sh("rect", [0, 0, 5.2, 0.9], "$wood", r=0.06), sh("rect", [0, 0, 5.2, 0.9], "$top", r=0.06, h=1.0), sh("rect", [0, 0.4, 5.2, 0.15], "$gold", h=1.02),
        sh("rect", [0, 1.2, 5.2, 0.5], "$shelf", r=0.03, h=1.5),
        *[sh("circle", [-2.3 + i * 0.5, 1.2, 0.09], f"$b{i % 3 + 1}", h=1.58) for i in range(10)]], box=(5.2, 2.0))
    A["furn_poker_table"] = asset("Покерный стол (6 мест)", "♠️", {"rail": "#2f1d12", "felt": "#1d5a3a", "chip1": "#d94a3a", "chip2": "#f0c040", "chip3": "#2b4a7a", "chair": "#3a2a2a", "card": "#f3f0e8"}, [
        *chairs_ring(0, 0, 1.95, 6, "$chair", 0.6, 0.45), sh("circle", [0, 0, 1.55], "$rail", h=0.8), sh("circle", [0, 0, 1.38], "$felt", h=0.82),
        sh("circle", [0, 0, 0.55], stroke="#17432a", lw=0.04, h=0.83),
        *[sh("circle", [math.cos(a) * 0.95, math.sin(a) * 0.95, 0.1], f"$chip{i % 3 + 1}", h=0.86) for i, a in enumerate([2 * math.pi * k / 6 + 0.5 for k in range(6)])],
        sh("rect", [0, 0, 0.22, 0.32], "$card", h=0.86), sh("rect", [0.25, 0, 0.22, 0.32], "$card", h=0.86)], circle=1.6)
    A["furn_roulette"] = asset("Рулетка", "🎰", {"rail": "#2f1d12", "felt": "#1d5a3a", "red": "#b52b2b", "blk": "#16161a", "gold": "#c9a227", "chair": "#3a2a2a"}, [
        sh("rect", [0, 0, 3.6, 1.5], "$rail", r=0.1), sh("rect", [0, 0, 3.4, 1.3], "$felt", h=0.8),
        *[sh("rect", [0.35 + i * 0.3, -0.25 + j * 0.3, 0.26, 0.26], "$red" if (i + j) % 2 else "$blk", h=0.82) for i in range(6) for j in range(3)],
        sh("circle", [-1.2, 0, 0.58], "$gold", h=0.86), sh("circle", [-1.2, 0, 0.48], "$blk", h=0.87), sh("circle", [-1.2, 0, 0.3], "$red", h=0.88), sh("circle", [-1.2, 0, 0.07], "$gold", h=0.92)],
        box=(3.6, 1.5))
    A["furn_slot"] = asset("Игровой автомат", "🎰", {"body": "#8e1f2b", "gold": "#d4af37", "screen": "#1a1f2e", "glow": "#ffd23a"}, [
        sh("rect", [0, 0, 0.9, 0.8], "$body", r=0.06), sh("rect", [0, 0.1, 0.8, 0.5], "$screen", r=0.03, h=1.5), sh("rect", [0, 0.1, 0.7, 0.35], "$glow", r=0.02, h=1.52),
        sh("rect", [0, -0.3, 0.8, 0.14], "$gold", r=0.02, h=1.45)], box=(0.9, 0.8),
        light={"at_m": [0, -0.9], "radius_m": 3.2, "color": "#ffcf6a", "intensity": 0.35, "on_from": 0, "on_to": 24})
    A["furn_counter"] = asset("Кухонная тумба (3 м)", "🍳", {"body": "#cfc8b8", "top": "#4a4f55", "edge": "#9aa0a8"}, [
        sh("rect", [0, 0, 3.0, 0.65], "$body", r=0.03), sh("rect", [0, 0, 3.0, 0.65], "$top", r=0.02, h=0.9), sh("line", [-1.45, -0.3, 1.45, -0.3], stroke="$edge", lw=0.04, h=0.92)], box=(3.0, 0.65))
    A["furn_stove"] = asset("Плита", "🔥", {"body": "#b9bec4", "top": "#2b2f33", "ring": "#4a4f55", "knob": "#d94a3a"}, [
        sh("rect", [0, 0, 1.0, 0.7], "$body", r=0.03), sh("rect", [0, 0, 0.96, 0.66], "$top", h=0.92),
        *[sh("circle", [x, y, 0.16], stroke="$ring", lw=0.05, h=0.94) for x in (-0.24, 0.24) for y in (-0.15, 0.15)],
        *[sh("circle", [-0.35 + i * 0.23, -0.34, 0.04], "$knob", h=0.95) for i in range(4)]], box=(1.0, 0.7))
    A["furn_fridge"] = asset("Холодильник", "🧊", {"body": "#e6eaec", "edge": "#9aa0a8", "handle": "#7d8a94"}, [
        sh("rect", [0, 0, 1.0, 0.8], "$body", r=0.05), sh("rect", [0, 0, 0.95, 0.75], "$body", r=0.04, h=1.9), sh("line", [-0.48, 0, 0.48, 0], stroke="$edge", lw=0.04, h=1.92),
        sh("line", [-0.4, -0.2, -0.4, 0.1], stroke="$handle", lw=0.05, h=1.95)], box=(1.0, 0.8))
    A["furn_island"] = asset("Кухонный остров", "🍴", {"body": "#cfc8b8", "top": "#d8d2c4", "sink": "#9aa0a8", "pot": "#4a4f55", "veg": "#d94a3a"}, [
        sh("rect", [0, 0, 3.2, 1.3], "$body", r=0.05), sh("rect", [0, 0, 3.2, 1.3], "$top", r=0.05, h=0.92),
        sh("rect", [-0.8, 0, 0.8, 0.55], "$sink", r=0.06, h=0.93), sh("circle", [0.6, 0, 0.24], "$pot", h=1.05), sh("circle", [1.1, 0.2, 0.1], "$veg", h=0.96)], box=(3.2, 1.3))
    A["furn_safe"] = asset("Сейф", "🔐", {"body": "#3c434a", "door": "#4a525a", "dial": "#c9a227", "edge": "#2a2f34"}, [
        sh("rect", [0, 0, 1.3, 1.0], "$edge", r=0.04), sh("rect", [0, 0, 1.25, 0.95], "$body", r=0.04, h=1.8), sh("rect", [0, 0, 1.0, 0.7], "$door", r=0.03, h=1.82),
        sh("circle", [0, -0.1, 0.22], "$dial", h=1.85), sh("circle", [0, -0.1, 0.12], "$edge", h=1.86)], box=(1.3, 1.0))
    A["furn_money_pile"] = asset("Деньги пачками", "💵", {"pallet": "#7a5a35", "m1": "#5a8f4a", "m2": "#6aa356", "band": "#e6d9a8"}, [
        sh("rect", [0, 0, 1.5, 1.1], "$pallet", r=0.03), *[sh("rect", [-0.45 + i * 0.45, -0.25 + j * 0.45, 0.4, 0.4], "$m1" if (i + j) % 2 else "$m2", h=0.4 + 0.05 * ((i + j) % 3)) for i in range(3) for j in range(2)],
        *[sh("rect", [-0.45 + i * 0.45, -0.25 + j * 0.45, 0.4, 0.07], "$band", h=0.5 + 0.05 * ((i + j) % 3)) for i in range(3) for j in range(2)]], box=(1.5, 1.1))
    A["furn_crate"] = asset("Ящик (оружие / товар)", "📦", {"wood": "#7a5a35", "slat": "#5e4428", "stamp": "#b52b2b"}, [
        sh("rect", [0, 0, 1.1, 0.85], "$slat", r=0.03), sh("rect", [0, 0, 1.0, 0.75], "$wood", h=0.7), sh("line", [-0.5, 0, 0.5, 0], stroke="$slat", lw=0.05, h=0.72),
        sh("rect", [0.1, 0.05, 0.3, 0.2], "$stamp", h=0.73)], box=(1.1, 0.85))
    A["furn_gun_rack"] = asset("Оружейная стойка", "🔫", {"wood": "#3a2515", "steel": "#2a2f34", "stock": "#6d4529"}, [
        sh("rect", [0, 0, 2.2, 0.5], "$wood", r=0.03), *[sh("line", [-0.9 + i * 0.36, -0.15, -0.9 + i * 0.36, 0.15], stroke="$steel", lw=0.07, h=1.5) for i in range(6)],
        *[sh("line", [-0.9 + i * 0.36, 0.15, -0.9 + i * 0.36, 0.22], stroke="$stock", lw=0.09, h=1.5) for i in range(6)]], box=(2.2, 0.5))
    A["furn_piano"] = asset("Рояль", "🎹", {"body": "#111114", "key": "#f3f0e8", "keyb": "#111114", "lid": "#1c1c22", "stool": "#3a2a2a"}, [
        sh("circle", [0, 1.4, 0.3], "$stool", h=0.45),
        sh("poly", [-0.75, -0.9, 0.75, -0.9, 0.75, 0.6, 0.5, 1.0, 0.15, 1.15, -0.35, 1.1, -0.75, 0.6], "$body", h=0.9),
        sh("poly", [-0.65, -0.8, 0.65, -0.8, 0.65, 0.55, 0.42, 0.9, 0.1, 1.0, -0.3, 0.95, -0.65, 0.55], "$lid", h=1.1),
        sh("rect", [0, -0.78, 1.3, 0.2], "$key", h=0.92), *[sh("rect", [-0.5 + i * 0.26, -0.82, 0.07, 0.11], "$keyb", h=0.94) for i in range(6)]], box=(1.6, 2.3))
    A["furn_stairs_grand"] = asset("Парадная лестница", "🪜", {"tread": "#d8cdb8", "edge": "#9c8f78", "rail": "#3a2515", "carpet": "#8e1f2b"}, [
        sh("rect", [0, 0, 6.0, 3.4], "$edge", r=0.05), *[sh("rect", [0, 1.45 - i * 0.37, 6.0, 0.34], "$tread", h=0.1 + i * 0.12) for i in range(9)],
        *[sh("rect", [0, 1.45 - i * 0.37, 1.8, 0.34], "$carpet", h=0.12 + i * 0.12) for i in range(9)],
        sh("rect", [-2.85, 0, 0.18, 3.4], "$rail", h=1.1), sh("rect", [2.85, 0, 0.18, 3.4], "$rail", h=1.1)], box=(6.0, 3.4))
    A["furn_plant"] = asset("Растение в кадке", "🪴", {"pot": "#8a5a33", "leaf": "#2f6b34", "leaf2": "#3f8a45"}, [
        sh("circle", [0, 0, 0.32], "$pot"), sh("circle", [0, 0, 0.58], "$leaf", h=0.9), sh("circle", [-0.15, -0.12, 0.34], "$leaf2", h=1.0)], circle=0.3)
    A["furn_plant_big"] = asset("Большая пальма в кадке", "🌴", {"pot": "#d8cdb8", "leaf": "#2a6330", "leaf2": "#3f8a45"}, [
        sh("circle", [0, 0, 0.5], "$pot"), sh("circle", [0, 0, 1.1], "$leaf", h=1.6), sh("circle", [-0.3, -0.2, 0.7], "$leaf2", h=1.8),
        *[sh("line", [0, 0, math.cos(a) * 1.0, math.sin(a) * 1.0], stroke="#1f4d26", lw=0.1, h=1.7) for a in [i * math.pi / 3 for i in range(6)]]], circle=0.45)
    A["furn_column"] = asset("Мраморная колонна", "🏛️", {"marble": "#efe9dc", "edge": "#b8b0a0"}, [
        sh("circle", [0, 0, 0.5], "$edge"), sh("circle", [0, 0, 0.42], "$marble", h=2.5), sh("circle", [0, 0, 0.3], stroke="$edge", lw=0.04, h=2.52)], circle=0.45)
    A["furn_statue"] = asset("Статуя на постаменте", "🗿", {"base": "#a9a49a", "stone": "#efe9dc", "edge": "#7d786e"}, [
        sh("rect", [0, 0, 1.0, 1.0], "$base", r=0.04), sh("rect", [0, 0, 0.9, 0.9], "$edge", h=0.9), sh("circle", [0, 0, 0.3], "$stone", h=1.9), sh("circle", [0, -0.25, 0.14], "$stone", h=2.2)], box=(1.0, 1.0))
    A["furn_fireplace"] = asset("Камин", "🔥", {"stone": "#8a8478", "inner": "#1a1210", "fire": "#ff8a30", "fire2": "#ffd070"}, [
        sh("rect", [0, 0, 2.6, 0.9], "$stone", r=0.04), sh("rect", [0, -0.05, 1.5, 0.55], "$inner", h=0.6), sh("circle", [-0.2, -0.05, 0.22], "$fire", h=0.62, glow=True), sh("circle", [0.2, -0.05, 0.2], "$fire2", h=0.63, glow=True)],
        box=(2.6, 0.9), light={"at_m": [0, -1.2], "radius_m": 4.5, "color": "#ff9a50", "intensity": 0.55, "on_from": 0, "on_to": 24, "flicker": 0.3})
    A["furn_chandelier"] = asset("Люстра", "🪔", {"gold": "#c9a227", "bulb": "#fff2c8"}, [
        sh("circle", [0, 0, 0.9], stroke="$gold", lw=0.07, h=3.0), sh("circle", [0, 0, 0.45], stroke="$gold", lw=0.06, h=3.0),
        *[sh("circle", [math.cos(a) * 0.9, math.sin(a) * 0.9, 0.11], "$bulb", h=3.0, glow=True) for a in [i * math.pi / 3 for i in range(6)]],
        sh("circle", [0, 0, 0.14], "$bulb", h=3.0, glow=True)], shadow=False,
        light={"at_m": [0, 0], "radius_m": 9.0, "color": "#ffe2b0", "intensity": 0.5, "on_from": 17, "on_to": 7})
    A["furn_floor_lamp"] = asset("Торшер", "💡", {"pole": "#3a2a1a", "shade": "#f3e2b4"}, [
        sh("circle", [0, 0, 0.22], "$pole"), sh("circle", [0, 0, 0.36], "$shade", h=1.7, glow=False)], circle=0.2,
        light={"at_m": [0, 0], "radius_m": 5.0, "color": "#ffd9a0", "intensity": 0.5, "on_from": 17, "on_to": 7})
    A["furn_globe_stand"] = asset("Глобус на подставке", "🌍", {"wood": "#4a2d1a", "sea": "#2b4a7a", "land": "#6aa356", "ring": "#c9a227"}, [
        sh("circle", [0, 0, 0.5], "$wood", h=0.1), sh("circle", [0, 0, 0.42], "$sea", h=1.1), sh("circle", [-0.1, -0.1, 0.2], "$land", h=1.12), sh("circle", [0, 0, 0.46], stroke="$ring", lw=0.04, h=1.12)], circle=0.4)
    A["furn_wine_rack"] = asset("Винный стеллаж", "🍷", {"wood": "#3a2515", "bottle": "#2f5a3e", "bottle2": "#6a1f2b"}, [
        sh("rect", [0, 0, 2.8, 0.55], "$wood", r=0.03), *[sh("circle", [-1.2 + i * 0.3, 0, 0.1], "$bottle" if i % 2 else "$bottle2", h=1.5) for i in range(9)]], box=(2.8, 0.55))
    A["furn_sideboard"] = asset("Буфет с посудой", "🏺", {"wood": "#4a2d1a", "top": "#6d4529", "plate": "#f3f0e8", "gold": "#c9a227"}, [
        sh("rect", [0, 0, 3.4, 0.6], "$wood", r=0.04), sh("rect", [0, 0, 3.4, 0.6], "$top", r=0.04, h=0.95),
        *[sh("circle", [-1.2 + i * 0.6, 0, 0.17], "$plate" if i % 2 else "$gold", h=1.0) for i in range(5)]], box=(3.4, 0.6))
    A["furn_runner"] = asset("Ковровая дорожка (2×12 м)", "🟥", {"red": "#8e1f2b", "gold": "#c9a227", "dark": "#6a1520"}, [
        sh("rect", [0, 0, 2.2, 12.2], "$gold"), sh("rect", [0, 0, 1.9, 11.9], "$red"), sh("rect", [0, 0, 1.2, 11.9], "$dark"),
        *[sh("rect", [0, -5.6 + i * 1.6, 1.5, 0.2], "$gold") for i in range(8)]])
    for nm, w, d, nmr, col in (("s", 3.0, 2.0, "Ковёр малый", "#7a2e2e"), ("m", 5.0, 3.5, "Ковёр средний", "#2b4a7a"), ("l", 9.0, 5.6, "Ковёр большой", "#6a1f2b")):
        A[f"furn_rug_{nm}"] = asset(nmr, "🟫", {"main": col, "border": "#c9a227", "inner": "#e6d9a8"}, [
            sh("rect", [0, 0, w, d], "$border", r=0.1), sh("rect", [0, 0, w - 0.2, d - 0.2], "$main", r=0.08), sh("rect", [0, 0, w - 0.7, d - 0.7], stroke="$inner", lw=0.05, r=0.06),
            sh("circle", [0, 0, min(w, d) * 0.22], stroke="$inner", lw=0.05)], shadow=False)
    A["furn_rug_round"] = asset("Ковёр круглый", "🟣", {"main": "#3c1f4f", "border": "#d4af37", "inner": "#e6d9a8"}, [
        sh("circle", [0, 0, 3.0], "$border"), sh("circle", [0, 0, 2.85], "$main"), sh("circle", [0, 0, 2.2], stroke="$inner", lw=0.05), sh("circle", [0, 0, 1.4], stroke="$inner", lw=0.05)], shadow=False)
    return A


def assets_text(A):
    lines = []
    for k, a in A.items():
        lines.append(f'    "{k}": {{')
        lines.append(f'      "name": {json.dumps(a["name"], ensure_ascii=False)},')
        lines.append(f'      "category": {json.dumps(a["category"], ensure_ascii=False)},')
        lines.append(f'      "icon": {json.dumps(a["icon"], ensure_ascii=False)},')
        lines.append(f'      "colors": {json.dumps(a["colors"], ensure_ascii=False)},')
        if a.get("shadow"):
            lines.append('      "shadow": true,')
        if "collider" in a:
            lines.append(f'      "collider": {json.dumps(a["collider"])},')
        if "light" in a:
            lines.append(f'      "light": {json.dumps(a["light"])},')
        lines.append('      "draw": [')
        for i, s in enumerate(a["draw"]):
            lines.append("        " + json.dumps(s, ensure_ascii=False) + ("," if i < len(a["draw"]) - 1 else ""))
        lines.append("      ]")
        lines.append("    },")
    lines[-1] = lines[-1].rstrip(",")
    return "\n".join(lines)


def write_assets():
    path = ROOT / "data" / "objects.json"
    raw = path.read_bytes().decode("utf-8")
    crlf = "\r\n" in raw
    txt = raw.replace("\r\n", "\n")
    # старые furn_ — отрезать от первого до конца раздела objects
    m = re.search(r'\n    "furn_sofa": \{', txt)
    tail = '\n  },\n  "stores": {'
    if m:
        end = txt.index(tail, m.start())
        txt = txt[:m.start()] + txt[end:]
        txt = txt.replace("\n    }," + tail, "\n    }" + tail, 1)     # у последнего прежнего ассета запятая лишняя
    marker = "\n    }" + tail
    if marker not in txt:
        sys.exit("objects.json: не нашёл конец раздела objects (перед «stores»)")
    new = assets_text(make_assets())
    txt = txt.replace(marker, "\n    }," + "\n" + new + tail, 1)
    json.loads(txt)                                           # проверка: файл остался корректным
    if crlf:
        txt = txt.replace("\n", "\r\n")
    path.write_bytes(txt.encode("utf-8"))
    print(f"data/objects.json: ассетов furn_* — {len(make_assets())}")


# ---------- карта ----------
def road(rid, name, preset, width, lanes, pts, sidewalk=3):
    return {"id": rid, "name": name, "preset": preset, "width": width, "lanes": lanes, "sidewalk": sidewalk, "direction": "two-way",
            "surface": "asphalt", "corner": "fillet", "radius": 12, "points": [{"x": x, "y": y, "r": 0} for x, y in pts], "props": {}}


def road_ring(rid, name, a, b):
    r = road(rid, name, "street", 8, 2, [a, b])
    r["points"][0]["r"] = r["points"][1]["r"] = 12
    return r


def fence_objects(x0, y0, x1, y1, gate=None, step=2.0, asset="fence_grille"):
    """Секции забора по прямоугольнику; gate=(x, ширина) — проём в южной стороне."""
    out = []

    def side(ax, ay, bx, by, rot, skip=None):
        L = math.hypot(bx - ax, by - ay)
        n = int(L // step)
        ux, uy = (bx - ax) / L, (by - ay) / L
        for i in range(n):
            t = (i + 0.5) * step
            px, py = ax + ux * t, ay + uy * t
            if skip and skip[0] <= px <= skip[1]:
                continue
            out.append((px, py, rot))
    side(x0, y0, x1, y0, 0)
    side(x0, y1, x1, y1, 180, skip=(gate[0] - gate[1] / 2, gate[0] + gate[1] / 2) if gate else None)
    side(x1, y0, x1, y1, 90)
    side(x0, y0, x0, y1, 270)
    return out


def build_map(P, w, dp, src_b):
    objs = []
    n = [0]

    def add(asset_id, x, y, rot, props=None):
        n[0] += 1
        objs.append({"id": f"o_m{n[0]}", "asset": asset_id, "x": r3(x), "y": r3(y), "rot": rot, "props": props or {}})

    for a, x, y, rot, pr in FURN:
        add(a, CX + x, CY + y, rot, pr)
    gx = CX + EXT_DOORS[0][0][0]
    fx0, fy0, fx1, fy1 = 34, 28, 206, 176
    for px, py, rot in fence_objects(fx0, fy0, fx1, fy1, gate=(gx, 8)):
        add("fence_grille", px, py, rot)
    for dx in (-4.6, 4.6):
        add("bollard", gx + dx, fy1, 0)
    for y in (136, 150, 164):
        add("street_lamp", gx - 7, y, 90)
        add("street_lamp", gx + 7, y, 270)
    add("flower_bed", gx - 16, 134, 0)
    add("flower_bed", gx + 16, 134, 0)
    add("bench", CX - 22, 133, 0)
    add("bench", CX + 40, 133, 0)
    
    rect = lambda x0, y0, x1, y1: [{"x": x0, "y": y0}, {"x": x1, "y": y0}, {"x": x1, "y": y1}, {"x": x0, "y": y1}]
    doc = {
        "format": "citymap", "version": 2,
        "meta": {"name": "Особняк мафии (Поляны, 57)", "width": MAP_W, "height": MAP_H, "gridSize": 5,
                 "crs": {"units": "m", "axes": "x-right-y-down", "rotation": "deg-cw", "origin": "top-left"}, "underlays": []},
        "propDefs": [],
        "buildingTypes": [{"id": "bt_mansion", "name": "Особняк", "width": 56, "depth": 55, "floors": 2, "floorHeight": 3.2,
                           "color": "#b9a58a", "roof": "flat", "props": {}}],
        "roads": [road_ring("r_poliany", "улица Поляны", (10, 200), (230, 200)), road_ring("r_east", "Восточный проезд", (230, 200), (230, 12)),
                  road_ring("r_north", "Северный проезд", (230, 12), (10, 12)), road_ring("r_west", "Западный проезд", (10, 12), (10, 200)),
                  road("r_drive", "Подъезд к особняку", "lane", 5, 2, [(gx, 200), (gx, 128)], sidewalk=0)],
        "terrain": [{"id": "t_lawn", "kind": "park", "name": "Участок", "points": rect(fx0 + 1, fy0 + 1, fx1 - 1, fy1 - 1), "props": {}}],
        "buildings": [{"id": BID, "typeId": "bt_mansion", "x": CX, "y": CY, "rot": 0,
                       "overrides": {"width": w, "depth": dp, "floors": 2},
                       "props": {"addr_street": "улица Поляны", "addr_housenumber": "57", "service": "mansion", "mansion": MAP_ID, "footprint_fill": 0.81},
                       "footprint": [{"x": x, "y": y} for x, y in [(p[0] / w, p[1] / dp) for p in P]]}],
        "districts": [{"id": "d_mansion", "name": "Особняк", "color": "#8a6a45", "smooth": False,
                       "points": rect(0, 0, MAP_W, MAP_H), "props": {}}],
        "objects": objs,
    }
    return doc


def use(name):
    """Выбрать цель переноса: центр и поворот для tr()/trv()."""
    global CX, CY, ROT
    T = TARGETS[name]
    CX, CY, ROT = T["cx"], T["cy"], T["rot"]


def tr(x, y):
    """Локальные метры (от центра дома, оси дома) → метры карты текущей цели."""
    a = math.radians(ROT)
    c, s = math.cos(a), math.sin(a)
    return CX + x * c - y * s, CY + x * s + y * c


def trv(x, y):
    """Вектор (без переноса) — повернуть."""
    a = math.radians(ROT)
    c, s = math.cos(a), math.sin(a)
    return x * c - y * s, x * s + y * c


def build_data(P, inner, outer, doors, ext, name):
    """Раздел mansion.json › maps › <карта>: комнаты — прямоугольники в осях дома (+ origin и rot для поворота), остальное — уже в метрах карты."""
    seg = lambda s: [r3(v) for v in (*tr(s[0], s[1]), *tr(s[2], s[3]))]
    out_ext = []
    for e in ext:
        x, y = tr(e["x"], e["y"])
        tx, ty = trv(e["tx"], e["ty"])
        nx, ny = trv(e["nx"], e["ny"])
        out_ext.append({**e, "x": r3(x), "y": r3(y), "tx": round(tx, 4), "ty": round(ty, 4), "nx": round(nx, 4), "ny": round(ny, 4)})
    out_doors = []
    for d in doors:
        x, y = tr(d["x"], d["y"])
        out_doors.append({"x": r3(x), "y": r3(y), "o": d["o"], "w": d["w"], "kind": d["kind"]})
    return {
        "building": BID if name == "mansion" else SRC_ID,
        "origin": [r3(CX), r3(CY)], "rot": ROT,
        "rooms": [{"id": rid, "rect": [r3(r[0] + CX), r3(r[1] + CY), r3(r[2] + CX), r3(r[3] + CY)], "floor": fl} for rid, r, fl in ROOMS],
        "inner": [seg(s) for s in inner],
        "outer": [seg(s) for s in outer],
        "doors": out_doors,
        "ext_doors": out_ext,
    }


def dump_compact(D):
    """JSON с короткими строками для массивов чисел (читается и правится глазами)."""
    txt = json.dumps(D, ensure_ascii=False, indent=2)
    txt = re.sub(r"\[\s+(-?[\d.]+),\s+(-?[\d.]+),\s+(-?[\d.]+),\s+(-?[\d.]+)\s+\]", r"[\1, \2, \3, \4]", txt)
    return txt + "\n"


def preview(P, inner, outer, doors, ext, path):
    sc = 12
    ox, oy = 34 * sc, 34 * sc
    X = lambda x: x * sc + ox
    Y = lambda y: y * sc + oy
    s = [f'<svg xmlns="http://www.w3.org/2000/svg" width="{68 * sc}" height="{68 * sc}" style="background:#fff">']
    pts = " ".join(f"{X(x):.1f},{Y(y):.1f}" for x, y in P)
    s.append(f'<polygon points="{pts}" fill="#f4efe4" stroke="#222" stroke-width="2"/>')
    for rid, r, _f in ROOMS:
        s.append(f'<rect x="{X(r[0])}" y="{Y(r[1])}" width="{(r[2] - r[0]) * sc}" height="{(r[3] - r[1]) * sc}" fill="none" stroke="#c33" stroke-dasharray="3 5"/>')
        s.append(f'<text x="{X((r[0] + r[2]) / 2)}" y="{Y((r[1] + r[3]) / 2)}" font-size="14" fill="#a22" text-anchor="middle">{rid}</text>')
    for a in inner:
        s.append(f'<line x1="{X(a[0])}" y1="{Y(a[1])}" x2="{X(a[2])}" y2="{Y(a[3])}" stroke="#333" stroke-width="5"/>')
    for a in outer:
        s.append(f'<line x1="{X(a[0])}" y1="{Y(a[1])}" x2="{X(a[2])}" y2="{Y(a[3])}" stroke="#000" stroke-width="7"/>')
    for d in doors:
        s.append(f'<circle cx="{X(d["x"])}" cy="{Y(d["y"])}" r="6" fill="#2a8"/>')
    for e in ext:
        s.append(f'<circle cx="{X(e["x"])}" cy="{Y(e["y"])}" r="9" fill="#e80"/>')
    for a, x, y, rot, _p in FURN:
        s.append(f'<circle cx="{X(x)}" cy="{Y(y)}" r="3" fill="#06c"/>')
    s.append("</svg>")
    Path(path).write_text("\n".join(s), encoding="utf-8")
    print("схема:", path)


# метки сюжета (локальные метры, ось дома): ключ → точка; mafia.gate — на 5 м наружу от парадной двери
STORY_POINTS = {
    "mafia.hall": (10.0, 17.0),          # холл у парадной лестницы
    "mafia.billiards": (0.5, -2.6),      # у первого бильярдного стола (в двух шагах от зоны его «F»)
    "mafia.don": (19.0, -17.0),          # кабинет дона: куда подойти гостю
    "mafia.don_seat": (19.0, -23.4),     # дон за своим столом
    "mafia.guard_l": (7.2, 15.5),        # охрана в холле у лестницы (смотрит на вход)
    "mafia.guard_r": (12.8, 15.5),
    "mafia.don_bil": (5.0, -1.2),        # дон у бильярдных столов (мафия, миссия 1)
    "mafia.pool_man": (0.5, -6.3),       # человек дона за первым бильярдным столом
    "mafia.sedoy": (20.2, 6.2),          # казино: Седой, Гоша и Лёха Бык у покерного стола
    "mafia.gosha": (22.6, 8.4),
    "mafia.byk": (17.9, 8.6),
    "mafia.casino_door": (16.2, 10.0),   # дверь из холла в казино (откуда входит дон)
    "mafia.don_casino": (22.4, 12.0),    # дон встаёт у покерного стола, когда игрок выиграл
    "mafia.poker": (20.2, 11.3),         # у первого покерного стола в казино (в зоне его «F»)
    "mafia.casino": (20.2, 14.7),        # рулетка, центр казино
}


def story_point_list(ext):
    front = next(e for e in ext if e["kind"] == "front")
    pts = {"mafia.gate": (front["x"] + front["nx"] * 5.0, front["y"] + front["ny"] * 5.0)}
    pts.update(STORY_POINTS)
    return pts


def mansion_objects(ext, prefix):
    """Мебель и метки сюжета как объекты карты текущей цели (поворот дома добавлен к rot мебели)."""
    objs = []
    for i, (a, x, y, rot, pr) in enumerate(FURN, 1):
        wx, wy = tr(x, y)
        objs.append({"id": f"{prefix}{i}", "asset": a, "x": r3(wx), "y": r3(wy), "rot": round((rot + ROT) % 360, 2), "props": pr})
    for i, (key, (x, y)) in enumerate(story_point_list(ext).items(), 1):
        wx, wy = tr(x, y)
        objs.append({"id": f"o_mpt_{i}", "asset": "story_point", "x": r3(wx), "y": r3(wy), "rot": 0, "props": {"story": key}})
    return objs


def dump_butovo(doc, nl):
    return json.dumps(doc, ensure_ascii=False, indent=1).replace("\n", nl)


def read_butovo():
    raw = SRC_MAP.read_bytes().decode("utf-8")
    nl = "\r\n" if "\r\n" in raw else "\n"
    doc = json.loads(raw)
    if dump_butovo(doc, nl).rstrip() != raw.rstrip():
        sys.exit("butovo.citymap.json: формат отличается от json.dumps(indent=1); запись переформатирует файл — остановился")
    return doc, nl, raw.endswith(("\n", "\r\n"))


def write_butovo(doc, nl, trail):
    SRC_MAP.write_bytes((dump_butovo(doc, nl) + (nl if trail else "")).encode("utf-8"))
    subprocess.run([sys.executable, str(ROOT / "tools" / "citymap2js.py"), str(SRC_MAP), str(ROOT / "maps" / "butovo.js")], check=True)


def clean_objects(doc):
    n0 = len(doc["objects"])
    doc["objects"] = [o for o in doc["objects"] if not (o["id"].startswith("o_mansion_") or o["id"].startswith("o_mpt_"))]
    return n0 - len(doc["objects"])


def patch_butovo(ext):
    """Дом b_62280998 основной карты становится особняком; старое здание — в резервную копию (один раз)."""
    doc, nl, trail = read_butovo()
    b = next(x for x in doc["buildings"] if x["id"] == SRC_ID)
    if not BACKUP.exists():
        BACKUP.write_text(json.dumps({"note": "Старое здание «улица Поляны, 57» (b_62280998) до замены особняком мафии. Вернуть: python tools/mansion.py restore",
                                      "building": b}, ensure_ascii=False, indent=1), encoding="utf-8")
        print("резервная копия старого здания:", BACKUP.relative_to(ROOT))
    clean_objects(doc)
    b["props"]["service"] = "mansion"
    b["props"]["mansion"] = "butovo"
    b["overrides"]["floors"] = 2
    new = mansion_objects(ext, "o_mansion_")
    doc["objects"].extend(new)
    write_butovo(doc, nl, trail)
    print(f"butovo.citymap.json: особняк на месте дома {SRC_ID}, объектов добавлено: {len(new)}")


def cmd_restore():
    if not BACKUP.exists():
        sys.exit("нет резервной копии " + str(BACKUP))
    old = json.loads(BACKUP.read_text(encoding="utf-8"))["building"]
    doc, nl, trail = read_butovo()
    i = next(k for k, x in enumerate(doc["buildings"]) if x["id"] == SRC_ID)
    doc["buildings"][i] = old
    print("убрано объектов особняка:", clean_objects(doc))
    write_butovo(doc, nl, trail)
    mj = ROOT / "data" / "mansion.json"
    D = json.loads(mj.read_text(encoding="utf-8"))
    D["maps"].pop("butovo", None)
    mj.write_text(dump_compact(D), encoding="utf-8")
    print("дом «Поляны, 57» возвращён в прежний вид; из data/mansion.json убрана карта butovo")


def cmd_build():
    src_b, w, dp, P = load_footprint()
    P_m = [(x * w, y * dp) for x, y in P]
    inner, outer, doors, ext = build_layout(P_m)
    use("mansion")
    doc = build_map(P_m, w, dp, src_b)
    (ROOT / "citymaps" / f"{MAP_ID}.citymap.json").write_text(json.dumps(doc, ensure_ascii=False, indent=1), encoding="utf-8")
    D = {"$schema": "schemas/mansion.schema.json", "style": STYLE, "maps": {}}
    try:                                   # заведения (tools/restaurant.py) пишут свой раздел venues — не стирать
        old = json.loads((ROOT / "data" / "mansion.json").read_text(encoding="utf-8"))
        if "venues" in old:
            D["venues"] = old["venues"]
    except FileNotFoundError:
        pass
    D["maps"][MAP_ID] = build_data(P_m, inner, outer, doors, ext, "mansion")
    use("butovo")
    D["maps"]["butovo"] = build_data(P_m, inner, outer, doors, ext, "butovo")
    (ROOT / "data" / "mansion.json").write_text(dump_compact(D), encoding="utf-8")
    patch_butovo(ext)
    write_assets()
    subprocess.run([sys.executable, str(ROOT / "tools" / "citymap2js.py"), str(ROOT / "citymaps" / f"{MAP_ID}.citymap.json"), str(ROOT / "maps" / f"{MAP_ID}.js")], check=True)
    mp = ROOT / "maps" / "maps.json"
    raw = mp.read_bytes().decode("utf-8")
    if f'"{MAP_ID}"' not in raw:
        crlf = "\r\n" in raw
        t = raw.replace("\r\n", "\n")
        t = t.replace('{ "id": "ai_test", "icon": "🚦" }', '{ "id": "ai_test", "icon": "🚦" },\n    { "id": "mansion", "icon": "🏛️" }')
        json.loads(t)
        mp.write_bytes((t.replace("\n", "\r\n") if crlf else t).encode("utf-8"))
        print("maps/maps.json: добавлена карта", MAP_ID)
    print(f"стен внутри: {len(inner)}, снаружи: {len(outer)}, дверей: {len(doors)}+{len(ext)}, вещей: {len(FURN)}")


def main(argv):
    if len(argv) < 2 or argv[1] not in ("build", "preview", "assets", "restore"):
        sys.exit(__doc__)
    if argv[1] == "build":
        cmd_build()
    elif argv[1] == "restore":
        cmd_restore()
    elif argv[1] == "assets":
        write_assets()
    else:
        src_b, w, dp, P = load_footprint()
        P_m = [(x * w, y * dp) for x, y in P]
        inner, outer, doors, ext = build_layout(P_m)
        preview(P_m, inner, outer, doors, ext, argv[2] if len(argv) > 2 else "mansion_plan.svg")


if __name__ == "__main__":
    main(sys.argv)
