"""Health, accounts, sessions and account deletion."""

from __future__ import annotations

import psycopg
import pytest

from helpers import ORIGIN, PASSWORD, SIGNUP_CODE, auth, change, login, new_email, register, sync

WRONG_LOGIN = "Wrong email or password."


def test_health(client):
    response = client.get("/api/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "db": "ok"}


# --- register ---------------------------------------------------------------


def test_register_success_normalises_email(client):
    email = new_email()
    response = client.post(
        "/api/auth/register",
        json={"email": f"  {email.upper()}  ", "password": PASSWORD, "code": SIGNUP_CODE, "device": "laptop"},
    )
    assert response.status_code == 201
    body = response.json()
    assert body["email"] == email
    assert isinstance(body["token"], str) and len(body["token"]) >= 43  # 32 bytes, base64url


def test_register_wrong_code(client):
    response = client.post(
        "/api/auth/register",
        json={"email": new_email(), "password": PASSWORD, "code": "nope", "device": "x"},
    )
    assert response.status_code == 403
    assert isinstance(response.json()["detail"], str)


def test_register_closed_when_no_signup_code(make_client):
    closed = make_client(signup_code="")
    response = closed.post(
        "/api/auth/register",
        json={"email": new_email(), "password": PASSWORD, "code": "", "device": "x"},
    )
    assert response.status_code == 403
    assert response.json() == {"detail": "Sign-up is closed."}


def test_register_duplicate_email(client):
    _, email = register(client)
    response = client.post(
        "/api/auth/register",
        json={"email": email.upper(), "password": PASSWORD, "code": SIGNUP_CODE, "device": "x"},
    )
    assert response.status_code == 409
    assert isinstance(response.json()["detail"], str)


@pytest.mark.parametrize("password", ["short", "x" * 9, "x" * 201])
def test_register_password_length(client, password):
    response = client.post(
        "/api/auth/register",
        json={"email": new_email(), "password": password, "code": SIGNUP_CODE, "device": "x"},
    )
    assert response.status_code == 422
    assert response.json() == {"detail": "Password must be 10 to 200 characters."}


@pytest.mark.parametrize(
    "email",
    ["not-an-email", "a@b", "two@@example.com", "spa ce@example.com", "a" * 250 + "@example.com", ""],
)
def test_register_bad_email(client, email):
    response = client.post(
        "/api/auth/register",
        json={"email": email, "password": PASSWORD, "code": SIGNUP_CODE, "device": "x"},
    )
    assert response.status_code == 422
    assert response.json() == {"detail": "Enter a valid email address."}


def test_register_device_too_long(client):
    response = client.post(
        "/api/auth/register",
        json={"email": new_email(), "password": PASSWORD, "code": SIGNUP_CODE, "device": "d" * 81},
    )
    assert response.status_code == 422
    assert isinstance(response.json()["detail"], str)


def test_validation_errors_are_plain_sentences(client):
    missing = client.post("/api/auth/register", json={"email": new_email()})
    assert missing.status_code == 422
    assert missing.json() == {"detail": "Missing field: password."}

    not_json = client.post("/api/auth/register", content=b"{oops", headers={"Content-Type": "application/json"})
    assert not_json.status_code == 422
    assert not_json.json() == {"detail": "The request body is not valid JSON."}


# --- login ------------------------------------------------------------------


def test_login_success(client):
    _, email = register(client)
    response = client.post("/api/auth/login", json={"email": email.upper(), "password": PASSWORD, "device": "phone"})
    assert response.status_code == 200
    body = response.json()
    assert body["email"] == email
    assert sync(client, body["token"])["changes"] == []


def test_login_wrong_password(client):
    _, email = register(client)
    response = client.post("/api/auth/login", json={"email": email, "password": "wrong password!", "device": "x"})
    assert response.status_code == 401
    assert response.json() == {"detail": WRONG_LOGIN}


def test_login_unknown_email_same_message(client):
    response = client.post("/api/auth/login", json={"email": new_email(), "password": PASSWORD, "device": "x"})
    assert response.status_code == 401
    assert response.json() == {"detail": WRONG_LOGIN}


# --- tokens and sessions ----------------------------------------------------


@pytest.mark.parametrize(
    ("method", "path"),
    [("GET", "/api/me"), ("POST", "/api/sync"), ("POST", "/api/auth/logout"), ("DELETE", "/api/account")],
)
def test_token_required(client, method, path):
    json_body = {"cursor": 0, "changes": []} if path == "/api/sync" else {"password": PASSWORD}
    no_token = client.request(method, path, json=json_body)
    assert no_token.status_code == 401
    assert isinstance(no_token.json()["detail"], str)

    bad_token = client.request(method, path, json=json_body, headers=auth("not-a-real-token"))
    assert bad_token.status_code == 401


def test_logout_revokes_only_that_token(client):
    first, email = register(client)
    second = login(client, email)

    assert client.post("/api/auth/logout", headers=auth(first)).status_code == 204
    assert client.get("/api/me", headers=auth(first)).status_code == 401
    assert client.post("/api/sync", json={"cursor": 0, "changes": []}, headers=auth(first)).status_code == 401
    assert client.get("/api/me", headers=auth(second)).status_code == 200


def test_me(client):
    laptop, email = register(client, device="laptop")
    login(client, email, device="phone")
    sync(
        client,
        laptop,
        changes=[
            change("habit", "h1", {"name": "Read"}, 1000),
            change("habit", "h2", {"name": "Stretch"}, 1000),
            change("habit", "h3", None, 1000, d=True),  # tombstones are not counted
        ],
    )

    response = client.get("/api/me", headers=auth(laptop))
    assert response.status_code == 200
    body = response.json()
    assert body["email"] == email
    assert body["records"] == 2
    assert body["createdAt"].endswith("Z")
    devices = {d["device"]: d for d in body["devices"]}
    assert set(devices) == {"laptop", "phone"}
    assert devices["laptop"]["current"] is True
    assert devices["phone"]["current"] is False
    assert {"createdAt", "lastSeenAt"} <= set(devices["phone"])


# --- account deletion -------------------------------------------------------


def test_delete_account(client, database_url):
    token, email = register(client)
    other_session = login(client, email)
    sync(client, token, changes=[change("run", "r1", {"km": 5}, 1000), change("day", "2026-12-15", {"water": 3}, 1000)])
    with psycopg.connect(database_url) as conn:
        (user_id,) = conn.execute("SELECT id FROM users WHERE email = %s", (email,)).fetchone()

    wrong = client.request("DELETE", "/api/account", json={"password": "wrong password!"}, headers=auth(token))
    assert wrong.status_code == 401

    done = client.request("DELETE", "/api/account", json={"password": PASSWORD}, headers=auth(token))
    assert done.status_code == 204

    assert client.get("/api/me", headers=auth(token)).status_code == 401
    assert client.get("/api/me", headers=auth(other_session)).status_code == 401
    relogin = client.post("/api/auth/login", json={"email": email, "password": PASSWORD, "device": "x"})
    assert relogin.status_code == 401
    with psycopg.connect(database_url) as conn:
        for table in ("users", "sessions", "records"):
            column = "id" if table == "users" else "user_id"
            (count,) = conn.execute(f"SELECT count(*) FROM {table} WHERE {column} = %s", (user_id,)).fetchone()
            assert count == 0, table


# --- CORS -------------------------------------------------------------------


def test_cors_preflight(client):
    allowed = client.options(
        "/api/sync",
        headers={
            "Origin": ORIGIN,
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "authorization,content-type",
        },
    )
    assert allowed.status_code == 200
    assert allowed.headers["access-control-allow-origin"] == ORIGIN

    other = client.options(
        "/api/sync",
        headers={"Origin": "https://evil.example", "Access-Control-Request-Method": "POST"},
    )
    assert "access-control-allow-origin" not in other.headers



def test_a_session_unused_for_180_days_expires(client, database_url):
    import psycopg

    from app.auth import hash_token

    token, _ = register(client)
    assert client.get("/api/me", headers=auth(token)).status_code == 200
    with psycopg.connect(database_url, autocommit=True) as conn:
        conn.execute("UPDATE sessions SET last_seen_at = now() - interval '200 days' WHERE token_hash = %s", (hash_token(token),))
    assert client.get("/api/me", headers=auth(token)).status_code == 401



def test_the_bare_address_says_what_it_is(client):
    r = client.get("/")
    assert r.status_code == 200
    assert r.json()["service"] == "Stride API"
