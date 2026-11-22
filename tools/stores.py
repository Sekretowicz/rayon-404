"""Магазины с интерьером: найти на карте, отделить пристройки от жилых домов, расставить типовой интерьер.

    python tools/stores.py scan butovo                       # отдельные магазины и пристройки-«крылья» жилых домов с габаритами
    python tools/stores.py carve butovo <дом> <N>            # отделить N-е крыло дома (номер — из scan) в отдельный магазин
    python tools/stores.py split butovo <дом> <прямоугольник>   # в OSM магазин — отдельный прямоугольник, лежащий внутри контура дома: вырезать его из дома и сделать магазином
    python tools/stores.py annex butovo <дом> [--len 46] [--depth 16] [--at center|start|end] [--shop <магазин>] [--side w|e|n|s|nw…] [--inside] [--box]   # типовая пристройка (--side — с какой стороны дома по сторонам света; --inside — магазин вырезается из толщины дома, а не пристраивается снаружи; --box — дом берётся целиком по минимальному прямоугольнику контура): дом → прямоугольник, магазин-прямоугольник вплотную к длинной стене, вход к дороге (--shop: магазин уже есть, только выпрямить дом)
    python tools/stores.py mark butovo <здание…>             # здание карты — магазин с интерьером (props.service=store, дверь к дороге)
    python tools/stores.py unmark butovo <магазин…>          # снять признак магазина и убрать интерьер
    python tools/stores.py fill butovo <магазин…|all> [--class small|medium|large]   # расставить стеллажи, кассы, холодильники
    python tools/stores.py clear butovo <магазин…|all>       # убрать интерьер (объекты props.store_of = id магазина)
    python tools/stores.py plan <ширина> <глубина> [--class medium] [--door 0.5]    # схема интерьера в тексте, карту не трогает

Игра: js/stores.js (стены, дверь, пол, крыша), правила и числа — data/objects.json › stores, ассеты — категория «Магазин».
Интерьер — обычные объекты карты (props.store_of), поэтому видны и правятся в редакторе. --dry — не записывать, --no-build — не пересобирать maps/<карта>.js.
Только стандартная библиотека Python.
"""
import json
import math
import sys

from _textedit import DATA
import objects as O

# ---------- геометрия ----------
def rot_pt(x, y, ang):
    c, s = math.cos(ang), math.sin(ang)
    return (x * c - y * s, x * s + y * c)


def world_poly(b, bt):
    o = b.get("overrides") or {}
    t = bt.get(b["typeId"], {})
    w, h = o.get("width", t.get("width", 10)), o.get("depth", t.get("depth", 10))
    fp = b.get("footprint") or [{"x": -.5, "y": -.5}, {"x": .5, "y": -.5}, {"x": .5, "y": .5}, {"x": -.5, "y": .5}]
    a = math.radians(b.get("rot", 0))
    return [tuple(map(sum, zip((b["x"], b["y"]), rot_pt(p["x"] * w, p["y"] * h, a)))) for p in fp]


def area(P):
    return abs(sum(P[i][0] * P[(i + 1) % len(P)][1] - P[(i + 1) % len(P)][0] * P[i][1] for i in range(len(P)))) / 2


def mrect(P):
    """Минимальный по площади прямоугольник: (площадь, длина, ширина, угол рад) — ось u вдоль первой стороны."""
    best = None
    for i in range(len(P)):
        x0, y0 = P[i]
        x1, y1 = P[(i + 1) % len(P)]
        L = math.hypot(x1 - x0, y1 - y0)
        if L < .1:
            continue
        ux, uy = (x1 - x0) / L, (y1 - y0) / L
        us = [(p[0] - x0) * ux + (p[1] - y0) * uy for p in P]
        vs = [-(p[0] - x0) * uy + (p[1] - y0) * ux for p in P]
        w, h = max(us) - min(us), max(vs) - min(vs)
        if best is None or w * h < best[0]:
            best = (w * h, w, h, math.atan2(uy, ux))
    return best


def in_poly(P, x, y):
    c = False
    for i in range(len(P)):
        a, b = P[i], P[i - 1]
        if (a[1] > y) != (b[1] > y) and x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]:
            c = not c
    return c


def seg_d(px, py, a, b):
    dx, dy = b[0] - a[0], b[1] - a[1]
    L = dx * dx + dy * dy
    t = 0 if L == 0 else max(0, min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / L))
    return math.hypot(px - a[0] - t * dx, py - a[1] - t * dy)


def to_frame(P, ang):
    return [rot_pt(x, y, -ang) for x, y in P]


def from_frame(P, ang):
    return [rot_pt(x, y, ang) for x, y in P]


def wings(P, step=1.0, ang=None):
    """Раскладка контура на крупнейшие прямоугольники (в осях минимального прямоугольника или заданного угла ang).
    Возвращает (ang, [(u0, v0, u1, v1), …]) — первый — тело дома, остальные — «крылья»."""
    if ang is None:
        ang = mrect(P)[3]
    Q = to_frame(P, ang)
    x0, y0 = min(p[0] for p in Q), min(p[1] for p in Q)
    nx, ny = int((max(p[0] for p in Q) - x0) / step) + 1, int((max(p[1] for p in Q) - y0) / step) + 1
    g = [[in_poly(Q, x0 + (i + .5) * step, y0 + (j + .5) * step) for i in range(nx)] for j in range(ny)]
    out = []
    for _ in range(5):
        best, h = (0, 0, 0, 0, 0), [0] * nx
        for j in range(ny):
            for i in range(nx):
                h[i] = h[i] + 1 if g[j][i] else 0
            st = []
            for i in range(nx + 1):
                cur = h[i] if i < nx else 0
                s = i
                while st and st[-1][1] >= cur:
                    s, hh = st.pop()
                    if hh * (i - s) > best[0]:
                        best = (hh * (i - s), s, j - hh + 1, i - s, hh)

                st.append((s, cur))
        a, i0, j0, w, hh = best
        if a < 60:
            break
        for j in range(j0, j0 + hh):
            for i in range(i0, i0 + w):
                g[j][i] = False
        out.append((x0 + i0 * step, y0 + j0 * step, x0 + (i0 + w) * step, y0 + (j0 + hh) * step))
    return ang, out


def clip_half(P, axis, c, keep_ge):
    """Отсечение контура линией axis=c (0 — x, 1 — y); keep_ge — оставить часть с координатой >= c."""
    res = []
    for i in range(len(P)):
        a, b = P[i - 1], P[i]
        ia, ib = (a[axis] >= c) == keep_ge, (b[axis] >= c) == keep_ge
        if ia != ib:
            t = (c - a[axis]) / (b[axis] - a[axis])
            res.append((a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t))
        if ib:
            res.append(b)
    return res


# ---------- карта ----------
class Map:
    def __init__(self, name):
        self.path = O.map_path(name)
        self.text = O.read(self.path)
        self.doc = json.loads(self.text)
        self.bt = {t["id"]: t for t in self.doc["buildingTypes"]}
        self.by = {b["id"]: b for b in self.doc["buildings"]}

    def poly(self, b):
        return world_poly(b, self.bt)

    def save(self, flags):
        if not self.doc.get("objects"):
            self.doc.pop("objects", None)
        O.save(self.path, self.doc, self.text, flags)


def road_pts(doc):
    out = []
    for r in doc["roads"]:
        if r.get("preset") in O.CAR_PRESETS and r.get("preset") != "lane":
            out.append([(p["x"], p["y"]) for p in r["points"]])
    return out


def near_road(doc_roads, x, y):
    best = 1e9
    for pts in doc_roads:
        for i in range(len(pts) - 1):
            best = min(best, seg_d(x, y, pts[i], pts[i + 1]))
    return best


def make_record(base, bid, type_id, P, rot_deg, floors, props):
    """Запись здания по контуру P (мир, м) в осях rot_deg: прямоугольник-рамка + footprint в долях."""
    a = math.radians(rot_deg)
    L = [rot_pt(x, y, -a) for x, y in P]
    x0, x1, y0, y1 = min(p[0] for p in L), max(p[0] for p in L), min(p[1] for p in L), max(p[1] for p in L)
    w, d = x1 - x0, y1 - y0
    cx, cy = rot_pt((x0 + x1) / 2, (y0 + y1) / 2, a)
    rec = {"id": bid, "typeId": type_id, "x": round(cx, 2), "y": round(cy, 2), "rot": round(rot_deg, 2),
           "overrides": {"width": round(w, 2), "depth": round(d, 2), "floors": floors},
           "props": props}
    rec["footprint"] = [{"x": round((p[0] - (x0 + x1) / 2) / w, 4), "y": round((p[1] - (y0 + y1) / 2) / d, 4)} for p in L]
    return rec, w, d


# ---------- scan ----------
def scan(M):
    doc = M.doc
    print("== Отдельные магазины (retail / commercial / supermarket / shop=…)")
    rows = []
    for b in doc["buildings"]:
        pr = b.get("props", {})
        if pr.get("osm_building") in ("retail", "commercial", "supermarket") or pr.get("shop"):
            P = M.poly(b)
            r = mrect(P)
            A = area(P)
            fl = (b.get("overrides") or {}).get("floors")
            rows.append((A, b["id"], f'{pr.get("addr_street", "")} {pr.get("addr_housenumber", "")}'.strip(), pr.get("name", ""), pr.get("shop", ""), fl, r[1], r[2], A / r[0]))
    for A, i, ad, nm, sh, fl, w, d, fill in sorted(rows, reverse=True):
        if A < 150:
            continue
        print(f"  {i:16} {A:6.0f} м²  {max(w, d):5.1f}×{min(w, d):5.1f}  заполн. {fill:.2f}  эт. {fl}  {sh:11} {ad} {nm}")
    print("\n== Пристройки-«крылья» жилых домов (кандидаты; ширина и длина — по осям крыла)")
    n = 0
    for b in doc["buildings"]:
        pr = b.get("props", {})
        if pr.get("osm_building") != "apartments":
            continue
        P = M.poly(b)
        ang, rs = wings(P)
        if len(rs) < 2:
            continue
        main = rs[0]
        found = []
        for k, r in enumerate(rs[1:], 2):
            w, d = r[2] - r[0], r[3] - r[1]
            touch = (max(r[0], main[0]) - min(r[2], main[2]) <= 1.5) and (max(r[1], main[1]) - min(r[3], main[3]) <= 1.5)
            if min(w, d) >= 8 and 150 <= w * d <= 900 and 14 <= max(w, d) <= 60 and touch:
                found.append((k, w, d))
        if found:
            n += 1
            fl = (b.get("overrides") or {}).get("floors")
            print(f"  {b['id']:16} {pr.get('addr_street', '')} {pr.get('addr_housenumber', '')} ({fl} эт.): " + ";  ".join(f"№{k}: {max(w, d):.0f}×{min(w, d):.0f} м" for k, w, d in found))
    print(f"  — домов с кандидатами: {n}")


# ---------- carve ----------
def carve(M, apt_id, k, flags):
    b = M.by[apt_id]
    P = M.poly(b)
    ang, rs = wings(P)
    if k < 2 or k > len(rs):
        sys.exit(f"у дома {len(rs)} прямоугольников, крыло — номер 2…{len(rs)}")
    main, r = rs[0], rs[k - 1]
    gx = max(r[0] - main[2], main[0] - r[2])
    gy = max(r[1] - main[3], main[1] - r[3])
    axis = 0 if gx >= gy else 1                       # вдоль какой оси крыло отодвинуто от тела
    ahead = (r[axis] + r[axis + 2]) / 2 > (main[axis] + main[axis + 2]) / 2
    line = (r[axis] if ahead else r[axis + 2])
    Q = to_frame(P, ang)
    shop_q, rest_q = clip_half(Q, axis, line, ahead), clip_half(Q, axis, line, not ahead)
    rest = from_frame(rest_q, ang)
    A0, A1c, A2 = area(P), area(shop_q), area(rest)
    ra = (r[2] - r[0]) * (r[3] - r[1])
    if A1c < 0.9 * ra or abs(A0 - A1c - A2) > 0.02 * A0:
        sys.exit(f"крыло не отделяется одной прямой линией (площади {A0:.0f} = {A1c:.0f} + {A2:.0f}); задайте границу вручную в редакторе")
    # магазин — чистый прямоугольник крыла; выступы контура за его пределами (ступени, лестничные клетки) отбрасываются
    shop = from_frame([(r[0], r[1]), (r[2], r[1]), (r[2], r[3]), (r[0], r[3])], ang)
    A1 = ra
    pr = dict(b.get("props", {}))
    rot0 = b.get("rot", 0)
    sid = "b_store_" + apt_id.replace("b_", "")
    sh_rect = (0, 0, 0, ang)
    sprops = {"osm_building": "retail", "service": "store"}
    for key in ("addr_street", "addr_housenumber"):
        if pr.get(key):
            sprops[key] = pr[key]
    srec, w, d = make_record(b, sid, "bt_shop", shop, math.degrees(sh_rect[3]) % 360, 1, sprops)
    mrec, _, _ = make_record(b, apt_id, b["typeId"], rest, rot0, (b.get("overrides") or {}).get("floors"), pr)
    old_fill = pr.get("footprint_fill")
    mrec["overrides"] = {**(b.get("overrides") or {}), **{kk: vv for kk, vv in mrec["overrides"].items() if kk != "floors"}}
    if old_fill is not None:
        pr["footprint_fill"] = round(area(rest) / (mrec["overrides"]["width"] * mrec["overrides"]["depth"]), 3)
    b.clear()
    b.update(mrec)
    M.doc["buildings"].append(srec)
    M.by[sid] = srec
    print(f"отделено: {sid} — {max(w, d):.1f}×{min(w, d):.1f} м ({A1:.0f} м²), у дома {apt_id} осталось {A2:.0f} м²")
    return sid


def split(M, apt_id, shop_id, flags):
    """В OSM пристройка часто — отдельный прямоугольник, лежащий внутри контура дома (контур дома «слит» с ней).
    Вырезаем прямоугольник из дома одной линией вдоль его стороны, прямоугольник делаем магазином."""
    b, sb = M.by[apt_id], M.by[shop_id]
    P, R = M.poly(b), M.poly(sb)
    ang = mrect(R)[3]
    Qp, Qr = to_frame(P, ang), to_frame(R, ang)
    v0, v1 = min(p[1] for p in Qr), max(p[1] for p in Qr)
    up, dn = clip_half(Qp, 1, v1, True), clip_half(Qp, 1, v0, False)
    keep = up if area(up) >= area(dn) else dn
    A0, A1, Ar = area(P), area(keep), area(R)
    if not (0.75 * Ar <= A0 - A1 <= 1.3 * Ar):
        sys.exit(f"прямоугольник не вырезается одной линией: убирается {A0 - A1:.0f} м², прямоугольник {Ar:.0f} м²")
    rest = from_frame(keep, ang)
    pr = dict(b.get("props", {}))
    rec, w, d = make_record(b, apt_id, b["typeId"], rest, b.get("rot", 0), (b.get("overrides") or {}).get("floors"), pr)
    if "footprint_fill" in pr:
        pr["footprint_fill"] = round(A1 / (rec["overrides"]["width"] * rec["overrides"]["depth"]), 3)
    rec["overrides"] = {**(b.get("overrides") or {}), **{k: v for k, v in rec["overrides"].items() if k != "floors"}}
    b.clear()
    b.update(rec)
    sp = sb.setdefault("props", {})
    sp.update({"osm_building": "retail", "service": "store"})
    for key in ("addr_street", "addr_housenumber"):
        if pr.get(key) and not sp.get(key):
            sp[key] = pr[key]
    sb["typeId"] = "bt_shop"
    sb.setdefault("overrides", {})["floors"] = 1
    print(f"вырезано {A0 - A1:.0f} м² из дома {apt_id}; магазин {shop_id}: {max(w, d):.0f}")
    return shop_id


# ---------- типовая пристройка: прямоугольный дом + магазин-прямоугольник вдоль его длинной стены ----------
def best_rect(P):
    """Крупнейший прямоугольник внутри контура; оси — вдоль одной из его сторон. (ang, u0, v0, u1, v1)."""
    angs = []
    for i in range(len(P)):
        a = math.atan2(P[(i + 1) % len(P)][1] - P[i][1], P[(i + 1) % len(P)][0] - P[i][0])
        if math.hypot(P[(i + 1) % len(P)][0] - P[i][0], P[(i + 1) % len(P)][1] - P[i][1]) >= 8 and all(abs(math.remainder(a - q, math.pi / 2)) > .02 for q in angs):
            angs.append(a)
    best = None
    for a in angs or [mrect(P)[3]]:
        _, rs = wings(P, 1.0, a)
        if rs:
            r = rs[0]
            ar = (r[2] - r[0]) * (r[3] - r[1])
            if best is None or ar > best[0]:
                best = (ar, a, r)
    return (best[1],) + tuple(best[2])


def rect_poly(ang, u0, v0, u1, v1):
    return from_frame([(u0, v0), (u1, v0), (u1, v1), (u0, v1)], ang)


def poly_clash(Q, others, roads, clear):
    """Пересекает ли контур Q другие здания или подходит ли к осям дорог ближе clear (м)."""
    xs, ys = [p[0] for p in Q], [p[1] for p in Q]
    n = len(Q)
    cen = (sum(xs) / n, sum(ys) / n)
    pts = []
    for i in range(n):
        a, b = Q[i], Q[(i + 1) % n]
        k = max(1, int(math.hypot(b[0] - a[0], b[1] - a[1]) / 1.5))
        pts += [(a[0] + (b[0] - a[0]) * j / k, a[1] + (b[1] - a[1]) * j / k) for j in range(k)]
    for O_ in others:
        if max(p[0] for p in O_) < min(xs) or min(p[0] for p in O_) > max(xs) or max(p[1] for p in O_) < min(ys) or min(p[1] for p in O_) > max(ys):
            continue
        if any(in_poly(O_, *p) for p in pts + [cen]) or any(in_poly(Q, *p) for p in O_):
            return "здание"
    for path, w in roads:
        for p in pts + [cen]:
            if any(seg_d(p[0], p[1], path[i], path[i + 1]) < w / 2 + clear for i in range(len(path) - 1)):
                return "дорога"
    return None


def car_roads(doc):
    out = []
    for r in doc["roads"]:
        if r.get("preset") in O.CAR_PRESETS:
            out.append(([(p["x"], p["y"]) for p in r["points"]], r.get("width") or 6))
    return out


COMPASS = {"n": (0, -1), "s": (0, 1), "w": (-1, 0), "e": (1, 0), "nw": (-.7071, -.7071), "ne": (.7071, -.7071), "sw": (-.7071, .7071), "se": (.7071, .7071)}


def annex(M, house_id, opts, flags):
    """Дом — прямоугольник (крупнейший вписанный в контур), магазин — прямоугольник вплотную к его длинной стене,
    вход в магазин с дальней от дома длинной стороны, к дороге (как на Лазарева, 62)."""
    b = M.by[house_id]
    P = M.poly(b)
    ang, u0, v0, u1, v1 = best_rect(P)
    if opts.get("box"):                              # дом целиком — минимальный прямоугольник контура (ступени и выступы отбрасываются)
        ang = mrect(P)[3]
        Fq = to_frame(P, ang)
        u0, u1, v0, v1 = min(q[0] for q in Fq), max(q[0] for q in Fq), min(q[1] for q in Fq), max(q[1] for q in Fq)
    hw, hd = u1 - u0, v1 - v0
    pr = dict(b.get("props", {}))
    if "footprint_fill" in pr:
        pr["footprint_fill"] = 1.0
    floors = (b.get("overrides") or {}).get("floors")
    shop_id = opts.get("shop")
    sid = shop_id or "b_store_" + house_id.replace("b_", "")
    roads_all = car_roads(M.doc)
    roads = road_pts(M.doc)
    rec, w, d = make_record(b, house_id, b["typeId"], rect_poly(ang, u0, v0, u1, v1), math.degrees(ang) % 360, floors, pr)
    rec.pop("footprint", None)
    rec["overrides"] = {**(b.get("overrides") or {}), **{k: v for k, v in rec["overrides"].items() if k != "floors"}}
    others = [M.poly(o) for o in M.doc["buildings"] if o["id"] not in (house_id, sid) and abs(o["x"] - b["x"]) < 250 and abs(o["y"] - b["y"]) < 250]
    # остальные крупные части контура (ступени дома) — отдельными прямоугольными секциями, чтобы дом не «усох»
    secs = []
    rs = [] if opts.get("box") else wings(P, 1.0, ang)[1]
    for k, r in enumerate(rs[1:], 2):
        sw_, sd_ = r[2] - r[0], r[3] - r[1]
        mr = rs[0]
        touch = max(r[0] - mr[2], mr[0] - r[2]) <= 1.5 and max(r[1] - mr[3], mr[1] - r[3]) <= 1.5      # секция примыкает к телу дома
        if sw_ * sd_ >= 400 and min(sw_, sd_) >= 12 and touch:
            sr, _, _ = make_record(b, f"{house_id}_s{k}", b["typeId"], rect_poly(ang, *r), math.degrees(ang) % 360, floors, {k_: v_ for k_, v_ in pr.items() if k_ not in ("addr_street", "addr_housenumber")})
            sr.pop("footprint", None)
            sr["overrides"] = {**(b.get("overrides") or {}), **{k_: v_ for k_, v_ in sr["overrides"].items() if k_ != "floors"}}
            secs.append(sr)
    if shop_id:                                      # магазин уже есть — только выпрямляем дом
        b.clear()
        b.update(rec)
        for sr in secs:
            M.doc["buildings"].append(sr)
            M.by[sr["id"]] = sr
        print(f"дом {house_id}: прямоугольник {max(w, d):.1f}×{min(w, d):.1f} м (+{len(secs)} секц.; контур был {area(P):.0f} м², стал {w * d:.0f})")
        return None
    others += [M.poly(sr) for sr in secs]
    long_u = hw >= hd                                # длинная сторона дома вдоль u
    Lh = hw if long_u else hd
    dss = [opts["depth"]] if opts.get("depth") else [16.0, 14.0, 12.0, 10.0]
    ls0 = opts.get("len") or max(24.0, min(50.0, round(Lh * .65)))
    best = None
    for ls in sorted({ls0, ls0 * .8, ls0 * .65, ls0 * .5}, reverse=True):
        if ls < 20:
            continue
        for ds in dss:
            for side in (-1, 1):                     # с какой длинной стороны дома
                nw = rot_pt(0, side, ang) if long_u else rot_pt(side, 0, ang)
                if opts.get("side") and nw[0] * COMPASS[opts["side"]][0] + nw[1] * COMPASS[opts["side"]][1] < .5:
                    continue
                for at in ("center", "start", "end"):
                    if opts.get("at") and at != opts["at"]:
                        continue
                    if long_u:
                        lo, hi = u0 + 3, u1 - 3 - ls
                        a0 = {"center": (u0 + u1) / 2 - ls / 2, "start": lo, "end": hi}[at]
                        if opts.get("inside"):               # магазин — в полосе толщины дома, дом становится тоньше
                            vout = v0 if side < 0 else v1
                            vin = vout + ds * (1 if side < 0 else -1)
                            hb = (u0, vin, u1, v1) if side < 0 else (u0, v0, u1, vin)
                        else:
                            vin, vout = (v0, v0 - ds) if side < 0 else (v1, v1 + ds)
                            hb = (u0, v0, u1, v1)
                        R = (a0, min(vin, vout), a0 + ls, max(vin, vout))
                        door = (a0 + ls / 2, vout)
                    else:
                        lo, hi = v0 + 3, v1 - 3 - ls
                        a0 = {"center": (v0 + v1) / 2 - ls / 2, "start": lo, "end": hi}[at]
                        if opts.get("inside"):
                            uout = u0 if side < 0 else u1
                            uin = uout + ds * (1 if side < 0 else -1)
                            hb = (uin, v0, u1, v1) if side < 0 else (u0, v0, uin, v1)
                        else:
                            uin, uout = (u0, u0 - ds) if side < 0 else (u1, u1 + ds)
                            hb = (u0, v0, u1, v1)
                        R = (min(uin, uout), a0, max(uin, uout), a0 + ls)
                        door = (uout, a0 + ls / 2)
                    Q = rect_poly(ang, *R)
                    if poly_clash(Q, others, roads_all, 0.0):
                        continue
                    dw = rot_pt(*door, ang)
                    score = near_road(roads, dw[0], dw[1]) + (0 if at == "center" else 4) + (ls0 - ls) * .5 + (dss[0] - ds) * 1.5
                    if best is None or score < best[0]:
                        best = (score, Q, dw, ls, hb)
        if best:
            break
    if not best:
        sys.exit(f"{house_id}: рядом с домом {max(w, d):.0f}×{min(w, d):.0f} нет места под магазин — задайте --len/--depth/--at или двигайте вручную")
    _, Q, dw, ls, hb = best
    if opts.get("inside"):                           # дом стал тоньше
        rec, w, d = make_record(b, house_id, b["typeId"], rect_poly(ang, *hb), math.degrees(ang) % 360, floors, pr)
        rec.pop("footprint", None)
        rec["overrides"] = {**(b.get("overrides") or {}), **{k: v for k, v in rec["overrides"].items() if k != "floors"}}
    sprops = {"osm_building": "retail", "service": "store"}
    # адрес остаётся только у дома: иначе номер на карте пишется дважды
    srec, sw, sd = make_record(b, sid, "bt_shop", Q, math.degrees(ang) % 360, 1, sprops)
    srec.pop("footprint", None)
    b.clear()
    b.update(rec)
    for sr in secs:
        M.doc["buildings"].append(sr)
        M.by[sr["id"]] = sr
    M.doc["buildings"].append(srec)
    M.by[sid] = srec
    print(f"дом {house_id}: прямоугольник {max(w, d):.1f}×{min(w, d):.1f} м; магазин {sid}: {max(sw, sd):.1f}×{min(sw, sd):.1f} м, дверь ({dw[0]:.1f}, {dw[1]:.1f})")
    srec["props"].update({"store_door_x": round(dw[0], 2), "store_door_y": round(dw[1], 2)})
    cfg = json.loads((DATA / "objects.json").read_text(encoding="utf-8"))["stores"]
    srec["props"]["store_class"] = pick_class(cfg, area(Q))
    return sid


def unmark(M, ids):
    objs = M.doc.get("objects") or []
    M.doc["objects"] = [o for o in objs if (o.get("props") or {}).get("store_of") not in ids]
    for i in ids:
        pr = M.by[i].get("props") or {}
        for k in ("service", "store_door_x", "store_door_y", "store_class"):
            pr.pop(k, None)
    print(f"снято: {', '.join(ids)}")


# ---------- дверь ----------
def pick_door(M, b, roads):
    """Точка двери на стене: к ближайшей дороге, не на стену, примыкающую к другому дому."""
    P = M.poly(b)
    r = mrect(P)
    ang = r[3]
    Q = to_frame(P, ang)
    x0, x1, y0, y1 = min(p[0] for p in Q), max(p[0] for p in Q), min(p[1] for p in Q), max(p[1] for p in Q)
    others = [M.poly(o) for o in M.doc["buildings"] if o["id"] != b["id"] and abs(o["x"] - b["x"]) < 150 and abs(o["y"] - b["y"]) < 150]
    best = None
    for nrm in ((0, -1), (0, 1), (-1, 0), (1, 0)):
        # середина стороны рамки → луч внутрь до границы контура
        mx, my = ((x0 + x1) / 2 if nrm[0] == 0 else (x0 if nrm[0] < 0 else x1)), ((y0 + y1) / 2 if nrm[1] == 0 else (y0 if nrm[1] < 0 else y1))
        hit = None
        for s in range(0, 400):
            px, py = mx - nrm[0] * s * .1, my - nrm[1] * s * .1
            if in_poly(Q, px, py):
                hit = (px, py)
                break
        if not hit:
            continue
        wx, wy = rot_pt(hit[0], hit[1], ang)
        ox, oy = rot_pt(hit[0] + nrm[0] * 2.5, hit[1] + nrm[1] * 2.5, ang)
        if any(in_poly(O_, ox, oy) for O_ in others):
            continue
        side_len = (x1 - x0) if nrm[1] else (y1 - y0)
        if side_len < 6:
            continue
        score = near_road(roads, ox, oy) - 0.5 * side_len   # длинная стена — предпочтительнее
        if best is None or score < best[0]:
            best = (score, wx, wy)
    if not best:
        sys.exit(f"{b['id']}: нет свободной стены для двери")
    return round(best[1], 2), round(best[2], 2)


def mark(M, ids, flags):
    roads = road_pts(M.doc)
    cfg = json.loads((DATA / "objects.json").read_text(encoding="utf-8"))["stores"]
    for i in ids:
        b = M.by[i]
        pr = b.setdefault("props", {})
        pr["service"] = "store"
        pr["store_door_x"], pr["store_door_y"] = pick_door(M, b, roads)
        cls = pick_class(cfg, area(M.poly(b)))
        pr["store_class"] = cls
        print(f"✔ {i}: магазин ({cls}), дверь ({pr['store_door_x']}, {pr['store_door_y']})")


def pick_class(cfg, A):
    for name, c in sorted(cfg["classes"].items(), key=lambda kv: kv[1]["max_area_m2"]):
        if A * .75 <= c["max_area_m2"]:
            return name
    return list(cfg["classes"])[-1]


# ---------- интерьер ----------
def sizes(cat):
    out = {}
    for aid, a in cat.items():
        c = a.get("collider")
        if c and c.get("shape") == "box":
            out[aid] = tuple(c["size_m"])
    out.update({"store_door_mat": (2, 1), "store_security_gate": (1.6, .3), "store_wet_sign": (.4, .5)})
    return out


GOND_PAL = [
    {},
    {"colors.p1": "#3b82c4", "colors.p2": "#5aa9e6", "colors.p3": "#2f6db3", "colors.p4": "#9fd3ea", "colors.p5": "#f4f4f0"},
    {"colors.p1": "#e8b923", "colors.p2": "#c98a5a", "colors.p3": "#f2d98a", "colors.p4": "#d9534f", "colors.p5": "#8a5a33"},
    {"colors.p1": "#6fb84a", "colors.p2": "#f4f4f0", "colors.p3": "#d9534f", "colors.p4": "#e8b923", "colors.p5": "#3b82c4"},
]


class Layout:
    """Расстановка в осях зала: a — вдоль стены с дверью, b — вглубь от неё; размеры зала W×D, дверь на a = ad."""

    def __init__(self, W, D, ad, cfg, cls, size):
        self.W, self.D, self.ad, self.size = W, D, ad, size
        self.L, self.cls = cfg["layout"], cfg["classes"][cls]
        self.items, self.occ = [], []
        c = self.L["corridor_m"]
        self.reserve = [(ad - c / 2, 0, ad + c / 2, self.L["entry_m"])]    # свободный тамбур
        if W >= D - 2:
            self.reserve.append((ad - c / 2, 0, ad + c / 2, D))             # и проход вглубь (ряды идут вдоль стены с дверью)

    def box(self, asset, ca, cb, face):
        w, d = self.size[asset]
        ea, eb = (w, d) if face[1] else (d, w)
        return (ca - ea / 2, cb - eb / 2, ca + ea / 2, cb + eb / 2)

    def free(self, r, ignore=False):
        if r[0] < -1e-6 or r[1] < -1e-6 or r[2] > self.W + 1e-6 or r[3] > self.D + 1e-6:
            return False
        for q in self.occ + ([] if ignore else self.reserve):
            if r[0] < q[2] - .02 and r[2] > q[0] + .02 and r[1] < q[3] - .02 and r[3] > q[1] + .02:
                return False
        return True

    def put(self, asset, ca, cb, face, props=None, solid=True, ignore=False):
        r = self.box(asset, ca, cb, face)
        if not self.free(r, ignore):
            return False
        if solid:
            self.occ.append(r)
        self.items.append((asset, ca, cb, face, props or {}, r))
        return True


def build_layout(W, D, ad, cfg, cls, size):
    Lo = Layout(W, D, ad, cfg, cls, size)
    P, C = cfg["layout"], Lo.cls
    entry, pitch = P["entry_m"], P["lane_pitch_m"]
    # --- вход: коврик, стойки, тележки, корзины, табличка
    Lo.put("store_door_mat", ad, .6, (0, 1), solid=False, ignore=True)
    Lo.put("store_security_gate", ad, 1.7, (0, 1), solid=False, ignore=True)
    left_free = ad - P["corridor_m"] / 2
    right_free = W - ad - P["corridor_m"] / 2
    left = left_free >= right_free
    for k in range(2 if W > 12 else 1):
        Lo.put("store_cart_corral", .6 + (k * .9 if left else 0) if left else W - .6 - k * .9, 1.35, (0, 1), ignore=True)
    cx = (1.0 + 2 * .9 + .4) if left else W - (1.0 + 2 * .9 + .4)
    # корзины у стены со стороны, противоположной кассам
    # --- кассы: вдоль стены с дверью, с той стороны, где просторнее (лицом в зал)
    n = C["checkouts"]
    side = 1 if right_free >= left_free else -1
    a = (W - .55) if side > 0 else .55
    placed = 0
    while placed < n and Lo.put("store_checkout", a, 1.6, (0, 1)):
        a -= side * pitch
        placed += 1
    if placed:
        Lo.put("store_basket_stack", a + side * (pitch / 2) - side * 0, 0.3 + .25, (0, 1))
    # корзины и табличка у двери на свободной стороне
    for k in range(3):
        Lo.put("store_basket_stack", ad - side * (P["corridor_m"] / 2 + .35 + k * .55), .35, (0, 1))
    Lo.put("store_wet_sign", ad + side * .9, 2.1, (0, 1), solid=False, ignore=True)
    # --- служебка: задний угол со стороны, противоположной кассам
    rw, rd = P["room_m"]
    room = None
    if C["storeroom"] and W > rw + 10 and D > rd + 8:
        a0 = 0 if side > 0 else W - rw
        for i in range(int(rw / 1.5)):
            Lo.put("store_partition", a0 + .75 + i * 1.5, D - rd - .1, (0, 1))
        for j in range(int(rd / 1.5)):
            if j == 0:
                continue                                                        # проём двери
            Lo.put("store_partition", (a0 + rw + .1) if side > 0 else (a0 - .1), D - .75 - j * 1.5 + 0, (1, 0))
        for k in range(3):
            Lo.put("store_pallet", a0 + .9 + (k % 2) * 1.6, D - .7 - (k // 2) * 1.0 - (.0 if k < 2 else 0), (0, -1))
        room = (a0, D - rd - .2, a0 + rw + .3, D)
        Lo.occ.append(room)
    # --- задняя стена: холодильники и стеллажи
    pat = ["store_chiller", "store_wall_shelf", "store_chiller", "store_chiller", "store_wall_shelf"]
    a = 0.0
    k = 0
    while a < W:
        asset = pat[k % len(pat)]
        w = size[asset][0]
        if not Lo.put(asset, a + w / 2, D - size[asset][1] / 2, (0, -1)):
            a += .5
            continue
        a += w
        k += 1
    # --- боковые стены от входной зоны до задней: левая — стеллажи/холодильники, правая — овощи, хлеб, мясной прилавок
    def wall_side(x0, face, seq):
        b = entry + .2 if x0 else entry + .2
        i = 0
        while b < D - 1.0 and i < 40:
            asset = seq[i % len(seq)]
            w, d = size[asset]
            ok = Lo.put(asset, x0 + face[0] * d / 2, b + w / 2, face)
            b += w if ok else .5
            i += 1
    produce = ["store_produce_stand"] * C["produce"] + ["store_bakery_rack"]
    deli = ["store_deli_counter"] * 2 + ["store_bakery_rack"] if C["deli"] else []
    seq_r = (produce + deli + ["store_wall_shelf", "store_chiller"])
    seq_l = ["store_chiller", "store_wall_shelf", "store_wall_shelf"]
    if side > 0:
        wall_side(0, (1, 0), seq_r)
        wall_side(W, (-1, 0), seq_l)
    else:
        wall_side(0, (1, 0), seq_l)
        wall_side(W, (-1, 0), seq_r)
    # --- ряды островных стеллажей
    gap = P["aisle_m"]
    fr = [d for d in (size["store_gondola"][1],)][0]
    back_depth = size["store_chiller"][1]
    lo_a, hi_a = size["store_wall_shelf"][1] + gap, W - size["store_wall_shelf"][1] - gap
    row = 0
    if W >= D - 2:                                                              # ряды вдоль стены с дверью
        b = entry + gap + .2 + fr / 2
        free_fr = freezers_left = C["freezers"]
        while b + fr / 2 + gap + back_depth <= D + .01:
            last = b + fr + gap + fr / 2 + gap + back_depth > D
            pal = GOND_PAL[row % len(GOND_PAL)]
            a, cnt = lo_a, 0
            while a < hi_a:
                if last and freezers_left > 0:
                    if Lo.put("store_freezer_chest", a + 1, b, (0, 1)):
                        freezers_left -= 1
                        a += 2
                    else:
                        a += .5
                    continue
                if Lo.put("store_gondola", a + 2, b, (0, 1), props=pal):
                    a += 4
                    cnt += 1
                    if cnt % P["cross_every"] == 0:
                        a += P["cross_aisle_m"]
                else:
                    a += .5
            b += fr + gap
            row += 1
    else:                                                                       # ряды вдоль глубины
        a = lo_a + fr / 2
        while a + fr / 2 <= hi_a:
            pal = GOND_PAL[row % len(GOND_PAL)]
            b, cnt = entry + gap, 0
            while b < D - back_depth - gap:
                if Lo.put("store_gondola", a, b + 2, (1, 0), props=pal):
                    b += 4
                    cnt += 1
                    if cnt % P["cross_every"] == 0:
                        b += P["cross_aisle_m"]
                else:
                    b += .5
            a += fr + gap
            row += 1
    # торцевые акции у кассовой зоны
    Lo.put("store_promo_stack", (W - 2.2) if side < 0 else 2.2, entry + .9, (0, 1))
    Lo.put("store_beverage_stack", (W - 3.8) if side < 0 else 3.8, entry + .7, (0, 1))
    return Lo


def lay_world(M, b, Lo_args, door):
    """Оси зала в мир: прямоугольник — вписанный в контур, стена с дверью — ближайшая к двери."""
    P = M.poly(b)
    r = mrect(P)
    ang = r[3]
    Q = to_frame(P, ang)
    ang2, rs = wings(P)
    # вписанный прямоугольник — крупнейший (в осях минимального прямоугольника тот же угол)
    u0, v0, u1, v1 = rs[0]
    wall = float(Lo_args["wall"])
    u0, v0, u1, v1 = u0 + wall, v0 + wall, u1 - wall, v1 - wall
    dq = rot_pt(door[0], door[1], -ang2)
    # какая сторона ближе к двери
    cand = [(abs(dq[1] - v0), 0), (abs(dq[1] - v1), 1), (abs(dq[0] - u0), 2), (abs(dq[0] - u1), 3)]
    _, s = min(cand)
    if s == 0:   # дверь на стороне v0 (нормаль наружу −v), зал уходит в +v
        W, D = u1 - u0, v1 - v0
        origin, T, N, ad = (u0, v0), (1, 0), (0, 1), dq[0] - u0
    elif s == 1:
        W, D = u1 - u0, v1 - v0
        origin, T, N, ad = (u1, v1), (-1, 0), (0, -1), u1 - dq[0]
    elif s == 2:
        W, D = v1 - v0, u1 - u0
        origin, T, N, ad = (u0, v1), (0, -1), (1, 0), v1 - dq[1]
    else:
        W, D = v1 - v0, u1 - u0
        origin, T, N, ad = (u1, v0), (0, 1), (-1, 0), dq[1] - v0
    return ang2, origin, T, N, W, D, max(1.2, min(W - 1.2, ad))


def face_rot(fx, fy):
    return math.degrees(math.atan2(fx, -fy)) % 360


def fill(M, ids, cls_opt, flags):
    cfg_all = json.loads((DATA / "objects.json").read_text(encoding="utf-8"))
    cfg, cat = cfg_all["stores"], cfg_all["objects"]
    size = sizes(cat)
    objs = M.doc.setdefault("objects", [])
    nid = 1 + max([int(o["id"].rsplit("_", 1)[-1]) for o in objs if str(o.get("id", "")).startswith("o_store_") and o["id"].rsplit("_", 1)[-1].isdigit()] or [0])
    total = 0
    for i in ids:
        b = M.by[i]
        pr = b["props"]
        door = (pr["store_door_x"], pr["store_door_y"])
        objs[:] = [o for o in objs if (o.get("props") or {}).get("store_of") != i]
        ang, origin, T, N, W, D, ad = lay_world(M, b, {"wall": cfg["wall_m"]}, door)
        cls = cls_opt or pr.get("store_class") or pick_class(cfg, W * D)
        Lo = build_layout(W, D, ad, cfg, cls, size)
        made = 0
        for asset, ca, cb, face, props, r in Lo.items:
            fu = T[0] * face[0] + N[0] * face[1]
            fv = T[1] * face[0] + N[1] * face[1]
            pu, pv = origin[0] + T[0] * ca + N[0] * cb, origin[1] + T[1] * ca + N[1] * cb
            wx, wy = rot_pt(pu, pv, ang)
            fx, fy = rot_pt(fu, fv, ang)
            p = {"store_of": i, **props}
            objs.append({"id": f"o_store_{nid}", "asset": asset, "x": round(wx, 2), "y": round(wy, 2), "rot": round(face_rot(fx, fy), 1), "props": p})
            nid += 1
            made += 1
        total += made
        print(f"✔ {i}: класс {cls}, зал {W:.1f}×{D:.1f} м, предметов {made}")
    return total


def clear(M, ids):
    objs = M.doc.get("objects") or []
    keep = [o for o in objs if (o.get("props") or {}).get("store_of") not in ids]
    print(f"− {len(objs) - len(keep)} объектов интерьера")
    M.doc["objects"] = keep


def plan(W, D, cls, door_frac):
    cfg_all = json.loads((DATA / "objects.json").read_text(encoding="utf-8"))
    cfg, size = cfg_all["stores"], sizes(cfg_all["objects"])
    Lo = build_layout(W, D, W * door_frac, cfg, cls, size)
    sym = {"store_gondola": "G", "store_wall_shelf": "s", "store_chiller": "C", "store_freezer_chest": "F", "store_checkout": "K", "store_cart_corral": "T",
           "store_basket_stack": "b", "store_produce_stand": "V", "store_deli_counter": "M", "store_bakery_rack": "H", "store_promo_stack": "A",
           "store_beverage_stack": "W", "store_partition": "#", "store_pallet": "p", "store_door_mat": "=", "store_security_gate": "|", "store_wet_sign": "!"}
    sc = 2
    rows = [[" "] * int(W * sc) for _ in range(int(D * sc))]
    for asset, ca, cb, face, props, r in Lo.items:
        for y in range(int(r[1] * sc), min(int(r[3] * sc + .5), len(rows))):
            for x in range(int(r[0] * sc), min(int(r[2] * sc + .5), len(rows[0]))):
                rows[y][x] = sym.get(asset, "?")
    print("дверь внизу (b = 0 сверху)")
    for row in rows:
        print("".join(row))
    cnt = {}
    for it in Lo.items:
        cnt[it[0]] = cnt.get(it[0], 0) + 1
    print(cnt)


def main(argv):
    sys.stdout.reconfigure(encoding="utf-8")
    argv = list(argv[1:])
    flags = {a for a in argv if a in ("--dry", "--no-build", "--force", "--inside", "--box")}
    argv = [a for a in argv if a not in flags]
    cls = O.opt(argv, "--class", 1, None)
    door = O.opt(argv, "--door", 1, 0.5, float)
    if len(argv) < 2:
        sys.exit(__doc__)
    cmd = argv[0]
    if cmd == "plan":
        plan(float(argv[1]), float(argv[2]), cls or "medium", door)
        return
    M = Map(argv[1])
    if O.dump(M.doc, "\r\n" if "\r\n" in M.text else "\n").rstrip() != M.text.rstrip() and "--force" not in flags:
        sys.exit(f"{M.path.name}: формат файла отличается от json.dumps(indent=1) — --force, если это нормально")
    ids = argv[2:]
    if cmd == "scan":
        scan(M)
        return
    if cmd == "carve":
        sid = carve(M, ids[0], int(ids[1]), flags)
        mark(M, [sid], flags)
    elif cmd == "split":
        sid = split(M, ids[0], ids[1], flags)
        mark(M, [sid], flags)
    elif cmd == "annex":
        opts = {"len": O.opt(argv, "--len", 1, None, float), "depth": O.opt(argv, "--depth", 1, None, float), "at": O.opt(argv, "--at", 1, None), "shop": O.opt(argv, "--shop", 1, None), "side": O.opt(argv, "--side", 1, None), "inside": "--inside" in flags, "box": "--box" in flags}
        ids = argv[2:]
        sid = annex(M, ids[0], opts, flags)
        if sid:
            fill(M, [sid], cls, flags)
    elif cmd == "unmark":
        unmark(M, ids)
    elif cmd == "mark":
        mark(M, ids, flags)
    elif cmd in ("fill", "clear"):
        if ids == ["all"]:
            ids = [b["id"] for b in M.doc["buildings"] if (b.get("props") or {}).get("service") == "store"]
        bad = [i for i in ids if i not in M.by or (M.by[i].get("props") or {}).get("service") != "store"]
        if bad:
            sys.exit(f"не магазины с интерьером (сначала mark): {', '.join(bad)}")
        if cmd == "fill":
            fill(M, ids, cls, flags)
        else:
            clear(M, set(ids))
    else:
        sys.exit(__doc__)
    M.save(flags)


if __name__ == "__main__":
    main(sys.argv)
