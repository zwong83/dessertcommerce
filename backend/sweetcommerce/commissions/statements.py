"""Commission reporting, effective rates, approval and payment records."""

import json
from hashlib import sha256
from uuid import uuid4

from psycopg.types.json import Jsonb

from ..capacity.domain import require_role
from ..clock import iso
from ..enums.identity import Role
from ..problems import AccessDenied, InvalidTransition, ResourceNotFound, VersionConflict
from ..reporting.domain import MYT
from ..values import field_string, field_uuid
from . import earnings
from .common import audit, month_start
from .staff import parse_rate, parse_version
from .statement_domain import correction_months, corrections, entitlement, prior_month


def _current_month(now):
    return now.astimezone(MYT).strftime("%Y-%m")


def _history(conn, people, month, *, admin):
    ids = [person["id"] for person in people]
    rates = {person_id: [] for person_id in ids}
    closed = {person_id: {} for person_id in ids}
    for row in conn.execute("""
        SELECT person_id::text, effective_month, rate_bps FROM commission_rate
        WHERE person_id = ANY(%s::uuid[]) ORDER BY effective_month
    """, (ids,)):
        rates[row["person_id"]].append({
            "month": row["effective_month"].strftime("%Y-%m"), "rateBps": row["rate_bps"],
        })
    for row in conn.execute("""
        SELECT person_id::text, month, status, snapshot, paid_at,
               CASE WHEN %s AND month = %s THEN payment_reference END AS payment_reference
        FROM commission_statement WHERE person_id = ANY(%s::uuid[]) AND month <= %s
    """, (admin, month, ids, month)):
        closed[row["person_id"]][row["month"].strftime("%Y-%m")] = {
            **row["snapshot"], "status": row["status"], "paymentReference": row["payment_reference"],
            "paidAt": iso(row["paid_at"]) if row["paid_at"] else None,
        }
    return rates, closed


def _open_statement(person, month, current, rates, closed, sales):
    value = entitlement(month, sales[month]["eligibleMinor"], rates)
    prior = corrections(month, closed, sales)
    adjustment = sum(change["amountMinor"] for change in prior["adjustments"])
    earned = value["commissionMinor"]
    payable = earned + adjustment if earned is not None else None
    issues = [*sales[month]["issues"], *prior["issues"]]
    if earned is None:
        issues.append("Set a commission rate for this month.")
    if not person["joined"]:
        issues.append("The salesperson has not accepted their invitation.")
    if payable is not None and payable < 0:
        issues.append("The negative balance requires merchant review.")
    statement = {
        **sales[month], **value, **prior, "issues": issues, "adjustmentMinor": adjustment,
        "payableMinor": payable, "status": "REVIEW" if month < current else "ESTIMATE",
        "paidAt": None, "paymentReference": None,
    }
    payload = json.dumps([person["id"], person["version"], statement], sort_keys=True)
    statement["reviewToken"] = sha256(payload.encode()).hexdigest()
    return statement


def _summaries(conn, people, now, month, *, admin):
    if not people:
        return []
    trend = [month]
    for _ in range(5):
        trend.insert(0, prior_month(trend[0]))
    rates, closed = _history(conn, people, month_start(month), admin=admin)
    months = set()
    for history in closed.values():
        months.update(m for m in trend if m not in history)
        if month not in history:
            months.update(correction_months(month, history))
    totals = earnings.calculate_many(conn, list(rates), sorted(months), now)
    result = []
    for person in people:
        key = person["id"]
        history, schedule = closed[key], rates[key]
        sales = {m: totals[key, m] for m in months}
        statement = history.get(month) or _open_statement(
            person, month, _current_month(now), schedule, history, sales,
        )
        points = []
        for m in trend:
            point = history.get(m) or entitlement(m, sales[m]["eligibleMinor"], schedule)
            points.append({
                **{k: point[k] for k in ("month", "eligibleMinor", "commissionMinor", "rateBps")},
                "status": point.get("status", "REVIEW" if m < _current_month(now) else "ESTIMATE"),
            })
        result.append({**person, "rates": schedule, "statement": statement, "trend": points})
    return result


def report(conn, actor, now, month, *, admin):
    owner = require_role(actor, Role.ADMIN if admin else Role.SALESPERSON)
    current = _current_month(now)
    month = current if month is None else month
    month_start(month)
    people = conn.execute("""
        SELECT id::text, display_name AS "displayName", code, active, version,
               account_id IS NOT NULL AS joined
        FROM sales_person WHERE %s OR (active AND account_id = %s)
        ORDER BY display_name, id
    """, (admin, owner)).fetchall()
    if not admin and not people:
        raise AccessDenied("An active sales membership is required.")
    summaries = _summaries(conn, people, now, month, admin=admin)
    for person in summaries:
        person["statement"].pop("_bases", None)
    return {"month": month, "currentMonth": current, "people": summaries}


def _lock_person(conn, person_id):
    person = conn.execute("""
        SELECT id::text, version, account_id IS NOT NULL AS joined FROM sales_person
        WHERE id = %s FOR UPDATE
    """, (field_uuid(person_id, "the salesperson"),)).fetchone()
    if not person:
        raise ResourceNotFound("Salesperson not found.")
    return person


def save_rate(conn, actor, now, person_id, body):
    actor_id = require_role(actor, Role.ADMIN)
    start = month_start(body.get("month"))
    rate = parse_rate(body.get("rateBps"))
    version = parse_version(body.get("version"))
    if _lock_person(conn, person_id)["version"] != version:
        raise VersionConflict("The salesperson changed. Refresh the report.")
    locked = conn.execute("""
        SELECT 1 FROM commission_statement s
        WHERE person_id = %s AND month >= %s AND NOT EXISTS (
            SELECT 1 FROM commission_rate r WHERE r.person_id = s.person_id
            AND r.effective_month > %s AND r.effective_month <= s.month
        ) LIMIT 1
    """, (person_id, start, start)).fetchone()
    if locked:
        raise InvalidTransition("That rate would affect a locked statement.")
    conn.execute("""
        INSERT INTO commission_rate (person_id, effective_month, rate_bps, actor_id, created_at)
        VALUES (%s,%s,%s,%s,%s) ON CONFLICT (person_id,effective_month) DO UPDATE
        SET rate_bps = EXCLUDED.rate_bps, actor_id = EXCLUDED.actor_id, created_at = EXCLUDED.created_at
    """, (person_id, start, rate, actor_id, now))
    conn.execute("UPDATE sales_person SET version = version + 1 WHERE id = %s", (person_id,))
    audit(conn, actor, now, person_id, "RATE_SAVED", {"month": body["month"], "rateBps": rate})
    return {"ok": True}


def approve(conn, actor, now, person_id, body):
    actor_id = require_role(actor, Role.ADMIN)
    start = month_start(body.get("month"))
    token = field_string(body.get("reviewToken"), "the reviewed statement", max_length=64)
    person = _lock_person(conn, person_id)
    if body["month"] >= _current_month(now) or not person["joined"]:
        raise InvalidTransition("Review the statement after the month ends and the salesperson joins.")
    # Settlement and refund writes lock these parents. Re-read after acquiring
    # the same locks, including closed months that can contribute corrections.
    conn.execute("SELECT id FROM standard_order WHERE sales_person_id=%s ORDER BY id FOR UPDATE", (person_id,))
    conn.execute("SELECT id FROM event_application WHERE sales_person_id=%s ORDER BY id FOR UPDATE", (person_id,))
    statement = _summaries(conn, [person], now, body["month"], admin=True)[0]["statement"]
    if statement["status"] != "REVIEW" or statement["issues"]:
        raise InvalidTransition("Approval requires an open statement with no outstanding issues.")
    if token != statement["reviewToken"]:
        raise VersionConflict("The statement changed. Refresh and review the latest figures.")
    statement["status"] = "APPROVED"
    conn.execute("""
        INSERT INTO commission_statement (id, person_id, month, status, snapshot, approved_at, approved_by)
        VALUES (%s,%s,%s,'APPROVED',%s,%s,%s)
    """, (uuid4(), person_id, start, Jsonb(statement), now, actor_id))
    audit(conn, actor, now, person_id, "STATEMENT_APPROVED", {
        "month": body["month"], "payableMinor": statement["payableMinor"],
        "adjustmentMinor": statement["adjustmentMinor"],
    })
    return {"ok": True}


def pay(conn, actor, now, person_id, body):
    actor_id = require_role(actor, Role.ADMIN)
    start = month_start(body.get("month"))
    reference = field_string(body.get("paymentReference"), "the payment reference", max_length=120).strip()
    paid = conn.execute("""
        UPDATE commission_statement SET status='PAID', paid_at=%s, payment_reference=%s, paid_by=%s
        WHERE person_id=%s AND month=%s AND status='APPROVED'
    """, (now, reference, actor_id, field_uuid(person_id, "the salesperson"), start))
    if not paid.rowcount:
        raise InvalidTransition("Only an approved, unpaid statement can be marked paid.")
    audit(conn, actor, now, person_id, "PAYMENT_RECORDED", {"month": body["month"]})
    return {"ok": True}
