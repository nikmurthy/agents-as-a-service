---
id: HWB-060
title: Locations 5/6: enquiries counted for the whole business, optional monthly cap per location
status: in-review
pr: 134
type: feature
impact: 4
urgency: 3
effort: M
blocked_by: [HWB-056]
touches: [src/features.ts, supabase/migrations, apps/admin/src/pages/Settings.tsx, test/locations-cap.test.ts]
source: issue #87
added: 2026-12-20
---

Source: issue #87 (split from HWB-055). Owner's design: one business (parent) has many named locations (children), modelled on CJ Hole, Bristol, with branches such as Westbury (Westbury Park). Every conversation, booking, person and setting belongs to the business AND one location. Touches a migration, so the PR is held for Charlotte's review (first line must say so).

Usage and the allowance stay counted at business level. The owner can optionally set a monthly enquiry cap for a location (empty = no cap). When a location reaches its cap, owners are told (audit + notice); the rule lives in code. Touches billing counts, so held for review.

**Acceptance:** with a cap of 2 at one location, the third enquiry that month is flagged; business total still drives the allowance; no cap means no limit.
