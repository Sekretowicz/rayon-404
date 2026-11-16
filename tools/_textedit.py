"""Точечная правка JSON и XML-языков без переформатирования файла.

Данные «Района 404» и строки переводов отформатированы вручную (несколько полей в строке, CRLF),
поэтому json.dump / ElementTree.write их испортили бы. Здесь файл правится как текст:
меняется только нужный кусок, остальное остаётся байт в байт. После каждой правки результат
заново разбирается — сломанный файл не записывается.

Используется из tools/i18n.py, tools/new.py, tools/mapedit.py.
"""
import json
import re
import xml.etree.ElementTree as ET
from json.decoder import scanstring
from pathlib import Path
import sys

for _s in (sys.stdout, sys.stderr):   # кириллица в консоли Windows (и в справке через sys.exit)
    _s.reconfigure(encoding="utf-8")

ROOT = Path(__file__).resolve().parent.parent
GAME = ROOT                  # игра лежит в корне репозитория
DATA = GAME / "data"
LOCALES = GAME / "locales"


def read(path):
    with open(path, encoding="utf-8", newline="") as f:
        return f.read()


def write(path, text):
    with open(path, "w", encoding="utf-8", newline="") as f:
        f.write(text)


def nl_of(text):
    return "\r\n" if "\r\n" in text else "\n"


def parse_value(s):
    """Значение из командной строки: JSON (140, 0.5, true, [..], {..}, "..."), иначе — строка."""
    try:
        return json.loads(s)
    except json.JSONDecodeError:
        return s


def inline(v):
    """Значение одной строкой в стиле файлов данных: ["#a", "#b"], { "a": 1 }."""
    if isinstance(v, dict):
        return "{ " + ", ".join(f"{json.dumps(k, ensure_ascii=False)}: {inline(x)}" for k, x in v.items()) + " }" if v else "{}"
    if isinstance(v, list):
        return "[" + ", ".join(inline(x) for x in v) + "]"
    return json.dumps(v, ensure_ascii=False)


# ---------------------------------------------------------------- JSON

_SCALAR = re.compile(r"-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][-+]?\d+)?|true|false|null")


class JsonText:
    """JSON-текст с позициями каждого значения. Путь — кортеж ключей и индексов: ("vehicles", "sedan", "handling")."""

    def __init__(self, text, name="JSON"):
        self.name = name
        self.text = text
        self._scan()

    # -- разбор
    def _scan(self):
        t = self.text
        self.spans, self.kids = {}, {}   # путь → (начало ключа, начало значения, конец значения); путь → дети по порядку

        def ws(i):
            while i < len(t) and t[i] in " \t\r\n":
                i += 1
            return i

        def val(i, path):
            c = t[i] if i < len(t) else ""
            if c in "{[":
                close, kids, j, n = "}" if c == "{" else "]", [], ws(i + 1), 0
                if t[j] == close:
                    self.kids[path] = kids
                    return j + 1
                while True:
                    ks = j
                    if c == "{":
                        if t[j] != '"':
                            raise ValueError(f"{self.name}: ожидался ключ (символ {j})")
                        key, j = scanstring(t, j + 1)
                        j = ws(j)
                        if t[j] != ":":
                            raise ValueError(f"{self.name}: ожидалось ':' (символ {j})")
                        j = ws(j + 1)
                    else:
                        key, n = n, n + 1
                    p = path + (key,)
                    ve = val(j, p)
                    self.spans[p] = (ks, j, ve)
                    kids.append(p)
                    j = ws(ve)
                    if t[j] == ",":
                        j = ws(j + 1)
                    elif t[j] == close:
                        self.kids[path] = kids
                        return j + 1
                    else:
                        raise ValueError(f"{self.name}: ожидалось ',' или '{close}' (символ {j})")
            if c == '"':
                return scanstring(t, i + 1)[1]
            m = _SCALAR.match(t, i)
            if not m:
                raise ValueError(f"{self.name}: не JSON (символ {i})")
            return m.end()

        s = ws(0)
        self.spans[()] = (s, s, val(s, ()))

    # -- чтение
    def resolve(self, dotted, must_exist=True):
        """'vehicles.sedan.handling.turn' → путь-кортеж (числа — индексы массивов)."""
        path = ()
        for seg in [s for s in dotted.split(".") if s] if isinstance(dotted, str) else dotted:
            if path + (seg,) in self.spans:
                path += (seg,)
            elif isinstance(seg, str) and seg.isdigit() and path + (int(seg),) in self.spans:
                path += (int(seg),)
            else:
                path += (seg,)
        if must_exist and path not in self.spans:
            raise KeyError(".".join(map(str, path)))
        return path

    def has(self, path):
        return tuple(path) in self.spans

    def get(self, path=()):
        _, vs, ve = self.spans[tuple(path)]
        return json.loads(self.text[vs:ve])

    def keys(self, path=()):
        return [p[-1] for p in self.kids.get(tuple(path), [])]

    def raw(self, path):
        _, vs, ve = self.spans[tuple(path)]
        return self.text[vs:ve]

    # -- правка
    def _splice(self, a, b, s):
        self.text = self.text[:a] + s + self.text[b:]
        self._scan()

    def _indent(self, pos):
        line = self.text.rfind("\n", 0, pos) + 1
        lead = self.text[line:pos]
        return lead if lead.strip() == "" else None   # None — элемент не в начале строки

    def set(self, path, value, raw=None):
        """Заменить значение или добавить новый ключ в конец объекта."""
        path = tuple(path)
        text = raw if raw is not None else inline(value)
        if path in self.spans:
            _, vs, ve = self.spans[path]
            self._splice(vs, ve, text)
            return
        parent = path[:-1]
        if parent not in self.kids or not isinstance(path[-1], str):
            raise KeyError("нет объекта " + ".".join(map(str, parent)))
        if not isinstance(self.get(parent), dict):
            raise KeyError(".".join(map(str, parent)) + " — не объект")
        member = f"{json.dumps(path[-1], ensure_ascii=False)}: {text}"
        kids = self.kids[parent]
        if not kids:
            _, vs, ve = self.spans[parent]
            self._splice(vs, ve, "{ " + member + " }")
            return
        ks, _, ve = self.spans[kids[-1]]
        ind = self._indent(ks)
        first_ind = self._indent(self.spans[kids[0]][0])
        sep = "," + (nl_of(self.text) + ind if ind is not None and first_ind is not None else " ")
        self._splice(ve, ve, sep + member)

    def copy(self, src, new_key):
        """Копия члена объекта сразу после него — с тем же форматированием."""
        src = tuple(src)
        ks, vs, ve = self.spans[src]
        ind = self._indent(ks)
        sep = "," + (nl_of(self.text) + ind if ind is not None else " ")
        self._splice(ve, ve, sep + json.dumps(new_key, ensure_ascii=False) + ": " + self.text[vs:ve])

    def delete(self, path):
        path = tuple(path)
        sibs = self.kids[path[:-1]]
        i = sibs.index(path)
        ks, _, ve = self.spans[path]
        if len(sibs) == 1:
            _, pvs, pve = self.spans[path[:-1]]
            self._splice(pvs + 1, pve - 1, "")
        elif i < len(sibs) - 1:
            self._splice(ks, self.spans[sibs[i + 1]][0], "")
        else:
            self._splice(self.spans[sibs[i - 1]][2], ve, "")

    def check(self):
        json.loads(self.text)
        return self


def load_json(path):
    return JsonText(read(path), Path(path).name)


# ---------------------------------------------------------------- языки

def locale_files():
    """[(id, путь)], id языка по умолчанию — из locales/locales.xml."""
    man = ET.parse(LOCALES / "locales.xml").getroot()
    entries = [(e.get("id"), LOCALES / e.get("file")) for e in man if e.tag == "locale"]
    return entries, man.get("default") or entries[0][0]


PLURAL = ("zero", "one", "two", "few", "many", "other")


def xml_escape(s):
    return re.sub(r"&(?!(?:[a-z]+|#\d+|#x[0-9a-f]+);)", "&amp;", s, flags=re.I).replace("<", "&lt;").replace(">", "&gt;")


def element_xml(sid, value, plural=False, raw=False):
    """<s id="..">..</s>. plural: 'one=..|few=..|many=..|other=..'. raw — разметка (<b>, <br/>) не экранируется."""
    esc = (lambda s: s) if raw else xml_escape
    if plural:
        parts = []
        for chunk in value.split("|"):
            form, _, txt = chunk.partition("=")
            form = form.strip()
            if form not in PLURAL:
                raise ValueError(f"форма «{form}»: нужна одна из {', '.join(PLURAL)} (формат one=..|few=..|many=..|other=..)")
            parts.append(f"<{form}>{esc(txt)}</{form}>")
        body = "".join(parts)
    else:
        body = esc(value)
    return f'<s id="{sid}">{body}</s>'


def display(el):
    """Текст строки для вывода: склонения как one=..|few=.., списки — через ' / '."""
    norm = lambda s: re.sub(r"\s+", " ", s).strip()
    if el.tag == "list":
        return "[" + " / ".join(norm("".join(k.itertext())) for k in el) + "]"
    kids = list(el)
    if kids and all(k.tag in PLURAL for k in kids):
        return "|".join(f"{k.tag}={norm(''.join(k.itertext()))}" for k in kids)
    if kids:   # разметка внутри — показываем как есть
        inner = (el.text or "") + "".join(ET.tostring(k, encoding="unicode") for k in kids)
        return norm(inner)
    return norm(el.text or "")


class LocaleText:
    """Один файл языка: поиск и замена <s id> / <list id> внутри группы."""

    def __init__(self, path):
        self.path = Path(path)
        self.text = read(path)

    def _group(self, g):
        m = re.search(rf"^([ \t]*)<{g}>[ \t]*\r?\n(.*?)^[ \t]*</{g}>", self.text, re.M | re.S)
        return m

    def _element(self, g, sid):
        m = self._group(g)
        if not m:
            return None, None
        e = re.compile(rf'<(s|list) id="{re.escape(sid)}"(?:\s[^>]*)?(?:/>|>.*?</\1>)', re.S).search(self.text, m.start(2), m.end(2))
        return m, e

    def exists(self, key):
        g, sid = key.split(".", 1)
        return self._element(g, sid)[1] is not None

    def set(self, key, xml):
        """xml — готовый элемент. Заменяет существующий или дописывает в конец группы (группу создаёт)."""
        g, sid = key.split(".", 1)
        nl = nl_of(self.text)
        gm, e = self._element(g, sid)
        if e:
            self.text = self.text[:e.start()] + xml + self.text[e.end():]
        elif gm:
            ind = gm.group(1) + "  "
            last = list(re.finditer(r"^([ \t]*)<(?:s|list)\b", gm.group(2), re.M))
            if last:
                ind = last[-1].group(1)
            pos = gm.end(2)
            self.text = self.text[:pos] + ind + xml + nl + self.text[pos:]
        else:
            pos = self.text.rindex("</locale>")
            self.text = self.text[:pos] + f"{nl}  <{g}>{nl}    {xml}{nl}  </{g}>{nl}" + self.text[pos:]
        self.check()

    def raw(self, key):
        g, sid = key.split(".", 1)
        e = self._element(g, sid)[1]
        return e.group(0) if e else None

    def delete(self, key):
        g, sid = key.split(".", 1)
        gm, e = self._element(g, sid)
        if not e:
            return False
        a = self.text.rfind("\n", 0, e.start()) + 1
        b = e.end()
        if self.text[a:e.start()].strip() == "":   # элемент на своей строке — убираем строку целиком
            b = self.text.find("\n", b) + 1 or len(self.text)
        else:
            a = e.start()
        self.text = self.text[:a] + self.text[b:]
        gm = self._group(g)
        if gm and gm.group(2).strip() == "":   # группа опустела — убираем её вместе с пустой строкой перед ней
            a = gm.start()
            b = self.text.find("\n", gm.end()) + 1 or len(self.text)
            m = re.search(r"(\r?\n)[ \t]*\r?\n$", self.text[:a])
            if m:
                a -= len(m.group(0)) - len(m.group(1))
            self.text = self.text[:a] + self.text[b:]
        self.check()
        return True

    def rename(self, key, new_key):
        x = self.raw(key)
        if x is None:
            return False
        g, sid = key.split(".", 1)
        ng, nid = new_key.split(".", 1)
        if g == ng:   # та же группа — меняем id на месте, порядок строк сохраняется
            e = self._element(g, sid)[1]
            head = re.sub(r'id="[^"]*"', f'id="{nid}"', e.group(0)[:e.group(0).index(">") + 1], count=1)
            self.text = self.text[:e.start()] + head + self.text[e.start() + e.group(0).index(">") + 1:]
            self.check()
            return True
        x = re.sub(r'id="[^"]*"', f'id="{nid}"', x, count=1)
        self.delete(key)
        self.set(new_key, x)
        return True

    def check(self):
        ET.fromstring(self.text.encode("utf-8"))
        return self

    def entries(self):
        """{ключ: элемент ElementTree}"""
        root = ET.fromstring(self.text.encode("utf-8"))
        return {f"{g.tag}.{e.get('id')}": e for g in root for e in g if e.get("id") is not None}

    def save(self):
        write(self.path, self.text)


def load_locales():
    """[(id, LocaleText)] в порядке locales.xml и id языка по умолчанию."""
    entries, default = locale_files()
    return [(lid, LocaleText(p)) for lid, p in entries], default


def validate():
    """Запуск tools/validate_data.py: (успех, строки с ошибками и предупреждениями)."""
    import os
    import subprocess
    import sys
    env = dict(os.environ, PYTHONIOENCODING="utf-8")
    r = subprocess.run([sys.executable, str(ROOT / "tools" / "validate_data.py")], capture_output=True, text=True, encoding="utf-8", env=env)
    lines = [l for l in (r.stdout + r.stderr).splitlines() if l.strip() and not l.startswith("✔")]
    return r.returncode == 0, lines
