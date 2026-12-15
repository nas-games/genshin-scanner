<p align="center">
  <img src="docs/assets/brand/hero.svg" alt="Teyvat Archive — Genshin Impact roster, inventory and team builder" width="100%" />
</p>

# Teyvat Archive — Genshin Scanner & Personal Roster / Team Builder

Windows 11 (`x64`) GOOD v3 inventory/character/recipe scanner (`GenshinScanner`) paired with a schema-validated static JSON database and a **Teyvat Archive** GitHub Pages web app under `/docs`.

**Open the live app:** [Teyvat Archive](https://nas-games.github.io/genshin-scanner/)

## GitHub Pages Web App (`/docs`)

The static web UI in `docs/` (`index.html`, `styles.css`, `app.js`, `icons.js`) uses a custom **Metro-Genshin** theme (Acrylic pivot bar, live-tile KPIs, sharp tile geometry, and custom Genshin SVG glyphs) and is designed to be served directly from GitHub Pages with zero build step (`docs/.nojekyll` included):

- **Celestial Midnight & Daylight Parchment Metro Themes:** Toggle between dark and light themes in the header (`localStorage` persisted).
- **Deep-Link Hash Routing:** Navigate directly to `#roster`, `#weapons`, `#artifacts`, `#recipes`, `#materials`, or `#teams`.
- **Roster Inspector:** Filter by element, weapon type, role, or build status (`needs_talents`, `farm_today`); sort by level, rarity, or equipped Sub CV; click any character card to open a **Character Build Modal** with weapon, 2pc/4pc set bonuses, estimated ER, and **Build Card PNG** export.
- **Weapons, Artifacts & Materials Browsers:** Search and sort weapons, 5★ artifacts (Sub CV, Total CV, per-character RV%, Astral Mark, Elixir Crafted, Strongbox Fodder), and bag materials / farmable-today talent books.
- **Recipes & Specialties:** Browse compiled recipes (`docs/data/recipes.json`), dish categories, buff tags, mastery ingredient shopping-list planner, and signature character specialties.
- **Interactive Team Builder:** Create or edit Abyss, Imaginarium Theater, or Stygian Trio teams in browser `localStorage` drafts with live validation for elemental resonances, incompatible weapons, duplicate non-stacking 4pc support sets, ER target progress bars, and conflict groups (`abyss_pair_id`). Export edits directly to `teams.source.json` for `data/overrides/teams.source.json`.

### Deploying on GitHub Pages

1. Push your updated `docs/` folder to the `main` branch (after running `python scripts/build_db.py`).
2. In your GitHub repository, open **Settings → Pages**.
3. Under **Build and deployment**, set **Source** to **Deploy from a branch**, select **`main`** and folder **`/docs`**, then save.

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
python scripts/genshin_scanner.py scan --party --sync-db

# Fast 1-2 character update (~15s, or add --with-gear to rescan weapons/artifacts too)
python scripts/genshin_scanner.py scan --only-characters Varesa,Mavuika --sync-db
python scripts/genshin_scanner.py scan --only-characters Varesa,Mavuika --with-gear --sync-db

# Scan unlocked cooking recipes (stand near a stove with 'F Cook' visible or open Cook menu)
python scripts/genshin_scanner.py scan --recipes --sync-db

# Scan bag materials & character dev items (merges into good-export.json & rebuilds DB)
python scripts/genshin_scanner.py scan --materials --dev-items --sync-db

# Patch update workflow: refresh scanner inventorylists + genshin-db ref + rebuild docs/data/
python scripts/genshin_scanner.py update-db --force --sync-ref

# Rebuild Release|x64 GenshinScanner.exe after C# edits
python scripts/genshin_scanner.py build

# Run offline wrapper, schema, and database tests
python scripts/test_scanner.py
```

## Database Pipeline & Local Preview

Edit only `data/raw/` or `data/overrides/`, never `docs/data/*.json` directly:

```pwsh
node scripts/sync_ref.mjs
python scripts/build_db.py --validate-only
python scripts/build_db.py
python scripts/sync_icons.py
python scripts/build_db.py
python -m http.server 8765 --bind 127.0.0.1 --directory docs
```

Then open `http://127.0.0.1:8765/` in your browser — or press **`F5`** in Antigravity IDE (`.vscode/launch.json` + `.vscode/tasks.json`) to start the local server and attach the Chrome/Edge debugger to `docs/` automatically.

## Repository Layout

- `data/raw/good-export.json` — GOOD v3 export produced by `GenshinScanner`
- `data/raw/recipes-export.json` — Recipe unlock & proficiency export from `GenshinScanner`
- `data/ref/*.ref.json` — Static character, weapon, artifact set, and food/recipe metadata (`genshin-db`)
- `data/overrides/` — Curated character roles/meta (`character-meta.json`) and saved Abyss teams (`teams.source.json`)
- `schemas/` — JSON Schema (Draft 2020-12) definitions for `docs/data/*.json`
- `scripts/` — `genshin_scanner.py`, `build_db.py`, `sync_ref.mjs`, `sync_icons.py`
- `tools/GenshinScanner/` — Compiled `Release|x64` binary, `tessdata/`, and `inventorylists/`
- `tools/GenshinScanner_src/` — C# `.NET Framework 4.7.2` WinForms & CLI source (`GenshinScanner.sln`)
- `docs/` — Static Roster, Weapons, Artifacts, Recipes, Materials, and Team Builder web app with local icons (`docs/assets/icons/`) and zero external runtime requests (GitHub Pages root)
