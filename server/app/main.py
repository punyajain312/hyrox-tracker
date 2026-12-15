"""The FastAPI application: routes, middleware and error handling.

The HTTP contract is server/PROTOCOL.md. Every error is {"detail": "<plain sentence>"}.

Why plain `def` endpoints and not `async def`: the database driver is psycopg's
synchronous pool and Argon2 hashing is CPU work. FastAPI runs `def` endpoints in a
thread pool, so a slow query or a password hash blocks one worker thread, never the
event loop. With `async def` those calls would freeze every other request.
"""

from __future__ import annotations

import hmac
import logging
import math
import time
from contextlib import asynccontextmanager
from datetime import datetime, timezone

import psycopg
from fastapi import Depends, FastAPI, HTTPException, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from psycopg_pool import PoolTimeout

from .auth import (
    CurrentUser,
    DeleteAccountRequest,
    LoginRequest,
    RegisterRequest,
    create_session,
    current_user,
    hash_password,
    password_needs_rehash,
    verify_dummy,
    verify_password,
)
from .config import Settings, load_settings
from .db import ensure_schema, open_pool, user_lock_key
from .ratelimit import SlidingWindowLimiter, client_ip
from . import events, partner
from .events import EventRequest
from .partner import CheerRequest, JoinRequest, ShareRequest
from .sync import SyncRequest, run_sync

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
log = logging.getLogger("stride")

MAX_BODY_BYTES = 5 * 1024 * 1024


# ---------------------------------------------------------------------------
# Request size limit
# ---------------------------------------------------------------------------


class CatchUnexpectedErrors:
    """Turn an unexpected exception into a JSON 500 inside the CORS layer.

    Starlette sends unhandled errors from its outermost layer, outside CORS, so
    the browser would hide the response and the app could only say "cannot
    reach the server". Caught here, the 500 carries CORS headers like any
    other response.
    """

    def __init__(self, app) -> None:
        self.app = app

    async def __call__(self, scope, receive, send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        started = False

        async def tracking_send(message) -> None:
            nonlocal started
            if message["type"] == "http.response.start":
                started = True
            await send(message)

        try:
            await self.app(scope, receive, tracking_send)
        except Exception:
            log.exception("unexpected error on %s %s", scope.get("method"), scope.get("path"))
            if started:
                raise
            response = JSONResponse({"detail": "Something went wrong on the server."}, status_code=500)
            await response(scope, receive, send)


class BodySizeLimitMiddleware:
    """Answer 413 to any request body over `max_bytes`.

    Checks the declared Content-Length first (cheap), then counts the bytes actually
    received, because a client can omit Content-Length (chunked upload) or lie.
    The body is read here (at most max_bytes) and replayed to the app.
    """

    def __init__(self, app, max_bytes: int) -> None:
        self.app = app
        self.max_bytes = max_bytes

    async def __call__(self, scope, receive, send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        for name, value in scope["headers"]:
            if name == b"content-length" and value.isdigit() and int(value) > self.max_bytes:
                await self._too_large(scope, receive, send)
                return

        body = bytearray()
        while True:
            message = await receive()
            if message["type"] == "http.disconnect":
                return  # the client went away; nothing to answer
            body += message.get("body", b"")
            if len(body) > self.max_bytes:
                await self._too_large(scope, receive, send)
                return
            if not message.get("more_body", False):
                break

        delivered = False

        async def replay():
            nonlocal delivered
            if not delivered:
                delivered = True
                return {"type": "http.request", "body": bytes(body), "more_body": False}
            return await receive()  # after the body: wait for a disconnect as usual

        await self.app(scope, replay, send)

    @staticmethod
    async def _too_large(scope, receive, send) -> None:
        response = JSONResponse({"detail": "The request body is larger than 5 MB."}, status_code=413)
        await response(scope, receive, send)


# ---------------------------------------------------------------------------
# Error responses
# ---------------------------------------------------------------------------


def _plain_validation_message(errors) -> str:
    """Turn pydantic's error list into one sentence for {"detail": ...}."""
    if not errors:
        return "The request is not valid."
    error = errors[0]
    kind = error.get("type", "")
    message = str(error.get("msg", "")).rstrip(".")
    field = ".".join(str(part) for part in error.get("loc", ()) if part != "body")

    if kind == "json_invalid":
        return "The request body is not valid JSON."
    if kind == "value_error":  # raised by our own validators, already a sentence
        return message.removeprefix("Value error, ") + "."
    if not field:
        return "The request body is missing." if kind == "missing" else "The request body must be a JSON object."
    if kind == "missing":
        return f"Missing field: {field}."
    return f"Invalid {field}: {message[:1].lower() + message[1:]}."


async def _on_validation_error(request: Request, exc: RequestValidationError) -> JSONResponse:
    return JSONResponse({"detail": _plain_validation_message(exc.errors())}, status_code=422)


async def _on_database_unavailable(request: Request, exc: Exception) -> JSONResponse:
    log.warning("database unavailable: %s", type(exc).__name__)
    return JSONResponse({"detail": "The database is unavailable. Try again shortly."}, status_code=503)


async def _on_database_rejected_value(request: Request, exc: Exception) -> JSONResponse:
    # For example a NUL character inside a string, which PostgreSQL cannot store.
    log.info("database rejected a value: %s", type(exc).__name__)
    return JSONResponse({"detail": "The request contains a value the database cannot store."}, status_code=422)


async def _on_unexpected_error(request: Request, exc: Exception) -> JSONResponse:
    log.exception("unexpected error on %s %s", request.method, request.url.path)
    return JSONResponse({"detail": "Something went wrong on the server."}, status_code=500)


# ---------------------------------------------------------------------------
# Rate limits (dependencies run before the body is validated)
# ---------------------------------------------------------------------------


def _check(limiter: SlidingWindowLimiter, key: str, detail: str) -> None:
    retry_after = limiter.hit(key)
    if retry_after is not None:
        raise HTTPException(status_code=429, detail=detail, headers={"Retry-After": str(math.ceil(retry_after))})


def _auth_limit(action: str):
    def dependency(request: Request) -> None:
        _check(
            request.app.state.auth_limiter,
            f"{action}:{client_ip(request)}",
            "Too many attempts. Try again in a few minutes.",
        )

    return dependency


def sync_user(request: Request, user: CurrentUser = Depends(current_user)) -> CurrentUser:
    _check(request.app.state.sync_limiter, f"sync:{user.user_id}", "Too many sync requests. Try again in a minute.")
    return user


# ---------------------------------------------------------------------------
# The app
# ---------------------------------------------------------------------------


def _iso(moment: datetime) -> str:
    return moment.astimezone(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or load_settings()

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        if not settings.database_url:
            raise RuntimeError("DATABASE_URL is not set.")
        pool = open_pool(settings.database_url)
        try:
            ensure_schema(pool)
            app.state.pool = pool
            log.info(
                "started: sign-up %s, %d allowed origin(s)",
                "open to all" if settings.signup_open else "with a code" if settings.signup_code else "closed",
                len(settings.allowed_origins),
            )
            yield
        finally:
            pool.close()
            log.info("stopped: database pool closed")

    app = FastAPI(title="Stride API", lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
    # Register and login: 10 per 10 minutes per client IP (separate counters).
    app.state.auth_limiter = SlidingWindowLimiter(limit=10, window_seconds=600)
    # Not tied to an address, so a spoofed IP cannot get around them:
    # 10 login attempts per email per 10 minutes, 30 sign-up attempts an hour in total.
    app.state.email_limiter = SlidingWindowLimiter(limit=10, window_seconds=600)
    app.state.signup_limiter = SlidingWindowLimiter(limit=settings.signup_attempts_per_hour, window_seconds=3600)
    # Sync: 120 per minute per user.
    app.state.sync_limiter = SlidingWindowLimiter(limit=120, window_seconds=60)
    # Partner mode, per user: invites and joins 10 per 10 minutes (a code cannot be
    # guessed by trying), shared summaries 60 a minute, cheers 30 an hour.
    app.state.partner_limiter = SlidingWindowLimiter(limit=10, window_seconds=600)
    app.state.share_limiter = SlidingWindowLimiter(limit=60, window_seconds=60)
    app.state.cheer_limiter = SlidingWindowLimiter(limit=30, window_seconds=3600)
    # Anonymous events: 30 per 10 minutes per client IP, and 3000 an hour in total.
    app.state.event_limiter = SlidingWindowLimiter(limit=30, window_seconds=600)
    app.state.event_total_limiter = SlidingWindowLimiter(limit=3000, window_seconds=3600)

    # Added first = inner. CORS is outermost, so even a 413 carries CORS headers.
    app.add_middleware(CatchUnexpectedErrors)
    app.add_middleware(BodySizeLimitMiddleware, max_bytes=MAX_BODY_BYTES)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=list(settings.allowed_origins),
        allow_methods=["GET", "POST", "DELETE"],
        allow_headers=["Authorization", "Content-Type"],
        allow_credentials=False,  # the token travels in a header, not a cookie
        max_age=600,
    )

    app.add_exception_handler(RequestValidationError, _on_validation_error)
    app.add_exception_handler(psycopg.OperationalError, _on_database_unavailable)
    app.add_exception_handler(PoolTimeout, _on_database_unavailable)
    app.add_exception_handler(psycopg.DataError, _on_database_rejected_value)
    app.add_exception_handler(Exception, _on_unexpected_error)

    @app.get("/api/health")
    def health(request: Request):
        try:
            with request.app.state.pool.connection(timeout=5) as conn:
                conn.execute("SELECT 1")
        except Exception as exc:  # any failure here means "database not reachable"
            log.warning("health check: database unavailable (%s)", type(exc).__name__)
            return JSONResponse({"status": "error", "db": "unavailable"}, status_code=503)
        return {"status": "ok", "db": "ok"}

    @app.get("/api/info")
    def info():
        # Lets the app show or hide the sign-up code field.
        signup = "open" if settings.signup_open else "code" if settings.signup_code else "closed"
        return {"signup": signup}

    @app.post("/api/events", status_code=204)
    def event(body: EventRequest, request: Request):
        _check(request.app.state.event_limiter, f"event:{client_ip(request)}", "Too many reports.")
        _check(request.app.state.event_total_limiter, "events", "Too many reports.")
        events.record(request.app.state.pool, body)
        return Response(status_code=204)

    @app.get("/api/admin/events")
    def admin_events(request: Request, days: int = 30):
        given = request.headers.get("authorization", "").removeprefix("Bearer ").strip()
        if not settings.admin_token or not hmac.compare_digest(given.encode(), settings.admin_token.encode()):
            raise HTTPException(status_code=404, detail="Not found.")
        return events.summary(request.app.state.pool, max(1, min(days, 90)))

    @app.get("/", include_in_schema=False)
    def root():
        # Opening the server's address in a browser shows this instead of a 404.
        return {"service": "Stride API", "status": "ok", "app": "https://punyajain312.github.io/hyrox-tracker/"}

    @app.post("/api/auth/register", status_code=201, dependencies=[Depends(_auth_limit("register"))])
    def register(body: RegisterRequest, request: Request):
        _check(request.app.state.signup_limiter, "signup", "Too many sign-up attempts. Try again later.")
        if not settings.signup_open:
            if not settings.signup_code:
                raise HTTPException(status_code=403, detail="Sign-up is closed.")
            # Constant-time comparison: the response time does not leak how much of the code matched.
            if not hmac.compare_digest(body.code.encode(), settings.signup_code.encode()):
                raise HTTPException(status_code=403, detail="Wrong sign-up code.")

        password_hash = hash_password(body.password)  # before borrowing a DB connection
        with request.app.state.pool.connection() as conn, conn.transaction():
            row = conn.execute(
                """
                INSERT INTO users (email, password_hash) VALUES (%s, %s)
                ON CONFLICT (email) DO NOTHING
                RETURNING id
                """,
                (body.email, password_hash),
            ).fetchone()
            if row is None:
                raise HTTPException(status_code=409, detail="This email is already registered.")
            user_id = row[0]
            token = create_session(conn, user_id, body.device)

        log.info("account created user=%s", user_id)
        return {"token": token, "email": body.email}

    @app.post("/api/auth/login", dependencies=[Depends(_auth_limit("login"))])
    def login(body: LoginRequest, request: Request):
        _check(request.app.state.email_limiter, f"login:{body.email}", "Too many attempts. Try again in a few minutes.")
        pool = request.app.state.pool
        with pool.connection() as conn:
            row = conn.execute("SELECT id, password_hash FROM users WHERE email = %s", (body.email,)).fetchone()

        # Hash checks happen with no DB connection held (they take tens of ms).
        if row is None:
            verify_dummy(body.password)  # same work as a wrong password
            log.info("login failed ip=%s", client_ip(request))
            raise HTTPException(status_code=401, detail="Wrong email or password.")
        user_id, stored_hash = row
        if not verify_password(stored_hash, body.password):
            log.info("login failed ip=%s", client_ip(request))
            raise HTTPException(status_code=401, detail="Wrong email or password.")
        new_hash = hash_password(body.password) if password_needs_rehash(stored_hash) else None

        with pool.connection() as conn, conn.transaction():
            if new_hash:  # the hashing parameters changed since this password was set
                conn.execute("UPDATE users SET password_hash = %s WHERE id = %s", (new_hash, user_id))
            token = create_session(conn, user_id, body.device)

        log.info("login user=%s", user_id)
        return {"token": token, "email": body.email}

    @app.post("/api/auth/logout", status_code=204)
    def logout(request: Request, user: CurrentUser = Depends(current_user)):
        with request.app.state.pool.connection() as conn:
            conn.execute(
                "UPDATE sessions SET revoked_at = now() WHERE id = %s AND revoked_at IS NULL",
                (user.session_id,),
            )
        log.info("logout user=%s", user.user_id)
        return Response(status_code=204)

    @app.get("/api/me")
    def me(request: Request, user: CurrentUser = Depends(current_user)):
        with request.app.state.pool.connection() as conn:
            (created_at,) = conn.execute(
                "SELECT created_at FROM users WHERE id = %s", (user.user_id,)
            ).fetchone()
            (record_count,) = conn.execute(
                "SELECT count(*) FROM records WHERE user_id = %s AND NOT deleted", (user.user_id,)
            ).fetchone()
            sessions = conn.execute(
                """
                SELECT id, device, created_at, last_seen_at
                FROM sessions
                WHERE user_id = %s AND revoked_at IS NULL
                ORDER BY last_seen_at DESC, created_at DESC
                """,
                (user.user_id,),
            ).fetchall()

        return {
            "email": user.email,
            "createdAt": _iso(created_at),
            "records": record_count,
            "devices": [
                {
                    "device": device or "",
                    "createdAt": _iso(started),
                    "lastSeenAt": _iso(last_seen),
                    "current": session_id == user.session_id,
                }
                for session_id, device, started, last_seen in sessions
            ],
        }

    @app.post("/api/sync")
    def sync(body: SyncRequest, request: Request, user: CurrentUser = Depends(sync_user)):
        # Last writer wins trusts the device clock, so a clock far in the future
        # would win every edit. Cap change times at the server's time + 1 minute.
        cap = int(time.time() * 1000) + 60_000
        for ch in body.changes:
            if ch.t > cap:
                ch.t = cap
        # JSONResponse directly: skips FastAPI's per-field encoding of up to 1000 records.
        return JSONResponse(run_sync(request.app.state.pool, user.user_id, body))

    # --- Doubles partner (app/partner.py) ---------------------------------

    @app.get("/api/partner")
    def partner_status(request: Request, user: CurrentUser = Depends(sync_user)):
        return partner.status(request.app.state.pool, user.user_id)

    @app.post("/api/partner/invite")
    def partner_invite(request: Request, user: CurrentUser = Depends(current_user)):
        _check(request.app.state.partner_limiter, f"partner:{user.user_id}", "Too many attempts. Try again in a few minutes.")
        return partner.create_invite(request.app.state.pool, user.user_id)

    @app.post("/api/partner/join", status_code=204)
    def partner_join(body: JoinRequest, request: Request, user: CurrentUser = Depends(current_user)):
        _check(request.app.state.partner_limiter, f"partner:{user.user_id}", "Too many attempts. Try again in a few minutes.")
        partner.join(request.app.state.pool, user.user_id, body.code)
        log.info("partner linked user=%s", user.user_id)
        return Response(status_code=204)

    @app.delete("/api/partner", status_code=204)
    def partner_unlink(request: Request, user: CurrentUser = Depends(current_user)):
        partner.unlink(request.app.state.pool, user.user_id)
        log.info("partner unlinked user=%s", user.user_id)
        return Response(status_code=204)

    @app.post("/api/partner/share", status_code=204)
    def partner_share(body: ShareRequest, request: Request, user: CurrentUser = Depends(current_user)):
        _check(request.app.state.share_limiter, f"share:{user.user_id}", "Too many updates. Try again in a minute.")
        partner.save_share(request.app.state.pool, user.user_id, body.data)
        return Response(status_code=204)

    @app.post("/api/partner/cheer", status_code=204)
    def partner_cheer(body: CheerRequest, request: Request, user: CurrentUser = Depends(current_user)):
        _check(request.app.state.cheer_limiter, f"cheer:{user.user_id}", "That is a lot of cheering. Try again later.")
        partner.cheer(request.app.state.pool, user.user_id, body.kind)
        return Response(status_code=204)

    @app.delete("/api/account", status_code=204, dependencies=[Depends(_auth_limit("account"))])
    def delete_account(body: DeleteAccountRequest, request: Request, user: CurrentUser = Depends(current_user)):
        pool = request.app.state.pool
        with pool.connection() as conn:
            (stored_hash,) = conn.execute(
                "SELECT password_hash FROM users WHERE id = %s", (user.user_id,)
            ).fetchone()
        if not verify_password(stored_hash, body.password):
            raise HTTPException(status_code=401, detail="Wrong password.")

        with pool.connection() as conn, conn.transaction():
            # Wait for any running sync of this user to finish first.
            conn.execute("SELECT pg_advisory_xact_lock(%s)", (user_lock_key(user.user_id),))
            # ON DELETE CASCADE removes the user's sessions and records too.
            conn.execute("DELETE FROM users WHERE id = %s", (user.user_id,))

        log.info("account deleted user=%s", user.user_id)
        return Response(status_code=204)

    return app


app = create_app()
