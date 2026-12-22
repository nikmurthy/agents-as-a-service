---
id: HWB-067
title: Inbox message preview wraps to 3 lines and ends with an ellipsis
status: in-review
pr: 158
type: fix
impact: 3
urgency: 4
effort: S
blocked_by: []
touches: [src/admin/routes.ts, apps/admin/src/pages/Inbox.tsx, apps/admin/src/styles.css]
source: issue #152
added: 2026-12-22
---

Source: issue #152. The conversations query cuts the latest message at 140 characters (`left(m.body, 140)`, src/admin/routes.ts) and the Inbox shows it with `.clip` (one line, `white-space: nowrap`), so it ends mid-word ("...Ar") with no ellipsis.

Change: the query returns up to 300 characters; the preview uses a 3-line CSS clamp (`-webkit-line-clamp: 3`, wrapping allowed, no `max-width: 52vw` cut) and shows "…" when the text was longer than what is returned; the whole row is already a link to the job. "Needs your OK" shows the customer's message at 220 characters with an ellipsis already (Today.tsx); give it the same 3-line clamp so a phone width is checked there too.

**Acceptance:** a 200-character message shows as 2-3 wrapped lines ending in "…" (CSS clamp) on desktop and phone; a 400-character message ends "…"; the full text is on the job page. Test: the conversations endpoint returns a preview of up to 300 characters.
