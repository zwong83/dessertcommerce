from datetime import UTC, datetime
from uuid import uuid4

import pytest

from sweetcommerce.diagnostics import configure, shutdown, span
from sweetcommerce.work.queue import enqueue_work


def test_only_committed_unique_work_is_logged_and_joinable(db, tmp_path):
    writer = configure("api", directory=tmp_path, run_id=str(uuid4()))
    now = datetime.now(UTC)
    key = str(uuid4())
    with span("http.request", feature="api"):
        with db.transaction() as connection:
            enqueue_work(connection, key, "NOTICE", uuid4(), now, now, {})
            enqueue_work(connection, key, "NOTICE", uuid4(), now, now, {})
        with pytest.raises(ValueError), db.transaction() as connection:
            enqueue_work(connection, str(uuid4()), "NOTICE", uuid4(), now, now, {})
            raise ValueError("synthetic rollback")
        with db.transaction() as connection:
            with pytest.raises(ValueError), connection.transaction():
                enqueue_work(connection, str(uuid4()), "NOTICE", uuid4(), now, now, {})
                raise ValueError("synthetic savepoint rollback")
    shutdown()
    text = (writer.directory / "application.log").read_text(encoding="utf-8")
    assert text.count("work.enqueued") == 1
    line = next(line for line in text.splitlines() if "work.enqueued" in line)
    assert 'work_id="' in line and 'trace_id="' in line
    assert "synthetic" not in text


def test_failed_post_commit_diagnostic_read_preserves_command_and_pool(db, tmp_path, monkeypatch):
    from sweetcommerce.work import queue
    configure("api", directory=tmp_path, run_id=str(uuid4()))
    key = str(uuid4())
    now = datetime.now(UTC)

    def failed_read(conn, work_id):
        with conn.transaction():
            conn.execute("SELECT 1 / 0")

    monkeypatch.setattr(queue, "_persisted", failed_read)
    with db.transaction() as connection:
        enqueue_work(connection, key, "NOTICE", uuid4(), now, now, {})
    with db.connection() as connection:
        assert connection.execute("SELECT count(*) AS total FROM durable_work WHERE event_key=%s", (key,)).fetchone()["total"] == 1
        assert connection.execute("SELECT 1 AS healthy").fetchone()["healthy"] == 1
    shutdown()
