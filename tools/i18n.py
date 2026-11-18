"""Строки переводов «Района 404» (locales/*.xml) из командной строки.

Правит только нужную строку, форматирование и комментарии файлов не трогает.
Значения языков идут в порядке locales/locales.xml (сейчас: ru en).

    python tools/i18n.py get cars.fire toast.no_car       # строка во всех языках
    python tools/i18n.py group cars                       # вся группа
    python tools/i18n.py find "пожар"                     # поиск по ключам и тексту
    python tools/i18n.py set toast.fire_out "Пожар потушен" "Fire is out"
    python tools/i18n.py set toast.fire_out - "Fire's out"           # "-" — этот язык не менять
    python tools/i18n.py set patrol.left --plural "one={n} бандит|few={n} бандита|many={n} бандитов|other={n} бандита" "one={n} bandit|other={n} bandits"
    python tools/i18n.py set menu.help --raw "<b>…</b>" "<b>…</b>"   # разметка без экранирования
    python tools/i18n.py rm toast.old_key                 # удалить во всех языках
    python tools/i18n.py mv toast.old toast.new           # переименовать (вызовы t() в js — вручную, утилита их покажет)
    python tools/i18n.py missing                          # чего не хватает в языках и в коде

После set/rm/mv запускается tools/validate_data.py (--no-check — не запускать).
"""
import re
import sys

from _textedit import GAME, display, element_xml, load_locales, validate


def dynamic_keys(game):
    """Ключи, которые код собирает из кусков (validate_data.dynamic_keys); без пакета jsonschema — пусто."""
    try:
        from validate_data import dynamic_keys as dk
    except (ImportError, SystemExit):
        return set()
    return dk(game)


def usages(key):
    """Где ключ встречается в коде буквально."""
    out = []
    for f in [GAME / "index.html", *sorted((GAME / "js").rglob("*.js"))]:
        for n, line in enumerate(f.read_text(encoding="utf-8").splitlines(), 1):
            if key in line:
                out.append(f"{f.relative_to(GAME).as_posix()}:{n}")
    return out


def show(keys, locs):
    ents = [(lid, loc.entries()) for lid, loc in locs]
    for k in keys:
        print(k)
        for lid, e in ents:
            print(f"  {lid}: {display(e[k]) if k in e else '—'}")


def run_check(no_check):
    if no_check:
        return True
    ok, lines = validate()
    for l in lines:
        print(l)
    print("✔ проверка пройдена" if ok else "✖ проверка не пройдена")
    return ok


def main(argv):
    flags = {a for a in argv if a in ("--plural", "--raw", "--no-check")}
    args = [a for a in argv[1:] if a not in flags]
    if not args:
        sys.exit(__doc__)
    sys.stdout.reconfigure(encoding="utf-8")
    locs, default = load_locales()
    cmd, rest = args[0], args[1:]
    key_ok = lambda k: re.fullmatch(r"[a-z_]+\.[A-Za-z0-9_]+", k) or sys.exit(f"ключ «{k}»: нужен вид группа.id")

    if cmd == "get":
        show(rest, locs)
    elif cmd == "group":
        g = rest[0]
        keys = [k for k in locs[[l for l, _ in locs].index(default)][1].entries() if k.split(".")[0] == g]
        show(keys, locs)
    elif cmd == "find":
        q = rest[0].lower()
        hits = set()
        for _, loc in locs:
            for k, e in loc.entries().items():
                if q in k.lower() or q in display(e).lower():
                    hits.add(k)
        show(sorted(hits), locs)
        print(f"— найдено {len(hits)}")
    elif cmd == "set":
        key, vals = rest[0], rest[1:]
        key_ok(key)
        if not vals or len(vals) > len(locs):
            sys.exit(f"нужно от 1 до {len(locs)} значений в порядке: {' '.join(l for l, _ in locs)}")
        backup = [(loc, loc.text) for _, loc in locs]
        for (lid, loc), v in zip(locs, vals):
            if v == "-":
                continue
            loc.set(key, element_xml(key.split(".", 1)[1], v, "--plural" in flags, "--raw" in flags))
        for (lid, loc) in locs[len(vals):]:
            if not loc.exists(key):
                print(f"  ⚠ {lid}: строки нет — будет взята из {default}")
        for loc, _ in backup:
            loc.save()
        show([key], locs)
        if not usages(key) and key not in dynamic_keys(GAME):   # ключ может собираться из кусков: t('hints.'+hk)
            print(f"  · в коде пока не используется: t('{key}')")
        run_check("--no-check" in flags)
    elif cmd == "rm":
        for key in rest:
            key_ok(key)
            done = [lid for lid, loc in locs if loc.delete(key)]
            print(f"{key}: удалено из {', '.join(done) or 'ничего (не было)'}")
            for u in usages(key):
                print(f"  ⚠ всё ещё используется: {u}")
        for _, loc in locs:
            loc.save()
        run_check("--no-check" in flags)
    elif cmd == "mv":
        old, new = rest[0], rest[1]
        key_ok(old), key_ok(new)
        for lid, loc in locs:
            if loc.exists(new):
                sys.exit(f"{lid}: «{new}» уже есть")
        done = [lid for lid, loc in locs if loc.rename(old, new)]
        for _, loc in locs:
            loc.save()
        print(f"{old} → {new}: {', '.join(done) or 'не найдено'}")
        for u in usages(old):
            print(f"  ⚠ поправь вызов: {u}")
        run_check("--no-check" in flags)
    elif cmd == "missing":
        ents = {lid: set(loc.entries()) for lid, loc in locs}
        base = ents[default]
        for lid, ks in ents.items():
            if lid == default:
                continue
            for k in sorted(base - ks):
                print(f"{lid}: нет {k}")
            for k in sorted(ks - base):
                print(f"{lid}: лишняя {k} (нет в {default})")
        run_check(False)
    else:
        sys.exit(__doc__)


if __name__ == "__main__":
    main(sys.argv)
