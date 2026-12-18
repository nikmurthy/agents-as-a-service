---
id: HWB-036
title: Demo data and demo connections so Test Business can be shown
status: in-review
type: feature
impact: 4
urgency: 4
effort: M
blocked_by: []
touches: [src/demo-data.ts, src/outbox.ts, supabase/migrations]
source: Charlotte, 18 Dec 2026
added: 2026-12-18
pr: 83
---

Made-up customers, waiting replies, bookings and an audit trail, plus clearly-labelled demo connections, added with `npm run prod:tenant -- demo-data --slug <slug>`. Sending to a demo customer is pretended, so nothing reaches a real person. Real connections are never doubled or hidden.
