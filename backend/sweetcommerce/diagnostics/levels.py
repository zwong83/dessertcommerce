"""One definition of the supported log levels and their standard severities."""
import logging
from enum import StrEnum


class LogLevel(StrEnum):
    DEBUG = "DEBUG"
    INFO = "INFO"
    WARNING = "WARNING"
    ERROR = "ERROR"
    CRITICAL = "CRITICAL"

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
