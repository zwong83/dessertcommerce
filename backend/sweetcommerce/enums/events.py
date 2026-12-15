"""Stable domain values; original domain imports remain compatible."""
from sweetcommerce.enums.base import DescribedStrEnum


class EventStatus(DescribedStrEnum):
    APPLIED = ("APPLIED", "Catering request submitted")
    QUOTED = ("QUOTED", "Catering quote issued")
    AWAITING_DEPOSIT = ("AWAITING_DEPOSIT", "Waiting for the catering deposit")
    DEPOSIT_REVIEW = ("DEPOSIT_REVIEW", "Catering deposit is under review")
    BOOKED = ("BOOKED", "Catering event booked")
    BALANCE_GRACE = ("BALANCE_GRACE", "Catering balance payment is in its grace period")
    PROCEEDING = ("PROCEEDING", "Catering event is proceeding")
    EQUIPMENT_CHECK = ("EQUIPMENT_CHECK", "Catering equipment is being checked")
    ADDITIONAL_BILL = ("ADDITIONAL_BILL", "Additional catering charges require settlement")
    COMPLETED = ("COMPLETED", "Catering event completed")
    EXPIRED = ("EXPIRED", "Catering offer or payment window expired")
    CANCELLED = ("CANCELLED", "Catering event cancelled")
    DECLINED = ("DECLINED", "Catering request declined")
    EXCEPTION = ("EXCEPTION", "Catering event requires merchant review")
