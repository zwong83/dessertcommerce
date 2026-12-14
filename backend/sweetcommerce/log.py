"""Public logging interface for SweetCommerce backend code.

Use ``@LogUtil.operation("feature.action")`` on synchronous service methods.
Use ``LogUtil.info(event, fixed_message, **safe_fields)`` for explicit events;
never pass credentials, payloads or arbitrary exception messages.

Formatting, trace context, queues, rotation and file writes remain owned by
the diagnostics package. Application modules do not create file handlers.
"""
from .diagnostics import bind, configure, current_ids, emit, shutdown, span
from .diagnostics.levels import LogLevel
from .diagnostics.operations import logged_operation, mark_replay
from .diagnostics.transactions import after_commit, transaction_events


class LogUtil:
    """Shared, stateless utility; configure once at startup, never per service."""

    @staticmethod
    def log(event: str, message: str, *, level: LogLevel = LogLevel.INFO,
            error: BaseException | None = None, **fields) -> None:
        """Write a fixed message and approved fields through the safe file writer."""
        emit(event, message, level=level, error=error, **fields)

    @staticmethod
    def debug(event: str, message: str, **fields) -> None:
        LogUtil.log(event, message, level=LogLevel.DEBUG, **fields)

    @staticmethod
    def info(event: str, message: str, **fields) -> None:
        LogUtil.log(event, message, level=LogLevel.INFO, **fields)

    @staticmethod
    def warning(event: str, message: str, **fields) -> None:
        LogUtil.log(event, message, level=LogLevel.WARNING, **fields)

    @staticmethod
    def error(event: str, message: str, **fields) -> None:
        LogUtil.log(event, message, level=LogLevel.ERROR, **fields)

    @staticmethod
    def critical(event: str, message: str, **fields) -> None:
        LogUtil.log(event, message, level=LogLevel.CRITICAL, **fields)

    operation = staticmethod(logged_operation)
    mark_replay = staticmethod(mark_replay)
    configure = staticmethod(configure)
    shutdown = staticmethod(shutdown)
    bind = staticmethod(bind)
    span = staticmethod(span)
    current_ids = staticmethod(current_ids)
    after_commit = staticmethod(after_commit)
    transaction_events = staticmethod(transaction_events)


# Retain functional imports for existing callers; business code uses LogUtil.
__all__ = [
    "LogUtil", "LogLevel",
    "logged_operation", "mark_replay", "emit",
    "configure", "shutdown", "bind", "current_ids", "span",
    "after_commit", "transaction_events",
]
