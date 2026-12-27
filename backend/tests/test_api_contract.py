import json
import re
from pathlib import Path

import pytest
from jsonschema import Draft202012Validator, FormatChecker

from conftest import API, ORIGIN

ROOT = Path(__file__).resolve().parents[2]
CONTRACT = json.loads((ROOT / "output/SD/contracts/sweetcommerce-v1.0.4.openapi.json").read_text())
PORT_OPERATIONS = {
    "startCustomerChallenge", "verifyCustomerChallenge", "startAdminSession", "startAdminChallenge",
    "getSession", "logoutSession", "listCatalog", "getCart", "setCartQuantity", "evaluateAvailability",
    "submitOrder", "getOwnOrder", "createProduct", "listMerchantProducts", "updateProduct", "getMerchantProduct",
    "configureCapacity", "reviewCheckout", "getCapacityCalendar", "getOwnCommandOutcome", "getCheckoutOutcome",
    "abandonOrResolveCheckout", "uploadProductPhoto", "getMerchantProductPhoto", "getListedProductPhoto",
    "previewCapacityImpact", "getOperatingPolicy", "updateOperatingPolicy", "getListedProduct",
    "listOwnOrders", "getMerchantOrder", "confirmDeliveryFee", "quoteDeliveryFee", "changeStandardOrder",
    "cancelOwnOrder", "rescheduleStandardOrder", "createDeliveryAdjustment",
    "submitChargeProof", "listPaymentProofs", "getPaymentProofContent", "getChargeForReview", "confirmReceipt",
    "rejectProof", "openSettlementCase", "resolveSettlementCase", "reserveRefund", "recordRefund",
    "reconcileRefundIntent", "listMerchantWork",
}


COMMERCIAL = json.loads((ROOT / "output/SD/contracts/sweetcommerce-v1.0.4.1.openapi.json").read_text())
CUSTOMER_AUTH = json.loads((ROOT / "output/SD/contracts/customer-auth-v1.openapi.json").read_text())
INVOICES = json.loads((ROOT / "output/SD/contracts/event-invoices-v1.openapi.json").read_text())
COMMISSIONS = json.loads((ROOT / "output/SD/contracts/commissions-v1.openapi.json").read_text())


def _paths(document):
    for path, methods in document["paths"].items():
        for method, operation in methods.items():
            if "operationId" in operation:
                yield method, path, operation


def _assert_json_contract(response, operation_id, document=CONTRACT):
    operation = next(op for _, _, op in _paths(document) if op["operationId"] == operation_id)
    data = operation["responses"][str(response.status_code)]
    if "$ref" in data:
        data = document["components"]["responses"][data["$ref"].rsplit("/", 1)[-1]]
    content_type = response.headers["content-type"].split(";", 1)[0]
    schema = data["content"][content_type]["schema"]
    validator = Draft202012Validator({"components": document["components"], **schema}, format_checker=FormatChecker())
    validator.validate(response.json())


@pytest.mark.parametrize(("method", "path", "operation"), [
    ("POST", "/admin/invoice-template/preview", "previewInvoiceTemplate"),
    ("POST", "/admin/events/00000000-0000-0000-0000-000000000000/invoices", "issueExistingEventInvoice"),
    ("GET", "/events/00000000-0000-0000-0000-000000000000/invoices", "downloadOwnEventInvoice"),
    ("GET", "/admin/events/00000000-0000-0000-0000-000000000000/invoices", "downloadMerchantEventInvoice"),
])
def test_framework_validation_uses_safe_invoice_problem_contract(client, method, path, operation):
    private_input = "private-value-must-not-be-echoed"
    suffix = "/pdf" if method == "GET" else ""
    response = client.request(method, API + path + "/" + private_input + suffix)
    assert response.status_code == 422
    assert response.headers["content-type"] == "application/problem+json"
    assert response.headers["cache-control"] == "no-store"
    assert response.headers["x-content-type-options"] == "nosniff"
    assert response.json() == {
        "code": "VALIDATION", "message": "Check the submitted information.",
        "requestId": response.headers["x-request-id"], "retryable": False,
    }
    assert private_input not in response.text
    _assert_json_contract(response, operation, INVOICES)


def test_invoice_error_responses_match_documented_contract(client, sign_in):
    path = API + "/admin/invoice-template"
    anonymous = client.get(path)
    assert anonymous.status_code == 401
    _assert_json_contract(anonymous, "getInvoiceTemplate", INVOICES)
    _, customer = sign_in()
    forbidden = client.get(path, headers=customer)
    assert forbidden.status_code == 403
    _assert_json_contract(forbidden, "getInvoiceTemplate", INVOICES)
    _, merchant = sign_in("ADMIN")
    initial = client.get(path, headers=merchant).json()
    body = {"template": initial["draft"]}
    stale_version = '"' + str(initial["version"] + 1) + '"'
    conflict = client.put(path + "/draft", headers=merchant | {"If-Match": stale_version}, json=body)
    assert conflict.status_code == 409
    _assert_json_contract(conflict, "saveInvoiceTemplateDraft", INVOICES)
    invalid = client.post(path + "/preview/booking", headers=merchant, json={"template": {}})
    assert invalid.status_code == 422
    _assert_json_contract(invalid, "previewInvoiceTemplate", INVOICES)
    missing = client.get(API + "/events/00000000-0000-0000-0000-000000000000/invoices/booking/pdf",
                         headers=customer)
    assert missing.status_code == 404
    _assert_json_contract(missing, "downloadOwnEventInvoice", INVOICES)


def test_python_provider_exposes_all_standard_operations(client):
    def without_names(path):
        return re.sub(r"\{[^}]+\}", "{}", path)

    reference = {
        (method, API + without_names(path))
        for method, path, operation in _paths(CONTRACT)
        if operation["operationId"] in PORT_OPERATIONS
    }
    assert len(reference) == len(PORT_OPERATIONS) == 49
    actual = {(method, without_names(path)) for method, path, _ in _paths(client.app.openapi())}
    assert reference <= actual


def test_python_provider_matches_commercial_and_extension_operation_paths(client):
    def normalize(document, prefix=""):
        return {(method, prefix + re.sub(r"\{[^}]+\}", "{}", path))
                for method, path, _ in _paths(document)}

    expected = normalize(COMMERCIAL, API)
    assert len(expected) == 61
    auth = normalize(CUSTOMER_AUTH, API)
    assert len(auth) == 13 and not expected & auth
    invoices = normalize(INVOICES, API)
    assert len(invoices) == 9 and not invoices & (expected | auth)
    commissions = normalize(COMMISSIONS, API)
    assert len(commissions) == 16 and not commissions & (expected | auth | invoices)
    assert normalize(client.app.openapi()) == expected | auth | invoices | commissions


@pytest.mark.parametrize(("path", "operation"), [
    ("/session", "getSession"),
    ("/cart", "getCart"),
    ("/catalog", "listCatalog"),
])
def test_authenticated_reads_match_approved_response_schema(client, sign_in, path, operation):
    _, headers = sign_in()
    response = client.get(API + path, headers=headers)
    assert response.status_code == 200
    assert response.headers["cache-control"] == "no-store"
    assert response.headers["x-content-type-options"] == "nosniff"
    _assert_json_contract(response, operation)


def test_http_error_and_session_cookie_metadata(client, sign_in):
    _, headers = sign_in()
    invalid = client.post(API + "/auth/otp/challenges", content="{",
                          headers={"Origin": ORIGIN, "Content-Type": "application/json"})
    assert invalid.status_code == 400
    assert invalid.json()["requestId"] == invalid.headers["x-request-id"]
    _assert_json_contract(invalid, "startCustomerChallenge")

    logged_out = client.post(API + "/session/logout", headers=headers)
    assert logged_out.status_code == 204 and not logged_out.content
    assert "Max-Age=0" in logged_out.headers["set-cookie"]
    rejected = client.get(API + "/session", headers=headers)
    assert rejected.status_code == 401
    _assert_json_contract(rejected, "getSession")
