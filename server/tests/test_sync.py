"""POST /api/sync: round trips, last writer wins, tombstones, isolation, pagination, concurrency."""

from __future__ import annotations

import threading

import pytest
from fastapi.testclient import TestClient

from helpers import auth, change, login, pull_all, register, sync


def test_round_trip_between_two_devices(client):
    laptop, email = register(client)
    phone = login(client, email)

    pushed = sync(
        client,
        laptop,
        changes=[
            change("habit", "h1", {"name": "Read", "target": 20}, 1000),
            change("habitLog", "h1|2026-12-15", {"done": True}, 1001),
        ],
    )
    assert pushed["cursor"] > 0
    assert len(pushed["changes"]) == 2  # what we sent comes back with new seqs
    assert isinstance(pushed["serverTime"], int)
    assert pushed["more"] is False

    pulled = sync(client, phone, cursor=0)
    by_key = {(ch["c"], ch["id"]): ch for ch in pulled["changes"]}
    assert by_key[("habit", "h1")] == {"c": "habit", "id": "h1", "data": {"name": "Read", "target": 20}, "t": 1000, "d": False}
    assert by_key[("habitLog", "h1|2026-12-15")]["data"] == {"done": True}
    assert pulled["cursor"] == pushed["cursor"]

    # Nothing new since that cursor: an empty page and the same cursor back.
    again = sync(client, phone, cursor=pulled["cursor"])
    assert again["changes"] == [] and again["cursor"] == pulled["cursor"] and again["more"] is False


def test_last_writer_wins(client):
    laptop, email = register(client)
    phone = login(client, email)

    newer = sync(client, laptop, changes=[change("journal", "2026-12-15", {"mood": "great"}, 2000)])
    phone_cursor = sync(client, phone, cursor=0)["cursor"]  # the phone has seen t=2000

    # The phone sends an older edit: ignored, and the newer server version comes back
    # in the same response even though its seq is not above the phone's cursor.
    stale = sync(client, phone, cursor=phone_cursor, changes=[change("journal", "2026-12-15", {"mood": "bad"}, 1500)])
    assert stale["changes"] == [{"c": "journal", "id": "2026-12-15", "data": {"mood": "great"}, "t": 2000, "d": False}]
    assert stale["cursor"] == phone_cursor  # the cursor never moves backwards

    # An equal timestamp does not win either ("strictly greater").
    tie = sync(client, phone, cursor=phone_cursor, changes=[change("journal", "2026-12-15", {"mood": "tie"}, 2000)])
    assert tie["changes"][0]["data"] == {"mood": "great"}

    # A newer edit wins and reaches the other device.
    sync(client, phone, cursor=phone_cursor, changes=[change("journal", "2026-12-15", {"mood": "ok"}, 3000)])
    latest = sync(client, laptop, cursor=newer["cursor"])
    assert [(ch["data"], ch["t"]) for ch in latest["changes"]] == [({"mood": "ok"}, 3000)]


def test_duplicate_record_in_one_batch_newest_wins(client):
    token, _ = register(client)
    response = sync(
        client,
        token,
        changes=[
            change("run", "r1", {"km": 10}, 3000),
            change("run", "r1", {"km": 5}, 1000),  # older, sent second: ignored
        ],
    )
    assert [ch["data"] for ch in response["changes"]] == [{"km": 10}]


def test_tombstones_propagate(client):
    laptop, email = register(client)
    phone = login(client, email)
    sync(client, laptop, changes=[change("reminder", "rem1", {"text": "Water"}, 1000)])
    phone_cursor = sync(client, phone)["cursor"]

    # Data sent with a deletion is dropped: a tombstone stores data = null.
    sync(client, laptop, changes=[change("reminder", "rem1", {"ignored": True}, 2000, d=True)])
    pulled = sync(client, phone, cursor=phone_cursor)
    assert pulled["changes"] == [{"c": "reminder", "id": "rem1", "data": None, "t": 2000, "d": True}]

    # An older edit cannot resurrect it.
    stale = sync(client, phone, cursor=pulled["cursor"], changes=[change("reminder", "rem1", {"text": "Back"}, 1500)])
    assert stale["changes"][0]["d"] is True

    # A brand-new device still learns about the delete.
    tablet = login(client, email)
    records, _ = pull_all(client, tablet)
    assert records[("reminder", "rem1")]["d"] is True


def test_users_are_isolated(client):
    alice, _ = register(client)
    bob, _ = register(client)
    sync(client, alice, changes=[change("habit", "same-id", {"owner": "alice"}, 1000)])

    assert sync(client, bob, cursor=0)["changes"] == []

    # Bob writing the same (collection, id) creates his own record, not a change to Alice's.
    sync(client, bob, changes=[change("habit", "same-id", {"owner": "bob"}, 9999)])
    alice_records, _ = pull_all(client, alice)
    bob_records, _ = pull_all(client, bob)
    assert alice_records[("habit", "same-id")]["data"] == {"owner": "alice"}
    assert bob_records[("habit", "same-id")]["data"] == {"owner": "bob"}
    assert client.get("/api/me", headers=auth(bob)).json()["records"] == 1


def test_pagination(client):
    laptop, email = register(client)
    sync(client, laptop, changes=[change("habitLog", f"h|{i:05d}", {"i": i}, 1000) for i in range(1000)])
    sync(client, laptop, changes=[change("habitLog", f"h|{i:05d}", {"i": i}, 1000) for i in range(1000, 1250)])

    phone = login(client, email)
    first = sync(client, phone, cursor=0)
    assert len(first["changes"]) == 1000
    assert first["more"] is True
    second = sync(client, phone, cursor=first["cursor"])
    assert len(second["changes"]) == 250
    assert second["more"] is False

    ids = [ch["id"] for ch in first["changes"] + second["changes"]]
    assert len(set(ids)) == 1250
    assert ids == sorted(ids)  # oldest first: pushed in this order


def test_page_is_cut_by_size(client):
    # 40 records of ~200 KB = ~8 MB of data: the server splits it into pages of about 4 MB.
    token, email = register(client)
    blob = "x" * 200_000
    for start in (0, 20):
        sync(client, token, changes=[change("journal", f"d{i:02d}", {"notes": blob}, 1000) for i in range(start, start + 20)])

    phone = login(client, email)
    first = sync(client, phone, cursor=0)
    assert 0 < len(first["changes"]) < 40
    assert first["more"] is True
    records, _ = pull_all(client, phone, cursor=first["cursor"])
    assert len(first["changes"]) + len(records) == 40


def test_too_many_changes(client):
    token, _ = register(client)
    changes = [change("habit", f"h{i}", {"i": i}, 1000) for i in range(1001)]
    response = client.post("/api/sync", json={"cursor": 0, "changes": changes}, headers=auth(token))
    assert response.status_code == 422
    assert response.json() == {"detail": "A sync can send at most 1000 changes."}


@pytest.mark.parametrize(
    ("bad_change", "detail"),
    [
        (change("nope", "x", {"a": 1}, 1000), 'Unknown collection "nope".'),
        (change("habit", "x" * 201, {"a": 1}, 1000), "Record id must be 1 to 200 characters."),
        (change("habit", "", {"a": 1}, 1000), "Record id must be 1 to 200 characters."),
        (change("habit", "h1", None, 1000), "Record habit/h1 has no data."),
        (change("habit", "h1", {"big": "x" * (256 * 1024)}, 1000), "Record habit/h1 is larger than 256 KB."),
        (change("habit", "h1", {"a": 1}, -5), None),
        ({"c": "habit", "id": "h1", "data": [1, 2], "t": 1000, "d": False}, None),
        ({"c": "habit", "id": "h1", "data": {"a": 1}, "d": False}, "Missing field: changes.0.t."),
    ],
)
def test_invalid_change_rejected(client, bad_change, detail):
    token, _ = register(client)
    response = client.post("/api/sync", json={"cursor": 0, "changes": [bad_change]}, headers=auth(token))
    assert response.status_code == 422
    body = response.json()
    assert isinstance(body["detail"], str)
    if detail:
        assert body["detail"] == detail
    # Nothing from a rejected request is stored.
    assert sync(client, token)["changes"] == []


def test_value_postgres_cannot_store_is_422(client):
    token, _ = register(client)
    response = client.post(
        "/api/sync",
        json={"cursor": 0, "changes": [change("habit", "h1", {"name": "nul\u0000byte"}, 1000)]},
        headers=auth(token),
    )
    assert response.status_code == 422
    assert isinstance(response.json()["detail"], str)


def test_concurrent_syncs_lose_nothing(client):
    """Two devices push at the same time while a third pulls incrementally.

    The final full pull must hold every record, and so must the incremental reader:
    with the per-user lock, its cursor can never skip a record committed out of order.
    """
    _, email = register(client)
    writers = [login(client, email), login(client, email)]
    reader = login(client, email)
    batches, per_batch = 12, 25
    expected = {f"w{w}-{b}-{i}" for w in range(2) for b in range(batches) for i in range(per_batch)}
    errors: list[str] = []

    def write(w: int) -> None:
        own = TestClient(client.app)  # one client per thread; same app and pool
        cursor = 0
        for b in range(batches):
            changes = [change("habitLog", f"w{w}-{b}-{i}", {"b": b, "i": i}, 1000) for i in range(per_batch)]
            response = own.post("/api/sync", json={"cursor": cursor, "changes": changes}, headers=auth(writers[w]))
            if response.status_code != 200:
                errors.append(response.text)
                return
            cursor = response.json()["cursor"]

    threads = [threading.Thread(target=write, args=(w,)) for w in range(2)]
    for thread in threads:
        thread.start()

    seen: set[str] = set()
    cursor, pulls = 0, 0
    while any(t.is_alive() for t in threads) and pulls < 60:  # stays under 120 syncs/minute
        body = sync(client, reader, cursor)
        seen.update(ch["id"] for ch in body["changes"])
        cursor = body["cursor"]
        pulls += 1
    for thread in threads:
        thread.join()
    assert not errors, errors

    rest, _ = pull_all(client, reader, cursor)
    seen.update(record_id for _, record_id in rest)
    assert seen == expected

    everything, _ = pull_all(client, reader, 0)
    assert {record_id for _, record_id in everything} == expected



def test_change_times_far_in_the_future_are_capped(client):
    import time

    token, _ = register(client)
    future = int(time.time() * 1000) + 10 * 24 * 3600 * 1000  # a clock 10 days ahead
    r = client.post("/api/sync", json={"cursor": 0, "changes": [change("habit", "h1", {"id": "h1"}, future)]}, headers=auth(token))
    assert r.status_code == 200
    stored = [c for c in r.json()["changes"] if c["id"] == "h1"][0]
    assert stored["t"] <= int(time.time() * 1000) + 61_000
    # A normal edit a moment later still wins.
    later = int(time.time() * 1000) + 61_500
    r2 = client.post("/api/sync", json={"cursor": r.json()["cursor"], "changes": [change("habit", "h1", {"id": "h1", "name": "new"}, later)]}, headers=auth(token))
    assert [c for c in r2.json()["changes"] if c["id"] == "h1"][0]["data"]["name"] == "new"



def test_text_in_any_language_round_trips_exactly(client):
    token, _ = register(client)
    data = {"id": "h1", "name": "Read 20 min · day’s goal", "note": "पानी पीना 💧 “quotes” — ñ"}
    r = client.post("/api/sync", json={"cursor": 0, "changes": [change("habit", "h1", data, 1)]}, headers=auth(token))
    assert r.status_code == 200
    back = [c for c in r.json()["changes"] if c["id"] == "h1"][0]
    assert back["data"] == data
