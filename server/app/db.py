"""Database access: the connection pool, the schema, and the per-user lock key.

There is no ORM. Every query is plain SQL with %s placeholders, so psycopg sends
values separately from the SQL text (no string formatting, no SQL injection).
"""

from __future__ import annotations

import hashlib
import logging
import uuid

from psycopg_pool import ConnectionPool

log = logging.getLogger("stride.db")

# Idempotent: safe to run on every start, and on an existing database.
SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS users (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    email         text UNIQUE NOT NULL,
    password_hash text NOT NULL,
    created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sessions (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id      uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    token_hash   text UNIQUE NOT NULL,
    device       text,
    created_at   timestamptz NOT NULL DEFAULT now(),
    last_seen_at timestamptz NOT NULL DEFAULT now(),
    revoked_at   timestamptz
);
-- Used by the device list in /api/me and by ON DELETE CASCADE from users.
CREATE INDEX IF NOT EXISTS sessions_user_id_idx ON sessions (user_id);

-- One global counter. Every write of a record takes the next value, so "seq > cursor"
-- means "changed since the client last synced".
CREATE SEQUENCE IF NOT EXISTS records_seq;

CREATE TABLE IF NOT EXISTS records (
    user_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    collection text NOT NULL,
    record_id  text NOT NULL,
    data       jsonb,
    updated_at bigint NOT NULL,
    deleted    boolean NOT NULL DEFAULT false,
    seq        bigint NOT NULL,
    PRIMARY KEY (user_id, collection, record_id)
);
-- The pull query: WHERE user_id = ? AND seq > ? ORDER BY seq.
CREATE INDEX IF NOT EXISTS records_user_seq_idx ON records (user_id, seq);

-- Doubles partner mode (app/partner.py). A link is two rows, one per direction.
CREATE TABLE IF NOT EXISTS partners (
    user_id    uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
    partner_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS partners_partner_idx ON partners (partner_id);

CREATE TABLE IF NOT EXISTS partner_invites (
    code_hash  text PRIMARY KEY,
    user_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS partner_invites_user_idx ON partner_invites (user_id);

-- The summary each app shares with its partner (computed by the app).
CREATE TABLE IF NOT EXISTS shares (
    user_id    uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
    data       jsonb NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS cheers (
    id         bigserial PRIMARY KEY,
    from_user  uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    to_user    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    kind       text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cheers_to_idx ON cheers (to_user, created_at);
CREATE INDEX IF NOT EXISTS cheers_from_idx ON cheers (from_user);

-- Anonymous crash reports and usage counts (app/events.py): no user id, no IP.
CREATE TABLE IF NOT EXISTS events (
    id         bigserial PRIMARY KEY,
    name       text NOT NULL,
    detail     text NOT NULL DEFAULT '',
    version    text NOT NULL DEFAULT '',
    device     text NOT NULL DEFAULT 'other',
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS events_created_idx ON events (created_at);
"""

# Arbitrary constant: serialises schema creation if two instances start at once
# (for example the old and new instance during a deploy).
_SCHEMA_LOCK_KEY = 7_316_001


def open_pool(database_url: str) -> ConnectionPool:
    """Create the connection pool.

    Tuned for Neon (serverless Postgres), which suspends the database when idle and
    drops every open connection:
    - min_size=0: keep no connection open when the app is idle, so Neon can suspend.
    - max_idle=60: close a spare connection after a minute without use.
    - check=check_connection: test each connection when it is borrowed (an empty
      query); a connection killed by a suspend is thrown away and a fresh one made.
    - max_size=5: small free-tier instance and free-tier database.
    - timeout=10: wait at most 10 s for a connection, then fail with 503.
    - autocommit=True: single statements commit on their own; anything that needs
      several statements uses an explicit `with conn.transaction():` block.
    - prepare_threshold=None: no server-side prepared statements, so the app also
      works through a transaction-mode connection pooler (Neon's "-pooler" host).
    The connection string is passed to libpq unchanged, so Neon's
    "?sslmode=require&channel_binding=require" works as is.
    """
    pool = ConnectionPool(
        conninfo=database_url,
        min_size=0,
        max_size=5,
        max_idle=60,
        timeout=10,
        check=ConnectionPool.check_connection,
        kwargs={"autocommit": True, "prepare_threshold": None},
        name="stride",
        open=False,
    )
    pool.open()
    return pool


def ensure_schema(pool: ConnectionPool) -> None:
    # A generous timeout: a suspended Neon database can take a few seconds to wake.
    with pool.connection(timeout=30) as conn, conn.transaction():
        conn.execute("SELECT pg_advisory_xact_lock(%s)", (_SCHEMA_LOCK_KEY,))
        conn.execute(SCHEMA_SQL)
    log.info("database schema is ready")


def user_lock_key(user_id: uuid.UUID) -> int:
    """64-bit key for pg_advisory_xact_lock, derived from the user id.

    pg_advisory_xact_lock takes a signed bigint, so hash the 16-byte UUID down to
    8 bytes. Two users colliding would only make them wait for each other briefly.
    """
    digest = hashlib.blake2b(user_id.bytes, digest_size=8).digest()
    return int.from_bytes(digest, "big", signed=True)
