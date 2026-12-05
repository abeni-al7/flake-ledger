import Link from "next/link";
import { coverage, occurrences } from "@/lib/db";
import { ago, plural } from "@/lib/format";
import { dayColumns, signatureRows } from "@/lib/ledger";

// Rendered on request: the data changes every hour and the build never touches the database.
export const dynamic = "force-dynamic";
export const metadata = { title: "Error signatures" };

export default async function Errors() {
  const cov = await coverage();
  const cols = dayColumns(new Date(), cov.firstRun);
  const sigs = signatureRows(await occurrences(new Date(`${cols.days[0]}T00:00:00Z`)));
  const now = new Date();
  return (
    <>
      <div className="head">
        <div>
          <h1>Error signatures, last 7 days</h1>
          <p className="lede">
            Errors are grouped after numbers, ids, timings, object addresses and URLs are removed. When one signature
            shows up in several tests, the cause is often shared: a slow service, a selector that matches twice, a
            crashed browser.
          </p>
        </div>
      </div>
      {sigs.length === 0 ? (
        <p className="empty">No parsed error in this window yet.</p>
      ) : (
        <ul className="sigs" style={{ borderTop: "2px solid var(--ink)" }}>
          {sigs.map((s) => (
            <li key={s.signature} id={s.signature}>
              <div className="sig-top">
                <span>
                  <b>{plural(s.count, "flake")}</b> · {plural(s.tests.length, "test")} · {s.frameworks.join(", ")}
                </span>
                <span>
                  last {ago(s.lastSeen, now)} · <code>{s.signature}</code>
                </span>
              </div>
              <code className="err">{s.error}</code>
              <ul className="sig-tests">
                {s.tests.map((x) => (
                  <li key={x.key}>
                    <Link href={`/tests/${x.key}`}>{x.label}</Link>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
