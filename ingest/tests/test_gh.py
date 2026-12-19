import pytest

from flake_ledger.gh import BudgetExceeded, GitHub


def test_time_budget_stops_before_the_next_call():
    gh = GitHub("token", max_seconds=0)
    with pytest.raises(BudgetExceeded, match="time budget"):
        gh.get("/rate_limit")
    assert gh.calls == 0
    gh.close()


def test_call_budget_stops_before_the_next_call():
    gh = GitHub("token", max_calls=0)
    with pytest.raises(BudgetExceeded, match="call budget"):
        gh.get("/rate_limit")
    gh.close()
