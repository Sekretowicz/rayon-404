"""Обрезать полную карту по границе другой (усечённой) карты: всё содержимое полной карты, что попало внутрь.

Использование:
    python tools/mapcrop.py butovo_center --from butovo [--dry]

Граница — район с props.map_boundary из карты-цели (она же остаётся границей). Из полной карты (--from) берётся:
  здания и объекты — чей центр внутри границы;
  дороги, земля, районы — целиком, если хоть частью лежат внутри (за границей игра не рисует; как в mapgrow.py).
Остальное (meta, propDefs, buildingTypes, имя границы) — из карты-цели, кроме типов зданий/свойств, которых там нет.
Игровая копия maps/<карта>.js пересобирается сама. Только стандартная библиотека Python.
"""
import json
import math
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def load(name):
    return json.loads((ROOT / "citymaps" / f"{name}.citymap.json").read_text(encoding="utf-8"))


def pip(P, x, y):
    c = False
    for a, b in zip(P, P[1:] + P[:1]):
        if (a[1] > y) != (b[1] > y) and x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]:
            c = not c
    return c


def main(argv):
    a = argv[1:]
    if not a or a[0].startswith("-") or "--from" not in a:
        sys.exit(__doc__)
    name, src = a[0], a[a.index("--from") + 1]
    full, doc = load(src), load(name)
    bd = next((d for d in doc["districts"] if (d.get("props") or {}).get("map_boundary")), None)
    if not bd:
        sys.exit("в карте-цели нет района с props.map_boundary")
    P = [(p["x"], p["y"]) for p in bd["points"]]
    bx0, bx1, by0, by1 = min(p[0] for p in P), max(p[0] for p in P), min(p[1] for p in P), max(p[1] for p in P)
    inside = lambda x, y: bx0 <= x <= bx1 and by0 <= y <= by1 and pip(P, x, y)

    def touches(pts):
        """Вершина внутри, либо обход вдоль рёбер с шагом 5 м, либо граница внутри многоугольника (площадная)."""
        for p, q in zip(pts, pts[1:]):
            n = max(1, int(math.hypot(q[0] - p[0], q[1] - p[1]) / 5))
            for k in range(n + 1):
                if inside(p[0] + (q[0] - p[0]) * k / n, p[1] + (q[1] - p[1]) * k / n): return True
        return False

    xy = lambda o: [(p["x"], p["y"]) for p in o["points"]]
    out = {}
    for sec in ("buildings", "objects"):
        out[sec] = [o for o in full[sec] if inside(o["x"], o["y"])]
    out["roads"] = [o for o in full["roads"] if touches(xy(o))]
    for sec in ("terrain", "districts"):
        keep = []
        for o in full[sec]:
            if (o.get("props") or {}).get("map_boundary"): continue
            pts = xy(o)
            if touches(pts + pts[:1]) or pip(pts, *P[0]): keep.append(o)   # задевает границу или целиком накрывает карту
        out[sec] = keep
    for sec in ("roads", "terrain", "buildings", "districts", "objects"):
        n = len(doc[sec]) - (1 if sec == "districts" else 0)
        print(f"  {sec}: было {n} → станет {len(out[sec])}")
    if "--dry" in a:
        return 0

    out["districts"].append(bd)
    for sec, v in out.items():
        doc[sec] = v
    used = {b["typeId"] for b in doc["buildings"]}
    have = {t["id"] for t in doc["buildingTypes"]}
    doc["buildingTypes"] += [t for t in full["buildingTypes"] if t["id"] in used and t["id"] not in have]
    path = ROOT / "citymaps" / f"{name}.citymap.json"
    path.write_text(json.dumps(doc, ensure_ascii=False, indent=1), encoding="utf-8")
    subprocess.run([sys.executable, str(ROOT / "tools" / "citymap2js.py"), str(path), str(ROOT / "maps" / f"{name}.js")], check=True)
    return 0


if __name__ == "__main__":
    if hasattr(sys.stdout, "reconfigure"): sys.stdout.reconfigure(encoding="utf-8")
    sys.exit(main(sys.argv))
