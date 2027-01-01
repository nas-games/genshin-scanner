#!/usr/bin/env python3
"""Agent-friendly CLI wrapper for GenshinScanner.

Provides zero-UAC preflight checks, config & update inspection, debug screenshot
listing, log inspection, MSBuild compilation, elevated scan orchestration with
structured JSON output, and optional post-scan database compilation.
"""

from __future__ import annotations

import argparse
import ctypes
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

if sys.platform == "win32":
    from ctypes import wintypes
else:  # pragma: no cover - non-Windows CI compatibility
    wintypes = None  # type: ignore[assignment]

if str(Path(__file__).resolve().parent) not in sys.path:
    sys.path.insert(0, str(Path(__file__).resolve().parent))
from live_map.account_detect import (  # noqa: E402
    bind_current_uid_to_account,
    detect_active_account,
)


REPO_ROOT = Path(__file__).resolve().parent.parent
SCANNER_DIR = REPO_ROOT / "tools" / "GenshinScanner"
SCANNER_EXE = SCANNER_DIR / "GenshinScanner.exe"
SCANNER_CONFIG = SCANNER_DIR / "GenshinScanner.exe.config"
SCANNER_SRC_SLN = REPO_ROOT / "tools" / "GenshinScanner_src" / "GenshinScanner.sln"
SCANNER_BIN_RELEASE = (
    REPO_ROOT / "tools" / "GenshinScanner_src" / "GenshinScanner" / "bin" / "x64" / "Release"
)
ACCOUNTS_DIR = REPO_ROOT / "data" / "accounts"
ACCOUNTS_REGISTRY_PATH = ACCOUNTS_DIR / "accounts.json"
ENV_LOCAL_PATH = REPO_ROOT / ".env.local"
GOOD_EXPORT_PATH = ACCOUNTS_DIR / "main" / "raw" / "good-export.json"
RECIPES_EXPORT_PATH = ACCOUNTS_DIR / "main" / "raw" / "recipes-export.json"
BUILD_DB_SCRIPT = REPO_ROOT / "scripts" / "build_db.py"
DIMBREATH_COMMITS_URL = "https://api.github.com/repos/DimbreathBot/AnimeGameData/commits?per_page=10"

SLUG_PATTERN = re.compile(r"^[a-z0-9][a-z0-9_-]{0,31}$")
SAFE_ENV_ACCOUNT_KEY_PATTERN = re.compile(
    r"^ACCOUNT_([A-Z0-9_-]+)_GENSHIN_(SERVER|NICKNAME|UID)$"
)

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


def _read_json_tolerant(path: Path) -> Any:
    """Read UTF-8 JSON tolerantly (handles optional BOM and CRLF/LF newlines)."""
    return json.loads(path.read_text(encoding="utf-8-sig"))


def _write_json_lf(path: Path, data: Any) -> None:
    """Write formatted UTF-8 JSON with Unix LF newlines and a trailing newline."""
    path.parent.mkdir(parents=True, exist_ok=True)
    text = json.dumps(data, indent=2, ensure_ascii=False) + "\n"
    with path.open("w", encoding="utf-8", newline="\n") as handle:
        handle.write(text)


def _parse_env_file(env_path: Path = ENV_LOCAL_PATH) -> dict[str, str]:
    """Parse optional .env.local at runtime, retaining ONLY safe non-credential keys.

    Never reads, returns, logs, or persists email, password, mobile number, or
    HoYoverse account IDs. Missing files simply yield an empty dict.
    """
    if not env_path.exists() or not env_path.is_file():
        return {}
    try:
        raw_text = env_path.read_text(encoding="utf-8-sig")
    except OSError:
        return {}

    safe_values: dict[str, str] = {}
    for raw_line in raw_text.splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#"):
            continue
        if line.startswith("export "):
            line = line[7:].strip()
        if "=" not in line:
            continue
        key, _, val = line.partition("=")
        key = key.strip()
        if key != "GENSHIN_DEFAULT_ACCOUNT" and not SAFE_ENV_ACCOUNT_KEY_PATTERN.match(key):
            continue
        val = val.strip()
        if len(val) >= 2 and val[0] == val[-1] and val[0] in ('"', "'"):
            val = val[1:-1].strip()
        if val:
            safe_values[key] = val
    return safe_values


def _get_account_env_value(env_vars: dict[str, str], slug: str, field: str) -> str | None:
    """Lookup ACCOUNT_<UPPER_SLUG>_GENSHIN_<FIELD> safely from parsed env vars."""
    upper_slug = slug.upper()
    underscore_slug = upper_slug.replace("-", "_")
    for candidate_slug in (upper_slug, underscore_slug):
        val = env_vars.get(f"ACCOUNT_{candidate_slug}_GENSHIN_{field}")
        if val:
            return val
    return None


def _load_accounts_registry() -> dict[str, Any]:
    """Load data/accounts/accounts.json with fallback to a default main registry."""
    if not ACCOUNTS_REGISTRY_PATH.exists():
        return {
            "version": 1,
            "default_account": "main",
            "accounts": [
                {
                    "slug": "main",
                    "label": "Main",
                    "server": "",
                    "uid": None,
                    "uid_public": False,
                    "default": True,
                    "traveler_name": None,
                    "wanderer_name": None,
                    "created_at": None,
                }
            ],
        }
    data = _read_json_tolerant(ACCOUNTS_REGISTRY_PATH)
    if not isinstance(data, dict) or not isinstance(data.get("accounts"), list):
        raise ValueError(f"Malformed account registry at {ACCOUNTS_REGISTRY_PATH}.")
    return data


def _save_accounts_registry(registry: dict[str, Any]) -> None:
    """Persist data/accounts/accounts.json in UTF-8 with LF newlines."""
    _write_json_lf(ACCOUNTS_REGISTRY_PATH, registry)


def resolve_account_paths(slug: str) -> dict[str, Path]:
    """Return canonical per-account raw, override, and compiled output paths."""
    acc_dir = ACCOUNTS_DIR / slug
    return {
        "account_dir": acc_dir,
        "good_export_path": acc_dir / "raw" / "good-export.json",
        "recipes_export_path": acc_dir / "raw" / "recipes-export.json",
        "teams_source_path": acc_dir / "overrides" / "teams.source.json",
        "pity_source_path": acc_dir / "overrides" / "pity.source.json",
        "docs_data_dir": REPO_ROOT / "docs" / "data" / slug,
    }


def _extract_explicit_account_arg(args: argparse.Namespace | None) -> str | None:
    if args is None:
        return None
    sub_acc = getattr(args, "account_sub", None)
    if sub_acc:
        return str(sub_acc).strip()
    top_acc = getattr(args, "account", None)
    if top_acc:
        return str(top_acc).strip()
    return None


def resolve_account(
    args: argparse.Namespace | None = None,
    *,
    env_vars: dict[str, str] | None = None,
    registry: dict[str, Any] | None = None,
) -> tuple[str, dict[str, Any], dict[str, Any], dict[str, str]]:
    """Resolve active account slug, registry entry, full registry, and safe env vars.

    Precedence:
      1. --account <slug>
      2. GENSHIN_DEFAULT_ACCOUNT from optional .env.local
      3. default_account from data/accounts/accounts.json
      4. "main"
    """
    parsed_env = _parse_env_file() if env_vars is None else env_vars
    reg = _load_accounts_registry() if registry is None else registry

    accounts_list: list[dict[str, Any]] = [
        a for a in reg.get("accounts", []) if isinstance(a, dict) and a.get("slug")
    ]
    by_slug = {str(a["slug"]): a for a in accounts_list}

    explicit = _extract_explicit_account_arg(args)
    env_default = parsed_env.get("GENSHIN_DEFAULT_ACCOUNT")
    reg_default = reg.get("default_account")
    if not reg_default:
        flagged = [str(a["slug"]) for a in accounts_list if a.get("default") is True]
        reg_default = flagged[0] if flagged else None

    candidate = explicit or env_default or reg_default or "main"
    if candidate.strip().lower() == "auto":
        det = detect_active_account(REPO_ROOT)
        if not det.get("detected") or not det.get("slug"):
            raise ValueError(
                "Could not auto-detect active Genshin Impact account from UidInfo.txt. "
                "Bind the current login first with 'genshin_scanner.py accounts bind-uid <slug>' "
                "or pass --account <slug>."
            )
        candidate = str(det["slug"])
    slug = candidate.strip()
    if slug not in by_slug and slug.lower() in by_slug:
        slug = slug.lower()

    if slug not in by_slug:
        available = ", ".join(by_slug.keys()) if by_slug else "(none)"
        raise ValueError(
            f"Unknown account slug '{candidate}'. Available accounts: {available}."
        )

    return slug, by_slug[slug], reg, parsed_env


def _account_has_export(paths: dict[str, Path]) -> bool:
    """Return True if the account has non-empty GOOD or recipe export data."""
    good_path = paths["good_export_path"]
    if good_path.exists():
        try:
            data = _read_json_tolerant(good_path)
            if (
                len(data.get("characters") or []) > 0
                or len(data.get("weapons") or []) > 0
                or len(data.get("artifacts") or []) > 0
                or len(data.get("materials") or {}) > 0
            ):
                return True
        except Exception:
            pass
    recipes_path = paths["recipes_export_path"]
    if recipes_path.exists():
        try:
            rdata = _read_json_tolerant(recipes_path)
            if len(rdata.get("recipes") or []) > 0:
                return True
        except Exception:
            pass
    return False


# Design rationale (Cross-Account Contamination Guard):
# GenshinScanner C# is intentionally kept untouched: OCR of the translucent UID
# watermark in the bottom-right corner over arbitrary 3D terrain (and hidden
# during the Cook menu) is brittle without forbidden elevated calibration scans.
# Instead, this wrapper guards account boundaries deterministically in Python
# by comparing the pre-scan and post-scan character rosters before committing.
def detect_account_contamination(
    previous_good: dict[str, Any] | None,
    candidate_good: dict[str, Any],
    force: bool = False,
) -> tuple[bool, str | None]:
    """Detect sharp roster mismatch indicating the wrong HoYoverse account was logged in."""
    if force or not isinstance(previous_good, dict) or not isinstance(candidate_good, dict):
        return False, None

    prev_chars = [c for c in (previous_good.get("characters") or []) if isinstance(c, dict) and c.get("key")]
    cand_chars = [c for c in (candidate_good.get("characters") or []) if isinstance(c, dict) and c.get("key")]

    if len(prev_chars) < 5 or len(cand_chars) < 5:
        return False, None

    prev_non_traveler = {
        str(c["key"]) for c in prev_chars if not str(c["key"]).startswith("Traveler")
    }
    cand_non_traveler = {
        str(c["key"]) for c in cand_chars if not str(c["key"]).startswith("Traveler")
    }

    union = prev_non_traveler | cand_non_traveler
    if not union:
        return False, None

    intersection = prev_non_traveler & cand_non_traveler
    jaccard = len(intersection) / len(union)

    prev_travelers = sorted(
        str(c["key"]).removeprefix("Traveler") or "Adaptive"
        for c in prev_chars
        if str(c["key"]).startswith("Traveler")
    )
    cand_travelers = sorted(
        str(c["key"]).removeprefix("Traveler") or "Adaptive"
        for c in cand_chars
        if str(c["key"]).startswith("Traveler")
    )

    if jaccard < 0.35:
        traveler_note = ""
        if prev_travelers != cand_travelers:
            traveler_note = (
                f"; Traveler element changed ({'/'.join(prev_travelers) or 'none'} -> "
                f"{'/'.join(cand_travelers) or 'none'})"
            )
        reason = (
            f"Roster mismatch detected (Jaccard similarity {jaccard:.2f} < 0.35: "
            f"{len(intersection)}/{len(union)} shared non-Traveler characters{traveler_note}). "
            f"Restored previous GOOD export; verify active game login or re-run with --force-account."
        )
        return True, reason

    return False, None


def _read_good_export_info(good_path: Path = GOOD_EXPORT_PATH) -> dict[str, Any]:
    if not good_path.exists():
        return {"exists": False, "path": str(good_path)}
    stat = good_path.stat()
    mtime = datetime.fromtimestamp(stat.st_mtime, tz=timezone.utc).isoformat()
    try:
        data = _read_json_tolerant(good_path)
        counts = {
            "characters": len(data.get("characters", [])),
            "weapons": len(data.get("weapons", [])),
            "artifacts": len(data.get("artifacts", [])),
            "materials": len(data.get("materials") or {}),
        }
        source = data.get("source")
        version = data.get("version")
    except Exception:
        counts = {}
        source = None
        version = None
    return {
        "exists": True,
        "path": str(good_path),
        "modified_utc": mtime,
        "good_version": version,
        "source": source,
        "counts": counts,
    }


def _read_recipes_export_info(recipes_path: Path = RECIPES_EXPORT_PATH) -> dict[str, Any]:
    if not recipes_path.exists():
        return {"exists": False, "path": str(recipes_path)}
    stat = recipes_path.stat()
    mtime = datetime.fromtimestamp(stat.st_mtime, tz=timezone.utc).isoformat()
    try:
        data = _read_json_tolerant(recipes_path)
        recipes_list = data.get("recipes") or []
        count = len(recipes_list)
        scanned_at = data.get("scanned_at")
    except Exception:
        count = 0
        scanned_at = None
    return {
        "exists": True,
        "path": str(recipes_path),
        "modified_utc": mtime,
        "scanned_at": scanned_at,
        "count": count,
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


def _read_docs_db_info(
    slug: str = "main",
    good_path: Path | None = None,
    recipes_path: Path | None = None,
) -> dict[str, Any]:
    paths = resolve_account_paths(slug)
    target_good = good_path or paths["good_export_path"]
    target_recipes = recipes_path or paths["recipes_export_path"]
    manifest_path = paths["docs_data_dir"] / "manifest.json"
    if not manifest_path.exists():
        return {
            "exists": False,
            "account": slug,
            "path": str(manifest_path),
            "in_sync_with_export": False,
        }
    st = manifest_path.stat()
    good_in_sync = not target_good.exists() or st.st_mtime >= target_good.stat().st_mtime
    recipes_in_sync = not target_recipes.exists() or st.st_mtime >= target_recipes.stat().st_mtime
    in_sync = good_in_sync and recipes_in_sync
    try:
        manifest = _read_json_tolerant(manifest_path)
        return {
            "exists": True,
            "account": slug,
            "path": str(manifest_path),
            "built_at": manifest.get("built_at"),
            "counts": manifest.get("counts"),
            "in_sync_with_export": in_sync,
        }
    except Exception as exc:
        return {
            "exists": True,
            "account": slug,
            "path": str(manifest_path),
            "error": str(exc),
            "in_sync_with_export": in_sync,
        }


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


def cmd_check(args: argparse.Namespace) -> int:
    try:
        slug, account_entry, registry, env_vars = resolve_account(args)
    except ValueError as exc:
        print(json.dumps({"status": "error", "error": str(exc)}, indent=2))
        return 1

    paths = resolve_account_paths(slug)
    available_accounts = [
        str(a["slug"])
        for a in registry.get("accounts", [])
        if isinstance(a, dict) and a.get("slug")
    ]
    uid_configured = bool(
        account_entry.get("uid") or _get_account_env_value(env_vars, slug, "UID")
    )

    tess_dir = SCANNER_DIR / "tessdata"
    tess_files = (
        [p.name for p in tess_dir.glob("*.traineddata")] if tess_dir.exists() else []
    )
    game = _find_game_window()
    inv_lists = _read_inventory_lists_info()
    good_info = _read_good_export_info(paths["good_export_path"])
    recipes_info = _read_recipes_export_info(paths["recipes_export_path"])
    docs_db = _read_docs_db_info(
        slug,
        paths["good_export_path"],
        paths["recipes_export_path"],
    )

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

    if getattr(args, "brief", False):
        brief_payload = {
            "status": "ready" if ready_to_scan else "not_ready",
            "ready_to_scan": ready_to_scan,
            "active_account": slug,
            "exe_up_to_date": exe_info.get("up_to_date", False),
            "resolution": game.get("resolution"),
            "supported_resolution": bool(game.get("supported_resolution")),
            "export_counts": good_info.get("counts") or {},
            "in_sync_with_export": docs_db.get("in_sync_with_export"),
        }
        print(json.dumps(brief_payload, indent=2))
        return 0

    payload = {
        "status": "ready" if ready_to_scan else "not_ready",
        "ready_to_scan": ready_to_scan,
        "active_account": slug,
        "account": {
            "slug": slug,
            "label": account_entry.get("label"),
            "server": account_entry.get("server") or "",
            "default": bool(account_entry.get("default", False)),
            "uid_public": bool(account_entry.get("uid_public", False)),
            "uid_configured": uid_configured,
        },
        "available_accounts": available_accounts,
        "good_export_path": str(paths["good_export_path"]),
        "recipes_export_path": str(paths["recipes_export_path"]),
        "shell_elevated": _is_admin(),
        "scanner_exe": exe_info,
        "tessdata": {"ready": len(tess_files) > 0, "files": tess_files},
        "inventorylists": inv_lists,
        "game_window": game,
        "good_export": good_info,
        "recipes_export": recipes_info,
        "docs_db": docs_db,
    }
    print(json.dumps(payload, indent=2))
    return 0


def cmd_config(args: argparse.Namespace) -> int:
    try:
        slug, _acc, _reg, _env = resolve_account(args)
    except ValueError as exc:
        print(json.dumps({"status": "error", "error": str(exc)}, indent=2))
        return 1

    paths = resolve_account_paths(slug)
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
        effective["EffectiveOutputPath"] = str(paths["good_export_path"].parent)
    else:
        effective["EffectiveOutputPath"] = effective["OutputPath"]

    if getattr(args, "brief", False):
        brief_payload = {
            "status": "ready" if ready_to_scan else "not_ready",
            "ready_to_scan": ready_to_scan,
            "active_account": slug,
            "exe_up_to_date": exe_info.get("up_to_date", False),
            "resolution": game.get("resolution"),
            "supported_resolution": bool(game.get("supported_resolution")),
            "export_counts": good_info.get("counts") or {},
            "in_sync_with_export": docs_db.get("in_sync_with_export"),
        }
        print(json.dumps(brief_payload, indent=2))
        return 0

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
            commit_obj = commit.get("commit") if isinstance(commit, dict) else None
            raw_msg = (
                str(commit_obj.get("message", ""))
                if isinstance(commit_obj, dict)
                else str(commit.get("title", ""))
            )
            title = raw_msg.splitlines()[0].strip() if raw_msg else ""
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

    if getattr(args, "brief", False):
        brief_payload = {
            "status": "ready" if ready_to_scan else "not_ready",
            "ready_to_scan": ready_to_scan,
            "active_account": slug,
            "exe_up_to_date": exe_info.get("up_to_date", False),
            "resolution": game.get("resolution"),
            "supported_resolution": bool(game.get("supported_resolution")),
            "export_counts": good_info.get("counts") or {},
            "in_sync_with_export": docs_db.get("in_sync_with_export"),
        }
        print(json.dumps(brief_payload, indent=2))
        return 0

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
            ps_arg_list = ",".join(
                "'" + ('"' + a.replace('"', '\\"') + '"' if any(c in a for c in (' ', '\t', '"')) else a).replace("'", "''") + "'"
                for a in full_args
            )
            ps_cmd = (
                f"$p = Start-Process -FilePath '{str(SCANNER_EXE)}' "
                f"-WorkingDirectory '{str(SCANNER_DIR)}' "
                f"-ArgumentList @({ps_arg_list}) -Verb RunAs -PassThru -Wait; "
                f"if (-not $p) {{ exit 1 }}; exit $p.ExitCode"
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


def _run_build_db_for_account(slug: str) -> tuple[int, dict[str, Any]]:
    """Run build_db.py --validate-only followed by build_db.py for `slug`."""
    build_script = REPO_ROOT / "scripts" / "build_db.py"
    if not build_script.exists():
        return 0, {
            "account": slug,
            "validate_exit_code": None,
            "build_exit_code": None,
            "stdout": "",
            "stderr": "",
        }
    val_proc = subprocess.run(
        [sys.executable, str(build_script), "--validate-only", "--account", slug],
        cwd=str(REPO_ROOT),
        capture_output=True,
        text=True,
    )
    build_proc = None
    if val_proc.returncode == 0:
        build_proc = subprocess.run(
            [sys.executable, str(build_script), "--account", slug],
            cwd=str(REPO_ROOT),
            capture_output=True,
            text=True,
        )
    ok = val_proc.returncode == 0 and (build_proc is not None and build_proc.returncode == 0)
    info = {
        "account": slug,
        "validate_exit_code": val_proc.returncode,
        "build_exit_code": build_proc.returncode if build_proc else None,
        "stdout": (build_proc.stdout if build_proc else val_proc.stdout).strip(),
        "stderr": (build_proc.stderr if build_proc else val_proc.stderr).strip(),
    }
    return (0 if ok else 1), info


def cmd_update_db(args: argparse.Namespace) -> int:
    try:
        slug, _acc, _reg, _env = resolve_account(args)
    except ValueError as exc:
        print(json.dumps({"status": "error", "error": str(exc)}, indent=2))
        return 1

    cli_args = ["--update-db"]
    if args.force:
        cli_args.append("--force")
    up_to_date, stale_reason = _is_exe_up_to_date()
    code, payload = _run_scanner_cli(cli_args)
    payload["active_account"] = slug
    if not up_to_date and stale_reason:
        payload["build_warning"] = stale_reason
    if code == 0 and getattr(args, "sync_ref", False):
        sync_proc = subprocess.run(
            ["node", str(REPO_ROOT / "scripts" / "sync_ref.mjs")],
            cwd=str(REPO_ROOT),
            capture_output=True,
            text=True,
        )
        build_code = None
        build_info: dict[str, Any] = {}
        if sync_proc.returncode == 0:
            build_code, build_info = _run_build_db_for_account(slug)
        payload["sync_ref"] = {
            "account": slug,
            "sync_ref_exit_code": sync_proc.returncode,
            "validate_exit_code": build_info.get("validate_exit_code"),
            "build_exit_code": build_info.get("build_exit_code"),
            "stdout": (build_info.get("stdout") or sync_proc.stdout).strip(),
            "stderr": (build_info.get("stderr") or sync_proc.stderr).strip(),
        }
        if sync_proc.returncode != 0 or (build_code is not None and build_code != 0):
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
    explicit_section = any(
        v is True
        for v in (
            args.weapons,
            args.artifacts,
            args.characters,
            args.materials,
            args.dev_items,
            recipes,
        )
    )

    if args.characters is not None:
        characters = args.characters
    elif targeted:
        characters = True
    elif explicit_section:
        characters = False
    elif args.sync_db:
        characters = True
    else:
        characters = None

    if args.weapons is not None:
        weapons = args.weapons
    elif with_gear:
        weapons = True
    elif targeted or explicit_section:
        weapons = False
    elif args.sync_db:
        weapons = True
    else:
        weapons = None

    if args.artifacts is not None:
        artifacts = args.artifacts
    elif with_gear:
        artifacts = True
    elif targeted or explicit_section:
        artifacts = False
    elif args.sync_db:
        artifacts = True
    else:
        artifacts = None

    has_good_scan = any(
        v is True for v in (weapons, artifacts, characters, args.materials, args.dev_items)
    )
    partial_scan = targeted or (
        has_good_scan and (weapons is False or artifacts is False or characters is False)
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


def _backup_good_file(target_path: Path) -> tuple[dict[str, Any] | None, str | None]:
    """Load and snapshot an existing GOOD JSON file in memory before overwriting."""
    if not target_path.exists():
        return None, None
    try:
        raw_text = target_path.read_text(encoding="utf-8-sig")
        parsed = json.loads(raw_text)
        if isinstance(parsed, dict):
            return parsed, raw_text
    except Exception:
        pass
    return None, None


def preserve_unscanned_sections(
    prev: dict[str, Any] | None,
    candidate: dict[str, Any],
    *,
    scanned_materials: bool,
    scanned_characters: bool = True,
    scanned_weapons: bool = True,
    scanned_artifacts: bool = True,
) -> dict[str, int]:
    """Carry over GOOD sections that a non-merge scan did not re-scan.

    A non-merge scan rewrites the whole GOOD file, which would otherwise wipe
    sections omitted from the scan (most commonly ``materials`` on standard scans,
    or ``characters``/``weapons``/``artifacts`` when ``--no-merge`` is forced on a
    partial scan). Mutates ``candidate`` in place.

    Returns:
        Mapping of section name -> number of carried-over entries (empty if none).
    """
    preserved: dict[str, int] = {}
    if not isinstance(prev, dict):
        return preserved

    section_flags = (
        ("materials", scanned_materials, dict),
        ("characters", scanned_characters, list),
        ("weapons", scanned_weapons, list),
        ("artifacts", scanned_artifacts, list),
    )
    for key, was_scanned, expected_type in section_flags:
        if was_scanned:
            continue
        prev_val = prev.get(key)
        cand_val = candidate.get(key)
        if isinstance(prev_val, expected_type) and prev_val and not cand_val:
            candidate[key] = prev_val
            preserved[key] = len(prev_val)
    return preserved


def _write_json_atomic(target_path: Path, data: Any) -> None:
    """Write JSON (LF newlines, UTF-8) via a temp file + atomic replace."""
    target_path.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = target_path.with_suffix(target_path.suffix + ".tmp")
    with tmp_path.open("w", encoding="utf-8", newline="\n") as handle:
        json.dump(data, handle, indent=2, ensure_ascii=False)
        handle.write("\n")
    os.replace(tmp_path, target_path)


def _restore_good_backup(target_path: Path, raw_text: str) -> None:
    """Restore a previously backed-up GOOD JSON file atomically."""
    target_path.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = target_path.with_suffix(target_path.suffix + ".tmp")
    with tmp_path.open("w", encoding="utf-8", newline="\n") as handle:
        handle.write(raw_text.replace("\r\n", "\n"))
    os.replace(tmp_path, target_path)


def cmd_scan(args: argparse.Namespace) -> int:
    try:
        slug, account_entry, _registry, env_vars = resolve_account(args)
    except ValueError as exc:
        print(json.dumps({"status": "error", "error": str(exc)}, indent=2))
        return 1

    paths = resolve_account_paths(slug)
    game = _find_game_window()
    if not game.get("running") or not game.get("window_visible") or not game.get("supported_resolution"):
        print(
            json.dumps(
                {
                    "status": "not_ready",
                    "active_account": slug,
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
    effective_traveler_name = (
        args.traveler_name
        or account_entry.get("traveler_name")
        or _get_account_env_value(env_vars, slug, "NICKNAME")
    )
    if effective_traveler_name:
        cli_args.extend(["--traveler-name", str(effective_traveler_name)])
    effective_wanderer_name = args.wanderer_name or account_entry.get("wanderer_name")
    if effective_wanderer_name:
        cli_args.extend(["--wanderer-name", str(effective_wanderer_name)])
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

    target_good_file: Path | None = None
    if args.out_file:
        target_good_file = Path(args.out_file).resolve()
        cli_args.extend(["--out-file", str(target_good_file)])
    elif has_good_scan and (args.sync_db or merge_output):
        target_good_file = paths["good_export_path"]
        target_good_file.parent.mkdir(parents=True, exist_ok=True)
        cli_args.extend(["--out-file", str(target_good_file)])

    if args.recipes_out_file:
        target_recipes_file = Path(args.recipes_out_file).resolve()
        cli_args.extend(["--recipes-out-file", str(target_recipes_file)])
    elif recipes is True and args.sync_db:
        target_recipes_file = paths["recipes_export_path"]
        target_recipes_file.parent.mkdir(parents=True, exist_ok=True)
        cli_args.extend(["--recipes-out-file", str(target_recipes_file)])
    if args.log_screenshots:
        cli_args.append("--log-screenshots")

    force_account = bool(getattr(args, "force_account", False))
    det_before = detect_active_account(REPO_ROOT)
    if (
        det_before.get("detected")
        and det_before.get("slug")
        and det_before["slug"] != slug
        and not force_account
    ):
        print(
            json.dumps(
                {
                    "status": "uid_mismatch_blocked",
                    "active_account": slug,
                    "detected_account": det_before,
                    "error": (
                        f"Active game login matches '{det_before.get('label')}' "
                        f"({det_before['slug']}), not '{account_entry.get('label') or slug}' ({slug}). "
                        f"Switch accounts in-game, use --account auto, or pass --force-account."
                    ),
                },
                indent=2,
            )
        )
        return 3

    prev_good_data: dict[str, Any] | None = None
    prev_good_raw: str | None = None
    if target_good_file is not None:
        # Always snapshot so unscanned sections (e.g. materials) can be carried over
        # after a non-merge full scan; the contamination guard below still only runs
        # when characters were part of the scan.
        prev_good_data, prev_good_raw = _backup_good_file(target_good_file)

    up_to_date, stale_reason = _is_exe_up_to_date()
    code, payload = _run_scanner_cli(cli_args)
    payload["active_account"] = slug
    if not up_to_date and stale_reason:
        payload["build_warning"] = stale_reason

    if (
        code == 0
        and target_good_file is not None
        and target_good_file.exists()
        and prev_good_data is not None
        and prev_good_raw is not None
    ):
        try:
            candidate_good = _read_json_tolerant(target_good_file)
        except Exception:
            candidate_good = None
        if isinstance(candidate_good, dict) and characters is not False:
            contaminated, reason = detect_account_contamination(
                prev_good_data,
                candidate_good,
                force=force_account,
            )
            if contaminated:
                _restore_good_backup(target_good_file, prev_good_raw)
                payload["status"] = "account_contamination_blocked"
                payload["contamination_detected"] = True
                payload["error"] = reason
                print(json.dumps(payload, indent=2))
                return 3
        if isinstance(candidate_good, dict) and not merge_output:
            preserved = preserve_unscanned_sections(
                prev_good_data,
                candidate_good,
                scanned_materials=bool(args.materials or args.dev_items),
                scanned_characters=characters is not False,
                scanned_weapons=weapons is not False,
                scanned_artifacts=artifacts is not False,
            )
            if preserved:
                _write_json_atomic(target_good_file, candidate_good)
                payload["preserved_sections"] = preserved

    if code == 0 and args.sync_db:
        build_code, build_info = _run_build_db_for_account(slug)
        if build_code == 0 and getattr(args, "sync_icons", False):
            icon_proc = subprocess.run(
                [sys.executable, str(REPO_ROOT / "scripts" / "sync_icons.py"), "--account", slug],
                cwd=str(REPO_ROOT),
                capture_output=True,
                text=True,
            )
            icon_out = (icon_proc.stdout or "").strip()
            payload["sync_icons"] = {
                "exit_code": icon_proc.returncode,
                "summary": icon_out.splitlines()[0] if icon_out else "",
            }
            if icon_proc.returncode == 0 and "0 downloaded" not in icon_out:
                build_code, build_info = _run_build_db_for_account(slug)
        payload["build_db"] = {
            "account": slug,
            "validate_exit_code": build_info["validate_exit_code"],
            "build_exit_code": build_info["build_exit_code"],
            "stdout": build_info["stdout"],
            "stderr": build_info["stderr"],
        }
        if build_code != 0:
            code = 1

    if code == 0 and not (payload.get("errors") or []):
        det_after = detect_active_account(REPO_ROOT)
        if det_after.get("uid_present") and not det_after.get("bound"):
            bind_res = bind_current_uid_to_account(slug, REPO_ROOT)
            if bind_res.get("ok"):
                payload["uid_auto_bound"] = True

    print(json.dumps(payload, indent=2))
    return code


def _scaffold_account_files(slug: str) -> list[str]:
    """Create empty schema-valid raw and override files for a new account."""
    paths = resolve_account_paths(slug)
    scaffolds: list[tuple[Path, Any]] = [
        (
            paths["good_export_path"],
            {
                "format": "GOOD",
                "version": 3,
                "source": "GenshinScanner",
                "characters": [],
                "weapons": [],
                "artifacts": [],
                "materials": {},
            },
        ),
        (
            paths["recipes_export_path"],
            {
                "source": "GenshinScanner",
                "scanned_at": None,
                "recipes": [],
            },
        ),
        (paths["teams_source_path"], []),
        (
            paths["pity_source_path"],
            {
                "banners": {
                    "character": {
                        "pity_5": 0,
                        "pity_4": 0,
                        "guaranteed_featured_5": False,
                        "guaranteed_featured_4": False,
                        "radiance_counter": 0,
                    },
                    "weapon": {
                        "pity_5": 0,
                        "pity_4": 0,
                        "guaranteed_featured_5": False,
                        "guaranteed_featured_4": False,
                        "fate_points": 0,
                        "fate_target_key": None,
                    },
                    "chronicled": {
                        "pity_5": 0,
                        "pity_4": 0,
                        "fate_points": 0,
                        "fate_target_key": None,
                    },
                    "standard": {
                        "pity_5": 0,
                        "pity_4": 0,
                    },
                },
                "resources": {
                    "primogems": 0,
                    "intertwined_fate": 0,
                    "acquaint_fate": 0,
                    "starglitter": 0,
                },
                "history": [],
            },
        ),
    ]
    created: list[str] = []
    for file_path, payload in scaffolds:
        if not file_path.exists():
            _write_json_lf(file_path, payload)
            created.append(str(file_path))
    return created


def cmd_accounts_list(args: argparse.Namespace) -> int:
    registry = _load_accounts_registry()
    env_vars = _parse_env_file()
    rows: list[dict[str, Any]] = []
    for acc in registry.get("accounts", []):
        if not isinstance(acc, dict) or not acc.get("slug"):
            continue
        slug = str(acc["slug"])
        paths = resolve_account_paths(slug)
        uid_public = bool(acc.get("uid_public", False))
        uid_configured = bool(
            acc.get("uid") or _get_account_env_value(env_vars, slug, "UID")
        )
        rows.append(
            {
                "slug": slug,
                "label": acc.get("label") or slug,
                "server": acc.get("server") or "",
                "default": bool(acc.get("default", False)),
                "uid_public": uid_public,
                "uid": acc.get("uid") if uid_public else None,
                "uid_configured": uid_configured,
                "has_export": _account_has_export(paths),
                "traveler_name": acc.get("traveler_name"),
                "wanderer_name": acc.get("wanderer_name"),
            }
        )

    if getattr(args, "table", False):
        header = f"{'SLUG':<14} {'LABEL':<18} {'SERVER':<8} {'DEFAULT':<8} {'EXPORT':<7} {'TRAVELER'}"
        print(header)
        print("-" * len(header))
        for r in rows:
            print(
                f"{r['slug']:<14} {str(r['label']):<18} {str(r['server']):<8} "
                f"{('yes' if r['default'] else 'no'):<8} {('yes' if r['has_export'] else 'no'):<7} "
                f"{r['traveler_name'] or '-'}"
            )
        return 0

    print(
        json.dumps(
            {
                "status": "ok",
                "default_account": registry.get("default_account"),
                "count": len(rows),
                "accounts": rows,
            },
            indent=2,
        )
    )
    return 0


def cmd_accounts_add(args: argparse.Namespace) -> int:
    slug = str(args.slug or "").strip()
    if not SLUG_PATTERN.match(slug):
        print(
            json.dumps(
                {
                    "status": "error",
                    "error": f"Invalid account slug '{slug}'. Must match ^[a-z0-9][a-z0-9_-]{{0,31}}$.",
                },
                indent=2,
            )
        )
        return 1

    registry = _load_accounts_registry()
    accounts: list[dict[str, Any]] = registry.setdefault("accounts", [])
    if any(isinstance(a, dict) and a.get("slug") == slug for a in accounts):
        print(
            json.dumps(
                {"status": "error", "error": f"Account slug '{slug}' already exists."},
                indent=2,
            )
        )
        return 1

    env_vars = _parse_env_file()
    server = args.server if args.server is not None else (_get_account_env_value(env_vars, slug, "SERVER") or "")
    traveler_name = (
        args.traveler_name
        if args.traveler_name is not None
        else _get_account_env_value(env_vars, slug, "NICKNAME")
    )
    label = args.label or traveler_name or slug.replace("-", " ").replace("_", " ").title()
    make_default = bool(args.default) or len(accounts) == 0

    if make_default:
        for existing in accounts:
            if isinstance(existing, dict):
                existing["default"] = False
        registry["default_account"] = slug

    entry: dict[str, Any] = {
        "slug": slug,
        "label": label,
        "server": server,
        "uid": None,
        "uid_public": False,
        "default": make_default,
        "traveler_name": traveler_name,
        "wanderer_name": args.wanderer_name,
        "created_at": datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z"),
    }
    accounts.append(entry)
    created_files = _scaffold_account_files(slug)
    _save_accounts_registry(registry)

    print(
        json.dumps(
            {
                "status": "ok",
                "account": entry,
                "scaffolded_files": created_files,
            },
            indent=2,
        )
    )
    return 0


def cmd_accounts_remove(args: argparse.Namespace) -> int:
    slug = str(args.slug or "").strip()
    registry = _load_accounts_registry()
    accounts: list[dict[str, Any]] = [
        a for a in registry.get("accounts", []) if isinstance(a, dict) and a.get("slug")
    ]
    target = next((a for a in accounts if a.get("slug") == slug), None)
    if target is None:
        print(json.dumps({"status": "error", "error": f"Unknown account slug '{slug}'."}, indent=2))
        return 1

    if len(accounts) <= 1:
        print(
            json.dumps(
                {
                    "status": "error",
                    "error": "Cannot remove the last remaining account.",
                },
                indent=2,
            )
        )
        return 1

    if target.get("default") is True or registry.get("default_account") == slug:
        print(
            json.dumps(
                {
                    "status": "error",
                    "error": f"Account '{slug}' is currently the default account. Run 'accounts set-default <other_slug>' first.",
                },
                indent=2,
            )
        )
        return 1

    registry["accounts"] = [a for a in accounts if a.get("slug") != slug]
    _save_accounts_registry(registry)

    purged = False
    acc_dir = resolve_account_paths(slug)["account_dir"]
    if getattr(args, "purge", False):
        if acc_dir.exists():
            shutil.rmtree(acc_dir)
            purged = True
        docs_acc_dir = REPO_ROOT / "docs" / "data" / slug
        if docs_acc_dir.exists():
            shutil.rmtree(docs_acc_dir)

    build_code, build_info = _run_build_db_for_account(str(registry.get("default_account") or "main"))
    print(
        json.dumps(
            {
                "status": "ok" if build_code == 0 else "warning",
                "removed": slug,
                "purged_directory": purged,
                "remaining_accounts": [a["slug"] for a in registry["accounts"]],
                "build_exit_code": build_info["build_exit_code"],
            },
            indent=2,
        )
    )
    return 0 if build_code == 0 else 1


def cmd_accounts_set_default(args: argparse.Namespace) -> int:
    slug = str(args.slug or "").strip()
    registry = _load_accounts_registry()
    accounts: list[dict[str, Any]] = [
        a for a in registry.get("accounts", []) if isinstance(a, dict) and a.get("slug")
    ]
    if not any(a.get("slug") == slug for a in accounts):
        available = ", ".join(str(a["slug"]) for a in accounts)
        print(
            json.dumps(
                {
                    "status": "error",
                    "error": f"Unknown account slug '{slug}'. Available accounts: {available}.",
                },
                indent=2,
            )
        )
        return 1

    for acc in accounts:
        acc["default"] = acc.get("slug") == slug
    registry["default_account"] = slug
    _save_accounts_registry(registry)

    build_code, build_info = _run_build_db_for_account(slug)
    print(
        json.dumps(
            {
                "status": "ok" if build_code == 0 else "warning",
                "default_account": slug,
                "build_exit_code": build_info["build_exit_code"],
            },
            indent=2,
        )
    )
    return 0 if build_code == 0 else 1


def cmd_detect_account(_args: argparse.Namespace) -> int:
    print(json.dumps(detect_active_account(REPO_ROOT), indent=2))
    return 0


def cmd_accounts_bind_uid(args: argparse.Namespace) -> int:
    res = bind_current_uid_to_account(str(args.slug).strip(), REPO_ROOT)
    print(json.dumps(res, indent=2))
    return 0 if res.get("ok") else 1


def _add_account_args(p: argparse.ArgumentParser, *, include_force: bool = False) -> None:
    p.add_argument(
        "--account",
        dest="account_sub",
        default=None,
        help="Account slug from data/accounts/accounts.json (defaults to .env.local or registry default)",
    )
    if include_force:
        p.add_argument(
            "--force-account",
            action="store_true",
            help="Bypass cross-account roster contamination guard when overwriting an existing GOOD export",
        )


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="Agent CLI wrapper for GenshinScanner.")
    parser.add_argument(
        "--account",
        default=None,
        help="Default account slug for subcommands (overridden by subcommand --account)",
    )
    sub = parser.add_subparsers(dest="command", required=True)

    p_check = sub.add_parser("check", help="Check game window, scanner files, and export status (no UAC)")
    _add_account_args(p_check)
    p_check.add_argument("--brief", action="store_true", help="Print compact readiness summary")
    p_check.set_defaults(func=cmd_check)

    p_cfg = sub.add_parser("config", help="Inspect effective GenshinScanner configuration (no UAC)")
    _add_account_args(p_cfg)
    p_cfg.set_defaults(func=cmd_config)

    p_cu = sub.add_parser("check-updates", help="Check Dimbreath AnimeGameData for newer version (no UAC)")
    p_cu.set_defaults(func=cmd_check_updates)

    p_det = sub.add_parser("detect-account", help="Auto-detect the active Genshin Impact account via local UidInfo.txt hash (no UAC)")
    p_det.set_defaults(func=cmd_detect_account)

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
    _add_account_args(p_upd, include_force=True)
    p_upd.add_argument("--force", action="store_true", help="Force re-download of lookup lists")
    p_upd.add_argument("--sync-ref", action="store_true", help="Also run scripts/sync_ref.mjs and rebuild docs/data/")
    p_upd.set_defaults(func=cmd_update_db)

    p_gui = sub.add_parser("gui", help="Launch GenshinScanner WinForms GUI elevated")
    p_gui.set_defaults(func=cmd_gui)

    p_scan = sub.add_parser("scan", help="Run headless GenshinScanner OCR scan")
    _add_account_args(p_scan, include_force=True)
    p_scan.add_argument("--weapons", action=argparse.BooleanOptionalAction, default=None)
    p_scan.add_argument("--artifacts", action=argparse.BooleanOptionalAction, default=None)
    p_scan.add_argument("--characters", action=argparse.BooleanOptionalAction, default=None)
    p_scan.add_argument("--materials", action=argparse.BooleanOptionalAction, default=None)
    p_scan.add_argument("--dev-items", action=argparse.BooleanOptionalAction, default=None)
    p_scan.add_argument("--recipes", action=argparse.BooleanOptionalAction, default=None, help="Scan unlocked cooking recipes from Cook menu (stove)")
    p_scan.add_argument("--recipes-out-file", help="Exact path for recipe export JSON (e.g. data/accounts/<slug>/raw/recipes-export.json)")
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
    p_scan.add_argument("--out-file", help="Exact path for GOOD JSON output (e.g. data/accounts/<slug>/raw/good-export.json)")
    p_scan.add_argument("--log-screenshots", action="store_true")
    p_scan.add_argument(
        "--sync-db",
        action="store_true",
        help="Write to data/accounts/<slug>/raw/good-export.json (unless --out-file is set) and run scripts/build_db.py --account <slug>",
    )
    p_scan.add_argument(
        "--sync-icons",
        action="store_true",
        help="With --sync-db, also cache any newly referenced icon PNGs via sync_icons.py and refresh local icon URLs",
    )
    p_scan.set_defaults(func=cmd_scan)

    p_acc = sub.add_parser("accounts", help="Manage registered Genshin Impact accounts")
    acc_sub = p_acc.add_subparsers(dest="accounts_command", required=True)

    p_acc_list = acc_sub.add_parser("list", help="List registered accounts (safe public metadata only)")
    p_acc_list.add_argument("--table", action="store_true", help="Format as a compact human-readable table")
    p_acc_list.set_defaults(func=cmd_accounts_list)

    p_acc_add = acc_sub.add_parser("add", help="Register a new account and scaffold empty raw/override files")
    p_acc_add.add_argument("slug", help="Account slug (^[a-z0-9][a-z0-9_-]{0,31}$)")
    p_acc_add.add_argument("--label", help="Display label (defaults to traveler name or title-cased slug)")
    p_acc_add.add_argument("--server", default=None, help="Server name (e.g. Asia, America, Europe, TW/HK/MO)")
    p_acc_add.add_argument("--traveler-name", default=None, help="In-game Traveler nickname for scanner OCR")
    p_acc_add.add_argument("--wanderer-name", default=None, help="In-game Wanderer name for scanner OCR")
    p_acc_add.add_argument("--default", action="store_true", help="Make this the default account")
    p_acc_add.set_defaults(func=cmd_accounts_add)

    p_acc_rm = acc_sub.add_parser("remove", help="Remove a non-default account from accounts.json")
    p_acc_rm.add_argument("slug", help="Account slug to remove")
    p_acc_rm.add_argument("--purge", action="store_true", help="Also delete data/accounts/<slug>/ directory")
    p_acc_rm.set_defaults(func=cmd_accounts_remove)

    p_acc_def = acc_sub.add_parser("set-default", help="Set the default account in data/accounts/accounts.json")
    p_acc_def.add_argument("slug", help="Account slug to mark as default")
    p_acc_def.set_defaults(func=cmd_accounts_set_default)

    p_acc_bind = acc_sub.add_parser("bind-uid", help="Bind the currently logged-in Genshin Impact UidInfo.txt hash to an account slug")
    p_acc_bind.add_argument("slug", help="Account slug (e.g. main or alt)")
    p_acc_bind.set_defaults(func=cmd_accounts_bind_uid)

    return parser


def main() -> int:
    parser = build_parser()
    args = parser.parse_args()
    return args.func(args)


if __name__ == "__main__":
    raise SystemExit(main())
