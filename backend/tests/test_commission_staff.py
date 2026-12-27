import re
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta
from hashlib import sha256
from threading import Barrier
from uuid import UUID, uuid4

import pytest

from conftest import insert_sales_account
from sweetcommerce.commissions import staff
from sweetcommerce.identity.domain import Session
from sweetcommerce.problems import AccessDenied, InvalidTransition, ResourceNotFound, ValidationProblem, VersionConflict

PERSON = {"displayName": " Mei Tan ", "code": "mei26", "month": "2030-01", "rateBps": 525}


@pytest.fixture
def conn(db):
    with db.transaction() as connection:
        yield connection


def account(conn, clock, role="CUSTOMER"):
    account_id = str(uuid4())
    phone = "+601" + str(uuid4().int % 10**8).zfill(8)
    if role == "SALESPERSON":
        insert_sales_account(conn, account_id, phone)
    else:
        conn.execute("INSERT INTO account (id, role, phone_e164) VALUES (%s, %s, %s)", (account_id, role, phone))
    return Session(account_id, role, "test", clock() + timedelta(days=4))


@pytest.fixture
def merchant(conn, clock):
    return account(conn, clock, "ADMIN")


def test_referral_codes_accept_trimmed_ascii_without_unicode_substitutions():
    assert staff.normalize_code(" mei26 ") == "MEI26"
    assert staff.normalize_code("a" * 20) == "A" * 20
    for value in (None, 1234, "", "ABC", "A" * 21, "A-12", "ß123", "ı234"):
        with pytest.raises(ValidationProblem):
            staff.normalize_code(value)


def test_staff_version_and_rate_require_bounded_integers():
    assert staff.parse_rate(0) == 0
    assert staff.parse_rate(10000) == 10000
    assert staff.parse_version(1) == 1
    for value in (None, True, 500.0, "500", -1, 2**64):
        with pytest.raises(ValidationProblem):
            staff.parse_rate(value)
        with pytest.raises(ValidationProblem):
            staff.parse_version(value)
    with pytest.raises(ValidationProblem):
        staff.parse_rate(10001)
    with pytest.raises(ValidationProblem):
        staff.parse_version(0)


def test_merchant_creates_unique_invitation_and_initial_rate(conn, clock, merchant):
    result = staff.create_person(conn, merchant, clock(), PERSON)
    assert result.keys() == {"id", "token"}
    assert re.fullmatch(r"[A-Za-z0-9_-]{43}", result["token"])
    row = conn.execute("SELECT * FROM sales_person WHERE id = %s", (result["id"],)).fetchone()
    assert (row["display_name"], row["code"], row["version"]) == ("Mei Tan", "MEI26", 1)
    assert row["active"] and row["account_id"] is None
    assert row["invite_hash"] == sha256(result["token"].encode()).digest()
    assert row["invite_expires_at"] == clock() + timedelta(hours=72)
    with pytest.raises(InvalidTransition):
        staff.create_person(conn, merchant, clock(), {**PERSON, "code": "MEI26"})
    assert conn.execute("SELECT person_id, rate_bps, effective_month, actor_id FROM commission_rate").fetchall() == [{
        "person_id": UUID(result["id"]), "rate_bps": 525, "effective_month": date(2030, 1, 1),
        "actor_id": UUID(merchant.account_id),
    }]
    audit = conn.execute("SELECT * FROM audit_event WHERE resource_id = %s", (result["id"],)).fetchall()
    assert len(audit) == 1 and audit[0]["actor_id"] == UUID(merchant.account_id)
    assert result["token"] not in str(audit)


def test_reject_invalid_or_unauthorized_invites_without_side_effects(conn, clock, merchant):
    with pytest.raises(AccessDenied):
        staff.create_person(conn, account(conn, clock), clock(), PERSON)
    for fields in ({"displayName": " "}, {"displayName": "A" * 81}, {"code": "bad"},
                   {"month": "2030-13"}, {"rateBps": True}):
        with pytest.raises(ValidationProblem):
            staff.create_person(conn, merchant, clock(), {**PERSON, **fields})
    assert conn.execute("SELECT id FROM sales_person").fetchall() == []


@pytest.fixture
def invitation(conn, clock, merchant):
    return staff.create_person(conn, merchant, clock(), PERSON)


def test_invite_binds_one_salesperson_once_and_excludes_customers(conn, clock, merchant, invitation):
    salesperson = account(conn, clock, "SALESPERSON")
    other = account(conn, clock, "SALESPERSON")
    body = {"token": invitation["token"]}
    for actor in (account(conn, clock), merchant):
        with pytest.raises(AccessDenied):
            staff.join(conn, actor, clock(), body)
    clock.advance(hours=72, seconds=-1)
    assert staff.join(conn, salesperson, clock(), body) == {"ok": True}
    for actor in (salesperson, other):
        with pytest.raises(ValidationProblem):
            staff.join(conn, actor, clock(), body)
    row = conn.execute("""
        SELECT s.*, a.role FROM sales_person s JOIN account a ON s.account_id = a.id WHERE s.id = %s
    """, (invitation["id"],)).fetchone()
    assert (row["account_id"], row["role"], row["version"]) == (UUID(salesperson.account_id), "SALESPERSON", 2)
    assert row["invite_hash"] is None and row["invite_expires_at"] is None
    audit = conn.execute("SELECT * FROM audit_event WHERE actor_id = %s", (salesperson.account_id,)).fetchall()
    assert len(audit) == 1 and audit[0]["resource_id"] == UUID(invitation["id"])
    assert body["token"] not in str(audit)
    second = staff.create_person(conn, merchant, clock(), {**PERSON, "code": "NEXT"})
    with pytest.raises(ValidationProblem):
        staff.join(conn, salesperson, clock(), {"token": second["token"]})
    assert staff.join(conn, other, clock(), {"token": second["token"]}) == {"ok": True}


def test_malformed_and_expired_links_do_not_claim_membership(conn, clock, invitation):
    salesperson = account(conn, clock, "SALESPERSON")
    for token in (None, [], "abc", "A" * 43):
        with pytest.raises(ValidationProblem):
            staff.join(conn, salesperson, clock(), {"token": token})
    clock.advance(hours=72)
    with pytest.raises(ValidationProblem):
        staff.join(conn, salesperson, clock(), {"token": invitation["token"]})
    assert conn.execute("SELECT account_id, version FROM sales_person").fetchone() == {"account_id": None, "version": 1}


def test_referrals_require_active_claimed_non_self_and_show_only_public_fields(conn, clock, invitation):
    customer, salesperson = account(conn, clock), account(conn, clock, "SALESPERSON")
    assert staff.resolve_referral(conn, customer, None) is None
    with pytest.raises(ValidationProblem):
        staff.resolve_referral(conn, customer, "MEI26")
    staff.join(conn, salesperson, clock(), {"token": invitation["token"]})
    assert staff.lookup(conn, customer, clock(), " mei26 ") == {"displayName": "Mei Tan", "code": "MEI26"}
    assert staff.resolve_referral(conn, customer, "MeI26") == UUID(invitation["id"])
    with pytest.raises(AccessDenied):
        staff.lookup(conn, salesperson, clock(), "MEI26")
    with pytest.raises(AccessDenied):
        staff.resolve_referral(conn, salesperson, "MEI26")
    for code in ("OTHER", ""):
        with pytest.raises(ValidationProblem):
            staff.lookup(conn, customer, clock(), code)
        with pytest.raises(ValidationProblem):
            staff.resolve_referral(conn, customer, code)
    conn.execute("UPDATE account SET status = 'DISABLED' WHERE id = %s", (salesperson.account_id,))
    with pytest.raises(ValidationProblem):
        staff.resolve_referral(conn, customer, "MEI26")


def test_migrated_customer_cannot_self_refer_after_reinvitation_with_different_phone(conn, clock, merchant):
    original = account(conn, clock)
    salesperson = account(conn, clock, "SALESPERSON")
    person = uuid4()
    conn.execute("""
        INSERT INTO sales_person (id, legacy_customer_id, display_name, code, version)
        VALUES (%s, %s, 'Mei', 'MEI26', 2)
    """, (person, original.account_id))
    invite = staff.invite(conn, merchant, clock(), str(person), {"version": 2})
    staff.join(conn, salesperson, clock(), {"token": invite["token"]})
    with pytest.raises(ValidationProblem):
        staff.lookup(conn, original, clock(), "MEI26")
    with pytest.raises(ValidationProblem):
        staff.resolve_referral(conn, original, "MEI26")
    assert staff.resolve_referral(conn, account(conn, clock), "MEI26") == person


def test_reissue_revokes_previous_link_and_cannot_reassign_joined_person(conn, clock, merchant, invitation):
    salesperson = account(conn, clock, "SALESPERSON")
    person_id = invitation["id"]
    with pytest.raises(AccessDenied):
        staff.invite(conn, salesperson, clock(), person_id, {"version": 1})
    with pytest.raises(ResourceNotFound):
        staff.invite(conn, merchant, clock(), str(uuid4()), {"version": 1})
    clock.advance(hours=1)
    fresh = staff.invite(conn, merchant, clock(), person_id, {"version": 1})
    assert fresh["id"] == person_id and fresh["token"] != invitation["token"]
    with pytest.raises(VersionConflict):
        staff.invite(conn, merchant, clock(), person_id, {"version": 1})
    with pytest.raises(ValidationProblem):
        staff.join(conn, salesperson, clock(), {"token": invitation["token"]})
    clock.advance(hours=71)
    assert staff.join(conn, salesperson, clock(), {"token": fresh["token"]}) == {"ok": True}
    with pytest.raises(InvalidTransition):
        staff.invite(conn, merchant, clock(), person_id, {"version": 3})
    events = conn.execute("SELECT * FROM audit_event WHERE actor_id = %s", (merchant.account_id,)).fetchall()
    assert len(events) == 2 and fresh["token"] not in str(events)


def test_suspending_unclaimed_person_revokes_token_and_reserves_code(conn, clock, merchant, invitation):
    person_id = invitation["id"]
    customer = account(conn, clock)
    disable = {"version": 1, "active": False}
    with pytest.raises(AccessDenied):
        staff.set_active(conn, customer, clock(), person_id, disable)
    with pytest.raises(ValidationProblem):
        staff.set_active(conn, merchant, clock(), person_id, {"version": 1, "active": 0})
    assert staff.set_active(conn, merchant, clock(), person_id, disable) == {"ok": True}
    with pytest.raises(VersionConflict):
        staff.set_active(conn, merchant, clock(), person_id, disable)
    with pytest.raises(InvalidTransition):
        staff.invite(conn, merchant, clock(), person_id, {"version": 2})
    with pytest.raises(InvalidTransition):
        staff.create_person(conn, merchant, clock(), PERSON)
    assert staff.set_active(conn, merchant, clock(), person_id, {"version": 2, "active": True}) == {"ok": True}
    salesperson = account(conn, clock, "SALESPERSON")
    with pytest.raises(ValidationProblem):
        staff.join(conn, salesperson, clock(), {"token": invitation["token"]})
    fresh = staff.invite(conn, merchant, clock(), person_id, {"version": 3})
    assert staff.join(conn, salesperson, clock(), {"token": fresh["token"]}) == {"ok": True}


def test_suspension_blocks_referrals_and_preserves_membership(conn, clock, merchant, invitation):
    person_id = invitation["id"]
    salesperson, customer = account(conn, clock, "SALESPERSON"), account(conn, clock)
    staff.join(conn, salesperson, clock(), {"token": invitation["token"]})
    staff.set_active(conn, merchant, clock(), person_id, {"version": 2, "active": False})
    with pytest.raises(ValidationProblem):
        staff.resolve_referral(conn, customer, "MEI26")
    with pytest.raises(ValidationProblem):
        staff.lookup(conn, customer, clock(), "MEI26")
    staff.set_active(conn, merchant, clock(), person_id, {"version": 3, "active": True})
    assert staff.resolve_referral(conn, customer, "MEI26") == UUID(person_id)
    assert conn.execute("SELECT account_id, version FROM sales_person").fetchone() == {
        "account_id": UUID(salesperson.account_id), "version": 4,
    }
    events = conn.execute("""
        SELECT safe_change FROM audit_event WHERE actor_id = %s AND safe_change ? 'active'
    """, (merchant.account_id,)).fetchall()
    assert sorted(row["safe_change"]["active"] for row in events) == [False, True]


def test_concurrent_claims_allow_one_salesperson_and_one_join_audit(db, clock):
    with db.transaction() as conn:
        merchant = account(conn, clock, "ADMIN")
        accounts = [account(conn, clock, "SALESPERSON") for _ in range(2)]
        invitation = staff.create_person(conn, merchant, clock(), PERSON)
    start = Barrier(2, timeout=10)

    def claim(salesperson):
        with db.transaction() as conn:
            start.wait()
            try:
                staff.join(conn, salesperson, clock(), {"token": invitation["token"]})
            except ValidationProblem:
                return None
            return UUID(salesperson.account_id)

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(claim, accounts))
    assert results.count(None) == 1
    winner = next(actor_id for actor_id in results if actor_id)
    with db.connection() as conn:
        assert conn.execute("SELECT account_id FROM sales_person").fetchall() == [{"account_id": winner}]
        assert conn.execute("SELECT actor_id FROM audit_event WHERE action = 'PERSON_JOINED'").fetchall() == [
            {"actor_id": winner},
        ]
