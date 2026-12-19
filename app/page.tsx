import Link from "next/link";
import { DayCell, DayHeads } from "@/components/Cells";
import { coverage, occurrences, runDays } from "@/lib/db";
import { ago, fmtHours, fmtMin, plural } from "@/lib/format";
import { dayColumns, signatureRows, testRows, totals } from "@/lib/ledger";

// Rendered on request: the data changes every hour and the build never touches the database.
export const dynamic = "force-dynamic";

const FRAMEWORKS = ["cypress", "jest", "clojure", "playwright"] as const;
const FW_LABEL: Record<string, string> = { cypress: "Cypress", jest: "Jest", clojure: "Clojure", playwright: "Playwright" };

export default async function Ledger({ searchParams }: { searchParams: Promise<{ fw?: string }> }) {
  const { fw } = await searchParams;
  const now = new Date();
  const cov = await coverage();
  const cols = dayColumns(now, cov.firstRun);
  const since = new Date(`${cols.days[0]}T00:00:00Z`);
  const [occ, rd] = await Promise.all([occurrences(since), runDays(since)]);

  const t = totals(occ, rd, cols);
  const tests = testRows(occ, cols);
  const shown = fw ? tests.filter((r) => r.framework === fw) : tests;
  const sigs = signatureRows(occ).filter((s) => s.tests.length > 1 || s.count > 1).slice(0, 6);
  const jobsWithoutTest = new Set(occ.filter((o) => !o.test).map((o) => o.jobId)).size;
  const counts = Object.fromEntries(FRAMEWORKS.map((f) => [f, tests.filter((r) => r.framework === f).length]));

  const board = [
    {
      label: "Runs re-run",
      sub: `${plural(t.rerunRate.reruns, "run")} of ${t.rerunRate.runs} completed`,
      cells: t.rerunRate.byDay,
      fmt: String,
      errors: false,
      total: t.rerunRate.pct === null ? "–" : `${Math.round(t.rerunRate.pct)}%`,
    },
    {
      label: "Flaky jobs",
      sub: "failed, then passed on a re-run of the same commit",
      cells: t.flakyJobs.byDay,
      fmt: String,
      errors: true,
      total: String(t.flakyJobs.flakes),
    },
    {
      label: "Runner hours lost",
      sub: "time the failed attempts ran",
      cells: t.runnerHours,
      fmt: fmtHours,
      errors: false,
      total: fmtHours(t.runnerHoursTotal),
    },
    {
      label: "Hours developers waited",
      sub: "red attempt finished → green attempt finished",
      cells: t.waitHours,
      fmt: fmtHours,
      errors: false,
      total: fmtHours(t.waitHoursTotal),
    },
  ];

  return (
    <>
      <div className="head">
        <div>
          <h1>Flaky tests, last 7 days</h1>
          <p className="lede">
            A flake is a job that failed and then passed when the same run was re-run on the same commit. Each one is
            traced to the failing test in its log and ranked by the runner time it cost.
          </p>
        </div>
        <p className="stamp">
          Updated {ago(cov.lastIngest, now)} · data since {cov.firstRun ? cols.since : "–"}
        </p>
      </div>

      <section className="board" aria-label="Totals by day">
        <div className="section-head">
          <h2>This week</h2>
          <p>Day columns are UTC. A dash means no data was collected for that day yet.</p>
        </div>
        <div className="box-wrap">
          <table className="box">
            <thead>
              <tr>
                <th className="name" scope="col">
                  Measure
                </th>
                <DayHeads cols={cols} />
                <th className="tot first" scope="col">
                  Total
                </th>
              </tr>
            </thead>
            <tbody>
              {board.map((row, r) => (
                <tr key={row.label}>
                  <td className="name">
                    {row.label}
                    <small>{row.sub}</small>
                  </td>
                  {cols.days.map((d, i) => (
                    <DayCell
                      key={d}
                      day={d}
                      cols={cols}
                      value={row.cells[i]}
                      format={row.fmt}
                      errors={row.errors}
                      animate
                      index={r * 2 + i}
                    />
                  ))}
                  <td className={`tot first${row.errors && row.total !== "0" ? " e" : ""}`}>{row.total}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="grid" style={{ marginTop: 36 }}>
        <section aria-label="Flaky tests">
          <div className="section-head">
            <h2>Flaky tests, by runner minutes lost</h2>
            <nav className="tabs" aria-label="Filter by framework">
              <Link href="/" aria-current={!fw ? "true" : undefined}>
                All {tests.length}
              </Link>
              {FRAMEWORKS.filter((f) => counts[f] > 0).map((f) => (
                <Link key={f} href={`/?fw=${f}`} aria-current={fw === f ? "true" : undefined}>
                  {FW_LABEL[f]} {counts[f]}
                </Link>
              ))}
            </nav>
          </div>
          {shown.length === 0 ? (
            <p className="empty">
              {tests.length === 0
                ? "No flaky test found in this window yet. The ingest is scheduled hourly, but GitHub usually starts it several hours apart."
                : "No flaky test for this framework in the last 7 days."}
            </p>
          ) : (
            <div className="box-wrap">
              <table className="box">
                <thead>
                  <tr>
                    <th className="name" scope="col">
                      Test
                    </th>
                    <DayHeads cols={cols} />
                    <th className="tot first" scope="col" title="Flakes in the window">
                      F
                    </th>
                    <th className="tot" scope="col" title="Runner minutes of the failed attempts, split between the tests that failed in that job">
                      Min
                    </th>
                    <th className="tot" scope="col" title="Minutes from the red attempt finishing to the green attempt finishing">
                      Wait
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((r) => (
                    <tr key={r.key}>
                      <td className="name">
                        <Link className="tname" href={`/tests/${r.key}`}>
                          {r.test.split(" > ").at(-1)}
                        </Link>
                        <span className="tmeta">
                          <span className="fw">{FW_LABEL[r.framework] ?? r.framework}</span>
                          {r.spec ?? "unknown file"}
                        </span>
                      </td>
                      {cols.days.map((d, i) => (
                        <DayCell key={d} day={d} cols={cols} value={r.byDay[i]} />
                      ))}
                      <td className="tot first e">{r.flakes}</td>
                      <td className="tot">{fmtMin(r.runnerMin)}</td>
                      <td className="tot">{fmtMin(r.waitMin)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {jobsWithoutTest > 0 && (
            <p className="note">
              {plural(jobsWithoutTest, "flaky job")} had no test the parser could name (setup steps, service start-up,
              runner problems). They still count in the totals; see <Link href="/jobs">Jobs</Link>.
            </p>
          )}
        </section>

        <aside aria-label="Shared error signatures">
          <div className="section-head">
            <h2>Errors that repeat</h2>
            <Link href="/errors" style={{ fontFamily: "var(--agate)", fontSize: 14, fontWeight: 700 }}>
              All errors
            </Link>
          </div>
          {sigs.length === 0 ? (
            <p className="empty">No error has repeated yet in this window.</p>
          ) : (
            <ul className="sigs">
              {sigs.map((s) => (
                <li key={s.signature}>
                  <div className="sig-top">
                    <span>
                      <b>{plural(s.count, "time")}</b> · {plural(s.tests.length, "test")}
                    </span>
                    <span>{ago(s.lastSeen, now)}</span>
                  </div>
                  <code className="err">{s.error}</code>
                  <ul className="sig-tests">
                    {s.tests.slice(0, 3).map((x) => (
                      <li key={x.key}>
                        <Link href={`/tests/${x.key}`}>{x.label.split(" > ").at(-1)}</Link>
                      </li>
                    ))}
                    {s.tests.length > 3 && <li className="stamp">and {s.tests.length - 3} more</li>}
                  </ul>
                </li>
              ))}
            </ul>
          )}
        </aside>
      </div>
    </>
  );
}
