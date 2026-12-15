"""Explicit, repeatable conversion of draft catalogue options into products.

Run with the backend environment loaded:
    python -m sweetcommerce.catalogue.convert_legacy          # inspect candidates
    python -m sweetcommerce.catalogue.convert_legacy --apply  # convert drafts

Previously published products require a separate capacity/cart migration review.
"""

import argparse
from hashlib import sha256
from uuid import uuid4
from http import HTTPStatus

from sweetcommerce.enums.catalogue import ProductStatus
from sweetcommerce.enums.problems import ProblemCode
from sweetcommerce.clock import utc_now
from sweetcommerce.db import Database, one, rows
from sweetcommerce.problems import Problem
from sweetcommerce.runtime import Settings
from . import infrastructure as store
from .application import storage_unavailable
from .domain import CatalogueCommand, identify_command


def _candidates(conn):
    return rows(conn, """
        SELECT p.id, p.name, p.status FROM product p
        WHERE p.status <> 'ARCHIVED' AND (
            (SELECT count(*) FROM variant v WHERE v.product_id=p.id AND v.available) > 1
            OR (NOT EXISTS (SELECT 1 FROM variant v WHERE v.product_id=p.id AND v.available)
                AND (SELECT count(*) FROM variant v WHERE v.product_id=p.id) > 1)
        ) ORDER BY p.id
    """)


def _copy_gallery(conn, objects, source, target_id, timestamp):
    attached = []
    for media_id in source["imageRefs"]:
        photo = store.merchant_photo(conn, source["id"], media_id)
        if photo is None:
            raise storage_unavailable()
        try:
            data = objects.get(photo["object_key"])
            if data is None or len(data) != photo["byte_count"] or sha256(data).digest() != photo["content_digest"]:
                raise storage_unavailable()
            copied_id = str(uuid4())
            key = f"catalogue/{target_id}/{copied_id}"
            objects.put(key, data)
        except Exception as exc:
            raise storage_unavailable() from exc
        store.stage_photo(conn, target_id, copied_id, key, photo["content_digest"], photo["byte_count"], photo["media_type"], timestamp)
        attached.append(copied_id)
    store.save_gallery(conn, target_id, attached, timestamp)


def _offering_name(source, variant):
    label = variant["name"]
    if variant["flavour"].casefold() not in {"standard", label.casefold(), source["name"].casefold()}:
        label = f"{label} {variant['flavour']}"
    return f"{source['name']} — {label}"[:120]


def _convert_source(conn, objects, product_id, actor_id, timestamp):
    state = store.product_state(conn, product_id, lock=True)
    if state["status"] != ProductStatus.DRAFT:
        return
    source = store.read_product(conn, product_id, False)
    offerings = [variant for variant in source["variants"] if variant["available"]] or source["variants"]
    if len(offerings) < 2:
        return
    for variant in offerings:
        new_id = str(uuid4())
        name = _offering_name(source, variant)
        store.insert_draft(conn, new_id, name, source["category"])
        store.save_variants(conn, new_id, [{
            "name": name, "flavour": "Standard", "available": variant["available"],
            "unitMinor": variant["unitMinor"], "prepMinutes": variant["prepMinutes"],
        }])
        store.update_product(conn, new_id, name, source["category"], ProductStatus.DRAFT, source["description"], source["cateringMinQuantity"], source["cateringEnabled"])
        _copy_gallery(conn, objects, source, new_id, timestamp)
        conn.execute("INSERT INTO catalogue_conversion (source_variant_id,product_id,converted_at) VALUES (%s,%s,%s)",
                     (variant["id"], new_id, timestamp))
    # Original product, variant ownership and photos remain intact for historical references.
    store.update_product(conn, product_id, source["name"], source["category"], ProductStatus.ARCHIVED, source["description"], source["cateringMinQuantity"], source["cateringEnabled"])
    identity = identify_command(actor_id, "convertLegacyProduct", CatalogueCommand(str(uuid4()), "catalogue-conversion"), {"productId": product_id})
    store.audit(conn, identity, product_id, {"previousStatus": ProductStatus.DRAFT, "status": ProductStatus.ARCHIVED, "productCount": len(offerings)}, timestamp)


def convert_legacy_products(db, objects):
    """Convert drafts atomically; durable mappings make repeated calls harmless."""
    with db.transaction() as conn:
        conn.execute("SELECT pg_advisory_xact_lock(hashtextextended('catalogue-legacy-conversion', 0))")
        actor = one(conn, "SELECT id FROM account WHERE role='ADMIN' AND status='ACTIVE'")
        if actor is None:
            raise Problem(ProblemCode.FORBIDDEN, HTTPStatus.FORBIDDEN, "An active merchant account is required for catalogue conversion.")
        timestamp = utc_now()
        for candidate in _candidates(conn):
            if candidate["status"] == ProductStatus.DRAFT:
                _convert_source(conn, objects, str(candidate["id"]), str(actor["id"]), timestamp)
        return rows(conn, 'SELECT source_variant_id::text AS "sourceVariantId", product_id::text AS "productId" FROM catalogue_conversion ORDER BY source_variant_id')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--apply", action="store_true", help="Convert eligible drafts; the default only lists candidates.")
    mode.add_argument("--dry-run", action="store_true", help="List candidates without changing data (the default).")
    args = parser.parse_args()
    settings = Settings.from_environment()
    database = Database(settings.dsn)
    database.open()
    try:
        with database.connection() as conn:
            candidates = _candidates(conn)
        for candidate in candidates:
            action = "eligible draft" if candidate["status"] == ProductStatus.DRAFT else "requires capacity/cart review"
            print(f"{candidate['id']}: {candidate['name']} ({action})")
        if args.apply:
            converted = convert_legacy_products(database, settings.private_objects())
            print(f"Conversion ready: {len(converted)} independent products in the durable mapping.")
        else:
            print("No data changed. Add --apply to convert eligible drafts.")
    finally:
        database.close()


if __name__ == "__main__":
    main()
