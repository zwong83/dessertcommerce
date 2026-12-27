import pytest
from fastapi.testclient import TestClient

from sweetcommerce.api import create_app
from sweetcommerce.problems import DependencyUnavailable
from sweetcommerce.runtime import Settings

ORIGIN = "https://dessert.lan-example.ts.net:8443"


@pytest.fixture
def phone_environment(monkeypatch):
    for name in ("NODE_ENV", "SWEETCOMMERCE_ENV"):
        monkeypatch.setenv(name, "development")
    monkeypatch.setenv("DATABASE_URL", "postgresql://127.0.0.1/sweetcommerce_test")
    monkeypatch.setenv("SWEETCOMMERCE_IDENTITY_KEY", "A" * 43)
    monkeypatch.setenv("SWEETCOMMERCE_ORIGIN", ORIGIN)
    monkeypatch.setenv("SWEETCOMMERCE_PRIVATE_PHONE", "true")
    monkeypatch.setenv("SWEETCOMMERCE_OTP_MODE", "synthetic")
    monkeypatch.setenv("SWEETCOMMERCE_SYNTHETIC_OTP", "123456")
    for provider in ("OTP", "OBJECT"):
        for setting in ("URL", "BEARER"):
            monkeypatch.delenv(f"SWEETCOMMERCE_{provider}_GATEWAY_{setting}", raising=False)
    monkeypatch.setenv("SWEETCOMMERCE_CUSTOMER_PHONE_VERIFICATION", "false")


@pytest.mark.parametrize(("name", "value"), [
    ("SWEETCOMMERCE_PRIVATE_PHONE", "false"),
    ("SWEETCOMMERCE_ENV", "production"),
    ("NODE_ENV", "production"),
    ("DATABASE_URL", "postgresql://remote.example.test/shop"),
    ("SWEETCOMMERCE_ORIGIN", "https://shop.example.test"),
    ("SWEETCOMMERCE_ORIGIN", ORIGIN + "/path"),
    ("SWEETCOMMERCE_ORIGIN", ORIGIN.replace("https:", "http:")),
    ("SWEETCOMMERCE_CUSTOMER_PHONE_VERIFICATION", "true"),
])
def test_phone_mode_rejects_invalid_configuration(phone_environment, monkeypatch, name, value):
    monkeypatch.setenv(name, value)
    with pytest.raises(DependencyUnavailable):
        Settings.from_environment()


def test_private_phone_sign_in_requires_exact_origin(phone_environment, db):
    settings = Settings.from_environment()
    assert settings.local_storage and settings.synthetic_otp is None
    with TestClient(create_app(settings, database=db), base_url=ORIGIN) as client:
        registration = {"name": "Test Customer", "email": "test@example.test",
                        "username": "test.phone", "password": "Abcdef1!"}
        signup = {"registration": registration, "phone": "+60100001118"}
        path = "/api/v1/auth/customer/"
        response = client.post(path + "registration", json=signup, headers={"Origin": ORIGIN})
        assert response.status_code == 201
        assert "Secure" in response.headers["set-cookie"]
        client.cookies.clear()
        login = {key: registration[key] for key in ("username", "password")}
        wrong = client.post(path + "password", json=login, headers={"Origin": "https://other.lan-example.ts.net:8443"})
        assert wrong.json()["code"] == "ORIGIN_DENIED"
        assert client.post(path + "password", json=login, headers={"Origin": ORIGIN}).status_code == 200
        assert client.get("/api/v1/session").status_code == 200
