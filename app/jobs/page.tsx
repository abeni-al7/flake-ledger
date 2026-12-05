import { DayCell, DayHeads } from "@/components/Cells";
import { coverage, occurrences } from "@/lib/db";
import { fmtMin } from "@/lib/format";
import { dayColumns, jobRows } from "@/lib/ledger";

// Rendered on request: the data changes every hour and the build never touches the database.
export const dynamic = "force-dynamic";
export const metadata = { title: "Flaky jobs" };

export default async function Jobs() {
  const cov = await coverage();
  const cols = dayColumns(new Date(), cov.firstRun);
  const occ = await occurrences(new Date(`${cols.days[0]}T00:00:00Z`));
  const rows = jobRows(occ, cols);
  return (
    <>
      <div className="head">
        <div>
          <h1>Flaky jobs, last 7 days</h1>
          <p className="lede">
            Every job that failed and then passed on a re-run, ranked by runner minutes lost. The last column shows how
            many of its flakes named a failing test. A job with none failed outside the tests: setup, services or the
            runner.
          </p>
        </div>
      </div>
      {rows.length === 0 ? (
        <p className="empty">No flaky job in this window yet.</p>
      ) : (
        <div className="box-wrap" style={{ borderTop: "2px solid var(--ink)" }}>
          <table className="box">
            <thead>
              <tr>
                <th className="name" scope="col">
                  Job
                </th>
                <DayHeads cols={cols} />
                <th className="tot first" scope="col">
                  F
                </th>
                <th className="tot" scope="col">
                  Min
                </th>
                <th className="tot" scope="col">
                  Wait
                </th>
                <th className="tot" scope="col" title="Flakes whose log named a failing test">
                  Named
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.name}>
                  <td className="name">
                    <span className="tname">{r.name.split(" / ").at(-1)}</span>
                    <span className="tmeta">{r.name.split(" / ").slice(0, -1).join(" / ")}</span>
                  </td>
                  {cols.days.map((d, i) => (
                    <DayCell key={d} day={d} cols={cols} value={r.byDay[i]} />
                  ))}
                  <td className="tot first e">{r.flakes}</td>
                  <td className="tot">{fmtMin(r.runnerMin)}</td>
                  <td className="tot">{fmtMin(r.waitMin)}</td>
                  <td className="tot">
                    {r.withTests}/{r.flakes}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
