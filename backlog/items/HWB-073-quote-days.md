---
id: HWB-073
title: Set-up: "Quote days" so quote visits are only offered on chosen days
status: in-review
pr: 165
type: feature
impact: 4
urgency: 3
effort: M
blocked_by: []
touches: [src/settings-schema.ts, src/types.ts, src/calendar.ts, src/workflows, apps/admin/src/pages/Settings.tsx]
source: issue #154
added: 2026-12-22
---

Source: issue #154. `settings.quoteDays`: rules (every week on chosen days; every nth week from a start date; ad hoc marked dates; optional time window) per business, per-location override. Availability for quote/measure-up visits (book_visit with the quote service) only returns slots on quote days; fitting jobs unaffected; none set = unchanged. The drafting agent offers 2-3 times on quote days, or says the owner will be in touch if none within 3 weeks. UI: "Quote days" card with a month calendar; "Job done" offers "Make tomorrow a quote day?".

Plan (split 22 Dec 2026): this item is part (a) only: settings.quoteDays schema plus pure rules in src/quote-days.ts, with tests. Parts (b), (c), (d) are HWB-074, HWB-075, HWB-076.

Original plan: split into (a) schema plus pure `quoteDaySlots` rule function with tests, (b) wire into availability, (c) Settings card, (d) "Job done" offer. (b) changes what customers are offered, so it is held.

**Acceptance:** with "every Friday" set, a flooring quote enquiry is offered only Friday measure-up times.
