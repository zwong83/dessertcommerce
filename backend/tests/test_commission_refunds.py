"""COM-10 / R8 / U6. Preserve the refunded components through retries and payout."""
from types import SimpleNamespace
from uuid import uuid4

import pytest

from conftest import API
from sweetcommerce.db import one
from sweetcommerce.problems import Problem
from sweetcommerce.refunds.application import RefundService
from sweetcommerce.refunds.domain import check_allocation
from test_event_settlement import _seed as seed_event
from test_refunds import _command, _post, _reserve, refund_data  # noqa: F401


def mixed_order(db, seed, *receipts):
    order, charge, receipt_ids = seed(*receipts)
    with db.transaction() as conn:
        conn.execute("""
            UPDATE standard_order SET fulfilment = 'MERCHANT_LALAMOVE', subtotal_minor = 800,
                   fee_minor = 200 WHERE id = %s
        """, (order,))
    return charge, receipt_ids


@pytest.mark.parametrize("delivery", [0, 75, 200])
def test_reserve_allocates_delivery_once(client, db, refund_data, delivery):
    _, admin, seed = refund_data
    charge, (receipt,) = mixed_order(db, seed, 1000)
    path = API + f"/admin/charges/{charge}/refund-intents"
    headers = {**admin, "Idempotency-Key": str(uuid4())}
    body = {**_reserve(receipt, 200), "deliveryMinor": delivery}
    reserved = client.post(path, headers=headers, json=body)
    assert reserved.status_code == 200, reserved.text
    assert client.post(path, headers=headers, json=body).json() == reserved.json()
    for changed in (_reserve(receipt, 200), {**body, "deliveryMinor": 0 if delivery else 1}):
        assert client.post(path, headers=headers, json=changed).json()["code"] == "IDEMPOTENCY_CONFLICT"
    with db.connection() as conn:
        assert one(conn, "SELECT delivery_minor FROM refund_intent WHERE id = %s",
                   (reserved.json()["refundIntentId"],))["delivery_minor"] == delivery
        change = one(conn, "SELECT safe_change FROM audit_event WHERE action = 'RESERVE_REFUND'")
        assert change["safe_change"]["deliveryMinor"] == delivery


def test_invalid_delivery_does_not_reserve_funds(client, db, refund_data):
    _, admin, seed = refund_data
    _, charge, (receipt,) = seed(1000)
    path = API + f"/admin/charges/{charge}/refund-intents"
    headers = {**admin, "Idempotency-Key": str(uuid4())}
    body = _reserve(receipt, 200)
    for invalid in (-1, 201, 0.5, "0", False, None):
        response = client.post(path, headers=headers, json={**body, "deliveryMinor": invalid})
        assert response.status_code == 422, invalid
    assert client.post(path, headers=headers, json=body).status_code == 200
    with db.connection() as conn:
        assert one(conn, "SELECT delivery_minor FROM refund_intent")["delivery_minor"] is None


def test_enforce_remaining_delivery_and_product_across_receipts(db, refund_data):
    admin, _, seed = refund_data
    charge, (first, second) = mixed_order(db, seed, 200, 800)
    service = RefundService(db)
    intent = service.reserve_refund(admin, charge, {**_reserve(first, 200), "deliveryMinor": 150}, _command())
    service.record_refund(admin, charge, _post(intent["refundIntentId"], 200, 2, "paid"), _command())
    for delivery in (49, 51):
        with pytest.raises(Problem, match="delivery"):
            service.reserve_refund(admin, charge, {**_reserve(second, 800, 3), "deliveryMinor": delivery}, _command())
    service.reserve_refund(admin, charge, {**_reserve(second, 800, 3), "deliveryMinor": 50}, _command())


def test_catering_reservations_share_delivery_across_deposit_and_balance(db, clock):
    event, quote, deposit, actor_id, _, _ = seed_event(db, clock())
    admin = SimpleNamespace(account_id=actor_id, role="ADMIN")
    balance, first, second = uuid4(), uuid4(), uuid4()
    with db.transaction() as conn:
        conn.execute("""UPDATE event_quote SET quote_snapshot = '{"deliveryFeeMinor":100}' WHERE id = %s""", (quote,))
        conn.execute("""
            INSERT INTO charge (id,event_id,quote_id,category,state,expected_minor,created_at)
            VALUES (%s,%s,%s,'EVENT_BALANCE','PAID',500,now())
        """, (balance, event, quote))
        for charge, receipt in ((deposit, first), (balance, second)):
            conn.execute("""
                INSERT INTO money_entry (id,charge_id,kind,rail,external_reference,amount_minor,occurred_at,actor_id)
                VALUES (%s,%s,'RECEIPT','DUITNOW',%s,500,now(),%s)
            """, (receipt, charge, str(receipt), admin.account_id))
    service = RefundService(db)
    intent = service.reserve_refund(admin, deposit, {**_reserve(first, 90), "deliveryMinor": 90}, _command())
    request = {**_reserve(second, 11), "deliveryMinor": 11}
    with pytest.raises(Problem, match="delivery"):
        service.reserve_refund(admin, balance, request, _command())
    service.reconcile_refund_intent(admin, intent["refundIntentId"], {
        "expectedChargeVersion": 2, "outcome": "CONFIRMED_NOT_PAID", "reason": "Never sent",
    }, _command())
    service.reserve_refund(admin, balance, request, _command())


@pytest.mark.parametrize(("category", "fee"), [("STANDARD_ADJUSTMENT", 100), ("EVENT_EXTRA", 30)])
def test_additional_charges_use_their_own_delivery_components(category, fee):
    charge = {"category": category, "expected_minor": 100, "bill_snapshot": {"lines": [
        {"kind": "DELIVERY", "amountMinor": 30}, {"kind": "PRODUCT", "amountMinor": 70},
    ]}}
    totals = {"paid": 110, "delivery": 0, "non_delivery": 0}
    # Returning the extra 10 sen must not require a larger delivery refund.
    check_allocation({}, charge, None, totals, 110, fee)
    with pytest.raises(Problem, match="delivery"):
        check_allocation({}, charge, None, totals, 110, fee + 1)
