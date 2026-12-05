from datetime import datetime, timedelta, timezone

from flake_ledger.detect import Job, find_flakes

T0 = datetime(2026, 12, 5, 10, tzinfo=timezone.utc)


def job(id, attempt, name, conclusion, start_min, minutes):
    s = T0 + timedelta(minutes=start_min)
    return Job(id, attempt, name, conclusion, s, s + timedelta(minutes=minutes))


def test_failed_then_passed_on_rerun_is_a_flake():
    jobs = [
        job(1, 1, "e2e / shard 3", "failure", 0, 20),
        job(2, 1, "e2e / shard 4", "success", 0, 18),
        job(3, 2, "e2e / shard 3", "success", 30, 19),
    ]
    [f] = find_flakes(jobs)
    assert (f.failed.id, f.passed.id, f.rollup) == (1, 3, False)
    assert f.wasted_s == 20 * 60
    assert f.delay_s == (49 - 20) * 60


def test_failure_never_fixed_is_not_a_flake():
    jobs = [job(1, 1, "backend", "failure", 0, 5), job(2, 2, "backend", "failure", 10, 5)]
    assert find_flakes(jobs) == []


def test_flake_on_second_attempt_fixed_on_third():
    jobs = [job(1, 1, "be", "failure", 0, 5), job(2, 2, "be", "failure", 10, 5), job(3, 3, "be", "success", 20, 5)]
    assert [(f.failed.id, f.passed.id) for f in find_flakes(jobs)] == [(1, 3), (2, 3)]


def test_short_result_job_is_marked_rollup():
    jobs = [job(1, 1, "e2e-tests / e2e-tests-result", "failure", 0, 0.2), job(2, 2, "e2e-tests / e2e-tests-result", "success", 30, 0.2)]
    [f] = find_flakes(jobs)
    assert f.rollup


def test_ambiguous_names_in_one_attempt_are_skipped():
    jobs = [
        job(1, 1, "tests / ${{ matrix.name }}", "failure", 0, 5),
        job(2, 1, "tests / ${{ matrix.name }}", "success", 0, 5),
        job(3, 2, "tests / ${{ matrix.name }}", "success", 10, 5),
    ]
    assert find_flakes(jobs) == []


def test_cancelled_is_not_a_failure():
    jobs = [job(1, 1, "be", "cancelled", 0, 5), job(2, 2, "be", "success", 10, 5)]
    assert find_flakes(jobs) == []
