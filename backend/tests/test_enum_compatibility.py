"""Protect persisted values and import boundaries during enum refactoring."""
import json
import pickle
import pkgutil
import subprocess
import sys
from enum import StrEnum
from http import HTTPStatus
from importlib import import_module
from pathlib import Path

import pytest
from fastapi.encoders import jsonable_encoder
from psycopg.types.json import Jsonb

import sweetcommerce.enums
from sweetcommerce.enums.base import DescribedStrEnum
from sweetcommerce.enums.catalogue import ProductStatus
from sweetcommerce.enums.identity import Role
from sweetcommerce.enums.invoices import InvoiceKind
from sweetcommerce.enums.notices import DeliveryOutcome
from sweetcommerce.enums.problems import ProblemCode
from sweetcommerce.enums.settlement import ChargeCategory
from sweetcommerce.enums.work import WorkKind


def _enum_contracts():
    fixture = Path(__file__).parent / "fixtures" / "enum_codes.json"
    contracts = json.loads(fixture.read_text(encoding="utf-8"))
    result = []
    for qualified_name, codes in contracts.items():
        module_name, class_name = qualified_name.rsplit(".", 1)
        result.append((getattr(import_module(module_name), class_name), codes))
    return result


def test_described_enums_preserve_all_existing_codes_and_string_behavior():
    contracts = _enum_contracts()
    discovered = set()
    modules = [import_module("sweetcommerce.diagnostics.levels")]
    modules.extend(import_module(item.name) for item in pkgutil.iter_modules(
        sweetcommerce.enums.__path__, "sweetcommerce.enums.",
    ))
    for module in modules:
        discovered.update(value for value in vars(module).values() if isinstance(value, type)
                          and issubclass(value, StrEnum) and value.__module__ == module.__name__
                          and value is not DescribedStrEnum)
    assert discovered == {enum_type for enum_type, _ in contracts}
    for enum_type, codes in contracts:
        assert issubclass(enum_type, StrEnum)
        assert enum_type.__members__.keys() == codes.keys()
        for name, code in codes.items():
            member = enum_type[name]
            assert member.code == member.value == str(member) == code
            assert member == code and hash(member) == hash(code)
            assert enum_type(code) is member
            assert pickle.loads(pickle.dumps(member)) is member
            assert isinstance(member.description, str) and member.description.strip()
            assert json.loads(json.dumps({"status": member})) == {"status": code}
            assert jsonable_encoder(member) == code


def test_all_described_enum_values_round_trip_through_postgresql(db):
    members = []
    expected = []
    for enum_type, codes in _enum_contracts():
        members.extend(enum_type[name] for name in codes)
        expected.extend(codes.values())
    with db.connection() as conn:
        row = conn.execute(
            "SELECT %s::text[] AS codes, %s::jsonb AS payload",
            (members, Jsonb(members)),
        ).fetchone()
    assert row == {"codes": expected, "payload": expected}


def test_code_and_description_are_read_only_metadata():
    from sweetcommerce.enums.order import OrderStatus

    status = OrderStatus.COMPLETED
    assert status.description == "Order completed"
    with pytest.raises(AttributeError):
        status.code = "CHANGED"
    with pytest.raises(AttributeError):
        status.description = "Changed description"
    with pytest.raises(ValueError):
        OrderStatus(status.description)
    with pytest.raises(TypeError):
        class InvalidStatus(DescribedStrEnum):
            INVALID = (123, "A code must be a string")


def test_enum_values_cross_json_and_postgresql_boundaries_unchanged(db):
    payload = {
        "role": Role.CUSTOMER,
        "productStatus": ProductStatus.LISTED,
        "invoiceKind": InvoiceKind.BOOKING,
        "deliveryOutcome": DeliveryOutcome.DELIVERED,
        "errorCode": ProblemCode.VALIDATION,
        "httpStatus": HTTPStatus.BAD_REQUEST,
        "category": ChargeCategory.EVENT_DEPOSIT,
        "workKind": WorkKind.STANDARD_PROOF_EXPIRY,
    }
    expected = {
        "role": "CUSTOMER", "productStatus": "LISTED", "invoiceKind": "booking",
        "deliveryOutcome": "DELIVERED", "errorCode": "VALIDATION", "httpStatus": 400,
        "category": "EVENT_DEPOSIT", "workKind": "STANDARD_PROOF_EXPIRY",
    }
    assert json.loads(json.dumps(payload)) == expected
    with db.connection() as conn:
        row = conn.execute(
            "SELECT %s::text AS role, %s::text[] AS categories, %s::jsonb AS payload",
            (Role.CUSTOMER, [ChargeCategory.STANDARD, ChargeCategory.EVENT_DEPOSIT], Jsonb(payload)),
        ).fetchone()
    assert row == {"role": "CUSTOMER", "categories": ["STANDARD", "EVENT_DEPOSIT"], "payload": expected}


def test_existing_domain_imports_keep_the_same_enum_types():
    from importlib import import_module

    exports = {
        "identity": ("Role", "Purpose", "PasswordAction"),
        "catalogue": ("ProductStatus",), "capacity": ("FulfilmentMode",),
        "order": ("OrderStatus", "PaymentMethod"), "events": ("EventStatus",),
        "settlement": ("ChargeState",),
    }
    for feature, names in exports.items():
        old = import_module(f"sweetcommerce.{feature}.domain")
        shared = import_module(f"sweetcommerce.enums.{feature}")
        for name in names:
            assert getattr(old, name) is getattr(shared, name)


def test_importing_shared_enums_does_not_load_services_or_database():
    code = """
import importlib
import pkgutil
import sys
import sweetcommerce.enums
for item in pkgutil.iter_modules(sweetcommerce.enums.__path__):
    importlib.import_module('sweetcommerce.enums.' + item.name)
assert 'sweetcommerce.db' not in sys.modules
assert 'sweetcommerce.api' not in sys.modules
assert not any(name.startswith('sweetcommerce.') and name.endswith('.application') for name in sys.modules)
"""
    subprocess.run([sys.executable, "-B", "-c", code], check=True, capture_output=True, text=True)
