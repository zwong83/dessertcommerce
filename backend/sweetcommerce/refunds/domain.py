import re
from datetime import UTC, datetime
from http import HTTPStatus

from sweetcommerce.constants import IntegerLimits
from sweetcommerce.enums.problems import ProblemCode
from sweetcommerce.enums.refunds import RefundReconciliation, RefundStatus
from sweetcommerce.enums.settlement import ChargeCategory
from ..problems import InvalidTransition, Problem, VersionConflict, validation
from ..settlement.domain import ACTIVE_CHARGE, ACTIVE_ORDER
from ..values import field_string

ACTIVE_INTENTS = (RefundStatus.RESERVED, RefundStatus.UNCERTAIN)
RESERVE_FIELDS = ("receiptId", "amountMinor", "deliveryMinor", "expectedVersion", "reason")
POST_FIELDS = ("refundIntentId", "amountMinor", "expectedVersion", "externalReference", "refundedAt", "reason")
RECONCILE_FIELDS = ("outcome", "expectedChargeVersion", "reason")
_MAX_INTEGER = IntegerLimits.MAX_SAFE_INTEGER
_TEXT = re.compile(r"\A[^\x00\ud800-\udfff]+\Z")
_INSTANT = re.compile(
    r"[0-9]{4}-[0-9]{2}-[0-9]{2}T(?:[01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9]"
    r"(?:\.[0-9]{1,6}0*)?(?:Z|[+-](?:[01][0-9]|2[0-3]):[0-5][0-9])",
    re.IGNORECASE | re.ASCII,
)


def positive_integer(value, label, maximum=_MAX_INTEGER) -> int:
    if type(value) not in (int, float) or not 1 <= value <= maximum or value % 1:
        raise validation(f"Check {label}.")
    return int(value)


def delivery_portion(body, amount: int) -> int | None:
    if "deliveryMinor" not in body:
        return None
    value = body["deliveryMinor"]
    if type(value) not in (int, float) or not 0 <= value <= amount or value % 1:
        raise validation("Enter a delivery portion between zero and the refund amount.")
    return int(value)


def check_allocation(parent, charge, quote, totals, amount, delivery):
    expected = charge["expected_minor"]
    if quote:
        expected, fee = quote["total_minor"], quote["delivery"]
    elif charge["category"] == ChargeCategory.STANDARD_ADJUSTMENT:
        fee = expected
    elif charge["category"] == ChargeCategory.EVENT_EXTRA:
        lines = (charge["bill_snapshot"] or {}).get("lines", [])
        fee = sum(line["amountMinor"] for line in lines if line.get("kind") == "DELIVERY")
    else:
        fee = parent["fee_minor"]
    if fee is None:
        return  # Legacy unclassified bills remain subject to commission review.
    # Overpayments can be returned without assigning them to delivery.
    available_non_delivery = max(expected, totals["paid"]) - fee - totals["non_delivery"]
    if delivery > fee - totals["delivery"] or amount - delivery > available_non_delivery:
        raise validation("Check the delivery portion against the remaining amounts on this bill.")


def reason(value) -> str:
    return field_string(value, "the refund reason", _TEXT, 500)


def movement_reference(value) -> str:
    return field_string(value, "the payout reference", _TEXT, 140).strip()


def payout_time(value) -> datetime:
    if isinstance(value, str) and len(value) <= 80 and _INSTANT.fullmatch(value):
        try:
            return datetime.fromisoformat(value.upper()).astimezone(UTC)
        except (ValueError, OverflowError):
            pass
    raise validation("Use the actual payout time with an explicit timezone.")


def check_version(charge, expected: int) -> None:
    if charge["version"] != expected:
        raise VersionConflict("Review the current charge before trying again.")


def refund_limit() -> Problem:
    return Problem(ProblemCode.REFUND_LIMIT_EXCEEDED, HTTPStatus.CONFLICT, "The refund exceeds the available amount for this receipt.")


def charge_state_after_payout(parent, charge, money) -> str:
    if charge["state"] in ACTIVE_CHARGE:
        # A partial payout can coexist with an open proof or expiry workflow.
        if charge["category"] == ChargeCategory.STANDARD:
            if parent["status"] in ACTIVE_ORDER:
                return charge["state"]
        elif not charge.get("event_id") or parent["status"] not in ("COMPLETED", "EXPIRED", "CANCELLED", "DECLINED"):
            return charge["state"]
    return "REFUNDED" if money["paid"] == money["refunded"] else "PARTIALLY_REFUNDED"


def next_intent_state(intent, outcome: str) -> str:
    if outcome == RefundReconciliation.PAYOUT_UNCERTAIN and intent["status"] == RefundStatus.RESERVED:
        return RefundStatus.UNCERTAIN
    if outcome == RefundReconciliation.CONFIRMED_NOT_PAID and intent["status"] in ACTIVE_INTENTS:
        return RefundStatus.VOIDED
    raise InvalidTransition("This refund intent cannot be reconciled in its current state.")
