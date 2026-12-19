---
id: HWB-044
title: Morning update suggests duties that are not switched on yet (offered, never switched on by code)
status: in-review
pr: 90
type: feature
impact: 3
urgency: 2
effort: S
blocked_by: []
touches: [src/workflows/chief-of-staff.ts, src/admin/routes.ts, apps/admin/src/client/ChiefOfStaff.tsx, test/cos.test.ts]
source: split from HWB-027 (checked against the code, 18 Dec 2026)
added: 2026-12-18
---

What exists already: the office manager's morning update runs overnight and already summarises what the other jobs found (`briefFacts`). Missing is the "directs other agents" part, kept safe: the team may suggest, the owner decides.

Change:
- `briefFacts()` adds `suggestions`: up to two duty kinds from `COS_KINDS` that are not yet on for this business, chosen by plain code rules (for example no `google_reviews` job but a Google connection exists; no `invoice_chasing` but Xero, FreeAgent or QuickBooks is connected; no `rebooking` but there are repeat customers). The agent only words them; code picks them.
- Stored in the report body as `suggestions: [{ kind, why }]`; the Your team page shows each with a "Switch on" button that calls the existing `POST /cos/jobs`. Nothing is created by the run itself.
- Same rule as `src/automation.ts`: offered only, never switched on by code. Each suggestion is shown at most once a week.

Acceptance: test in `test/cos.test.ts`: with a Google connection and no `google_reviews` job the brief suggests it; after the job is added it does not; the run creates no `cos_jobs` rows; at most two suggestions; another business's connections do not affect the result.
