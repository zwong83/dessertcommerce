import asyncio
from threading import Event
from uuid import uuid4

from opentelemetry.context import Context
from opentelemetry.sdk.trace.export import SimpleSpanProcessor
from opentelemetry.sdk.trace.export.in_memory_span_exporter import InMemorySpanExporter

from sweetcommerce.diagnostics import bind, configure, current_ids, emit, shutdown, span
from sweetcommerce.diagnostics.http import RequestDiagnostics
from sweetcommerce.diagnostics.tracing import provider


def read_logs(directory):
    shutdown()
    return (directory / "application.log").read_text(encoding="utf-8")


def test_redaction_error_routing_and_real_parent_child_spans(tmp_path):
    exported = InMemorySpanExporter()
    provider.add_span_processor(SimpleSpanProcessor(exported))
    writer = configure("api", directory=tmp_path, run_id=str(uuid4()), level="DEBUG")
    canary = "CANARY_SECRET_DO_NOT_LOG"
    with span("request", feature="api", context=Context()):
        parent = current_ids()
        with span("database.transaction", feature="database"):
            child = current_ids()
            try:
                raise ValueError(canary)
            except ValueError as error:
                emit("request.failed", "Request failed.", level="ERROR", error=error,
                     password=canary, dsn=canary, body=canary, outcome=canary,
                     request_id=str(uuid4()))
    text = read_logs(writer.directory)
    errors = (writer.directory / "error.log").read_text(encoding="utf-8")
    assert canary not in text and "outcome=" not in text
    assert "ValueError" in text and "test_diagnostics.py" in text
    assert errors.strip() in text
    assert child["trace_id"] == parent["trace_id"]
    assert child["parent_span_id"] == parent["span_id"]
    assert child["span_id"] != parent["span_id"]
    assert len(exported.get_finished_spans()) == 2
    assert not exported.get_finished_spans()[0].events


def test_http_stream_completion_and_concurrent_context_isolation(tmp_path):
    writer = configure("api", directory=tmp_path, run_id=str(uuid4()))
    expected = "1234567890abcdef1234567890abcdef"
    parent = "1234567890abcdef"
    requests = []

    class Route:
        path = "/products/{product_id}"

    async def application(scope, receive, send):
        requests.append(current_ids())
        scope["route"] = Route()
        await asyncio.sleep(0)
        await send({"type": "http.response.start", "status": 200, "headers": []})
        await send({"type": "http.response.body", "body": b"start", "more_body": True})
        emit("stream.chunk", "Streaming response.")
        await asyncio.sleep(0)
        await send({"type": "http.response.body", "body": b"end"})

    async def run():
        async def request(headers):
            scope = {"type": "http", "method": "GET", "path": "/products/PRIVATE_TOKEN",
                     "query_string": b"password=PRIVATE_SECRET", "headers": headers}
            messages = []
            async def send(message):
                messages.append(message)
            await RequestDiagnostics(application)(scope, None, send)
            assert dict(messages[0]["headers"])[b"x-trace-id"]
        await asyncio.gather(request([(b"traceparent", f"00-{expected}-{parent}-01".encode())]),
                             request([(b"traceparent", b"invalid")]))
    asyncio.run(run())
    text = read_logs(writer.directory)
    assert requests[0]["trace_id"] == expected and requests[0]["parent_span_id"] == parent
    assert requests[1]["trace_id"] != expected
    assert "PRIVATE" not in text
    assert text.count("http.request.completed") == 2
    assert text.rfind("http.request.completed") > text.rfind("stream.chunk")
    assert current_ids() == {}


def test_rotation_bounded_queue_and_sink_failure_are_nonfatal(tmp_path, monkeypatch):
    writer = configure("api", directory=tmp_path, run_id=str(uuid4()), max_bytes=1200, backups=2)
    for _ in range(35):
        emit("request.completed", "Request completed.")
    read_logs(writer.directory)
    files = list(writer.directory.glob("application.log*"))
    assert len(files) == 3
    assert all(file.stat().st_size < 2000 for file in files)
    assert not (writer.directory / ".active").exists()
    blocked = tmp_path / "file"
    blocked.write_text("exists")
    failed = configure("api", directory=blocked, run_id=str(uuid4()))
    emit("request.completed", "Request completed.")
    shutdown()
    assert not failed.thread.is_alive()
    # A broken exception metadata implementation also cannot disrupt the app.
    writer = configure("api", directory=tmp_path, run_id=str(uuid4()))
    from sweetcommerce.diagnostics import events
    monkeypatch.setattr(events, "safe_stack", lambda error: (_ for _ in ()).throw(RuntimeError("canary")))
    emit("request.failed", "Request failed.", level="ERROR", error=ValueError("canary"))
    shutdown()


def test_failed_stream_logs_once_without_exception_content(tmp_path):
    writer = configure("api", directory=tmp_path, run_id=str(uuid4()))
    async def app(scope, receive, send):
        await send({"type": "http.response.start", "status": 200, "headers": []})
        await send({"type": "http.response.body", "body": b"", "more_body": True})
        raise RuntimeError("SECRET_STREAM")
    async def send(message):
        pass
    try:
        asyncio.run(RequestDiagnostics(app)({"type": "http", "method": "GET"}, None, send))
    except RuntimeError:
        pass
    text = read_logs(writer.directory)
    assert text.count("http.request.failed") == 1
    assert "STREAM_INTERRUPTED" in text and "SECRET_STREAM" not in text


def test_retention_preserves_active_and_unowned_directories(tmp_path):
    from sweetcommerce.diagnostics.retention import prune
    for name in ("old", "active", "unowned"):
        directory = tmp_path / name
        directory.mkdir()
        (directory / "application.log").write_text("test")
        if name != "unowned":
            (directory / ".sweetcommerce-run").touch()
        if name == "active":
            (directory / ".active").touch()
    prune(tmp_path, "current", max_runs=0)
    assert not (tmp_path / "old").exists()
    assert (tmp_path / "active").exists() and (tmp_path / "unowned").exists()


def test_invalid_startup_writes_safe_configuration_failure(tmp_path, monkeypatch):
    from sweetcommerce.__main__ import main
    monkeypatch.setenv("SWEETCOMMERCE_API_PORT", "SECRET_INVALID_PORT")
    monkeypatch.setenv("SWEETCOMMERCE_LOG_DIR", str(tmp_path))
    monkeypatch.setenv("SWEETCOMMERCE_RUN_ID", str(uuid4()))
    try:
        main()
    except SystemExit:
        pass
    errors = "".join(path.read_text(encoding="utf-8") for path in tmp_path.rglob("error.log"))
    assert "process.configuration.failed" in errors and "SECRET_INVALID_PORT" not in errors


def test_queue_saturation_drops_without_blocking_and_shutdown_flushes(tmp_path):
    writer = configure("api", directory=tmp_path, run_id=str(uuid4()), capacity=2)
    writer.queue.join()
    entered, release = Event(), Event()
    original = writer.handlers[0].emit

    def slow_sink(record):
        entered.set()
        release.wait(2)
        original(record)

    writer.handlers[0].emit = slow_sink
    emit("request.completed", "Request completed.")
    assert entered.wait(1)
    for _ in range(3):
        emit("request.completed", "Request completed.")
    assert writer.queue.qsize() == 2
    release.set()
    text = read_logs(writer.directory)
    assert text.count("] request.completed ") == 3
    assert not writer.thread.is_alive()
