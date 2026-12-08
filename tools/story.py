"""Сюжет «Района 404»: миссии и кат-сцены из data/story.json — посмотреть, проверить точки на карте.

    python tools/story.py list                  # все миссии и кат-сцены: шагов, старт, карта, точки
    python tools/story.py show example          # шаги по порядку, с русскими текстами (миссия или кат-сцена)
    python tools/story.py points butovo         # метки story_point на карте (id, ключ, координаты в метрах)
    python tools/story.py check butovo          # какие {point} из сюжета не расставлены на карте и какие метки лишние

Метки (story_point) ставятся в редакторе карты (инструмент «Объект», категория «Сюжет») или
`python tools/mapedit.py butovo add …`; ключ метки — props.story. Проверка формата и ссылок — tools/validate_data.py.
Формат шагов — data/README.md › «Сюжет».
"""
import json
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def load_story():
    return json.loads((ROOT / "data" / "story.json").read_text(encoding="utf-8"))


def ru_texts():
    out = {}
    for g in ET.parse(ROOT / "locales" / "ru.xml").getroot():
        for e in g:
            if e.tag == "s" and not len(e):
                out[f"{g.tag}.{e.get('id')}"] = " ".join((e.text or "").split())
    return out


def loc_text(l):
    if l == "player":
        return "игрок"
    if not isinstance(l, dict):
        return str(l)
    for k in ("place", "point", "tag"):
        if k in l:
            return f"{k}:{l[k]}"
    if "m" in l:
        return f"{l['m'][0]:g}, {l['m'][1]:g} м"
    return json.dumps(l, ensure_ascii=False)


def describe(name, a, tx):
    q = lambda k: f"«{tx.get(k, k)}»"
    if name == "say":
        return f"{tx.get(a['who'], a['who'])}: {q(a['text'])}" + (f" ({a['s']} с)" if "s" in a else "") + (" [не ждать]" if a.get("wait") is False else "")
    if name == "goto":
        return f"цель {q(a['label'])} → {loc_text(a['at'])}, радиус {a.get('r_m', 12)} м" + (f", {'на машине' if a['in'] == 'car' else 'пешком'}" if "in" in a else "")
    if name == "cam":
        return f"камера → {loc_text(a['at'])}" + (f", масштаб {a['zoom']}" if "zoom" in a else "") + f", за {a.get('s', 0)} с"
    if name == "fade":
        return f"затемнение до {a['to']} за {a.get('s', 0)} с"
    if name == "spawn_car":
        return f"машина {a['type']} у {loc_text(a['at'])}" + (f" [тег {a['tag']}]" if "tag" in a else "") + (", едет сама" if a.get("driver") else "")
    if name == "drive":
        return f"машина {a['type']} едет {loc_text(a['from'])} → {loc_text(a['to'])}, {a['kmh']} км/ч [тег {a['tag']}]"
    if name == "card":
        return f"подпись {q(a['text'])}, {a['s']} с"
    if name == "spawn_ped":
        return f"{a.get('n', 1)} чел." + (f" банды {a['gang']}" if "gang" in a else "") + f" у {loc_text(a['at'])}" + (f" [тег {a['tag']}]" if "tag" in a else "")
    if name == "teleport":
        return loc_text(a)
    if name in ("objective", "toast", "fail"):
        return q(a)
    if name == "win":
        return (f"награда ${a['reward']}" if "reward" in a else "без награды") + (f", {q(a['text'])}" if "text" in a else "")
    if name == "time_limit":
        return f"{a['s']} с, иначе {q(a['fail'])}"
    if name == "wait_stars":
        return f"розыск ≤ {a['max']}★"
    return json.dumps(a, ensure_ascii=False)


def point_keys(steps):
    """Ключи {point} в шагах."""
    out = []
    for st in steps:
        (name, arg), = st.items()
        for l in ([arg] if name == "teleport" else [w[k] for w in arg["cars"] for k in ("from", "to")] if name == "raid" else [arg.get(k) for k in ("at", "walk", "face", "from", "to")] if isinstance(arg, dict) else []):
            if isinstance(l, dict) and "point" in l:
                out.append(l["point"])
    return out


def cmd_list(story):
    print("Миссии:")
    for sid, m in story["missions"].items():
        st = m.get("start")
        start = "вручную" if not st else f"у {loc_text(st['at'])}, радиус {st.get('r_m', 6)} м"
        pts = sorted(set(point_keys(m["steps"])))
        print(f"  {sid:<22} шагов {len(m['steps']):>3}  старт: {start}  карта: {m.get('map', 'любая')}" + (f"  точки: {', '.join(pts)}" if pts else ""))
    print("Кат-сцены:")
    for sid, c in story["cutscenes"].items():
        print(f"  {sid:<22} шагов {len(c['steps']):>3}")


def cmd_show(story, sid):
    tx = ru_texts()
    item = story["missions"].get(sid) or story["cutscenes"].get(sid)
    if not item:
        sys.exit(f"нет миссии или кат-сцены «{sid}» (python tools/story.py list)")
    kind = "миссия" if sid in story["missions"] else "кат-сцена"
    print(f"{kind} {sid}" + (f" — {tx.get(item['title'], item['title'])}" if "title" in item else ""))
    for i, st in enumerate(item["steps"], 1):
        (name, arg), = st.items()
        print(f"  {i:>2}. {name:<10} {describe(name, arg, tx)}")


def map_points(mapname):
    path = ROOT / "citymaps" / f"{mapname}.citymap.json"
    if not path.exists():
        sys.exit(f"нет карты {path.name}")
    objs = json.loads(path.read_text(encoding="utf-8")).get("objects", [])
    return [o for o in objs if o.get("asset") == "story_point"]


def used_points(story):
    out = {}
    for sid, m in story["missions"].items():
        keys = point_keys(m["steps"]) + (point_keys([{"teleport": m["start"]["at"]}]) if m.get("start") else [])
        for k in keys:
            out.setdefault(k, []).append(sid)
    for sid, c in story["cutscenes"].items():
        for k in point_keys(c["steps"]):
            out.setdefault(k, []).append(sid)
    return out


def cmd_points(mapname):
    for o in map_points(mapname):
        print(f"{o['id']:<22} {str((o.get('props') or {}).get('story')):<24} {o['x']:g}, {o['y']:g}")


def cmd_check(story, mapname):
    have = {(o.get("props") or {}).get("story"): o for o in map_points(mapname)}
    used = used_points(story)
    bad = 0
    for key, where in sorted(used.items()):
        if key not in have:
            bad += 1
            print(f"✖ точки «{key}» нет на карте {mapname} (нужна в: {', '.join(sorted(set(where)))})")
    for key in sorted(k for k in have if k not in used):
        print(f"⚠ метка «{key}» на карте есть, а сюжет её не использует")
    print("✔ все точки на месте" if not bad else f"не хватает точек: {bad}")
    return 1 if bad else 0


def main(argv):
    if len(argv) < 2 or argv[1] not in ("list", "show", "points", "check"):
        print(__doc__)
        return 0
    story = load_story()
    cmd, args = argv[1], argv[2:]
    if cmd == "list":
        cmd_list(story)
    elif cmd == "show" and args:
        cmd_show(story, args[0])
    elif cmd == "points" and args:
        cmd_points(args[0])
    elif cmd == "check" and args:
        return cmd_check(story, args[0])
    else:
        print(__doc__)
    return 0


if __name__ == "__main__":
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    sys.exit(main(sys.argv))
