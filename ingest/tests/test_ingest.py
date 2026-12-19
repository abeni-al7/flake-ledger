"""Runs the ingest against a real Postgres with a fake GitHub. Skipped when TEST_DATABASE_URL is not set."""

import os
from datetime import datetime, timezone
from pathlib import Path

import psycopg
import pytest

from flake_ledger.gh import BudgetExceeded
from flake_ledger.ingest import ingest

DSN = os.environ.get("TEST_DATABASE_URL")
pytestmark = pytest.mark.skipif(not DSN, reason="TEST_DATABASE_URL is not set")

ROOT = Path(__file__).parents[2]
CYPRESS_LOG = (Path(__file__).parent / "fixtures" / "cypress.log").read_text()
SINCE = datetime(2026, 12, 1, tzinfo=timezone.utc)
JOBS = 150  # jobs in one attempt of a re-run


@pytest.fixture
def conn():
    with psycopg.connect(DSN) as c:
        c.execute("DROP SCHEMA IF EXISTS flake_test CASCADE")
        c.execute("CREATE SCHEMA flake_test")
        c.execute("SET search_path TO flake_test")
        c.execute((ROOT / "db" / "schema.sql").read_text())
        c.commit()
        yield c
        c.rollback()
        c.execute("DROP SCHEMA flake_test CASCADE")


def run(run_id, attempt=1):
    return {
        "id": run_id, "workflow_id": 1, "name": "Run tests", "run_number": run_id, "head_sha": "abc",
        "head_branch": "master", "event": "push", "pull_requests": [], "run_attempt": attempt, "conclusion": "success",
        "created_at": "2026-12-05T10:00:00Z", "updated_at": "2026-12-05T11:00:00Z", "html_url": "https://example.test/run",
    }


def jobs(run_id, attempt):
    """Job 0 fails on attempt 1 and passes on attempt 2. All other jobs pass."""
    return [
        {
            "id": run_id * 10_000 + attempt * 1_000 + i, "run_attempt": attempt, "name": f"job {i}",
            "conclusion": "failure" if i == 0 and attempt == 1 else "success",
            "started_at": f"2026-12-05T1{attempt}:00:00Z", "completed_at": f"2026-12-05T1{attempt}:10:00Z",
            "html_url": "https://example.test/job",
        }
        for i in range(JOBS)
    ]


class FakeGitHub:
    def __init__(self, runs, fail_at_run=None):
        self.runs, self.fail_at_run = runs, fail_at_run
        self.calls, self.seconds = 0, 0.0
        self.job_lists, self.logs = [], []

    def paginate(self, path, key, params=None, per_page=100):
        if key == "workflow_runs":
            yield from self.runs
            return
        parts = path.split("/")
        run_id, attempt = int(parts[6]), int(parts[8])
        if run_id == self.fail_at_run:
            raise BudgetExceeded("call budget used")
        self.job_lists.append((run_id, attempt))
        yield from jobs(run_id, attempt)

    def text(self, path):
        self.logs.append(int(path.split("/")[6]))
        return CYPRESS_LOG


def count(conn, sql):
    return conn.execute(sql).fetchone()[0]


def go(conn, gh, max_logs=40):
    return ingest(gh, conn, "o/r", "run-tests.yml", SINCE, max_logs)


def test_stores_runs_jobs_flakes_and_failing_tests(conn):
    stats = go(conn, FakeGitHub([run(1), run(2, attempt=2), run(3)]))
    assert stats == {"runs_seen": 3, "runs_new": 3, "flakes_new": 1, "logs": 1, "skipped": 0}
    assert count(conn, "SELECT count(*) FROM jobs") == 2 * JOBS
    assert count(conn, "SELECT count(*) FROM flakes WHERE log_parsed") == 1
    assert count(conn, "SELECT count(*) FROM flake_tests") == 1


def test_second_ingest_fetches_nothing_until_the_run_is_rerun_again(conn):
    go(conn, FakeGitHub([run(1), run(2, attempt=2)]))
    again = FakeGitHub([run(1), run(2, attempt=2)])
    assert go(conn, again)["runs_new"] == 0
    assert again.job_lists == [] and again.logs == []

    late = FakeGitHub([run(1, attempt=2), run(2, attempt=2)])  # run 1 was re-run after the first ingest
    assert go(conn, late)["flakes_new"] == 1
    assert late.job_lists == [(1, 1), (1, 2)]


def test_ingest_stopped_on_the_second_page_keeps_the_tests_of_the_first(conn):
    runs = [run(1, attempt=2)] + [run(i) for i in range(2, 101)] + [run(101, attempt=2)]
    go(conn, FakeGitHub(runs, fail_at_run=101))
    assert count(conn, "SELECT count(*) FROM flake_tests") == 1
    assert count(conn, "SELECT count(*) FROM runs WHERE attempts > 1 AND NOT jobs_fetched") == 1

    assert go(conn, FakeGitHub(runs))["flakes_new"] == 1  # the next ingest picks up the run that was left


def test_log_limit_counts_all_pages(conn):
    runs = [run(i, attempt=2 if i in (1, 2, 101) else 1) for i in range(1, 102)]
    assert go(conn, FakeGitHub(runs), max_logs=2)["logs"] == 2


def test_single_statements_do_not_grow_with_the_number_of_jobs(conn, monkeypatch):
    """Every single execute is a network round trip, so 300 jobs must not mean 300 of them."""
    statements = []
    real = psycopg.Cursor.execute
    monkeypatch.setattr(psycopg.Cursor, "execute", lambda self, *a, **k: statements.append(a) or real(self, *a, **k))
    go(conn, FakeGitHub([run(1, attempt=2)]))
    assert len(statements) < 20
