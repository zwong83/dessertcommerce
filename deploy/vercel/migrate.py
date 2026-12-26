"""Apply the application migrations and test upload schema to Neon."""

from pathlib import Path

import psycopg

from staging import database_url
from sweetcommerce.migrate import migrate


if __name__ == "__main__":
    dsn = database_url("SWEETCOMMERCE_MIGRATION_DATABASE_URL", "sweetcommerce_migration")
    applied = migrate(dsn, postgres_major=18)
    with psycopg.connect(dsn, connect_timeout=5) as connection:
        connection.execute(Path(__file__).with_name("uploads.sql").read_text(encoding="utf-8"), prepare=False)
    print(f"Applied migrations: {applied}. Test upload schema is ready.")
