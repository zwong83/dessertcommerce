"""Merchant-managed monthly goals for individual salespeople."""

from ..capacity.domain import require_role
from ..enums.identity import Role
from ..problems import ResourceNotFound, VersionConflict, validation
from ..values import field_uuid
from .common import audit, month_start
from .staff import parse_version

MAX_TARGET_MINOR = 99_999_999_999


def save_target(conn, actor, now, person_id, body):
    actor_id = require_role(actor, Role.ADMIN)
    person_id = field_uuid(person_id, "the salesperson")
    month = month_start(body.get("month"))
    version = parse_version(body.get("version"))
    amount = body.get("amountMinor")
    if type(amount) is not int or not 0 <= amount <= MAX_TARGET_MINOR:
        raise validation("Choose a monthly target from RM 0 to RM 999,999,999.99.")

    updated = conn.execute("""
        UPDATE sales_person SET version = version + 1 WHERE id = %s AND version = %s
    """, (person_id, version))
    if not updated.rowcount:
        if not conn.execute("SELECT 1 FROM sales_person WHERE id = %s", (person_id,)).fetchone():
            raise ResourceNotFound("Salesperson not found.")
        raise VersionConflict("The salesperson changed. Refresh the report.")

    conn.execute("""
        INSERT INTO sales_target (person_id, effective_month, amount_minor, actor_id, created_at)
        VALUES (%s, %s, %s, %s, %s)
        ON CONFLICT (person_id, effective_month) DO UPDATE
        SET amount_minor = EXCLUDED.amount_minor, actor_id = EXCLUDED.actor_id, created_at = EXCLUDED.created_at
    """, (person_id, month, amount, actor_id, now))
    audit(conn, actor, now, person_id, "TARGET_SAVED", {"month": body["month"], "amountMinor": amount})
    return {"ok": True}
