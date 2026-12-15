"""Stable domain values shared by backend rules and adapters."""
from sweetcommerce.enums.base import DescribedStrEnum


class DeliveryOutcome(DescribedStrEnum):
    DELIVERED = ("DELIVERED", "Notification delivery confirmed")
    FAILED = ("FAILED", "Notification delivery failed")
    UNKNOWN = ("UNKNOWN", "Notification delivery outcome is unknown")


class NoticeChannel(DescribedStrEnum):
    WHATSAPP = ("WHATSAPP", "WhatsApp notification")
    SMS = ("SMS", "SMS text message")
    EMAIL = ("EMAIL", "Email notification")
