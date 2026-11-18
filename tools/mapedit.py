"""Правка карты CityMap по id объекта — без открытия файла в редакторе и без чтения его целиком.

Найти объект: tools/mapq.py. После правки игровая копия (maps/<карта>.js) пересобирается
сама через tools/citymap2js.py, если она есть (--no-build — не пересобирать).

    python tools/mapedit.py butovo set d_236232502 props.landuse=military name="Военная часть"
    python tools/mapedit.py butovo unset d_236232502 props.note
    python tools/mapedit.py butovo move b_123 10 -5                  # сдвиг в метрах (x вправо, y вниз)
    python tools/mapedit.py butovo copy d_236232502 300 0            # копия со сдвигом, новый id печатается
    python tools/mapedit.py butovo add districts '{"name": "Полигон", "color": "#6b7a3a", "points": [{"x":0,"y":0},{"x":50,"y":0},{"x":50,"y":50}], "props": {"landuse": "military"}}'
    python tools/mapedit.py butovo add railways '{"name": "Ветка", "preset": "branch", "tracks": 1, "gauge": 1.52, "spacing": 4.1, "electrified": false, "corner": "fillet", "radius": 150, "points": [{"x":0,"y":0},{"x":400,"y":30}], "props": {}}'
    python tools/mapedit.py butovo rm d_123 d_456
    python tools/mapedit.py butovo set d_1 props.landuse=military --dry   # показать, что изменится, и не записывать

Значения: JSON (5, true, [..], {..}) или строка; вложенные поля — через точку (props.landuse).
props плоские: всё после «props.» — один ключ (props.light.color=#9fd0ff — переопределение у объекта-ассета).
Файл записывается в том же формате (отступ 1, как у osm2citymap и редактора). Если исходник
отформатирован иначе, утилита откажется (--force — переформатировать).
"""
import json
import subprocess
import sys
from pathlib import Path

from _textedit import GAME, ROOT, parse_value, read, write

SECTIONS = ("roads", "railways", "terrain", "buildings", "districts", "objects")
PREFIX = {"railways": "rw"}   # префикс id, если в разделе ещё нет объектов (иначе — первая буква)


def map_path(arg):
    p = Path(arg)
    return p if p.exists() else ROOT / "citymaps" / f"{arg}.citymap.json"


def dump(doc, nl):
    return json.dumps(doc, ensure_ascii=False, indent=1).replace("\n", nl)


def find(doc, oid):
    for sec in SECTIONS:
        for i, o in enumerate(doc.get(sec) or []):
            if o.get("id") == oid:
                return sec, i, o
    sys.exit(f"нет объекта с id {oid} (поиск: python tools/mapq.py КАРТА find …)")


def new_id(doc, sec, like=None):
    ids = {o.get("id") for s in SECTIONS for o in doc.get(s) or []}
    prefix = (like or next((o["id"] for o in doc.get(sec) or [] if o.get("id")), PREFIX.get(sec, sec[0]))).split("_")[0]
    n = 1
    while f"{prefix}_x{n}" in ids:
        n += 1
    return f"{prefix}_x{n}"


def split_path(dotted):
    """props плоские (формат CityMap): всё после «props.» — один ключ, даже с точками (props.light.color)."""
    keys = dotted.split(".")
    return ["props", ".".join(keys[1:])] if keys[0] == "props" and len(keys) > 2 else keys


def set_path(o, dotted, value):
    keys = split_path(dotted)
    for k in keys[:-1]:
        o = o.setdefault(k, {})
    o[keys[-1]] = value


def unset_path(o, dotted):
    keys = split_path(dotted)
    for k in keys[:-1]:
        o = o.get(k) or {}
    return o.pop(keys[-1], None) is not None


def shift(o, dx, dy):
    n = 0
    def mv(p):
        nonlocal n
        for k, d in (("x", dx), ("y", dy)):
            v = round(p[k] + d, 2)
            p[k] = int(v) if isinstance(p[k], int) and v.is_integer() else v   # 10 остаётся 10, а не 10.0
        n += 1
    for key in ("points", "path"):
        for p in o.get(key) or []:
            if isinstance(p, dict) and "x" in p:
                mv(p)
    if "x" in o and "y" in o:
        mv(o)
    return n


def brief(o):
    s = {k: o[k] for k in ("id", "name", "type", "asset", "props") if k in o}
    pts = o.get("points") or []
    if pts:
        xs, ys = [p["x"] for p in pts], [p["y"] for p in pts]
        s["bbox"] = [round(min(xs), 1), round(min(ys), 1), round(max(xs), 1), round(max(ys), 1)]
    return json.dumps(s, ensure_ascii=False)


def main(argv):
    sys.stdout.reconfigure(encoding="utf-8")
    flags = {a for a in argv if a in ("--dry", "--no-build", "--force")}
    args = [a for a in argv[1:] if a not in flags]
    if len(args) < 3:
        sys.exit(__doc__)
    path = map_path(args[0])
    cmd, rest = args[1], args[2:]
    text = read(path)
    nl = "\r\n" if "\r\n" in text else "\n"
    doc = json.loads(text)
    if dump(doc, nl).rstrip() != text.rstrip() and "--force" not in flags:
        sys.exit(f"{path.name}: формат файла отличается от json.dumps(indent=1) — запись переформатирует его целиком. --force, если это нормально")

    if cmd == "set":
        sec, i, o = find(doc, rest[0])
        for pair in rest[1:]:
            k, _, v = pair.partition("=")
            if k == "id":
                sys.exit("id менять нельзя (на него могут ссылаться игра и law.json)")
            set_path(o, k, parse_value(v))
        print(f"{sec}: {brief(o)}")
    elif cmd == "unset":
        sec, i, o = find(doc, rest[0])
        for k in rest[1:]:
            print(f"{k}: {'удалено' if unset_path(o, k) else 'не было'}")
        print(f"{sec}: {brief(o)}")
    elif cmd == "move":
        sec, i, o = find(doc, rest[0])
        n = shift(o, float(rest[1]), float(rest[2]))
        print(f"{sec}: сдвинуто точек: {n} → {brief(o)}")
    elif cmd == "copy":
        sec, i, o = find(doc, rest[0])
        c = json.loads(json.dumps(o))
        c["id"] = new_id(doc, sec, o.get("id"))
        if len(rest) >= 3:
            shift(c, float(rest[1]), float(rest[2]))
        doc[sec].insert(i + 1, c)
        print(f"{sec}: + {brief(c)}")
    elif cmd == "add":
        sec = rest[0]
        if sec not in SECTIONS:
            sys.exit(f"раздел: {', '.join(SECTIONS)}")
        o = json.loads(rest[1])
        o.setdefault("id", new_id(doc, sec))
        if any(x.get("id") == o["id"] for s in SECTIONS for x in doc.get(s) or []):
            sys.exit(f"id {o['id']} уже занят")
        o = {"id": o.pop("id"), **o}
        doc.setdefault(sec, []).append(o)
        print(f"{sec}: + {brief(o)}")
    elif cmd == "rm":
        for oid in rest:
            sec, i, o = find(doc, oid)
            del doc[sec][i]
            print(f"{sec}: − {brief(o)}")
    else:
        sys.exit(__doc__)

    if "--dry" in flags:
        print("(--dry: файл не записан)")
        return
    write(path, dump(doc, nl) + (nl if text.endswith(("\n", "\r\n")) else ""))
    print(f"✔ {path.relative_to(ROOT).as_posix() if path.is_relative_to(ROOT) else path}")
    game_js = GAME / "maps" / (path.name.replace(".citymap.json", "") + ".js")
    if "--no-build" not in flags and game_js.exists():
        subprocess.run([sys.executable, str(ROOT / "tools" / "citymap2js.py"), str(path), str(game_js)], check=True)
        print(f"✔ пересобрано {game_js.relative_to(ROOT).as_posix()}")


if __name__ == "__main__":
    main(sys.argv)
