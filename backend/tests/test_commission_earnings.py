"""Commission BRD U3, U6 and U7. All amounts are integer sen."""
from datetime import UTC, datetime
from uuid import uuid4

import pytest
from psycopg.types.json import Jsonb

from sweetcommerce.commissions.earnings import calculate, calculate_many, sale_line


COMPLETED = datetime(2026, 12, 31, 15, 59, 59, tzinfo=UTC)
ORDER = dict(reference="O-1218", kind="STANDARD", completed=COMPLETED, status="COMPLETED",
             gross=120000, delivery=5000)


def charge(category, amount, **changes):
    return {
        "category": category, "state": "PAID", "expected": amount, "received": amount,
        "refunded": 0, "refunded_delivery": None, "open_case": False, "pending_refund": False,
        **changes,
    }


def test_standard_delivery_adjustment_and_surplus_do_not_change_the_base():
    charges = [charge("STANDARD", 120000, received=121000), charge("STANDARD_ADJUSTMENT", 500)]
    assert sale_line(ORDER, charges) == {
        "reference": "O-1218", "kind": "STANDARD", "completedAt": "2026-12-31T15:59:59.000Z",
        "grossMinor": 120500, "deliveryMinor": 5500, "eligibleMinor": 115000,
        "status": "EARNED", "reason": None,
    }


@pytest.mark.parametrize(("sale_changes", "charges", "expected_status"), [
    (dict(completed=None, status="READY"), [charge("STANDARD", 120000)], "PENDING"),
    (dict(completed=None, status="NO_SHOW"), [], "EXCLUDED"),
    (dict(status="CANCELLED"), [], "EXCLUDED"),
    (dict(status="EXCEPTION"), [charge("STANDARD", 120000)], "REVIEW"),
    (dict(completed=None), [charge("STANDARD", 120000)], "REVIEW"),
    ({}, [], "PENDING"),
    ({}, [charge("STANDARD", 120000, received=119999)], "PENDING"),
    ({}, [charge("STANDARD", 120000, state="PROOF_REVIEW")], "PENDING"),
    ({}, [charge("STANDARD", 120000), charge("STANDARD_ADJUSTMENT", 100, state="OPEN")], "PENDING"),
    ({}, [charge("STANDARD", 119999)], "REVIEW"),
    ({}, [charge("STANDARD", 120000, open_case=True)], "REVIEW"),
    ({}, [charge("STANDARD", 120000, pending_refund=True)], "REVIEW"),
    (dict(delivery=None), [charge("STANDARD", 120000)], "REVIEW"),
])
def test_only_completed_fully_verified_sales_earn(sale_changes, charges, expected_status):
    line = sale_line({**ORDER, **sale_changes}, charges)
    assert line["status"] == expected_status
    assert line["grossMinor"] == line["deliveryMinor"] == line["eligibleMinor"] == 0
    assert line["reason"]


EVENT = dict(ORDER, kind="CATERING", reference="C-1208", gross=800000, delivery=40000)
INSTALMENTS = [charge("EVENT_DEPOSIT", 400000), charge("EVENT_BALANCE", 400000)]
EXTRA = charge("EVENT_EXTRA", 3800, lines=[
    {"kind": "PRODUCT", "amountMinor": 1000}, {"kind": "DELIVERY", "amountMinor": 500},
    {"kind": "OTHER", "amountMinor": 2000}, {"amountMinor": 300},
])


def test_catering_sums_instalments_and_only_sales_extras_once():
    line = sale_line(EVENT, [*INSTALMENTS, EXTRA])
    assert line["status"] == "EARNED"
    assert (line["grossMinor"], line["deliveryMinor"], line["eligibleMinor"]) == (801500, 40500, 761000)


@pytest.mark.parametrize(("changes", "charges", "expected"), [
    ({}, INSTALMENTS[:1], "PENDING"),
    (dict(delivery=800001), INSTALMENTS, "REVIEW"),
    (dict(delivery=0), INSTALMENTS, "EARNED"),
    ({}, [*INSTALMENTS, dict(EXTRA, lines=[])], "REVIEW"),
    ({}, [*INSTALMENTS, dict(EXTRA, lines=["missing amount"])], "REVIEW"),
    ({}, [*INSTALMENTS, dict(EXTRA, lines=[{"kind": "UNKNOWN", "amountMinor": 3800}])], "REVIEW"),
])
def test_catering_requires_both_instalments_and_clear_classification(changes, charges, expected):
    assert sale_line({**EVENT, **changes}, charges)["status"] == expected


@pytest.mark.parametrize(("delivery", "refund", "refund_delivery", "expected"), [
    (5000, 2000, 2000, ("EARNED", 118000, 3000, 115000)),
    (5000, 2000, 0, ("EARNED", 118000, 5000, 113000)),
    (5000, 120000, None, ("EXCLUDED", 0, 0, 0)),
    (5000, 2000, None, ("REVIEW", 0, 0, 0)),
    (5000, 7000, 5001, ("REVIEW", 0, 0, 0)),
    (0, 2000, None, ("EARNED", 118000, 0, 118000)),
])
def test_refunds_preserve_the_original_components(delivery, refund, refund_delivery, expected):
    refunded = charge("STANDARD", 120000, state="PARTIALLY_REFUNDED", refunded=refund,
                      refunded_delivery=refund_delivery)
    line = sale_line(dict(ORDER, delivery=delivery), [refunded])
    assert (line["status"], line["grossMinor"], line["deliveryMinor"], line["eligibleMinor"]) == expected


def test_refunds_group_quote_instalments_and_separate_extra_charges():
    base = [dict(INSTALMENTS[0], refunded=20000, refunded_delivery=15000),
            dict(INSTALMENTS[1], refunded=10000, refunded_delivery=10000)]
    line = sale_line(EVENT, [*base, dict(EXTRA, refunded=3800)])
    assert (line["grossMinor"], line["deliveryMinor"], line["eligibleMinor"]) == (770000, 15000, 755000)
    ambiguous = dict(EXTRA, refunded=100, refunded_delivery=0)
    assert sale_line(EVENT, [*base, ambiguous])["status"] == "REVIEW"


JANUARY = datetime(2026, 12, 31, 16, tzinfo=UTC)


@pytest.fixture
def ledger(db):
    with db.transaction() as conn:
        person, buyer = str(uuid4()), uuid4()
        conn.execute("INSERT INTO sales_person (id, display_name, code) VALUES (%s, 'Mei', 'MEI26')", (person,))
        conn.execute("INSERT INTO account (id, role, phone_e164) VALUES (%s, 'CUSTOMER', '+60112345678')", (buyer,))
        yield conn, person, buyer


def _order(conn, person, buyer, reference, gross, delivery, completed):
    order, review, invoice = uuid4(), uuid4(), uuid4()
    conn.execute("""
        INSERT INTO checkout_review (id, account_id, cart_version, review_digest, terms_version,
            review_snapshot, expires_at, updated_at)
        VALUES (%s, %s, 1, 'test', 'v1', '{}', now(), now())
    """, (review, buyer))
    conn.execute("""
        INSERT INTO standard_order (id, order_number, account_id, checkout_review_id, status, fulfilment,
            payment_method, service_date, requested_handoff_at, fulfilment_snapshot, subtotal_minor, fee_minor,
            terms_version, created_at, updated_at, sales_person_id)
        VALUES (%s, %s, %s, %s, 'READY', %s, 'DUITNOW', '2026-12-31', now(), '{}', %s, %s, 'v1', now(), now(), %s)
    """, (order, reference, buyer, review, "MERCHANT_LALAMOVE" if delivery else "PICKUP",
          gross - delivery, delivery, person))
    conn.execute("""
        INSERT INTO charge (id, order_id, category, state, expected_minor, created_at)
        VALUES (%s, %s, 'STANDARD', 'PAID', %s, now())
    """, (invoice, order, gross))
    if completed:
        conn.execute("UPDATE standard_order SET status='COMPLETED', updated_at=%s WHERE id=%s", (completed, order))
    return order, invoice


def _entry(conn, invoice, actor, amount, kind="RECEIPT"):
    entry = uuid4()
    conn.execute("""
        INSERT INTO money_entry (id, charge_id, kind, rail, external_reference, amount_minor, occurred_at, actor_id)
        VALUES (%s, %s, %s, 'DUITNOW', %s, %s, %s, %s)
    """, (entry, invoice, kind, str(entry), amount, JANUARY, actor))
    return entry


def test_postgres_completion_month_and_batched_person_scope(ledger):
    conn, person, buyer = ledger
    for owner, reference, gross, fee, completed in [
        (person, "O-1218", 120000, 5000, COMPLETED), (person, "O-1219", 80000, 5000, COMPLETED),
        (person, "PICKUP", 1500, 0, JANUARY), (person, "OPEN", 100, 0, None), (None, "DIRECT", 200, 0, JANUARY),
    ]:
        _, invoice = _order(conn, owner, buyer, reference, gross, fee, completed)
        _entry(conn, invoice, buyer, gross)
    other = str(uuid4())
    records = calculate_many(conn, [person, other], ["2026-12", "2027-01"], JANUARY)
    december, january = records[person, "2026-12"], records[person, "2027-01"]
    assert (december["grossMinor"], december["deliveryMinor"], december["eligibleMinor"]) == (200000, 10000, 190000)
    assert [line["reference"] for line in december["lines"]] == ["O-1218", "O-1219"]
    assert january["eligibleMinor"] == 1500
    assert {line["reference"]: line["status"] for line in january["lines"]} == {"PICKUP": "EARNED", "OPEN": "PENDING"}
    assert records[other, "2026-12"]["lines"] == records[other, "2027-01"]["lines"] == []
    assert calculate(conn, person, "2026-12", JANUARY) == december


def test_postgres_posted_and_unresolved_refunds_recalculate_once(ledger):
    conn, person, buyer = ledger
    order, invoice = _order(conn, person, buyer, "O-1218", 120000, 5000, COMPLETED)
    receipt = _entry(conn, invoice, buyer, 120000)
    intent = uuid4()
    conn.execute("""
        INSERT INTO refund_intent (id, receipt_id, amount_minor, status, requested_by, reason,
            created_at, updated_at, delivery_minor)
        VALUES (%s, %s, 2000, 'UNCERTAIN', %s, 'Private notes', now(), now(), 500)
    """, (intent, receipt, buyer))
    held = calculate(conn, person, "2026-12", JANUARY)
    assert held["issues"] and held["eligibleMinor"] == 0
    assert "Private notes" not in str(held)
    payout = _entry(conn, invoice, buyer, 2000, "REFUND")
    conn.execute("UPDATE refund_intent SET status='POSTED', refund_entry_id=%s WHERE id=%s", (payout, intent))
    conn.execute("UPDATE charge SET state='PARTIALLY_REFUNDED' WHERE id=%s", (invoice,))
    revised = calculate(conn, person, "2026-12", JANUARY)
    assert (revised["grossMinor"], revised["deliveryMinor"], revised["eligibleMinor"]) == (118000, 4500, 113500)
    assert revised == calculate(conn, person, "2026-12", JANUARY)
    conn.execute("UPDATE standard_order SET status='EXCEPTION', updated_at=%s WHERE id=%s", (JANUARY, order))
    assert calculate(conn, person, "2026-12", JANUARY)["issues"]
    conn.execute("UPDATE standard_order SET status='COMPLETED', updated_at=%s WHERE id=%s", (JANUARY, order))
    assert calculate(conn, person, "2026-12", JANUARY)["lines"] == []
    assert calculate(conn, person, "2027-01", JANUARY)["eligibleMinor"] == 113500


def _event(conn, person, buyer):
    event, quote = uuid4(), uuid4()
    conn.execute("""
        INSERT INTO event_application (id, event_number, account_id, submission_intent_id,
            submission_digest, status, event_date, start_at, expected_end_at, setup_ready_at,
            request_snapshot, created_at, updated_at, sales_person_id)
        VALUES (%s, 'C-1208', %s, %s, 'test', 'BOOKED', '2026-12-08', '2026-12-08 06:00Z',
            '2026-12-08 08:00Z', '2026-12-08 05:00Z', '{}', now(), now(), %s)
    """, (event, buyer, uuid4(), person))
    for version, status, quote_id in [(1, "SUPERSEDED", uuid4()), (2, "CONFIRMED", quote)]:
        conn.execute("""
            INSERT INTO event_quote (id, event_id, version, status, total_minor, deposit_minor,
                balance_minor, issued_at, deposit_due_at, balance_due_at, event_start_at, event_end_at,
                setup_ready_at, teardown_at, quote_snapshot, terms_version)
            VALUES (%s, %s, %s, %s, 800000, 400000, 400000, '2026-11-01', '2026-11-02', '2026-12-05',
                '2026-12-08 06:00Z', '2026-12-08 08:00Z', '2026-12-08 05:00Z', '2026-12-08 09:00Z', %s, 'v1')
        """, (quote_id, event, version, status, Jsonb({"deliveryFeeMinor": 40000})))
        conn.execute("""
            INSERT INTO charge (id, event_id, quote_id, category, state, expected_minor, created_at)
            VALUES (%s, %s, %s, 'EVENT_DEPOSIT', %s, 400000, now())
        """, (uuid4(), event, quote_id, "PAID" if status == "CONFIRMED" else "CANCELLED"))
    deposit = conn.execute("SELECT id FROM charge WHERE quote_id=%s", (quote,)).fetchone()["id"]
    balance = uuid4()
    conn.execute("""
        INSERT INTO charge (id, event_id, quote_id, category, state, expected_minor, created_at)
        VALUES (%s, %s, %s, 'EVENT_BALANCE', 'PAID', 400000, now())
    """, (balance, event, quote))
    return event, deposit, balance


def _eligible(conn, invoice, entry):
    proof = uuid4()
    conn.execute("""
        INSERT INTO payment_proof (id, charge_id, object_key, content_digest, byte_count,
            media_type, state, review_disposition, received_at)
        VALUES (%s, %s, %s, %s, 1, 'image/jpeg', 'ACCEPTED', 'TIMELY', now())
    """, (proof, invoice, str(proof), proof.bytes))
    conn.execute("INSERT INTO event_eligible_receipt (receipt_id, proof_id) VALUES (%s, %s)", (entry, proof))


def test_postgres_catering_ignores_superseded_and_unapplied_receipts(ledger):
    conn, person, buyer = ledger
    event, deposit, balance = _event(conn, person, buyer)
    _eligible(conn, deposit, _entry(conn, deposit, buyer, 400000))
    assert calculate(conn, person, "2026-12", COMPLETED)["lines"][0]["status"] == "PENDING"
    conn.execute("UPDATE event_application SET status='COMPLETED', updated_at=%s WHERE id=%s", (COMPLETED, event))
    _eligible(conn, balance, _entry(conn, balance, buyer, 300000))
    last = _entry(conn, balance, buyer, 100000)
    assert calculate(conn, person, "2026-12", JANUARY)["eligibleMinor"] == 0
    _eligible(conn, balance, last)
    _, first = _order(conn, person, buyer, "O-1218", 120000, 5000, COMPLETED)
    _, second = _order(conn, person, buyer, "O-1219", 80000, 5000, COMPLETED)
    _entry(conn, first, buyer, 120000)
    _entry(conn, second, buyer, 80000)
    december = calculate(conn, person, "2026-12", JANUARY)
    assert (december["grossMinor"], december["deliveryMinor"], december["eligibleMinor"]) == (1000000, 50000, 950000)
    assert len(december["lines"]) == 3 and not december["issues"]


def test_postgres_unapplied_money_cannot_replace_refunded_product_sales(ledger):
    conn, person, buyer = ledger
    _, invoice = _order(conn, person, buyer, "O-1218", 120000, 5000, COMPLETED)
    original = _entry(conn, invoice, buyer, 120000)
    case = uuid4()
    conn.execute("""
        INSERT INTO settlement_case (id, charge_id, kind, status, opened_at)
        VALUES (%s, %s, 'TRANSFER_UNMATCHED', 'OPEN', now())
    """, (case, invoice))
    conn.execute("""
        INSERT INTO money_entry (id, charge_id, kind, rail, external_reference, amount_minor,
            occurred_at, actor_id, settlement_case_id)
        VALUES (%s, %s, 'RECEIPT', 'DUITNOW', 'unapplied', 2000, now(), %s, %s)
    """, (uuid4(), invoice, buyer, case))
    assert calculate(conn, person, "2026-12", JANUARY)["issues"]
    conn.execute("""
        UPDATE settlement_case SET status='RESOLVED', resolved_at=now(), resolved_by=%s WHERE id=%s
    """, (buyer, case))
    refund = _entry(conn, invoice, buyer, 2000, "REFUND")
    conn.execute("""
        INSERT INTO refund_intent (id, receipt_id, amount_minor, status, requested_by, reason,
            created_at, updated_at, refund_entry_id, delivery_minor)
        VALUES (%s, %s, 2000, 'POSTED', %s, 'Product', now(), now(), %s, 0)
    """, (uuid4(), original, buyer, refund))
    assert calculate(conn, person, "2026-12", JANUARY)["eligibleMinor"] == 113000
