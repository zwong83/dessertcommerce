"""Stable domain values; original domain imports remain compatible."""
from sweetcommerce.enums.base import DescribedStrEnum


class ProductStatus(DescribedStrEnum):
    DRAFT = ("DRAFT", "Draft product awaiting publication")
    LISTED = ("LISTED", "Product published in the catalogue")
    UNLISTED = ("UNLISTED", "Product hidden from the storefront")
    SUSPENDED = ("SUSPENDED", "Product sales temporarily suspended")
    SOLD_OUT = ("SOLD_OUT", "Product sold out")
    ARCHIVED = ("ARCHIVED", "Product archived")
