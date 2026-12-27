"""Sales growth uses the caller's own live sales or the merchant's team in MYT."""

from dataclasses import replace
from datetime import timedelta
from uuid import uuid4

import pytest
import test_commission_statements
from conftest import insert_sales_account
from sweetcommerce.commissions import growth, statements
from sweetcommerce.problems import AccessDenied
from test_commission_earnings import COMPLETED, _entry, _order
from test_commission_statements import NOW, _approval

team = test_commission_statements.team


def test_membership_limits_the_people_available_for_growth(db, team):
    merchant, sales, person_id, _ = team
    with db.transaction() as conn:
        [person] = growth.report(conn, sales, NOW, {}, admin=False)["people"]
        assert person["id"] == person_id and person["joined"]
        assert person["code"] == "MEI26" and person["version"] == 1
        ava, mei = growth.report(conn, merchant, NOW, {}, admin=True)["people"]
        assert ava["displayName"] == "Ava" and not ava["active"] and not ava["joined"]
        assert mei == person
        with pytest.raises(AccessDenied):
            growth.report(conn, sales, NOW, {}, admin=True)
        conn.execute("UPDATE sales_person SET active = false WHERE id = %s", (person_id,))
        with pytest.raises(AccessDenied):
            growth.report(conn, sales, NOW, {}, admin=False)


def test_monthly_growth_counts_live_earned_sales_with_delivery_and_after_refunds(db, team):
    merchant, sales, person_id, buyer = team
    with db.transaction() as conn:
        _, prior = _order(conn, person_id, buyer, "IN-JUNE", 4200, 200, NOW - timedelta(days=190))
        _entry(conn, prior, buyer, 4200)
        _, invoice = _order(conn, person_id, buyer, "REFUND", 12000, 0, COMPLETED)
        receipt = _entry(conn, invoice, buyer, 12000)
        statements.approve(conn, merchant, NOW, person_id, _approval(conn, merchant))
        refund = _entry(conn, invoice, buyer, 2000, "REFUND")
        conn.execute("""
            INSERT INTO refund_intent (id, receipt_id, amount_minor, status, requested_by, reason,
                created_at, updated_at, delivery_minor, refund_entry_id)
            VALUES (%s, %s, 2000, 'POSTED', %s, 'Product refund', %s, %s, 0, %s)
        """, (uuid4(), receipt, merchant.account_id, NOW, NOW, refund))
        conn.execute("UPDATE charge SET state='PARTIALLY_REFUNDED' WHERE id=%s", (invoice,))
        _order(conn, person_id, buyer, "UNPAID", 8000, 0, COMPLETED)
        _, today = _order(conn, person_id, buyer, "IN-JAN", 9000, 0, NOW)
        _entry(conn, today, buyer, 9000)

        result = growth.report(conn, sales, NOW, {}, admin=False)
        [person] = result["people"]
        dates = {"from": "2026-07-01", "to": "2026-12-31", "previousFrom": "2026-01-01", "previousTo": "2026-06-30"}
        assert result == {"today": "2027-01-01", **dates, "people": [person]}
        amounts = {"normalMinor": 210000, "cateringMinor": 800000, "previousMinor": 4200,
                   "count": 4, "previousCount": 1, "targetMinor": None}
        assert person["totals"] == {**dates, **amounts}
        assert len(person["points"]) == 6
        assert person["points"][-1] == {**dates, **amounts, "from": "2026-12-01", "previousFrom": "2026-06-01"}
        assert all(point["count"] == 0 for point in person["points"][:-1])


def test_adjacent_periods_and_year_over_year_compare_distinct_myt_dates(db, team):
    _, sales, person_id, buyer = team
    with db.transaction() as conn:
        for ref, amount, days_ago in [("NOV", 3000, 32), ("YEAR", 1900, 365), ("DAY", 5200, 1)]:
            _, invoice = _order(conn, person_id, buyer, ref, amount, 0, COMPLETED - timedelta(days=days_ago))
            _entry(conn, invoice, buyer, amount)

        query = {"interval": "month", "comparison": "adjacent"}
        [person] = growth.report(conn, sales, NOW, query, admin=False)["people"]
        assert person["totals"] == person["points"][-1]
        assert person["totals"]["previousMinor"] == person["points"][-2]["normalMinor"] == 3000
        assert person["totals"]["normalMinor"] == 205200

        query = {"interval": "day", "comparison": "year"}
        [person] = growth.report(conn, sales, NOW, query, admin=False)["people"]
        assert person["points"][-1]["normalMinor"] == 200000
        assert person["points"][-1]["previousMinor"] == 1900
        assert person["points"][-2]["normalMinor"] == 5200
        assert person["totals"]["count"] == 4


def test_goals_follow_the_person_and_effective_month_for_partial_dates(db, team):
    merchant, sales, _, _ = team
    person_id = uuid4()
    tara = replace(sales, account_id=str(uuid4()))
    with db.transaction() as conn:
        insert_sales_account(conn, tara.account_id, "+60123456782")
        conn.execute("""
            INSERT INTO sales_person (id, account_id, display_name, code, created_at)
            VALUES (%s, %s, 'Tara', 'TARA', '2026-10-01 00:00Z')
        """, (person_id, tara.account_id))
        conn.execute("""
            INSERT INTO sales_target (person_id, effective_month, amount_minor, actor_id)
            SELECT id, '2026-10-01', CASE WHEN id=%s THEN 30000 ELSE 99000 END, %s FROM sales_person
        """, (person_id, merchant.account_id))
        conn.execute("""
            INSERT INTO sales_target (person_id, effective_month, amount_minor, actor_id)
            VALUES (%s, '2026-12-01', 31001, %s), (%s, '2027-01-01', 0, %s)
        """, (person_id, merchant.account_id, person_id, merchant.account_id))

        [person] = growth.report(conn, tara, NOW, {}, admin=False)["people"]
        assert person["targets"] == [
            {"month": "2026-10", "amountMinor": 30000},
            {"month": "2026-12", "amountMinor": 31001},
            {"month": "2027-01", "amountMinor": 0},
        ]
        assert person["totals"]["targetMinor"] == 91001
        assert [point["targetMinor"] for point in person["points"]] == [None, None, None, 30000, 30000, 31001]

        query = {"interval": "custom", "from": "2026-11-30", "to": "2026-12-31"}
        ava, _, person = growth.report(conn, merchant, NOW, query, admin=True)["people"]
        assert ava["totals"]["targetMinor"] == 102300
        assert person["totals"]["targetMinor"] == 32001
        assert sum(p["targetMinor"] for p in person["points"]) == 32001

        query = {"interval": "custom", "from": "2026-12-31", "to": "2027-01-01"}
        [person] = growth.report(conn, tara, NOW, query, admin=False)["people"]
        assert person["totals"]["targetMinor"] is None
        assert [p["targetMinor"] for p in person["points"]] == [1000, None]
        [mei] = growth.report(conn, sales, NOW, query, admin=False)["people"]
        assert [p["count"] for p in mei["points"]] == [3, 0]
