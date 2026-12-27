"""Apply the application migrations and test upload schema to Neon."""

from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "backend"))

import psycopg

from deploy.vercel.staging import database_url
from sweetcommerce.migrate import migrate


def run_migrations() -> None:
    dsn = database_url("SWEETCOMMERCE_MIGRATION_DATABASE_URL", "sweetcommerce_migration")
    applied = migrate(dsn, postgres_major=18)
    with psycopg.connect(dsn, connect_timeout=5) as connection:
        connection.execute(Path(__file__).with_name("uploads.sql").read_text(encoding="utf-8"), prepare=False)
    print(f"Applied migrations: {applied}. Test upload schema is ready.")


if __name__ == "__main__":
    run_migrations()
