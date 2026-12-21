---
id: HWB-064
title: Inbox badge counts only what the Inbox lists
status: in-review
pr: 155
type: fix
impact: 3
urgency: 4
effort: S
blocked_by: []
touches: [src/admin/routes.ts, test/locations-visibility.test.ts]
source: Charlotte, live chat 21 Dec 2026 (screenshot: Inbox "1" over an empty Inbox)
added: 2026-12-21
---

The sidebar badge used `drafts_waiting`, which counted every pending draft in the business, while the Inbox lists only drafts that join to a conversation and contact and sit at a location the person may see. Now counted with the same joins and location scope.

**Acceptance:** staff at one location see a badge count equal to the replies listed for them, not other locations' drafts. Asserted in `test/locations-visibility.test.ts`.
