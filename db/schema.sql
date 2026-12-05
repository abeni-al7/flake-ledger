-- flake-ledger schema. One database can track several repositories and workflows.
-- A "flake" here is a job that failed on one attempt of a workflow run and passed on a later
-- attempt of the same run. A re-run keeps the commit, so the code did not change in between.

CREATE TABLE IF NOT EXISTS runs (
  id            bigint PRIMARY KEY,                -- GitHub run id
  repo          text        NOT NULL,              -- owner/name
  workflow_id   bigint      NOT NULL,
  workflow_name text        NOT NULL,
  run_number    integer     NOT NULL,
  head_sha      text        NOT NULL,
  head_branch   text,
  event         text        NOT NULL,
  pr_number     integer,
  attempts      integer     NOT NULL,
  conclusion    text,
  created_at    timestamptz NOT NULL,
  updated_at    timestamptz NOT NULL,
  html_url      text        NOT NULL,
  jobs_fetched  boolean     NOT NULL DEFAULT false -- false: only the run row is stored
);
CREATE INDEX IF NOT EXISTS runs_repo_created_idx ON runs (repo, created_at DESC);

CREATE TABLE IF NOT EXISTS jobs (
  id           bigint PRIMARY KEY,                 -- GitHub job id (unique per attempt)
  run_id       bigint      NOT NULL REFERENCES runs (id) ON DELETE CASCADE,
  attempt      integer     NOT NULL,
  name         text        NOT NULL,
  conclusion   text,
  started_at   timestamptz,
  completed_at timestamptz,
  duration_s   integer,
  html_url     text        NOT NULL
);
CREATE INDEX IF NOT EXISTS jobs_run_idx ON jobs (run_id, name, attempt);

-- One row per failed job attempt that a later attempt of the same job turned green.
CREATE TABLE IF NOT EXISTS flakes (
  failed_job_id  bigint PRIMARY KEY REFERENCES jobs (id) ON DELETE CASCADE,
  passed_job_id  bigint      NOT NULL REFERENCES jobs (id) ON DELETE CASCADE,
  run_id         bigint      NOT NULL REFERENCES runs (id) ON DELETE CASCADE,
  job_name       text        NOT NULL,
  rollup         boolean     NOT NULL,             -- a summary job that only failed because a child failed
  wasted_s       integer     NOT NULL,             -- runner time of the failed attempt
  delay_s        integer     NOT NULL,             -- failed attempt done -> passing attempt done
  failed_at      timestamptz NOT NULL,
  log_parsed     boolean     NOT NULL DEFAULT false
);
CREATE INDEX IF NOT EXISTS flakes_failed_at_idx ON flakes (failed_at DESC);

-- Failing tests found in the log of a flaky job attempt.
CREATE TABLE IF NOT EXISTS flake_tests (
  id          bigserial PRIMARY KEY,
  job_id      bigint NOT NULL REFERENCES flakes (failed_job_id) ON DELETE CASCADE,
  framework   text   NOT NULL,                     -- cypress | jest | clojure | playwright
  spec        text,                                -- file or namespace
  test        text   NOT NULL,
  error       text   NOT NULL,                     -- first error line, as logged (trimmed)
  signature   text   NOT NULL,                     -- normalized error, used to group look-alike failures
  UNIQUE NULLS NOT DISTINCT (job_id, framework, spec, test)
);
CREATE INDEX IF NOT EXISTS flake_tests_test_idx ON flake_tests (framework, spec, test);
CREATE INDEX IF NOT EXISTS flake_tests_sig_idx ON flake_tests (signature);

CREATE TABLE IF NOT EXISTS ingest_log (
  id          bigserial PRIMARY KEY,
  started_at  timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  repo        text NOT NULL,
  runs_seen   integer NOT NULL DEFAULT 0,
  runs_new    integer NOT NULL DEFAULT 0,
  flakes_new  integer NOT NULL DEFAULT 0,
  api_calls   integer NOT NULL DEFAULT 0,
  note        text
);

-- Read-only role for the dashboard: SELECT only, nothing else.
-- CREATE ROLE ledger_reader LOGIN PASSWORD '...';  (created through the Neon console/API)
-- GRANT USAGE ON SCHEMA public TO ledger_reader;
-- GRANT SELECT ON ALL TABLES IN SCHEMA public TO ledger_reader;
