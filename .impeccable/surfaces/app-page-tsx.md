---
version: 1
slug: "app-page-tsx"
primary_target: "app/page.tsx"
related_targets: ["app/tests/[key]/page.tsx","app/method/page.tsx"]
---

# Surface: Ledger (app/page.tsx), test detail and method pages

Mode: operate (ledger and detail); the method page is read inside the same shell.
Audience: an engineer hiring a CI Engineer at Metabase, 2-3 minutes; secondary a CI owner doing a morning check.
Job: see what flaked this week, which tests and jobs cost the most runner time and waiting, open one and reach the exact run and log on GitHub.
Proof: real metabase/metabase "Run tests" data, each number linked to its run/job; method and limits stated.
Constraints: read-only, no login, no AI, simple English copy, "not affiliated with Metabase" stated.
Chosen direction: The Box Score (assigned by the roll; user standing rule: build the roll's choice).
Memorable moment: every flaky test reads like a line score: seven day columns like innings, then F / MIN / WAIT totals, with error days in scorecard red.

## Direction contract

THESIS: CI health is a season of games and every flake is an error on the scorecard: you rank tests by the runs they cost, not by how scary the failure looks. Refuses the category default of a grey dashboard of donut charts and a red/green run list.

OWN-WORLD: Scorecard stock (cool white, #f5f6f1 family) ground, navy printer's ink for text, rules and the top bar, scorecard red reserved for errors (flakes) and nothing else, a pale navy wash for the selected row. Barlow Semi Condensed for agate figures and labels with tabular numerals, Barlow for prose. Dense agate tables with hairline rules and bold totals columns. Raises: columns never move between pages (split-flap); right-aligned running totals against the margin (j-card); one reserved hue for the current item (orienteering); the line score repeats at three scales (specimen); each test carries fixed furniture: first seen, last seen, signature (catalog); every day strip shares one scale (folio).

STORY: The visitor reads the week's totals (re-run rate, flakes, runner hours lost, developer wait), scans the flaky-test line scores ranked by minutes lost, opens one, sees each occurrence with its error and links to the run and log, and reads how flakes are detected and what the method cannot see.

FIRST VIEWPORT: Navy top bar (name, scope "metabase/metabase · Run tests", last ingest time, nav: Ledger, Jobs, Errors, Method). Totals line score across the top: four totals, each with its seven daily values in day columns. Below: "Flaky tests" table, one line score per test (test name, spec, D1-D7, F, MIN, WAIT), ranked by minutes lost, filter tabs (All, Cypress, Jest, Clojure). Right: "Error signatures" list grouping look-alike failures.

FORM: Box Score, position 6 of my grounded list. seed:04ebb6eefce8ec31

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
