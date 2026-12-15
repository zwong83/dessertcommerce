from uuid import uuid4

from psycopg.types.json import Jsonb

from sweetcommerce.enums.identity import Role
from sweetcommerce.enums.work import WorkKind
from sweetcommerce.log import LogUtil


def enqueue_work(conn, key, kind, resource_id, due, now, data):
    inserted = conn.execute("""
        INSERT INTO durable_work (id,event_key,kind,resource_id,work_state,not_before,payload,created_at)
        VALUES (%s,%s,%s,%s,'READY',%s,%s,%s)
        ON CONFLICT (event_key) DO NOTHING
        RETURNING id
    """, (uuid4(), key, kind, resource_id, due, Jsonb(data), now)).fetchone()
    if inserted is not None:
        LogUtil.after_commit("work.enqueued", "Durable work queued.", feature="work", operation="enqueue",
                     work_id=inserted["id"], reason_code=kind,
                     persisted=lambda: _persisted(conn, inserted["id"]))


def _persisted(conn, work_id):
    # Isolate this diagnostic read: failure must roll back its own transaction,
    # leaving the already-committed business operation and pooled connection intact.
    with conn.transaction():
        return conn.execute("SELECT 1 FROM durable_work WHERE id=%s", (work_id,)).fetchone() is not None


def milestone(conn, resource_id, name, version, now, *, recipient=Role.CUSTOMER, **metadata):
    enqueue_work(
        conn, f"{name}:{resource_id}:{version}:{recipient}", WorkKind.NOTICE, resource_id, now, now,
        {"milestone": name, "recipientRole": recipient, **metadata},
    )
