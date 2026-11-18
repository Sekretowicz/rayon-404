"""Запуск «Района 404»: локальный сервер из корня репозитория + браузер.

    python tools/play.py                  # игра, процедурный город (выбор карты — в меню)
    python tools/play.py --map butovo     # сразу Бутово
    python tools/play.py --dev            # режим разработчика
    python tools/play.py --editor         # редактор карт
    python tools/play.py --buildings      # редактор зданий (интерьеры); «Сохранить в игру» пишет maps/<карта>.interiors.json
    python tools/play.py --port 9000      # свой порт (по умолчанию первый свободный начиная с 8765)
    python tools/play.py --no-browser     # только сервер

Сервер раздаёт файлы (браузер не даёт игре читать data/, locales/ и maps/ со страницы file://) и принимает
одну запись: PUT maps/<карта>.interiors.json от редактора зданий (карта должна быть в maps/maps.json; в её строке
ставится "interiors": true, чтобы игра подхватила планы). Больше ничего сервер не пишет.
Остановить — Ctrl+C или закрыть окно.
"""
import argparse
import functools
import http.server
import json
import re
import socket
import sys
import threading
import webbrowser
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

for _s in (sys.stdout, sys.stderr):   # кириллица в консоли Windows
    _s.reconfigure(encoding="utf-8")


def free_port(start):
    for port in range(start, start + 50):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            try:
                s.bind(("127.0.0.1", port))
                return port
            except OSError:
                continue
    sys.exit(f"нет свободного порта в {start}–{start + 49}")


PLANS_RE = re.compile(r"^/maps/([a-z0-9_-]+)\.interiors\.json$", re.I)


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def do_PUT(self):   # единственная запись: планы интерьеров из editor/building.html
        m = PLANS_RE.match(self.path.split("?")[0])
        maps_json = ROOT / "maps" / "maps.json"
        try:
            n = int(self.headers.get("Content-Length") or 0)
            body = self.rfile.read(n) if 0 < n <= 20_000_000 else b""   # тело читаем всегда, иначе клиент увидит обрыв вместо ответа
            if not m:
                raise ValueError("писать можно только maps/<карта>.interiors.json")
            if not body:
                raise ValueError("пустое тело или больше 20 МБ")
            doc = json.loads(body.decode("utf-8"))
            if doc.get("format") != "r404-interiors" or not isinstance(doc.get("buildings"), dict):
                raise ValueError('нужен файл format "r404-interiors" с полем buildings')
            reg = json.loads(maps_json.read_text(encoding="utf-8"))
            row = next((x for x in reg.get("maps", []) if x.get("id") == m.group(1) and not x.get("procedural")), None)
            if row is None:
                raise ValueError(f"карты «{m.group(1)}» нет в maps/maps.json")
            (ROOT / "maps" / f"{m.group(1)}.interiors.json").write_text(json.dumps(doc, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
            if not row.get("interiors"):
                row["interiors"] = True
                maps_json.write_text(json.dumps(reg, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
            self.send_response(204)
            self.end_headers()
        except (ValueError, OSError, UnicodeDecodeError) as e:   # ValueError — и JSONDecodeError
            text = str(e).encode("utf-8")   # причина по-русски — в теле: в строке статуса допустим только latin-1
            self.send_response(400, "Bad plan request")
            self.send_header("Content-Type", "text/plain; charset=utf-8")
            self.send_header("Content-Length", str(len(text)))
            self.end_headers()
            self.wfile.write(text)

    def log_message(self, fmt, *args):   # без строки на каждый файл; ошибки всё равно видны
        if args and str(args[1])[:1] in "45":
            super().log_message(fmt, *args)


def main():
    ap = argparse.ArgumentParser(description="Запуск «Района 404» в браузере")
    ap.add_argument("--map", help="id карты из maps/maps.json, например butovo")
    ap.add_argument("--dev", action="store_true", help="режим разработчика")
    ap.add_argument("--lang", help="язык интерфейса, например en")
    ap.add_argument("--editor", action="store_true", help="открыть редактор карт вместо игры")
    ap.add_argument("--buildings", action="store_true", help="открыть редактор зданий (интерьеры)")
    ap.add_argument("--port", type=int, help="порт (по умолчанию первый свободный начиная с 8765)")
    ap.add_argument("--no-browser", action="store_true", help="не открывать браузер")
    a = ap.parse_args()
    if a.port is not None and not 1 <= a.port <= 65535:
        ap.error("порт должен быть от 1 до 65535")

    port = a.port or free_port(8765)
    query = "&".join(q for q in [a.map and f"map={a.map}", a.dev and "dev=1", a.lang and f"lang={a.lang}"] if q)
    url = f"http://localhost:{port}/" + ("editor/building.html" if a.buildings else "editor/" if a.editor else "") + (f"?{query}" if query and not (a.editor or a.buildings) else "")

    handler = functools.partial(QuietHandler, directory=str(ROOT))
    try:
        server = http.server.ThreadingHTTPServer(("127.0.0.1", port), handler)
    except OSError as e:
        sys.exit(f"порт {port} занят ({e}); запусти без --port или укажи другой")

    print(f"«Район 404»: {url}")
    print(f"Редактор карт: http://localhost:{port}/editor/")
    print(f"Редактор зданий: http://localhost:{port}/editor/building.html")
    print("Остановить — Ctrl+C или закрыть это окно.")
    if not a.no_browser:
        threading.Timer(0.5, webbrowser.open, [url]).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nсервер остановлен")


if __name__ == "__main__":
    main()
