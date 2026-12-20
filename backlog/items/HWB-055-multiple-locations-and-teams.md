---
id: HWB-055
title: Multiple locations and teams under one business (e.g. an estate agent with 5 sites)
status: idea
type: feature
impact: 4
urgency: 2
effort: L
blocked_by: []
needs_owner: true
touches: [supabase/migrations, src/settings-schema.ts, apps/admin/src/pages/Settings.tsx, apps/admin/src/pages/People.tsx]
source: issue #87
added: 2026-12-20
---

Source: issue #87. "Set up and manage multiple locations and teams, e.g. an estate agent in Bristol across 5 sites."

Today one tenant is one business with one set of settings. Needs a design decision from the owner before any build: separate tenants grouped under one account, or locations inside one tenant (each with its own hours, phone number or WhatsApp, team and calendar)? Who sees which site's conversations? How is the enquiry count priced across sites? A new migration is certain, so any build is held for review.

**Next step:** owner answers the three questions above; then split into small ready items (data model, routing an enquiry to a site, per-site people and permissions, admin screens).

**Acceptance:** not yet written.
