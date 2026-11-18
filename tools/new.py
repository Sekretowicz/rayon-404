"""Контент «Района 404»: машины, оружие, банды, отряды силовиков — одной командой.

Копирует запись-образец в data/*.json с тем же форматированием, дописывает строки
во все языки (locales), при нужде — в трафик, затем запускает tools/validate_data.py.
Если проверка не прошла, все файлы возвращаются как были.

Виды: vehicle (машина), weapon (оружие), gang (банда), unit (отряд силовиков, law.json).

    python tools/new.py list                       # все id по видам
    python tools/new.py get vehicle fire           # запись целиком + её строки
    python tools/new.py add vehicle bus --from van --name "Автобус" "Bus" --role "Гражданский · огромный" "Civilian · huge" \\
        --traffic 4 --set length_m=9 max_speed_kmh=70 handling.turn=0.03 colors=work_van
    python tools/new.py add vehicle ambulance --from van --name "Скорая" "Ambulance" --look fire
    python tools/new.py add weapon smg --from rifle --name "пистолет-пулемёт" "SMG" --set damage=18 fire_interval=0.07
    python tools/new.py add gang triads --from mafia --name "Триады" "Triads" --bail "Триады вышли!" "Triads bail out!" --street 20
    python tools/new.py add unit riot --from swat --set crew=6        # отряду нужна и машина с тем же id
    python tools/new.py set vehicle bus max_speed_kmh=75 colors='[["#e8b923", "#1a1a1d"]]'
    python tools/new.py set vehicle bus traffic=0                    # убрать из трафика (traffic / street — особые поля)
    python tools/new.py rm vehicle bus             # запись, строки, трафик; откажет, если на id ссылаются (--force — всё равно)

Значения --set: JSON (140, 0.5, true, [..]) или строка; вложенные поля — через точку.
--name/--role/--blurb/--bail: по значению на язык в порядке locales.xml (ru en kz); без --role/--blurb/--bail берётся текст образца
(--blurb — шуточное описание машины в справочнике G).
--look ID: машина рисуется как ID (только для машин с особым видом из CAR_DRAW в js/render/vehicles.js);
без него новая машина рисуется общим кодом (как седан).
--no-check: не запускать проверку.
"""
import re
import sys

from _textedit import DATA, GAME, display, element_xml, inline, load_json, load_locales, parse_value, read, validate, write

KINDS = {
    "vehicle": {"file": "vehicles.json", "path": ("vehicles",), "strings": {"name": "cars", "role": "car_roles", "blurb": "car_blurbs"}},
    "weapon": {"file": "weapons.json", "path": ("weapons",), "strings": {"name": "weapons"}},
    "gang": {"file": "factions.json", "path": ("gangs",), "strings": {"name": "gangs", "bail": "gang_bail"}},
    "unit": {"file": "law.json", "path": ("units",), "strings": {}},
}
# особые поля: вес в traffic.json
WEIGHTS = {"vehicle": ("traffic", ("civilian_cars",)), "gang": ("street", ("street_gangs", "factions"))}
CORE_IDS = {"fist", "pistol", "skull", "police", "army"}   # упоминаются в коде напрямую (data/README.md)
RENDER = GAME / "js" / "render" / "vehicles.js"


class Files:
    """Открытые файлы данных; сохраняются все разом, откатываются все разом."""

    def __init__(self):
        self.json, self.orig = {}, {}
        self.locs, self.default = load_locales()

    def data(self, name):
        if name not in self.json:
            p = DATA / name
            self.orig[p] = read(p)
            self.json[name] = load_json(p)
        return self.json[name]

    def save(self):
        for name, jt in self.json.items():
            jt.check()
            write(DATA / name, jt.text)
        for _, loc in self.locs:
            self.orig.setdefault(loc.path, read(loc.path))
            loc.save()

    def remember(self, path):
        self.orig.setdefault(path, read(path))

    def rollback(self):
        for p, text in self.orig.items():
            write(p, text)


def parse_args(argv):
    pos, opt, cur = [], {}, None
    for a in argv:
        if a.startswith("--"):
            cur = a[2:]
            opt.setdefault(cur, [])
        elif cur:
            opt[cur].append(a)
        else:
            pos.append(a)
    return pos, opt


def kv(pairs):
    out = []
    for p in pairs:
        if "=" not in p:
            sys.exit(f"--set {p}: нужно поле=значение")
        k, v = p.split("=", 1)
        out.append((k, parse_value(v)))
    return out


def check_id(i):
    if not re.fullmatch(r"[a-z][a-z0-9_]*", i):
        sys.exit(f"id «{i}»: латиница в нижнем регистре, цифры, _ (как sedan, fire_truck)")


def apply_set(f, kind, vid, pairs):
    k = KINDS[kind]
    jt = f.data(k["file"])
    base = k["path"] + (vid,)
    for field, val in pairs:
        if kind in WEIGHTS and field == WEIGHTS[kind][0]:
            set_weight(f, kind, vid, val)
            continue
        path = jt.resolve(base + tuple(field.split(".")), must_exist=False)
        jt.set(path, val)


def set_weight(f, kind, vid, w):
    _, wpath = WEIGHTS[kind]
    tr = f.data("traffic.json")
    path = wpath + (vid,)
    if not w:
        if tr.has(path):
            tr.delete(path)
    else:
        tr.set(path, w)


def strings_of(f, kind, vid):
    out = {}
    for opt, group in KINDS[kind]["strings"].items():
        out[f"{group}.{vid}"] = [(lid, loc.entries().get(f"{group}.{vid}")) for lid, loc in f.locs]
    return out


def look_line(vid, src):
    return f"CAR_DRAW.{vid}=CAR_DRAW.{src};   // tools/new.py: выглядит как {src}"


def car_draw_ids():
    m = re.search(r"^const CAR_DRAW=\{(.*)\};", read(RENDER), re.M)
    return set(re.findall(r"(?:^|,)([a-z_0-9]+):", m.group(1))) if m else set()


def finish(f, no_check):
    f.save()
    if no_check:
        return
    ok, lines = validate()
    for l in lines:
        print(l)
    if ok:
        print("✔ проверка пройдена")
    else:
        f.rollback()
        sys.exit("✖ проверка не пройдена — все файлы возвращены как были")


def cmd_list(kind=None):
    f = Files()
    for k, spec in KINDS.items():
        if kind and k != kind:
            continue
        print(f"{k}: {' '.join(f.data(spec['file']).keys(spec['path']))}")


def cmd_get(kind, vid):
    f = Files()
    spec = KINDS[kind]
    jt = f.data(spec["file"])
    print(f"{spec['file']} › {'.'.join(spec['path'])}.{vid}:")
    print(jt.raw(spec["path"] + (vid,)))
    if kind in WEIGHTS:
        _, wpath = WEIGHTS[kind]
        tr = f.data("traffic.json")
        print(f"traffic.json › {'.'.join(wpath)}.{vid}: {tr.get(wpath + (vid,)) if tr.has(wpath + (vid,)) else '— (нет)'}")
    for key, vals in strings_of(f, kind, vid).items():
        print(key + ": " + " | ".join(f"{lid}: {display(e) if e is not None else '—'}" for lid, e in vals))
    if kind == "vehicle":
        src = read(RENDER)
        m = re.search(rf"^CAR_DRAW\.{vid}=CAR_DRAW\.(\w+);", src, re.M)
        print("вид: " + (f"как {m.group(1)}" if m else "особый (CAR_DRAW)" if vid in car_draw_ids() else "общий (как седан)"))


def cmd_add(kind, vid, opt):
    spec = KINDS[kind]
    check_id(vid)
    src = (opt.get("from") or [None])[0]
    if not src:
        sys.exit("нужен образец: --from ID (см. tools/new.py list)")
    f = Files()
    jt = f.data(spec["file"])
    if jt.has(spec["path"] + (vid,)):
        sys.exit(f"{kind} «{vid}» уже есть")
    if not jt.has(spec["path"] + (src,)):
        sys.exit(f"нет образца {kind} «{src}». Есть: {' '.join(jt.keys(spec['path']))}")
    jt.copy(spec["path"] + (src,), vid)

    # строки
    n = len(f.locs)
    for opt_name, group in spec["strings"].items():
        vals = opt.get(opt_name)
        if opt_name == "name" and not vals:
            sys.exit(f"нужно название: --name {' '.join('…' for _ in range(n))} (языки: {' '.join(l for l, _ in f.locs)})")
        if vals and len(vals) > n:
            sys.exit(f"--{opt_name}: не больше {n} значений ({' '.join(l for l, _ in f.locs)})")
        vals = vals or []
        for i, (lid, loc) in enumerate(f.locs):
            if i < len(vals) and vals[i] != "-":
                loc.set(f"{group}.{vid}", element_xml(vid, vals[i]))
            else:   # текст образца
                raw = loc.raw(f"{group}.{src}")
                if raw:
                    loc.set(f"{group}.{vid}", re.sub(r'id="[^"]*"', f'id="{vid}"', raw, count=1))

    # трафик / уличные банды
    if kind in WEIGHTS:
        wname = WEIGHTS[kind][0]
        if opt.get(wname):
            set_weight(f, kind, vid, parse_value(opt[wname][0]))

    apply_set(f, kind, vid, kv(opt.get("set", [])))

    # вид машины
    hints = []
    if kind == "vehicle":
        look = (opt.get("look") or [None])[0]
        special = car_draw_ids()
        if look:
            if look not in special:
                sys.exit(f"--look {look}: у этой машины нет особого вида. Есть: {' '.join(sorted(special))}")
            f.remember(RENDER)
            text = read(RENDER)
            m = re.search(r"^const CAR_DRAW=\{.*\};[^\n]*\n", text, re.M)
            write(RENDER, text[:m.end()] + look_line(vid, look) + ("\r\n" if text[m.end() - 2] == "\r" else "\n") + text[m.end():])
        elif src in special and vid not in special:
            hints.append(f"«{src}» рисуется особым кодом, а «{vid}» будет рисоваться как седан. Чтобы как {src}: --look {src} (или new.py rm и заново)")
        hints.append(f"в справочнике (G) — сразу; в трафике — только с --traffic N")
    if kind == "unit":
        if not f.data("vehicles.json").has(("vehicles", vid)):
            hints.append(f"отряду нужна машина с тем же id: python tools/new.py add vehicle {vid} --from {src} --name …")
        hints.append(f"чтобы отряд выезжал — запись в law.json › dispatch: {{ \"min_stars\": 4, \"unit\": \"{vid}\", \"chance\": 0.5 }}")
    if kind == "weapon":
        hints.append("вид в руках и иконка — js/render/world.js и drawGunIcon в js/cops.js (без правок — как пистолет)")

    finish(f, "no-check" in opt)
    cmd_get(kind, vid)
    for h in hints:
        print("· " + h)


def cmd_set(kind, vid, pairs):
    f = Files()
    spec = KINDS[kind]
    if not f.data(spec["file"]).has(spec["path"] + (vid,)):
        sys.exit(f"нет {kind} «{vid}»")
    apply_set(f, kind, vid, kv(pairs))
    finish(f, False)
    cmd_get(kind, vid)


def references(f, kind, vid):
    """Где ещё упоминается id: значения в других файлах данных и строки в js."""
    refs = []
    for p in sorted(DATA.glob("*.json")):
        jt = f.data(p.name)
        own = KINDS[kind]["path"] + (vid,)
        for path in jt.spans:
            if path[:len(own)] == own or not path:
                continue
            if kind in WEIGHTS and path == WEIGHTS[kind][1] + (vid,) and p.name == "traffic.json":
                continue
            if path[-1] == vid and kind == "vehicle" and p.name == "law.json" and path[:1] == ("units",):
                refs.append(f"{p.name} › {'.'.join(map(str, path))}")
            elif jt.raw(path) == f'"{vid}"':
                refs.append(f"{p.name} › {'.'.join(map(str, path))}")
    for js in sorted((GAME / "js").rglob("*.js")):
        for n, line in enumerate(read(js).splitlines(), 1):
            if re.search(rf"""['"]{vid}['"]|\b{vid}:|CAR_DRAW\.{vid}\b""", line) and "tools/new.py" not in line:
                refs.append(f"{js.relative_to(GAME).as_posix()}:{n}")
    return refs


def cmd_rm(kind, vid, force, no_check):
    f = Files()
    spec = KINDS[kind]
    jt = f.data(spec["file"])
    if not jt.has(spec["path"] + (vid,)):
        sys.exit(f"нет {kind} «{vid}»")
    if vid in CORE_IDS and not force:
        sys.exit(f"«{vid}» используется кодом напрямую — удалять нельзя (--force, если точно знаешь)")
    refs = references(f, kind, vid)
    if refs and not force:
        print(f"на «{vid}» ссылаются:")
        for r in refs:
            print("  " + r)
        sys.exit("не удалено (--force — удалить всё равно)")
    jt.delete(spec["path"] + (vid,))
    if kind in WEIGHTS:
        set_weight(f, kind, vid, 0)
    for group in spec["strings"].values():
        for _, loc in f.locs:
            loc.delete(f"{group}.{vid}")
    if kind == "vehicle":
        text = read(RENDER)
        new = re.sub(rf"^CAR_DRAW\.{vid}=CAR_DRAW\.\w+;[^\n]*\n", "", text, flags=re.M)
        if new != text:
            f.remember(RENDER)
            write(RENDER, new)
    finish(f, no_check)
    print(f"✔ {kind} «{vid}» удалён")


def main(argv):
    sys.stdout.reconfigure(encoding="utf-8")
    pos, opt = parse_args(argv[1:])
    if not pos:
        sys.exit(__doc__)
    cmd = pos[0]
    if cmd == "list":
        return cmd_list(pos[1] if len(pos) > 1 else None)
    if len(pos) < 3 or pos[1] not in KINDS:
        sys.exit(f"нужно: {cmd} ВИД ID, где ВИД — {', '.join(KINDS)}")
    kind, vid = pos[1], pos[2]
    if cmd == "get":
        cmd_get(kind, vid)
    elif cmd == "add":
        cmd_add(kind, vid, opt)
    elif cmd == "set":
        cmd_set(kind, vid, pos[3:])
    elif cmd == "rm":
        cmd_rm(kind, vid, "force" in opt, "no-check" in opt)
    else:
        sys.exit(__doc__)


if __name__ == "__main__":
    main(sys.argv)
