"""Самара: сопоставить POI из OpenStreetMap (магазины, автосервисы…) со зданиями карты samara и расставить их.

    python tools/samara_poi.py poi.json analyze            # кандидаты: магазины, мастерские, склады (ничего не пишет)
    python tools/samara_poi.py poi.json apply [--dry]      # назначить props.service / name / shop и расставить интерьер магазинов
    ... --map samara_city --bbox S W N E --scale 3          # другая карта/границы; --scale — во сколько раз больше лимиты (магазины, мастерские, склады)

poi.json — ответ Overpass (out center) по тому же bbox, что у карты; границы — BBOX ниже (как <bounds> у osm2citymap).
Выбор детерминированный. Стандартная библиотека.
"""
import json
import math
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import stores as S
from osm2citymap import Proj

BBOX = (53.1840, 50.0870, 53.2060, 50.1230)   # minlat, minlon, maxlat, maxlon
MAP = "samara"
SCALE = 1
def opt(k, n=1):
    if k in sys.argv:
        i = sys.argv.index(k)
        return sys.argv[i + 1:i + 1 + n]
if opt("--map"):
    MAP = opt("--map")[0]
if opt("--bbox", 4):
    BBOX = tuple(map(float, opt("--bbox", 4)))
if opt("--scale"):
    SCALE = float(opt("--scale")[0])
PY = [sys.executable]
T = Path(__file__).parent

# что считаем магазином с интерьером (чем меньше число — тем раньше берём) и сколько на карту
STORE_SHOPS = {"supermarket": 0, "mall": 0, "department_store": 0, "convenience": 1, "doityourself": 1, "electronics": 2,
               "furniture": 2, "clothes": 3, "alcohol": 3, "bakery": 3, "shoes": 3, "houseware": 3}
ANNEX_SHOPS = {"supermarket", "convenience", "doityourself", "mall"}   # в жилом доме — пристройка (stores.py annex)
MAX_ANNEX = int(18 * SCALE)
STORE_BUILDINGS = {"retail", "commercial", "supermarket", "yes", None}
MAX_STORES, STORE_GAP = int(30 * SCALE), 70
GARAGE_BUILDINGS = {"garages", "garage", "industrial", "warehouse", "service", "yes", "commercial", "retail", None}


def load():
    M = S.Map(MAP)
    return M, json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))["elements"]


def poi_xy(P, e):
    lat, lon = (e["lat"], e["lon"]) if "lat" in e else (e["center"]["lat"], e["center"]["lon"])
    return P(lat, lon)


def host(M, polys, x, y):
    """Здание, в котором лежит точка (самое мелкое), иначе ближайшее не дальше 8 м."""
    best, ba = None, 1e18
    for b, Q, A, bb in polys:
        if bb[0] - 1 <= x <= bb[2] + 1 and bb[1] - 1 <= y <= bb[3] + 1 and S.in_poly(Q, x, y) and A < ba:
            best, ba = b, A
    if best:
        return best
    bd = 8
    for b, Q, A, bb in polys:
        if bb[0] - 8 <= x <= bb[2] + 8 and bb[1] - 8 <= y <= bb[3] + 8:
            d = min(S.seg_d(x, y, Q[i], Q[(i + 1) % len(Q)]) for i in range(len(Q)))
            if d < bd:
                best, bd = b, d
    return best


def prepare():
    M, els = load()
    P = Proj(*BBOX)
    polys = []
    for b in M.doc["buildings"]:
        Q = M.poly(b)
        xs, ys = [p[0] for p in Q], [p[1] for p in Q]
        polys.append((b, Q, S.area(Q), (min(xs), min(ys), max(xs), max(ys))))
    return M, els, P, polys


def rect_info(Q):
    r = S.mrect(Q)
    A = S.area(Q)
    return A, max(r[1], r[2]), min(r[1], r[2]), A / r[0]


def pick(M, els, P, polys):
    by_b = {}
    for e in els:
        t = e.get("tags", {})
        x, y = poi_xy(P, e)
        if not (0 < x < P.width and 0 < y < P.height):
            continue
        b = host(M, polys, x, y)
        by_b.setdefault(b["id"] if b else None, []).append((e, t, x, y))
    stores, taken = [], []
    cand = []
    for b, Q, A, bb in polys:
        pr = b.get("props", {})
        if pr.get("osm_building") not in STORE_BUILDINGS:
            continue
        pois = [p for p in by_b.get(b["id"], []) if p[1].get("shop") in STORE_SHOPS]
        if not pois:
            continue
        a, L, W, fill = rect_info(Q)
        if not (150 <= a <= 6000 and W >= 9 and fill >= (.8 if pr.get('osm_building') in ('commercial', 'retail', 'supermarket') else .93)):
            continue
        pois.sort(key=lambda p: (STORE_SHOPS[p[1]["shop"]], "name" not in p[1]))
        e, t, x, y = pois[0]
        cand.append((STORE_SHOPS[t["shop"]], -a, b["id"], t, (b["x"], b["y"])))
    cand.sort(key=lambda c: (c[0], c[1]))
    for pr_, na, bid, t, xy in cand:
        if len(stores) >= MAX_STORES:
            break
        if any(math.hypot(xy[0] - q[0], xy[1] - q[1]) < STORE_GAP for q in taken):
            continue
        taken.append(xy)
        stores.append((bid, t.get("name"), t.get("shop"), -na))
    annex = []
    for bid, lst in by_b.items():
        b = M.by.get(bid)
        if not b or bid in {c[2] for c in cand} or b.get("props", {}).get("osm_building") not in ("apartments", "residential", "house", None):
            continue
        pois = [p for p in lst if p[1].get("shop") in ANNEX_SHOPS]
        if not pois:
            continue
        a, L, W, fill = rect_info(M.poly(b))
        if not (300 <= a <= 3000 and W >= 13 and fill >= .75):
            continue
        pois.sort(key=lambda p: (STORE_SHOPS[p[1]["shop"]], "name" not in p[1]))
        annex.append((STORE_SHOPS[pois[0][1]["shop"]], -a, bid, pois[0][1], (b["x"], b["y"])))
    annex.sort(key=lambda c: (c[0], c[1]))
    ann = []
    for pr_, na, bid, t, xy in annex:
        if len(ann) >= MAX_ANNEX:
            break
        if any(math.hypot(xy[0] - q[0], xy[1] - q[1]) < STORE_GAP for q in taken):
            continue
        taken.append(xy)
        ann.append((bid, t.get("name"), t.get("shop"), -na))
    return by_b, stores, ann


def workshops(M, els, P, polys, by_b, used):
    """Мастерские (repaint): рядом с POI автосервиса, иначе — гаражи/промзона; склады (burglar) — подальше от мастерских."""
    repair = [poi_xy(P, e) for e in els if e.get("tags", {}).get("shop") == "car_repair" or e.get("tags", {}).get("craft") == "car_repair"
              or e.get("tags", {}).get("amenity") in ("car_wash",)]
    cands = []
    for b, Q, A, bb in polys:
        pr = b.get("props", {})
        if b["id"] in used or pr.get("osm_building") not in GARAGE_BUILDINGS or pr.get("service"):
            continue
        a, L, W, fill = rect_info(Q)
        if not (110 <= a <= 1500 and W >= 8.5 and L >= 11.5 and fill >= .93):
            continue
        if pr.get("addr_housenumber") and pr.get("osm_building") in (None, "yes") and "name" not in pr:
            pass
        cx, cy = b["x"], b["y"]
        near_rep = min([math.hypot(cx - rx, cy - ry) for rx, ry in repair] or [1e9])
        score = (0 if pr.get("osm_building") in ("garages", "garage", "service") else 1 if pr.get("osm_building") == "industrial" else 2)
        cands.append((near_rep > 120, score, near_rep, a, b["id"], (cx, cy), pr.get("osm_building")))
    cands.sort()
    chosen = []
    for far, score, nr, a, bid, xy, kind in cands:
        if len(chosen) >= int(3 * SCALE):
            break
        if any(math.hypot(xy[0] - q[1][0], xy[1] - q[1][1]) < 500 for q in chosen):
            continue
        chosen.append((bid, xy, kind, round(nr)))
    dep = []
    ind = sorted([c for c in cands if c[6] in ("industrial", "warehouse", "garages") and c[4] not in {q[0] for q in chosen} and c[3] >= 250], key=lambda c: -c[3])
    for far, score, nr, a, bid, xy, kind in ind:
        if len(dep) >= max(2, int(2 * SCALE)):
            break
        if all(math.hypot(xy[0] - q[0], xy[1] - q[1]) > 400 for q in [c[1] for c in chosen] + [d[1] for d in dep]):
            dep.append((bid, xy, kind, round(a)))
    return chosen, dep


def run(*args):
    r = subprocess.run(PY + [str(T / args[0])] + list(args[1:]), capture_output=True, text=True, encoding="utf-8")
    return (r.stdout + r.stderr).strip()


def main():
    if len(sys.argv) < 3 or sys.argv[2] not in ("analyze", "apply"):
        sys.exit(__doc__)
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    M, els, P, polys = prepare()
    by_b, stores, ann = pick(M, els, P, polys)
    used = {s[0] for s in stores} | {s[0] for s in ann}
    rep, dep = workshops(M, els, P, polys, by_b, used)
    print(f"магазины ({len(stores)}):")
    for s in stores:
        print("  ", s)
    print(f"пристройки ({len(ann)}):")
    for s_ in ann:
        print("  ", s_)
    print("мастерские:", rep)
    print("склады:", dep)
    if sys.argv[2] == "analyze":
        return
    dry = "--dry" in sys.argv
    if dry:
        return
    ids = [s[0] for s in stores]
    print(run("stores.py", "mark", MAP, *ids, "--no-build"))
    for bid, name, shop, a in stores:
        sets = [f"props.shop={shop}"] + ([f"props.name={name}"] if name else [])
        print(run("mapedit.py", MAP, "set", bid, *sets, "--no-build"))
    print(run("stores.py", "fill", MAP, *ids, "--no-build"))
    for bid, name, shop, a in ann:
        out = run("stores.py", "annex", MAP, bid, "--no-build")
        print(out.splitlines()[-2:] if out else out)
        sid = "b_store_" + bid[2:]
        sets = [f"props.shop={shop}"] + ([f"props.name={name}"] if name else [])
        print(run("mapedit.py", MAP, "set", sid, *sets, "--no-build")[-120:])
    for bid, xy, kind, nr in rep:
        print(run("mapedit.py", MAP, "set", bid, "props.service=repaint", "--no-build"))
    for bid, xy, kind, a in dep:
        print(run("mapedit.py", MAP, "set", bid, "props.service=burglar", "--no-build"))


main()
