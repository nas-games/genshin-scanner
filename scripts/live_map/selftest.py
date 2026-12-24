"""Offline synthetic self-tests for MinimapTracker and M-map fallback guards."""

from __future__ import annotations

import math

from .minimap import MinimapTracker
from .reference import load_maps_metadata, map_by_slug_or_id


def run_tracker_self_test() -> int:
    """Offline synthetic verification of MinimapTracker (<3px error, heading <15°, guards)."""
    import cv2
    import numpy as np

    maps_doc = load_maps_metadata()
    cfg = map_by_slug_or_id(maps_doc, "teyvat")
    tracker = MinimapTracker(cfg)
    ref = tracker.ref

    # Pick a textured Sumeru / Liyue location and synthesize a 220x220 minimap crop
    gt_rx, gt_ry = 2822.0, 3671.0
    half_ref = 33
    patch = ref.image_bgr[
        int(gt_ry - half_ref) : int(gt_ry + half_ref),
        int(gt_rx - half_ref) : int(gt_rx + half_ref),
    ]
    synth = cv2.resize(patch, (220, 220), interpolation=cv2.INTER_LINEAR)

    # Draw a bright cyan triangle pointing ~45° (NE) at center (110, 110)
    tri = np.array([[124, 96], [102, 108], [112, 118]], dtype=np.int32)
    cv2.fillConvexPoly(synth, tri, (255, 220, 40))

    tracker.force_relock()
    res = tracker.track_crop(synth, require_arrow=True)
    ok_pos = False
    err_ref = 999.0
    if res.get("locked"):
        rx_est, ry_est = ref.ho_to_ref(res["x"], res["y"])
        err_ref = math.hypot(rx_est - gt_rx, ry_est - gt_ry)
        ok_pos = err_ref < 3.0
    hdg = res.get("heading")
    ok_hdg = hdg is not None and min(abs(hdg - 45.0), 360.0 - abs(hdg - 45.0)) < 15.0
    print(
        f"  [{'PASS' if ok_pos else 'FAIL'}] synth_global: "
        f"locked={res.get('locked')} err_ref={err_ref:.2f}px score={res.get('score')}"
    )
    print(f"  [{'PASS' if ok_hdg else 'FAIL'}] synth_heading: heading={hdg} (expected ~45.0°)")

    # Local tracking follow-up shifted by (3, -2) ref px
    gt_rx2, gt_ry2 = gt_rx + 3.0, gt_ry - 2.0
    patch2 = ref.image_bgr[
        int(gt_ry2 - half_ref) : int(gt_ry2 + half_ref),
        int(gt_rx2 - half_ref) : int(gt_rx2 + half_ref),
    ]
    synth2 = cv2.resize(patch2, (220, 220), interpolation=cv2.INTER_LINEAR)
    cv2.fillConvexPoly(synth2, tri, (255, 220, 40))
    res2 = tracker.track_crop(synth2, require_arrow=True)
    err_loc = 999.0
    if res2.get("locked"):
        rx2, ry2 = ref.ho_to_ref(res2["x"], res2["y"])
        err_loc = math.hypot(rx2 - gt_rx2, ry2 - gt_ry2)
    ok_loc = res2.get("status") == "tracking_local" and err_loc < 3.0
    print(
        f"  [{'PASS' if ok_loc else 'FAIL'}] synth_local: "
        f"status={res2.get('status')} err_ref={err_loc:.2f}px score={res2.get('score')}"
    )

    # Reject solid dark & random noise
    rng = np.random.default_rng(7)
    tracker.force_relock()
    r_dark = tracker.track_crop(np.full((220, 220, 3), 24, dtype=np.uint8), require_arrow=True)
    r_noise = tracker.track_crop(
        rng.integers(0, 256, (220, 220, 3), dtype=np.uint8), require_arrow=False
    )
    ok_neg = (not r_dark.get("locked")) and (not r_noise.get("locked"))
    print(
        f"  [{'PASS' if ok_neg else 'FAIL'}] reject_non_map: "
        f"dark={r_dark.get('status')} noise={r_noise.get('status')}"
    )

    # Dark textured minimap WITH cyan player arrow must NOT be rejected as a loading screen (B4)
    dark_crop = np.clip(synth.astype(np.float32) * 0.22, 0, 255).astype(np.uint8)
    cv2.fillConvexPoly(dark_crop, tri, (255, 220, 40))
    tracker.force_relock()
    r_dark_arrow = tracker.track_crop(dark_crop, require_arrow=True)
    ok_dark_arrow = r_dark_arrow.get("reason") != "loading_screen"
    print(
        f"  [{'PASS' if ok_dark_arrow else 'FAIL'}] dark_crop_with_arrow_not_loading: "
        f"status={r_dark_arrow.get('status')} reason={r_dark_arrow.get('reason')}"
    )

    # Synthetic full in-game M-map view fallback test
    m_cx, m_cy = int(ref.width * 0.48), int(ref.height * 0.46)
    m_hw, m_hh = 480, 300
    m_patch = ref.image_bgr[m_cy - m_hh : m_cy + m_hh, m_cx - m_hw : m_cx + m_hw].copy()
    m_patch[:60, :] = 18
    m_patch[534:, :] = 18
    m_patch[:, :96] = 18
    m_patch[:, 864:] = 18
    tracker.force_relock()
    r_mmap = tracker.track_full_map_frame(m_patch, force=True)
    err_m = 999.0
    if r_mmap.get("locked"):
        rx_m, ry_m = ref.ho_to_ref(r_mmap["x"], r_mmap["y"])
        err_m = math.hypot(rx_m - m_cx, ry_m - m_cy)
    ok_mmap = (
        bool(r_mmap.get("locked"))
        and r_mmap.get("mode") == "m_map"
        and r_mmap.get("view") == "m_map_center"
        and err_m < 3.0
    )
    print(
        f"  [{'PASS' if ok_mmap else 'FAIL'}] synth_m_map: "
        f"mode={r_mmap.get('mode')} view={r_mmap.get('view')} "
        f"err_ref={err_m:.2f}px score={r_mmap.get('score')}"
    )

    # Unconfirmed global M-map match (< 0.55) must NOT publish or overwrite m_hint_xy (B6)
    tracker.force_relock()
    orig_match = tracker.map_aligner.match_frame
    try:
        tracker.map_aligner.match_frame = lambda *_a, **_kw: {
            "locked": True,
            "score": 0.50,
            "mode": "global",
            "M": np.array([[1.0, 0.0, 0.0], [0.0, 1.0, 0.0]], dtype=np.float64),
        }
        r_unconf = tracker.track_full_map_frame(m_patch, force=True)
        ok_unconf = (
            (not r_unconf.get("locked"))
            and r_unconf.get("reason") == "m_map_unconfirmed"
            and tracker.m_hint_xy is None
        )
    finally:
        tracker.map_aligner.match_frame = orig_match
    print(
        f"  [{'PASS' if ok_unconf else 'FAIL'}] m_map_global_unconfirmed: "
        f"locked={r_unconf.get('locked')} reason={r_unconf.get('reason')} "
        f"hint={tracker.m_hint_xy}"
    )

    # Right-hand waypoint description drawer open test (must stay locked on same center)
    m_panel = m_patch.copy()
    m_panel[:, int(m_panel.shape[1] * 0.745) :] = (220, 230, 236)
    r_panel = tracker.track_full_map_frame(m_panel, force=True)
    err_p = 999.0
    if r_panel.get("locked"):
        rx_p, ry_p = ref.ho_to_ref(r_panel["x"], r_panel["y"])
        err_p = math.hypot(rx_p - m_cx, ry_p - m_cy)
    ok_panel = bool(r_panel.get("locked")) and r_panel.get("mode") == "m_map" and err_p < 3.0
    print(
        f"  [{'PASS' if ok_panel else 'FAIL'}] synth_m_map_right_panel: "
        f"mode={r_panel.get('mode')} err_ref={err_p:.2f}px score={r_panel.get('score')}"
    )

    # M-map -> open-world minimap reference seed test (stale pre-teleport last_ref_xy)
    tracker.last_ref_xy = (gt_rx, gt_ry)
    seed_rx, seed_ry = float(m_cx + 80), float(m_cy - 50)
    seed_half = 30
    seed_patch = ref.image_bgr[
        int(seed_ry - seed_half) : int(seed_ry + seed_half),
        int(seed_rx - seed_half) : int(seed_rx + seed_half),
    ]
    synth_seed = cv2.resize(seed_patch, (220, 220), interpolation=cv2.INTER_LINEAR)
    cv2.fillConvexPoly(synth_seed, tri, (255, 220, 40))
    r_mseed = tracker.track_crop(synth_seed, require_arrow=True)
    err_ms = 999.0
    if r_mseed.get("locked"):
        rx_s, ry_s = ref.ho_to_ref(r_mseed["x"], r_mseed["y"])
        err_ms = math.hypot(rx_s - seed_rx, ry_s - seed_ry)
    ok_mseed = (
        bool(r_mseed.get("locked"))
        and r_mseed.get("status") == "tracking_m_seed"
        and err_ms < 3.0
    )
    print(
        f"  [{'PASS' if ok_mseed else 'FAIL'}] synth_m_to_minimap_seed: "
        f"status={r_mseed.get('status')} err_ref={err_ms:.2f}px score={r_mseed.get('score')}"
    )

    # Loading screen ignore test (must pause cleanly AND preserve remembered M destination)
    tracker.track_full_map_frame(m_patch, force=True)
    white_load = np.full((600, 960, 3), 248, dtype=np.uint8)
    white_load[275:325, 280:680] = 160
    white_load[510:555, 220:740] = 150
    dark_load = np.full((600, 960, 3), (32, 28, 28), dtype=np.uint8)
    dark_load[275:325, 280:680] = 220
    dark_load[510:555, 220:740] = 200
    r_wl = tracker.track_full_map_frame(white_load, force=True)
    r_dl = tracker.track_full_map_frame(dark_load, force=True)
    ok_load = (
        (not r_wl.get("locked"))
        and r_wl.get("status") == "paused_ui"
        and r_wl.get("reason") == "loading_screen"
        and (not r_dl.get("locked"))
        and r_dl.get("status") == "paused_ui"
        and r_dl.get("reason") == "loading_screen"
        and tracker.m_hint_xy is not None
        and tracker.m_hint_pending is True
    )
    print(
        f"  [{'PASS' if ok_load else 'FAIL'}] synth_loading_screen: "
        f"white={r_wl.get('reason')} dark={r_dl.get('reason')} hint_kept={tracker.m_hint_pending}"
    )

    # M-map -> city-zoomed (~0.36x) BGR minimap seed test (stale pre-teleport last_ref_xy)
    tracker.last_ref_xy = (gt_rx, gt_ry)
    city_rx, city_ry = float(m_cx + 40), float(m_cy + 30)
    city_half = 12
    city_patch = ref.image_bgr[
        int(city_ry - city_half) : int(city_ry + city_half),
        int(city_rx - city_half) : int(city_rx + city_half),
    ]
    synth_city = cv2.resize(city_patch, (220, 220), interpolation=cv2.INTER_LINEAR)
    cv2.fillConvexPoly(synth_city, tri, (255, 220, 40))
    r_city = tracker.track_crop(synth_city, require_arrow=True)
    err_city = 999.0
    if r_city.get("locked"):
        rx_c, ry_c = ref.ho_to_ref(r_city["x"], r_city["y"])
        err_city = math.hypot(rx_c - city_rx, ry_c - city_ry)
    ok_city = (
        bool(r_city.get("locked"))
        and r_city.get("status") == "tracking_m_seed"
        and tracker.last_match_mode == "bgr"
        and err_city < 3.0
    )
    print(
        f"  [{'PASS' if ok_city else 'FAIL'}] synth_m_to_city_seed: "
        f"status={r_city.get('status')} mode={tracker.last_match_mode} "
        f"err_ref={err_city:.2f}px score={r_city.get('score')}"
    )

    all_ok = (
        ok_pos
        and ok_hdg
        and ok_loc
        and ok_neg
        and ok_dark_arrow
        and ok_mmap
        and ok_unconf
        and ok_panel
        and ok_mseed
        and ok_load
        and ok_city
    )
    return 0 if all_ok else 1
