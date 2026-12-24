"""Logging setup for Live Map Sync (rotating activity log, daily error log, ring buffer).

Stdlib-only module so HTTP handlers and tests can import it without CV dependencies.
"""

from __future__ import annotations

from collections import deque
from datetime import datetime, timezone
import logging
from logging.handlers import RotatingFileHandler
from pathlib import Path
import sys
import threading
from typing import Any

REPO_ROOT = Path(__file__).resolve().parents[2]
LOG_DIR = REPO_ROOT / "logs" / "live_map_sync"
NORMAL_LOG_MAX_BYTES = 2 * 1024 * 1024
NORMAL_LOG_BACKUP_COUNT = 3

_MEM_LOG_HANDLER: _MemoryLogHandler | None = None
_DAILY_LOG_DIR: Path = LOG_DIR


def normal_log_path(log_dir: Path | None = None) -> Path:
    """Return the rotating normal activity log path (live_map_sync.log)."""
    return (log_dir or LOG_DIR) / "live_map_sync.log"


def daily_log_path(log_dir: Path | None = None, suffix: str = ".errors.log") -> Path:
    """Return today's unrotated daily log file path (YYYY-MM-DD<suffix>)."""
    return (log_dir or LOG_DIR) / f"{datetime.now().strftime('%Y-%m-%d')}{suffix}"


class _DailyFileHandler(logging.Handler):
    """Append-only daily log file handler (no size rotation, no auto-deletion)."""

    def __init__(self, log_dir: Path, suffix: str = ".log") -> None:
        super().__init__()
        self.log_dir = log_dir
        self.suffix = suffix
        self._current_date: str | None = None
        self._stream: Any = None
        self._file_lock = threading.Lock()

    @property
    def current_path(self) -> Path:
        return daily_log_path(self.log_dir, suffix=self.suffix)

    def emit(self, record: logging.LogRecord) -> None:
        try:
            today = datetime.now().strftime("%Y-%m-%d")
            line = self.format(record)
            with self._file_lock:
                if self._stream is None or today != self._current_date:
                    if self._stream is not None:
                        try:
                            self._stream.close()
                        except Exception:
                            pass
                    self.log_dir.mkdir(parents=True, exist_ok=True)
                    self._stream = (self.log_dir / f"{today}{self.suffix}").open(
                        "a", encoding="utf-8"
                    )
                    self._current_date = today
                self._stream.write(line + "\n")
                self._stream.flush()
        except Exception:
            self.handleError(record)

    def flush(self) -> None:
        with self._file_lock:
            if self._stream is not None:
                try:
                    self._stream.flush()
                except Exception:
                    pass

    def close(self) -> None:
        with self._file_lock:
            if self._stream is not None:
                try:
                    self._stream.close()
                except Exception:
                    pass
                self._stream = None
        super().close()


class _MemoryLogHandler(logging.Handler):
    """Thread-safe ring buffer of recent log records for GET /api/live-logs."""

    def __init__(self, maxlen: int = 120) -> None:
        super().__init__()
        self._buf: deque[dict[str, Any]] = deque(maxlen=maxlen)
        self._buf_lock = threading.Lock()

    def emit(self, record: logging.LogRecord) -> None:
        try:
            ts = datetime.fromtimestamp(record.created, tz=timezone.utc).isoformat()
            msg = record.getMessage()
            if record.exc_info:
                formatter = self.formatter or logging.Formatter()
                msg = f"{msg}\n{formatter.formatException(record.exc_info)}"
            entry = {
                "ts": ts,
                "level": record.levelname,
                "levelno": record.levelno,
                "logger": record.name,
                "message": msg,
            }
            with self._buf_lock:
                self._buf.append(entry)
        except Exception:
            self.handleError(record)

    def get_entries(
        self, limit: int = 100, min_level: str | None = None
    ) -> list[dict[str, Any]]:
        limit_c = max(1, min(120, int(limit)))
        min_no = 0
        if min_level:
            cand = getattr(logging, str(min_level).strip().upper(), None)
            if isinstance(cand, int):
                min_no = cand
        with self._buf_lock:
            items = [e for e in self._buf if int(e.get("levelno", 0)) >= min_no]
        return [{k: v for k, v in e.items() if k != "levelno"} for e in items[-limit_c:]]


def get_memory_handler() -> _MemoryLogHandler | None:
    """Return the active in-memory log ring buffer handler, if configured."""
    return _MEM_LOG_HANDLER


def get_log_dir() -> Path:
    """Return the active log directory configured by setup_logging()."""
    return _DAILY_LOG_DIR


def setup_logging(debug: bool = False, log_dir: Path | None = None) -> _MemoryLogHandler:
    """Configure rotating activity log, daily error log, stderr, and in-memory buffer."""
    global _MEM_LOG_HANDLER, _DAILY_LOG_DIR
    target_dir = Path(log_dir) if log_dir is not None else LOG_DIR
    target_dir.mkdir(parents=True, exist_ok=True)
    _DAILY_LOG_DIR = target_dir

    root_logger = logging.getLogger("live_map_sync")
    for h in list(root_logger.handlers):
        root_logger.removeHandler(h)
        try:
            h.close()
        except Exception:
            pass

    root_logger.setLevel(logging.DEBUG if debug else logging.INFO)
    root_logger.propagate = False

    fmt = logging.Formatter("%(asctime)s [%(levelname)s] %(name)s: %(message)s")

    info_handler = RotatingFileHandler(
        normal_log_path(target_dir),
        maxBytes=NORMAL_LOG_MAX_BYTES,
        backupCount=NORMAL_LOG_BACKUP_COUNT,
        encoding="utf-8",
    )
    info_handler.setLevel(logging.DEBUG if debug else logging.INFO)
    info_handler.setFormatter(fmt)

    error_handler = _DailyFileHandler(target_dir, suffix=".errors.log")
    error_handler.setLevel(logging.WARNING)
    error_handler.setFormatter(fmt)

    stream_handler = logging.StreamHandler(sys.stderr)
    stream_handler.setLevel(logging.DEBUG if debug else logging.WARNING)
    stream_handler.setFormatter(fmt)

    mem_handler = _MemoryLogHandler(maxlen=120)
    mem_handler.setLevel(logging.DEBUG if debug else logging.INFO)
    mem_handler.setFormatter(fmt)

    root_logger.addHandler(info_handler)
    root_logger.addHandler(error_handler)
    root_logger.addHandler(stream_handler)
    root_logger.addHandler(mem_handler)

    _MEM_LOG_HANDLER = mem_handler
    return mem_handler
