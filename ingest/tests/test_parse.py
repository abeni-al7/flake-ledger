from pathlib import Path

from flake_ledger.parse import clean, normalize_error, parse_log, signature

FIX = Path(__file__).parent / "fixtures"


def only(name):
    found = parse_log((FIX / name).read_text())
    assert len(found) == 1, found
    return found[0]


def test_clean_strips_github_timestamps_and_ansi():
    assert clean("2026-12-05T00:26:08.4872101Z \x1b[31m  1 failing\x1b[0m") == ["  1 failing"]


def test_cypress_failure_has_spec_full_title_and_error():
    t = only("cypress.log")
    assert t.framework == "cypress"
    assert t.spec == "sharing/subscriptions.cy.spec.ts"
    assert t.test.startswith("scenarios > dashboard > subscriptions")
    assert t.test.endswith("should have a list of the default parameters applied to the subscription")
    assert t.error.startswith("CypressError: `cy.within()` can only be called on a single element")


def test_jest_failure_with_project_prefix():
    t = only("jest_unit.log")
    assert t.framework == "jest"
    assert t.spec.endswith("GeneralSettingsPage.unit.spec.tsx")
    assert t.test == "GeneralSettingsPage › should render a GeneralSettingsPage"
    assert t.error.startswith("TestingLibraryElementError")


def test_clojure_failure_without_brackets_is_deduped_per_test():
    t = only("clojure_backend.log")  # the log has two FAIL lines for the same test
    assert (t.framework, t.spec, t.test) == ("clojure", "metabase.driver.impl-test", "driver-multimethods-in-changelog-test")
    assert t.error == "FAIL: expected: (contains? m :added)"


def test_clojure_driver_failure():
    t = only("clojure_driver.log")
    assert t.spec == "metabase-enterprise.database-routing.e2e-test"
    assert t.test == "db-routing-e2e-test"
    assert t.error.startswith("FAIL: expected:")


def test_unknown_log_gives_no_tests():
    assert parse_log("Setting up runner\nError: Process completed with exit code 137.\n") == []


def test_signature_ignores_numbers_ids_times_and_urls():
    a = "Timed out retrying after 4000ms: expected <div#card-123> at https://x/1 Fn@8df2d4f 2026-12-05T00:26:08.48Z"
    b = "Timed out retrying after 10000ms: expected <div#card-9> at https://y/2 Fn@77fdf69b 2026-11-01T10:00:00Z"
    assert signature(a) == signature(b)
    assert "<dur>" in normalize_error(a)


def test_signature_keeps_different_errors_apart():
    assert signature("CypressError: cy.within() needs one element") != signature("AssertionError: expected 1 to equal 2")


def test_cypress_browser_crash_fails_the_spec():
    t = only("cypress_crash.log")
    assert (t.framework, t.spec, t.test) == ("cypress", "sharing/subscriptions.cy.spec.ts", "(whole spec: browser crashed)")
    assert "Renderer process just crashed" in t.error


def test_clojure_uncaught_exception_reports_the_exception():
    t = only("clojure_error.log")
    assert (t.spec, t.test) == ("metabase.util.queue-test", "bounded-transfer-queue-test")
    assert t.error == "ERROR: java.util.concurrent.TimeoutException: Timed out after 5.0 s"
