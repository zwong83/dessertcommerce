"""Live referred sales growth for the merchant and individual salespeople."""

from calendar import monthrange
from collections import defaultdict
from dataclasses import dataclass
from datetime import date, datetime, timedelta

from ..capacity.domain import require_role
from ..enums.identity import Role
from ..problems import AccessDenied
from ..reporting.domain import MYT
from . import earnings
from .periods import Window, periods


def _months(start: date, end: date):
    first = start.replace(day=1)
    while first <= end:
        yield first.strftime("%Y-%m")
        first = (first + timedelta(days=31)).replace(day=1)


def _dates(window: Window) -> dict:
    return {
        "from": window.start.isoformat(), "to": window.end.isoformat(),
        "previousFrom": window.previous_start.isoformat(), "previousTo": window.previous_end.isoformat(),
    }


@dataclass
class _Sales:
    normal: int = 0
    catering: int = 0
    count: int = 0


def _daily_sales(facts, person_id: str, months: list[str]) -> dict[date, _Sales]:
    daily = defaultdict(_Sales)
    for month in months:
        for line in facts[person_id, month]["lines"]:
            if line["status"] != "EARNED":
                continue
            day = datetime.fromisoformat(line["completedAt"]).astimezone(MYT).date()
            sales = daily[day]
            sales.count += 1
            if line["kind"] == "CATERING":
                sales.catering += line["grossMinor"]
            else:
                sales.normal += line["grossMinor"]
    return daily


def _targets(conn, ids):
    schedules = {person_id: [] for person_id in ids}
    for row in conn.execute("""
        SELECT person_id::text, effective_month, amount_minor FROM sales_target
        WHERE person_id = ANY(%s::uuid[]) ORDER BY effective_month
    """, (ids,)):
        schedules[row["person_id"]].append({
            "month": row["effective_month"].strftime("%Y-%m"), "amountMinor": row["amount_minor"],
        })
    return schedules


def _prorate(window: Window, month: str, amount: int) -> int:
    first = date.fromisoformat(month + "-01")
    days = monthrange(first.year, first.month)[1]
    before = max(0, (window.start - first).days)
    through = min(days, (window.end - first).days + 1)
    # Round cumulative sen at each boundary so adjacent periods add up to the monthly goal.
    return (amount * through + days // 2) // days - (amount * before + days // 2) // days


def _target(window: Window, schedule, created_month: str) -> int | None:
    parts = []
    for month in _months(window.start, window.end):
        amount = next((t["amountMinor"] for t in reversed(schedule) if t["month"] <= month), 0)
        if amount:
            parts.append(_prorate(window, month, amount))
        elif month >= created_month:
            # A missing or cleared goal after onboarding makes the period incomplete.
            return None
    return sum(parts) if parts else None


def _bucket(window: Window, daily: dict[date, _Sales], schedule, created_month: str) -> dict:
    current = _Sales()
    previous = previous_count = 0
    for day, sales in daily.items():
        if window.start <= day <= window.end:
            current.normal += sales.normal
            current.catering += sales.catering
            current.count += sales.count
        if window.previous_start <= day <= window.previous_end:
            previous += sales.normal + sales.catering
            previous_count += sales.count
    return {
        **_dates(window), "normalMinor": current.normal, "cateringMinor": current.catering,
        "previousMinor": previous, "count": current.count, "previousCount": previous_count,
        "targetMinor": _target(window, schedule, created_month),
    }


def _people(conn, owner, admin: bool):
    people = conn.execute("""
        SELECT id::text, display_name AS "displayName", code, active, version,
               account_id IS NOT NULL AS joined, created_at
        FROM sales_person WHERE %s OR (active AND account_id = %s)
        ORDER BY display_name, id
    """, (admin, owner)).fetchall()
    if not admin and not people:
        raise AccessDenied("An active sales membership is required.")
    return people


def _report_months(windows: list[Window]) -> list[str]:
    months = set()
    for window in windows:
        months.update(_months(window.start, window.end))
        months.update(_months(window.previous_start, window.previous_end))
    return sorted(months)


def report(conn, actor, now, query: dict, *, admin: bool) -> dict:
    """Return live gross sales in sen, including delivery, grouped by local completion day."""
    owner = require_role(actor, Role.ADMIN if admin else Role.SALESPERSON)
    today = now.astimezone(MYT).date()
    totals, points = periods(today, query)
    people = _people(conn, owner, admin)
    ids = [person["id"] for person in people]
    months = _report_months([totals, *points])
    facts = earnings.calculate_many(conn, ids, months, now)
    schedules = _targets(conn, ids)
    for person in people:
        created_month = person.pop("created_at").astimezone(MYT).strftime("%Y-%m")
        daily = _daily_sales(facts, person["id"], months)
        schedule = schedules[person["id"]]
        person["targets"] = schedule
        person["totals"] = _bucket(totals, daily, schedule, created_month)
        person["points"] = [_bucket(point, daily, schedule, created_month) for point in points]
    return {"today": today.isoformat(), **_dates(totals), "people": people}
