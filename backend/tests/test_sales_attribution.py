"""COM-02/07 and R5/6 — bind a referral once, preserving the quoted price."""

from uuid import uuid4

import psycopg
import pytest

from conftest import API
from sweetcommerce.db import one
from sweetcommerce.events.domain import extra_lines, intake, quote_details
from sweetcommerce.order.input import parse_checkout_review, parse_submit_order
from test_checkout import _command, _expect, _submit_body, checkout_fixture
from test_events import context, event_fixture, quote_body, reject, request, submit_quote


def test_delivery_is_part_of_the_quote_and_distinguishes_zero_from_unknown(event_fixture):
    service, customer, admin, _ = event_fixture
    quote = quote_body(total=800_000)
    assert "deliveryFeeMinor" not in quote_details(quote)["snapshot"]
    event = submit_quote(service, customer, admin, body=quote | {"deliveryFeeMinor": 40_000})
    assert event["quote"]["deliveryFeeMinor"] == 40_000
    offered = service.get_own_event(customer, event["id"])["quote"]
    assert offered["deliveryFeeMinor"] == 40_000
    assert offered["totalMinor"] == offered["depositMinor"] + offered["balanceMinor"] == 800_000
    replacement = service.issue_event_quote(
        admin, event["id"], quote | {"deliveryFeeMinor": 0}, event["version"], context(),
    )
    assert replacement["quote"]["deliveryFeeMinor"] == 0


@pytest.mark.parametrize("invalid", [-1, 102, 0.5, True, None, "50"])
def test_invalid_delivery_components_are_rejected(invalid):
    reject("VALIDATION", lambda: quote_details(quote_body(total=101) | {"deliveryFeeMinor": invalid}))


def test_extra_line_classification_keeps_amounts_and_defaults_to_other():
    lines = [
        {"item": "Cake", "reason": "Extra serving", "amountMinor": 500, "kind": "PRODUCT"},
        {"item": "Delivery", "reason": "Second courier", "amountMinor": 900, "kind": "DELIVERY"},
        {"item": "Stand", "reason": "Damage", "amountMinor": 800},
    ]
    classified, total = extra_lines(lines)
    assert total == 2200
    assert classified == [lines[0], lines[1], lines[2] | {"kind": "OTHER"}]
    reject("VALIDATION", lambda: extra_lines([lines[0] | {"kind": "UNKNOWN"}]))


def test_referral_is_canonical_for_review_submission_and_replay():
    checkout = {
        "items": [{"variantId": str(uuid4()), "quantity": 1}], "requestedHandoffAt": "2030-01-01T12:30:00+08:00",
        "fulfilment": "PICKUP", "cartVersion": 2, "contactName": "Test Customer", "phone": "+60100000001",
    }
    review = {"reviewId": str(uuid4()), "termsVersion": "v1"}
    code = {"referralCode": " mei26 "}
    parsed = parse_checkout_review(checkout | code)
    assert parsed == parse_checkout_review(checkout) | {"referralCode": "MEI26"}
    assert parse_submit_order(_submit_body(checkout | code, review))[0] == parsed
    assert intake(request() | code) == intake(request()) | {"referralCode": "MEI26"}
    for invalid in ({"referralCode": None}, {"referralCode": ""}, {"salesPersonId": str(uuid4())}):
        reject("VALIDATION", lambda: parse_checkout_review(checkout | invalid))
        reject("VALIDATION", lambda: parse_submit_order(_submit_body(checkout | invalid, review)))
        reject("VALIDATION", lambda: intake(request() | invalid))


@pytest.fixture
def salesperson(db):
    account, person = uuid4(), uuid4()
    with db.transaction() as conn:
        conn.execute("INSERT INTO account (id, role, phone_e164) VALUES (%s, 'CUSTOMER', '+60122223333')", (account,))
        conn.execute("""
            INSERT INTO sales_person (id, account_id, display_name, code) VALUES (%s, %s, 'Mei', 'MEI26')
        """, (person, account))
    return person


def suspend(db, person):
    with db.transaction() as conn:
        conn.execute("UPDATE sales_person SET active = false WHERE id = %s", (person,))


def test_http_checkout_and_catering_credit_the_same_code_without_returning_private_ids(
    db, client, checkout_fixture, salesperson,
):
    _, headers, checkout, _, _ = checkout_fixture()

    def post(path, body, status):
        response = client.post(API + path, json=body, headers=headers | {"Idempotency-Key": str(uuid4())})
        assert response.status_code == status, response.text
        assert str(salesperson) not in response.text and "referralCode" not in response.text
        return response.json()

    selected = checkout | {"referralCode": "MEI26"}
    review = post("/checkout/review", selected, 200)
    order = post("/orders", _submit_body(selected, review), 201)
    event = post("/events", request() | {"referralCode": "mei26"}, 201)
    with db.connection() as conn:
        assert one(conn, "SELECT sales_person_id FROM standard_order WHERE id = %s", (order["id"],)) == {
            "sales_person_id": salesperson,
        }
        assert one(conn, "SELECT sales_person_id FROM event_application WHERE id = %s", (event["id"],)) == {
            "sales_person_id": salesperson,
        }


def test_review_binds_one_salesperson_and_replay_survives_suspension(db, checkout_fixture, salesperson):
    customer, _, checkout, service, _ = checkout_fixture()
    selected = checkout | {"referralCode": "mei26"}
    review = service.review_checkout(customer, selected)
    assert review["totalMinor"] == 900
    _expect("REVIEW_STALE", service.submit_order, customer, _submit_body(checkout, review), _command())
    body = _submit_body(selected, review, referralCode="MEI26")
    command = _command()
    order = service.submit_order(customer, body, command)
    assert order["charge"]["expectedMinor"] == review["totalMinor"]
    assert "MEI26" not in str([review, order]) and str(salesperson) not in str([review, order])
    suspend(db, salesperson)
    assert service.submit_order(customer, body, command)["id"] == order["id"]
    assert service.submit_order(customer, body, _command())["id"] == order["id"]
    _expect("IDEMPOTENCY_CONFLICT", service.submit_order, customer, _submit_body(checkout, review), command)
    with db.connection() as conn:
        assert conn.execute("SELECT sales_person_id FROM standard_order").fetchall() == [{"sales_person_id": salesperson}]


def test_suspension_after_review_requires_a_fresh_review_without_referral(db, checkout_fixture, salesperson):
    customer, _, checkout, service, _ = checkout_fixture()
    selected = checkout | {"referralCode": "MEI26"}
    review = service.review_checkout(customer, selected)
    suspend(db, salesperson)
    _expect("VALIDATION", service.submit_order, customer, _submit_body(selected, review), _command())
    _expect("VALIDATION", service.review_checkout, customer, selected)
    with db.connection() as conn:
        assert one(conn, "SELECT count(*) FROM standard_order")["count"] == 0
        assert one(conn, "SELECT allocated_units FROM capacity_day")["allocated_units"] == 0
    direct = service.review_checkout(customer, checkout)
    order = service.submit_order(customer, _submit_body(checkout, direct), _command())
    assert order["charge"]["expectedMinor"] == review["totalMinor"]
    with db.connection() as conn:
        assert one(conn, "SELECT sales_person_id FROM standard_order")["sales_person_id"] is None


def test_event_replay_and_quote_revision_preserve_credit_without_exposing_referral(db, dsns, event_fixture, salesperson):
    service, customer, admin, _ = event_fixture
    selected = request() | {"referralCode": "MEI26"}
    command = context()
    event = service.submit_event_request(customer, selected, command)
    assert event["request"] == intake(request())
    suspend(db, salesperson)
    _expect("VALIDATION", service.submit_event_request, customer, selected, context())
    for delivery in (25, 0):
        event = service.issue_event_quote(
            admin, event["id"], quote_body() | {"deliveryFeeMinor": delivery}, event["version"], context(),
        )
    assert "MEI26" not in str(event) and str(salesperson) not in str(event)
    with psycopg.connect(dsns["migration"]) as conn:
        conn.execute("DELETE FROM sweetcommerce.command_receipt WHERE idem_key = %s", (command.idempotency_key,))
    _expect("IDEMPOTENCY_CONFLICT", service.submit_event_request, customer, request(), command)
    replay = service.submit_event_request(customer, selected, command)
    assert replay["id"] == event["id"]
    assert replay["quote"]["deliveryFeeMinor"] == 0
    with db.connection() as conn:
        assert conn.execute("SELECT sales_person_id FROM event_application").fetchall() == [{"sales_person_id": salesperson}]
