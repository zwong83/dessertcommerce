from datetime import date, timedelta
from itertools import pairwise

import pytest

from sweetcommerce.commissions.periods import Window, periods
from sweetcommerce.problems import ValidationProblem


def window(start, end, previous_start, previous_end):
    return Window(*map(date.fromisoformat, (start, end, previous_start, previous_end)))


@pytest.mark.parametrize(("query", "count", "expected"), [
    ({}, 6, window("2026-06-01", "2026-11-30", "2025-12-01", "2026-05-31")),
    ({"interval": "day"}, 7, window("2026-12-20", "2026-12-26", "2026-12-13", "2026-12-19")),
    ({"interval": "week"}, 8, window("2026-10-26", "2026-12-20", "2026-08-31", "2026-10-25")),
    ({"interval": "quarter"}, 4, window("2025-10-01", "2026-09-30", "2024-10-01", "2025-09-30")),
    ({"interval": "year"}, 5, window("2021-01-01", "2025-12-31", "2016-01-01", "2020-12-31")),
])
def test_last_complete_periods_compare_with_previous_full_window(query, count, expected):
    total, points = periods(date(2026, 12, 27), query)

    assert total == expected
    assert len(points) == count
    assert (points[0].start, points[-1].end) == (total.start, total.end)
    assert (points[0].previous_start, points[-1].previous_end) == (total.previous_start, total.previous_end)
    for first, second in pairwise(points):
        assert first.end + timedelta(days=1) == second.start
        assert first.previous_end + timedelta(days=1) == second.previous_start


@pytest.mark.parametrize(("interval", "latest"), [
    ("day", window("2024-03-31", "2024-03-31", "2024-03-30", "2024-03-30")),
    ("week", window("2024-03-25", "2024-03-31", "2024-03-18", "2024-03-24")),
    ("month", window("2024-03-01", "2024-03-31", "2024-02-01", "2024-02-29")),
    ("quarter", window("2024-01-01", "2024-03-31", "2023-10-01", "2023-12-31")),
])
def test_adjacent_compares_each_point_to_its_neighbor_and_summarizes_only_latest(interval, latest):
    total, points = periods(date(2024, 4, 1), {"interval": interval, "comparison": "adjacent"})

    assert total == points[-1] == latest
    assert len(points) > 1
    assert points[0].previous_end + timedelta(days=1) == points[0].start
    for first, second in pairwise(points):
        assert (second.previous_start, second.previous_end) == (first.start, first.end)


@pytest.mark.parametrize(("start", "sizes"), [
    ("2024-12-31", [1]),
    ("2024-12-20", [1] * 12),
    ("2024-12-19", [2, 1, 2, 2, 1, 2, 1, 2]),
    ("2024-01-01", [46, 46, 45, 46, 46, 46, 45, 46]),
])
def test_custom_inclusive_range_partitions_both_windows_consistently(start, sizes):
    today = date(2024, 12, 31)
    query = {"interval": "custom", "from": start, "to": today.isoformat()}
    total, points = periods(today, query)

    duration = timedelta(days=sum(sizes))
    first = date.fromisoformat(start)
    assert total == Window(first, today, first - duration, first - timedelta(days=1))
    assert len(points) == len(sizes)
    for point, size in zip(points, sizes):
        last = first + timedelta(days=size - 1)
        assert point == Window(first, last, first - duration, last - duration)
        first = last + timedelta(days=1)
    assert first == today + timedelta(days=1)


@pytest.mark.parametrize("query", [
    {"interval": "daily"}, {"interval": None}, {"comparison": "bogus"}, {"comparison": ""},
    {"interval": "year", "comparison": "adjacent"}, {"person": "someone"},
    {"from": "2024-01-01"}, {"interval": "month", "to": "2024-01-01"},
    {"interval": "custom", "from": "2024-01-01"},
    {"interval": "custom", "to": "2024-01-01"},
    {"interval": "custom", "from": "2024-01-01", "to": "2024-01-01", "comparison": "adjacent"},
    {"interval": "custom", "from": "2024-01-01", "to": "2025-01-01"},
    {"interval": "custom", "from": "2024-12-31", "to": "2025-01-02"},
    {"interval": "custom", "from": "2024-01-02", "to": "2024-01-01"},
    {"interval": "custom", "from": "20240201", "to": "2024-02-02"},
    {"interval": "custom", "from": "2024-W01-1", "to": "2024-01-02"},
    {"interval": "custom", "from": "2024-02-30", "to": "2024-03-01"},
    {"interval": "custom", "from": "1999-12-31", "to": "2000-01-01"},
])
def test_invalid_growth_filters_raise_validation(query):
    with pytest.raises(ValidationProblem):
        periods(date(2025, 1, 1), query)


@pytest.mark.parametrize(("today", "interval", "expected"), [
    ("2026-12-27", "week", window("2026-10-26", "2026-12-20", "2025-10-26", "2025-12-20")),
    ("2025-03-01", "month", window("2024-09-01", "2025-02-28", "2023-09-01", "2024-02-29")),
    ("2026-01-01", "year", window("2021-01-01", "2025-12-31", "2020-01-01", "2024-12-31")),
    ("2025-03-01", "day", window("2025-02-22", "2025-02-28", "2024-02-22", "2024-02-28")),
])
def test_year_comparison_preserves_calendar_periods_and_exact_dates(today, interval, expected):
    total, points = periods(date.fromisoformat(today), {"interval": interval, "comparison": "year"})

    assert total == expected
    assert points[-1].previous_end == total.previous_end


def test_leap_day_alone_compares_to_last_day_of_previous_february():
    query = {"interval": "custom", "from": "2024-02-29", "to": "2024-02-29", "comparison": "year"}
    total, points = periods(date(2024, 2, 29), query)

    assert total == window("2024-02-29", "2024-02-29", "2023-02-28", "2023-02-28")
    assert points == [total]


def test_february_28_and_29_share_one_comparison_day_without_double_counting():
    query = {"interval": "custom", "from": "2024-02-28", "to": "2024-03-01", "comparison": "year"}
    total, points = periods(date(2024, 3, 1), query)

    assert total == window("2024-02-28", "2024-03-01", "2023-02-28", "2023-03-01")
    assert points == [
        window("2024-02-28", "2024-02-29", "2023-02-28", "2023-02-28"),
        window("2024-03-01", "2024-03-01", "2023-03-01", "2023-03-01"),
    ]
