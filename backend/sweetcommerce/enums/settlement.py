"""Stable domain values shared by backend rules and adapters."""
from sweetcommerce.enums.base import DescribedStrEnum


class ChargeCategory(DescribedStrEnum):
    STANDARD = ("STANDARD", "Standard order payment")
    STANDARD_ADJUSTMENT = ("STANDARD_ADJUSTMENT", "Standard order adjustment")
    EVENT_DEPOSIT = ("EVENT_DEPOSIT", "Catering deposit")
    EVENT_BALANCE = ("EVENT_BALANCE", "Catering balance payment")
    EVENT_EXTRA = ("EVENT_EXTRA", "Additional catering charges")


class ChargeState(DescribedStrEnum):
    OPEN = ("OPEN", "Charge awaiting settlement")
    PROOF_REVIEW = ("PROOF_REVIEW", "Charge payment proof is under review")
    PAID = ("PAID", "Charge paid")
    DISPUTED = ("DISPUTED", "Charge requires payment reconciliation")
    EXPIRED = ("EXPIRED", "Charge payment window expired")
    CANCELLED = ("CANCELLED", "Charge cancelled")
    PARTIALLY_REFUNDED = ("PARTIALLY_REFUNDED", "Charge partially refunded")
    REFUNDED = ("REFUNDED", "Charge refunded")
