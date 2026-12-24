---
id: HWB-074
title: Quote days (b): quote visits are only offered on quote days
status: in-review
pr: 168
type: feature
impact: 4
urgency: 3
effort: M
blocked_by: []
touches: [src/calendar.ts, src/locations.ts, src/quote-days.ts, src/settings-schema.ts]
source: issue #154
added: 2026-12-22
---

Source: issue #154 (part of HWB-073).

Use `filterQuoteSlots` from src/quote-days.ts in `availability` when the service is the quote / measure-up service; fitting jobs unaffected; per-location override. The drafting agent offers 2-3 times, or says the owner will be in touch if none in 3 weeks. Changes what customers are offered, so the PR is held for Charlotte.

**Acceptance:** with "every Friday" set, a flooring quote enquiry is offered only Friday measure-up times; a fitting enquiry is unchanged.
