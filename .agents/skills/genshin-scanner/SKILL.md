---
name: genshin-scanner
description: >-
  Operate, check, inspect logs, build, and run headless OCR scans with GenshinScanner
  to export GOOD v3 inventory JSON and compile the web roster database. Use when asked
  to scan Genshin Impact inventory/characters/artifacts/weapons, check scanner readiness,
  inspect scan logs, update scanner lookup tables, or modify/rebuild GenshinScanner.
---

# GenshinScanner Agent Skill

Use [scripts/genshin_scanner.py](file:///D:/GitHub/games/GenshinImpact/scripts/genshin_scanner.py) as the primary interface to `GenshinScanner`. All commands output structured JSON.

## 1. Preflight, Config & Update Checks (No UAC Prompt)

Always inspect readiness and configuration before running a scan:

```powershell
# Check GenshinImpact.exe, DPI-aware window size (2560x1600 Borderless), tessdata, and export stats
python scripts/genshin_scanner.py check

# Inspect effective settings (App.config + user.config overrides + inventorylists counts)
python scripts/genshin_scanner.py config

# Check Dimbreath AnimeGameData for newer game data than inventorylists/version.txt
python scripts/genshin_scanner.py check-updates
```

Verify in `check` JSON before scanning:
- `ready_to_scan: true`
- `game_window.running: true`, `window_visible: true`, `minimized: false`
- `game_window.supported_resolution: true` (`2560x1600` Borderless)
- `tessdata.ready: true` and `inventorylists.exists: true`

## 2. Running a Headless Scan

`GenshinScanner.exe` requires Administrator elevation (`requireAdministrator`) so simulated mouse/keyboard inputs reach the elevated Genshin Impact process. `scripts/genshin_scanner.py scan` handles elevation automatically via `Start-Process -Verb RunAs -Wait` when called from a non-elevated shell and reads the structured report via `--result-file`.

**In-game preconditions before scanning:**
- Genshin Impact is in **English**, **Keyboard** controls, **2560x1600 Borderless**, HDR off.
- Leave the game **in-world outside the Paimon menu** (`Navigation.cs` opens Inventory via `B` and Character screen via `1` + `C` directly).
- Tell the user not to move the mouse or touch the keyboard while scanning is active.

```powershell
# Full scan -> data/raw/good-export.json -> validate & compile docs/data/
python scripts/genshin_scanner.py scan --sync-db

# Fast update after leveling/upgrading active 4-character party only (~25s, auto-merges)
python scripts/genshin_scanner.py scan --party --no-weapons --no-artifacts --sync-db

# Fast update after leveling/upgrading 1-2 named characters only (~15s, merges into good-export.json & rebuilds DB)
python scripts/genshin_scanner.py scan --only-characters Varesa,Mavuika --no-weapons --no-artifacts --sync-db

# Fast update for 1-2 newly built characters including weapon/artifact swaps (~75s)
python scripts/genshin_scanner.py scan --only-characters Varesa,Mavuika --sync-db

# Full patch update (scanner inventorylists + genshin-db ref JSON + DB rebuild)
python scripts/genshin_scanner.py update-db --force --sync-ref

# Custom scan filters, keybinds, or custom character names
python scripts/genshin_scanner.py scan `
  --weapons --artifacts --characters --no-materials --no-dev-items `
  --equip-weapons --equip-artifacts `
  --min-weapon-rarity 4 --min-weapon-level 1 `
  --min-artifact-rarity 5 --min-artifact-level 0 `
  --min-character-level 71 `
  --traveler-name mororon --delay 0 `
  --out-file data/raw/good-export.json

# Debug OCR scan saving intermediate crops
python scripts/genshin_scanner.py scan --log-screenshots

# Launch the WinForms GUI if interactive manual control is needed
python scripts/genshin_scanner.py gui
```

All `scan` flags:
- Toggles: `--weapons/--no-weapons`, `--artifacts/--no-artifacts`, `--characters/--no-characters`, `--materials/--no-materials`, `--dev-items/--no-dev-items`, `--equip-weapons/--no-equip-weapons`, `--equip-artifacts/--no-equip-artifacts`
- Targeting & merge: `--party`, `--only-characters <n1,n2>`, `--merge/--no-merge` (auto-enabled with `--party` or `--only-characters`)
- Thresholds & speed: `--min-weapon-rarity`, `--min-weapon-level`, `--min-artifact-rarity`, `--min-artifact-level`, `--min-character-level`, `--delay <0|1|2>`
- Identity & bindings: `--traveler-name`, `--wanderer-name`, `--inventory-key`, `--character-key`, `--slot1-key`, `--executables`, `--save-settings`
- Output & debug: `--out-dir`, `--out-file`, `--sync-db`, `--log-screenshots`

## 3. Debugging OCR Failures & Logs

```powershell
# Info log summary + errors/warnings (JSON)
python scripts/genshin_scanner.py logs --tail 50

# Errors only
python scripts/genshin_scanner.py logs --errors-only

# Detailed debug OCR log
python scripts/genshin_scanner.py logs --debug --tail 100

# List saved debug PNG crops under tools/GenshinScanner/logging/
python scripts/genshin_scanner.py screenshots
python scripts/genshin_scanner.py screenshots --category artifacts
```

When debugging crop/OCR issues, inspect the listed PNG files directly with `read_file`.

## 4. Lookup Tables (`inventorylists/`) & C3/C5 Talent Rules

- Update automatically from Dimbreath AnimeGameData:
  ```powershell
  python scripts/genshin_scanner.py update-db [--force]
  ```
- Source code: [DatabaseManager.cs](file:///D:/GitHub/games/GenshinImpact/tools/GenshinScanner_src/GenshinScanner/data/DatabaseManager.cs)
- Runtime lists: `tools/GenshinScanner/inventorylists/{characters,weapons,artifacts,materials}.json` and `version.txt`.
- Each character entry uses `"ConstellationOrder": ["<c3_talent>", "<c5_talent>"]` with values `"auto"`, `"skill"`, or `"burst"`. Characters whose C3 boosts Normal Attack (e.g. `sethos`, `lyney`, `neuvillette`, `wriothesley`, `arlecchino`, `freminet`) must have `"auto"` as index `0` so [CharacterScraper.cs](file:///D:/GitHub/games/GenshinImpact/tools/GenshinScanner_src/GenshinScanner/scraping/CharacterScraper.cs) adjusts the right talent.
- Unrecognized custom-named characters (e.g. Manekin/Manekina) are skipped automatically after 3 consistent unmapped `<Element> / <Name>` reads.

## 5. Source Code, Resolution & Building

- Solution: [GenshinScanner.sln](file:///D:/GitHub/games/GenshinImpact/tools/GenshinScanner_src/GenshinScanner.sln) / [GenshinScanner.csproj](file:///D:/GitHub/games/GenshinImpact/tools/GenshinScanner_src/GenshinScanner/GenshinScanner.csproj) (`.NET Framework 4.7.2`, `Release|x64`, WinExe + CLI).
- DPI & `2560x1600` (`8:5` / 16:10) Borderless support:
  - Per-Monitor V2 DPI awareness is enabled in [app.manifest](file:///D:/GitHub/games/GenshinImpact/tools/GenshinScanner_src/GenshinScanner/app.manifest).
  - Locked exclusively to `2560x1600` Borderless (`1280x800` reference coordinates).
- GOOD v3 export: [ArtifactScraper.cs](file:///D:/GitHub/games/GenshinImpact/tools/GenshinScanner_src/GenshinScanner/scraping/ArtifactScraper.cs) populates `astralMark`, `elixirCrafted`, and `substats[].unactivated`; [GOOD.cs](file:///D:/GitHub/games/GenshinImpact/tools/GenshinScanner_src/GenshinScanner/data/GOOD.cs) maps equipped `Traveler` keys to the scanned Traveler element key.
- Rebuild and deploy to `tools/GenshinScanner/` after any C# edit:
  ```powershell
  python scripts/genshin_scanner.py build
  ```

## 6. Direct `GenshinScanner.exe` CLI (Elevated Shells)

When already elevated, `tools/GenshinScanner/GenshinScanner.exe` accepts `--check`, `--config`, `--check-updates`, `--update-db [--force]`, `--scan`, `--version`, `--help`, all scan options above, `--out <dir>`, `--out-file <path>`, `--result-file <path>`, and `--json`. With **no arguments**, it opens the WinForms GUI.
