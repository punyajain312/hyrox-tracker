# Stride sync protocol (v1)

The app is local-first: every change is saved on the device first. The server keeps a copy of every record so a second device (or a new phone) gets the same data. All endpoints are under `/api`, take and return JSON, and report errors as `{"detail": "<plain sentence>"}`.

## Records

The app's data is split into small records. Each record is identified by `(collection, id)`.

| collection    | id                       | data                                   |
|---------------|--------------------------|----------------------------------------|
| `settings`    | `"settings"`             | settings object (device-only fields removed) |
| `habit`       | habit id                 | Habit                                  |
| `habitLog`    | `"<habitId>|<date>"`     | HabitLog                               |
| `template`    | template id              | SessionTemplate                        |
| `dayplan`     | `"0"` … `"6"`            | DayPlan (0 = Monday)                   |
| `workout`     | `"<date>|<templateId>"`  | WorkoutLog                             |
| `run`         | run id                   | RunLog                                 |
| `day`         | date `YYYY-MM-DD`        | DayLog (water, sleep)                  |
| `journal`     | date                     | JournalEntry                           |
| `reminder`    | reminder id              | Reminder                               |
| `achievement` | achievement id           | `{"date": "YYYY-MM-DD"}`               |

The server never looks inside `data`; it stores it as JSON.

A change is `{"c": collection, "id": string, "data": object | null, "t": integer, "d": boolean}`:
- `t`: when the change was made, in milliseconds since the epoch (the client corrects its clock with `serverTime`).
- `d`: `true` for a deletion (a "tombstone"; `data` is then `null`). Tombstones are kept, so every device learns about the delete.

**Last writer wins, per record.** A change replaces the stored record only if its `t` is strictly greater than the stored `t`. Otherwise it is ignored (not an error), and the newer server version is sent back in the same response, so the client converges.

## Endpoints

### `GET /api/health`
`200 {"status": "ok", "db": "ok"}` (or `503 {"status": "error", "db": "unavailable"}`).

### `POST /api/auth/register`
Request `{"email": str, "password": str, "code": str, "device": str}`.
- `code` must equal the server's `SIGNUP_CODE` (compared in constant time). If `SIGNUP_CODE` is empty, sign-up is closed: `403`.
- email: trimmed, lower-cased, must look like an email, max 254 chars. Password: 10 to 200 characters. `device`: optional label, max 80.
- `201 {"token": str, "email": str}`. Errors: `403` wrong code or sign-up closed, `409` email already registered, `422` invalid input, `429` too many attempts.

### `POST /api/auth/login`
Request `{"email": str, "password": str, "device": str}` → `200 {"token": str, "email": str}`. Errors: `401 {"detail": "Wrong email or password."}` (same message for an unknown email), `429` too many attempts.

### `POST /api/auth/logout` (Bearer)
Revokes the token used. `204`.

### `GET /api/me` (Bearer)
`200 {"email": str, "createdAt": "<ISO 8601>", "records": int, "devices": [{"device": str, "createdAt": str, "lastSeenAt": str, "current": bool}]}`.

### `POST /api/sync` (Bearer)
Request `{"cursor": int, "changes": [change, …]}` (at most 1000 changes).
1. The server applies `changes` (last writer wins) in one transaction, holding a per-user lock so two syncs of the same account never interleave.
2. Then it returns every record of this user whose `seq` is greater than `cursor`, oldest first, at most 1000.

Response `200 {"cursor": int, "changes": [change, …], "more": bool, "serverTime": int}`:
- `cursor`: the highest `seq` returned (or the request's cursor when nothing is returned). Send it next time.
- `more`: `true` when there are more records to fetch; call again with the new cursor and no changes.
- Records the client just sent come back too (they have new `seq` values); applying them again is harmless.

Errors: `401` missing or revoked token, `413` body over 5 MB, `422` invalid change (unknown collection, id over 200 characters, `data` missing on a non-deletion, `data` over 256 KB when serialised, more than 1000 changes), `429` too many requests.

### `DELETE /api/account` (Bearer)
Request `{"password": str}`. Deletes the user, every session and every record. `204`. Wrong password → `401`.

### Doubles partner (Bearer; server/app/partner.py)

One partner per account. Only a summary that each app computes (`PartnerShare`
in src/lib/partner.ts) is shared; never records, notes or the journal.

- `POST /api/partner/invite` → `{code, expiresAt}`. A 6-character code, valid 48 hours; a new code replaces the old one. 409 if already linked.
- `POST /api/partner/join` `{code}` → 204. Case, spaces and dashes are ignored. 404 unknown or expired, 400 own code, 409 either person already linked.
- `GET /api/partner` → `{partner: null, cheers: []}` or `{partner: {email, since, share, sharedAt}, cheers: [{kind, at, fromMe}]}` (cheers from the last 14 days, newest first, at most 30).
- `POST /api/partner/share` `{data}` → 204. Stores this account's summary (at most 16 KB).
- `POST /api/partner/cheer` `{kind: "highfive" | "nudge"}` → 204. 409 without a partner.
- `DELETE /api/partner` → 204. Unlinks both sides and removes their cheers. Deleting an account unlinks too.

Limits per account: invite and join 10 per 10 minutes, share 60 a minute, cheers 30 an hour.

## Security
- Passwords hashed with Argon2id. Tokens are 32 random bytes (URL-safe); only their SHA-256 is stored.
- Every query is scoped to the authenticated user.
- Rate limits per client IP (the first address in `X-Forwarded-For` when present): register and login 10 per 10 minutes; sync 120 per minute per user.
- CORS: only the origins in `ALLOWED_ORIGINS` (comma-separated).

## Server configuration (environment)
- `DATABASE_URL`: PostgreSQL connection string (Neon in production; `sslmode=require` there).
- `SIGNUP_CODE`: the private code needed to create an account. Empty = sign-up closed.
- `ALLOWED_ORIGINS`: e.g. `https://punyajain312.github.io,http://localhost:5173`.

### Launch extras
- `GET /api/info` → `{"signup": "open" | "code" | "closed"}`, so the app can hide the code field.
- `POST /api/events` `{name, detail?, version?, device?}` → 204. Anonymous crash reports and usage counts (server/app/events.py): known event names only, detail at most 600 characters with emails and token-like strings masked, no user id or IP stored, kept 90 days. 30 per 10 minutes per IP, 3000 an hour in total.
- `GET /api/admin/events?days=30` with `Authorization: Bearer <ADMIN_TOKEN>` → counts per event, top errors, number of accounts and partner links. 404 when ADMIN_TOKEN is unset or wrong.
- `SIGNUP_OPEN=true` lets anyone register without a code (the sign-up limits still apply).
