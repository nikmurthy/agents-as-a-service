---
id: HWB-004
title: Group failure banners per conversation
status: in-review
type: fix
impact: 3
urgency: 3
effort: S
blocked_by: []
touches: [apps/admin/src/client/Today.tsx]
source: send-failure-fixes (17 Dec 2026)
added: 2026-12-17
pr: 82
---

Two failures on one job currently produce two identical banners linking to the same page. Show one banner per conversation with a count.

**Acceptance:** two failed sends on one job produce one banner saying 2 failed.
