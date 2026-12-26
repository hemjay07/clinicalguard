"""The tests write to whatever DATABASE_URL points at, and the ingestion tests
commit. Refuse to start on anything but a database on this machine."""

import pytest

from clinicalguard.db.session import engine

LOCAL_HOSTS = ("localhost", "127.0.0.1", "::1")


def require_local_database() -> None:
    # A host in the query string (?host=...) wins over the one before the port.
    overrides = {"host", "hostaddr", "service"} & set(engine.url.query)
    if engine.url.host not in LOCAL_HOSTS or overrides:
        pytest.exit("DATABASE_URL is not a local database. Tests write to it, so they will not run.", returncode=2)


def pytest_configure(config) -> None:
    require_local_database()
