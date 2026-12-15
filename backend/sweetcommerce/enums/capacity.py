"""Stable domain values; original domain imports remain compatible."""
from sweetcommerce.enums.base import DescribedStrEnum


class FulfilmentMode(DescribedStrEnum):
    PICKUP = ("PICKUP", "Customer pickup")
    MERCHANT_LALAMOVE = ("MERCHANT_LALAMOVE", "Lalamove delivery arranged by the merchant")
    CUSTOMER_LALAMOVE = ("CUSTOMER_LALAMOVE", "Lalamove delivery arranged by the customer")
