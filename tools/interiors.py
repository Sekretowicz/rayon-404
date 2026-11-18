"""Планы интерьеров зданий (maps/<карта>.interiors.json) без открытия редактора.

Рисует планы редактор зданий (`python tools/play.py --buildings`, editor/building.html); формат — editor/spec/INTERIORS.md,
каталог стен, проёмов, полов и мебели — data/interiors.json. Здесь — то, что удобно из консоли и для проверок:

    python tools/interiors.py butovo list                 # у каких зданий есть план: id, адрес, этажи, стен / комнат / предметов
    python tools/interiors.py butovo show b_100119138     # план одного здания (JSON)
    python tools/interiors.py butovo check                # проверка всех планов по каталогу и карте (код возврата 1 при ошибках)
    python tools/interiors.py butovo check b_100119138    # проверка одного плана
    python tools/interiors.py butovo rm b_100119138       # убрать план (дом снова обычный)

КАРТА — короткое имя (butovo → citymaps/butovo.citymap.json и maps/butovo.interiors.json) или путь к файлу планов.
Проверка ловит: неизвестные здания, стили стен, проёмы, покрытия и предметы; проёмы вне стены и перекрывающиеся;
двери уже человека; предметы и концы стен вне контура здания; этаж 1 без входа. Проходимость комнат считает редактор («Проверить»).
Только стандартная библиотека Python.
"""
import json
import math
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.stdout.reconfigure(encoding="utf-8")


def plans_path(arg):
    p = Path(arg)
    return p if p.suffix == ".json" else ROOT / "maps" / f"{arg}.interiors.json"


def load_plans(arg):
    p = plans_path(arg)
    if not p.exists():
        sys.exit(f"нет файла планов {p}")
    doc = json.loads(p.read_text(encoding="utf-8"))
    if doc.get("format") != "r404-interiors" or not isinstance(doc.get("buildings"), dict):
        sys.exit(f'{p}: нужен format "r404-interiors" и поле buildings')
    return p, doc


def load_map(arg):
    p = Path(arg)
    if p.suffix == ".json" and "interiors" in p.name:
        p = ROOT / "citymaps" / (p.name.replace(".interiors.json", "") + ".citymap.json")
    elif p.suffix != ".json":
        p = ROOT / "citymaps" / f"{arg}.citymap.json"
    if not p.exists():
        return None
    return json.loads(p.read_text(encoding="utf-8"))


def building_info(cmap):
    """id → {w, d, poly (м, оси дома), floors, label}"""
    types = {t["id"]: t for t in cmap.get("buildingTypes", [])}
    out = {}
    for b in cmap.get("buildings", []):
        t, o, pr = types.get(b.get("typeId"), {}), b.get("overrides", {}), b.get("props", {})
        w, d = o.get("width", t.get("width", 10)), o.get("depth", t.get("depth", 10))
        fp = b.get("footprint")
        poly = [(p["x"] * w, p["y"] * d) for p in fp] if fp and len(fp) >= 3 else [(-w / 2, -d / 2), (w / 2, -d / 2), (w / 2, d / 2), (-w / 2, d / 2)]
        label = pr.get("name") or ", ".join(x for x in (pr.get("addr_street"), pr.get("addr_housenumber")) if x) or b["id"]
        out[b["id"]] = {"w": w, "d": d, "poly": poly, "floors": o.get("floors", t.get("floors", 1)), "label": label}
    return out


def in_poly(poly, x, y):
    c = False
    j = len(poly) - 1
    for i in range(len(poly)):
        (ax, ay), (bx, by) = poly[i], poly[j]
        if (ay > y) != (by > y) and x < (bx - ax) * (y - ay) / (by - ay) + ax:
            c = not c
        j = i
    return c


def edge_dist(poly, x, y):
    best = 1e18
    for i in range(len(poly)):
        (ax, ay), (bx, by) = poly[i], poly[(i + 1) % len(poly)]
        dx, dy = bx - ax, by - ay
        t = max(0, min(1, ((x - ax) * dx + (y - ay) * dy) / ((dx * dx + dy * dy) or 1)))
        best = min(best, math.hypot(x - ax - dx * t, y - ay - dy * t))
    return best


def check_plan(bid, plan, cat, info):
    err, warn = [], []
    pr = cat["person_r_m"]
    if info is None:
        err.append("здания нет на карте")
    floors = plan.get("floors")
    if not isinstance(floors, list) or not floors:
        return ["нет floors"], warn
    if plan.get("floor") and plan["floor"] not in cat["floors"]:
        err.append(f"floor: нет покрытия «{plan['floor']}»")
    for fi, fl in enumerate(floors):
        tag = f"этаж {fl.get('name', fi + 1)}: "
        poly = info["poly"] if info else None
        entrance = False
        for wi, w in enumerate(fl.get("walls", [])):
            if w.get("style") not in cat["walls"]:
                err.append(f"{tag}стена {wi}: нет стиля «{w.get('style')}»")
                continue
            a, b = w["a"], w["b"]
            L = math.hypot(b[0] - a[0], b[1] - a[1])
            if L < 0.05:
                err.append(f"{tag}стена {wi}: нулевой длины")
                continue
            if poly:
                for p in (a, b):
                    if not in_poly(poly, *p) and edge_dist(poly, *p) > 0.3:
                        warn.append(f"{tag}стена {wi}: конец ({p[0]}, {p[1]}) вне контура здания")
            spans = []
            for oi, o in enumerate(w.get("open", [])):
                O = cat["openings"].get(o.get("kind"))
                if O is None:
                    err.append(f"{tag}стена {wi}, проём {oi}: нет вида «{o.get('kind')}»")
                    continue
                ww = o.get("w", O["w_m"])
                if not 0 <= o["t"] <= 1:
                    err.append(f"{tag}стена {wi}, проём {oi}: t вне 0…1")
                s0, s1 = o["t"] * L - ww / 2, o["t"] * L + ww / 2
                if s0 < -0.01 or s1 > L + 0.01:
                    err.append(f"{tag}стена {wi}, проём {oi}: выходит за стену (длина {L:.2f} м, ширина проёма {ww} м)")
                if not O["solid"]:
                    if ww < 2 * pr + 0.1:
                        err.append(f"{tag}стена {wi}: «{O['name']}» {ww} м — человек не пройдёт (нужно от {2 * pr + 0.1:.2f} м)")
                    if fi == 0 and w["style"] == "outer" and O["draw"] != "window":
                        entrance = True
                spans.append((s0, s1))
            spans.sort()
            for p, q in zip(spans, spans[1:]):
                if q[0] < p[1] - 0.01:
                    err.append(f"{tag}стена {wi}: проёмы перекрываются")
        for ri, r in enumerate(fl.get("rooms", [])):
            if r.get("floor") not in cat["floors"]:
                err.append(f"{tag}комната {ri}: нет покрытия «{r.get('floor')}»")
            x0, y0, x1, y1 = r["rect"]
            if x1 <= x0 or y1 <= y0:
                err.append(f"{tag}комната {ri}: пустой прямоугольник")
        for ii, it in enumerate(fl.get("items", [])):
            if it.get("id") not in cat["items"]:
                err.append(f"{tag}предмет {ii}: нет «{it.get('id')}» в каталоге")
            elif poly and not in_poly(poly, it["x"], it["y"]):
                warn.append(f"{tag}предмет {ii} «{it['id']}» вне контура здания")
        if fi == 0 and not entrance:
            err.append(f"{tag}нет входа: нужна дверь или проём в наружной стене (outer)")
    return err, warn


def main(argv):
    if len(argv) < 3 or argv[2] not in ("list", "show", "check", "rm"):
        print(__doc__)
        return 0 if len(argv) < 2 else 2
    path, doc = load_plans(argv[1])
    cmd, rest = argv[2], argv[3:]
    cmap = load_map(argv[1])
    info = building_info(cmap) if cmap else {}
    if cmd == "list":
        for bid, pl in doc["buildings"].items():
            fl = pl["floors"]
            lab = info.get(bid, {}).get("label", "?")
            print(f"{bid}  {lab}  этажей {len(fl)}  стен {sum(len(f.get('walls', [])) for f in fl)}  комнат {sum(len(f.get('rooms', [])) for f in fl)}  предметов {sum(len(f.get('items', [])) for f in fl)}")
        print(f"— планов: {len(doc['buildings'])}")
    elif cmd == "show":
        if not rest or rest[0] not in doc["buildings"]:
            sys.exit("укажи id здания с планом (см. list)")
        print(json.dumps(doc["buildings"][rest[0]], ensure_ascii=False, indent=1))
    elif cmd == "rm":
        if not rest:
            sys.exit("укажи id здания")
        for bid in rest:
            if doc["buildings"].pop(bid, None) is None:
                print(f"нет плана {bid}")
            else:
                print(f"убран план {bid}")
        path.write_text(json.dumps(doc, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    else:
        cat = json.loads((ROOT / "data" / "interiors.json").read_text(encoding="utf-8"))
        ids = rest or list(doc["buildings"])
        bad = 0
        for bid in ids:
            if bid not in doc["buildings"]:
                print(f"✖ {bid}: нет плана")
                bad += 1
                continue
            err, warn = check_plan(bid, doc["buildings"][bid], cat, info.get(bid) if cmap else None)
            if not cmap:
                warn.append("карта не найдена — контуры не проверены")
            print(("✖" if err else "✔") + f" {bid}  {info.get(bid, {}).get('label', '')}")
            for e in err:
                print("   ошибка:", e)
            for w in warn:
                print("   ⚠", w)
            bad += bool(err)
        print(f"— проверено {len(ids)}, с ошибками {bad}")
        return 1 if bad else 0
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
