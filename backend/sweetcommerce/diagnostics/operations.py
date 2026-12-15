"""Explicit service boundaries: never inspect arguments, results or exception text."""

from contextvars import ContextVar
from functools import wraps
from time import perf_counter

from sweetcommerce.enums.problems import ProblemCode
from .levels import LogLevel
from ..problems import Problem
from .events import emit
from .tracing import context_fields, span

_operation = ContextVar("diagnostic_operation", default=None)


def mark_replay():
    """Mark a receipt replay without recording its key, actor or result."""
    state = _operation.get()
    if state is not None:
        state["replayed"] = True


def logged_operation(name, *, feature=None, level=LogLevel.INFO):
    """Log a synchronous call; feature defaults to the prefix in feature.action."""
    feature = feature if feature is not None else name.partition(".")[0]
    def decorate(function):
        @wraps(function)
        def wrapped(*args, **kwargs):
            started = perf_counter()
            state = {"replayed": False}
            token = _operation.set(state)
            try:
                with span(name, feature=feature):
                    emit("business.operation.started", "Business operation started.", level=LogLevel.DEBUG)
                    try:
                        result = function(*args, **kwargs)
                    except Exception as error:
                        rejected = isinstance(error, Problem) and error.status < 500
                        # HTTP middleware owns the final ERROR and safe stack for requests.
                        # Standalone service calls have no HTTP owner and report errors here.
                        owner = not context_fields().get("request_id")
                        emit("business.operation.rejected" if rejected else "business.operation.failed",
                             "Business operation rejected." if rejected else "Business operation failed.",
                             level=LogLevel.WARNING if rejected or not owner else LogLevel.ERROR,
                             error=error if owner and not rejected else None,
                             error_type=type(error).__name__,
                             error_code=error.code if isinstance(error, Problem) else ProblemCode.INTERNAL,
                             status=error.status if isinstance(error, Problem) else None,
                             duration_ms=round((perf_counter() - started) * 1000, 2))
                        raise
                    emit("business.operation.replayed" if state["replayed"] else "business.operation.completed",
                         "Saved operation result replayed." if state["replayed"] else "Business operation completed.",
                         level=level, duration_ms=round((perf_counter() - started) * 1000, 2))
                    return result
            finally:
                _operation.reset(token)
        return wrapped
    return decorate
