---
name: live-map-sync
description: >-
  Token-efficient workflow for operating, debugging, tuning, testing, and extending
  Live Map Sync (scripts/live_map/, scripts/live_map_server.py, scripts/map_overlay.py,
  and the Chrome MV3 extension in tools/hoyolab_live_bridge/). Use BEFORE reading large
  logs, binary caches, or unrelated modules whenever working on live-pos, minimap/M-map
  tracking, HoYoLAB map overlay, or CV reference caching.
---

# Live Map Sync Skill (Token-Saving Playbook)

**Golden Rules:**
1. **Never read `.tmp/map_cv_cache/*.png` or `*.npz`** (binary map canvases, ~12 MB+ on disk, ~700 MB in RAM).
2. **Tail logs instead of reading whole files:** `Get-Content logs/live_map_sync/live_map_sync.log -Tail 40`. Check `YYYY-MM-DD.errors.log` only if it exists.
3. **Read only the single module you need** from `scripts/live_map/` (table below). Do not read all modules upfront.
4. **Never kill the user's running server on port `8765`.** Inspect it with `--status`. Run smoke tests on port `8799` with `--log-dir .tmp/lms_smoke_logs` so `RotatingFileHandler` never conflicts across processes.

## 1. Task → File Map

| Task | Read / Edit |
|---|---|
| Minimap / M-map thresholds, heading, backoff, seeding | `scripts/live_map/minimap.py` |
| Full-frame M-map alignment, drawer mask, UI inpainting | `scripts/live_map/aligner.py` |
| Game window detection (`ctypes`, HWND cache, titles) | `scripts/live_map/window.py` |
| Tile downloads, `map_version` cache, atomic writes, LRU | `scripts/live_map/reference.py` |
| Capture loop, async map switching, `health()`, `tick_ms` | `scripts/live_map/controller.py` |
| HTTP endpoints, CORS/Host checks, body size cap | `scripts/live_map/http_api.py` |
| Log rotation, daily `.errors.log`, ring buffer | `scripts/live_map/logging_setup.py` |
| Offline synthetic tracker self-tests | `scripts/live_map/selftest.py` |
| CLI flags (`--status`, `--snapshot`, `--rebuild-cache`) | `scripts/live_map_server.py` |
| Chrome MV3 Leaflet hook, HUD, Shift+Click, prefs | `tools/hoyolab_live_bridge/page_hook.js` |
| Chrome MV3 local HTTP bridge & badge | `tools/hoyolab_live_bridge/background.js`, `bridge.js` |
| Chrome MV3 popup & manifest | `tools/hoyolab_live_bridge/popup.{html,js,css}`, `manifest.json` |
| Full docs / API / audit & roadmap | `guides/live-map-sync.md`, `guides/live-map-sync-roadmap.md` |

## 2. One-Line Commands

| Action | Command |
|---|---|
| Check running server + warnings | `.venv\Scripts\python.exe scripts/live_map_server.py --status` |
| Tail activity log | `Get-Content logs/live_map_sync/live_map_sync.log -Tail 40` |
| Smoke server (isolated) | `.venv\Scripts\python.exe scripts/live_map_server.py --port 8799 --log-dir .tmp/lms_smoke_logs` |
| Capture debug snapshot PNGs | `.venv\Scripts\python.exe scripts/live_map_server.py --snapshot` |
| Test a saved minimap crop | `.venv\Scripts\python.exe scripts/live_map_server.py --test-crop <path.png>` |
| Force rebuild CV tile cache | `.venv\Scripts\python.exe scripts/live_map_server.py --rebuild-cache --map <slug>` |
| Run tracker self-test | `.venv\Scripts\python.exe scripts/live_map_server.py --self-test` |
| Run aligner self-test | `.venv\Scripts\python.exe scripts/map_overlay.py --self-test` |
| Run repo test suite | `.venv\Scripts\python.exe scripts/test_scanner.py` |
| Check extension JS syntax | `node --check tools/hoyolab_live_bridge/page_hook.js` (repeat for `background.js`, `bridge.js`, `popup.js`) |

## 3. Compact State Reference

| `status` | `locked` | Notes |
|---|---|---|
| `tracking_global` / `tracking_local` / `tracking_m_seed` | `true` | `mode="minimap"`, live heading + position |
| `tracking_m_map` | `true` | `mode="m_map"`, `view="m_map_center"` (viewport center, not player) |
| `searching` | `false` | `reason="no_match"` — arrow visible, below threshold |
| `paused_ui` | `false` | `reason`: `no_minimap_arrow`, `loading_screen`, `low_variance`, `m_map_unconfirmed` |
| `game_hidden` / `initializing` / `error` | `false` | Game hidden/minimized, startup, or loop exception |

## 4. Common Recipes

- **Tune CV thresholds:** Edit class constants on `MinimapTracker` in `scripts/live_map/minimap.py` (or `LOCK_THRESHOLD` in `aligner.py`). Capture real frames with `--snapshot`, validate with `--test-crop`, then run both `--self-test` commands.
- **Add or update a map layer:** Update `data/ref/maps.ref.json` (include `id`, `slug`, `name`, `total_size`, `origin`, `min_zoom`, `max_zoom`, `map_version`), add the `id: slug` entry to `MAP_SLUGS_BY_ID` in `tools/hoyolab_live_bridge/page_hook.js`, and run `--rebuild-cache --map <slug>` if needed.
- **Modify the Chrome extension:** Edit files in `tools/hoyolab_live_bridge/`, bump both `version` and `version_name` in `manifest.json`, update the version assertion in `scripts/test_scanner.py` (`test_chrome_mv3_bridge_files_and_manifest`), run `node --check` on all 4 JS files, and tell the user to reload the extension in `chrome://extensions` and refresh HoYoLAB.
- **Keep `live_map` CI-safe:** Do not add top-level `cv2`, `mss`, `numpy`, `PIL`, or unguarded `ctypes.windll` imports to `__init__.py`, `logging_setup.py`, `http_api.py`, or `window.py` (must import cleanly on Linux CI).

## 5. Verification Checklist

1. `.venv\Scripts\python.exe scripts/live_map_server.py --self-test` (exit `0`).
2. `.venv\Scripts\python.exe scripts/map_overlay.py --self-test` (exit `0`).
3. `.venv\Scripts\python.exe scripts/test_scanner.py` (exit `0`).
4. `node --check` on `tools/hoyolab_live_bridge/{background,bridge,page_hook,popup}.js`.
5. If live behavior changed, smoke-test on `--port 8799 --log-dir .tmp/lms_smoke_logs`, verify `--status --port 8799`, then stop only the smoke-test process.
