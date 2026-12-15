"""Stable domain values shared by backend rules and adapters."""
from sweetcommerce.enums.base import DescribedStrEnum


class RefundStatus(DescribedStrEnum):
    RESERVED = ("RESERVED", "Funds reserved for a refund")
    UNCERTAIN = ("UNCERTAIN", "Refund payout requires reconciliation")
    VOIDED = ("VOIDED", "Refund reservation voided")
    POSTED = ("POSTED", "Refund payout recorded")


class RefundReconciliation(DescribedStrEnum):
    PAYOUT_UNCERTAIN = ("PAYOUT_UNCERTAIN", "Refund payout has not been confirmed")
    CONFIRMED_NOT_PAID = ("CONFIRMED_NOT_PAID", "Refund payout confirmed not paid")
