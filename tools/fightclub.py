"""Бойцовский клуб «Нокдаун» с интерьером: бывший склад на Бартеневской улице, 10 (Южное Бутово, b_507214187, 64×47 м).
Здесь проходят договорные боксёрские поединки: ринг со зрительскими рядами, бар, касса для ставок, раздевалки и зал для тренировок бойцов, кабинет организатора.

Использование:
    python tools/fightclub.py build            # планировка → data/mansion.json › venues, ассеты fc_* → data/objects.json, мебель и метки сюжета → butovo.citymap.json
    python tools/fightclub.py restore          # убрать клуб: интерьер, мебель, метки; здание снова склад
    python tools/fightclub.py preview [файл]   # SVG-схема планировки (комнаты, стены, двери, мебель)
    python tools/fightclub.py assets           # только ассеты fc_* в data/objects.json

Движок интерьера — тот же, что у особняка и ресторана (js/mansion.js; здание — props.service=fightclub, планировка — раздел venues).
Склад повёрнут на карте на 99,57°, поэтому план считается в осях самого здания (начало — центр дома, +x — вдоль длинной стороны, +y — к улице-переулку
с входом, поворот хранится в layout.rot, движок поворачивает комнаты сам). Лицо ассета (у столов — где сидят, у стойки — где стоят гости) смотрит вдоль −y;
поворот 0 — «на север плана», 90 — «на +x», 180 — «на +y», 270 — «на −x». Мебель — обычные объекты карты (`furn_*` особняка и свои `fc_*`), их можно
двигать в редакторе; повторный `build` пересоздаёт всё, что описано здесь (объекты `o_fc_*` и метки `o_fcp_*`). Только стандартная библиотека Python.
"""
import json
import math
import re
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import mansion as MN  # noqa: E402  (повторно используем геометрию и помощники особняка)

for _s in (sys.stdout, sys.stderr):
    _s.reconfigure(encoding="utf-8")

ROOT = MN.ROOT
BID = "b_507214187"
BACKUP = ROOT / "citymaps" / "backup" / "butovo.warehouse10.original.json"
NAME = "Бойцовский клуб «Нокдаун»"


def building():
    d = json.loads(MN.SRC_MAP.read_text(encoding="utf-8"))
    b = next(x for x in d["buildings"] if x["id"] == BID)
    return b, b["overrides"]["width"], b["overrides"]["depth"]


def footprint():
    """Контур в осях дома (прямоугольник склада), центр дома и поворот."""
    b, w, dp = building()
    P = [(-w / 2, -dp / 2), (w / 2, -dp / 2), (w / 2, dp / 2), (-w / 2, dp / 2)]
    return b, P, (b["x"], b["y"]), b["rot"]


# ---------- планировка (оси дома, метры; контур x∈[-32,32], y∈[-23,6…23,6]; края комнат чуть за контуром, чтобы не дублировать наружные стены) ----------
X0, X1, Y0, Y1 = -33.0, 33.0, -24.7, 24.7
ROOMS = [
    ("arena",   [X0, Y0, 12, 8],    "concrete"),        # зал боёв: ринг, трибуны, ряды стульев
    ("bar",     [X0, 8, -9, Y1],    "parquet_dark"),    # бар
    ("foyer",   [-9, 8, 9, Y1],     "stone"),           # вход: охрана, гардероб
    ("cashier", [9, 8, X1, Y1],     "linoleum"),        # касса: приём ставок и выплаты, табло коэффициентов
    ("office",  [12, 0, X1, 8],     "carpet_burgundy"), # кабинет организатора (и сейф с банком ставок)
    ("gym",     [12, -10, X1, 0],   "rubber"),          # зал разминки бойцов
    ("lockers", [12, Y0, X1, -10],  "tile"),            # раздевалки
]
DOORS = [
    ("h", 8, 0.0, 5.0, "open"),        # вход — зал боёв (широкий проход)
    ("h", 8, -21.0, 3.2, "open"),      # бар — зал боёв
    ("v", -9, 17.5, 3.0, "open"),      # бар — вход
    ("v", 9, 17.5, 3.0, "open"),       # вход — касса
    ("h", 8, 24.0, 2.6, "open"),       # касса — кабинет организатора (за кассой)
    ("v", 12, 4.0, 2.4, "open"),       # кабинет — зал боёв
    ("v", 12, -5.0, 3.0, "open"),      # разминка — зал боёв (выход бойцов к рингу)
    ("v", 12, -17.0, 2.6, "open"),     # раздевалки — зал боёв
    ("h", -10, 22.0, 2.4, "open"),     # раздевалки — разминка
]
EXT_DOORS = [
    ((0.0, 23.0), 3.6, "front"),       # парадный: к переулку на +y
    ((22.0, -23.0), 2.2, "service"),   # служебный: бойцы и организатор, со стороны объездной дороги
]

N, E, S, W = 0, 90, 180, 270
FURN = [
    # --- вход
    ("furn_runner", 0.0, 15.5, N, {}), ("furn_desk_small", -5.2, 20.6, N, {}),
    ("furn_wardrobe", -8.15, 12.0, E, {}), ("furn_wardrobe", -8.15, 14.4, E, {}),
    ("fc_bench", 8.3, 11.3, W, {}), ("fc_bench", 8.3, 13.9, W, {}),
    ("furn_plant", 8.2, 22.5, N, {}), ("furn_plant", -8.2, 22.7, N, {}),
    ("fc_lamp", -4.5, 15.5, N, {}), ("fc_lamp", 4.5, 15.5, N, {}), ("fc_lamp", 0.0, 11.0, N, {}),
    # --- бар
    ("fc_bar", -21.0, 21.8, N, {}),
    ("fc_table_high", -29.5, 12.0, N, {}), ("fc_table_high", -26.0, 15.2, N, {}), ("fc_table_high", -14.0, 12.5, N, {}), ("fc_table_high", -13.0, 15.0, N, {}),
    ("furn_sofa", -31.0, 20.0, E, {}), ("furn_coffee_table", -28.9, 20.0, E, {}), ("furn_armchair", -27.4, 20.0, W, {}),
    ("fc_tv", -27.0, 8.5, S, {}), ("fc_tv", -15.0, 8.5, S, {}),
    ("fc_lamp", -26.5, 13.5, N, {}), ("fc_lamp", -15.0, 13.5, N, {}), ("fc_lamp", -21.0, 17.5, N, {}),
    ("furn_plant", -31.2, 9.4, N, {}), ("fc_barrel_fire", -10.2, 23.0, N, {}),
    # --- касса
    ("fc_cashier", 29.0, 16.3, W, {}),
    ("fc_rope", 26.4, 13.6, E, {}), ("fc_rope", 26.4, 18.0, E, {}),
    ("fc_odds_board", 19.0, 22.9, N, {}),
    ("fc_table_high", 14.0, 16.5, N, {}), ("fc_table_high", 15.5, 12.0, N, {}),
    ("fc_bench", 15.0, 8.6, S, {}), ("fc_bench", 18.0, 8.6, S, {}),
    ("fc_lamp", 14.5, 13.5, N, {}), ("fc_lamp", 21.5, 13.5, N, {}), ("fc_lamp", 22.0, 19.5, N, {}),
    ("furn_plant", 10.0, 22.6, N, {}),
    # --- кабинет организатора
    ("furn_desk_boss", 26.0, 4.0, W, {}), ("furn_safe", 29.5, 0.9, S, {}), ("furn_money_pile", 31.0, 4.4, N, {}),
    ("furn_sofa", 18.5, 7.25, N, {}), ("furn_coffee_table", 18.5, 5.5, N, {}), ("furn_armchair", 16.0, 5.5, E, {}), ("furn_armchair", 21.0, 5.5, W, {}),
    ("furn_bookcase", 17.0, 0.5, S, {}), ("furn_bookcase", 20.2, 0.5, S, {}), ("furn_floor_lamp", 13.0, 7.2, N, {}),
    # --- раздевалки
    ("fc_locker_bank", 14.8, -23.0, S, {}), ("fc_locker_bank", 17.9, -23.0, S, {}), ("fc_locker_bank", 26.0, -23.0, S, {}), ("fc_locker_bank", 29.1, -23.0, S, {}),
    ("fc_locker_bank", 31.4, -19.0, W, {}),
    ("fc_bench", 17.5, -17.5, N, {}), ("fc_bench", 17.5, -14.0, N, {}), ("fc_bench", 25.0, -17.5, N, {}), ("fc_bench", 25.0, -14.0, N, {}),
    ("fc_massage", 30.5, -13.0, N, {}), ("fc_massage", 28.2, -13.0, N, {}),
    ("fc_lamp", 16.0, -15.0, N, {}), ("fc_lamp", 26.0, -15.0, N, {}), ("fc_lamp", 21.0, -20.0, N, {}),
    # --- разминка
    ("fc_punching_bag", 14.5, -8.4, N, {}), ("fc_punching_bag", 17.2, -8.4, N, {}), ("fc_punching_bag", 26.5, -8.4, N, {}), ("fc_punching_bag", 29.2, -8.4, N, {}),
    ("fc_mat", 20.5, -4.0, N, {}), ("fc_bench_press", 29.0, -3.0, N, {}), ("fc_weight_rack", 31.4, -6.0, W, {}),
    ("fc_lamp", 16.0, -5.0, N, {}), ("fc_lamp", 25.0, -5.0, N, {}),
    # --- зал боёв: ринг, ряды стульев со всех сторон, трибуны у стен
    ("fc_ring", -10.0, -8.0, N, {}),
    ("fc_seats", -12.0, -13.4, S, {}), ("fc_seats", -8.0, -13.4, S, {}), ("fc_seats", -12.0, -14.6, S, {}), ("fc_seats", -8.0, -14.6, S, {}),
    ("fc_seats", -12.0, -2.6, N, {}), ("fc_seats", -8.0, -2.6, N, {}), ("fc_seats", -12.0, -1.4, N, {}), ("fc_seats", -8.0, -1.4, N, {}),
    ("fc_seats", -15.4, -10.3, E, {}), ("fc_seats", -15.4, -5.7, E, {}), ("fc_seats", -16.6, -10.3, E, {}), ("fc_seats", -16.6, -5.7, E, {}),
    ("fc_seats", -4.6, -10.3, W, {}), ("fc_seats", -4.6, -5.7, W, {}), ("fc_seats", -3.4, -10.3, W, {}), ("fc_seats", -3.4, -5.7, W, {}),
    ("fc_bleachers", -27.0, -21.8, S, {}), ("fc_bleachers", -20.2, -21.8, S, {}), ("fc_bleachers", -13.4, -21.8, S, {}), ("fc_bleachers", -6.6, -21.8, S, {}),
    ("fc_bleachers", -30.2, -14.0, E, {}), ("fc_bleachers", -30.2, -7.6, E, {}), ("fc_bleachers", -30.2, -1.2, E, {}),
    ("furn_runner", 3.4, -8.0, E, {}),
    ("fc_table_high", -24.5, 3.0, N, {}), ("fc_table_high", -18.0, 3.5, N, {}), ("fc_table_high", 5.5, -19.0, N, {}),
    ("fc_barrel_fire", -30.5, 5.5, N, {}), ("fc_barrel_fire", 10.5, -22.3, N, {}), ("fc_barrel_fire", 10.6, 6.2, N, {}),
    ("fc_lamp", -22.0, -17.0, N, {}), ("fc_lamp", -22.0, 0.0, N, {}), ("fc_lamp", 0.0, -17.0, N, {}), ("fc_lamp", 0.0, 0.0, N, {}),
    # --- снаружи, у парадного входа
    ("fc_sign", 3.8, 25.6, S, {}), ("fc_barrel_fire", -4.6, 26.0, N, {}),
]
STORY_POINTS = {
    "fc.hall": (0.0, 17.0),             # вход, перед дверью в зал
    "fc.guard": (-5.2, 19.0),           # охранник у входа
    "fc.bar": (-21.0, 19.4),            # у барной стойки
    "fc.cashier": (26.8, 16.3),         # у окошек ставок (очередь)
    "fc.cashier_staff": (30.4, 16.3),   # кассир за стойкой
    "fc.ring": (-10.0, -8.0),           # центр ринга
    "fc.corner_red": (-12.6, -5.4),     # красный угол
    "fc.corner_blue": (-7.4, -10.6),    # синий угол
    "fc.ringside": (-10.0, -12.3),      # у канатов, место судьи и организатора
    "fc.aisle": (1.0, -8.0),            # проход бойцов из разминки к рингу
    "fc.lockers": (21.0, -15.5),        # раздевалки
    "fc.gym": (16.0, -4.0),             # разминка
    "fc.office": (21.0, 3.8),           # кабинет организатора
    "fc.boss": (27.6, 4.0),             # кресло организатора
    "fc.safe": (29.5, 2.3),             # у сейфа с банком ставок
    "fc.back_door": (22.0, -21.5),      # служебная дверь
}

# ---------- ассеты (категория «Бойцовский клуб»; 1 единица = 1 метр) ----------
sh, chairs_row = MN.sh, MN.chairs_row
CAT = "Бойцовский клуб"
CROWD = ["#8a3b2e", "#2f4a6b", "#556b3a", "#7a6a2c", "#5a3a66", "#3a3a3a", "#a05a2a"]
SKIN = ["#e8b98f", "#c98f66", "#f0c8a0", "#a8754f"]


def A_(name, icon, colors, draw, **kw):
    a = MN.asset(name, icon, colors, draw, **kw)
    a["category"] = CAT
    return a


def spectators(xs, y, h, mask):
    """Зрители на скамье: плечи и голова, часть мест пустует (по маске)."""
    out = []
    for i, x in enumerate(xs):
        if not (mask >> (i % 12)) & 1:
            continue
        out.append(sh("circle", [x, y, 0.21], CROWD[(i * 3 + int(h * 10)) % len(CROWD)], h=h + 0.55))
        out.append(sh("circle", [x, y, 0.1], SKIN[(i + int(h * 7)) % len(SKIN)], h=h + 0.82))
    return out


def make_assets():
    A = {}
    # ринг: помост и канаты — на земле (люди проходят насквозь, как со сценой ресторана); углы с мягкими подушками, три каната разной высоты
    ropes, pads = [], []
    for lvl, (hh, col) in enumerate(((0.55, "$rope1"), (0.85, "$rope2"), (1.15, "$rope1"))):
        for (x1, y1, x2, y2) in ((-3.1, -3.1, 3.1, -3.1), (3.1, -3.1, 3.1, 3.1), (3.1, 3.1, -3.1, 3.1), (-3.1, 3.1, -3.1, -3.1)):
            ropes.append(sh("line", [x1, y1, x2, y2], stroke=col if lvl != 1 else "$rope2", lw=0.06, h=hh))
    for (x, y, col) in ((-3.1, -3.1, "$pad_b"), (3.1, -3.1, "$pad_w"), (3.1, 3.1, "$pad_r"), (-3.1, 3.1, "$pad_w")):
        pads.append(sh("circle", [x, y, 0.13], "$post", h=1.35))
        pads.append(sh("rect", [x, y, 0.34, 0.34], col, r=0.05, h=1.1))
    A["fc_ring"] = A_("Боксёрский ринг (7,4 м)", "🥊", {"apron": "#23262e", "skirt": "#7a1c1c", "canvas": "#d7d1bf", "logo": "#7a1c1c", "rope1": "#c0262c", "rope2": "#eeeeee",
                                                       "post": "#9aa0a8", "pad_r": "#b3202c", "pad_b": "#23498f", "pad_w": "#e4e4e4"}, [
        sh("rect", [0, 0, 7.4, 7.4], "$apron", r=0.1), sh("rect", [0, 0, 7.4, 7.4], stroke="$skirt", lw=0.18, r=0.1),
        sh("rect", [0, 0, 6.4, 6.4], "$canvas", r=0.06), sh("circle", [0, 0, 1.5], stroke="$logo", lw=0.12), sh("circle", [0, 0, 0.55], "$logo"),
        sh("rect", [0, -2.6, 2.4, 0.16], "$logo"), sh("rect", [0, 2.6, 2.4, 0.16], "$logo"),
        *ropes, *pads], box=(7.4, 7.4),   # помост твёрдый: на ринг не взойти (бойцы — актёры js/fights.js, им коллайдер не мешает)
        light={"at_m": [[-2.6, -2.6], [2.6, -2.6], [-2.6, 2.6], [2.6, 2.6]], "radius_m": 7.5, "color": "#fff1cf", "intensity": 0.42})
    # трибуна: три яруса досок на каркасе, на скамьях — зрители (шесть мест на ярус, часть пустует)
    tiers = []
    xs = [-2.5 + i * 1.0 for i in range(6)]
    for i, (yy, hh, mask) in enumerate(((-1.0, 0.45, 0b101111), (0.0, 0.9, 0b111011), (1.0, 1.35, 0b110110))):
        tiers.append(sh("rect", [0, yy, 6.4, 0.9], "$frame", h=hh))
        tiers.append(sh("rect", [0, yy - 0.12, 6.2, 0.45], "$wood", r=0.03, h=hh + 0.04))
        tiers += spectators(xs, yy - 0.12, hh, mask)
    A["fc_bleachers"] = A_("Трибуна (6,4 м, три яруса)", "🧑‍🤝‍🧑", {"frame": "#3a3d44", "wood": "#8b6a45"}, tiers, box=(6.4, 3.0))
    # ряд из шести складных стульев у ринга, четыре заняты
    seats = []
    for i in range(6):
        x = -1.5 + i * 0.6
        seats.append(sh("rect", [x, 0, 0.46, 0.46], "$chair", r=0.05, h=0.45))
        seats.append(sh("rect", [x, 0.22, 0.46, 0.07], "$chair", h=0.9))
    for i, x in enumerate((-1.5, -0.3, 0.3, 1.5)):
        seats.append(sh("circle", [x, 0.0, 0.2], CROWD[(i * 2 + 1) % len(CROWD)], h=1.0))
        seats.append(sh("circle", [x, 0.0, 0.1], SKIN[i % len(SKIN)], h=1.28))
    A["fc_seats"] = A_("Ряд стульев у ринга (6 мест)", "💺", {"chair": "#2a2d33"}, seats, box=(3.6, 0.6))
    # барная стойка: шесть табуретов, пивные краны, полка с бутылками и красная неоновая вывеска
    taps = [sh("circle", [x, 0.0, 0.05], "$steel", h=1.25) for x in (-1.6, -0.8, 0.0, 0.8, 1.6)]
    bottles = [sh("circle", [x, 1.2, 0.09], c, h=1.7) for x, c in zip((-3.2 + i * 0.5 for i in range(14)), ("$b1", "$b2", "$b3") * 5)]
    A["fc_bar"] = A_("Барная стойка (7,2 м)", "🍺", {"wood": "#2a1a10", "top": "#5a3a22", "steel": "#aeb4ba", "stool": "#7a2e2e", "shelf": "#1c1209", "b1": "#6fa96f", "b2": "#d9a441",
                                                  "b3": "#9ac0d6", "neon": "#ff5a4a"}, [
        *[sh("circle", [-2.75 + i * 1.1, -1.0, 0.25], "$stool", h=0.6) for i in range(6)],
        sh("rect", [0, 0, 7.2, 0.9], "$wood", r=0.06), sh("rect", [0, 0, 7.2, 0.9], "$top", r=0.06, h=1.0),
        sh("line", [-3.5, -0.38, 3.5, -0.38], stroke="$steel", lw=0.05, h=0.2),
        *taps, sh("rect", [0, 1.2, 7.2, 0.5], "$shelf", r=0.03, h=1.5), *bottles,
        sh("rect", [0, 1.42, 2.6, 0.08], "$neon", h=2.2, glow=True)],
        box=(7.2, 2.4), light={"at_m": [0, 0.4], "radius_m": 7.0, "color": "#ff6a4a", "intensity": 0.34, "flicker": 0.04})
    A["fc_table_high"] = A_("Высокий столик со стульями", "🍻", {"top": "#3a2a1c", "steel": "#8a8f96", "stool": "#7a2e2e", "beer": "#d9a441", "glass": "#e8f0f0"}, [
        sh("circle", [-0.85, 0, 0.22], "$stool", h=0.7), sh("circle", [0.85, 0, 0.22], "$stool", h=0.7),
        sh("circle", [0, 0, 0.18], "$steel", h=0.9), sh("circle", [0, 0, 0.5], "$top", h=1.05), sh("circle", [0, 0, 0.5], stroke="$steel", lw=0.04, h=1.06),
        sh("circle", [-0.2, 0.05, 0.07], "$beer", h=1.15), sh("circle", [0.22, -0.1, 0.07], "$glass", h=1.15)], circle=0.8)
    A["fc_tv"] = A_("Телевизор на стене (бои в записи)", "📺", {"frame": "#16181c", "screen": "#7fb6ff"}, [
        sh("rect", [0, 0, 1.6, 0.22], "$frame", h=2.0), sh("rect", [0, -0.02, 1.5, 0.15], "$screen", h=2.05, glow=True)], box=(1.6, 0.25),
        light={"at_m": [0, -1.2], "radius_m": 4.5, "color": "#8fbfff", "intensity": 0.3, "flicker": 0.12})
    # касса ставок: прилавок, три окошка с решёткой и лампами, у каждого — кассир на табурете (лицо — к клиенту)
    posts = [sh("rect", [x, 0.1, 0.14, 0.14], "$steel", h=2.3) for x in (-3.5, -1.2, 1.2, 3.5)]
    A["fc_cashier"] = A_("Касса ставок (7,2 м, три окошка)", "💰", {"wood": "#3a2a1c", "top": "#6d4a2c", "steel": "#8a8f96", "glass": "#9fcde0", "cash": "#2b6b3a", "lamp": "#ffe6a8",
                                                                "chair": "#262626", "sign": "#3fae5a"}, [
        *[sh("circle", [x, 1.05, 0.25], "$chair", h=0.55) for x in (-2.35, 0.0, 2.35)],
        sh("rect", [0, 0, 7.2, 1.0], "$wood", r=0.05, h=1.0), sh("rect", [0, -0.2, 7.2, 0.5], "$top", h=1.03),
        *[sh("rect", [x, -0.2, 0.55, 0.3], "$cash", h=1.07) for x in (-2.35, 0.0, 2.35)],
        sh("line", [-3.5, 0.1, 3.5, 0.1], stroke="$steel", lw=0.05, h=1.5), sh("line", [-3.5, 0.1, 3.5, 0.1], stroke="$steel", lw=0.05, h=2.2),
        *[sh("rect", [x, 0.1, 2.0, 0.04], "$glass", h=2.0) for x in (-2.35, 0.0, 2.35)], *posts,
        sh("rect", [0, 0.1, 5.2, 0.22], "$sign", r=0.03, h=2.55, glow=True),
        *[sh("circle", [x, 0.1, 0.11], "$lamp", h=2.4, glow=True) for x in (-2.35, 0.0, 2.35)]],
        box=(7.2, 1.0), light={"at_m": [[-2.35, -1.0], [0.0, -1.0], [2.35, -1.0]], "radius_m": 3.4, "color": "#ffd98a", "intensity": 0.34})
    cells = [sh("rect", [-2.7 + i * 0.6, 0, 0.5, 0.14], "#d9433c" if i % 3 == 0 else "#3fae5a" if i % 3 == 1 else "#e0b13a", h=2.7, glow=True) for i in range(10)]
    A["fc_odds_board"] = A_("Табло коэффициентов (6 м)", "📊", {"frame": "#1a1c20", "screen": "#0f1a14"}, [
        sh("rect", [0, 0, 6.0, 0.3], "$frame", h=2.6), sh("rect", [0, -0.02, 5.8, 0.2], "$screen", h=2.65), *cells], box=(6.0, 0.3),
        light={"at_m": [0, -1.4], "radius_m": 5.0, "color": "#9fe89a", "intensity": 0.26})
    A["fc_rope"] = A_("Ограждение очереди со столбиками и канатом (3,6 м)", "🚧", {"brass": "#c9a227", "rope": "#a3202a"}, [
        sh("line", [-1.7, 0, 1.7, 0], stroke="$rope", lw=0.07, h=0.85),
        sh("circle", [-1.7, 0, 0.09], "$brass", h=0.95), sh("circle", [1.7, 0, 0.09], "$brass", h=0.95)])
    A["fc_bench"] = A_("Скамья (2,4 м)", "🪑", {"wood": "#8b6a45", "leg": "#2a2d33"}, [
        sh("rect", [0, 0, 2.4, 0.5], "$leg", r=0.03, h=0.25), sh("rect", [0, 0, 2.4, 0.48], "$wood", r=0.04, h=0.46)], box=(2.4, 0.5))
    lock = []
    for i in range(6):
        x = -1.25 + i * 0.5
        lock.append(sh("rect", [x, 0, 0.48, 0.5], "$d1" if i % 2 == 0 else "$d2", h=1.9))
        lock.append(sh("line", [x - 0.24, -0.26, x - 0.24, 0.26], stroke="$edge", lw=0.03, h=1.93))
    A["fc_locker_bank"] = A_("Шкафчики бойцов (3 м)", "🗄️", {"d1": "#4a5c6e", "d2": "#566a7e", "edge": "#1f272f"}, lock, box=(3.0, 0.55))
    A["fc_massage"] = A_("Массажный стол", "💆", {"vinyl": "#8a2a2a", "leg": "#2a2d33", "towel": "#e8e4d8"}, [
        sh("rect", [0, 0, 0.8, 2.0], "$leg", r=0.05, h=0.6), sh("rect", [0, 0, 0.78, 1.98], "$vinyl", r=0.08, h=0.82),
        sh("rect", [0, 0.5, 0.6, 0.6], "$towel", r=0.05, h=0.86)], box=(0.8, 2.0))
    A["fc_punching_bag"] = A_("Боксёрская груша", "🥊", {"leather": "#8a1c1c", "stitch": "#2a0a0a", "steel": "#9aa0a8"}, [
        sh("circle", [0, 0, 0.1], "$steel", h=2.4), sh("circle", [0, 0, 0.34], "$leather", h=1.4), sh("circle", [0, 0, 0.34], stroke="$stitch", lw=0.04, h=1.4),
        sh("circle", [0, 0, 0.34], stroke="$stitch", lw=0.04, h=0.9)], circle=0.4)
    A["fc_mat"] = A_("Борцовский мат (4×4 м)", "🤼", {"mat": "#2a4a8f", "edge": "#e0b13a", "circle": "#e8e4d8"}, [
        sh("rect", [0, 0, 4.0, 4.0], "$mat", r=0.05), sh("rect", [0, 0, 3.7, 3.7], stroke="$edge", lw=0.08), sh("circle", [0, 0, 1.2], stroke="$circle", lw=0.07)])
    A["fc_bench_press"] = A_("Скамья со штангой", "🏋️", {"vinyl": "#222428", "steel": "#aeb4ba", "plate": "#15161a", "rack": "#4a4d55"}, [
        sh("rect", [0, 0.25, 0.45, 1.3], "$vinyl", r=0.06, h=0.45), *[sh("rect", [x, -0.4, 0.1, 0.12], "$rack", h=1.3) for x in (-0.55, 0.55)],
        sh("line", [-1.1, -0.4, 1.1, -0.4], stroke="$steel", lw=0.06, h=1.25),
        *[sh("circle", [x, -0.4, 0.22], "$plate", h=1.25) for x in (-1.0, 1.0)], *[sh("circle", [x, -0.4, 0.17], "$plate", h=1.25) for x in (-0.85, 0.85)]], box=(2.3, 1.7))
    A["fc_weight_rack"] = A_("Стойка с гантелями (2,6 м)", "🏋️", {"steel": "#4a4d55", "dumb": "#15161a", "grip": "#aeb4ba"}, [
        sh("rect", [0, 0, 2.6, 0.5], "$steel", h=0.9), *[sh("rect", [-1.15 + i * 0.46, 0, 0.36, 0.24], "$dumb", h=1.0 + (i % 2) * 0.02) for i in range(6)],
        sh("line", [-1.2, 0, 1.2, 0], stroke="$grip", lw=0.03, h=1.05)], box=(2.6, 0.5))
    A["fc_barrel_fire"] = A_("Бочка с огнём", "🔥", {"rust": "#6a3a24", "rim": "#8a5a3a", "fire": "#ff8a2a", "core": "#ffd84a"}, [
        sh("circle", [0, 0, 0.42], "$rust", h=0.95), sh("circle", [0, 0, 0.42], stroke="$rim", lw=0.05, h=0.96),
        sh("circle", [0.04, 0, 0.3], "$fire", h=1.0, glow=True), sh("circle", [0, 0.03, 0.16], "$core", h=1.12, glow=True)], circle=0.45,
        light={"at_m": [0, 0], "radius_m": 8.0, "color": "#ff9a40", "intensity": 0.5, "flicker": 0.12})
    A["fc_lamp"] = A_("Подвесной промышленный светильник", "💡", {"shade": "#3a3d44", "rim": "#6f747c", "bulb": "#fff2c8"}, [
        sh("circle", [0, 0, 0.5], "$shade", h=3.5), sh("circle", [0, 0, 0.5], stroke="$rim", lw=0.05, h=3.5), sh("circle", [0, 0, 0.18], "$bulb", h=3.5, glow=True)],
        light={"at_m": [0, 0], "radius_m": 9.5, "color": "#ffe8b8", "intensity": 0.42, "on_from": 16, "on_to": 8})
    A["fc_sign"] = A_("Световой штендер «Бои»", "🥊", {"wood": "#2a2d33", "board": "#15161a", "neon": "#ff4a3a", "neon2": "#ffd84a"}, [
        sh("rect", [0, 0, 0.9, 0.5], "$wood", r=0.03, h=1.0), sh("rect", [0, -0.05, 0.8, 0.36], "$board", h=1.04),
        sh("rect", [0, -0.14, 0.6, 0.06], "$neon", h=1.06, glow=True), sh("rect", [0, 0.0, 0.5, 0.06], "$neon2", h=1.06, glow=True),
        sh("rect", [0, 0.1, 0.34, 0.06], "$neon", h=1.06, glow=True)], box=(0.9, 0.5),
        light={"at_m": [0, -1.3], "radius_m": 5.5, "color": "#ff5040", "intensity": 0.4, "flicker": 0.03})
    return A


def write_assets():
    path = ROOT / "data" / "objects.json"
    txt = path.read_bytes().decode("utf-8")
    crlf = "\r\n" in txt
    txt = txt.replace("\r\n", "\n")
    anchor = re.search(r'\n    "rest_table4": \{', txt) or re.search(r'\n    "furn_sofa": \{', txt)   # блок fc_* лежит перед rest_* (их build вырезает «от rest_table4 до furn_sofa»)
    if not anchor:
        sys.exit("objects.json: нет якоря rest_table4 / furn_sofa (сначала python tools/mansion.py assets)")
    old = re.search(r'\n    "fc_ring": \{', txt)
    if old:
        txt = txt[:old.start()] + txt[anchor.start():]
        anchor = re.search(r'\n    "rest_table4": \{', txt) or re.search(r'\n    "furn_sofa": \{', txt)
    block = MN.assets_text(make_assets()) + ","
    txt = txt[:anchor.start()] + "\n" + block + txt[anchor.start():]
    json.loads(txt)
    path.write_bytes((txt.replace("\n", "\r\n") if crlf else txt).encode("utf-8"))
    print(f"data/objects.json: ассетов fc_* — {len(make_assets())}")


# ---------- данные и карта ----------
def venue(P, center, rot):
    for k, v in ((("concrete"), {"kind": "solid", "a": "#6c6f75", "b": "#63666c", "line": "#54575d"}),
                 (("rubber"), {"kind": "solid", "a": "#3a3a40", "b": "#323238", "line": "#28282d"})):
        MN.STYLE["floors"].setdefault(k, v)
    MN.ROOMS, MN.DOORS, MN.EXT_DOORS = ROOMS, DOORS, EXT_DOORS
    inner, outer, doors, ext = MN.build_layout(P)
    MN.CX, MN.CY, MN.ROT = center[0], center[1], rot
    D = MN.build_data(P, inner, outer, doors, ext, "butovo")
    D["building"] = BID
    D["portico"] = False
    return D, ext, (inner, outer, doors)


def objects(ext, center, rot):
    MN.CX, MN.CY, MN.ROT = center[0], center[1], rot
    objs = []
    for i, (a, x, y, r, pr) in enumerate(FURN, 1):
        wx, wy = MN.tr(x, y)
        objs.append({"id": f"o_fc_{i}", "asset": a, "x": MN.r3(wx), "y": MN.r3(wy), "rot": round((r + rot) % 360, 2), "props": pr})
    front = next(e for e in ext if e["kind"] == "front")
    pts = {"fc.gate": (front["x"] + front["nx"] * 5.0, front["y"] + front["ny"] * 5.0)}
    pts.update(STORY_POINTS)
    for i, (key, (x, y)) in enumerate(pts.items(), 1):
        wx, wy = MN.tr(x, y)
        objs.append({"id": f"o_fcp_{i}", "asset": "story_point", "x": MN.r3(wx), "y": MN.r3(wy), "rot": 0, "props": {"story": key}})
    return objs


def clean(doc):
    n0 = len(doc["objects"])
    doc["objects"] = [o for o in doc["objects"] if not (o["id"].startswith("o_fc_") or o["id"].startswith("o_fcp_"))]
    return n0 - len(doc["objects"])


def mansion_json(entry):
    path = ROOT / "data" / "mansion.json"
    D = json.loads(path.read_text(encoding="utf-8"))
    for k, v in MN.STYLE["floors"].items():
        D["style"]["floors"].setdefault(k, v)
    D["venues"] = [v for v in D.get("venues", []) if v["id"] != "fightclub"]
    if entry:
        D["venues"].append(entry)
    if not D["venues"]:
        D.pop("venues")
    path.write_text(MN.dump_compact(D), encoding="utf-8")


def cmd_build():
    b, P, center, rot = footprint()
    D, ext, (inner, outer, doors) = venue(P, center, rot)
    mansion_json({"id": "fightclub", "map": "butovo", "layout": D})
    write_assets()
    doc, nl, trail = MN.read_butovo()
    bb = next(x for x in doc["buildings"] if x["id"] == BID)
    if not BACKUP.exists():
        BACKUP.write_text(json.dumps({"note": "Старое здание «Бартеневская улица, 10» (склад) до бойцовского клуба. Вернуть: python tools/fightclub.py restore",
                                      "building": bb}, ensure_ascii=False, indent=1), encoding="utf-8")
        print("резервная копия старого здания:", BACKUP.relative_to(ROOT))
    clean(doc)
    bb["props"]["service"] = "fightclub"
    bb["props"]["name"] = NAME
    new = objects(ext, center, rot)
    doc["objects"].extend(new)
    MN.write_butovo(doc, nl, trail)
    print(f"butovo.citymap.json: клуб на месте {BID}, объектов добавлено: {len(new)}; стен {len(inner)}+{len(outer)}, дверей {len(doors)}+{len(ext)}")


def cmd_restore():
    if not BACKUP.exists():
        sys.exit("нет резервной копии " + str(BACKUP))
    old = json.loads(BACKUP.read_text(encoding="utf-8"))["building"]
    doc, nl, trail = MN.read_butovo()
    i = next(k for k, x in enumerate(doc["buildings"]) if x["id"] == BID)
    doc["buildings"][i] = old
    print("убрано объектов клуба:", clean(doc))
    MN.write_butovo(doc, nl, trail)
    mansion_json(None)
    print("здание возвращено в прежний вид; из data/mansion.json убран клуб (ассеты fc_* остаются в каталоге)")


def cmd_preview(path):
    b, P, center, rot = footprint()
    D, ext, (inner, outer, doors) = venue(P, center, rot)
    sc = 12
    X = lambda x: x * sc + 38 * sc
    Y = lambda y: y * sc + 30 * sc
    # в плане оси дома: стены в outer/inner лежат в метрах карты, поэтому рисуем заново из локальной планировки
    IN, OUT, DR, EX = MN.build_layout(P)
    s = [f'<svg xmlns="http://www.w3.org/2000/svg" width="{76 * sc}" height="{60 * sc}" style="background:#fff">']
    s.append('<polygon points="' + " ".join(f"{X(x):.1f},{Y(y):.1f}" for x, y in P) + '" fill="#eceae4" stroke="#222" stroke-width="2"/>')
    for rid, r, _f in ROOMS:
        s.append(f'<rect x="{X(r[0])}" y="{Y(r[1])}" width="{(r[2] - r[0]) * sc}" height="{(r[3] - r[1]) * sc}" fill="none" stroke="#c33" stroke-dasharray="3 5"/>')
        s.append(f'<text x="{X((r[0] + r[2]) / 2)}" y="{Y((r[1] + r[3]) / 2)}" font-size="14" fill="#a22" text-anchor="middle">{rid}</text>')
    for a in IN:
        s.append(f'<line x1="{X(a[0])}" y1="{Y(a[1])}" x2="{X(a[2])}" y2="{Y(a[3])}" stroke="#333" stroke-width="5"/>')
    for a in OUT:
        s.append(f'<line x1="{X(a[0])}" y1="{Y(a[1])}" x2="{X(a[2])}" y2="{Y(a[3])}" stroke="#000" stroke-width="7"/>')
    for d in DR:
        s.append(f'<circle cx="{X(d["x"])}" cy="{Y(d["y"])}" r="6" fill="#2a8"/>')
    for e in EX:
        s.append(f'<circle cx="{X(e["x"])}" cy="{Y(e["y"])}" r="9" fill="#e80"/>')
    for a, x, y, r, _p in FURN:
        s.append(f'<circle cx="{X(x)}" cy="{Y(y)}" r="3" fill="{"#c0392b" if a.startswith("fc_") else "#06c"}"/>')
    s.append("</svg>")
    Path(path).write_text("\n".join(s), encoding="utf-8")
    print("схема:", path)


def main(argv):
    if len(argv) < 2 or argv[1] not in ("build", "restore", "preview", "assets"):
        sys.exit(__doc__)
    if argv[1] == "build":
        cmd_build()
    elif argv[1] == "restore":
        cmd_restore()
    elif argv[1] == "assets":
        write_assets()
    else:
        cmd_preview(argv[2] if len(argv) > 2 else "fightclub_plan.svg")


if __name__ == "__main__":
    main(sys.argv)
