---
id: HWB-032
title: Run an accessibility scan and take phone-width screenshots on every pull request
status: merged
pr: 125
type: tech-debt
impact: 3
urgency: 2
effort: M
blocked_by: []
touches: [.github/workflows/accessibility.yml, scripts/a11y-scan.mjs, apps/web/package.json]
source: README Next build / launch-plan (3 Dec 2026, check still open)
added: 2026-12-17
---

Checked 18 Dec 2026: nothing exists yet. `.github/workflows/` has only backlog, deploy, migrate and test, and neither `apps/web` nor the root `package.json` has Playwright or an accessibility checker.

**Plan (web site only; the admin app needs a sign-in, so it is a follow-up):**
- New workflow `.github/workflows/accessibility.yml` on pull requests that change `apps/web/**`. It builds `apps/web`, starts it, and runs `scripts/a11y-scan.mjs`.
- The script opens each route in `apps/web/app` (home, FAQ, blog index, trust and terms pages, whichever exist) at 375px wide in Chromium, runs axe-core with the WCAG 2.1 A and AA rules, and saves a full-page screenshot per route.
- Screenshots are uploaded as a workflow artifact. Failures list rule, route and selector in the job summary.
- Tools: Playwright (free, Apache-2.0) and `@axe-core/playwright` (free, MPL-2.0) as dev dependencies only. No paid service. Say so in the PR so the owner can veto.
- First run may find existing problems: record them as a known-issues list in the script and fail only on new ones, then file each as its own item. Do not fix site copy or design in this PR.

**Acceptance:** a pull request that adds an `<img>` without alt text to a web page fails the "Accessibility" check naming the route, and a passing run attaches a 375px screenshot of every route.
