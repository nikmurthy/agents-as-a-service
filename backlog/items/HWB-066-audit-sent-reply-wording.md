---
id: HWB-066
title: Audit line for an approved, unchanged reply says who approved it
status: in-review
pr: 156
type: fix
impact: 2
urgency: 3
effort: S
blocked_by: []
touches: [src/admin/feed.ts, test/authorship-goals.test.ts]
source: Charlotte, live chat 21 Dec 2026
added: 2026-12-21
---

"Sent the reply to Nik by WhatsApp, as WorkBot wrote it." did not say who approved it. It now reads "You approved WorkBot's reply to Nik, and it was sent by WhatsApp." with "Sent exactly as WorkBot wrote it, with no changes." underneath. Display wording only; nothing sent changes.

**Acceptance:** the feed line names the approver; asserted in `test/authorship-goals.test.ts`.
