#!/usr/bin/env python3
"""Live Map Sync — thin CLI entrypoint over the modular `scripts/live_map` package.

Serves the local HTTP API on http://127.0.0.1:<port>/ alongside:
  - GET  /api/live-pos    Current tracked player (x, y, heading, map_id, anchor, status)
  - GET  /api/live-health Service uptime, FPS, tick_ms, game window state, and log paths
  - GET  /api/live-logs   Recent warning, error, and state-transition log entries
  - POST /api/live-config Switch active map layer (async) or trigger immediate global relock

Safety: 100% passive screen capture via mss.MSS().
Never reads game memory, never injects code, and never sends synthetic inputs.
"""

from __future__ import annotations

import argparse
from datetime import datetime
import json
import logging
from pathlib import Path
import sys
from typing import Any
import urllib.error
import urllib.request

REPO_ROOT = Path(__file__).resolve().parent.parent
SCRIPTS_DIR = Path(__file__).resolve().parent
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

from live_map.controller import LiveStateController  # noqa: E402
from live_map.http_api import LiveMapHTTPServer, make_handler  # noqa: E402
from live_map.layers import build_or_load_layered_reference  # noqa: E402
from live_map.logging_setup import LOG_DIR, daily_log_path, normal_log_path  # noqa: E402
from live_map.logging_setup import setup_logging  # noqa: E402
from live_map.minimap import MinimapTracker  # noqa: E402
from live_map.reference import build_or_load_cv_reference, load_maps_metadata  # noqa: E402
from live_map.reference import map_by_slug_or_id  # noqa: E402
from live_map.selftest import run_tracker_self_test  # noqa: E402

# Backward-compatible export for callers invoking live_map_server.run_self_test().
run_self_test = run_tracker_self_test

__all__ = [
    "LOG_DIR",
    "LiveMapHTTPServer",
    "LiveStateController",
    "MinimapTracker",
    "daily_log_path",
    "make_handler",
    "normal_log_path",
    "run_self_test",
    "setup_logging",
]

logger = logging.getLogger("live_map_sync")
_LOOPBACK_BINDS = frozenset({"127.0.0.1", "localhost", "::1"})
_PORT_IN_USE_ERRNOS = frozenset({98, 10048})


def _check_status(host: str, port: int) -> int:
    """Query a running Live Map Sync server and print compact JSON status + warnings."""
    target_host = "127.0.0.1" if host in ("", "0.0.0.0", "::") else host
    base = f"http://{target_host}:{port}"
    try:
        with urllib.request.urlopen(f"{base}/api/live-health", timeout=3.0) as resp:
            health = json.loads(resp.read().decode("utf-8"))
        with urllib.request.urlopen(
            f"{base}/api/live-logs?level=WARNING&limit=10", timeout=3.0
        ) as resp:
            logs = json.loads(resp.read().decode("utf-8"))
    except (urllib.error.URLError, TimeoutError, OSError, json.JSONDecodeError) as exc:
        print(
            json.dumps({"reachable": False, "url": base, "error": str(exc)}),
            file=sys.stderr,
        )
        return 1

    print(
        json.dumps(
            {
                "reachable": True,
                "url": base,
                "health": health,
                "warnings": logs.get("entries", []),
            },
            indent=2,
        )
    )
    return 0


def _capture_snapshot(out_dir_str: str) -> int:
    """Passively capture one full game frame and minimap crop PNG for debugging/calibration."""
    import cv2
    import mss
    import numpy as np

    from live_map.window import GameWindowLocator

    locator = GameWindowLocator()
    info = locator.locate()
    if not (info.get("running") and info.get("window_visible") and not info.get("minimized")):
        print(
            json.dumps({"ok": False, "error": "Game window not visible", "info": info}),
            file=sys.stderr,
        )
        return 1

    pos = info.get("window_position") or {"left": 0, "top": 0}
    win_w = int(info.get("width") or 0)
    win_h = int(info.get("height") or 0)
    if win_w <= 0 or win_h <= 0:
        print(
            json.dumps({"ok": False, "error": f"Invalid window size {win_w}x{win_h}"}),
            file=sys.stderr,
        )
        return 1

    out_dir = Path(out_dir_str)
    out_dir.mkdir(parents=True, exist_ok=True)
    ts = datetime.now().strftime("%Y%m%d_%H%M%S")
    full_path = out_dir / f"{ts}_full.png"
    crop_path = out_dir / f"{ts}_crop.png"

    with mss.MSS() as sct:
        shot = sct.grab({
            "left": int(pos["left"]),
            "top": int(pos["top"]),
            "width": win_w,
            "height": win_h,
        })
        full_bgr = cv2.cvtColor(np.asarray(shot), cv2.COLOR_BGRA2BGR)

    crop = MinimapTracker.extract_minimap_crop(full_bgr, win_h)
    cv2.imwrite(str(full_path), full_bgr)
    cv2.imwrite(str(crop_path), crop)
    print(
        json.dumps(
            {
                "ok": True,
                "resolution": f"{win_w}x{win_h}",
                "full_path": str(full_path),
                "crop_path": str(crop_path),
            }
        )
    )
    return 0


class _ControllerProxy:
    """Forwards HTTP handler calls to the controller attached right after socket bind."""

    def __init__(self) -> None:
        self.target: LiveStateController | None = None

    def get_snapshot(self) -> dict[str, Any]:
        assert self.target is not None
        return self.target.get_snapshot()

    def configure(self, body: dict[str, Any]) -> dict[str, Any]:
        assert self.target is not None
        return self.target.configure(body)

    def health(self) -> dict[str, Any]:
        assert self.target is not None
        return self.target.health()


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Live Map Sync — passive minimap + M-map tracker server."
    )
    parser.add_argument("--bind", default="127.0.0.1", help="Bind host (default: 127.0.0.1).")
    parser.add_argument("--port", type=int, default=8765, help="HTTP port (default: 8765).")
    parser.add_argument("--map", default="teyvat", help="Initial map slug or ID (default: teyvat).")
    parser.add_argument(
        "--log-dir",
        default=None,
        help="Override log directory (default: logs/live_map_sync/).",
    )
    parser.add_argument(
        "--rebuild-cache",
        action="store_true",
        help="Force rebuild the CV reference cache for --map and exit.",
    )
    parser.add_argument(
        "--status",
        action="store_true",
        help="Query /api/live-health and recent warnings from a running server and exit.",
    )
    parser.add_argument(
        "--snapshot",
        nargs="?",
        const=str(REPO_ROOT / ".tmp" / "live_map_snapshots"),
        default=None,
        metavar="DIR",
        help="Passively save full frame + minimap crop PNGs to DIR and exit.",
    )
    parser.add_argument(
        "--self-test",
        action="store_true",
        help="Run offline synthetic minimap tracker test.",
    )
    parser.add_argument(
        "--test-crop",
        default=None,
        help="Test tracking against a saved top-left screenshot crop.",
    )
    parser.add_argument(
        "--debug",
        action="store_true",
        help="Enable verbose per-tick debug logging to console and live_map_sync.log.",
    )
    args = parser.parse_args()

    if args.self_test:
        return run_self_test()

    if args.status:
        return _check_status(args.bind, args.port)

    if args.snapshot is not None:
        return _capture_snapshot(args.snapshot)

    log_dir = Path(args.log_dir) if args.log_dir else None
    if args.rebuild_cache:
        setup_logging(debug=args.debug, log_dir=log_dir)
        maps_doc = load_maps_metadata()
        cfg = map_by_slug_or_id(maps_doc, args.map)
        ref = build_or_load_cv_reference(cfg, force_rebuild=True)
        layered_ref = build_or_load_layered_reference(cfg, force_rebuild=True)
        print(
            json.dumps(
                {
                    "ok": True,
                    "map_slug": ref.slug,
                    "size": [ref.width, ref.height],
                    "scale": ref.scale,
                    "layered_floors": len(layered_ref.floors) if layered_ref else 0,
                }
            )
        )
        return 0

    if args.test_crop:
        import cv2

        maps_doc = load_maps_metadata()
        cfg = map_by_slug_or_id(maps_doc, args.map)
        tracker = MinimapTracker(cfg)
        img = cv2.imread(args.test_crop, cv2.IMREAD_COLOR)
        if img is None:
            print(f"ERROR: Could not read image {args.test_crop}", file=sys.stderr)
            return 1
        win_h = img.shape[0] if img.shape[0] > 480 else 1600
        crop = (
            img
            if (img.shape[0] <= 240 and img.shape[1] <= 240)
            else MinimapTracker.extract_minimap_crop(img, win_h)
        )
        res = tracker.track_crop(crop, require_arrow=True)
        print(json.dumps(res, indent=2))
        return 0 if res.get("locked") else 1

    setup_logging(debug=args.debug, log_dir=log_dir)
    if args.bind.strip().lower() not in _LOOPBACK_BINDS:
        logger.warning(
            "Binding to non-loopback address '%s' exposes local tracking API on the network.",
            args.bind,
        )

    # Bind socket before loading the ~700 MB map reference or starting the capture thread.
    proxy = _ControllerProxy()
    try:
        server = LiveMapHTTPServer((args.bind, args.port), make_handler(proxy, bind_host=args.bind))
    except OSError as exc:
        if exc.errno in _PORT_IN_USE_ERRNOS or getattr(exc, "winerror", None) == 10048:
            print(
                f"Port {args.port} already in use — is Live Map Sync already running? "
                f"Try --status --port {args.port}",
                file=sys.stderr,
            )
            return 2
        raise

    controller = LiveStateController(initial_map=args.map)
    proxy.target = controller
    controller.start()

    active_log = log_dir or LOG_DIR
    logger.info(
        "Live Map Sync server listening on http://%s:%d/ (map=%s, debug=%s, log=%s, errors=%s)",
        args.bind,
        args.port,
        args.map,
        args.debug,
        normal_log_path(active_log),
        daily_log_path(active_log),
    )
    print(f"Live Map Sync server listening on http://{args.bind}:{args.port}/")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        controller.stop()
        server.server_close()
        logger.info("Live Map Sync server stopped")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
