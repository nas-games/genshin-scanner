#!/usr/bin/env python3
"""Agent-friendly CLI wrapper for GenshinScanner.

Provides zero-UAC preflight checks, config & update inspection, debug screenshot
listing, log inspection, MSBuild compilation, elevated scan orchestration with
structured JSON output, and optional post-scan database compilation.
"""

from __future__ import annotations

import argparse
import ctypes
from ctypes import wintypes
from datetime import datetime, timezone
import json
import math
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
from typing import Any
import urllib.request
import xml.etree.ElementTree as ET


REPO_ROOT = Path(__file__).resolve().parent.parent
SCANNER_DIR = REPO_ROOT / "tools" / "GenshinScanner"
SCANNER_EXE = SCANNER_DIR / "GenshinScanner.exe"
SCANNER_CONFIG = SCANNER_DIR / "GenshinScanner.exe.config"
SCANNER_SRC_SLN = REPO_ROOT / "tools" / "GenshinScanner_src" / "GenshinScanner.sln"
SCANNER_BIN_RELEASE = (
    REPO_ROOT / "tools" / "GenshinScanner_src" / "GenshinScanner" / "bin" / "x64" / "Release"
)
GOOD_EXPORT_PATH = REPO_ROOT / "data" / "raw" / "good-export.json"
RECIPES_EXPORT_PATH = REPO_ROOT / "data" / "raw" / "recipes-export.json"
BUILD_DB_SCRIPT = REPO_ROOT / "scripts" / "build_db.py"
DIMBREATH_COMMITS_URL = "https://gitlab.com/api/v4/projects/53216109/repository/commits"

MSBUILD_CANDIDATES = [
    r"C:\Program Files\Microsoft Visual Studio\2026\Enterprise\MSBuild\Current\Bin\MSBuild.exe",
    r"C:\Program Files\Microsoft Visual Studio\2022\Enterprise\MSBuild\Current\Bin\MSBuild.exe",
    r"C:\Program Files\Microsoft Visual Studio\2022\Professional\MSBuild\Current\Bin\MSBuild.exe",
    r"C:\Program Files\Microsoft Visual Studio\2022\Community\MSBuild\Current\Bin\MSBuild.exe",
    r"C:\Program Files (x86)\Microsoft Visual Studio\2022\BuildTools\MSBuild\Current\Bin\MSBuild.exe",
]


class RECT(ctypes.Structure):
    _fields_ = [
        ("left", ctypes.c_long),
        ("top", ctypes.c_long),
        ("right", ctypes.c_long),
        ("bottom", ctypes.c_long),
    ]


class POINT(ctypes.Structure):
    _fields_ = [("x", ctypes.c_long), ("y", ctypes.c_long)]


def _enable_dpi_awareness() -> None:
    """Ensure Win32 window measurements use physical pixels on high-DPI displays."""
    try:
        # DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2 = -4
        ctypes.windll.user32.SetProcessDpiAwarenessContext(ctypes.c_void_p(-4))
    except Exception:
        try:
            ctypes.windll.user32.SetProcessDPIAware()
        except Exception:
            pass


def _is_admin() -> bool:
    try:
        return bool(ctypes.windll.shell32.IsUserAnAdmin())
    except Exception:
        return False


def _find_game_window() -> dict[str, Any]:
    """Detect GenshinImpact.exe / YuanShen.exe main window without elevation."""
    _enable_dpi_awareness()
    user32 = ctypes.windll.user32
    target_names = {"genshinimpact.exe", "yuanshen.exe"}

    proc_map: dict[int, str] = {}
    try:
        out = subprocess.check_output(
            ["tasklist", "/FO", "CSV", "/NH"],
            text=True,
            stderr=subprocess.DEVNULL,
        )
        for line in out.splitlines():
            parts = [p.strip('"') for p in line.split('","')]
            if len(parts) >= 2 and parts[0].lower() in target_names:
                try:
                    proc_map[int(parts[1])] = parts[0]
                except ValueError:
                    pass
    except Exception:
        pass

    if not proc_map:
        return {"running": False}

    matched_hwnd = None
    matched_pid = None
    matched_name = None

    EnumWindowsProc = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)

    def callback(hwnd: int, _lparam: int) -> bool:
        nonlocal matched_hwnd, matched_pid, matched_name
        if not user32.IsWindowVisible(hwnd):
            return True
        pid = wintypes.DWORD()
        user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
        if pid.value in proc_map:
            rc = RECT()
            user32.GetClientRect(hwnd, ctypes.byref(rc))
            if (rc.right - rc.left) > 0 and (rc.bottom - rc.top) > 0:
                matched_hwnd = hwnd
                matched_pid = pid.value
                matched_name = proc_map[pid.value]
                return False
        return True

    user32.EnumWindows(EnumWindowsProc(callback), 0)

    if not matched_hwnd:
        first_pid, first_name = next(iter(proc_map.items()))
        return {
            "running": True,
            "process": first_name,
            "pid": first_pid,
            "window_visible": False,
        }

    rc = RECT()
    user32.GetClientRect(matched_hwnd, ctypes.byref(rc))
    pt = POINT(0, 0)
    user32.ClientToScreen(matched_hwnd, ctypes.byref(pt))

    width = rc.right - rc.left
    height = rc.bottom - rc.top
    g = math.gcd(width, height) if width > 0 and height > 0 else 1
    aspect_w = width // g
    aspect_h = height // g
    aspect_str = f"{aspect_w}:{aspect_h}"
    is_borderless_2560x1600 = width == 2560 and height == 1600 and pt.x == 0 and pt.y == 0
    supported = width == 2560 and height == 1600

    return {
        "running": True,
        "process": matched_name,
        "pid": matched_pid,
        "window_visible": True,
        "minimized": bool(user32.IsIconic(matched_hwnd)),
        "width": width,
        "height": height,
        "resolution": f"{width}x{height}",
        "window_position": {"left": pt.x, "top": pt.y},
        "aspect_ratio": aspect_str,
        "supported_resolution": supported,
        "is_2560x1600_borderless": is_borderless_2560x1600,
    }


def _read_inventory_lists_info() -> dict[str, Any]:
    inv_dir = SCANNER_DIR / "inventorylists"
    version_file = inv_dir / "version.txt"
    version = version_file.read_text(encoding="utf-8").strip() if version_file.exists() else None
    counts: dict[str, int] = {}
    for name in ("characters", "weapons", "artifacts", "materials"):
        path = inv_dir / f"{name}.json"
        if path.exists():
            try:
                data = json.loads(path.read_text(encoding="utf-8"))
                counts[name] = len(data)
            except Exception:
                counts[name] = -1
    return {"exists": inv_dir.exists(), "game_version": version, "counts": counts}


def _read_good_export_info() -> dict[str, Any]:
    if not GOOD_EXPORT_PATH.exists():
        return {"exists": False, "path": str(GOOD_EXPORT_PATH)}
    stat = GOOD_EXPORT_PATH.stat()
    mtime = datetime.fromtimestamp(stat.st_mtime, tz=timezone.utc).isoformat()
    try:
        data = json.loads(GOOD_EXPORT_PATH.read_text(encoding="utf-8"))
        counts = {
            "characters": len(data.get("characters", [])),
            "weapons": len(data.get("weapons", [])),
            "artifacts": len(data.get("artifacts", [])),
        }
        source = data.get("source")
        version = data.get("version")
    except Exception:
        counts = {}
        source = None
        version = None
    return {
        "exists": True,
        "path": str(GOOD_EXPORT_PATH),
        "modified_utc": mtime,
        "good_version": version,
        "source": source,
        "counts": counts,
    }


def _parse_dotnet_settings_xml(xml_path: Path) -> dict[str, Any]:
    """Extract userSettings values from App.config or user.config."""
    if not xml_path.exists():
        return {}
    tree = ET.parse(xml_path)
    root = tree.getroot()
    parsed: dict[str, Any] = {}
    for setting in root.findall(".//setting"):
        name = setting.attrib.get("name")
        if not name:
            continue
        val_el = setting.find("value")
        if val_el is None:
            continue
        arr = val_el.find("ArrayOfString")
        if arr is not None:
            parsed[name] = [s.text for s in arr.findall("string") if s.text]
        else:
            raw = (val_el.text or "").strip()
            if raw in ("True", "False"):
                parsed[name] = raw == "True"
            else:
                try:
                    parsed[name] = int(raw)
                except ValueError:
                    parsed[name] = raw
    return parsed


def _find_user_configs() -> list[Path]:
    local_app = os.environ.get("LOCALAPPDATA")
    if not local_app:
        return []
    base = Path(local_app)
    found: list[Path] = []
    json_cfg = base / "GenshinScanner" / "settings.json"
    if json_cfg.exists():
        found.append(json_cfg)
    for folder in base.glob("GenshinScanner*"):
        found.extend(folder.rglob("user.config"))
    found.sort(key=lambda p: p.stat().st_mtime, reverse=True)
    return found


def _parse_json_settings(json_path: Path) -> dict[str, Any]:
    """Parse JsonUserSettingsProvider settings.json into typed values."""
    raw_map = json.loads(json_path.read_text(encoding="utf-8"))
    parsed: dict[str, Any] = {}
    for key, val in raw_map.items():
        s = str(val).strip()
        if s in ("True", "False"):
            parsed[key] = s == "True"
        elif s.startswith("<?xml"):
            try:
                root = ET.fromstring(s)
                parsed[key] = [el.text for el in root.findall(".//string") if el.text]
            except Exception:
                parsed[key] = s
        else:
            try:
                parsed[key] = int(s)
            except ValueError:
                parsed[key] = s
    return parsed


def _read_docs_db_info() -> dict[str, Any]:
    manifest_path = REPO_ROOT / "docs" / "data" / "manifest.json"
    if not manifest_path.exists():
        return {"exists": False, "path": str(manifest_path)}
    st = manifest_path.stat()
    in_sync = not GOOD_EXPORT_PATH.exists() or st.st_mtime >= GOOD_EXPORT_PATH.stat().st_mtime
    try:
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        return {
            "exists": True,
            "path": str(manifest_path),
            "built_at": manifest.get("built_at"),
            "counts": manifest.get("counts"),
            "in_sync_with_export": in_sync,
        }
    except Exception as exc:
        return {"exists": True, "path": str(manifest_path), "error": str(exc), "in_sync_with_export": in_sync}


def _is_exe_up_to_date() -> tuple[bool, str | None]:
    """Return whether compiled GenshinScanner.exe is at least as recent as its C# sources."""
    if not SCANNER_EXE.exists():
        return False, "GenshinScanner.exe missing"
    exe_mtime = SCANNER_EXE.stat().st_mtime
    src_root = REPO_ROOT / "tools" / "GenshinScanner_src" / "GenshinScanner"
    if not src_root.exists():
        return True, None
    newer_files: list[str] = []
    for ext in ("*.cs", "*.csproj", "App.config", "app.manifest"):
        for path in src_root.rglob(ext):
            if any(part in ("bin", "obj") for part in path.parts):
                continue
            if path.stat().st_mtime > exe_mtime + 1.0:
                newer_files.append(str(path.relative_to(REPO_ROOT)))
    if newer_files:
        return False, f"Source newer than exe ({len(newer_files)} file(s), e.g. {newer_files[0]}). Run build."
    return True, None


def cmd_check(_args: argparse.Namespace) -> int:
    tess_dir = SCANNER_DIR / "tessdata"
    tess_files = (
        [p.name for p in tess_dir.glob("*.traineddata")] if tess_dir.exists() else []
    )
    game = _find_game_window()
    inv_lists = _read_inventory_lists_info()
    good_info = _read_good_export_info()
    docs_db = _read_docs_db_info()

    exe_info: dict[str, Any] = {"exists": SCANNER_EXE.exists(), "path": str(SCANNER_EXE)}
    if SCANNER_EXE.exists():
        st = SCANNER_EXE.stat()
        up_to_date, stale_reason = _is_exe_up_to_date()
        exe_info["size_bytes"] = st.st_size
        exe_info["modified_utc"] = datetime.fromtimestamp(st.st_mtime, tz=timezone.utc).isoformat()
        exe_info["up_to_date"] = up_to_date
        if stale_reason:
            exe_info["stale_reason"] = stale_reason

    ready_to_scan = bool(
        exe_info["exists"]
        and tess_files
        and inv_lists["exists"]
        and game.get("running")
        and game.get("window_visible")
        and not game.get("minimized")
        and game.get("supported_resolution")
    )

    payload = {
        "status": "ready" if ready_to_scan else "not_ready",
        "ready_to_scan": ready_to_scan,
        "shell_elevated": _is_admin(),
        "scanner_exe": exe_info,
        "tessdata": {"ready": len(tess_files) > 0, "files": tess_files},
        "inventorylists": inv_lists,
        "game_window": game,
        "good_export": good_info,
        "docs_db": docs_db,
    }
    print(json.dumps(payload, indent=2))
    return 0


def cmd_config(_args: argparse.Namespace) -> int:
    defaults = _parse_dotnet_settings_xml(SCANNER_CONFIG)
    user_configs = _find_user_configs()
    active_user_cfg = user_configs[0] if user_configs else None
    if active_user_cfg and active_user_cfg.suffix.lower() == ".json":
        overrides = _parse_json_settings(active_user_cfg)
    elif active_user_cfg:
        overrides = _parse_dotnet_settings_xml(active_user_cfg)
    else:
        overrides = {}
    effective = {**defaults, **overrides}
    if not effective.get("OutputPath"):
        effective["EffectiveOutputPath"] = str(REPO_ROOT / "data" / "raw")
    else:
        effective["EffectiveOutputPath"] = effective["OutputPath"]

    payload = {
        "status": "ok",
        "app_config": str(SCANNER_CONFIG),
        "user_config": str(active_user_cfg) if active_user_cfg else None,
        "all_user_configs": [str(p) for p in user_configs],
        "effective": effective,
        "inventorylists": _read_inventory_lists_info(),
    }
    print(json.dumps(payload, indent=2))
    return 0


def _parse_version_tuple(ver: str) -> tuple[int, ...]:
    return tuple(int(x) for x in ver.split(".") if x.isdigit())


def cmd_check_updates(_args: argparse.Namespace) -> int:
    inv_info = _read_inventory_lists_info()
    local_ver = inv_info.get("game_version") or "0.0.0"
    remote_ver = None
    commit_title = None
    try:
        req = urllib.request.Request(
            DIMBREATH_COMMITS_URL,
            headers={"User-Agent": "GenshinScanner-Agent/1.0"},
        )
        with urllib.request.urlopen(req, timeout=15) as resp:
            commits = json.loads(resp.read().decode("utf-8"))
        for commit in commits:
            title = str(commit.get("title", ""))
            m = re.search(r"(\d+\.\d+\.\d+)", title)
            if m:
                remote_ver = m.group(1)
                commit_title = title
                break
    except Exception as exc:
        print(
            json.dumps(
                {
                    "status": "error",
                    "local_version": local_ver,
                    "error": str(exc),
                },
                indent=2,
            )
        )
        return 1

    update_available = bool(
        remote_ver and _parse_version_tuple(remote_ver) > _parse_version_tuple(local_ver)
    )
    print(
        json.dumps(
            {
                "status": "ok",
                "local_version": local_ver,
                "remote_version": remote_ver,
                "update_available": update_available,
                "latest_commit_title": commit_title,
            },
            indent=2,
        )
    )
    return 0


def cmd_screenshots(args: argparse.Namespace) -> int:
    log_dir = SCANNER_DIR / "logging"
    categories = ["weapons", "artifacts", "characters", "materials", "Food"]
    if args.category:
        categories = [args.category]

    items: list[dict[str, Any]] = []
    for cat in categories:
        cat_dir = log_dir / cat
        if not cat_dir.exists():
            continue
        for png in sorted(cat_dir.rglob("*.png")):
            st = png.stat()
            items.append(
                {
                    "category": cat,
                    "path": str(png),
                    "size_bytes": st.st_size,
                    "modified_utc": datetime.fromtimestamp(st.st_mtime, tz=timezone.utc).isoformat(),
                }
            )

    print(
        json.dumps(
            {
                "status": "ok",
                "count": len(items),
                "screenshots": items[: args.limit] if args.limit > 0 else items,
            },
            indent=2,
        )
    )
    return 0


def cmd_logs(args: argparse.Namespace) -> int:
    log_dir = SCANNER_DIR / "logging"
    candidates = [
        log_dir / ("GenshinScanner.debug.log" if args.debug else "GenshinScanner.log"),
    ]
    existing = [p for p in candidates if p.exists()]
    log_path = max(existing, key=lambda p: p.stat().st_mtime) if existing else None
    if not log_path:
        print(json.dumps({"status": "not_found", "searched": [str(p) for p in candidates]}, indent=2))
        return 1

    lines = log_path.read_text(encoding="utf-8", errors="replace").splitlines()
    errors = [ln for ln in lines if "|ERROR|" in ln or "|FATAL|" in ln]
    warnings = [ln for ln in lines if "|WARN|" in ln]
    tail_lines = lines[-args.tail :] if args.tail > 0 else lines
    if args.errors_only:
        tail_lines = errors[-args.tail :] if args.tail > 0 else errors

    payload = {
        "status": "ok",
        "log_file": str(log_path),
        "total_lines": len(lines),
        "error_count": len(errors),
        "warning_count": len(warnings),
        "errors": errors[-25:],
        "warnings": warnings[-25:],
        "lines": tail_lines,
    }
    print(json.dumps(payload, indent=2))
    return 0


def _find_msbuild() -> str | None:
    which = shutil.which("msbuild")
    if which:
        return which
    for candidate in MSBUILD_CANDIDATES:
        if Path(candidate).exists():
            return candidate
    return None


def cmd_build(_args: argparse.Namespace) -> int:
    msbuild = _find_msbuild()
    if not msbuild:
        print(json.dumps({"status": "error", "error": "MSBuild.exe not found"}, indent=2))
        return 1

    proc = subprocess.run(
        [
            msbuild,
            str(SCANNER_SRC_SLN),
            "/p:Configuration=Release",
            "/p:Platform=x64",
            "/t:Rebuild",
            "/v:minimal",
        ],
        capture_output=True,
        text=True,
    )
    if proc.returncode != 0:
        print(
            json.dumps(
                {
                    "status": "build_failed",
                    "exit_code": proc.returncode,
                    "stdout": proc.stdout,
                    "stderr": proc.stderr,
                },
                indent=2,
            )
        )
        return proc.returncode

    copied = []
    for filename in ("GenshinScanner.exe", "GenshinScanner.exe.config"):
        src = SCANNER_BIN_RELEASE / filename
        dst = SCANNER_DIR / filename
        shutil.copy2(src, dst)
        copied.append(str(dst))

    print(
        json.dumps(
            {
                "status": "ok",
                "msbuild": msbuild,
                "deployed_files": copied,
                "exe_size_bytes": SCANNER_EXE.stat().st_size,
            },
            indent=2,
        )
    )
    return 0


def _run_scanner_cli(scanner_args: list[str]) -> tuple[int, dict[str, Any]]:
    if not SCANNER_EXE.exists():
        return 1, {"status": "error", "error": f"Scanner executable missing: {SCANNER_EXE}"}

    with tempfile.NamedTemporaryFile(suffix=".json", delete=False) as tmp:
        result_path = Path(tmp.name)

    full_args = [*scanner_args, "--result-file", str(result_path)]
    try:
        if _is_admin():
            proc = subprocess.run(
                [str(SCANNER_EXE), *full_args],
                cwd=str(SCANNER_DIR),
                capture_output=True,
                text=True,
            )
            exit_code = proc.returncode
        else:
            ps_arg_list = ",".join("'" + a.replace("'", "''") + "'" for a in full_args)
            ps_cmd = (
                f"$p = Start-Process -FilePath '{str(SCANNER_EXE)}' "
                f"-WorkingDirectory '{str(SCANNER_DIR)}' "
                f"-ArgumentList @({ps_arg_list}) -Verb RunAs -PassThru -Wait; "
                f"exit $p.ExitCode"
            )
            proc = subprocess.run(
                ["pwsh", "-NoProfile", "-Command", ps_cmd],
                capture_output=True,
                text=True,
            )
            exit_code = proc.returncode

        if result_path.exists() and result_path.stat().st_size > 0:
            payload = json.loads(result_path.read_text(encoding="utf-8"))
        else:
            payload = {
                "status": "error",
                "exit_code": exit_code,
                "error": "No result JSON produced (UAC may have been cancelled or process failed).",
                "stderr": proc.stderr.strip() if proc.stderr else None,
            }
        return exit_code, payload
    finally:
        try:
            result_path.unlink(missing_ok=True)
        except Exception:
            pass


def cmd_update_db(args: argparse.Namespace) -> int:
    cli_args = ["--update-db"]
    if args.force:
        cli_args.append("--force")
    up_to_date, stale_reason = _is_exe_up_to_date()
    code, payload = _run_scanner_cli(cli_args)
    if not up_to_date and stale_reason:
        payload["build_warning"] = stale_reason
    if code == 0 and getattr(args, "sync_ref", False):
        sync_proc = subprocess.run(
            ["node", str(REPO_ROOT / "scripts" / "sync_ref.mjs")],
            cwd=str(REPO_ROOT),
            capture_output=True,
            text=True,
        )
        build_proc = None
        if sync_proc.returncode == 0:
            build_proc = subprocess.run(
                [sys.executable, str(BUILD_DB_SCRIPT)],
                cwd=str(REPO_ROOT),
                capture_output=True,
                text=True,
            )
        payload["sync_ref"] = {
            "sync_ref_exit_code": sync_proc.returncode,
            "build_exit_code": build_proc.returncode if build_proc else None,
            "stdout": (build_proc.stdout if build_proc else sync_proc.stdout).strip(),
            "stderr": (build_proc.stderr if build_proc else sync_proc.stderr).strip(),
        }
        if sync_proc.returncode != 0 or (build_proc and build_proc.returncode != 0):
            code = 1
    print(json.dumps(payload, indent=2))
    return code


def cmd_gui(_args: argparse.Namespace) -> int:
    if not SCANNER_EXE.exists():
        print(json.dumps({"status": "error", "error": f"Missing {SCANNER_EXE}"}, indent=2))
        return 1
    ps_cmd = (
        f"Start-Process -FilePath '{str(SCANNER_EXE)}' "
        f"-WorkingDirectory '{str(SCANNER_DIR)}' -Verb RunAs"
    )
    proc = subprocess.run(["pwsh", "-NoProfile", "-Command", ps_cmd], capture_output=True, text=True)
    if proc.returncode != 0:
        print(json.dumps({"status": "error", "stderr": proc.stderr.strip()}, indent=2))
        return proc.returncode
    print(json.dumps({"status": "launched", "exe": str(SCANNER_EXE)}, indent=2))
    return 0


def resolve_scan_toggles(args: argparse.Namespace) -> dict[str, Any]:
    """Resolve effective scan section toggles and merge behavior from CLI flags."""
    targeted = bool(args.only_characters) or bool(args.party)
    with_gear = bool(getattr(args, "with_gear", False))
    recipes = args.recipes
    mat_only_requested = bool(args.materials or args.dev_items) and not targeted

    if args.characters is not None:
        characters = args.characters
    elif targeted:
        characters = True
    elif recipes is True or mat_only_requested:
        characters = False
    elif args.sync_db:
        characters = True
    else:
        characters = None

    if args.weapons is not None:
        weapons = args.weapons
    elif with_gear:
        weapons = True
    elif targeted or recipes is True or mat_only_requested:
        weapons = False
    elif args.sync_db:
        weapons = True
    else:
        weapons = None

    if args.artifacts is not None:
        artifacts = args.artifacts
    elif with_gear:
        artifacts = True
    elif targeted or recipes is True or mat_only_requested:
        artifacts = False
    elif args.sync_db:
        artifacts = True
    else:
        artifacts = None

    has_good_scan = any(
        v is True for v in (weapons, artifacts, characters, args.materials, args.dev_items)
    )
    partial_scan = targeted or (
        args.sync_db and has_good_scan and (weapons is False or artifacts is False or characters is False)
    )
    merge_output = partial_scan if args.merge is None else args.merge
    return {
        "characters": characters,
        "weapons": weapons,
        "artifacts": artifacts,
        "recipes": recipes,
        "has_good_scan": has_good_scan,
        "partial_scan": partial_scan,
        "merge_output": merge_output,
    }


def cmd_scan(args: argparse.Namespace) -> int:
    game = _find_game_window()
    if not game.get("running") or not game.get("window_visible") or not game.get("supported_resolution"):
        print(
            json.dumps(
                {
                    "status": "not_ready",
                    "error": "Genshin Impact window not ready for scanning.",
                    "game_window": game,
                },
                indent=2,
            )
        )
        return 2

    cli_args = ["--scan"]
    toggles = resolve_scan_toggles(args)
    recipes = toggles["recipes"]
    characters = toggles["characters"]
    weapons = toggles["weapons"]
    artifacts = toggles["artifacts"]
    has_good_scan = toggles["has_good_scan"]
    merge_output = toggles["merge_output"]

    toggle_map = [
        (weapons, "--weapons", "--no-weapons"),
        (artifacts, "--artifacts", "--no-artifacts"),
        (characters, "--characters", "--no-characters"),
        (args.materials, "--materials", "--no-materials"),
        (args.dev_items, "--dev-items", "--no-dev-items"),
        (recipes, "--recipes", "--no-recipes"),
        (args.equip_weapons, "--equip-weapons", "--no-equip-weapons"),
        (args.equip_artifacts, "--equip-artifacts", "--no-equip-artifacts"),
    ]
    for val, on_flag, off_flag in toggle_map:
        if val is True:
            cli_args.append(on_flag)
        elif val is False:
            cli_args.append(off_flag)

    if args.min_weapon_rarity is not None:
        cli_args.extend(["--min-weapon-rarity", str(args.min_weapon_rarity)])
    if args.min_weapon_level is not None:
        cli_args.extend(["--min-weapon-level", str(args.min_weapon_level)])
    if args.min_artifact_rarity is not None:
        cli_args.extend(["--min-artifact-rarity", str(args.min_artifact_rarity)])
    if args.min_artifact_level is not None:
        cli_args.extend(["--min-artifact-level", str(args.min_artifact_level)])
    if args.min_character_level is not None:
        cli_args.extend(["--min-character-level", str(args.min_character_level)])
    if args.only_characters:
        cli_args.extend(["--only-characters", args.only_characters])
    if args.party:
        cli_args.append("--party")
    if merge_output:
        cli_args.append("--merge")
    elif args.merge is False:
        cli_args.append("--no-merge")
    if args.delay is not None:
        cli_args.extend(["--delay", str(args.delay)])
    if args.traveler_name is not None:
        cli_args.extend(["--traveler-name", args.traveler_name])
    if args.wanderer_name is not None:
        cli_args.extend(["--wanderer-name", args.wanderer_name])
    if args.inventory_key is not None:
        cli_args.extend(["--inventory-key", args.inventory_key])
    if args.character_key is not None:
        cli_args.extend(["--character-key", args.character_key])
    if args.slot1_key is not None:
        cli_args.extend(["--slot1-key", args.slot1_key])
    if args.executables is not None:
        cli_args.extend(["--executables", args.executables])
    if args.save_settings:
        cli_args.append("--save-settings")
    if args.out_dir:
        cli_args.extend(["--out", str(Path(args.out_dir).resolve())])
    if args.out_file:
        cli_args.extend(["--out-file", str(Path(args.out_file).resolve())])
    elif has_good_scan and (args.sync_db or merge_output):
        cli_args.extend(["--out-file", str(GOOD_EXPORT_PATH)])
    if args.recipes_out_file:
        cli_args.extend(["--recipes-out-file", str(Path(args.recipes_out_file).resolve())])
    elif recipes is True and args.sync_db:
        cli_args.extend(["--recipes-out-file", str(RECIPES_EXPORT_PATH)])
    if args.log_screenshots:
        cli_args.append("--log-screenshots")

    up_to_date, stale_reason = _is_exe_up_to_date()
    code, payload = _run_scanner_cli(cli_args)
    if not up_to_date and stale_reason:
        payload["build_warning"] = stale_reason

    if code == 0 and args.sync_db:
        val_proc = subprocess.run(
            [sys.executable, str(BUILD_DB_SCRIPT), "--validate-only"],
            cwd=str(REPO_ROOT),
            capture_output=True,
            text=True,
        )
        build_proc = None
        if val_proc.returncode == 0:
            build_proc = subprocess.run(
                [sys.executable, str(BUILD_DB_SCRIPT)],
                cwd=str(REPO_ROOT),
                capture_output=True,
                text=True,
            )
        payload["build_db"] = {
            "validate_exit_code": val_proc.returncode,
            "build_exit_code": build_proc.returncode if build_proc else None,
            "stdout": (build_proc.stdout if build_proc else val_proc.stdout).strip(),
            "stderr": (build_proc.stderr if build_proc else val_proc.stderr).strip(),
        }
        if val_proc.returncode != 0 or (build_proc and build_proc.returncode != 0):
            code = 1

    print(json.dumps(payload, indent=2))
    return code


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="Agent CLI wrapper for GenshinScanner.")
    sub = parser.add_subparsers(dest="command", required=True)

    p_check = sub.add_parser("check", help="Check game window, scanner files, and export status (no UAC)")
    p_check.set_defaults(func=cmd_check)

    p_cfg = sub.add_parser("config", help="Inspect effective GenshinScanner configuration (no UAC)")
    p_cfg.set_defaults(func=cmd_config)

    p_cu = sub.add_parser("check-updates", help="Check Dimbreath AnimeGameData for newer version (no UAC)")
    p_cu.set_defaults(func=cmd_check_updates)

    p_ss = sub.add_parser("screenshots", help="List saved debug PNG crops under logging/")
    p_ss.add_argument("--category", choices=["weapons", "artifacts", "characters", "materials", "Food"])
    p_ss.add_argument("--limit", type=int, default=100)
    p_ss.set_defaults(func=cmd_screenshots)

    p_logs = sub.add_parser("logs", help="Read recent GenshinScanner logs as JSON")
    p_logs.add_argument("--tail", type=int, default=40, help="Number of trailing lines to return")
    p_logs.add_argument("--debug", action="store_true", help="Read debug log instead of info log")
    p_logs.add_argument("--errors-only", action="store_true", help="Return only ERROR/FATAL lines")
    p_logs.set_defaults(func=cmd_logs)

    p_build = sub.add_parser("build", help="Compile GenshinScanner.sln and deploy exe to tools/GenshinScanner")
    p_build.set_defaults(func=cmd_build)

    p_upd = sub.add_parser("update-db", help="Update scanner inventorylists via AnimeGameData")
    p_upd.add_argument("--force", action="store_true", help="Force re-download of lookup lists")
    p_upd.add_argument("--sync-ref", action="store_true", help="Also run scripts/sync_ref.mjs and rebuild docs/data/")
    p_upd.set_defaults(func=cmd_update_db)

    p_gui = sub.add_parser("gui", help="Launch GenshinScanner WinForms GUI elevated")
    p_gui.set_defaults(func=cmd_gui)

    p_scan = sub.add_parser("scan", help="Run headless GenshinScanner OCR scan")
    p_scan.add_argument("--weapons", action=argparse.BooleanOptionalAction, default=None)
    p_scan.add_argument("--artifacts", action=argparse.BooleanOptionalAction, default=None)
    p_scan.add_argument("--characters", action=argparse.BooleanOptionalAction, default=None)
    p_scan.add_argument("--materials", action=argparse.BooleanOptionalAction, default=None)
    p_scan.add_argument("--dev-items", action=argparse.BooleanOptionalAction, default=None)
    p_scan.add_argument("--recipes", action=argparse.BooleanOptionalAction, default=None, help="Scan unlocked cooking recipes from Cook menu (stove)")
    p_scan.add_argument("--recipes-out-file", help="Exact path for recipe export JSON (e.g. data/raw/recipes-export.json)")
    p_scan.add_argument("--equip-weapons", action=argparse.BooleanOptionalAction, default=None)
    p_scan.add_argument("--equip-artifacts", action=argparse.BooleanOptionalAction, default=None)
    p_scan.add_argument("--min-weapon-rarity", type=int)
    p_scan.add_argument("--min-weapon-level", type=int)
    p_scan.add_argument("--min-artifact-rarity", type=int)
    p_scan.add_argument("--min-artifact-level", type=int)
    p_scan.add_argument("--min-character-level", type=int)
    p_scan.add_argument("--only-characters", help="Comma-separated character names to scan selectively (e.g. Varesa,Mavuika)")
    p_scan.add_argument("--party", action="store_true", help="Scan only the top 4 active party character slots")
    p_scan.add_argument("--with-gear", action="store_true", help="Also scan weapons and artifacts during --party or --only-characters")
    p_scan.add_argument("--merge", action=argparse.BooleanOptionalAction, default=None, help="Merge scanned sections/characters into existing GOOD export JSON")
    p_scan.add_argument("--delay", type=int, choices=[0, 1, 2])
    p_scan.add_argument("--traveler-name")
    p_scan.add_argument("--wanderer-name")
    p_scan.add_argument("--inventory-key")
    p_scan.add_argument("--character-key")
    p_scan.add_argument("--slot1-key")
    p_scan.add_argument("--executables")
    p_scan.add_argument("--save-settings", action="store_true")
    p_scan.add_argument("--out-dir", help="Directory for timestamped GOOD JSON output")
    p_scan.add_argument("--out-file", help="Exact path for GOOD JSON output (e.g. data/raw/good-export.json)")
    p_scan.add_argument("--log-screenshots", action="store_true")
    p_scan.add_argument(
        "--sync-db",
        action="store_true",
        help="Write to data/raw/good-export.json (unless --out-file is set) and run scripts/build_db.py",
    )
    p_scan.set_defaults(func=cmd_scan)

    return parser


def main() -> int:
    parser = build_parser()
    args = parser.parse_args()
    return args.func(args)


if __name__ == "__main__":
    raise SystemExit(main())
