"""Configuration and durable, encrypted uploads for the Vercel prototype."""

import base64
import hmac
import os
import re
from hashlib import sha256
from urllib.parse import parse_qs, urlsplit

import psycopg
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

from sweetcommerce.runtime import Settings

DATABASE = "sweetcommerce_vercel_staging"


def database_url(name: str, role: str) -> str:
    dsn = os.environ.get(name, "")
    url = urlsplit(dsn)
    if (
        os.environ.get("SWEETCOMMERCE_TEST_DEPLOYMENT") != "vercel"
        or url.scheme != "postgresql"
        or not (url.hostname or "").endswith(".neon.tech")
        or "-pooler." in (url.hostname or "")
        or url.username != role
        or url.path != f"/{DATABASE}"
        or parse_qs(url.query).get("sslmode") not in (["require"], ["verify-full"])
    ):
        raise ValueError("Configure the dedicated Neon staging database with TLS.")
    return dsn


def api_settings() -> Settings:
    dsn = database_url("DATABASE_URL", "sweetcommerce_api")
    origin = os.environ.get("SWEETCOMMERCE_ORIGIN", "")
    key = os.environ.get("SWEETCOMMERCE_IDENTITY_KEY", "")
    if not re.fullmatch(r"https://[a-z0-9-]+\.vercel\.app", origin):
        raise ValueError("Configure the HTTPS hostname of the Vercel test site.")
    if not re.fullmatch(r"[A-Za-z0-9_-]{43}", key):
        raise ValueError("Configure a dedicated 32-byte staging identity key.")
    return Settings(
        dsn=dsn, identity_key=base64.urlsafe_b64decode(key + "="), origin=origin,
        pool_size=4, customer_phone_verification=False,
        terms_version="vercel-test-v1",
        terms_text="Test site. Use dummy data only. No real payments, orders or fulfilment.",
        pickup_label="Test pickup point",
    )


class EncryptedObjects:
    """Keep small test files durable across function restarts."""

    def __init__(self, dsn: str, identity_key: bytes):
        self._dsn = dsn
        self._cipher = AESGCM(hmac.digest(identity_key, b"vercel-test-objects-v1", "sha256"))

    def put(self, key: str, data: bytes) -> None:
        aad = key.encode()
        nonce = os.urandom(12)
        payload = nonce + self._cipher.encrypt(nonce, data, aad)
        with psycopg.connect(self._dsn, connect_timeout=3) as conn:
            conn.execute(
                "INSERT INTO sweetcommerce.vercel_test_object (id, payload) VALUES (%s, %s)",
                (sha256(aad).digest(), payload),
            )

    def get(self, key: str) -> bytes | None:
        aad = key.encode()
        with psycopg.connect(self._dsn, connect_timeout=3) as conn:
            row = conn.execute(
                "SELECT payload FROM sweetcommerce.vercel_test_object WHERE id = %s",
                (sha256(aad).digest(),),
            ).fetchone()
        if row is None:
            return None
        payload = bytes(row[0])
        return self._cipher.decrypt(payload[:12], payload[12:], aad)

    def delete(self, key: str) -> None:
        with psycopg.connect(self._dsn, connect_timeout=3) as conn:
            conn.execute("DELETE FROM sweetcommerce.vercel_test_object WHERE id = %s", (sha256(key.encode()).digest(),))
