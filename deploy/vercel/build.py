"""Block production deployment unless the Neon schema is up to date."""

import os
import sys
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "backend"))

from deploy.vercel.migrate import run_migrations
from deploy.vercel.staging import database_url


def main() -> int:
    environment = os.environ.get("VERCEL_ENV")
    if environment in ("preview", "development"):
        print("Preview/development build. Hosted production migrations are skipped.")
        return 0
    if environment != "production":
        print("Migration check failed. VERCEL_ENV must identify the deployment environment.", file=sys.stderr)
        return 1
    try:
        migration = urlsplit(database_url("SWEETCOMMERCE_MIGRATION_DATABASE_URL", "sweetcommerce_migration"))
        runtime = urlsplit(database_url("DATABASE_URL", "sweetcommerce_api"))
        if (migration.hostname, migration.port, migration.path) != (runtime.hostname, runtime.port, runtime.path):
            raise ValueError("The migration and API connections must use the same database.")
        run_migrations()
    except Exception:
        # Driver exception text can contain connection credentials. Keep build logs safe.
        print("Neon migration failed. Deployment blocked. Check the migration secret, database access and migration files.",
              file=sys.stderr)
        return 1
    print("Neon migrations completed. Production deployment may continue.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
