# Teyvat Archive — Live Map Sync Extension (`v1.1.0.0`)

Chrome MV3 extension that overlays passive minimap and `M`-map tracking (player arrow, crosshair, trail, and auto-follow) directly onto HoYoLAB's Teyvat Interactive Map.

## Install / Reload

1. Open `chrome://extensions` and enable **Developer mode**.
2. First install: click **Load unpacked** and select `tools/hoyolab_live_bridge/`.
3. After edits: click the **Reload** icon on the extension card, then refresh the HoYoLAB map tab.

## Architecture

- `background.js` — MV3 service worker talking to `http://127.0.0.1:8765` and updating the action badge (`ON` / `M` / `OFF`).
- `bridge.js` — `ISOLATED` world relay between `window.postMessage` (origin-scoped) and `chrome.runtime.sendMessage`.
- `page_hook.js` — `MAIN` world Leaflet hook rendering the player arrow, `M`-map viewport crosshair, dashed trail, floating HUD, Shift+Click coordinate copy, and `localStorage` prefs (`teyvatLiveSync.prefs`).
- `popup.html` / `popup.css` / `popup.js` — Live status telemetry, **Relock Now**, manifest-driven version badge, and offline startup instructions.

## Developer Notes

- Validate JS syntax before reloading:
  ```pwsh
  node --check tools/hoyolab_live_bridge/background.js
  node --check tools/hoyolab_live_bridge/bridge.js
  node --check tools/hoyolab_live_bridge/page_hook.js
  node --check tools/hoyolab_live_bridge/popup.js
  ```
- Bump both `version` and `version_name` in `manifest.json` together, and update the version assertion in `scripts/test_scanner.py` (`TestMapSystemAndOverlay.test_chrome_mv3_bridge_files_and_manifest`).
- Full documentation, HTTP API, tuning constants, and troubleshooting: [guides/live-map-sync.md](../../guides/live-map-sync.md).
