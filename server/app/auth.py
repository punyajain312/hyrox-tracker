"""Passwords, session tokens and the "who is calling" dependency.

- Passwords are hashed with Argon2id (argon2-cffi).
- A session token is 32 random bytes, URL-safe encoded, given to the client once.
  The database keeps only its SHA-256, so a leaked database cannot be used to sign in.
  (A fast hash is fine here: the token is random, not a guessable password.)
"""

from __future__ import annotations

import hashlib
import re
import secrets
import threading
import uuid
from dataclasses import dataclass
from typing import Annotated

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError
from fastapi import HTTPException, Request
from pydantic import AfterValidator, BaseModel, field_validator

# ---------------------------------------------------------------------------
# Passwords
# ---------------------------------------------------------------------------

# Argon2id with OWASP's recommended minimum (19 MiB memory, 2 passes, 1 lane).
# The library default uses 64 MiB per hash, too much for a 512 MB free instance
# when several sign-ins arrive together.
_hasher = PasswordHasher(time_cost=2, memory_cost=19 * 1024, parallelism=1)

# At most 4 hashes at once (about 76 MiB), whatever the number of request threads.
_hash_slots = threading.BoundedSemaphore(4)


def hash_password(password: str) -> str:
    with _hash_slots:
        return _hasher.hash(password)


def verify_password(stored_hash: str, password: str) -> bool:
    with _hash_slots:
        try:
            return _hasher.verify(stored_hash, password)
        except (VerificationError, InvalidHashError):
            return False


def password_needs_rehash(stored_hash: str) -> bool:
    return _hasher.check_needs_rehash(stored_hash)


# Verified against when the email is unknown, so an unknown email takes as long
# as a wrong password and the response time does not reveal which emails exist.
_DUMMY_HASH = hash_password(secrets.token_urlsafe(16))


def verify_dummy(password: str) -> None:
    verify_password(_DUMMY_HASH, password)


# ---------------------------------------------------------------------------
# Tokens and sessions
# ---------------------------------------------------------------------------


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def create_session(conn, user_id: uuid.UUID, device: str | None) -> str:
    """Insert a session row and return the raw token (shown to the client once)."""
    token = secrets.token_urlsafe(32)
    conn.execute(
        "INSERT INTO sessions (user_id, token_hash, device) VALUES (%s, %s, %s)",
        (user_id, hash_token(token), device),
    )
    return token


@dataclass(frozen=True)
class CurrentUser:
    user_id: uuid.UUID
    session_id: uuid.UUID
    email: str


def _unauthorized(detail: str) -> HTTPException:
    return HTTPException(status_code=401, detail=detail, headers={"WWW-Authenticate": "Bearer"})


def current_user(request: Request) -> CurrentUser:
    """FastAPI dependency: resolve the Bearer token to a user, or answer 401."""
    scheme, _, token = request.headers.get("authorization", "").partition(" ")
    token = token.strip()
    if scheme.lower() != "bearer" or not token:
        raise _unauthorized("Sign in required.")

    with request.app.state.pool.connection() as conn:
        row = conn.execute(
            """
            SELECT s.id, s.user_id, u.email,
                   s.last_seen_at < now() - interval '1 hour' AS stale
            FROM sessions s
            JOIN users u ON u.id = s.user_id
            WHERE s.token_hash = %s AND s.revoked_at IS NULL
              -- a sign-in unused for 180 days has expired
              AND s.last_seen_at > now() - interval '180 days'
            """,
            (hash_token(token),),
        ).fetchone()
        if row is None:
            raise _unauthorized("Your session has ended. Sign in again.")
        session_id, user_id, email, stale = row
        # Refresh last_seen_at at most once an hour, not on every request.
        if stale:
            conn.execute("UPDATE sessions SET last_seen_at = now() WHERE id = %s", (session_id,))

    return CurrentUser(user_id=user_id, session_id=session_id, email=email)


# ---------------------------------------------------------------------------
# Request bodies
# ---------------------------------------------------------------------------

# "Looks like an email": something@something.something, no spaces or control characters.
_EMAIL_RE = re.compile(r"[^@\s\x00-\x1f\x7f]+@[^@\s\x00-\x1f\x7f]+\.[^@\s\x00-\x1f\x7f]+")


def _clean_device(value: str | None) -> str | None:
    if value is None:
        return None
    value = value.strip()
    if len(value) > 80:
        raise ValueError("Device name must be at most 80 characters.")
    return value or None


# Optional device label (for example "iPhone"), shown in the device list of /api/me.
Device = Annotated[str | None, AfterValidator(_clean_device)]


class RegisterRequest(BaseModel):
    email: str
    password: str
    code: str = ""
    device: Device = None

    @field_validator("email")
    @classmethod
    def _email(cls, value: str) -> str:
        value = value.strip().lower()
        if len(value) > 254 or not _EMAIL_RE.fullmatch(value):
            raise ValueError("Enter a valid email address.")
        return value

    @field_validator("password")
    @classmethod
    def _password(cls, value: str) -> str:
        if not 10 <= len(value) <= 200:
            raise ValueError("Password must be 10 to 200 characters.")
        return value


class LoginRequest(BaseModel):
    email: str
    password: str
    device: Device = None

    @field_validator("email")
    @classmethod
    def _email(cls, value: str) -> str:
        # No format check here: a malformed email simply matches no account (401).
        if len(value) > 1000:
            raise ValueError("Email is too long.")
        return value.strip().lower()

    @field_validator("password")
    @classmethod
    def _password(cls, value: str) -> str:
        if len(value) > 1000:
            raise ValueError("Password is too long.")
        return value


class DeleteAccountRequest(BaseModel):
    password: str

    @field_validator("password")
    @classmethod
    def _password(cls, value: str) -> str:
        if len(value) > 1000:
            raise ValueError("Password is too long.")
        return value
