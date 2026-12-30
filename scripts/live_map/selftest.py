"""Offline synthetic self-tests for MinimapTracker and M-map fallback guards."""

from __future__ import annotations

import math
import time

from .layers import FloorOverlay, LayeredMapReference
from .minimap import MinimapTracker
from .reference import load_maps_metadata, map_by_slug_or_id
from .screen_classifier import ScreenClassifier, classify_ocr_regions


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
    orig_layered_u = tracker.layered_ref
    try:
        tracker.layered_ref = None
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
        tracker.layered_ref = orig_layered_u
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

    # Reject local follow-up after an unconfirmed global match (< 0.55)
    tracker.force_relock()
    tracker._m_map_unconfirmed = True
    tracker.map_aligner.last_box = (10.0, 10.0, 100.0, 80.0)
    orig_match2 = tracker.map_aligner.match_frame
    orig_layered = tracker.layered_ref
    try:
        tracker.layered_ref = None
        tracker.map_aligner.match_frame = lambda *_a, **_kw: {
            "locked": True,
            "score": 0.50,
            "mode": "local",
            "M": np.array([[1.0, 0.0, 0.0], [0.0, 1.0, 0.0]], dtype=np.float64),
        }
        m_patch_cy = m_patch.copy()
        m_patch_cy[int(m_patch.shape[0] * 0.49) : int(m_patch.shape[0] * 0.54), int(m_patch.shape[1] * 0.95) : int(m_patch.shape[1] * 0.98)] = (240, 215, 70)
        r_reject_loc = tracker.track_full_map_frame(m_patch_cy, force=True)
        ok_reject_loc = (not r_reject_loc.get("locked")) and tracker.map_aligner.last_box is None
    finally:
        tracker.map_aligner.match_frame = orig_match2
        tracker.layered_ref = orig_layered
    print(
        f"  [{'PASS' if ok_reject_loc else 'FAIL'}] m_map_unconfirmed_local_reject: "
        f"locked={r_reject_loc.get('locked')} box={tracker.map_aligner.last_box}"
    )

    # Offline synthetic layered/underground map test (M-map + minimap global/local)
    rng_ug = np.random.default_rng(99)
    ug_bgr = np.full((240, 240, 3), (22, 28, 40), dtype=np.uint8)
    for _ in range(180):
        px = int(rng_ug.integers(15, 225))
        py = int(rng_ug.integers(15, 225))
        rad = int(rng_ug.integers(5, 16))
        col = (int(rng_ug.integers(60, 220)), int(rng_ug.integers(110, 230)), int(rng_ug.integers(30, 160)))
        cv2.circle(ug_bgr, (px, py), rad, col, -1)
    ug_rgba = np.dstack([ug_bgr, np.full((240, 240), 255, dtype=np.uint8)])
    ug_clahe = ref.clahe.apply(cv2.cvtColor(ug_bgr, cv2.COLOR_BGR2GRAY))
    ug_floor = FloorOverlay(
        floor_id=99901,
        group_id=999,
        floor_name="Synth Cavern",
        floor_short="B2",
        lx=-5200.0,
        ly=-8400.0,
        rx=-4240.0,
        ry=-7440.0,
        ax=20,
        ay=20,
        aw=240,
        ah=240,
        img_bgr=ug_bgr,
        gray_clahe=ug_clahe,
        mask=np.full((240, 240), 255, dtype=np.uint8),
    )
    ug_sm_bgr = np.full((60, 60, 3), (38, 42, 48), dtype=np.uint8)
    rng_sm = np.random.default_rng(777)
    for _ in range(18):
        px = int(rng_sm.integers(8, 52))
        py = int(rng_sm.integers(8, 52))
        rad = int(rng_sm.integers(3, 9))
        col = (int(rng_sm.integers(140, 245)), int(rng_sm.integers(90, 210)), int(rng_sm.integers(60, 180)))
        cv2.circle(ug_sm_bgr, (px, py), rad, col, -1)
    ug_sm_rgba = np.dstack([ug_sm_bgr, np.full((60, 60), 255, dtype=np.uint8)])
    ug_sm_clahe = ref.clahe.apply(cv2.cvtColor(ug_sm_bgr, cv2.COLOR_BGR2GRAY))
    ug_floor_sm = FloorOverlay(
        floor_id=9902,
        group_id=999,
        floor_name="Synth Cavern B1",
        floor_short="B1",
        lx=-6240.0,
        rx=-6000.0,
        ly=-8000.0,
        ry=-7760.0,
        ax=280,
        ay=20,
        aw=60,
        ah=60,
        img_bgr=ug_sm_bgr,
        gray_clahe=ug_sm_clahe,
        mask=np.full((60, 60), 255, dtype=np.uint8),
    )
    ug_atlas = np.zeros((280, 360, 4), dtype=np.uint8)
    ug_atlas[20:260, 20:260] = ug_rgba
    ug_atlas[20:80, 280:340] = ug_sm_rgba
    synth_layered = LayeredMapReference(cfg, ref.scale, [ug_floor, ug_floor_sm], ug_atlas)

    ug_tracker = MinimapTracker(cfg, ref=ref, layered_ref=synth_layered)
    # Build synthetic underground M-map frame with ug_floor centered inside a 640x400 viewport
    ug_frame = np.full((400, 640, 3), (18, 22, 30), dtype=np.uint8)
    ug_frame[80:320, 200:440] = ug_bgr
    ug_frame[:48, :] = 16
    ug_frame[348:, :] = 16
    ug_frame[:, :76] = 16
    ug_frame[:, 564:] = 16
    r_ug_m = ug_tracker.track_full_map_frame(ug_frame, force=True)
    # Also test high-zoom (rel=3.5) M-map matching when right-edge cyan layer switcher is active
    ug_hi_frame = np.full((400, 640, 3), (18, 22, 30), dtype=np.uint8)
    ug_hi_frame[:48, :] = 16
    ug_hi_frame[348:, :] = 16
    ug_hi_frame[:, :76] = 16
    ug_hi_frame[95:305, 215:425] = cv2.resize(ug_floor_sm.img_bgr, (210, 210), interpolation=cv2.INTER_LINEAR)
    ug_hi_frame[int(400 * 0.49) : int(400 * 0.54), int(640 * 0.95) : int(640 * 0.98)] = (240, 215, 70)
    ug_b3_frame = ug_frame.copy()
    ug_b3_frame[int(400 * 0.56) : int(400 * 0.60), int(640 * 0.95) : int(640 * 0.98)] = (240, 215, 70)
    ug_tracker.last_state = {**ug_tracker.last_state, "x": -6120.0, "y": -7880.0}
    r_ug_hi = ug_tracker.track_full_map_frame(ug_hi_frame, force=True)
    ok_ug_m = (
        bool(r_ug_m.get("locked"))
        and r_ug_m.get("mode") == "m_map"
        and r_ug_m.get("layer") == "Synth Cavern"
        and abs(float(r_ug_m["x"]) - (-4720.0)) < 18.0
        and abs(float(r_ug_m["y"]) - (-7920.0)) < 18.0
        and MinimapTracker.has_layered_map_switcher(ug_hi_frame)
        and MinimapTracker.has_layered_map_switcher(ug_b3_frame)
        and (not MinimapTracker.has_layered_map_switcher(ug_frame))
        and bool(r_ug_hi.get("locked"))
        and r_ug_hi.get("layer") == "Synth Cavern B1"
    )
    print(
        f"  [{'PASS' if ok_ug_m else 'FAIL'}] synth_layered_m_map: "
        f"locked={r_ug_m.get('locked')} layer={r_ug_m.get('layer')} "
        f"xy=({r_ug_m.get('x')},{r_ug_m.get('y')}) score={r_ug_m.get('score')}"
    )

    # Synthetic underground minimap crop inside Synth Cavern
    ug_patch = ug_bgr[90:150, 90:150]
    ug_crop = cv2.resize(ug_patch, (220, 220), interpolation=cv2.INTER_LINEAR)
    cv2.fillConvexPoly(ug_crop, tri, (255, 220, 40))
    ug_tracker.force_relock()
    ug_tracker.m_hint_xy = ref.ho_to_ref(-4720.0, -7920.0)
    ug_tracker.m_hint_floor_id = None
    ug_tracker.m_hint_time = time.monotonic()
    ug_tracker.m_hint_pending = True
    r_ug_mseed = ug_tracker.track_crop(ug_crop, require_arrow=True)
    ug_tracker.force_relock()
    r_ug_mini = ug_tracker.track_crop(ug_crop, require_arrow=True)
    bright_fake = np.full((48, 48, 3), (210, 220, 230), dtype=np.uint8)
    bright_fake[:24, :24] = (170, 185, 195)
    _, fl_fake_bgr, _, _, _ = synth_layered.match_minimap_global_bgr(bright_fake, [16, 20])
    _, fl_sp23_bgr, _, _, _ = synth_layered.match_minimap_global_bgr(
        cv2.resize(ug_bgr[100:123, 100:123], (48, 48), interpolation=cv2.INTER_AREA),
        [16, 19, 14, 23],
    )
    # Synthetic edge-only floor with alpha=0 moat must be rejected by alpha coverage mask
    moat_bgr = ug_bgr.copy()
    moat_rgba = ug_rgba.copy()
    moat_rgba[:, :, 3] = 0
    moat_rgba[110:120, 110:120, 3] = 255
    moat_floor = FloorOverlay(
        floor_id=9998,
        group_id=999,
        floor_name="Synth Moat",
        floor_short="M",
        lx=ug_floor.lx,
        rx=ug_floor.rx,
        ly=ug_floor.ly,
        ry=ug_floor.ry,
        ax=20,
        ay=20,
        aw=240,
        ah=240,
        img_bgr=moat_bgr,
        gray_clahe=ug_clahe,
        mask=moat_rgba[:, :, 3],
    )
    moat_atlas = ug_atlas.copy()
    moat_atlas[20:260, 20:260] = moat_rgba
    moat_ref = LayeredMapReference(cfg, ref.scale, [moat_floor], moat_atlas)
    sc_moat, _, _, _, _, _ = moat_ref.match_minimap_local(
        ug_patch,
        cv2.cvtColor(ug_patch, cv2.COLOR_BGR2GRAY),
        -4720.0,
        -7920.0,
        [24, 30],
        [16, 20],
        ref.clahe,
    )
    ok_ug_mini = (
        bool(r_ug_mseed.get("locked"))
        and r_ug_mseed.get("layer") == "Synth Cavern"
        and bool(r_ug_mini.get("locked"))
        and r_ug_mini.get("mode") == "minimap"
        and r_ug_mini.get("layer") == "Synth Cavern"
        and abs(float(r_ug_mini["x"]) - (-4720.0)) < 18.0
        and abs(float(r_ug_mini["y"]) - (-7920.0)) < 18.0
        and fl_fake_bgr is None
        and fl_sp23_bgr is not None
        and sc_moat < 0.0
    )
    print(
        f"  [{'PASS' if ok_ug_mini else 'FAIL'}] synth_layered_minimap: "
        f"locked={r_ug_mini.get('locked')} layer={r_ug_mini.get('layer')} "
        f"xy=({r_ug_mini.get('x')},{r_ug_mini.get('y')}) score={r_ug_mini.get('score')}"
    )

    # Non-M-map UI pause & M-map UI resume guard
    m_ui = m_patch.copy()
    mh, mw = m_ui.shape[:2]
    cv2.circle(m_ui, (int(mw * 0.028), int(mh * 0.948)), 10, (235, 235, 235), -1)
    cv2.circle(m_ui, (int(mw * 0.964), int(mh * 0.043)), 10, (235, 235, 235), -1)
    cv2.line(m_ui, (int(mw * 0.025), int(mh * 0.42)), (int(mw * 0.025), int(mh * 0.56)), (225, 225, 225), 2)
    m_ui_drawer = m_ui.copy()
    m_ui_drawer[: int(mh * 0.12), int(mw * 0.72) :] = (58, 50, 44)
    m_ui_drawer[int(mh * 0.12) : int(mh * 0.86), int(mw * 0.72) :] = (216, 229, 236)
    m_ui_drawer[int(mh * 0.86) :, int(mw * 0.72) :] = (58, 50, 44)
    m_ui_slate_drawer = m_ui.copy()
    m_ui_slate_drawer[:, int(mw * 0.72) :] = (76, 62, 54)
    enhance_hud = m_ui_drawer.copy()
    cv2.line(enhance_hud, (int(mw * 0.025), int(mh * 0.40)), (int(mw * 0.025), int(mh * 0.58)), (235, 235, 235), 7)
    menu_frame = np.full((600, 960, 3), 48, dtype=np.uint8)
    menu_frame[80:520, 140:820] = 195
    tracker.force_relock()
    r_not_m = tracker.track_full_map_frame(menu_frame, force=True, require_m_ui=True)
    orig_m_probe = tracker.map_aligner.match_frame
    orig_l_probe = tracker.layered_ref
    try:
        tracker.layered_ref = None
        tracker.map_aligner.match_frame = lambda *_a, **_kw: {"locked": False, "score": 0.4}
        r_m_miss = tracker.track_full_map_frame(m_ui, force=True, require_m_ui=True)
    finally:
        tracker.map_aligner.match_frame = orig_m_probe
        tracker.layered_ref = orig_l_probe
    r_res_m = tracker.track_full_map_frame(m_ui, force=True, require_m_ui=True)
    ok_m_gate = (
        (not MinimapTracker.is_m_map_screen(menu_frame))
        and (not MinimapTracker.is_m_map_screen(enhance_hud))
        and MinimapTracker.is_m_map_screen(m_ui)
        and MinimapTracker.is_m_map_screen(m_ui_drawer)
        and MinimapTracker.is_m_map_screen(m_ui_slate_drawer)
        and (not tracker._m_map_biome_consistent(np.full((120, 180, 3), (40, 160, 40), dtype=np.uint8), [2500, 500, 400, 250]))
        and (not r_not_m.get("locked"))
        and r_not_m.get("status") == "paused_ui"
        and r_not_m.get("reason") == "not_m_map"
        and (not r_m_miss.get("locked"))
        and r_m_miss.get("reason") == "m_map_unconfirmed"
        and r_m_miss.get("screen") == "m_map"
        and bool(r_res_m.get("locked"))
        and r_res_m.get("mode") == "m_map"
    )
    print(
        f"  [{'PASS' if ok_m_gate else 'FAIL'}] m_map_ui_pause_and_resume: "
        f"non_m={r_not_m.get('status')}/{r_not_m.get('reason')} resumed={r_res_m.get('status')}"
    )

    # Sustained non-openworld minimap misses pause cleanly and resume on open-world terrain
    tracker.force_relock()
    noise_arrow = rng.integers(0, 256, (220, 220, 3), dtype=np.uint8)
    cv2.fillConvexPoly(noise_arrow, tri, (255, 220, 40))
    tracker.track_crop(noise_arrow, require_arrow=True)
    tracker.last_global_attempt = 0.0
    r_now = tracker.track_crop(noise_arrow, require_arrow=True)
    tracker.last_state = {**tracker.last_state, "screen": "domain", "screen_label": "Domain"}
    r_ow_keep = tracker.track_crop(noise_arrow, require_arrow=True, update_paused_state=False)
    saved_screen = tracker.last_state.get("screen")
    tracker.last_global_attempt = 0.0
    r_ow_res = tracker.track_crop(synth, require_arrow=True)
    ok_ow_gate = (
        (not r_now.get("locked"))
        and r_now.get("status") == "paused_ui"
        and r_now.get("reason") == "not_openworld"
        and r_ow_keep.get("screen") == "domain"
        and saved_screen == "domain"
        and bool(r_ow_res.get("locked"))
        and r_ow_res.get("mode") == "minimap"
    )
    print(
        f"  [{'PASS' if ok_ow_gate else 'FAIL'}] openworld_pause_and_resume: "
        f"paused={r_now.get('status')}/{r_now.get('reason')} resumed={r_ow_res.get('status')}"
    )

    # Cold-start global city-zoom BGR relock (no m_hint_xy)
    tracker.force_relock()
    tracker.last_city_global_attempt = 0.0
    r_city_g = tracker.track_crop(synth_city, require_arrow=True)
    err_cg = 999.0
    if r_city_g.get("locked"):
        rxc, ryc = ref.ho_to_ref(r_city_g["x"], r_city_g["y"])
        err_cg = math.hypot(rxc - city_rx, ryc - city_ry)
    a_bgr = np.full((14, 14, 3), (80, 140, 90), dtype=np.uint8)
    b_bgr = np.full((14, 14, 3), (210, 195, 165), dtype=np.uint8)
    ok_city_g = (
        bool(r_city_g.get("locked"))
        and r_city_g.get("status") == "tracking_global"
        and tracker.last_match_mode == "bgr"
        and err_cg < 3.0
        and MinimapTracker._bgr_color_consistent(a_bgr, a_bgr)
        and (not MinimapTracker._bgr_color_consistent(a_bgr, b_bgr))
    )
    print(
        f"  [{'PASS' if ok_city_g else 'FAIL'}] synth_city_global_bgr: "
        f"status={r_city_g.get('status')} mode={tracker.last_match_mode} "
        f"err_ref={err_cg:.2f}px score={r_city_g.get('score')}"
    )

    # Single local miss with fresh M-hint must NOT trigger premature Step 2.5 cross-map jump
    tracker.force_relock()
    tracker.track_crop(synth, require_arrow=True)
    tracker.m_hint_xy = (city_rx, city_ry)
    tracker.m_hint_box = (city_rx - 220.0, city_ry - 140.0, 440.0, 280.0)
    tracker.m_hint_time = time.monotonic()
    tracker.m_hint_pending = False
    orig_mhint = tracker._match_m_hint
    try:
        tracker._match_m_hint = lambda *_a, **_kw: (0.68, (city_rx, city_ry), 14, "bgr")
        r_miss1 = tracker.track_crop(noise_arrow, require_arrow=True)
    finally:
        tracker._match_m_hint = orig_mhint
    ok_mhint_guard = (
        (not r_miss1.get("locked"))
        and r_miss1.get("status") == "searching"
        and tracker.local_misses == 1
    )
    print(
        f"  [{'PASS' if ok_mhint_guard else 'FAIL'}] single_miss_mhint_guard: "
        f"status={r_miss1.get('status')} misses={tracker.local_misses}"
    )

    # UI screen classification rules + tracker paused screen_label propagation + Domain HUD guard
    cls_cases = [
        ("Pyro / Hu Tao", "Attributes Weapons Artifacts Constellation Talents Profile", "", "", "character", "Character"),
        ("Anemo / Vesna", "Attributes Weapons Artifacts", "", "", "character", "Character"),
        ("Burst", "Talent Info Skill Attributes", "", "", "character", "Character"),
        ("", "1-Hit 2-Hit 3-Hit 4-Hit", "2-Hit DMG 4-Hit DMG Required Materials", "", "character", "Character"),
        ("Plan 1", "Set Type (Prioritize 4-Piece)", "", "", "character", "Character"),
        ("Compare", "", "", "Anemo DMG Increases Swirl", "character", "Character"),
        ("Compare", "+16", "", "Mastery+16 ATK+1836", "character", "Character"),
        ("Weapons Weapons 94/2000", "Lv. 90", "Strong-Willed", "ld Charged\nfter a\nis in the", "inventory", "Inventory"),
        ("Inventory / Artifacts", "Sort Filter", "", "", "inventory", "Inventory"),
        ("Storage Device Capacity: 1/30 In ventory", "", "Material - Raw Meat", "", "inventory", "Inventory"),
        ("Character Development Items", "", "", "", "inventory", "Inventory"),
        ("Shop Notices", "UID: 800000001 Adventure Rank 60 World Level 9", "", "", "paimon_menu", "Paimon Menu"),
        ("Party Setup", "Deploy", "", "", "party_setup", "Party Setup"),
        ("Pai-ty Setup", "* Odette Lv. 90", "", "", "party_setup", "Party Setup"),
        ("Level Elemental Res'", "Lv. 90 Lv. 80 Lv. 60", "", "Yanfei Details", "party_setup", "Party Setup"),
        ("Level Elemental Resonarre", "Lv. 90 Lv. 80 Lv. 70", "", "Yanfei Details", "party_setup", "Party Setup"),
        ("", "", "Current Realm Layout", "", "serenitea_pot", "Serenitea Pot"),
        ("Creation / Convert Wood", "Converting Birch", "", "", "serenitea_pot", "Serenitea Pot"),
        ("", "", "Crafting Perform", "Probability of Bonus Production", "crafting", "Crafting Bench"),
        ("", "Experience\nCommissions\nDomains\nEnemies\nGuide", "", "", "adventurer_handbook", "Adventurer Handbook"),
        ("In Progress", "Commission Quests", "", "", "quests", "Quests"),
        ("Qty. 1140/2600", "Chicken-Mushroom", "Proficiency: 5/5", "", "cooking", "Cooking"),
        ("Craft 77/200", "Condensed..", "Crafting Materials", "", "crafting", "Crafting Bench"),
        ("Craf t View Characters 260626", "", "Use Shivada Jade Sliver x3", "Character Selection Anastasya Craft", "crafting", "Crafting Bench"),
        ("View Characters 260326", "Calculate: Unselected", "Craftable Amo", "Character Selection Anastasya Craft", "crafting", "Crafting Bench"),
        ("Forge", "Forge Queue", "", "", "forging", "Forging"),
        ("Challenge in Progress", "", "", "", "domain", "Domain"),
        ("Settings", "Controls Graphics Audio Language", "", "", "settings", "Settings"),
        ("Wish", "Shop Details History", "", "", "wish", "Wish"),
        ("Wis + 91 0", "Character Event Probability 5—star event-en", "", "", "wish", "Wish"),
        ("Auto Review Hide", "", "", "", "dialogue", "Dialogue"),
        ("", "", "Katheryne\nGoodbye.", "", "dialogue", "Dialogue"),
        ("Domain Entrance", "Domain of Blessing: Unyielding IV", "", "", "domain", "Domain"),
        ("", "Opponents Defeated: 0/4", "", "", "domain", "Domain"),
        ("0 04:46", "OpponentSDefeated: 216", "", "", "domain", "Domain"),
        ("0 04:44", "O pgnerits Defeated: 2/6", "", "", "domain", "Domain"),
        ("", "Opponents Pefeated.", "", "", "domain", "Domain"),
        ("", "", "Use Condensed Resin Continue Challenge Leave Domain", "", "domain", "Domain"),
        ("Genius Invokation TCG", "", "", "", "tcg", "Genius Invokation TCG"),
        ("", "", "", "Shooting Range", "shooting_range", "Shooting Range"),
        ("", "", "", "Switch to aiming mode", "shooting_range", "Shooting Range"),
        ("Edge of Survival", "Hammer and Anvil", "", "", "edge_of_survival", "Edge of Survival"),
        ("80067", "", "Current Realm Highest Adeptal Companions Hos", "ts 'rust Rank Floating Abode 15690 0", "serenitea_pot", "Serenitea Pot"),
        ("80067", "", "Current Rea Highest Ade Luxury Companions", "Floating Abo 15690 ayoutS Energy Rapk Bonus", "serenitea_pot", "Serenitea Pot"),
        ("Realm Music", "", "Successfully switched tune", "", "serenitea_pot", "Serenitea Pot"),
        ("", "Follow Columbina Please head to Teyvat", "Tubby", "", "serenitea_pot", "Serenitea Pot"),
        ("", "", "START GAME CLICK TO BEGIN", "", "login_screen", "Login Screen"),
        ("", "", "Asia User", "", "login_screen", "Login Screen"),
        ("", "Fulguri Tugari", "66.5% Tugarin DMG Required Materials Required 114158/30000", "Aiming Mode", "character", "Character"),
    ]
    ok_rules = (
        all(
            classify_ocr_regions(top_t, nav_t, ctr_t, party_t) == (sid, slbl)
            for top_t, nav_t, ctr_t, party_t, sid, slbl in cls_cases
        )
        and classify_ocr_regions("https://act.hoyolab.com/ys", "", "", "Odette\nVes") is None
        and classify_ocr_regions("", "", "", "ld Charged\nfter a\nis in the") is None
        and classify_ocr_regions("", "", "", "Aiming Mode Charged Attack") is None
        and classify_ocr_regions("", "", "", "Odette\nAnastasya\nPrune\nVes") is None
        and classify_ocr_regions("The Cat's Tail: Genius Invokation TCG 80/200 Floor 8", "", "", "") is None
        and classify_ocr_regions("Act 6", "The Cats Tail: Genius Invokation TCG", "", "") is None
        and classify_ocr_regions("Stellar Reunion Time Remaining: 7 day(s)", "", "Reunion Homeward Path", "") is None
        and classify_ocr_regions("Shooting Range", "", "", "Teleport") is None
        and classify_ocr_regions("00:38", "Knock the Jack Frost Time Remaining: 38s Abandon Challenge", "", "") is None
    )
    # Synthetic Domain HUD (corners + textured stone arena, no zoom slider) must NOT match is_m_map_screen
    domain_hud = np.full((600, 960, 3), 24, dtype=np.uint8)
    domain_hud[70:530, 120:840] = (92, 86, 78)
    cv2.circle(domain_hud, (26, 568), 10, (235, 235, 235), -1)
    cv2.circle(domain_hud, (925, 26), 10, (235, 235, 235), -1)
    cv2.rectangle(domain_hud, (860, 550), (925, 575), (235, 235, 235), -1)
    domain_hud[255:268, 16:34] = 225  # tiny horizontal dot, not vertical slider
    mock_clf = ScreenClassifier(
        ocr_fn=lambda _c, _b: ("Pyro / Mavuika", "Attributes\nConstellation\nTalents", "", "")
    )
    scr_tracker = MinimapTracker(cfg, ref=ref, layered_ref=None, screen_classifier=mock_clf)
    r_scr = scr_tracker.track_full_map_frame(menu_frame, force=True, require_m_ui=True)
    dom_clf = ScreenClassifier(ocr_fn=lambda _c, _b: ("Domain Entrance", "Ley Line Disorder", "", ""))
    dom_tracker = MinimapTracker(cfg, ref=ref, layered_ref=None, screen_classifier=dom_clf)
    r_dom = dom_tracker.track_full_map_frame(domain_hud, force=True, require_m_ui=True)
    unk_clf = ScreenClassifier(ocr_fn=lambda _c, _b: ("Some Future Screen", "", "", ""))
    unk_tracker = MinimapTracker(cfg, ref=ref, layered_ref=None, screen_classifier=unk_clf)
    r_unk = unk_tracker.track_full_map_frame(menu_frame, force=True, require_m_ui=True)
    # In-domain exploration minimap (has cyan arrow + Leave Door / Disorder top-left badges)
    dom_tl = np.full((440, 440, 3), 38, dtype=np.uint8)
    for cx, cy in ((75, 58), (53, 165)):
        cv2.circle(dom_tl, (cx, cy), 22, (42, 46, 56), -1)
        cv2.rectangle(dom_tl, (cx - 8, cy - 11), (cx + 8, cy + 11), (235, 235, 235), -1)
    bright_tl = np.full((440, 440, 3), 240, dtype=np.uint8)
    r_dom_mini = dom_tracker.track_crop(synth, require_arrow=True, top_left_bgr=dom_tl, win_h=1600)
    r_dom_no_arrow = dom_tracker.track_crop(
        np.full((220, 220, 3), 75, dtype=np.uint8), require_arrow=True, top_left_bgr=dom_tl, win_h=1600
    )
    r_dom_vfx = dom_tracker.track_crop(synth, require_arrow=True, top_left_bgr=bright_tl, win_h=1600)
    dom_tracker.track_crop(np.full((220, 220, 3), 18, dtype=np.uint8), require_arrow=True)
    r_dom_exit = dom_tracker.track_crop(synth, require_arrow=True, top_left_bgr=bright_tl, win_h=1600)
    # Pausing into instanced Shooting Range must clear stale local tracking + M-hint anchor
    sr_clf = ScreenClassifier(ocr_fn=lambda _c, _b: ("", "", "", "Switch to aiming mcde"))
    sr_tracker = MinimapTracker(cfg, ref=ref, layered_ref=None, screen_classifier=sr_clf)
    sr_tracker.track_crop(synth, require_arrow=True)
    sr_tracker.m_hint_pending = True
    r_sr_pause = sr_tracker.classify_paused_frame(menu_frame, keep_reason="not_openworld")
    ok_sr_clear = (
        r_sr_pause.get("screen") == "shooting_range"
        and sr_tracker.last_ref_xy is None
        and (not sr_tracker.m_hint_pending)
    )
    ok_scr = (
        ok_rules
        and ok_sr_clear
        and (not MinimapTracker.is_m_map_screen(domain_hud))
        and MinimapTracker.is_domain_top_left(dom_tl, 1600)
        and (not MinimapTracker.is_domain_top_left(bright_tl, 1600))
        and (not r_scr.get("locked"))
        and r_scr.get("status") == "paused_ui"
        and r_scr.get("screen") == "character"
        and r_scr.get("screen_label") == "Character"
        and (not r_dom.get("locked"))
        and r_dom.get("screen") == "domain"
        and r_dom.get("screen_label") == "Domain"
        and (not r_unk.get("locked"))
        and r_unk.get("status") == "paused_ui"
        and r_unk.get("screen") == "unlabeled"
        and r_unk.get("screen_label") == "Unlabeled"
        and (not r_dom_mini.get("locked"))
        and r_dom_mini.get("reason") == "domain_hud"
        and r_dom_mini.get("screen") == "domain"
        and r_dom_mini.get("screen_label") == "Domain"
        and (not r_dom_no_arrow.get("locked"))
        and r_dom_no_arrow.get("reason") == "domain_hud"
        and (not r_dom_vfx.get("locked"))
        and r_dom_vfx.get("reason") == "domain_hud"
        and bool(r_dom_exit.get("locked"))
    )
    print(
        f"  [{'PASS' if ok_scr else 'FAIL'}] ui_screen_classifier: "
        f"rules={ok_rules} screen={r_scr.get('screen')}/{r_dom.get('screen')}/{r_dom_mini.get('reason')}"
    )

    # Far cross-continent global M-map hit (< 0.66, > 2500 units away) must hold as unconfirmed instead of jumping
    far_tracker = MinimapTracker(cfg, ref=ref, layered_ref=None)
    far_tracker.last_ho_xy = (-11000.0, -3500.0)
    far_rx, far_ry = ref.ho_to_ref(2000.0, -3500.0)
    far_x0 = max(0, min(ref.width - 400, int(round(far_rx)) - 200))
    far_y0 = max(0, min(ref.height - 280, int(round(far_ry)) - 140))
    far_frame = cv2.resize(
        ref.image_bgr[far_y0 : far_y0 + 280, far_x0 : far_x0 + 400],
        (960, 600),
        interpolation=cv2.INTER_LINEAR,
    )
    far_tracker.map_aligner.match_frame = lambda *_a, **_kw: {
        "locked": True,
        "mode": "global",
        "score": 0.61,
        "scale": 1.0,
        "M": np.array([[1.0, 0.0, 480.0 - far_rx], [0.0, 1.0, 300.0 - far_ry]], dtype=np.float64),
        "ref_box": [float(far_x0), float(far_y0), 400.0, 280.0],
    }
    r_far = far_tracker.track_full_map_frame(far_frame, force=True, require_m_ui=False)
    ok_far_jump = (not r_far.get("locked")) and r_far.get("reason") == "m_map_unconfirmed"
    print(
        f"  [{'PASS' if ok_far_jump else 'FAIL'}] m_map_far_jump_guard: "
        f"locked={r_far.get('locked')} reason={r_far.get('reason')}"
    )

    # Single miss while underground must NOT drop immediately onto overlapping surface terrain
    cav_tracker = MinimapTracker(cfg, ref=ref, layered_ref=moat_ref)
    cav_tracker.track_crop(synth, require_arrow=True)
    cav_tracker.active_floor_id = 9001
    cav_tracker.active_floor_name = "Synth Cavern"
    cav_tracker.last_match_mode = "bgr"
    cav_tracker.local_misses = 0
    moat_ref.match_minimap_local = lambda *_a, **_kw: (0.1, None, 0.0, 0.0, 23, "bgr")
    r_cav1 = cav_tracker.track_crop(synth, require_arrow=True)
    held_floor = cav_tracker.active_floor_id == 9001
    r_cav2 = cav_tracker.track_crop(synth, require_arrow=True)
    ok_cav_hold = (
        (not r_cav1.get("locked"))
        and r_cav1.get("status") == "searching"
        and held_floor
        and cav_tracker.local_misses == 0  # reset after tick 2 surface transition
        and bool(r_cav2.get("locked"))
        and cav_tracker.active_floor_id is None
    )
    print(
        f"  [{'PASS' if ok_cav_hold else 'FAIL'}] cavern_1miss_hold: "
        f"t1={r_cav1.get('status')}/held={held_floor} t2_locked={r_cav2.get('locked')}"
    )

    # Login screen bar guard (reject bright menus with white corner icons) + OCR typo tolerance
    login_fake = np.full((600, 960, 3), 65, dtype=np.uint8)
    login_fake[int(600 * 0.89) : int(600 * 0.95), int(960 * 0.03) : int(960 * 0.07)] = 250
    login_fake[int(600 * 0.89) : int(600 * 0.95), int(960 * 0.93) : int(960 * 0.97)] = 250
    login_fake[int(600 * 0.825) : int(600 * 0.885), int(960 * 0.93) : int(960 * 0.97)] = 250
    bright_menu_fake = login_fake.copy()
    bright_menu_fake[int(600 * 0.88) : int(600 * 0.94), int(960 * 0.39) : int(960 * 0.61)] = 235
    ocr_typo_hit = classify_ocr_regions("", "", "Asia TART GAME CUCK TO BEGIN", "")
    const_hit = classify_ocr_regions("", "Constellation Lv. 1", "", "")
    art_det_hit = classify_ocr_regions("", "", "", "Artifact Details Bonus")
    ok_login_guard = (
        ScreenClassifier._is_login_screen(login_fake)
        and (not ScreenClassifier._is_login_screen(bright_menu_fake))
        and ocr_typo_hit == ("login_screen", "Login Screen")
        and const_hit == ("character", "Character")
        and art_det_hit == ("character", "Character")
    )
    print(
        f"  [{'PASS' if ok_login_guard else 'FAIL'}] login_guard_and_ocr_typo: "
        f"dark_ok={ScreenClassifier._is_login_screen(login_fake)} "
        f"bright_rej={not ScreenClassifier._is_login_screen(bright_menu_fake)} ocr={ocr_typo_hit}"
    )

    # Low-score anchor hysteresis must suppress 1-tick flapping but allow 2-hit/high-score/teleport switches
    anc_tr = MinimapTracker(cfg, ref=ref, layered_ref=None)
    anc_tr.last_ho_xy = (0.0, 0.0)
    a0 = anc_tr._stabilize_anchor("Region A", 0.0, 0.0, 0.40)
    a1 = anc_tr._stabilize_anchor("Region B", 20.0, 0.0, 0.41)
    a2 = anc_tr._stabilize_anchor("Region B", 25.0, 0.0, 0.41)
    a3 = anc_tr._stabilize_anchor("Region C", 30.0, 0.0, 0.62)
    a4 = anc_tr._stabilize_anchor("Region D", 900.0, 0.0, 0.40)
    ok_anc_hyst = (a0, a1, a2, a3, a4) == ("Region A", "Region A", "Region B", "Region C", "Region D")
    print(
        f"  [{'PASS' if ok_anc_hyst else 'FAIL'}] anchor_hysteresis: "
        f"seq={(a0, a1, a2, a3, a4)}"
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
        and ok_reject_loc
        and ok_ug_m
        and ok_ug_mini
        and ok_m_gate
        and ok_ow_gate
        and ok_city_g
        and ok_mhint_guard
        and ok_far_jump
        and ok_cav_hold
        and ok_login_guard
        and ok_anc_hyst
        and ok_scr
    )
    return 0 if all_ok else 1
