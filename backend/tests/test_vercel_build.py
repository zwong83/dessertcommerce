"""Production deploy must fail closed while previews never migrate production."""

import sys
from pathlib import Path

import pytest
import psycopg

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
from deploy.vercel import build


def environment(monkeypatch):
    monkeypatch.setenv("VERCEL_ENV", "production")
    monkeypatch.setenv("SWEETCOMMERCE_TEST_DEPLOYMENT", "vercel")
    for name, role in (("DATABASE_URL", "api"), ("SWEETCOMMERCE_MIGRATION_DATABASE_URL", "migration")):
        monkeypatch.setenv(name, f"postgresql://sweetcommerce_{role}:private-sentinel@example.neon.tech/sweetcommerce_vercel_staging?sslmode=require")


def test_production_build_runs_migrations(monkeypatch):
    environment(monkeypatch)
    called = []
    monkeypatch.setattr(build, "run_migrations", lambda: called.append(True))
    assert build.main() == 0
    assert called == [True]


@pytest.mark.parametrize("failure", ["missing_secret", "wrong_database", "connection_error", "sql_error"])
def test_failed_migration_blocks_build_without_exposing_credentials(monkeypatch, capsys, failure):
    environment(monkeypatch)
    called = []
    def migrate():
        called.append(True)
        if failure == "connection_error":
            raise psycopg.OperationalError("private-sentinel")
        raise psycopg.errors.SyntaxError("private-sentinel")
    monkeypatch.setattr(build, "run_migrations", migrate)
    if failure == "missing_secret":
        monkeypatch.delenv("SWEETCOMMERCE_MIGRATION_DATABASE_URL")
    elif failure == "wrong_database":
        monkeypatch.setenv("DATABASE_URL", "postgresql://sweetcommerce_api:private-sentinel@other.neon.tech/sweetcommerce_vercel_staging?sslmode=require")
    assert build.main() == 1
    if failure in ("missing_secret", "wrong_database"):
        assert not called
    output = capsys.readouterr()
    assert "Deployment blocked" in output.err
    assert "private-sentinel" not in output.out + output.err


@pytest.mark.parametrize("target", ["preview", "development", "unset"])
def test_only_explicit_production_builds_migrate(monkeypatch, target):
    environment(monkeypatch)
    monkeypatch.setattr(build, "run_migrations", lambda: pytest.fail("Unexpected migration"))
    if target == "unset":
        monkeypatch.delenv("VERCEL_ENV")
    else:
        monkeypatch.setenv("VERCEL_ENV", target)
    assert build.main() == (1 if target == "unset" else 0)
