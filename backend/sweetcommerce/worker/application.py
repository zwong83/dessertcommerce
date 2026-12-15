from time import perf_counter

from opentelemetry.context import Context
from opentelemetry.trace import SpanKind, Status, StatusCode

from sweetcommerce.enums.work import WorkKind, WorkState
from ..capacity.order import release_capacity
from ..db import Database
from sweetcommerce.log import LogUtil, LogLevel
from . import infrastructure as store
from .domain import Claim, active_deadline, expected_deadline, review_window_start


def claim_expiry(db: Database) -> Claim | None:
    with db.transaction() as conn:
        return store.claim_work(conn)


def apply_expiry(db: Database, claim: Claim) -> str:
    with db.transaction() as conn:
        work = store.lock_work(conn, claim)
        if work is None:
            return "stale-lease"

        if work["kind"] in (WorkKind.EVENT_QUOTE_EXPIRY, WorkKind.EVENT_BALANCE_DUE):
            from ..eventsettlement.worker import apply_event_work
            return apply_event_work(conn, claim, work)

        expected = expected_deadline(work)
        if expected is None:
            store.settle_work(conn, claim, WorkState.DEAD, "INVALID_EXPIRY_PAYLOAD")
            return "invalid"

        order, charge = store.lock_order_and_charge(conn, work["resource_id"])
        deadline = active_deadline(work, order, charge, expected)
        if deadline is None:
            store.settle_work(conn, claim, WorkState.SUCCEEDED)
            return "obsolete"

        if not store.deadline_reached(conn, deadline):
            store.defer_work(conn, claim, deadline)
            return "deferred"
        if store.timely_review_exists(conn, charge["id"], deadline, review_window_start(work, charge)):
            store.settle_work(conn, claim, WorkState.SUCCEEDED)
            return "preserved"

        released = release_capacity(conn, order["id"], order["date"])
        store.record_expiry(conn, claim, order, charge, released)
        store.settle_work(conn, claim, WorkState.SUCCEEDED)
        return "expired"


def poll_expiry(db: Database) -> str | None:
    claim = claim_expiry(db)
    if claim is None:
        return None
    started = perf_counter()
    with LogUtil.span("worker.expiry", feature="worker", kind=SpanKind.CONSUMER, context=Context(),
              work_id=claim.id, attempt_id=claim.token, attempt_no=claim.attempt_count, completion=True) as active:
        result = apply_expiry(db, claim)
        if result == "invalid":
            active.set_status(Status(StatusCode.ERROR))
        LogUtil.log("worker.expiry.completed", "Expiry work processed.",
             level=LogLevel.ERROR if result == "invalid" else LogLevel.WARNING if result == "stale-lease" else LogLevel.INFO,
             duration_ms=round((perf_counter() - started) * 1000, 2),
             reason_code=result.upper().replace("-", "_"))
        return result
