"""Small GitHub REST client: retries on 5xx and rate limits, counts calls, stops before the quota runs out."""

from __future__ import annotations

import time
from dataclasses import dataclass, field
from typing import Any, Iterator

import httpx

API = "https://api.github.com"
RETRY_STATUS = {500, 502, 503, 504}


class BudgetExceeded(RuntimeError):
    pass


@dataclass
class GitHub:
    token: str
    max_calls: int = 1500          # hard cap per ingest run
    reserve: int = 200             # leave this much of the hourly quota for everyone else using the token
    max_seconds: float | None = None  # stop cleanly before the CI job's own timeout kills the ingest
    calls: int = 0
    remaining: int | None = None
    seconds: float = 0.0           # time spent waiting for GitHub, retries included
    _client: httpx.Client = field(init=False, repr=False)
    _started: float = field(init=False, repr=False, default_factory=time.monotonic)

    def __post_init__(self) -> None:
        self._client = httpx.Client(
            base_url=API,
            timeout=httpx.Timeout(60, connect=15),
            follow_redirects=True,  # httpx drops Authorization when the log redirect goes to another host
            headers={
                "Authorization": f"Bearer {self.token}",
                "Accept": "application/vnd.github+json",
                "X-GitHub-Api-Version": "2022-11-28",
                "User-Agent": "flake-ledger",
            },
        )

    def close(self) -> None:
        self._client.close()

    def _request(self, path: str, params: dict[str, Any] | None = None) -> httpx.Response:
        start = time.monotonic()
        try:
            return self._send(path, params)
        finally:
            self.seconds += time.monotonic() - start

    def _send(self, path: str, params: dict[str, Any] | None = None) -> httpx.Response:
        if self.calls >= self.max_calls:
            raise BudgetExceeded(f"call budget of {self.max_calls} used")
        if self.max_seconds is not None and time.monotonic() - self._started >= self.max_seconds:
            raise BudgetExceeded(f"time budget of {self.max_seconds / 60:.0f} minutes used")
        if self.remaining is not None and self.remaining <= self.reserve:
            raise BudgetExceeded(f"only {self.remaining} API calls left this hour")
        delay = 2.0
        for attempt in range(4):
            self.calls += 1
            try:
                r = self._client.get(path, params=params)
            except httpx.TransportError:
                if attempt == 3:
                    raise
                time.sleep(delay)
                delay *= 2
                continue
            if "x-ratelimit-remaining" in r.headers:
                self.remaining = int(r.headers["x-ratelimit-remaining"])
            if r.status_code in RETRY_STATUS:
                time.sleep(delay)
                delay *= 2
                continue
            if r.status_code in (403, 429) and ("retry-after" in r.headers or self.remaining == 0):
                wait = int(r.headers.get("retry-after", "60"))
                if wait > 120:
                    raise BudgetExceeded(f"rate limited for {wait}s")
                time.sleep(wait)
                continue
            r.raise_for_status()
            return r
        r.raise_for_status()
        return r

    def get(self, path: str, params: dict[str, Any] | None = None) -> Any:
        return self._request(path, params).json()

    def paginate(self, path: str, key: str, params: dict[str, Any] | None = None, per_page: int = 100,
                 max_pages: int = 100) -> Iterator[dict]:
        """Yields items page by page. GitHub times out (502) on big pages of large job lists, so when a page
        keeps failing the page size is halved and the walk continues from the same item offset."""
        params = dict(params or {})
        offset = 0
        for _ in range(max_pages):
            page = offset // per_page + 1
            try:
                data = self.get(path, {**params, "per_page": per_page, "page": page})
            except httpx.HTTPStatusError as e:
                if e.response.status_code in RETRY_STATUS and per_page > 10 and offset % (per_page // 2) == 0:
                    per_page //= 2
                    continue
                raise
            items = data.get(key, [])
            yield from items
            offset += len(items)
            if len(items) < per_page:
                return

    def text(self, path: str) -> str:
        return self._request(path).text
