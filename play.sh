#!/usr/bin/env bash
# Запуск «Района 404» на Linux и Mac: сервер и браузер. Остановить — Ctrl+C или закрыть окно.
# Параметры передаются дальше: ./play.sh --map butovo, ./play.sh --dev, ./play.sh --editor
# ./play.sh --install-shortcut — создать ярлык «Район 404» в меню приложений (Linux).
cd "$(dirname "$(readlink -f "$0" 2>/dev/null || echo "$0")")" || exit 1
HERE="$(pwd)"

if [ "$1" = "--install-shortcut" ]; then
  DIR="${XDG_DATA_HOME:-$HOME/.local/share}/applications"
  mkdir -p "$DIR"
  cat > "$DIR/rayon404.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=Район 404
Comment=Top-down игра в духе GTA
Exec="$HERE/play.sh"
Path=$HERE
Terminal=true
Categories=Game;
EOF
  chmod +x "$DIR/rayon404.desktop"
  echo "Ярлык создан: $DIR/rayon404.desktop (ищи «Район 404» в меню приложений)"
  exit 0
fi

PY=""
for c in python3 python; do
  if command -v "$c" >/dev/null 2>&1 && "$c" -c 'import sys; sys.exit(sys.version_info[0] < 3)' 2>/dev/null; then
    PY="$c"; break
  fi
done
if [ -z "$PY" ]; then
  echo "Не найден Python 3."
  echo "Linux: sudo apt install python3   Mac: brew install python или https://www.python.org/downloads/"
  read -r -p "Нажми Enter, чтобы закрыть..." _
  exit 1
fi

"$PY" tools/play.py "$@" || { echo; echo "Игра не запустилась, причина написана выше."; read -r -p "Нажми Enter, чтобы закрыть..." _; }
