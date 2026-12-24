@echo off
setlocal
cd /d "%~dp0"
title Teyvat Archive - Live Map Sync

if not exist ".venv\Scripts\python.exe" (
    echo [ERROR] Python virtual environment not found at .venv\Scripts\python.exe
    pause
    exit /b 1
)

echo Starting Live Map Sync... Stop with Ctrl+C; check status: .venv\Scripts\python.exe scripts\live_map_server.py --status
".venv\Scripts\python.exe" "scripts\live_map_server.py" --port 8765 --map teyvat %*
if errorlevel 1 (
    echo.
    echo [ERROR] Live Map Sync exited with code %errorlevel%.
    pause
    exit /b %errorlevel%
)
