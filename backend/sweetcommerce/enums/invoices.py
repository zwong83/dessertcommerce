"""Stable domain values shared by backend rules and adapters."""
from sweetcommerce.enums.base import DescribedStrEnum


class InvoiceKind(DescribedStrEnum):
    BOOKING = ("booking", "Catering booking invoice")
    EXTRAS = ("extras", "Additional catering charges invoice")
