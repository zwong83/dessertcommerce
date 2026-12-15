from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from sweetcommerce.enums.order import OrderStatus
from sweetcommerce.enums.settlement import ChargeCategory
from ..problems import validation

MYT = ZoneInfo("Asia/Kuala_Lumpur")
MONEY_CATEGORIES = (ChargeCategory.STANDARD, ChargeCategory.EVENT_DEPOSIT, ChargeCategory.EVENT_BALANCE, ChargeCategory.EVENT_EXTRA)
ORDER_STATES = {
    OrderStatus.AWAITING_FEE, OrderStatus.AWAITING_CASH, OrderStatus.PENDING_PROOF, OrderStatus.PAYMENT_REVIEW, OrderStatus.EXCEPTION, OrderStatus.ACCEPTED,
    OrderStatus.PREPARING, OrderStatus.READY, OrderStatus.HANDED_OFF, OrderStatus.COMPLETED, OrderStatus.EXPIRED, OrderStatus.CANCELLED, OrderStatus.REJECTED, OrderStatus.NO_SHOW,
}


def report_range(first, last):
    try:
        start, end = date.fromisoformat(first), date.fromisoformat(last)
        if start.isoformat() != first or end.isoformat() != last or not 0 <= (end - start).days <= 91:
            raise ValueError
        return {
            "first": start, "last": end, "start": datetime.combine(start, time.min, MYT),
            "stop": datetime.combine(end + timedelta(days=1), time.min, MYT),
        }
    except (TypeError, ValueError, OverflowError):
        raise validation("Choose a valid MYT date range of at most 92 days.") from None


def money_categories(records):
    by_category = {item["category"]: (item["received"], item["refunded"]) for item in records}
    totals = []
    for category in MONEY_CATEGORIES:
        received, refunded = by_category.get(category, (0, 0))
        totals.append({"category": category, "receivedMinor": received, "refundedMinor": refunded, "netMinor": received - refunded})
    return totals
