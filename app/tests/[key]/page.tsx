import Link from "next/link";
import { notFound } from "next/navigation";
import { DayCell, DayHeads } from "@/components/Cells";
import { ExtIcon } from "@/components/Mark";
import { allTests, coverage, testOccurrences } from "@/lib/db";
import { fmtMin, when } from "@/lib/format";
import { dayColumns, testKey, testRows } from "@/lib/ledger";

// Rendered on request: the data changes every hour and the build never touches the database.
export const dynamic = "force-dynamic";

const FW_LABEL: Record<string, string> = { cypress: "Cypress", jest: "Jest", clojure: "Clojure", playwright: "Playwright" };

export async function generateMetadata({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const t = (await allTests()).find((x) => testKey(x.framework, x.spec, x.test) === key);
  return { title: t ? t.test.split(" > ").at(-1) : "Test" };
}

export default async function TestPage({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const id = (await allTests()).find((x) => testKey(x.framework, x.spec, x.test) === key);
  if (!id) notFound();
  const [occ, cov] = await Promise.all([testOccurrences(id.framework, id.spec, id.test), coverage()]);
  const cols = dayColumns(new Date(), cov.firstRun);
  const [row] = testRows(occ, cols);
  if (!row) notFound();
  const path = id.test.split(" > ");

  return (
    <>
      <p className="stamp" style={{ margin: "0 0 6px" }}>
        <Link href="/">Ledger</Link> / {FW_LABEL[id.framework] ?? id.framework} / {id.spec ?? "unknown file"}
      </p>
      <h1>{path.at(-1)}</h1>
      {path.length > 1 && <p className="lede">{path.slice(0, -1).join(" › ")}</p>}

      <dl className="furniture">
        <div>
          <dt>First seen</dt>
          <dd>{when(row.firstSeen)}</dd>
        </div>
        <div>
          <dt>Last seen</dt>
          <dd>{when(row.lastSeen)}</dd>
        </div>
        <div>
          <dt>Flakes recorded</dt>
          <dd className="e">{row.flakes}</dd>
        </div>
        <div>
          <dt>Error signatures</dt>
          <dd>{row.signatures.length}</dd>
        </div>
      </dl>

      <section aria-label="Line score">
        <div className="section-head">
          <h2>Last 7 days</h2>
          <p>Runner minutes are split between the tests that failed in the same job.</p>
        </div>
        <div className="box-wrap">
          <table className="box">
            <thead>
              <tr>
                <th className="name" scope="col">
                  Test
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
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="name">
                  <span className="tname">{path.at(-1)}</span>
                </td>
                {cols.days.map((d, i) => (
                  <DayCell key={d} day={d} cols={cols} value={row.byDay[i]} />
                ))}
                <td className="tot first e">{row.byDay.reduce((a, b) => a + b, 0)}</td>
                <td className="tot">{fmtMin(row.runnerMin)}</td>
                <td className="tot">{fmtMin(row.waitMin)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section aria-label="Every flake of this test">
        <div className="section-head">
          <h2>Every flake</h2>
          <p>Newest first. Each one failed on the attempt shown and passed on a later attempt of the same run.</p>
        </div>
        <div className="box-wrap">
          <table className="plays">
            <thead>
              <tr>
                <th scope="col">When</th>
                <th scope="col">Run</th>
                <th scope="col">Job</th>
                <th scope="col">Error</th>
                <th scope="col" style={{ textAlign: "right" }}>
                  Min
                </th>
                <th scope="col">Open on GitHub</th>
              </tr>
            </thead>
            <tbody>
              {occ.map((o) => (
                <tr key={`${o.jobId}`}>
                  <td className="when">{when(o.failedAt)}</td>
                  <td className="when">
                    #{o.runNumber} · attempt {o.attempt}
                    {o.prNumber ? <span className="tmeta">PR #{o.prNumber}</span> : null}
                  </td>
                  <td style={{ fontFamily: "var(--agate)" }}>{o.jobName}</td>
                  <td>
                    <code className="err" style={{ margin: 0 }}>
                      {o.error}
                    </code>
                  </td>
                  <td className="num">{fmtMin(o.wastedS / 60 / Math.max(1, o.testsInJob))}</td>
                  <td>
                    <span className="links">
                      <a href={o.jobUrl}>
                        Log <ExtIcon />
                      </a>
                      <a href={o.runUrl}>
                        Run <ExtIcon />
                      </a>
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
