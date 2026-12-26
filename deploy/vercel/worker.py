"""Run the existing worker against the isolated staging database."""

import os

from staging import database_url
from sweetcommerce.worker.interface import cli

if __name__ == "__main__":
    database_url("SWEETCOMMERCE_WORKER_DATABASE_URL", "sweetcommerce_worker")
    os.environ.update(
        SWEETCOMMERCE_ENV="development",
        SWEETCOMMERCE_NOTICE_MODE="synthetic",
        SWEETCOMMERCE_LOG_DIR="/tmp/sweetcommerce-worker",
    )
    for name in ("ENDPOINT", "BEARER", "FALLBACK_CHANNELS"):
        os.environ.pop(f"SWEETCOMMERCE_NOTICE_{name}", None)
    raise SystemExit(cli())
