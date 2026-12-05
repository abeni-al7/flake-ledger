// Pure aggregation for the ledger: turns flake occurrences into line scores. No I/O here, so it is unit tested.
import { createHash } from "node:crypto";

export const DAYS = 7;

export interface Occurrence {
  jobId: number;
  runId: number;
  runNumber: number;
  prNumber: number | null;
  headBranch: string | null;
  attempt: number;
  jobName: string;
  failedAt: Date;
  wastedS: number;
  delayS: number;
  jobUrl: string;
  runUrl: string;
  // null when the log gave no recognisable test (setup failures, unknown formats)
  framework: string | null;
  spec: string | null;
  test: string | null;
  error: string | null;
  signature: string | null;
  testsInJob: number; // how many failing tests the job log had; cost is split between them
}

export interface DayCols {
  /** ISO dates, oldest first, today (UTC) last */
  days: string[];
  /** first day with data; days before it are shown as "no data" */
  since: string | null;
}

export interface LineScore {
  byDay: number[]; // flakes per day
  flakes: number;
  runnerMin: number;
  waitMin: number;
}

export interface TestRow extends LineScore {
  key: string;
  framework: string;
  spec: string | null;
  test: string;
  firstSeen: Date;
  lastSeen: Date;
  signatures: string[];
  lastError: string;
}

export interface JobRow extends LineScore {
  name: string;
  withTests: number; // flakes whose log named at least one test
}

export interface SignatureRow {
  signature: string;
  error: string;
  count: number;
  tests: { key: string; label: string }[];
  frameworks: string[];
  lastSeen: Date;
}

export function dayColumns(now: Date, firstData: Date | null): DayCols {
  const end = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const days = Array.from({ length: DAYS }, (_, i) => new Date(end - (DAYS - 1 - i) * 86_400_000).toISOString().slice(0, 10));
  return { days, since: firstData ? firstData.toISOString().slice(0, 10) : null };
}

export const dayOf = (d: Date) => d.toISOString().slice(0, 10);

export function testKey(framework: string, spec: string | null, test: string): string {
  return createHash("sha1").update(`${framework}\u0000${spec ?? ""}\u0000${test}`).digest("hex").slice(0, 12);
}

function empty(): LineScore {
  return { byDay: Array(DAYS).fill(0), flakes: 0, runnerMin: 0, waitMin: 0 };
}

function add(ls: LineScore, cols: DayCols, at: Date, runnerS: number, waitS: number) {
  const i = cols.days.indexOf(dayOf(at));
  if (i >= 0) ls.byDay[i] += 1;
  ls.flakes += 1;
  ls.runnerMin += runnerS / 60;
  ls.waitMin += waitS / 60;
}

/** One row per failing test, ranked by runner minutes lost. A job with N failing tests gives each 1/N of its cost. */
export function testRows(occ: Occurrence[], cols: DayCols): TestRow[] {
  const rows = new Map<string, TestRow>();
  for (const o of occ) {
    if (!o.framework || !o.test) continue;
    const key = testKey(o.framework, o.spec, o.test);
    let r = rows.get(key);
    if (!r) {
      r = { ...empty(), key, framework: o.framework, spec: o.spec, test: o.test, firstSeen: o.failedAt, lastSeen: o.failedAt, signatures: [], lastError: o.error ?? "" };
      rows.set(key, r);
    }
    const share = Math.max(1, o.testsInJob);
    add(r, cols, o.failedAt, o.wastedS / share, o.delayS / share);
    if (o.failedAt < r.firstSeen) r.firstSeen = o.failedAt;
    if (o.failedAt >= r.lastSeen) {
      r.lastSeen = o.failedAt;
      r.lastError = o.error ?? r.lastError;
    }
    if (o.signature && !r.signatures.includes(o.signature)) r.signatures.push(o.signature);
  }
  return [...rows.values()].sort((a, b) => b.runnerMin - a.runnerMin || b.flakes - a.flakes);
}

/** One row per job name. Occurrences come one per (job, test), so a job is counted once per job id. */
export function jobRows(occ: Occurrence[], cols: DayCols): JobRow[] {
  const rows = new Map<string, JobRow>();
  const seen = new Set<number>();
  for (const o of occ) {
    if (seen.has(o.jobId)) continue;
    seen.add(o.jobId);
    let r = rows.get(o.jobName);
    if (!r) {
      r = { ...empty(), name: o.jobName, withTests: 0 };
      rows.set(o.jobName, r);
    }
    add(r, cols, o.failedAt, o.wastedS, o.delayS);
    if (o.test) r.withTests += 1;
  }
  return [...rows.values()].sort((a, b) => b.runnerMin - a.runnerMin || b.flakes - a.flakes);
}

export function signatureRows(occ: Occurrence[]): SignatureRow[] {
  const rows = new Map<string, SignatureRow>();
  for (const o of occ) {
    if (!o.signature || !o.framework || !o.test) continue;
    let r = rows.get(o.signature);
    if (!r) {
      r = { signature: o.signature, error: o.error ?? "", count: 0, tests: [], frameworks: [], lastSeen: o.failedAt };
      rows.set(o.signature, r);
    }
    r.count += 1;
    const key = testKey(o.framework, o.spec, o.test);
    if (!r.tests.some((t) => t.key === key)) r.tests.push({ key, label: o.test });
    if (!r.frameworks.includes(o.framework)) r.frameworks.push(o.framework);
    if (o.failedAt > r.lastSeen) r.lastSeen = o.failedAt;
  }
  return [...rows.values()].sort((a, b) => b.tests.length - a.tests.length || b.count - a.count);
}

export interface RunDay {
  day: string;
  runs: number;
  reruns: number;
}

export interface Totals {
  rerunRate: LineScore & { byDayPct: (number | null)[]; pct: number | null; runs: number; reruns: number };
  flakyJobs: LineScore;
  runnerHours: number[];
  runnerHoursTotal: number;
  waitHours: number[];
  waitHoursTotal: number;
}

/** Totals board. Wait is counted once per run (the longest delay in that run), not once per job. */
export function totals(occ: Occurrence[], runDays: RunDay[], cols: DayCols): Totals {
  const jobs = jobRows(occ, cols);
  const flakyJobs = empty();
  for (const j of jobs) {
    flakyJobs.flakes += j.flakes;
    flakyJobs.runnerMin += j.runnerMin;
    j.byDay.forEach((v, i) => (flakyJobs.byDay[i] += v));
  }
  const runnerHours = Array(DAYS).fill(0);
  const waitByRun = new Map<number, { at: Date; s: number }>();
  const seen = new Set<number>();
  for (const o of occ) {
    if (seen.has(o.jobId)) continue;
    seen.add(o.jobId);
    const i = cols.days.indexOf(dayOf(o.failedAt));
    if (i >= 0) runnerHours[i] += o.wastedS / 3600;
    const w = waitByRun.get(o.runId);
    if (!w || o.delayS > w.s) waitByRun.set(o.runId, { at: o.failedAt, s: o.delayS });
  }
  const waitHours = Array(DAYS).fill(0);
  for (const w of waitByRun.values()) {
    const i = cols.days.indexOf(dayOf(w.at));
    if (i >= 0) waitHours[i] += w.s / 3600;
  }
  const byDayRuns = cols.days.map((d) => runDays.find((r) => r.day === d) ?? { day: d, runs: 0, reruns: 0 });
  const runs = byDayRuns.reduce((s, r) => s + r.runs, 0);
  const reruns = byDayRuns.reduce((s, r) => s + r.reruns, 0);
  return {
    rerunRate: {
      ...empty(),
      byDay: byDayRuns.map((r) => r.reruns),
      byDayPct: byDayRuns.map((r) => (r.runs ? (100 * r.reruns) / r.runs : null)),
      pct: runs ? (100 * reruns) / runs : null,
      runs,
      reruns,
    },
    flakyJobs,
    runnerHours,
    runnerHoursTotal: runnerHours.reduce((a, b) => a + b, 0),
    waitHours,
    waitHoursTotal: waitHours.reduce((a, b) => a + b, 0),
  };
}

/** Matrix and shard names repeat the same job; "Java 25 OSS App DB Tests (Part 3)" -> group label without the part. */
export function shortJob(name: string): string {
  return name.replace(/^[\w-]+ \/ /, "");
}
