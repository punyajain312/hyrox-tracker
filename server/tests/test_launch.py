"""Open sign-up, /api/info, anonymous events and the admin summary."""

from __future__ import annotations

from helpers import PASSWORD, new_email


def test_info_reports_the_signup_mode(make_client):
    assert make_client().get("/api/info").json() == {"signup": "code"}
    assert make_client(signup_code="").get("/api/info").json() == {"signup": "closed"}
    assert make_client(signup_code="", signup_open=True).get("/api/info").json() == {"signup": "open"}


def test_open_signup_needs_no_code(make_client):
    client = make_client(signup_code="", signup_open=True)
    response = client.post("/api/auth/register", json={"email": new_email(), "password": PASSWORD, "device": "phone"})
    assert response.status_code == 201
    # Still validated: a short password is refused.
    response = client.post("/api/auth/register", json={"email": new_email(), "password": "short"})
    assert response.status_code == 422


def test_events_are_anonymous_and_restricted(make_client):
    client = make_client(admin_token="a" * 40)
    ok = client.post("/api/events", json={"name": "error", "detail": "TypeError at Home for bob@example.com", "version": "1", "device": "phone"})
    assert ok.status_code == 204
    assert client.post("/api/events", json={"name": "onboarding_done", "device": "desktop"}).status_code == 204
    assert client.post("/api/events", json={"name": "anything-else"}).status_code == 422
    assert client.post("/api/events", json={"name": "error", "detail": "x" * 601}).status_code == 422

    # The summary is hidden without the admin token.
    assert client.get("/api/admin/events").status_code == 404
    assert client.get("/api/admin/events", headers={"Authorization": "Bearer wrong"}).status_code == 404
    body = client.get("/api/admin/events", headers={"Authorization": "Bearer " + "a" * 40}).json()
    assert body["counts"]["onboarding_done"] >= 1
    details = [e["detail"] for e in body["errors"]]
    assert "TypeError at Home for <email>" in details
    assert not any("bob@example.com" in d for d in details)


def test_admin_summary_off_without_a_token(make_client):
    assert make_client().get("/api/admin/events", headers={"Authorization": "Bearer "}).status_code == 404
