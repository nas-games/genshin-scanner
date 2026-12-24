# Live Map Sync — Audit, Fixes & Roadmap

This document records the findings from the full Live Map Sync audit, what has been fixed in v1.1, what is still missing or overlooked, and prioritized engineering improvements.

## 1. Bugs Found & Fixed (v1.1)

| ID | Severity | Issue | Fix Location |
|---|---|---|---|
| **B1** | Critical (Perf) | Capture loop called `genshin_scanner._find_game_window()` every tick, spawning `tasklist` (~`765 ms/call` → `fps ≈ 1.1` instead of `5 Hz`). | New `scripts/live_map/window.py` (`GameWindowLocator`) caches `HWND`/`PID` and revalidates via Win32 `ctypes` (`<0.1 ms` hot path); rescans every `2.0 s` using exact class `UnityWndClass` + exact title `Genshin Impact` / `原神`. |
| **B2** | High (Perf) | Capture loop held `controller.lock` across heavy CV calls (including full-frame M-map search), stalling `GET /api/live-pos`. | `scripts/live_map/controller.py` runs capture + CV lock-free and holds `_state_lock` only for snapshot publish/read. |
| **B3** | High (UX) | `POST /api/live-config` map switches ran `build_or_load_cv_reference()` (potential tile downloads) synchronously under the lock, freezing HTTP & capture and triggering extension timeouts (`3.5 s / 4 s`). | `scripts/live_map/controller.py` loads new map references asynchronously on a daemon thread using `ReferenceCache` (LRU, `maxsize=3`) and reports `map_loading` in snapshots/health. Generation counter drops superseded loads. |
| **B4** | Medium | `track_crop()` ran `is_loading_screen()` even when the cyan player arrow was visible, risking false pauses on dark maps (Chasm/Enkanomiya) or bright snow (Dragonspine/Frost Moon). | `scripts/live_map/minimap.py` checks `is_loading_screen()` **only when the arrow is absent**. Covered by `dark_crop_with_arrow_not_loading` self-test. |
| **B5** | Medium | CV cache key `{slug}_{zoom}` lacked `map_version` (silently stale after HoYoLAB updates); partial network failures persisted permanently; writes were non-atomic. | `scripts/live_map/reference.py` adds `cache_meta_status()` (`ok`/`legacy`/`stale`), upgrades legacy `.npz` metadata in place without re-downloading, skips cache write if tile errors > `2%`, and writes atomically via `os.replace`. |
| **B6** | Medium | Low-score global M-map locks (`≥0.43`) on menus/cutscenes published immediately and seeded `m_hint`. | `scripts/live_map/minimap.py` requires `M_MAP_GLOBAL_CONFIRM_SCORE = 0.55` to publish/seed a global M-map lock immediately; lower matches return `paused_ui` (`reason="m_map_unconfirmed"`) and await next-tick local confirmation. |
| **B7** | Medium (Perf) | Full-frame M-map search retried every `0.45 s` indefinitely while in menus/cutscenes, wasting CPU. | `scripts/live_map/minimap.py` applies exponential backoff from `0.45 s` up to `3.0 s` (`_m_map_fail_streak`), resetting on lock, loading screen, relock, or when the arrow first disappears. |
| **B8** | Medium (Sec/Ops) | Server started capture before binding the port (raw traceback on port-in-use), logged other HTTP requests to stderr, allowed `Access-Control-Allow-Origin: *` for POST, had no `Host` check (DNS rebinding), and read unbounded request bodies. | `scripts/live_map_server.py` binds socket before loading the map and exits `2` on port-in-use; `scripts/live_map/http_api.py` enforces Origin allowlist, loopback/`--bind` Host check, `65536`-byte body limit, and debug-level HTTP logging. |
| **B9** | Medium (Ext) | Stale player marker lingered when server went offline; `panTo` ran every `220 ms` even when stationary; Vue/Leaflet tree re-walked every poll; null container blocked re-attach; `postMessage(..., '*')`; hard-coded popup version; silent map-switch errors; unpersisted HUD prefs. | `tools/hoyolab_live_bridge/` v1.1.0.0 scopes `postMessage` to `window.location.origin`, caches map attach (only re-scans when detached), clears `livePos` on offline, deadbands `panTo` by `1.5` units, persists `{follow, trail}` in `localStorage`, shows `map_loading`/error toasts/status tooltip, and reads version from manifest. |
| **B10** | Medium (CI) | `.github/workflows/ci.yml` installs only `jsonschema` on Ubuntu, so `TestMapSystemAndOverlay` would crash on missing `cv2`/`mss`/`PIL`/tile cache once committed. | `scripts/test_scanner.py` guards CV tests with `skipUnless(HAS_CV and CV_CACHE_READY)` and icon test with `skipUnless(HAS_PIL)`. `.github/workflows/ci.yml` adds `node --check` on all 4 extension JS files. |

## 2. Lacking Features

- **Player-arrow tracking on the `M` map:** `m_map` mode currently outputs the viewport center (`view="m_map_center"`), not the player's actual cyan/blue marker on the full map.
- **Auto map-layer detection:** when a player teleports between Teyvat and Enkanomiya/Chasm/Frost Moon/etc. without changing the HoYoLAB URL, the tracker stays stuck searching on the wrong layer.
- **Global city-zoom BGR relock:** city-zoom (`0.30×–0.50×`) BGR matching currently only runs after an M-map seed or while already in `bgr` local mode, not during cold global relock.
- **Configurable server port:** port `8765` is still hard-coded in `manifest.json`, `background.js`, `popup.html`, and `start_live_map_sync.bat`.
- **Trail persistence & export:** trails live only in page memory (lost on refresh, max 150 points, no GPX/JSON export or route replay).
- **Multi-resolution calibration profiles:** only `2560×1600` Borderless is calibrated; other resolutions/aspect ratios (`1920×1080`, `3440×1440`, `3840×2160`) scale by height without verified offsets.
- **Live pin/marker sync UI:** no bidirectional integration yet with HoYoLAB pins or local account completion markers.

## 3. Overlooked Items

- **No `maps.ref.json` regenerator script:** `scripts/import_hoyolab_map.py` was previously removed (only a stale `__pycache__/*.pyc` remains). Known HoYoLAB endpoints to use when rebuilding it:
  - `https://sg-public-api-static.hoyolab.com/common/map_user/ys_obc/v1/map/list?app_sn=ys_obc&lang=en-us`
  - `/map/point/mark_map_point_list`
  - `/map/spot/get_map_spots_by_kinds`
- **Overlay companion missing data producer:** `scripts/map_overlay.py` reads `data/accounts/<slug>/overrides/map-markers.source.json`, which does not exist and has no JSON schema or `build_db.py` integration. `include_official_label` is currently a no-op.
- **No real-frame regression fixture set:** self-tests rely on synthetic crops from the reference PNG itself, not anonymized real in-game captures (snow, underground, city zoom, right-drawer, loading fade).
- **Memory usage:** the Teyvat `N2` reference uses `~700 MB` RAM because `cv2.integral2(..., CV_64F)` allocates two float64 arrays per pyramid level.
- **Stale `.pyc` files in `scripts/__pycache__/`:** leftover bytecode from removed `import_hoyolab_map.py` and `map_markers.py` can be ignored/cleaned (already gitignored).

## 4. Prioritized Improvement Suggestions

| Priority | Category | Proposal | Expected Impact |
|---|---|---|---|
| **P1** | Correctness | Add **player-arrow detection on the `M` map** (separate from viewport center) so panning the `M` map doesn't move the player pin. | Eliminates misleading jumps on HoYoLAB when browsing the `M` map. |
| **P1** | Maintenance | Recreate `scripts/sync_maps_ref.py` using the HoYoLAB `/map/list` API to refresh `data/ref/maps.ref.json` and trigger version-aware cache invalidation cleanly after each patch. | Keeps map regions, anchors, and `map_version` maintainable across patches. |
| **P1** | Reliability | Build a **real-frame regression fixture set** in `.tmp/` (or small anonymized crops) covering Mondstadt/Inazuma city zoom, Dragonspine/Frost Moon snow, Chasm dark UI, and open waypoint drawer. | Prevents threshold regressions when tuning CV constants. |
| **P2** | UX | **Auto map-layer detection** when stuck `searching` ≥ 5 s (try secondary maps in priority order or prompt a layer switch toast in the HUD). | Seamless underground/sub-map transitions. |
| **P2** | Performance | Replace float64 integral images with **float32 or precomputed uint8 low-variance masks** (cached in `.npz`). | Cuts RAM from ~700 MB to ~150–250 MB and speeds up startup. |
| **P2** | Performance | Replace `220 ms` HTTP polling in `background.js` / `page_hook.js` with **Server-Sent Events (`GET /api/live-stream`)** pushing only on `seq` changes. | Lower idle CPU, lower latency, zero redundant JSON polling. |
| **P2** | CV Accuracy | Add **global city-zoom BGR relock** as a fallback tier when open-world CLAHE global search misses. | Fixes cold-start tracking inside cities without opening `M` first. |
| **P3** | Flexibility | Add **configurable port** via `chrome.storage.sync` + `host_permissions: ["http://127.0.0.1/*", "http://localhost/*"]` and options UI. | Avoids conflicts with other local tools on port `8765`. |
| **P3** | Flexibility | Calibrate **1080p / 1440p / ultrawide** minimap crops using `--snapshot` fixtures and store per-resolution profiles. | Supports setups beyond `2560×1600`. |
| **P3** | Feature | Add **trail persistence & JSON/GPX export** in the HUD/popup (toggle save, clear, download). | Enables farming route recording and replay. |
| **P3** | Feature | Design schema + producer for **`map-markers.source.json`** (or retire `scripts/map_overlay.py` if superseded by the Chrome bridge). | Removes dead/orphan data paths. |
