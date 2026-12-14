from .levels import LogLevel
import re
from time import perf_counter
from uuid import uuid4

from opentelemetry.trace import SpanKind, Status, StatusCode
from opentelemetry.trace.propagation.tracecontext import TraceContextTextMapPropagator

from . import bind, current_ids, emit, span

TRACEPARENT = re.compile(r"^00-[0-9a-f]{32}-[0-9a-f]{16}-[0-9a-f]{2}$")
UUID_TEXT = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")


class RequestDiagnostics:
    """One completion event after the complete ASGI body, including streaming errors."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        state = scope.setdefault("state", {})
        state["request_id"] = str(uuid4())
        headers = dict(scope.get("headers", ()))
        incoming = headers.get(b"traceparent", b"").decode("ascii", errors="replace")
        carrier = {"traceparent": incoming} if TRACEPARENT.fullmatch(incoming) else {}
        parent = TraceContextTextMapPropagator().extract(carrier)
        web_id = headers.get(b"x-web-request-id", b"").decode("ascii", errors="replace")
        web_id = web_id if UUID_TEXT.fullmatch(web_id) else None
        started = perf_counter()
        status, complete, failure = 500, False, None
        with bind(request_id=state["request_id"], web_request_id=web_id), span(
            "http.request", feature="api", kind=SpanKind.SERVER, context=parent,
        ) as active:
            async def wrapped_send(message):
                nonlocal status, complete
                if message["type"] == "http.response.start":
                    status = message["status"]
                    response_headers = [(k, v) for k, v in message.get("headers", [])
                                        if k.lower() != b"x-trace-id"]
                    response_headers.append((b"x-trace-id", current_ids()["trace_id"].encode("ascii")))
                    message = {**message, "headers": response_headers}
                await send(message)
                if message["type"] == "http.response.body" and not message.get("more_body", False):
                    complete = True

            try:
                await self.app(scope, receive, wrapped_send)
            except BaseException as error:
                failure = error
                raise
            finally:
                error = failure or state.get("diagnostic_error")
                failed = error is not None or status >= 500 or not complete
                if failed:
                    active.set_status(Status(StatusCode.ERROR))
                route = getattr(scope.get("route"), "path", "unmatched")
                # Route templates only. Unknown URLs and all query strings are excluded.
                emit("http.request.failed" if failed else "http.request.completed",
                     "Request failed." if failed else "Request completed.",
                     level=LogLevel.ERROR if failed else LogLevel.WARNING if status >= 400 else LogLevel.INFO,
                     status=status, duration_ms=round((perf_counter() - started) * 1000, 2),
                     method=scope.get("method"), route=route,
                     reason_code="STREAM_INTERRUPTED" if not complete else None,
                     error_code=state.get("diagnostic_error_code"), error=error)
