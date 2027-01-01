"""Проверка игровых данных «Района 404»: data/*.json (JSON Schema и ссылки между файлами)
и языков locales/*.xml (все ли строки на месте).

Использование:
    python tools/validate_data.py            # data и locales
    python tools/validate_data.py путь/к/data   (locales/, js/ и index.html ищутся рядом с ней)
Требуется: pip install jsonschema
Код возврата 0 — всё в порядке, 1 — есть ошибки.

То же самое игра проверяет сама при запуске и показывает ошибки на экране;
этот скрипт удобен, чтобы проверить файлы, не открывая браузер.
"""
import json
import re
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

try:
    from jsonschema import Draft202012Validator
    from referencing import Registry, Resource
except ImportError:
    sys.exit("Нужен пакет jsonschema: python -m pip install jsonschema")

DATA = Path(__file__).resolve().parent.parent / "data"
FILES = ["vehicles", "weapons", "law", "factions", "peds", "traffic", "pickups", "fire", "daytime", "camera", "jobs", "metro", "objects", "levels", "edge", "cyberdemon", "hell", "story", "dialogs", "mansion", "races", "billiards", "poker", "fights"]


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
        hd = v.get("handling", {})
        if "heli" in v or "jet" in v:   # вертолёт летает по своей физике (js/heli.js): разгон и сопротивление — в handling
            for k in ("accel", "coast"):
                if k not in hd:
                    err.append(f"vehicles.json › {vid} › handling: у вертолёта нужен «{k}»")
        else:             # машину разгоняет мотор через автомат (js/vehicles.js, ptDrive)
            if "engine" not in v:
                err.append(f"vehicles.json › {vid}: нужен engine (мощность, момент, передачи)")
            for k in ("accel", "coast"):
                if k in hd:
                    err.append(f"vehicles.json › {vid} › handling › {k}: только у вертолёта, машину разгоняет engine")
    jobs = d["jobs"]
    pm, ff = jobs.get("paramedic", {}), jobs.get("firefighter", {})
    if pm.get("vehicle") not in veh:
        err.append(f"jobs.json › paramedic › vehicle: нет машины «{pm.get('vehicle')}»")
    elif pm.get("capacity", 1) > veh[pm["vehicle"]].get("seats", 1) - 1:
        err.append("jobs.json › paramedic › capacity: больше, чем мест в машине без водителя")
    if ff.get("vehicle") not in veh:
        err.append(f"jobs.json › firefighter › vehicle: нет машины «{ff.get('vehicle')}»")
    elif "water_cannon" not in veh[ff["vehicle"]]:
        err.append(f"jobs.json › firefighter › vehicle: у «{ff['vehicle']}» нет water_cannon")
    bg = jobs.get("burglar", {})
    for vid in bg.get("vehicles", []):
        if vid not in veh:
            err.append(f"jobs.json › burglar › vehicles: нет машины «{vid}»")
    for rid, rc in (d.get("races") or {}).get("races", {}).items():
        for vid in rc.get("racers", []):
            if vid not in veh:
                err.append(f"races.json › {rid} › racers: нет машины «{vid}»")
        if rc.get("player_slot", 0) > len(rc.get("racers", [])):
            err.append(f"races.json › {rid} › player_slot: мест на решётке {len(rc.get('racers', [])) + 1}, а слот {rc['player_slot']}")
    for vid in ff.get("burning_cars", []):
        if vid not in veh:
            err.append(f"jobs.json › firefighter › burning_cars: нет машины «{vid}»")
    for vid in (d["vehicles"].get("repaint_shop") or {}).get("refuse_vehicles", []):
        if vid not in veh:
            err.append(f"vehicles.json › repaint_shop › refuse_vehicles: нет машины «{vid}»")

    mm = law.get("minor_max_stars")
    if not isinstance(mm, int) or not 0 <= mm <= stars:
        err.append("law.json › minor_max_stars: целое от 0 до max_stars")
    for k in ("star_cooldown", "lose_star_after_s", "cars_by_stars", "foot_cap_by_stars"):
        if len(law.get(k, [])) <= stars:
            err.append(f"law.json › {k}: нужно {stars + 1} чисел (от 0 до {stars} звёзд)")
    rb = law.get("roadblocks")
    if rb is not None:
        if len(rb.get("interval_by_stars", [])) <= stars:
            err.append(f"law.json › roadblocks › interval_by_stars: нужно {stars + 1} чисел")
        for k in ("distance", "cars"):
            v = rb.get(k, [])
            if len(v) != 2 or v[0] > v[1]:
                err.append(f"law.json › roadblocks › {k}: нужно [от, до]")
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
    for gid, g in d["vehicles"].get("groups", {}).items():
        for t in g.get("cars", {}):
            if t not in veh:
                err.append(f"vehicles.json › groups › {gid}: нет машины «{t}»")
    pk = d["traffic"].get("parked")
    if pk and pk["despawn_m"] <= pk["spawn_m"]:
        err.append("traffic.json › parked: despawn_m должно быть больше spawn_m")
    for r in d["jobs"].get("rewards", []):
        op = r["effect"]["op"]
        if op == "unlock_car":
            vid = r["effect"].get("car")
            if vid not in veh:
                err.append(f"jobs.json › rewards: нет машины «{vid}»")
            elif not d["traffic"].get("civilian_cars", {}).get(vid):
                err.append(f"jobs.json › rewards › {vid}: машины нет в traffic.json › civilian_cars — открывать нечего")
        if op in ("max_hp", "max_armor") and "value" not in r["effect"]:
            err.append(f"jobs.json › rewards › {r['mission']}: у {op} нужно value")
    for f in d["traffic"].get("street_gangs", {}).get("factions", {}):
        if f not in gangs:
            err.append(f"traffic.json › street_gangs: нет банды «{f}»")

    # сцены за окном метро (metro.json › scenes, lines › scenes)
    sc = d["metro"].get("scenes", {})
    for kid, k in sc.get("kinds", {}).items():
        w = f"metro.json › scenes › kinds › {kid}"
        for f in [k.get("gang"), *k.get("gangs", [])]:
            if f is not None and f not in gangs:
                err.append(f"{w}: нет банды «{f}»")
        for key in ("law",):
            if k.get(key) is not None and (k[key] not in units or k[key] not in veh):
                err.append(f"{w} › {key}: нет отряда с машиной «{k[key]}»")
        for v in k.get("vehicles", []):
            if v not in veh:
                err.append(f"{w} › vehicles: нет машины «{v}»")
        if k.get("runner") is not None and k["runner"] not in veh:
            err.append(f"{w} › runner: нет машины «{k['runner']}»")
    for lid, ln in d["metro"].get("lines", {}).items():
        ids = [st.get("id") for st in ln.get("stations", [])]
        for i, s in enumerate(ln.get("scenes", [])):
            w = f"metro.json › lines › {lid} › scenes[{i}]"
            if s.get("kind") not in sc.get("kinds", {}):
                err.append(f"{w}: нет вида сцены «{s.get('kind')}» в scenes › kinds")
            b = s.get("between", [])
            if any(x not in ids for x in b):
                err.append(f"{w} › between: нет таких станций на линии ({', '.join(b)})")
            elif len(b) == 2 and abs(ids.index(b[0]) - ids.index(b[1])) != 1:
                err.append(f"{w} › between: станции не соседние ({', '.join(b)})")

    weapons = d["weapons"].get("weapons", {})
    for where, ent in [*((f"law.json › units › {k}", v) for k, v in units.items()),
                       *((f"factions.json › gangs › {k}", v) for k, v in gangs.items())]:
        wid = ent.get("weapon", "pistol")
        if wid not in weapons or weapons[wid].get("melee"):
            err.append(f"{where} › weapon: нет огнестрельного оружия «{wid}»")
    for uid, u in units.items():
        wid = u.get("driver_weapon", {}).get("weapon")
        if wid is not None and (wid not in weapons or weapons[wid].get("melee")):
            err.append(f"law.json › units › {uid} › driver_weapon: нет огнестрельного оружия «{wid}»")
    for r in d["jobs"].get("board_rewards", []):
        wid = r["effect"].get("weapon")
        if r["effect"]["op"] == "give_weapon" and (wid not in weapons or weapons[wid].get("melee")):
            err.append(f"jobs.json › board_rewards › {r['vehicle']}: нет огнестрельного оружия «{wid}»")
        if r["vehicle"] not in veh:
            err.append(f"jobs.json › board_rewards: нет машины «{r['vehicle']}»")
    for h in fac.get("bandits", {}).get("heavy_weapons", []):
        wid = h.get("weapon")
        if wid not in weapons or weapons[wid].get("melee"):
            err.append(f"factions.json › bandits › heavy_weapons: нет огнестрельного оружия «{wid}»")
    for uid in law.get("parked_at_station", []):
        if uid not in units:
            err.append(f"law.json › parked_at_station: нет отряда «{uid}»")
    mb = law.get("military_base")
    if mb is not None:
        if mb.get("jeep") not in units:
            err.append(f"law.json › military_base › jeep: нет отряда «{mb.get('jeep')}»")
        if "army" not in units:
            err.append("law.json › military_base: солдаты части — отряд «army», его нет в units")
        gs = mb.get("group_size", [])
        if len(gs) != 2 or gs[0] > gs[1] or gs[0] < 1:
            err.append("law.json › military_base › group_size: нужно [от, до], от ≥ 1")
        wid = mb.get("officer", {}).get("weapon")
        if "officer" in mb and wid not in weapons:
            err.append(f"law.json › military_base › officer › weapon: нет оружия «{wid}»")
    for uid, u in units.items():
        if "look" in u and u["look"] not in units:
            err.append(f"law.json › units › {uid} › look: нет отряда «{u['look']}»")
    w = d["pickups"].get("ammo_box", {}).get("weapon")
    if w not in d["weapons"].get("weapons", {}):
        err.append(f"pickups.json › ammo_box: нет оружия «{w}»")
    err += object_refs(d["objects"].get("objects", {}))
    err += scatter_refs(d["objects"])
    err += story_refs(d)
    if "dialogs" in d:
        err += dialog_refs(d)
    return err


def dialog_keys(doc):
    """Ключи строк перевода, на которые ссылаются диалоги и прилавки (data/dialogs.json)."""
    keys = set()
    for npc in doc.get("npcs", {}).values():
        keys.add(npc["name"])
        if "title" in npc:
            keys.add(npc["title"])
        for node in npc["nodes"].values():
            if "text" in node:
                keys.add(node["text"])
            keys |= {v["text"] for v in node.get("texts", [])}
            keys |= {c["text"] for c in node.get("choices", [])}
    for sh in doc.get("shops", {}).values():
        keys |= {sh["poor"]} if "poor" in sh else set()
        for it in sh["items"]:
            keys |= {it[k] for k in ("name", "desc", "say", "say_owned") if k in it}
    return keys


def dialog_refs(d):
    """data/dialogs.json: узлы существуют, ответы ведут куда надо, прилавки и оружие найдены, нет тупиков."""
    doc, err = d["dialogs"], []
    weapons = d["weapons"].get("weapons", {})
    for nid, npc in doc["npcs"].items():
        nodes = npc["nodes"]
        if npc["start"] not in nodes:
            err.append(f"dialogs.json › {nid}: нет узла start «{npc['start']}»")
        for name, node in nodes.items():
            where = f"dialogs.json › {nid} › {name}"
            if "text" not in node and "texts" not in node:
                err.append(f"{where}: нужна реплика (text или texts)")
            if "texts" in node and any("if" not in v for v in node["texts"][:-1]):
                err.append(f"{where} › texts: без условия может быть только последняя реплика")
            if node.get("shop") and node["shop"] not in doc["shops"]:
                err.append(f"{where}: нет прилавка «{node['shop']}»")
            if not node.get("choices") and not node.get("do"):
                err.append(f"{where}: нет ни одного ответа — из узла не выйти")
            for c in node.get("choices", []):
                if c.get("to") not in (None, "end") and c["to"] not in nodes:
                    err.append(f"{where}: ответ ведёт в несуществующий узел «{c['to']}»")
    for sid, sh in doc["shops"].items():
        for it in sh["items"]:
            for fx in it.get("do", []):
                if "ammo" in fx and fx["ammo"]["gun"] not in weapons:
                    err.append(f"dialogs.json › shops › {sid} › {it['id']}: нет оружия «{fx['ammo']['gun']}»")
            if it.get("give") and it["give"] not in weapons:
                err.append(f"dialogs.json › shops › {sid} › {it['id']}: нет оружия «{it['give']}»")
    return err


STORY_KEY_FIELDS = {"say": ("who", "text"), "goto": ("label",), "wait_stars": ("label",), "time_limit": ("fail",), "win": ("text",), "card": ("text",)}


def story_steps(doc):
    """(где, шаг) для всех шагов всех миссий и кат-сцен."""
    for kind in ("missions", "cutscenes"):
        for sid, item in doc.get(kind, {}).items():
            for i, st in enumerate(item.get("steps", []), 1):
                yield f"{kind[:-1]} {sid} › шаг {i}", kind, sid, st


def story_keys(doc):
    """Ключи строк перевода, на которые ссылаются данные сюжета."""
    keys = {m["title"] for m in doc.get("missions", {}).values()}
    for _, _, _, st in story_steps(doc):
        (name, arg), = st.items()
        for f in STORY_KEY_FIELDS.get(name, ()):
            keys.add(arg[f])
        if name in ("objective", "toast", "fail"):
            keys.add(arg)
    return keys


def story_refs(d):
    """data/story.json: ссылки на кат-сцены, машины, банды, оружие; теги и флаги; у миссии есть конец."""
    doc, err = d["story"], []
    cuts, veh = doc.get("cutscenes", {}), d["vehicles"].get("vehicles", {})
    gangs, weapons = d["factions"].get("gangs", {}), d["weapons"].get("weapons", {})
    for kind in ("missions", "cutscenes"):
        for sid, item in doc.get(kind, {}).items():
            for i, st in enumerate(item.get("steps", []), 1):
                yield f"{kind[:-1]} {sid} › шаг {i}", kind, sid, st


def story_keys(doc):
    """Ключи строк перевода, на которые ссылаются данные сюжета."""
    keys = {m["title"] for m in doc.get("missions", {}).values()}
    for _, _, _, st in story_steps(doc):
        (name, arg), = st.items()
        for f in STORY_KEY_FIELDS.get(name, ()):
            keys.add(arg[f])
        if name in ("objective", "toast", "fail"):
            keys.add(arg)
        if name == "protect":
            keys |= {arg[f] for f in ("fail", "bar") if f in arg}
        if name == "crates":
            keys.add(arg["label"])
        if name == "deadline" and "fail" in arg:
            keys.add(arg["fail"])
        if name in ("tail", "ram"):
            keys |= {arg[f] for f in ("label", "fail_seen", "fail_lost", "fail_early", "fail_gun", "fail_escape") if f in arg}
    keys |= {o["text"] for o in doc.get("outfits", []) if o.get("text")}
    return keys


def story_refs(d):
    """data/story.json: ссылки на кат-сцены, машины, банды, оружие; теги и флаги; у миссии есть конец."""
    doc, err = d["story"], []
    cuts, veh = doc.get("cutscenes", {}), d["vehicles"].get("vehicles", {})
    gangs, weapons = d["factions"].get("gangs", {}), d["weapons"].get("weapons", {})
    for sid, item in {**{("missions", k): v for k, v in doc["missions"].items()}, **{("cutscenes", k): v for k, v in cuts.items()}}.items() if False else []:
        pass
    looks = doc.get("looks", {})
    for i, o in enumerate(doc.get("outfits", []), 1):
        if o["look"] not in looks:
            err.append(f"story.json › outfits › {i}: нет образа «{o['look']}» в looks")
        if o["after"] not in doc["missions"]:
            err.append(f"story.json › outfits › {i}: after — нет миссии «{o['after']}»")
    all_spawned = {st[n].get("tag") for k in ("missions", "cutscenes") for it in doc.get(k, {}).values() for st in it["steps"] for n in st if n in ("actor", "spawn_ped", "spawn_car", "drive", "raid", "brawl", "tail_car", "driver_out")}   # актёры живут между кат-сценами одной миссии
    for kind in ("missions", "cutscenes"):
        for sid, item in doc.get(kind, {}).items():
            if kind == "missions" and item.get("after") and item["after"] not in doc["missions"]:
                err.append(f"story.json › missions › {sid}: after — нет миссии «{item['after']}»")
            spawned, used, flags_set, flags_wait, ends = set(), [], set(), set(), False
            for i, st in enumerate(item["steps"], 1):
                where = f"story.json › {kind} › {sid} › шаг {i}"
                (name, arg), = st.items()
                locs = [arg] if name == "teleport" else [arg.get("at")] if isinstance(arg, dict) else []
                used += [(where, l["tag"]) for l in locs if isinstance(l, dict) and "tag" in l]
                if name == "cutscene" and arg not in cuts:
                    err.append(f"{where}: нет кат-сцены «{arg}»")
                elif name == "cam" and kind == "missions":
                    err.append(f"{where}: cam — только внутри кат-сцены (в миссии ставь cutscene)")
                elif name == "spawn_car":
                    if arg["type"] not in veh:
                        err.append(f"{where}: нет машины «{arg['type']}» в vehicles.json")
                    spawned.add(arg.get("tag"))
                elif name == "drive":
                    if arg["type"] not in veh:
                        err.append(f"{where}: нет машины «{arg['type']}» в vehicles.json")
                    spawned.add(arg["tag"])
                elif name == "actor":
                    if arg.get("gang") and arg["gang"] not in gangs:
                        err.append(f"{where}: нет банды «{arg['gang']}» в factions.json")
                    if isinstance(arg.get("look"), str) and arg["look"] not in looks:
                        err.append(f"{where}: нет образа «{arg['look']}» в looks")
                    spawned.add(arg["tag"])
                    used += [(where, l["tag"]) for l in (arg.get("face"),) if isinstance(l, dict) and "tag" in l]
                elif name == "dress":
                    if arg not in looks:
                        err.append(f"{where}: нет образа «{arg}» в looks")
                elif name in ("board", "alight"):
                    used += [(where, tg) for tg in [arg["car"], *arg.get("who", [])]]
                elif name in ("gunner", "chase"):
                    used += [(where, arg[f]) for f in ("car", "tag", "driver", "gunner") if f in arg]
                elif name == "crates":
                    used.append((where, arg["car"]))
                elif name == "tail_car":
                    if arg["type"] not in veh:
                        err.append(f"{where}: нет машины «{arg['type']}» в vehicles.json")
                    spawned.add(arg["tag"])
                elif name in ("driver_in", "driver_out"):
                    used += [(where, arg["car"]), (where, arg["tag"])]
                    if name == "driver_out":
                        spawned.add(arg["tag"])
                elif name in ("tail", "ram"):
                    used.append((where, arg["car"]))
                elif name == "protect":
                    used.append((where, arg["tag"]))
                    if not arg.get("off") and "fail" not in arg:
                        err.append(f"{where}: protect без fail")
                elif name == "combat":
                    used += [(where, tg) for tg in [*arg.get("allies", []), arg.get("vip"), arg.get("cover")] if tg]
                elif name == "brawl":
                    spawned.add(arg["tag"])
                elif name == "bout" and not arg.get("off"):
                    ids = {q["id"] for q in d["fights"].get("fighters", [])}
                    for k in ("a", "b"):
                        if arg[k] not in ids:
                            err.append(f"{where}: нет бойца «{arg[k]}» в fights.json")
                    if arg["win"] not in (arg["a"], arg["b"]):
                        err.append(f"{where}: win — не из этой пары")
                elif name == "raid":
                    if arg["type"] not in veh:
                        err.append(f"{where}: нет машины «{arg['type']}» в vehicles.json")
                    if arg["gang"] not in gangs:
                        err.append(f"{where}: нет банды «{arg['gang']}» в factions.json")
                    spawned.add(arg["tag"])
                elif name in ("act", "despawn"):
                    used.append((where, arg["tag"]))
                    used += [(where, arg[k]["tag"]) for k in ("walk", "face") if isinstance(arg.get(k), dict) and "tag" in arg[k]]
                elif name == "say" and arg.get("by"):
                    used.append((where, arg["by"]))
                elif name == "spawn_ped":
                    if arg.get("gang") and arg["gang"] not in gangs:
                        err.append(f"{where}: нет банды «{arg['gang']}» в factions.json")
                    spawned.add(arg.get("tag"))
                elif name == "wait_dead":
                    used.append((where, arg["tag"]))
                elif name == "give" and arg.get("weapon") and arg["weapon"] not in weapons:
                    err.append(f"{where}: нет оружия «{arg['weapon']}» в weapons.json")
                elif name == "wait_flag":
                    flags_wait.add(arg)
                elif name == "set" and arg.get("flag"):
                    flags_set.add(arg["flag"])
                elif name in ("win", "fail"):
                    ends = True
            for where, tag in used:
                if tag not in spawned and tag not in all_spawned:
                    err.append(f"{where}: тег «{tag}» нигде не создаётся (spawn_car / spawn_ped с tag)")
            # флаг может подниматься из кода (storyFlag) — это не ошибка, но подскажем
            if kind == "missions" and not ends:
                err.append(f"story.json › missions › {sid}: нет шага win или fail — миссия сочтётся пройденной, когда кончатся шаги; добавь win явно")
    return err


def scatter_refs(doc):
    """Правила scatter (tools/objects.py scatter) ссылаются на существующие ассеты; у area — asset или kit."""
    err, assets = [], doc.get("objects", {})
    for rid, r in ((doc.get("scatter") or {}).get("rules") or {}).items():
        w = f"objects.json › scatter › rules › {rid}"
        used = [r.get("asset")] + [k.get("asset") for k in r.get("kit", [])] + [c.get("asset") for c in r.get("with", [])]
        for a in used:
            if a is not None and a not in assets:
                err.append(f"{w}: нет ассета «{a}»")
        if r.get("place") == "area" and bool(r.get("asset")) == bool(r.get("kit")):
            err.append(f"{w}: у area нужен ровно один из asset и kit")
        elif r.get("place") == "yard" and (not r.get("kit") or "asset" in r):
            err.append(f"{w}: у yard нужен kit (без asset)")
        elif r.get("place") not in ("area", "yard") and (not r.get("asset") or "kit" in r):
            err.append(f"{w}: нужен asset (kit — только у area и yard)")
        for b in r.get("busy_if", []):
            if b not in doc["scatter"]["rules"]:
                err.append(f"{w} › busy_if: нет правила «{b}»")
        if r.get("place") in ("path", "road") and not r.get("roads"):
            err.append(f"{w}: у {r.get('place')} нужен roads")
    return err


def object_refs(assets):
    """Ассеты объектов: цвета $имя есть в colors; объекты карт citymaps/*.citymap.json ссылаются на существующие ассеты."""
    err = []
    for aid, a in assets.items():
        names = set(a.get("colors", {}))
        lists = [("draw", a.get("draw", []))]
        if isinstance(a.get("breakable"), dict):
            lists.append(("breakable › draw", a["breakable"].get("draw", [])))
        for where, shapes in lists:
            for i, sh in enumerate(shapes):
                for k in ("fill", "stroke"):
                    v = sh.get(k)
                    if isinstance(v, str) and v.startswith("$") and v[1:] not in names:
                        err.append(f"objects.json › {aid} › {where}[{i}] › {k}: нет цвета «{v[1:]}» в colors")
    maps_dir = Path(__file__).resolve().parent.parent / "citymaps"
    for path in sorted(maps_dir.glob("*.citymap.json")):
        try:
            objs = json.loads(path.read_text(encoding="utf-8")).get("objects") or []
        except (OSError, ValueError):
            continue                                    # формат карты проверяет tools/validate.py
        bad = {}
        for o in objs:
            if o.get("asset") not in assets:
                bad.setdefault(o.get("asset"), []).append(o.get("id"))
        for a, ids in bad.items():
            err.append(f"citymaps/{path.name}: нет ассета «{a}» в objects.json (объекты: {', '.join(map(str, ids[:5]))}{' …' if len(ids) > 5 else ''})")
    return err


PLURAL = {"zero", "one", "two", "few", "many", "other"}


def parse_locale(path):
    """{ключ: ('s'|'plural'|'list', длина списка)} и id из корня <locale>."""
    root = ET.parse(path).getroot()
    if root.tag != "locale":
        raise ValueError("корневой тег должен быть <locale>")
    keys, errors = {}, []
    for g in root:
        for e in g:
            key = f"{g.tag}.{e.get('id')}"
            if e.get("id") is None:
                errors.append(f"<{g.tag}> › <{e.tag}> без id")
            elif key in keys:
                errors.append(f"{key}: повторяется")
            if e.tag == "list":
                keys[key] = ("list", len(list(e)))
            elif e.tag == "s":
                kids = list(e)
                keys[key] = ("plural", 0) if kids and all(k.tag in PLURAL for k in kids) else ("s", 0)
            else:
                errors.append(f"<{g.tag}> › <{e.tag}>: ожидался <s> или <list>")
    return root.get("id"), keys, errors


def code_keys(game_dir, groups):
    """Ключи, которые код запрашивает буквально: 'группа.id' в кавычках и data-i18n в HTML."""
    files = [game_dir / "index.html", *sorted((game_dir / "js").rglob("*.js"))]
    src = "\n".join(f.read_text(encoding="utf-8") for f in files if f.exists())
    keys = {f"{g}.{i}" for g, i in re.findall(r"""['"]([a-z_]+)\.([A-Za-z0-9_]+)['"]""", src)
            if g in groups and i not in {"js", "json", "xml"}}   # 'gangs.js' — имя файла, не строка
    keys |= set(re.findall(r'data-i18n(?:-html)?="([\w.]+)"', src))
    return keys


def dynamic_keys(game_dir):
    """Ключи, которые код собирает из кусков, — кандидаты (берутся только те, что есть в языке):
    подсказки внизу экрана t('hints.'+hk), где hk — из выражения в render/hud.js и функций *Hint() ('metro_board'+'_touch'),
    и t('metro.'+…) с особыми значениями вроде 'depot'."""
    files = sorted((game_dir / "js").rglob("*.js"))
    src = "\n".join(f.read_text(encoding="utf-8") for f in files)
    parts = [m.group(1) for m in re.finditer(r"[,\s]hk=(.*?);", src)]
    parts += [c for c in src.split("\nfunction ") if re.match(r"\w+Hint\(", c)]   # тело — до следующей функции
    lits = set(re.findall(r"'([a-z_]+)'", "\n".join(parts)))
    suf = {w for w in lits if w.startswith("_")}
    out = {f"hints.{w}" for w in lits} | {f"hints.{w}{s}" for w in lits for s in suf}
    for m in re.finditer(r"t\('metro\.'\+(\w+)\(", src):   # t('metro.'+metroDest(tr)) — строки из тела функции
        body = re.search(r"(?:const|function)\s+" + m.group(1) + r"\b[^\n]*", src)
        if body:
            out |= {f"metro.{w}" for w in re.findall(r"'([a-z_]+)'", body.group(0))}
    try:   # надписи наград смен — ключи лежат в data/jobs.json › rewards, а не в коде
        jobs = json.loads((game_dir / "data" / "jobs.json").read_text(encoding="utf-8"))
        out |= {r["toast"] for r in jobs.get("rewards", []) + jobs.get("board_rewards", [])}
    except (OSError, ValueError, KeyError):
        pass
    for arr, var, grp in re.findall(r"\[([^\[\]]*)\]\.(?:map|forEach)\(\(?(\w+)\)?=>[^;]*?t\('(\w+)\.'\+\2\)", src):
        out |= {f"{grp}.{w}" for w in re.findall(r"'(\w+)'", arr)}   # ['god','hold'].map(k=>…t('dev.'+k))
    return out


def check_locales(loc_dir, game_dir, docs):
    """Ошибки и предупреждения по языкам."""
    err, warn = [], []
    man = ET.parse(loc_dir / "locales.xml").getroot()
    entries = [(e.get("id"), e.get("file")) for e in man if e.tag == "locale"]
    default = man.get("default") or entries[0][0]
    locs = {}
    for lid, file in entries:
        try:
            got_id, keys, errors = parse_locale(loc_dir / file)
        except (OSError, ET.ParseError, ValueError) as e:
            err.append(f"{file}: {e}")
            continue
        err += [f"{file}: {x}" for x in errors]
        if not ET.parse(loc_dir / file).getroot().get("flag"):
            warn.append(f"{file}: нет атрибута flag (эмодзи флага для меню)")
        if got_id != lid:
            err.append(f"{file}: id=\"{got_id}\", а в locales.xml — \"{lid}\"")
        locs[lid] = (file, keys)
    if default not in locs:
        err.append(f"locales.xml: нет языка по умолчанию «{default}»")
        return err, warn
    dfile, dkeys = locs[default]
    groups = {k.split(".")[0] for k in dkeys}

    need = code_keys(game_dir, groups)
    need |= dynamic_keys(game_dir) & dkeys.keys()
    if docs:
        for vid in docs["vehicles"].get("vehicles", {}):
            need |= {f"cars.{vid}", f"car_roles.{vid}", f"car_blurbs.{vid}"}
        need |= {f"weapons.{w}" for w in docs["weapons"].get("weapons", {})}
        for gid in docs["factions"].get("gangs", {}):
            need |= {f"gangs.{gid}", f"gang_bail.{gid}"}
        for ln in docs["metro"].get("lines", {}).values():
            need.add(f"metro.line_{ln.get('name')}")
            need |= {f"metro.{st.get('id')}" for st in ln.get("stations", [])}
        if "story" in docs:
            need |= story_keys(docs["story"])
        if "dialogs" in docs:
            need |= dialog_keys(docs["dialogs"])
        if "fights" in docs:   # имена бойцов клуба и подсказки о том, как кто бьёт (js/fights.js собирает ключи из кусков)
            need |= {f["name"] for f in docs["fights"]["fighters"]}
            need |= {f"fight.hint_{k}_{s}" for k in ("power", "speed", "chin", "stamina", "skill", "aggr") for s in ("hi", "lo")}
        stars = docs["law"].get("max_stars", 0)
        if dkeys.get("wanted.by_stars", ("list", 0))[1] <= stars:
            err.append(f"{dfile}: в <wanted> › by_stars нужно {stars + 1} строк (от 0 до {stars} звёзд)")
    maps_json = game_dir / "maps" / "maps.json"           # список карт для меню
    if maps_json.exists():
        try:
            maps = json.loads(maps_json.read_text(encoding="utf-8")).get("maps", [])
        except json.JSONDecodeError as e:
            err.append(f"maps/maps.json: {e}")
            maps = []
        for m in maps:
            mid = m.get("id")
            if not isinstance(mid, str) or not re.fullmatch(r"[a-z0-9_-]+", mid, re.I):
                err.append(f"maps/maps.json: плохой id {mid!r}")
                continue
            if not m.get("procedural") and not (game_dir / "maps" / f"{mid}.js").exists():
                err.append(f"maps/maps.json: нет файла maps/{mid}.js (сделай его tools/citymap2js.py)")
            need.add(f"maps.{mid}")
            if f"maps.{mid}_note" in dkeys:
                need.add(f"maps.{mid}_note")
    for k in sorted(need - dkeys.keys()):
        err.append(f"{dfile}: нет строки «{k}» (её использует игра или данные)")
    unused = sorted(k for k in dkeys.keys() - need if not k.startswith("streets."))
    if unused:
        warn.append(f"{dfile}: строки не используются в коде: " + ", ".join(unused))

    for lid, (file, keys) in locs.items():
        if lid == default:
            continue
        missing = sorted(dkeys.keys() - keys.keys())
        if missing:
            warn.append(f"{file}: нет {len(missing)} строк — будут взяты из {dfile}: " + ", ".join(missing))
        extra = sorted(keys.keys() - dkeys.keys())
        if extra:
            warn.append(f"{file}: лишние строки (их нет в {dfile}): " + ", ".join(extra))
        for k in sorted(keys.keys() & dkeys.keys()):
            (a, na), (b, nb) = dkeys[k], keys[k]
            if a != b:
                err.append(f"{file}: «{k}» — {b}, а в {dfile} — {a}")
            elif k.startswith("streets.") and a == "list" and nb < na:
                err.append(f"{file}: в списке «{k}» {nb} названий, а нужно {na}")
    return err, warn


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
    full = len(docs) == len(FILES)
    if full:
        refs = cross_refs(docs)
        if refs:
            failed = True
            print(f"✖ ссылки между файлами: ошибок {len(refs)}")
            for e in refs:
                print("   ", e)
        else:
            print("✔ ссылки между файлами")

    loc_dir = data_dir.parent / "locales"
    if loc_dir.exists():
        lerr, lwarn = check_locales(loc_dir, data_dir.parent, docs if full else None)
        if lerr:
            failed = True
            print(f"✖ языки (locales): ошибок {len(lerr)}")
            for e in lerr:
                print("   ", e)
        else:
            print("✔ языки (locales)")
        for w in lwarn:
            print("  ⚠", w)
    for w in shadowed_t(data_dir.parent):
        print("  ⚠", w)
    return 1 if failed else 0


# локальная переменная или параметр с именем t закрывает функцию перевода t() (js/README.md › Правила)
SHADOW_T = re.compile(r"(?:\b(?:const|let|var)\s+t\b(?!\w)|\bfor\s*\(\s*(?:const|let)\s+t\b(?!\w)|[,(]\s*t\s*=>|\bfunction\s*\w*\(\s*t\s*[,)]|[,{]\s*t\s*=(?![=>]))")


def shadowed_t(game_dir):
    """Где в js/ имя t занято локально (грубый поиск по тексту: комментарии и строки тоже попадают)."""
    out = []
    for f in sorted((game_dir / "js").rglob("*.js")):
        for n, line in enumerate(f.read_text(encoding="utf-8").splitlines(), 1):
            if SHADOW_T.search(line.split("//")[0]):
                out.append(f"{f.relative_to(game_dir).as_posix()}:{n}: переменная t закрывает функцию перевода t() — дай другое имя")
    return out


if __name__ == "__main__":
    sys.exit(main(sys.argv))
