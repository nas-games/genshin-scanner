"""Local CORS/Host-restricted HTTP API server for Live Map Sync (stdlib only)."""

from __future__ import annotations

from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import logging
import re
import sys
from typing import Any
from urllib.parse import parse_qs, urlsplit

from .logging_setup import daily_log_path, get_log_dir, get_memory_handler, normal_log_path

logger = logging.getLogger("live_map_sync")

MAX_BODY_BYTES = 65536
_LOOPBACK_HOSTS = frozenset({"127.0.0.1", "localhost", "::1"})
_LOCAL_ORIGIN_RE = re.compile(r"^http://(127\.0\.0\.1|localhost)(:\d+)?$", re.IGNORECASE)
_HOYOLAB_ORIGIN = "https://act.hoyolab.com"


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
    if origin.startswith("chrome-extension://"):
        return True
    if origin.lower() == _HOYOLAB_ORIGIN:
        return True
    return bool(_LOCAL_ORIGIN_RE.match(origin))


def make_handler(controller: Any, bind_host: str = "127.0.0.1") -> type[BaseHTTPRequestHandler]:
    """Build a request handler bound to duck-typed controller (get_snapshot/configure/health)."""
    allowed_hosts = set(_LOOPBACK_HOSTS)
    if bind_host:
        allowed_hosts.add(bind_host.strip().lower())

    class LiveMapRequestHandler(BaseHTTPRequestHandler):
        def log_message(self, format: str, *args: Any) -> None:  # noqa: A002
            first = str(args[0]) if args else ""
            if "/api/live-pos" in first or "/api/live-logs" in first:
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
            if path in ("/", "/index.html"):
                self._send_json(
                    200,
                    {
                        "service": "teyvat-live-map-sync",
                        "endpoints": [
                            "/api/live-pos",
                            "/api/live-health",
                            "/api/live-logs",
                            "/api/live-config",
                        ],
                        "status": controller.get_snapshot(),
                    },
                )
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
