@echo off
rem Запуск «Района 404»: двойной щелчок — сервер и браузер. Остановить — закрыть это окно.
rem Параметры передаются дальше: play.bat --map butovo, play.bat --dev, play.bat --editor
chcp 65001 >nul
cd /d "%~dp0"
set "PY="
where py >nul 2>nul && set "PY=py -3"
if not defined PY where python >nul 2>nul && set "PY=python"
if not defined PY (
  echo Не найден Python 3. Установи его: https://www.python.org/downloads/
  echo При установке отметь галочку "Add python.exe to PATH".
  pause
  exit /b 1
)
%PY% tools\play.py %*
if errorlevel 1 (
  echo.
  echo Игра не запустилась, причина написана выше.
  pause
)
