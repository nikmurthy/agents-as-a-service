---
id: HWB-076
title: Quote days (d): "Job done" offers "Make tomorrow a quote day?"
status: in-review
pr: 169
type: feature
impact: 4
urgency: 3
effort: S
blocked_by: []
touches: [apps/admin/src/pages/Inbox.tsx, src/admin/routes.ts]
source: issue #154
added: 2026-12-22
---

Source: issue #154 (part of HWB-073).

When a job is marked done, offer to add tomorrow (or a chosen day) to settings.quoteDays.dates.

**Acceptance:** pressing the offer adds the date to quote days once, with an audit entry.
