"""Планы интерьеров и площадок (maps/<карта>.interiors.json) без открытия редактора.

Рисует планы редактор зданий (`python tools/play.py --buildings`, editor/building.html); формат — editor/spec/INTERIORS.md,
каталог стен, проёмов, полов, мебели, лестниц, действий и заготовок триггеров — data/interiors.json. Здесь — то, что удобно из консоли и для проверок:

    python tools/interiors.py butovo list                 # здания и площадки с планом: id, название, уровни, стен / комнат / предметов / лестниц / триггеров
    python tools/interiors.py butovo show b_100119138     # план одного здания или площадки (JSON)
    python tools/interiors.py butovo check                # проверка всех планов по каталогу и карте (код возврата 1 при ошибках)
    python tools/interiors.py butovo check metro_buninskaya
    python tools/interiors.py butovo rm b_100119138       # убрать план (здание снова обычное)
    python tools/interiors.py butovo metro-init           # конструкцию станций метро (концы, вестибюли) из maps/<карта>.metro-ref.json — в план
    python tools/interiors.py butovo metro-init gorchakova --force   # только эту станцию, поверх уже записанной

КАРТА — короткое имя (butovo → citymaps/butovo.citymap.json и maps/butovo.interiors.json) или путь к файлу планов.
Проверка ловит: неизвестные здания, стили стен, проёмы, покрытия, предметы, действия; проёмы вне стены и перекрывающиеся;
двери уже человека; предметы и концы стен вне контура здания; здание без входа; повторяющиеся uid; лестницы в никуда и слишком крутые;
триггеры без действий, с неизвестным событием и ссылками на несуществующие двери, предметы и триггеры; площадки без якоря.
Проходимость комнат и лестниц считает редактор («Проверить»). Только стандартная библиотека Python.
"""
import json
import math
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.stdout.reconfigure(encoding="utf-8")
SECTIONS = ("buildings", "sites")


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
    doc.setdefault("sites", {})
    return p, doc


def load_map(arg):
    p = Path(arg)
    if p.suffix == ".json" and "interiors" in p.name:
        p = ROOT / "citymaps" / (p.name.replace(".interiors.json", "") + ".citymap.json")
    elif p.suffix != ".json":
        p = ROOT / "citymaps" / f"{arg}.citymap.json"
    return json.loads(p.read_text(encoding="utf-8")) if p.exists() else None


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


def levels_of(plan, cat):
    ls = plan.get("levels") or plan.get("floors") or []
    h = cat["levels"]["height_m"]
    return [dict(L, z=L.get("z", i * h)) for i, L in enumerate(ls)]


def check_plan(pid, plan, cat, info, kind, cmap_ids=None):
    err, warn = [], []
    pr = cat["person_r_m"]
    poly = info["poly"] if info else None
    levels = levels_of(plan, cat)
    if kind == "buildings" and info is None:
        err.append("здания нет на карте")
    if kind == "sites":
        an = plan.get("anchor") or {}
        if not (an.get("at") or an.get("metro")):
            err.append("у площадки нет anchor.at (с size) или anchor.metro (с station)")
        elif an.get("at") and not an.get("size"):
            err.append("у площадки с anchor.at нет size")
    if kind == "sites" and plan.get("station"):
        sp = plan["station"]
        if not (plan.get("anchor") or {}).get("metro"):
            err.append("station есть, а anchor.metro нет: конструкция только у станций метро")
        sgs = [e.get("sg") for e in sp.get("ends", [])]
        for e in sp.get("ends", []):
            if e.get("sg") not in (-1, 1):
                err.append("station.ends: sg должен быть −1 или 1")
            if e.get("vestibule"):
                if cmap_ids is not None and e["vestibule"] not in cmap_ids:
                    err.append(f"station.ends: нет дома «{e['vestibule']}» на карте")
                if e.get("door_u") is None or e.get("edge_u") is None:
                    err.append(f"station.ends «{e['vestibule']}»: нужны door_u и edge_u")
                elif abs(e["door_u"] - e["edge_u"]) < 15:
                    err.append(f"station.ends «{e['vestibule']}»: торцы ближе 15 м — это не вестибюль")
                elif e.get("sg") is not None and (e["edge_u"] > 0) != (e["sg"] > 0) and e["edge_u"] != 0:
                    warn.append(f"station.ends «{e['vestibule']}»: sg не совпадает со стороной edge_u")
            elif e.get("hut_u") is None and not e.get("pavilion"):
                warn.append("station.ends: у будки нет hut_u — возьмётся по умолчанию")
        if len(set(sgs)) != len(sgs) and all(e.get("vestibule") is None for e in sp.get("ends", [])):
            err.append("station.ends: два конца-будки на одной стороне")
    if not levels:
        return ["нет levels"], warn
    if plan.get("floor") and plan["floor"] not in cat["floors"]:
        err.append(f"floor: нет покрытия «{plan['floor']}»")
    # uid всех дверей, предметов и триггеров
    uids = {}
    for li, L in enumerate(levels):
        for w in L.get("walls", []):
            for o in w.get("open", []):
                if o.get("uid"):
                    uids.setdefault(o["uid"], []).append("door")
        for it in L.get("items", []):
            if it.get("uid"):
                uids.setdefault(it["uid"], []).append("item")
        for t in L.get("triggers", []):
            if t.get("uid"):
                uids.setdefault(t["uid"], []).append("trigger")
    for u, k in uids.items():
        if len(k) > 1:
            err.append(f"uid «{u}» повторяется ({len(k)} раза)")
    zs = [L["z"] for L in levels]
    if len(set(zs)) != len(zs):
        err.append("два уровня на одной высоте z")
    for li, L in enumerate(levels):
        tag = f"уровень «{L.get('name', li + 1)}»: "
        ground = L["z"] <= 0.2
        entrance = False
        for wi, w in enumerate(L.get("walls", [])):
            if w.get("style") not in cat["walls"]:
                err.append(f"{tag}стена {wi}: нет стиля «{w.get('style')}»")
                continue
            a, b = w["a"], w["b"]
            n = math.hypot(b[0] - a[0], b[1] - a[1])
            if n < 0.05:
                err.append(f"{tag}стена {wi}: нулевой длины")
                continue
            if poly and kind == "buildings":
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
                s0, s1 = o["t"] * n - ww / 2, o["t"] * n + ww / 2
                if s0 < -0.01 or s1 > n + 0.01:
                    err.append(f"{tag}стена {wi}, проём {oi}: выходит за стену (длина {n:.2f} м, ширина проёма {ww} м)")
                if not O["solid"]:
                    if ww < 2 * pr + 0.1:
                        err.append(f"{tag}стена {wi}: «{O['name']}» {ww} м — человек не пройдёт (нужно от {2 * pr + 0.1:.2f} м)")
                    if ground and w["style"] == "outer" and O["draw"] != "window":
                        entrance = True
                elif o.get("uid") or o.get("auto"):
                    warn.append(f"{tag}стена {wi}: окно не может быть управляемой дверью")
                spans.append((s0, s1))
            spans.sort()
            for p, q in zip(spans, spans[1:]):
                if q[0] < p[1] - 0.01:
                    err.append(f"{tag}стена {wi}: проёмы перекрываются")
        for ri, r in enumerate(L.get("rooms", [])):
            if r.get("floor") not in cat["floors"]:
                err.append(f"{tag}комната {ri}: нет покрытия «{r.get('floor')}»")
            x0, y0, x1, y1 = r["rect"]
            if x1 <= x0 or y1 <= y0:
                err.append(f"{tag}комната {ri}: пустой прямоугольник")
        for ii, it in enumerate(L.get("items", [])):
            if it.get("id") not in cat["items"]:
                err.append(f"{tag}предмет {ii}: нет «{it.get('id')}» в каталоге")
            elif poly and kind == "buildings" and not in_poly(poly, it["x"], it["y"]):
                warn.append(f"{tag}предмет {ii} «{it['id']}» вне контура здания")
        for si, st in enumerate(L.get("stairs", [])):
            if st.get("kind") not in cat["stairs"]:
                err.append(f"{tag}лестница {si}: нет вида «{st.get('kind')}»")
                continue
            to = st.get("to")
            if not isinstance(to, int) or not 0 <= to < len(levels) or to == li:
                err.append(f"{tag}лестница {si}: to — несуществующий уровень")
                continue
            run = math.hypot(st["b"][0] - st["a"][0], st["b"][1] - st["a"][1])
            dz = abs(levels[to]["z"] - L["z"])
            if st["kind"] == "stairs" and run < dz * cat["levels"]["min_stairs_run_per_m"] - 0.01:
                warn.append(f"{tag}лестница {si}: слишком крутая (подъём {dz:.1f} м, длина {run:.1f} м)")
            if st.get("w", cat["stairs"][st["kind"]]["w_m"]) < 2 * pr + 0.1:
                err.append(f"{tag}лестница {si}: уже человека")
        for ti, t in enumerate(L.get("triggers", [])):
            nm = t.get("name") or t.get("uid") or f"триггер {ti}"
            if t.get("shape") not in ("rect", "circle") or not t.get(t.get("shape", "rect")):
                err.append(f"{tag}{nm}: нет формы (shape: rect + rect, circle + circle)")
            if t.get("on") not in cat["events"]:
                err.append(f"{tag}{nm}: неизвестное событие «{t.get('on')}»")
            if t.get("who") not in cat["who"]:
                err.append(f"{tag}{nm}: неизвестно, кто запускает («{t.get('who')}»)")
            if t.get("on") == "event" and not t.get("event"):
                err.append(f"{tag}{nm}: не указан сигнал event")
            if not t.get("actions"):
                warn.append(f"{tag}{nm}: нет действий")
            for a in t.get("actions", []):
                A = cat["actions"].get(a.get("do"))
                if A is None:
                    err.append(f"{tag}{nm}: нет действия «{a.get('do')}» в каталоге")
                    continue
                for k, P in A["params"].items():
                    if P["type"] == "ref":
                        v = a.get(k)
                        if not v:
                            err.append(f"{tag}{nm}: «{A['name']}» — не выбран {P['label'].lower()}")
                        elif P["ref"] not in uids.get(v, []):
                            err.append(f"{tag}{nm}: «{A['name']}» ссылается на несуществующий {P['ref']} «{v}»")
                    if P["type"] == "level" and a.get(k) is not None and not 0 <= a[k] < len(levels):
                        err.append(f"{tag}{nm}: нет уровня {a[k]}")
        if kind == "buildings" and ground and not entrance:
            err.append(f"{tag}нет входа: нужна дверь или проём в наружной стене (outer)")
    return err, warn


def main(argv):
    if len(argv) < 3 or argv[2] not in ("list", "show", "check", "rm", "metro-init"):
        print(__doc__)
        return 0 if len(argv) < 2 else 2
    path, doc = load_plans(argv[1])
    cmd, rest = argv[2], argv[3:]
    cmap = load_map(argv[1])
    info = building_info(cmap) if cmap else {}

    def find(pid):
        for sec in SECTIONS:
            if pid in doc[sec]:
                return sec, doc[sec][pid]
        return None, None

    if cmd == "list":
        for sec in SECTIONS:
            for pid, pl in doc[sec].items():
                lv = pl.get("levels") or pl.get("floors") or []
                lab = info.get(pid, {}).get("label", pl.get("name", "?"))
                c = lambda k: sum(len(L.get(k, [])) for L in lv)
                print(f"{pid}  {lab}  [{'здание' if sec == 'buildings' else 'площадка'}]  уровней {len(lv)}  стен {c('walls')}  комнат {c('rooms')}  предметов {c('items')}  лестниц {c('stairs')}  триггеров {c('triggers')}")
        print(f"— зданий: {len(doc['buildings'])}, площадок: {len(doc['sites'])}")
    elif cmd == "show":
        sec, pl = find(rest[0]) if rest else (None, None)
        if pl is None:
            sys.exit("укажи id здания или площадки с планом (см. list)")
        print(json.dumps(pl, ensure_ascii=False, indent=1))
    elif cmd == "metro-init":
        # конструкция станции — данные плана (editor/spec/INTERIORS.md › «Станции метро»): берём ту, что игра сейчас вывела сама
        ref_path = ROOT / "maps" / f"{Path(argv[1]).name.split('.')[0]}.metro-ref.json"
        if not ref_path.exists():
            sys.exit(f"нет {ref_path.name}: сначала node tools/metro_ref.js")
        ref = json.loads(ref_path.read_text(encoding="utf-8"))
        force = "--force" in rest
        want = [x for x in rest if not x.startswith("--")]
        cat = json.loads((ROOT / "data" / "interiors.json").read_text(encoding="utf-8"))
        done = 0
        for st in ref["stations"]:
            if want and st["id"] not in want:
                continue
            sid = "metro_" + st["id"]
            site = doc["sites"].get(sid)
            if site is None:
                site = doc["sites"][sid] = {"name": "Станция " + st["id"], "anchor": {"metro": ref["map"], "station": st["id"]},
                                          "levels": [{"name": "Улица", "z": 0, "walls": [], "rooms": [], "items": [], "stairs": [], "triggers": []},
                                                     {"name": "Платформа", "z": st["z"], "bind": "metro", "walls": [], "rooms": [], "items": [], "stairs": [], "triggers": []}]}
            if "station" in site and not force:
                print(f"  {sid}: конструкция уже в плане (--force — перезаписать)")
                continue
            site["station"] = {"ends": st["spec"]["ends"]}
            done += 1
            print(f"  {sid}: концов {len(st['spec']['ends'])}")
        path.write_text(json.dumps(doc, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
        print(f"— записано станций: {done}")
    elif cmd == "rm":
        if not rest:
            sys.exit("укажи id")
        for pid in rest:
            sec, pl = find(pid)
            if pl is None:
                print(f"нет плана {pid}")
            else:
                del doc[sec][pid]
                print(f"убран план {pid}")
        path.write_text(json.dumps(doc, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    else:
        cat = json.loads((ROOT / "data" / "interiors.json").read_text(encoding="utf-8"))
        ids = rest or [p for sec in SECTIONS for p in doc[sec]]
        bad = 0
        for pid in ids:
            sec, pl = find(pid)
            if pl is None:
                print(f"✖ {pid}: нет плана")
                bad += 1
                continue
            err, warn = check_plan(pid, pl, cat, info.get(pid) if cmap else None, sec, set(info) if cmap else None)
            if not cmap and sec == "buildings":
                warn.append("карта не найдена — контуры не проверены")
            print(("✖" if err else "✔") + f" {pid}  {info.get(pid, {}).get('label', pl.get('name', ''))}")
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
