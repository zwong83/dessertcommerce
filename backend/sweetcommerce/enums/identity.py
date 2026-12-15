"""Stable domain values; original domain imports remain compatible."""
from sweetcommerce.enums.base import DescribedStrEnum


class Role(DescribedStrEnum):
    CUSTOMER = ("CUSTOMER", "Customer account")
    ADMIN = ("ADMIN", "Merchant administrator account")


class Purpose(DescribedStrEnum):
    SIGN_IN = ("SIGN_IN", "Sign-in verification")
    RECOVERY = ("RECOVERY", "Account recovery verification")
    CUSTOMER_LOGIN = ("CUSTOMER_LOGIN", "Customer login verification")
    CUSTOMER_SIGNUP = ("CUSTOMER_SIGNUP", "Customer registration verification")
    MERCHANT_SETUP = ("MERCHANT_SETUP", "Merchant account setup verification")


class PasswordAction(DescribedStrEnum):
    SIGN_IN = ("PASSWORD_SIGN_IN", "Customer password sign-in")
    SIGN_UP = ("PASSWORD_SIGN_UP", "Customer password registration")
    CHANGE = ("PASSWORD_CHANGE", "Account password change")
    MERCHANT_SIGN_IN = ("MERCHANT_PASSWORD_SIGN_IN", "Merchant password sign-in")
