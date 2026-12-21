---
id: HWB-056
title: Locations 1/6: a business has many named locations (data model)
status: in-review
pr: 122
type: feature
impact: 4
urgency: 3
effort: M
blocked_by: []
touches: [supabase/migrations, src/tenants.ts, src/types.ts, test/locations.test.ts]
source: issue #87
added: 2026-12-20
---

Source: issue #87 (split from HWB-055). Owner's design: one business (parent) has many named locations (children), modelled on CJ Hole, Bristol, with branches such as Westbury (Westbury Park). Every conversation, booking, person and setting belongs to the business AND one location. Touches a migration, so the PR is held for Charlotte's review (first line must say so).

New table `locations` (tenant_id, name, slug, timezone, active) with the standard tenant_isolation and platform_admin policies and grants. Every business gets one default location named after the business, so single-site businesses behave exactly as today. Add nullable-then-backfilled `location_id` to conversations, bookings and people (backfilled to the default location). Never edit an applied migration; new file only.

**Acceptance:** migration applies; existing businesses each get one default location and all existing rows point at it; a test shows business B cannot see business A's locations; audit() on create/rename.
