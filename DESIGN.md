---
name: flake-ledger
description: CI flakes kept as a box score; every flaky test reads as a line score of days, then flakes, runner minutes and wait
colors:
  paper: "#f3f4ee"
  sheet: "#fbfcf8"
  ink: "#13233f"
  ink-2: "#3c4a63"
  ink-3: "#6b768a"
  ink-4: "#a7afbd"
  rule: "#cdd3dc"
  rule-soft: "#e2e6ec"
  scorecard-red: "#b8172a"
  red-wash: "#f7e3e3"
  select: "#e4e9f2"
  bar: "#13233f"
  bar-ink: "#f3f4ee"
  bar-muted: "#b3bdd0"
typography:
  page-title:
    fontFamily: "Barlow Semi Condensed, Arial Narrow, sans-serif"
    fontSize: "30px"
    fontWeight: 700
    lineHeight: 1.1
  section:
    fontFamily: "Barlow Semi Condensed, Arial Narrow, sans-serif"
    fontSize: "20px"
    fontWeight: 700
  agate:
    fontFamily: "Barlow Semi Condensed, Arial Narrow, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    fontFeature: "tnum, lnum"
  board-total:
    fontFamily: "Barlow Semi Condensed, Arial Narrow, sans-serif"
    fontSize: "22px"
    fontWeight: 700
    fontFeature: "tnum"
  column-head:
    fontFamily: "Barlow Semi Condensed, Arial Narrow, sans-serif"
    fontSize: "12px"
    fontWeight: 700
  body:
    fontFamily: "Barlow, Helvetica Neue, Arial, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.5
  error:
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace"
    fontSize: "12.5px"
rounded:
  tag: "2px"
  control: "3px"
spacing:
  day-cell: "34px"
  day-cell-board: "58px"
  total-cell: "52px"
  side: "28px"
  grid-gap: "36px"
components:
  line-score-table:
    backgroundColor: "{colors.sheet}"
    textColor: "{colors.ink}"
    typography: "{typography.agate}"
  error-cell:
    textColor: "{colors.scorecard-red}"
  filter-tab-selected:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.sheet}"
    rounded: "{rounded.control}"
    padding: "4px 10px"
  framework-tag:
    textColor: "{colors.ink-2}"
    rounded: "{rounded.tag}"
    padding: "0 5px"
---

# Design System: flake-ledger

## Overview

**Creative North Star: "The Box Score"**

CI health is read like a season of games. Every flaky test, job and the week as a whole is a line score: one column per day (like innings), then the totals block, separated by a heavy rule, the way R H E sits at the end of a box score. Flakes are errors, and only errors are printed in red. A reader ranks tests by the runs they cost, not by how scary the failure looks.

The world lends only type (agate condensed figures with tabular numerals), palette (scorecard stock, printer's navy, scorecard red), density (hairline-ruled agate tables) and the signature move (the line score). Navigation, tabs, tables and links are standard web controls.

**Key Characteristics:**
- The line score appears at three scales: the totals board, one row per test or job, and the single row on a test page.
- Day columns never move between pages: seven UTC days, oldest left, today right and lightly tinted.
- Each test carries the same furniture: first seen, last seen, flakes, error signatures.
- Every number links back to its run, job and log on GitHub.

## Colors

### Shell and ground
- **Bar** (bar): top bar with brand, scope and navigation; current page underlined in bar ink.
- **Paper** (paper): page ground. **Sheet** (sheet): tables, lists and furniture surfaces.
- **Ink** (ink): text, section rules (2px), the totals rule, the selected filter tab, focus rings. **Ink 2/3**: secondary text, column heads, metadata.
- **Ink 4** (ink-4): zero and no-data cells only, never text the reader must read.

### Signal
- **Scorecard Red** (scorecard-red): flake counts (day cells above zero, F totals, error counts). Nothing else is red.
- **Red Wash** (red-wash): the one-time update flash on today's errors and the flaky-jobs total.
- **Select** (select): hover row wash.

### Named Rules
**The Error Rule.** Red means a flake happened. Re-runs, hours and waits are printed in ink even when large.

**The No-Data Rule.** Days before collection started show a dash, never a zero.

## Typography

**Agate / figures:** Barlow Semi Condensed 400/700, tabular lining numerals. **Prose:** Barlow 400/700. **Errors:** the platform monospace, only for log text and signatures.

### Hierarchy
- **Page title** (700, 30px). **Section** (700, 20px) above a 2px ink rule.
- **Column head** (700, 12px) with the day of month beneath in ink 3. No eyebrows or kickers.
- **Agate** (14px) for tables; **board totals** (700, 22px).
- **Body** (15px, 1.5), prose capped near 70ch.

## Layout

1360px max width, 28px sides. Ledger: totals board full width, then a main column (flaky tests) beside a 360px side column (errors that repeat); stacks below 1180px. Below 860px the top bar wraps (nav on its own row), and line-score tables pin the name left and the totals right while the days scroll between them, starting at today.

## Elevation & Depth

Flat. Hairline rules (1px) inside tables, 2px ink rules above sections and before the totals block. No shadows.

## Shapes

2px radius on framework tags, 3px on filter tabs. Tables are square.

## Motion

One moment: on load, today's error cells and the flaky-jobs total flash red-wash and settle (1.6s, ease-out-expo) from an already visible state. Nav colour transitions 160ms. Reduced motion removes both.

## Do's and Don'ts

- Do keep the seven day columns and the totals block in the same positions on every page.
- Do split a job's runner minutes between the tests that failed in it, and say so where the number is shown.
- Don't use red for anything that is not a flake count.
- Don't add sparklines, donuts or cards: the line score is the chart.

Detector note: the 2px rule before the totals columns is flagged as a "side-tab". It is a table column divider (the box score's totals rule), not an accent on a rounded box, and is kept on purpose.
