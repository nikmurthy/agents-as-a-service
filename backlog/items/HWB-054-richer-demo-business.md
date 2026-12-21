---
id: HWB-054
title: Much more demo data in Test Business so it can be shown to clients
status: in-review
pr: 121
type: feature
impact: 3
urgency: 3
effort: M
blocked_by: []
touches: [src/demo-data.ts, test/demo-data.test.ts]
source: issue #86
added: 2026-12-20
---

Source: issue #86. HWB-036 (merged) added made-up customers, bookings, waiting replies and an audit trail. The owner wants a lot more so a sales demo looks busy and real.

**Do:** extend `src/demo-data.ts` (still run only via `npm run prod:tenant -- demo-data --slug <slug>`): about 40 conversations across the last 4 weeks and across enquiry types (quote, booking, price question, complaint, out-of-hours), several waiting-for-approval drafts, a few escalations, bookings spread over the coming fortnight, and a handful of reviews and reports. All clearly demo, all made up, no real names, no invented stats or testimonials shown as real. Re-running must not double anything. Demo sending stays pretended.

**Acceptance:** test runs the demo seed twice on a fresh tenant and asserts the counts are the same both times and above the new minimums; business B cannot see the rows (existing tenancy test pattern).
