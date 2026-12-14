import inspect
from concurrent.futures import ThreadPoolExecutor
from uuid import uuid4

import pytest

from sweetcommerce.log import bind, configure, current_ids, logged_operation, mark_replay, shutdown, span
from sweetcommerce.problems import Problem


@pytest.fixture
def operation_logs(tmp_path):
    writer = configure("api", directory=tmp_path, run_id=str(uuid4()), level="DEBUG")
    yield writer.directory
    shutdown()


def read(directory):
    shutdown()
    return (directory / "application.log").read_text(encoding="utf-8")


def test_operation_preserves_signature_result_and_private_data(operation_logs):
    result = {"token": "PRIVATE_RETURN_TOKEN"}

    def action(password, *, body):
        return result

    observed = logged_operation("identity.sign_in")(action)
    assert inspect.signature(observed) == inspect.signature(action)
    with bind(request_id=str(uuid4())), span("http.request", feature="api"):
        parent = current_ids()
        assert observed("PRIVATE_PASSWORD", body={"phone": "PRIVATE_PHONE"}) is result
    text = read(operation_logs)
    assert "business.operation.completed" in text and 'duration_ms=' in text
    assert 'feature="identity"' in text and 'operation="identity.sign_in"' in text
    assert f'trace_id="{parent["trace_id"]}"' in text
    assert f'parent_span_id="{parent["span_id"]}"' in text
    assert "PRIVATE" not in text and "outcome=" not in text


def test_rejection_and_failure_keep_original_exception_and_no_false_success(operation_logs):
    @logged_operation("order.submit", feature="order")
    def action(error):
        raise error

    rejected = Problem("VERSION_CONFLICT", 409, "PRIVATE_ORDER_DETAILS")
    broken = RuntimeError("PRIVATE_DATABASE_DETAILS")
    with bind(request_id=str(uuid4())):
        for error in (rejected, broken):
            with pytest.raises(type(error)) as caught:
                action(error)
            assert caught.value is error
    text = read(operation_logs)
    assert text.count("business.operation.rejected") == 1
    assert text.count("business.operation.failed") == 1
    assert "business.operation.completed" not in text
    assert "PRIVATE" not in text
    # The HTTP owner emits the final ERROR and stack for these request failures.
    assert not (operation_logs / "error.log").read_text(encoding="utf-8")


def test_standalone_failure_reaches_error_file(operation_logs):
    @logged_operation("proofs.reconcile", feature="proofs")
    def action():
        raise RuntimeError("PRIVATE_OBJECT_KEY")

    with pytest.raises(RuntimeError):
        action()
    read(operation_logs)
    errors = (operation_logs / "error.log").read_text(encoding="utf-8")
    assert "business.operation.failed" in errors and "stack=" in errors
    assert "PRIVATE" not in errors


def test_parallel_replays_do_not_leak_to_other_operations(operation_logs):
    @logged_operation("cart.set_quantity", feature="cart")
    def action(replay):
        if replay:
            mark_replay()
        return current_ids()["trace_id"]

    with ThreadPoolExecutor(max_workers=4) as pool:
        traces = list(pool.map(action, [True, False] * 4))
    assert len(set(traces)) == 8
    assert current_ids() == {}
    text = read(operation_logs)
    assert text.count("business.operation.replayed") == 4
    assert text.count("business.operation.completed") == 4


def test_real_cart_commit_replay_rejection_and_database_timeline(db, client, sign_in, operation_logs):
    from test_cart import listed_variant

    variant = listed_variant(db)
    _, headers = sign_in(phone="+60100001391")
    headers = {**headers, "If-Match": '"1"', "Idempotency-Key": str(uuid4())}
    path = f"/api/v1/cart/items/{variant}"
    first = client.put(path, headers=headers, json={"quantity": 2})
    replay = client.put(path, headers=headers, json={"quantity": 2})
    conflict = client.put(path, headers={**headers, "Idempotency-Key": str(uuid4())}, json={"quantity": 3})
    assert first.status_code == replay.status_code == 200
    assert first.json() == replay.json()
    assert conflict.status_code == 409
    text = read(operation_logs)
    cart = [line for line in text.splitlines() if 'operation="cart.set_quantity"' in line]
    assert sum("business.operation.completed" in line for line in cart) == 1
    assert sum("business.operation.replayed" in line for line in cart) == 1
    assert sum("business.operation.rejected" in line for line in cart) == 1
    assert 'request_id="' + first.headers["x-request-id"] + '"' in text
    assert "database.connection.acquired" in text
    assert "database.transaction.committed" in text
    assert "database.transaction.failed" in text
    assert "+60100001391" not in text


def test_slow_database_boundaries_warn_without_sql_or_connection_details(db, operation_logs, monkeypatch):
    import sweetcommerce.db as database_module

    # Deterministic elapsed time, without delaying the database or request thread.
    ticks = iter([0.0, 1.1, 2.0, 2.1, 2.2, 3.5])
    monkeypatch.setattr(database_module, "perf_counter", lambda: next(ticks))
    with span("http.request", feature="api"):
        with db.connection() as connection:
            connection.execute("SELECT 'PRIVATE_SQL_TEXT'")
        with db.transaction() as connection:
            connection.execute("SELECT 1")
    text = read(operation_logs)
    assert "WARNING [api/database] database.connection.slow" in text
    assert "WARNING [api/database] database.transaction.slow" in text
    assert "PRIVATE_SQL_TEXT" not in text and "postgresql://" not in text
