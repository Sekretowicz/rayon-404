"""Обёртка исходника CityMap в JS-файл для браузерных игр (работает и с file://, где fetch() запрещён).

Использование:
    python tools/citymap2js.py карта.citymap.json выход.js

Результат: `window.CITYMAP = {...};` — тот же документ CityMap v2, без отступов.
Только стандартная библиотека Python.
"""
import json
import sys
from pathlib import Path


def main(argv):
    if len(argv) < 3:
        sys.exit(__doc__)
    src, dst = Path(argv[1]), Path(argv[2])
    doc = json.loads(src.read_text(encoding="utf-8"))
    if doc.get("format") != "citymap":
        sys.exit(f"{src}: это не исходник CityMap (format = {doc.get('format')!r})")
    body = json.dumps(doc, ensure_ascii=False, separators=(",", ":"))
    dst.parent.mkdir(parents=True, exist_ok=True)
    dst.write_text(f"// Сгенерировано tools/citymap2js.py из {src.name}. Не править руками.\n"
                   f"window.CITYMAP={body};\n", encoding="utf-8")
    print(f"{dst}: {dst.stat().st_size // 1024} КБ")
    return 0


if __name__ == "__main__":
    if hasattr(sys.stdout, "reconfigure"): sys.stdout.reconfigure(encoding="utf-8")
    sys.exit(main(sys.argv))
