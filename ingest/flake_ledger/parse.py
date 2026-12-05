"""Find failing tests in a GitHub Actions job log and give each failure a stable error signature.

Supported output formats: Cypress (spec reporter), Jest, clojure.test (as used by Metabase's
backend and driver tests) and Playwright. Unknown formats return no tests; the job is still
counted as a flaky job.
"""

from __future__ import annotations

import hashlib
import re
from dataclasses import dataclass

ANSI = re.compile(r"\x1b\[[0-9;?]*[A-Za-z]|\[(?:\d{1,3}(?:;\d{1,3})*)?m")
TIMESTAMP = re.compile(r"^\ufeff?\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z ?")
MAX_ERROR = 300


@dataclass(frozen=True)
class TestFailure:
    framework: str
    spec: str | None
    test: str
    error: str

    @property
    def signature(self) -> str:
        return signature(self.error)


def clean(log: str) -> list[str]:
    """Strip the timestamp GitHub adds to every line and ANSI colour codes."""
    return [ANSI.sub("", TIMESTAMP.sub("", line)).rstrip() for line in log.splitlines()]


# ---------- error signatures ----------

_SIG_RULES: list[tuple[re.Pattern[str], str]] = [
    (re.compile(r"https?://\S+"), "<url>"),
    (re.compile(r"@[0-9a-f]{5,}\b", re.I), "@<obj>"),                       # JVM object ids: Fn@8df2d4f
    (re.compile(r"\b\d{4}-\d\d-\d\dT[\d:.]+Z?(?:\[\w+\])?"), "<time>"),
    (re.compile(r"\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b", re.I), "<uuid>"),
    (re.compile(r"\b[0-9a-f]{12,}\b", re.I), "<hex>"),
    (re.compile(r"\b\d+(?:\.\d+)?(?:ms|s)\b"), "<dur>"),
    (re.compile(r"\d+"), "<n>"),
    (re.compile(r"\s+"), " "),
]


def normalize_error(error: str) -> str:
    s = error.strip()
    for pattern, repl in _SIG_RULES:
        s = pattern.sub(repl, s)
    return s[:MAX_ERROR]


def signature(error: str) -> str:
    """Errors that differ only in numbers, ids, timings or URLs share a signature."""
    return hashlib.sha1(normalize_error(error).encode()).hexdigest()[:12]


def _trim(s: str) -> str:
    s = " ".join(s.split())
    return s if len(s) <= MAX_ERROR else s[: MAX_ERROR - 1] + "…"


# ---------- Cypress ----------

CY_RUNNING = re.compile(r"Running:\s+(\S+\.(?:cy\.)?(?:spec\.)?[jt]sx?)")
CY_FAILING = re.compile(r"^\s*(\d+) failing\s*$")
CY_CRASH = re.compile(r"Renderer process just crashed|browser process just crashed|We detected that the .* process just crashed", re.I)
CY_ITEM = re.compile(r"^\s{0,4}(\d+)\) (.+?)\s*$")
ERRORISH = re.compile(
    r"^\s*((?:[A-Z]\w*)?(?:Error|Exception)\b.*"
    r"|(?:[a-z_][\w$]*\.)+[A-Z][\w$]*(?:Error|Exception|Failure)\b.*"  # JVM: java.util.concurrent.TimeoutException: ...
    r"|Timed out .*|expected .*|AssertionError.*)"
)


def parse_cypress(lines: list[str]) -> list[TestFailure]:
    out: list[TestFailure] = []
    spec: str | None = None
    i = 0
    while i < len(lines):
        line = lines[i]
        m = CY_RUNNING.search(line)
        if m:
            spec = m.group(1)
        if CY_CRASH.search(line):
            # Cypress fails the whole spec without a test title when the browser crashes.
            out.append(TestFailure("cypress", spec, "(whole spec: browser crashed)", _trim(line.strip())))
        if CY_FAILING.match(line):
            i += 1
            while i < len(lines):
                item = CY_ITEM.match(lines[i])
                if not item:
                    if lines[i].strip().startswith(("(Results)", "(Screenshots)", "(Video)", "Running:")):
                        break
                    i += 1
                    continue
                # "1) suite > sub" then the test title on the following indented lines, ending with ":"
                title_parts = [item.group(2).strip()]
                j = i + 1
                while j < len(lines) and lines[j].strip() and not ERRORISH.match(lines[j]):
                    title_parts.append(lines[j].strip().rstrip(":"))
                    j += 1
                    if len(title_parts) > 6:
                        break
                error = ""
                while j < len(lines) and j < i + 40:
                    em = ERRORISH.match(lines[j])
                    if em:
                        error = em.group(1)
                        break
                    j += 1
                test = " > ".join(p for p in title_parts if p)
                out.append(TestFailure("cypress", spec, _trim(test), _trim(error or "unknown error")))
                i = j
            continue
        i += 1
    return _dedupe(out)


# ---------- Jest ----------

JEST_HEAD = re.compile(r"^\s*● (.+? › .+?)\s*$")
JEST_FILE = re.compile(r"^\s*FAIL\s+(?:\S+\s+)?(\S+\.(?:test|spec|unit\.spec)\.[jt]sx?)\b")


def parse_jest(lines: list[str]) -> list[TestFailure]:
    out: list[TestFailure] = []
    spec: str | None = None
    for i, line in enumerate(lines):
        f = JEST_FILE.match(line)
        if f:
            spec = f.group(1)
            continue
        h = JEST_HEAD.match(line)
        if not h:
            continue
        error = ""
        for nxt in lines[i + 1 : i + 25]:
            s = nxt.strip()
            if s and not s.startswith(("at ", "●")):
                error = s
                break
        out.append(TestFailure("jest", spec, _trim(h.group(1)), _trim(error or "unknown error")))
    return _dedupe(out)


# ---------- clojure.test ----------

# "FAIL in metabase.driver.impl-test/some-test (impl_test.clj:111)" (older clojure.test wraps the name in brackets)
CLJ_HEAD = re.compile(r"^\s*(FAIL|ERROR) in \(?([^\s()]+)\)? \(([^)]+?)(?::\d+)?\)")


def parse_clojure(lines: list[str]) -> list[TestFailure]:
    out: list[TestFailure] = []
    for i, line in enumerate(lines):
        m = CLJ_HEAD.match(line)
        if not m:
            continue
        kind, name, _file = m.groups()
        ns, _, test = name.rpartition("/")
        error = ""
        context: list[str] = []
        for nxt in lines[i + 1 : i + 30]:
            s = nxt.strip()
            if not s:
                continue
            if CLJ_HEAD.match(nxt):
                break
            if s.startswith(("expected:", "actual:", "diff:")) or ERRORISH.match(s) or s.startswith("clojure.lang."):
                error = s
                break
            if len(context) < 2:
                context.append(s)
        error = error or (context[0] if context else kind.lower())
        out.append(TestFailure("clojure", ns or None, _trim(test or name), _trim(f"{kind}: {error}")))
    return _dedupe(out)


# ---------- Playwright ----------

PW_HEAD = re.compile(r"^\s*\d+\) \[[^\]]+\] › (\S+?):\d+:\d+ › (.+?)\s*(?:─+)?$")


def parse_playwright(lines: list[str]) -> list[TestFailure]:
    out: list[TestFailure] = []
    for i, line in enumerate(lines):
        m = PW_HEAD.match(line)
        if not m:
            continue
        error = ""
        for nxt in lines[i + 1 : i + 25]:
            em = ERRORISH.match(nxt)
            if em:
                error = em.group(1)
                break
        out.append(TestFailure("playwright", m.group(1), _trim(m.group(2)), _trim(error or "unknown error")))
    return _dedupe(out)


def _dedupe(items: list[TestFailure]) -> list[TestFailure]:
    seen: set[tuple[str, str | None, str]] = set()
    out = []
    for t in items:
        key = (t.framework, t.spec, t.test)
        if key not in seen:
            seen.add(key)
            out.append(t)
    return out


def parse_log(log: str) -> list[TestFailure]:
    lines = clean(log)
    found: list[TestFailure] = []
    for parser in (parse_cypress, parse_jest, parse_clojure, parse_playwright):
        found.extend(parser(lines))
    return found
