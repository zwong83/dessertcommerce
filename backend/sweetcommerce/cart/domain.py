from typing import NotRequired, TypedDict

from sweetcommerce.constants import CartLimits


class CartLine(TypedDict):
    variantId: str
    quantity: int
    product: str
    variant: str
    unitMinor: int
    available: bool
    imageRef: NotRequired[str | None]


class Cart(TypedDict):
    version: int
    lines: list[CartLine]
    referenceSubtotalMinor: int


def valid_quantity(value: object) -> bool:
    return type(value) in (int, float) and 0 <= value <= CartLimits.MAX_ITEM_QUANTITY and value == int(value)
