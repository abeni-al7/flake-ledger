import "server-only";
import { neon } from "@neondatabase/serverless";
import type { Occurrence, RunDay } from "./ledger";

// SELECT-only role (ledger_reader). The ingester writes with a different role.
const sql = neon(process.env.DATABASE_URL!);

export const REPO = "metabase/metabase";
export const WORKFLOW = "Run tests";
export const WORKFLOW_FILE = "run-tests.yml";

type Row = Record<string, unknown>;

function toOcc(r: Row): Occurrence {
  return {
    jobId: Number(r.job_id),
    runId: Number(r.run_id),
    runNumber: Number(r.run_number),
    prNumber: r.pr_number == null ? null : Number(r.pr_number),
    headBranch: (r.head_branch as string) ?? null,
    attempt: Number(r.attempt),
    jobName: r.job_name as string,
    failedAt: new Date(r.failed_at as string),
    wastedS: Number(r.wasted_s),
    delayS: Number(r.delay_s),
    jobUrl: r.job_url as string,
    runUrl: r.run_url as string,
    framework: (r.framework as string) ?? null,
    spec: (r.spec as string) ?? null,
    test: (r.test as string) ?? null,
    error: (r.error as string) ?? null,
    signature: (r.signature as string) ?? null,
    testsInJob: Number(r.tests_in_job ?? 0),
  };
}

/** Every non-rollup flake since `since`, one row per failing test (or one row with null test). */
export async function occurrences(since: Date): Promise<Occurrence[]> {
  const rows = (await sql`
    SELECT f.failed_job_id AS job_id, f.run_id, r.run_number, r.pr_number, r.head_branch, j.attempt, f.job_name,
           f.failed_at, f.wasted_s, f.delay_s, j.html_url AS job_url, r.html_url AS run_url,
           t.framework, t.spec, t.test, t.error, t.signature,
           count(t.id) OVER (PARTITION BY f.failed_job_id) AS tests_in_job
    FROM flakes f
    JOIN jobs j ON j.id = f.failed_job_id
    JOIN runs r ON r.id = f.run_id
    LEFT JOIN flake_tests t ON t.job_id = f.failed_job_id
    WHERE NOT f.rollup AND r.repo = ${REPO} AND f.failed_at >= ${since.toISOString()}
    ORDER BY f.failed_at DESC`) as Row[];
  return rows.map(toOcc);
}

/** All occurrences of one test (any time), newest first. */
export async function testOccurrences(framework: string, spec: string | null, test: string): Promise<Occurrence[]> {
  const rows = (await sql`
    SELECT f.failed_job_id AS job_id, f.run_id, r.run_number, r.pr_number, r.head_branch, j.attempt, f.job_name,
           f.failed_at, f.wasted_s, f.delay_s, j.html_url AS job_url, r.html_url AS run_url,
           t.framework, t.spec, t.test, t.error, t.signature,
           (SELECT count(*) FROM flake_tests x WHERE x.job_id = f.failed_job_id) AS tests_in_job
    FROM flake_tests t
    JOIN flakes f ON f.failed_job_id = t.job_id
    JOIN jobs j ON j.id = f.failed_job_id
    JOIN runs r ON r.id = f.run_id
    WHERE t.framework = ${framework} AND t.spec IS NOT DISTINCT FROM ${spec} AND t.test = ${test}
    ORDER BY f.failed_at DESC
    LIMIT 200`) as Row[];
  return rows.map(toOcc);
}

/** Distinct tests, for resolving a /tests/[key] URL back to its identity. */
export async function allTests(): Promise<{ framework: string; spec: string | null; test: string }[]> {
  return (await sql`SELECT DISTINCT framework, spec, test FROM flake_tests`) as { framework: string; spec: string | null; test: string }[];
}

export async function runDays(since: Date): Promise<RunDay[]> {
  const rows = (await sql`
    SELECT to_char(date_trunc('day', created_at AT TIME ZONE 'UTC'), 'YYYY-MM-DD') AS day,
           count(*)::int AS runs, count(*) FILTER (WHERE attempts > 1)::int AS reruns
    FROM runs WHERE repo = ${REPO} AND created_at >= ${since.toISOString()}
    GROUP BY 1 ORDER BY 1`) as Row[];
  return rows.map((r) => ({ day: r.day as string, runs: Number(r.runs), reruns: Number(r.reruns) }));
}

export interface Coverage {
  firstRun: Date | null;
  lastIngest: Date | null;
  runs: number;
  rerunRuns: number;
  pendingJobs: number;
  flakes: number;
  rollups: number;
  parsed: number;
  withTests: number;
}

export async function coverage(): Promise<Coverage> {
  const [r] = (await sql`
    SELECT (SELECT min(created_at) FROM runs WHERE repo = ${REPO}) AS first_run,
           (SELECT max(finished_at) FROM ingest_log WHERE repo = ${REPO}) AS last_ingest,
           (SELECT count(*) FROM runs WHERE repo = ${REPO})::int AS runs,
           (SELECT count(*) FROM runs WHERE repo = ${REPO} AND attempts > 1)::int AS rerun_runs,
           (SELECT count(*) FROM runs WHERE repo = ${REPO} AND attempts > 1 AND NOT jobs_fetched)::int AS pending_jobs,
           (SELECT count(*) FROM flakes WHERE NOT rollup)::int AS flakes,
           (SELECT count(*) FROM flakes WHERE rollup)::int AS rollups,
           (SELECT count(*) FROM flakes WHERE NOT rollup AND log_parsed)::int AS parsed,
           (SELECT count(DISTINCT job_id) FROM flake_tests)::int AS with_tests`) as Row[];
  return {
    firstRun: r.first_run ? new Date(r.first_run as string) : null,
    lastIngest: r.last_ingest ? new Date(r.last_ingest as string) : null,
    runs: Number(r.runs),
    rerunRuns: Number(r.rerun_runs),
    pendingJobs: Number(r.pending_jobs),
    flakes: Number(r.flakes),
    rollups: Number(r.rollups),
    parsed: Number(r.parsed),
    withTests: Number(r.with_tests),
  };
}

export async function recentIngests(): Promise<{ startedAt: Date; finishedAt: Date | null; runsSeen: number; flakesNew: number; apiCalls: number; note: string | null }[]> {
  const rows = (await sql`
    SELECT started_at, finished_at, runs_seen, flakes_new, api_calls, note
    FROM ingest_log WHERE repo = ${REPO} ORDER BY id DESC LIMIT 8`) as Row[];
  return rows.map((r) => ({
    startedAt: new Date(r.started_at as string),
    finishedAt: r.finished_at ? new Date(r.finished_at as string) : null,
    runsSeen: Number(r.runs_seen),
    flakesNew: Number(r.flakes_new),
    apiCalls: Number(r.api_calls),
    note: (r.note as string) ?? null,
  }));
}
