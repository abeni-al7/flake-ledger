"""Ingest completed workflow runs of one repository into Postgres and record flaky jobs.

Cheap by design: every completed run is stored as one row (for the re-run rate), but jobs and
logs are only fetched for runs that were re-run (attempt > 1). Runs are re-checked while they
are inside the look-back window, because a run can be re-run hours after it first finished.
"""

from __future__ import annotations

import argparse
import logging
import os
import sys
import time
from datetime import datetime, timedelta, timezone
from itertools import islice

import httpx
import psycopg

from .detect import Job, find_flakes
from .gh import BudgetExceeded, GitHub
from .parse import parse_log

log = logging.getLogger("flake_ledger")


def ts(v: str | None) -> datetime | None:
    return datetime.fromisoformat(v.replace("Z", "+00:00")) if v else None


def db_round_trip_ms(conn: psycopg.Connection) -> float:
    """Median time of a trivial query: the price of every separate statement."""
    times = []
    for _ in range(5):
        start = time.monotonic()
        conn.execute("SELECT 1")
        times.append(time.monotonic() - start)
    conn.commit()
    return sorted(times)[2] * 1000


def upsert_runs(cur: psycopg.Cursor, repo: str, page: list[dict]) -> tuple[int, list[dict]]:
    """Stores one page of runs. Returns (number of new runs, runs whose jobs must be fetched)."""
    known = {
        run_id: (attempts, jobs_fetched)
        for run_id, attempts, jobs_fetched in cur.execute(
            "SELECT id, attempts, jobs_fetched FROM runs WHERE id = ANY(%s)", ([r["id"] for r in page],)
        )
    }
    cur.executemany(
        """INSERT INTO runs (id, repo, workflow_id, workflow_name, run_number, head_sha, head_branch, event,
                             pr_number, attempts, conclusion, created_at, updated_at, html_url)
           VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)
           ON CONFLICT (id) DO UPDATE SET attempts = EXCLUDED.attempts, conclusion = EXCLUDED.conclusion,
             updated_at = EXCLUDED.updated_at,
             jobs_fetched = runs.jobs_fetched AND runs.attempts = EXCLUDED.attempts""",
        [
            (r["id"], repo, r["workflow_id"], r["name"], r["run_number"], r["head_sha"], r.get("head_branch"),
             r["event"], (r.get("pull_requests") or [{}])[0].get("number"), r["run_attempt"], r.get("conclusion"),
             ts(r["created_at"]), ts(r["updated_at"]), r["html_url"])
            for r in page
        ],
    )
    needs_jobs = [r for r in page if r["run_attempt"] > 1 and known.get(r["id"]) != (r["run_attempt"], True)]
    return sum(r["id"] not in known for r in page), needs_jobs


def store_jobs(cur: psycopg.Cursor, run: dict, raw: list[dict]) -> int:
    """Stores all jobs of one run and its flakes. Returns the number of new flakes."""
    jobs = [
        Job(j["id"], j["run_attempt"], j["name"], j.get("conclusion"), ts(j.get("started_at")), ts(j.get("completed_at")))
        for j in raw
    ]
    # executemany sends the rows together. One execute per job costs a network round trip each, and a
    # re-run of "Run tests" has hundreds of jobs.
    cur.executemany(
        """INSERT INTO jobs (id, run_id, attempt, name, conclusion, started_at, completed_at, duration_s, html_url)
           VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s)
           ON CONFLICT (id) DO UPDATE SET conclusion = EXCLUDED.conclusion, completed_at = EXCLUDED.completed_at,
             duration_s = EXCLUDED.duration_s""",
        [
            (job.id, run["id"], job.attempt, job.name, job.conclusion, job.started_at, job.completed_at, job.duration_s,
             j["html_url"])
            for job, j in zip(jobs, raw)
        ],
    )
    flakes = find_flakes(jobs)
    new = 0
    if flakes:
        cur.executemany(
            """INSERT INTO flakes (failed_job_id, passed_job_id, run_id, job_name, rollup, wasted_s, delay_s, failed_at)
               VALUES (%s,%s,%s,%s,%s,%s,%s,%s) ON CONFLICT (failed_job_id) DO NOTHING""",
            [
                (f.failed.id, f.passed.id, run["id"], f.failed.name, f.rollup, f.wasted_s, f.delay_s,
                 f.failed.completed_at or ts(run["created_at"]))
                for f in flakes
            ],
        )
        new = cur.rowcount
    cur.execute("UPDATE runs SET jobs_fetched = true WHERE id = %s", (run["id"],))
    return new


def ingest(gh: GitHub, conn: psycopg.Connection, repo: str, workflow: str, since: datetime, max_logs: int) -> dict:
    stats = {"runs_seen": 0, "runs_new": 0, "flakes_new": 0, "logs": 0, "skipped": 0}
    with conn.cursor() as cur:
        cur.execute("INSERT INTO ingest_log (repo, note) VALUES (%s, %s) RETURNING id", (repo, workflow))
        log_id = cur.fetchone()[0]
    conn.commit()
    note = workflow
    start = time.monotonic()
    log.info("database round trip: %.0f ms", db_round_trip_ms(conn))
    try:
        runs = gh.paginate(
            f"/repos/{repo}/actions/workflows/{workflow}/runs",
            "workflow_runs",
            {"status": "completed", "created": f">={since.strftime('%Y-%m-%dT%H:%M:%SZ')}"},
        )
        while page := list(islice(runs, 100)):
            stats["runs_seen"] += len(page)
            with conn.cursor() as cur:
                new, needs_jobs = upsert_runs(cur, repo, page)
            conn.commit()
            stats["runs_new"] += new
            for r in needs_jobs:
                try:
                    raw = [
                        j
                        for n in range(1, r["run_attempt"] + 1)
                        for j in gh.paginate(f"/repos/{repo}/actions/runs/{r['id']}/attempts/{n}/jobs", "jobs", per_page=50)
                    ]
                except httpx.HTTPError as e:  # leave jobs_fetched false: the next ingest tries this run again
                    log.warning("run %s: jobs not fetched (%s)", r["id"], e)
                    stats["skipped"] += 1
                    continue
                with conn.cursor() as cur:
                    stats["flakes_new"] += store_jobs(cur, r, raw)
                conn.commit()
            # Read logs after every page, newest flakes first, so a run that is stopped later has already named tests.
            stats["logs"] += parse_pending_logs(gh, conn, repo, max_logs - stats["logs"])
            log.info("%s runs, %s logs after %.0fs, %.0fs of it waiting for GitHub (%s calls)", stats["runs_seen"],
                     stats["logs"], time.monotonic() - start, gh.seconds, gh.calls)
    except BudgetExceeded as e:
        note = f"{workflow}; stopped early: {e}"
        log.warning(note)
        conn.rollback()
    finally:
        with conn.cursor() as cur:
            cur.execute(
                """UPDATE ingest_log SET finished_at = now(), runs_seen = %s, runs_new = %s, flakes_new = %s,
                     api_calls = %s, note = %s WHERE id = %s""",
                (stats["runs_seen"], stats["runs_new"], stats["flakes_new"], gh.calls, note, log_id),
            )
        conn.commit()
    return stats


def parse_pending_logs(gh: GitHub, conn: psycopg.Connection, repo: str, limit: int) -> int:
    with conn.cursor() as cur:
        pending = cur.execute(
            """SELECT f.failed_job_id FROM flakes f JOIN runs r ON r.id = f.run_id
               WHERE NOT f.log_parsed AND NOT f.rollup AND r.repo = %s
               ORDER BY f.failed_at DESC LIMIT %s""",
            (repo, limit),
        ).fetchall()
    done = 0
    for (job_id,) in pending:
        try:
            text = gh.text(f"/repos/{repo}/actions/jobs/{job_id}/logs")
        except BudgetExceeded:
            raise
        except Exception as e:  # logs expire or are missing: mark parsed so we don't retry forever
            log.warning("log %s: %s", job_id, e)
            text = ""
        with conn.cursor() as cur:
            for t in parse_log(text):
                cur.execute(
                    """INSERT INTO flake_tests (job_id, framework, spec, test, error, signature)
                       VALUES (%s,%s,%s,%s,%s,%s)
                       ON CONFLICT (job_id, framework, spec, test) DO UPDATE
                         SET error = EXCLUDED.error, signature = EXCLUDED.signature""",
                    (job_id, t.framework, t.spec, t.test, t.error, t.signature),
                )
            cur.execute("UPDATE flakes SET log_parsed = true WHERE failed_job_id = %s", (job_id,))
        conn.commit()
        done += 1
    return done


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(prog="flake-ledger")
    p.add_argument("--repo", default="metabase/metabase")
    p.add_argument("--workflow", default="run-tests.yml", help="workflow file name or id")
    p.add_argument("--hours", type=float, default=72, help="look-back window for completed runs")
    p.add_argument("--max-calls", type=int, default=1500)
    p.add_argument("--max-minutes", type=float, help="stop cleanly after this time; the next ingest continues")
    p.add_argument("--max-logs", type=int, default=60)
    p.add_argument("--reparse", action="store_true", help="parse stored flaky-job logs again (after a parser change)")
    a = p.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
    logging.getLogger("httpx").setLevel(logging.WARNING)

    token = os.environ.get("GITHUB_TOKEN")
    dsn = os.environ.get("INGEST_DATABASE_URL")  # read_write role; the dashboard uses a separate SELECT-only role
    if not token or not dsn:
        print("GITHUB_TOKEN and INGEST_DATABASE_URL must be set", file=sys.stderr)
        return 2
    gh = GitHub(token, max_calls=a.max_calls, max_seconds=a.max_minutes * 60 if a.max_minutes else None)
    since = datetime.now(timezone.utc) - timedelta(hours=a.hours)
    try:
        with psycopg.connect(dsn) as conn:
            if a.reparse:
                conn.execute("UPDATE flakes SET log_parsed = false WHERE NOT rollup")
                conn.commit()
            stats = ingest(gh, conn, a.repo, a.workflow, since, a.max_logs)
    finally:
        gh.close()
    log.info("done: %s, api calls %s, quota left %s", stats, gh.calls, gh.remaining)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
