---
id: HWB-037
title: After PR 83 is merged and migrated, run the demo-data command on Test Business
status: ready
type: owner-task
impact: 4
urgency: 4
effort: S
blocked_by: [HWB-036]
needs_owner: true
touches: []
source: Charlotte, 18 Dec 2026
added: 2026-12-18
---

Merge PR 83, let the migrate workflow run, then run `npm run prod:tenant -- demo-data --slug <Test Business slug>`. For the real connections in the demo: reconnect Google if it has expired (test mode lasts 7 days) and use the new permanent WhatsApp token (HWB-009).
