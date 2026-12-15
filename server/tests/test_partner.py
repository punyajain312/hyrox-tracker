"""Doubles partner mode: invites, linking, sharing, cheers, unlinking."""

from __future__ import annotations

from helpers import PASSWORD, auth, register


def invite(client, token) -> str:
    response = client.post("/api/partner/invite", headers=auth(token))
    assert response.status_code == 200, response.text
    body = response.json()
    assert len(body["code"]) == 6 and body["expiresAt"].endswith("Z")
    return body["code"]


def join(client, token, code):
    return client.post("/api/partner/join", json={"code": code}, headers=auth(token))


def status(client, token) -> dict:
    response = client.get("/api/partner", headers=auth(token))
    assert response.status_code == 200, response.text
    return response.json()


def pair(client):
    a, a_email = register(client)
    b, b_email = register(client)
    assert join(client, b, invite(client, a)).status_code == 204
    return a, a_email, b, b_email


def test_needs_a_session(client):
    assert client.get("/api/partner").status_code == 401
    assert client.post("/api/partner/invite").status_code == 401


def test_no_partner_yet(client):
    token, _ = register(client)
    assert status(client, token) == {"partner": None, "cheers": []}


def test_link_both_ways_and_share_only_the_summary(client):
    a, a_email, b, b_email = pair(client)
    # Each sees the other, nothing shared yet.
    sa, sb = status(client, a), status(client, b)
    assert sa["partner"]["email"] == b_email and sb["partner"]["email"] == a_email
    assert sa["partner"]["share"] is None and sa["partner"]["sharedAt"] is None

    summary = {"v": 1, "name": "Sam", "streak": 4, "week": {"done": 3, "planned": 6}}
    response = client.post("/api/partner/share", json={"data": summary}, headers=auth(b))
    assert response.status_code == 204
    seen = status(client, a)["partner"]
    assert seen["share"] == summary and seen["sharedAt"].endswith("Z")
    # A's own summary is not visible to A as "partner".
    assert status(client, b)["partner"]["share"] is None


def test_code_is_forgiving_about_case_spaces_and_dashes(client):
    a, _ = register(client)
    b, _ = register(client)
    code = invite(client, a)
    assert join(client, b, f" {code[:3].lower()}-{code[3:].lower()} ").status_code == 204


def test_bad_codes(client):
    a, _ = register(client)
    b, _ = register(client)
    code = invite(client, a)
    assert join(client, b, "ZZZZZZ").status_code == 404
    response = join(client, a, code)
    assert response.status_code == 400 and "your own code" in response.json()["detail"]
    # A new code replaces the old one.
    newer = invite(client, a)
    assert join(client, b, code).status_code == 404
    assert join(client, b, newer).status_code == 204
    # Used codes stop working.
    c, _ = register(client)
    assert join(client, c, newer).status_code == 404


def test_expired_code(client, database_url):
    import psycopg

    a, _ = register(client)
    b, _ = register(client)
    code = invite(client, a)
    with psycopg.connect(database_url, autocommit=True) as conn:
        conn.execute(
            "UPDATE partner_invites SET expires_at = now() - interval '1 minute' WHERE user_id = (SELECT id FROM users WHERE id IN (SELECT user_id FROM sessions WHERE token_hash = encode(sha256(%s::bytea), 'hex')))",
            (a.encode(),),
        )
    assert join(client, b, code).status_code == 404


def test_one_partner_each(client):
    a, _, b, _ = pair(client)
    c, _ = register(client)
    # Already linked people cannot invite, and their old codes are gone.
    assert client.post("/api/partner/invite", headers=auth(a)).status_code == 409
    code_c = invite(client, c)
    assert join(client, a, code_c).status_code == 409
    # Someone else cannot join a linked person's (new) code either.
    d, _ = register(client)
    code_d = invite(client, d)
    assert join(client, c, code_d).status_code == 204
    e, _ = register(client)
    assert join(client, e, code_c).status_code == 404  # used up when c linked


def test_cheers_both_directions(client):
    a, _, b, _ = pair(client)
    assert client.post("/api/partner/cheer", json={"kind": "highfive"}, headers=auth(a)).status_code == 204
    assert client.post("/api/partner/cheer", json={"kind": "nudge"}, headers=auth(b)).status_code == 204
    assert client.post("/api/partner/cheer", json={"kind": "slap"}, headers=auth(b)).status_code == 422
    cheers_a = status(client, a)["cheers"]
    assert [(c["kind"], c["fromMe"]) for c in cheers_a] == [("nudge", False), ("highfive", True)]
    cheers_b = status(client, b)["cheers"]
    assert [(c["kind"], c["fromMe"]) for c in cheers_b] == [("nudge", True), ("highfive", False)]


def test_cheer_without_partner(client):
    token, _ = register(client)
    assert client.post("/api/partner/cheer", json={"kind": "highfive"}, headers=auth(token)).status_code == 409


def test_unlink_clears_both_sides(client):
    a, _, b, _ = pair(client)
    client.post("/api/partner/cheer", json={"kind": "highfive"}, headers=auth(a))
    assert client.delete("/api/partner", headers=auth(b)).status_code == 204
    assert status(client, a) == {"partner": None, "cheers": []}
    assert status(client, b) == {"partner": None, "cheers": []}
    assert client.delete("/api/partner", headers=auth(b)).status_code == 204  # idempotent
    # Both can link again (with each other or anyone else).
    assert join(client, a, invite(client, b)).status_code == 204


def test_deleting_an_account_unlinks_the_partner(client):
    a, _, b, _ = pair(client)
    response = client.request("DELETE", "/api/account", json={"password": PASSWORD}, headers=auth(b))
    assert response.status_code == 204
    assert status(client, a) == {"partner": None, "cheers": []}


def test_share_size_limit(client):
    token, _ = register(client)
    big = {"x": "y" * (17 * 1024)}
    response = client.post("/api/partner/share", json={"data": big}, headers=auth(token))
    assert response.status_code == 422
    assert "16 KB" in response.json()["detail"]
