// Records a walkthrough video of flake-ledger with Playwright (live site, no login, no key).
// Usage: node scripts/record-demo.mjs  (needs @playwright/test)  ->  demo/*.webm
import { chromium } from "@playwright/test";

const BASE = process.env.BASE_URL ?? "https://flake-ledger.vercel.app";
const size = { width: 1440, height: 900 };
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: size, recordVideo: { dir: "demo", size } });
const page = await context.newPage();
const pause = (ms = 1600) => page.waitForTimeout(ms);
async function caption(text) {
  await page.evaluate((t) => {
    let el = document.getElementById("demo-caption");
    if (!el) {
      el = document.createElement("div");
      el.id = "demo-caption";
      Object.assign(el.style, {
        position: "fixed", left: "50%", bottom: "28px", transform: "translateX(-50%)", zIndex: "99999",
        background: "#1a1a1a", color: "#f4f1ea", padding: "12px 22px", borderRadius: "3px",
        font: "600 20px system-ui, sans-serif", maxWidth: "82vw", textAlign: "center", pointerEvents: "none",
      });
      document.body.appendChild(el);
    }
    el.textContent = t;
  }, text);
}
async function go(path, text) {
  await page.goto(BASE + path);
  await page.waitForLoadState("networkidle");
  await pause(700);
  if (text) await caption(text);
}
const wheel = async (dy, ms = 3000) => { await page.mouse.wheel(0, dy); await pause(ms); };

await go("/", "flake-ledger: flaky CI tests in metabase/metabase, from real GitHub Actions data");
await pause(4000);
await caption("A flake: a job failed, then passed when the same run was re-run on the same commit");
await pause(4500);
await caption("The week: runs re-run, flaky jobs, runner hours lost, hours developers waited");
await pause(5000);
await wheel(520, 1200);
await caption("Each flake is traced to the failing test in its log, ranked by runner minutes lost");
await pause(5500);
const test = page.locator('a[href^="/tests/"]').first();
await test.scrollIntoViewIfNeeded();
await pause(800);
await test.click();
await page.waitForLoadState("networkidle");
await caption("One test: every flake, the error it logged, and links to the GitHub job");
await pause(5500);
await wheel(450);
await go("/errors", "Error signatures: numbers, ids and timestamps removed, so look-alike failures group together");
await pause(5500);
await go("/jobs", "By CI job: which jobs flake most and what they cost");
await pause(4500);
await go("/method", "The method page says what it cannot see: retries inside one attempt, fixes by a new commit");
await pause(5000);
await go("/", "Hourly ingest on GitHub Actions · Live: flake-ledger.vercel.app · Code: github.com/abeni-al7/flake-ledger");
await pause(4000);
await context.close();
await browser.close();
