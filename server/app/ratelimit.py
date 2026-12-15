"""A small in-memory sliding-window rate limiter.

For each key (for example "login:203.0.113.7") it remembers the times of recent
hits. A new hit is allowed when fewer than `limit` hits happened in the last
`window` seconds. State lives in this process only, which is fine for a single
instance; several instances would need a shared store such as Redis.
"""

from __future__ import annotations

import threading
import time
from collections import deque

from fastapi import Request


class SlidingWindowLimiter:
    def __init__(self, limit: int, window_seconds: float) -> None:
        self.limit = limit
        self.window = window_seconds
        self._hits: dict[str, deque[float]] = {}
        self._lock = threading.Lock()  # endpoints run in a thread pool
        self._calls = 0

    def hit(self, key: str) -> float | None:
        """Record a hit. Return None if allowed, else the seconds until a slot frees up."""
        now = time.monotonic()
        with self._lock:
            self._calls += 1
            if self._calls % 1000 == 0:
                self._sweep(now)
            hits = self._hits.setdefault(key, deque())
            while hits and hits[0] <= now - self.window:
                hits.popleft()
            if len(hits) >= self.limit:
                return hits[0] + self.window - now
            hits.append(now)
            return None

    def _sweep(self, now: float) -> None:
        # Forget keys with no recent hits so memory does not grow with every IP ever seen.
        stale = [k for k, h in self._hits.items() if not h or h[-1] <= now - self.window]
        for key in stale:
            del self._hits[key]


def client_ip(request: Request) -> str:
    """The client's address for rate limiting.

    The LAST X-Forwarded-For entry is the one our hosting proxy appended; the
    earlier ones are whatever the client chose to send, so trusting the first
    one would let anyone dodge a per-IP limit with a made-up address. Limits
    that a fake address cannot dodge (per email, and a global cap on sign-ups)
    sit on top of this anyway.
    """
    forwarded = request.headers.get("x-forwarded-for", "")
    last = forwarded.split(",")[-1].strip()
    if last:
        return last[:64]
    return request.client.host if request.client else "unknown"
