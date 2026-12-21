---
id: HWB-059
title: Locations 4/6: people per location, and staff see only their own location
status: in-review
pr: 134
type: feature
impact: 4
urgency: 3
effort: M
blocked_by: [HWB-056]
touches: [src/admin/routes.ts, apps/admin/src/pages/People.tsx, supabase/migrations, test/locations-visibility.test.ts]
source: issue #87
added: 2026-12-20
---

Source: issue #87 (split from HWB-055). Owner's design: one business (parent) has many named locations (children), modelled on CJ Hole, Bristol, with branches such as Westbury (Westbury Park). Every conversation, booking, person and setting belongs to the business AND one location. Touches a migration, so the PR is held for Charlotte's review (first line must say so).

Staff are attached to one or more locations. Business setting `staff_visibility`: `own_location` (default) or `all_locations`. Owners always see all locations. Enforced in the query layer under withTenant, not just hidden in the UI. Admin panel has a per-business control for the setting (Admin only).

**Acceptance:** staff at Westbury cannot read Clifton's conversations through the API or UI when `own_location`; can when `all_locations`; owner sees all; test for both.
