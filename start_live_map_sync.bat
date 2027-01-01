@echo off
setlocal
cd /d "%~dp0"
title Paimon Live Guide - Live Map Sync

REM When invoked with no arguments and Paimon Live Guide is built, launch the system tray app.
if "%~1"=="" if exist "tools\PaimonLiveGuide\PaimonLiveGuide.exe" (
    start "" "tools\PaimonLiveGuide\PaimonLiveGuide.exe"
    exit /b 0
)

set "ARGS="
if /i "%~1"=="--console" goto skip_console_flag
set "ARGS=%*"
goto run_cli

:skip_console_flag
shift
:collect_args
if "%~1"=="" goto run_cli
if defined ARGS (
    set "ARGS=%ARGS% %1"
) else (
    set "ARGS=%1"
)
shift
goto collect_args

:run_cli
if not exist ".venv\Scripts\python.exe" (
    echo [ERROR] Python virtual environment not found at .venv\Scripts\python.exe
    pause
    exit /b 1
)

echo Starting Live Map Sync... Stop with Ctrl+C; check status: .venv\Scripts\python.exe scripts\live_map_server.py --status
".venv\Scripts\python.exe" "scripts\live_map_server.py" --port 8765 --map teyvat %ARGS%
if errorlevel 1 (
    echo.
    echo [ERROR] Live Map Sync exited with code %errorlevel%.
    pause
    exit /b %errorlevel%
)
