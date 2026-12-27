"""Sales memberships, private setup links and public referral codes."""

import re
import secrets
from datetime import timedelta
from hashlib import sha256
from uuid import UUID, uuid4

from ..constants import IntegerLimits
from ..enums.identity import Role
from ..problems import AccessDenied, InvalidTransition, ResourceNotFound, VersionConflict, validation
from ..values import field_string, field_uuid
from .common import audit, month_start

INVITE_LIFETIME = timedelta(hours=72)


def _require_role(actor, role):
    if actor.role != role:
        raise AccessDenied("This account cannot perform this action.")


def normalize_code(value) -> str:
    if not isinstance(value, str) or not re.fullmatch(r"[A-Za-z0-9]{4,20}", value.strip()):
        raise validation("Use 4 to 20 letters or digits for the referral code.")
    return value.strip().upper()


def parse_rate(value) -> int:
    if type(value) is not int or not 0 <= value <= 10000:
        raise validation("Choose a commission rate between 0% and 100%.")
    return value


def parse_version(value) -> int:
    if type(value) is not int or not 1 <= value <= IntegerLimits.MAX_SAFE_INTEGER:
        raise validation("Check the salesperson version.")
    return value


def _new_invitation(now):
    token = secrets.token_urlsafe(32)
    return token, sha256(token.encode()).digest(), now + INVITE_LIFETIME


def create_person(conn, actor, now, body):
    _require_role(actor, Role.ADMIN)
    name = field_string(body.get("displayName"), "the public name", max_length=80).strip()
    code = normalize_code(body.get("code"))
    month = month_start(body.get("month"))
    rate = parse_rate(body.get("rateBps"))
    person_id = uuid4()
    token, digest, expires_at = _new_invitation(now)
    created = conn.execute("""
        INSERT INTO sales_person (id, display_name, code, invite_hash, invite_expires_at, created_at)
        VALUES (%s, %s, %s, %s, %s, %s)
        ON CONFLICT (code) DO NOTHING
    """, (person_id, name, code, digest, expires_at, now))
    if not created.rowcount:
        raise InvalidTransition("That referral code is already in use. Choose a different code.")
    conn.execute("""
        INSERT INTO commission_rate (person_id, effective_month, rate_bps, actor_id, created_at)
        VALUES (%s, %s, %s, %s, %s)
    """, (person_id, month, rate, actor.account_id, now))
    audit(conn, actor, now, person_id, "PERSON_CREATED", {"month": body["month"], "rateBps": rate})
    return {"id": str(person_id), "token": token}


def join(conn, actor, now, body):
    """Bind the new credentials inside the invitation setup transaction."""
    _require_role(actor, Role.SALESPERSON)
    token = body.get("token")
    if not isinstance(token, str) or not re.fullmatch(r"[a-zA-Z0-9_-]{43}", token):
        raise validation("Check the private setup link.")
    person = conn.execute("""
        UPDATE sales_person
           SET account_id = %s, invite_hash = NULL, invite_expires_at = NULL, version = version + 1
         WHERE active AND account_id IS NULL AND invite_hash = %s AND invite_expires_at > %s
           AND NOT EXISTS (SELECT 1 FROM sales_person WHERE account_id = %s)
        RETURNING id
    """, (actor.account_id, sha256(token.encode()).digest(), now, actor.account_id)).fetchone()
    if not person:
        raise validation("This setup link is unavailable for this account. Contact the merchant.")
    audit(conn, actor, now, person["id"], "PERSON_JOINED", {})
    return {"ok": True}


def _lock_person(conn, actor, person_id, version):
    _require_role(actor, Role.ADMIN)
    expected = parse_version(version)
    person = conn.execute("""
        SELECT active, account_id, version FROM sales_person WHERE id = %s FOR UPDATE
    """, (field_uuid(person_id, "the salesperson"),)).fetchone()
    if not person:
        raise ResourceNotFound("Salesperson not found.")
    if person["version"] != expected:
        raise VersionConflict("This salesperson has changed. Refresh before continuing.")
    return person


def invite(conn, actor, now, person_id, body):
    person = _lock_person(conn, actor, person_id, body.get("version"))
    if not person["active"] or person["account_id"]:
        raise InvalidTransition("Only active salespeople who have not joined can receive a setup link.")
    token, digest, expires_at = _new_invitation(now)
    conn.execute("""
        UPDATE sales_person SET invite_hash = %s, invite_expires_at = %s, version = version + 1
         WHERE id = %s
    """, (digest, expires_at, person_id))
    audit(conn, actor, now, person_id, "INVITE_REISSUED", {})
    return {"id": person_id, "token": token}


def set_active(conn, actor, now, person_id, body):
    person = _lock_person(conn, actor, person_id, body.get("version"))
    active = body.get("active")
    if type(active) is not bool:
        raise validation("Choose whether this salesperson is active.")
    if person["active"] != active:
        conn.execute("""
            UPDATE sales_person
               SET active = %s, invite_hash = NULL, invite_expires_at = NULL, version = version + 1
             WHERE id = %s
        """, (active, person_id))
        if not active and person["account_id"]:
            conn.execute("""
                UPDATE session SET revoked_at = %s WHERE account_id = %s AND revoked_at IS NULL
            """, (now, person["account_id"]))
        audit(conn, actor, now, person_id, "PERSON_ACTIVE_CHANGED", {"active": active})
    return {"ok": True}


def _referral(conn, actor, code, *, lock):
    _require_role(actor, Role.CUSTOMER)
    # Submission holds a shared row lock so suspension cannot race attribution.
    query = """
        SELECT p.id, p.display_name, p.code
          FROM sales_person p JOIN account a ON p.account_id = a.id
          JOIN account buyer ON buyer.id = %s AND buyer.role = 'CUSTOMER'
          LEFT JOIN customer_profile profile ON profile.account_id = buyer.id
         WHERE p.code = %s AND p.active AND a.role = 'SALESPERSON' AND a.status = 'ACTIVE'
           AND p.legacy_customer_id IS DISTINCT FROM buyer.id
           AND a.phone_e164 IS DISTINCT FROM buyer.phone_e164
           AND a.phone_e164 IS DISTINCT FROM profile.contact_phone
    """
    if lock:
        query += " FOR SHARE OF p"
    person = conn.execute(query, (actor.account_id, normalize_code(code))).fetchone()
    if not person:
        raise validation("This referral code is unavailable. Try another or continue without a referral.")
    return person


def lookup(conn, actor, now, code):
    person = _referral(conn, actor, code, lock=False)
    return {"code": person["code"], "displayName": person["display_name"]}


def resolve_referral(conn, actor, code) -> UUID | None:
    if code is None:
        return None
    return _referral(conn, actor, code, lock=True)["id"]
