---
id: HWB-001
title: Show the failure reason on the home banner
status: in-review
type: fix
impact: 5
urgency: 5
effort: S
blocked_by: []
touches: [apps/admin/src/client/Today.tsx, src/outbox.ts]
source: send-failure-fixes (17 Dec 2026)
added: 2026-12-17
pr: 82
---

The home banner says only "A reply didn't send". Show the actual reason in plain English, e.g. "WhatsApp token expired" or "WhatsApp account restricted by Meta". The reason is already stored on the Messages tab, so read it from the failed send.

**Acceptance:** a failed send with a 401 shows the token message and a Meta restriction shows the restriction message on the banner; test covers both.
