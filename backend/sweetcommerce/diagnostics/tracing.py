from .levels import LogLevel
from contextlib import contextmanager
from contextvars import ContextVar
from time import perf_counter

from opentelemetry import trace
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.trace import SpanKind, Status, StatusCode

# A private provider avoids altering libraries' global telemetry configuration.
# Spans are real SDK spans; no exporter or collector is required for log correlation.
provider = TracerProvider(shutdown_on_exit=False)
tracer = provider.get_tracer("sweetcommerce")
_fields = ContextVar("diagnostic_fields", default={})


def context_fields():
    return dict(_fields.get())


@contextmanager
def bind(**fields):
    token = _fields.set({**_fields.get(), **fields})
    try:
        yield
    finally:
        _fields.reset(token)


def current_ids():
    active = trace.get_current_span()
    context = active.get_span_context()
    if not context.is_valid:
        return {}
    result = {"trace_id": f"{context.trace_id:032x}", "span_id": f"{context.span_id:016x}"}
    parent = getattr(active, "parent", None)
    if parent is not None and parent.is_valid:
        result["parent_span_id"] = f"{parent.span_id:016x}"
    return result


@contextmanager
def span(name, *, feature, kind=SpanKind.INTERNAL, context=None, completion=False, **fields):
    from .events import emit

    started = perf_counter()
    with bind(feature=feature, operation=name, **fields), tracer.start_as_current_span(
        name, context=context, kind=kind, record_exception=False, set_status_on_exception=False,
    ) as active:
        try:
            yield active
        except BaseException as error:
            active.set_status(Status(StatusCode.ERROR))
            if completion:
                emit("operation.failed", "Operation failed.", level=LogLevel.ERROR, error=error,
                     duration_ms=round((perf_counter() - started) * 1000, 2))
            raise
        else:
            if completion:
                emit("operation.completed", "Operation completed.", level=LogLevel.DEBUG,
                     duration_ms=round((perf_counter() - started) * 1000, 2))
