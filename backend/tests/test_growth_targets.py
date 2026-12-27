from concurrent.futures import ThreadPoolExecutor
from datetime import date
from threading import Barrier
from uuid import UUID, uuid4

import pytest
from psycopg.errors import CheckViolation, UniqueViolation

from sweetcommerce.commissions import staff
from sweetcommerce.commissions.targets import save_target
from sweetcommerce.problems import AccessDenied, ResourceNotFound, ValidationProblem, VersionConflict

from test_commission_staff import PERSON, account

TARGET = {"month": "2030-01", "amountMinor": 99_999_999_999, "version": 1}


@pytest.fixture
def team(db, clock):
    with db.transaction() as conn:
        admin = account(conn, clock, "ADMIN")
        person_id = staff.create_person(conn, admin, clock(), PERSON)["id"]
    return admin, person_id


def test_database_enforces_one_bounded_target_per_person_and_month(db, team):
    admin, person_id = team
    with db.transaction() as conn:
        def insert(day, amount):
            conn.execute("""
                INSERT INTO sales_target (person_id, effective_month, amount_minor, actor_id)
                VALUES (%s, %s, %s, %s)
            """, (person_id, day, amount, admin.account_id))

        insert("2030-01-01", 99_999_999_999)
        insert("2030-02-01", 0)
        with pytest.raises(UniqueViolation), conn.transaction():
            insert("2030-01-01", 1)
        for day, amount in [("2030-03-02", 100), ("2030-03-01", -1), ("2030-03-01", 100_000_000_000)]:
            with pytest.raises(CheckViolation), conn.transaction():
                insert(day, amount)


def test_saving_replacing_and_clearing_goals_preserves_history_and_audit(db, clock, team):
    admin, person_id = team
    with db.transaction() as conn:
        assert save_target(conn, admin, clock(), person_id, TARGET) == {"ok": True}
        clock.advance(hours=1)
        replacement = {**TARGET, "amountMinor": 123_456, "version": 2}
        replaced_at = clock()
        save_target(conn, admin, clock(), person_id, replacement)
        clear = {"month": "2030-03", "amountMinor": 0, "version": 3}
        clock.advance(hours=1)
        save_target(conn, admin, clock(), person_id, clear)

    with db.connection() as conn:
        rows = conn.execute("""
            SELECT effective_month, amount_minor, actor_id, created_at FROM sales_target
            WHERE person_id = %s ORDER BY effective_month
        """, (person_id,)).fetchall()
        assert [(row["effective_month"], row["amount_minor"]) for row in rows] == [
            (date(2030, 1, 1), 123_456), (date(2030, 3, 1), 0),
        ]
        assert [row["created_at"] for row in rows] == [replaced_at, clock()]
        assert all(row["actor_id"] == UUID(admin.account_id) for row in rows)
        assert conn.execute("SELECT version FROM sales_person").fetchone()["version"] == 4
        changes = conn.execute("""
            SELECT safe_change FROM audit_event WHERE action = 'TARGET_SAVED'
            AND resource_id = %s AND actor_id = %s ORDER BY occurred_at
        """, (person_id, admin.account_id)).fetchall()
        assert [row["safe_change"] for row in changes] == [
            {"month": body["month"], "amountMinor": body["amountMinor"]} for body in (TARGET, replacement, clear)
        ]


def test_target_write_rejects_unauthorized_invalid_and_stale_requests_without_changes(db, clock, team):
    admin, person_id = team
    with db.transaction() as conn:
        with pytest.raises(AccessDenied):
            save_target(conn, account(conn, clock), clock(), person_id, TARGET)
        with pytest.raises(ResourceNotFound):
            save_target(conn, admin, clock(), str(uuid4()), TARGET)
        with pytest.raises(VersionConflict):
            save_target(conn, admin, clock(), person_id, {**TARGET, "version": 2})
        invalid = [{"amountMinor": value} for value in (True, "12", 1.0, None, -1, 100_000_000_000)]
        for fields in [*invalid, {"month": "2030-13"}, {"version": True}, {"version": 0}]:
            with pytest.raises(ValidationProblem):
                save_target(conn, admin, clock(), person_id, {**TARGET, **fields})
        assert conn.execute("SELECT version FROM sales_person").fetchone()["version"] == 1
        assert not conn.execute("SELECT 1 FROM sales_target").fetchone()
        assert not conn.execute("SELECT 1 FROM audit_event WHERE action = 'TARGET_SAVED'").fetchone()


def test_concurrent_target_edits_commit_one_change_and_matching_audit(db, clock, team):
    admin, person_id = team
    start = Barrier(2, timeout=10)

    def edit(amount):
        with db.transaction() as conn:
            start.wait()
            try:
                save_target(conn, admin, clock(), person_id, {**TARGET, "amountMinor": amount})
            except VersionConflict:
                return None
            return amount

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(edit, (123, 456)))
    assert results.count(None) == 1
    winner = next(amount for amount in results if amount is not None)
    with db.connection() as conn:
        assert conn.execute("SELECT version FROM sales_person").fetchone()["version"] == 2
        assert conn.execute("SELECT amount_minor FROM sales_target").fetchall() == [{"amount_minor": winner}]
        changes = conn.execute("SELECT safe_change FROM audit_event WHERE action = 'TARGET_SAVED'").fetchall()
        assert changes == [{"safe_change": {"month": TARGET["month"], "amountMinor": winner}}]
