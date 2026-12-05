# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
Primary: an engineer on Metabase's team (or any team with a large GitHub Actions test suite) who opens the live link
from a job application for a CI Engineer role and has two or three minutes to judge whether the applicant can own CI
health: find flaky jobs and tests, measure their cost, and say what to fix first.
Secondary: a CI owner who opens it each morning to see what flaked since yesterday and which failures share a cause.

## Product Purpose
flake-ledger reads a public repository's GitHub Actions history and keeps a ledger of flakes: jobs that failed on one
attempt of a workflow run and passed on a re-run of the same commit. For each flake it parses the job log to find the
failing test (Cypress, Jest, clojure.test, Playwright), groups failures that share an error signature, and adds up the
runner time and the waiting time that re-runs cost. Success: a reviewer sees real Metabase data, the most expensive
flaky tests at the top with links to the exact run and log, and trusts the numbers because the method is stated.

## Positioning
GitHub shows runs one at a time and forgets that a red run turned green after a re-run. flake-ledger keeps that
memory across runs, ranks by cost (runner minutes and minutes a developer waited), and links every number to the
run on GitHub. It is read-only and needs no access beyond the public API.

## Operating Context
Data: metabase/metabase, workflow "Run tests" (run-tests.yml), refreshed by a scheduled GitHub Actions job in the
flake-ledger repo. Neon Postgres stores runs, jobs, flakes and parsed test failures; the dashboard reads through a
SELECT-only role. No login, no user data, no AI.

## Capabilities and Constraints
- Python ingester (httpx, psycopg), pytest with real log fixtures, scheduled in GitHub Actions with a call budget.
- Next.js App Router on Vercel, server components reading Neon; every row links to GitHub.
- Only runs that were re-run cost extra API calls; logs are fetched once per flaky job.

## Evidence on Hand
- Real data from the ingest; counts depend on the window (7 days at launch).
- No users or customers; never imply them. Not affiliated with Metabase: say so on the page.

## Product Principles
1. Cost first: rank by minutes lost, not by how scary a failure looks.
2. Every number links to its source run, job and log line.
3. State the method and its limits (re-run based; Cypress in-run retries are not seen).
4. Dense and calm: a tool for people who read CI logs all day.
