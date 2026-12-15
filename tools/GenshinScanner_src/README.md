# Genshin Scanner

An `x64` Windows 11 OCR scanner for Genshin Impact (`2560x1600` Borderless) with both a WinForms GUI and a headless CLI interface for AI agents.

Exports GOOD v3 JSON directly to `data/raw/` for compilation into the roster web app.

## Requirements
- Windows 11 (x64), `.NET Framework 4.7.2`
- Visual C++ Redistributable (`x64`) for Tesseract 5
- Genshin Impact (`GenshinImpact.exe`) in English, `2560x1600` Borderless, Keyboard controls, HDR off

## Usage

### GUI
Launch `tools/GenshinScanner/GenshinScanner.exe` with no arguments (as Administrator), leave Genshin Impact in-world outside the Paimon menu, and click **Scan**.

### CLI / Agent Wrapper
```powershell
python scripts/genshin_scanner.py check
python scripts/genshin_scanner.py scan --sync-db
python scripts/genshin_scanner.py logs --tail 40
python scripts/genshin_scanner.py build
```

## Building
Open `tools/GenshinScanner_src/GenshinScanner.sln` (`Release|x64`) or run:
```powershell
python scripts/genshin_scanner.py build
```
