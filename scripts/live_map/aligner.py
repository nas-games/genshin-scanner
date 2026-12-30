"""Full-frame map aligner using white-UI inpainting and CLAHE coarse-to-fine matching."""

from __future__ import annotations

import math
from typing import Any

from .reference import CVReference, build_or_load_cv_reference, load_maps_metadata
from .reference import map_by_slug_or_id, window_variance


class MapAligner:
    """Aligns live Genshin Impact map screenshots via CLAHE coarse-to-fine template matching."""

    LOCK_THRESHOLD = 0.42

    def __init__(self, ref: CVReference) -> None:
        self.ref = ref
        self.smoothed_M: Any = None
        self.last_box: tuple[float, float, float, float] | None = None
        self.last_info: dict[str, Any] = {"locked": False, "score": 0.0}

    def set_reference(self, ref: CVReference) -> None:
        self.ref = ref
        self.smoothed_M = None
        self.last_box = None

    def _preprocess_inner(self, frame_bgr: Any) -> tuple[Any, int, int, int, int] | None:
        import cv2
        import numpy as np

        sh, sw = frame_bgr.shape[:2]
        x1_frac = 0.88
        if sw >= 200 and sh >= 120:
            # Exclude right-hand waypoint/domain description drawer when present (color + seam)
            strip = frame_bgr[int(sh * 0.12) : int(sh * 0.86), int(sw * 0.76) : int(sw * 0.98)]
            hsv_s = cv2.cvtColor(strip, cv2.COLOR_BGR2HSV)
            parchment = float(((hsv_s[:, :, 1] < 45) & (hsv_s[:, :, 2] > 185)).mean())
            dark_ui = float(((hsv_s[:, :, 1] < 40) & (hsv_s[:, :, 2] < 65)).mean())
            if parchment >= 0.45 or dark_ui >= 0.65:
                seam_band = frame_bgr[
                    int(sh * 0.12) : int(sh * 0.86), int(sw * 0.70) : int(sw * 0.78)
                ]
                g_seam = cv2.cvtColor(seam_band, cv2.COLOR_BGR2GRAY).astype(np.float32)
                if (
                    g_seam.shape[1] >= 3
                    and float(np.abs(np.diff(g_seam, axis=1)).mean(axis=0).max()) >= 18.0
                ):
                    x1_frac = 0.72
        x0, x1 = int(sw * 0.12), int(sw * x1_frac)
        y0, y1 = int(sh * 0.12), int(sh * 0.86)
        inner = frame_bgr[y0:y1, x0:x1]
        ih, iw = inner.shape[:2]
        if iw < 64 or ih < 48:
            return None

        if iw > 480:
            s = 480.0 / iw
            inner_s = cv2.resize(inner, (480, int(round(ih * s))), interpolation=cv2.INTER_AREA)
        else:
            inner_s = inner

        gray_check = cv2.cvtColor(inner_s, cv2.COLOR_BGR2GRAY)
        if float(gray_check.std()) < 10.0:
            return None

        # Suppress bright white UI text and Teleport Waypoint icons without eating snow terrain
        hsv = cv2.cvtColor(inner_s, cv2.COLOR_BGR2HSV)
        white_ui = ((hsv[:, :, 1] < 25) & (hsv[:, :, 2] > 235)).astype(np.uint8) * 255
        white_ui = cv2.dilate(white_ui, np.ones((3, 3), np.uint8), iterations=1)
        clean = (
            cv2.inpaint(inner_s, white_ui, 3, cv2.INPAINT_TELEA)
            if float((white_ui > 0).mean()) < 0.25
            else inner_s
        )
        sg = self.ref.clahe.apply(cv2.cvtColor(clean, cv2.COLOR_BGR2GRAY))
        return sg, x0, y0, iw, ih

    def _search_roi(
        self,
        sg: Any,
        ih: int,
        iw: int,
        roi_x0: int,
        roi_y0: int,
        roi_x1: int,
        roi_y1: int,
        span_candidates: Any,
    ) -> tuple[float, tuple[float, float, float, float] | None]:
        import cv2
        import numpy as np

        roi = self.ref.ref_clahe[roi_y0:roi_y1, roi_x0:roi_x1]
        if len(span_candidates) == 0:
            return -1.0, None
        best_val = -1.0
        best_box: tuple[float, float, float, float] | None = None
        rh, rw = roi.shape[:2]
        max_span = float(np.max(span_candidates))
        if max_span > 520.0:
            rscale = 320.0 / max_span
            roi_s = cv2.resize(
                roi,
                (max(8, int(round(rw * rscale))), max(8, int(round(rh * rscale)))),
                interpolation=cv2.INTER_AREA,
            )
            s1_s, s2_s = cv2.integral2(roi_s, sdepth=cv2.CV_64F, sqdepth=cv2.CV_64F)
            sy0, sx0 = 0, 0
        else:
            rscale = 1.0
            roi_s = roi
            s1_s, s2_s = self.ref.ref_clahe_s1, self.ref.ref_clahe_s2
            sy0, sx0 = roi_y0, roi_x0
        rsh, rsw = roi_s.shape[:2]
        for span in span_candidates:
            tw = int(round(float(span) * rscale))
            th = int(round(tw * (ih / float(iw))))
            if tw < 24 or th < 18 or tw >= rsw - 2 or th >= rsh - 2:
                continue
            tmpl = cv2.resize(sg, (tw, th), interpolation=cv2.INTER_AREA)
            res = cv2.matchTemplate(roi_s, tmpl, cv2.TM_CCOEFF_NORMED)
            var_r = window_variance(s1_s, s2_s, sy0, sx0, rsh, rsw, th, tw)
            res[var_r < 64.0] = -1.0
            _, mv, _, ml = cv2.minMaxLoc(res)
            if np.isfinite(mv) and float(mv) > best_val:
                best_val = float(mv)
                best_box = (
                    float(roi_x0 + ml[0] / rscale),
                    float(roi_y0 + ml[1] / rscale),
                    float(tw / rscale),
                    float(th / rscale),
                )
        # Fast 1:1 full-resolution translation + fine scale polish when ROI was downscaled
        if rscale < 1.0 and best_box is not None:
            bx, by, btw, bth = best_box
            bcx = bx + btw * 0.5
            bcy = by + bth * 0.5
            p_best_val = -1.0
            p_best_box: tuple[float, float, float, float] | None = None
            for fmul in (0.96, 0.98, 1.0, 1.02, 1.04):
                ptw = max(24, int(round(btw * fmul)))
                pth = max(18, int(round(ptw * (ih / float(iw)))))
                px0 = max(0, int(round(bcx - ptw * 0.5)) - 16)
                py0 = max(0, int(round(bcy - pth * 0.5)) - 16)
                px1 = min(self.ref.width, int(round(bcx + ptw * 0.5)) + 16)
                py1 = min(self.ref.height, int(round(bcy + pth * 0.5)) + 16)
                proi = self.ref.ref_clahe[py0:py1, px0:px1]
                prh, prw = proi.shape[:2]
                if ptw >= prw - 1 or pth >= prh - 1:
                    continue
                ptmpl = cv2.resize(sg, (ptw, pth), interpolation=cv2.INTER_AREA)
                pres = cv2.matchTemplate(proi, ptmpl, cv2.TM_CCOEFF_NORMED)
                pvar = window_variance(
                    self.ref.ref_clahe_s1, self.ref.ref_clahe_s2, py0, px0, prh, prw, pth, ptw
                )
                pres[pvar < 64.0] = -1.0
                _, pmv, _, pml = cv2.minMaxLoc(pres)
                if np.isfinite(pmv) and float(pmv) > p_best_val:
                    p_best_val = float(pmv)
                    p_best_box = (
                        float(px0 + pml[0]),
                        float(py0 + pml[1]),
                        float(ptw),
                        float(pth),
                    )
            if p_best_box is not None and p_best_val > 0:
                best_val = p_best_val
                best_box = p_best_box
        return best_val, best_box

    def _finalize_lock(
        self,
        box: tuple[float, float, float, float],
        score: float,
        x0: int,
        y0: int,
        iw: int,
        mode: str,
    ) -> dict[str, Any]:
        import numpy as np

        rx, ry, tw, th = box
        sc = iw / float(tw)
        M = np.array([[sc, 0.0, x0 - rx * sc], [0.0, sc, y0 - ry * sc]], dtype=np.float64)
        if self.smoothed_M is not None:
            shift = float(np.linalg.norm(M[:, 2] - self.smoothed_M[:, 2]))
            scale_prev = float(self.smoothed_M[0, 0])
            if shift < 40.0 and abs(sc - scale_prev) / max(scale_prev, 1e-6) < 0.08:
                M = 0.65 * M + 0.35 * self.smoothed_M
        self.smoothed_M = M.copy()
        self.last_box = box
        self.last_info = {
            "locked": True,
            "M": M,
            "score": round(score, 4),
            "scale": round(sc, 3),
            "ref_box": [round(rx, 1), round(ry, 1), round(tw, 1), round(th, 1)],
            "mode": mode,
        }
        return self.last_info

    def match_frame(self, frame_bgr: Any, hud_mask: bool = True) -> dict[str, Any]:
        """Lock onto `frame_bgr`; returns dict with locked/M/score/scale/ref_box/mode.

        Note: `hud_mask` is retained for caller compatibility and is currently a no-op
        (white UI text/icons and right-hand drawers are always suppressed in preprocessing).
        """
        import cv2
        import numpy as np

        _ = hud_mask
        prep = self._preprocess_inner(frame_bgr)
        if prep is None:
            self.smoothed_M = None
            self.last_box = None
            self.last_info = {"locked": False, "score": 0.0, "reason": "low_variance"}
            return self.last_info

        sg, x0, y0, iw, ih = prep

        # Stage 0: Fast local tracking ROI around previous lock (reprojected for dynamic crop width)
        if self.last_box is not None:
            if self.smoothed_M is not None and float(self.smoothed_M[0, 0]) > 1e-4:
                prev_sc = float(self.smoothed_M[0, 0])
                ltw = iw / prev_sc
                lth = ih / prev_sc
                lrx = (x0 - float(self.smoothed_M[0, 2])) / prev_sc
                lry = (y0 - float(self.smoothed_M[1, 2])) / prev_sc
            else:
                lrx, lry, ltw, lth = self.last_box
            pad_x = max(80.0, ltw * 0.45)
            pad_y = max(60.0, lth * 0.45)
            rx0 = max(0, int(lrx - pad_x))
            ry0 = max(0, int(lry - pad_y))
            rx1 = min(self.ref.width, int(lrx + ltw + pad_x))
            ry1 = min(self.ref.height, int(lry + lth + pad_y))
            local_spans = ltw * np.array([0.86, 0.91, 0.96, 1.05, 1.11, 1.16])
            loc_score, loc_box = self._search_roi(sg, ih, iw, rx0, ry0, rx1, ry1, [ltw])
            if loc_box is not None and loc_score >= max(0.60, self.LOCK_THRESHOLD + 0.16):
                return self._finalize_lock(loc_box, loc_score, x0, y0, iw, "local")
            alt_score, alt_box = self._search_roi(sg, ih, iw, rx0, ry0, rx1, ry1, local_spans)
            if alt_box is not None and alt_score > loc_score:
                loc_score, loc_box = alt_score, alt_box
            if loc_box is not None and loc_score >= self.LOCK_THRESHOLD:
                return self._finalize_lock(loc_box, loc_score, x0, y0, iw, "local")

        # Stage 1: Dense gameplay scale grid + wider overview grid
        min_dim = min(self.ref.width, self.ref.height)
        if min_dim >= 3000:
            coarse_spans = np.concatenate([
                np.geomspace(max(110.0, min_dim * 0.022), min(640.0, min_dim * 0.65), 14),
                np.geomspace(min(740.0, min_dim * 0.70), min(2400.0, min_dim * 0.85), 5),
            ])
        else:
            coarse_spans = np.geomspace(max(95.0, min_dim * 0.05), min_dim * 0.85, 14)
        cf = self.ref.coarse_factor
        rch, rcw = self.ref.ref_coarse.shape[:2]
        candidates: list[tuple[float, float, float, float, float, float]] = []

        for span in coarse_spans:
            tw = max(22, int(round(float(span) * cf)))
            th = max(14, int(round(tw * (ih / float(iw)))))
            if tw >= rcw - 4 or th >= rch - 4:
                continue
            tmpl = cv2.resize(sg, (tw, th), interpolation=cv2.INTER_AREA)
            res = cv2.matchTemplate(self.ref.ref_coarse, tmpl, cv2.TM_CCOEFF_NORMED)
            var_c = window_variance(
                self.ref.ref_coarse_s1, self.ref.ref_coarse_s2, 0, 0, rch, rcw, th, tw
            )
            res[var_c < 64.0] = -1.0
            _, mv, _, ml = cv2.minMaxLoc(res)
            if np.isfinite(mv):
                candidates.append(
                    (float(mv), float(span), ml[0] / cf, ml[1] / cf, tw / cf, th / cf)
                )

        if not candidates:
            self.smoothed_M = None
            self.last_box = None
            self.last_info = {"locked": False, "score": 0.0, "reason": "no_coarse_match"}
            return self.last_info

        # Select top distinct candidates + best from each scale band (max 6)
        top_candidates: list[tuple[float, float, float, float, float, float]] = []
        bands = [
            [c for c in candidates if c[1] < 220.0],
            [c for c in candidates if 220.0 <= c[1] < 650.0],
            [c for c in candidates if c[1] >= 650.0],
        ]
        for pool in bands:
            if pool:
                best_b = max(pool, key=lambda c: c[0])
                if best_b not in top_candidates:
                    top_candidates.append(best_b)
        for cand in sorted(candidates, key=lambda c: c[0], reverse=True):
            if len(top_candidates) >= 6:
                break
            _, c_span, c_rx, c_ry, _, _ = cand
            if all(
                math.hypot(c_rx - p[2], c_ry - p[3]) >= 60.0
                or abs(c_span - p[1]) / max(p[1], 1.0) >= 0.25
                for p in top_candidates
            ):
                top_candidates.append(cand)

        # Stage 2: Fine search around selected coarse hits; keep highest fine score
        c_best = max(c[0] for c in top_candidates)
        f_score = -1.0
        f_box: tuple[float, float, float, float] | None = None
        for _, span0, crx, cry, crw, crh in top_candidates:
            pad = max(70.0, span0 * 0.22)
            rx0 = max(0, int(crx - pad))
            ry0 = max(0, int(cry - pad))
            rx1 = min(self.ref.width, int(crx + crw + pad))
            ry1 = min(self.ref.height, int(cry + crh + pad))
            fine_spans = span0 * np.linspace(0.88, 1.13, 7)
            cand_score, cand_box = self._search_roi(sg, ih, iw, rx0, ry0, rx1, ry1, fine_spans)
            if cand_box is not None and cand_score > f_score:
                f_score = cand_score
                f_box = cand_box

        if f_box is None or f_score < self.LOCK_THRESHOLD:
            self.smoothed_M = None
            self.last_box = None
            self.last_info = {
                "locked": False,
                "score": round(max(0.0, f_score), 4),
                "coarse_score": round(max(0.0, c_best), 4),
                "reason": "below_threshold",
            }
            return self.last_info

        return self._finalize_lock(f_box, f_score, x0, y0, iw, "global")

    def project_hoyolab_to_screen(
        self, x: float, y: float, M: Any
    ) -> tuple[float, float]:
        """Project HoYoLAB (x_pos, y_pos) to captured screen pixel (sx, sy)."""
        rx, ry = self.ref.ho_to_ref(x, y)
        sx = float(M[0, 0] * rx + M[0, 1] * ry + M[0, 2])
        sy = float(M[1, 0] * rx + M[1, 1] * ry + M[1, 2])
        return sx, sy


def run_aligner_self_test() -> int:
    """Offline synthetic verification of MapAligner (<3px error + non-map rejection)."""
    import cv2
    import numpy as np

    maps_doc = load_maps_metadata()
    teyvat_cfg = map_by_slug_or_id(maps_doc, "teyvat")
    ref = build_or_load_cv_reference(teyvat_cfg)
    aligner = MapAligner(ref)
    print(
        f"Loaded CV reference '{ref.slug}': {ref.width}x{ref.height} px "
        f"(coarse factor={ref.coarse_factor})"
    )

    rng = np.random.default_rng(42)
    h, w = ref.height, ref.width
    crop_cases = [
        ("scale_1.0", int(w * 0.48), int(h * 0.46), 1.0, 960, 600),
        ("scale_1.8", int(w * 0.50), int(h * 0.50), 1.8, 1280, 800),
        ("scale_0.7", int(w * 0.55), int(h * 0.42), 0.7, 1280, 800),
    ]
    all_ok = True
    for name, cx, cy, sc, out_w, out_h in crop_cases:
        src_hw = int(round((out_w * 0.5) / sc))
        src_hh = int(round((out_h * 0.5) / sc))
        x0 = max(0, cx - src_hw)
        y0 = max(0, cy - src_hh)
        x1 = min(w, x0 + src_hw * 2)
        y1 = min(h, y0 + src_hh * 2)
        patch = ref.image_bgr[y0:y1, x0:x1]
        frame = cv2.resize(patch, (out_w, out_h), interpolation=cv2.INTER_LINEAR)
        # Simulate HUD occlusion around outer edges
        frame[: int(out_h * 0.10), :] = 18
        frame[int(out_h * 0.89) :, :] = 18
        frame[:, : int(out_w * 0.10)] = 18
        frame[:, int(out_w * 0.90) :] = 18

        aligner.smoothed_M = None
        aligner.last_box = None
        res = aligner.match_frame(frame, hud_mask=True)
        if not res["locked"]:
            print(f"  [FAIL] {name}: did not lock ({res})")
            all_ok = False
            continue

        gt_rx = x0 + (x1 - x0) * 0.5
        gt_ry = y0 + (y1 - y0) * 0.5
        ho_x, ho_y = ref.ref_to_ho(gt_rx, gt_ry)
        px, py = aligner.project_hoyolab_to_screen(ho_x, ho_y, res["M"])
        err = math.hypot(px - out_w * 0.5, py - out_h * 0.5)
        ok = err < 3.0
        all_ok = all_ok and ok
        print(
            f"  [{'PASS' if ok else 'FAIL'}] {name}: "
            f"err={err:.2f}px score={res['score']} scale={res['scale']}"
        )

    for neg_name, neg_img in [
        ("solid_dark", np.full((600, 960, 3), 24, dtype=np.uint8)),
        ("random_noise", rng.integers(0, 256, size=(600, 960, 3), dtype=np.uint8)),
    ]:
        aligner.smoothed_M = None
        aligner.last_box = None
        res = aligner.match_frame(neg_img, hud_mask=True)
        ok = not res["locked"]
        all_ok = all_ok and ok
        print(
            f"  [{'PASS' if ok else 'FAIL'}] reject_{neg_name}: "
            f"locked={res['locked']} reason={res.get('reason')}"
        )

    return 0 if all_ok else 1
