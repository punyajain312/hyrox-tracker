"""Test fixtures. The tests run against a real PostgreSQL server.

By default a throwaway cluster is created for the test session: `initdb` into a temp
directory (trust auth, local only), `pg_ctl start` on a free port, `createdb`, and it
is stopped and deleted at the end. Set PG_BIN if PostgreSQL's binaries live elsewhere.

To use an existing database instead, set DATABASE_URL_TEST. The tests only add rows
for random throwaway emails; they never truncate or drop anything.
"""

from __future__ import annotations

import os
import shlex
import shutil
import socket
import subprocess
import tempfile
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app
from helpers import ORIGIN, SIGNUP_CODE

PG_BIN = Path(os.environ.get("PG_BIN", "/opt/homebrew/opt/postgresql@18/bin"))


def _free_port(preferred: int = 54329) -> int:
    for port in (preferred, 0):  # 0 = let the OS pick one
        with socket.socket() as sock:
            try:
                sock.bind(("127.0.0.1", port))
            except OSError:
                continue
            return sock.getsockname()[1]
    raise RuntimeError("no free TCP port")


# A valid locale for the PostgreSQL tools. On macOS an unusual inherited one (for
# example LC_CTYPE=UTF-8) stops the server with "postmaster became multithreaded".
_PG_ENV = {**os.environ, "LC_ALL": "C"}


def _run(*args) -> None:
    subprocess.run([str(a) for a in args], check=True, capture_output=True, text=True, env=_PG_ENV)


@pytest.fixture(scope="session")
def database_url():
    existing = os.environ.get("DATABASE_URL_TEST")
    if existing:
        os.environ["DATABASE_URL"] = existing
        yield existing
        return

    # A short path: the Unix socket path must stay under ~100 characters on macOS.
    tmp = Path(tempfile.mkdtemp(prefix="stride-pg-"))
    data_dir = tmp / "data"
    port = _free_port()
    started = False
    try:
        _run(PG_BIN / "initdb", "-D", data_dir, "-U", "stride", "--auth=trust", "--encoding=UTF8", "--no-sync")
        server_options = " ".join(
            [
                f"-p {port}",
                f"-k {shlex.quote(str(tmp))}",  # Unix socket in the temp dir, not /tmp
                "-c listen_addresses=127.0.0.1",
                "-c fsync=off",  # throwaway data: skip disk flushes for speed
                "-c synchronous_commit=off",
                "-c full_page_writes=off",
            ]
        )
        _run(PG_BIN / "pg_ctl", "-D", data_dir, "-l", tmp / "postgres.log", "-o", server_options, "-w", "start")
        started = True
        _run(PG_BIN / "createdb", "-h", "127.0.0.1", "-p", port, "-U", "stride", "stride_test")

        url = f"postgresql://stride@127.0.0.1:{port}/stride_test"
        os.environ["DATABASE_URL"] = url
        yield url
    finally:
        if started:
            subprocess.run(
                [str(PG_BIN / "pg_ctl"), "-D", str(data_dir), "-m", "fast", "-w", "stop"],
                capture_output=True,
                env=_PG_ENV,
            )
        shutil.rmtree(tmp, ignore_errors=True)


@pytest.fixture
def make_client(database_url):
    """Build a fresh app (fresh rate limiters) and a TestClient that ran its startup."""
    opened: list[TestClient] = []

    def make(signup_code: str = SIGNUP_CODE, signup_open: bool = False, admin_token: str = "") -> TestClient:
        app = create_app(
            Settings(
                database_url=database_url,
                signup_code=signup_code,
                allowed_origins=(ORIGIN,),
                signup_open=signup_open,
                admin_token=admin_token,
            )
        )
        client = TestClient(app)
        client.__enter__()  # runs the lifespan: opens the pool, creates the schema
        opened.append(client)
        return client

    yield make
    for client in opened:
        client.__exit__(None, None, None)


@pytest.fixture
def client(make_client) -> TestClient:
    return make_client()
