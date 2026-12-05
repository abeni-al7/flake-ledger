import assert from "node:assert/strict";
import { test } from "node:test";
import { dayColumns, jobRows, signatureRows, testKey, testRows, totals, type Occurrence } from "../lib/ledger";

const NOW = new Date("2026-12-05T17:00:00Z");
const cols = dayColumns(NOW, new Date("2026-12-02T14:00:00Z"));

function occ(p: Partial<Occurrence>): Occurrence {
  return {
    jobId: 1, runId: 10, runNumber: 100, prNumber: null, headBranch: null, attempt: 1, jobName: "e2e / shard 1",
    failedAt: new Date("2026-12-05T10:00:00Z"), wastedS: 600, delayS: 1200, jobUrl: "j", runUrl: "r",
    framework: "cypress", spec: "a.cy.spec.ts", test: "suite > works", error: "CypressError: x", signature: "s1",
    testsInJob: 1, ...p,
  };
}

test("seven UTC day columns ending today, data start recorded", () => {
  assert.deepEqual(cols.days, ["2026-11-29", "2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05"]);
  assert.equal(cols.since, "2026-12-02");
});

test("a job with two failing tests splits its runner minutes between them", () => {
  const rows = testRows(
    [
      occ({ test: "suite > a", testsInJob: 2 }),
      occ({ test: "suite > b", testsInJob: 2 }),
    ],
    cols,
  );
  assert.equal(rows.length, 2);
  assert.equal(rows[0].runnerMin, 5);
  assert.equal(rows[1].runnerMin, 5);
});

test("tests are ranked by runner minutes, and flakes land in the right day column", () => {
  const rows = testRows(
    [
      occ({ jobId: 1, test: "cheap", wastedS: 60, failedAt: new Date("2026-12-04T23:59:00Z") }),
      occ({ jobId: 2, test: "costly", wastedS: 1800 }),
      occ({ jobId: 3, test: "cheap", wastedS: 60 }),
    ],
    cols,
  );
  assert.deepEqual(rows.map((r) => r.test), ["costly", "cheap"]);
  assert.deepEqual(rows[1].byDay, [0, 0, 0, 0, 0, 1, 1]);
  assert.equal(rows[1].flakes, 2);
});

test("a job is counted once even when its log named several tests", () => {
  const rows = jobRows([occ({ test: "a", testsInJob: 2 }), occ({ test: "b", testsInJob: 2 })], cols);
  assert.equal(rows[0].flakes, 1);
  assert.equal(rows[0].runnerMin, 10);
  assert.equal(rows[0].withTests, 1);
});

test("jobs without a named test still count, but have no test row", () => {
  const o = [occ({ jobId: 7, framework: null, spec: null, test: null, error: null, signature: null, testsInJob: 0 })];
  assert.equal(testRows(o, cols).length, 0);
  assert.equal(jobRows(o, cols)[0].withTests, 0);
});

test("signatures group look-alike failures across tests", () => {
  const rows = signatureRows([
    occ({ jobId: 1, test: "a", signature: "crash" }),
    occ({ jobId: 2, test: "b", signature: "crash" }),
    occ({ jobId: 3, test: "c", signature: "other" }),
  ]);
  assert.equal(rows[0].signature, "crash");
  assert.equal(rows[0].tests.length, 2);
});

test("wait is counted once per run on the totals board", () => {
  const t = totals(
    [occ({ jobId: 1, runId: 1, delayS: 3600 }), occ({ jobId: 2, runId: 1, delayS: 1800 }), occ({ jobId: 3, runId: 2, delayS: 1800 })],
    [{ day: "2026-12-05", runs: 10, reruns: 2 }],
    cols,
  );
  assert.equal(t.waitHoursTotal, 1.5);
  assert.equal(t.runnerHoursTotal, 0.5);
  assert.equal(t.rerunRate.pct, 20);
  assert.equal(t.flakyJobs.flakes, 3);
});

test("test keys are stable and distinguish specs", () => {
  assert.equal(testKey("cypress", "a", "t"), testKey("cypress", "a", "t"));
  assert.notEqual(testKey("cypress", "a", "t"), testKey("cypress", "b", "t"));
});
