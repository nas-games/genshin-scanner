# Genshin Scanner & Personal Roster / Team Builder

Windows 11 (`x64`) GOOD v3 inventory/character scanner (`GenshinScanner`) paired with a static JSON roster database and GitHub Pages Team Builder UI under `/docs`.

## Environment & Prerequisites

- **OS & Display:** Windows 11 x64, Genshin Impact running at **`2560x1600` Borderless** (`8:5`), English game text.
- **Runtimes & Packages:**
  - Python 3 + `jsonschema` (`pip install jsonschema`)
  - Node.js + `npm install` (`genshin-db` for reference sync)
  - Visual Studio 2026 / MSBuild (only needed when rebuilding `tools/GenshinScanner_src/GenshinScanner.sln`)

## Scanner Defaults

- **Minimum Character Level:** `71` (skips characters below Lv `71` and stops early once past the top-4 party slots)
- **Minimum Weapon Rarity:** `4` (`4★` and `5★` only; no synthetic `1★` defaults)
- **Minimum Artifact Rarity:** `5` (`5★` only; native `2560x1600` `8x5` grid)

## Common Commands

```pwsh
# Check game readiness, resolution, and current export counts (no UAC)
python scripts/genshin_scanner.py check

# Inspect effective settings (no UAC)
python scripts/genshin_scanner.py config

# Full scan -> data/raw/good-export.json -> validate & compile docs/data/
python scripts/genshin_scanner.py scan --sync-db

# Fast active 4-character party update (~25s, auto-merges into good-export.json)
python scripts/genshin_scanner.py scan --party --no-weapons --no-artifacts --sync-db

# Fast 1-2 character update (~15s, or omit --no-weapons/--no-artifacts to rescan gear too)
python scripts/genshin_scanner.py scan --only-characters Varesa,Mavuika --no-weapons --no-artifacts --sync-db

# Patch update workflow: refresh scanner inventorylists + genshin-db ref + rebuild docs/data/
python scripts/genshin_scanner.py update-db --force --sync-ref

# Rebuild Release|x64 GenshinScanner.exe after C# edits
python scripts/genshin_scanner.py build
```

## Database Pipeline & Local Preview

Edit only `data/raw/` or `data/overrides/`, never `docs/data/*.json` directly:

```pwsh
node scripts/sync_ref.mjs
python scripts/build_db.py --validate-only
python scripts/build_db.py
python -m http.server 8765 --bind 127.0.0.1 --directory docs
```

## Repository Layout

- `data/raw/good-export.json` — GOOD v3 export produced by `GenshinScanner`
- `data/ref/*.ref.json` — Static character, weapon, and artifact set metadata (`genshin-db`)
- `data/overrides/` — Curated character roles/meta and saved Abyss teams (`teams.source.json`)
- `schemas/` — JSON Schema (Draft 2020-12) definitions for `docs/data/*.json`
- `scripts/` — `genshin_scanner.py`, `build_db.py`, `sync_ref.mjs`
- `tools/GenshinScanner/` — Compiled `Release|x64` binary, `tessdata/`, and `inventorylists/`
- `tools/GenshinScanner_src/` — C# `.NET Framework 4.7.2` WinForms & CLI source (`GenshinScanner.sln`)
- `docs/` — Static Roster, Weapons, Artifacts, and Team Builder web app (GitHub Pages root)
