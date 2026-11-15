"""Проверка игровых данных «Района 404» (rayon404/data/*.json) по JSON Schema и ссылкам между файлами.

Использование:
    python tools/validate_data.py            # все файлы из rayon404/data
    python tools/validate_data.py путь/к/data
Требуется: pip install jsonschema
Код возврата 0 — всё в порядке, 1 — есть ошибки.

То же самое игра проверяет сама при запуске и показывает ошибки на экране;
этот скрипт удобен, чтобы проверить файлы, не открывая браузер.
"""
import json
import sys
from pathlib import Path

try:
    from jsonschema import Draft202012Validator
    from referencing import Registry, Resource
except ImportError:
    sys.exit("Нужен пакет jsonschema: python -m pip install jsonschema")

DATA = Path(__file__).resolve().parent.parent / "rayon404" / "data"
FILES = ["vehicles", "weapons", "law", "factions", "peds", "traffic", "pickups"]


def load_registry(schemas_dir):
    registry, schemas = Registry(), {}
    for path in sorted(schemas_dir.glob("*.schema.json")):
        schema = json.loads(path.read_text(encoding="utf-8"))
        registry = registry.with_resource(schema["$id"], Resource.from_contents(schema))
        schemas[path.name] = schema
    return registry, schemas


def cross_refs(d):
    """Ссылки между файлами — то, что схема выразить не может."""
    err = []
    veh = d["vehicles"].get("vehicles", {})
    pal = d["vehicles"].get("palettes", {})
    law, fac = d["law"], d["factions"]
    gangs = fac.get("gangs", {})
    units = law.get("units", {})
    stars = law.get("max_stars", 0)

    for vid, v in veh.items():
        if isinstance(v.get("colors"), str) and v["colors"] not in pal:
            err.append(f"vehicles.json › {vid}: нет палитры «{v['colors']}»")
    rp = d["vehicles"].get("repaint_palette")
    if rp is not None and rp not in pal:
        err.append(f"vehicles.json › repaint_palette: нет палитры «{rp}»")

    for k in ("star_cooldown", "cars_by_stars", "foot_cap_by_stars"):
        if len(law.get(k, [])) <= stars:
            err.append(f"law.json › {k}: нужно {stars + 1} чисел (от 0 до {stars} звёзд)")
    for uid, u in units.items():
        if uid not in veh:
            err.append(f"law.json › units › {uid}: нет машины «{uid}» в vehicles.json")
        if "crew_by_stars" in u and len(u["crew_by_stars"]) <= stars:
            err.append(f"law.json › units › {uid} › crew_by_stars: нужно {stars + 1} чисел")
    for need in ("police", "army"):
        if need not in units:
            err.append(f"law.json › units: нужен «{need}» (на него пока ссылается код)")
    for i, dsp in enumerate(law.get("dispatch", [])):
        if dsp.get("unit") not in units:
            err.append(f"law.json › dispatch[{i}]: нет отряда «{dsp.get('unit')}»")
    if law.get("default_unit") not in units:
        err.append(f"law.json › default_unit: нет отряда «{law.get('default_unit')}»")

    for gid, g in gangs.items():
        if g.get("vehicle") not in veh:
            err.append(f"factions.json › gangs › {gid}: нет машины «{g.get('vehicle')}» в vehicles.json")
    for t in fac.get("bandits", {}).get("vehicles", []):
        if t not in veh:
            err.append(f"factions.json › bandits › vehicles: нет машины «{t}»")

    for t in d["traffic"].get("civilian_cars", {}):
        if t not in veh:
            err.append(f"traffic.json › civilian_cars: нет машины «{t}»")
    for f in d["traffic"].get("street_gangs", {}).get("factions", {}):
        if f not in gangs:
            err.append(f"traffic.json › street_gangs: нет банды «{f}»")

    w = d["pickups"].get("ammo_box", {}).get("weapon")
    if w not in d["weapons"].get("weapons", {}):
        err.append(f"pickups.json › ammo_box: нет оружия «{w}»")
    return err


def main(argv):
    data_dir = Path(argv[1]) if len(argv) > 1 else DATA
    registry, schemas = load_registry(data_dir / "schemas")
    docs, failed = {}, False
    for name in FILES:
        path = data_dir / f"{name}.json"
        try:
            doc = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError) as e:
            print(f"✖ {path.name}: {e}")
            failed = True
            continue
        validator = Draft202012Validator(schemas[f"{name}.schema.json"], registry=registry)
        errors = [f"{e.json_path}: {e.message}" for e in sorted(validator.iter_errors(doc), key=lambda e: list(e.path))]
        if errors:
            failed = True
            print(f"✖ {path.name}: ошибок {len(errors)}")
            for e in errors[:50]:
                print("   ", e)
        else:
            print(f"✔ {path.name}")
        docs[name] = doc
    if len(docs) == len(FILES):
        refs = cross_refs(docs)
        if refs:
            failed = True
            print(f"✖ ссылки между файлами: ошибок {len(refs)}")
            for e in refs:
                print("   ", e)
        else:
            print("✔ ссылки между файлами")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
