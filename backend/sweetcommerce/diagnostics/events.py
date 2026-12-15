"""Bounded asynchronous event writer. Arbitrary object serialization is forbidden."""
import atexit
import json
import logging
import math
import os
import queue
import re
import sys
import threading
import time
from datetime import UTC, datetime
from logging.handlers import RotatingFileHandler
from pathlib import Path
from uuid import UUID, uuid4

from sweetcommerce.diagnostics.constants import LoggingDefaults
from .tracing import context_fields, current_ids
from .levels import LogLevel

ROOT = Path(__file__).resolve().parents[3]
TOKEN = re.compile(r"^[A-Za-z0-9_.:-]{1,120}$")
FIELDS = frozenset("feature operation request_id web_request_id trace_id span_id parent_span_id work_id attempt_id attempt_no status duration_ms error_code error_type reason_code route method channel".split())
_writer = None
_fallback_at = 0.0
_fallback_lock = threading.Lock()


def fallback():
    global _fallback_at
    with _fallback_lock:
        now = time.monotonic()
        if now - _fallback_at < 30:
            return
        _fallback_at = now
    try:
        sys.stderr.write("SweetCommerce diagnostic sink unavailable; some log records may be lost.\n")
    except Exception:
        pass


def safe_fields(fields):
    result = {}
    for key, value in fields.items():
        if key not in FIELDS or value is None:
            continue
        if isinstance(value, UUID):
            value = str(value)
        if isinstance(value, (int, float)) and not isinstance(value, bool):
            if key in {"duration_ms", "status", "attempt_no"} and math.isfinite(value) and abs(value) < 1e15:
                result[key] = value
        elif isinstance(value, str):
            # Routes must be framework templates supplied by the middleware, never URLs.
            if key == "route" and len(value) <= 200 and re.fullmatch(r"[A-Za-z0-9_/{},:.-]+", value):
                result[key] = value
            elif TOKEN.fullmatch(value):
                result[key] = value
    return result


def safe_stack(error):
    frames = []
    current = error.__traceback__
    while current is not None:
        code = current.tb_frame.f_code
        name = Path(code.co_filename).name
        function = code.co_name
        if re.fullmatch(r"[A-Za-z0-9_.-]+", name) and re.fullmatch(r"[A-Za-z0-9_<>]+", function):
            frames.append(f"{name}:{current.tb_lineno}:{function}")
        current = current.tb_next
    return ">".join(frames[-12:])[:1200]


class SafeRotatingHandler(RotatingFileHandler):
    def handleError(self, record):
        # stdlib's default handler prints the record/exception; neither is safe here.
        fallback()


class EventWriter:
    def __init__(self, service, root, run_id, *, max_bytes=LoggingDefaults.MAX_FILE_BYTES, backups=LoggingDefaults.BACKUPS,
                 capacity=LoggingDefaults.QUEUE_CAPACITY, level=LogLevel.INFO):
        self.service = service
        self.run_id = run_id
        self.level = LogLevel.parse(level).severity
        self.directory = root / run_id / f"{service}-{os.getpid()}-{uuid4().hex[:8]}"
        self.root = root
        self.queue = queue.Queue(maxsize=capacity)
        self.closed = False
        self.handlers = []
        self.marker = self.directory / ".active"
        try:
            self.directory.mkdir(parents=True, exist_ok=False)
            (self.directory.parent / ".sweetcommerce-run").touch()
            self.marker.write_text(str(os.getpid()), encoding="utf-8")
            for filename in ("application.log", "error.log"):
                self.handlers.append(SafeRotatingHandler(self.directory / filename, maxBytes=max_bytes,
                                                        backupCount=backups, encoding="utf-8"))
        except Exception:
            for handler in self.handlers:
                handler.close()
            self.handlers = []
            fallback()
        self.thread = threading.Thread(target=self._run, name="sweetcommerce-log-writer", daemon=True)
        self.thread.start()

    def put(self, line, level):
        if self.closed:
            return
        try:
            self.queue.put_nowait((line, level))
        except queue.Full:
            fallback()

    def _run(self):
        heartbeat = 0.0
        cleanup = 0.0
        while True:
            try:
                item = self.queue.get(timeout=1)
            except queue.Empty:
                item = None
            if self.handlers and time.monotonic() - heartbeat >= 30:
                try:
                    self.marker.touch()
                except OSError:
                    fallback()
                heartbeat = time.monotonic()
            if self.handlers and time.monotonic() - cleanup >= 60:
                try:
                    from .retention import prune
                    prune(self.root, self.run_id)
                except (OSError, ValueError):
                    fallback()
                cleanup = time.monotonic()
            if item is None:
                if self.closed and self.queue.empty():
                    break
                continue
            line, level = item
            try:
                record = logging.LogRecord("sweetcommerce", level, "", 0, line, (), None)
                for handler in self.handlers[:2 if level >= LogLevel.ERROR.severity else 1]:
                    handler.emit(record)
                if not self.handlers:
                    fallback()
            except Exception:
                fallback()
            finally:
                self.queue.task_done()
        for handler in self.handlers:
            handler.close()
        try:
            self.marker.unlink(missing_ok=True)
        except OSError:
            pass

    def close(self):
        self.closed = True
        self.thread.join(timeout=5)


def configure(service="api", *, directory=None, run_id=None, **options):
    global _writer
    shutdown()
    service = service if TOKEN.fullmatch(service) else "python"
    candidate = run_id or os.environ.get("SWEETCOMMERCE_RUN_ID", "")
    run_id = candidate if TOKEN.fullmatch(candidate) and candidate not in {".", ".."} else str(uuid4())
    root = Path(directory or os.environ.get("SWEETCOMMERCE_LOG_DIR") or ROOT / "logs")
    if not root.is_absolute():
        root = ROOT / "logs"
    options.setdefault("level", os.environ.get("SWEETCOMMERCE_LOG_LEVEL", LogLevel.INFO).upper())
    _writer = EventWriter(service, root, run_id, **options)
    emit("process.started", "Service started.", feature="runtime", operation="start")
    return _writer


def emit(event, message, *, level=LogLevel.INFO, error=None, **fields):
    try:
        _emit(event, message, level=level, error=error, **fields)
    except Exception:
        # Diagnostics must never replace the original application result or exception.
        fallback()


def enabled():
    return _writer is not None and not _writer.closed


def _emit(event, message, *, level=LogLevel.INFO, error=None, **fields):
    level = LogLevel.parse(level)
    writer = _writer
    if writer is None or level.severity < writer.level:
        return
    # Callers supply fixed event/message literals. Never pass user content or exception text.
    if not TOKEN.fullmatch(event):
        return
    values = {
        "event_id": str(uuid4()), "run_id": writer.run_id, "service": writer.service,
        "process_id": os.getpid(), "release": _release(),
        "environment": _environment(),
        "feature": "runtime", "operation": event,
        **safe_fields({**context_fields(), **fields}), **current_ids(),
    }
    if error is not None:
        values["error_type"] = type(error).__name__ if TOKEN.fullmatch(type(error).__name__) else "Exception"
        if stack := safe_stack(error):
            values["stack"] = stack
    feature = values.get("feature", "runtime")
    timestamp = datetime.now(UTC).isoformat(timespec="milliseconds").replace("+00:00", "Z")
    # Text is single-line and bounded, even if a future caller accidentally supplies newlines.
    safe_message = " ".join(message.split())[:160]
    encoded = " ".join(f"{key}={json.dumps(value, ensure_ascii=True)}" for key, value in values.items())
    writer.put(f"{timestamp} {level.value} [{writer.service}/{feature}] {event} {safe_message} {encoded}", level.severity)


def shutdown():
    global _writer
    writer, _writer = _writer, None
    if writer is not None:
        writer.close()


atexit.register(shutdown)


def _release():
    value = os.environ.get("SWEETCOMMERCE_RELEASE", "0.1.0")
    return value if TOKEN.fullmatch(value) else "0.1.0"


def _environment():
    value = os.environ.get("SWEETCOMMERCE_ENV", "production" if os.environ.get("NODE_ENV") == "production" else "local")
    return value if value in {"local", "development", "test", "staging", "production"} else "local"
