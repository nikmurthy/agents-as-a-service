---
id: HWB-034
title: Order materials for a job: when a job is confirmed, draft the supplier order for delivery the day before
status: parked
type: feature
impact: 3
urgency: 1
effort: L
blocked_by: []
touches: [src/workflows, src/jobs/tasks.ts]
source: README Next build / launch-plan (3 Dec 2026, check still open)
added: 2026-12-17
---

New use case: workflow, task, check-constraint value and tests (CLAUDE.md). Needs a spec.

Triage 19 Dec 2026: too big and too many unknowns for one branch, so split into HWB-045, HWB-046 and HWB-047. Findings from the code:
- "Job confirmed" already exists: `holds.status = 'confirmed'` (`src/calendar.ts` confirmBooking, audit `booking.confirmed`); `start_at` gives the job day.
- Nothing stores a supplier or a materials list per service yet (`grep supplier` finds only the chief-of-staff "buying" duty, which compares prices and sends nothing).
- A supplier is not a customer, so the sending rules in CLAUDE.md need a deliberate decision before any send: see HWB-046.
Parked as a parent; do not build it directly.
