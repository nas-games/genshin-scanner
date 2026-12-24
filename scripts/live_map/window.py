"""Fast ctypes-based Genshin Impact game window locator (zero subprocess overhead)."""

from __future__ import annotations

import ctypes
import os
import sys
import time
from typing import Any

TARGET_CLASSES = frozenset({"UnityWndClass"})
TARGET_TITLES = frozenset({"Genshin Impact", "原神"})
TARGET_PROCESSES = frozenset({"genshinimpact.exe", "yuanshen.exe"})
RESCAN_INTERVAL_S = 2.0
# PROCESS_QUERY_LIMITED_INFORMATION = 0x1000
_PROCESS_QUERY_LIMITED_INFORMATION = 0x1000

if sys.platform == "win32":
    from ctypes import wintypes

    class _RECT(ctypes.Structure):
        _fields_ = [
            ("left", ctypes.c_long),
            ("top", ctypes.c_long),
            ("right", ctypes.c_long),
            ("bottom", ctypes.c_long),
        ]

    class _POINT(ctypes.Structure):
        _fields_ = [("x", ctypes.c_long), ("y", ctypes.c_long)]


def enable_dpi_awareness() -> None:
    """Ensure Win32 window measurements use physical pixels on high-DPI displays."""
    if sys.platform != "win32":
        return
    try:
        # DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2 = -4
        ctypes.windll.user32.SetProcessDpiAwarenessContext(ctypes.c_void_p(-4))
    except Exception:
        try:
            ctypes.windll.user32.SetProcessDPIAware()
        except Exception:
            pass


def _query_process_basename(pid: int) -> str | None:
    """Best-effort executable basename lookup without spawning tasklist."""
    if sys.platform != "win32" or pid <= 0:
        return None
    kernel32 = ctypes.windll.kernel32
    handle = kernel32.OpenProcess(_PROCESS_QUERY_LIMITED_INFORMATION, False, int(pid))
    if not handle:
        return None
    try:
        size = wintypes.DWORD(1024)
        buf = ctypes.create_unicode_buffer(size.value)
        if kernel32.QueryFullProcessImageNameW(handle, 0, buf, ctypes.byref(size)):
            return os.path.basename(buf.value)
        return None
    finally:
        kernel32.CloseHandle(handle)


class GameWindowLocator:
    """Caches Genshin Impact HWND and revalidates it via cheap Win32 calls (<0.1 ms)."""

    def __init__(self, rescan_interval_s: float = RESCAN_INTERVAL_S) -> None:
        self.rescan_interval_s = float(rescan_interval_s)
        self._cached_hwnd: int | None = None
        self._cached_pid: int | None = None
        self._cached_process: str = "GenshinImpact.exe"
        self._last_scan_at: float = 0.0
        enable_dpi_awareness()

    def _clear_cache(self) -> None:
        self._cached_hwnd = None
        self._cached_pid = None

    def _read_window_state(self, hwnd: int, pid: int, proc_name: str) -> dict[str, Any] | None:
        user32 = ctypes.windll.user32
        if not user32.IsWindow(hwnd):
            return None
        cur_pid = wintypes.DWORD()
        user32.GetWindowThreadProcessId(hwnd, ctypes.byref(cur_pid))
        if int(cur_pid.value) != int(pid):
            return None

        if not user32.IsWindowVisible(hwnd):
            return {
                "running": True,
                "process": proc_name,
                "pid": int(pid),
                "hwnd": int(hwnd),
                "window_visible": False,
            }

        rc = _RECT()
        user32.GetClientRect(hwnd, ctypes.byref(rc))
        pt = _POINT(0, 0)
        user32.ClientToScreen(hwnd, ctypes.byref(pt))
        width = int(rc.right - rc.left)
        height = int(rc.bottom - rc.top)
        return {
            "running": True,
            "process": proc_name,
            "pid": int(pid),
            "hwnd": int(hwnd),
            "window_visible": True,
            "minimized": bool(user32.IsIconic(hwnd)),
            "width": width,
            "height": height,
            "window_position": {"left": int(pt.x), "top": int(pt.y)},
        }

    def _scan_windows(self) -> tuple[int, int, str] | None:
        user32 = ctypes.windll.user32
        found: tuple[int, int, str] | None = None
        enum_proc = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)

        def callback(hwnd: int, _lparam: int) -> bool:
            nonlocal found
            if not user32.IsWindowVisible(hwnd):
                return True
            cls_buf = ctypes.create_unicode_buffer(128)
            user32.GetClassNameW(hwnd, cls_buf, 128)
            if cls_buf.value not in TARGET_CLASSES:
                return True
            title_buf = ctypes.create_unicode_buffer(256)
            user32.GetWindowTextW(hwnd, title_buf, 256)
            if title_buf.value not in TARGET_TITLES:
                return True

            rc = _RECT()
            user32.GetClientRect(hwnd, ctypes.byref(rc))
            if (rc.right - rc.left) <= 0 or (rc.bottom - rc.top) <= 0:
                return True

            pid = wintypes.DWORD()
            user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
            proc_name = _query_process_basename(int(pid.value))
            if proc_name is not None and proc_name.lower() not in TARGET_PROCESSES:
                return True
            found = (int(hwnd), int(pid.value), proc_name or "GenshinImpact.exe")
            return False

        user32.EnumWindows(enum_proc(callback), 0)
        return found

    def locate(self) -> dict[str, Any]:
        """Return live window info matching genshin_scanner._find_game_window() plus `hwnd`."""
        if sys.platform != "win32":
            return {"running": False}

        if self._cached_hwnd is not None and self._cached_pid is not None:
            info = self._read_window_state(
                self._cached_hwnd, self._cached_pid, self._cached_process
            )
            if info is not None:
                return info
            self._clear_cache()

        now = time.monotonic()
        if self._last_scan_at > 0.0 and (now - self._last_scan_at) < self.rescan_interval_s:
            return {"running": False}

        self._last_scan_at = now
        match = self._scan_windows()
        if match is None:
            return {"running": False}

        hwnd, pid, proc_name = match
        self._cached_hwnd = hwnd
        self._cached_pid = pid
        self._cached_process = proc_name
        info = self._read_window_state(hwnd, pid, proc_name)
        return info if info is not None else {"running": False}
