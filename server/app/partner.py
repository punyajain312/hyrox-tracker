"""Doubles partner mode: link two accounts and share a training summary.

- One partner per account. A link is stored as two rows in `partners`, one per
  direction, so "who is my partner" is a primary-key lookup.
- Linking: one person creates a short invite code (valid 48 hours), the other
  enters it. Only the code's SHA-256 is stored, like session tokens.
- Sharing: each app publishes a small summary it computes itself (streak, this
  week's sessions, last HYROX session...). The partner sees only that summary,
  never the raw records, notes or journal.
- Cheers: a high five or a nudge to the partner.
"""

from __future__ import annotations

import hashlib
import json
import secrets
import uuid
from datetime import datetime, timezone
from typing import Any, Literal

from fastapi import HTTPException
from pydantic import BaseModel, Field, field_validator

from .db import user_lock_key

# No 0/O, 1/I/L: easy to read out loud and type on a phone.
CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
CODE_LENGTH = 6
INVITE_HOURS = 48
MAX_SHARE_BYTES = 16 * 1024
CHEER_DAYS = 14


def _hash_code(code: str) -> str:
    return hashlib.sha256(code.encode("utf-8")).hexdigest()


def normalise_code(raw: str) -> str:
    """Upper-case and drop spaces and dashes, so 'abc-123' and 'ABC 123' both work."""
    return "".join(ch for ch in raw.upper() if ch.isalnum())


class JoinRequest(BaseModel):
    code: str = Field(min_length=1, max_length=32)


class ShareRequest(BaseModel):
    data: dict[str, Any]

    @field_validator("data")
    @classmethod
    def _small(cls, value: dict[str, Any]) -> dict[str, Any]:
        if len(json.dumps(value, separators=(",", ":"))) > MAX_SHARE_BYTES:
            raise ValueError("The shared summary is larger than 16 KB")
        return value


class CheerRequest(BaseModel):
    kind: Literal["highfive", "nudge"]


def _iso(moment: datetime | None) -> str | None:
    if moment is None:
        return None
    return moment.astimezone(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def partner_of(conn, user_id: uuid.UUID) -> uuid.UUID | None:
    row = conn.execute("SELECT partner_id FROM partners WHERE user_id = %s", (user_id,)).fetchone()
    return row[0] if row else None


def create_invite(pool, user_id: uuid.UUID) -> dict:
    code = "".join(secrets.choice(CODE_ALPHABET) for _ in range(CODE_LENGTH))
    with pool.connection() as conn, conn.transaction():
        if partner_of(conn, user_id):
            raise HTTPException(status_code=409, detail="You already have a partner. Unlink first to invite someone else.")
        # One live invite per person: a new code replaces the old one.
        conn.execute("DELETE FROM partner_invites WHERE user_id = %s", (user_id,))
        (expires_at,) = conn.execute(
            """
            INSERT INTO partner_invites (code_hash, user_id, expires_at)
            VALUES (%s, %s, now() + make_interval(hours => %s))
            RETURNING expires_at
            """,
            (_hash_code(code), user_id, INVITE_HOURS),
        ).fetchone()
    return {"code": code, "expiresAt": _iso(expires_at)}


def join(pool, user_id: uuid.UUID, raw_code: str) -> None:
    code = normalise_code(raw_code)
    with pool.connection() as conn, conn.transaction():
        row = conn.execute(
            "SELECT user_id FROM partner_invites WHERE code_hash = %s AND expires_at > now()",
            (_hash_code(code),),
        ).fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail="That code is not valid or has expired. Ask your partner for a new one.")
        inviter = row[0]
        if inviter == user_id:
            raise HTTPException(status_code=400, detail="That is your own code. Send it to your partner instead.")
        # Lock both people, always in the same order, so two joins at once cannot
        # both succeed (or deadlock).
        for key in sorted((user_lock_key(user_id), user_lock_key(inviter))):
            conn.execute("SELECT pg_advisory_xact_lock(%s)", (key,))
        if partner_of(conn, user_id):
            raise HTTPException(status_code=409, detail="You already have a partner. Unlink first.")
        if partner_of(conn, inviter):
            raise HTTPException(status_code=409, detail="That person already has a partner.")
        conn.execute(
            "INSERT INTO partners (user_id, partner_id) VALUES (%s, %s), (%s, %s)",
            (user_id, inviter, inviter, user_id),
        )
        conn.execute("DELETE FROM partner_invites WHERE user_id IN (%s, %s)", (user_id, inviter))


def unlink(pool, user_id: uuid.UUID) -> None:
    with pool.connection() as conn, conn.transaction():
        other = partner_of(conn, user_id)
        if other is None:
            return
        conn.execute("DELETE FROM partners WHERE user_id IN (%s, %s)", (user_id, other))
        conn.execute(
            "DELETE FROM cheers WHERE (from_user = %s AND to_user = %s) OR (from_user = %s AND to_user = %s)",
            (user_id, other, other, user_id),
        )


def save_share(pool, user_id: uuid.UUID, data: dict[str, Any]) -> None:
    with pool.connection() as conn:
        conn.execute(
            """
            INSERT INTO shares (user_id, data, updated_at) VALUES (%s, %s, now())
            ON CONFLICT (user_id) DO UPDATE SET data = EXCLUDED.data, updated_at = now()
            """,
            (user_id, json.dumps(data)),
        )


def cheer(pool, user_id: uuid.UUID, kind: str) -> None:
    with pool.connection() as conn:
        other = partner_of(conn, user_id)
        if other is None:
            raise HTTPException(status_code=409, detail="You do not have a partner yet.")
        conn.execute("INSERT INTO cheers (from_user, to_user, kind) VALUES (%s, %s, %s)", (user_id, other, kind))


def status(pool, user_id: uuid.UUID) -> dict:
    with pool.connection() as conn:
        row = conn.execute(
            """
            SELECT p.partner_id, p.created_at, u.email, s.data, s.updated_at
            FROM partners p
            JOIN users u ON u.id = p.partner_id
            LEFT JOIN shares s ON s.user_id = p.partner_id
            WHERE p.user_id = %s
            """,
            (user_id,),
        ).fetchone()
        if row is None:
            return {"partner": None, "cheers": []}
        partner_id, since, email, share, shared_at = row
        cheers = conn.execute(
            """
            SELECT kind, created_at, from_user = %s AS mine
            FROM cheers
            WHERE ((from_user = %s AND to_user = %s) OR (from_user = %s AND to_user = %s))
              AND created_at > now() - make_interval(days => %s)
            ORDER BY created_at DESC
            LIMIT 30
            """,
            (user_id, user_id, partner_id, partner_id, user_id, CHEER_DAYS),
        ).fetchall()
    return {
        "partner": {"email": email, "since": _iso(since), "share": share, "sharedAt": _iso(shared_at)},
        "cheers": [{"kind": kind, "at": _iso(at), "fromMe": mine} for kind, at, mine in cheers],
    }
