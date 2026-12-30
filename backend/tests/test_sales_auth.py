"""Private salesperson setup, role isolation and session lifecycle."""

from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
from uuid import UUID

import pytest

from conftest import API, ORIGIN, session_headers
from test_api_contract import COMMISSIONS, _assert_json_contract

SALES = API + "/auth/sales"
PEOPLE = API + "/admin/commissions/people"
ORIGIN_HEADER = {"Origin": ORIGIN}
PHONE = "+60166662222"
LOGIN = {"username": "Mei.Sales", "password": "TestSales1!"}
REGISTRATION = {"name": "Mei", "email": "mei@example.test", **LOGIN}


def invite(client, merchant, code="MEI26"):
    result = client.post(PEOPLE, headers=merchant, json={
        "displayName": "Mei Tan", "code": code, "rateBps": 525, "month": "2030-01",
    })
    assert result.status_code == 200, result.text
    return result.json()


@pytest.fixture
def invitation(client, sign_in):
    _, merchant = sign_in("ADMIN")
    return merchant, invite(client, merchant)


def setup(client, invitation, phone=PHONE, registration=REGISTRATION):
    return client.post(SALES + "/setup", headers=ORIGIN_HEADER, json={
        "token": invitation["token"], "phone": phone, "registration": registration,
    })


def login(client, **changes):
    return client.post(SALES + "/login", headers=ORIGIN_HEADER, json=LOGIN | changes)


def test_salesperson_session_is_distinct_from_customer_and_merchant(client, db, sign_in, otp_messages):
    assert client.get(SALES + "/account").status_code == 401
    profile = API + "/auth/staff/profile"
    assert client.get(profile).status_code == 401
    _, merchant = sign_in("ADMIN")
    _, customer = sign_in()
    assert client.get(profile, headers=customer).status_code == 403
    assert client.get(profile, headers=merchant).json() == {"displayName": None}
    for headers in (merchant, customer):
        assert client.get(SALES + "/account", headers=headers).status_code == 403
        assert client.post(SALES + "/account/password", headers=headers, json={}).status_code == 403
    invitation = invite(client, merchant)
    otp_messages.clear()
    client.cookies.clear()
    created = setup(client, invitation)
    assert created.status_code == 201, created.text
    assert created.json()["role"] == "SALESPERSON"
    assert "HttpOnly" in created.headers["set-cookie"] and "Secure" in created.headers["set-cookie"]
    _assert_json_contract(created, "registerSalespersonWithSetupLink", COMMISSIONS)
    sales = session_headers(created)
    assert client.get(profile, headers=sales).json() == {"displayName": REGISTRATION["name"]}
    session = client.get(API + "/session", headers=sales)
    _assert_json_contract(session, "getSession")
    assert session.json() == created.json()
    profile = client.get(SALES + "/account", headers=sales)
    _assert_json_contract(profile, "getSalespersonAccount", COMMISSIONS)
    assert profile.json() == {
        "displayName": "Mei", "username": "mei.sales", "phone": PHONE, "email": REGISTRATION["email"],
    }
    for path in ("/cart", "/orders", "/events", "/auth/customer/account", "/admin/commissions"):
        assert client.get(API + path, headers=sales).status_code == 403
    for path in ("/auth/customer/password", "/admin/auth/password"):
        assert client.post(API + path, headers=ORIGIN_HEADER, json=LOGIN).status_code == 401
    assert not otp_messages
    with db.connection() as conn:
        account_id = UUID(created.json()["accountId"])
        row = conn.execute("SELECT * FROM salesperson_profile WHERE account_id=%s", (account_id,)).fetchone()
        assert row["password_hash"].startswith("$argon2id$") and LOGIN["password"] not in row["password_hash"]
        assert conn.execute("SELECT * FROM customer_profile WHERE account_id=%s", (account_id,)).fetchone() is None
        audit = conn.execute("SELECT * FROM audit_event WHERE actor_id=%s", (account_id,)).fetchall()
        assert invitation["token"] not in str(audit) and LOGIN["password"] not in str(audit)
    assert client.post(API + "/session/logout", headers=sales).status_code == 204
    assert client.get(SALES + "/account", headers=sales).status_code == 401
    authenticated = login(client, username="MEI.SALES")
    assert authenticated.status_code == 200 and authenticated.json()["accountId"] == created.json()["accountId"]
    _assert_json_contract(authenticated, "signInSalespersonWithPassword", COMMISSIONS)


def test_only_valid_private_invitations_create_credentials(client, db, invitation, clock):
    _, link = invitation
    assert client.post(SALES + "/login", json=LOGIN).status_code == 400
    body = {"registration": REGISTRATION, "phone": PHONE}
    assert client.post(SALES + "/setup", json=body | {"token": link["token"]}).status_code == 400
    assert client.post(SALES + "/setup", headers=ORIGIN_HEADER, json=body).status_code == 422
    assert setup(client, link, registration=REGISTRATION | {"role": "ADMIN"}).status_code == 422
    assert setup(client, link, registration=REGISTRATION | {"password": "weak"}).status_code == 422
    assert setup(client, {"token": "x" * 43}).status_code == 422
    clock.advance(hours=72)
    assert setup(client, link).status_code == 422
    with db.connection() as conn:
        assert conn.execute("SELECT id FROM account WHERE role='SALESPERSON'").fetchall() == []


def test_invitation_claim_is_atomic_under_concurrent_setup(client, db, invitation):
    _, link = invitation
    start = Barrier(2, timeout=10)

    def claim(index):
        start.wait()
        return setup(client, link, f"+6010000000{index}", REGISTRATION | {"username": f"sales.{index}"})

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(claim, (1, 2)))
    assert sorted(result.status_code for result in results) == [201, 422]
    winner = next(UUID(result.json()["accountId"]) for result in results if result.status_code == 201)
    with db.connection() as conn:
        assert conn.execute("SELECT id FROM account WHERE role='SALESPERSON'").fetchall() == [{"id": winner}]
        assert conn.execute("SELECT account_id, invite_hash FROM sales_person").fetchone() == {
            "account_id": winner, "invite_hash": None,
        }


def test_duplicate_sales_credentials_can_be_corrected_without_losing_invite(client, invitation):
    merchant, link = invitation
    assert setup(client, link).status_code == 201
    second = invite(client, merchant, "AVA26")
    corrected = {"name": "Ava", "username": "ava.sales", "password": "Another2!"}
    assert setup(client, second, registration=corrected).status_code == 409
    assert setup(client, second, phone="+60188882222").status_code == 409
    created = setup(client, second, "+60188882222", corrected)
    assert created.status_code == 201
    sales = session_headers(created)
    assert client.get(SALES + "/account", headers=sales).json()["email"] is None
    report = client.get(API + "/commissions", headers=sales)
    assert [person["id"] for person in report.json()["people"]] == [second["id"]]


def test_sales_password_change_requires_csrf_and_current_password_and_revokes_other_sessions(client, invitation):
    _, link = invitation
    old = session_headers(setup(client, link))
    current = session_headers(login(client))
    path = SALES + "/account/password"
    body = {"currentPassword": LOGIN["password"], "newPassword": "Changed2!"}
    assert client.post(path, headers=current | {"X-CSRF-Token": ""}, json=body).status_code == 403
    wrong = client.post(path, headers=current, json=body | {"currentPassword": "incorrect"})
    assert wrong.status_code == 422 and wrong.json()["code"] == "CURRENT_PASSWORD_INCORRECT"
    assert client.post(path, headers=current, json=body).status_code == 204
    assert client.get(SALES + "/account", headers=old).status_code == 401
    assert client.get(SALES + "/account", headers=current).status_code == 200
    assert login(client).status_code == 401
    assert login(client, password=body["newPassword"]).status_code == 200


def test_sales_suspension_invalidates_sessions_even_after_reactivation(client, invitation):
    merchant, link = invitation
    sales = session_headers(setup(client, link))
    path = PEOPLE + "/" + link["id"] + "/active"
    assert client.post(path, headers=merchant, json={"active": False, "version": 2}).status_code == 200
    denied = login(client)
    unknown = login(client, username="unregistered")
    assert denied.status_code == unknown.status_code == 401
    assert denied.json()["message"] == unknown.json()["message"]
    assert client.post(path, headers=merchant, json={"active": True, "version": 3}).status_code == 200
    expired = client.get(API + "/session", headers=sales)
    assert expired.status_code == 401 and "Max-Age=0" in expired.headers["set-cookie"]
    assert login(client).status_code == 200


def test_separate_accounts_sharing_a_phone_cannot_self_refer(client, sign_in, invitation):
    _, link = invitation
    sales = setup(client, link).json()
    verified, verified_headers = sign_in(phone=PHONE)
    customer = client.post(API + "/auth/customer/registration", headers=ORIGIN_HEADER, json={
        "phone": PHONE, "registration": REGISTRATION | {"password": "Customer2!"},
    })
    assert customer.status_code == 201
    assert len({sales["accountId"], verified["accountId"], customer.json()["accountId"]}) == 3
    for headers in (verified_headers, session_headers(customer)):
        assert client.get(API + "/commissions/referral?code=MEI26", headers=headers).status_code == 422
    assert client.post(API + "/auth/customer/password", headers=ORIGIN_HEADER, json=LOGIN).status_code == 401
    assert login(client, password="Customer2!").status_code == 401
