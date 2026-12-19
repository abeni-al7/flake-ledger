import { coverage, recentIngests } from "@/lib/db";
import { ago, when } from "@/lib/format";

// Rendered on request: the data changes every hour and the build never touches the database.
export const dynamic = "force-dynamic";
export const metadata = { title: "Method and limits" };

export default async function Method() {
  const [cov, ingests] = await Promise.all([coverage(), recentIngests()]);
  const now = new Date();
  return (
    <div className="prose">
      <h1>How flakes are found</h1>
      <p className="lede">
        Everything here comes from the public GitHub Actions API for metabase/metabase, workflow &ldquo;Run tests&rdquo;.
        No access to Metabase&rsquo;s systems is used, and this site is not affiliated with Metabase.
      </p>

      <h2>The rule</h2>
      <p>
        When a workflow run is re-run, GitHub keeps the same commit. So if a job failed on one attempt and the job with
        the same name passed on a later attempt of the same run, the code did not change in between. That failure is
        counted as a flake. A job that never turned green is a real failure and is not counted.
      </p>
      <ul>
        <li>
          Runner minutes lost: how long the failed attempt of the job ran. When one job log names several failing
          tests, the minutes are split between them.
        </li>
        <li>
          Wait: time from the failed attempt finishing to the passing attempt finishing. On the totals board it is
          counted once per run (the longest wait in that run).
        </li>
        <li>
          Summary jobs that only fail because a child job failed (for example <code>e2e-tests-result</code>) are kept
          in the database but left out of every count, so a flake is not counted twice.
        </li>
        <li>
          The failing test comes from the job log: Cypress (including browser crashes), Jest, clojure.test and
          Playwright output are parsed. Errors are grouped by a signature with numbers, ids, timings, object addresses
          and URLs removed.
        </li>
      </ul>

      <h2>What it cannot see</h2>
      <ul>
        <li>
          Retries inside one attempt. Cypress retries a failing test before the job ends; if the retry passes, the job
          is green and nothing reaches this ledger.
        </li>
        <li>Failures nobody re-ran. A red run that was fixed with a new commit is not a flake by this rule.</li>
        <li>
          Jobs in a matrix that share one name inside an attempt cannot be paired safely, so they are skipped.
        </li>
        <li>GitHub keeps logs for a limited time; flakes older than that keep their counts but not their tests.</li>
      </ul>

      <h2>Coverage</h2>
      <p>
        {cov.runs} completed runs since {cov.firstRun ? when(cov.firstRun) : "–"}. {cov.rerunRuns} were re-run;{" "}
        {cov.pendingJobs} of those are still waiting for their jobs to be fetched. {cov.flakes} flaky jobs recorded (
        {cov.rollups} summary jobs left out). {cov.parsed} logs parsed, {cov.withTests} of them named a failing test.
      </p>

      <h2>Ingest</h2>
      <p>
        A GitHub Actions workflow in the flake-ledger repository is scheduled hourly, but GitHub usually starts it
        several hours apart. It looks back 72 hours, stores every completed run, and fetches jobs only for runs that were
        re-run, so most runs cost one shared list call.
        It stops before the API quota runs low. Last runs:
      </p>
      <div className="box-wrap" style={{ borderTop: "1px solid var(--rule)" }}>
        <table className="plays">
          <thead>
            <tr>
              <th scope="col">Started</th>
              <th scope="col" style={{ textAlign: "right" }}>
                Runs seen
              </th>
              <th scope="col" style={{ textAlign: "right" }}>
                New flakes
              </th>
              <th scope="col" style={{ textAlign: "right" }}>
                API calls
              </th>
              <th scope="col">Note</th>
            </tr>
          </thead>
          <tbody>
            {ingests.map((i) => (
              <tr key={i.startedAt.toISOString()}>
                <td className="when">
                  {ago(i.startedAt, now)}
                  {!i.finishedAt && " (running)"}
                </td>
                <td className="num">{i.runsSeen}</td>
                <td className="num">{i.flakesNew}</td>
                <td className="num">{i.apiCalls}</td>
                <td className="when">{i.note}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
