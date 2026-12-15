"""One definition of the supported log levels and their standard severities."""
import logging

from sweetcommerce.enums.base import DescribedStrEnum


class LogLevel(DescribedStrEnum):
    DEBUG = ("DEBUG", "Detailed diagnostic information")
    INFO = ("INFO", "Routine operational information")
    WARNING = ("WARNING", "Potential problem requiring attention")
    ERROR = ("ERROR", "An operation failed")
    CRITICAL = ("CRITICAL", "A critical service failure")

    @property
    def severity(self) -> int:
        return {
            LogLevel.DEBUG: logging.DEBUG,
            LogLevel.INFO: logging.INFO,
            LogLevel.WARNING: logging.WARNING,
            LogLevel.ERROR: logging.ERROR,
            LogLevel.CRITICAL: logging.CRITICAL,
        }[self]

    @classmethod
    def parse(cls, value) -> "LogLevel":
        """Keep existing string configuration compatible; invalid values use INFO."""
        try:
            return cls(value)
        except (ValueError, TypeError):
            return cls.INFO
