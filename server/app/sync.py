"""POST /api/sync: apply the client's changes, then send back what changed since its cursor.

How it fits together (see PROTOCOL.md):
- Every record row has a `seq` taken from one global sequence. Each accepted write
  gets a new, higher seq, so "seq > cursor" means "changed since you last synced".
- Last writer wins: an incoming change replaces the stored record only if its `t`
  (client timestamp, ms) is strictly greater. The rule lives in the upsert's WHERE.
- The whole sync is one transaction holding a per-user advisory lock, so two syncs
  of the same account never interleave. That also protects the cursor: sequence
  values are handed out before commit, so without the lock a reader could see
  seq 11 committed, move its cursor past it, and never see seq 10 that committed
  a moment later.
"""

from __future__ import annotations

import json
import logging
import time
import uuid
from typing import Any

from psycopg.types.json import Jsonb
from psycopg_pool import ConnectionPool
from pydantic import BaseModel, Field, field_validator, model_validator

from .db import user_lock_key

log = logging.getLogger("stride.sync")

COLLECTIONS = frozenset(
    {
        "settings",
        "habit",
        "habitLog",
        "template",
        "dayplan",
        "workout",
        "run",
        "day",
        "journal",
        "reminder",
        "achievement",
    }
)
MAX_CHANGES = 1000  # per request
PAGE_SIZE = 1000  # records per response
MAX_ID_LENGTH = 200
MAX_DATA_BYTES = 256 * 1024  # one record's data, serialised
# Stop a page early once it holds this much record data, so one response stays a few
# MB even if many large records changed (the client just calls again: more=true).
PAGE_BYTE_BUDGET = 4 * 1024 * 1024
MAX_SAFE_INTEGER = 2**53 - 1  # the largest integer JavaScript represents exactly


class Change(BaseModel):
    c: str
    id: str
    data: dict[str, Any] | None = None
    t: int = Field(ge=0, le=MAX_SAFE_INTEGER)
    d: bool = False

    @field_validator("c")
    @classmethod
    def _known_collection(cls, value: str) -> str:
        if value not in COLLECTIONS:
            raise ValueError(f'Unknown collection "{value[:40]}".')
        return value

    @field_validator("id")
    @classmethod
    def _id_length(cls, value: str) -> str:
        if not 1 <= len(value) <= MAX_ID_LENGTH:
            raise ValueError(f"Record id must be 1 to {MAX_ID_LENGTH} characters.")
        return value

    @model_validator(mode="after")
    def _data_rules(self) -> "Change":
        if self.d:
            self.data = None  # a tombstone carries no data
            return self
        if self.data is None:
            raise ValueError(f"Record {self.c}/{self.id} has no data.")
        try:
            size = len(
                json.dumps(self.data, ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode()
            )
        except ValueError:
            raise ValueError(f"Record {self.c}/{self.id} contains a number JSON cannot represent.")
        if size > MAX_DATA_BYTES:
            raise ValueError(f"Record {self.c}/{self.id} is larger than 256 KB.")
        return self


class SyncRequest(BaseModel):
    cursor: int = Field(default=0, ge=0, le=2**63 - 1)
    changes: list[Change] = Field(default_factory=list)

    @field_validator("changes", mode="before")
    @classmethod
    def _not_too_many(cls, value: Any) -> Any:
        # Checked before the items are validated, so a huge list fails fast.
        if isinstance(value, list) and len(value) > MAX_CHANGES:
            raise ValueError(f"A sync can send at most {MAX_CHANGES} changes.")
        return value


# Last writer wins, decided by Postgres: on conflict, update only when the incoming
# timestamp is newer. Every accepted write (insert or update) takes a fresh seq.
UPSERT_SQL = """
INSERT INTO records (user_id, collection, record_id, data, updated_at, deleted, seq)
VALUES (%s, %s, %s, %s, %s, %s, nextval('records_seq'))
ON CONFLICT (user_id, collection, record_id) DO UPDATE
SET data       = EXCLUDED.data,
    updated_at = EXCLUDED.updated_at,
    deleted    = EXCLUDED.deleted,
    seq        = nextval('records_seq')
WHERE records.updated_at < EXCLUDED.updated_at
"""


def run_sync(pool: ConnectionPool, user_id: uuid.UUID, request: SyncRequest) -> dict[str, Any]:
    with pool.connection() as conn, conn.transaction():
        # Taken before any write or read; released automatically at commit/rollback.
        conn.execute("SELECT pg_advisory_xact_lock(%s)", (user_lock_key(user_id),))

        rejected: list[tuple] = []
        if request.changes:
            with conn.cursor() as cur:
                # executemany sends all statements in one round trip (pipeline mode).
                cur.executemany(
                    UPSERT_SQL,
                    [
                        (user_id, ch.c, ch.id, None if ch.data is None else Jsonb(ch.data), ch.t, ch.d)
                        for ch in request.changes
                    ],
                )
            rejected = _server_versions_older_than_cursor(conn, user_id, request)

        page, more = _pull_page(conn, user_id, request.cursor)

    new_cursor = page[-1][5] if page else request.cursor
    log.info(
        "sync user=%s pushed=%d returned=%d more=%s",
        user_id,
        len(request.changes),
        len(rejected) + len(page),
        more,
    )
    return {
        "cursor": new_cursor,
        # Older seqs first: the rejected changes' server versions all have seq <= cursor.
        "changes": [_to_change(row) for row in rejected + page],
        "more": more,
        "serverTime": int(time.time() * 1000),
    }


def _server_versions_older_than_cursor(conn, user_id: uuid.UUID, request: SyncRequest) -> list[tuple]:
    """Server versions of records the client sent but which kept their old seq.

    An accepted change gets a new seq (greater than the client's cursor), so it comes
    back in the normal page. A change that lost to a newer server version keeps the
    old seq; if that seq is <= the client's cursor, the page would not include it and
    the client would keep its stale copy. Send those back explicitly, as PROTOCOL.md
    promises ("the newer server version is sent back in the same response").
    """
    return conn.execute(
        """
        SELECT collection, record_id, data, updated_at, deleted, seq
        FROM records
        WHERE user_id = %s
          AND seq <= %s
          AND (collection, record_id) IN (SELECT * FROM unnest(%s::text[], %s::text[]))
        ORDER BY seq
        """,
        (
            user_id,
            request.cursor,
            [ch.c for ch in request.changes],
            [ch.id for ch in request.changes],
        ),
    ).fetchall()


def _pull_page(conn, user_id: uuid.UUID, cursor: int) -> tuple[list[tuple], bool]:
    """Records with seq > cursor, oldest first: at most PAGE_SIZE of them, and no more
    than about PAGE_BYTE_BUDGET of data (always at least one record).

    Step 1 reads only seq and size to choose where the page ends, so an oversized page
    is never loaded into memory. Step 2 reads the full rows up to that point.
    """
    sizes = conn.execute(
        """
        SELECT seq, coalesce(octet_length(data::text), 0)
        FROM records
        WHERE user_id = %s AND seq > %s
        ORDER BY seq
        LIMIT %s
        """,
        (user_id, cursor, PAGE_SIZE + 1),
    ).fetchall()
    if not sizes:
        return [], False

    count, total = 0, 0
    for _seq, size in sizes[:PAGE_SIZE]:
        if count > 0 and total + size > PAGE_BYTE_BUDGET:
            break
        count += 1
        total += size
    more = count < len(sizes)
    last_seq = sizes[count - 1][0]

    page = conn.execute(
        """
        SELECT collection, record_id, data, updated_at, deleted, seq
        FROM records
        WHERE user_id = %s AND seq > %s AND seq <= %s
        ORDER BY seq
        """,
        (user_id, cursor, last_seq),
    ).fetchall()
    return page, more


def _to_change(row: tuple) -> dict[str, Any]:
    collection, record_id, data, updated_at, deleted, _seq = row
    return {"c": collection, "id": record_id, "data": None if deleted else data, "t": updated_at, "d": deleted}
