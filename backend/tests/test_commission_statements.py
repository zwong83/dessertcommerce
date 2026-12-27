"""COM-01, COM-04/05, COM-09/10 · statement lifecycle and isolation."""

from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from threading import Barrier
from uuid import uuid4

import pytest

from conftest import insert_sales_account
from sweetcommerce.commissions import statements
from sweetcommerce.commissions.statement_domain import corrections, entitlement
from sweetcommerce.identity.domain import Session
from sweetcommerce.problems import AccessDenied, InvalidTransition, ValidationProblem, VersionConflict

from test_commission_earnings import COMPLETED, _eligible, _entry, _event, _order


@pytest.mark.parametrize("month,eligible,rate,amount", [
    ("2026-10", 100, None, None),
    ("2026-11", 100, 0, 0),
    ("2026-12", 950000, 500, 47500),
    ("2026-12", 10 + 10, 500, 1),
    ("2026-12", 10, 500, 1),
    ("2027-01", 190000, 600, 11400),
    ("2027-05", 190000, 600, 11400),
])
def test_effective_rate_applies_once_to_monthly_base(month, eligible, rate, amount):
    rates = [
        {"month": "2026-11", "rateBps": 0},
        {"month": "2026-12", "rateBps": 500},
        {"month": "2027-01", "rateBps": 600},
    ]
    assert entitlement(month, eligible, rates) == {
        "month": month, "eligibleMinor": eligible, "rateBps": rate, "commissionMinor": amount,
    }


def _monthly(**amounts):
    return {
        "eligibleMinor": sum(amounts.values()), "issues": [],
        "lines": [{"reference": ref, "eligibleMinor": amount} for ref, amount in amounts.items()],
    }


def test_corrections_show_original_rate_and_only_new_refunds_at_next_open_month():
    december = {
        **_monthly(C1208=760000, O1218=115000, O1219=75000), "rateBps": 500, "commissionMinor": 47500,
        "adjustments": [],
    }
    ledger = {"2026-12": december}
    earnings = {"2026-12": _monthly(C1208=740000, O1218=115000, O1219=75000)}
    assert corrections("2027-02", ledger, earnings)["adjustments"] == []
    jan = corrections("2027-01", ledger, earnings)
    assert jan["adjustments"] == [
        {"month": "2026-12", "rateBps": 500, "amountMinor": -1000, "references": ["C1208"]},
    ]
    ledger["2027-01"] = {**_monthly(O1101=190000), "rateBps": 600, "commissionMinor": 11400, **jan}
    earnings["2027-01"] = _monthly(O1101=190000)
    assert corrections("2027-02", ledger, earnings)["adjustments"] == []
    earnings["2026-12"] = _monthly(C1208=740000, O1218=105000, O1219=75000)
    feb = corrections("2027-02", ledger, earnings)
    assert feb["adjustments"] == [
        {"month": "2026-12", "rateBps": 500, "amountMinor": -500, "references": ["O1218"]},
    ]
    ledger["2027-02"] = {**_monthly(O1102=190000), "rateBps": 600, "commissionMinor": 11400, **feb}
    earnings["2027-02"] = _monthly(O1102=190000)
    earnings["2026-12"] = _monthly(C1208=740000, O1218=105000, O1219=75000, O1220=10)
    assert corrections("2027-03", ledger, earnings)["adjustments"] == [
        {"month": "2026-12", "rateBps": 500, "amountMinor": 1, "references": ["O1220"]},
    ]


def test_prior_unresolved_refund_holds_review_without_posting_deduction():
    december = {**_monthly(O1218=115000), "rateBps": 500, "commissionMinor": 5750, "adjustments": []}
    earnings = {"2026-12": {**_monthly(), "issues": ["O1218 refund pending."]}}
    review = corrections("2027-01", {"2026-12": december}, earnings)
    assert review["adjustments"] == []
    assert "O1218" in review["issues"][0] and "2026-12" in review["issues"][0]


NOW = datetime(2026, 12, 31, 16, tzinfo=UTC)


@pytest.fixture
def team(db):
    merchant = Session(str(uuid4()), "ADMIN", "test", NOW + timedelta(days=90))
    sales = Session(str(uuid4()), "SALESPERSON", "test", NOW + timedelta(days=90))
    person_id, buyer = str(uuid4()), uuid4()
    with db.transaction() as conn:
        conn.execute("""
            INSERT INTO account (id, role, phone_e164)
            VALUES (%s, 'ADMIN', '+60123456789'), (%s,'CUSTOMER','+60123456781')
        """, (merchant.account_id, buyer))
        insert_sales_account(conn, sales.account_id, "+60123456780")
        conn.execute("""
            INSERT INTO sales_person (id, account_id, display_name, code, active)
            VALUES (%s, %s, 'Mei', 'MEI26', true), (%s, NULL, 'Ava', 'AVA26', false)
        """, (person_id, sales.account_id, uuid4()))
        conn.execute("""
            INSERT INTO commission_rate (person_id, effective_month, rate_bps, actor_id)
            VALUES (%s,'2026-12-01',500,%s)
        """, (person_id, merchant.account_id))
        event, deposit, balance = _event(conn, person_id, buyer)
        for bill in (deposit, balance):
            _eligible(conn, bill, _entry(conn, bill, buyer, 400000))
        conn.execute("UPDATE event_application SET status='COMPLETED', updated_at=%s WHERE id=%s", (COMPLETED, event))
        for ref, gross in [("O-1218", 120000), ("O-1219", 80000)]:
            _, invoice = _order(conn, person_id, buyer, ref, gross, 5000, COMPLETED)
            _entry(conn, invoice, buyer, gross)
    return merchant, sales, person_id, buyer


def test_monthly_report_scopes_staff_and_uses_malaysian_midnight(db, team):
    merchant, sales, person_id, _ = team
    with db.transaction() as conn:
        result = statements.report(conn, sales, NOW, None, admin=False)
        assert result["currentMonth"] == result["month"] == "2027-01"
        [person] = result["people"]
        assert person["id"] == person_id and person["joined"]
        assert person["statement"]["status"] == "ESTIMATE"
        assert [point["month"] for point in person["trend"]] == [
            "2026-08", "2026-09", "2026-10", "2026-11", "2026-12", "2027-01",
        ]
        assert person["trend"][-2] == {
            "month": "2026-12", "commissionMinor": 47500, "eligibleMinor": 950000, "rateBps": 500, "status": "REVIEW",
        }
        assert person["trend"][-3]["commissionMinor"] is None
        assert "_bases" not in str(result)
        ava, mei = statements.report(conn, merchant, NOW, "2026-12", admin=True)["people"]
        assert not ava["joined"] and not ava["active"]
        assert ava["statement"]["issues"] and ava["statement"]["payableMinor"] is None
        assert mei["statement"]["status"] == "REVIEW"
        assert mei["statement"]["payableMinor"] == 47500
        with pytest.raises(AccessDenied):
            statements.report(conn, sales, NOW, None, admin=True)
        conn.execute("UPDATE sales_person SET active = false WHERE id=%s", (person_id,))
        with pytest.raises(AccessDenied):
            statements.report(conn, sales, NOW, None, admin=False)


def test_rate_update_is_versioned_and_personal(db, team):
    merchant, sales, person_id, _ = team
    change = {"month": "2027-01", "rateBps": 600, "version": 1}
    with db.transaction() as conn:
        with pytest.raises(AccessDenied):
            statements.save_rate(conn, sales, NOW, person_id, change)
        assert statements.save_rate(conn, merchant, NOW, person_id, change) == {"ok": True}
        with pytest.raises(VersionConflict):
            statements.save_rate(conn, merchant, NOW, person_id, {**change, "rateBps": 555})
        ava, mei = statements.report(conn, merchant, NOW, "2027-01", admin=True)["people"]
        assert mei["version"] == 2 and mei["statement"]["rateBps"] == 600
        assert mei["trend"][-2]["commissionMinor"] == 47500
        assert not ava["rates"]
        statements.save_rate(conn, merchant, NOW, person_id, {**change, "rateBps": 0, "version": 2})
        [mei] = statements.report(conn, sales, NOW, "2027-01", admin=False)["people"]
        assert mei["statement"]["commissionMinor"] == 0 and not mei["statement"]["issues"]
        assert len(mei["rates"]) == 2


def test_rate_cannot_change_an_inherited_locked_month(db, team):
    merchant, _, person_id, _ = team
    february = NOW + timedelta(days=31)
    with db.transaction() as conn:
        january = _approval(conn, merchant, "2027-01", february)
        statements.approve(conn, merchant, february, person_id, january)
        change = {"month": "2026-12", "version": 1, "rateBps": 800}
        with pytest.raises(InvalidTransition):
            statements.save_rate(conn, merchant, february, person_id, change)
        statements.save_rate(conn, merchant, february, person_id, {**change, "month": "2026-11"})
        assert _review(conn, merchant, "2027-01", february)["rateBps"] == 500


def _review(conn, merchant, month="2026-12", now=NOW):
    report = statements.report(conn, merchant, now, month, admin=True)
    return next(p["statement"] for p in report["people"] if p["code"] == "MEI26")


def _approval(conn, merchant, month="2026-12", now=NOW):
    return {"month": month, "reviewToken": _review(conn, merchant, month, now)["reviewToken"]}


def test_approval_requires_merchant_closed_month_valid_sales_and_fresh_review(db, team):
    merchant, sales, person_id, _ = team
    with db.transaction() as conn:
        december = _approval(conn, merchant)
        with pytest.raises(AccessDenied):
            statements.approve(conn, sales, NOW, person_id, december)
        for month in ("2027-01", "2027-02", "2026-11"):
            with pytest.raises(InvalidTransition):
                statements.approve(conn, merchant, NOW, person_id, _approval(conn, merchant, month))
        conn.execute("UPDATE standard_order SET status='EXCEPTION' WHERE order_number='O-1218'")
        with pytest.raises(InvalidTransition):
            statements.approve(conn, merchant, NOW, person_id, _approval(conn, merchant))
        conn.execute("UPDATE standard_order SET status='COMPLETED', updated_at=%s WHERE order_number='O-1218'", (NOW,))
        with pytest.raises(VersionConflict):
            statements.approve(conn, merchant, NOW, person_id, december)
        with pytest.raises(ValidationProblem):
            statements.approve(conn, merchant, NOW, person_id, {"month": "2026-12"})
        assert conn.execute("SELECT count(*) AS n FROM commission_statement").fetchone()["n"] == 0


def test_concurrent_approval_freezes_report_and_rate_once(db, team):
    merchant, _, person_id, _ = team
    with db.transaction() as conn:
        december = _approval(conn, merchant)
    ready = Barrier(2, timeout=5)

    def approve():
        try:
            with db.transaction() as conn:
                ready.wait()
                return statements.approve(conn, merchant, NOW, person_id, december)
        except InvalidTransition:
            return "closed"

    with ThreadPoolExecutor(2) as pool:
        results = [pool.submit(approve) for _ in range(2)]
        outcomes = [r.result(timeout=10) for r in results]
        assert outcomes.count("closed") == outcomes.count({"ok": True}) == 1
    with db.transaction() as conn:
        assert conn.execute("SELECT count(*) AS n FROM commission_statement").fetchone()["n"] == 1
        with pytest.raises(InvalidTransition):
            statements.save_rate(conn, merchant, NOW, person_id, {"month": "2026-12", "version": 1, "rateBps": 600})


def test_locked_sales_adjust_on_next_statement_once_at_original_rate(db, team):
    merchant, _, person_id, buyer = team
    with db.transaction() as conn:
        statements.approve(conn, merchant, NOW, person_id, _approval(conn, merchant))
        receipt = conn.execute("""
            SELECT m.id, m.charge_id FROM money_entry m JOIN charge c ON c.id = m.charge_id
            JOIN standard_order o ON c.order_id = o.id WHERE o.order_number = 'O-1218'
        """).fetchone()
        refund = _entry(conn, receipt["charge_id"], buyer, 20000, "REFUND")
        conn.execute("""
            INSERT INTO refund_intent (id, receipt_id, amount_minor, status, requested_by, reason,
                created_at, updated_at, delivery_minor, refund_entry_id)
            VALUES (%s, %s, 20000, 'POSTED', %s, 'Product refund', %s, %s, 0, %s)
        """, (uuid4(), receipt["id"], merchant.account_id, NOW, NOW, refund))
        conn.execute("UPDATE charge SET state='PARTIALLY_REFUNDED' WHERE id=%s", (receipt["charge_id"],))
        frozen = _review(conn, merchant)
        assert frozen["status"] == "APPROVED" and frozen["commissionMinor"] == 47500
        statements.save_rate(conn, merchant, NOW, person_id, {"month": "2027-01", "version": 1, "rateBps": 600})
        february = NOW + timedelta(days=31)
        january = _review(conn, merchant, "2027-01", february)
        assert january["payableMinor"] == -1000 and january["issues"]
        with pytest.raises(InvalidTransition):
            statements.approve(conn, merchant, february, person_id, _approval(conn, merchant, "2027-01", february))
        _, invoice = _order(conn, person_id, buyer, "O-0101", 200000, 10000, NOW)
        _entry(conn, invoice, buyer, 200000)
        january = _review(conn, merchant, "2027-01", february)
        assert january["adjustments"] == [
            {"amountMinor": -1000, "month": "2026-12", "rateBps": 500, "references": ["O-1218"]},
        ]
        assert january["payableMinor"] == 10400 and january["commissionMinor"] == 11400
        statements.approve(conn, merchant, february, person_id, _approval(conn, merchant, "2027-01", february))
        with pytest.raises(InvalidTransition):
            statements.save_rate(conn, merchant, NOW, person_id, {"month": "2027-01", "version": 2, "rateBps": 800})
        assert _review(conn, merchant, "2027-02", february)["adjustmentMinor"] == 0
        assert conn.execute("SELECT count(*) AS n FROM commission_statement").fetchone()["n"] == 2


def test_payment_is_single_external_record_hidden_from_sales(db, team):
    merchant, sales, person_id, _ = team
    body = {"month": "2026-12", "paymentReference": "  MY-PAY-0123  "}
    with db.transaction() as conn:
        with pytest.raises(InvalidTransition):
            statements.pay(conn, merchant, NOW, person_id, body)
        statements.approve(conn, merchant, NOW, person_id, _approval(conn, merchant))
        with pytest.raises(AccessDenied):
            statements.pay(conn, sales, NOW, person_id, body)
        for ref in (None, " ", "a" * 121):
            with pytest.raises(ValidationProblem):
                statements.pay(conn, merchant, NOW, person_id, {**body, "paymentReference": ref})
        assert statements.pay(conn, merchant, NOW, person_id, body) == {"ok": True}
        with pytest.raises(InvalidTransition):
            statements.pay(conn, merchant, NOW, person_id, {**body, "paymentReference": "overwrite"})
        paid = _review(conn, merchant)
        assert paid["paymentReference"] == "MY-PAY-0123"
        assert paid["status"] == "PAID" and paid["paidAt"] == "2026-12-31T16:00:00.000Z"
        report = statements.report(conn, sales, NOW, "2026-12", admin=False)
        own = report["people"][0]["statement"]
        assert own["status"] == "PAID" and own["paymentReference"] is None
        assert "MY-PAY" not in str(report)
        audit = conn.execute("SELECT safe_change FROM audit_event WHERE resource_id=%s", (person_id,)).fetchall()
        assert len(audit) == 2 and "MY-PAY" not in str(audit)
