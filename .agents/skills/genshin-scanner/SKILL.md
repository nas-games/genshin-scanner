---
name: genshin-scanner
description: >-
  Operate, check, inspect logs, build, manage accounts, and run headless OCR scans with
  GenshinScanner to export per-account GOOD v3 inventory JSON and compile the multi-account
  web roster database. Use when asked to scan Genshin Impact inventory/characters/artifacts/weapons,
  manage registered accounts, check scanner readiness, inspect scan logs, update lookup tables,
  or modify/rebuild GenshinScanner.
---

# GenshinScanner Agent Skill

Use [scripts/genshin_scanner.py](file:///D:/GitHub/games/GenshinImpact/scripts/genshin_scanner.py) with `.venv\Scripts\python.exe` as the primary interface to `GenshinScanner`. All commands output structured JSON.

> **Token-Saving Fast Path:** For routine roster, party, gear, recipe, wish-pity, team, or patch updates, prefer [genshin-quick-update](file:///D:/GitHub/games/GenshinImpact/.agents/skills/genshin-quick-update/SKILL.md) and use `scripts/genshin_scanner.py check --account <slug> --brief`, `scan ... --sync-db --sync-icons`, and `scripts/roster_diff.py --account <slug>` instead of reading raw exports or full `git diff` output.

## 0. Quick Scenario Decision Table

| User Goal | Exact Command |
|---|---|
| List or manage registered accounts (`list`, `add`, `remove`, `set-default`) | `.venv\Scripts\python.exe scripts/genshin_scanner.py accounts list` |
| Check readiness, build staleness & per-account DB sync | `.venv\Scripts\python.exe scripts/genshin_scanner.py check --account main` |
| Full inventory + characters + DB rebuild for an account | `.venv\Scripts\python.exe scripts/genshin_scanner.py scan --account main --sync-db` |
| Replace/initialize an account when roster diverges (`--force-account`) | `.venv\Scripts\python.exe scripts/genshin_scanner.py scan --account alt --force-account --sync-db` |
| Fast active 4-character party update (~25s, auto-merges) | `.venv\Scripts\python.exe scripts/genshin_scanner.py scan --account main --party --sync-db` |
| Fast 1-2 named characters only (~15s, auto-merges) | `.venv\Scripts\python.exe scripts/genshin_scanner.py scan --account main --only-characters Varesa,Mavuika --sync-db` |
| Party or named characters **plus** weapon/artifact swap | `.venv\Scripts\python.exe scripts/genshin_scanner.py scan --account main --only-characters Varesa,Mavuika --with-gear --sync-db` |
| Cooking recipes (Cook menu or stove `F Cook` visible) | `.venv\Scripts\python.exe scripts/genshin_scanner.py scan --account main --recipes --sync-db` |
| Game patch update (scanner lists + genshin-db + all accounts DB) | `.venv\Scripts\python.exe scripts/genshin_scanner.py update-db --force --sync-ref` |
| Rebuild `GenshinScanner.exe` after C# edits | `.venv\Scripts\python.exe scripts/genshin_scanner.py build` |
| Run offline wrapper, schema, CV & multi-account isolation tests | `.venv\Scripts\python.exe scripts/test_scanner.py` |

Note: `--party` and `--only-characters` default `--weapons` and `--artifacts` to **off** so targeted character updates do not trigger a multi-minute bag scan unless `--with-gear` (or `--weapons`/`--artifacts`) is explicitly passed.

## 1. Multi-Account Routing, Contamination Guard & Privacy

- **Account Registry:** `data/accounts/accounts.json` stores registered accounts (`slug`, `label`, `server`, `uid`, `uid_public`, `default`, `traveler_name`, `wanderer_name`). Manage via:
  ```powershell
  .venv\Scripts\python.exe scripts/genshin_scanner.py accounts list
  .venv\Scripts\python.exe scripts/genshin_scanner.py accounts add --slug alt --label "Alt Account" --server Asia
  .venv\Scripts\python.exe scripts/genshin_scanner.py accounts set-default main
  .venv\Scripts\python.exe scripts/genshin_scanner.py accounts remove alt
  ```
- **Per-Account Paths:** Passing `--account <slug>` (defaults to `default_account`) routes exports to `data/accounts/<slug>/raw/good-export.json` and `data/accounts/<slug>/raw/recipes-export.json`, automatically applies that account's configured `traveler_name` and `wanderer_name` (unless overridden on the CLI), and runs `build_db.py --account <slug>` when `--sync-db` is set.
- **Compiled Web Outputs:** `build_db.py` writes 8 JSON files per account under `docs/data/<slug>/` (`characters`, `weapons`, `artifacts`, `teams`, `recipes`, `materials`, `pity`, `manifest`), mirrors the default account to `docs/data/*.json`, and emits `docs/data/accounts.json` (with `traveler_name`/`wanderer_name` stripped and `uid` masked unless `uid_public: true`) plus `docs/data/constants.json`.
- **Cross-Account Roster Divergence Guard (`detect_account_contamination`):** Before overwriting an existing account's `good-export.json`, `genshin_scanner.py` compares the scanned character roster against the target account's prior roster and other registered accounts. If low overlap or a closer match to another account indicates the wrong HoYoverse login is active in-game, the scan aborts before writing. Pass `--force-account` only when intentionally replacing or initializing an account's roster.
- **Privacy Rule:** Local credentials or private account notes belong strictly in `.env.local` (parsed with stdlib only and gitignored via `.env*`). Never commit `.env.local`, print credentials, or place private identifiers in `docs/data/` or tests.

## 2. Preflight, Config & Update Checks (No UAC Prompt)

Always inspect readiness and configuration before running a scan:

```powershell
# Check GenshinImpact.exe, DPI-aware window size (2560x1600 Borderless), tessdata, and per-account export stats
.venv\Scripts\python.exe scripts/genshin_scanner.py check --account main

# Inspect effective settings (App.config + user.config overrides + inventorylists counts)
.venv\Scripts\python.exe scripts/genshin_scanner.py config

# Check Dimbreath AnimeGameData for newer game data than inventorylists/version.txt
.venv\Scripts\python.exe scripts/genshin_scanner.py check-updates
```

Verify in `check` JSON before scanning:
- `ready_to_scan: true`
- `scanner_exe.up_to_date: true` (if `false`, run `.venv\Scripts\python.exe scripts/genshin_scanner.py build` before scanning)
- `game_window.running: true`, `window_visible: true`, `minimized: false`
- `game_window.supported_resolution: true` (`2560x1600` Borderless)
- `tessdata.ready: true` and `inventorylists.exists: true`
- `docs_db.in_sync_with_export`: whether `docs/data/<slug>/manifest.json` is up to date with `data/accounts/<slug>/raw/good-export.json`

## 3. Running a Headless Scan

`GenshinScanner.exe` requires Administrator elevation (`requireAdministrator`) so simulated mouse/keyboard inputs reach the elevated Genshin Impact process. `scripts/genshin_scanner.py scan` handles elevation automatically via `Start-Process -Verb RunAs -Wait` when called from a non-elevated shell and reads the structured report via `--result-file`.

**In-game preconditions before scanning:**
- Confirm the in-game account matches `--account <slug>`.
- Genshin Impact is in **English**, **Keyboard** controls, **2560x1600 Borderless**, HDR off.
- For standard GOOD scans (`--weapons`, `--artifacts`, `--characters`): leave the game **in-world outside the Paimon menu** (`Navigation.cs` opens Inventory via `B` and Character screen via `1` + `C` directly).
- For cooking recipe scans (`--recipes`): either **open the Cook menu** beforehand or leave the character **in-world standing near a stove with `F Cook` visible**.
- Tell the user not to move the mouse or touch the keyboard while scanning is active.

```powershell
# Full scan -> data/accounts/<slug>/raw/good-export.json -> validate & compile docs/data/
.venv\Scripts\python.exe scripts/genshin_scanner.py scan --account main --sync-db

# Fast update after leveling/upgrading active 4-character party only (~25s, auto-merges)
.venv\Scripts\python.exe scripts/genshin_scanner.py scan --account main --party --sync-db

# Fast update after leveling/upgrading 1-2 named characters only (~15s, merges into good-export.json & rebuilds DB)
.venv\Scripts\python.exe scripts/genshin_scanner.py scan --account main --only-characters Varesa,Mavuika --sync-db

# Fast update for 1-2 newly built characters including weapon/artifact swaps (~75s)
.venv\Scripts\python.exe scripts/genshin_scanner.py scan --account main --only-characters Varesa,Mavuika --with-gear --sync-db

# Scan unlocked cooking recipes from Cook menu (stove) -> data/accounts/<slug>/raw/recipes-export.json -> rebuild docs/data/
.venv\Scripts\python.exe scripts/genshin_scanner.py scan --account main --recipes --sync-db

# Scan inventory materials & character development items (auto-merges into good-export.json)
.venv\Scripts\python.exe scripts/genshin_scanner.py scan --account main --materials --dev-items --sync-db

# Full patch update (scanner inventorylists + genshin-db ref JSON + DB rebuild across all accounts)
.venv\Scripts\python.exe scripts/genshin_scanner.py update-db --force --sync-ref

# Custom scan filters, keybinds, or custom character names
.venv\Scripts\python.exe scripts/genshin_scanner.py scan `
  --account main `
  --weapons --artifacts --characters --no-materials --no-dev-items `
  --equip-weapons --equip-artifacts `
  --min-weapon-rarity 4 --min-weapon-level 1 `
  --min-artifact-rarity 5 --min-artifact-level 0 `
  --min-character-level 71 `
  --delay 0 `
  --sync-db

# Debug OCR scan saving intermediate crops
.venv\Scripts\python.exe scripts/genshin_scanner.py scan --account main --log-screenshots

# Launch the WinForms GUI if interactive manual control is needed
.venv\Scripts\python.exe scripts/genshin_scanner.py gui
```

All `scan` flags:
- Account & guard: `--account <slug>`, `--force-account`
- Toggles: `--weapons/--no-weapons`, `--artifacts/--no-artifacts`, `--characters/--no-characters`, `--materials/--no-materials`, `--dev-items/--no-dev-items`, `--recipes/--no-recipes`, `--equip-weapons/--no-equip-weapons`, `--equip-artifacts/--no-equip-artifacts`
- Targeting & merge: `--party`, `--only-characters <n1,n2>`, `--with-gear`, `--merge/--no-merge` (auto-enabled for `--party` or `--only-characters`)
- Thresholds & speed: `--min-weapon-rarity`, `--min-weapon-level`, `--min-artifact-rarity`, `--min-artifact-level`, `--min-character-level`, `--delay <0|1|2>`
- Identity & bindings: `--traveler-name`, `--wanderer-name`, `--inventory-key`, `--character-key`, `--slot1-key`, `--executables`, `--save-settings`
- Output & debug: `--out-dir`, `--out-file`, `--recipes-out-file`, `--sync-db`, `--log-screenshots`

## 4. Post-Scan Verification & Self-Healing OCR Loop

After every `scan`:
1. Inspect the returned JSON fields: `status`, `account`, `counts`, `mergeSummary`, `errors`, `failedItems`, `build_warning`, and `build_db`.
2. If `failedItems` is non-empty, inspect each item's `reason` and open the PNG crops inside its `cropDir` directly with `read_file` before deciding whether to re-scan or fix OCR logic.
3. If `errors` is non-empty or warnings occur, inspect:

```powershell
# Info log summary + errors/warnings (JSON)
.venv\Scripts\python.exe scripts/genshin_scanner.py logs --tail 50

# Errors only
.venv\Scripts\python.exe scripts/genshin_scanner.py logs --errors-only

# Detailed debug OCR log (includes low-confidence fuzzy match warnings)
.venv\Scripts\python.exe scripts/genshin_scanner.py logs --debug --tail 100

# List saved debug PNG crops under logging/
.venv\Scripts\python.exe scripts/genshin_scanner.py screenshots
.venv\Scripts\python.exe scripts/genshin_scanner.py screenshots --category artifacts
```

When debugging crop/OCR issues, inspect the listed PNG files directly with `read_file`.

## 5. Lookup Tables (`inventorylists/`) & C3/C5 Talent Rules

- Update automatically from Dimbreath AnimeGameData:
  ```powershell
  .venv\Scripts\python.exe scripts/genshin_scanner.py update-db [--force]
  ```
- Source code: [DatabaseManager.cs](file:///D:/GitHub/games/GenshinImpact/tools/GenshinScanner_src/GenshinScanner/data/DatabaseManager.cs)
- Runtime lists: `tools/GenshinScanner/inventorylists/{characters,weapons,artifacts,materials}.json` and `version.txt`.
- Each character entry uses `"ConstellationOrder": ["<c3_talent>", "<c5_talent>"]` with values `"auto"`, `"skill"`, or `"burst"`. Characters whose C3 boosts Normal Attack (e.g. `sethos`, `lyney`, `neuvillette`, `wriothesley`, `arlecchino`, `freminet`) must have `"auto"` as index `0` so [CharacterScraper.cs](file:///D:/GitHub/games/GenshinImpact/tools/GenshinScanner_src/GenshinScanner/scraping/CharacterScraper.cs) adjusts the right talent.
- Unrecognized custom-named characters (e.g. Manekin/Manekina) are skipped automatically after 3 consistent unmapped `<Element> / <Name>` reads.

## 6. Source Code, Resolution & Building

- Solution: [GenshinScanner.sln](file:///D:/GitHub/games/GenshinImpact/tools/GenshinScanner_src/GenshinScanner.sln) / [GenshinScanner.csproj](file:///D:/GitHub/games/GenshinImpact/tools/GenshinScanner_src/GenshinScanner/GenshinScanner.csproj) (`.NET Framework 4.7.2`, `Release|x64`, WinExe + CLI).
- DPI & `2560x1600` (`8:5` / 16:10) Borderless support:
  - Per-Monitor V2 DPI awareness is enabled in [app.manifest](file:///D:/GitHub/games/GenshinImpact/tools/GenshinScanner_src/GenshinScanner/app.manifest).
  - Locked exclusively to `2560x1600` Borderless (`1280x800` reference coordinates).
- GOOD v3 export: [ArtifactScraper.cs](file:///D:/GitHub/games/GenshinImpact/tools/GenshinScanner_src/GenshinScanner/scraping/ArtifactScraper.cs) populates `astralMark`, `elixirCrafted`, and `substats[].unactivated`; [GOOD.cs](file:///D:/GitHub/games/GenshinImpact/tools/GenshinScanner_src/GenshinScanner/data/GOOD.cs) maps equipped `Traveler` keys to the scanned Traveler element key.
- Rebuild and deploy to `tools/GenshinScanner/` after any C# edit:
  ```powershell
  .venv\Scripts\python.exe scripts/genshin_scanner.py build
  ```

## 7. Direct `GenshinScanner.exe` CLI (Elevated Shells)

When already elevated, `tools/GenshinScanner/GenshinScanner.exe` accepts `--check`, `--config`, `--check-updates`, `--update-db [--force]`, `--scan`, `--version`, `--help`, all scan options above, `--out <dir>`, `--out-file <path>`, `--result-file <path>`, and `--json`. With **no arguments**, it opens the WinForms GUI.
