"""Monthly referred sales before applying salesperson rates."""
from datetime import datetime, timedelta
from itertools import groupby
from zoneinfo import ZoneInfo

from ..clock import iso

MYT = ZoneInfo("Asia/Kuala_Lumpur")
_EXCLUDED = {"NO_SHOW", "EXPIRED", "REJECTED", "DECLINED", "CANCELLED"}
_SETTLED = {"PAID", "PARTIALLY_REFUNDED", "REFUNDED"}
_BASE = {"STANDARD": {"STANDARD"}, "CATERING": {"EVENT_DEPOSIT", "EVENT_BALANCE"}}


def _line(sale, status, reason=None, gross=0, delivery=0):
    return {
        "reference": sale["reference"], "kind": sale["kind"],
        "completedAt": iso(sale["completed"]) if sale["completed"] else None,
        "grossMinor": gross, "deliveryMinor": delivery, "eligibleMinor": gross - delivery,
        "status": status, "reason": reason,
    }


def _extra_parts(charge):
    if charge["category"] == "STANDARD_ADJUSTMENT":
        return charge["expected"], charge["expected"]
    if not isinstance(charge["lines"], list):
        return None
    totals = {"PRODUCT": 0, "DELIVERY": 0, "OTHER": 0}
    for line in charge["lines"]:
        if not isinstance(line, dict):
            return None
        kind = line.get("kind", "OTHER")
        if not isinstance(kind, str) or kind not in totals:
            return None
        if type(line.get("amountMinor")) is not int or line["amountMinor"] <= 0:
            return None
        totals[kind] += line["amountMinor"]
    if sum(totals.values()) != charge["expected"]:
        return None
    return totals["PRODUCT"] + totals["DELIVERY"], totals["DELIVERY"]


def _net_parts(charges, gross, delivery):
    """Allocate refunds against one agreed bill, including both quote instalments."""
    total = sum(c["expected"] for c in charges)
    # Returning an overpayment does not reverse any of the agreed sale.
    refunded = sum(max(0, c["refunded"] - (c["received"] - c["expected"])) for c in charges)
    if not refunded:
        return gross, delivery
    if refunded == total:
        return 0, 0
    if delivery in (0, total):
        fee_refund = refunded if delivery else 0
    elif any(c["refunded"] and c["refunded_delivery"] is None for c in charges):
        return None
    else:
        fee_refund = sum(c["refunded_delivery"] or 0 for c in charges)
    remaining_fee = delivery - fee_refund
    remaining_other = total - delivery - (refunded - fee_refund)
    if not 0 <= remaining_fee <= delivery or not 0 <= remaining_other <= total - delivery:
        return None
    # A partial non-delivery refund on mixed products and damages is ambiguous.
    if delivery < gross < total and 0 < remaining_other < total - delivery:
        return None
    return remaining_fee + min(gross - delivery, remaining_other), remaining_fee


def sale_line(sale: dict, charges: list[dict]) -> dict:
    """Project one reference. Only verified sales contribute to statement totals."""
    if sale["status"] in _EXCLUDED:
        return _line(sale, "EXCLUDED", sale["status"].replace("_", " ").capitalize())
    if sale["status"] != "COMPLETED":
        if sale["completed"]:
            return _line(sale, "REVIEW", "Sale reopened after completion.")
        return _line(sale, "PENDING", "Awaiting completion.")
    if not sale["completed"]:
        return _line(sale, "REVIEW", "Missing completion date.")
    if any(c["pending_refund"] for c in charges):
        return _line(sale, "REVIEW", "Refund awaiting confirmation.")
    if any(c["open_case"] for c in charges):
        return _line(sale, "REVIEW", "Unresolved payment case.")
    required = _BASE[sale["kind"]]
    base = [c for c in charges if c["category"] in required]
    if required != {c["category"] for c in base} or any(
        c["state"] not in _SETTLED or c["received"] < c["expected"] for c in charges
    ):
        return _line(sale, "PENDING", "Awaiting full verified payment.")
    return _settled_line(sale, base, [c for c in charges if c["category"] not in required])


def _settled_line(sale, base, extras):
    gross, delivery = sale["gross"], sale["delivery"]
    if type(delivery) is not int or not 0 <= delivery <= gross:
        return _line(sale, "REVIEW", "Confirm the delivery amount included in the price.")
    if sum(c["expected"] for c in base) != gross:
        return _line(sale, "REVIEW", "The bill differs from the agreed price.")
    bills = [_net_parts(base, gross, delivery)]
    for charge in extras:
        parts = _extra_parts(charge)
        if parts is None:
            return _line(sale, "REVIEW", "Check the additional bill classification.")
        bills.append(_net_parts([charge], *parts))
    if None in bills:
        return _line(sale, "REVIEW", "Confirm the refunded items and delivery amount.")
    gross = sum(parts[0] for parts in bills)
    delivery = sum(parts[1] for parts in bills)
    if not gross:
        return _line(sale, "EXCLUDED", "No sales remaining after refunds.")
    reason = "Refund applied." if any(c["refunded"] for c in base + extras) else None
    return _line(sale, "EARNED", reason, gross, delivery)


_SALES = """
    WITH sales AS (
        SELECT o.sales_person_id::text AS person, o.order_number AS reference,
               'STANDARD' AS kind, o.status, o.sales_completed_at AS completed,
               o.updated_at, o.total_minor AS gross, to_jsonb(o.fee_minor) AS delivery,
               c.id AS charge_id, c.category, c.state, c.expected_minor AS expected, NULL::jsonb AS lines
        FROM standard_order o
        LEFT JOIN charge c ON c.order_id = o.id
        WHERE o.sales_person_id = ANY(%(people)s::uuid[])
          AND ((o.sales_completed_at >= %(start)s AND o.sales_completed_at < %(stop)s)
            OR (o.sales_completed_at IS NULL AND CASE WHEN o.status = ANY(%(excluded)s::text[])
                THEN o.updated_at >= %(start)s AND o.updated_at < %(stop)s ELSE %(current)s END))
        UNION ALL
        SELECT a.sales_person_id::text, a.event_number, 'CATERING', a.status,
               a.sales_completed_at, a.updated_at, q.total_minor,
               q.quote_snapshot->'deliveryFeeMinor', c.id, c.category, c.state, c.expected_minor,
               c.bill_snapshot->'lines'
        FROM event_application a
        LEFT JOIN event_quote q ON q.event_id = a.id AND q.status = 'CONFIRMED'
        LEFT JOIN charge c ON c.event_id = a.id AND (c.quote_id = q.id OR c.category = 'EVENT_EXTRA')
        WHERE a.sales_person_id = ANY(%(people)s::uuid[])
          AND ((a.sales_completed_at >= %(start)s AND a.sales_completed_at < %(stop)s)
            OR (a.sales_completed_at IS NULL AND CASE WHEN a.status = ANY(%(excluded)s::text[])
                THEN a.updated_at >= %(start)s AND a.updated_at < %(stop)s ELSE %(current)s END))
    )
    SELECT s.*,
           EXISTS (SELECT 1 FROM settlement_case sc WHERE sc.charge_id = s.charge_id AND sc.status = 'OPEN') AS open_case,
           m.*
    FROM sales s
    -- Aggregate movements per charge before combining instalments. A refund
    -- follows the eligibility of the receipt to which it was posted.
    CROSS JOIN LATERAL (
        SELECT coalesce(sum(e.amount_minor) FILTER (WHERE e.kind = 'RECEIPT'), 0)::bigint AS received,
               coalesce(sum(e.amount_minor) FILTER (WHERE e.kind = 'REFUND'), 0)::bigint AS refunded,
               CASE WHEN count(*) FILTER (WHERE e.kind = 'REFUND') = count(r.delivery_minor)
                    THEN sum(r.delivery_minor)::bigint END AS refunded_delivery,
               bool_or(EXISTS (SELECT 1 FROM refund_intent p WHERE p.receipt_id = e.id
                               AND p.status IN ('RESERVED', 'UNCERTAIN'))) AS pending_refund
        FROM money_entry e
        LEFT JOIN refund_intent r ON r.refund_entry_id = e.id AND r.status = 'POSTED'
        LEFT JOIN money_entry original ON original.id = r.receipt_id
        LEFT JOIN settlement_case sc ON sc.id = coalesce(original.settlement_case_id, e.settlement_case_id)
        LEFT JOIN event_eligible_receipt applied ON applied.receipt_id = coalesce(r.receipt_id, e.id)
        WHERE e.charge_id = s.charge_id
          AND CASE WHEN s.kind = 'CATERING' THEN applied.receipt_id IS NOT NULL
                   ELSE sc.kind IS NULL OR sc.kind NOT IN ('TRANSFER_UNMATCHED', 'LATE_PROOF') END
    ) m
    ORDER BY s.completed DESC NULLS LAST, s.reference, s.kind, s.charge_id
"""


def calculate_many(conn, person_ids: list[str], months: list[str], now: datetime) -> dict:
    """Read the selected people and their trend and correction months in one snapshot."""
    result = {(person, month): dict(grossMinor=0, deliveryMinor=0, eligibleMinor=0, lines=[], issues=[])
              for person in person_ids for month in months}
    if not result:
        return result
    last = datetime.fromisoformat(max(months) + "-01").replace(tzinfo=MYT)
    params = {
        "people": person_ids, "excluded": sorted(_EXCLUDED),
        "current": now.astimezone(MYT).strftime("%Y-%m") in months,
        "start": datetime.fromisoformat(min(months) + "-01").replace(tzinfo=MYT),
        "stop": (last + timedelta(days=31)).replace(day=1),
    }
    for _, records in groupby(conn.execute(_SALES, params), lambda row: (row["kind"], row["reference"])):
        charges = list(records)
        sale = charges[0]
        anchor = sale["completed"] or (sale["updated_at"] if sale["status"] in _EXCLUDED else now)
        bucket = result.get((sale["person"], anchor.astimezone(MYT).strftime("%Y-%m")))
        if bucket is None:
            continue
        line = sale_line(sale, charges if sale["charge_id"] else [])
        bucket["lines"].append(line)
        if line["status"] == "REVIEW":
            bucket["issues"].append(f'{line["reference"]} · {line["reason"]}')
        for key in ("grossMinor", "deliveryMinor", "eligibleMinor"):
            bucket[key] += line[key]
    return result


def calculate(conn, person_id: str, month: str, now: datetime) -> dict:
    return calculate_many(conn, [person_id], [month], now)[person_id, month]
