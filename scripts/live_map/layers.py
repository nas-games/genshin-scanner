"""Layered (underground/multi-floor) map overlay cache and passive CV matcher."""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
import json
import logging
import math
import os
from pathlib import Path
import threading
import time
from typing import Any
import urllib.error
import urllib.request

from .reference import (
    CV_CACHE_DIR,
    HTTP_HEADERS,
    REPO_ROOT,
    bgr_color_consistent,
    cache_meta_status,
    window_variance,
    zoom_label,
)

logger = logging.getLogger("live_map_sync.overlay")

CUSTOM_LAYERS_PATH = REPO_ROOT / "data" / "overrides" / "map-layers.json"
POINT_GROUP_API = (
    "https://sg-public-api-static.hoyolab.com/common/map_user/ys_obc/v2/map/point_group"
    "?map_id={map_id}&app_sn=ys_obc&lang=en-us"
)
ATLAS_PAD_PX = 20
ATLAS_BG_BGR = (20, 26, 38)


@dataclass
class FloorOverlay:
    """One trimmed underground/layered map overlay with HoYoLAB world bounds and atlas rect."""

    floor_id: int
    group_id: int
    floor_name: str
    floor_short: str
    lx: float
    ly: float
    rx: float
    ry: float
    ax: int
    ay: int
    aw: int
    ah: int
    img_bgr: Any
    gray_clahe: Any
    mask: Any

    def contains_ho(self, hx: float, hy: float, pad: float = 0.0) -> bool:
        return (
            (self.lx - pad) <= hx <= (self.rx + pad)
            and (self.ly - pad) <= hy <= (self.ry + pad)
        )

    def ho_to_local(self, hx: float, hy: float) -> tuple[float, float]:
        dx = max(1e-6, self.rx - self.lx)
        dy = max(1e-6, self.ry - self.ly)
        return ((hx - self.lx) / dx) * self.aw, ((hy - self.ly) / dy) * self.ah

    def local_to_ho(self, px: float, py: float) -> tuple[float, float]:
        return (
            self.lx + (px / max(1, self.aw)) * (self.rx - self.lx),
            self.ly + (py / max(1, self.ah)) * (self.ry - self.ly),
        )


def _preprocess_m_frame(frame_bgr: Any, target_w: int) -> tuple[Any, int, int, int, int, int, int] | None:
    """Resize M-map screenshot to `target_w`, mask drawer + white UI, and return CLAHE inner."""
    import cv2
    import numpy as np

    fh, fw = frame_bgr.shape[:2]
    if fw <= 0 or fh <= 0:
        return None
    if fw != target_w:
        sc = float(target_w) / float(fw)
        resized = cv2.resize(
            frame_bgr, (target_w, max(1, int(round(fh * sc)))), interpolation=cv2.INTER_AREA
        )
    else:
        resized = frame_bgr
    sh, sw = resized.shape[:2]

    x1_frac = 0.88
    if sw >= 200 and sh >= 120:
        strip = resized[int(sh * 0.12) : int(sh * 0.86), int(sw * 0.76) : int(sw * 0.98)]
        hsv_s = cv2.cvtColor(strip, cv2.COLOR_BGR2HSV)
        parchment = float(((hsv_s[:, :, 1] < 45) & (hsv_s[:, :, 2] > 185)).mean())
        dark_ui = float(((hsv_s[:, :, 1] < 40) & (hsv_s[:, :, 2] < 65)).mean())
        if parchment >= 0.45 or dark_ui >= 0.65:
            seam_band = resized[int(sh * 0.12) : int(sh * 0.86), int(sw * 0.70) : int(sw * 0.78)]
            g_seam = cv2.cvtColor(seam_band, cv2.COLOR_BGR2GRAY).astype(np.float32)
            if (
                g_seam.shape[1] >= 3
                and float(np.abs(np.diff(g_seam, axis=1)).mean(axis=0).max()) >= 18.0
            ):
                x1_frac = 0.72

    x0, x1 = int(sw * 0.12), int(sw * x1_frac)
    y0, y1 = int(sh * 0.12), int(sh * 0.86)
    inner = resized[y0:y1, x0:x1]
    ih, iw = inner.shape[:2]
    if iw < 48 or ih < 36:
        return None

    gray_check = cv2.cvtColor(inner, cv2.COLOR_BGR2GRAY)
    if float(gray_check.std()) < 10.0:
        return None

    hsv = cv2.cvtColor(inner, cv2.COLOR_BGR2HSV)
    white_ui = ((hsv[:, :, 1] < 25) & (hsv[:, :, 2] > 235)).astype(np.uint8) * 255
    white_ui = cv2.dilate(white_ui, np.ones((3, 3), np.uint8), iterations=1)
    clean = (
        cv2.inpaint(inner, white_ui, 3, cv2.INPAINT_TELEA)
        if float((white_ui > 0).mean()) < 0.25
        else inner
    )
    clahe = cv2.createCLAHE(clipLimit=2.5, tileGridSize=(8, 8))
    ig = clahe.apply(cv2.cvtColor(clean, cv2.COLOR_BGR2GRAY))
    return ig, x0, y0, iw, ih, sw, sh


class LayeredMapReference:
    """Packed underground/layered floor overlays + fast M-map and minimap matchers."""

    M_MAP_THRESHOLD = 0.62
    MINIMAP_LOCAL_THRESHOLD = 0.36
    MINIMAP_GLOBAL_THRESHOLD = 0.48
    MINIMAP_CITY_THRESHOLD = 0.57
    MINIMAP_CITY_GLOBAL_THRESHOLD = 0.72

    def __init__(
        self,
        map_cfg: dict[str, Any],
        scale: float,
        floors: list[FloorOverlay],
        atlas_rgba: Any,
    ) -> None:
        import cv2
        import numpy as np

        self.map_cfg = map_cfg
        self.map_id = int(map_cfg["id"])
        self.slug = str(map_cfg["slug"])
        self.scale = float(scale)
        self.floors = floors
        self.floors_by_id: dict[int, FloorOverlay] = {f.floor_id: f for f in floors}
        self.atlas_rgba = atlas_rgba
        self.atlas_h, self.atlas_w = atlas_rgba.shape[:2]

        a = atlas_rgba[:, :, 3:4].astype(np.float32) / 255.0
        bg = np.full((self.atlas_h, self.atlas_w, 3), ATLAS_BG_BGR, dtype=np.float32)
        self.atlas_bgr = np.clip(
            atlas_rgba[:, :, :3].astype(np.float32) * a + bg * (1.0 - a), 0, 255
        ).astype(np.uint8)
        clahe = cv2.createCLAHE(clipLimit=2.5, tileGridSize=(8, 8))
        self.atlas_gray = cv2.cvtColor(self.atlas_bgr, cv2.COLOR_BGR2GRAY)
        self.atlas_clahe = clahe.apply(self.atlas_gray)

        hw = max(32, self.atlas_w // 2)
        hh = max(32, self.atlas_h // 2)
        self.atlas_half = cv2.resize(self.atlas_clahe, (hw, hh), interpolation=cv2.INTER_AREA)
        self.atlas_half_s1, self.atlas_half_s2 = cv2.integral2(
            self.atlas_half, sdepth=cv2.CV_64F, sqdepth=cv2.CV_64F
        )

        # Optional lazy LRU cache of native full-resolution raw floor overlays on disk
        self._raw_lock = threading.Lock()
        self._raw_floor_cache: dict[int, FloorOverlay | None] = {}
        self._raw_floor_order: list[int] = []
        self._raw_floor_max = 64
        self._raw_file_by_fid: dict[int, Path] = {}
        map_version = str(map_cfg.get("map_version") or "").strip()
        if map_version:
            raw_dir = CV_CACHE_DIR / "full_tiles" / self.slug / map_version / "layers"
            if raw_dir.is_dir():
                for p in raw_dir.iterdir():
                    if not p.is_file() or p.suffix.lower() not in (".png", ".webp", ".jpg", ".jpeg"):
                        continue
                    stem = p.stem
                    if "_f" in stem:
                        try:
                            fid = int(stem.rsplit("_f", 1)[1])
                        except ValueError:
                            continue
                        self._raw_file_by_fid[fid] = p

    def _get_raw_floor_overlay(self, floor: FloorOverlay) -> FloorOverlay | None:
        """Lazily load and cache the native full-resolution trimmed overlay for `floor`."""
        import cv2
        import numpy as np

        fid = floor.floor_id
        path = self._raw_file_by_fid.get(fid)
        if path is None:
            return None
        with self._raw_lock:
            if fid in self._raw_floor_cache:
                self._raw_floor_order.remove(fid)
                self._raw_floor_order.append(fid)
                return self._raw_floor_cache[fid]

        try:
            img = cv2.imread(str(path), cv2.IMREAD_UNCHANGED)
            if img is None or img.ndim < 3 or img.shape[2] < 4:
                raw_fl: FloorOverlay | None = None
            else:
                ys, xs = np.where(img[:, :, 3] > 32)
                if len(xs) < 64:
                    raw_fl = None
                else:
                    cx0, cx1 = int(xs.min()), int(xs.max()) + 1
                    cy0, cy1 = int(ys.min()), int(ys.max()) + 1
                    crop = img[cy0:cy1, cx0:cx1]
                    ch, cw = crop.shape[:2]
                    a = crop[:, :, 3:4].astype(np.float32) / 255.0
                    bg = np.full((ch, cw, 3), ATLAS_BG_BGR, dtype=np.float32)
                    img_bgr = np.clip(
                        crop[:, :, :3].astype(np.float32) * a + bg * (1.0 - a), 0, 255
                    ).astype(np.uint8)
                    mask = (crop[:, :, 3] > 32).astype(np.uint8) * 255
                    clahe = cv2.createCLAHE(clipLimit=2.5, tileGridSize=(8, 8))
                    gray_clahe = clahe.apply(cv2.cvtColor(img_bgr, cv2.COLOR_BGR2GRAY))
                    raw_fl = FloorOverlay(
                        floor_id=floor.floor_id,
                        group_id=floor.group_id,
                        floor_name=floor.floor_name,
                        floor_short=floor.floor_short,
                        lx=floor.lx,
                        ly=floor.ly,
                        rx=floor.rx,
                        ry=floor.ry,
                        ax=0,
                        ay=0,
                        aw=cw,
                        ah=ch,
                        img_bgr=img_bgr,
                        gray_clahe=gray_clahe,
                        mask=mask,
                    )
        except Exception:
            raw_fl = None

        with self._raw_lock:
            self._raw_floor_cache[fid] = raw_fl
            if fid in self._raw_floor_order:
                self._raw_floor_order.remove(fid)
            self._raw_floor_order.append(fid)
            while len(self._raw_floor_order) > self._raw_floor_max:
                old = self._raw_floor_order.pop(0)
                self._raw_floor_cache.pop(old, None)
        return raw_fl

    def floors_near_ho(self, hx: float, hy: float, pad_ho: float = 1200.0) -> list[FloorOverlay]:
        return [f for f in self.floors if f.contains_ho(hx, hy, pad=pad_ho)]

    def atlas_xy_to_floor(self, rx: float, ry: float) -> tuple[FloorOverlay, float, float] | None:
        """Map an atlas pixel (rx, ry) back to its FloorOverlay and HoYoLAB (hx, hy)."""
        for f in self.floors:
            if f.ax <= rx <= f.ax + f.aw and f.ay <= ry <= f.ay + f.ah:
                hx, hy = f.local_to_ho(rx - f.ax, ry - f.ay)
                return f, hx, hy
        return None

    def _refine_floor_m_map(
        self,
        floor: FloorOverlay,
        ig_fine: Any,
        x0: int,
        y0: int,
        sw: int,
        sh: int,
        rel_scales: tuple[float, ...],
        use_mask: bool = True,
    ) -> tuple[float, float, float, float] | None:
        """Match `floor` against `ig_fine` across `rel_scales`; return (score, hx, hy, rel)."""
        import cv2
        import numpy as np

        ih, iw = ig_fine.shape[:2]
        best_score = -1.0
        best_hx = 0.0
        best_hy = 0.0
        best_rel = 1.0
        fcx = sw * 0.5 - x0
        fcy = sh * 0.5 - y0
        src = self._get_raw_floor_overlay(floor) or floor
        has_raw = src is not floor
        min_sz = 32 if has_raw else 44

        for rel in rel_scales:
            tw = int(round(floor.aw * rel))
            th = int(round(floor.ah * rel))
            if tw < min_sz or th < min_sz:
                continue
            min_mask = max(450, int(round(0.18 * tw * th))) if (has_raw and min(tw, th) < 48) else 800
            if tw <= iw - 2 and th <= ih - 2:
                tmpl = cv2.resize(src.gray_clahe, (tw, th), interpolation=cv2.INTER_AREA)
                if use_mask:
                    msk = cv2.resize(src.mask, (tw, th), interpolation=cv2.INTER_NEAREST)
                    if int((msk > 0).sum()) < min_mask:
                        continue
                    res = cv2.matchTemplate(ig_fine, tmpl, cv2.TM_CCOEFF_NORMED, mask=msk)
                else:
                    res = cv2.matchTemplate(ig_fine, tmpl, cv2.TM_CCOEFF_NORMED)
                _, mv, _, ml = cv2.minMaxLoc(res)
                if np.isfinite(mv) and float(mv) > best_score:
                    best_score = float(mv)
                    fx = (fcx - ml[0]) / float(tw)
                    fy = (fcy - ml[1]) / float(th)
                    best_hx = floor.lx + fx * (floor.rx - floor.lx)
                    best_hy = floor.ly + fy * (floor.ry - floor.ly)
                    best_rel = float(rel)
            elif tw >= iw + 4 and th >= ih + 4 and tw <= 2400 and th <= 2400:
                big = cv2.resize(src.gray_clahe, (tw, th), interpolation=cv2.INTER_AREA)
                res = cv2.matchTemplate(big, ig_fine, cv2.TM_CCOEFF_NORMED)
                _, mv, _, ml = cv2.minMaxLoc(res)
                if np.isfinite(mv) and float(mv) > best_score:
                    best_score = float(mv)
                    fx = (ml[0] + fcx) / float(tw)
                    fy = (ml[1] + fcy) / float(th)
                    best_hx = floor.lx + fx * (floor.rx - floor.lx)
                    best_hy = floor.ly + fy * (floor.ry - floor.ly)
                    best_rel = float(rel)
            elif tw <= 1800 and th <= 1800:
                tmpl = cv2.resize(src.gray_clahe, (tw, th), interpolation=cv2.INTER_AREA)
                msk = (
                    cv2.resize(src.mask, (tw, th), interpolation=cv2.INTER_NEAREST)
                    if use_mask
                    else None
                )
                cw = min(tw, iw - 8)
                ch = min(th, ih - 8)
                if cw < 32 or ch < 32:
                    continue
                cx_opts = (0,) if tw <= iw - 8 else (0, (tw - cw) // 2, tw - cw)
                cy_opts = (0,) if th <= ih - 8 else (0, (th - ch) // 2, th - ch)
                for cx0 in cx_opts:
                    for cy0 in cy_opts:
                        sub_t = tmpl[cy0 : cy0 + ch, cx0 : cx0 + cw]
                        if msk is not None:
                            sub_m = msk[cy0 : cy0 + ch, cx0 : cx0 + cw]
                            if int((sub_m > 0).sum()) < 800:
                                continue
                            res = cv2.matchTemplate(
                                ig_fine, sub_t, cv2.TM_CCOEFF_NORMED, mask=sub_m
                            )
                        else:
                            res = cv2.matchTemplate(ig_fine, sub_t, cv2.TM_CCOEFF_NORMED)
                        _, mv, _, ml = cv2.minMaxLoc(res)
                        if np.isfinite(mv) and float(mv) > best_score:
                            best_score = float(mv)
                            fx = (fcx - (ml[0] - cx0)) / float(tw)
                            fy = (fcy - (ml[1] - cy0)) / float(th)
                            best_hx = floor.lx + fx * (floor.rx - floor.lx)
                            best_hy = floor.ly + fy * (floor.ry - floor.ly)
                            best_rel = float(rel)

        if best_score < 0:
            return None
        return best_score, best_hx, best_hy, best_rel

    @staticmethod
    def _m_map_bgr_ok(
        fl: FloorOverlay,
        sm_in: Any,
        x0_f: int,
        y0_f: int,
        sw_f: int,
        sh_f: int,
        hx: float,
        hy: float,
        rel: float,
        max_mad: float = 55.0,
        max_ch: float = 55.0,
    ) -> bool:
        """Verify matched floor interior BGR colors against the live frame (rejects silhouette false hits)."""
        import cv2
        import numpy as np

        ih, iw = sm_in.shape[:2]
        tw = int(round(fl.aw * rel))
        th = int(round(fl.ah * rel))
        if tw < 16 or th < 16 or abs(fl.rx - fl.lx) < 1e-6 or abs(fl.ry - fl.ly) < 1e-6:
            return False
        fx = (hx - fl.lx) / (fl.rx - fl.lx)
        fy = (hy - fl.ly) / (fl.ry - fl.ly)
        ml_x = int(round(sw_f * 0.5 - x0_f - fx * tw))
        ml_y = int(round(sh_f * 0.5 - y0_f - fy * th))
        px0, py0 = max(0, ml_x), max(0, ml_y)
        px1, py1 = min(iw, ml_x + tw), min(ih, ml_y + th)
        if px1 - px0 < 16 or py1 - py0 < 16:
            return False
        tx0, ty0 = px0 - ml_x, py0 - ml_y
        tx1, ty1 = tx0 + (px1 - px0), ty0 + (py1 - py0)
        t_bgr = cv2.resize(fl.img_bgr, (tw, th), interpolation=cv2.INTER_AREA)[ty0:ty1, tx0:tx1]
        m_sub = (
            cv2.resize(fl.mask, (tw, th), interpolation=cv2.INTER_NEAREST)[ty0:ty1, tx0:tx1] > 0
        )
        if int(m_sub.sum()) < 100:
            return False
        a_px = t_bgr[m_sub].astype(np.float32)
        b_px = sm_in[py0:py1, px0:px1][m_sub].astype(np.float32)
        if float(np.abs(a_px - b_px).mean()) > max_mad:
            return False
        return float(np.abs(a_px.mean(axis=0) - b_px.mean(axis=0)).max()) <= max_ch

    @staticmethod
    def _resized_inner_bgr(frame_bgr: Any, x0_f: int, y0_f: int, sw_f: int, sh_f: int, iw_f: int, ih_f: int) -> Any:
        import cv2

        sm = cv2.resize(frame_bgr, (sw_f, sh_f), interpolation=cv2.INTER_AREA)
        return sm[y0_f : y0_f + ih_f, x0_f : x0_f + iw_f]

    def _polish_and_build_m_map_hit(
        self,
        fl: FloorOverlay,
        ig_fine: Any,
        sm_in: Any,
        x0_f: int,
        y0_f: int,
        sw_f: int,
        sh_f: int,
        sc: float,
        hx: float,
        hy: float,
        rel: float,
        mode: str,
        use_mask: bool,
        allow_unmasked: bool,
    ) -> dict[str, Any] | None:
        polish_rels = tuple(round(rel * m, 4) for m in (0.97, 0.985, 1.015, 1.03))
        p_out = self._refine_floor_m_map(
            fl, ig_fine, x0_f, y0_f, sw_f, sh_f, polish_rels, use_mask=use_mask
        )
        if p_out is not None and p_out[0] > sc:
            sc, hx, hy, rel = p_out
        if rel > 1.8:
            req = 0.62 if allow_unmasked else 0.72
        else:
            req = 0.60 if allow_unmasked else self.M_MAP_THRESHOLD
        if sc < req:
            return None
        if not self._m_map_bgr_ok(
            fl, sm_in, x0_f, y0_f, sw_f, sh_f, hx, hy, rel, max_mad=48.0, max_ch=45.0
        ):
            return None
        return {
            "locked": True,
            "score": round(sc, 4),
            "x": hx,
            "y": hy,
            "floor_id": fl.floor_id,
            "floor_name": fl.floor_name,
            "rel_scale": rel,
            "mode": mode,
        }

    def match_m_map_near_ho(
        self,
        frame_bgr: Any,
        hx: float,
        hy: float,
        pad_ho: float = 1200.0,
        allow_unmasked: bool = False,
    ) -> dict[str, Any]:
        """Match full M-map frame against layered floors near `(hx, hy)` across full zoom range."""
        if not self.floors:
            return {"locked": False, "score": 0.0, "reason": "no_layers"}
        candidates = self.floors_near_ho(hx, hy, pad_ho=pad_ho)
        if not candidates:
            return {"locked": False, "score": 0.0, "reason": "no_nearby_layers"}
        prep_fine = _preprocess_m_frame(frame_bgr, target_w=640)
        if prep_fine is None:
            return {"locked": False, "score": 0.0, "reason": "low_variance"}
        ig_fine, x0_f, y0_f, iw_f, ih_f, sw_f, sh_f = prep_fine
        sm_in = self._resized_inner_bgr(frame_bgr, x0_f, y0_f, sw_f, sh_f, iw_f, ih_f)
        rels = (0.75, 1.0, 1.35, 1.75, 2.2, 2.6, 3.0, 3.5, 4.0)
        best: tuple[float, FloorOverlay, float, float, float, bool] | None = None
        mask_modes = (False, True) if allow_unmasked else (True,)
        for fl in candidates[:6]:
            for use_m in mask_modes:
                out = self._refine_floor_m_map(
                    fl, ig_fine, x0_f, y0_f, sw_f, sh_f, rels, use_mask=use_m
                )
                if out is None:
                    continue
                if not self._m_map_bgr_ok(
                    fl, sm_in, x0_f, y0_f, sw_f, sh_f, out[1], out[2], out[3], max_mad=48.0, max_ch=45.0
                ):
                    continue
                if best is None or out[0] > best[0]:
                    best = (out[0], fl, out[1], out[2], out[3], use_m)
        if best is not None:
            sc, fl, bx, by, rel, use_m = best
            hit = self._polish_and_build_m_map_hit(
                fl, ig_fine, sm_in, x0_f, y0_f, sw_f, sh_f, sc, bx, by, rel, "local", use_m, allow_unmasked
            )
            if hit is not None:
                return hit
        best_sc = best[0] if best is not None else 0.0
        return {"locked": False, "score": round(best_sc, 4), "reason": "below_threshold"}

    def match_m_map(
        self,
        frame_bgr: Any,
        hint_ho: tuple[float, float] | None = None,
        active_floor_id: int | None = None,
        last_rel_scale: float | None = None,
        allow_unmasked: bool = False,
    ) -> dict[str, Any]:
        """Match full M-map frame against layered floor overlays (local ROI or global)."""
        import cv2
        import numpy as np

        if not self.floors:
            return {"locked": False, "score": 0.0, "reason": "no_layers"}

        prep_fine = _preprocess_m_frame(frame_bgr, target_w=640)
        if prep_fine is None:
            return {"locked": False, "score": 0.0, "reason": "low_variance"}
        ig_fine, x0_f, y0_f, iw_f, ih_f, sw_f, sh_f = prep_fine

        # Fast local path when already locked on a layered floor
        if active_floor_id is not None and hint_ho is not None:
            base_rel = float(last_rel_scale) if last_rel_scale else 1.0
            fast_rels = tuple(round(base_rel * m, 4) for m in (0.95, 1.0, 1.05))
            active_f = self.floors_by_id.get(active_floor_id)
            if active_f is not None:
                out = self._refine_floor_m_map(
                    active_f, ig_fine, x0_f, y0_f, sw_f, sh_f, fast_rels, use_mask=True
                )
                if out is not None and out[0] >= max(self.M_MAP_THRESHOLD, 0.60):
                    sc, hx, hy, rel = out
                    return {
                        "locked": True,
                        "score": round(sc, 4),
                        "x": hx,
                        "y": hy,
                        "floor_id": active_f.floor_id,
                        "floor_name": active_f.floor_name,
                        "rel_scale": rel,
                        "mode": "local",
                    }
            candidates = [
                f
                for f in self.floors_near_ho(hint_ho[0], hint_ho[1], pad_ho=1600.0)
                if f.floor_id != active_floor_id
            ]
            rels = tuple(round(base_rel * m, 4) for m in (0.90, 0.96, 1.0, 1.04, 1.10))
            best_hit: tuple[float, FloorOverlay, float, float, float] | None = None
            for fl in candidates[:8]:
                out = self._refine_floor_m_map(
                    fl, ig_fine, x0_f, y0_f, sw_f, sh_f, rels, use_mask=True
                )
                if out is not None:
                    sc, hx, hy, rel = out
                    if best_hit is None or sc > best_hit[0]:
                        best_hit = (sc, fl, hx, hy, rel)
            if best_hit is not None and best_hit[0] >= self.M_MAP_THRESHOLD:
                sc, fl, hx, hy, rel = best_hit
                return {
                    "locked": True,
                    "score": round(sc, 4),
                    "x": hx,
                    "y": hy,
                    "floor_id": fl.floor_id,
                    "floor_name": fl.floor_name,
                    "rel_scale": rel,
                    "mode": "local",
                }

        # Global Stage 1: Fast 320px unmasked coarse search across all floors
        prep_coarse = _preprocess_m_frame(frame_bgr, target_w=320)
        if prep_coarse is None:
            return {"locked": False, "score": 0.0, "reason": "low_variance"}
        ig_c, _x0c, _y0c, iw_c, ih_c, _swc, _shc = prep_coarse

        coarse_hits: list[tuple[float, int, float]] = []
        for idx, fl in enumerate(self.floors):
            best_f_sc = -1.0
            best_f_rel = 0.5
            for rel_c in (0.32, 0.45, 0.65, 0.92, 1.30, 1.75):
                tw = int(round(fl.aw * rel_c))
                th = int(round(fl.ah * rel_c))
                if tw < 30 or th < 30:
                    continue
                if tw <= iw_c - 2 and th <= ih_c - 2:
                    t = cv2.resize(fl.gray_clahe, (tw, th), interpolation=cv2.INTER_AREA)
                    res = cv2.matchTemplate(ig_c, t, cv2.TM_CCOEFF_NORMED)
                    _, mv, _, _ = cv2.minMaxLoc(res)
                elif tw >= iw_c + 4 and th >= ih_c + 4 and tw <= 1200 and th <= 1200:
                    t = cv2.resize(fl.gray_clahe, (tw, th), interpolation=cv2.INTER_AREA)
                    res = cv2.matchTemplate(t, ig_c, cv2.TM_CCOEFF_NORMED)
                    _, mv, _, _ = cv2.minMaxLoc(res)
                elif tw <= 720 and th <= 720:
                    t = cv2.resize(fl.gray_clahe, (tw, th), interpolation=cv2.INTER_AREA)
                    cw = min(tw, iw_c - 4)
                    ch = min(th, ih_c - 4)
                    if cw < 24 or ch < 24:
                        continue
                    cx_opts = (0,) if tw <= iw_c - 4 else ((tw - cw) // 2,)
                    cy_opts = (0,) if th <= ih_c - 4 else (0, (th - ch) // 2, th - ch)
                    mv = -1.0
                    for cx0 in cx_opts:
                        for cy0 in cy_opts:
                            sub_t = t[cy0 : cy0 + ch, cx0 : cx0 + cw]
                            res = cv2.matchTemplate(ig_c, sub_t, cv2.TM_CCOEFF_NORMED)
                            _, smv, _, _ = cv2.minMaxLoc(res)
                            if np.isfinite(smv) and float(smv) > mv:
                                mv = float(smv)
                else:
                    continue
                if np.isfinite(mv) and float(mv) > best_f_sc:
                    best_f_sc = float(mv)
                    best_f_rel = rel_c * 2.0  # translate 320px -> 640px relative scale
            if best_f_sc >= 0.40:
                coarse_hits.append((best_f_sc, idx, best_f_rel))

        if not coarse_hits:
            return {"locked": False, "score": 0.0, "reason": "no_layer_coarse_match"}

        coarse_hits.sort(reverse=True)
        # Global Stage 2: 640px fine refinement on top candidate floors
        sm_in = self._resized_inner_bgr(frame_bgr, x0_f, y0_f, sw_f, sh_f, iw_f, ih_f)
        best_fine: tuple[float, FloorOverlay, float, float, float, bool] | None = None
        mask_modes = (False, True) if allow_unmasked else (True,)
        for _csc, idx, rel_est in coarse_hits[:12]:
            fl = self.floors[idx]
            rels = tuple(round(rel_est * m, 4) for m in (0.90, 0.95, 1.0, 1.05, 1.10))
            for use_m in mask_modes:
                out = self._refine_floor_m_map(
                    fl, ig_fine, x0_f, y0_f, sw_f, sh_f, rels, use_mask=use_m
                )
                if out is None:
                    continue
                if not self._m_map_bgr_ok(
                    fl, sm_in, x0_f, y0_f, sw_f, sh_f, out[1], out[2], out[3], max_mad=48.0, max_ch=45.0
                ):
                    continue
                if best_fine is None or out[0] > best_fine[0]:
                    best_fine = (out[0], fl, out[1], out[2], out[3], use_m)
            if best_fine is not None and best_fine[0] >= 0.78:
                break

        if best_fine is not None:
            sc, fl, hx, hy, rel, use_m = best_fine
            hit = self._polish_and_build_m_map_hit(
                fl, ig_fine, sm_in, x0_f, y0_f, sw_f, sh_f, sc, hx, hy, rel, "global", use_m, allow_unmasked
            )
            if hit is not None:
                return hit
        best_sc = best_fine[0] if best_fine is not None else 0.0
        return {"locked": False, "score": round(best_sc, 4), "reason": "below_threshold"}

    def match_minimap_local(
        self,
        sq_bgr: Any,
        gray: Any,
        hx: float,
        hy: float,
        ow_spans: list[int],
        city_spans: list[int],
        clahe: Any,
        active_floor_id: int | None = None,
        prefer_bgr: bool = False,
    ) -> tuple[float, FloorOverlay | None, float, float, int, str]:
        """Search layered floor overlays overlapping/near `(hx, hy)` for a minimap crop."""
        import cv2
        import numpy as np

        candidates = self.floors_near_ho(hx, hy, pad_ho=280.0)
        if active_floor_id is not None:
            af = self.floors_by_id.get(active_floor_id)
            if af is not None:
                if af in candidates:
                    candidates.remove(af)
                candidates.insert(0, af)
        if not candidates:
            return -1.0, None, hx, hy, ow_spans[0], "clahe"

        best_sc = -1.0
        best_fl: FloorOverlay | None = None
        best_hx, best_hy = hx, hy
        best_sp = ow_spans[0]
        best_mode = "clahe"
        pad_px = max(80, int(round(130 * (self.scale / 0.25))))

        for fl in candidates[:8]:
            # Prefer native full-resolution raw overlay for small/medium floors (<120px at N2)
            raw_fl = (
                self._get_raw_floor_overlay(fl)
                if (fl.floor_id in self._raw_file_by_fid and min(fl.aw, fl.ah) < 120)
                else None
            )
            if raw_fl is not None and raw_fl.aw > fl.aw * 1.25:
                world_dx = max(1e-6, fl.rx - fl.lx)
                raw_scale = raw_fl.aw / world_dx
                ratio = raw_scale / max(1e-6, self.scale)
                rlx, rly = raw_fl.ho_to_local(hx, hy)
                rpad = max(96, int(round(pad_px * ratio)))
                rrx0 = max(0, int(round(rlx)) - rpad)
                rry0 = max(0, int(round(rly)) - rpad)
                rrx1 = min(raw_fl.aw, int(round(rlx)) + rpad)
                rry1 = min(raw_fl.ah, int(round(rly)) + rpad)
                if rrx1 - rrx0 >= 24 and rry1 - rry0 >= 24:
                    roi_c = raw_fl.gray_clahe[rry0:rry1, rrx0:rrx1]
                    roi_b = raw_fl.img_bgr[rry0:rry1, rrx0:rrx1]
                    roi_m = raw_fl.mask[rry0:rry1, rrx0:rrx1]
                    rh, rw = roi_c.shape[:2]
                    s1, s2 = cv2.integral2(roi_c, sdepth=cv2.CV_64F, sqdepth=cv2.CV_64F)
                    sa = cv2.integral((roi_m > 20).astype(np.uint8), sdepth=cv2.CV_32S)
                    if not prefer_bgr:
                        for sp in ow_spans:
                            rsp = int(round(sp * ratio))
                            if rsp < 16 or rsp > 160 or rsp >= rw - 1 or rsp >= rh - 1:
                                continue
                            tmpl = clahe.apply(cv2.resize(gray, (rsp, rsp), interpolation=cv2.INTER_AREA))
                            res = cv2.matchTemplate(roi_c, tmpl, cv2.TM_CCOEFF_NORMED)
                            var_r = window_variance(s1, s2, 0, 0, rh, rw, rsp, rsp)
                            alpha_cov = sa[rsp:, rsp:] - sa[:-rsp, rsp:] - sa[rsp:, :-rsp] + sa[:-rsp, :-rsp]
                            res[(var_r < 48.0) | (alpha_cov < int(round(0.45 * rsp * rsp)))] = -1.0
                            _, mv, _, ml = cv2.minMaxLoc(res)
                            if np.isfinite(mv) and float(mv) > best_sc:
                                best_sc = float(mv)
                                best_hx, best_hy = raw_fl.local_to_ho(rrx0 + ml[0] + rsp * 0.5, rry0 + ml[1] + rsp * 0.5)
                                best_fl = fl
                                best_sp = sp
                                best_mode = "clahe"
                    if best_sc < self.MINIMAP_LOCAL_THRESHOLD:
                        for sp in city_spans:
                            rsp = int(round(sp * ratio))
                            if rsp < 16 or rsp > 160 or rsp >= rw - 1 or rsp >= rh - 1:
                                continue
                            tmpl = cv2.resize(sq_bgr, (rsp, rsp), interpolation=cv2.INTER_AREA)
                            res = cv2.matchTemplate(roi_b, tmpl, cv2.TM_CCOEFF_NORMED)
                            var_r = window_variance(s1, s2, 0, 0, rh, rw, rsp, rsp)
                            alpha_cov = sa[rsp:, rsp:] - sa[:-rsp, rsp:] - sa[rsp:, :-rsp] + sa[:-rsp, :-rsp]
                            res[(var_r < 48.0) | (alpha_cov < int(round(0.45 * rsp * rsp)))] = -1.0
                            work = res.copy()
                            for _ in range(4):
                                _, mv, _, ml = cv2.minMaxLoc(work)
                                if not np.isfinite(mv) or float(mv) < self.MINIMAP_CITY_THRESHOLD:
                                    break
                                sx0, sy0 = max(0, ml[0] - 8), max(0, ml[1] - 8)
                                sx1, sy1 = min(work.shape[1], ml[0] + 9), min(work.shape[0], ml[1] + 9)
                                work[sy0:sy1, sx0:sx1] = -1.0
                                patch_bgr = roi_b[ml[1] : ml[1] + rsp, ml[0] : ml[0] + rsp]
                                if not bgr_color_consistent(tmpl, patch_bgr):
                                    continue
                                if float(mv) > best_sc:
                                    best_sc = float(mv)
                                    best_hx, best_hy = raw_fl.local_to_ho(rrx0 + ml[0] + rsp * 0.5, rry0 + ml[1] + rsp * 0.5)
                                    best_fl = fl
                                    best_sp = sp
                                    best_mode = "bgr"
                                break
                    continue

            lx, ly = fl.ho_to_local(hx, hy)
            rx0 = max(0, int(round(lx)) - pad_px)
            ry0 = max(0, int(round(ly)) - pad_px)
            rx1 = min(fl.aw, int(round(lx)) + pad_px)
            ry1 = min(fl.ah, int(round(ly)) + pad_px)
            if rx1 - rx0 < 24 or ry1 - ry0 < 24:
                continue

            # Local ROI inside the padded atlas avoids edge misses on smaller caverns
            ax0 = max(0, fl.ax + rx0 - 12)
            ay0 = max(0, fl.ay + ry0 - 12)
            ax1 = min(self.atlas_w, fl.ax + rx1 + 12)
            ay1 = min(self.atlas_h, fl.ay + ry1 + 12)
            roi_c = self.atlas_clahe[ay0:ay1, ax0:ax1]
            roi_b = self.atlas_bgr[ay0:ay1, ax0:ax1]
            roi_a = self.atlas_rgba[ay0:ay1, ax0:ax1, 3]
            rh, rw = roi_c.shape[:2]
            s1, s2 = cv2.integral2(roi_c, sdepth=cv2.CV_64F, sqdepth=cv2.CV_64F)
            sa = cv2.integral((roi_a > 20).astype(np.uint8), sdepth=cv2.CV_32S)

            if not prefer_bgr:
                for sp in ow_spans:
                    if sp >= rw - 1 or sp >= rh - 1:
                        continue
                    tmpl = clahe.apply(cv2.resize(gray, (sp, sp), interpolation=cv2.INTER_AREA))
                    res = cv2.matchTemplate(roi_c, tmpl, cv2.TM_CCOEFF_NORMED)
                    var_r = window_variance(s1, s2, 0, 0, rh, rw, sp, sp)
                    alpha_cov = (
                        sa[sp:, sp:] - sa[:-sp, sp:] - sa[sp:, :-sp] + sa[:-sp, :-sp]
                    )
                    res[(var_r < 48.0) | (alpha_cov < int(round(0.45 * sp * sp)))] = -1.0
                    _, mv, _, ml = cv2.minMaxLoc(res)
                    if np.isfinite(mv) and float(mv) > best_sc:
                        best_sc = float(mv)
                        px = (ax0 + ml[0] + sp * 0.5) - fl.ax
                        py = (ay0 + ml[1] + sp * 0.5) - fl.ay
                        best_hx, best_hy = fl.local_to_ho(px, py)
                        best_fl = fl
                        best_sp = sp
                        best_mode = "clahe"

            if best_sc < self.MINIMAP_LOCAL_THRESHOLD:
                for sp in city_spans:
                    if sp >= rw - 1 or sp >= rh - 1:
                        continue
                    tmpl = cv2.resize(sq_bgr, (sp, sp), interpolation=cv2.INTER_AREA)
                    res = cv2.matchTemplate(roi_b, tmpl, cv2.TM_CCOEFF_NORMED)
                    var_r = window_variance(s1, s2, 0, 0, rh, rw, sp, sp)
                    alpha_cov = (
                        sa[sp:, sp:] - sa[:-sp, sp:] - sa[sp:, :-sp] + sa[:-sp, :-sp]
                    )
                    res[(var_r < 48.0) | (alpha_cov < int(round(0.45 * sp * sp)))] = -1.0
                    work = res.copy()
                    for _ in range(4):
                        _, mv, _, ml = cv2.minMaxLoc(work)
                        if not np.isfinite(mv) or float(mv) < self.MINIMAP_CITY_THRESHOLD:
                            break
                        sx0, sy0 = max(0, ml[0] - 8), max(0, ml[1] - 8)
                        sx1, sy1 = min(work.shape[1], ml[0] + 9), min(work.shape[0], ml[1] + 9)
                        work[sy0:sy1, sx0:sx1] = -1.0
                        patch_bgr = roi_b[ml[1] : ml[1] + sp, ml[0] : ml[0] + sp]
                        if not bgr_color_consistent(tmpl, patch_bgr):
                            continue
                        if float(mv) > best_sc:
                            best_sc = float(mv)
                            px = (ax0 + ml[0] + sp * 0.5) - fl.ax
                            py = (ay0 + ml[1] + sp * 0.5) - fl.ay
                            best_hx, best_hy = fl.local_to_ho(px, py)
                            best_fl = fl
                            best_sp = sp
                            best_mode = "bgr"
                        break

        return best_sc, best_fl, best_hx, best_hy, best_sp, best_mode

    def match_minimap_global(
        self, gray: Any, base_span: int, clahe: Any
    ) -> tuple[float, FloorOverlay | None, float, float]:
        """Search packed underground sprite atlas at 0.5x->1x for a minimap crop."""
        import cv2
        import numpy as np

        if not self.floors:
            return -1.0, None, 0.0, 0.0
        sp = base_span
        tmpl = clahe.apply(cv2.resize(gray, (sp, sp), interpolation=cv2.INTER_AREA))
        hh, hw = self.atlas_half.shape[:2]
        hsp = max(12, sp // 2)
        if hsp >= hw - 1 or hsp >= hh - 1:
            return -1.0, None, 0.0, 0.0
        htmpl = cv2.resize(tmpl, (hsp, hsp), interpolation=cv2.INTER_AREA)
        res_h = cv2.matchTemplate(self.atlas_half, htmpl, cv2.TM_CCOEFF_NORMED)
        vh = window_variance(self.atlas_half_s1, self.atlas_half_s2, 0, 0, hh, hw, hsp, hsp)
        res_h[vh < 48.0] = -1.0

        work = res_h.copy()
        peaks: list[tuple[int, int]] = []
        for _ in range(8):
            _, mv, _, ml = cv2.minMaxLoc(work)
            if not np.isfinite(mv) or float(mv) < 0.28:
                break
            peaks.append((ml[0] * 2, ml[1] * 2))
            sx0 = max(0, ml[0] - 20)
            sy0 = max(0, ml[1] - 20)
            sx1 = min(work.shape[1], ml[0] + 21)
            sy1 = min(work.shape[0], ml[1] + 21)
            work[sy0:sy1, sx0:sx1] = -1.0

        best_sc = -1.0
        best_fl: FloorOverlay | None = None
        best_hx, best_hy = 0.0, 0.0
        half = sp * 0.5
        for px, py in peaks:
            rx0 = max(0, px - 24)
            ry0 = max(0, py - 24)
            rx1 = min(self.atlas_w, px + sp + 24)
            ry1 = min(self.atlas_h, py + sp + 24)
            roi = self.atlas_clahe[ry0:ry1, rx0:rx1]
            roi_a = self.atlas_rgba[ry0:ry1, rx0:rx1, 3]
            rh, rw = roi.shape[:2]
            if sp >= rw - 1 or sp >= rh - 1:
                continue
            s1, s2 = cv2.integral2(roi, sdepth=cv2.CV_64F, sqdepth=cv2.CV_64F)
            sa = cv2.integral((roi_a > 20).astype(np.uint8), sdepth=cv2.CV_32S)
            r = cv2.matchTemplate(roi, tmpl, cv2.TM_CCOEFF_NORMED)
            vr = window_variance(s1, s2, 0, 0, rh, rw, sp, sp)
            alpha_cov = sa[sp:, sp:] - sa[:-sp, sp:] - sa[sp:, :-sp] + sa[:-sp, :-sp]
            r[(vr < 48.0) | (alpha_cov < int(round(0.45 * sp * sp)))] = -1.0
            _, mv, _, ml = cv2.minMaxLoc(r)
            if np.isfinite(mv) and float(mv) > best_sc:
                ax = float(rx0 + ml[0]) + half
                ay = float(ry0 + ml[1]) + half
                mapped = self.atlas_xy_to_floor(ax, ay)
                if mapped is not None:
                    best_sc = float(mv)
                    best_fl, best_hx, best_hy = mapped
        return best_sc, best_fl, best_hx, best_hy

    def match_minimap_global_bgr(
        self, sq_bgr: Any, city_spans: list[int]
    ) -> tuple[float, FloorOverlay | None, float, float, int]:
        """Fallback global city-zoom BGR search across the packed underground sprite atlas."""
        import cv2
        import numpy as np

        if not self.floors or not city_spans:
            return -1.0, None, 0.0, 0.0, 16
        spans_to_scan = [sp for sp in city_spans if sp >= 16][:3] or city_spans[:1]
        best_sc = -1.0
        best_fl: FloorOverlay | None = None
        best_hx, best_hy = 0.0, 0.0
        best_sp = spans_to_scan[0]
        for sp in spans_to_scan:
            if sp >= self.atlas_w - 1 or sp >= self.atlas_h - 1:
                continue
            req_mv = max(self.MINIMAP_CITY_GLOBAL_THRESHOLD, 0.78 if sp <= 18 else 0.75)
            tmpl = cv2.resize(sq_bgr, (sp, sp), interpolation=cv2.INTER_AREA)
            res = cv2.matchTemplate(self.atlas_bgr, tmpl, cv2.TM_CCOEFF_NORMED)
            work = res.copy()
            for _ in range(5):
                _, mv, _, ml = cv2.minMaxLoc(work)
                if not np.isfinite(mv) or float(mv) < req_mv:
                    break
                sx0, sy0 = max(0, ml[0] - 12), max(0, ml[1] - 12)
                sx1, sy1 = min(work.shape[1], ml[0] + 13), min(work.shape[0], ml[1] + 13)
                work[sy0:sy1, sx0:sx1] = -1.0
                patch_a = self.atlas_rgba[ml[1] : ml[1] + sp, ml[0] : ml[0] + sp, 3]
                if float((patch_a > 20).mean()) < 0.50:
                    continue
                patch_g = self.atlas_gray[ml[1] : ml[1] + sp, ml[0] : ml[0] + sp]
                if float(patch_g.var()) < 48.0:
                    continue
                patch_bgr = self.atlas_bgr[ml[1] : ml[1] + sp, ml[0] : ml[0] + sp]
                if not bgr_color_consistent(tmpl, patch_bgr):
                    continue
                mapped = self.atlas_xy_to_floor(float(ml[0]) + sp * 0.5, float(ml[1]) + sp * 0.5)
                if mapped is not None and float(mv) > best_sc:
                    best_sc = float(mv)
                    best_fl, best_hx, best_hy = mapped
                    best_sp = sp
                    break
            if best_sc >= 0.78:
                break
        return best_sc, best_fl, best_hx, best_hy, best_sp


def _pack_shelf_rects(sizes: list[tuple[int, int]], pad: int = ATLAS_PAD_PX) -> tuple[int, int, list[tuple[int, int]]]:
    """Pack `(w, h)` boxes into a near-square RGBA atlas with `pad` border around each sprite."""
    if not sizes:
        return 64, 64, []
    total_area = sum((w + 2 * pad) * (h + 2 * pad) for w, h in sizes)
    max_w = max(w + 2 * pad for w, _h in sizes)
    target_w = max(max_w, min(4096, int(math.sqrt(total_area) * 1.15)))

    indexed = sorted(enumerate(sizes), key=lambda it: it[1][1], reverse=True)
    positions: list[tuple[int, int]] = [(0, 0)] * len(sizes)
    cur_x = pad
    cur_y = pad
    row_h = 0
    used_w = 0
    for idx, (w, h) in indexed:
        if cur_x + w + pad > target_w and cur_x > pad:
            cur_y += row_h + pad
            cur_x = pad
            row_h = 0
        positions[idx] = (cur_x, cur_y)
        cur_x += w + pad
        used_w = max(used_w, cur_x)
        row_h = max(row_h, h)
    atlas_w = max(64, used_w)
    atlas_h = max(64, cur_y + row_h + pad)
    return atlas_w, atlas_h, positions


def _layers_from_atlas(
    map_cfg: dict[str, Any], meta: dict[str, Any], atlas_rgba: Any
) -> LayeredMapReference:
    import cv2
    import numpy as np

    scale = float(meta["scale"])
    clahe = cv2.createCLAHE(clipLimit=2.5, tileGridSize=(8, 8))
    floors: list[FloorOverlay] = []
    for item in meta.get("floors") or []:
        ax, ay, aw, ah = (int(v) for v in item["atlas_rect"])
        patch_rgba = atlas_rgba[ay : ay + ah, ax : ax + aw]
        a = patch_rgba[:, :, 3:4].astype(np.float32) / 255.0
        bg = np.full((ah, aw, 3), ATLAS_BG_BGR, dtype=np.float32)
        bgr = np.clip(patch_rgba[:, :, :3].astype(np.float32) * a + bg * (1.0 - a), 0, 255).astype(
            np.uint8
        )
        gray_c = clahe.apply(cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY))
        mask = (patch_rgba[:, :, 3] > 32).astype(np.uint8) * 255
        floors.append(
            FloorOverlay(
                floor_id=int(item["floor_id"]),
                group_id=int(item["group_id"]),
                floor_name=str(item.get("floor_name") or ""),
                floor_short=str(item.get("floor_short") or ""),
                lx=float(item["lx"]),
                ly=float(item["ly"]),
                rx=float(item["rx"]),
                ry=float(item["ry"]),
                ax=ax,
                ay=ay,
                aw=aw,
                ah=ah,
                img_bgr=bgr,
                gray_clahe=gray_c,
                mask=mask,
            )
        )
    return LayeredMapReference(map_cfg, scale, floors, atlas_rgba)


def _custom_layers_for_map(map_id: int) -> tuple[str, list[dict[str, Any]]]:
    """Load custom local layer entries for `map_id` and compute a cache-busting signature."""
    if not CUSTOM_LAYERS_PATH.exists():
        return "", []
    try:
        doc = json.loads(CUSTOM_LAYERS_PATH.read_text(encoding="utf-8"))
    except Exception as exc:
        logger.warning("Failed reading %s: %s", CUSTOM_LAYERS_PATH, exc)
        return "", []
    entries = [
        item
        for item in (doc.get("layers") or [])
        if int(item.get("map_id") or 0) == int(map_id) and item.get("image")
    ]
    if not entries:
        return "", []
    sig_parts = [str(int(CUSTOM_LAYERS_PATH.stat().st_mtime_ns))]
    base_dir = CUSTOM_LAYERS_PATH.parent
    for item in entries:
        img_path = (base_dir / str(item["image"])).resolve()
        mtime = int(img_path.stat().st_mtime_ns) if img_path.exists() else 0
        sig_parts.append(f"{item.get('floor_id')}:{item.get('floor_name')}:{mtime}")
    return "|".join(sig_parts), entries


def _load_custom_layer_tuples(
    entries: list[dict[str, Any]],
    existing_names: set[str],
    scale: float,
) -> list[tuple[int, int, str, str, float, float, float, float, Any]]:
    """Decode local custom overlay PNGs unless already superseded by an official floor."""
    import cv2
    import numpy as np

    out: list[tuple[int, int, str, str, float, float, float, float, Any]] = []
    base_dir = CUSTOM_LAYERS_PATH.parent
    for item in entries:
        fname = str(item.get("floor_name") or "")
        if fname.strip().lower() in existing_names:
            continue
        img_path = (base_dir / str(item["image"])).resolve()
        if not img_path.is_file():
            logger.warning("Custom layer image missing: %s", img_path)
            continue
        img = cv2.imread(str(img_path), cv2.IMREAD_UNCHANGED)
        if img is None or img.ndim < 3 or img.shape[2] < 4:
            logger.warning("Custom layer image must be RGBA PNG: %s", img_path)
            continue
        w2 = max(12, int(round(img.shape[1] * scale)))
        h2 = max(12, int(round(img.shape[0] * scale)))
        sm = cv2.resize(img, (w2, h2), interpolation=cv2.INTER_AREA)
        out.append(
            (
                int(item.get("group_id") or 9000),
                int(item.get("floor_id") or 900001),
                fname,
                str(item.get("floor_short") or ""),
                float(item["l_x"]),
                float(item["l_y"]),
                float(item["r_x"]),
                float(item["r_y"]),
                sm,
            )
        )
    return out


def build_or_load_layered_reference(
    map_cfg: dict[str, Any], force_rebuild: bool = False
) -> LayeredMapReference | None:
    """Load or build the cached layered/underground sprite atlas for `map_cfg`.

    Returns `None` when the map has no point-group overlays or when offline fetch fails.
    """
    import cv2
    import numpy as np

    slug = str(map_cfg["slug"])
    mid = int(map_cfg["id"])
    z = int(map_cfg.get("max_cached_zoom", map_cfg["min_zoom"]))
    zstr = zoom_label(z)
    scale = float(2**z)
    map_version = str(map_cfg.get("map_version") or "")
    custom_sig, custom_entries = _custom_layers_for_map(mid)

    CV_CACHE_DIR.mkdir(parents=True, exist_ok=True)
    meta_path = CV_CACHE_DIR / f"{slug}_layers_{zstr}.json"
    atlas_path = CV_CACHE_DIR / f"{slug}_layers_{zstr}_atlas.png"

    if meta_path.exists() and not force_rebuild:
        try:
            meta = json.loads(meta_path.read_text(encoding="utf-8"))
            status = cache_meta_status(
                {"map_version": meta.get("map_version", "")}, map_version
            )
            custom_ok = str(meta.get("custom_sig") or "") == custom_sig
            if status == "ok" and custom_ok:
                if not (meta.get("floors") or []):
                    return None
                if atlas_path.exists():
                    atlas_rgba = cv2.imread(str(atlas_path), cv2.IMREAD_UNCHANGED)
                    if atlas_rgba is not None and atlas_rgba.ndim == 3 and atlas_rgba.shape[2] == 4:
                        ref = _layers_from_atlas(map_cfg, meta, atlas_rgba)
                        logger.info(
                            "Loaded cached layered atlas '%s' (%s): %d floors",
                            slug,
                            zstr,
                            len(ref.floors),
                        )
                        return ref
            elif status == "stale" or not custom_ok:
                logger.info(
                    "Layered cache '%s' (%s) needs rebuild (map_version=%s, custom_changed=%s); rebuilding...",
                    slug,
                    zstr,
                    map_version,
                    not custom_ok,
                )
        except Exception as exc:
            logger.warning("Failed loading layered cache '%s': %s", slug, exc)

    # Fetch point_group definitions from HoYoLAB static API
    api_url = POINT_GROUP_API.format(map_id=mid)
    try:
        req = urllib.request.Request(api_url, headers=HTTP_HEADERS)
        with urllib.request.urlopen(req, timeout=15) as resp:
            payload = json.loads(resp.read().decode("utf-8"))
    except Exception as exc:
        logger.warning("Could not fetch layered map metadata for '%s': %s", slug, exc)
        return None

    groups = (payload.get("data") or {}).get("list") or []
    tasks: list[tuple[int, int, str, str, dict[str, Any]]] = []
    for g in groups:
        gid = int(g.get("id") or 0)
        for f in g.get("floors") or []:
            ov = f.get("overlay") or {}
            if ov.get("url"):
                tasks.append(
                    (
                        gid,
                        int(f.get("id") or 0),
                        str(f.get("floor_name") or ""),
                        str(f.get("floor_name_short") or ""),
                        ov,
                    )
                )

    if not tasks and not custom_entries:
        tmp_meta = meta_path.with_name(f"{meta_path.stem}.tmp.json")
        tmp_meta.write_text(
            json.dumps(
                {
                    "map_version": map_version,
                    "custom_sig": custom_sig,
                    "scale": scale,
                    "floors": [],
                }
            ),
            encoding="utf-8",
        )
        os.replace(tmp_meta, meta_path)
        return None

    logger.info("Downloading %d layered floor overlays for '%s' (%s)...", len(tasks), slug, zstr)

    def _fetch_one(
        item: tuple[int, int, str, str, dict[str, Any]],
    ) -> tuple[int, int, str, str, float, float, float, float, Any] | None:
        gid, fid, fname, fshort, ov = item
        try:
            req = urllib.request.Request(str(ov["url"]), headers=HTTP_HEADERS)
            with urllib.request.urlopen(req, timeout=15) as resp:
                raw = resp.read()
        except Exception as exc:
            logger.warning("Layer overlay fetch failed (floor %s): %s", fid, exc)
            return None
        img = cv2.imdecode(np.frombuffer(raw, np.uint8), cv2.IMREAD_UNCHANGED)
        if img is None or img.ndim < 3 or img.shape[2] < 4:
            return None
        oh, ow = img.shape[:2]
        ys, xs = np.where(img[:, :, 3] > 32)
        if len(xs) < 64:
            return None
        cx0, cx1 = int(xs.min()), int(xs.max()) + 1
        cy0, cy1 = int(ys.min()), int(ys.max()) + 1
        lx, ly, rx, ry = float(ov["l_x"]), float(ov["l_y"]), float(ov["r_x"]), float(ov["r_y"])
        tlx = lx + (cx0 / float(ow)) * (rx - lx)
        trx = lx + (cx1 / float(ow)) * (rx - lx)
        tly = ly + (cy0 / float(oh)) * (ry - ly)
        try_ = ly + (cy1 / float(oh)) * (ry - ly)
        crop = img[cy0:cy1, cx0:cx1]
        w2 = max(12, int(round(crop.shape[1] * scale)))
        h2 = max(12, int(round(crop.shape[0] * scale)))
        sm = cv2.resize(crop, (w2, h2), interpolation=cv2.INTER_AREA)
        return (gid, fid, fname, fshort, tlx, tly, trx, try_, sm)

    fetched: list[tuple[int, int, str, str, float, float, float, float, Any]] = []
    if tasks:
        with ThreadPoolExecutor(max_workers=12) as pool:
            for res in pool.map(_fetch_one, tasks):
                if res is not None:
                    fetched.append(res)

    existing_names = {item[2].strip().lower() for item in fetched if item[2]}
    if custom_entries:
        fetched.extend(_load_custom_layer_tuples(custom_entries, existing_names, scale))

    if not fetched:
        logger.warning("No usable layered floor overlays fetched for '%s'", slug)
        return None

    sizes = [(item[8].shape[1], item[8].shape[0]) for item in fetched]
    atlas_w, atlas_h, positions = _pack_shelf_rects(sizes)
    atlas_rgba = np.zeros((atlas_h, atlas_w, 4), dtype=np.uint8)
    floor_meta: list[dict[str, Any]] = []
    for (gid, fid, fname, fshort, tlx, tly, trx, try_, sm), (ax, ay) in zip(fetched, positions):
        ah, aw = sm.shape[:2]
        atlas_rgba[ay : ay + ah, ax : ax + aw] = sm
        floor_meta.append(
            {
                "group_id": gid,
                "floor_id": fid,
                "floor_name": fname,
                "floor_short": fshort,
                "lx": round(tlx, 2),
                "ly": round(tly, 2),
                "rx": round(trx, 2),
                "ry": round(try_, 2),
                "atlas_rect": [ax, ay, aw, ah],
            }
        )

    meta = {
        "map_version": map_version,
        "custom_sig": custom_sig,
        "scale": scale,
        "atlas_size": [atlas_w, atlas_h],
        "floors": floor_meta,
    }
    tmp_png = atlas_path.with_name(f"{atlas_path.stem}.tmp.png")
    if not cv2.imwrite(str(tmp_png), atlas_rgba):
        raise RuntimeError(f"Failed to write temporary layered atlas {tmp_png}")
    os.replace(tmp_png, atlas_path)
    tmp_meta = meta_path.with_name(f"{meta_path.stem}.tmp.json")
    tmp_meta.write_text(json.dumps(meta), encoding="utf-8")
    os.replace(tmp_meta, meta_path)

    logger.info(
        "Built layered atlas '%s' (%s): %d floors (%dx%d)",
        slug,
        zstr,
        len(floor_meta),
        atlas_w,
        atlas_h,
    )
    return _layers_from_atlas(map_cfg, meta, atlas_rgba)


class LayeredReferenceCache:
    """Thread-safe LRU cache of LayeredMapReference instances keyed by `(slug, zoom)`."""

    def __init__(self, maxsize: int = 3) -> None:
        self.maxsize = max(1, int(maxsize))
        self._lock = threading.Lock()
        self._entries: dict[tuple[str, int], LayeredMapReference | None] = {}
        self._order: list[tuple[str, int]] = []

    def get(
        self, map_cfg: dict[str, Any], force_rebuild: bool = False
    ) -> LayeredMapReference | None:
        key = (str(map_cfg["slug"]), int(map_cfg.get("max_cached_zoom", map_cfg["min_zoom"])))
        if not force_rebuild:
            with self._lock:
                if key in self._entries:
                    self._order.remove(key)
                    self._order.append(key)
                    return self._entries[key]

        ref = build_or_load_layered_reference(map_cfg, force_rebuild=force_rebuild)
        with self._lock:
            self._entries[key] = ref
            if key in self._order:
                self._order.remove(key)
            self._order.append(key)
            while len(self._order) > self.maxsize:
                old = self._order.pop(0)
                self._entries.pop(old, None)
        return ref
