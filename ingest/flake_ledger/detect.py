"""Find flaky jobs inside one workflow run.

A re-run of a GitHub Actions workflow keeps the same commit. So when a job with the same name
failed on attempt k and succeeded on a later attempt of the same run, the code did not change in
between: the failure was flaky (test, infrastructure or environment).
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from datetime import datetime

# Summary jobs that fail only because a job they depend on failed. They are kept, but marked,
# so they don't double count on the leaderboards.
ROLLUP_NAME = re.compile(r"(?:^|[\s/_-])(result|results|status|summary|all[-_ ]?green|required|check[-_ ]?status|gate)\s*$", re.I)
ROLLUP_MAX_S = 60


@dataclass(frozen=True)
class Job:
    id: int
    attempt: int
    name: str
    conclusion: str | None
    started_at: datetime | None
    completed_at: datetime | None

    @property
    def duration_s(self) -> int:
        if self.started_at and self.completed_at:
            return max(0, int((self.completed_at - self.started_at).total_seconds()))
        return 0


@dataclass(frozen=True)
class Flake:
    failed: Job
    passed: Job
    rollup: bool

    @property
    def wasted_s(self) -> int:
        return self.failed.duration_s

    @property
    def delay_s(self) -> int:
        if self.failed.completed_at and self.passed.completed_at:
            return max(0, int((self.passed.completed_at - self.failed.completed_at).total_seconds()))
        return 0


def is_rollup(job: Job) -> bool:
    return bool(ROLLUP_NAME.search(job.name)) and job.duration_s <= ROLLUP_MAX_S


def find_flakes(jobs: list[Job]) -> list[Flake]:
    by_name: dict[str, list[Job]] = {}
    for j in jobs:
        by_name.setdefault(j.name, []).append(j)
    flakes: list[Flake] = []
    for same in by_name.values():
        attempts = [j.attempt for j in same]
        if len(attempts) != len(set(attempts)):
            continue  # two jobs share a name inside one attempt (e.g. an unnamed matrix): can't pair them safely
        same.sort(key=lambda j: j.attempt)
        for i, job in enumerate(same):
            if job.conclusion != "failure":
                continue
            later_pass = next((k for k in same[i + 1 :] if k.attempt > job.attempt and k.conclusion == "success"), None)
            if later_pass is None:
                continue
            flakes.append(Flake(job, later_pass, is_rollup(job)))
    return flakes
