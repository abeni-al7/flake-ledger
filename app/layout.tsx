import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import Link from "next/link";
import "./globals.css";
import { Mark } from "@/components/Mark";
import { Nav } from "@/components/Nav";
import { ScrollToToday } from "@/components/ScrollToToday";
import { REPO, WORKFLOW, WORKFLOW_FILE } from "@/lib/db";

export const metadata: Metadata = {
  title: { default: "flake-ledger: flaky CI tests in metabase/metabase", template: "%s · flake-ledger" },
  description:
    "Jobs that failed and then passed on a re-run of the same commit, the tests behind them, and the runner time they cost. Built from public GitHub Actions data.",
};

export const viewport: Viewport = { themeColor: "#13233f" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header className="bar">
          <div className="bar-inner">
            <Link href="/" className="brand">
              <Mark />
              flake-ledger
            </Link>
            <div className="scope">
              <span>
                <b>{REPO}</b>
              </span>
              <span>
                {WORKFLOW} ({WORKFLOW_FILE})
              </span>
            </div>
            <Nav />
          </div>
        </header>
        <main>{children}</main>
        <Suspense fallback={null}>
          <ScrollToToday />
        </Suspense>
        <footer>
          <div className="inner">
            <span>Not affiliated with Metabase. Built from the public GitHub Actions API.</span>
            <span>
              <a href="https://github.com/abeni-al7/flake-ledger">Source on GitHub</a> · by Abenezer Alebachew Endalew
            </span>
          </div>
        </footer>
      </body>
    </html>
  );
}
