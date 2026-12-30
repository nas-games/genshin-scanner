"""Locked North-up circular minimap and M-map fallback tracker."""

from __future__ import annotations

from datetime import datetime, timezone
import logging
import math
import time
from typing import Any

from .aligner import MapAligner
from .layers import LayeredMapReference, build_or_load_layered_reference
from .reference import CVReference, build_or_load_cv_reference
from .reference import bgr_color_consistent, find_nearest_anchor, window_variance
from .screen_classifier import ScreenClassifier

logger = logging.getLogger("live_map_sync")
_UNSET_LAYERED = object()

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
    M_MAP_LOCAL_THRESHOLD = 0.45
    MINIMAP_SCALE_MULTS = (1.0, 0.88, 1.12)
    CITY_SCALE_MULTS = (0.35, 0.42, 0.30, 0.50)
    CITY_LOCAL_THRESHOLD = 0.55
    CITY_LOCAL_THRESHOLD_AFTER_M = 0.64
    CITY_M_HINT_THRESHOLD = 0.65
    CITY_GLOBAL_THRESHOLD = 0.65

    def __init__(
        self,
        map_cfg: dict[str, Any],
        ref: CVReference | None = None,
        layered_ref: LayeredMapReference | None | Any = _UNSET_LAYERED,
        screen_classifier: ScreenClassifier | None = None,
    ) -> None:
        self.map_cfg = map_cfg
        self.ref = ref if ref is not None else build_or_load_cv_reference(map_cfg)
        self.layered_ref: LayeredMapReference | None = (
            build_or_load_layered_reference(map_cfg)
            if layered_ref is _UNSET_LAYERED
            else layered_ref
        )
        self.screen_classifier = (
            screen_classifier if screen_classifier is not None else ScreenClassifier()
        )
        self.map_aligner = MapAligner(self.ref)
        self._build_half_ref()
        self.last_ref_xy: tuple[float, float] | None = None
        self.last_ho_xy: tuple[float, float] | None = None
        self._last_anchor_name: str = ""
        self._pending_anchor: str = ""
        self._pending_anchor_hits: int = 0
        self.active_floor_id: int | None = None
        self.active_floor_name: str = ""
        self.last_sq_span: int = self._sq_span()
        self.last_match_mode: str = "clahe"
        self.heading_sin: float | None = None
        self.heading_cos: float | None = None
        self.local_misses = 0
        self.last_global_attempt = 0.0
        self.last_city_global_attempt = 0.0
        self.last_m_map_attempt = 0.0
        self._m_map_fail_streak = 0
        self._m_map_unconfirmed = False
        self._m_map_layer_mode = False
        self._last_layer_probe = 0.0
        self._global_miss_streak = 0
        self._last_mmap_thumb: Any = None
        self._last_mmap_fail_thumb: Any = None
        self._domain_seen_at: float = 0.0
        self.m_hint_xy: tuple[float, float] | None = None
        self.m_hint_box: tuple[float, float, float, float] | None = None
        self.m_hint_time: float = 0.0
        self.m_hint_pending: bool = False
        self.m_hint_floor_id: int | None = None
        self.m_hint_floor_name: str = ""
        self.m_hint_rel_scale: float | None = None
        self.paused_since: float | None = None
        self._last_log_sig: tuple[str, str, str, str, str] | None = None
        self._searching_since: float | None = None
        self._warned_searching: bool = False
        self._last_best_diag: dict[str, Any] = {}
        self.last_state: dict[str, Any] = {
            "available": True,
            "locked": False,
            "mode": "paused",
            "status": "initializing",
            "screen": "initializing",
            "screen_label": "Starting…",
            "map_id": int(map_cfg["id"]),
            "map_slug": str(map_cfg["slug"]),
            "x": None,
            "y": None,
            "heading": None,
            "score": 0.0,
            "anchor": "",
            "updated_at": None,
        }

    def close(self) -> None:
        """Release resources held by sub-components such as the UI screen classifier."""
        self.screen_classifier.close()

    def _build_half_ref(self) -> None:
        import cv2

        hw = max(32, self.ref.width // 2)
        hh = max(32, self.ref.height // 2)
        self.ref_half = cv2.resize(self.ref.ref_clahe, (hw, hh), interpolation=cv2.INTER_AREA)
        self.ref_half_bgr = cv2.resize(self.ref.image_bgr, (hw, hh), interpolation=cv2.INTER_AREA)
        self.ref_half_s1, self.ref_half_s2 = cv2.integral2(
            self.ref_half, sdepth=cv2.CV_64F, sqdepth=cv2.CV_64F
        )

    def _sq_span(self) -> int:
        span_ref = MINIMAP_SPAN_N2 * (self.ref.scale / 0.25)
        return max(20, int(round(span_ref * MINIMAP_SQUARE_RATIO)))

    def set_map(
        self,
        map_cfg: dict[str, Any],
        ref: CVReference | None = None,
        layered_ref: LayeredMapReference | None | Any = _UNSET_LAYERED,
    ) -> None:
        if int(map_cfg["id"]) == int(self.map_cfg["id"]):
            self.force_relock()
            return
        old_slug = str(self.map_cfg.get("slug", ""))
        self.map_cfg = map_cfg
        self.ref = ref if ref is not None else build_or_load_cv_reference(map_cfg)
        self.layered_ref = (
            build_or_load_layered_reference(map_cfg)
            if layered_ref is _UNSET_LAYERED
            else layered_ref
        )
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
        self.last_ho_xy = None
        self._last_anchor_name = ""
        self._pending_anchor = ""
        self._pending_anchor_hits = 0
        self.active_floor_id = None
        self.active_floor_name = ""
        self.last_sq_span = self._sq_span()
        self.last_match_mode = "clahe"
        self.heading_sin = None
        self.heading_cos = None
        self.m_hint_xy = None
        self.m_hint_box = None
        self.m_hint_time = 0.0
        self.m_hint_pending = False
        self.m_hint_floor_id = None
        self.m_hint_floor_name = ""
        self.m_hint_rel_scale = None
        self.paused_since = None
        self.local_misses = 0
        self.last_global_attempt = 0.0
        self.last_city_global_attempt = 0.0
        self.last_m_map_attempt = 0.0
        self._m_map_fail_streak = 0
        self._m_map_unconfirmed = False
        self._m_map_layer_mode = False
        self._last_layer_probe = 0.0
        self._global_miss_streak = 0
        self._last_mmap_thumb = None
        self._last_mmap_fail_thumb = None
        self._domain_seen_at = 0.0
        self.screen_classifier.reset_cache()
        self.map_aligner.last_box = None
        self.map_aligner.smoothed_M = None

    def _m_map_cooldown(self) -> float:
        return min(
            self.M_MAP_BACKOFF_MAX_S,
            self.M_MAP_SEARCH_COOLDOWN_S * (2 ** self._m_map_fail_streak),
        )

    def can_attempt_m_map(self) -> bool:
        if self.map_aligner.last_box is not None or self._m_map_layer_mode:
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
        if not (70 <= count <= 1500):
            return False, count, None
        mx, my = float(xs.mean()), float(ys.mean())
        if math.hypot(mx - patch.shape[1] * 0.5, my - patch.shape[0] * 0.5) > inner_r * 0.45:
            return False, count, None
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

    _bgr_color_consistent = staticmethod(bgr_color_consistent)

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
                patch = roi[ml[1] : ml[1] + sp, ml[0] : ml[0] + sp]
                if not self._bgr_color_consistent(tmpl, patch):
                    continue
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
            sq_bgr, *bounds, city_spans, early_accept=0.75
        )
        if (
            xy_c is not None
            and mv_c >= self.CITY_M_HINT_THRESHOLD
            and (
                xy_ow is None
                or mv_ow < self.M_HINT_THRESHOLD
                or (mv_c >= 0.75 and mv_c > mv_ow + 0.18)
            )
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

    def _match_global_bgr_coarse_to_fine(
        self, sq_bgr: Any, city_spans: list[int]
    ) -> tuple[float, tuple[float, float] | None, int]:
        """Fallback global city-zoom BGR search across the surface reference (0.5x -> 1x)."""
        import cv2
        import numpy as np

        if not city_spans:
            return -1.0, None, self._sq_span()
        spans_to_scan = [sp for sp in city_spans if sp >= 16][:3] or city_spans[:1]
        hh, hw = self.ref_half_bgr.shape[:2]
        best_v = -1.0
        best_xy: tuple[float, float] | None = None
        best_sp = spans_to_scan[0]
        for sp in spans_to_scan:
            hsp = max(7, sp // 2)
            if hsp >= hw - 1 or hsp >= hh - 1 or sp >= self.ref.width - 1 or sp >= self.ref.height - 1:
                continue
            ht = cv2.resize(sq_bgr, (hsp, hsp), interpolation=cv2.INTER_AREA)
            res_h = cv2.matchTemplate(self.ref_half_bgr, ht, cv2.TM_CCOEFF_NORMED)
            work = res_h.copy()
            t_sp = cv2.resize(sq_bgr, (sp, sp), interpolation=cv2.INTER_AREA)
            for _ in range(8):
                _, mv, _, ml = cv2.minMaxLoc(work)
                if not np.isfinite(mv) or float(mv) < 0.45:
                    break
                px, py = ml[0] * 2, ml[1] * 2
                sx0, sy0 = max(0, ml[0] - 12), max(0, ml[1] - 12)
                sx1, sy1 = min(work.shape[1], ml[0] + 13), min(work.shape[0], ml[1] + 13)
                work[sy0:sy1, sx0:sx1] = -1.0
                rx0, ry0 = max(0, px - 16), max(0, py - 16)
                rx1 = min(self.ref.width, px + sp + 16)
                ry1 = min(self.ref.height, py + sp + 16)
                roi = self.ref.image_bgr[ry0:ry1, rx0:rx1]
                rh, rw = roi.shape[:2]
                if sp >= rw - 1 or sp >= rh - 1:
                    continue
                r = cv2.matchTemplate(roi, t_sp, cv2.TM_CCOEFF_NORMED)
                vr = window_variance(
                    self.ref.ref_clahe_s1, self.ref.ref_clahe_s2, ry0, rx0, rh, rw, sp, sp
                )
                r[vr < 64.0] = -1.0
                _, pmv, _, pml = cv2.minMaxLoc(r)
                if np.isfinite(pmv) and float(pmv) > best_v:
                    patch = roi[pml[1] : pml[1] + sp, pml[0] : pml[0] + sp]
                    if not self._bgr_color_consistent(t_sp, patch):
                        continue
                    best_v = float(pmv)
                    best_xy = (float(rx0 + pml[0]) + sp * 0.5, float(ry0 + pml[1]) + sp * 0.5)
                    best_sp = sp
            if best_v >= (0.83 if sp <= 18 else 0.74):
                break
        return best_v, best_xy, best_sp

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
        screen = str(state.get("screen") or "")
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
        sig = (mode, norm_status, reason, anchor, screen)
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
                    extra = (
                        f" ocr=({self.screen_classifier.last_ocr_summary})"
                        if screen in ("paused_ui", "unlabeled") and self.screen_classifier.last_ocr_summary
                        else ""
                    )
                    logger.info(
                        "State -> %s (mode=%s, reason='%s', screen='%s', anchor='%s'%s)",
                        status,
                        mode,
                        reason or "-",
                        screen or "-",
                        anchor,
                        extra,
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

    def _stabilize_anchor(self, raw_anchor: str, hx: float, hy: float, score: float) -> str:
        """Prevent 1-tick anchor flapping on low-score featureless/snowy terrain."""
        prev_ho = self.last_ho_xy
        if (
            not self._last_anchor_name
            or raw_anchor == self._last_anchor_name
            or score >= 0.52
            or (prev_ho is not None and math.hypot(hx - prev_ho[0], hy - prev_ho[1]) > 500.0)
        ):
            self._last_anchor_name = raw_anchor
            self._pending_anchor = ""
            self._pending_anchor_hits = 0
            return raw_anchor
        if raw_anchor == self._pending_anchor:
            self._pending_anchor_hits += 1
        else:
            self._pending_anchor = raw_anchor
            self._pending_anchor_hits = 1
        if self._pending_anchor_hits >= 2:
            self._last_anchor_name = raw_anchor
            self._pending_anchor = ""
            self._pending_anchor_hits = 0
            return raw_anchor
        return self._last_anchor_name

    def _build_locked_state(
        self, rx: float, ry: float, score: float, heading: float | None, mode: str
    ) -> dict[str, Any]:
        self._global_miss_streak = 0
        hx, hy = self.ref.ref_to_ho(rx, ry)
        if self.active_floor_id is not None and self.active_floor_name:
            anchor = self.active_floor_name
            self._last_anchor_name = anchor
            self._pending_anchor = ""
            self._pending_anchor_hits = 0
        else:
            raw_anchor = find_nearest_anchor(self.map_cfg, hx, hy)
            anchor = self._stabilize_anchor(raw_anchor, hx, hy, score)
        self.last_ho_xy = (hx, hy)
        state: dict[str, Any] = {
            "available": True,
            "locked": True,
            "mode": "minimap",
            "status": f"tracking_{mode}",
            "screen": "open_world_layered" if self.active_floor_id is not None else "open_world",
            "screen_label": (
                "Open World (Layered)" if self.active_floor_id is not None else "Open World"
            ),
            "map_id": int(self.map_cfg["id"]),
            "map_slug": str(self.map_cfg["slug"]),
            "x": round(hx, 1),
            "y": round(hy, 1),
            "heading": heading,
            "score": round(score, 4),
            "anchor": anchor,
            "updated_at": datetime.now(timezone.utc).isoformat(),
        }
        if self.active_floor_id is not None:
            state["floor_id"] = self.active_floor_id
            state["layer"] = self.active_floor_name
        self.last_state = state
        return self.last_state

    def _publish_layered_m_map(self, l_res: dict[str, Any], now: float) -> dict[str, Any]:
        hx, hy = float(l_res["x"]), float(l_res["y"])
        rx, ry = self.ref.ho_to_ref(hx, hy)
        floor_id = int(l_res["floor_id"])
        floor_name = str(l_res.get("floor_name") or "")
        self.map_aligner.last_box = None
        self.map_aligner.smoothed_M = None
        self._last_mmap_fail_thumb = None
        self._m_map_fail_streak = 0
        self._m_map_unconfirmed = False
        self._m_map_layer_mode = True
        self.m_hint_xy = (rx, ry)
        self.m_hint_box = (rx - 220.0, ry - 140.0, 440.0, 280.0)
        self.m_hint_time = now
        self.m_hint_pending = True
        self.m_hint_floor_id = floor_id
        self.m_hint_floor_name = floor_name
        self.m_hint_rel_scale = float(l_res.get("rel_scale") or 1.0)
        self.last_ho_xy = (hx, hy)
        anchor = floor_name or find_nearest_anchor(self.map_cfg, hx, hy)
        self.last_state = {
            "available": True,
            "locked": True,
            "mode": "m_map",
            "view": "m_map_center",
            "status": "tracking_m_map",
            "screen": "m_map",
            "screen_label": "World Map",
            "map_id": int(self.map_cfg["id"]),
            "map_slug": str(self.map_cfg["slug"]),
            "x": round(hx, 1),
            "y": round(hy, 1),
            "heading": None,
            "score": float(l_res["score"]),
            "anchor": anchor,
            "floor_id": floor_id,
            "layer": floor_name,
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

    @staticmethod
    def is_m_map_screen(frame_bgr: Any) -> bool:
        """Detect Genshin Impact's full M-map UI via its four corner/edge landmark controls."""
        import cv2

        if frame_bgr is None or frame_bgr.size == 0:
            return False
        fh, fw = frame_bgr.shape[:2]
        if fw < 200 or fh < 120:
            return False

        def _gray_roi(x0f: float, x1f: float, y0f: float, y1f: float) -> Any:
            roi = frame_bgr[int(fh * y0f) : int(fh * y1f), int(fw * x0f) : int(fw * x1f)]
            return cv2.cvtColor(roi, cv2.COLOR_BGR2GRAY)

        g_bl = _gray_roi(0.010, 0.050, 0.910, 0.985)
        g_tr = _gray_roi(0.940, 0.985, 0.015, 0.075)
        g_zs = _gray_roi(0.014, 0.038, 0.380, 0.600)
        g_zc = _gray_roi(0.012, 0.042, 0.390, 0.580)

        bl_ok = (0.05 <= float((g_bl > 180).mean()) <= 0.38) and (
            float((g_bl < 120).mean()) >= 0.40
        )
        tr_ok = (0.05 <= float((g_tr > 180).mean()) <= 0.38) and (
            float((g_tr < 120).mean()) >= 0.35
        )
        zs_ok = 0.01 <= float((g_zs > 175).mean()) <= 0.085
        zh = g_zs.shape[0]
        zs_top = float((g_zs[: max(1, int(zh * 0.38)), :] > 175).mean()) >= 0.010
        zs_bot = float((g_zs[int(zh * 0.62) :, :] > 175).mean()) >= 0.010
        col_bright = (g_zc > 175).mean(axis=0)
        zs_peak = float(col_bright.max()) if col_bright.size else 0.0
        zs_edge = float(min(col_bright[:3].mean(), col_bright[-3:].mean())) if col_bright.size >= 6 else 1.0
        zs_slider_ok = zs_top and zs_bot and zs_peak >= 0.06 and zs_edge <= zs_peak * 0.65
        if not (bl_ok and zs_ok and zs_slider_ok):
            return False
        if tr_ok:
            return True
        # Allow parchment or dark-slate right-side M-map drawer (Teleport, Statue, Pin chooser)
        if float((g_tr > 165).mean()) >= 0.35 or float((g_tr < 130).mean()) >= 0.15:
            strip = frame_bgr[int(fh * 0.18) : int(fh * 0.84), int(fw * 0.76) : int(fw * 0.98)]
            hsv_s = cv2.cvtColor(strip, cv2.COLOR_BGR2HSV)
            parchment_frac = float(((hsv_s[:, :, 1] < 65) & (hsv_s[:, :, 2] > 165)).mean())
            slate_frac = float(
                ((hsv_s[:, :, 1] < 80) & (hsv_s[:, :, 2] >= 28) & (hsv_s[:, :, 2] <= 135)).mean()
            )
            return parchment_frac >= 0.25 or slate_frac >= 0.35
        return False

    @staticmethod
    def has_layered_map_switcher(frame_bgr: Any) -> bool:
        """Detect active underground/layered M-map mode via right-edge cyan stack icon."""
        import cv2

        if frame_bgr is None or frame_bgr.size == 0:
            return False
        fh, fw = frame_bgr.shape[:2]
        if fw < 200 or fh < 120:
            return False
        pill = frame_bgr[int(fh * 0.39) : int(fh * 0.62), int(fw * 0.935) : int(fw * 0.990)]
        if pill.size == 0 or pill.shape[0] < 8:
            return False
        hsv = cv2.cvtColor(pill, cv2.COLOR_BGR2HSV)
        split = max(1, int(pill.shape[0] * 0.30))
        top, bot = hsv[:split], hsv[split:]

        def _cyan_frac(patch_hsv: Any) -> float:
            return float(
                (
                    (patch_hsv[:, :, 0] >= 84)
                    & (patch_hsv[:, :, 0] <= 112)
                    & (patch_hsv[:, :, 1] > 100)
                    & (patch_hsv[:, :, 2] > 140)
                ).mean()
            )

        return _cyan_frac(top) <= 0.006 and _cyan_frac(bot) >= 0.025

    def classify_paused_frame(
        self, frame_bgr: Any, keep_reason: str = "not_m_map"
    ) -> dict[str, Any]:
        """Classify a full non-M-map UI frame and update screen metadata cleanly."""
        if self.is_loading_screen(frame_bgr):
            self.map_aligner.last_box = None
            self.map_aligner.smoothed_M = None
            self._m_map_fail_streak = 0
            self._m_map_unconfirmed = False
            self._m_map_layer_mode = False
            self._last_mmap_thumb = None
            self._last_mmap_fail_thumb = None
            self._domain_seen_at = 0.0
            self.last_state = {
                **self.last_state,
                "available": True,
                "locked": False,
                "mode": "paused",
                "status": "paused_ui",
                "reason": "loading_screen",
                "screen": "loading",
                "screen_label": "Loading",
                "updated_at": datetime.now(timezone.utc).isoformat(),
            }
            return self.last_state

        screen_id, screen_label = self.screen_classifier.classify(frame_bgr)
        if screen_id == "domain":
            self._domain_seen_at = time.monotonic()
        if screen_id in ("domain", "shooting_range", "edge_of_survival"):
            self.last_ref_xy = None
            self.active_floor_id = None
            self.active_floor_name = ""
            self.local_misses = 0
            self.m_hint_pending = False
        self.last_state = {
            **self.last_state,
            "available": True,
            "locked": False,
            "mode": "paused",
            "status": "paused_ui",
            "reason": keep_reason,
            "screen": screen_id,
            "screen_label": screen_label,
            "updated_at": datetime.now(timezone.utc).isoformat(),
        }
        return self.last_state

    def _m_map_biome_consistent(self, small_bgr: Any, ref_box: Any) -> bool:
        """Check brightness-normalized BGR channel ratio to reject cross-continent false M-map locks."""
        import numpy as np

        if not ref_box or len(ref_box) < 4:
            return True
        bx, by, bw, bh = (int(round(v)) for v in ref_box[:4])
        x0, y0 = max(0, bx), max(0, by)
        x1, y1 = min(self.ref.width, bx + bw), min(self.ref.height, by + bh)
        if x1 - x0 < 24 or y1 - y0 < 24:
            return True
        sh, sw = small_bgr.shape[:2]
        sc_roi = small_bgr[sh // 6 : (5 * sh) // 6, sw // 6 : (5 * sw) // 6]
        if sc_roi.size == 0:
            return True
        p_mean = self.ref.image_bgr[y0:y1, x0:x1].mean(axis=(0, 1))
        s_mean = sc_roi.mean(axis=(0, 1))
        pn = p_mean / (float(p_mean.mean()) + 1e-6)
        sn = s_mean / (float(s_mean.mean()) + 1e-6)
        return float(np.abs(pn - sn).max()) <= 0.18

    def track_full_map_frame(
        self, frame_bgr: Any, force: bool = False, require_m_ui: bool = False
    ) -> dict[str, Any]:
        """Fallback tracker for the full in-game M map when the circular minimap is hidden."""
        import cv2
        import numpy as np

        now = time.monotonic()
        if not force and self.map_aligner.last_box is None and not self._m_map_layer_mode:
            if (now - self.last_m_map_attempt) < self._m_map_cooldown():
                return self.last_state
        self.last_m_map_attempt = now

        if self.is_loading_screen(frame_bgr):
            self.map_aligner.last_box = None
            self.map_aligner.smoothed_M = None
            self._m_map_fail_streak = 0
            self._m_map_unconfirmed = False
            self._m_map_layer_mode = False
            self._last_mmap_thumb = None
            self._last_mmap_fail_thumb = None
            self._domain_seen_at = 0.0
            if self.m_hint_xy is not None:
                self.m_hint_time = now
            self.last_state = {
                **self.last_state,
                "available": True,
                "locked": False,
                "mode": "paused",
                "status": "paused_ui",
                "reason": "loading_screen",
                "screen": "loading",
                "screen_label": "Loading",
                "updated_at": datetime.now(timezone.utc).isoformat(),
            }
            return self.last_state

        if require_m_ui and not self.is_m_map_screen(frame_bgr):
            self.map_aligner.last_box = None
            self.map_aligner.smoothed_M = None
            self._m_map_fail_streak = 0
            self._m_map_unconfirmed = False
            self._m_map_layer_mode = False
            self._last_mmap_thumb = None
            self._last_mmap_fail_thumb = None
            return self.classify_paused_frame(frame_bgr, keep_reason="not_m_map")

        fh, fw = frame_bgr.shape[:2]
        if fw > 960:
            scale_f = 960.0 / float(fw)
            small = cv2.resize(
                frame_bgr, (960, int(round(fh * scale_f))), interpolation=cv2.INTER_AREA
            )
        else:
            small = frame_bgr
        sh, sw = small.shape[:2]

        # Static M-map fast-path: skip expensive template sweeps if view hasn't shifted
        m_thumb = cv2.resize(
            cv2.cvtColor(small, cv2.COLOR_BGR2GRAY), (80, 50), interpolation=cv2.INTER_AREA
        )
        if (
            not force
            and self.last_state.get("locked")
            and self.last_state.get("mode") == "m_map"
            and self._last_mmap_thumb is not None
        ):
            diff = float(
                np.abs(m_thumb.astype(np.float32) - self._last_mmap_thumb.astype(np.float32)).mean()
            )
            if diff < 1.0:
                if self.m_hint_xy is not None:
                    self.m_hint_time = now
                self.last_state = {
                    **self.last_state,
                    "updated_at": datetime.now(timezone.utc).isoformat(),
                }
                return self.last_state
        if (
            not force
            and (not self.last_state.get("locked"))
            and self._last_mmap_fail_thumb is not None
        ):
            fdiff = float(
                np.abs(
                    m_thumb.astype(np.float32) - self._last_mmap_fail_thumb.astype(np.float32)
                ).mean()
            )
            if fdiff < 1.0:
                if require_m_ui:
                    self.last_state = self._m_map_unconfirmed_state()
                    return self.last_state
                return self.classify_paused_frame(frame_bgr, keep_reason="not_m_map")
        self._last_mmap_thumb = m_thumb

        layered_ui = self.has_layered_map_switcher(small)

        # Fast local layered M-map continuation when already locked on an underground layer
        if self._m_map_layer_mode and self.layered_ref is not None:
            hint_ho = self.last_ho_xy or (
                self.ref.ref_to_ho(*self.m_hint_xy) if self.m_hint_xy is not None else None
            )
            l_res = self.layered_ref.match_m_map(
                small,
                hint_ho=hint_ho,
                active_floor_id=self.m_hint_floor_id,
                last_rel_scale=self.m_hint_rel_scale,
                allow_unmasked=layered_ui,
            )
            if not l_res.get("locked") and layered_ui and hint_ho is not None:
                l_res = self.layered_ref.match_m_map_near_ho(
                    small, hint_ho[0], hint_ho[1], pad_ho=1600.0, allow_unmasked=True
                )
            if l_res.get("locked"):
                return self._publish_layered_m_map(l_res, now)
            self._m_map_layer_mode = False

        res = self.map_aligner.match_frame(small, hud_mask=True)
        score = float(res.get("score") or 0.0)
        res_mode = str(res.get("mode") or "")
        threshold = self.M_MAP_LOCAL_THRESHOLD if res_mode == "local" else self.M_MAP_GLOBAL_THRESHOLD

        if (
            res.get("locked")
            and score >= threshold
            and "M" in res
            and (res_mode != "global" or score >= 0.72 or self._m_map_biome_consistent(small, res.get("ref_box")))
        ):
            M = res["M"]
            rx = (sw * 0.5 - float(M[0, 2])) / float(M[0, 0])
            ry = (sh * 0.5 - float(M[1, 2])) / float(M[1, 1])
            hx, hy = self.ref.ref_to_ho(rx, ry)
            has_nearby_floor = (
                layered_ui
                and self.layered_ref is not None
                and bool(self.layered_ref.floors_near_ho(hx, hy, pad_ho=180.0))
            )
            is_far_jump = (
                self.last_ho_xy is not None
                and math.hypot(hx - self.last_ho_xy[0], hy - self.last_ho_xy[1]) > 2500.0
            )
            confirm_req = (
                0.50
                if has_nearby_floor
                else (0.66 if is_far_jump else self.M_MAP_GLOBAL_CONFIRM_SCORE)
            )
            if res_mode == "local" and self._m_map_unconfirmed and score < confirm_req:
                # Reject weak local follow-up after an unconfirmed global hit (e.g., underground frame)
                self.map_aligner.last_box = None
                self.map_aligner.smoothed_M = None
                self._m_map_unconfirmed = False
            elif res_mode == "global" and score < max(confirm_req, self.M_MAP_GLOBAL_CONFIRM_SCORE):
                if self.layered_ref is not None and (layered_ui or (now - self._last_layer_probe) >= 2.0):
                    if layered_ui:
                        l_cand = self.layered_ref.match_m_map_near_ho(
                            small, hx, hy, pad_ho=1200.0, allow_unmasked=True
                        )
                        if l_cand.get("locked"):
                            if float(l_cand.get("score") or 0.0) >= 0.72:
                                return self._publish_layered_m_map(l_cand, now)
                            l_glob = self.layered_ref.match_m_map(small, allow_unmasked=True)
                            if l_glob.get("locked") and float(l_glob["score"]) > float(l_cand["score"]):
                                return self._publish_layered_m_map(l_glob, now)
                            return self._publish_layered_m_map(l_cand, now)
                        if self.last_state.get("x") is not None and self.last_state.get("y") is not None:
                            l_near = self.layered_ref.match_m_map_near_ho(
                                small,
                                float(self.last_state["x"]),
                                float(self.last_state["y"]),
                                pad_ho=1600.0,
                                allow_unmasked=True,
                            )
                            if l_near.get("locked"):
                                return self._publish_layered_m_map(l_near, now)
                    if (now - self._last_layer_probe) >= 2.0:
                        self._last_layer_probe = now
                        l_res = self.layered_ref.match_m_map(small, allow_unmasked=layered_ui)
                        if l_res.get("locked"):
                            return self._publish_layered_m_map(l_res, now)
                # Hold last_box so the next tick runs confirmation before publishing/seeding.
                self._m_map_unconfirmed = True
                self.last_state = self._m_map_unconfirmed_state()
                return self.last_state
            else:
                if layered_ui and self.layered_ref is not None:
                    l_near = self.layered_ref.match_m_map_near_ho(
                        small, hx, hy, pad_ho=1200.0, allow_unmasked=True
                    )
                    if l_near.get("locked"):
                        return self._publish_layered_m_map(l_near, now)
                    if score < 0.70 and self.last_state.get("x") is not None and self.last_state.get("y") is not None:
                        l_prev = self.layered_ref.match_m_map_near_ho(
                            small,
                            float(self.last_state["x"]),
                            float(self.last_state["y"]),
                            pad_ho=1600.0,
                            allow_unmasked=True,
                        )
                        if l_prev.get("locked"):
                            return self._publish_layered_m_map(l_prev, now)
                probe_local = (
                    res_mode == "local"
                    and (
                        score < 0.58
                        or (score < 0.66 and float(res.get("scale") or 0.0) > 4.5)
                    )
                    and (now - self._last_layer_probe) >= 1.5
                )
                if (
                    ((res_mode == "global" and score < 0.65) or probe_local or (layered_ui and score < 0.70))
                    and self.layered_ref is not None
                    and ((now - self._last_layer_probe) >= 1.5 or (layered_ui and res_mode == "global"))
                ):
                    self._last_layer_probe = now
                    l_res = self.layered_ref.match_m_map(small, allow_unmasked=layered_ui)
                    if l_res.get("locked") and (layered_ui or float(l_res["score"]) > score + 0.04):
                        return self._publish_layered_m_map(l_res, now)
                self._m_map_fail_streak = 0
                self._m_map_unconfirmed = False
                self._m_map_layer_mode = False
                self._last_mmap_fail_thumb = None
                self.m_hint_floor_id = None
                self.m_hint_floor_name = ""
                self.m_hint_rel_scale = None
                self.m_hint_xy = (rx, ry)
                if self.map_aligner.last_box is not None:
                    self.m_hint_box = tuple(float(v) for v in self.map_aligner.last_box)
                else:
                    self.m_hint_box = (rx - 220.0, ry - 140.0, 440.0, 280.0)
                self.m_hint_time = now
                self.m_hint_pending = True
                self.last_ho_xy = (hx, hy)
                anchor = find_nearest_anchor(self.map_cfg, hx, hy)
                self.last_state = {
                    "available": True,
                    "locked": True,
                    "mode": "m_map",
                    "view": "m_map_center",
                    "status": "tracking_m_map",
                    "screen": "m_map",
                    "screen_label": "World Map",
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

        if self.layered_ref is not None and (now - self._last_layer_probe) >= 2.0:
            self._last_layer_probe = now
            l_res = self.layered_ref.match_m_map(small, allow_unmasked=layered_ui)
            if l_res.get("locked"):
                return self._publish_layered_m_map(l_res, now)

        self._m_map_fail_streak = min(10, self._m_map_fail_streak + 1)
        self._last_mmap_thumb = None
        self._last_mmap_fail_thumb = m_thumb
        if require_m_ui:
            self.last_state = self._m_map_unconfirmed_state()
            return self.last_state
        self.last_state = {
            **self.last_state,
            "available": True,
            "locked": False,
            "mode": "paused",
            "status": "paused_ui",
            "reason": "no_minimap_arrow",
            "screen": "unlabeled",
            "screen_label": "Unlabeled",
            "updated_at": datetime.now(timezone.utc).isoformat(),
        }
        return self.last_state

    def _m_map_unconfirmed_state(self) -> dict[str, Any]:
        return {
            **self.last_state,
            "available": True,
            "locked": False,
            "mode": "paused",
            "status": "paused_ui",
            "reason": "m_map_unconfirmed",
            "screen": "m_map",
            "screen_label": "World Map",
            "updated_at": datetime.now(timezone.utc).isoformat(),
        }

    @staticmethod
    def is_domain_top_left(top_left_bgr: Any, win_h: int = 1600) -> bool:
        """Detect in-Domain HUD via top-left Leave Door + Domain Disorder circular badges."""
        import cv2
        import numpy as np

        if top_left_bgr is None or top_left_bgr.size == 0:
            return False
        fh, fw = top_left_bgr.shape[:2]
        s = float(win_h) / BASE_HEIGHT

        def _badge_ok(cx_b: float, cy_b: float) -> bool:
            cx = int(round(cx_b * s))
            cy = int(round(cy_b * s))
            r_out = max(12, int(round(32.0 * s)))
            if cx - r_out < 0 or cy - r_out < 0 or cx + r_out >= fw or cy + r_out >= fh:
                return False
            patch = top_left_bgr[cy - r_out : cy + r_out + 1, cx - r_out : cx + r_out + 1]
            g = cv2.cvtColor(patch, cv2.COLOR_BGR2GRAY)
            ph, pw = g.shape
            yy, xx = np.ogrid[:ph, :pw]
            d = np.hypot(xx - (pw * 0.5), yy - (ph * 0.5))
            inner = g[d <= (22.0 * s)]
            ring = g[(d >= (24.0 * s)) & (d <= (31.0 * s))]
            if inner.size == 0 or ring.size == 0:
                return False
            iw = float((inner > 200).mean())
            idk = float((inner < 115).mean())
            rdk = float((ring < 125).mean())
            return (0.14 <= iw <= 0.58) and (idk >= 0.30) and ((iw + idk) >= 0.72) and (rdk >= 0.35)

        return _badge_ok(75.0, 58.0) and (_badge_ok(53.0, 165.0) or _badge_ok(46.0, 182.0))

    def track_crop(
        self,
        crop_bgr: Any,
        require_arrow: bool = True,
        update_paused_state: bool = True,
        top_left_bgr: Any = None,
        win_h: int = 1600,
    ) -> dict[str, Any]:
        """Track a minimap crop image and return the updated player position dict."""
        import cv2

        present, _, raw_heading = self.detect_player_arrow(crop_bgr)
        now = time.monotonic()

        # Check loading screen only when the player arrow is absent to avoid false positives.
        if not present and self.is_loading_screen(crop_bgr):
            self._global_miss_streak = 0
            self._domain_seen_at = 0.0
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
                "screen": "loading",
                "screen_label": "Loading",
                "updated_at": datetime.now(timezone.utc).isoformat(),
            }
            if update_paused_state:
                self.last_state = paused
            return paused

        # Live Domain badges pause tracking even when combat VFX/swaps hide the minimap arrow;
        # the 8s hysteresis bridges bursts & Trounce phase animations without unlocking on full menus.
        live_domain = top_left_bgr is not None and self.is_domain_top_left(top_left_bgr, win_h)
        if live_domain:
            self._domain_seen_at = now
        if live_domain or (
            present
            and top_left_bgr is not None
            and self._domain_seen_at > 0.0
            and (now - self._domain_seen_at) <= 8.0
        ):
            self._global_miss_streak = 0
            if self.paused_since is None:
                self.paused_since = now
            self.local_misses = 0
            self.last_ref_xy = None
            paused_dom = {
                **self.last_state,
                "available": True,
                "locked": False,
                "mode": "paused",
                "status": "paused_ui",
                "heading": None,
                "reason": "domain_hud",
                "screen": "domain",
                "screen_label": "Domain",
                "updated_at": datetime.now(timezone.utc).isoformat(),
            }
            if update_paused_state:
                self.last_state = paused_dom
            return paused_dom

        if require_arrow and not present:
            self._global_miss_streak = 0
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
        self._last_mmap_thumb = None
        self._last_mmap_fail_thumb = None
        self.screen_classifier.reset_cache()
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

        # 1. M-map reference seed when returning from M view (layered floors + surface fallback)
        if self.m_hint_pending and hint_fresh:
            searched_hint = True
            layered_hit = None
            if self.m_hint_floor_id is not None and self.layered_ref is not None and self.m_hint_xy is not None:
                hint_hx, hint_hy = self.ref.ref_to_ho(*self.m_hint_xy)
                sc_l, fl_l, hx_l, hy_l, sp_l, mode_l = self.layered_ref.match_minimap_local(
                    sq_bgr,
                    gray,
                    hint_hx,
                    hint_hy,
                    ow_spans,
                    city_spans,
                    self.ref.clahe,
                    active_floor_id=self.m_hint_floor_id,
                )
                req_l = self.M_HINT_THRESHOLD if mode_l == "clahe" else self.CITY_M_HINT_THRESHOLD
                if fl_l is not None and sc_l >= req_l:
                    layered_hit = (fl_l, hx_l, hy_l, sc_l, sp_l, mode_l)
            if layered_hit is None:
                mv_h, xy_h, sp_h, mode_h = self._match_m_hint(sq_bgr, gray, ow_spans, city_spans)
                self._last_best_diag = {
                    "stage": "m_hint",
                    "score": round(mv_h, 4),
                    "sp": sp_h,
                    "mode": mode_h,
                }
                if (
                    self.m_hint_floor_id is None
                    and self.layered_ref is not None
                    and self.m_hint_xy is not None
                    and (xy_h is None or mv_h < 0.68)
                ):
                    hint_hx, hint_hy = self.ref.ref_to_ho(*self.m_hint_xy)
                    sc_l, fl_l, hx_l, hy_l, sp_l, mode_l = self.layered_ref.match_minimap_local(
                        sq_bgr, gray, hint_hx, hint_hy, ow_spans, city_spans, self.ref.clahe
                    )
                    req_l = (
                        max(self.M_HINT_THRESHOLD, 0.45)
                        if mode_l == "clahe"
                        else self.CITY_M_HINT_THRESHOLD
                    )
                    if (
                        fl_l is not None
                        and sc_l >= req_l
                        and (xy_h is None or sc_l > mv_h + 0.08)
                    ):
                        layered_hit = (fl_l, hx_l, hy_l, sc_l, sp_l, mode_l)
            if layered_hit is not None:
                fl_l, hx_l, hy_l, sc_l, sp_l, mode_l = layered_hit
                rx_l, ry_l = self.ref.ho_to_ref(hx_l, hy_l)
                self.active_floor_id = fl_l.floor_id
                self.active_floor_name = fl_l.floor_name
                self.last_ref_xy = (rx_l, ry_l)
                self.last_sq_span = sp_l
                self.last_match_mode = mode_l
                self.local_misses = 0
                self.m_hint_pending = False
                return self._build_locked_state(rx_l, ry_l, sc_l, heading, "m_seed")
            if xy_h is not None:
                self.active_floor_id = None
                self.active_floor_name = ""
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
            if (
                self.active_floor_id is not None
                and self.layered_ref is not None
                and self.last_ho_xy is not None
            ):
                sc_l, fl_l, hx_l, hy_l, sp_l, mode_l = self.layered_ref.match_minimap_local(
                    sq_bgr,
                    gray,
                    self.last_ho_xy[0],
                    self.last_ho_xy[1],
                    ow_spans,
                    city_spans,
                    self.ref.clahe,
                    active_floor_id=self.active_floor_id,
                    prefer_bgr=(self.last_match_mode == "bgr"),
                )
                req_l = loc_ow_thresh if mode_l == "clahe" else loc_city_thresh
                if fl_l is not None and sc_l >= req_l:
                    rx_l, ry_l = self.ref.ho_to_ref(hx_l, hy_l)
                    if math.hypot(rx_l - lrx, ry_l - lry) < 45.0:
                        rx_l = 0.60 * rx_l + 0.40 * lrx
                        ry_l = 0.60 * ry_l + 0.40 * lry
                    self.active_floor_id = fl_l.floor_id
                    self.active_floor_name = fl_l.floor_name
                    self.last_ref_xy = (rx_l, ry_l)
                    self.last_sq_span = sp_l
                    self.last_match_mode = mode_l
                    self.local_misses = 0
                    self.m_hint_pending = False
                    return self._build_locked_state(rx_l, ry_l, sc_l, heading, "local")
            hit_score = -1.0
            hit_xy: tuple[float, float] | None = None
            hit_sp = base_span
            hit_mode = self.last_match_mode
            if (self.active_floor_id is not None) and (self.local_misses == 0):
                # Hold active underground floor across 1-frame combat VFX / resume flickers
                # before probing overlapping surface terrain directly above it.
                pass
            elif self.last_match_mode == "bgr":
                mv_c, xy_c, sp_c = self._match_roi_bgr_multiscale(
                    sq_bgr, rx0, ry0, rx1, ry1, city_spans, early_accept=0.70
                )
                if xy_c is not None and mv_c >= loc_city_thresh:
                    hit_score, hit_xy, hit_sp, hit_mode = mv_c, xy_c, sp_c, "bgr"
                else:
                    mv_o, xy_o, sp_o = self._match_roi_multiscale(
                        gray, rx0, ry0, rx1, ry1, ow_spans, early_accept=0.40
                    )
                    req_surface_ow = (
                        max(loc_ow_thresh, 0.45) if self.active_floor_id is not None else loc_ow_thresh
                    )
                    if xy_o is not None and mv_o >= req_surface_ow:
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
                    if xy_c is not None and mv_c >= max(loc_city_thresh, 0.70):
                        hit_score, hit_xy, hit_sp, hit_mode = mv_c, xy_c, sp_c, "bgr"
            if hit_xy is not None:
                cand_x, cand_y = hit_xy
                step = math.hypot(cand_x - lrx, cand_y - lry)
                if hit_mode == "bgr" and hit_sp <= 16 and step > 40.0 and hit_score < 0.74:
                    hit_xy = None
                else:
                    if step < 45.0:
                        cand_x = 0.60 * cand_x + 0.40 * lrx
                        cand_y = 0.60 * cand_y + 0.40 * lry
                    self.active_floor_id = None
                    self.active_floor_name = ""
                    self.last_ref_xy = (cand_x, cand_y)
                    self.last_sq_span = hit_sp
                    self.last_match_mode = hit_mode
                    self.local_misses = 0
                    self.m_hint_pending = False
                    return self._build_locked_state(cand_x, cand_y, hit_score, heading, "local")
            if self.active_floor_id is None and self.layered_ref is not None:
                cur_hx, cur_hy = self.ref.ref_to_ho(lrx, lry)
                sc_l, fl_l, hx_l, hy_l, sp_l, mode_l = self.layered_ref.match_minimap_local(
                    sq_bgr, gray, cur_hx, cur_hy, ow_spans, city_spans, self.ref.clahe
                )
                req_l = max(loc_ow_thresh, 0.48) if self.last_match_mode == "bgr" else loc_ow_thresh
                if mode_l == "bgr":
                    req_l = max(loc_city_thresh, 0.73 if sp_l <= 15 else 0.70)
                if fl_l is not None and sc_l >= req_l:
                    rx_l, ry_l = self.ref.ho_to_ref(hx_l, hy_l)
                    self.active_floor_id = fl_l.floor_id
                    self.active_floor_name = fl_l.floor_name
                    self.last_ref_xy = (rx_l, ry_l)
                    self.last_sq_span = sp_l
                    self.last_match_mode = mode_l
                    self.local_misses = 0
                    self.m_hint_pending = False
                    return self._build_locked_state(rx_l, ry_l, sc_l, heading, "local")
            self.local_misses += 1
            self._last_best_diag = {
                "stage": "local",
                "mode": self.last_match_mode,
                "misses": self.local_misses,
            }

        # 2.5 Secondary M-hint recovery only after sustained local misses (>= LOCAL_MISS_LIMIT)
        if hint_fresh and not searched_hint and (
            self.last_ref_xy is None or self.local_misses >= self.LOCAL_MISS_LIMIT
        ):
            mv_h, xy_h, sp_h, mode_h = self._match_m_hint(sq_bgr, gray, ow_spans, city_spans)
            if xy_h is not None and not (
                mode_h == "bgr"
                and sp_h <= 16
                and self.last_ref_xy is not None
                and self.last_match_mode == "clahe"
                and mv_h < 0.72
            ):
                self.active_floor_id = None
                self.active_floor_name = ""
                self.last_ref_xy = xy_h
                self.last_sq_span = sp_h
                self.last_match_mode = mode_h
                self.local_misses = 0
                self.m_hint_pending = False
                return self._build_locked_state(xy_h[0], xy_h[1], mv_h, heading, "m_seed")

        # 3. Fast 0.5x Coarse-to-Fine Global Relock across full active map (+ layered atlas)
        need_global = (
            self.last_ref_xy is None
            or self.local_misses >= self.LOCAL_MISS_LIMIT
            or (was_long_pause and (self.active_floor_id is None or self.local_misses >= 2))
            or self.m_hint_pending
        )
        cooldown = (
            min(6.0, 2.0 * (self._global_miss_streak - 1))
            if self._global_miss_streak >= 2
            else (0.4 if (was_long_pause or self.m_hint_pending) else self.GLOBAL_RELOCK_COOLDOWN_S)
        )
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
                if mv_g < 0.72:
                    if self.layered_ref is not None:
                        sc_lg, fl_lg, hx_lg, hy_lg = self.layered_ref.match_minimap_global(
                            gray, base_span, self.ref.clahe
                        )
                        if (
                            fl_lg is not None
                            and sc_lg > mv_g + 0.04
                            and sc_lg >= self.layered_ref.MINIMAP_GLOBAL_THRESHOLD
                        ):
                            rx_lg, ry_lg = self.ref.ho_to_ref(hx_lg, hy_lg)
                            self.active_floor_id = fl_lg.floor_id
                            self.active_floor_name = fl_lg.floor_name
                            self.last_ref_xy = (rx_lg, ry_lg)
                            self.last_sq_span = base_span
                            self.last_match_mode = "clahe"
                            self.local_misses = 0
                            self.m_hint_pending = False
                            return self._build_locked_state(rx_lg, ry_lg, sc_lg, heading, "global")
                    if (now - self.last_city_global_attempt) >= 2.0:
                        self.last_city_global_attempt = now
                        mv_cb, xy_cb, sp_cb = self._match_global_bgr_coarse_to_fine(
                            sq_bgr, city_spans
                        )
                        if (
                            xy_cb is not None
                            and mv_cb >= max(self.CITY_GLOBAL_THRESHOLD, 0.83 if sp_cb <= 18 else 0.74)
                            and mv_cb > mv_g + 0.16
                        ):
                            self.active_floor_id = None
                            self.active_floor_name = ""
                            self.last_ref_xy = xy_cb
                            self.last_sq_span = sp_cb
                            self.last_match_mode = "bgr"
                            self.local_misses = 0
                            self.m_hint_pending = False
                            return self._build_locked_state(xy_cb[0], xy_cb[1], mv_cb, heading, "global")
                self.active_floor_id = None
                self.active_floor_name = ""
                self.last_ref_xy = xy_g
                self.last_sq_span = base_span
                self.last_match_mode = "clahe"
                self.local_misses = 0
                self.m_hint_pending = False
                return self._build_locked_state(xy_g[0], xy_g[1], mv_g, heading, "global")
            if self.layered_ref is not None:
                sc_lg, fl_lg, hx_lg, hy_lg = self.layered_ref.match_minimap_global(
                    gray, base_span, self.ref.clahe
                )
                req_lg = max(self.layered_ref.MINIMAP_GLOBAL_THRESHOLD, global_thresh)
                if fl_lg is not None and sc_lg >= req_lg:
                    rx_lg, ry_lg = self.ref.ho_to_ref(hx_lg, hy_lg)
                    self.active_floor_id = fl_lg.floor_id
                    self.active_floor_name = fl_lg.floor_name
                    self.last_ref_xy = (rx_lg, ry_lg)
                    self.last_sq_span = base_span
                    self.last_match_mode = "clahe"
                    self.local_misses = 0
                    self.m_hint_pending = False
                    return self._build_locked_state(rx_lg, ry_lg, sc_lg, heading, "global")
            city_cd = 6.0 if self._global_miss_streak >= 3 else 2.0
            if (now - self.last_city_global_attempt) >= city_cd:
                self.last_city_global_attempt = now
                mv_cb, xy_cb, sp_cb = self._match_global_bgr_coarse_to_fine(sq_bgr, city_spans)
                if xy_cb is not None and mv_cb >= max(
                    self.CITY_GLOBAL_THRESHOLD, 0.83 if sp_cb <= 18 else 0.74
                ):
                    self.active_floor_id = None
                    self.active_floor_name = ""
                    self.last_ref_xy = xy_cb
                    self.last_sq_span = sp_cb
                    self.last_match_mode = "bgr"
                    self.local_misses = 0
                    self.m_hint_pending = False
                    return self._build_locked_state(xy_cb[0], xy_cb[1], mv_cb, heading, "global")
                if self.layered_ref is not None:
                    sc_cb, fl_cb, hx_cb, hy_cb, sp_cb = self.layered_ref.match_minimap_global_bgr(
                        sq_bgr, city_spans
                    )
                    if (
                        fl_cb is not None
                        and sc_cb >= self.layered_ref.MINIMAP_CITY_GLOBAL_THRESHOLD
                    ):
                        rx_cb, ry_cb = self.ref.ho_to_ref(hx_cb, hy_cb)
                        self.active_floor_id = fl_cb.floor_id
                        self.active_floor_name = fl_cb.floor_name
                        self.last_ref_xy = (rx_cb, ry_cb)
                        self.last_sq_span = sp_cb
                        self.last_match_mode = "bgr"
                        self.local_misses = 0
                        self.m_hint_pending = False
                        return self._build_locked_state(rx_cb, ry_cb, sc_cb, heading, "global")
            self._global_miss_streak += 1

        if self._global_miss_streak >= 2:
            paused_ow = {
                **self.last_state,
                "available": True,
                "locked": False,
                "mode": "paused",
                "status": "paused_ui",
                "heading": None,
                "reason": "not_openworld",
                "updated_at": datetime.now(timezone.utc).isoformat(),
            }
            if self.last_state.get("status") != "paused_ui":
                paused_ow["screen"] = "unlabeled"
                paused_ow["screen_label"] = "Unlabeled"
            if update_paused_state:
                self.last_state = paused_ow
            return paused_ow

        self.last_state = {
            **self.last_state,
            "available": True,
            "locked": False,
            "mode": "minimap",
            "status": "searching",
            "heading": heading,
            "reason": "no_match",
            "screen": "open_world",
            "screen_label": "Open World",
            "updated_at": datetime.now(timezone.utc).isoformat(),
        }
        return self.last_state
