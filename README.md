<p align="center">
  <img src="docs/assets/brand/hero.svg" alt="Teyvat Archive — Genshin Impact roster, inventory and team builder" width="100%" />
</p>

# Teyvat Archive — Genshin Scanner & Multi-Account Roster / Team Builder

Windows 11 (`x64`) GOOD v3 inventory/character/recipe scanner (`GenshinScanner`) paired with a schema-validated multi-account static JSON database and a **Teyvat Archive** GitHub Pages web app under `/docs`.

**Open the live app:** [Teyvat Archive](https://nas-games.github.io/genshin-scanner/)

## GitHub Pages Web App (`/docs`)

The static web UI in `docs/` (`index.html`, `styles.css`, `app.js`, `team-page.js`, `icons.js`) uses a custom **Metro-Genshin** theme (Acrylic pivot bar, live-tile KPIs, sharp tile geometry, and custom Genshin SVG glyphs) and is designed to be served directly from GitHub Pages with zero build step (`docs/.nojekyll` included):

- **Multi-Account Switcher (`?account=<slug>`):** Switch between registered accounts (`main`, `alt`, etc.) directly in the header while preserving `#hash` routes. Browser `localStorage` drafts and settings are scoped per account (`<key>:<slug>`) with automatic one-time migration of legacy keys into `:main`, and unscanned accounts display an onboarding quick-start guide.
- **Celestial Midnight & Daylight Parchment Metro Themes:** Toggle between dark and light themes in the header (`localStorage` persisted).
- **Deep-Link Hash Routing:** Navigate directly to `#roster`, `#weapons`, `#artifacts`, `#recipes`, `#materials`, `#teams`, or `#pity`.
- **Roster Inspector:** Filter by element, weapon type, role, or build status (`needs_talents`, `farm_today`); sort by level, rarity, or equipped Sub CV; click any character card to open a **Character Build Modal** with weapon, 2pc/4pc set bonuses, estimated ER, and **Build Card PNG** export.
- **Weapons, Artifacts & Materials Browsers:** Search and sort weapons, 5★ artifacts (Sub CV, rarity-aware Total CV, per-character RV%, Astral Mark, Elixir Crafted, Strongbox Fodder), and bag materials / farmable-today talent books.
- **Recipes & Specialties:** Browse compiled recipes (`docs/data/<slug>/recipes.json`), dish categories, buff tags, mastery ingredient shopping-list planner, and signature character specialties.
- **Interactive Team Builder & Wish Pity Tracker:** Create or edit Abyss, Imaginarium Theater, or Stygian Trio teams and track banner pity / pull simulations in account-scoped `localStorage` drafts (`<key>:<slug>`), with live validation for elemental resonances, incompatible weapons, duplicate non-stacking 4pc support sets, ER target progress bars, and conflict groups (`abyss_pair_id`). Export edits directly to `teams.source.json` or `pity.source.json` under `data/accounts/<slug>/overrides/`.

### Deploying on GitHub Pages

1. Push your updated `docs/` folder to the `main` branch (after running `.venv\Scripts\python.exe scripts/build_db.py`).
2. In your GitHub repository, open **Settings → Pages**.
3. Under **Build and deployment**, set **Source** to **Deploy from a branch**, select **`main`** and folder **`/docs`**, then save.

## Environment & Prerequisites

- **OS & Display:** Windows 11 x64, Genshin Impact running at **`2560x1600` Borderless** (`8:5`), English game text.
- **Runtimes & Packages:**
  - Python 3 virtual environment at `.venv\Scripts\python.exe` with `jsonschema` (`pip install jsonschema`)
  - Node.js + `npm install` (`genshin-db` for reference sync)
  - Visual Studio 2026 / MSBuild (only needed when rebuilding `tools/GenshinScanner_src/GenshinScanner.sln`)
- **Local Credentials & Privacy:** Optional local-only account notes/credentials live in `.env.local` (gitignored via `.env*`) and are never committed or emitted into `docs/data/`.

## Scanner Defaults

- **Minimum Character Level:** `71` (skips characters below Lv `71` and stops early once past the top-4 party slots)
- **Minimum Weapon Rarity:** `4` (`4★` and `5★` only; no synthetic `1★` defaults)
- **Minimum Artifact Rarity:** `5` (`5★` only; native `2560x1600` `8x5` grid)

## Common Commands

```pwsh
# Manage registered accounts in data/accounts/accounts.json
.venv\Scripts\python.exe scripts/genshin_scanner.py accounts list
.venv\Scripts\python.exe scripts/genshin_scanner.py accounts add --slug alt --label "Alt Account" --server Asia
.venv\Scripts\python.exe scripts/genshin_scanner.py accounts set-default main

# Check game readiness, resolution, and per-account export counts (no UAC)
.venv\Scripts\python.exe scripts/genshin_scanner.py check --account main

# Inspect effective settings (no UAC)
.venv\Scripts\python.exe scripts/genshin_scanner.py config

# Full scan -> data/accounts/<slug>/raw/good-export.json -> validate & compile docs/data/
.venv\Scripts\python.exe scripts/genshin_scanner.py scan --account main --sync-db

# Override cross-account roster divergence guard when intentionally replacing an account's roster
.venv\Scripts\python.exe scripts/genshin_scanner.py scan --account alt --force-account --sync-db

# Fast active 4-character party update (~25s, auto-merges into good-export.json)
.venv\Scripts\python.exe scripts/genshin_scanner.py scan --account main --party --sync-db

# Fast 1-2 character update (~15s, or add --with-gear to rescan weapons/artifacts too)
.venv\Scripts\python.exe scripts/genshin_scanner.py scan --account main --only-characters Varesa,Mavuika --sync-db
.venv\Scripts\python.exe scripts/genshin_scanner.py scan --account main --only-characters Varesa,Mavuika --with-gear --sync-db

# Scan unlocked cooking recipes (stand near a stove with 'F Cook' visible or open Cook menu)
.venv\Scripts\python.exe scripts/genshin_scanner.py scan --account main --recipes --sync-db

# Scan bag materials & character dev items (merges into good-export.json & rebuilds DB)
.venv\Scripts\python.exe scripts/genshin_scanner.py scan --account main --materials --dev-items --sync-db

# Patch update workflow: refresh scanner inventorylists + genshin-db ref + rebuild docs/data/
.venv\Scripts\python.exe scripts/genshin_scanner.py update-db --force --sync-ref

# Rebuild Release|x64 GenshinScanner.exe after C# edits
.venv\Scripts\python.exe scripts/genshin_scanner.py build

# Run offline wrapper, schema, CV, and multi-account isolation tests
.venv\Scripts\python.exe scripts/test_scanner.py
```

## Database Pipeline & Local Preview

Edit only `data/accounts/<slug>/raw/`, `data/accounts/<slug>/overrides/`, `data/accounts/accounts.json`, or `data/overrides/`, never `docs/data/**` directly:

```pwsh
node scripts/sync_ref.mjs
.venv\Scripts\python.exe scripts/build_db.py --validate-only
.venv\Scripts\python.exe scripts/build_db.py
.venv\Scripts\python.exe scripts/sync_icons.py
.venv\Scripts\python.exe scripts/build_db.py
.venv\Scripts\python.exe -m http.server 8765 --bind 127.0.0.1 --directory docs
```

Targeted single-account builds and icon syncs are also supported via `--account <slug>`:

```pwsh
.venv\Scripts\python.exe scripts/build_db.py --account alt
.venv\Scripts\python.exe scripts/sync_icons.py --account alt
```

Then open `http://127.0.0.1:8765/` (or `http://127.0.0.1:8765/?account=alt`) in your browser — or press **`F5`** in Antigravity IDE (`.vscode/launch.json` + `.vscode/tasks.json`) to start the local server and attach the Chrome/Edge debugger to `docs/` automatically.

## Repository Layout

- `data/accounts/accounts.json` — Multi-account registry (`version`, `default_account`, `accounts[]`)
- `data/accounts/<slug>/raw/good-export.json` — Per-account GOOD v3 export produced by `GenshinScanner`
- `data/accounts/<slug>/raw/recipes-export.json` — Per-account recipe unlock & proficiency export from `GenshinScanner`
- `data/accounts/<slug>/overrides/` — Per-account saved teams (`teams.source.json`) and wish pity history (`pity.source.json`)
- `data/ref/*.ref.json` — Shared static character, weapon, artifact set, food/recipe, and material metadata (`genshin-db`)
- `data/overrides/character-meta.json` — Shared curated character roles/meta
- `schemas/` — JSON Schema (Draft 2020-12) definitions (`accounts`, `manifest`, `characters`, `weapons`, `artifacts`, `teams`, `recipes`, `materials`, `pity`)
- `scripts/` — `genshin_scanner.py`, `build_db.py`, `sync_ref.mjs`, `sync_icons.py`, `test_scanner.py`
- `tools/GenshinScanner/` — Compiled `Release|x64` binary, `tessdata/`, and `inventorylists/`
- `tools/GenshinScanner_src/` — C# `.NET Framework 4.7.2` WinForms & CLI source (`GenshinScanner.sln`)
- `docs/` — Static multi-account Roster, Weapons, Artifacts, Recipes, Materials, Team Builder, and Wish Pity web app with local icons (`docs/assets/icons/`), `docs/data/accounts.json`, `docs/data/constants.json`, `docs/data/<slug>/*.json` (8 files per account), and root default-account mirror `docs/data/*.json`

## Live Map Sync

Dual-screen passive tracking that overlays your live player arrow, trail, and auto-follow directly onto HoYoLAB's official Teyvat Interactive Map in Chrome:

```pwsh
# Start the local Live Map Sync server (or double-click start_live_map_sync.bat)
.venv\Scripts\python.exe -m pip install -r requirements-live-map.txt
.venv\Scripts\python.exe scripts/live_map_server.py --port 8765 --map teyvat

# Check status / warnings on a running instance
.venv\Scripts\python.exe scripts/live_map_server.py --status
```

Load the unpacked Chrome MV3 extension from `tools/hoyolab_live_bridge/` via `chrome://extensions` (Developer mode → **Load unpacked**), then open HoYoLAB's Teyvat Interactive Map on your second monitor. See the complete guide at [guides/live-map-sync.md](guides/live-map-sync.md) and the audit/roadmap at [guides/live-map-sync-roadmap.md](guides/live-map-sync-roadmap.md).
