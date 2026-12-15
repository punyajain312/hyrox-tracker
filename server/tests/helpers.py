"""Small helpers shared by the tests."""

from __future__ import annotations

import uuid

from fastapi.testclient import TestClient

SIGNUP_CODE = "test-signup-code"
PASSWORD = "correct horse battery"
ORIGIN = "http://localhost:5173"


def new_email() -> str:
    return f"user-{uuid.uuid4().hex[:12]}@example.com"


def auth(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def register(client: TestClient, email: str | None = None, password: str = PASSWORD, device: str = "laptop"):
    """Create an account; return (token, email)."""
    email = email or new_email()
    response = client.post(
        "/api/auth/register",
        json={"email": email, "password": password, "code": SIGNUP_CODE, "device": device},
    )
    assert response.status_code == 201, response.text
    return response.json()["token"], email


def login(client: TestClient, email: str, password: str = PASSWORD, device: str = "phone") -> str:
    response = client.post("/api/auth/login", json={"email": email, "password": password, "device": device})
    assert response.status_code == 200, response.text
    return response.json()["token"]


def change(c: str, id: str, data: dict | None, t: int, d: bool = False) -> dict:
    return {"c": c, "id": id, "data": data, "t": t, "d": d}


def sync(client: TestClient, token: str, cursor: int = 0, changes: list | None = None) -> dict:
    response = client.post("/api/sync", json={"cursor": cursor, "changes": changes or []}, headers=auth(token))
    assert response.status_code == 200, response.text
    return response.json()


def pull_all(client: TestClient, token: str, cursor: int = 0) -> tuple[dict, int]:
    """Pull every page; return ({(c, id): change}, final cursor)."""
    records: dict = {}
    while True:
        body = sync(client, token, cursor)
        for ch in body["changes"]:
            records[(ch["c"], ch["id"])] = ch
        cursor = body["cursor"]
        if not body["more"]:
            return records, cursor
