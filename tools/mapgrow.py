"""Раздвинуть границу усечённой карты вдоль застройки: полоса вокруг домов, которые остались за границей.

Использование:
    python tools/mapgrow.py butovo_center --from butovo --bbox X0 Y0 X1 Y1 [--near 60] [--margin 20] [--cell 5] [--roads [--mind 15]] [--dry]

Берутся здания полной карты (--from), которых нет в усечённой, лежащие в прямоугольнике --bbox (метры карты)
не дальше --near м от нынешней границы. Вокруг каждого — полоса --margin м; новая граница = старая внутренность
плюс эти полосы (растр --cell м, замкнутый и упрощённый). В карту возвращается всё из полной карты,
что попало в добавленную область: здания, объекты, дороги (целиком), земля и районы (целиком; за границей игра не рисует).
С --roads вместо домов якорями служат дороги карты, вышедшие за границу: граница пойдёт вокруг них.
С --dry только печатает, что будет добавлено, и рисует область в PNG (--png файл).
Игровая копия maps/<карта>.js пересобирается сама. Только стандартная библиотека Python.
"""
import json
import math
import subprocess
import sys
import zlib
import struct
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(Path(__file__).resolve().parent))
from osm2citymap import _chamfer, _outline, simplify_ring  # noqa: E402


def load(name):
    return json.loads((ROOT / "citymaps" / f"{name}.citymap.json").read_text(encoding="utf-8"))


def boundary_of(doc):
    for d in doc["districts"]:
        if (d.get("props") or {}).get("map_boundary"):
            return d
    sys.exit("в карте нет района с props.map_boundary")


def pip(P, x, y):
    c = False
    for a, b in zip(P, P[1:] + P[:1]):
        if (a[1] > y) != (b[1] > y) and x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]:
            c = not c
    return c


def dist_edge(P, x, y):
    m = 1e18
    for a, b in zip(P, P[1:] + P[:1]):
        dx, dy = b[0] - a[0], b[1] - a[1]
        L2 = dx * dx + dy * dy
        t = 0 if L2 == 0 else max(0.0, min(1.0, ((x - a[0]) * dx + (y - a[1]) * dy) / L2))
        m = min(m, math.hypot(x - a[0] - dx * t, y - a[1] - dy * t))
    return m


def write_png(path, rows):
    h, w = len(rows), len(rows[0])
    raw = b"".join(b"\x00" + bytes(v for p in r for v in p) for r in rows)
    ch = lambda t, d: struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xffffffff)
    Path(path).write_bytes(b"\x89PNG\r\n\x1a\n" + ch(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0))
                           + ch(b"IDAT", zlib.compress(raw)) + ch(b"IEND", b""))


def main(argv):
    a = argv[1:]
    if not a or a[0].startswith("-") or "--from" not in a or "--bbox" not in a:
        sys.exit(__doc__)
    name = a[0]
    opt = lambda k, d=None: a[a.index(k) + 1] if k in a else d
    src_name = opt("--from")
    x0, y0, x1, y1 = (float(v) for v in a[a.index("--bbox") + 1:a.index("--bbox") + 5])
    near, margin, g = float(opt("--near", 60)), float(opt("--margin", 20)), float(opt("--cell", 5))
    dry, png = "--dry" in a, opt("--png")
    close = float(opt("--close", 2 * g))

    full, doc = load(src_name), load(name)
    bd = boundary_of(doc)
    P = [(p["x"], p["y"]) for p in bd["points"]]
    have = {b["id"] for b in doc["buildings"]}
    anchors = [b for b in full["buildings"] if b["id"] not in have and x0 <= b["x"] <= x1 and y0 <= b["y"] <= y1
               and not pip(P, b["x"], b["y"]) and dist_edge(P, b["x"], b["y"]) <= near]
    if "--roads" in a:   # якоря — точки дорог самой карты, вышедших за границу (граница пойдёт вокруг них)
        anchors = []
        mine = {r["id"] for r in doc["roads"]}
        for r in full["roads"]:   # полная геометрия дорог, которые в карте уже есть (в карте их концы обрезаны по границе)
            if r["id"] not in mine: continue
            pts = [(q["x"], q["y"]) for q in r["points"]]
            for (ax, ay), (bx, by) in zip(pts, pts[1:]):
                n = max(1, int(math.hypot(bx - ax, by - ay) / g))
                for k in range(n + 1):
                    x, y = ax + (bx - ax) * k / n, ay + (by - ay) * k / n
                    if x0 <= x <= x1 and y0 <= y <= y1 and not pip(P, x, y) and float(opt("--mind", 0)) <= dist_edge(P, x, y) <= near:
                        anchors.append({"x": x, "y": y})
        print(f"точек дорог за границей в прямоугольнике: {len(anchors)}")
    else:
        print(f"домов за границей в прямоугольнике: {len(anchors)}")
    if not anchors:
        return 0

    # растр: старая внутренность + полоса вокруг домов (с замыканием, чтобы не было щелей и шипов)
    xs = [p[0] for p in P] + [b["x"] for b in anchors]; ys = [p[1] for p in P] + [b["y"] for b in anchors]
    gx0, gy0 = min(xs) - margin - 4 * g, min(ys) - margin - 4 * g
    nx, ny = int((max(xs) - gx0 + margin) / g) + 6, int((max(ys) - gy0 + margin) / g) + 6
    ctr = lambda i, j: (gx0 + (i + .5) * g, gy0 + (j + .5) * g)
    old = [[False] * nx for _ in range(ny)]
    for j in range(ny):
        for i in range(nx):
            old[j][i] = pip(P, *ctr(i, j))
    seed = [[False] * nx for _ in range(ny)]
    for b in anchors:
        seed[int((b["y"] - gy0) / g)][int((b["x"] - gx0) / g)] = True
    D = _chamfer(seed, g)
    near_h = [[D[j][i] <= margin for i in range(nx)] for j in range(ny)]
    # закрыть щели между полосой и старой границей: расширить полосу на 2 клетки и сузить обратно
    grow = _chamfer([[old[j][i] or near_h[j][i] for i in range(nx)] for j in range(ny)], g)
    allc = [[old[j][i] or near_h[j][i] for i in range(nx)] for j in range(ny)]
    pad = [[grow[j][i] <= close for i in range(nx)] for j in range(ny)]
    inv = _chamfer([[not pad[j][i] for i in range(nx)] for j in range(ny)], g)
    closed = [[allc[j][i] or inv[j][i] > close for i in range(nx)] for j in range(ny)]
    # вне старой внутренности и полосы — только то, что замыкание добавило между ними
    added = [[closed[j][i] and not old[j][i] for i in range(nx)] for j in range(ny)]

    loop = _outline(closed)
    ring = simplify_ring([(gx0 + x * g, gy0 + y * g) for x, y in loop], float(opt("--tol", 2.0)))
    print(f"новая граница: {len(P)} → {len(ring)} точек; добавлено клеток: {sum(map(sum, added))} (~{sum(map(sum, added)) * g * g / 1e4:.1f} га)")

    def in_added(x, y):
        i, j = int((x - gx0) / g), int((y - gy0) / g)
        return 0 <= i < nx and 0 <= j < ny and added[j][i]

    def touches(pts):
        """Ломаная/полигон задевает добавленную область: вершина внутри или обход вдоль рёбер."""
        for p, q in zip(pts, pts[1:]):
            n = max(1, int(math.hypot(q[0] - p[0], q[1] - p[1]) / g))
            for k in range(n + 1):
                if in_added(p[0] + (q[0] - p[0]) * k / n, p[1] + (q[1] - p[1]) * k / n): return True
        return False

    cells = [ctr(i, j) for j in range(ny) for i in range(nx) if added[j][i]]
    xy = lambda o: [(p["x"], p["y"]) for p in o["points"]]

    def covers(poly):
        bx0, bx1 = min(p[0] for p in poly), max(p[0] for p in poly)
        by0, by1 = min(p[1] for p in poly), max(p[1] for p in poly)
        return any(bx0 <= cx <= bx1 and by0 <= cy <= by1 and pip(poly, cx, cy) for cx, cy in cells[::3])

    plan = {}
    for sec in ("buildings", "objects"):
        ids = {o["id"] for o in doc[sec]}
        plan[sec] = [o for o in full[sec] if o["id"] not in ids and in_added(o["x"], o["y"])]
    cur = {o["id"]: o for o in doc["roads"]}
    plan["roads"] = [o for o in full["roads"] if o["id"] not in cur and touches(xy(o))]
    plan["roads_full"] = [o for o in full["roads"] if o["id"] in cur and cur[o["id"]] != o and touches(xy(o))]   # обрезанные по границе — вернуть целиком
    for sec in ("terrain", "districts"):
        mine = {o["id"]: o for o in doc[sec]}
        keep = []
        for o in full[sec]:
            if (o.get("props") or {}).get("map_boundary"): continue
            pts = xy(o)
            if o["id"] in mine and mine[o["id"]] == o: continue
            if touches(pts + pts[:1]) or covers(pts): keep.append(o)
        plan[sec] = keep
    for sec, v in plan.items():
        print(f"  {sec}: +{len(v)}")

    if png:
        S = 1.0
        wx0, wy0 = min(b["x"] for b in anchors) - 120, min(b["y"] for b in anchors) - 120
        wx1, wy1 = max(b["x"] for b in anchors) + 120, max(b["y"] for b in anchors) + 120
        W, H = int((wx1 - wx0) / S), int((wy1 - wy0) / S)
        img = [[(20, 20, 24)] * W for _ in range(H)]

        def dot(x, y, c, r=0):
            i, j = int((x - wx0) / S), int((y - wy0) / S)
            for dj in range(-r, r + 1):
                for di in range(-r, r + 1):
                    if 0 <= i + di < W and 0 <= j + dj < H: img[j + dj][i + di] = c

        def edge(ring_, c):
            for p, q in zip(ring_, ring_[1:] + ring_[:1]):
                n = max(1, int(math.hypot(q[0] - p[0], q[1] - p[1]) / S))
                for k in range(n + 1): dot(p[0] + (q[0] - p[0]) * k / n, p[1] + (q[1] - p[1]) * k / n, c)
        edge(P, (130, 130, 130)); edge(ring, (255, 255, 255))
        mine_ids = {r["id"] for r in doc["roads"]}
        for r in full["roads"]:   # жёлтые — дороги, что есть в карте (целиком по исходнику), серые — исключённые
            pts, col = xy(r), ((235, 215, 60) if r["id"] in mine_ids else (85, 85, 85))
            for p, q in zip(pts, pts[1:]):
                n = max(1, int(math.hypot(q[0] - p[0], q[1] - p[1]) / S))
                for k in range(n + 1): dot(p[0] + (q[0] - p[0]) * k / n, p[1] + (q[1] - p[1]) * k / n, col)
        for b in full["buildings"]:
            if b["id"] in have: c = (90, 150, 255)
            elif in_added(b["x"], b["y"]): c = (80, 230, 90)
            else: c = (255, 80, 80)
            dot(b["x"], b["y"], c, 1)
        write_png(png, img); print("PNG:", png, f"(окно {wx0:.0f},{wy0:.0f} — {wx1:.0f},{wy1:.0f}, 1 м = 1 пкс)")
    if dry:
        return 0

    back = {o["id"] for o in plan["roads_full"]}
    doc["roads"] = [o for o in doc["roads"] if o["id"] not in back] + plan["roads_full"]
    for sec in ("buildings", "objects", "roads"):
        doc[sec] += plan[sec]
    for sec in ("terrain", "districts"):
        ids = {o["id"] for o in plan[sec]}
        doc[sec] = [o for o in doc[sec] if o["id"] not in ids] + plan[sec]
    bd["points"] = [{"x": round(x, 2), "y": round(y, 2)} for x, y in ring]
    path = ROOT / "citymaps" / f"{name}.citymap.json"
    path.write_text(json.dumps(doc, ensure_ascii=False, indent=1), encoding="utf-8")
    subprocess.run([sys.executable, str(ROOT / "tools" / "citymap2js.py"), str(path), str(ROOT / "maps" / f"{name}.js")], check=True)
    return 0


if __name__ == "__main__":
    if hasattr(sys.stdout, "reconfigure"): sys.stdout.reconfigure(encoding="utf-8")
    sys.exit(main(sys.argv))
