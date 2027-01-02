# AGENTS.md — Genshin Impact Personal Roster & Team Builder

## 1. Workspace & Environment
- **Repository Root:** `D:\GitHub\games\GenshinImpact`
- **Target Hosting:** GitHub Pages (served from `/docs` on the `main` branch).
- **Execution Environment:** Native Windows 11 using PowerShell 7 (`pwsh`), Python 3 (`.venv\Scripts\python.exe`), and Node.js. Do **not** use WSL or Docker.
- **Data Philosophy & Privacy:** Plain-text JSON in Git is the single source of truth. Do not commit binary database files (`.sqlite`, `.db`), raw game image packs, or `.env.local` (gitignored via `.env*`). Never expose real emails, phone numbers, passwords, HoYoverse account IDs, or private Traveler/Wanderer names in `docs/data/`, documentation, or tests.

## 2. Repository Structure
- `AGENTS.md`
- `data/accounts/accounts.json` — Authoritative multi-account registry (`version`, `default_account`, `accounts[]` with `slug`, `label`, `server`, `uid`, `uid_public`, `default`, `traveler_name`, `wanderer_name`)
- `data/accounts/<slug>/raw/good-export.json` — Per-account unmodified GOOD v3 export from `GenshinScanner` (e.g., `main`, `alt`)
- `data/accounts/<slug>/raw/recipes-export.json` — Per-account recipe unlock & proficiency export from `GenshinScanner`
- `data/accounts/<slug>/overrides/teams.source.json` — Per-account authoritative saved team compositions
- `data/accounts/<slug>/overrides/pity.source.json` — Per-account wish banner pity counters, resources, and pull history
- `data/ref/characters.ref.json` — Shared auto-generated character metadata (from `genshin-db`)
- `data/ref/weapons.ref.json` — Shared auto-generated weapon metadata (from `genshin-db`)
- `data/ref/artifact-sets.ref.json` — Shared auto-generated artifact set metadata (from `genshin-db`)
- `data/ref/foods.ref.json` — Shared auto-generated food/recipe & specialty metadata (from `genshin-db`)
- `data/ref/materials.ref.json` & `data/ref/element-emblems.json` — Shared material & element emblem metadata
- `data/ref/maps.ref.json` — Slim HoYoLAB map metadata, origins, anchors, and `map_version` (CV tiles cached on demand in gitignored `.tmp/map_cv_cache/`)
- `data/ref/bosses.json` — Authoritative catalog of Weekly Bosses, World Bosses, and Local Legends (mirrored to `docs/data/bosses.json` by `scripts/generate_boss_pages.py`)
- `data/overrides/character-meta.json` — Shared roles, scaling stats, reaction archetypes, ER baselines (78/78 characters curated across `main` and `alt`)
- `schemas/*.schema.json` — Draft 2020-12 JSON Schemas (`accounts`, `manifest`, `characters`, `weapons`, `artifacts`, `teams`, `recipes`, `materials`, `pity`)
- `scripts/sync_ref.mjs` — Pulls slim static metadata via `genshin-db` -> `data/ref/`
- `scripts/generate_boss_pages.py` — Writes `data/ref/bosses.json`, `docs/data/bosses.json`, `docs/auto-bosses.html`, `docs/bosses-weekly.html`, `docs/bosses-world.html`, and `docs/bosses-local-legends.html`
- `scripts/import_auto_team.py` — Validates & imports downloaded Auto Builder team JSON directly into `data/accounts/<slug>/overrides/teams.source.json` (optional `--sync-db`)
- `scripts/sync_icons.py` — Caches referenced icon PNGs locally across accounts (including `teams.json` and `pity.json`) into `docs/assets/icons/` (supports `--account <slug>`, `--all-ref`, `--force`)
- `scripts/live_map/` — Modular Live Map Sync package (`__init__.py`, `logging_setup.py`, `reference.py`, `aligner.py`, `window.py`, `minimap.py`, `controller.py`, `http_api.py`, `selftest.py`)
- `scripts/map_overlay.py` — Windows Screen-Overlay Companion sharing `scripts/live_map/` CV primitives (Guided Queue + All-in-Viewport, corner card, global hotkeys F6–F12)
- `scripts/live_map_server.py` — Live Map Sync thin CLI entrypoint exposing `/api/live-pos`, `/api/live-health`, `/api/live-logs`, and `/api/live-config` (`--status`, `--snapshot`, `--rebuild-cache`, `--log-dir`, `--debug`, `--self-test`)
- `guides/live-map-sync.md` & `guides/live-map-sync-roadmap.md` — Complete Live Map Sync user/dev guide, API docs, audit findings, and roadmap
- `requirements-live-map.txt` — Optional CV dependencies (`opencv-python`, `mss>=10`, `numpy`, `pillow`) for Live Map Sync & overlay companion
- `.agents/skills/live-map-sync/SKILL.md` — Token-efficient playbook for operating, debugging, tuning, and extending Live Map Sync
- `scripts/build_db.py` — Validates & compiles multi-account raw + ref + overrides -> `docs/data/<slug>/`, root default-account mirror `docs/data/*.json`, `docs/data/accounts.json`, and `docs/data/constants.json` (rewriting `icon_url` to `./assets/icons/` when cached)
- `scripts/genshin_scanner.py` — Agent-accessible CLI wrapper for `GenshinScanner` (preflight, scan, account management, logs, build, DB sync)
- `scripts/test_scanner.py` — Offline regression, schema, CV, and cross-account isolation test suite
- `tools/hoyolab_live_bridge/` — Live Map Sync unpacked Chrome MV3 extension overlaying live minimap and `M`-map following directly onto HoYoLAB's Teyvat Interactive Map
- `tools/GenshinScanner/` — Compiled `GenshinScanner.exe`, OCR `tessdata/`, `inventorylists/`, and runtime `logging/`
- `tools/GenshinScanner_src/` — C# `.NET Framework 4.7.2` WinForms + CLI source (`GenshinScanner.sln`)
- `.agents/skills/genshin-scanner/SKILL.md` — Antigravity skill for operating & developing `GenshinScanner`
- `docs/` — GitHub Pages root (`.nojekyll`, `index.html`, `styles.css`, `ingame.css`, `ingame.js`, `auto-builder-engine.js`, `auto-boss-engine.js`, `auto-builder.css`, `auto-teams.html`, 20 `auto-<reaction>.html`, `auto-strongest-character.html`, `auto-dynamic-team.html`, `auto-multi-team.html`, `auto-compare.html`, `auto-upgrades.html`, `auto-specialties.html`, `auto-bosses.html`, `bosses-weekly.html`, `bosses-world.html`, `bosses-local-legends.html`, `icons.js`, `assets/icons/*.png`, `docs/data/accounts.json`, `docs/data/bosses.json`, `docs/data/constants.json`, `docs/data/<slug>/*.json`, and root default-account mirror `docs/data/*.json`)

## 3. Data Pipeline Rules
1. **Do not edit `docs/data/**` directly.** All edits happen in `data/accounts/<slug>/raw/`, `data/accounts/<slug>/overrides/`, `data/accounts/accounts.json`, `data/ref/`, or `data/overrides/`, then compile via `.venv\Scripts\python.exe scripts/build_db.py`.
2. **GOOD v3 Stat Keys:** Standardize all stat keys across the repo on GOOD v3 naming:
   `hp`, `hp_`, `atk`, `atk_`, `def`, `def_`, `eleMas`, `enerRech_`, `heal_`, `critRate_`, `critDMG_`, `anemo_dmg_`, `cryo_dmg_`, `dendro_dmg_`, `electro_dmg_`, `geo_dmg_`, `hydro_dmg_`, `physical_dmg_`, `pyro_dmg_`.
3. **Deterministic IDs:** Generate stable, deterministic IDs (`wpn_<8-char-hash>`, `art_<8-char-hash>`) derived from immutable item attributes (handling duplicate identical items with a deterministic collision counter) per account so `teams.source.json` references survive re-scans.
4. **Computed Artifact Metrics:** Calculate and store on every artifact:
   - `substat_cv`: `round((critRate_ * 2) + critDMG_, 2)` counting only activated substats (`unactivated: false`; unactivated 4th substats are ignored).
   - `total_cv`: `substat_cv` plus rarity-aware main-stat CV for `critRate_` or `critDMG_` circlets (`62.2` at Lv.20 for 5★, `46.4` at Lv.16 for 4★, `30.8` at Lv.12 for 3★, scaled proportionally by `level / max_level`).
5. **Icon Strategy:** Store upstream Enka UI icon URLs (`https://enka.network/ui/<iconName>.png`) inside `data/ref/` as source metadata, and cache active icon PNGs locally across all accounts in `docs/assets/icons/` via `.venv\Scripts\python.exe scripts/sync_icons.py` so `docs/` serves 100% locally with zero external runtime requests.
6. **Public-Safe Account Output:** `build_db.py` generates `docs/data/accounts.json` from `data/accounts/accounts.json` without `traveler_name` or `wanderer_name`, masks `uid` to `null` unless `uid_public` is `true`, and attaches `has_scan`, `built_at`, and per-account `counts`.

## 4. Referential Integrity & Team Validation (`build_db.py`)
Every build must fail with a non-zero exit code (prefixing per-account errors with `[account:<slug>]`) if any hard check fails:
- **Account Registry Validation:** `data/accounts/accounts.json` and compiled `docs/data/accounts.json` pass `schemas/accounts.schema.json`, have unique slugs, and define exactly one `default: true` account matching `default_account`.
- **Per-Account Schema Validation:** All eight compiled files per account in `docs/data/<slug>/` (`characters.json`, `weapons.json`, `artifacts.json`, `teams.json`, `recipes.json`, `materials.json`, `pity.json`, `manifest.json`) — plus the default-account root mirror in `docs/data/` — pass their corresponding `schemas/*.schema.json` check via Python `jsonschema`.
- **Per-Account Foreign Keys & Isolation:** Every non-null `equipped_char_key` in `weapons.json` and `artifacts.json` exists in that same account's `characters.json`. Every `char_key`, `weapon_id`, and `artifact_id` in `teams.json` exists in that same account's compiled inventory (never resolved across accounts).
- **Equip Exclusivity:** Within each account, no character has more than 1 equipped weapon or more than 1 equipped artifact per slot (`flower`, `plume`, `sands`, `goblet`, `circlet`). Within a single team in `teams.json`, no two slots share the same `char_key`, `weapon_id`, or `artifact_id`.
- **Team Advisory Warnings (non-fatal, written to `team.warnings[]`):**
  - Duplicate non-stacking 4pc support sets on the same team (`NoblesseOblige`, `DeepwoodMemories`, `TenacityOfTheMillelith`, `ScrollOfTheHeroOfCinderCity`, `Instructor`).
  - More than one slot tagged `on_field_dps`.
  - Slot equipped ER below `target_er` (when artifacts/weapon are assigned).
  - Cross-team conflicts between paired Spiral Abyss halves (`abyss_pair_id`).

## 5. Verification Checklist
1. Run `.venv\Scripts\python.exe scripts/build_db.py --validate-only` and `.venv\Scripts\python.exe scripts/build_db.py` (or `--account <slug>`) and confirm exit code `0`.
2. Run `.venv\Scripts\python.exe scripts/test_scanner.py` and confirm all offline wrapper, schema, CV, and cross-account isolation tests pass with exit code `0`.
3. Verify `docs/data/accounts.json`, `docs/data/constants.json`, each `docs/data/<slug>/manifest.json`, and the root default mirror `docs/data/manifest.json` counts and timestamps match the compiled files, with no private fields exposed.
4. Serve `docs/` locally and verify clean rendering across accounts (`?account=main`, `?account=alt`) with no console or HTTP errors.

## 6. GenshinScanner Automation
- Use `.venv\Scripts\python.exe scripts/genshin_scanner.py accounts list|add|remove|set-default` to inspect or manage registered accounts in `data/accounts/accounts.json`.
- Use `.venv\Scripts\python.exe scripts/genshin_scanner.py check --account <slug>` (no UAC prompt) to inspect game readiness, resolution (`2560x1600` Borderless), and per-account export status.
- Use `.venv\Scripts\python.exe scripts/genshin_scanner.py scan --account <slug> --sync-db` to run a headless elevated scan (guarded by cross-account roster divergence detection unless `--force-account` is passed) and recompile `docs/data/` automatically.
- Use `.venv\Scripts\python.exe scripts/genshin_scanner.py logs` and `.venv\Scripts\python.exe scripts/genshin_scanner.py build` to inspect scan logs or rebuild `GenshinScanner.exe` after C# edits.
- Activate the `.agents/skills/genshin-scanner/SKILL.md` skill before running or modifying scanner workflows.
