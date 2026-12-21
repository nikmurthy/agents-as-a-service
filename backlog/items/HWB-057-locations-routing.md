---
id: HWB-057
title: Locations 2/6: route each enquiry to one location
status: in-review
pr: 132
type: feature
impact: 4
urgency: 3
effort: M
blocked_by: [HWB-056]
touches: [src/ingest.ts, src/channels/parse.ts, src/tenants.ts, test/locations-routing.test.ts]
source: issue #87
added: 2026-12-20
---

Source: issue #87 (split from HWB-055). Owner's design: one business (parent) has many named locations (children), modelled on CJ Hole, Bristol, with branches such as Westbury (Westbury Park). Every conversation, booking, person and setting belongs to the business AND one location. Touches a migration, so the PR is held for Charlotte's review (first line must say so).

Each channel number (WhatsApp number, web form, email address) maps to one location; an incoming enquiry is stored against that location. If a number maps to none, use the default location. Routing is TypeScript, not a prompt. Does not change what is sent to customers.

**Acceptance:** test with two locations and two numbers: each enquiry lands in the right location; an unmapped one lands in the default.
