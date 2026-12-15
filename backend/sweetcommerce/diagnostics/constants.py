"""Local diagnostic storage and latency defaults."""
from typing import Final


class LoggingDefaults:
    MAX_FILE_BYTES: Final = 5 * 1024 * 1024
    BACKUPS: Final = 3
    QUEUE_CAPACITY: Final = 2048
    RETENTION_DAYS: Final = 7
    MAX_INACTIVE_RUNS: Final = 10
    TOTAL_BYTES_TARGET: Final = 256 * 1024 * 1024
    SLOW_DATABASE_MS: Final = 1000
