"""Stable domain values shared by backend rules and adapters."""
from sweetcommerce.enums.base import DescribedStrEnum


class WorkKind(DescribedStrEnum):
    NOTICE = ("NOTICE", "Deliver a business notification")
    STANDARD_PROOF_EXPIRY = ("STANDARD_PROOF_EXPIRY", "Check the standard order proof deadline")
    STANDARD_TOP_UP_EXPIRY = ("STANDARD_TOP_UP_EXPIRY", "Check the standard order top-up deadline")
    EVENT_QUOTE_EXPIRY = ("EVENT_QUOTE_EXPIRY", "Check the catering quote deadline")
    EVENT_BALANCE_DUE = ("EVENT_BALANCE_DUE", "Check the catering balance deadline")


class WorkState(DescribedStrEnum):
    READY = ("READY", "Work is ready to be claimed")
    LEASED = ("LEASED", "Work is leased to a worker")
    SUCCEEDED = ("SUCCEEDED", "Work completed successfully")
    DEAD = ("DEAD", "Work stopped and will not retry automatically")


class WorkItemKind(DescribedStrEnum):
    ORDER = ("ORDER", "Standard order work item")
    EVENT = ("EVENT", "Catering event work item")
    PROOF = ("PROOF", "Payment proof review work item")
    NOTICE = ("NOTICE", "Notification follow-up work item")
    PAYMENT_EXCEPTION = ("PAYMENT_EXCEPTION", "Payment exception work item")
