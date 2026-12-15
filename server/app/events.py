"""Anonymous crash reports and usage counts, kept on our own database.

No third party, no account id, no IP address: a report holds an event name, an
optional short detail (an error message and where it happened), the app
version and a coarse device type. The app lets people switch it off.
Read the totals with GET /api/admin/events and the ADMIN_TOKEN.
"""

from __future__ import annotations

import re
from typing import Literal

from pydantic import BaseModel, Field, field_validator

# Names the app may send. Anything else is refused, so the table cannot be
# used as free-form storage.
EVENT_NAMES = {
    "error",
    "onboarding_start",
    "onboarding_habits",
    "onboarding_tour",
    "onboarding_done",
    "onboarding_skipped",
    "signup",
    "partner_linked",
    "app_open",
}
KEEP_DAYS = 90


class EventRequest(BaseModel):
    name: str = Field(max_length=40)
    detail: str = Field(default="", max_length=600)
    version: str = Field(default="", max_length=40)
    device: Literal["phone", "tablet", "desktop", "other"] = "other"

    @field_validator("name")
    @classmethod
    def _known(cls, value: str) -> str:
        if value not in EVENT_NAMES:
            raise ValueError("Unknown event name")
        return value

    @field_validator("detail")
    @classmethod
    def _scrub(cls, value: str) -> str:
        # Belt and braces: drop anything that looks like an email address or a token.
        value = re.sub(r"[\w.+-]+@[\w-]+\.[\w.]+", "<email>", value)
        return re.sub(r"[A-Za-z0-9_-]{32,}", "<token>", value)


def record(pool, ev: EventRequest) -> None:
    with pool.connection() as conn:
        conn.execute(
            "INSERT INTO events (name, detail, version, device) VALUES (%s, %s, %s, %s)",
            (ev.name, ev.detail, ev.version, ev.device),
        )
        # Old rows are not needed: trim now and then (about 1 call in 50).
        conn.execute(
            "DELETE FROM events WHERE created_at < now() - make_interval(days => %s) AND random() < 0.02",
            (KEEP_DAYS,),
        )


def summary(pool, days: int) -> dict:
    with pool.connection() as conn:
        counts = conn.execute(
            """
            SELECT name, count(*) FROM events
            WHERE created_at > now() - make_interval(days => %s)
            GROUP BY name ORDER BY count(*) DESC
            """,
            (days,),
        ).fetchall()
        errors = conn.execute(
            """
            SELECT detail, count(*), max(created_at), max(version)
            FROM events
            WHERE name = 'error' AND created_at > now() - make_interval(days => %s)
            GROUP BY detail ORDER BY count(*) DESC LIMIT 25
            """,
            (days,),
        ).fetchall()
        (users,) = conn.execute("SELECT count(*) FROM users").fetchone()
        (linked,) = conn.execute("SELECT count(*) / 2 FROM partners").fetchone()
    return {
        "days": days,
        "accounts": users,
        "partnerLinks": linked,
        "counts": {name: n for name, n in counts},
        "errors": [{"detail": d, "count": n, "last": last.isoformat(), "version": v} for d, n, last, v in errors],
    }
