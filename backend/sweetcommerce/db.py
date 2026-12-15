from collections.abc import Iterator
from contextlib import contextmanager, nullcontext
from time import perf_counter

from psycopg import Connection
from psycopg.pq import TransactionStatus
from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool

from sweetcommerce.diagnostics.constants import LoggingDefaults
from .clock import iso as iso
from sweetcommerce.log import LogUtil, LogLevel


class Database:
    def __init__(self, dsn: str, *, max_size: int = 8):
        self.pool = ConnectionPool(
            dsn,
            kwargs={
                "row_factory": dict_row,
                "connect_timeout": 2,
                "options": "-c search_path=sweetcommerce -c statement_timeout=5000 -c timezone=UTC",
            },
            min_size=0,
            max_size=max_size,
            timeout=2,
            open=False,
        )

    def open(self) -> None:
        self.pool.open()

    def close(self) -> None:
        self.pool.close()

    @contextmanager
    def connection(self) -> Iterator[Connection]:
        # Idle worker polls do not manufacture traces or log events.
        context = LogUtil.span("db.connection", feature="database") if LogUtil.current_ids() else nullcontext()
        with context:
            started = perf_counter()
            acquired = False
            try:
                with self.pool.connection() as connection:
                    acquired = True
                    if LogUtil.current_ids():
                        duration = round((perf_counter() - started) * 1000, 2)
                        LogUtil.log("database.connection.slow" if duration >= LoggingDefaults.SLOW_DATABASE_MS else "database.connection.acquired",
                             "Database connection acquired.", level=LogLevel.WARNING if duration >= LoggingDefaults.SLOW_DATABASE_MS else LogLevel.DEBUG,
                             duration_ms=duration)
                    yield connection
            except Exception as error:
                if not acquired and LogUtil.current_ids():
                    LogUtil.log("database.connection.failed", "Database connection could not be acquired.",
                         level=LogLevel.WARNING, error_type=type(error).__name__,
                         duration_ms=round((perf_counter() - started) * 1000, 2))
                raise

    @contextmanager
    def transaction(self) -> Iterator[Connection]:
        context = LogUtil.span("db.transaction", feature="database") if LogUtil.current_ids() else nullcontext()
        with context:
            started = perf_counter()
            try:
                with self.connection() as connection, LogUtil.transaction_events():
                    with connection.transaction():
                        yield connection
                        if connection.info.transaction_status == TransactionStatus.INERROR:
                            raise RuntimeError("PostgreSQL did not commit the transaction")
            except Exception as error:
                if LogUtil.current_ids():
                    LogUtil.log("database.transaction.failed", "Database transaction did not complete.", level=LogLevel.DEBUG,
                         error_type=type(error).__name__, duration_ms=round((perf_counter() - started) * 1000, 2))
                raise
            if LogUtil.current_ids():
                duration = round((perf_counter() - started) * 1000, 2)
                LogUtil.log("database.transaction.slow" if duration >= LoggingDefaults.SLOW_DATABASE_MS else "database.transaction.committed",
                     "Database transaction committed.", level=LogLevel.WARNING if duration >= LoggingDefaults.SLOW_DATABASE_MS else LogLevel.DEBUG,
                     duration_ms=duration)


def one(connection, query, params=None):
    return connection.execute(query, params).fetchone()


def rows(connection, query, params=None):
    return connection.execute(query, params).fetchall()
