"""Запуск «Района 404»: локальный сервер из корня репозитория + браузер.

    python tools/play.py                  # игра, процедурный город (выбор карты — в меню)
    python tools/play.py --map butovo     # сразу Бутово
    python tools/play.py --dev            # режим разработчика
    python tools/play.py --editor         # редактор карт
    python tools/play.py --port 9000      # свой порт (по умолчанию первый свободный начиная с 8765)
    python tools/play.py --no-browser     # только сервер

Сервер только раздаёт файлы (браузер не даёт игре читать data/, locales/ и maps/ со страницы file://).
Остановить — Ctrl+C или закрыть окно.
"""
import argparse
import functools
import http.server
import socket
import sys
import threading
import webbrowser
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

for _s in (sys.stdout, sys.stderr):   # кириллица в консоли Windows
    if hasattr(_s, "reconfigure"):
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


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, fmt, *args):   # без строки на каждый файл; ошибки всё равно видны
        if args and str(args[1])[:1] in "45":
            super().log_message(fmt, *args)


def main():
    ap = argparse.ArgumentParser(description="Запуск «Района 404» в браузере")
    ap.add_argument("--map", help="id карты из maps/maps.json, например butovo")
    ap.add_argument("--dev", action="store_true", help="режим разработчика")
    ap.add_argument("--lang", help="язык интерфейса, например en")
    ap.add_argument("--editor", action="store_true", help="открыть редактор карт вместо игры")
    ap.add_argument("--port", type=int, help="порт (по умолчанию первый свободный начиная с 8765)")
    ap.add_argument("--no-browser", action="store_true", help="не открывать браузер")
    a = ap.parse_args()
    if a.port is not None and not 1 <= a.port <= 65535:
        ap.error("порт должен быть от 1 до 65535")

    port = a.port or free_port(8765)
    query = "&".join(q for q in [a.map and f"map={a.map}", a.dev and "dev=1", a.lang and f"lang={a.lang}"] if q)
    url = f"http://localhost:{port}/" + ("editor/" if a.editor else "") + (f"?{query}" if query and not a.editor else "")

    handler = functools.partial(QuietHandler, directory=str(ROOT))
    try:
        server = http.server.ThreadingHTTPServer(("127.0.0.1", port), handler)
    except OSError as e:
        sys.exit(f"порт {port} занят ({e}); запусти без --port или укажи другой")

    print(f"«Район 404»: {url}")
    print(f"Редактор карт: http://localhost:{port}/editor/")
    print("Остановить — Ctrl+C или закрыть это окно.")
    if not a.no_browser:
        threading.Timer(0.5, webbrowser.open, [url]).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nсервер остановлен")


if __name__ == "__main__":
    main()
