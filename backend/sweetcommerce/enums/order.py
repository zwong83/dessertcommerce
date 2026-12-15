"""Stable domain values; original domain imports remain compatible."""
from sweetcommerce.enums.base import DescribedStrEnum


class PaymentMethod(DescribedStrEnum):
    DUITNOW = ("DUITNOW", "DuitNow bank transfer")
    CASH = ("CASH", "Cash payment")


class OrderStatus(DescribedStrEnum):
    AWAITING_FEE = ("AWAITING_FEE", "Waiting for a delivery fee offer")
    AWAITING_CASH = ("AWAITING_CASH", "Waiting for merchant acceptance of a cash order")
    PENDING_PROOF = ("PENDING_PROOF", "Waiting for payment proof")
    PAYMENT_REVIEW = ("PAYMENT_REVIEW", "Payment proof is under review")
    EXCEPTION = ("EXCEPTION", "Order requires merchant review")
    ACCEPTED = ("ACCEPTED", "Order accepted by the merchant")
    PREPARING = ("PREPARING", "Order is being prepared")
    READY = ("READY", "Order is ready for handoff")
    HANDED_OFF = ("HANDED_OFF", "Order handed over")
    COMPLETED = ("COMPLETED", "Order completed")
    EXPIRED = ("EXPIRED", "Order payment window expired")
    CANCELLED = ("CANCELLED", "Order cancelled")
    REJECTED = ("REJECTED", "Order rejected by the merchant")
    NO_SHOW = ("NO_SHOW", "Customer did not collect the order")
