"""Ресторан «Адмирал» с интерьером: дом улица Адмирала Лазарева, 24 (Южное Бутово, b_47936729, бывший «ТЦ Успех»).

Использование:
    python tools/restaurant.py build            # планировка → data/mansion.json › venues, ассеты rest_* → data/objects.json, мебель, столики с зонтиками и метки сюжета → butovo.citymap.json
    python tools/restaurant.py restore          # убрать ресторан: интерьер, мебель, метки; дом снова «Торговый центр»
    python tools/restaurant.py preview [файл]   # SVG-схема планировки (комнаты, стены, двери, мебель)
    python tools/restaurant.py assets           # только ассеты rest_* в data/objects.json

Движок интерьера — тот же, что у особняка мафии (js/mansion.js; здание — props.service=restaurant, планировка — раздел venues).
Планировка считается в осях карты (север вверху, без поворота), начало — центр дома. Комнаты — прямоугольники, которые режутся по контуру
(как в tools/mansion.py: стены между комнатами — рёбра прямоугольников, двери — разрезы в стенах). Мебель — обычные объекты карты
(`furn_*` особняка и свои `rest_*`), их можно двигать в редакторе; повторный `build` пересоздаёт всё, что описано здесь
(объекты с id `o_rest_*` и метки `o_rpt_*`). Только стандартная библиотека Python.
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
BID = "b_47936729"
CENTER = (3937.71, 1500.07)       # центр здания на карте, метры
BACKUP = ROOT / "citymaps" / "backup" / "butovo.lazareva24.original.json"
NAME = "Ресторан «Адмирал»"

# контур дома в осях карты (метры от центра; север вверху) — из footprint здания (повёрнутого на 98,49°)
def footprint():
    d = json.loads(MN.SRC_MAP.read_text(encoding="utf-8"))
    b = next(x for x in d["buildings"] if x["id"] == BID)
    w, dp = b["overrides"]["width"], b["overrides"]["depth"]
    a = math.radians(b["rot"])
    c, s = math.cos(a), math.sin(a)
    P = []
    for p in b["footprint"]:
        x, y = p["x"] * w, p["y"] * dp
        P.append((x * c - y * s, x * s + y * c))
    return b, P

# ---------- планировка ----------
ROOMS = [
    ("bar",     [-31, 14, -20, 29],  "black_marble"),     # бар-лаунж
    ("lobby",   [-20, 14, -8, 29],   "marble"),           # вестибюль, гардероб, хостес
    ("kitchen", [-8, 14, 2, 29],     "tile"),             # кухня
    ("hall",    [-31, -5, 2, 14],    "walnut"),           # основной зал
    ("vip",     [-27, -28, 2, -5],   "carpet_burgundy"),  # кабинет для серьёзных разговоров
    ("stage",   [2, -24, 31, 6],     "carpet_navy"),      # банкетный зал со сценой
]
DOORS = [
    ("h", 14, -14.0, 4.0, "open"),     # вестибюль — основной зал (широкий проём)
    ("h", 14, -25.5, 3.0, "open"),     # бар — основной зал
    ("h", 14, -3.5, 2.2, "open"),      # зал — кухня
    ("v", -20, 22.0, 2.6, "open"),     # бар — вестибюль
    ("h", -5, -10.0, 2.6, "open"),     # зал — VIP-кабинет
    ("v", 2, -15.0, 2.8, "open"),      # VIP-кабинет — банкетный зал
    ("v", 2, 3.0, 3.2, "open"),        # зал — банкетный зал
]
EXT_DOORS = [
    ((-14.0, 26.4), 3.6, "front"),     # парадный, юг, на улицу
    ((-4.0, 28.0), 2.4, "service"),    # кухня, служебный
    ((-28.1, 5.0), 2.8, "patio"),      # зал — терраса на западной лужайке
]

N, E, S, W = 0, 90, 180, 270
UMB_RED = {"colors.umb1": "#b3202c"}
UMB_GRN = {"colors.umb1": "#2f6b45"}
UMB_NAV = {"colors.umb1": "#264a85"}
FURN = [
    # --- вестибюль
    ("rest_host_stand", -11.4, 21.8, W, {}), ("furn_wardrobe", -8.9, 17.0, W, {}), ("furn_wardrobe", -8.9, 19.5, W, {}),
    ("furn_rug_s", -14, 23.4, N, {}), ("furn_plant_big", -19.0, 27.6, N, {}), ("furn_plant_big", -9.2, 27.6, N, {}),
    ("furn_plant", -19.2, 15.2, N, {}), ("furn_floor_lamp", -9.3, 24.6, N, {}), ("furn_chandelier", -14, 21.5, N, {}),
    ("furn_chandelier", -14, 16.5, N, {}), ("furn_statue", -16.6, 15.0, N, {}),
    # --- бар-лаунж
    ("furn_bar", -25.0, 22.4, N, {}), ("furn_sofa", -28.6, 16.8, E, {}), ("furn_rug_s", -26.6, 16.8, E, {}),
    ("furn_coffee_table", -26.7, 16.8, E, {}), ("furn_armchair", -24.2, 15.5, W, {}), ("furn_armchair", -24.2, 18.1, W, {}),
    ("furn_floor_lamp", -21.0, 15.0, N, {}), ("furn_plant", -29.0, 20.4, N, {}), ("furn_chandelier", -25.5, 17.0, N, {}),
    ("furn_chandelier", -25, 22.4, N, {}),
    # --- кухня
    ("furn_stove", -7.4, 16.6, E, {}), ("furn_stove", -7.4, 17.7, E, {}), ("furn_counter", -7.4, 20.3, E, {}),
    ("furn_fridge", -7.4, 23.0, E, {}), ("furn_counter", -7.4, 25.4, E, {}), ("furn_island", -2.6, 21.2, N, {}),
    ("furn_crate", 0.2, 16.2, N, {}), ("furn_chandelier", -3, 21, N, {}), ("furn_counter", -2.0, 15.2, S, {}),
    # --- основной зал: круглые столы по центру, четвёрки ближе к стенам, кабинки у южной стены
    *[("rest_table_round", x, 0.5, N, {}) for x in (-22.5, -17.0, -11.5, -6.0)],
    *[("furn_chandelier", x, 0.5, N, {}) for x in (-22.5, -17.0, -11.5, -6.0)],
    *[("rest_table4", x, 9.5, N, {}) for x in (-26.0, -22.0, -18.0, -13.5, -9.5, -5.5, -1.5)],
    ("rest_booth", -21.5, 12.9, N, {}), ("rest_booth", -9.5, 12.9, N, {}), ("furn_plant_big", 0.6, 12.8, N, {}),
    ("rest_aquarium", -17.0, -4.2, S, {}), ("rest_aquarium", -4.0, -4.2, S, {}), ("furn_wine_rack", -23.5, -4.3, S, {}),
    ("furn_chandelier", -22, 9.5, N, {}), ("furn_chandelier", -13.5, 9.5, N, {}), ("furn_chandelier", -5.5, 9.5, N, {}),
    ("furn_floor_lamp", -27.0, 12.5, N, {}), ("furn_floor_lamp", 0.5, 7.0, N, {}),
    # --- VIP-кабинет («сходняк»): круглый стол на 8 мест, камин, диван, буфет
    ("furn_rug_round", -7.5, -12.0, N, {"colors.main": "#1f3a2a"}), ("rest_table_vip", -7.5, -12.0, N, {}), ("furn_chandelier", -7.5, -12.0, N, {}),
    ("furn_fireplace", -3.0, -5.7, N, {}), ("furn_sofa", 0.9, -7.8, W, {}), ("furn_armchair", -6.2, -7.4, N, {}),
    ("furn_sideboard", 1.4, -20.5, W, {}), ("furn_wine_rack", -14.5, -5.9, N, {}), ("furn_plant_big", -23.0, -6.2, N, {}),
    ("furn_statue", -19.5, -7.4, N, {}), ("furn_floor_lamp", -12.8, -7.0, N, {}), ("furn_floor_lamp", 0.9, -12.5, N, {}),
    ("furn_floor_lamp", -2.5, -21.0, N, {}),
    # --- банкетный зал: сцена с роялем, длинный стол, круглые столы
    ("rest_stage", 27.4, -12.8, W, {}), ("furn_piano", 27.3, -10.9, W, {}),
    ("furn_rug_m", 16.5, -15.0, N, {}), ("furn_table_long", 16.5, -15.0, N, {}),
    ("rest_table_round", 9.5, -8.0, N, {}), ("rest_table_round", 16.5, -6.0, N, {}), ("rest_table_round", 23.0, -6.0, N, {}),
    ("rest_table_round", 9.5, -14.0, N, {}), ("rest_table_round", 23.5, -19.0, N, {}),
    ("furn_chandelier", 16.5, -15.0, N, {}), ("furn_chandelier", 9.5, -8.0, N, {}), ("furn_chandelier", 16.5, -6.0, N, {}),
    ("furn_chandelier", 23.0, -6.0, N, {}), ("furn_chandelier", 23.5, -19.0, N, {}),
    ("furn_floor_lamp", 25.6, -17.8, N, {}), ("furn_floor_lamp", 25.6, -8.0, N, {}), ("furn_plant_big", 4.4, -17.5, N, {}),
    ("furn_plant_big", 28.0, -5.2, N, {}),
    # --- летняя терраса на западной лужайке (у боковой двери зала) и у парадного входа
    ("rest_patio_set", -34.6, 1.8, 0, UMB_RED), ("rest_patio_set", -34.6, 8.4, 0, UMB_RED), ("rest_patio_set", -39.4, 5.1, 0, UMB_GRN),
    ("rest_planter", -32.9, -0.9, E, {}), ("rest_planter", -32.9, 11.0, E, {}),
    ("rest_patio_set", -26.5, 29.9, 0, UMB_NAV), ("rest_patio_set", -21.6, 31.0, 0, UMB_RED), ("rest_patio_set", -7.2, 31.3, 0, UMB_GRN),
    ("rest_planter", -18.4, 28.6, N, {}), ("rest_planter", -9.7, 28.6, N, {}), ("rest_sign_a", -12.2, 29.6, 200, {}),
]
STORY_POINTS = {
    "rest.hall": (-14.0, 19.0),         # вестибюль у стойки хостес
    "rest.bar": (-25.0, 19.8),          # у барной стойки
    "rest.vip": (-7.5, -8.6),           # у стола в кабинете
    "rest.vip_boss": (-7.5, -14.6),     # главное место за круглым столом
    "rest.vip_door": (-10.0, -3.0),     # у входа в кабинет (охрана)
    "rest.stage": (24.8, -12.8),        # перед сценой
    "rest.banquet": (16.5, -12.4),      # у длинного стола
    "rest.kitchen": (-2.6, 18.6),       # кухня
    "rest.patio": (-34.6, 5.1),         # терраса на лужайке
}

# ---------- ассеты (category «Ресторан»; K = 1 метр) ----------
sh, chairs_ring, chairs_row = MN.sh, MN.chairs_ring, MN.chairs_row


def A_(name, icon, colors, draw, cat="Ресторан", **kw):
    a = MN.asset(name, icon, colors, draw, **kw)
    a["category"] = cat
    return a


def make_assets():
    A = {}
    A["rest_table4"] = A_("Стол на четверых", "🍽️", {"cloth": "#f3eee2", "edge": "#c9b88c", "chair": "#3a2515", "napkin": "#8e1f2b", "glass": "#bfe3f2"}, [
        sh("rect", [0, -0.85, 0.5, 0.5], "$chair", r=0.08, h=0.3), sh("rect", [0, 0.85, 0.5, 0.5], "$chair", r=0.08, h=0.3),
        sh("rect", [-0.85, 0, 0.5, 0.5], "$chair", r=0.08, h=0.3), sh("rect", [0.85, 0, 0.5, 0.5], "$chair", r=0.08, h=0.3),
        sh("rect", [0, 0, 1.05, 1.05], "$cloth", r=0.04, h=0.75), sh("rect", [0, 0, 1.05, 1.05], stroke="$edge", lw=0.04, r=0.04, h=0.76),
        sh("rect", [0, 0, 0.45, 0.45], "$napkin", r=0.03, h=0.78), sh("circle", [0, 0, 0.1], "$glass", h=0.9),
        sh("circle", [0, -0.32, 0.07], "$glass", h=0.78), sh("circle", [0, 0.32, 0.07], "$glass", h=0.78)], box=(1.1, 1.1))
    A["rest_table_round"] = A_("Круглый стол на шестерых", "🍷", {"cloth": "#f3eee2", "edge": "#c9b88c", "chair": "#3a2515", "vase": "#2f5a3e", "flower": "#c4414f", "glass": "#bfe3f2"}, [
        *chairs_ring(0, 0, 1.25, 6, "$chair", 0.55, 0.3),
        sh("circle", [0, 0, 0.9], "$cloth", h=0.75), sh("circle", [0, 0, 0.9], stroke="$edge", lw=0.05, h=0.76),
        sh("circle", [0, 0, 0.16], "$vase", h=0.9), sh("circle", [0, 0, 0.1], "$flower", h=1.0),
        *[sh("circle", [math.cos(2 * math.pi * i / 6 + 0.5) * 0.6, math.sin(2 * math.pi * i / 6 + 0.5) * 0.6, 0.07], "$glass", h=0.8) for i in range(6)]], circle=0.92)
    A["rest_table_vip"] = A_("Круглый стол для серьёзных разговоров (8 мест)", "🎩", {"felt": "#1d4a35", "wood": "#2f1d12", "gold": "#b59a52", "chair": "#16110d", "seat": "#5a1a2a", "glass": "#bfe3f2", "bottle": "#2f5a3e", "ash": "#c9c2b2"}, [
        *chairs_ring(0, 0, 1.95, 8, "$chair", 0.8, 0.45), *chairs_ring(0, 0, 1.95, 8, "$seat", 0.55, 0.5),
        sh("circle", [0, 0, 1.45], "$wood", h=0.75), sh("circle", [0, 0, 1.3], "$felt", h=0.78), sh("circle", [0, 0, 1.3], stroke="$gold", lw=0.06, h=0.8),
        sh("circle", [0, 0, 0.32], "$gold", h=0.82), sh("circle", [0, 0, 0.2], "$bottle", h=1.0),
        *[sh("circle", [math.cos(2 * math.pi * i / 8 + 0.4) * 0.95, math.sin(2 * math.pi * i / 8 + 0.4) * 0.95, 0.08], "$glass", h=0.84) for i in range(8)],
        *[sh("circle", [math.cos(2 * math.pi * i / 4 + 0.8) * 0.62, math.sin(2 * math.pi * i / 4 + 0.8) * 0.62, 0.1], "$ash", h=0.82) for i in range(4)]], circle=1.5)
    A["rest_booth"] = A_("Кабинка с диваном", "🛋️", {"sofa": "#6a1f2b", "back": "#4a1520", "cush": "#7e2a38", "wood": "#2f1d12", "cloth": "#f3eee2"}, [
        sh("rect", [0, 0.55, 2.7, 0.75], "$back", r=0.1, h=0.4), sh("rect", [0, 0.8, 2.7, 0.3], "$back", r=0.08, h=1.15),
        sh("rect", [-1.15, 0.2, 0.4, 0.9], "$sofa", r=0.08, h=0.55), sh("rect", [1.15, 0.2, 0.4, 0.9], "$sofa", r=0.08, h=0.55),
        sh("rect", [0, 0.5, 1.9, 0.5], "$cush", r=0.06, h=0.5),
        sh("rect", [0, -0.35, 1.5, 0.75], "$wood", r=0.04, h=0.75), sh("rect", [0, -0.35, 1.2, 0.6], "$cloth", h=0.77),
        sh("circle", [0, -0.35, 0.09], "#c4414f", h=0.9)], box=(2.7, 1.8))
    A["rest_stage"] = A_("Сцена (6×2,6 м) с микрофоном и колонками", "🎤", {"floor": "#7a5030", "edge": "#b59a52", "curtain": "#6a1520", "spk": "#1c1c20", "metal": "#bdbdbd"}, [
        sh("rect", [0, 0, 6.0, 2.6], "$edge", r=0.08), sh("rect", [0, 0, 5.8, 2.4], "$floor", r=0.06),   # помост на земле (h=0): люди ходят поверх него
        sh("rect", [0, -1.1, 5.8, 0.25], "$curtain", h=1.6), sh("rect", [-2.5, 0.6, 0.7, 0.7], "$spk", r=0.05, h=1.1), sh("rect", [2.5, 0.6, 0.7, 0.7], "$spk", r=0.05, h=1.1),
        sh("pole", [0.6, 0.3, 0.32, 1.5], "$metal", lw=0.04), sh("circle", [0.6, 0.3, 0.07], "$spk", h=1.55)],
        light={"at_m": [[-1.8, 0.2], [1.8, 0.2]], "radius_m": 4.5, "color": "#ff9fb8", "intensity": 0.45, "on_from": 17, "on_to": 7})
    A["rest_aquarium"] = A_("Аквариум (3,4 м)", "🐠", {"frame": "#1c1c20", "water": "#3a8fb5", "sand": "#d9c08a", "fish": "#f08a2a", "fish2": "#f2d34a", "plant": "#3f8f5a"}, [
        sh("rect", [0, 0, 3.4, 0.75], "$frame", r=0.05, h=0.9), sh("rect", [0, 0, 3.2, 0.55], "$water", r=0.04, h=1.55),
        sh("rect", [0, 0.2, 3.2, 0.14], "$sand", h=1.56), sh("circle", [-1.1, 0.0, 0.13], "$fish", h=1.6), sh("circle", [0.2, -0.08, 0.11], "$fish2", h=1.6),
        sh("circle", [1.1, 0.06, 0.12], "$fish", h=1.6), sh("circle", [-0.4, 0.2, 0.17], "$plant", h=1.6)], box=(3.4, 0.75),
        light={"at_m": [0, 0], "radius_m": 4.5, "color": "#8fd3ff", "intensity": 0.4})
    A["rest_host_stand"] = A_("Стойка хостес", "💁", {"wood": "#2f1d12", "top": "#5a3820", "gold": "#b59a52", "lamp": "#f3e2b4", "book": "#6a1520"}, [
        sh("rect", [0, 0, 1.4, 0.65], "$wood", r=0.05, h=1.0), sh("rect", [0, 0, 1.4, 0.65], "$top", r=0.05, h=1.05),
        sh("rect", [0, -0.1, 1.4, 0.06], "$gold", h=1.06), sh("circle", [0.45, 0.1, 0.14], "$lamp", h=1.3), sh("rect", [-0.3, 0, 0.4, 0.3], "$book", h=1.08)], box=(1.4, 0.65))
    A["rest_planter"] = A_("Кадка с туей / живая изгородь", "🌿", {"box": "#4a3a2a", "edge": "#6d5a42", "leaf": "#2f6b3a", "leaf2": "#3f8a4a"}, [
        sh("rect", [0, 0, 2.4, 0.7], "$box", r=0.06, h=0.5), sh("rect", [0, 0, 2.4, 0.7], stroke="$edge", lw=0.05, r=0.06, h=0.52),
        sh("circle", [-0.8, 0, 0.42], "$leaf", h=1.2), sh("circle", [0, 0, 0.45], "$leaf2", h=1.35), sh("circle", [0.8, 0, 0.42], "$leaf", h=1.2)], box=(2.4, 0.7))
    A["rest_sign_a"] = A_("Штендер «Меню»", "📋", {"wood": "#3a2515", "board": "#1c2a22", "chalk": "#f3eee2"}, [
        sh("rect", [0, 0, 0.7, 0.55], "$wood", r=0.03, h=0.9), sh("rect", [0, 0, 0.58, 0.42], "$board", r=0.02, h=0.95),
        sh("line", [-0.2, -0.1, 0.2, -0.1], stroke="$chalk", lw=0.03, h=0.96), sh("line", [-0.2, 0.0, 0.15, 0.0], stroke="$chalk", lw=0.03, h=0.96),
        sh("line", [-0.2, 0.1, 0.1, 0.1], stroke="$chalk", lw=0.03, h=0.96)], cat="Двор")
    # столик с зонтиком: зонт — восемь клиньев двух цветов на высоте 2,3 м (над людьми)
    wedges = []
    for i in range(8):
        a0, a1 = 2 * math.pi * i / 8, 2 * math.pi * (i + 1) / 8
        wedges.append(sh("poly", [0, 0, math.cos(a0) * 1.7, math.sin(a0) * 1.7, math.cos((a0 + a1) / 2) * 1.78, math.sin((a0 + a1) / 2) * 1.78, math.cos(a1) * 1.7, math.sin(a1) * 1.7],
                         "$umb1" if i % 2 == 0 else "$umb2", h=2.3))
    A["rest_patio_set"] = A_("Столик с зонтиком (4 места)", "⛱️", {"top": "#f3eee2", "rim": "#7a5532", "chair": "#5a3a22", "pole": "#6a6a6a", "umb1": "#b3202c", "umb2": "#f2ead8"}, [
        *chairs_ring(0, 0, 0.95, 4, "$chair", 0.5, 0.3), sh("circle", [0, 0, 0.55], "$rim", h=0.74), sh("circle", [0, 0, 0.5], "$top", h=0.76),
        sh("circle", [0, 0, 0.08], "$pole", h=1.2), *wedges, sh("circle", [0, 0, 1.7], stroke="$pole", lw=0.05, h=2.3), sh("circle", [0, 0, 0.1], "$pole", h=2.45)],
        cat="Двор", circle=0.55)
    return A


def write_assets():
    path = ROOT / "data" / "objects.json"
    txt = path.read_bytes().decode("utf-8")
    crlf = "\r\n" in txt
    txt = txt.replace("\r\n", "\n")
    # старые rest_* — вырезать (блок лежит перед furn_sofa)
    m1 = re.search(r'\n    "rest_table4": \{', txt)
    m2 = re.search(r'\n    "furn_sofa": \{', txt)
    if not m2:
        sys.exit("objects.json: нет furn_sofa (сначала python tools/mansion.py assets)")
    if m1:
        txt = txt[:m1.start()] + txt[m2.start():]
        m2 = re.search(r'\n    "furn_sofa": \{', txt)
    block = MN.assets_text(make_assets()) + ","
    txt = txt[:m2.start()] + "\n" + block + txt[m2.start():]
    json.loads(txt)
    path.write_bytes((txt.replace("\n", "\r\n") if crlf else txt).encode("utf-8"))
    print(f"data/objects.json: ассетов rest_* — {len(make_assets())}")


# ---------- данные и карта ----------
def venue(P):
    MN.ROOMS, MN.DOORS, MN.EXT_DOORS = ROOMS, DOORS, EXT_DOORS     # build_layout и build_data читают планировку из модуля особняка
    inner, outer, doors, ext = MN.build_layout(P)
    MN.CX, MN.CY, MN.ROT = CENTER[0], CENTER[1], 0.0
    D = MN.build_data(P, inner, outer, doors, ext, "butovo")
    D["building"] = BID
    return D, ext, (inner, outer, doors)


def objects(ext):
    MN.CX, MN.CY, MN.ROT = CENTER[0], CENTER[1], 0.0
    objs = []
    for i, (a, x, y, rot, pr) in enumerate(FURN, 1):
        wx, wy = MN.tr(x, y)
        objs.append({"id": f"o_rest_{i}", "asset": a, "x": MN.r3(wx), "y": MN.r3(wy), "rot": round(rot % 360, 2), "props": pr})
    front = next(e for e in ext if e["kind"] == "front")
    pts = {"rest.gate": (front["x"] + front["nx"] * 5.0, front["y"] + front["ny"] * 5.0)}
    pts.update(STORY_POINTS)
    for i, (key, (x, y)) in enumerate(pts.items(), 1):
        wx, wy = MN.tr(x, y)
        objs.append({"id": f"o_rpt_{i}", "asset": "story_point", "x": MN.r3(wx), "y": MN.r3(wy), "rot": 0, "props": {"story": key}})
    return objs


def clean(doc):
    n0 = len(doc["objects"])
    doc["objects"] = [o for o in doc["objects"] if not (o["id"].startswith("o_rest_") or o["id"].startswith("o_rpt_"))]
    return n0 - len(doc["objects"])


def mansion_json(entry):
    path = ROOT / "data" / "mansion.json"
    D = json.loads(path.read_text(encoding="utf-8"))
    for k, v in MN.STYLE["floors"].items():        # новые покрытия пола (walnut, black_marble…) лежат в STYLE особняка
        D["style"]["floors"].setdefault(k, v)
    D["venues"] = [v for v in D.get("venues", []) if v["id"] != "restaurant"]
    if entry:
        D["venues"].append(entry)
    if not D["venues"]:
        D.pop("venues")
    path.write_text(MN.dump_compact(D), encoding="utf-8")


def cmd_build():
    b, P = footprint()
    D, ext, (inner, outer, doors) = venue(P)
    mansion_json({"id": "restaurant", "map": "butovo", "layout": D})
    write_assets()
    doc, nl, trail = MN.read_butovo()
    bb = next(x for x in doc["buildings"] if x["id"] == BID)
    if not BACKUP.exists():
        BACKUP.write_text(json.dumps({"note": "Старое здание «улица Адмирала Лазарева, 24» до ресторана. Вернуть: python tools/restaurant.py restore",
                                      "building": bb}, ensure_ascii=False, indent=1), encoding="utf-8")
        print("резервная копия старого здания:", BACKUP.relative_to(ROOT))
    clean(doc)
    bb["props"]["service"] = "restaurant"
    bb["props"]["name"] = NAME
    bb["overrides"]["floors"] = 2
    new = objects(ext)
    doc["objects"].extend(new)
    MN.write_butovo(doc, nl, trail)
    print(f"butovo.citymap.json: ресторан на месте {BID}, объектов добавлено: {len(new)}; стен {len(inner)}+{len(outer)}, дверей {len(doors)}+{len(ext)}")


def cmd_restore():
    if not BACKUP.exists():
        sys.exit("нет резервной копии " + str(BACKUP))
    old = json.loads(BACKUP.read_text(encoding="utf-8"))["building"]
    doc, nl, trail = MN.read_butovo()
    i = next(k for k, x in enumerate(doc["buildings"]) if x["id"] == BID)
    doc["buildings"][i] = old
    print("убрано объектов ресторана:", clean(doc))
    MN.write_butovo(doc, nl, trail)
    mansion_json(None)
    print("дом возвращён в прежний вид; из data/mansion.json убран ресторан (ассеты rest_* остаются в каталоге)")


def cmd_preview(path):
    b, P = footprint()
    D, ext, (inner, outer, doors) = venue(P)
    sc = 12
    X = lambda x: x * sc + 45 * sc
    Y = lambda y: y * sc + 35 * sc
    s = [f'<svg xmlns="http://www.w3.org/2000/svg" width="{95 * sc}" height="{75 * sc}" style="background:#fff">']
    s.append('<polygon points="' + " ".join(f"{X(x):.1f},{Y(y):.1f}" for x, y in P) + '" fill="#f4efe4" stroke="#222" stroke-width="2"/>')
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
        s.append(f'<circle cx="{X(x)}" cy="{Y(y)}" r="{4 if a.startswith("rest_patio") else 3}" fill="{"#c0392b" if a.startswith("rest_") else "#06c"}"/>')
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
        cmd_preview(argv[2] if len(argv) > 2 else "restaurant_plan.svg")


if __name__ == "__main__":
    main(sys.argv)
