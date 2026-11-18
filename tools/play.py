"""Запуск «Района 404»: локальный сервер из корня репозитория + браузер.

    python tools/play.py                  # игра, процедурный город (выбор карты — в меню)
    python tools/play.py --map butovo     # сразу Бутово
    python tools/play.py --dev            # режим разработчика
    python tools/play.py --editor         # редактор карт
    python tools/play.py --assets         # редактор ассетов (data/objects.json)
    python tools/play.py --port 9000      # свой порт (по умолчанию первый свободный начиная с 8765)
    python tools/play.py --no-browser     # только сервер

Сервер раздаёт файлы (браузер не даёт игре читать data/, locales/ и maps/ со страницы file://) и принимает
сохранение из редактора ассетов: POST /api/save пишет data/objects.json, запускает tools/validate_data.py
и при ошибке возвращает файл как был. Сохранять можно только файлы из SAVE_ALLOWED и только со своей страницы
(нужен заголовок X-Rayon-Save — чужой сайт не может его послать без разрешения CORS).
Остановить — Ctrl+C или закрыть окно.
"""
import argparse
import functools
import http.server
import json
import os
import socket
import subprocess
import sys
import threading
import webbrowser
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SAVE_ALLOWED = {"data/objects.json"}       # что редакторы могут записать через /api/save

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


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, fmt, *args):   # без строки на каждый файл; ошибки всё равно видны
        if args and str(args[1])[:1] in "45":
            super().log_message(fmt, *args)

    def end_headers(self):               # данные и карты всегда свежие: редакторы сохраняют, игра сразу видит
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def _json(self, code, obj):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == "/api/ping":     # редактор ассетов узнаёт, можно ли сохранять прямо в репозиторий
            return self._json(200, {"save": sorted(SAVE_ALLOWED)})
        return super().do_GET()

    def do_POST(self):
        if self.path != "/api/save":
            return self._json(404, {"ok": False, "error": "нет такого адреса"})
        if self.headers.get("X-Rayon-Save") != "1":
            return self._json(403, {"ok": False, "error": "нужен заголовок X-Rayon-Save"})
        try:
            n = int(self.headers.get("Content-Length") or 0)
            req = json.loads(self.rfile.read(n).decode("utf-8"))
            rel, text = req["path"], req["text"]
        except (ValueError, KeyError, TypeError) as e:
            return self._json(400, {"ok": False, "error": f"плохой запрос: {e}"})
        if rel not in SAVE_ALLOWED or not isinstance(text, str):
            return self._json(403, {"ok": False, "error": f"сохранять можно только {', '.join(sorted(SAVE_ALLOWED))}"})
        try:
            json.loads(text)
        except ValueError as e:
            return self._json(422, {"ok": False, "error": f"это не JSON: {e}"})
        path = ROOT / rel
        old = path.read_bytes()
        tmp = path.with_suffix(path.suffix + ".tmp")
        tmp.write_bytes(text.encode("utf-8"))
        os.replace(tmp, path)
        env = dict(os.environ, PYTHONIOENCODING="utf-8")
        try:
            r = subprocess.run([sys.executable, str(ROOT / "tools" / "validate_data.py")], cwd=ROOT, env=env,
                               capture_output=True, text=True, encoding="utf-8", timeout=120)
            out, ok = (r.stdout + r.stderr).strip(), r.returncode == 0
        except (OSError, subprocess.SubprocessError) as e:
            out, ok = f"проверка не запустилась: {e}", False
        if not ok:
            path.write_bytes(old)            # проверка не прошла — файл как был
            return self._json(422, {"ok": False, "error": "проверка данных не прошла, файл не изменён", "output": out})
        print(f"сохранено: {rel}")
        return self._json(200, {"ok": True, "output": out})


def main():
    ap = argparse.ArgumentParser(description="Запуск «Района 404» в браузере")
    ap.add_argument("--map", help="id карты из maps/maps.json, например butovo")
    ap.add_argument("--dev", action="store_true", help="режим разработчика")
    ap.add_argument("--lang", help="язык интерфейса, например en")
    ap.add_argument("--editor", action="store_true", help="открыть редактор карт вместо игры")
    ap.add_argument("--assets", action="store_true", help="открыть редактор ассетов (фонари, скамейки…) вместо игры")
    ap.add_argument("--port", type=int, help="порт (по умолчанию первый свободный начиная с 8765)")
    ap.add_argument("--no-browser", action="store_true", help="не открывать браузер")
    a = ap.parse_args()
    if a.port is not None and not 1 <= a.port <= 65535:
        ap.error("порт должен быть от 1 до 65535")

    port = a.port or free_port(8765)
    query = "&".join(q for q in [a.map and f"map={a.map}", a.dev and "dev=1", a.lang and f"lang={a.lang}"] if q)
    page = "editor/assets.html" if a.assets else "editor/" if a.editor else ""
    url = f"http://localhost:{port}/" + page + (f"?{query}" if query and not page else "")

    handler = functools.partial(QuietHandler, directory=str(ROOT))
    try:
        server = http.server.ThreadingHTTPServer(("127.0.0.1", port), handler)
    except OSError as e:
        sys.exit(f"порт {port} занят ({e}); запусти без --port или укажи другой")

    print(f"«Район 404»: {url}")
    print(f"Редактор карт: http://localhost:{port}/editor/")
    print(f"Редактор ассетов: http://localhost:{port}/editor/assets.html")
    print("Остановить — Ctrl+C или закрыть это окно.")
    if not a.no_browser:
        threading.Timer(0.5, webbrowser.open, [url]).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nсервер остановлен")


if __name__ == "__main__":
    main()
