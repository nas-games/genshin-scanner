"""Privacy-safe local Genshin Impact active-account detection via UidInfo.txt SHA-256 hash.

Pure stdlib (no cv2/ctypes) so it imports cleanly on Linux CI and inside http_api.py.
Never logs, returns, or writes the raw numeric UID to public outputs.
"""

from __future__ import annotations

import hashlib
import json
import os
from pathlib import Path
import threading
from typing import Any

_CACHE_LOCK = threading.Lock()
_CACHE: dict[str, Any] = {
    "path": None,
    "mtime": None,
    "uid_hash": None,
}
_DEFAULT_REPO_ROOT = Path(__file__).resolve().parents[2]


def default_uid_info_path() -> Path | None:
    """Return Genshin Impact's local UidInfo.txt path on Windows, or None elsewhere."""
    user_profile = os.environ.get("USERPROFILE")
    if not user_profile:
        return None
    return Path(user_profile) / "AppData" / "LocalLow" / "miHoYo" / "Genshin Impact" / "UidInfo.txt"


def hash_uid(uid: str) -> str:
    """Return a 16-char lowercase SHA-256 hex digest for a numeric UID string."""
    cleaned = str(uid).strip()
    return hashlib.sha256(cleaned.encode("utf-8")).hexdigest()[:16]


def read_current_uid_hash(uid_file: Path | None = None) -> tuple[str | None, float | None]:
    """Read and hash the active UID from UidInfo.txt, cached by file mtime."""
    target = uid_file if uid_file is not None else default_uid_info_path()
    if target is None:
        return None, None
    try:
        st = target.stat()
    except OSError:
        return None, None

    mtime = float(st.st_mtime)
    path_str = str(target)
    with _CACHE_LOCK:
        if _CACHE["path"] == path_str and _CACHE["mtime"] == mtime:
            return _CACHE["uid_hash"], mtime

    uid_hash: str | None = None
    try:
        raw = target.read_text(encoding="utf-8", errors="ignore").strip()
        if raw.isdigit() and 6 <= len(raw) <= 12:
            uid_hash = hash_uid(raw)
    except OSError:
        uid_hash = None

    with _CACHE_LOCK:
        _CACHE["path"] = path_str
        _CACHE["mtime"] = mtime
        _CACHE["uid_hash"] = uid_hash
    return uid_hash, mtime


def _registry_path(repo_root: Path | None = None) -> Path:
    root = repo_root if repo_root is not None else _DEFAULT_REPO_ROOT
    return root / "data" / "accounts" / "accounts.json"


def _load_registry(repo_root: Path | None = None) -> dict[str, Any]:
    path = _registry_path(repo_root)
    if not path.is_file():
        return {"version": 1, "default_account": "main", "accounts": []}
    return json.loads(path.read_text(encoding="utf-8"))


def _account_uid_hash(account: dict[str, Any]) -> str | None:
    explicit = account.get("uid_hash")
    if isinstance(explicit, str) and len(explicit) == 16:
        return explicit.lower()
    raw_uid = account.get("uid")
    if raw_uid is not None and str(raw_uid).strip().isdigit():
        return hash_uid(str(raw_uid))
    return None


def detect_active_account(
    repo_root: Path | None = None,
    uid_file: Path | None = None,
) -> dict[str, Any]:
    """Match the currently logged-in UidInfo.txt hash against data/accounts/accounts.json.

    Returns only safe non-secret metadata (never the raw UID or hash).
    """
    uid_hash, mtime = read_current_uid_hash(uid_file=uid_file)
    if not uid_hash:
        return {
            "detected": False,
            "slug": None,
            "label": None,
            "server": None,
            "method": "uid_file_missing",
            "uid_present": False,
            "uid_mtime": None,
            "bound": False,
        }

    try:
        reg = _load_registry(repo_root)
    except Exception:
        return {
            "detected": False,
            "slug": None,
            "label": None,
            "server": None,
            "method": "registry_error",
            "uid_present": True,
            "uid_mtime": mtime,
            "bound": False,
        }

    for acc in reg.get("accounts") or []:
        if not isinstance(acc, dict) or not acc.get("slug"):
            continue
        if _account_uid_hash(acc) == uid_hash:
            return {
                "detected": True,
                "slug": str(acc["slug"]),
                "label": str(acc.get("label") or acc["slug"]),
                "server": str(acc.get("server") or ""),
                "method": "uid_file",
                "uid_present": True,
                "uid_mtime": mtime,
                "bound": True,
            }

    return {
        "detected": False,
        "slug": None,
        "label": None,
        "server": None,
        "method": "uid_file_unbound",
        "uid_present": True,
        "uid_mtime": mtime,
        "bound": False,
    }


def bind_current_uid_to_account(
    slug: str,
    repo_root: Path | None = None,
    uid_file: Path | None = None,
) -> dict[str, Any]:
    """Bind the currently active UidInfo.txt SHA-256 hash to one account slug atomically."""
    uid_hash, mtime = read_current_uid_hash(uid_file=uid_file)
    if not uid_hash:
        return {
            "ok": False,
            "error": "Genshin Impact UidInfo.txt not found or invalid. Log into the game once first.",
        }

    reg_path = _registry_path(repo_root)
    if not reg_path.is_file():
        return {"ok": False, "error": f"Accounts registry not found: {reg_path}"}

    reg = json.loads(reg_path.read_text(encoding="utf-8"))
    accounts = reg.get("accounts") or []
    target_acc: dict[str, Any] | None = None
    for acc in accounts:
        if isinstance(acc, dict) and str(acc.get("slug") or "") == slug:
            target_acc = acc
            break
    if target_acc is None:
        return {"ok": False, "error": f"Unknown account slug: {slug}"}

    # Ensure each UID hash maps uniquely to at most one registered account.
    for acc in accounts:
        if not isinstance(acc, dict):
            continue
        if acc is target_acc:
            acc["uid_hash"] = uid_hash
        elif isinstance(acc.get("uid_hash"), str) and acc["uid_hash"].lower() == uid_hash:
            acc["uid_hash"] = None

    tmp_path = reg_path.with_suffix(".json.tmp")
    tmp_path.write_text(
        json.dumps(reg, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )
    os.replace(tmp_path, reg_path)

    return {
        "ok": True,
        "slug": str(target_acc["slug"]),
        "label": str(target_acc.get("label") or target_acc["slug"]),
        "server": str(target_acc.get("server") or ""),
        "bound": True,
        "uid_mtime": mtime,
    }
