"""Stitched HoYoLAB map reference loader, version-aware CV tile cache, and LRU store."""

from __future__ import annotations

from collections import OrderedDict
from collections.abc import Mapping
from concurrent.futures import ThreadPoolExecutor, as_completed
import json
import logging
import math
import os
from pathlib import Path
import threading
from typing import Any
import urllib.error
import urllib.request

REPO_ROOT = Path(__file__).resolve().parents[2]
MAPS_REF_PATH = REPO_ROOT / "data" / "ref" / "maps.ref.json"
CV_CACHE_DIR = REPO_ROOT / ".tmp" / "map_cv_cache"
TILE_CDN_BASE = "https://act-webstatic.hoyoverse.com/map_manage/map"
HTTP_HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
    "Referer": "https://act.hoyolab.com/",
    "Origin": "https://act.hoyolab.com",
}
CACHE_MAX_ERROR_RATIO = 0.02
logger = logging.getLogger("live_map_sync.overlay")


def zoom_label(z: int) -> str:
    """Format a HoYoLAB zoom integer (e.g. -2 -> 'N2', 0 -> 'P0')."""
    return ("N" if z < 0 else "P") + str(abs(z))


def bgr_color_consistent(tmpl: Any, patch: Any, max_mad: float = 32.0, max_ch: float = 42.0) -> bool:
    """Reject cross-biome BGR NCC false locks where mean color/brightness diverges sharply."""
    import numpy as np

    if tmpl.shape != patch.shape or tmpl.size == 0:
        return False
    mad = float(np.abs(tmpl.astype(np.float32) - patch.astype(np.float32)).mean())
    if mad > max_mad:
        return False
    ch_diff = float(np.max(np.abs(tmpl.mean(axis=(0, 1)) - patch.mean(axis=(0, 1)))))
    return ch_diff <= max_ch


def cache_meta_status(meta_keys: Mapping[str, Any], map_version: str) -> str:
    """Classify cached npz metadata against expected `map_version`.

    Returns:
        "ok": stored version matches expected `map_version`.
        "legacy": npz lacks `map_version` (safe to upgrade metadata in-place).
        "stale": stored `map_version` differs from expected `map_version`.
    """
    if "map_version" not in meta_keys:
        return "legacy"
    raw = meta_keys["map_version"]
    if hasattr(raw, "item"):
        raw = raw.item()
    if isinstance(raw, bytes):
        raw = raw.decode("utf-8", errors="replace")
    stored = str(raw).strip()
    if not stored:
        return "legacy"
    expected = str(map_version).strip()
    if expected and stored != expected:
        return "stale"
    return "ok"


def load_maps_metadata() -> dict[str, Any]:
    """Load slim HoYoLAB map metadata from data/ref/maps.ref.json."""
    if not MAPS_REF_PATH.exists():
        raise FileNotFoundError(f"Missing map metadata at {MAPS_REF_PATH}.")
    return json.loads(MAPS_REF_PATH.read_text(encoding="utf-8"))


def map_by_slug_or_id(maps_doc: dict[str, Any], token: str) -> dict[str, Any]:
    """Resolve a map entry by numeric ID string or slug."""
    maps = maps_doc.get("maps") or {}
    tok = str(token).strip().lower()
    if tok in maps:
        return maps[tok]
    for m in maps.values():
        if str(m.get("slug", "")).lower() == tok:
            return m
    available = ", ".join(sorted(m["slug"] for m in maps.values()))
    raise ValueError(f"Unknown map '{token}'. Available: {available}")


def find_nearest_anchor(map_cfg: dict[str, Any], x: float, y: float) -> str:
    """Return the nearest HoYoLAB named region/anchor to coordinates (x, y)."""
    best = ""
    best_dist = float("inf")

    def walk(node: dict[str, Any]) -> None:
        nonlocal best, best_dist
        lx, rx = float(node.get("l_x", 0)), float(node.get("r_x", 0))
        ly, ry = float(node.get("l_y", 0)), float(node.get("r_y", 0))
        cx, cy = (lx + rx) * 0.5, (ly + ry) * 0.5
        inside = min(lx, rx) <= x <= max(lx, rx) and min(ly, ry) <= y <= max(ly, ry)
        d = math.hypot(x - cx, y - cy) * (0.25 if inside else 1.0)
        if d < best_dist:
            best_dist = d
            best = str(node.get("name") or "")
        for ch in node.get("children") or []:
            walk(ch)

    for anc in map_cfg.get("anchors") or []:
        walk(anc)
    return best


def window_variance(
    s1: Any, s2: Any, y0: int, x0: int, rh: int, rw: int, th: int, tw: int
) -> Any:
    """Compute exact per-window variance via precomputed integral2 images."""
    sub1 = s1[y0 : y0 + rh + 1, x0 : x0 + rw + 1]
    sub2 = s2[y0 : y0 + rh + 1, x0 : x0 + rw + 1]
    area = float(tw * th)
    sum1 = sub1[th:, tw:] - sub1[:-th, tw:] - sub1[th:, :-tw] + sub1[:-th, :-tw]
    sum2 = sub2[th:, tw:] - sub2[:-th, tw:] - sub2[th:, :-tw] + sub2[:-th, :-tw]
    return (sum2 / area) - (sum1 / area) ** 2


# Backward-compatible alias for callers importing `_window_variance`.
_window_variance = window_variance


class CVReference:
    """Stitched offline map canvas + precomputed CLAHE pyramid for fast template alignment."""

    def __init__(
        self,
        map_cfg: dict[str, Any],
        image_bgr: Any,
        min_tx: int,
        min_ty: int,
        scale: float,
    ) -> None:
        import cv2

        self.map_cfg = map_cfg
        self.slug = str(map_cfg["slug"])
        self.map_id = int(map_cfg["id"])
        self.origin_x = float(map_cfg["origin"][0])
        self.origin_y = float(map_cfg["origin"][1])
        self.image_bgr = image_bgr
        self.height, self.width = image_bgr.shape[:2]
        self.min_tx = min_tx
        self.min_ty = min_ty
        self.scale = scale

        self.clahe = cv2.createCLAHE(clipLimit=2.5, tileGridSize=(8, 8))
        gray = cv2.cvtColor(image_bgr, cv2.COLOR_BGR2GRAY)
        self.ref_clahe = self.clahe.apply(gray)
        self.coarse_factor = 0.20 if max(self.width, self.height) >= 3000 else 0.40
        cw = max(64, int(round(self.width * self.coarse_factor)))
        ch = max(64, int(round(self.height * self.coarse_factor)))
        self.ref_coarse = cv2.resize(self.ref_clahe, (cw, ch), interpolation=cv2.INTER_AREA)
        self.ref_clahe_s1, self.ref_clahe_s2 = cv2.integral2(
            self.ref_clahe, sdepth=cv2.CV_64F, sqdepth=cv2.CV_64F
        )
        self.ref_coarse_s1, self.ref_coarse_s2 = cv2.integral2(
            self.ref_coarse, sdepth=cv2.CV_64F, sqdepth=cv2.CV_64F
        )

    def ho_to_ref(self, x: float, y: float) -> tuple[float, float]:
        """Convert HoYoLAB (x_pos, y_pos) into stitched reference pixel coordinates."""
        rx = (x + self.origin_x) * self.scale - self.min_tx * 256.0
        ry = (y + self.origin_y) * self.scale - self.min_ty * 256.0
        return rx, ry

    def ref_to_ho(self, rx: float, ry: float) -> tuple[float, float]:
        """Convert stitched reference pixel coordinates back to HoYoLAB (x_pos, y_pos)."""
        x = (rx + self.min_tx * 256.0) / self.scale - self.origin_x
        y = (ry + self.min_ty * 256.0) / self.scale - self.origin_y
        return x, y

    def crop_preview(
        self, x: float, y: float, size: int = 180, radius_px: int = 160
    ) -> Any:
        """Return a Pillow RGB preview crop centered on HoYoLAB (x, y) with a target crosshair."""
        import cv2
        import numpy as np
        from PIL import Image, ImageDraw

        rx, ry = self.ho_to_ref(x, y)
        cx, cy = int(round(rx)), int(round(ry))
        canvas = np.full((radius_px * 2, radius_px * 2, 3), (20, 26, 38), dtype=np.uint8)
        sx0 = max(0, cx - radius_px)
        sy0 = max(0, cy - radius_px)
        sx1 = min(self.width, cx + radius_px)
        sy1 = min(self.height, cy + radius_px)
        if sx1 > sx0 and sy1 > sy0:
            dx0 = sx0 - (cx - radius_px)
            dy0 = sy0 - (cy - radius_px)
            canvas[dy0 : dy0 + (sy1 - sy0), dx0 : dx0 + (sx1 - sx0)] = self.image_bgr[
                sy0:sy1, sx0:sx1
            ]
        rgb = cv2.cvtColor(canvas, cv2.COLOR_BGR2RGB)
        img = Image.fromarray(rgb).resize((size, size), Image.Resampling.BILINEAR)
        draw = ImageDraw.Draw(img)
        mid = size // 2
        draw.ellipse((mid - 11, mid - 11, mid + 11, mid + 11), outline="#f7db94", width=2)
        draw.line((mid - 18, mid, mid - 6, mid), fill="#f7db94", width=2)
        draw.line((mid + 6, mid, mid + 18, mid), fill="#f7db94", width=2)
        draw.line((mid, mid - 18, mid, mid - 6), fill="#f7db94", width=2)
        draw.line((mid, mid + 6, mid, mid + 18), fill="#f7db94", width=2)
        return img


def _download_tile_bgr(
    map_id: int, map_version: str, zstr: str, tx: int, ty: int
) -> tuple[int, int, Any, str]:
    """Download one HoYoLAB WebP map tile and return (tx, ty, tile_bgr_or_None, status)."""
    import cv2
    import numpy as np

    url = f"{TILE_CDN_BASE}/{map_id}/{map_version}/{tx}_{ty}_{zstr}.webp"
    req = urllib.request.Request(url, headers=HTTP_HEADERS)
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            raw = resp.read()
    except urllib.error.HTTPError as exc:
        if exc.code == 404:
            return tx, ty, None, "missing"
        logger.warning("Tile HTTP %s for %s", exc.code, url)
        return tx, ty, None, "error"
    except Exception as exc:
        logger.warning("Tile fetch error for %s: %s", url, exc)
        return tx, ty, None, "error"

    arr = np.frombuffer(raw, dtype=np.uint8)
    tile = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    if tile is None:
        logger.warning("Tile decode error for %s", url)
        return tx, ty, None, "error"
    if float(tile.std()) < 1.2:
        return tx, ty, None, "empty"
    return tx, ty, tile, "ok"


def _write_npz_atomic(
    npz_path: Path,
    min_tx: int,
    min_ty: int,
    map_version: str,
    tiles_ok: int,
    tiles_error: int,
) -> None:
    """Atomically write cache metadata `.npz` via a `*_tmp.npz` sibling file."""
    import numpy as np

    # np.savez_compressed appends '.npz' if missing, so keep the '.npz' suffix on tmp_path.
    tmp_npz = npz_path.with_name(f"{npz_path.stem}_tmp.npz")
    np.savez_compressed(
        str(tmp_npz),
        min_tx=np.array(min_tx, dtype=np.int32),
        min_ty=np.array(min_ty, dtype=np.int32),
        map_version=np.array(str(map_version)),
        tiles_ok=np.array(tiles_ok, dtype=np.int32),
        tiles_error=np.array(tiles_error, dtype=np.int32),
    )
    os.replace(tmp_npz, npz_path)


def build_or_load_cv_reference(
    map_cfg: dict[str, Any], force_rebuild: bool = False
) -> CVReference:
    """Load cached stitched map canvas or rebuild from HoYoLAB CDN tiles when missing/stale."""
    import cv2
    import numpy as np

    slug = str(map_cfg["slug"])
    mid = int(map_cfg["id"])
    z = int(map_cfg.get("max_cached_zoom", map_cfg["min_zoom"]))
    zstr = zoom_label(z)
    scale = float(2 ** z)
    map_version = str(map_cfg.get("map_version") or "")

    CV_CACHE_DIR.mkdir(parents=True, exist_ok=True)
    png_path = CV_CACHE_DIR / f"{slug}_{zstr}.png"
    npz_path = CV_CACHE_DIR / f"{slug}_{zstr}.npz"

    if png_path.exists() and npz_path.exists() and not force_rebuild:
        with np.load(str(npz_path), allow_pickle=False) as meta:
            meta_dict = {k: meta[k] for k in meta.files}
        status = cache_meta_status(meta_dict, map_version)
        if status == "stale":
            logger.warning(
                "CV cache '%s' (%s) is stale (map_version changed to %s); rebuilding...",
                slug,
                zstr,
                map_version,
            )
        else:
            image_bgr = cv2.imread(str(png_path), cv2.IMREAD_COLOR)
            if image_bgr is not None:
                min_tx = int(meta_dict["min_tx"])
                min_ty = int(meta_dict["min_ty"])
                if status == "legacy" and map_version:
                    try:
                        _write_npz_atomic(
                            npz_path,
                            min_tx=min_tx,
                            min_ty=min_ty,
                            map_version=map_version,
                            tiles_ok=-1,
                            tiles_error=0,
                        )
                        logger.info(
                            "Upgraded legacy CV cache metadata '%s' (%s) with map_version=%s",
                            slug,
                            zstr,
                            map_version,
                        )
                    except Exception as exc:
                        logger.warning(
                            "Could not upgrade legacy CV cache metadata '%s': %s", slug, exc
                        )
                logger.info(
                    "Loaded cached CV reference '%s' (%s) from %s", slug, zstr, png_path.name
                )
                return CVReference(map_cfg, image_bgr, min_tx, min_ty, scale)

    if not map_version:
        raise RuntimeError(f"Missing map_version for '{slug}' in {MAPS_REF_PATH}.")

    w, h = int(map_cfg["total_size"][0]), int(map_cfg["total_size"][1])
    px = int((map_cfg.get("padding") or [0, 0])[0])
    py = int((map_cfg.get("padding") or [0, 0])[1])
    min_active_x = max(0, px)
    max_active_x = min(w, w - px) if px > 0 else w
    min_active_y = max(0, py)
    max_active_y = min(h, h - py) if py > 0 else h
    cols = math.ceil((w * scale) / 256.0)
    rows = math.ceil((h * scale) / 256.0)
    margin = 256.0 / scale

    coords: list[tuple[int, int]] = []
    for ty in range(rows):
        y0, y1 = (ty * 256.0) / scale, ((ty + 1) * 256.0) / scale
        if (px > 0 or py > 0) and (y1 < min_active_y - margin or y0 > max_active_y + margin):
            continue
        for tx in range(cols):
            x0, x1 = (tx * 256.0) / scale, ((tx + 1) * 256.0) / scale
            if (px > 0 or py > 0) and (x1 < min_active_x - margin or x0 > max_active_x + margin):
                continue
            coords.append((tx, ty))

    logger.info("Downloading %d HoYoLAB tiles for '%s' (%s)...", len(coords), slug, zstr)
    print(
        f"Downloading {len(coords)} HoYoLAB tiles into .tmp/map_cv_cache/ "
        f"for '{slug}' ({zstr})..."
    )
    tiles: list[tuple[int, int, Any]] = []
    tiles_error = 0
    with ThreadPoolExecutor(max_workers=12) as pool:
        futs = [
            pool.submit(_download_tile_bgr, mid, map_version, zstr, tx, ty)
            for tx, ty in coords
        ]
        for fut in as_completed(futs):
            tx, ty, tile, status = fut.result()
            if status == "error":
                tiles_error += 1
            elif tile is not None:
                tiles.append((tx, ty, tile))

    logger.info(
        "Fetched %d/%d usable tiles for '%s' (%s) (errors=%d)",
        len(tiles),
        len(coords),
        slug,
        zstr,
        tiles_error,
    )
    if not tiles:
        logger.error("Failed to download any tiles for '%s' (%s)", slug, zstr)
        raise RuntimeError(f"Failed to download any tiles for '{slug}' ({zstr}).")

    min_tx = min(t[0] for t in tiles)
    max_tx = max(t[0] for t in tiles)
    min_ty = min(t[1] for t in tiles)
    max_ty = max(t[1] for t in tiles)

    canvas_w = (max_tx - min_tx + 1) * 256
    canvas_h = (max_ty - min_ty + 1) * 256
    canvas = np.full((canvas_h, canvas_w, 3), (20, 26, 38), dtype=np.uint8)
    for tx, ty, tile in tiles:
        x0 = (tx - min_tx) * 256
        y0 = (ty - min_ty) * 256
        th, tw = tile.shape[:2]
        canvas[y0 : y0 + th, x0 : x0 + tw] = tile

    if len(coords) > 0 and tiles_error > CACHE_MAX_ERROR_RATIO * len(coords):
        logger.warning(
            "Skipping cache write for '%s' (%s): %d/%d tile errors exceed %.0f%% threshold",
            slug,
            zstr,
            tiles_error,
            len(coords),
            CACHE_MAX_ERROR_RATIO * 100.0,
        )
    else:
        tmp_png = png_path.with_name(f"{png_path.stem}.tmp.png")
        if not cv2.imwrite(str(tmp_png), canvas):
            raise RuntimeError(f"Failed to write temporary CV canvas to {tmp_png}")
        os.replace(tmp_png, png_path)
        _write_npz_atomic(
            npz_path,
            min_tx=min_tx,
            min_ty=min_ty,
            map_version=map_version,
            tiles_ok=len(tiles),
            tiles_error=tiles_error,
        )

    return CVReference(map_cfg, canvas, min_tx, min_ty, scale)


class ReferenceCache:
    """Thread-safe in-memory LRU cache of CVReference instances keyed by (slug, zoom)."""

    def __init__(self, maxsize: int = 3) -> None:
        self.maxsize = max(1, int(maxsize))
        self._lock = threading.Lock()
        self._entries: OrderedDict[tuple[str, int], CVReference] = OrderedDict()

    def get(self, map_cfg: dict[str, Any], force_rebuild: bool = False) -> CVReference:
        """Return a cached CVReference or load/build it outside the cache lock."""
        key = (str(map_cfg["slug"]), int(map_cfg.get("max_cached_zoom", map_cfg["min_zoom"])))
        if not force_rebuild:
            with self._lock:
                ref = self._entries.get(key)
                if ref is not None:
                    self._entries.move_to_end(key)
                    return ref

        ref = build_or_load_cv_reference(map_cfg, force_rebuild=force_rebuild)
        with self._lock:
            self._entries[key] = ref
            self._entries.move_to_end(key)
            while len(self._entries) > self.maxsize:
                self._entries.popitem(last=False)
        return ref
