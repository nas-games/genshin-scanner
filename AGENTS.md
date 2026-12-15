# AGENTS.md — Genshin Impact Personal Roster & Team Builder

## 1. Workspace & Environment
- **Repository Root:** `D:\GitHub\games\GenshinImpact`
- **Target Hosting:** GitHub Pages (served from `/docs` on the `main` branch).
- **Execution Environment:** Native Windows 11 using PowerShell 7 (`pwsh`), Python 3, and Node.js. Do **not** use WSL or Docker.
- **Data Philosophy:** Plain-text JSON in Git is the single source of truth. Do not commit binary database files (`.sqlite`, `.db`) or raw game image packs.

## 2. Repository Structure
- `AGENTS.md`
- `data/raw/good-export.json` — Unmodified GOOD v3 export from scanner
- `data/raw/recipes-export.json` — Recipe unlock & proficiency export from scanner
- `data/ref/characters.ref.json` — Auto-generated character metadata (from `genshin-db`)
- `data/ref/weapons.ref.json` — Auto-generated weapon metadata (from `genshin-db`)
- `data/ref/artifact-sets.ref.json` — Auto-generated artifact set metadata (from `genshin-db`)
- `data/ref/foods.ref.json` — Auto-generated food/recipe & specialty metadata (from `genshin-db`)
- `data/overrides/character-meta.json` — Roles, scaling stats, reaction archetypes, ER baselines
- `data/overrides/teams.source.json` — Authoritative saved team compositions
- `schemas/*.schema.json` — Draft 2020-12 JSON Schemas
- `scripts/sync_ref.mjs` — Pulls slim static metadata via `genshin-db` -> `data/ref/`
- `scripts/sync_icons.py` — Caches referenced icon PNGs locally into `docs/assets/icons/`
- `scripts/build_db.py` — Validates & compiles raw + ref + overrides -> `docs/data/` (rewriting `icon_url` to `./assets/icons/` when cached)
- `scripts/genshin_scanner.py` — Agent-accessible CLI wrapper for `GenshinScanner` (preflight, scan, logs, build, DB sync)
- `tools/GenshinScanner/` — Compiled `GenshinScanner.exe`, OCR `tessdata/`, `inventorylists/`, and runtime `logging/`
- `tools/GenshinScanner_src/` — C# `.NET Framework 4.7.2` WinForms + CLI source (`GenshinScanner.sln`)
- `.agents/skills/genshin-scanner/SKILL.md` — Antigravity skill for operating & developing `GenshinScanner`
- `docs/` — GitHub Pages root (`.nojekyll`, `index.html`, `styles.css`, `app.js`, `icons.js`, `assets/icons/*.png`, and generated `docs/data/*.json`)

## 3. Data Pipeline Rules
1. **Do not edit `docs/data/*.json` directly.** All edits happen in `data/raw/`, `data/ref/`, or `data/overrides/`, then compile via `python scripts/build_db.py`.
2. **GOOD v3 Stat Keys:** Standardize all stat keys across the repo on GOOD v3 naming:
   `hp`, `hp_`, `atk`, `atk_`, `def`, `def_`, `eleMas`, `enerRech_`, `heal_`, `critRate_`, `critDMG_`, `anemo_dmg_`, `cryo_dmg_`, `dendro_dmg_`, `electro_dmg_`, `geo_dmg_`, `hydro_dmg_`, `physical_dmg_`, `pyro_dmg_`.
3. **Deterministic IDs:** Generate stable, deterministic IDs (`wpn_<8-char-hash>`, `art_<8-char-hash>`) derived from immutable item attributes (handling duplicate identical items with a deterministic collision counter) so `teams.source.json` references survive re-scans.
4. **Computed Artifact Metrics:** Calculate and store on every artifact:
   - `substat_cv`: `round((critRate_ * 2) + critDMG_, 2)` counting only activated substats (`unactivated: false`).
   - `total_cv`: `substat_cv` plus main-stat CV (`62.2` for level 20 `critRate_` or `critDMG_` circlets, scaled proportionally by level if below 20).
5. **Icon Strategy:** Store upstream Enka UI icon URLs (`https://enka.network/ui/<iconName>.png`) inside `data/ref/` as source metadata, and cache active icon PNGs locally in `docs/assets/icons/` via `python scripts/sync_icons.py` so `docs/` serves 100% locally with zero external runtime requests.

## 4. Referential Integrity & Team Validation (`build_db.py`)
Every build must fail with a non-zero exit code if any hard check fails:
- **Schema Validation:** All six compiled files in `docs/data/` (`characters.json`, `weapons.json`, `artifacts.json`, `recipes.json`, `materials.json`, `teams.json`) pass their corresponding `schemas/*.schema.json` check via Python `jsonschema`.
- **Foreign Keys:** Every non-null `equipped_char_key` in `weapons.json` and `artifacts.json` exists in `characters.json`. Every `char_key`, `weapon_id`, and `artifact_id` in `teams.json` exists in the compiled inventory.
- **Equip Exclusivity:** No character has more than 1 equipped weapon or more than 1 equipped artifact per slot (`flower`, `plume`, `sands`, `goblet`, `circlet`). Within a single team in `teams.json`, no two slots share the same `char_key`, `weapon_id`, or `artifact_id`.
- **Team Advisory Warnings (non-fatal, written to `team.warnings[]`):**
  - Duplicate non-stacking 4pc support sets on the same team (`NoblesseOblige`, `DeepwoodMemories`, `TenacityOfTheMillelith`, `ScrollOfTheHeroOfCinderCity`, `Instructor`).
  - More than one slot tagged `on_field_dps`.
  - Slot equipped ER below `target_er` (when artifacts/weapon are assigned).
  - Cross-team conflicts between paired Spiral Abyss halves (`abyss_pair_id`).

## 5. Verification Checklist
1. Run `python scripts/build_db.py --validate-only` and `python scripts/build_db.py` and confirm exit code `0`.
2. Verify `docs/data/manifest.json` counts and timestamp match the compiled files.
3. Serve `docs/` locally and verify clean rendering with no console or HTTP errors.

## 6. GenshinScanner Automation
- Use `python scripts/genshin_scanner.py check` (no UAC prompt) to inspect game readiness, resolution (`2560x1600` Borderless), and export status.
- Use `python scripts/genshin_scanner.py scan --sync-db` to run a headless elevated scan and recompile `docs/data/` automatically.
- Use `python scripts/genshin_scanner.py logs` and `python scripts/genshin_scanner.py build` to inspect scan logs or rebuild `GenshinScanner.exe` after C# edits.
- Activate the `.agents/skills/genshin-scanner/SKILL.md` skill before running or modifying scanner workflows.
