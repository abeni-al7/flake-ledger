# flake-ledger

A ledger of flaky CI jobs and tests for a large GitHub Actions test suite, built on real data from
[metabase/metabase](https://github.com/metabase/metabase) (workflow "Run tests").

**Live:** https://flake-ledger.vercel.app

GitHub shows runs one at a time, and a red run that turned green after a re-run is quickly forgotten. flake-ledger keeps
that memory. It answers three questions a CI owner asks every morning:

1. What flaked since yesterday?
2. Which tests cost the most runner time and developer waiting?
3. Do several failures share one cause?

Not affiliated with Metabase. It only reads the public GitHub API.

## How a flake is found

When a workflow run is re-run, GitHub keeps the same commit. So if a job **failed on one attempt and the job with the
same name passed on a later attempt of the same run**, the code did not change in between. That failure is a flake.

For each flake the ingester:

- records the **runner minutes** of the failed attempt and the **wait** (failed attempt done → passing attempt done);
- downloads the job log once and finds the failing tests: **Cypress** (including browser renderer crashes), **Jest**,
  **clojure.test** (`FAIL in` / `ERROR in`, with the real exception) and **Playwright**;
- gives each error a **signature** after removing numbers, ids, durations, JVM object addresses, timestamps and URLs,
  so look-alike failures in different tests group together;
- marks summary jobs (for example `e2e-tests-result`) as rollups, so a flake is not counted twice.

What it cannot see is written on the site's Method page: retries inside one attempt (Cypress `retries`), red runs
fixed by a new commit instead of a re-run, and matrix jobs that share one name inside an attempt.

## Architecture

```
GitHub Actions (hourly, this repo)          Neon Postgres                     Vercel
  ingest/ (Python)  ── ledger_writer ──▶  runs, jobs, flakes,  ◀── ledger_reader ──  Next.js dashboard
  httpx + psycopg       (read_write)      flake_tests, ingest_log    (SELECT only)    server components, rendered on request
```

- **Cheap on the API.** Every completed run costs a share of one list call. Jobs are fetched only for runs that were
  re-run, one attempt at a time, and each flaky log is downloaded once. A call budget and a quota reserve stop the
  ingest early instead of starving other users of the token.
- **Robust to GitHub's 502s.** Big job lists time out on GitHub's side. The client retries with backoff, halves the page
  size when a page keeps failing, and a run that still fails is left for the next ingest instead of stopping the job.
- **Re-runs that come late.** The ingest looks back 72 hours, so a run that is re-run hours later is picked up again
  (its attempt count changed).
- **Least privilege.** The ingester writes with a read_write role that cannot change the schema; the dashboard reads
  with a SELECT-only role. Both are checked in the setup.

## CI for this repo

- `.github/workflows/ci.yml`: pytest for the ingester (real log fixtures), typecheck, unit tests and a production build
  for the dashboard, with pip and npm caches, a concurrency group that cancels stale PR runs, and timeouts.
- `.github/workflows/ingest.yml`: the hourly ingest, never two at once and never cancelled half way, with a 50-minute
  timeout and its own call budget.

## Run it

```bash
# ingester
cd ingest
python -m venv .venv && .venv/bin/pip install -e ".[test]"
.venv/bin/pytest -q
psql "$OWNER_DATABASE_URL" -f ../db/schema.sql
GITHUB_TOKEN=... INGEST_DATABASE_URL=... .venv/bin/python -m flake_ledger --hours 72
# after a parser change: --reparse parses the stored flaky logs again

# dashboard
cd ..
npm install
npm test && npm run typecheck
DATABASE_URL=... npm run dev
```

## Notes

- Fonts: Barlow and Barlow Semi Condensed (SIL Open Font License), self-hosted.
- I built this with an AI coding assistant, and I checked the parsers against real Metabase logs.

MIT license.
