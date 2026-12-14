"""Stage diagnostic events until their owning database transaction commits."""
from contextlib import contextmanager
from contextvars import ContextVar

from .events import emit, enabled

_pending = ContextVar("diagnostic_transaction_events", default=None)


def after_commit(event, message, *, persisted=None, **fields):
    pending = _pending.get()
    # Unmanaged transactions cannot prove commit. Do not emit a misleading event.
    if enabled() and pending is not None and len(pending) < 256:
        pending.append((event, message, persisted, fields))


@contextmanager
def transaction_events():
    events = []
    token = _pending.set(events)
    try:
        yield
    except BaseException:
        raise
    else:
        for event, message, persisted, fields in events:
            try:
                # A nested savepoint may have rolled back while the outer transaction committed.
                if persisted is None or persisted():
                    emit(event, message, **fields)
            except Exception:
                # Post-commit diagnostic verification cannot turn a successful command into failure.
                from .events import fallback
                fallback()
    finally:
        _pending.reset(token)
