"""Shared numeric boundaries; values match existing API and database contracts."""
from typing import Final


class MoneyLimits:
    MAX_MINOR: Final = 999_999_999


class IntegerLimits:
    MAX_SAFE_INTEGER: Final = 2**53 - 1


class PaginationLimits:
    DEFAULT: Final = 25
    MAXIMUM: Final = 100


class CartLimits:
    MAX_ITEM_QUANTITY: Final = 999
