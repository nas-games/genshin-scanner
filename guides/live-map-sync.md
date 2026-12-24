# Live Map Sync — Complete Guide

Live Map Sync is a dual-screen passive tracker that overlays your live player arrow, heading, trail, and auto-follow directly onto HoYoLAB's official Teyvat Interactive Map in Chrome.

> **Safety:** 100% passive screen capture via `mss.MSS()` + Win32 `ctypes` window inspection. It never reads game memory, never injects code, and never sends synthetic clicks or keystrokes to Genshin Impact.

## Architecture

```mermaid
flowchart LR
  Game["Genshin Impact (2560x1600 Borderless)"] -->|mss screen capture| Loc["GameWindowLocator + Capture Loop (live_map/controller.py)"]
  Loc -->|minimap crop / M-map frame| Tracker["MinimapTracker + MapAligner (live_map/minimap.py, aligner.py)"]
  Tracker -->|CVReference (LRU)| Ref["ReferenceCache + .tmp/map_cv_cache/ (live_map/reference.py)"]
  Tracker -->|lock-free snapshot| API["Local HTTP API :8765 (live_map/http_api.py)"]
  API -->|fetch| SW["background.js (MV3 Service Worker)"]
  SW -->|chrome.runtime| Bridge["bridge.js (ISOLATED world)"]
  Bridge -->|postMessage (origin-scoped)| Hook["page_hook.js (MAIN world)"]
  Hook -->|Leaflet overlay + panTo| Map["HoYoLAB Interactive Map"]
```

### Module Layout (`scripts/live_map/`)

| File | Responsibility |
|---|---|
| `scripts/live_map/__init__.py` | Package marker and `__version__` (`1.1.0`). No CV imports. |
| `scripts/live_map/logging_setup.py` | Rotating activity log, unrotated daily `.errors.log`, in-memory ring buffer. Stdlib only. |
| `scripts/live_map/reference.py` | `maps.ref.json` loader, version-aware CV tile cache, atomic writes, thread-safe `ReferenceCache` LRU. |
| `scripts/live_map/aligner.py` | Full-frame `MapAligner` (right-drawer masking, white-UI inpainting, CLAHE coarse-to-fine matching). |
| `scripts/live_map/window.py` | `GameWindowLocator` (`ctypes`, cached `HWND` + `IsWindow` revalidation, no `tasklist` subprocess). |
| `scripts/live_map/minimap.py` | `MinimapTracker` (open-world CLAHE + city-zoom BGR matching, M-map fallback + seeding, backoff, confirmation). |
| `scripts/live_map/controller.py` | `LiveStateController` (lock-free capture loop, async map switching, `fps` / `tick_ms` / `seq` / `health()`). |
| `scripts/live_map/http_api.py` | Stdlib `BaseHTTPRequestHandler` + `LiveMapHTTPServer` with Origin/Host checks and 64 KB body cap. |
| `scripts/live_map/selftest.py` | Offline synthetic tracker self-test suite. |
| `scripts/live_map_server.py` | Thin CLI entrypoint (backward-compatible re-exports). |
| `scripts/map_overlay.py` | Passive Windows Screen-Overlay Companion sharing `live_map` CV primitives. |
| `tools/hoyolab_live_bridge/` | Chrome MV3 extension (`v1.1.0.0`) overlaying player arrow, crosshair, trail, and HUD. |

## Requirements & Installation

- **OS:** Windows 11 (native `pwsh`; ctypes window locator and `mss` capture target Windows).
- **Game display:** Genshin Impact **2560×1600 Borderless** with **Locked North-Up** minimap.
- **Python packages:** install into `.venv`:
  ```pwsh
  .venv\Scripts\python.exe -m pip install -r requirements-live-map.txt
  ```
  (`opencv-python`, `mss>=10`, `numpy`, `pillow`)
- **Browser:** Chrome ≥ 111.
  1. Open `chrome://extensions` and enable **Developer mode**.
  2. Click **Load unpacked** and select `tools/hoyolab_live_bridge/`.
  3. Open HoYoLAB's Teyvat Interactive Map (`https://act.hoyolab.com/ys/app/interactive-map?lang=en-us#/map/2`) on your second monitor.

## Quick Start

Double-click `start_live_map_sync.bat`, or run:

```pwsh
.venv\Scripts\python.exe scripts/live_map_server.py --port 8765 --map teyvat
```

Check health and recent warnings at any time:

```pwsh
.venv\Scripts\python.exe scripts/live_map_server.py --status
```

Stop the server with `Ctrl+C`.

## HUD, Popup & Controls

### Floating HUD (on HoYoLAB map)
- **Status pill:** color-coded dot + state text (`Live · <anchor>`, `Map (M) · <anchor>`, `Map (M)…`, `Loading map…`, `Loading…`, `Paused (UI)`, `Game Hidden`, `Searching…`, `Tracker Offline`). Hover the pill to see `score · fps · status/reason` in the tooltip.
- **Follow:** toggles auto-pan (`panTo`) onto tracked coordinates. Dragging the map automatically turns Follow OFF. Panning is skipped when the position moved less than `1.5` units since the last pan so your zoom stays comfortable.
- **Trail:** toggles the dashed teal path (up to 150 points, resets on teleport jumps > 400 units or map switches).
- **Relock:** sends `POST /api/live-config {"relock": true}` to clear cached position/M-hint and force a global search.
- **Preferences:** `Follow` and `Trail` are persisted in `localStorage['teyvatLiveSync.prefs']`.
- **Shift+Click coordinate copy:** `Shift+Click` anywhere on the HoYoLAB map copies `map=<slug> x=<x> y=<y>` to the clipboard.

### Extension Popup
Shows live connection status, region/map, coordinates, heading/mode, match score/FPS, **Relock Now**, and a link to open HoYoLAB's map. When the server is offline, it shows the `start_live_map_sync.bat` hint and copyable CLI command. The version badge reads directly from `manifest.json`.

## Tracking Pipeline & States

1. **Arrow detection (`detect_player_arrow`):** locates the center cyan player arrow on the minimap crop and computes smoothed heading via circular EMA.
2. **Loading-screen guard:** runs **only when the arrow is absent** (avoids false positives in dark zones like Chasm/Enkanomiya or bright snow like Dragonspine/Frost Moon). Preserves any pending M-map seed during teleport loading screens.
3. **M-map fallback (`track_full_map_frame`):** when the minimap arrow is hidden, grabs the full game window (resized to 960 px wide before BGR conversion) and runs `MapAligner`.
   - Masks the right-hand waypoint description drawer when open.
   - Global matches between `0.43` and `0.55` return `paused_ui` (`reason="m_map_unconfirmed"`) and do **not** publish or seed `m_hint` until confirmed locally on the next tick.
   - Published `m_map` coordinates carry `"view": "m_map_center"` — **they report the center of the M-map viewport, not the player arrow**. Panning the M map moves the golden crosshair on HoYoLAB.
   - Repeated failures back off exponentially from `0.45 s` up to `3.0 s` to reduce CPU burn in menus/cutscenes.
4. **M-map seeding (`_match_m_hint`):** when returning to the open world after opening `M`, searches near the remembered M-map viewport with open-world CLAHE first and falls back to city-zoom BGR (`0.30×–0.50×`).
5. **Fast local tracking:** searches a small ROI around the last lock (`~10–45 ms`).
6. **Global coarse-to-fine relock:** searches the 0.5× reference pyramid after local misses, long pauses, or explicit relock.

| `status` | `locked` | `mode` | `reason` | Meaning |
|---|---|---|---|---|
| `initializing` | `false` | `paused` | — | Server started, waiting for first capture tick |
| `tracking_global` | `true` | `minimap` | — | Locked via full-map coarse-to-fine search |
| `tracking_local` | `true` | `minimap` | — | Locked via fast local ROI tracking |
| `tracking_m_seed` | `true` | `minimap` | — | Locked near the remembered M-map destination |
| `tracking_m_map` | `true` | `m_map` | — | Full in-game `M` map locked (`view="m_map_center"`) |
| `searching` | `false` | `minimap` | `no_match` | Arrow visible, no match above threshold yet |
| `paused_ui` | `false` | `paused` | `no_minimap_arrow` | Menu/UI open (M-map fallback did not lock) |
| `paused_ui` | `false` | `paused` | `loading_screen` | White or dark loading screen detected |
| `paused_ui` | `false` | `paused` | `low_variance` | Minimap crop too uniform/flat to match |
| `paused_ui` | `false` | `paused` | `m_map_unconfirmed` | Global M-map lock < `0.55`, awaiting local confirmation |
| `game_hidden` | `false` | `paused` | — | Game not running, hidden, or minimized |
| `error` | `false` | *prev* | `<exception>` | Unhandled capture loop error (rate-limited log) |

## HTTP API (`http://127.0.0.1:8765`)

### Security Policy
- **Host check:** accepts only `127.0.0.1`, `localhost`, `[::1]` (any port), or the `--bind` host. Other `Host` headers receive `403`.
- **Origin allowlist (CORS):** echoes `Access-Control-Allow-Origin` + `Vary: Origin` only for `chrome-extension://*`, `https://act.hoyolab.com`, `http://127.0.0.1[:port]`, and `http://localhost[:port]`. Requests without an `Origin` header (e.g. CLI) are allowed. Disallowed origins receive no CORS header on `GET` and `403` on `POST`/`OPTIONS`.
- **Body limit:** `POST` bodies larger than `65536` bytes return `413`; invalid JSON returns `400`.
- **Non-loopback warning:** binding outside loopback logs a `WARNING` on startup.

### Endpoints

- `GET /` — Service name, endpoint list, and current snapshot.
- `GET /api/live-pos` — Latest position snapshot:
  ```json
  {
    "available": true,
    "locked": true,
    "mode": "minimap",
    "status": "tracking_local",
    "map_id": 2,
    "map_slug": "teyvat",
    "x": 431.3,
    "y": 6474.4,
    "heading": 45.0,
    "score": 0.7412,
    "anchor": "Watatsumi Island",
    "updated_at": "2026-12-24T11:10:41.236355+00:00",
    "fps": 4.9,
    "tick_ms": 18.4,
    "seq": 142
  }
  ```
  Optional fields: `view` (`"m_map_center"` when `mode == "m_map"`), `reason` (when unlocked), `map_loading` (slug while an async map switch is loading).
- `GET /api/live-health` — Service diagnostics: `service`, `version`, `uptime_s`, `fps`, `tick_ms`, `map_slug`, `map_loading`, `game: {found, width, height, supported}`, `last_error`, `log_file`, `error_log_file`.
- `GET /api/live-logs?limit=100&level=WARNING` — Returns `log_file`, `error_log_file`, `log_dir`, `count`, and recent entries from the 120-entry ring buffer (`limit` clamped `1–120`).
- `POST /api/live-config` — Accepts JSON:
  - `{"map_slug": "enkanomiya"}` or `{"map_id": 7}`: switches active map **asynchronously** (returns current snapshot immediately with `map_loading` set on subsequent polls). Switching to the already-active map triggers a relock. Unknown map returns `400`.
  - `{"relock": true}`: queues a forced global relock for the next tick.

## CLI Flags (`scripts/live_map_server.py`)

| Flag | Default | Purpose |
|---|---|---|
| `--bind HOST` | `127.0.0.1` | Bind address (warns if non-loopback) |
| `--port PORT` | `8765` | HTTP port (exits with code `2` if already in use) |
| `--map SLUG_OR_ID` | `teyvat` | Initial map layer from `data/ref/maps.ref.json` |
| `--log-dir PATH` | `logs/live_map_sync/` | Override log directory (useful for isolated tests) |
| `--debug` | off | Verbose per-tick debug logs to console and `live_map_sync.log` |
| `--status` | off | Query `/api/live-health` + recent warnings on `--port`; exit `1` if unreachable |
| `--snapshot [DIR]` | `.tmp/live_map_snapshots` | Passively save `<ts>_full.png` and `<ts>_crop.png` and exit |
| `--rebuild-cache` | off | Force rebuild the CV tile cache for `--map` and exit |
| `--test-crop PATH` | — | Run `MinimapTracker.track_crop` on a saved screenshot/crop |
| `--self-test` | off | Run offline synthetic tracker self-test |

## Logs

Logs are written to `logs/live_map_sync/` (override with `--log-dir`):
- `live_map_sync.log` — **Gitignored.** Rotating activity log (`2 MB × 3` backups). Captures meaningful state transitions without 5 Hz spam.
- `YYYY-MM-DD.errors.log` — **Git-tracked.** Unrotated daily warning/error log, created lazily only when a `WARNING` or `ERROR` occurs. Keep until manually deleted after fixing the underlying issue.

## CV Reference Cache (`.tmp/map_cv_cache/`)

- Downloaded tiles from HoYoLAB's CDN are stitched into `{slug}_{zoom}.png` + `{slug}_{zoom}.npz`.
- **Versioning:** `.npz` stores `min_tx`, `min_ty`, `map_version`, `tiles_ok`, and `tiles_error`.
  - Missing `map_version` (`legacy`) is upgraded **in place** without re-downloading.
  - Mismatched `map_version` (`stale`) logs a `WARNING` and rebuilds automatically.
- **Integrity & atomic writes:** if more than `2%` of tiles return network/decode errors, the canvas is still returned in memory but **not** persisted to disk. Writes go to sibling temp files and swap via `os.replace`.
- **Memory footprint:** the Teyvat `N2` reference (`5632×5120`) uses **~700 MB RAM** largely due to float64 integral images. `ReferenceCache` keeps at most `3` map layers in RAM (LRU).
- **Manual rebuild:** `.venv\Scripts\python.exe scripts/live_map_server.py --rebuild-cache --map teyvat`

## Tuning Constants (`scripts/live_map/minimap.py`)

| Constant | Value | Effect |
|---|---|---|
| `LOCAL_THRESHOLD` / `LOCAL_THRESHOLD_AFTER_M` | `0.36` / `0.42` | Open-world CLAHE local ROI accept threshold |
| `GLOBAL_THRESHOLD` / `GLOBAL_THRESHOLD_WITH_M_HINT` | `0.46` / `0.58` | Full-map relock threshold (higher while protecting fresh M-hint) |
| `M_HINT_THRESHOLD` / `M_HINT_TTL_S` | `0.37` / `180.0` | Post-M seed accept score and lifetime (seconds) |
| `M_MAP_GLOBAL_THRESHOLD` / `M_MAP_GLOBAL_CONFIRM_SCORE` | `0.43` / `0.55` | M-map global lock minimum vs. immediate publish threshold |
| `M_MAP_LOCAL_THRESHOLD` | `0.38` | M-map local confirmation / tracking threshold |
| `M_MAP_SEARCH_COOLDOWN_S` / `M_MAP_BACKOFF_MAX_S` | `0.45` / `3.0` | Exponential backoff bounds when M-map search fails |
| `CITY_SCALE_MULTS` / `CITY_LOCAL_THRESHOLD` | `(0.35, 0.42, 0.30, 0.50)` / `0.60` | City-zoom BGR template scale multipliers & accept score |
| `CITY_M_HINT_THRESHOLD` | `0.65` | City-zoom BGR threshold after opening `M` |

## Supported Resolution

Only **2560×1600 Borderless** is directly calibrated (`BASE_HEIGHT = 1600`, minimap center `(222, 165)`, radius `110`). Other resolutions scale proportionally by height and are unverified. Use `--snapshot` to capture a reference crop if calibrating another aspect ratio or resolution.

## Troubleshooting

| Symptom | Cause & Fix |
|---|---|
| `fps` stuck around `1.0` | Running old server code (before `GameWindowLocator`). Restart the server so it uses `ctypes` window lookup (`~4–5 fps`). |
| `Tracker Offline` in HUD/popup | Server not running on port `8765`. Start via `start_live_map_sync.bat` and verify with `--status`. |
| `Port 8765 already in use` (exit `2`) | Another instance is already running. Check it with `--status --port 8765`, or pass a different `--port`. |
| Wrong map layer / `Searching…` forever | Switch HoYoLAB URL to the matching region (e.g. `#/map/2` for Teyvat, `#/map/7` for Enkanomiya) or POST `{"map_slug": ...}`. |
| Crosshair jumps when panning `M` | Expected: `mode="m_map"` tracks the M-map viewport center (`view="m_map_center"`), not the player arrow. |
| Stale or broken map tiles | Run `--rebuild-cache --map <slug>`. Check `map_version` in `data/ref/maps.ref.json`. |
| Extension changes don't appear | Reload the unpacked extension in `chrome://extensions` and refresh the HoYoLAB tab. |
| `Game Hidden` while playing | Confirm window title is `Genshin Impact` (or `原神`) and not minimized. |

## Testing

```pwsh
# Offline CV self-tests (requires CV deps + cached .tmp/map_cv_cache/teyvat_N2.png)
.venv\Scripts\python.exe scripts/live_map_server.py --self-test
.venv\Scripts\python.exe scripts/map_overlay.py --self-test

# Full repo regression suite (includes HTTP security, cache meta, logging, locator tests)
.venv\Scripts\python.exe scripts/test_scanner.py

# Extension JS syntax check
node --check tools/hoyolab_live_bridge/background.js
node --check tools/hoyolab_live_bridge/bridge.js
node --check tools/hoyolab_live_bridge/page_hook.js
node --check tools/hoyolab_live_bridge/popup.js
```

## Windows Screen-Overlay Companion (`scripts/map_overlay.py`)

`scripts/map_overlay.py` is a separate transparent click-through Tk overlay that shares `scripts/live_map/` CV primitives (`CVReference`, `MapAligner`, `GameWindowLocator`). Hotkeys: `F6` mode (`queue`/`all`), `F7`/`F8` prev/next, `F9` mark done, `F10` cycle map, `F11` toggle corner card, `F12` exit.

> **Current status:** `load_account_targets()` reads `data/accounts/<slug>/overrides/map-markers.source.json`, which currently has **no automated producer or JSON schema** in this repo. The `--include-official-category` (`include_official_label`) option is reserved and currently ignored.
