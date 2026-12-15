"""Request size limit and rate limits."""

from __future__ import annotations

from helpers import PASSWORD, auth, new_email, register

FIVE_MB = 5 * 1024 * 1024


def test_body_over_5_mb_is_413(client):
    token, _ = register(client)
    big = b'{"cursor": 0, "changes": [], "pad": "' + b"x" * FIVE_MB + b'"}'

    # Declared size (Content-Length) over the limit.
    response = client.post("/api/sync", content=big, headers={**auth(token), "Content-Type": "application/json"})
    assert response.status_code == 413
    assert response.json() == {"detail": "The request body is larger than 5 MB."}

    # No Content-Length (chunked upload): the bytes actually received are counted.
    def chunks():
        for start in range(0, len(big), 1024 * 1024):
            yield big[start : start + 1024 * 1024]

    response = client.post("/api/sync", content=chunks(), headers={**auth(token), "Content-Type": "application/json"})
    assert response.status_code == 413


def test_body_just_under_5_mb_is_accepted(client):
    token, _ = register(client)
    head, tail = b'{"cursor": 0, "changes": [], "pad": "', b'"}'
    body = head + b"x" * (FIVE_MB - len(head) - len(tail)) + tail
    assert len(body) == FIVE_MB
    response = client.post("/api/sync", content=body, headers={**auth(token), "Content-Type": "application/json"})
    assert response.status_code == 200


def test_login_rate_limit(client):
    email = new_email()
    attempt = {"email": email, "password": PASSWORD, "device": "x"}
    for _ in range(10):
        assert client.post("/api/auth/login", json=attempt).status_code == 401
    blocked = client.post("/api/auth/login", json=attempt)
    assert blocked.status_code == 429
    assert isinstance(blocked.json()["detail"], str)
    assert int(blocked.headers["retry-after"]) > 0

    # The per-IP limit uses the address the hosting proxy appended (the last
    # X-Forwarded-For entry). Another address, another email: not blocked.
    other = {**attempt, "email": new_email()}
    elsewhere = client.post("/api/auth/login", json=other, headers={"X-Forwarded-For": "203.0.113.9, 10.0.0.1"})
    assert elsewhere.status_code == 401


def test_a_spoofed_forwarded_address_does_not_dodge_the_ip_limit(client):
    # The client controls everything before the proxy's own (last) entry.
    for i in range(10):
        attempt = {"email": new_email(), "password": PASSWORD, "device": "x"}
        r = client.post("/api/auth/login", json=attempt, headers={"X-Forwarded-For": f"198.51.100.{i}, 192.0.2.7"})
        assert r.status_code == 401
    attempt = {"email": new_email(), "password": PASSWORD, "device": "x"}
    r = client.post("/api/auth/login", json=attempt, headers={"X-Forwarded-For": "198.51.100.200, 192.0.2.7"})
    assert r.status_code == 429


def test_login_attempts_are_limited_per_email_whatever_the_address(client):
    email = new_email()
    attempt = {"email": email, "password": "wrong password!!", "device": "x"}
    for i in range(10):
        r = client.post("/api/auth/login", json=attempt, headers={"X-Forwarded-For": f"192.0.2.{i}"})
        assert r.status_code == 401
    r = client.post("/api/auth/login", json=attempt, headers={"X-Forwarded-For": "192.0.2.99"})
    assert r.status_code == 429


def test_sign_up_attempts_are_capped_in_total(database_url):
    # A global cap: guessing the sign-up code from many addresses still stops.
    from fastapi.testclient import TestClient

    from app.config import Settings
    from app.main import create_app

    app = create_app(Settings(database_url=database_url, signup_code="the-right-code", allowed_origins=(), signup_attempts_per_hour=3))
    with TestClient(app) as c:
        for i in range(3):
            body = {"email": new_email(), "password": PASSWORD, "code": "guess", "device": "x"}
            assert c.post("/api/auth/register", json=body, headers={"X-Forwarded-For": f"192.0.2.{i}"}).status_code == 403
        body = {"email": new_email(), "password": PASSWORD, "code": "guess", "device": "x"}
        assert c.post("/api/auth/register", json=body, headers={"X-Forwarded-For": "192.0.2.50"}).status_code == 429


def test_register_rate_limit(client):
    for _ in range(10):
        body = {"email": new_email(), "password": PASSWORD, "code": "wrong", "device": "x"}
        assert client.post("/api/auth/register", json=body).status_code == 403
    body = {"email": new_email(), "password": PASSWORD, "code": "wrong", "device": "x"}
    assert client.post("/api/auth/register", json=body).status_code == 429


def test_sync_rate_limit_is_per_user(client):
    alice, _ = register(client)
    bob, _ = register(client)
    for _ in range(120):
        assert client.post("/api/sync", json={"cursor": 0, "changes": []}, headers=auth(alice)).status_code == 200
    assert client.post("/api/sync", json={"cursor": 0, "changes": []}, headers=auth(alice)).status_code == 429
    assert client.post("/api/sync", json={"cursor": 0, "changes": []}, headers=auth(bob)).status_code == 200



def test_an_unexpected_error_is_json_with_cors_headers(client, monkeypatch):
    import app.main as main_module

    def boom(*args, **kwargs):
        raise RuntimeError("boom")

    monkeypatch.setattr(main_module, "run_sync", boom)
    token, _ = register(client)
    from helpers import ORIGIN

    r = client.post("/api/sync", json={"cursor": 0, "changes": []}, headers={**auth(token), "Origin": ORIGIN})
    assert r.status_code == 500
    assert r.json() == {"detail": "Something went wrong on the server."}
    assert r.headers.get("access-control-allow-origin") == ORIGIN
