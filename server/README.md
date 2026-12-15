# Stride API

The backend for Stride, the habit and HYROX training app. The app is local-first: every change is saved on the device, and this server keeps a copy of each user's records so a second device (or a new phone) gets the same data. It does accounts (email + password) and one sync endpoint.

The HTTP contract is [PROTOCOL.md](PROTOCOL.md). The browser client is written against the same document.

**Stack:** Python 3.11, FastAPI, uvicorn, PostgreSQL through psycopg 3 and `psycopg_pool` (plain SQL, no ORM), Argon2id password hashing (`argon2-cffi`), pydantic v2 for request validation.

## Layout

| File | What it does |
|------|--------------|
| `app/main.py` | The FastAPI app: routes, startup/shutdown, CORS, the 5 MB body limit, error handlers |
| `app/sync.py` | `POST /api/sync`: validates changes, applies them (last writer wins), returns the next page |
| `app/auth.py` | Argon2id hashing, session tokens, the "current user" dependency, auth request bodies |
| `app/db.py` | Connection pool (tuned for Neon), schema creation, per-user lock key |
| `app/ratelimit.py` | In-memory sliding-window rate limiter, client IP |
| `app/config.py` | The three environment variables |
| `tests/` | pytest suite, run against a real PostgreSQL |

## How sync works

- Each record is a row `(user_id, collection, record_id)` with its JSON `data`, the client's timestamp `updated_at` (ms), a `deleted` flag (tombstone) and a `seq`.
- `seq` comes from one global sequence: every accepted write takes the next number. A client remembers the highest `seq` it has seen (its *cursor*) and asks for `seq > cursor` next time.
- **Last writer wins** in one SQL statement: `INSERT ... ON CONFLICT DO UPDATE ... WHERE records.updated_at < EXCLUDED.updated_at`. An older change is ignored, and the server's newer version is sent back in the same response so the client converges.
- **Per-user lock:** a sync runs in one transaction that first takes `pg_advisory_xact_lock(hash(user_id))`. Two syncs of the same account never interleave. This also keeps the cursor safe: sequence numbers are handed out before commit, so without the lock a reader could see seq 11 committed, move its cursor past it, and never see seq 10 that committed a moment later. (`tests/test_sync.py::test_concurrent_syncs_lose_nothing` checks this; with the lock removed it intermittently finds skipped records.)
- Pages hold at most 1000 records and about 4 MB of data; `more: true` means "call again with the new cursor".

## Run it locally

You need PostgreSQL. With Homebrew's `postgresql@18` running:

```bash
cd server
uv venv --python 3.11 .venv                        # or: python3.11 -m venv .venv
uv pip install --python .venv -r requirements-dev.txt   # or: .venv/bin/pip install -r requirements-dev.txt
createdb stride

DATABASE_URL=postgresql://localhost/stride \
SIGNUP_CODE=pick-a-private-code \
ALLOWED_ORIGINS=http://localhost:5173 \
.venv/bin/uvicorn app.main:app --reload --port 8787

curl http://localhost:8787/api/health     # {"status":"ok","db":"ok"}
```

The tables are created on startup (`CREATE TABLE IF NOT EXISTS`), so there is no migration step.

## Run the tests

```bash
cd server
.venv/bin/python -m pytest
```

The suite starts its own throwaway PostgreSQL: `initdb` into a temp directory, `pg_ctl start` on a free port (54329 if available), `createdb`, then stops and deletes it at the end. It looks for the PostgreSQL programs in `/opt/homebrew/opt/postgresql@18/bin`; set `PG_BIN` if yours are elsewhere. To use an existing database instead, set `DATABASE_URL_TEST` (the tests only add rows for random `@example.com` users).

## Environment variables

| Variable | Meaning |
|----------|---------|
| `DATABASE_URL` | PostgreSQL connection string. Required. For Neon, use the string from the Neon console, ending in `?sslmode=require&channel_binding=require`. |
| `SIGNUP_CODE` | The private code needed to create an account. Empty or unset means sign-up is closed (`403`). |
| `ALLOWED_ORIGINS` | Comma-separated browser origins allowed by CORS, e.g. `https://punyajain312.github.io,http://localhost:5173`. |

## Deployment

- **API:** Render, free web service, defined by the Blueprint [`render.yaml`](../render.yaml) at the repo root (root directory `server`, `pip install -r requirements.txt`, `uvicorn app.main:app --host 0.0.0.0 --port $PORT`, health check `/api/health`). `DATABASE_URL` and `SIGNUP_CODE` are secrets typed into the Render dashboard, never committed.
- **Database:** Neon (serverless PostgreSQL). Neon suspends an idle database and drops its connections, so the pool keeps no idle connection (`min_size=0`), closes spare ones after 60 s, and tests each connection when it is borrowed, replacing dead ones. Server-side prepared statements are off, so Neon's pooled (`-pooler`) host works too.
- The free Render service sleeps after about 15 idle minutes; the first request after that takes a little longer while it wakes.

## Security notes

- Passwords: Argon2id (19 MiB, 2 passes: OWASP's recommended minimum, sized for a 512 MB instance), at most 4 hashes at a time.
- Tokens: 32 random bytes; only their SHA-256 is stored. Logout revokes the token. Tokens do not expire on their own.
- Login gives the same `401` for an unknown email and a wrong password, and still runs one Argon2 check for an unknown email, so timing does not reveal which emails have accounts. The sign-up code is compared in constant time.
- Rate limits (in memory, one instance): register, login and account deletion 10 per 10 minutes per client IP; sync 120 per minute per user.
- Every query is scoped to the signed-in user. Logs contain user ids, never passwords, tokens or record data.
