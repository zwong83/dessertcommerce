import re
from datetime import date
from uuid import uuid4

from psycopg.types.json import Jsonb

from ..diagnostics.tracing import context_fields
from ..problems import validation


def month_start(value: str) -> date:
    if not isinstance(value, str) or not re.fullmatch(r"20[0-9]{2}-(?:0[1-9]|1[0-2])", value):
        raise validation("Choose a valid month between January 2000 and December 2099.")
    return date.fromisoformat(value + "-01")


def audit(conn, actor, now, person_id, action, change: dict):
    conn.execute("""
        INSERT INTO audit_event
          (id,actor_id,feature,resource_id,action,occurred_at,request_id,safe_change)
        VALUES (%s,%s,'commissions',%s,%s,%s,%s,%s)
    """, (uuid4(), actor.account_id, person_id, action, now,
          context_fields().get("request_id") or str(uuid4()), Jsonb(change)))
