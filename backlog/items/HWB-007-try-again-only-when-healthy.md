---
id: HWB-007
title: Make "try again" work only when the connection is healthy, and explain why when it isn't
status: in-review
type: fix
impact: 4
urgency: 4
effort: S
blocked_by: []
touches: [apps/admin/src/client/Today.tsx, src/outbox.ts]
source: send-failure-fixes (17 Dec 2026)
added: 2026-12-17
pr: 82
---

Retrying before the connection is fixed just fails again. Disable the button with a one-line reason while the channel is broken, enable it when healthy, and make the retry actually resend the same approved draft.

**Acceptance:** button disabled with reason while broken; after reconnecting, retry sends once and audits it.
