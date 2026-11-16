"""Запросы к большим картам CityMap без чтения файла целиком.

Использование:
    python tools/mapq.py КАРТА                       # сводка: сколько дорог, зданий, районов…
    python tools/mapq.py КАРТА id d_236232502        # объект по id (любой раздел)
    python tools/mapq.py КАРТА find landuse=military # объекты, у которых props.landuse == military
    python tools/mapq.py КАРТА find name~Бутов       # name или props.* содержит подстроку
    python tools/mapq.py КАРТА find landuse=military --in districts --full

КАРТА — путь или короткое имя: `butovo` → citymaps/butovo.citymap.json.
По умолчанию у найденного печатаются id, раздел, name, props и рамка (bbox) точек; --full — объект целиком.
Только стандартная библиотека Python.
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SECTIONS = ("roads", "terrain", "buildings", "districts", "buildingTypes", "propDefs")


def load(arg):
    p = Path(arg)
    if not p.exists():
        p = ROOT / "citymaps" / f"{arg}.citymap.json"
    return json.loads(p.read_text(encoding="utf-8"))


def items(doc, only=None):
    for sec in SECTIONS:
        if only and sec != only:
            continue
        for o in doc.get(sec) or []:
            if isinstance(o, dict):
                yield sec, o


def bbox(o):
    pts = o.get("points") or []
    if not pts and "x" in o and "y" in o:
        pts = [o]
    xs = [p["x"] for p in pts if isinstance(p, dict) and "x" in p]
    ys = [p["y"] for p in pts if isinstance(p, dict) and "y" in p]
    if not xs:
        return None
    return [round(min(xs), 1), round(min(ys), 1), round(max(xs), 1), round(max(ys), 1)]


def brief(sec, o):
    out = {"section": sec, "id": o.get("id")}
    for k in ("name", "type", "props"):
        if o.get(k) not in (None, "", {}):
            out[k] = o[k]
    b = bbox(o)
    if b:
        out["bbox"] = b
        out["points"] = len(o.get("points") or [])
    return out


def match(o, cond):
    if "~" in cond:
        k, v = cond.split("~", 1)
        vals = [o.get(k), (o.get("props") or {}).get(k)] if k else [o.get("name"), *(o.get("props") or {}).values()]
        return any(v.lower() in str(x).lower() for x in vals if x is not None)
    k, v = cond.split("=", 1)
    for x in (o.get(k), (o.get("props") or {}).get(k)):
        if x is not None and str(x) == v:
            return True
    return False


def main(argv):
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
    if len(argv) < 2:
        sys.exit(__doc__)
    full = "--full" in argv
    only = argv[argv.index("--in") + 1] if "--in" in argv else None
    args = [a for i, a in enumerate(argv) if a not in ("--full", "--in") and (i == 0 or argv[i - 1] != "--in")]
    doc = load(args[1])
    show = (lambda s, o: o) if full else brief

    if len(args) == 2:
        print(json.dumps({"meta": doc.get("meta"), **{s: len(doc.get(s) or []) for s in SECTIONS}}, ensure_ascii=False, indent=1))
    elif args[2] == "id":
        for sec, o in items(doc, only):
            if o.get("id") == args[3]:
                print(json.dumps(show(sec, o), ensure_ascii=False, indent=1))
                return
        sys.exit(f"нет объекта с id {args[3]}")
    elif args[2] == "find":
        found = [(s, o) for s, o in items(doc, only) if all(match(o, c) for c in args[3:])]
        for s, o in found[:50]:
            print(json.dumps(show(s, o), ensure_ascii=False))
        print(f"— найдено {len(found)}" + (" (показаны первые 50)" if len(found) > 50 else ""))
    else:
        sys.exit(__doc__)


if __name__ == "__main__":
    main(sys.argv)
