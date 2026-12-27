"""Monthly entitlement and corrections for approved commission statements."""


def commission(eligible: int, rate: int) -> int:
    """Round only the final monthly amount, half up to the nearest sen."""
    return (eligible * rate + 5000) // 10000


def entitlement(month: str, eligible: int, rates: list[dict]) -> dict:
    rate = next((r["rateBps"] for r in reversed(rates) if r["month"] <= month), None)
    return {
        "month": month, "eligibleMinor": eligible, "rateBps": rate,
        "commissionMinor": commission(eligible, rate) if rate is not None else None,
    }


def prior_month(month: str) -> str:
    year, number = map(int, month.split("-"))
    return f"{year - 1}-12" if number == 1 else f"{year}-{number - 1:02}"


def correction_months(month: str, closed: dict) -> list[str]:
    """Each change belongs to the first open month following the locked source."""
    months = []
    while (month := prior_month(month)) in closed:
        months.append(month)
    return months[::-1]


def _bases(sales: dict) -> dict:
    return {line["reference"]: line["eligibleMinor"] for line in sales["lines"]}


def corrections(month: str, closed: dict, earnings: dict) -> dict:
    months = correction_months(month, closed)
    posted = {source: closed[source]["commissionMinor"] for source in months}
    bases = {source: _bases(closed[source]) for source in months}
    for source in months:
        for item in closed[source]["adjustments"]:
            posted[item["month"]] += item["amountMinor"]
        for original, changes in closed[source].get("_bases", {}).items():
            bases[original].update(changes)

    adjustments, issues, revised = [], [], {}
    for source in months:
        sales = earnings[source]
        if sales["issues"]:
            issues.extend(f"{source} · {issue}" for issue in sales["issues"])
            continue
        rate = closed[source]["rateBps"]
        change = commission(sales["eligibleMinor"], rate) - posted[source]
        if not change:
            continue
        # Retain per-sale differences privately to explain subsequent corrections.
        before, after = bases[source], _bases(sales)
        revised[source] = {
            ref: after.get(ref, 0) for ref in before.keys() | after.keys()
            if before.get(ref, 0) != after.get(ref, 0)
        }
        adjustments.append({
            "month": source, "amountMinor": change, "rateBps": rate, "references": sorted(revised[source]),
        })
    return {"adjustments": adjustments, "issues": issues, "_bases": revised}
