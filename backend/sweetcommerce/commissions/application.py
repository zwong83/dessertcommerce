"""Transaction boundaries for commission reports and team administration."""

from ..clock import utc_now
from ..db import one
from ..log import LogUtil
from ..reporting.domain import MYT
from . import growth, staff, statements
from .common import month_start


class CommissionService:
    def __init__(self, db, *, clock=utc_now):
        self.db = db
        self.clock = clock

    @LogUtil.operation("commissions.report")
    def report(self, actor, month, *, admin):
        now = self.clock()
        if month is None:
            month = now.astimezone(MYT).strftime("%Y-%m")
        month_start(month)
        with self.db.transaction() as conn:
            conn.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY")
            return statements.report(conn, actor, now, month, admin=admin)

    @LogUtil.operation("commissions.growth")
    def sales_growth(self, actor, query, *, admin):
        with self.db.transaction() as conn:
            conn.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY")
            return growth.report(conn, actor, self.clock(), query, admin=admin)

    @LogUtil.operation("commissions.membership")
    def membership(self, actor):
        with self.db.connection() as conn:
            return one(conn, """
                SELECT EXISTS (SELECT 1 FROM sales_person WHERE account_id = %s AND active) AS active
            """, (actor.account_id,))

    @LogUtil.operation("commissions.referral")
    def lookup(self, actor, code):
        with self.db.transaction() as conn:
            return staff.lookup(conn, actor, self.clock(), code)

    @LogUtil.operation("commissions.change")
    def change(self, action, actor, *args):
        with self.db.transaction() as conn:
            # One merchant in this installation. Serialize low-volume staff changes,
            # rate edits, approvals and payments, including races on unused invites.
            conn.execute("SELECT pg_advisory_xact_lock(1599625048, 13)")
            return action(conn, actor, self.clock(), *args)
