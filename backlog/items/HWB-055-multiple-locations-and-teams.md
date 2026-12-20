---
id: HWB-055
title: Multiple locations and teams under one business (e.g. an estate agent with 5 sites)
status: parked
type: feature
impact: 4
urgency: 2
effort: L
blocked_by: []
touches: [supabase/migrations, src/settings-schema.ts, apps/admin/src/pages/Settings.tsx, apps/admin/src/pages/People.tsx]
source: issue #87
added: 2026-12-20
---

Source: issue #87. "Set up and manage multiple locations and teams, e.g. an estate agent in Bristol across 5 sites."

Today one tenant is one business with one set of settings. Needs a design decision from the owner before any build: separate tenants grouped under one account, or locations inside one tenant (each with its own hours, phone number or WhatsApp, team and calendar)? Who sees which site's conversations? How is the enquiry count priced across sites? A new migration is certain, so any build is held for review.

**Next step:** owner answers the three questions above; then split into small ready items (data model, routing an enquiry to a site, per-site people and permissions, admin screens).

**Acceptance:** not yet written.

**Update 20 Dec 2026:** owner answered all questions on the issue. Split into HWB-056 to HWB-061 (parent with named locations; staff see own location by default with an admin setting; whole-business allowance with optional per-location cap; per-location set-up). Parked here as the umbrella.
