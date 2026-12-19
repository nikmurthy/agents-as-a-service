---
id: HWB-047
title: Order materials 3/3: when a job is confirmed, draft the supplier order for delivery the day before
status: idea
type: feature
impact: 3
urgency: 1
effort: L
blocked_by: [HWB-045, HWB-046]
needs_owner: true
touches: [src/workflows/order-materials.ts, src/jobs/tasks.ts, src/settings-schema.ts, supabase/migrations, test/order-materials.test.ts]
source: Split from HWB-034 (triage 19 Dec 2026)
added: 2026-12-19
---

Needs a migration (says so on the PR's first line): add `order_materials` to the `tenant_use_cases` check constraint in a new file in `supabase/migrations/` (copy the pattern in `20261209000002_chief_of_staff.sql`) and to `USE_CASES` in `src/settings-schema.ts`. New workflow `src/workflows/order-materials.ts` modelled on `chase-quotes.ts`: a daily task `order_materials` in `src/jobs/tasks.ts` (and the crontab) looks, per business with the use case on, for `holds` with `status = 'confirmed'` and a service that has a materials list, starting 2 to 7 days ahead, with no order drafted yet (add `materials_ordered_at` on `holds`). It builds one draft per supplier with a fixed template (no model needed, like `chaseWording`): items, quantities, site town only, delivery wanted the day before `start_at` (skip weekends: move to the Friday before). Draft `category` set deliberately per HWB-046, goes through `approveOrAsk()` and `queueNext()` after commit, `audit()` with ids only (no item text, no customer name or address). If the job day is less than 2 days away, still draft but flag "short notice" in the audit detail. Use case is offered, never switched on by code.

**Acceptance:** tests (using fakes in `test/fakes.ts`): a confirmed job in 3 days with a materials list makes one pending draft per supplier addressed to the supplier, delivery date is the day before; a second run makes none; a job with no materials list, a cancelled hold, or the use case off makes none; business B sees none of A's drafts; the draft is never sent without approval; audit rows hold no message text.
