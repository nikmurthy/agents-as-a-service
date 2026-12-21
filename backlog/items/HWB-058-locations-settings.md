---
id: HWB-058
title: Locations 3/6: per-location hours, booking links, time slots, phone/WhatsApp and calendar
status: in-review
pr: 134
type: feature
impact: 4
urgency: 3
effort: L
blocked_by: [HWB-056]
touches: [src/settings-schema.ts, apps/admin/src/pages/Settings.tsx, src/calendar.ts, test/locations-settings.test.ts]
source: issue #87
added: 2026-12-20
---

Source: issue #87 (split from HWB-055). Owner's design: one business (parent) has many named locations (children), modelled on CJ Hole, Bristol, with branches such as Westbury (Westbury Park). Every conversation, booking, person and setting belongs to the business AND one location. Touches a migration, so the PR is held for Charlotte's review (first line must say so).

Working hours, booking links, time slots, phone/WhatsApp number and calendar are set per location, falling back to the business setting when a location has none. Slot validation uses the location's hours (code decides, not prompts). Agents still see modelView only (no phone numbers).

**Acceptance:** two locations with different hours: a slot valid at one is rejected at the other; a location with no override uses the business hours.
