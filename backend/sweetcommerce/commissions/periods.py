from dataclasses import dataclass
from datetime import date, timedelta
from itertools import pairwise

from ..problems import validation

_DAY = timedelta(days=1)
_MONTH_STEPS = {"month": (1, 6), "quarter": (3, 4), "year": (12, 5)}


@dataclass(frozen=True)
class Window:
    """A sales period and its comparison, both inclusive in Malaysian local dates."""

    start: date
    end: date
    previous_start: date
    previous_end: date


def _calendar_edges(today: date, interval: str) -> list[date]:
    if interval == "day":
        return [today - i * _DAY for i in range(7, -1, -1)]
    if interval == "week":
        monday = today - timedelta(days=today.weekday())
        return [monday - timedelta(weeks=i) for i in range(8, -1, -1)]
    months, count = _MONTH_STEPS[interval]
    current = today.year * 12 + (today.month - 1) // months * months
    return [_month_start(current - i * months) for i in range(count, -1, -1)]


def _month_start(index: int) -> date:
    year, month = divmod(index, 12)
    return date(year, month + 1, 1)


def _custom_date(value: str) -> date:
    try:
        day = date.fromisoformat(value)
    except (TypeError, ValueError):
        raise validation("Choose dates in YYYY-MM-DD format.") from None
    if day.isoformat() != value:
        raise validation("Choose dates in YYYY-MM-DD format.")
    return day


def _custom_edges(today: date, query: dict) -> list[date]:
    first = _custom_date(query.get("from"))
    last = _custom_date(query.get("to"))
    days = (last - first).days + 1
    if first.year < 2000 or last > today or not 1 <= days <= 366:
        raise validation("Choose 1 to 366 days between 1 January 2000 and today.")
    count = days if days <= 12 else 8
    return [first + timedelta(days=(days * i + count // 2) // count) for i in range(count + 1)]


def _last_year(day: date) -> date:
    if day.month == 2 and day.day == 29:
        day -= _DAY
    return day.replace(year=day.year - 1)


def _filters(query: dict) -> tuple[str, str]:
    interval = query.get("interval", "month")
    comparison = query.get("comparison", "previous")
    if interval not in ("day", "week", *_MONTH_STEPS, "custom"):
        raise validation("Choose a valid sales interval.")
    comparisons = ("previous", "year") if interval in ("year", "custom") else ("previous", "year", "adjacent")
    if comparison not in comparisons:
        raise validation("Choose a valid comparison for this interval.")
    allowed = {"interval", "comparison"}
    if interval == "custom":
        allowed.update(("from", "to"))
    if set(query) - allowed:
        raise validation("Remove unsupported sales filters.")
    return interval, comparison


def _comparison_edges(edges: list[date], interval: str, comparison: str) -> list[date]:
    if comparison == "year":
        prior = [_last_year(day) for day in edges]
        if interval not in _MONTH_STEPS:
            # Preserve the inclusive last date even if the previous February had 29 days.
            prior[-1] = _last_year(edges[-1] - _DAY) + _DAY
        return prior
    adjacent = comparison == "adjacent"
    if interval in _MONTH_STEPS:
        months, count = _MONTH_STEPS[interval]
        shift = months if adjacent else months * count
        return [_month_start(d.year * 12 + d.month - 1 - shift) for d in edges]
    duration = (edges[1] if adjacent else edges[-1]) - edges[0]
    return [d - duration for d in edges]


def periods(today: date, query: dict) -> tuple[Window, list[Window]]:
    """Return the summary window and chronological chart points for a local reporting day."""
    interval, comparison = _filters(query)
    edges = _custom_edges(today, query) if interval == "custom" else _calendar_edges(today, interval)
    prior = _comparison_edges(edges, interval, comparison)

    # February 28 and 29 can share one comparison day. Keep the first boundary.
    boundaries = [(day, old) for i, (day, old) in enumerate(zip(edges, prior)) if i == 0 or old != prior[i - 1]]
    points = [
        Window(start, stop - _DAY, old_start, old_stop - _DAY)
        for (start, old_start), (stop, old_stop) in pairwise(boundaries)
    ]
    if comparison == "adjacent":
        return points[-1], points
    return Window(edges[0], edges[-1] - _DAY, prior[0], prior[-1] - _DAY), points
