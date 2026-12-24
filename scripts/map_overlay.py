#!/usr/bin/env python3
"""Passive Windows Screen-Overlay Companion for manually marking Genshin Impact in-game map pins.

Shared CV primitives (CVReference, MapAligner, tile cache) live in `scripts/live_map/`.
Note: `data/accounts/<slug>/overrides/map-markers.source.json` currently has no automated
producer/schema in this repo, and `--include-official-category` (`include_official_label`) is
reserved for a future HoYoLAB marker pipeline.

Safety: 100% passive screen capture + transparent click-through overlay.
Never reads game memory, never injects code, and never sends synthetic clicks/keys to the game.
"""

from __future__ import annotations

import argparse
import ctypes
from datetime import datetime, timezone
import json
import math
from pathlib import Path
import sys
import threading
import time
from typing import Any

REPO_ROOT = Path(__file__).resolve().parent.parent
SCRIPTS_DIR = Path(__file__).resolve().parent
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

from live_map.aligner import MapAligner, run_aligner_self_test  # noqa: E402
from live_map.reference import CVReference, CV_CACHE_DIR, HTTP_HEADERS  # noqa: E402
from live_map.reference import MAPS_REF_PATH, TILE_CDN_BASE, _window_variance  # noqa: E402
from live_map.reference import build_or_load_cv_reference, find_nearest_anchor  # noqa: E402
from live_map.reference import load_maps_metadata, map_by_slug_or_id, zoom_label  # noqa: E402
from live_map.window import GameWindowLocator, enable_dpi_awareness  # noqa: E402

# Backward-compatible export for callers invoking map_overlay.run_self_test().
run_self_test = run_aligner_self_test

ACCOUNTS_DIR = REPO_ROOT / "data" / "accounts"

# Win32 extended window style constants
GWL_EXSTYLE = -20
WS_EX_LAYERED = 0x00080000
WS_EX_TRANSPARENT = 0x00000020
WS_EX_TOPMOST = 0x00000008
WS_EX_NOACTIVATE = 0x08000000
WS_EX_TOOLWINDOW = 0x00000080

# Virtual key codes for global hotkeys
VK_F6 = 0x75
VK_F7 = 0x76
VK_F8 = 0x77
VK_F9 = 0x78
VK_F10 = 0x79
VK_F11 = 0x7A
VK_F12 = 0x7B

TRANSPARENT_KEY = "#010101"

__all__ = [
    "CVReference",
    "CV_CACHE_DIR",
    "HTTP_HEADERS",
    "MAPS_REF_PATH",
    "MapAligner",
    "OverlayApp",
    "TILE_CDN_BASE",
    "_window_variance",
    "build_or_load_cv_reference",
    "find_nearest_anchor",
    "load_account_targets",
    "load_maps_metadata",
    "map_by_slug_or_id",
    "mark_target_completed",
    "relaunch_elevated",
    "run_self_test",
    "zoom_label",
]


def load_account_targets(
    account: str,
    map_cfg: dict[str, Any],
    include_official_label: int | None = None,
) -> list[dict[str, Any]]:
    """Load pending custom markers for `account` & `map_cfg` directly from overrides.

    Note: `include_official_label` is reserved and currently ignored.
    """
    _ = include_official_label
    mid = int(map_cfg["id"])
    src_path = ACCOUNTS_DIR / account / "overrides" / "map-markers.source.json"
    doc = json.loads(src_path.read_text(encoding="utf-8")) if src_path.exists() else {}

    targets: list[dict[str, Any]] = []
    for m in doc.get("custom_markers") or []:
        if int(m.get("map_id", -1)) != mid or m.get("completed"):
            continue
        targets.append({
            "id": str(m.get("id") or ""),
            "kind": "custom",
            "title": str(m.get("title") or "Custom Pin"),
            "category": str(m.get("category") or "custom"),
            "x": float(m["x"]),
            "y": float(m["y"]),
            "color": str(m.get("color") or "#f7db94"),
            "notes": str(m.get("notes") or ""),
        })
    return targets


def mark_target_completed(account: str, map_id: int, target: dict[str, Any]) -> None:
    """Persist completion directly into data/accounts/<slug>/overrides/map-markers.source.json."""
    src_path = ACCOUNTS_DIR / account / "overrides" / "map-markers.source.json"
    if src_path.exists():
        data = json.loads(src_path.read_text(encoding="utf-8"))
    else:
        data = {"completed_official": {}, "custom_markers": [], "routes": []}

    if target["kind"] == "custom":
        for m in data.get("custom_markers") or []:
            if str(m.get("id")) == target["id"]:
                m["completed"] = True
                break
    else:
        mid_str = str(map_id)
        co = data.setdefault("completed_official", {})
        cur = set(int(x) for x in (co.get(mid_str) or []))
        cur.add(int(target["id"]))
        co[mid_str] = sorted(cur)

    data["updated_at"] = datetime.now(timezone.utc).isoformat()
    src_path.parent.mkdir(parents=True, exist_ok=True)
    with src_path.open("w", encoding="utf-8", newline="\n") as fh:
        json.dump(data, fh, indent=2, ensure_ascii=False)
        fh.write("\n")


def make_window_clickthrough(hwnd: int) -> None:
    """Apply Win32 WS_EX_LAYERED | WS_EX_TRANSPARENT | WS_EX_TOPMOST | WS_EX_NOACTIVATE."""
    if sys.platform != "win32":
        return
    user32 = ctypes.windll.user32
    style = user32.GetWindowLongW(hwnd, GWL_EXSTYLE)
    style |= WS_EX_LAYERED | WS_EX_TRANSPARENT | WS_EX_TOPMOST | WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW
    user32.SetWindowLongW(hwnd, GWL_EXSTYLE, style)


class OverlayApp:
    """Transparent click-through overlay with Guided Queue, All-in-Viewport, and Corner Card."""

    def __init__(
        self,
        account: str,
        initial_map: str,
        include_official_label: int | None,
        demo: bool,
    ) -> None:
        import tkinter as tk

        self.tk = tk
        self.account = account
        self.demo = demo
        self.include_official_label = include_official_label
        self.maps_doc = load_maps_metadata()
        self.map_order = sorted(self.maps_doc["maps"].values(), key=lambda m: int(m["id"]))
        self.map_cfg = map_by_slug_or_id(self.maps_doc, initial_map)
        self.map_idx = next(
            (i for i, m in enumerate(self.map_order) if m["id"] == self.map_cfg["id"]), 0
        )

        self.ref = build_or_load_cv_reference(self.map_cfg)
        self.aligner = MapAligner(self.ref)
        self.locator = GameWindowLocator()
        self.targets = load_account_targets(self.account, self.map_cfg, self.include_official_label)
        self.queue_idx = 0
        self.mode = "queue"  # "queue" | "all"
        self.show_card = True
        self.running = True
        self.latest_align: dict[str, Any] = {"locked": False}
        self._preview_tk: Any = None
        self._preview_key: str | None = None
        self._key_prev: dict[int, bool] = {}

        enable_dpi_awareness()
        self.root = tk.Tk()
        self.root.title("Teyvat Map Overlay Companion")
        self.root.overrideredirect(True)
        self.root.attributes("-topmost", True)
        self.root.configure(bg=TRANSPARENT_KEY)
        if sys.platform == "win32":
            self.root.attributes("-transparentcolor", TRANSPARENT_KEY)

        self.win_left, self.win_top = 0, 0
        self.win_w = self.root.winfo_screenwidth()
        self.win_h = self.root.winfo_screenheight()
        self.root.geometry(f"{self.win_w}x{self.win_h}+{self.win_left}+{self.win_top}")
        self.canvas = tk.Canvas(
            self.root,
            width=self.win_w,
            height=self.win_h,
            bg=TRANSPARENT_KEY,
            highlightthickness=0,
            bd=0,
        )
        self.canvas.pack(fill="both", expand=True)
        self.root.update_idletasks()
        if sys.platform == "win32":
            hwnd = ctypes.windll.user32.GetParent(self.root.winfo_id()) or self.root.winfo_id()
            make_window_clickthrough(hwnd)

        if not self.demo:
            self._capture_thread = threading.Thread(target=self._vision_loop, daemon=True)
            self._capture_thread.start()

        self.root.after(50, self._tick)

    def _current_target(self) -> dict[str, Any] | None:
        if not self.targets:
            return None
        self.queue_idx %= len(self.targets)
        return self.targets[self.queue_idx]

    def _poll_hotkey(self, vk: int) -> bool:
        if sys.platform != "win32":
            return False
        down = bool(ctypes.windll.user32.GetAsyncKeyState(vk) & 0x8000)
        was = self._key_prev.get(vk, False)
        self._key_prev[vk] = down
        return down and not was

    def _switch_map(self, delta: int) -> None:
        self.map_idx = (self.map_idx + delta) % len(self.map_order)
        self.map_cfg = self.map_order[self.map_idx]
        self.ref = build_or_load_cv_reference(self.map_cfg)
        self.aligner.set_reference(self.ref)
        self.targets = load_account_targets(self.account, self.map_cfg, self.include_official_label)
        self.queue_idx = 0
        self._preview_key = None

    def _vision_loop(self) -> None:
        import cv2
        import mss
        import numpy as np

        with mss.MSS() as sct:
            while self.running:
                try:
                    info = self.locator.locate()
                    if info.get("running") and info.get("window_visible") and not info.get("minimized"):
                        pos = info.get("window_position") or {"left": 0, "top": 0}
                        left, top = int(pos["left"]), int(pos["top"])
                        width, height = int(info["width"]), int(info["height"])
                        self.win_left, self.win_top, self.win_w, self.win_h = (
                            left,
                            top,
                            width,
                            height,
                        )
                        shot = sct.grab({"left": left, "top": top, "width": width, "height": height})
                        frame_bgra = np.asarray(shot)
                        frame_bgr = cv2.cvtColor(frame_bgra, cv2.COLOR_BGRA2BGR)
                        self.latest_align = self.aligner.match_frame(frame_bgr, hud_mask=True)
                    else:
                        self.latest_align = {"locked": False, "reason": "game_not_visible"}
                except Exception as exc:
                    self.latest_align = {"locked": False, "reason": str(exc)}
                time.sleep(0.22)

    def _draw_target_reticle(
        self, sx: float, sy: float, label: str, color: str, primary: bool
    ) -> None:
        r = 22 if primary else 13
        w = 3 if primary else 2
        if r <= sx <= self.win_w - r and r <= sy <= self.win_h - r:
            self.canvas.create_oval(sx - r, sy - r, sx + r, sy + r, outline=color, width=w)
            self.canvas.create_line(sx - r - 9, sy, sx - r + 5, sy, fill=color, width=w)
            self.canvas.create_line(sx + r - 5, sy, sx + r + 9, sy, fill=color, width=w)
            self.canvas.create_line(sx, sy - r - 9, sx, sy - r + 5, fill=color, width=w)
            self.canvas.create_line(sx, sy + r - 5, sx, sy + r + 9, fill=color, width=w)
            self.canvas.create_oval(sx - 3, sy - 3, sx + 3, sy + 3, fill=color, outline="")
            self.canvas.create_rectangle(
                sx + r + 8,
                sy - 12,
                sx + r + 16 + len(label) * 7,
                sy + 11,
                fill="#0b101d",
                outline=color,
                width=1,
            )
            self.canvas.create_text(
                sx + r + 13, sy - 1, text=label, anchor="w", fill="#f8fafc",
                font=("Segoe UI", 9, "bold"),
            )
        elif primary:
            cx, cy = self.win_w * 0.5, self.win_h * 0.5
            ang = math.atan2(sy - cy, sx - cx)
            margin = 58
            dx, dy = math.cos(ang), math.sin(ang)
            t_x = ((self.win_w * 0.5 - margin) / abs(dx)) if abs(dx) > 1e-5 else 1e9
            t_y = ((self.win_h * 0.5 - margin) / abs(dy)) if abs(dy) > 1e-5 else 1e9
            t = min(t_x, t_y)
            ex, ey = cx + dx * t, cy + dy * t
            tip = (ex + dx * 18, ey + dy * 18)
            p1 = (ex - dx * 8 - dy * 11, ey - dy * 8 + dx * 11)
            p2 = (ex - dx * 8 + dy * 11, ey - dy * 8 - dx * 11)
            self.canvas.create_polygon(
                tip[0], tip[1], p1[0], p1[1], p2[0], p2[1],
                fill=color, outline="#0b101d", width=2,
            )
            self.canvas.create_text(
                ex - dx * 16, ey - dy * 16, text=f"PAN → {label}",
                fill=color, font=("Segoe UI", 10, "bold"),
            )

    def _draw_corner_card(self, target: dict[str, Any] | None, locked: bool) -> None:
        from PIL import ImageTk

        cw, ch = 220, 316
        x0, y0 = self.win_w - cw - 18, 18
        self.canvas.create_rectangle(
            x0, y0, x0 + cw, y0 + ch, fill="#0b101d", outline="#e6be6a", width=2
        )

        status_text = "LOCKED" if locked else ("DEMO PREVIEW" if self.demo else "OPEN MAP (M)")
        status_col = "#2dd4bf" if locked else "#fbbf24"
        self.canvas.create_text(
            x0 + 10, y0 + 14,
            text=f"{self.account.upper()} · {self.map_cfg['slug']}",
            anchor="w", fill="#f8fafc", font=("Segoe UI", 9, "bold"),
        )
        self.canvas.create_text(
            x0 + cw - 10, y0 + 14, text=status_text,
            anchor="e", fill=status_col, font=("Segoe UI", 8, "bold"),
        )

        mode_label = (
            f"QUEUE {self.queue_idx + 1}/{len(self.targets)}"
            if (self.mode == "queue" and self.targets)
            else f"ALL IN VIEW ({len(self.targets)})"
        )
        self.canvas.create_text(
            x0 + 10, y0 + 32, text=mode_label,
            anchor="w", fill="#94a3b8", font=("Segoe UI", 8),
        )

        if target:
            title = target["title"][:28]
            anc = find_nearest_anchor(self.map_cfg, target["x"], target["y"]) or self.map_cfg["name"]
            self.canvas.create_text(
                x0 + 10, y0 + 50, text=title,
                anchor="w", fill="#f7db94", font=("Segoe UI", 9, "bold"),
            )
            self.canvas.create_text(
                x0 + 10, y0 + 66,
                text=f"({target['x']:.0f}, {target['y']:.0f}) · {anc[:20]}",
                anchor="w", fill="#cbd5e1", font=("Consolas", 8),
            )

            pkey = f"{self.map_cfg['id']}:{target['x']}:{target['y']}"
            if self._preview_key != pkey:
                pil_crop = self.ref.crop_preview(target["x"], target["y"], size=180)
                self._preview_tk = ImageTk.PhotoImage(pil_crop)
                self._preview_key = pkey
            if self._preview_tk is not None:
                self.canvas.create_image(x0 + 20, y0 + 78, anchor="nw", image=self._preview_tk)
        else:
            self.canvas.create_text(
                x0 + 10, y0 + 140, text="No pending markers\non this map layer.",
                anchor="w", fill="#94a3b8", font=("Segoe UI", 9),
            )

        self.canvas.create_text(
            x0 + 10, y0 + ch - 30, text="F6 Mode  F7/F8 Prev/Next  F9 Done",
            anchor="w", fill="#94a3b8", font=("Segoe UI", 7),
        )
        self.canvas.create_text(
            x0 + 10, y0 + ch - 14, text="F10 Map  F11 Card  F12 Exit",
            anchor="w", fill="#94a3b8", font=("Segoe UI", 7),
        )

    def _tick(self) -> None:
        if self._poll_hotkey(VK_F12):
            self.running = False
            self.root.destroy()
            return
        if self._poll_hotkey(VK_F6):
            self.mode = "all" if self.mode == "queue" else "queue"
        if self._poll_hotkey(VK_F7) and self.targets:
            self.queue_idx = (self.queue_idx - 1) % len(self.targets)
        if self._poll_hotkey(VK_F8) and self.targets:
            self.queue_idx = (self.queue_idx + 1) % len(self.targets)
        if self._poll_hotkey(VK_F9) and self.targets:
            cur = self._current_target()
            if cur is not None:
                mark_target_completed(self.account, int(self.map_cfg["id"]), cur)
                self.targets.pop(self.queue_idx)
                if self.targets:
                    self.queue_idx %= len(self.targets)
                self._preview_key = None
        if self._poll_hotkey(VK_F10):
            self._switch_map(1)
        if self._poll_hotkey(VK_F11):
            self.show_card = not self.show_card

        self.root.geometry(f"{self.win_w}x{self.win_h}+{self.win_left}+{self.win_top}")
        self.canvas.configure(width=self.win_w, height=self.win_h)
        self.canvas.delete("all")

        align = self.latest_align
        locked = bool(align.get("locked"))
        target = self._current_target()

        if locked and "M" in align:
            M = align["M"]
            if self.mode == "queue" and target:
                sx, sy = self.aligner.project_hoyolab_to_screen(target["x"], target["y"], M)
                self._draw_target_reticle(sx, sy, target["title"], target["color"], primary=True)
            elif self.mode == "all":
                for t in self.targets:
                    sx, sy = self.aligner.project_hoyolab_to_screen(t["x"], t["y"], M)
                    if -20 <= sx <= self.win_w + 20 and -20 <= sy <= self.win_h + 20:
                        self._draw_target_reticle(
                            sx, sy, t["title"], t["color"], primary=(t is target)
                        )
        elif self.demo and target:
            self._draw_target_reticle(
                self.win_w * 0.5,
                self.win_h * 0.5,
                f"[DEMO] {target['title']}",
                target["color"],
                primary=True,
            )

        if self.show_card:
            self._draw_corner_card(target, locked)

        self.root.after(55, self._tick)

    def run(self) -> int:
        try:
            self.root.mainloop()
        finally:
            self.running = False
        return 0


def relaunch_elevated() -> int:
    if sys.platform != "win32":
        return 0
    try:
        if ctypes.windll.shell32.IsUserAnAdmin():
            return 0
    except Exception:
        pass
    params = " ".join(f'"{a}"' for a in sys.argv if a != "--elevate")
    ctypes.windll.shell32.ShellExecuteW(None, "runas", sys.executable, params, str(REPO_ROOT), 1)
    return 1


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Passive Genshin Impact in-game map Screen-Overlay Companion."
    )
    parser.add_argument("--account", default="main", help="Account slug (default: main).")
    parser.add_argument("--map", default="teyvat", help="Initial map slug or ID (default: teyvat).")
    parser.add_argument(
        "--include-official-category",
        type=int,
        default=None,
        help="Reserved: optional HoYoLAB label_id (currently unused).",
    )
    parser.add_argument(
        "--elevate",
        action="store_true",
        help="Relaunch elevated via UAC to sit reliably over elevated game client.",
    )
    parser.add_argument(
        "--demo",
        action="store_true",
        help="Run standalone overlay preview without game running.",
    )
    parser.add_argument(
        "--self-test",
        action="store_true",
        help="Run offline synthetic CV alignment accuracy test.",
    )
    parser.add_argument(
        "--test-match",
        default=None,
        help="Test CV alignment against a saved map screenshot image.",
    )
    args = parser.parse_args()

    if args.self_test:
        return run_self_test()

    if args.test_match:
        import cv2

        maps_doc = load_maps_metadata()
        cfg = map_by_slug_or_id(maps_doc, args.map)
        ref = build_or_load_cv_reference(cfg)
        aligner = MapAligner(ref)
        frame = cv2.imread(args.test_match, cv2.IMREAD_COLOR)
        if frame is None:
            print(f"ERROR: Could not read image {args.test_match}", file=sys.stderr)
            return 1
        res = aligner.match_frame(frame, hud_mask=True)
        safe = {k: v for k, v in res.items() if k != "M"}
        print(json.dumps(safe, indent=2))
        return 0 if res.get("locked") else 1

    if args.elevate and relaunch_elevated() == 1:
        return 0

    app = OverlayApp(
        account=args.account,
        initial_map=args.map,
        include_official_label=args.include_official_category,
        demo=args.demo,
    )
    return app.run()


if __name__ == "__main__":
    raise SystemExit(main())
