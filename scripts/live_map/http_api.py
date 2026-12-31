"""Local CORS/Host-restricted HTTP API server for Live Map Sync (stdlib only)."""

from __future__ import annotations

from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import logging
import mimetypes
from pathlib import Path
import re
import sys
from typing import Any
from urllib.parse import parse_qs, unquote, urlsplit

from .logging_setup import daily_log_path, get_log_dir, get_memory_handler, normal_log_path

logger = logging.getLogger("live_map_sync")

MAX_BODY_BYTES = 65536
_LOOPBACK_HOSTS = frozenset({"127.0.0.1", "localhost", "::1"})
_LOCAL_ORIGIN_RE = re.compile(r"^http://(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$", re.IGNORECASE)
_HOYOLAB_ORIGIN = "https://act.hoyolab.com"
_DEFAULT_DOCS_DIR = Path(__file__).resolve().parents[2] / "docs"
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
            self.send_header("Access-Control-Allow-Headers", "Content-Type")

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
            parts = urlsplit(self.path)
            path = parts.path
            if path == "/api/live-pos":
                self._send_json(200, controller.get_snapshot())
                return
            if path == "/api/live-health":
                self._send_json(200, controller.health())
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
            self._send_json(404, {"error": "Not found"})

    return LiveMapRequestHandler
