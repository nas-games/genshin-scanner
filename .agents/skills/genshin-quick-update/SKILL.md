---
name: genshin-quick-update
description: >-
  Token-efficient workflow for routine Genshin Impact data updates (character level-ups,
  active party, weapons/artifacts, cooking recipes, wish pity, team overrides, and patch
  syncs). Use BEFORE reading raw JSON, schemas, or running multi-step checks whenever the
  user wants to update or verify account data.
---

# Genshin Quick-Update Skill (Token-Saving Playbook)

**Golden Rule (Saves 80%+ tokens):** Never read `data/accounts/<slug>/raw/good-export.json`, `docs/data/**`, or multi-thousand-line `git diff` output directly. Use the single-command flows and [scripts/roster_diff.py](file:///D:/GitHub/games/GenshinImpact/scripts/roster_diff.py) below.

## 1. Choose the Narrowest Scan Scope

Always pick the smallest command that covers what changed in-game:

| What Changed | Command (replace `<slug>` with `main` or `alt`) | ~Time |
|---|---|---|
| Active 4-char party stats/talents | `.venv\Scripts\python.exe scripts/genshin_scanner.py scan --account <slug> --party --sync-db --sync-icons` | ~25s |
| 1–3 named characters (level/constellation/talents) | `.venv\Scripts\python.exe scripts/genshin_scanner.py scan --account <slug> --only-characters Varesa,Mavuika --sync-db --sync-icons` | ~15s |
| Named characters **+ swapped gear** | `.venv\Scripts\python.exe scripts/genshin_scanner.py scan --account <slug> --only-characters Varesa,Mavuika --with-gear --sync-db --sync-icons` | ~75s |
| Artifacts only (auto-merges) | `.venv\Scripts\python.exe scripts/genshin_scanner.py scan --account <slug> --artifacts --sync-db --sync-icons` | ~110s |
| Weapons only (auto-merges) | `.venv\Scripts\python.exe scripts/genshin_scanner.py scan --account <slug> --weapons --sync-db --sync-icons` | ~30s |
| Materials & dev items only (auto-merges) | `.venv\Scripts\python.exe scripts/genshin_scanner.py scan --account <slug> --materials --dev-items --sync-db --sync-icons` | ~60s |
| Cooking recipes (stand by stove / Cook menu) | `.venv\Scripts\python.exe scripts/genshin_scanner.py scan --account <slug> --recipes --sync-db --sync-icons` | ~30s |
| Full inventory + characters (everything) | `.venv\Scripts\python.exe scripts/genshin_scanner.py scan --account <slug> --sync-db --sync-icons` | ~10m |
| New game patch lookup tables + DB | `.venv\Scripts\python.exe scripts/genshin_scanner.py update-db --force --sync-ref` | ~20s |

**Pre-scan single check:** Run `.venv\Scripts\python.exe scripts/genshin_scanner.py check --account <slug> --brief` (only prints readiness, window, exe status, and counts without verbose paths).

## 2. Verify Any Scan in One Call (~300 Tokens)

Instead of `git diff data/accounts/<slug>/raw/good-export.json` (which is 3,000+ lines):

```powershell
.venv\Scripts\python.exe scripts/roster_diff.py --account <slug>
```

This reports exact `before -> after` counts, added/removed/leveled characters, weapon changes, artifact delta counts, and whether `teams.source.json` / `pity.source.json` changed.

Only inspect `scripts/genshin_scanner.py logs --errors-only` if `scan` exits non-zero or reports `failedItems`.

## 3. Manual Override & Helper Updates (Pity, Teams & Gear Checklists)

Use the helper scripts to update overrides or inspect gear swaps in **one command** without reading full JSONs or schemas:

- **Wish Pity & Resources ([scripts/pity_add.py](file:///D:/GitHub/games/GenshinImpact/scripts/pity_add.py)):**
  ```powershell
  # Log a 5★/4★ pull and update pity counters + resources (auto-rebuilds docs/data/)
  .venv\Scripts\python.exe scripts/pity_add.py --account <slug> --banner character --item Varesa --rarity 5 --pity 77 --outcome won_50_50 --set-pity-5 0 --no-guaranteed-5 --primogems 12400
  ```
- **Relink Orphaned Team Artifact IDs ([scripts/relink_teams.py](file:///D:/GitHub/games/GenshinImpact/scripts/relink_teams.py)):**
  Run if `build_db.py` reports `unknown artifact_id` after leveling an artifact (matches upgraded pieces by set/slot/rarity/mainstat/substats and updates `teams.source.json`):
  ```powershell
  .venv\Scripts\python.exe scripts/relink_teams.py --account <slug> --apply
  ```
- **In-Game Gear Swap Checklist ([scripts/equip_diff.py](file:///D:/GitHub/games/GenshinImpact/scripts/equip_diff.py)):**
  ```powershell
  .venv\Scripts\python.exe scripts/equip_diff.py --account <slug> --team team_abyss_12_1
  ```

If editing `data/accounts/<slug>/overrides/teams.source.json` directly:
- Team `id` must match `^team_[a-zA-Z0-9_-]+$`, `mode` in `abyss|theater|stygian|overworld|boss`.
- Slot `role` in `on_field_dps|off_field_dps|driver|buffer|healer|shielder|flex`, `target_er` in `100..350`.
- Always reuse `wpn_<8hex>` and `art_<8hex>` IDs from `docs/data/<slug>/weapons.json` / `artifacts.json` (never invent IDs).

## 4. Finalize & Validate in One Chained Command

```powershell
.venv\Scripts\python.exe scripts/build_db.py --account <slug> && .venv\Scripts\python.exe scripts/test_scanner.py
```

If `build_db.py` reports a new icon URL or you added new characters/weapons/recipes, include `--sync-icons` on `scan` or run `.venv\Scripts\python.exe scripts/sync_icons.py --account <slug>`.
