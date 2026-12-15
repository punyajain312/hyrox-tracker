"""Settings read from the environment.

Variables (see PROTOCOL.md):
- DATABASE_URL     PostgreSQL connection string. Required.
- SIGNUP_CODE      private code needed to create an account. Empty or unset = sign-up closed.
- SIGNUP_OPEN      "true" = anyone can create an account, no code needed.
- ALLOWED_ORIGINS  comma-separated list of browser origins allowed by CORS.
- ADMIN_TOKEN      a long secret for GET /api/admin/events. Empty = that endpoint is off.
"""

from __future__ import annotations

import os
from dataclasses import dataclass


@dataclass(frozen=True)
class Settings:
    database_url: str
    signup_code: str
    allowed_origins: tuple[str, ...]
    signup_attempts_per_hour: int = 30
    signup_open: bool = False
    admin_token: str = ""


def load_settings() -> Settings:
    # Read when the app module is imported. A missing DATABASE_URL is reported at
    # startup (in the lifespan), so importing the module never fails.
    origins = tuple(
        origin.strip().rstrip("/")
        for origin in os.environ.get("ALLOWED_ORIGINS", "").split(",")
        if origin.strip()
    )
    return Settings(
        database_url=os.environ.get("DATABASE_URL", "").strip(),
        signup_code=os.environ.get("SIGNUP_CODE", "").strip(),
        allowed_origins=origins,
        signup_open=os.environ.get("SIGNUP_OPEN", "").strip().lower() in ("1", "true", "yes"),
        admin_token=os.environ.get("ADMIN_TOKEN", "").strip(),
    )
