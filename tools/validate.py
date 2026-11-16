"""Проверка файлов CityMap по JSON Schema (spec/) и ссылочной целостности.

Использование:
    python tools/validate.py карта.citymap.json [ещё.engine.json ...]
Требуется: pip install jsonschema
Код возврата 0 — всё в порядке, 1 — есть ошибки.
"""
import json
import sys
from pathlib import Path

try:
    from jsonschema import Draft202012Validator
    from referencing import Registry, Resource
except ImportError:
    sys.exit("Нужен пакет jsonschema: python -m pip install jsonschema")

SPEC = Path(__file__).resolve().parent.parent / "editor" / "spec"
SCHEMAS = {
    "citymap": SPEC / "citymap.schema.json",
    "citymap-baked": SPEC / "citymap-baked.schema.json",
}


def load_registry():
    registry = Registry()
    loaded = {}
    for fmt, path in SCHEMAS.items():
        schema = json.loads(path.read_text(encoding="utf-8"))
        resource = Resource.from_contents(schema)
        # Схемы ссылаются друг на друга по имени файла и по $id
        registry = registry.with_resource(schema["$id"], resource).with_resource(path.name, resource)
        loaded[fmt] = schema
    return registry, loaded


def semantic_errors(doc):
    """То, что схема выразить не может (только для исходника)."""
    errors, seen = [], {}
    collections = ["buildingTypes", "roads", "terrain", "buildings", "districts"]
    items = [("meta.underlays", u) for u in doc.get("meta", {}).get("underlays", [])]
    items += [(c, o) for c in collections for o in doc.get(c, [])]
    for coll, obj in items:
        oid = obj.get("id")
        if oid in seen:
            errors.append(f"{coll}: id «{oid}» повторяется (уже в {seen[oid]})")
        seen[oid] = coll
    type_ids = {t.get("id") for t in doc.get("buildingTypes", [])}
    for b in doc.get("buildings", []):
        if b.get("typeId") not in type_ids:
            errors.append(f"buildings: {b.get('id')} ссылается на несуществующий тип «{b.get('typeId')}»")
    return errors


def validate(path, registry, schemas):
    doc = json.loads(Path(path).read_text(encoding="utf-8"))
    fmt = doc.get("format") if isinstance(doc, dict) else None
    if fmt not in schemas:
        return [f"неизвестный format: {fmt!r}"]
    validator = Draft202012Validator(schemas[fmt], registry=registry)
    errors = [f"{e.json_path}: {e.message}" for e in sorted(validator.iter_errors(doc), key=lambda e: list(e.path))]
    if fmt == "citymap":
        errors += semantic_errors(doc)
    return errors


def main(argv):
    if len(argv) < 2:
        sys.exit(__doc__)
    registry, schemas = load_registry()
    failed = False
    for path in argv[1:]:
        errors = validate(path, registry, schemas)
        if errors:
            failed = True
            print(f"✖ {path}: ошибок {len(errors)}")
            for e in errors[:50]:
                print("   ", e)
        else:
            print(f"✔ {path}")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
