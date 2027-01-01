"""Local CORS/Host-restricted HTTP API server for Live Map Sync (stdlib only)."""

from __future__ import annotations

from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import logging
import mimetypes
import os
from pathlib import Path
import re
import subprocess
import sys
import threading
import time
from typing import Any
from urllib.parse import parse_qs, unquote, urlsplit

from .account_detect import bind_current_uid_to_account, detect_active_account
from .logging_setup import daily_log_path, get_log_dir, get_memory_handler, normal_log_path

logger = logging.getLogger("live_map_sync")

MAX_BODY_BYTES = 65536
_LOOPBACK_HOSTS = frozenset({"127.0.0.1", "localhost", "::1"})
_LOCAL_ORIGIN_RE = re.compile(r"^http://(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$", re.IGNORECASE)
_EXT_VERSION_RE = re.compile(r"^[A-Za-z0-9._-]{1,32}$")
_EXT_CONNECTED_TTL_S = 30.0
_HOYOLAB_ORIGIN = "https://act.hoyolab.com"
_DEFAULT_DOCS_DIR = Path(__file__).resolve().parents[2] / "docs"
_DEFAULT_EXT_DIR = Path(__file__).resolve().parents[2] / "tools" / "hoyolab_live_bridge"
_REPO_ROOT = Path(__file__).resolve().parents[2]
_SCAN_ACTIONS: dict[str, tuple[str, list[str]]] = {
    "team": ("Update Team", ["--party", "--sync-db", "--sync-icons"]),
    "artifacts": (
        "Update Artifacts",
        ["--artifacts", "--no-weapons", "--no-characters", "--no-materials", "--no-dev-items", "--merge", "--sync-db", "--sync-icons"],
    ),
    "weapons": (
        "Update Weapons",
        ["--weapons", "--no-artifacts", "--no-characters", "--no-materials", "--no-dev-items", "--merge", "--sync-db", "--sync-icons"],
    ),
    "materials": (
        "Update Materials",
        ["--materials", "--no-weapons", "--no-artifacts", "--no-characters", "--no-dev-items", "--merge", "--sync-db", "--sync-icons"],
    ),
    "dev_items": (
        "Update Dev Items",
        ["--dev-items", "--no-weapons", "--no-artifacts", "--no-characters", "--no-materials", "--merge", "--sync-db", "--sync-icons"],
    ),
    "recipes": (
        "Update Recipes",
        ["--recipes", "--no-weapons", "--no-artifacts", "--no-characters", "--no-materials", "--no-dev-items", "--sync-db", "--sync-icons"],
    ),
}
_EXTRA_MIME_TYPES = {
    ".js": "application/javascript; charset=utf-8",
    ".mjs": "application/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".html": "text/html; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".webp": "image/webp",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".ico": "image/x-icon",
}


class LiveMapHTTPServer(ThreadingHTTPServer):
    """Threaded local HTTP server with daemon worker threads.

    Disable SO_REUSEADDR on Windows so a second instance fails fast with
    WSAEADDRINUSE (10048) instead of silently sharing the listening port.
    """

    daemon_threads = True
    allow_reuse_address = sys.platform != "win32"


def _extract_host(host_header: str) -> str:
    raw = host_header.strip().lower()
    if raw.startswith("["):
        end = raw.find("]")
        return raw[1:end] if end != -1 else raw
    if ":" in raw:
        return raw.rsplit(":", 1)[0]
    return raw


def _is_allowed_origin(origin: str) -> bool:
    if not origin:
        return True
    # TODO: Tighten chrome-extension:// CORS check using a pinned extension ID env var.
    if origin.startswith("chrome-extension://"):
        return True
    if origin.lower() == _HOYOLAB_ORIGIN:
        return True
    return bool(_LOCAL_ORIGIN_RE.match(origin))


def make_handler(
    controller: Any,
    bind_host: str = "127.0.0.1",
    docs_dir: Path | str | None = None,
) -> type[BaseHTTPRequestHandler]:
    """Build a request handler serving Live Map Sync API + static docs/ web app."""
    allowed_hosts = set(_LOOPBACK_HOSTS)
    if bind_host:
        allowed_hosts.add(bind_host.strip().lower())
    docs_root = Path(docs_dir).resolve() if docs_dir is not None else _DEFAULT_DOCS_DIR.resolve()
    has_docs = docs_root.is_dir()
    ext_lock = threading.Lock()
    ext_state: dict[str, Any] = {
        "version": None,
        "last_seen_mono": 0.0,
        "last_seen_at": None,
    }

    def record_extension_header(header_val: str | None) -> None:
        if not header_val:
            return
        cleaned = header_val.strip()
        if not _EXT_VERSION_RE.match(cleaned):
            return
        with ext_lock:
            ext_state["version"] = cleaned
            ext_state["last_seen_mono"] = time.monotonic()
            ext_state["last_seen_at"] = datetime.now(timezone.utc).isoformat()

    def get_extension_status() -> dict[str, Any]:
        with ext_lock:
            last_mono = float(ext_state["last_seen_mono"])
            version = ext_state["version"]
            last_at = ext_state["last_seen_at"]
        if last_mono <= 0.0:
            return {
                "connected": False,
                "version": None,
                "last_seen_s": None,
                "last_seen_at": None,
                "install_path": str(_DEFAULT_EXT_DIR.resolve()) if _DEFAULT_EXT_DIR.is_dir() else None,
            }
        age_s = max(0.0, round(time.monotonic() - last_mono, 1))
        return {
            "connected": age_s <= _EXT_CONNECTED_TTL_S,
            "version": version,
            "last_seen_s": age_s,
            "last_seen_at": last_at,
            "install_path": str(_DEFAULT_EXT_DIR.resolve()) if _DEFAULT_EXT_DIR.is_dir() else None,
        }

    scan_lock = threading.Lock()
    scan_state: dict[str, Any] = {
        "running": False,
        "action": None,
        "label": None,
        "account": None,
        "started_at": None,
        "finished_at": None,
        "exit_code": None,
        "status": "idle",
        "summary": None,
        "failed_count": 0,
        "counts": None,
    }

    def load_valid_accounts() -> tuple[str, set[str]]:
        reg_path = _REPO_ROOT / "data" / "accounts" / "accounts.json"
        if not reg_path.is_file():
            return "main", {"main"}
        try:
            reg = json.loads(reg_path.read_text(encoding="utf-8"))
            default_slug = str(reg.get("default_account") or "main")
            slugs = {
                str(a["slug"])
                for a in (reg.get("accounts") or [])
                if isinstance(a, dict) and a.get("slug")
            }
            return default_slug, slugs or {"main"}
        except Exception:
            return "main", {"main"}

    def start_background_scan(action: str, account: str) -> tuple[int, dict[str, Any]]:
        label, extra_args = _SCAN_ACTIONS[action]
        with scan_lock:
            if scan_state["running"]:
                return 409, {
                    "ok": False,
                    "error": f"Scan already running: {scan_state['label']} ({scan_state['account']})",
                    "scan": dict(scan_state),
                }
            scan_state.update({
                "running": True,
                "action": action,
                "label": label,
                "account": account,
                "started_at": datetime.now(timezone.utc).isoformat(),
                "finished_at": None,
                "exit_code": None,
                "status": "running",
                "summary": f"Running {label} ({account}) — approve the Windows UAC prompt…",
                "failed_count": 0,
                "counts": None,
            })

        def _worker() -> None:
            py_exe = _REPO_ROOT / ".venv" / "Scripts" / "python.exe"
            if not py_exe.is_file():
                py_exe = Path(sys.executable)
            script = _REPO_ROOT / "scripts" / "genshin_scanner.py"
            cmd = [str(py_exe), str(script), "scan", "--account", account, *extra_args]
            kwargs: dict[str, Any] = {
                "cwd": str(_REPO_ROOT),
                "capture_output": True,
                "text": True,
                "encoding": "utf-8",
                "errors": "replace",
            }
            if sys.platform == "win32":
                kwargs["creationflags"] = getattr(subprocess, "CREATE_NO_WINDOW", 0x08000000)

            code = -1
            stdout = ""
            stderr = ""
            try:
                res = subprocess.run(cmd, **kwargs)  # noqa: S603
                code = int(res.returncode)
                stdout = res.stdout or ""
                stderr = res.stderr or ""
            except Exception as exc:
                stderr = str(exc)

            try:
                log_path = get_log_dir() / "last_scan.log"
                log_path.parent.mkdir(parents=True, exist_ok=True)
                log_text = (
                    f"=== Web App Scan Log ===\n"
                    f"Time: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}\n"
                    f"Action: {label}\nAccount: {account}\nExitCode: {code}\n\n"
                    f"--- STDOUT ---\n{stdout.rstrip()}\n"
                )
                if stderr.strip():
                    log_text += f"\n--- STDERR ---\n{stderr.rstrip()}\n"
                log_path.write_text(log_text, encoding="utf-8")
            except OSError:
                pass

            status_val = "ok" if code == 0 else "error"
            summary = f"{label} ({account}) finished."
            failed_count = 0
            counts = None
            if code != 0:
                snippet = (stderr.strip() or stdout.strip() or "See last_scan.log").splitlines()[-1][:140]
                summary = f"{label} failed (exit {code}): {snippet}"
            else:
                try:
                    jstart = stdout.find("{")
                    if jstart >= 0:
                        parsed = json.loads(stdout[jstart:])
                        counts = parsed.get("counts") if isinstance(parsed.get("counts"), dict) else None
                        failed = parsed.get("failedItems") or []
                        errs = parsed.get("errors") or []
                        failed_count = len(failed) if failed else len(errs)
                        if failed:
                            status_val = "warning"
                            f0 = failed[0] if isinstance(failed[0], dict) else {}
                            detail = f" (#{f0.get('id', '?')}: {f0.get('reason', 'error')})" if f0 else ""
                            summary = f"{label} completed with {len(failed)} failed item(s){detail} — check last_scan.log."
                        elif errs:
                            status_val = "warning"
                            first_err = str(errs[0]).splitlines()[0].strip()[:120]
                            summary = f"{label} had an error: {first_err} (check last_scan.log)."
                        else:
                            status_val = "ok"
                            summary = f"{label} completed successfully — database & icons synced."
                except Exception:
                    pass

            with scan_lock:
                scan_state.update({
                    "running": False,
                    "finished_at": datetime.now(timezone.utc).isoformat(),
                    "exit_code": code,
                    "status": status_val,
                    "summary": summary,
                    "failed_count": failed_count,
                    "counts": counts,
                })

        threading.Thread(target=_worker, daemon=True, name=f"web-scan-{action}").start()
        with scan_lock:
            return 202, {"ok": True, "scan": dict(scan_state)}

    class LiveMapRequestHandler(BaseHTTPRequestHandler):
        def log_message(self, format: str, *args: Any) -> None:  # noqa: A002
            first = str(args[0]) if args else ""
            if "/api/live-pos" in first or "/api/live-logs" in first or "/assets/" in first:
                return
            logger.debug("HTTP %s", format % args)

        def _check_host(self) -> bool:
            host_hdr = self.headers.get("Host") or ""
            if not host_hdr:
                return True
            if _extract_host(host_hdr) in allowed_hosts:
                return True
            self._send_json(403, {"error": "Forbidden host header"})
            return False

        def _write_cors_headers(self) -> None:
            origin = self.headers.get("Origin") or ""
            if origin and _is_allowed_origin(origin):
                self.send_header("Access-Control-Allow-Origin", origin)
                self.send_header("Vary", "Origin")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type, X-LMS-Extension-Version")

        def end_headers(self) -> None:
            self.send_header("Cache-Control", "no-cache")
            self._write_cors_headers()
            super().end_headers()

        def _send_json(self, code: int, payload: dict[str, Any]) -> None:
            raw = json.dumps(payload).encode("utf-8")
            self.send_response(code)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(raw)))
            self.end_headers()
            self.wfile.write(raw)

        def _serve_static(self, url_path: str) -> bool:
            if not has_docs:
                return False
            rel = unquote(url_path).lstrip("/")
            if not rel:
                rel = "index.html"
            try:
                target = (docs_root / rel).resolve()
            except (OSError, ValueError):
                self._send_json(400, {"error": "Invalid path"})
                return True
            if target != docs_root and docs_root not in target.parents:
                self._send_json(403, {"error": "Forbidden path"})
                return True
            if target.is_dir():
                target = target / "index.html"
            if not target.is_file():
                return False
            ext = target.suffix.lower()
            ctype = _EXTRA_MIME_TYPES.get(ext) or mimetypes.guess_type(target.name)[0] or "application/octet-stream"
            data = target.read_bytes()
            self.send_response(200)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            return True

        def do_OPTIONS(self) -> None:  # noqa: N802
            if not self._check_host():
                return
            origin = self.headers.get("Origin") or ""
            if origin and not _is_allowed_origin(origin):
                self._send_json(403, {"error": "Origin not allowed"})
                return
            self.send_response(204)
            self.end_headers()

        def do_GET(self) -> None:  # noqa: N802
            if not self._check_host():
                return
            record_extension_header(self.headers.get("X-LMS-Extension-Version"))
            parts = urlsplit(self.path)
            path = parts.path
            if path == "/api/live-pos":
                payload = dict(controller.get_snapshot())
                payload["detected_account"] = detect_active_account(_REPO_ROOT)
                self._send_json(200, payload)
                return
            if path == "/api/live-health":
                payload = dict(controller.health())
                payload["extension"] = get_extension_status()
                payload["detected_account"] = detect_active_account(_REPO_ROOT)
                self._send_json(200, payload)
                return
            if path == "/api/scan-status":
                with scan_lock:
                    self._send_json(200, dict(scan_state))
                return
            if path == "/api/live-logs":
                qs = parse_qs(parts.query)
                try:
                    limit = int((qs.get("limit") or ["100"])[0])
                except ValueError:
                    limit = 100
                level = (qs.get("level") or [None])[0]
                mem_handler = get_memory_handler()
                log_dir = get_log_dir()
                entries = (
                    mem_handler.get_entries(limit=limit, min_level=level)
                    if mem_handler is not None
                    else []
                )
                self._send_json(
                    200,
                    {
                        "log_file": str(normal_log_path(log_dir)),
                        "error_log_file": str(daily_log_path(log_dir, suffix=".errors.log")),
                        "log_dir": str(log_dir),
                        "count": len(entries),
                        "entries": entries,
                    },
                )
                return
            if path == "/api/status":
                self._send_json(
                    200,
                    {
                        "service": "teyvat-live-map-sync",
                        "endpoints": [
                            "/api/live-pos",
                            "/api/live-health",
                            "/api/live-logs",
                            "/api/live-config",
                            "/api/status",
                        ],
                        "web_pages": ["/index.html", "/ingame.html"],
                        "status": controller.get_snapshot(),
                    },
                )
                return
            if path in ("/", "/index.html"):
                accept = (self.headers.get("Accept") or "").lower()
                if has_docs and "text/html" in accept or (has_docs and "application/json" not in accept):
                    if self._serve_static(path):
                        return
                self._send_json(
                    200,
                    {
                        "service": "teyvat-live-map-sync",
                        "endpoints": [
                            "/api/live-pos",
                            "/api/live-health",
                            "/api/live-logs",
                            "/api/live-config",
                            "/api/status",
                        ],
                        "web_pages": ["/index.html", "/ingame.html"],
                        "status": controller.get_snapshot(),
                    },
                )
                return
            if self._serve_static(path):
                return
            self._send_json(404, {"error": "Not found"})

        def do_POST(self) -> None:  # noqa: N802
            if not self._check_host():
                return
            origin = self.headers.get("Origin") or ""
            if origin and not _is_allowed_origin(origin):
                self._send_json(403, {"error": "Origin not allowed"})
                return
            record_extension_header(self.headers.get("X-LMS-Extension-Version"))
            path = self.path.split("?")[0]
            try:
                length = int(self.headers.get("Content-Length") or 0)
            except ValueError:
                self._send_json(400, {"error": "Invalid Content-Length"})
                return
            if length < 0:
                self._send_json(400, {"error": "Invalid Content-Length"})
                return
            if length > MAX_BODY_BYTES:
                self._send_json(413, {"error": f"Payload exceeds {MAX_BODY_BYTES} bytes"})
                return
            raw = self.rfile.read(length) if length > 0 else b"{}"
            try:
                body = json.loads(raw.decode("utf-8"))
                if not isinstance(body, dict):
                    body = {}
            except Exception as exc:
                logger.warning("Invalid JSON on %s: %s", path, exc)
                self._send_json(400, {"error": f"Invalid JSON: {exc}"})
                return
            if path == "/api/live-config":
                try:
                    self._send_json(200, controller.configure(body))
                except Exception as exc:
                    logger.warning("POST /api/live-config error: %s (body=%s)", exc, body)
                    self._send_json(400, {"error": str(exc)})
                return
            if path == "/api/open-extension-folder":
                if origin and not _LOCAL_ORIGIN_RE.match(origin):
                    self._send_json(403, {"error": "Local origin required"})
                    return
                ext_dir = _DEFAULT_EXT_DIR.resolve()
                if not ext_dir.is_dir():
                    self._send_json(404, {"error": "Extension folder not found"})
                    return
                if sys.platform == "win32" and hasattr(os, "startfile"):
                    try:
                        os.startfile(str(ext_dir))  # noqa: S606
                    except OSError as exc:
                        self._send_json(500, {"error": str(exc)})
                        return
                self._send_json(200, {"ok": True, "install_path": str(ext_dir)})
                return
            if path == "/api/bind-account":
                if origin and not _LOCAL_ORIGIN_RE.match(origin):
                    self._send_json(403, {"error": "Local origin required"})
                    return
                _, valid_slugs = load_valid_accounts()
                account = str(body.get("account") or "").strip()
                if account not in valid_slugs:
                    self._send_json(400, {"error": f"Unknown account: {account}"})
                    return
                res = bind_current_uid_to_account(account, _REPO_ROOT)
                self._send_json(200 if res.get("ok") else 409, res)
                return
            if path == "/api/scan":
                if origin and not _LOCAL_ORIGIN_RE.match(origin):
                    self._send_json(403, {"error": "Local origin required"})
                    return
                action = str(body.get("action") or "").strip().lower()
                if action not in _SCAN_ACTIONS:
                    self._send_json(400, {"error": f"Unknown scan action: {action}"})
                    return
                default_slug, valid_slugs = load_valid_accounts()
                account = str(body.get("account") or default_slug).strip()
                if account.lower() == "auto":
                    det = detect_active_account(_REPO_ROOT)
                    if not det.get("detected") or not det.get("slug"):
                        self._send_json(
                            409,
                            {
                                "ok": False,
                                "error": "Active in-game account is not bound yet. Bind your current login to Mororon or Lumine first.",
                                "detected_account": det,
                            },
                        )
                        return
                    account = str(det["slug"])
                if account not in valid_slugs:
                    self._send_json(400, {"error": f"Unknown account: {account}"})
                    return
                code, resp_payload = start_background_scan(action, account)
                self._send_json(code, resp_payload)
                return
            self._send_json(404, {"error": "Not found"})

    return LiveMapRequestHandler
