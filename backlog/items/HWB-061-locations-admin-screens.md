---
id: HWB-061
title: Locations 6/6: Admin shows each business with its branches listed under it
status: in-review
pr: 135
type: feature
impact: 4
urgency: 3
effort: M
blocked_by: [HWB-056]
touches: [apps/admin/src/pages/Businesses.tsx, apps/admin/src/pages/Overview.tsx, apps/admin/src/client/ClientShell.tsx, test/locations-admin.test.ts]
source: issue #87
added: 2026-12-20
---

Source: issue #87 (split from HWB-055). Owner's design: one business (parent) has many named locations (children), modelled on CJ Hole, Bristol, with branches such as Westbury (Westbury Park). Every conversation, booking, person and setting belongs to the business AND one location. Touches a migration, so the PR is held for Charlotte's review (first line must say so).

Admin Businesses list shows the business with its branches indented underneath; the business screen has add/rename/switch-off location. Each location's name is shown to staff and in the admin panel. Brand and plain UK English rules apply.

**Acceptance:** CJ Hole with Westbury and another branch shows both under it; adding a location writes an audit entry; staff see their own location name.
