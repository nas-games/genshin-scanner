"""Locked North-up circular minimap and M-map fallback tracker."""

from __future__ import annotations

from datetime import datetime, timezone
import logging
import math
import time
from typing import Any

from .aligner import MapAligner
from .reference import CVReference, build_or_load_cv_reference
from .reference import find_nearest_anchor, window_variance

logger = logging.getLogger("live_map_sync")

# Calibrated from live 2560x1600 Borderless Genshin Impact (Locked North-Up minimap)
BASE_HEIGHT = 1600.0
MINIMAP_CX_BASE = 222.0
MINIMAP_CY_BASE = 165.0
MINIMAP_R_OUT_BASE = 110.0
MINIMAP_SPAN_N2 = 66.0  # 220px crop at 2560x1600 == 66px on teyvat_N2 (ref.scale = 0.25)
MINIMAP_SQUARE_RATIO = 0.69


class MinimapTracker:
    """Tracks the player's (x, y) and heading from the locked North-up circular minimap."""

    LOCAL_THRESHOLD = 0.36
    LOCAL_THRESHOLD_AFTER_M = 0.42
    M_HINT_THRESHOLD = 0.37
    M_HINT_TTL_S = 180.0
    GLOBAL_THRESHOLD = 0.46
    GLOBAL_THRESHOLD_WITH_M_HINT = 0.58
    LOCAL_MISS_LIMIT = 2
    GLOBAL_RELOCK_COOLDOWN_S = 1.0
    M_MAP_SEARCH_COOLDOWN_S = 0.45
    M_MAP_BACKOFF_MAX_S = 3.0
    M_MAP_GLOBAL_THRESHOLD = 0.43
    M_MAP_GLOBAL_CONFIRM_SCORE = 0.55
    M_MAP_LOCAL_THRESHOLD = 0.38
    MINIMAP_SCALE_MULTS = (1.0, 0.88, 1.12)
    CITY_SCALE_MULTS = (0.35, 0.42, 0.30, 0.50)
    CITY_LOCAL_THRESHOLD = 0.60
    CITY_LOCAL_THRESHOLD_AFTER_M = 0.66
    CITY_M_HINT_THRESHOLD = 0.65

    def __init__(self, map_cfg: dict[str, Any], ref: CVReference | None = None) -> None:
        self.map_cfg = map_cfg
        self.ref = ref if ref is not None else build_or_load_cv_reference(map_cfg)
        self.map_aligner = MapAligner(self.ref)
        self._build_half_ref()
        self.last_ref_xy: tuple[float, float] | None = None
        self.last_sq_span: int = self._sq_span()
        self.last_match_mode: str = "clahe"
        self.heading_sin: float | None = None
        self.heading_cos: float | None = None
        self.local_misses = 0
        self.last_global_attempt = 0.0
        self.last_m_map_attempt = 0.0
        self._m_map_fail_streak = 0
        self.m_hint_xy: tuple[float, float] | None = None
        self.m_hint_box: tuple[float, float, float, float] | None = None
        self.m_hint_time: float = 0.0
        self.m_hint_pending: bool = False
        self.paused_since: float | None = None
        self._last_log_sig: tuple[str, str, str, str] | None = None
        self._searching_since: float | None = None
        self._warned_searching: bool = False
        self._last_best_diag: dict[str, Any] = {}
        self.last_state: dict[str, Any] = {
            "available": True,
            "locked": False,
            "mode": "paused",
            "status": "initializing",
            "map_id": int(map_cfg["id"]),
            "map_slug": str(map_cfg["slug"]),
            "x": None,
            "y": None,
            "heading": None,
            "score": 0.0,
            "anchor": "",
            "updated_at": None,
        }

    def _build_half_ref(self) -> None:
        import cv2

        hw = max(32, self.ref.width // 2)
        hh = max(32, self.ref.height // 2)
        self.ref_half = cv2.resize(self.ref.ref_clahe, (hw, hh), interpolation=cv2.INTER_AREA)
        self.ref_half_s1, self.ref_half_s2 = cv2.integral2(
            self.ref_half, sdepth=cv2.CV_64F, sqdepth=cv2.CV_64F
        )

    def _sq_span(self) -> int:
        span_ref = MINIMAP_SPAN_N2 * (self.ref.scale / 0.25)
        return max(20, int(round(span_ref * MINIMAP_SQUARE_RATIO)))

    def set_map(self, map_cfg: dict[str, Any], ref: CVReference | None = None) -> None:
        if int(map_cfg["id"]) == int(self.map_cfg["id"]):
            self.force_relock()
            return
        old_slug = str(self.map_cfg.get("slug", ""))
        self.map_cfg = map_cfg
        self.ref = ref if ref is not None else build_or_load_cv_reference(map_cfg)
        self.map_aligner.set_reference(self.ref)
        self._build_half_ref()
        logger.info(
            "Switched active map: %s -> %s (id=%s)",
            old_slug,
            map_cfg.get("slug"),
            map_cfg.get("id"),
        )
        self.force_relock()

    def force_relock(self) -> None:
        logger.info("Forced relock on map '%s'", self.map_cfg.get("slug"))
        self.last_ref_xy = None
        self.last_sq_span = self._sq_span()
        self.last_match_mode = "clahe"
        self.heading_sin = None
        self.heading_cos = None
        self.m_hint_xy = None
        self.m_hint_box = None
        self.m_hint_time = 0.0
        self.m_hint_pending = False
        self.paused_since = None
        self.local_misses = 0
        self.last_global_attempt = 0.0
        self.last_m_map_attempt = 0.0
        self._m_map_fail_streak = 0
        self.map_aligner.last_box = None
        self.map_aligner.smoothed_M = None

    def _m_map_cooldown(self) -> float:
        return min(
            self.M_MAP_BACKOFF_MAX_S,
            self.M_MAP_SEARCH_COOLDOWN_S * (2 ** self._m_map_fail_streak),
        )

    def can_attempt_m_map(self) -> bool:
        if self.map_aligner.last_box is not None:
            return True
        return (time.monotonic() - self.last_m_map_attempt) >= self._m_map_cooldown()

    @staticmethod
    def extract_minimap_crop(frame_bgr: Any, win_h: int) -> Any:
        """Crop the 2*R_out square centered on the circular minimap (scaled to `win_h`)."""
        s = float(win_h) / BASE_HEIGHT
        cx = int(round(MINIMAP_CX_BASE * s))
        cy = int(round(MINIMAP_CY_BASE * s))
        r_out = int(round(MINIMAP_R_OUT_BASE * s))
        fh, fw = frame_bgr.shape[:2]
        x0 = max(0, cx - r_out)
        y0 = max(0, cy - r_out)
        x1 = min(fw, cx + r_out)
        y1 = min(fh, cy + r_out)
        return frame_bgr[y0:y1, x0:x1]

    @staticmethod
    def detect_player_arrow(crop_bgr: Any) -> tuple[bool, int, float | None]:
        """Detect the center cyan player arrow and return (present, pixel_count, heading_deg)."""
        import cv2
        import numpy as np

        ch, cw = crop_bgr.shape[:2]
        if ch < 40 or cw < 40:
            return False, 0, None
        inner_r = max(14, int(round(min(ch, cw) * (28.0 / 220.0))))
        cy, cx = ch // 2, cw // 2
        patch = crop_bgr[
            max(0, cy - inner_r) : min(ch, cy + inner_r),
            max(0, cx - inner_r) : min(cw, cx + inner_r),
        ]
        hsv = cv2.cvtColor(patch, cv2.COLOR_BGR2HSV)
        arrow_m = (
            (hsv[:, :, 0] >= 84)
            & (hsv[:, :, 0] <= 110)
            & (hsv[:, :, 1] > 135)
            & (hsv[:, :, 2] > 165)
        )
        ys, xs = np.where(arrow_m)
        count = int(len(xs))
        if not (70 <= count <= 2000):
            return False, count, None
        mx, my = float(xs.mean()), float(ys.mean())
        dists = (xs - mx) ** 2 + (ys - my) ** 2
        tip_i = int(np.argmax(dists))
        ang_deg = math.degrees(math.atan2(float(ys[tip_i]) - my, float(xs[tip_i]) - mx))
        heading = (ang_deg + 90.0) % 360.0
        return True, count, heading

    def _prepare_minimap_bgr(self, crop_bgr: Any) -> Any:
        """Mask center arrow and pure-white icons, and extract the inner terrain BGR square."""
        import cv2
        import numpy as np

        ch, cw = crop_bgr.shape[:2]
        if ch < 48 or cw < 48:
            return None
        cy, cx = ch // 2, cw // 2
        # Minimal snow-safe mask: preserve cyan/white terrain in Snezhnaya, Dragonspine, Frost Moon
        yy, xx = np.ogrid[:ch, :cw]
        r_in = max(10, int(round(min(ch, cw) * (24.0 / 220.0))))
        center_mask = (xx - cx) ** 2 + (yy - cy) ** 2 <= r_in ** 2
        hsv = cv2.cvtColor(crop_bgr, cv2.COLOR_BGR2HSV)
        pure_white = (hsv[:, :, 1] < 25) & (hsv[:, :, 2] > 240)
        ui_mask = center_mask | pure_white
        ui_u8 = cv2.dilate(ui_mask.astype(np.uint8) * 255, np.ones((3, 3), np.uint8), iterations=1)
        if float((ui_u8 > 0).mean()) < 0.35:
            clean = cv2.inpaint(crop_bgr, ui_u8, 4, cv2.INPAINT_TELEA)
        else:
            clean = crop_bgr

        r_out = min(ch, cw) * 0.5
        sq_r = max(16, int(round(r_out * MINIMAP_SQUARE_RATIO)))
        sq = clean[max(0, cy - sq_r) : min(ch, cy + sq_r), max(0, cx - sq_r) : min(cw, cx + sq_r)]
        if sq.shape[0] < 16 or sq.shape[1] < 16:
            return None
        if float(cv2.cvtColor(sq, cv2.COLOR_BGR2GRAY).std()) < 8.0:
            return None
        return sq

    def _prepare_minimap_gray(self, crop_bgr: Any) -> Any:
        """Mask center arrow and pure-white icons, extract inner square, and return grayscale."""
        import cv2

        sq = self._prepare_minimap_bgr(crop_bgr)
        if sq is None:
            return None
        return cv2.cvtColor(sq, cv2.COLOR_BGR2GRAY)

    def _make_tmpl(self, gray: Any, span: int) -> Any:
        import cv2

        tmpl_g = cv2.resize(gray, (span, span), interpolation=cv2.INTER_AREA)
        return self.ref.clahe.apply(tmpl_g)

    def preprocess_minimap_square(self, crop_bgr: Any) -> Any:
        """Mask center arrow and pure-white icons, extract inner square, and apply CLAHE."""
        gray = self._prepare_minimap_gray(crop_bgr)
        if gray is None:
            return None
        return self._make_tmpl(gray, self._sq_span())

    def _open_world_spans(self) -> list[int]:
        base = self._sq_span()
        raw: list[int] = []
        if self.last_match_mode == "clahe":
            raw.append(self.last_sq_span)
        raw.extend(int(round(base * m)) for m in self.MINIMAP_SCALE_MULTS)
        spans: list[int] = []
        for sp in raw:
            sp_c = max(18, sp)
            if sp_c not in spans:
                spans.append(sp_c)
        return spans

    def _city_spans(self) -> list[int]:
        base = self._sq_span()
        raw: list[int] = []
        if self.last_match_mode == "bgr":
            raw.append(self.last_sq_span)
        raw.extend(int(round(base * m)) for m in self.CITY_SCALE_MULTS)
        spans: list[int] = []
        for sp in raw:
            sp_c = max(12, sp)
            if sp_c not in spans:
                spans.append(sp_c)
        return spans

    def _candidate_spans(self) -> list[int]:
        return self._open_world_spans()

    def _match_roi_bgr_multiscale(
        self,
        sq_bgr: Any,
        rx0: int,
        ry0: int,
        rx1: int,
        ry1: int,
        spans: list[int],
        early_accept: float = 0.72,
    ) -> tuple[float, tuple[float, float] | None, int]:
        import cv2
        import numpy as np

        roi = self.ref.image_bgr[ry0:ry1, rx0:rx1]
        rh, rw = roi.shape[:2]
        best_v = -1.0
        best_xy: tuple[float, float] | None = None
        best_sp = spans[0] if spans else self._sq_span()
        for sp in spans:
            if sp >= rw - 1 or sp >= rh - 1:
                continue
            tmpl = cv2.resize(sq_bgr, (sp, sp), interpolation=cv2.INTER_AREA)
            res = cv2.matchTemplate(roi, tmpl, cv2.TM_CCOEFF_NORMED)
            var_r = window_variance(
                self.ref.ref_clahe_s1, self.ref.ref_clahe_s2, ry0, rx0, rh, rw, sp, sp
            )
            res[var_r < 64.0] = -1.0
            _, mv, _, ml = cv2.minMaxLoc(res)
            if np.isfinite(mv) and float(mv) > best_v:
                best_v = float(mv)
                best_xy = (float(rx0 + ml[0]) + sp * 0.5, float(ry0 + ml[1]) + sp * 0.5)
                best_sp = sp
                if best_v >= early_accept:
                    return best_v, best_xy, best_sp
        return best_v, best_xy, best_sp

    def _match_m_hint(
        self,
        sq_bgr: Any,
        gray: Any,
        ow_spans: list[int],
        city_spans: list[int],
    ) -> tuple[float, tuple[float, float] | None, int, str]:
        bounds = self._m_hint_roi_bounds()
        if bounds is None:
            return -1.0, None, self._sq_span(), "clahe"
        # Step A: open-world CLAHE first (fast-path return on unambiguous high-confidence match)
        mv_ow, xy_ow, sp_ow = self._match_roi_multiscale(gray, *bounds, ow_spans, early_accept=0.44)
        if xy_ow is not None and mv_ow >= 0.72:
            return mv_ow, xy_ow, sp_ow, "clahe"
        # Step B: city-zoomed BGR (~0.30x-0.50x) where CLAHE distorts tiny 16x16 templates
        mv_c, xy_c, sp_c = self._match_roi_bgr_multiscale(
            sq_bgr, *bounds, city_spans, early_accept=0.72
        )
        if (
            xy_c is not None
            and mv_c >= self.CITY_M_HINT_THRESHOLD
            and (xy_ow is None or mv_c > mv_ow + 0.10)
        ):
            return mv_c, xy_c, sp_c, "bgr"
        if xy_ow is not None and mv_ow >= self.M_HINT_THRESHOLD:
            return mv_ow, xy_ow, sp_ow, "clahe"
        return -1.0, None, self._sq_span(), "clahe"

    def _match_roi_multiscale(
        self,
        gray: Any,
        rx0: int,
        ry0: int,
        rx1: int,
        ry1: int,
        spans: list[int],
        early_accept: float,
    ) -> tuple[float, tuple[float, float] | None, int]:
        import cv2
        import numpy as np

        roi = self.ref.ref_clahe[ry0:ry1, rx0:rx1]
        rh, rw = roi.shape[:2]
        best_v = -1.0
        best_xy: tuple[float, float] | None = None
        best_sp = spans[0] if spans else self._sq_span()
        for i, sp in enumerate(spans):
            if sp >= rw - 1 or sp >= rh - 1:
                continue
            tmpl = self._make_tmpl(gray, sp)
            res = cv2.matchTemplate(roi, tmpl, cv2.TM_CCOEFF_NORMED)
            var_r = window_variance(
                self.ref.ref_clahe_s1, self.ref.ref_clahe_s2, ry0, rx0, rh, rw, sp, sp
            )
            res[var_r < 64.0] = -1.0
            _, mv, _, ml = cv2.minMaxLoc(res)
            if np.isfinite(mv) and float(mv) > best_v:
                best_v = float(mv)
                best_xy = (float(rx0 + ml[0]) + sp * 0.5, float(ry0 + ml[1]) + sp * 0.5)
                best_sp = sp
                if i == 0 and best_v >= early_accept:
                    return best_v, best_xy, best_sp
        return best_v, best_xy, best_sp

    def _m_hint_roi_bounds(self) -> tuple[int, int, int, int] | None:
        if self.m_hint_xy is None:
            return None
        mx, my = self.m_hint_xy
        if self.m_hint_box is not None:
            bx, by, btw, bth = self.m_hint_box
        else:
            bx, by, btw, bth = mx - 220.0, my - 140.0, 440.0, 280.0
        x0 = min(bx - 120.0, mx - 260.0)
        x1 = max(bx + btw + 120.0, mx + 260.0)
        y0 = min(by - 120.0, my - 260.0)
        y1 = max(by + bth + 120.0, my + 260.0)
        # Cap half-extent around M-map center so fully zoomed-out M views stay fast
        x0 = max(x0, mx - 520.0)
        x1 = min(x1, mx + 520.0)
        y0 = max(y0, my - 520.0)
        y1 = min(y1, my + 520.0)
        ix0 = max(0, int(round(x0)))
        iy0 = max(0, int(round(y0)))
        ix1 = min(self.ref.width, int(round(x1)))
        iy1 = min(self.ref.height, int(round(y1)))
        if ix1 - ix0 < 40 or iy1 - iy0 < 40:
            return None
        return ix0, iy0, ix1, iy1

    def _match_global_coarse_to_fine(self, tmpl: Any) -> tuple[float, tuple[float, float] | None]:
        import cv2
        import numpy as np

        sp = tmpl.shape[0]
        hh, hw = self.ref_half.shape[:2]
        hsp = max(12, sp // 2)
        if hsp >= hw - 1 or hsp >= hh - 1:
            return -1.0, None
        htmpl = cv2.resize(tmpl, (hsp, hsp), interpolation=cv2.INTER_AREA)
        res_h = cv2.matchTemplate(self.ref_half, htmpl, cv2.TM_CCOEFF_NORMED)
        vh = window_variance(self.ref_half_s1, self.ref_half_s2, 0, 0, hh, hw, hsp, hsp)
        res_h[vh < 64.0] = -1.0
        work = res_h.copy()
        peaks: list[tuple[int, int]] = []
        for _ in range(6):
            _, mv, _, ml = cv2.minMaxLoc(work)
            if not np.isfinite(mv) or float(mv) < 0.25:
                break
            peaks.append((ml[0] * 2, ml[1] * 2))
            sx0 = max(0, ml[0] - 25)
            sy0 = max(0, ml[1] - 25)
            sx1 = min(work.shape[1], ml[0] + 26)
            sy1 = min(work.shape[0], ml[1] + 26)
            work[sy0:sy1, sx0:sx1] = -1.0
        best_v = -1.0
        best_xy: tuple[float, float] | None = None
        half = sp * 0.5
        for px, py in peaks:
            rx0 = max(0, px - 24)
            ry0 = max(0, py - 24)
            rx1 = min(self.ref.width, px + sp + 24)
            ry1 = min(self.ref.height, py + sp + 24)
            roi = self.ref.ref_clahe[ry0:ry1, rx0:rx1]
            rh, rw = roi.shape[:2]
            if sp >= rw - 1 or sp >= rh - 1:
                continue
            r = cv2.matchTemplate(roi, tmpl, cv2.TM_CCOEFF_NORMED)
            vr = window_variance(
                self.ref.ref_clahe_s1, self.ref.ref_clahe_s2, ry0, rx0, rh, rw, sp, sp
            )
            r[vr < 64.0] = -1.0
            _, mv, _, ml = cv2.minMaxLoc(r)
            if np.isfinite(mv) and float(mv) > best_v:
                best_v = float(mv)
                best_xy = (float(rx0 + ml[0]) + half, float(ry0 + ml[1]) + half)
        return best_v, best_xy

    def _update_heading(self, raw_deg: float | None) -> float | None:
        if raw_deg is None:
            if self.heading_sin is None or self.heading_cos is None:
                return None
            return round(math.degrees(math.atan2(self.heading_sin, self.heading_cos)) % 360.0, 1)
        rad = math.radians(raw_deg)
        s, c = math.sin(rad), math.cos(rad)
        if self.heading_sin is None or self.heading_cos is None:
            self.heading_sin, self.heading_cos = s, c
        else:
            alpha = 0.5
            self.heading_sin = alpha * s + (1.0 - alpha) * self.heading_sin
            self.heading_cos = alpha * c + (1.0 - alpha) * self.heading_cos
        return round(math.degrees(math.atan2(self.heading_sin, self.heading_cos)) % 360.0, 1)

    def _log_state_transition(self, state: dict[str, Any]) -> None:
        """Log meaningful tracking transitions (no 5 Hz spam) and warn if stuck searching."""
        mode = str(state.get("mode") or "")
        status = str(state.get("status") or "")
        reason = str(state.get("reason") or "")
        anchor = str(state.get("anchor") or "")
        locked = bool(state.get("locked"))

        if status == "searching":
            now = time.monotonic()
            if self._searching_since is None:
                self._searching_since = now
            elif not self._warned_searching and (now - self._searching_since) >= 5.0:
                self._warned_searching = True
                logger.warning(
                    "Stuck searching for >=5s on map '%s' (diag=%s, m_hint_pending=%s)",
                    self.map_cfg.get("slug"),
                    self._last_best_diag,
                    self.m_hint_pending,
                )
        elif locked or status in ("paused_ui", "game_hidden"):
            self._searching_since = None
            self._warned_searching = False

        # Collapse steady tracking_local updates under same (mode, anchor, match_mode)
        norm_status = f"local:{self.last_match_mode}" if status == "tracking_local" else status
        sig = (mode, norm_status, reason, anchor)
        if sig != self._last_log_sig:
            self._last_log_sig = sig
            if logger.isEnabledFor(logging.INFO):
                if locked:
                    logger.info(
                        "State -> %s (mode=%s, match=%s, sp=%s, anchor='%s', score=%s)",
                        status,
                        mode,
                        self.last_match_mode if mode == "minimap" else "map_aligner",
                        self.last_sq_span if mode == "minimap" else "-",
                        anchor,
                        state.get("score"),
                    )
                else:
                    logger.info(
                        "State -> %s (mode=%s, reason='%s', anchor='%s')",
                        status,
                        mode,
                        reason or "-",
                        anchor,
                    )
        elif logger.isEnabledFor(logging.DEBUG):
            logger.debug(
                "Tick: status=%s mode=%s score=%s xy=(%s,%s) diag=%s",
                status,
                mode,
                state.get("score"),
                state.get("x"),
                state.get("y"),
                self._last_best_diag,
            )

    def _build_locked_state(
        self, rx: float, ry: float, score: float, heading: float | None, mode: str
    ) -> dict[str, Any]:
        hx, hy = self.ref.ref_to_ho(rx, ry)
        anchor = find_nearest_anchor(self.map_cfg, hx, hy)
        self.last_state = {
            "available": True,
            "locked": True,
            "mode": "minimap",
            "status": f"tracking_{mode}",
            "map_id": int(self.map_cfg["id"]),
            "map_slug": str(self.map_cfg["slug"]),
            "x": round(hx, 1),
            "y": round(hy, 1),
            "heading": heading,
            "score": round(score, 4),
            "anchor": anchor,
            "updated_at": datetime.now(timezone.utc).isoformat(),
        }
        return self.last_state

    @staticmethod
    def is_loading_screen(frame_bgr: Any) -> bool:
        """Detect Genshin Impact daytime white, nighttime dark, or black fade loading screens."""
        import cv2

        if frame_bgr is None or frame_bgr.size == 0:
            return False
        small = cv2.resize(frame_bgr, (160, 100), interpolation=cv2.INTER_AREA)
        hsv = cv2.cvtColor(small, cv2.COLOR_BGR2HSV)
        white_frac = float(((hsv[:, :, 1] < 25) & (hsv[:, :, 2] > 230)).mean())
        if white_frac >= 0.72:
            return True
        dark_frac = float(((hsv[:, :, 2] < 42) & (hsv[:, :, 1] < 55)).mean())
        return dark_frac >= 0.78

    def track_full_map_frame(self, frame_bgr: Any, force: bool = False) -> dict[str, Any]:
        """Fallback tracker for the full in-game M map when the circular minimap is hidden."""
        import cv2

        now = time.monotonic()
        if not force and self.map_aligner.last_box is None:
            if (now - self.last_m_map_attempt) < self._m_map_cooldown():
                return self.last_state
        self.last_m_map_attempt = now

        if self.is_loading_screen(frame_bgr):
            self.map_aligner.last_box = None
            self.map_aligner.smoothed_M = None
            self._m_map_fail_streak = 0
            if self.m_hint_xy is not None:
                self.m_hint_time = now
            self.last_state = {
                **self.last_state,
                "available": True,
                "locked": False,
                "mode": "paused",
                "status": "paused_ui",
                "reason": "loading_screen",
                "updated_at": datetime.now(timezone.utc).isoformat(),
            }
            return self.last_state

        fh, fw = frame_bgr.shape[:2]
        if fw > 960:
            scale_f = 960.0 / float(fw)
            small = cv2.resize(
                frame_bgr, (960, int(round(fh * scale_f))), interpolation=cv2.INTER_AREA
            )
        else:
            small = frame_bgr
        sh, sw = small.shape[:2]

        res = self.map_aligner.match_frame(small, hud_mask=True)
        score = float(res.get("score") or 0.0)
        res_mode = str(res.get("mode") or "")
        threshold = self.M_MAP_LOCAL_THRESHOLD if res_mode == "local" else self.M_MAP_GLOBAL_THRESHOLD
        if res.get("locked") and score >= threshold and "M" in res:
            if res_mode == "global" and score < self.M_MAP_GLOBAL_CONFIRM_SCORE:
                # Hold last_box so the next tick runs local confirmation before publishing/seeding.
                self.last_state = {
                    **self.last_state,
                    "available": True,
                    "locked": False,
                    "mode": "paused",
                    "status": "paused_ui",
                    "reason": "m_map_unconfirmed",
                    "updated_at": datetime.now(timezone.utc).isoformat(),
                }
                return self.last_state
            self._m_map_fail_streak = 0
            M = res["M"]
            rx = (sw * 0.5 - float(M[0, 2])) / float(M[0, 0])
            ry = (sh * 0.5 - float(M[1, 2])) / float(M[1, 1])
            self.m_hint_xy = (rx, ry)
            if self.map_aligner.last_box is not None:
                self.m_hint_box = tuple(float(v) for v in self.map_aligner.last_box)
            else:
                self.m_hint_box = (rx - 220.0, ry - 140.0, 440.0, 280.0)
            self.m_hint_time = now
            self.m_hint_pending = True
            hx, hy = self.ref.ref_to_ho(rx, ry)
            anchor = find_nearest_anchor(self.map_cfg, hx, hy)
            self.last_state = {
                "available": True,
                "locked": True,
                "mode": "m_map",
                "view": "m_map_center",
                "status": "tracking_m_map",
                "map_id": int(self.map_cfg["id"]),
                "map_slug": str(self.map_cfg["slug"]),
                "x": round(hx, 1),
                "y": round(hy, 1),
                "heading": None,
                "score": round(score, 4),
                "anchor": anchor,
                "updated_at": datetime.now(timezone.utc).isoformat(),
            }
            return self.last_state

        self._m_map_fail_streak = min(10, self._m_map_fail_streak + 1)
        self.last_state = {
            **self.last_state,
            "available": True,
            "locked": False,
            "mode": "paused",
            "status": "paused_ui",
            "reason": "no_minimap_arrow",
            "updated_at": datetime.now(timezone.utc).isoformat(),
        }
        return self.last_state

    def track_crop(
        self,
        crop_bgr: Any,
        require_arrow: bool = True,
        update_paused_state: bool = True,
    ) -> dict[str, Any]:
        """Track a minimap crop image and return the updated player position dict."""
        import cv2

        present, _, raw_heading = self.detect_player_arrow(crop_bgr)
        now = time.monotonic()

        # Check loading screen only when the player arrow is absent to avoid false positives.
        if not present and self.is_loading_screen(crop_bgr):
            if self.paused_since is None:
                self.paused_since = now
                self._m_map_fail_streak = 0
            if self.m_hint_xy is not None:
                self.m_hint_time = now
            paused = {
                **self.last_state,
                "available": True,
                "locked": False,
                "mode": "paused",
                "status": "paused_ui",
                "reason": "loading_screen",
                "updated_at": datetime.now(timezone.utc).isoformat(),
            }
            if update_paused_state:
                self.last_state = paused
            return paused

        if require_arrow and not present:
            if self.paused_since is None:
                self.paused_since = now
                self._m_map_fail_streak = 0
            paused = {
                **self.last_state,
                "available": True,
                "locked": False,
                "mode": "paused",
                "status": "paused_ui",
                "reason": "no_minimap_arrow",
                "updated_at": datetime.now(timezone.utc).isoformat(),
            }
            if update_paused_state:
                self.last_state = paused
            return paused

        was_long_pause = (self.paused_since is not None) and ((now - self.paused_since) >= 1.5)
        self.paused_since = None

        # Open-world minimap active: clear any previous M-map aligner lock (keep m_hint_* seed)
        if self.map_aligner.last_box is not None or self.map_aligner.smoothed_M is not None:
            self.map_aligner.last_box = None
            self.map_aligner.smoothed_M = None

        sq_bgr = self._prepare_minimap_bgr(crop_bgr)
        if sq_bgr is None:
            self.last_state = {
                **self.last_state,
                "available": True,
                "locked": False,
                "mode": "paused",
                "status": "paused_ui",
                "reason": "low_variance",
                "updated_at": datetime.now(timezone.utc).isoformat(),
            }
            return self.last_state

        gray = cv2.cvtColor(sq_bgr, cv2.COLOR_BGR2GRAY)
        heading = self._update_heading(raw_heading)
        ow_spans = self._open_world_spans()
        city_spans = self._city_spans()
        base_span = self._sq_span()
        hint_fresh = self.m_hint_xy is not None and (now - self.m_hint_time) <= self.M_HINT_TTL_S
        searched_hint = False

        # 1. M-map reference seed when returning from M view (open-world CLAHE + city-zoom BGR)
        if self.m_hint_pending and hint_fresh:
            searched_hint = True
            mv_h, xy_h, sp_h, mode_h = self._match_m_hint(sq_bgr, gray, ow_spans, city_spans)
            self._last_best_diag = {
                "stage": "m_hint",
                "score": round(mv_h, 4),
                "sp": sp_h,
                "mode": mode_h,
            }
            if xy_h is not None:
                self.last_ref_xy = xy_h
                self.last_sq_span = sp_h
                self.last_match_mode = mode_h
                self.local_misses = 0
                self.m_hint_pending = False
                return self._build_locked_state(xy_h[0], xy_h[1], mv_h, heading, "m_seed")

        # 2. Fast Local Tracking around last locked position (~10-45ms)
        if self.last_ref_xy is not None:
            lrx, lry = self.last_ref_xy
            pad = max(90, int(round(130 * (self.ref.scale / 0.25))))
            rx0 = max(0, int(round(lrx)) - pad)
            ry0 = max(0, int(round(lry)) - pad)
            rx1 = min(self.ref.width, int(round(lrx)) + pad)
            ry1 = min(self.ref.height, int(round(lry)) + pad)
            loc_ow_thresh = (
                self.LOCAL_THRESHOLD_AFTER_M if self.m_hint_pending else self.LOCAL_THRESHOLD
            )
            loc_city_thresh = (
                self.CITY_LOCAL_THRESHOLD_AFTER_M
                if self.m_hint_pending
                else self.CITY_LOCAL_THRESHOLD
            )
            hit_score = -1.0
            hit_xy: tuple[float, float] | None = None
            hit_sp = base_span
            hit_mode = self.last_match_mode
            if self.last_match_mode == "bgr":
                mv_c, xy_c, sp_c = self._match_roi_bgr_multiscale(
                    sq_bgr, rx0, ry0, rx1, ry1, city_spans, early_accept=0.70
                )
                if xy_c is not None and mv_c >= loc_city_thresh:
                    hit_score, hit_xy, hit_sp, hit_mode = mv_c, xy_c, sp_c, "bgr"
                else:
                    mv_o, xy_o, sp_o = self._match_roi_multiscale(
                        gray, rx0, ry0, rx1, ry1, ow_spans, early_accept=0.40
                    )
                    if xy_o is not None and mv_o >= loc_ow_thresh:
                        hit_score, hit_xy, hit_sp, hit_mode = mv_o, xy_o, sp_o, "clahe"
            else:
                mv_o, xy_o, sp_o = self._match_roi_multiscale(
                    gray, rx0, ry0, rx1, ry1, ow_spans, early_accept=loc_ow_thresh
                )
                if xy_o is not None and mv_o >= loc_ow_thresh:
                    hit_score, hit_xy, hit_sp, hit_mode = mv_o, xy_o, sp_o, "clahe"
                else:
                    mv_c, xy_c, sp_c = self._match_roi_bgr_multiscale(
                        sq_bgr, rx0, ry0, rx1, ry1, city_spans, early_accept=0.72
                    )
                    if xy_c is not None and mv_c >= max(loc_city_thresh, 0.62):
                        hit_score, hit_xy, hit_sp, hit_mode = mv_c, xy_c, sp_c, "bgr"
            if hit_xy is not None:
                cand_x, cand_y = hit_xy
                step = math.hypot(cand_x - lrx, cand_y - lry)
                if step < 45.0:
                    cand_x = 0.60 * cand_x + 0.40 * lrx
                    cand_y = 0.60 * cand_y + 0.40 * lry
                self.last_ref_xy = (cand_x, cand_y)
                self.last_sq_span = hit_sp
                self.last_match_mode = hit_mode
                self.local_misses = 0
                self.m_hint_pending = False
                return self._build_locked_state(cand_x, cand_y, hit_score, heading, "local")
            self.local_misses += 1
            self._last_best_diag = {
                "stage": "local",
                "mode": self.last_match_mode,
                "misses": self.local_misses,
            }

        # 2.5 Secondary M-hint recovery if local tracking missed
        if hint_fresh and not searched_hint:
            mv_h, xy_h, sp_h, mode_h = self._match_m_hint(sq_bgr, gray, ow_spans, city_spans)
            if xy_h is not None:
                self.last_ref_xy = xy_h
                self.last_sq_span = sp_h
                self.last_match_mode = mode_h
                self.local_misses = 0
                self.m_hint_pending = False
                return self._build_locked_state(xy_h[0], xy_h[1], mv_h, heading, "m_seed")

        # 3. Fast 0.5x Coarse-to-Fine Global Relock across full active map
        need_global = (
            self.last_ref_xy is None
            or self.local_misses >= self.LOCAL_MISS_LIMIT
            or was_long_pause
            or self.m_hint_pending
        )
        cooldown = 0.4 if (was_long_pause or self.m_hint_pending) else self.GLOBAL_RELOCK_COOLDOWN_S
        protect_m = (
            self.m_hint_pending
            and self.m_hint_xy is not None
            and (now - self.m_hint_time) <= 20.0
        )
        global_thresh = self.GLOBAL_THRESHOLD_WITH_M_HINT if protect_m else self.GLOBAL_THRESHOLD
        if need_global and (now - self.last_global_attempt >= cooldown):
            self.last_global_attempt = now
            mv_g, xy_g = self._match_global_coarse_to_fine(self._make_tmpl(gray, base_span))
            self._last_best_diag = {
                "stage": "global",
                "score": round(mv_g, 4),
                "thresh": global_thresh,
                "sp": base_span,
                "map_slug": str(self.map_cfg.get("slug", "")),
            }
            if xy_g is not None and mv_g >= global_thresh:
                self.last_ref_xy = xy_g
                self.last_sq_span = base_span
                self.last_match_mode = "clahe"
                self.local_misses = 0
                self.m_hint_pending = False
                return self._build_locked_state(xy_g[0], xy_g[1], mv_g, heading, "global")

        self.last_state = {
            **self.last_state,
            "available": True,
            "locked": False,
            "mode": "minimap",
            "status": "searching",
            "heading": heading,
            "reason": "no_match",
            "updated_at": datetime.now(timezone.utc).isoformat(),
        }
        return self.last_state
