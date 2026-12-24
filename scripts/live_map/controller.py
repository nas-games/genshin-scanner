"""Lock-free passive screen-capture controller with async map switching and health metrics."""

from __future__ import annotations

from datetime import datetime, timezone
import logging
import threading
import time
from typing import Any

from . import __version__
from .logging_setup import daily_log_path, get_log_dir, normal_log_path
from .minimap import BASE_HEIGHT, MinimapTracker
from .reference import CVReference, ReferenceCache, load_maps_metadata, map_by_slug_or_id
from .window import GameWindowLocator

logger = logging.getLogger("live_map_sync")


class LiveStateController:
    """Runs passive screen capture without holding locks across CV or tile downloads."""

    def __init__(
        self,
        initial_map: str,
        locator: GameWindowLocator | None = None,
        ref_cache: ReferenceCache | None = None,
    ) -> None:
        self.maps_doc = load_maps_metadata()
        self.ref_cache = ref_cache if ref_cache is not None else ReferenceCache(maxsize=3)
        self.locator = locator if locator is not None else GameWindowLocator()
        initial_cfg = map_by_slug_or_id(self.maps_doc, initial_map)
        initial_ref = self.ref_cache.get(initial_cfg)
        self.tracker = MinimapTracker(initial_cfg, ref=initial_ref)

        self._state_lock = threading.Lock()
        self._cmd_lock = threading.Lock()
        self._pending_relock = False
        self._pending_map: tuple[dict[str, Any], CVReference] | None = None
        self._map_loading: str | None = None
        self._map_load_gen = 0
        self._active_map_id = int(initial_cfg["id"])
        self._active_map_slug = str(initial_cfg["slug"])
        self._snapshot: dict[str, Any] = dict(self.tracker.last_state)
        self._seq = 0
        self._fps = 0.0
        self._tick_ms = 0.0
        self._started_at = time.monotonic()
        self._last_error: str | None = None
        self._last_game_info: dict[str, Any] = {"running": False}

        self.running = True
        self._thread: threading.Thread | None = None

    @property
    def fps(self) -> float:
        with self._state_lock:
            return self._fps

    @fps.setter
    def fps(self, value: float) -> None:
        with self._state_lock:
            self._fps = float(value)

    def start(self) -> None:
        self._thread = threading.Thread(target=self._loop, daemon=True, name="live-map-capture")
        self._thread.start()

    def stop(self) -> None:
        self.running = False
        thread = self._thread
        if thread is not None and thread is not threading.current_thread():
            thread.join(timeout=2.0)

    def get_snapshot(self) -> dict[str, Any]:
        with self._state_lock:
            snap = dict(self._snapshot)
            snap["fps"] = round(self._fps, 1)
            snap["tick_ms"] = round(self._tick_ms, 1)
            snap["seq"] = self._seq
            if self._map_loading is not None:
                snap["map_loading"] = self._map_loading
            return snap

    def health(self) -> dict[str, Any]:
        log_dir = get_log_dir()
        with self._state_lock:
            game_info = dict(self._last_game_info)
            width = int(game_info.get("width") or 0)
            height = int(game_info.get("height") or 0)
            found = bool(
                game_info.get("running")
                and game_info.get("window_visible")
                and not game_info.get("minimized")
            )
            return {
                "service": "teyvat-live-map-sync",
                "version": __version__,
                "uptime_s": round(time.monotonic() - self._started_at, 1),
                "fps": round(self._fps, 1),
                "tick_ms": round(self._tick_ms, 1),
                "map_slug": self._active_map_slug,
                "map_loading": self._map_loading,
                "game": {
                    "found": found,
                    "width": width,
                    "height": height,
                    "supported": width == 2560 and height == 1600,
                },
                "last_error": self._last_error,
                "log_file": str(normal_log_path(log_dir)),
                "error_log_file": str(daily_log_path(log_dir, suffix=".errors.log")),
            }

    def _start_map_load(self, cfg: dict[str, Any]) -> None:
        slug = str(cfg["slug"])
        with self._state_lock:
            self._map_loading = slug
            self._map_load_gen += 1
            gen = self._map_load_gen

        def _worker() -> None:
            try:
                ref = self.ref_cache.get(cfg)
            except Exception as exc:
                logger.exception("Async map load failed for '%s': %s", slug, exc)
                with self._state_lock:
                    if self._map_load_gen == gen:
                        self._map_loading = None
                        self._last_error = f"map_load:{slug}: {exc}"
                return
            with self._cmd_lock:
                with self._state_lock:
                    if self._map_load_gen != gen:
                        return
                self._pending_map = (cfg, ref)

        threading.Thread(
            target=_worker, daemon=True, name=f"live-map-load-{slug}"
        ).start()

    def configure(self, body: dict[str, Any]) -> dict[str, Any]:
        map_token = body.get("map_slug") or body.get("map_id")
        relock = bool(body.get("relock", False))
        if map_token is not None:
            cfg = map_by_slug_or_id(self.maps_doc, str(map_token))
            with self._state_lock:
                same_map = int(cfg["id"]) == self._active_map_id
            if same_map:
                with self._cmd_lock:
                    self._pending_relock = True
            else:
                self._start_map_load(cfg)
        elif relock:
            with self._cmd_lock:
                self._pending_relock = True
        return self.get_snapshot()

    def _apply_pending_commands(self) -> None:
        with self._cmd_lock:
            pending_map = self._pending_map
            self._pending_map = None
            pending_relock = self._pending_relock
            self._pending_relock = False

        if pending_map is not None:
            cfg, ref = pending_map
            self.tracker.set_map(cfg, ref=ref)
            with self._state_lock:
                self._active_map_id = int(cfg["id"])
                self._active_map_slug = str(cfg["slug"])
                self._map_loading = None
                self._last_error = None
        elif pending_relock:
            self.tracker.force_relock()

    def _publish(self, state: dict[str, Any], game_info: dict[str, Any] | None = None) -> None:
        with self._state_lock:
            self._seq += 1
            self._snapshot = dict(state)
            if game_info is not None:
                self._last_game_info = dict(game_info)

    def _loop(self) -> None:
        import cv2
        import mss
        import numpy as np

        last_tick = time.monotonic()
        last_err_msg = ""
        last_err_at = 0.0
        with mss.MSS() as sct:
            while self.running:
                t0 = time.monotonic()
                try:
                    self._apply_pending_commands()
                    info = self.locator.locate()
                    if info.get("running") and info.get("window_visible") and not info.get("minimized"):
                        pos = info.get("window_position") or {"left": 0, "top": 0}
                        win_h = int(info.get("height") or 1600)
                        grab_sz = max(240, int(round(440.0 * (win_h / BASE_HEIGHT))))
                        shot = sct.grab({
                            "left": int(pos["left"]),
                            "top": int(pos["top"]),
                            "width": grab_sz,
                            "height": grab_sz,
                        })
                        bgr = cv2.cvtColor(np.asarray(shot), cv2.COLOR_BGRA2BGR)
                        crop = MinimapTracker.extract_minimap_crop(bgr, win_h)
                        res = self.tracker.track_crop(
                            crop, require_arrow=True, update_paused_state=False
                        )
                        reason = res.get("reason")
                        no_arrow = reason == "no_minimap_arrow"
                        try_mmap = no_arrow and self.tracker.can_attempt_m_map()
                        if reason == "loading_screen" or (
                            no_arrow
                            and not try_mmap
                            and self.tracker.last_state.get("mode") != "m_map"
                        ):
                            self.tracker.last_state = res
                        if not try_mmap:
                            self.tracker._log_state_transition(self.tracker.last_state)
                        else:
                            win_w = int(info.get("width") or 2560)
                            full_shot = sct.grab({
                                "left": int(pos["left"]),
                                "top": int(pos["top"]),
                                "width": win_w,
                                "height": win_h,
                            })
                            full_bgra = np.asarray(full_shot)
                            if win_w > 960:
                                scale_f = 960.0 / float(win_w)
                                small_bgra = cv2.resize(
                                    full_bgra,
                                    (960, int(round(win_h * scale_f))),
                                    interpolation=cv2.INTER_AREA,
                                )
                            else:
                                small_bgra = full_bgra
                            small_bgr = cv2.cvtColor(small_bgra, cv2.COLOR_BGRA2BGR)
                            self.tracker.track_full_map_frame(small_bgr)
                            self.tracker._log_state_transition(self.tracker.last_state)
                    else:
                        self.tracker.last_state = {
                            **self.tracker.last_state,
                            "available": True,
                            "locked": False,
                            "status": "game_hidden",
                            "updated_at": datetime.now(timezone.utc).isoformat(),
                        }
                        self.tracker._log_state_transition(self.tracker.last_state)
                    self._publish(self.tracker.last_state, game_info=info)
                except Exception as exc:
                    err_msg = str(exc)
                    now_e = time.monotonic()
                    if err_msg != last_err_msg or (now_e - last_err_at) >= 10.0:
                        last_err_msg = err_msg
                        last_err_at = now_e
                        logger.exception("Capture loop error: %s", exc)
                    self.tracker.last_state = {
                        **self.tracker.last_state,
                        "available": True,
                        "locked": False,
                        "status": "error",
                        "reason": err_msg,
                        "updated_at": datetime.now(timezone.utc).isoformat(),
                    }
                    with self._state_lock:
                        self._last_error = err_msg
                    self._publish(self.tracker.last_state)

                work_ms = (time.monotonic() - t0) * 1000.0
                dt = max(1e-3, t0 - last_tick)
                last_tick = t0
                inst_fps = 1.0 / dt
                with self._state_lock:
                    self._fps = 0.7 * self._fps + 0.3 * inst_fps if self._fps > 0 else inst_fps
                    self._tick_ms = (
                        0.7 * self._tick_ms + 0.3 * work_ms if self._tick_ms > 0 else work_ms
                    )
                elapsed = time.monotonic() - t0
                time.sleep(max(0.05, 0.20 - elapsed))
